import "server-only";
import { db } from "@/lib/supabase/admin";
import type { Staff } from "@/lib/auth";
import { audit, check, dateIn, fromP, getSettings, listMgmtProducts, MgmtError, moneyIn, qtyIn, sumP, textIn, toP } from "./common";
import { assertDayOpen } from "./days";

export type TripLoad = { productId: string; loaded: number; returned: number; damaged: number };
export type Trip = {
  id: string;
  date: string;
  status: "out" | "returned";
  vehicle: { id: string; code: string };
  driver: { id: string; name: string };
  mate: { id: string; name: string } | null;
  fuelAmount: number;
  fuelSource: string;
  loads: TripLoad[];
  cashHanded: number | null;
  momoHanded: number | null;
  expectedHanded: number | null;
  difference: number | null;
  receivedBy: string;
  differenceNote: string;
  commissionTotal: number | null;
  driverShare: number | null;
  mateShare: number | null;
  notes: string;
  returnedAt: string | null;
  /** Sales recorded on the road for this trip. */
  recorded: { qty: Record<string, number>; paid: number; credit: number };
};

const SELECT =
  "id, trip_date, status, fuel_amount, fuel_source, cash_handed, momo_handed, expected_handed, received_by, difference_note, commission_total, driver_share, mate_share, notes, returned_at, " +
  "vehicle:vehicles(id, code), driver:workers!trips_driver_id_fkey(id, full_name), mate:workers!trips_mate_id_fkey(id, full_name), loads:trip_loads(product_id, qty_loaded, qty_returned, qty_damaged)";

const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));

async function recordedFor(tripIds: string[]) {
  const map = new Map<string, Trip["recorded"]>();
  if (!tripIds.length) return map;
  const rows = check(
    await db().from("sales").select("trip_id, product_id, qty, paid_cash, paid_momo, credit").in("trip_id", tripIds).is("deleted_at", null),
    "sale"
  ) as Record<string, unknown>[];
  for (const r of rows) {
    const t = map.get(String(r.trip_id)) ?? { qty: {}, paid: 0, credit: 0 };
    const pid = String(r.product_id);
    t.qty[pid] = (t.qty[pid] ?? 0) + Number(r.qty);
    t.paid = fromP(toP(t.paid) + toP(r.paid_cash) + toP(r.paid_momo));
    t.credit = fromP(toP(t.credit) + toP(r.credit));
    map.set(String(r.trip_id), t);
  }
  return map;
}

function toTrip(r: Record<string, unknown>, recorded: Trip["recorded"] | undefined): Trip {
  const v = r.vehicle as Record<string, unknown> | null;
  const d = r.driver as Record<string, unknown> | null;
  const m = r.mate as Record<string, unknown> | null;
  const cash = num(r.cash_handed);
  const momo = num(r.momo_handed);
  const expected = num(r.expected_handed);
  return {
    id: String(r.id),
    date: String(r.trip_date),
    status: r.status as Trip["status"],
    vehicle: { id: String(v?.id ?? ""), code: String(v?.code ?? "?") },
    driver: { id: String(d?.id ?? ""), name: String(d?.full_name ?? "?") },
    mate: m ? { id: String(m.id), name: String(m.full_name) } : null,
    fuelAmount: Number(r.fuel_amount ?? 0),
    fuelSource: String(r.fuel_source),
    loads: ((r.loads as Record<string, unknown>[]) ?? []).map((l) => ({
      productId: String(l.product_id),
      loaded: Number(l.qty_loaded),
      returned: Number(l.qty_returned),
      damaged: Number(l.qty_damaged),
    })),
    cashHanded: cash,
    momoHanded: momo,
    expectedHanded: expected,
    difference: cash === null || momo === null || expected === null ? null : fromP(toP(cash) + toP(momo) - toP(expected)),
    receivedBy: String(r.received_by ?? ""),
    differenceNote: String(r.difference_note ?? ""),
    commissionTotal: num(r.commission_total),
    driverShare: num(r.driver_share),
    mateShare: num(r.mate_share),
    notes: String(r.notes ?? ""),
    returnedAt: (r.returned_at as string) ?? null,
    recorded: recorded ?? { qty: {}, paid: 0, credit: 0 },
  };
}

