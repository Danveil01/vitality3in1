import "server-only";
import { db } from "@/lib/supabase/admin";
import type { Staff } from "@/lib/auth";
import { normalizeGhanaPhone } from "@/lib/validate";
import { audit, check, dateIn, fromP, listMgmtProducts, MgmtError, moneyIn, PRICE_TYPES, qtyIn, textIn, toP, type PriceType } from "./common";
import { getCustomer, saveCustomer, type MgmtCustomer } from "./customers";
import { assertDayOpen } from "./days";

export const CHANNELS = ["trip", "own_truck", "3p", "office", "phone"] as const;
export type Channel = (typeof CHANNELS)[number];
export const CHANNEL_LABEL: Record<Channel | "website", string> = {
  trip: "Company vehicle (road sale)",
  own_truck: "Customer’s own truck",
  "3p": "3P",
  office: "Office walk-in",
  phone: "Phone order (aboboyaa)",
  website: "Website order",
};

export type Sale = {
  id: string;
  date: string;
  channel: Channel | "website";
  tripId: string | null;
  customerId: string | null;
  customerName: string;
  phone: string;
  productId: string;
  qty: number;
  priceType: PriceType;
  unitPrice: number;
  total: number;
  paidCash: number;
  paidMomo: number;
  momoRef: string;
  credit: number;
  delivery: string;
  note: string;
  createdAt: string;
};

const toSale = (r: Record<string, unknown>): Sale => ({
  id: String(r.id),
  date: String(r.sale_date),
  channel: r.channel as Sale["channel"],
  tripId: (r.trip_id as string) ?? null,
  customerId: (r.customer_id as string) ?? null,
  customerName: String(r.customer_name ?? ""),
  phone: String(r.phone ?? ""),
  productId: String(r.product_id),
  qty: Number(r.qty),
  priceType: r.price_type as PriceType,
  unitPrice: Number(r.unit_price),
  total: Number(r.total),
  paidCash: Number(r.paid_cash),
  paidMomo: Number(r.paid_momo),
  momoRef: String(r.momo_ref ?? ""),
  credit: Number(r.credit),
  delivery: String(r.delivery ?? ""),
  note: String(r.note ?? ""),
  createdAt: String(r.created_at),
});

export async function listSales(opts: { date?: string; from?: string; to?: string; channel?: string; tripId?: string } = {}) {
  let q = db().from("sales").select("*").is("deleted_at", null).order("created_at", { ascending: false }).limit(500);
  if (opts.date) q = q.eq("sale_date", opts.date);
  if (opts.from) q = q.gte("sale_date", opts.from);
  if (opts.to) q = q.lte("sale_date", opts.to);
  if (opts.channel) q = q.eq("channel", opts.channel);
  if (opts.tripId) q = q.eq("trip_id", opts.tripId);
  return (check(await q, "sale") as Record<string, unknown>[]).map(toSale);
}

/** Finds the customer for a sale: by id, or by phone (creating them if new). */
async function resolveCustomer(actor: Staff, b: Record<string, unknown>, channel: Channel): Promise<MgmtCustomer | null> {
  if (b.customerId) return getCustomer(String(b.customerId));
  const rawPhone = textIn(b.phone, 30);
  if (!rawPhone) return null;
  const phone = normalizeGhanaPhone(rawPhone);
  if (!phone) throw new MgmtError("Enter a valid Ghana phone number for the customer.");
  const { data } = await db().from("customers").select("id").eq("phone", phone).is("deleted_at", null).maybeSingle();
  if (data) return getCustomer(data.id);
  const name = textIn(b.customerName, 120);
  if (name.length < 2) throw new MgmtError("This phone number is new. Enter the customer’s name too.");
  const kind = channel === "3p" ? "3p" : channel === "own_truck" ? "own_truck" : "normal";
  return saveCustomer(actor, { name, phone, kind, priceType: kind === "3p" ? "3p" : "normal" });
}

