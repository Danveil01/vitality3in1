import "server-only";
import { db } from "@/lib/supabase/admin";
import { addDays, all, check, daysBetween, fromP, ghanaToday, MgmtError, monthEnd, sumP, toP } from "./common";
import { listRollOrders } from "./money";
import { listTargets } from "./targets";

type Day = { day: string; bags: number; revenue: number; returned: number; damaged: number };
type Row = { key: string; label: string; bags: number; revenue: number };

async function series(from: string, to: string): Promise<Day[]> {
  const rows = check(await db().rpc("mgmt_series", { p_from: from, p_to: to }), "analysis") as Record<string, unknown>[];
  return rows.map((r) => ({ day: String(r.day), bags: Number(r.bags), revenue: Number(r.revenue), returned: Number(r.returned), damaged: Number(r.damaged) }));
}
async function breakdown(from: string, to: string, dim: string): Promise<Row[]> {
  const rows = check(await db().rpc("mgmt_breakdown", { p_from: from, p_to: to, p_dim: dim }), "analysis") as Record<string, unknown>[];
  return rows.map((r) => ({ key: String(r.key), label: String(r.label), bags: Number(r.bags), revenue: Number(r.revenue) }));
}

const total = (d: Day[], from: string, to: string) => {
  const inRange = d.filter((x) => x.day >= from && x.day <= to);
  return { bags: inRange.reduce((a, x) => a + x.bags, 0), revenue: fromP(sumP(inRange.map((x) => toP(x.revenue)))) };
};
/** % change, or null when there is nothing to compare with. */
const growth = (now: number, before: number) => (before > 0 ? Math.round(((now - before) / before) * 1000) / 10 : null);
const shiftMonth = (d: string, n: number) => {
  const [y, m, day] = d.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1 + n, 1));
  const last = Number(monthEnd(t.toISOString().slice(0, 10)).slice(8));
  t.setUTCDate(Math.min(day, last));
  return t.toISOString().slice(0, 10);
};

