import "server-only";
import { randomBytes } from "crypto";
import { db } from "@/lib/supabase/admin";
import { pricePerBag } from "@/lib/format";
import { checkOrder, normalizeGhanaPhone } from "@/lib/validate";
import type { BlockedPhone, Order, OrderStatus } from "@/lib/types";
import { getProduct } from "./products";

export const ORDER_STATUSES: OrderStatus[] = ["new", "confirmed", "unreachable", "delivered", "cancelled"];

/** Orders marked "unreachable" are closed (cancelled) after this many hours. */
export const UNREACHABLE_CLOSE_HOURS = 48;

export class OrderError extends Error {}

const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

const makeRef = () =>
  `VT-${Date.now().toString(36).toUpperCase().slice(-5)}${randomBytes(2).toString("hex").toUpperCase().slice(0, 3)}`;

/** Creates an order from the website form. Prices are always worked out on the server. */
export async function createWebsiteOrder(input: Record<string, unknown>) {
  const name = str(input.name, 120).replace(/\s+/g, " ");
  const address = str(input.address, 300).replace(/\s+/g, " ");
  const email = str(input.email, 160);
  const quantity = Math.floor(Number(input.quantity));
  const problems = checkOrder({
    name,
    phone: str(input.phone, 40),
    // Older pages (still open in a browser) don't send the confirm box: fall back to the phone.
    phoneConfirm: typeof input.phoneConfirm === "string" ? str(input.phoneConfirm, 40) : str(input.phone, 40),
    address,
    email,
  });
  const first = Object.values(problems)[0];
  if (first) throw new OrderError(first);
  const phone = normalizeGhanaPhone(str(input.phone, 40))!;
  if (!(quantity >= 1 && quantity <= 10000)) throw new OrderError("Please enter a valid quantity.");
  if (await isBlocked(phone))
    throw new OrderError("We could not accept this order online. Please call us to place your order.");

  const product = await getProduct(String(input.productId ?? ""));
  if (!product || product.status !== "available") throw new OrderError("That product is not available to order yet.");

  const unit = pricePerBag(product, quantity);
  const lineTotal = unit === null ? null : Math.round(unit * quantity * 100) / 100;

  // Stop repeat orders: the same order again within 10 minutes is not saved twice (and no second
  // alert goes out), and one number can place at most 3 orders an hour on the website.
  const since = new Date(Date.now() - 3600_000).toISOString();
  const { data: recent } = await db()
    .from("orders")
    .select("ref, created_at, order_items(product_id, quantity)")
    .eq("phone", phone)
    .eq("source", "website")
    .gte("created_at", since)
    .order("created_at", { ascending: false });
  if (recent?.length) {
    const tenMinAgo = Date.now() - 10 * 60_000;
    const same = recent.find(
      (o) =>
        new Date(o.created_at).getTime() > tenMinAgo &&
        (o.order_items ?? []).some((i: { product_id: string; quantity: number }) => i.product_id === product.id && i.quantity === quantity)
    );
    if (same) return { ref: same.ref as string, duplicate: true as const, phone };
    if (recent.length >= 3)
      throw new OrderError("You have already placed several orders in the last hour. We will call you shortly. For anything urgent, please call us.");
  }

  const deliveryDate = /^\d{4}-\d{2}-\d{2}$/.test(str(input.deliveryDate, 20)) ? str(input.deliveryDate, 20) : null;

  // Remember the customer (one per phone number) for the future management system.
  const { data: customer } = await db()
    .from("customers")
    .upsert({ name, phone, email, address }, { onConflict: "phone" })
    .select("id")
    .single();

  const ref = makeRef();
  const { data: order, error } = await db()
    .from("orders")
    .insert({
      ref,
      source: "website",
      customer_id: customer?.id ?? null,
      customer_name: name,
      phone,
      email,
      address,
      delivery_date: deliveryDate,
      notes: str(input.notes, 2000),
      subtotal: lineTotal,
    })
    .select("id")
    .single();
  if (error || !order) throw new Error(error?.message ?? "Could not save order");

  const { error: itemError } = await db().from("order_items").insert({
    order_id: order.id,
    product_id: product.id,
    product_name: product.name,
    quantity,
    unit_price: unit,
    line_total: lineTotal,
  });
  if (itemError) {
    await db().from("orders").delete().eq("id", order.id);
    throw new Error(itemError.message);
  }
  return { ref, duplicate: false as const, name, phone, address, email, quantity, productName: product.name, unit, lineTotal, deliveryDate };
}

