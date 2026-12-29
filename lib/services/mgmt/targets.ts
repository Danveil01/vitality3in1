import "server-only";
import { db } from "@/lib/supabase/admin";
import type { Staff } from "@/lib/auth";
import { all, audit, check, daysBetween, fromP, ghanaToday, MgmtError, monthEnd, monthIn, moneyIn, textIn, toP } from "./common";

export type Level = { pct: number; bonus: number };
export type TargetProgress = {
  id: string;
  month: string;
  kind: "worker" | "vehicle";
  workerId: string | null;
  vehicleId: string | null;
  name: string;
  measure: "bags" | "money";
  target: number;
  levels: Level[];
  note: string;
  actual: number;
  pct: number;
  /** Where the month is heading at today's pace. */
  projected: number;
  reached: Level | null;
  next: Level | null;
  bonus: number;
  /** For vehicle targets: how the bonus is shared between its drivers (by bags sold). */
  shares: { workerId: string; name: string; bags: number; amount: number }[];
};

type MonthTrip = { trip_date: string; vehicle_id: string; driver_id: string; mate_id: string | null; bags: number; revenueP: number };

/** Returned trips of a month with bags sold and money brought in (paid + credit). */
export async function monthTrips(month: string): Promise<MonthTrip[]> {
  const to = monthEnd(month);
  const trips = await all(
    () =>
      db()
        .from("trips")
        .select("id, trip_date, vehicle_id, driver_id, mate_id, expected_handed, loads:trip_loads(qty_loaded, qty_returned, qty_damaged)")
        .eq("status", "returned")
        .is("deleted_at", null)
        .gte("trip_date", month)
        .lte("trip_date", to)
        .order("id"),
    "trip"
  );
  if (!trips.length) return [];
  const credit = await all(
    () => db().from("sales").select("trip_id, credit").not("trip_id", "is", null).is("deleted_at", null).gte("sale_date", month).lte("sale_date", to).order("id"),
    "sale"
  );
  const creditBy = new Map<string, number>();
  for (const c of credit) creditBy.set(String(c.trip_id), (creditBy.get(String(c.trip_id)) ?? 0) + toP(c.credit));
  return trips.map((t) => ({
    trip_date: String(t.trip_date),
    vehicle_id: String(t.vehicle_id),
    driver_id: String(t.driver_id),
    mate_id: (t.mate_id as string) ?? null,
    bags: ((t.loads as Record<string, number>[]) ?? []).reduce((a, l) => a + l.qty_loaded - l.qty_returned - l.qty_damaged, 0),
    revenueP: toP(t.expected_handed) + (creditBy.get(String(t.id)) ?? 0),
  }));
}

function cleanLevels(v: unknown): Level[] {
  if (!Array.isArray(v) || v.length === 0) throw new MgmtError("Add at least one bonus level (for example 100% → GHC 50).");
  if (v.length > 5) throw new MgmtError("Use at most 5 bonus levels.");
  const levels = v.map((l) => {
    const pct = Math.round(Number((l as Level).pct));
    if (!Number.isFinite(pct) || pct < 50 || pct > 300) throw new MgmtError("Each level must be between 50% and 300% of the target.");
    return { pct, bonus: fromP(moneyIn((l as Level).bonus, "the bonus", { allowEmpty: false })) };
  });
  levels.sort((a, b) => a.pct - b.pct);
  for (let i = 1; i < levels.length; i++) {
    if (levels[i].pct === levels[i - 1].pct) throw new MgmtError("Two levels have the same %.");
    if (levels[i].bonus <= levels[i - 1].bonus) throw new MgmtError("A higher level must give a bigger bonus.");
  }
  return levels;
}

async function monthClosed(month: string) {
  const { data } = await db().from("pay_months").select("pay_month").eq("pay_month", month).maybeSingle();
  return !!data;
}