/** Comparisons, trend, breakdowns, customer insight and warning signs. */
export async function analysis(opts: { from?: string; to?: string }) {
  const today = ghanaToday();
  const to = opts.to && /^\d{4}-\d{2}-\d{2}$/.test(opts.to) && opts.to <= today ? opts.to : today;
  const from = opts.from && /^\d{4}-\d{2}-\d{2}$/.test(opts.from) && opts.from <= to ? opts.from : addDays(to, -29);
  if (daysBetween(from, to) > 800) throw new MgmtError("Choose a shorter period (at most about 2 years).");

  // One read of daily totals covers every comparison: this year's period and the same time last year.
  const lyFrom = shiftMonth(today.slice(0, 7) + "-01", -12);
  const earliest = [from, addDays(today, -90), lyFrom].sort()[0];
  const days = await series(earliest, today);

  // ---- comparisons (like with like) ----
  const lastWeekSameDay = addDays(today, -7);
  const monthStart = today.slice(0, 7) + "-01";
  const dayOfMonth = Number(today.slice(8));
  const prevMonthStart = shiftMonth(monthStart, -1);
  const prevMonthSameDay = shiftMonth(today, -1);
  const lyStart = shiftMonth(monthStart, -12);
  const lySameDay = shiftMonth(today, -12);
  const tToday = total(days, today, today);
  const tLastWeek = total(days, lastWeekSameDay, lastWeekSameDay);
  const tMonth = total(days, monthStart, today);
  const tPrevMonth = total(days, prevMonthStart, prevMonthSameDay);
  const tLy = total(days, lyStart, lySameDay);
  const compare = {
    today: { ...tToday, vs: tLastWeek, growth: growth(tToday.revenue, tLastWeek.revenue), label: "Today vs the same day last week" },
    month: { ...tMonth, vs: tPrevMonth, growth: growth(tMonth.revenue, tPrevMonth.revenue), label: `This month (${dayOfMonth} days) vs the same days last month` },
    lastYear: { ...tMonth, vs: tLy, growth: growth(tMonth.revenue, tLy.revenue), label: "This month vs the same month last year" },
  };

  // ---- trend for the chosen period, with a 7-day average line ----
  const byDay = new Map(days.map((d) => [d.day, d]));
  const trend: { day: string; revenue: number; bags: number; avg7: number }[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const x = byDay.get(d);
    let s = 0;
    for (let k = 0; k < 7; k++) s += toP(byDay.get(addDays(d, -k))?.revenue ?? 0);
    trend.push({ day: d, revenue: x?.revenue ?? 0, bags: x?.bags ?? 0, avg7: fromP(Math.round(s / 7)) });
  }
  const period = total(days, from, to);
  const periodLen = daysBetween(from, to) + 1;
  const before = total(days, addDays(from, -periodLen), addDays(from, -1));

  // ---- breakdowns for the period ----
  const dims = ["channel", "product", "vehicle", "driver", "price_type", "town", "customer"] as const;
  const parts = await Promise.all(dims.map((d) => breakdown(from, to, d)));
  const breakdowns = Object.fromEntries(dims.map((d, i) => [d, d === "customer" ? parts[i].slice(0, 10) : parts[i]])) as Record<(typeof dims)[number], Row[]>;

  // ---- customers ----
  const insights = check(await db().rpc("customer_insights"), "customers") as Record<string, unknown>[];
  const cust = insights.map((c) => ({
    id: String(c.customer_id),
    name: String(c.name),
    phone: String(c.phone),
    kind: String(c.kind),
    bags: Number(c.bags),
    spent: Number(c.spent),
    visits: Number(c.visits),
    firstVisit: String(c.first_visit),
    lastVisit: String(c.last_visit),
    daysSince: daysBetween(String(c.last_visit), today),
  }));
  const top3p = cust.filter((c) => c.kind === "3p").slice(0, 5);
  const quiet = cust.filter((c) => c.visits >= 3 && c.daysSince >= 30).slice(0, 10);
  const newThisMonth = cust.filter((c) => c.firstVisit >= monthStart).length;

  // ---- warning signs ----
  const warnings: { level: "bad" | "watch"; text: string }[] = [];
  const week = (k: number) => total(days, addDays(today, -7 * (k + 1) + 1), addDays(today, -7 * k)).revenue;
  const [w0, w1, w2, w3] = [week(0), week(1), week(2), week(3)];
  if (w3 > 0 && w0 < w1 && w1 < w2 && w2 < w3) warnings.push({ level: "bad", text: `Sales have dropped 3 weeks in a row (GHC ${w3.toFixed(2)} → ${w0.toFixed(2)} a week).` });

  // vehicles: last 7 days vs their usual week (the 4 weeks before)
  const [vNow, vBefore] = await Promise.all([breakdown(addDays(today, -6), today, "vehicle"), breakdown(addDays(today, -34), addDays(today, -7), "vehicle")]);
  for (const v of vBefore) {
    const usual = v.bags / 4;
    const now = vNow.find((x) => x.key === v.key)?.bags ?? 0;
    if (usual >= 20 && now < usual * 0.75)
      warnings.push({ level: "watch", text: `${v.label} sold ${now} bags this week; it usually sells about ${Math.round(usual)}.` });
  }
  // returns rising
  const rate = (a: string, b: string) => {
    const r = days.filter((x) => x.day >= a && x.day <= b);
    const ret = r.reduce((s, x) => s + x.returned, 0);
    const sold = r.reduce((s, x) => s + x.bags, 0);
    return sold + ret > 0 ? ret / (sold + ret) : 0;
  };
  const rNow = rate(addDays(today, -6), today);
  const rBefore = rate(addDays(today, -34), addDays(today, -7));
  if (rNow - rBefore >= 0.1) warnings.push({ level: "watch", text: `More unsold bags are coming back: ${Math.round(rNow * 100)}% of loads this week (usually ${Math.round(rBefore * 100)}%).` });
  // cash shortages on trips
  const shorts = await all(
    () => db().from("trips").select("trip_date, cash_handed, momo_handed, expected_handed").eq("status", "returned").is("deleted_at", null).gte("trip_date", addDays(today, -13)).order("id"),
    "trip"
  );
  const shortIn = (a: string, b: string) =>
    fromP(sumP(shorts.filter((t) => String(t.trip_date) >= a && String(t.trip_date) <= b).map((t) => Math.max(0, toP(t.expected_handed) - toP(t.cash_handed) - toP(t.momo_handed)))));
  const sNow = shortIn(addDays(today, -6), today);
  const sBefore = shortIn(addDays(today, -13), addDays(today, -7));
  if (sNow > 0 && sNow > sBefore) warnings.push({ level: "bad", text: `Trip money short GHC ${sNow.toFixed(2)} this week (GHC ${sBefore.toFixed(2)} the week before).` });
  // big customers gone quiet
  for (const c of cust.slice(0, 10)) if (c.visits >= 3 && c.daysSince >= 14) warnings.push({ level: "watch", text: `${c.name}, one of the top customers, hasn’t bought for ${c.daysSince} days.` });
  // old debts
  const { data: owing } = await db().from("customer_balances").select("customer_id, balance").gt("balance", 0);
  const oldDebt = (owing ?? []).map((o) => ({ ...o, c: cust.find((c) => c.id === o.customer_id) })).filter((o) => o.c && o.c.daysSince >= 14);
  if (oldDebt.length)
    warnings.push({ level: "watch", text: `${oldDebt.length} customer${oldDebt.length > 1 ? "s owe" : " owes"} money for over 2 weeks (GHC ${fromP(sumP(oldDebt.map((o) => toP(o.balance)))).toFixed(2)}).` });

  // ---- cost per bag this month ----
  const [exp, fuel, orders, targets] = await Promise.all([
    all(() => db().from("expenses").select("amount").is("deleted_at", null).gte("exp_date", monthStart).lte("exp_date", today).order("id"), "expense"),
    all(() => db().from("trips").select("fuel_amount").is("deleted_at", null).gt("fuel_amount", 0).gte("trip_date", monthStart).lte("trip_date", today).order("id"), "trip"),
    listRollOrders(),
    listTargets(monthStart),
  ]);
  const inUse = orders.find((o) => o.status === "in_use") ?? orders.find((o) => o.status === "finished");
  const filmPerBagP = inUse && inUse.bags > 0 ? toP(inUse.cost) / inUse.bags : null;
  const otherP = sumP(exp.map((e) => toP(e.amount))) + sumP(fuel.map((f) => toP(f.fuel_amount)));
  const costPerBag = {
    film: filmPerBagP === null ? null : fromP(Math.round(filmPerBagP)),
    running: tMonth.bags > 0 ? fromP(Math.round(otherP / tMonth.bags)) : null,
    note: "Film = roll order cost ÷ bags made from it. Running = this month’s expenses and fuel ÷ bags sold. Staff pay is shown under Staff pay.",
  };

  return {
    from,
    to,
    compare,
    period: { ...period, growth: growth(period.revenue, before.revenue), days: periodLen, avgPerDay: fromP(Math.round(toP(period.revenue) / periodLen)) },
    trend,
    breakdowns,
    customers: { top: cust.slice(0, 10), top3p, quiet, newThisMonth, total: cust.length },
    warnings,
    costPerBag,
    targets,
  };
}
