import "server-only";
import { db } from "@/lib/supabase/admin";
import type { Staff } from "@/lib/auth";
import { audit, check, dateIn, fromP, listMgmtProducts, MgmtError, moneyIn, qtyIn, sumP, textIn, toP } from "./common";

type Rows = Record<string, unknown>[];
const addTo = (m: Map<string, number>, k: string, n: number) => m.set(k, (m.get(k) ?? 0) + n);

/**
 * What the office should have at the end of a day.
 *  cash  = cash left at the last close + cash handed in from returned trips + cash from other sales + cash debt payments
 *          − fuel, expenses and staff pay paid from the office − cash taken to the bank
 *  momo  = MoMo received − MoMo paid out (shown separately; it is in the phone, not the drawer)
 *  stock = last counted stock + produced − loaded onto trips + returned from trips − other sales − damaged
 */
export async function computeClose(dateInput: unknown) {
  const date = dateIn(dateInput);
  const [products, closeRes, prevRes, tripsRes, salesRes, payRes, prodRes, dmgRes, expRes, wageRes, depRes] = await Promise.all([
    listMgmtProducts(),
    db().from("daily_closes").select("*").eq("close_date", date).maybeSingle(),
    db().from("daily_closes").select("close_date, cash_counted").lt("close_date", date).order("close_date", { ascending: false }).limit(1).maybeSingle(),
    db().from("trips").select("id, status, cash_handed, momo_handed, fuel_amount, fuel_source, loads:trip_loads(product_id, qty_loaded, qty_returned)").eq("trip_date", date).is("deleted_at", null),
    db().from("sales").select("channel, product_id, qty, paid_cash, paid_momo, credit").eq("sale_date", date).is("deleted_at", null),
    db().from("customer_payments").select("amount, method").eq("pay_date", date).is("deleted_at", null),
    db().from("production_entries").select("product_id, qty").eq("prod_date", date).is("deleted_at", null),
    db().from("damages").select("product_id, qty").eq("damage_date", date).is("deleted_at", null),
    db().from("expenses").select("amount, paid_from").eq("exp_date", date).is("deleted_at", null),
    db().from("worker_payments").select("amount, method").eq("pay_date", date).is("deleted_at", null),
    db().from("bank_deposits").select("amount, source").eq("dep_date", date).is("deleted_at", null),
  ]);
  // Tables from the later update: if not created yet, count them as empty.
  const soft = (r: { data: unknown; error: { message: string } | null }) => (r.error && /does not exist|Could not find/i.test(r.error.message) ? [] : (check(r as never, "money") as Rows));
  const expenses = soft(expRes);
  const wages = soft(wageRes);
  const deposits = soft(depRes);
  const closed = check(closeRes, "close") as Record<string, unknown> | null;
  const prev = check(prevRes, "close") as { close_date: string; cash_counted: number } | null;
  const trips = check(tripsRes, "trip") as unknown as Rows;
  const sales = check(salesRes, "sale") as Rows;
  const payments = check(payRes, "payment") as Rows;
  const produced = check(prodRes, "production") as Rows;
  const damaged = check(dmgRes, "damage") as Rows;

  const tripsOut = trips.filter((t) => t.status === "out").length;
  const returned = trips.filter((t) => t.status === "returned");
  const otherSales = sales.filter((s) => s.channel !== "trip");

  const cash = {
    /** Cash left in the office at the last close (carried over). */
    opening: prev ? Number(prev.cash_counted) : 0,
    trips: fromP(sumP(returned.map((t) => toP(t.cash_handed)))),
    sales: fromP(sumP(otherSales.map((s) => toP(s.paid_cash)))),
    debtPaid: fromP(sumP(payments.filter((p) => p.method === "cash").map((p) => toP(p.amount)))),
    fuel: fromP(sumP(trips.filter((t) => t.fuel_source === "office").map((t) => toP(t.fuel_amount)))),
    expenses: fromP(sumP(expenses.filter((e) => e.paid_from === "office_cash").map((e) => toP(e.amount)))),
    wages: fromP(sumP(wages.filter((w) => w.method === "cash").map((w) => toP(w.amount)))),
    banked: fromP(sumP(deposits.filter((d) => d.source === "office_cash").map((d) => toP(d.amount)))),
  };
  const cashExpected = fromP(
    toP(cash.opening) + toP(cash.trips) + toP(cash.sales) + toP(cash.debtPaid) - toP(cash.fuel) - toP(cash.expenses) - toP(cash.wages) - toP(cash.banked)
  );
  const momo = {
    received: fromP(
      sumP(returned.map((t) => toP(t.momo_handed))) +
        sumP(otherSales.map((s) => toP(s.paid_momo))) +
        sumP(payments.filter((p) => p.method === "momo").map((p) => toP(p.amount)))
    ),
    paidOut: fromP(
      sumP(expenses.filter((e) => e.paid_from === "momo").map((e) => toP(e.amount))) +
        sumP(wages.filter((w) => w.method === "momo").map((w) => toP(w.amount))) +
        sumP(deposits.filter((d) => d.source === "momo").map((d) => toP(d.amount)))
    ),
  };
  const momoExpected = fromP(toP(momo.received) - toP(momo.paidOut));
  const creditGiven = fromP(sumP(sales.map((s) => toP(s.credit))));

  // Stock movements per product
  const mv = { produced: new Map<string, number>(), loaded: new Map<string, number>(), back: new Map<string, number>(), sold: new Map<string, number>(), damaged: new Map<string, number>() };
  for (const r of produced) addTo(mv.produced, String(r.product_id), Number(r.qty));
  for (const t of trips)
    for (const l of (t.loads as Rows) ?? []) {
      addTo(mv.loaded, String(l.product_id), Number(l.qty_loaded));
      if (t.status === "returned") addTo(mv.back, String(l.product_id), Number(l.qty_returned));
    }
  for (const s of otherSales) addTo(mv.sold, String(s.product_id), Number(s.qty));
  for (const d of damaged) addTo(mv.damaged, String(d.product_id), Number(d.qty));

  let opening = new Map<string, number>();
  if (prev) {
    const rows = check(await db().from("daily_stock").select("product_id, counted").eq("close_date", prev.close_date), "stock") as Rows;
    opening = new Map(rows.map((r) => [String(r.product_id), Number(r.counted)]));
  }
  let counted = new Map<string, number>();
  if (closed) {
    const rows = check(await db().from("daily_stock").select("product_id, counted").eq("close_date", date), "stock") as Rows;
    counted = new Map(rows.map((r) => [String(r.product_id), Number(r.counted)]));
  }
  const g = (m: Map<string, number>, k: string) => m.get(k) ?? 0;
  const stock = products
    // Products on sale, plus any "coming soon" product that already has stock or movement.
    .filter((p) => p.status === "available" || opening.has(p.id) || Object.values(mv).some((m) => m.has(p.id)))
    .map((p) => {
      const movement = g(mv.produced, p.id) - g(mv.loaded, p.id) + g(mv.back, p.id) - g(mv.sold, p.id) - g(mv.damaged, p.id);
      return {
        productId: p.id,
        name: p.name,
        opening: prev ? g(opening, p.id) : null,
        produced: g(mv.produced, p.id),
        loaded: g(mv.loaded, p.id),
        returned: g(mv.back, p.id),
        sold: g(mv.sold, p.id),
        damaged: g(mv.damaged, p.id),
        /** null on the very first close: that count becomes the starting point. */
        expected: prev ? g(opening, p.id) + movement : null,
        counted: closed ? g(counted, p.id) : null,
      };
    });

  return {
    date,
    firstClose: !prev,
    previousClose: prev?.close_date ?? null,
    tripsOut,
    cash,
    cashExpected,
    momo,
    momoExpected,
    creditGiven,
    stock,
    closed: closed
      ? {
          cashCounted: Number(closed.cash_counted),
          cashDifference: fromP(toP(closed.cash_counted) - toP(closed.cash_expected)),
          note: String(closed.note ?? ""),
          closedAt: String(closed.closed_at),
        }
      : null,
  };
}