export async function createSale(actor: Staff, b: Record<string, unknown>) {
  const channel = String(b.channel ?? "") as Channel;
  if (!CHANNELS.includes(channel)) throw new MgmtError("Choose where the sale happened.");
  const date = dateIn(b.date);
  await assertDayOpen(date);

  // Road sale: must belong to a trip that is still out.
  let tripId: string | null = null;
  if (channel === "trip") {
    tripId = String(b.tripId ?? "");
    const { data: trip } = await db().from("trips").select("id, status, trip_date").eq("id", tripId).is("deleted_at", null).maybeSingle();
    if (!trip) throw new MgmtError("Choose the vehicle (trip) that made this sale.");
    if (trip.status !== "out") throw new MgmtError("This trip has already returned. Road sales must be recorded before the return.");
  }

  const products = await listMgmtProducts();
  const product = products.find((p) => p.id === String(b.productId ?? ""));
  if (!product) throw new MgmtError("Choose the product.");
  const qty = qtyIn(b.qty, "the number of bags", { min: 1, max: 100_000 });

  const customer = await resolveCustomer(actor, b, channel);
  if ((channel === "3p" || channel === "own_truck") && !customer)
    throw new MgmtError("Choose the customer (or enter their phone number).");

  const priceType = String(b.priceType ?? customer?.priceType ?? (channel === "3p" ? "3p" : "normal")) as PriceType;
  if (!PRICE_TYPES.includes(priceType)) throw new MgmtError("Choose the price type.");
  if (channel === "3p" && priceType !== "3p") throw new MgmtError("3P sales use the 3P price.");
  const unit = product.prices[priceType];
  if (unit === null || unit === undefined)
    throw new MgmtError(`${product.name} has no ${priceType === "3p" ? "3P" : priceType} price yet. Set it under Settings → Products.`);

  const unitP = toP(unit);
  const totalP = unitP * qty;
  const cashP = moneyIn(b.paidCash, "cash paid");
  const momoP = moneyIn(b.paidMomo, "MoMo paid");
  if (cashP + momoP > totalP) throw new MgmtError(`Paid (GHC ${fromP(cashP + momoP).toFixed(2)}) is more than the total (GHC ${fromP(totalP).toFixed(2)}).`);
  const creditP = totalP - cashP - momoP;
  const momoRef = textIn(b.momoRef, 60);

  if (customer) {
    const balanceP = toP(customer.balance);
    // 3P: a new load only after the old balance is settled.
    if (channel === "3p" && balanceP > 0)
      throw new MgmtError(`${customer.name} still owes GHC ${fromP(balanceP).toFixed(2)}. They must pay before taking a new load.`);
    if (creditP > 0 && customer.creditLimit !== null && balanceP + creditP > toP(customer.creditLimit))
      throw new MgmtError(
        `This would take ${customer.name} to GHC ${fromP(balanceP + creditP).toFixed(2)} owed, above their limit of GHC ${customer.creditLimit.toFixed(2)}.`
      );
  } else if (creditP > 0) {
    throw new MgmtError("Only a known customer can buy on credit. Enter their phone number, or record the full payment.");
  }

  const row = check(
    await db()
      .from("sales")
      .insert({
        sale_date: date,
        channel,
        trip_id: tripId,
        customer_id: customer?.id ?? null,
        customer_name: customer?.name ?? textIn(b.customerName, 120),
        phone: customer?.phone ?? "",
        product_id: product.id,
        qty,
        price_type: priceType,
        unit_price: fromP(unitP),
        total: fromP(totalP),
        paid_cash: fromP(cashP),
        paid_momo: fromP(momoP),
        momo_ref: momoP > 0 ? momoRef : "",
        delivery: channel === "phone" ? textIn(b.delivery, 200) : "",
        note: textIn(b.note, 300),
        created_by: actor.id,
      })
      .select()
      .single(),
    "sale"
  ) as Record<string, unknown>;
  const sale = toSale(row);
  await audit(
    actor,
    "create",
    "sale",
    sale.id,
    `${CHANNEL_LABEL[channel]}: ${qty} × ${product.name} = GHC ${sale.total.toFixed(2)}${creditP > 0 ? `, GHC ${fromP(creditP).toFixed(2)} on credit` : ""}${customer ? ` (${customer.name})` : ""}`,
    null,
    row
  );
  return sale;
}

/** Undo a sale entered by mistake. Kept in the records (soft delete) and in the audit log. */
export async function removeSale(actor: Staff, id: string, reason: unknown) {
  const why = textIn(reason, 300);
  if (why.length < 3) throw new MgmtError("Write why this sale is being removed.");
  const r = check(await db().from("sales").select("*").eq("id", id).is("deleted_at", null).maybeSingle(), "sale") as Record<string, unknown> | null;
  if (!r) throw new MgmtError("Sale not found.", 404);
  const sale = toSale(r);
  await assertDayOpen(sale.date);
  if (sale.tripId) {
    const { data: trip } = await db().from("trips").select("status").eq("id", sale.tripId).single();
    if (trip?.status === "returned") throw new MgmtError("This trip has already returned, so its sales can’t be changed.");
  }
  if (sale.customerId && sale.credit > 0) {
    // Removing a credit sale must not leave the customer with "negative" debt from payments already made.
    const c = await getCustomer(sale.customerId);
    if (toP(c.balance) - toP(sale.credit) < 0)
      throw new MgmtError("The customer has already paid towards this sale. Record the correction with the admin.");
  }
  check(await db().from("sales").update({ deleted_at: new Date().toISOString() }).eq("id", id), "sale");
  await audit(actor, "delete", "sale", id, `Removed sale (${sale.qty} bags, GHC ${sale.total.toFixed(2)}): ${why}`, r, null);
}
