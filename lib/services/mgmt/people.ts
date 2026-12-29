import "server-only";
import { db } from "@/lib/supabase/admin";
import type { Staff } from "@/lib/auth";
import { normalizeGhanaPhone } from "@/lib/validate";
import { audit, check, fromP, MgmtError, moneyIn, textIn } from "./common";

export type Vehicle = { id: string; code: string; kind: string; description: string; active: boolean };
export const PAY_TYPES = ["none", "trip_commission", "per_bags_produced", "daily", "monthly", "mixed"] as const;
export const PAYOUTS = ["month_end", "daily", "part"] as const;
export type Worker = {
  id: string;
  fullName: string;
  phone: string;
  job: string;
  active: boolean;
  notes: string;
  payType: (typeof PAY_TYPES)[number];
  dailyRate: number;
  monthlySalary: number;
  ratePer100Bags: number;
  payout: (typeof PAYOUTS)[number];
  idNumber: string;
  guarantor: string;
};

const VEHICLE_KINDS = ["truck", "motorbike", "tricycle", "other"];
const JOBS = ["driver", "mate", "operator", "other"];

export async function listVehicles(): Promise<Vehicle[]> {
  const rows = check(
    await db().from("vehicles").select("id, code, kind, description, active").is("deleted_at", null).order("code"),
    "vehicle"
  );
  return rows as Vehicle[];
}

export async function listWorkers(): Promise<Worker[]> {
  const rows = check(
    await db()
      .from("workers")
      .select("id, full_name, phone, job, active, notes, pay_type, daily_rate, monthly_salary, rate_per_100_bags, payout, id_number, guarantor")
      .is("deleted_at", null)
      .order("full_name"),
    "worker"
  ) as Record<string, unknown>[];
  return rows.map((r) => ({
    id: String(r.id),
    fullName: String(r.full_name),
    phone: String(r.phone ?? ""),
    job: String(r.job),
    active: !!r.active,
    notes: String(r.notes ?? ""),
    payType: (r.pay_type ?? "none") as Worker["payType"],
    dailyRate: Number(r.daily_rate ?? 0),
    monthlySalary: Number(r.monthly_salary ?? 0),
    ratePer100Bags: Number(r.rate_per_100_bags ?? 0),
    payout: (r.payout ?? "month_end") as Worker["payout"],
    idNumber: String(r.id_number ?? ""),
    guarantor: String(r.guarantor ?? ""),
  }));
}

function vehicleFields(b: Record<string, unknown>, partial: boolean) {
  const out: Record<string, unknown> = {};
  if (!partial || b.code !== undefined) {
    const code = textIn(b.code, 40).toUpperCase();
    if (code.length < 2) throw new MgmtError("Enter the vehicle number or name.");
    out.code = code;
  }
  if (!partial || b.kind !== undefined) {
    const kind = String(b.kind ?? "truck");
    if (!VEHICLE_KINDS.includes(kind)) throw new MgmtError("Choose the vehicle type.");
    out.kind = kind;
  }
  if (b.description !== undefined) out.description = textIn(b.description, 200);
  if (typeof b.active === "boolean") out.active = b.active;
  return out;
}