export async function listTrips(opts: { date?: string; status?: "out" | "returned"; from?: string; to?: string; limit?: number } = {}) {
  let q = db().from("trips").select(SELECT).is("deleted_at", null).order("created_at", { ascending: false }).limit(Math.min(opts.limit ?? 300, 1000));
  if (opts.status) q = q.eq("status", opts.status);
  if (opts.date) q = q.eq("trip_date", opts.date);
  if (opts.from) q = q.gte("trip_date", opts.from);
  if (opts.to) q = q.lte("trip_date", opts.to);
  const rows = check(await q, "trip") as unknown as Record<string, unknown>[];
  const rec = await recordedFor(rows.map((r) => String(r.id)));
  return rows.map((r) => toTrip(r, rec.get(String(r.id))));
}

export async function getTrip(id: string) {
  const r = check(await db().from("trips").select(SELECT).eq("id", id).is("deleted_at", null).maybeSingle(), "trip") as unknown as Record<string, unknown> | null;
  if (!r) throw new MgmtError("Trip not found.", 404);
  return toTrip(r, (await recordedFor([id])).get(id));
}

async function activeWorker(id: string, label: string, jobs: string[]) {
  const { data } = await db().from("workers").select("id, full_name, job, active").eq("id", id).is("deleted_at", null).maybeSingle();
  if (!data || !data.active) throw new MgmtError(`Choose an active ${label}.`);
  if (!jobs.includes(data.job)) throw new MgmtError(`${data.full_name} is not set up as a ${label}.`);
  return data;
}

/** Load-out: a vehicle leaves with a driver (and maybe a mate) and bags. */
export async function createTrip(actor: Staff, b: Record<string, unknown>) {
  const date = dateIn(b.date);
  await assertDayOpen(date);
  const vehicleId = String(b.vehicleId ?? "");
  const { data: vehicle } = await db().from("vehicles").select("id, code, active").eq("id", vehicleId).is("deleted_at", null).maybeSingle();
  if (!vehicle || !vehicle.active) throw new MgmtError("Choose an active vehicle.");
  const driver = await activeWorker(String(b.driverId ?? ""), "driver", ["driver"]);
  const mateId = b.mateId ? String(b.mateId) : null;
  if (mateId === driver.id) throw new MgmtError("The mate can’t be the same person as the driver.");
  const mate = mateId ? await activeWorker(mateId, "mate", ["mate", "driver", "other"]) : null;

  const products = await listMgmtProducts();
  const raw = Array.isArray(b.loads) ? (b.loads as Record<string, unknown>[]) : [];
  const loads = new Map<string, number>();
  for (const l of raw) {
    const pid = String(l.productId ?? "");
    if (!products.some((p) => p.id === pid)) throw new MgmtError("Unknown product in the load.");
    const qty = qtyIn(l.qty, "bags loaded", { min: 0, max: 100_000 });
    if (qty > 0) loads.set(pid, (loads.get(pid) ?? 0) + qty);
  }
  if (!loads.size) throw new MgmtError("Enter how many bags were loaded.");

  const fuelP = moneyIn(b.fuelAmount, "fuel");
  const fuelSource = fuelP > 0 ? String(b.fuelSource ?? "office") : "none";
  if (!["none", "office", "station"].includes(fuelSource)) throw new MgmtError("Choose where the fuel money came from.");

  const trip = check(
    await db()
      .from("trips")
      .insert({
        trip_date: date,
        vehicle_id: vehicle.id,
        driver_id: driver.id,
        mate_id: mate?.id ?? null,
        fuel_amount: fromP(fuelP),
        fuel_source: fuelSource,
        notes: textIn(b.notes, 500),
        created_by: actor.id,
      })
      .select("id")
      .single(),
    "trip"
  ) as { id: string };

  const ins = await db()
    .from("trip_loads")
    .insert([...loads].map(([product_id, qty_loaded]) => ({ trip_id: trip.id, product_id, qty_loaded })));
  if (ins.error) {
    await db().from("trips").delete().eq("id", trip.id); // never leave a trip without its load
    check(ins, "load");
  }
  const full = await getTrip(trip.id);
  const bags = [...loads.values()].reduce((a, c) => a + c, 0);
  await audit(actor, "create", "trip", trip.id, `${vehicle.code} went out with ${driver.full_name}${mate ? ` and ${mate.full_name}` : ""}: ${bags} bags`, null, full);
  return full;
}