export async function saveClose(actor: Staff, b: Record<string, unknown>) {
  const fig = await computeClose(b.date);
  if (fig.closed) throw new MgmtError("This day is already closed.", 409);
  if (fig.tripsOut > 0)
    throw new MgmtError(`${fig.tripsOut} vehicle${fig.tripsOut > 1 ? "s are" : " is"} still out for this day. Record the return first.`);
  const { data: later } = await db().from("daily_closes").select("close_date").gt("close_date", fig.date).limit(1).maybeSingle();
  if (later) throw new MgmtError(`A later day (${later.close_date}) is already closed. Days must be closed in order.`);

  const cashP = moneyIn(b.cashCounted, "cash counted", { allowEmpty: false });
  const diffP = cashP - toP(fig.cashExpected);
  const note = textIn(b.note, 500);
  const countedIn = new Map<string, number>();
  for (const s of Array.isArray(b.stock) ? (b.stock as Record<string, unknown>[]) : [])
    countedIn.set(String(s.productId), qtyIn(s.counted, "bags counted"));
  const missing = fig.stock.filter((s) => !countedIn.has(s.productId));
  if (missing.length) throw new MgmtError(`Enter the bags counted for ${missing.map((m) => m.name).join(", ")}.`);
  const stockOff = fig.stock.filter((s) => s.expected !== null && s.expected !== countedIn.get(s.productId));
  if ((diffP !== 0 || stockOff.length) && note.length < 3)
    throw new MgmtError("The count doesn’t match what was expected. Write a short note explaining why.");

  check(
    await db().from("daily_closes").insert({
      close_date: fig.date,
      cash_expected: fig.cashExpected,
      cash_counted: fromP(cashP),
      momo_expected: fig.momoExpected,
      note,
      closed_by: actor.id,
    }),
    "close"
  );
  const ins = await db()
    .from("daily_stock")
    .insert(fig.stock.map((s) => ({ close_date: fig.date, product_id: s.productId, expected: s.expected ?? countedIn.get(s.productId)!, counted: countedIn.get(s.productId)! })));
  if (ins.error) {
    await db().from("daily_closes").delete().eq("close_date", fig.date);
    check(ins, "stock count");
  }
  const after = await computeClose(fig.date);
  const diffText = diffP === 0 ? "cash correct" : diffP > 0 ? `cash GHC ${fromP(diffP).toFixed(2)} over` : `cash GHC ${fromP(-diffP).toFixed(2)} short`;
  await audit(actor, "close", "day", fig.date, `Closed ${fig.date}: ${diffText}${stockOff.length ? `, stock differs for ${stockOff.length} product(s)` : ""}`, null, after);
  return after;
}

/** Admin only: undo a close (for example to fix a mistake), the latest day first. */
export async function reopenDay(actor: Staff, dateInput: unknown, reason: unknown) {
  const date = dateIn(dateInput);
  const why = textIn(reason, 300);
  if (why.length < 3) throw new MgmtError("Write why the day is being reopened.");
  const { data: later } = await db().from("daily_closes").select("close_date").gt("close_date", date).limit(1).maybeSingle();
  if (later) throw new MgmtError(`Reopen ${later.close_date} first (the latest closed day).`);
  const before = await computeClose(date);
  if (!before.closed) throw new MgmtError("This day is not closed.");
  check(await db().from("daily_closes").delete().eq("close_date", date), "close");
  await audit(actor, "update", "day", date, `Reopened ${date}: ${why}`, before, null);
}
