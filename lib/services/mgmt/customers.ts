import "server-only";
import { db } from "@/lib/supabase/admin";
import type { Staff } from "@/lib/auth";
import { normalizeGhanaPhone } from "@/lib/validate";
import { audit, check, dateIn, fromP, MgmtError, moneyIn, PRICE_TYPES, textIn, toP } from "./common";

export type MgmtCustomer = {
  id: string;
  name: string;
  phone: string;
  kind: "normal" | "own_truck" | "3p";
  priceType: "normal" | "bulk" | "3p";
  creditLimit: number | null;
  notes: string;
  town: string;
  balance: number;
};

const KINDS = ["normal", "own_truck", "3p"] as const;

function toCustomer(r: Record<string, unknown>, balances: Map<string, number>): MgmtCustomer {
  return {
    id: String(r.id),
    name: String(r.name),
    phone: String(r.phone),
    kind: r.kind as MgmtCustomer["kind"],
    priceType: r.price_type as MgmtCustomer["priceType"],
    creditLimit: r.credit_limit === null || r.credit_limit === undefined ? null : Number(r.credit_limit),
    notes: String(r.notes ?? ""),
    town: String(r.town ?? ""),
    balance: balances.get(String(r.id)) ?? 0,
  };
}

async function balancesFor(ids?: string[]) {
  let q = db().from("customer_balances").select("customer_id, balance");
  if (ids) q = q.in("customer_id", ids);
  const rows = check(await q, "balance") as { customer_id: string; balance: number }[];
  return new Map(rows.map((r) => [r.customer_id, Number(r.balance)]));
}

export async function balanceOf(customerId: string) {
  return (await balancesFor([customerId])).get(customerId) ?? 0;
}

/** Customers for the business side. `owing` = only those with money still to pay. */
export async function listCustomers(opts: { search?: string; kind?: string; owing?: boolean } = {}) {
  let q = db()
    .from("customers")
    .select("id, name, phone, kind, price_type, credit_limit, notes, town")
    .is("deleted_at", null)
    .order("name")
    .limit(500);
  if (opts.kind && (KINDS as readonly string[]).includes(opts.kind)) q = q.eq("kind", opts.kind);
  const s = textIn(opts.search, 60).replace(/[%,()*]/g, "");
  if (s) {
    const digits = s.replace(/\D/g, "");
    q = digits.length >= 3 ? q.or(`name.ilike.%${s}%,phone.ilike.%${digits.slice(-9)}%`) : q.ilike("name", `%${s}%`);
  }
  const rows = check(await q, "customer") as Record<string, unknown>[];
  const balances = await balancesFor(rows.map((r) => String(r.id)));
  const list = rows.map((r) => toCustomer(r, balances));
  return opts.owing ? list.filter((c) => c.balance > 0) : list;
}

export async function getCustomer(id: string) {
  const r = check(
    await db().from("customers").select("id, name, phone, kind, price_type, credit_limit, notes, town").eq("id", id).is("deleted_at", null).maybeSingle(),
    "customer"
  ) as Record<string, unknown> | null;
  if (!r) throw new MgmtError("Customer not found.", 404);
  return toCustomer(r, await balancesFor([id]));
}

