import "server-only";
import { db } from "@/lib/supabase/admin";
import type { Staff } from "@/lib/auth";
import { audit, check, fromP, getSettings, ghanaToday, listMgmtProducts, MgmtError, moneyIn, sumP, textIn, toP } from "./common";

/* ---------------- settings ---------------- */
export async function saveSettings(actor: Staff, b: Record<string, unknown>) {
  const before = await getSettings();
  const rows: { key: string; value: unknown }[] = [];
  if (b.commissionSplitDriver !== undefined) {
    const d = Number(b.commissionSplitDriver);
    if (!Number.isInteger(d) || d < 0 || d > 100) throw new MgmtError("The driver’s share must be a whole number from 0 to 100.");
    rows.push({ key: "commission_split", value: { driver: d, mate: 100 - d } });
  }
  if (b.summaryTime !== undefined) {
    const t = String(b.summaryTime);
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(t)) throw new MgmtError("Enter the summary time like 21:00.");
    rows.push({ key: "summary_time", value: t });
  }
  if (b.rollUnit !== undefined) {
    if (!["roll", "kg"].includes(String(b.rollUnit))) throw new MgmtError("Rolls are counted by roll or by kg.");
    rows.push({ key: "roll_unit", value: String(b.rollUnit) });
  }
  if (b.summaryEnabled !== undefined) rows.push({ key: "summary_enabled", value: b.summaryEnabled === true });
  if (b.yieldWarningPct !== undefined) {
    const y = Number(b.yieldWarningPct);
    if (!Number.isInteger(y) || y < 50 || y > 100) throw new MgmtError("The yield warning must be between 50% and 100%.");
    rows.push({ key: "yield_warning_pct", value: y });
  }
  for (const r of rows)
    check(await db().from("settings").upsert({ ...r, updated_at: new Date().toISOString(), updated_by: actor.id }), "setting");
  const after = await getSettings();
  if (rows.length) await audit(actor, "update", "settings", rows.map((r) => r.key).join(","), "Changed business settings", before, after);
  return after;
}

/** Business-side product fields: the 3P price and the commission per bag. */
export async function saveProductMgmt(actor: Staff, b: Record<string, unknown>) {
  const id = String(b.productId ?? "");
  const { data: before } = await db().from("products").select("id, name, price_3p, commission_per_unit").eq("id", id).maybeSingle();
  if (!before) throw new MgmtError("Product not found.", 404);
  const f: Record<string, unknown> = {};
  if (b.price3p !== undefined) f.price_3p = b.price3p === "" || b.price3p === null ? null : fromP(moneyIn(b.price3p, "the 3P price"));
  if (b.commissionPerUnit !== undefined) f.commission_per_unit = fromP(moneyIn(b.commissionPerUnit, "commission per bag"));
  if (b.unit !== undefined) {
    const unit = textIn(b.unit, 20).toLowerCase();
    if (unit.length < 2) throw new MgmtError("Enter the unit (for example bag, pack, carton, block).");
    f.unit = unit;
  }
  if (!Object.keys(f).length) return before;
  const after = check(await db().from("products").update(f).eq("id", id).select("id, name, price_3p, commission_per_unit, unit").single(), "product");
  await audit(actor, "update", "product", id, `Changed ${before.name}: 3P price / commission`, before, after);
  return after;
}

/* ---------------- audit and error logs ---------------- */
export async function listAudit(opts: { entity?: string; before?: string; search?: string } = {}) {
  let q = db().from("audit_log").select("id, at, actor_email, action, entity, entity_id, summary").order("id", { ascending: false }).limit(100);
  if (opts.entity) q = q.eq("entity", textIn(opts.entity, 40));
  if (opts.before && /^\d+$/.test(opts.before)) q = q.lt("id", Number(opts.before));
  const s = textIn(opts.search, 60).replace(/[%,()*]/g, "");
  if (s) q = q.ilike("summary", `%${s}%`);
  return check(await q, "audit log");
}

export async function auditEntry(id: string) {
  if (!/^\d+$/.test(id)) throw new MgmtError("Not found", 404);
  const row = check(await db().from("audit_log").select("*").eq("id", Number(id)).maybeSingle(), "audit log");
  if (!row) throw new MgmtError("Not found", 404);
  return row;
}

