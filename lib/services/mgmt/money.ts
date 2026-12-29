import "server-only";
import { db } from "@/lib/supabase/admin";
import type { Staff } from "@/lib/auth";
import { all, audit, check, dateIn, daysBetween, fromP, getSettings, ghanaToday, MgmtError, moneyIn, sumP, textIn, toP } from "./common";
import { assertDayOpen } from "./days";
import { computePay } from "./pay";

export const EXPENSE_CATEGORIES = {
  fuel: "Fuel",
  vehicle: "Vehicle repair & maintenance",
  machine: "Machine repair",
  electricity: "Electricity (light bill)",
  water: "Water",
  facility: "Facility & devices",
  materials: "Other materials (packing bags, chemicals, filters)",
  rent: "Rent",
  tax: "Tax, permits & licences (FDA/GSA)",
  other: "Other",
} as const;
type Category = keyof typeof EXPENSE_CATEGORIES;
const PAID_FROM = ["office_cash", "momo", "bank"] as const;

const range = (from?: string, to?: string) => {
  const t = to ? dateIn(to) : ghanaToday();
  const f = from ? dateIn(from) : t.slice(0, 7) + "-01";
  if (f > t) throw new MgmtError("The start date is after the end date.");
  if (daysBetween(f, t) > 800) throw new MgmtError("Choose a shorter period (at most about 2 years).");
  return { from: f, to: t };
};

/* ---------------- expenses ---------------- */
export async function listExpenses(opts: { from?: string; to?: string }) {
  const { from, to } = range(opts.from, opts.to);
  const rows = await all(
    () =>
      db()
        .from("expenses")
        .select("id, exp_date, category, amount, paid_from, description, created_at, vehicle:vehicles(id, code)")
        .is("deleted_at", null)
        .gte("exp_date", from)
        .lte("exp_date", to)
        .order("exp_date", { ascending: false })
        .order("created_at", { ascending: false }),
    "expense"
  );
  const fuelTrips = await all(
    () => db().from("trips").select("trip_date, fuel_amount, fuel_source, vehicle:vehicles(code)").is("deleted_at", null).gt("fuel_amount", 0).gte("trip_date", from).lte("trip_date", to).order("id"),
    "trip"
  );
  const byCat: Record<string, number> = {};
  for (const r of rows) byCat[String(r.category)] = fromP(toP(byCat[String(r.category)] ?? 0) + toP(r.amount));
  const tripFuel = fromP(sumP(fuelTrips.map((t) => toP(t.fuel_amount))));
  if (tripFuel > 0) byCat.trip_fuel = tripFuel;
  return {
    from,
    to,
    items: rows.map((r) => ({
      id: String(r.id),
      date: String(r.exp_date),
      category: String(r.category),
      amount: Number(r.amount),
      paidFrom: String(r.paid_from),
      description: String(r.description),
      vehicle: (r.vehicle as { id: string; code: string } | null) ?? null,
      createdAt: String(r.created_at),
    })),
    byCategory: byCat,
    total: fromP(sumP(Object.values(byCat).map(toP))),
  };
}

export async function addExpense(actor: Staff, b: Record<string, unknown>) {
  const date = dateIn(b.date);
  await assertDayOpen(date);
  const category = String(b.category ?? "") as Category;
  if (!(category in EXPENSE_CATEGORIES)) throw new MgmtError("Choose the kind of expense.");
  const amountP = moneyIn(b.amount, "the amount", { allowEmpty: false });
  if (amountP <= 0) throw new MgmtError("Enter the amount.");
  const paidFrom = String(b.paidFrom ?? "office_cash");
  if (!(PAID_FROM as readonly string[]).includes(paidFrom)) throw new MgmtError("Choose how it was paid.");
  const description = textIn(b.description, 300);
  if (description.length < 3) throw new MgmtError("Write what the money was for.");
  let vehicleId: string | null = null;
  if (b.vehicleId) {
    const { data } = await db().from("vehicles").select("id").eq("id", String(b.vehicleId)).is("deleted_at", null).maybeSingle();
    if (!data) throw new MgmtError("Choose a valid vehicle.");
    vehicleId = data.id;
  }
  if (category === "vehicle" && !vehicleId) throw new MgmtError("Choose which vehicle was repaired.");
  const row = check(
    await db().from("expenses").insert({ exp_date: date, category, amount: fromP(amountP), paid_from: paidFrom, vehicle_id: vehicleId, description, created_by: actor.id }).select().single(),
    "expense"
  ) as Record<string, unknown>;
  await audit(actor, "create", "expense", String(row.id), `${EXPENSE_CATEGORIES[category]}: GHC ${fromP(amountP).toFixed(2)} (${description})`, null, row);
  return row;
}