/** Add or change a customer. The phone number is the key: the same number is never saved twice. */
export async function saveCustomer(actor: Staff, b: Record<string, unknown>) {
  const id = b.id ? String(b.id) : "";
  const f: Record<string, unknown> = {};
  if (!id || b.name !== undefined) {
    const name = textIn(b.name, 120);
    if (name.length < 2) throw new MgmtError("Enter the customer’s name.");
    f.name = name;
  }
  if (!id || b.phone !== undefined) {
    const phone = normalizeGhanaPhone(String(b.phone ?? ""));
    if (!phone) throw new MgmtError("Enter a valid Ghana phone number.");
    f.phone = phone;
  }
  if (b.kind !== undefined || !id) {
    const kind = String(b.kind ?? "normal");
    if (!(KINDS as readonly string[]).includes(kind)) throw new MgmtError("Choose the customer type.");
    f.kind = kind;
  }
  if (b.priceType !== undefined || !id) {
    const pt = String(b.priceType ?? (f.kind === "3p" ? "3p" : "normal"));
    if (!(PRICE_TYPES as string[]).includes(pt)) throw new MgmtError("Choose the price type.");
    f.price_type = pt;
  }
  if (b.creditLimit !== undefined)
    f.credit_limit = b.creditLimit === "" || b.creditLimit === null ? null : fromP(moneyIn(b.creditLimit, "credit limit"));
  if (b.notes !== undefined) f.notes = textIn(b.notes, 500);
  if (b.town !== undefined) f.town = textIn(b.town, 80);

  if (f.phone) {
    const { data: same } = await db().from("customers").select("id, name, deleted_at").eq("phone", f.phone).maybeSingle();
    if (same && same.id !== id) {
      if (same.deleted_at && !id) {
        // The number belonged to a removed customer: bring the record back instead of failing.
        const row = check(await db().from("customers").update({ ...f, deleted_at: null }).eq("id", same.id).select().single(), "customer");
        await audit(actor, "update", "customer", same.id, `Restored customer ${f.name}`, same, row);
        return getCustomer(same.id);
      }
      throw new MgmtError(`This phone number already belongs to ${same.name}.`);
    }
  }

  if (!id) {
    const row = check(await db().from("customers").insert(f).select("id").single(), "customer") as { id: string };
    await audit(actor, "create", "customer", row.id, `Added customer ${f.name} (${f.kind})`, null, f);
    return getCustomer(row.id);
  }
  const before = await getCustomer(id);
  check(await db().from("customers").update(f).eq("id", id), "customer");
  const after = await getCustomer(id);
  await audit(actor, "update", "customer", id, `Changed customer ${after.name}`, before, after);
  return after;
}

export async function removeCustomer(actor: Staff, id: string) {
  const before = await getCustomer(id);
  if (before.balance > 0) throw new MgmtError(`${before.name} still owes GHC ${before.balance.toFixed(2)}. Clear the balance first.`);
  check(await db().from("customers").update({ deleted_at: new Date().toISOString() }).eq("id", id), "customer");
  await audit(actor, "delete", "customer", id, `Removed customer ${before.name}`, before, null);
}

/** Money a customer brings in to clear what they owe. */
export async function recordPayment(actor: Staff, b: Record<string, unknown>) {
  const customer = await getCustomer(String(b.customerId ?? ""));
  const amountP = moneyIn(b.amount, "the amount", { allowEmpty: false });
  if (amountP <= 0) throw new MgmtError("Enter the amount paid.");
  const balanceP = toP(customer.balance);
  if (amountP > balanceP)
    throw new MgmtError(`${customer.name} owes GHC ${fromP(balanceP).toFixed(2)}. The payment can’t be more than that.`);
  const method = String(b.method ?? "cash");
  if (method !== "cash" && method !== "momo") throw new MgmtError("Choose cash or MoMo.");
  const momoRef = textIn(b.momoRef, 60);
  const row = check(
    await db()
      .from("customer_payments")
      .insert({
        customer_id: customer.id,
        pay_date: dateIn(b.date),
        amount: fromP(amountP),
        method,
        momo_ref: method === "momo" ? momoRef : "",
        note: textIn(b.note, 300),
        created_by: actor.id,
      })
      .select()
      .single(),
    "payment"
  ) as Record<string, unknown>;
  await audit(actor, "payment", "customer", customer.id, `${customer.name} paid GHC ${fromP(amountP).toFixed(2)} (${method})`, { balance: customer.balance }, row);
  return { payment: row, balance: fromP(balanceP - amountP) };
}

/** What a customer bought and paid, newest first. */
export async function customerHistory(id: string) {
  const [sales, payments] = await Promise.all([
    db().from("sales").select("id, sale_date, channel, product_id, qty, total, paid_cash, paid_momo, credit").eq("customer_id", id).is("deleted_at", null).order("created_at", { ascending: false }).limit(100),
    db().from("customer_payments").select("id, pay_date, amount, method, momo_ref, note").eq("customer_id", id).is("deleted_at", null).order("created_at", { ascending: false }).limit(100),
  ]);
  return { sales: check(sales, "sale"), payments: check(payments, "payment") };
}
