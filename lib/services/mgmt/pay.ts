import "server-only";
import { db } from "@/lib/supabase/admin";
import type { Staff } from "@/lib/auth";
import { addDays, all, audit, check, dateIn, fromP, ghanaToday, MgmtError, moneyIn, monthEnd, monthIn, monthStart, textIn, toP } from "./common";
import { assertDayOpen } from "./days";
import { listWorkers, type Worker } from "./people";
import { bonusesFor } from "./targets";

export const PAY_TYPE_LABEL: Record<Worker["payType"], string> = {
  none: "Not set (trip commission only)",
  trip_commission: "Commission per bag (trips)",
  per_bags_produced: "Per bags produced",
  daily: "Daily money",
  monthly: "Monthly salary",
  mixed: "Mix (all that apply)",
};

export type PayLine = {
  worker: Pick<Worker, "id" | "fullName" | "job" | "payType" | "payout" | "active">;
  daysWorked: number;
  tripBags: number;
  commission: number;
  producedBags: number;
  productionPay: number;
  dailyPay: number;
  salary: number;
  bonus: number;
  bonusDetail: { label: string; amount: number }[];
  earned: number;
  paid: { chop: number; advance: number; month_end: number };
  paidTotal: number;
  balance: number;
  warning: string;
};

const counts = (t: Worker["payType"], part: "commission" | "production" | "daily" | "monthly") =>
  t === "mixed" ||
  (part === "commission" && (t === "trip_commission" || t === "none")) ||
  (part === "production" && t === "per_bags_produced") ||
  (part === "daily" && t === "daily") ||
  (part === "monthly" && t === "monthly");

/** Which days each worker worked: on a trip, producing, or marked present (absent/off marks remove a day). */
async function workedDays(from: string, to: string) {
  const [trips, prod, att] = await Promise.all([
    all(() => db().from("trips").select("trip_date, driver_id, mate_id").is("deleted_at", null).gte("trip_date", from).lte("trip_date", to).order("id"), "trip"),
    all(() => db().from("production_entries").select("prod_date, operator_id").is("deleted_at", null).not("operator_id", "is", null).gte("prod_date", from).lte("prod_date", to).order("id"), "production"),
    all(() => db().from("attendance").select("work_date, worker_id, status").gte("work_date", from).lte("work_date", to).order("work_date"), "attendance"),
  ]);
  const auto = new Map<string, Set<string>>();
  const add = (w: unknown, d: unknown) => {
    if (!w) return;
    const k = String(w);
    if (!auto.has(k)) auto.set(k, new Set());
    auto.get(k)!.add(String(d));
  };
  for (const t of trips) {
    add(t.driver_id, t.trip_date);
    add(t.mate_id, t.trip_date);
  }
  for (const p of prod) add(p.operator_id, p.prod_date);
  const days = new Map<string, Set<string>>();
  for (const [w, s] of auto) days.set(w, new Set(s));
  for (const a of att) {
    const w = String(a.worker_id);
    const d = String(a.work_date);
    if (!days.has(w)) days.set(w, new Set());
    if (a.status === "present") days.get(w)!.add(d);
    else if (!auto.get(w)?.has(d)) days.get(w)!.delete(d); // a trip or production always counts
  }
  return days;
}

/** Monthly salary for part of a month(s): each day is worth salary ÷ days in its month. */
function salaryFor(monthly: number, from: string, to: string) {
  if (!(monthly > 0) || to < from) return 0;
  let p = 0;
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const dim = Number(monthEnd(d).slice(8));
    p += toP(monthly) / dim;
  }
  return Math.round(p);
}

/**
 * Pay earned in a period. For a month it also counts bonuses and money already paid.
 * The current month counts salary only up to today ("earned so far").
 */