/* ---------------- bank deposits ---------------- */
export async function listDeposits(opts: { from?: string; to?: string }) {
  const { from, to } = range(opts.from, opts.to);
  const rows = await all(
    () => db().from("bank_deposits").select("id, dep_date, amount, source, bank, reference, note, created_at").is("deleted_at", null).gte("dep_date", from).lte("dep_date", to).order("dep_date", { ascending: false }),
    "deposit"
  );
  return {
    from,
    to,
    items: rows.map((r) => ({ id: String(r.id), date: String(r.dep_date), amount: Number(r.amount), source: String(r.source), bank: String(r.bank), reference: String(r.reference), note: String(r.note) })),
    total: fromP(sumP(rows.map((r) => toP(r.amount)))),
  };
}

export async function addDeposit(actor: Staff, b: Record<string, unknown>) {
  const date = dateIn(b.date);
  await assertDayOpen(date);
  const amountP = moneyIn(b.amount, "the amount", { allowEmpty: false });
  if (amountP <= 0) throw new MgmtError("Enter the amount banked.");
  const source = String(b.source ?? "office_cash");
  if (source !== "office_cash" && source !== "momo") throw new MgmtError("Choose where the money came from.");
  const bank = textIn(b.bank, 80);
  if (bank.length < 2) throw new MgmtError("Enter the bank name.");
  const row = check(
    await db()
      .from("bank_deposits")
      .insert({ dep_date: date, amount: fromP(amountP), source, bank, reference: textIn(b.reference, 80), note: textIn(b.note, 300), created_by: actor.id })
      .select()
      .single(),
    "deposit"
  ) as Record<string, unknown>;
  await audit(actor, "create", "deposit", String(row.id), `Banked GHC ${fromP(amountP).toFixed(2)} at ${bank}`, null, row);
  return row;
}

/** Soft delete for expenses and deposits (kept in history and in the audit log). */
export async function removeMoneyEntry(actor: Staff, kind: "expense" | "deposit", id: string) {
  const table = kind === "expense" ? "expenses" : "bank_deposits";
  const dateCol = kind === "expense" ? "exp_date" : "dep_date";
  const r = check(await db().from(table).select("*").eq("id", id).is("deleted_at", null).maybeSingle(), kind) as Record<string, unknown> | null;
  if (!r) throw new MgmtError("Entry not found.", 404);
  await assertDayOpen(String(r[dateCol]));
  check(await db().from(table).update({ deleted_at: new Date().toISOString() }).eq("id", id), kind);
  await audit(actor, "delete", kind, id, `Removed ${kind} of GHC ${Number(r.amount).toFixed(2)} (${r[dateCol]})`, r, null);
}

/* ---------------- film-roll orders ---------------- */
export type RollOrder = {
  id: string;
  orderDate: string;
  supplier: string;
  quantity: number;
  cost: number;
  status: "ordered" | "in_use" | "finished";
  startedOn: string | null;
  endedOn: string | null;
  note: string;
  used: number;
  bags: number;
};

export async function listRollOrders(): Promise<RollOrder[]> {
  const rows = check(
    await db().from("roll_orders").select("*").is("deleted_at", null).order("order_date", { ascending: false }).order("created_at", { ascending: false }).limit(100),
    "roll order"
  ) as Record<string, unknown>[];
  const usage = await all(() => db().from("production_entries").select("roll_order_id, rolls_used, qty").is("deleted_at", null).not("roll_order_id", "is", null).order("id"), "production");
  return rows.map((r) => {
    const mine = usage.filter((u) => u.roll_order_id === r.id);
    return {
      id: String(r.id),
      orderDate: String(r.order_date),
      supplier: String(r.supplier),
      quantity: Number(r.quantity),
      cost: Number(r.cost),
      status: r.status as RollOrder["status"],
      startedOn: (r.started_on as string) ?? null,
      endedOn: (r.ended_on as string) ?? null,
      note: String(r.note ?? ""),
      used: mine.reduce((a, u) => a + Number(u.rolls_used), 0),
      bags: mine.reduce((a, u) => a + Number(u.qty), 0),
    };
  });
}

