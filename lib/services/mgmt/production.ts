import "server-only";
import { db } from "@/lib/supabase/admin";
import type { Staff } from "@/lib/auth";
import { audit, check, dateIn, listMgmtProducts, MgmtError, qtyIn, textIn } from "./common";
import { assertDayOpen } from "./days";
import { currentRollOrder, yieldWarning } from "./money";

export const STAGES = ["production", "loading", "storage", "delivery", "other"] as const;

export async function listProduction(opts: { date?: string; from?: string; to?: string } = {}) {
  let q = db()
    .from("production_entries")
    .select("id, prod_date, product_id, qty, rolls_used, note, created_at, operator:workers(id, full_name)")
    .is("deleted_at", null)
    .order("created_at", { ascending: false })
    .limit(300);
  if (opts.date) q = q.eq("prod_date", opts.date);
  if (opts.from) q = q.gte("prod_date", opts.from);
  if (opts.to) q = q.lte("prod_date", opts.to);
  return (check(await q, "production") as unknown as Record<string, unknown>[]).map((r) => {
    const op = r.operator as Record<string, unknown> | null;
    return {
      id: String(r.id),
      date: String(r.prod_date),
      productId: String(r.product_id),
      qty: Number(r.qty),
      rollsUsed: Number(r.rolls_used),
      note: String(r.note ?? ""),
      operator: op ? { id: String(op.id), name: String(op.full_name) } : null,
      createdAt: String(r.created_at),
    };
  });
}

export async function addProduction(actor: Staff, b: Record<string, unknown>) {
  const date = dateIn(b.date);
  await assertDayOpen(date);
  const products = await listMgmtProducts();
  const product = products.find((p) => p.id === String(b.productId ?? ""));
  if (!product) throw new MgmtError("Choose the product.");
  const qty = qtyIn(b.qty, "bags produced", { min: 1, max: 1_000_000 });
  const rolls = qtyIn(b.rollsUsed ?? 0, "rolls used", { min: 0, max: 10_000 });
  let operatorId: string | null = null;
  if (b.operatorId) {
    const { data } = await db().from("workers").select("id, active").eq("id", String(b.operatorId)).is("deleted_at", null).maybeSingle();
    if (!data?.active) throw new MgmtError("Choose an active operator.");
    operatorId = data.id;
  }
  // Rolls come out of the roll order in use; you can't use more than it has left.
  const order = await currentRollOrder();
  if (rolls > 0 && order) {
    const { data: used } = await db().from("production_entries").select("rolls_used").eq("roll_order_id", order.id).is("deleted_at", null);
    const left = Number(order.quantity) - (used ?? []).reduce((a, u) => a + Number(u.rolls_used), 0);
    if (rolls > left + 1e-9)
      throw new MgmtError(`Only ${Math.max(0, left)} left in the current roll order. Start the next order ("New order batch") under Roll orders first.`);
  }
  const row = check(
    await db()
      .from("production_entries")
      .insert({
        prod_date: date,
        product_id: product.id,
        qty,
        rolls_used: rolls,
        operator_id: operatorId,
        roll_order_id: order && date >= order.started_on ? order.id : null,
        note: textIn(b.note, 300),
        created_by: actor.id,
      })
      .select()
      .single(),
    "production"
  ) as Record<string, unknown>;
  await audit(actor, "create", "production", String(row.id), `Produced ${qty} × ${product.name}${rolls ? ` using ${rolls} rolls` : ""} (${date})`, null, row);
  return { ...row, warning: await yieldWarning(qty, rolls) };
}

export async function listDamages(opts: { date?: string; from?: string; to?: string } = {}) {
  let q = db().from("damages").select("id, damage_date, product_id, qty, stage, note, created_at").is("deleted_at", null).order("created_at", { ascending: false }).limit(300);
  if (opts.date) q = q.eq("damage_date", opts.date);
  if (opts.from) q = q.gte("damage_date", opts.from);
  if (opts.to) q = q.lte("damage_date", opts.to);
  return (check(await q, "damage") as Record<string, unknown>[]).map((r) => ({
    id: String(r.id),
    date: String(r.damage_date),
    productId: String(r.product_id),
    qty: Number(r.qty),
    stage: String(r.stage),
    note: String(r.note ?? ""),
    createdAt: String(r.created_at),
  }));
}

/** Bags damaged in the factory or store (bags damaged on a trip are counted on the trip return). */
export async function addDamage(actor: Staff, b: Record<string, unknown>) {
  const date = dateIn(b.date);
  await assertDayOpen(date);
  const products = await listMgmtProducts();
  const product = products.find((p) => p.id === String(b.productId ?? ""));
  if (!product) throw new MgmtError("Choose the product.");
  const qty = qtyIn(b.qty, "damaged bags", { min: 1, max: 100_000 });
  const stage = String(b.stage ?? "storage");
  if (!(STAGES as readonly string[]).includes(stage)) throw new MgmtError("Choose where the damage happened.");
  const note = textIn(b.note, 300);
  if (note.length < 3) throw new MgmtError("Write what happened (for example: burst in the store).");
  const row = check(
    await db().from("damages").insert({ damage_date: date, product_id: product.id, qty, stage, note, created_by: actor.id }).select().single(),
    "damage"
  ) as Record<string, unknown>;
  await audit(actor, "create", "damage", String(row.id), `${qty} × ${product.name} damaged (${stage}): ${note}`, null, row);
  return row;
}

export async function removeEntry(actor: Staff, kind: "production" | "damage", id: string) {
  const table = kind === "production" ? "production_entries" : "damages";
  const dateCol = kind === "production" ? "prod_date" : "damage_date";
  const r = check(await db().from(table).select("*").eq("id", id).is("deleted_at", null).maybeSingle(), kind) as Record<string, unknown> | null;
  if (!r) throw new MgmtError("Entry not found.", 404);
  await assertDayOpen(String(r[dateCol]));
  // Only the person who made the entry, or someone who can see the audit log (admin), can remove it.
  if (r.created_by !== actor.id && !actor.permissions.includes("audit:view"))
    throw new MgmtError("Only the person who entered this, or the admin, can remove it.", 403);
  check(await db().from(table).update({ deleted_at: new Date().toISOString() }).eq("id", id), kind);
  await audit(actor, "delete", kind, id, `Removed ${kind} entry (${r.qty} bags, ${r[dateCol]})`, r, null);
}