export async function computePay(fromInput: string, toInput: string, opts: { month?: string } = {}): Promise<PayLine[]> {
  const today = ghanaToday();
  const from = fromInput;
  const to = toInput > today ? today : toInput;
  const [workers, trips, prod, days, payments, bonuses] = await Promise.all([
    listWorkers(),
    all(
      () =>
        db()
          .from("trips")
          .select("driver_id, mate_id, driver_share, mate_share, loads:trip_loads(qty_loaded, qty_returned, qty_damaged)")
          .eq("status", "returned")
          .is("deleted_at", null)
          .gte("trip_date", from)
          .lte("trip_date", to)
          .order("id"),
      "trip"
    ),
    all(() => db().from("production_entries").select("operator_id, qty").is("deleted_at", null).not("operator_id", "is", null).gte("prod_date", from).lte("prod_date", to).order("id"), "production"),
    workedDays(from, to),
    opts.month
      ? all(() => db().from("worker_payments").select("worker_id, kind, amount").eq("pay_month", opts.month!).is("deleted_at", null).order("id"), "payment")
      : Promise.resolve([] as Record<string, unknown>[]),
    opts.month ? bonusesFor(opts.month) : Promise.resolve(new Map<string, { label: string; amount: number }[]>()),
  ]);

  const lines: PayLine[] = [];
  for (const w of workers) {
    let commissionP = 0;
    let tripBags = 0;
    for (const t of trips) {
      const sold = ((t.loads as Record<string, number>[]) ?? []).reduce((a, l) => a + l.qty_loaded - l.qty_returned - l.qty_damaged, 0);
      if (t.driver_id === w.id) {
        commissionP += toP(t.driver_share);
        tripBags += sold;
      } else if (t.mate_id === w.id) {
        commissionP += toP(t.mate_share);
        tripBags += sold;
      }
    }
    const producedBags = prod.filter((p) => p.operator_id === w.id).reduce((a, p) => a + Number(p.qty), 0);
    const daysWorked = days.get(w.id)?.size ?? 0;

    const c = counts(w.payType, "commission") ? commissionP : 0;
    const prodP = counts(w.payType, "production") ? Math.round((producedBags * toP(w.ratePer100Bags)) / 100) : 0;
    const dailyP = counts(w.payType, "daily") ? daysWorked * toP(w.dailyRate) : 0;
    const salaryP = counts(w.payType, "monthly") ? salaryFor(w.monthlySalary, from, to) : 0;
    const bonusDetail = bonuses.get(w.id) ?? [];
    const bonusP = bonusDetail.reduce((a, b) => a + toP(b.amount), 0);
    const earnedP = c + prodP + dailyP + salaryP + bonusP;

    const mine = payments.filter((p) => p.worker_id === w.id);
    const sumKind = (k: string) => mine.filter((p) => p.kind === k).reduce((a, p) => a + toP(p.amount), 0);
    const paid = { chop: fromP(sumKind("chop")), advance: fromP(sumKind("advance")), month_end: fromP(sumKind("month_end")) };
    const paidP = toP(paid.chop) + toP(paid.advance) + toP(paid.month_end);

    // Hide people with nothing at all this period (e.g. inactive and no history).
    if (!w.active && earnedP === 0 && paidP === 0) continue;

    let warning = "";
    if (w.payType === "none" && w.job !== "driver" && w.job !== "mate") warning = "Pay type not set";
    else if (w.payType === "mixed" && !(w.dailyRate || w.monthlySalary || w.ratePer100Bags) && commissionP === 0) warning = "Mixed pay but no rates set";
    else if (commissionP > 0 && !counts(w.payType, "commission")) warning = `Earned GHC ${fromP(commissionP).toFixed(2)} trip commission, not paid on this pay type`;

    lines.push({
      worker: { id: w.id, fullName: w.fullName, job: w.job, payType: w.payType, payout: w.payout, active: w.active },
      daysWorked,
      tripBags,
      commission: fromP(c),
      producedBags,
      productionPay: fromP(prodP),
      dailyPay: fromP(dailyP),
      salary: fromP(salaryP),
      bonus: fromP(bonusP),
      bonusDetail,
      earned: fromP(earnedP),
      paid,
      paidTotal: fromP(paidP),
      balance: fromP(earnedP - paidP),
      warning,
    });
  }
  return lines.sort((a, b) => b.earned - a.earned || a.worker.fullName.localeCompare(b.worker.fullName));
}

async function closedMonth(month: string) {
  const { data } = await db().from("pay_months").select("pay_month, closed_at, summary").eq("pay_month", month).maybeSingle();
  return data;
}