export async function currentRollOrder() {
  const { data } = await db().from("roll_orders").select("id, quantity, started_on").eq("status", "in_use").is("deleted_at", null).maybeSingle();
  return data as { id: string; quantity: number; started_on: string } | null;
}

export async function saveRollOrder(actor: Staff, b: Record<string, unknown>) {
  const f: Record<string, unknown> = {};
  if (!b.id || b.orderDate !== undefined) f.order_date = dateIn(b.orderDate);
  if (!b.id || b.quantity !== undefined) {
    const q = Number(b.quantity);
    if (!(q > 0) || q > 100_000) throw new MgmtError("Enter how many rolls (or kg) were ordered.");
    f.quantity = Math.round(q * 100) / 100;
  }
  if (!b.id || b.cost !== undefined) f.cost = fromP(moneyIn(b.cost, "the cost", { allowEmpty: false }));
  if (b.supplier !== undefined) f.supplier = textIn(b.supplier, 120);
  if (b.note !== undefined) f.note = textIn(b.note, 300);
  if (b.id) {
    const before = check(await db().from("roll_orders").select("*").eq("id", String(b.id)).is("deleted_at", null).maybeSingle(), "roll order");
    if (!before) throw new MgmtError("Roll order not found.", 404);
    const after = check(await db().from("roll_orders").update(f).eq("id", String(b.id)).select().single(), "roll order");
    await audit(actor, "update", "roll_order", String(b.id), "Changed a roll order", before, after);
    return after;
  }
  const row = check(await db().from("roll_orders").insert({ ...f, created_by: actor.id }).select().single(), "roll order") as Record<string, unknown>;
  await audit(actor, "create", "roll_order", String(row.id), `Roll order: ${row.quantity} for GHC ${Number(row.cost).toFixed(2)}`, null, row);
  return row;
}

/** "New order batch": start using an order. The one in use until now is finished. */
export async function startRollOrder(actor: Staff, id: string, dateInput: unknown) {
  const date = dateIn(dateInput);
  const order = check(await db().from("roll_orders").select("*").eq("id", id).is("deleted_at", null).maybeSingle(), "roll order") as Record<string, unknown> | null;
  if (!order) throw new MgmtError("Roll order not found.", 404);
  if (order.status !== "ordered") throw new MgmtError("This order has already been started.");
  if (date < String(order.order_date)) throw new MgmtError("An order can’t be started before it was ordered.");
  const current = await currentRollOrder();
  if (current) {
    if (date < current.started_on) throw new MgmtError(`The current order started on ${current.started_on}. Choose that date or later.`);
    // The old order runs up to the day before (or the same day if it started today).
    const end = date > current.started_on ? new Date(Date.parse(date + "T12:00:00Z") - 86_400_000).toISOString().slice(0, 10) : date;
    check(await db().from("roll_orders").update({ status: "finished", ended_on: end }).eq("id", current.id).eq("status", "in_use"), "roll order");
  }
  const res = await db().from("roll_orders").update({ status: "in_use", started_on: date }).eq("id", id).eq("status", "ordered");
  if (res.error) {
    if (current) await db().from("roll_orders").update({ status: "in_use", ended_on: null }).eq("id", current.id);
    check(res, "roll order");
  }
  await audit(actor, "update", "roll_order", id, `Started using roll order from ${date}${current ? " (previous order finished)" : ""}`);
}

export async function finishRollOrder(actor: Staff, id: string, dateInput: unknown) {
  const date = dateIn(dateInput);
  const order = check(await db().from("roll_orders").select("*").eq("id", id).maybeSingle(), "roll order") as Record<string, unknown> | null;
  if (!order || order.status !== "in_use") throw new MgmtError("Only the order in use can be finished.");
  if (date < String(order.started_on)) throw new MgmtError("It can’t finish before it started.");
  check(await db().from("roll_orders").update({ status: "finished", ended_on: date }).eq("id", id), "roll order");
  await audit(actor, "update", "roll_order", id, `Roll order finished on ${date}`);
}