/** Money a trip brought in: what was paid + what was sold on credit. */
export const tripRevenue = (t: Trip) => fromP(toP(t.expectedHanded ?? 0) + toP(t.recorded.credit));
export const tripBags = (t: Trip) => t.loads.reduce((a, l) => a + l.loaded - l.returned - l.damaged, 0);

/** The numbers for a return, worked out the same way for the preview and for saving. */
export async function returnFigures(trip: Trip, returns: Record<string, { returned: number; damaged: number }>) {
  const products = await listMgmtProducts();
  const settings = await getSettings();
  let unrecordedP = 0;
  let commissionP = 0;
  let sold = 0;
  for (const l of trip.loads) {
    const r = returns[l.productId] ?? { returned: 0, damaged: 0 };
    if (r.returned + r.damaged > l.loaded) {
      const name = products.find((p) => p.id === l.productId)?.name ?? l.productId;
      throw new MgmtError(`${name}: returned + damaged (${r.returned + r.damaged}) is more than loaded (${l.loaded}).`);
    }
    const soldHere = l.loaded - r.returned - r.damaged;
    const recorded = trip.recorded.qty[l.productId] ?? 0;
    if (recorded > soldHere) {
      const name = products.find((p) => p.id === l.productId)?.name ?? l.productId;
      throw new MgmtError(`${name}: ${recorded} bags were recorded as sold on the road, but only ${soldHere} are missing from the vehicle.`);
    }
    const product = products.find((p) => p.id === l.productId);
    const price = product?.prices.normal;
    if (soldHere - recorded > 0 && (price === null || price === undefined))
      throw new MgmtError(`${product?.name ?? l.productId} has no normal price yet. Set it under Settings → Products.`);
    unrecordedP += (soldHere - recorded) * toP(price ?? 0);
    commissionP += soldHere * toP(product?.commissionPerUnit ?? 0);
    sold += soldHere;
  }
  const expectedP = toP(trip.recorded.paid) + unrecordedP;
  const driverPct = trip.mate ? Math.min(100, Math.max(0, Math.round(Number(settings.commission_split.driver)))) : 100;
  const driverP = Math.round((commissionP * driverPct) / 100);
  return {
    sold,
    expected: fromP(expectedP),
    commission: fromP(commissionP),
    driverShare: fromP(driverP),
    mateShare: trip.mate ? fromP(commissionP - driverP) : 0,
    driverPct,
  };
}

function parseReturns(b: Record<string, unknown>) {
  const out: Record<string, { returned: number; damaged: number }> = {};
  for (const r of Array.isArray(b.loads) ? (b.loads as Record<string, unknown>[]) : []) {
    out[String(r.productId)] = {
      returned: qtyIn(r.returned ?? 0, "bags returned"),
      damaged: qtyIn(r.damaged ?? 0, "damaged bags"),
    };
  }
  return out;
}

export async function previewReturn(id: string, b: Record<string, unknown>) {
  const trip = await getTrip(id);
  return returnFigures(trip, parseReturns(b));
}