type OrderRow = {
  id: string;
  ref: string;
  created_at: string;
  status: OrderStatus;
  source: string;
  customer_name: string;
  phone: string;
  email: string;
  address: string;
  delivery_date: string | null;
  notes: string;
  subtotal: number | string | null;
  order_items: {
    product_id: string | null;
    product_name: string;
    quantity: number;
    unit_price: number | string | null;
    line_total: number | string | null;
  }[];
};

const n = (v: number | string | null) => (v === null ? null : Number(v));

/** Closes orders that have been "unreachable" for too long. Never blocks the order list. */
async function closeStaleUnreachable() {
  const cutoff = new Date(Date.now() - UNREACHABLE_CLOSE_HOURS * 3600_000).toISOString();
  try {
    await db()
      .from("orders")
      .update({ status: "cancelled", unreachable_since: null })
      .eq("status", "unreachable")
      .lt("unreachable_since", cutoff);
  } catch {
    /* database not updated yet: ignore */
  }
}

export async function listOrders(limit = 500): Promise<Order[]> {
  await closeStaleUnreachable();
  const blocked = new Set((await listBlocked()).map((b) => b.phone));
  const { data, error } = await db()
    .from("orders")
    .select("*, order_items(*)")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error(error.message);
  return (data as OrderRow[]).map((o) => ({
    id: o.id,
    ref: o.ref,
    createdAt: o.created_at,
    status: o.status,
    source: o.source,
    name: o.customer_name,
    phone: o.phone,
    email: o.email,
    address: o.address,
    deliveryDate: o.delivery_date ?? "",
    notes: o.notes,
    subtotal: n(o.subtotal),
    items: o.order_items.map((i) => ({
      productId: i.product_id,
      productName: i.product_name,
      quantity: i.quantity,
      unitPrice: n(i.unit_price),
      lineTotal: n(i.line_total),
    })),
    blocked: blocked.has(normalizeGhanaPhone(o.phone) ?? o.phone),
  }));
}

export async function setOrderStatus(id: string, status: OrderStatus, staffId: string) {
  if (!ORDER_STATUSES.includes(status)) throw new OrderError("Unknown status");
  const { data: current } = await db().from("orders").select("status").eq("id", id).maybeSingle();
  if (!current) throw new OrderError("Order not found");
  if (status === "delivered" && !["confirmed", "delivered"].includes(current.status))
    throw new OrderError("Confirm the order with the customer first. Only confirmed orders can be delivered.");
  const update: Record<string, unknown> = { status, handled_by: staffId };
  if (status === "unreachable") update.unreachable_since = new Date().toISOString();
  else if (current.status === "unreachable") update.unreachable_since = null;
  const { error } = await db().from("orders").update(update).eq("id", id);
  if (error) throw new Error(error.message);
}

export async function deleteOrder(id: string) {
  const { error } = await db().from("orders").delete().eq("id", id);
  if (error) throw new Error(error.message);
}

/* ---------------- blocked numbers ---------------- */

export async function listBlocked(): Promise<BlockedPhone[]> {
  const { data, error } = await db().from("blocked_phones").select("*").order("created_at", { ascending: false });
  if (error) return []; // table not created yet
  return data.map((b) => ({ phone: b.phone, reason: b.reason, createdAt: b.created_at }));
}

async function isBlocked(phone: string) {
  const { data, error } = await db().from("blocked_phones").select("phone").eq("phone", phone).maybeSingle();
  return !error && !!data;
}

export async function blockPhone(phoneInput: string, reason: string, staffId: string) {
  const phone = normalizeGhanaPhone(phoneInput) ?? phoneInput.replace(/\s+/g, "").slice(0, 40);
  if (!phone) throw new OrderError("No phone number to block");
  const { error } = await db()
    .from("blocked_phones")
    .upsert({ phone, reason: reason.slice(0, 200), blocked_by: staffId });
  if (error) throw new Error(error.message);
}

export async function unblockPhone(phone: string) {
  const { error } = await db().from("blocked_phones").delete().eq("phone", phone);
  if (error) throw new Error(error.message);
}
