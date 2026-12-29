import "server-only";
import { db } from "@/lib/supabase/admin";
import { sendReport } from "@/lib/services/notify";
import { check, dateIn, fromP, getSettings, ghanaToday, listMgmtProducts, sumP, toP } from "./common";
import { computeClose } from "./close";
import { EXPENSE_CATEGORIES } from "./money";
import { listTrips, tripBags } from "./trips";

const g = (n: number) => `GHC ${n.toFixed(2)}`;
const CH: Record<string, string> = { trip: "Road (recorded)", own_truck: "Own truck", "3p": "3P", office: "Office", phone: "Phone orders", website: "Website" };
type R = Record<string, unknown>;

/** Everything that happened on a day, as numbers and as text for email and WhatsApp. */
export async function buildSummary(dateInput: unknown) {
  const date = dateIn(dateInput);
  const soft = (r: { data: unknown; error: { message: string } | null }) => (r.error ? [] : ((r.data as R[]) ?? []));
  const [trips, close, products, salesRes, payRes, wageRes, expRes, depRes, dmgRes, prodRes, owingRes] = await Promise.all([
    listTrips({ date, limit: 1000 }),
    computeClose(date),
    listMgmtProducts(),
    db().from("sales").select("channel, qty, total, paid_cash, paid_momo, credit").eq("sale_date", date).is("deleted_at", null),
    db().from("customer_payments").select("amount").eq("pay_date", date).is("deleted_at", null),
    db().from("worker_payments").select("amount, kind, worker:workers(full_name)").eq("pay_date", date).is("deleted_at", null),
    db().from("expenses").select("category, amount, description").eq("exp_date", date).is("deleted_at", null),
    db().from("bank_deposits").select("amount, bank").eq("dep_date", date).is("deleted_at", null),
    db().from("damages").select("qty").eq("damage_date", date).is("deleted_at", null),
    db().from("production_entries").select("qty, rolls_used").eq("prod_date", date).is("deleted_at", null),
    db().from("customer_balances").select("balance").gt("balance", 0),
  ]);
  const sales = check(salesRes, "sale") as R[];
  const pays = soft(payRes);
  const wages = soft(wageRes);
  const exps = soft(expRes);
  const deps = soft(depRes);

  const returned = trips.filter((t) => t.status === "returned");
  const out = trips.filter((t) => t.status === "out");
  const other = sales.filter((s) => s.channel !== "trip");
  const tripRevenueP = sumP(returned.map((t) => toP(t.expectedHanded ?? 0) + toP(t.recorded.credit)));
  const otherRevenueP = sumP(other.map((s) => toP(s.total)));
  const bags = returned.reduce((a, t) => a + tripBags(t), 0) + other.reduce((a, s) => a + Number(s.qty), 0);
  const commissionP = sumP(returned.map((t) => toP(t.commissionTotal ?? 0)));
  const byChannel = new Map<string, { bags: number; p: number }>();
  for (const s of other) {
    const c = byChannel.get(String(s.channel)) ?? { bags: 0, p: 0 };
    c.bags += Number(s.qty);
    c.p += toP(s.total);
    byChannel.set(String(s.channel), c);
  }

  const inP =
    sumP(returned.map((t) => toP(t.cashHanded ?? 0) + toP(t.momoHanded ?? 0))) +
    sumP(other.map((s) => toP(s.paid_cash) + toP(s.paid_momo))) +
    sumP(pays.map((p) => toP(p.amount)));
  const fuelP = sumP(trips.map((t) => toP(t.fuelAmount)));
  const expP = sumP(exps.map((e) => toP(e.amount)));
  const wageP = sumP(wages.map((w) => toP(w.amount)));
  const leftP = inP - fuelP - expP - wageP;
  const shortP = sumP(returned.map((t) => Math.max(0, -toP(t.difference ?? 0))));
  const damaged = returned.reduce((a, t) => a + t.loads.reduce((s, l) => s + l.damaged, 0), 0) + soft(dmgRes).reduce((a, d) => a + Number(d.qty), 0);
  const produced = soft(prodRes).reduce((a, p) => a + Number(p.qty), 0);
  const owedP = sumP(soft(owingRes).map((o) => toP(o.balance)));
  const pname = (id: string) => products.find((p) => p.id === id)?.name ?? id;

  const L: string[] = [];
  const nice = new Date(date + "T12:00:00Z").toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  L.push(`VITALITY DAILY SUMMARY: ${nice}`, "");
  L.push(`Bags sold: ${bags}`, `Sales value: ${g(fromP(tripRevenueP + otherRevenueP))}`, `Money received: ${g(fromP(inP))}`, "");
  L.push("VEHICLES");
  if (!returned.length && !out.length) L.push("  No trips today.");
  for (const t of returned)
    L.push(
      `  ${t.vehicle.code} (${t.driver.name}${t.mate ? ` + ${t.mate.name}` : ""}): ${tripBags(t)} bags, handed ${g(fromP(toP(t.cashHanded ?? 0) + toP(t.momoHanded ?? 0)))}` +
        `${t.difference && t.difference < 0 ? `, SHORT ${g(-t.difference)}` : t.difference && t.difference > 0 ? `, extra ${g(t.difference)}` : ", correct"}` +
        `. Commission ${g(t.commissionTotal ?? 0)}${t.mate ? ` (driver ${g(t.driverShare ?? 0)}, mate ${g(t.mateShare ?? 0)})` : ""}`
    );
  for (const t of out) L.push(`  ${t.vehicle.code} (${t.driver.name}): STILL OUT with ${t.loads.map((l) => `${l.loaded} ${pname(l.productId)}`).join(", ")}`);
  L.push("", "OTHER POINTS OF SALE");
  if (!byChannel.size) L.push("  None.");
  for (const [ch, v] of byChannel) L.push(`  ${CH[ch] ?? ch}: ${v.bags} bags, ${g(fromP(v.p))}`);
  L.push("", "MONEY OUT");
  L.push(`  Commissions earned: ${g(fromP(commissionP))}`);
  for (const w of wages)
    L.push(`  ${w.kind === "chop" ? "Chop money" : w.kind === "advance" ? "Advance" : "Month-end pay"}: ${(w.worker as { full_name?: string } | null)?.full_name ?? ""} ${g(Number(w.amount))}`);
  if (fuelP) L.push(`  Fuel: ${g(fromP(fuelP))}`);
  for (const e of exps) L.push(`  ${EXPENSE_CATEGORIES[e.category as keyof typeof EXPENSE_CATEGORIES] ?? e.category}: ${g(Number(e.amount))} (${e.description})`);
  for (const d of deps) L.push(`  Banked at ${d.bank}: ${g(Number(d.amount))}`);
  L.push("", `MONEY LEFT AFTER EVERYTHING: ${g(fromP(leftP))}`);
  if (shortP) L.push(`Trip money short: ${g(fromP(shortP))}`);
  L.push("", "CREDIT");
  L.push(`  Given today: ${g(close.creditGiven)}  ·  Paid back: ${g(fromP(sumP(pays.map((p) => toP(p.amount)))))}  ·  Total owed: ${g(fromP(owedP))}`);
  L.push("", "OFFICE CLOSE");
  if (close.closed) {
    L.push(`  Cash counted ${g(close.closed.cashCounted)} vs expected ${g(close.cashExpected)}: ${close.closed.cashDifference === 0 ? "correct" : close.closed.cashDifference < 0 ? `SHORT ${g(-close.closed.cashDifference)}` : `over ${g(close.closed.cashDifference)}`}`);
    for (const s of close.stock) L.push(`  ${s.name}: counted ${s.counted}${s.expected !== null ? ` / expected ${s.expected}` : ""}`);
  } else L.push(`  Not closed yet. Cash expected ${g(close.cashExpected)}, MoMo ${g(close.momoExpected)}.`);
  L.push("", "FACTORY", `  Produced: ${produced} bags${soft(prodRes).reduce((a, p) => a + Number(p.rolls_used), 0) ? `, ${soft(prodRes).reduce((a, p) => a + Number(p.rolls_used), 0)} rolls` : ""}`, `  Damaged: ${damaged} bags`);

  const wa = [
    `*Vitality: ${nice}*`,
    `Bags sold: ${bags} · Sales ${g(fromP(tripRevenueP + otherRevenueP))}`,
    `Received ${g(fromP(inP))} · Out ${g(fromP(fuelP + expP + wageP))}`,
    `*Left: ${g(fromP(leftP))}*`,
    ...returned.map((t) => `${t.vehicle.code}: ${tripBags(t)} bags${t.difference && t.difference < 0 ? ` (short ${g(-t.difference)})` : ""}`),
    ...(out.length ? [`Still out: ${out.map((t) => t.vehicle.code).join(", ")}`] : []),
    `Commission ${g(fromP(commissionP))} · Credit ${g(close.creditGiven)} · Owed ${g(fromP(owedP))}`,
    close.closed ? `Office close: ${close.closed.cashDifference === 0 ? "correct ✓" : `${close.closed.cashDifference < 0 ? "SHORT" : "over"} ${g(Math.abs(close.closed.cashDifference))}`}` : "Office not closed yet",
    `Produced ${produced} · Damaged ${damaged}`,
  ].join("\n");

  return {
    date,
    subject: `Vitality daily summary: ${nice}`,
    text: L.join("\n"),
    whatsapp: wa,
    figures: { bags, sales: fromP(tripRevenueP + otherRevenueP), received: fromP(inP), left: fromP(leftP), commission: fromP(commissionP), short: fromP(shortP), produced, damaged },
  };
}

export async function sendSummary(dateInput: unknown) {
  const s = await buildSummary(dateInput);
  const result = await sendReport(s.subject, s.text, s.whatsapp);
  // Only count it as sent when at least one channel really delivered it.
  if (s.date === ghanaToday() && (result.email === "sent" || result.whatsapp === "sent"))
    await db().from("settings").upsert({ key: "summary_last_sent", value: s.date, updated_at: new Date().toISOString() });
  return { date: s.date, ...result };
}

/** Called by the scheduler: sends today's summary once, after the time set in Business settings. */
export async function summaryIfDue() {
  const st = await getSettings();
  const today = ghanaToday();
  const now = new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Accra", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date());
  if (st.summary_enabled === false) return { sent: false, reason: "turned off in Business settings" };
  if (st.summary_last_sent === today) return { sent: false, reason: "already sent today" };
  if (now < st.summary_time) return { sent: false, reason: `waiting until ${st.summary_time} (now ${now})` };
  const r = await sendSummary(today);
  return { sent: r.email === "sent" || r.whatsapp === "sent", ...r };
}