export async function monthPay(monthInput: unknown) {
  const month = monthIn(monthInput);
  if (month > monthStart(ghanaToday())) throw new MgmtError("That month hasn’t started yet.");
  const closed = await closedMonth(month);
  const lines = await computePay(month, monthEnd(month), { month });
  const sum = (f: (l: PayLine) => number) => fromP(lines.reduce((a, l) => a + toP(f(l)), 0));
  return {
    month,
    isCurrent: month === monthStart(ghanaToday()),
    closed: closed ? { closedAt: String(closed.closed_at) } : null,
    lines,
    totals: { earned: sum((l) => l.earned), paid: sum((l) => l.paidTotal), balance: sum((l) => l.balance), bonus: sum((l) => l.bonus) },
  };
}

export async function workerPayments(workerId: string, monthInput: unknown) {
  const month = monthIn(monthInput);
  return check(
    await db().from("worker_payments").select("id, pay_date, kind, amount, method, purpose, created_at").eq("worker_id", workerId).eq("pay_month", month).is("deleted_at", null).order("created_at", { ascending: false }),
    "payment"
  );
}

/** Chop money (part of today's pay), an advance (from saved pay), or the month-end payout. */
export async function payWorker(actor: Staff, b: Record<string, unknown>) {
  const kind = String(b.kind ?? "");
  if (!["chop", "advance", "month_end"].includes(kind)) throw new MgmtError("Choose chop money, advance or month-end pay.");
  const date = dateIn(b.date);
  const month = kind === "month_end" ? monthIn(b.month) : monthStart(date);
  if (month > monthStart(ghanaToday())) throw new MgmtError("That month hasn’t started yet.");
  if (await closedMonth(month)) throw new MgmtError(`Pay for ${month.slice(0, 7)} is already closed.`);
  await assertDayOpen(date);

  const amountP = moneyIn(b.amount, "the amount", { allowEmpty: false });
  if (amountP <= 0) throw new MgmtError("Enter the amount.");
  const method = String(b.method ?? "cash");
  if (method !== "cash" && method !== "momo") throw new MgmtError("Choose cash or MoMo.");
  const purpose = textIn(b.purpose, 200);

  const line = (await computePay(month, monthEnd(month), { month })).find((l) => l.worker.id === String(b.workerId));
  if (!line) throw new MgmtError("Choose the worker.");
  const balanceP = toP(line.balance);
  if (amountP > balanceP) {
    const over = `${line.worker.fullName} has GHC ${fromP(Math.max(0, balanceP)).toFixed(2)} available.`;
    // Only the admin may lend beyond what was earned, and must say why.
    if (kind !== "advance") throw new MgmtError(`${over} Pay can’t be more than that.`);
    if (!actor.permissions.includes("settings:edit")) throw new MgmtError(`${over} Only the admin can give an advance beyond that.`, 403);
    if (purpose.length < 3) throw new MgmtError(`${over} Write the purpose for an advance beyond that.`);
  }

  const row = check(
    await db()
      .from("worker_payments")
      .insert({ pay_date: date, pay_month: month, worker_id: line.worker.id, kind, amount: fromP(amountP), method, purpose, created_by: actor.id })
      .select()
      .single(),
    "payment"
  ) as Record<string, unknown>;
  const label = { chop: "Chop money", advance: "Advance", month_end: "Month-end pay" }[kind];
  await audit(actor, "payment", "worker", line.worker.id, `${label} GHC ${fromP(amountP).toFixed(2)} to ${line.worker.fullName} (${method})`, { balance: line.balance }, row);
  return { payment: row, balance: fromP(balanceP - amountP) };
}

export async function removeWorkerPayment(actor: Staff, id: string) {
  const r = check(await db().from("worker_payments").select("*").eq("id", id).is("deleted_at", null).maybeSingle(), "payment") as Record<string, unknown> | null;
  if (!r) throw new MgmtError("Payment not found.", 404);
  if (await closedMonth(String(r.pay_month))) throw new MgmtError("Pay for this month is already closed.");
  await assertDayOpen(String(r.pay_date));
  check(await db().from("worker_payments").update({ deleted_at: new Date().toISOString() }).eq("id", id), "payment");
  await audit(actor, "delete", "worker_payment", id, `Removed ${r.kind} payment of GHC ${Number(r.amount).toFixed(2)}`, r, null);
}