function workerFields(b: Record<string, unknown>, partial: boolean) {
  const out: Record<string, unknown> = {};
  if (!partial || b.fullName !== undefined) {
    const name = textIn(b.fullName, 120);
    if (name.length < 2) throw new MgmtError("Enter the worker’s name.");
    out.full_name = name;
  }
  if (!partial || b.job !== undefined) {
    const job = String(b.job ?? "driver");
    if (!JOBS.includes(job)) throw new MgmtError("Choose the job.");
    out.job = job;
  }
  if (b.phone !== undefined) {
    const raw = textIn(b.phone, 30);
    if (raw) {
      const phone = normalizeGhanaPhone(raw);
      if (!phone) throw new MgmtError("Enter a valid Ghana phone number, or leave it empty.");
      out.phone = phone;
    } else out.phone = "";
  }
  if (b.notes !== undefined) out.notes = textIn(b.notes, 500);
  if (typeof b.active === "boolean") out.active = b.active;
  if (b.payType !== undefined) {
    if (!(PAY_TYPES as readonly string[]).includes(String(b.payType))) throw new MgmtError("Choose how this person is paid.");
    out.pay_type = b.payType;
  }
  if (b.payout !== undefined) {
    if (!(PAYOUTS as readonly string[]).includes(String(b.payout))) throw new MgmtError("Choose when this person is paid.");
    out.payout = b.payout;
  }
  if (b.dailyRate !== undefined) out.daily_rate = fromP(moneyIn(b.dailyRate, "daily money"));
  if (b.monthlySalary !== undefined) out.monthly_salary = fromP(moneyIn(b.monthlySalary, "monthly salary"));
  if (b.ratePer100Bags !== undefined) out.rate_per_100_bags = fromP(moneyIn(b.ratePer100Bags, "pay per 100 bags"));
  if (b.idNumber !== undefined) out.id_number = textIn(b.idNumber, 60);
  if (b.guarantor !== undefined) out.guarantor = textIn(b.guarantor, 200);
  // A pay type needs its rate, otherwise the month-end pay would silently be zero.
  const type = out.pay_type as string | undefined;
  if (type === "daily" && !(Number(out.daily_rate ?? b.dailyRate) > 0)) throw new MgmtError("Enter the daily money for this person.");
  if (type === "monthly" && !(Number(out.monthly_salary ?? b.monthlySalary) > 0)) throw new MgmtError("Enter the monthly salary.");
  if (type === "per_bags_produced" && !(Number(out.rate_per_100_bags ?? b.ratePer100Bags) > 0))
    throw new MgmtError("Enter the pay per 100 bags produced.");
  return out;
}

export async function saveVehicle(actor: Staff, b: Record<string, unknown>) {
  const id = b.id ? String(b.id) : "";
  if (!id) {
    const row = check(await db().from("vehicles").insert(vehicleFields(b, false)).select().single(), "vehicle") as Vehicle;
    await audit(actor, "create", "vehicle", row.id, `Added vehicle ${row.code}`, null, row);
    return row;
  }
  const before = check(await db().from("vehicles").select("*").eq("id", id).is("deleted_at", null).maybeSingle(), "vehicle");
  if (!before) throw new MgmtError("Vehicle not found.", 404);
  const row = check(await db().from("vehicles").update(vehicleFields(b, true)).eq("id", id).select().single(), "vehicle") as Vehicle;
  await audit(actor, "update", "vehicle", id, `Changed vehicle ${row.code}`, before, row);
  return row;
}

export async function saveWorker(actor: Staff, b: Record<string, unknown>) {
  const id = b.id ? String(b.id) : "";
  if (!id) {
    const row = check(await db().from("workers").insert(workerFields(b, false)).select().single(), "worker") as Record<string, unknown>;
    await audit(actor, "create", "worker", String(row.id), `Added ${row.job} ${row.full_name}`, null, row);
    return row;
  }
  const before = check(await db().from("workers").select("*").eq("id", id).is("deleted_at", null).maybeSingle(), "worker");
  if (!before) throw new MgmtError("Worker not found.", 404);
  const row = check(await db().from("workers").update(workerFields(b, true)).eq("id", id).select().single(), "worker") as Record<string, unknown>;
  await audit(actor, "update", "worker", id, `Changed ${row.full_name}`, before, row);
  return row;
}

/** Soft delete: history (old trips) keeps the name, the person just disappears from the lists. */
export async function removePerson(actor: Staff, kind: "vehicle" | "worker", id: string) {
  const table = kind === "vehicle" ? "vehicles" : "workers";
  const col = kind === "vehicle" ? "vehicle_id" : "driver_id";
  const { count } = await db().from("trips").select("id", { count: "exact", head: true }).eq(col, id).eq("status", "out").is("deleted_at", null);
  if ((count ?? 0) > 0) throw new MgmtError(`This ${kind} is on a trip that hasn’t returned yet.`);
  const before = check(await db().from(table).select("*").eq("id", id).is("deleted_at", null).maybeSingle(), kind);
  if (!before) throw new MgmtError(`${kind === "vehicle" ? "Vehicle" : "Worker"} not found.`, 404);
  check(await db().from(table).update({ deleted_at: new Date().toISOString(), active: false }).eq("id", id), kind);
  await audit(actor, "delete", kind, id, `Removed ${kind} ${(before as Record<string, unknown>).code ?? (before as Record<string, unknown>).full_name}`, before, null);
}
