import "server-only";
import { db } from "@/lib/supabase/admin";
import type { Staff } from "@/lib/auth";

/** A mistake the person can fix (shown to them as is). */
export class MgmtError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

/* ---------- money: always calculated in whole pesewas, so nothing is lost to rounding ---------- */
export const toP = (cedis: unknown): number => {
  const n = typeof cedis === "string" ? Number(cedis.replace(/,/g, "")) : Number(cedis ?? 0);
  if (!Number.isFinite(n)) return NaN;
  return Math.round(n * 100);
};
export const fromP = (p: number) => Math.round(p) / 100;
export const sumP = (list: number[]) => list.reduce((a, b) => a + b, 0);

/** A money amount typed by staff: 0 or more, at most GHC 10 million. */
export function moneyIn(v: unknown, label: string, { allowEmpty = true } = {}): number {
  if ((v === "" || v === null || v === undefined) && allowEmpty) return 0;
  const p = toP(v);
  if (!Number.isFinite(p) || p < 0 || p > 1_000_000_000) throw new MgmtError(`Enter a valid amount for ${label}.`);
  return p;
}
/** A whole number of bags typed by staff. */
export function qtyIn(v: unknown, label: string, { min = 0, max = 1_000_000 } = {}): number {
  const n = Number(v);
  if (!Number.isInteger(n) || n < min || n > max) throw new MgmtError(`Enter a whole number for ${label}.`);
  return n;
}
export const textIn = (v: unknown, max = 300) => String(v ?? "").trim().replace(/\s+/g, " ").slice(0, max);

/* ---------- dates: "today" means today in Ghana ---------- */
export const ghanaToday = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Accra", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
export function dateIn(v: unknown): string {
  const s = String(v ?? "").trim();
  if (!s) return ghanaToday();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(Date.parse(s))) throw new MgmtError("Choose a valid date.");
  if (s > ghanaToday()) throw new MgmtError("The date can’t be in the future.");
  return s;
}

/* ---------- months ---------- */
export const monthStart = (d: string) => d.slice(0, 7) + "-01";
export function monthEnd(d: string) {
  const [y, m] = d.slice(0, 7).split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}
export function monthIn(v: unknown): string {
  const s = String(v ?? "").trim() || ghanaToday();
  if (!/^\d{4}-\d{2}(-\d{2})?$/.test(s)) throw new MgmtError("Choose a valid month.");
  return monthStart(s);
}
export function addDays(d: string, n: number) {
  const t = new Date(d + "T12:00:00Z");
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
}
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(b + "T12:00:00Z") - Date.parse(a + "T12:00:00Z")) / 86_400_000);

/** Reads every row of a query, 1000 at a time (the database sends at most 1000 per request). */
export async function all<T = Record<string, unknown>>(
  build: () => { range: (a: number, b: number) => PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }> },
  what: string
): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; from < 200_000; from += 1000) {
    const res = await build().range(from, from + 999);
    const rows = check(res as { data: T[]; error: { message: string; code?: string } | null }, what);
    out.push(...rows);
    if (rows.length < 1000) break;
  }
  return out;
}

/* ---------- audit log: who did what, before and after ---------- */
export async function audit(
  actor: Pick<Staff, "id" | "email">,
  action: "create" | "update" | "delete" | "return" | "close" | "payment" | "send",
  entity: string,
  entityId: string,
  summary: string,
  before?: unknown,
  after?: unknown
) {
  const { error } = await db()
    .from("audit_log")
    .insert({
      actor_id: actor.id,
      actor_email: actor.email,
      action,
      entity,
      entity_id: entityId,
      summary: summary.slice(0, 500),
      before: before ?? null,
      after: after ?? null,
    });
  if (error) console.error("[audit] could not write:", error.message);
}

/* ---------- error log (seen by the super admin) ---------- */
export async function logError(route: string, err: unknown, actorEmail = "") {
  const e = err as Error;
  console.error(`[error] ${route}:`, e);
  try {
    await db()
      .from("error_log")
      .insert({
        route: route.slice(0, 200),
        message: String(e?.message ?? err).slice(0, 1000),
        detail: String(e?.stack ?? "").slice(0, 4000),
        actor_email: actorEmail,
      });
  } catch {
    /* never fail because of logging */
  }
}

/** Throws a readable error when the database refuses (a rule in the database was broken). */
export function check<T>(res: { data: T; error: { message: string; code?: string } | null }, what: string): T {
  if (res.error) {
    const m = res.error.message;
    if (res.error.code === "23505" || /duplicate key|unique/i.test(m)) {
      if (/trips_one_open_per_vehicle/.test(m)) throw new MgmtError("This vehicle is already out. Record its return first.");
      if (/trips_one_open_per_driver/.test(m)) throw new MgmtError("This driver is already out on another trip.");
      if (/vehicles_code_unique/.test(m)) throw new MgmtError("A vehicle with this number already exists.");
      throw new MgmtError(`This ${what} already exists.`);
    }
    if (res.error.code === "23514" || /violates check constraint/i.test(m)) throw new MgmtError(`Some ${what} details are not valid. Please check the numbers.`);
    if (res.error.code === "23503") throw new MgmtError(`This ${what} refers to something that no longer exists.`);
    if (/relation .* does not exist|Could not find the table/i.test(m))
      throw new MgmtError("The database update for the management system hasn’t been run yet (see the setup guide).", 503);
    throw new Error(`${what}: ${m}`);
  }
  return res.data;
}

/* ---------- settings ---------- */
export type Settings = {
  commission_split: { driver: number; mate: number };
  unsold_bags: "store";
  summary_time: string;
  roll_unit: "roll" | "kg";
  summary_enabled: boolean;
  summary_last_sent: string;
  yield_warning_pct: number;
};
const DEFAULTS: Settings = {
  commission_split: { driver: 60, mate: 40 },
  unsold_bags: "store",
  summary_time: "21:00",
  roll_unit: "roll",
  summary_enabled: true,
  summary_last_sent: "",
  yield_warning_pct: 80,
};

export async function getSettings(): Promise<Settings> {
  const { data, error } = await db().from("settings").select("key, value");
  if (error || !data) return DEFAULTS;
  const s = { ...DEFAULTS } as Record<string, unknown>;
  for (const row of data) s[row.key] = row.value;
  return s as Settings;
}

/* ---------- products as the business side sees them ---------- */
export type MgmtProduct = {
  id: string;
  name: string;
  unit: string;
  status: string;
  prices: { normal: number | null; bulk: number | null; "3p": number | null };
  commissionPerUnit: number;
};
export async function listMgmtProducts(): Promise<MgmtProduct[]> {
  const rows = check(
    await db()
      .from("products")
      .select("id, name, short_name, status, price_single, price_bulk, price_3p, commission_per_unit, unit, sort_order")
      .order("sort_order"),
    "product"
  ) as Record<string, unknown>[];
  const n = (v: unknown) => (v === null || v === undefined ? null : Number(v));
  return rows.map((r) => ({
    id: String(r.id),
    name: String(r.short_name || r.name),
    unit: String(r.unit ?? "bag"),
    status: String(r.status),
    prices: { normal: n(r.price_single), bulk: n(r.price_bulk), "3p": n(r.price_3p) },
    commissionPerUnit: Number(r.commission_per_unit ?? 0),
  }));
}
export type PriceType = "normal" | "bulk" | "3p";
export const PRICE_TYPES: PriceType[] = ["normal", "bulk", "3p"];