/** Month end: freeze the month once everyone has been paid. */
export async function closePayMonth(actor: Staff, monthInput: unknown) {
  const pay = await monthPay(monthInput);
  if (pay.closed) throw new MgmtError("This month is already closed.");
  if (monthEnd(pay.month) > ghanaToday()) throw new MgmtError("A month can be closed on its last day or after.");
  const unpaid = pay.lines.filter((l) => toP(l.balance) > 0);
  if (unpaid.length) throw new MgmtError(`Still to pay: ${unpaid.map((l) => `${l.worker.fullName} GHC ${l.balance.toFixed(2)}`).join(", ")}.`);
  check(await db().from("pay_months").insert({ pay_month: pay.month, closed_by: actor.id, summary: { totals: pay.totals, lines: pay.lines } }), "pay month");
  await audit(actor, "close", "pay_month", pay.month, `Closed pay for ${pay.month.slice(0, 7)} (GHC ${pay.totals.earned.toFixed(2)} earned)`, null, pay.totals);
  return monthPay(pay.month);
}

export async function reopenPayMonth(actor: Staff, monthInput: unknown, reason: unknown) {
  const month = monthIn(monthInput);
  const why = textIn(reason, 300);
  if (why.length < 3) throw new MgmtError("Write why the month is being reopened.");
  const { data: later } = await db().from("pay_months").select("pay_month").gt("pay_month", month).limit(1).maybeSingle();
  if (later) throw new MgmtError(`Reopen ${String(later.pay_month).slice(0, 7)} first.`);
  check(await db().from("pay_months").delete().eq("pay_month", month), "pay month");
  await audit(actor, "update", "pay_month", month, `Reopened pay for ${month.slice(0, 7)}: ${why}`);
}

/* ---------------- attendance ---------------- */
export async function attendanceFor(dateInput: unknown) {
  const date = dateIn(dateInput);
  const [workers, trips, prod, marks] = await Promise.all([
    listWorkers(),
    db().from("trips").select("driver_id, mate_id, vehicle:vehicles(code)").eq("trip_date", date).is("deleted_at", null),
    db().from("production_entries").select("operator_id, qty").eq("prod_date", date).is("deleted_at", null),
    db().from("attendance").select("worker_id, status, note").eq("work_date", date),
  ]);
  const tripRows = check(trips, "trip") as unknown as Record<string, unknown>[];
  const prodRows = check(prod, "production") as Record<string, unknown>[];
  const markRows = check(marks, "attendance") as Record<string, unknown>[];
  return workers
    .filter((w) => w.active)
    .map((w) => {
      const trip = tripRows.find((t) => t.driver_id === w.id || t.mate_id === w.id);
      const made = prodRows.filter((p) => p.operator_id === w.id).reduce((a, p) => a + Number(p.qty), 0);
      const mark = markRows.find((m) => m.worker_id === w.id);
      const auto = trip ? `On ${String((trip.vehicle as { code?: string } | null)?.code ?? "a trip")}` : made ? `Produced ${made} bags` : "";
      const status = auto ? "present" : ((mark?.status as string) ?? "not_marked");
      return { workerId: w.id, name: w.fullName, job: w.job, auto, status, note: String(mark?.note ?? "") };
    });
}

export async function markAttendance(actor: Staff, b: Record<string, unknown>) {
  const date = dateIn(b.date);
  if (await closedMonth(monthStart(date))) throw new MgmtError("Pay for this month is already closed.");
  const workerId = String(b.workerId ?? "");
  const status = String(b.status ?? "");
  const rows = await attendanceFor(date);
  const row = rows.find((r) => r.workerId === workerId);
  if (!row) throw new MgmtError("Choose an active worker.");
  if (row.auto && status !== "present") throw new MgmtError(`${row.name} worked that day (${row.auto.toLowerCase()}).`);
  if (status === "clear") {
    check(await db().from("attendance").delete().eq("work_date", date).eq("worker_id", workerId), "attendance");
  } else {
    if (!["present", "absent", "off"].includes(status)) throw new MgmtError("Choose present, absent or day off.");
    check(
      await db().from("attendance").upsert({ work_date: date, worker_id: workerId, status, note: textIn(b.note, 200), created_by: actor.id }),
      "attendance"
    );
  }
  await audit(actor, "update", "attendance", `${date}:${workerId}`, `${row.name}: ${status} on ${date}`);
  return attendanceFor(date);
}
