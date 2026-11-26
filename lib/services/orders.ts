import "server-only";
import { randomBytes } from "crypto";
import { db } from "@/lib/supabase/admin";
import { pricePerBag } from "@/lib/format";
import type { Order, OrderStatus } from "@/lib/types";
import { getProduct } from "./products";

export const ORDER_STATUSES: OrderStatus[] = ["new", "confirmed", "delivered", "cancelled"];

export class OrderError extends Error {}

const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

const makeRef = () =>
  `VT-${Date.now().toString(36).toUpperCase().slice(-5)}${randomBytes(2).toString("hex").toUpperCase().slice(0, 3)}`;

/** Creates an order from the website form. Prices are always worked out on the server. */
export async function createWebsiteOrder(input: Record<string, unknown>) {
  const name = str(input.name, 120);
  const phone = str(input.phone, 40);
  const address = str(input.address, 300);
  const email = str(input.email, 160);
  const quantity = Math.floor(Number(input.quantity));
  if (!name || !phone || !address) throw new OrderError("Please fill in your name, phone and address.");
  if (!(quantity >= 1 && quantity <= 10000)) throw new OrderError("Please enter a valid quantity.");

  const product = await getProduct(String(input.productId ?? ""));
  if (!product || product.status !== "available") throw new OrderError("That product is not available to order yet.");

  const unit = pricePerBag(product, quantity);
  const lineTotal = unit === null ? null : Math.round(unit * quantity * 100) / 100;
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
  return { ref };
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

export async function listOrders(limit = 500): Promise<Order[]> {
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
  }));
}

export async function setOrderStatus(id: string, status: OrderStatus, staffId: string) {
  if (!ORDER_STATUSES.includes(status)) throw new OrderError("Unknown status");
  const { error } = await db().from("orders").update({ status, handled_by: staffId }).eq("id", id);
  if (error) throw new Error(error.message);
}

export async function deleteOrder(id: string) {
  const { error } = await db().from("orders").delete().eq("id", id);
  if (error) throw new Error(error.message);
}