export async function listTargets(monthInput: unknown): Promise<TargetProgress[]> {
  const month = monthIn(monthInput);
  const [rowsRes, trips, workers, vehicles] = await Promise.all([
    db().from("targets").select("*").eq("month", month).order("created_at"),
    monthTrips(month),
    db().from("workers").select("id, full_name"),
    db().from("vehicles").select("id, code"),
  ]);
  const rows = check(rowsRes, "target") as Record<string, unknown>[];
  const wName = new Map((workers.data ?? []).map((w) => [w.id, w.full_name as string]));
  const vName = new Map((vehicles.data ?? []).map((v) => [v.id, v.code as string]));

  // Pace: how far into the month we are.
  const today = ghanaToday();
  const end = monthEnd(month);
  const daysInMonth = daysBetween(month, end) + 1;
  const elapsed = today < month ? 0 : today > end ? daysInMonth : daysBetween(month, today) + 1;

  return rows.map((r) => {
    const kind: "worker" | "vehicle" = r.worker_id ? "worker" : "vehicle";
    const id = String(r.worker_id ?? r.vehicle_id);
    const mine = trips.filter((t) => (kind === "worker" ? t.driver_id === id || t.mate_id === id : t.vehicle_id === id));
    const measure = r.measure as "bags" | "money";
    const actual = measure === "bags" ? mine.reduce((a, t) => a + t.bags, 0) : fromP(mine.reduce((a, t) => a + t.revenueP, 0));
    const target = Number(r.target);
    const pct = target > 0 ? Math.floor((actual / target) * 1000) / 10 : 0;
    const levels = (r.levels as Level[]) ?? [];
    const reached = [...levels].reverse().find((l) => pct >= l.pct) ?? null;
    const next = levels.find((l) => pct < l.pct) ?? null;
    const bonus = reached?.bonus ?? 0;

    // A vehicle's bonus is shared between the drivers who drove it, by bags they sold.
    let shares: TargetProgress["shares"] = [];
    if (kind === "vehicle" && bonus > 0) {
      const byDriver = new Map<string, number>();
      for (const t of mine) byDriver.set(t.driver_id, (byDriver.get(t.driver_id) ?? 0) + t.bags);
      const totalBags = [...byDriver.values()].reduce((a, b) => a + b, 0);
      const bonusP = toP(bonus);
      let given = 0;
      const list = [...byDriver.entries()].sort((a, b) => b[1] - a[1]);
      shares = list.map(([workerId, bags], i) => {
        // The last share takes the rounding remainder, so the parts add up exactly.
        const p = i === list.length - 1 ? bonusP - given : Math.floor((bonusP * bags) / Math.max(1, totalBags));
        given += p;
        return { workerId, name: wName.get(workerId) ?? "?", bags, amount: fromP(p) };
      });
    }
    return {
      id: String(r.id),
      month,
      kind,
      workerId: (r.worker_id as string) ?? null,
      vehicleId: (r.vehicle_id as string) ?? null,
      name: kind === "worker" ? wName.get(id) ?? "?" : vName.get(id) ?? "?",
      measure,
      target,
      levels,
      note: String(r.note ?? ""),
      actual,
      pct,
      projected: elapsed > 0 ? Math.round((actual / elapsed) * daysInMonth * 100) / 100 : 0,
      reached,
      next,
      bonus,
      shares,
    };
  });
}

/** Bonus each worker has earned for a month, with where it came from. */
export async function bonusesFor(month: string) {
  const map = new Map<string, { label: string; amount: number }[]>();
  const add = (w: string, label: string, amount: number) => {
    if (amount <= 0) return;
    map.set(w, [...(map.get(w) ?? []), { label, amount }]);
  };
  for (const t of await listTargets(month)) {
    if (t.kind === "worker" && t.workerId) add(t.workerId, `Target ${t.reached?.pct}% reached`, t.bonus);
    for (const s of t.shares) add(s.workerId, `${t.name} target ${t.reached?.pct}% (share)`, s.amount);
  }
  return map;
}