export async function listErrors(opts: { before?: string } = {}) {
  let q = db().from("error_log").select("id, at, route, message, detail, actor_email").order("id", { ascending: false }).limit(100);
  if (opts.before && /^\d+$/.test(opts.before)) q = q.lt("id", Number(opts.before));
  return check(await q, "error log");
}

export async function clearErrors(actor: Staff) {
  check(await db().from("error_log").delete().gt("id", 0), "error log");
  await audit(actor, "delete", "error_log", "", "Cleared the error log");
}

/* ---------------- today at a glance ---------------- */
export async function overview(date = ghanaToday()) {
  const [sales, trips, prod, owing, products, expRes, wageRes] = await Promise.all([
    db().from("sales").select("channel, product_id, qty, total, paid_cash, paid_momo, credit").eq("sale_date", date).is("deleted_at", null),
    db().from("trips").select("status, fuel_amount, cash_handed, momo_handed, expected_handed, loads:trip_loads(qty_loaded, qty_returned, qty_damaged)").eq("trip_date", date).is("deleted_at", null),
    db().from("production_entries").select("qty").eq("prod_date", date).is("deleted_at", null),
    db().from("customer_balances").select("balance").gt("balance", 0),
    listMgmtProducts(),
    db().from("expenses").select("amount").eq("exp_date", date).is("deleted_at", null),
    db().from("worker_payments").select("amount").eq("pay_date", date).is("deleted_at", null),
  ]);
  type R = Record<string, unknown>;
  const softSum = (r: { data: unknown; error: unknown }) => (r.error ? 0 : fromP(sumP(((r.data as R[]) ?? []).map((x) => toP(x.amount)))));
  const s = check(sales, "sale") as R[];
  const t = check(trips, "trip") as unknown as R[];
  const p = check(prod, "production") as R[];
  const o = check(owing, "balance") as R[];

  const byChannel: Record<string, { bags: number; total: number }> = {};
  for (const r of s) {
    const c = (byChannel[String(r.channel)] ??= { bags: 0, total: 0 });
    c.bags += Number(r.qty);
    c.total = fromP(toP(c.total) + toP(r.total));
  }
  const returned = t.filter((x) => x.status === "returned");
  const tripBagsSold = sumP(
    returned.flatMap((x) => ((x.loads as R[]) ?? []).map((l) => Number(l.qty_loaded) - Number(l.qty_returned) - Number(l.qty_damaged)))
  );
  const nonTripBags = sumP(s.filter((r) => r.channel !== "trip").map((r) => Number(r.qty)));
  return {
    date,
    bagsSold: tripBagsSold + nonTripBags,
    tripsOut: t.filter((x) => x.status === "out").length,
    tripsReturned: returned.length,
    tripMoney: fromP(sumP(returned.map((x) => toP(x.cash_handed) + toP(x.momo_handed)))),
    tripShort: fromP(sumP(returned.map((x) => Math.min(0, toP(x.cash_handed) + toP(x.momo_handed) - toP(x.expected_handed))))),
    otherSales: fromP(sumP(s.filter((r) => r.channel !== "trip").map((r) => toP(r.total)))),
    cash: fromP(sumP(s.filter((r) => r.channel !== "trip").map((r) => toP(r.paid_cash)))),
    momo: fromP(sumP(s.filter((r) => r.channel !== "trip").map((r) => toP(r.paid_momo)))),
    creditGiven: fromP(sumP(s.map((r) => toP(r.credit)))),
    produced: sumP(p.map((r) => Number(r.qty))),
    fuel: fromP(sumP(t.map((x) => toP(x.fuel_amount)))),
    expenses: softSum(expRes),
    wagesPaid: softSum(wageRes),
    customersOwing: o.length,
    totalOwed: fromP(sumP(o.map((r) => toP(r.balance)))),
    byChannel,
    missingPrices: products.filter((x) => x.status === "available" && (x.prices["3p"] === null || x.commissionPerUnit === 0)).map((x) => x.name),
  };
}