export async function removeRollOrder(actor: Staff, id: string) {
  const order = check(await db().from("roll_orders").select("*").eq("id", id).is("deleted_at", null).maybeSingle(), "roll order") as Record<string, unknown> | null;
  if (!order) throw new MgmtError("Roll order not found.", 404);
  if (order.status !== "ordered") throw new MgmtError("An order already in use can’t be removed (its rolls are in the production records).");
  check(await db().from("roll_orders").update({ deleted_at: new Date().toISOString() }).eq("id", id), "roll order");
  await audit(actor, "delete", "roll_order", id, "Removed a roll order", order, null);
}

/* ---------------- profit per roll-order cycle ---------------- */
export async function cycleProfit(order: RollOrder) {
  const from = order.startedOn!;
  const to = order.endedOn ?? ghanaToday();
  const [series, expenses, fuel, pay] = await Promise.all([
    db().rpc("mgmt_series", { p_from: from, p_to: to }),
    all(() => db().from("expenses").select("category, amount").is("deleted_at", null).gte("exp_date", from).lte("exp_date", to).order("id"), "expense"),
    all(() => db().from("trips").select("fuel_amount").is("deleted_at", null).gt("fuel_amount", 0).gte("trip_date", from).lte("trip_date", to).order("id"), "trip"),
    computePay(from, to),
  ]);
  const days = check(series, "analysis") as { bags: number; revenue: number }[];
  const revenueP = sumP(days.map((d) => toP(d.revenue)));
  const bags = days.reduce((a, d) => a + Number(d.bags), 0);
  const costs: Record<string, number> = { film: order.cost };
  for (const e of expenses) costs[String(e.category)] = fromP(toP(costs[String(e.category)] ?? 0) + toP(e.amount));
  const tripFuelP = sumP(fuel.map((f) => toP(f.fuel_amount)));
  if (tripFuelP) costs.fuel = fromP(toP(costs.fuel ?? 0) + tripFuelP);
  const payP = sumP(pay.map((l) => toP(l.earned)));
  if (payP) costs.pay = fromP(payP);
  const costP = sumP(Object.values(costs).map(toP));
  const profitP = revenueP - costP;
  return {
    from,
    to,
    days: daysBetween(from, to) + 1,
    running: !order.endedOn,
    revenue: fromP(revenueP),
    bags,
    costs,
    cost: fromP(costP),
    profit: fromP(profitP),
    margin: revenueP > 0 ? Math.round((profitP / revenueP) * 1000) / 10 : null,
    costPerBag: bags > 0 ? fromP(Math.round(costP / bags)) : null,
    bagsPerRoll: order.used > 0 ? Math.round(order.bags / order.used) : null,
  };
}

export async function cycles() {
  const orders = (await listRollOrders()).filter((o) => o.startedOn).slice(0, 8);
  type Cycle = { order: RollOrder } & Awaited<ReturnType<typeof cycleProfit>>;
  const out: Cycle[] = [];
  for (const o of orders) out.push({ order: o, ...(await cycleProfit(o)) });
  // Compare each cycle with the one before it (orders are newest first).
  return out.map((c, i) => {
    const prev = out[i + 1];
    return {
      ...c,
      change: prev && prev.profit !== 0 ? Math.round(((c.profit - prev.profit) / Math.abs(prev.profit)) * 1000) / 10 : null,
    };
  });
}

/** Yield check for a production entry: bags per roll compared with the usual. */
export async function yieldWarning(qty: number, rolls: number) {
  if (!(rolls > 0)) return "";
  const recent = check(
    await db().from("production_entries").select("qty, rolls_used").is("deleted_at", null).gt("rolls_used", 0).order("created_at", { ascending: false }).limit(30),
    "production"
  ) as { qty: number; rolls_used: number }[];
  const prior = recent.slice(1); // the entry just saved is the newest
  if (prior.length < 3) return "";
  const usual = prior.reduce((a, r) => a + Number(r.qty), 0) / prior.reduce((a, r) => a + Number(r.rolls_used), 0);
  const pct = Number((await getSettings()).yield_warning_pct) || 80;
  const now = qty / rolls;
  return now < (usual * pct) / 100
    ? `Only ${Math.round(now)} bags per roll. The usual is about ${Math.round(usual)}. Check the machine or the film.`
    : "";
}