/** The vehicle is back: count bags, take the money, work out commission. */
export async function returnTrip(actor: Staff, id: string, b: Record<string, unknown>) {
  const trip = await getTrip(id);
  if (trip.status !== "out") throw new MgmtError("This trip has already been returned.", 409);
  await assertDayOpen(trip.date);
  const returns = parseReturns(b);
  const fig = await returnFigures(trip, returns);
  const cashP = moneyIn(b.cash, "cash handed in", { allowEmpty: false });
  const momoP = moneyIn(b.momo, "MoMo handed in");
  const receivedBy = textIn(b.receivedBy, 120);
  if (receivedBy.length < 2) throw new MgmtError("Enter who received the money.");
  const diffP = cashP + momoP - toP(fig.expected);
  const note = textIn(b.differenceNote, 500);
  if (diffP < 0 && note.length < 3)
    throw new MgmtError(`The money is GHC ${fromP(-diffP).toFixed(2)} short. Write a short note explaining why.`);

  // Only one person can return a trip: the update only happens while it is still "out".
  const upd = check(
    await db()
      .from("trips")
      .update({
        status: "returned",
        cash_handed: fromP(cashP),
        momo_handed: fromP(momoP),
        expected_handed: fig.expected,
        received_by: receivedBy,
        difference_note: note,
        commission_total: fig.commission,
        driver_share: fig.driverShare,
        mate_share: trip.mate ? fig.mateShare : null,
        split_driver_pct: fig.driverPct,
        returned_at: new Date().toISOString(),
      })
      .eq("id", id)
      .eq("status", "out")
      .select("id"),
    "trip"
  ) as unknown[];
  if (!upd.length) throw new MgmtError("This trip has already been returned.", 409);

  const priceList = await listMgmtProducts();
  for (const l of trip.loads) {
    const r = returns[l.productId] ?? { returned: 0, damaged: 0 };
    const price = priceList.find((p) => p.id === l.productId)?.prices.normal ?? null;
    const res = await db()
      .from("trip_loads")
      .update({ qty_returned: r.returned, qty_damaged: r.damaged, price_at_return: price })
      .eq("trip_id", id)
      .eq("product_id", l.productId);
    if (res.error) {
      await db().from("trips").update({ status: "out", cash_handed: null, momo_handed: null, returned_at: null }).eq("id", id);
      check(res, "trip return");
    }
  }
  const after = await getTrip(id);
  const diffText = diffP === 0 ? "money correct" : diffP > 0 ? `GHC ${fromP(diffP).toFixed(2)} extra` : `GHC ${fromP(-diffP).toFixed(2)} short`;
  await audit(actor, "return", "trip", id, `${trip.vehicle.code} returned: ${fig.sold} bags sold, ${diffText}`, trip, after);
  return after;
}

/** Remove a trip entered by mistake (only while it is out and nothing was sold on it). */
export async function removeTrip(actor: Staff, id: string) {
  const trip = await getTrip(id);
  if (trip.status !== "out") throw new MgmtError("A returned trip can’t be removed. Ask the admin if something is wrong.");
  if (Object.keys(trip.recorded.qty).length) throw new MgmtError("Remove the sales recorded on this trip first.");
  await assertDayOpen(trip.date);
  check(await db().from("trips").update({ deleted_at: new Date().toISOString() }).eq("id", id).eq("status", "out"), "trip");
  await audit(actor, "delete", "trip", id, `Removed trip of ${trip.vehicle.code} (${trip.date})`, trip, null);
}

export const tripTotals = (trips: Trip[]) => ({
  out: trips.filter((t) => t.status === "out").length,
  handed: fromP(sumP(trips.map((t) => toP(t.cashHanded ?? 0) + toP(t.momoHanded ?? 0)))),
  commission: fromP(sumP(trips.map((t) => toP(t.commissionTotal ?? 0)))),
});
