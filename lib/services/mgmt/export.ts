import "server-only";
import { db } from "@/lib/supabase/admin";
import { all, dateIn, daysBetween, MgmtError } from "./common";

/** One CSV cell. Text that Excel would run as a formula (=, +, -, @) is made safe. */
function cell(v: unknown) {
  if (v === null || v === undefined) return "";
  if (typeof v === "number") return String(v);
  let s = String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
const csv = (head: string[], rows: unknown[][]) => "\uFEFF" + [head, ...rows].map((r) => r.map(cell).join(",")).join("\r\n");

export const EXPORTS = {
  sales: "sales:view",
  trips: "trips:view",
  expenses: "money:view",
  deposits: "money:view",
  pay: "pay:view",
  production: "production:view",
} as const;
export type ExportType = keyof typeof EXPORTS;

export async function exportCsv(type: ExportType, fromIn: unknown, toIn: unknown) {
  const from = dateIn(fromIn);
  const to = dateIn(toIn);
  if (from > to) throw new MgmtError("The start date is after the end date.");
  if (daysBetween(from, to) > 800) throw new MgmtError("Choose a shorter period (at most about 2 years).");
  let body = "";
  if (type === "sales") {
    const r = await all(() => db().from("sales").select("sale_date, channel, customer_name, phone, product_id, qty, price_type, unit_price, total, paid_cash, paid_momo, momo_ref, credit, delivery, note").is("deleted_at", null).gte("sale_date", from).lte("sale_date", to).order("sale_date").order("id"), "sale");
    body = csv(["Date", "Point of sale", "Customer", "Phone", "Product", "Bags", "Price type", "Unit price", "Total", "Cash", "MoMo", "MoMo ref", "Credit", "Delivery", "Note"],
      r.map((x) => [x.sale_date, x.channel, x.customer_name, x.phone, x.product_id, x.qty, x.price_type, Number(x.unit_price), Number(x.total), Number(x.paid_cash), Number(x.paid_momo), x.momo_ref, Number(x.credit), x.delivery, x.note]));
  } else if (type === "trips") {
    const r = await all(() => db().from("trips").select("trip_date, status, fuel_amount, fuel_source, cash_handed, momo_handed, expected_handed, received_by, difference_note, commission_total, driver_share, mate_share, vehicle:vehicles(code), driver:workers!trips_driver_id_fkey(full_name), mate:workers!trips_mate_id_fkey(full_name), loads:trip_loads(product_id, qty_loaded, qty_returned, qty_damaged)").is("deleted_at", null).gte("trip_date", from).lte("trip_date", to).order("trip_date").order("id"), "trip");
    const n = (o: unknown, k: string) => (o as Record<string, unknown> | null)?.[k] ?? "";
    body = csv(["Date", "Vehicle", "Driver", "Mate", "Status", "Loaded", "Returned", "Damaged", "Sold", "Fuel", "Fuel from", "Expected", "Cash", "MoMo", "Difference", "Received by", "Note", "Commission", "Driver share", "Mate share"],
      r.map((x) => {
        const l = (x.loads as Record<string, number>[]) ?? [];
        const s = (k: string) => l.reduce((a, y) => a + Number(y[k]), 0);
        const handed = Number(x.cash_handed ?? 0) + Number(x.momo_handed ?? 0);
        return [x.trip_date, n(x.vehicle, "code"), n(x.driver, "full_name"), n(x.mate, "full_name"), x.status, s("qty_loaded"), s("qty_returned"), s("qty_damaged"), s("qty_loaded") - s("qty_returned") - s("qty_damaged"),
          Number(x.fuel_amount), x.fuel_source, x.expected_handed === null ? "" : Number(x.expected_handed), x.cash_handed === null ? "" : Number(x.cash_handed), x.momo_handed === null ? "" : Number(x.momo_handed),
          x.expected_handed === null ? "" : Math.round((handed - Number(x.expected_handed)) * 100) / 100, x.received_by, x.difference_note, x.commission_total === null ? "" : Number(x.commission_total),
          x.driver_share === null ? "" : Number(x.driver_share), x.mate_share === null ? "" : Number(x.mate_share)];
      }));
  } else if (type === "expenses") {
    const r = await all(() => db().from("expenses").select("exp_date, category, amount, paid_from, description, vehicle:vehicles(code)").is("deleted_at", null).gte("exp_date", from).lte("exp_date", to).order("exp_date").order("id"), "expense");
    body = csv(["Date", "Category", "Amount", "Paid from", "Vehicle", "Description"], r.map((x) => [x.exp_date, x.category, Number(x.amount), x.paid_from, (x.vehicle as { code?: string } | null)?.code ?? "", x.description]));
  } else if (type === "deposits") {
    const r = await all(() => db().from("bank_deposits").select("dep_date, amount, source, bank, reference, note").is("deleted_at", null).gte("dep_date", from).lte("dep_date", to).order("dep_date").order("id"), "deposit");
    body = csv(["Date", "Amount", "From", "Bank", "Reference", "Note"], r.map((x) => [x.dep_date, Number(x.amount), x.source, x.bank, x.reference, x.note]));
  } else if (type === "pay") {
    const r = await all(() => db().from("worker_payments").select("pay_date, pay_month, kind, amount, method, purpose, worker:workers(full_name)").is("deleted_at", null).gte("pay_date", from).lte("pay_date", to).order("pay_date").order("id"), "payment");
    body = csv(["Date", "For month", "Worker", "Kind", "Amount", "Method", "Purpose"], r.map((x) => [x.pay_date, String(x.pay_month).slice(0, 7), (x.worker as { full_name?: string } | null)?.full_name ?? "", x.kind, Number(x.amount), x.method, x.purpose]));
  } else if (type === "production") {
    const r = await all(() => db().from("production_entries").select("prod_date, product_id, qty, rolls_used, note, operator:workers(full_name)").is("deleted_at", null).gte("prod_date", from).lte("prod_date", to).order("prod_date").order("id"), "production");
    body = csv(["Date", "Product", "Bags", "Rolls used", "Operator", "Note"], r.map((x) => [x.prod_date, x.product_id, x.qty, x.rolls_used, (x.operator as { full_name?: string } | null)?.full_name ?? "", x.note]));
  } else throw new MgmtError("Unknown download.", 404);
  return new Response(body, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="vitality-${type}-${from}-to-${to}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