export async function saveTarget(actor: Staff, b: Record<string, unknown>) {
  const month = monthIn(b.month);
  if (await monthClosed(month)) throw new MgmtError("Pay for this month is already closed, so its targets can’t change.");
  const measure = String(b.measure ?? "bags");
  if (measure !== "bags" && measure !== "money") throw new MgmtError("Choose bags or money.");
  const target = measure === "bags" ? Number(b.target) : fromP(moneyIn(b.target, "the target", { allowEmpty: false }));
  if (!(target > 0) || (measure === "bags" && !Number.isInteger(target))) throw new MgmtError("Enter the target.");
  const f = { month, measure, target, levels: cleanLevels(b.levels), note: textIn(b.note, 300) };

  if (b.id) {
    const before = check(await db().from("targets").select("*").eq("id", String(b.id)).maybeSingle(), "target");
    if (!before) throw new MgmtError("Target not found.", 404);
    if ((before as Record<string, unknown>).month !== month) throw new MgmtError("A target can’t be moved to another month. Create a new one.");
    const after = check(await db().from("targets").update(f).eq("id", String(b.id)).select().single(), "target");
    await audit(actor, "update", "target", String(b.id), `Changed target for ${month.slice(0, 7)}`, before, after);
    return after;
  }
  const workerId = b.workerId ? String(b.workerId) : null;
  const vehicleId = b.vehicleId ? String(b.vehicleId) : null;
  if (!workerId === !vehicleId) throw new MgmtError("Choose a driver or a vehicle.");
  const { data: exists } = await db()
    .from("targets")
    .select("id")
    .eq("month", month)
    .eq(workerId ? "worker_id" : "vehicle_id", (workerId ?? vehicleId)!)
    .maybeSingle();
  if (exists) throw new MgmtError("There is already a target for this month. Edit it instead.");
  const row = check(await db().from("targets").insert({ ...f, worker_id: workerId, vehicle_id: vehicleId, created_by: actor.id }).select().single(), "target") as Record<string, unknown>;
  await audit(actor, "create", "target", String(row.id), `Set ${measure} target ${target} for ${month.slice(0, 7)}`, null, row);
  return row;
}

export async function removeTarget(actor: Staff, id: string) {
  const before = check(await db().from("targets").select("*").eq("id", id).maybeSingle(), "target") as Record<string, unknown> | null;
  if (!before) throw new MgmtError("Target not found.", 404);
  if (await monthClosed(String(before.month))) throw new MgmtError("Pay for this month is already closed.");
  check(await db().from("targets").delete().eq("id", id), "target");
  await audit(actor, "delete", "target", id, `Removed target for ${String(before.month).slice(0, 7)}`, before, null);
}

/** Copy last month's targets into a new month (a quick start for the admin). */
export async function copyTargets(actor: Staff, toMonthInput: unknown) {
  const to = monthIn(toMonthInput);
  const prev = new Date(to + "T12:00:00Z");
  prev.setUTCMonth(prev.getUTCMonth() - 1);
  const from = prev.toISOString().slice(0, 7) + "-01";
  if (await monthClosed(to)) throw new MgmtError("Pay for this month is already closed.");
  const [srcRes, existingRes] = await Promise.all([
    db().from("targets").select("*").eq("month", from),
    db().from("targets").select("worker_id, vehicle_id").eq("month", to),
  ]);
  const src = check(srcRes, "target") as Record<string, unknown>[];
  const existing = check(existingRes, "target") as Record<string, unknown>[];
  const have = new Set(existing.map((e) => String(e.worker_id ?? e.vehicle_id)));
  const rows = src
    .filter((t) => !have.has(String(t.worker_id ?? t.vehicle_id)))
    .map((t) => ({ month: to, worker_id: t.worker_id, vehicle_id: t.vehicle_id, measure: t.measure, target: t.target, levels: t.levels, note: t.note, created_by: actor.id }));
  if (!rows.length) throw new MgmtError("Nothing to copy: last month has no targets, or they already exist.");
  check(await db().from("targets").insert(rows), "target");
  await audit(actor, "create", "target", to, `Copied ${rows.length} targets from ${from.slice(0, 7)}`);
  return { copied: rows.length };
}
