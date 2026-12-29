import { NextResponse } from "next/server";
import { requireStaff, type Permission, type Staff } from "@/lib/auth";
import { getSettings, listMgmtProducts, logError, MgmtError } from "@/lib/services/mgmt/common";
import { listVehicles, listWorkers, removePerson, saveVehicle, saveWorker } from "@/lib/services/mgmt/people";
import { createTrip, getTrip, listTrips, previewReturn, removeTrip, returnTrip } from "@/lib/services/mgmt/trips";
import { createSale, listSales, removeSale } from "@/lib/services/mgmt/sales";
import { customerHistory, getCustomer, listCustomers, recordPayment, removeCustomer, saveCustomer } from "@/lib/services/mgmt/customers";
import { addDamage, addProduction, listDamages, listProduction, removeEntry } from "@/lib/services/mgmt/production";
import { computeClose, reopenDay, saveClose } from "@/lib/services/mgmt/close";
import { auditEntry, clearErrors, listAudit, listErrors, overview, saveProductMgmt, saveSettings } from "@/lib/services/mgmt/admin";
import { attendanceFor, closePayMonth, markAttendance, monthPay, payWorker, removeWorkerPayment, reopenPayMonth, workerPayments } from "@/lib/services/mgmt/pay";
import { copyTargets, listTargets, removeTarget, saveTarget } from "@/lib/services/mgmt/targets";
import {
  addDeposit, addExpense, cycles, finishRollOrder, listDeposits, listExpenses, listRollOrders, removeMoneyEntry, removeRollOrder, saveRollOrder, startRollOrder,
} from "@/lib/services/mgmt/money";
import { analysis } from "@/lib/services/mgmt/analysis";
import { buildSummary, sendSummary } from "@/lib/services/mgmt/summary";
import { EXPORTS, exportCsv, type ExportType } from "@/lib/services/mgmt/export";

/**
 * The management system's API: /api/m/<area>[/<id>[/<action>]].
 * Every action names the permission it needs; the check happens here, on the server,
 * so hiding a button in the dashboard is never the only protection.
 */
type Ctx = { auth: Staff; q: URLSearchParams; body: Record<string, unknown>; id?: string; action?: string };
type Handler = { need: Permission | Permission[]; run: (c: Ctx) => Promise<unknown> };
type Routes = Record<string, Partial<Record<"GET" | "POST" | "PATCH" | "DELETE", Handler>>>;

const any = (...p: Permission[]) => p;
const range = (q: URLSearchParams) => ({ date: q.get("date") || undefined, from: q.get("from") || undefined, to: q.get("to") || undefined });

const ROUTES: Routes = {
  // What the screens need to start: products, vehicles, workers, settings.
  bootstrap: {
    GET: {
      need: any("trips:view", "sales:view", "customers:view", "close:view", "production:view", "people:view", "reports:view", "pay:view", "money:view"),
      run: async () => {
        const [products, vehicles, workers, settings] = await Promise.all([listMgmtProducts(), listVehicles(), listWorkers(), getSettings()]);
        return { products, vehicles, workers, settings };
      },
    },
  },
  overview: { GET: { need: "reports:view", run: async ({ q }) => overview(q.get("date") || undefined) } },

  vehicles: {
    POST: { need: "people:edit", run: async ({ auth, body }) => saveVehicle(auth, body) },
    PATCH: { need: "people:edit", run: async ({ auth, body, id }) => saveVehicle(auth, { ...body, id }) },
    DELETE: { need: "people:edit", run: async ({ auth, id }) => removePerson(auth, "vehicle", id!) },
  },
  workers: {
    POST: { need: "people:edit", run: async ({ auth, body }) => saveWorker(auth, body) },
    PATCH: { need: "people:edit", run: async ({ auth, body, id }) => saveWorker(auth, { ...body, id }) },
    DELETE: { need: "people:edit", run: async ({ auth, id }) => removePerson(auth, "worker", id!) },
  },

  trips: {
    GET: {
      need: "trips:view",
      run: async ({ q, id }) => (id ? getTrip(id) : listTrips({ ...range(q), status: (q.get("status") as "out" | "returned") || undefined })),
    },
    POST: {
      need: "trips:edit",
      run: async ({ auth, body, id, action }) => {
        if (!id) return createTrip(auth, body);
        if (action === "preview") return previewReturn(id, body);
        if (action === "return") return returnTrip(auth, id, body);
        throw new MgmtError("Unknown action", 404);
      },
    },
    DELETE: { need: "trips:edit", run: async ({ auth, id }) => removeTrip(auth, id!) },
  },

  sales: {
    GET: { need: "sales:view", run: async ({ q }) => listSales({ ...range(q), channel: q.get("channel") || undefined, tripId: q.get("trip") || undefined }) },
    POST: { need: "sales:edit", run: async ({ auth, body }) => createSale(auth, body) },
    DELETE: { need: "sales:edit", run: async ({ auth, id, q }) => removeSale(auth, id!, q.get("reason")) },
  },

  customers: {
    GET: {
      need: any("customers:view", "sales:edit"),
      run: async ({ q, id, action }) => {
        if (id && action === "history") return customerHistory(id);
        if (id) return getCustomer(id);
        return listCustomers({ search: q.get("q") || undefined, kind: q.get("kind") || undefined, owing: q.get("owing") === "1" });
      },
    },
    POST: {
      need: "customers:edit",
      run: async ({ auth, body, id, action }) => (id && action === "payment" ? recordPayment(auth, { ...body, customerId: id }) : saveCustomer(auth, body)),
    },
    PATCH: { need: "customers:edit", run: async ({ auth, body, id }) => saveCustomer(auth, { ...body, id }) },
    DELETE: { need: "customers:edit", run: async ({ auth, id }) => removeCustomer(auth, id!) },
  },

  production: {
    GET: { need: "production:view", run: async ({ q }) => listProduction(range(q)) },
    POST: { need: "production:edit", run: async ({ auth, body }) => addProduction(auth, body) },
    DELETE: { need: "production:edit", run: async ({ auth, id }) => removeEntry(auth, "production", id!) },
  },
  damages: {
    GET: { need: any("production:view", "close:view"), run: async ({ q }) => listDamages(range(q)) },
    POST: { need: any("production:edit", "close:edit"), run: async ({ auth, body }) => addDamage(auth, body) },
    DELETE: { need: any("production:edit", "close:edit"), run: async ({ auth, id }) => removeEntry(auth, "damage", id!) },
  },

  close: {
    GET: { need: "close:view", run: async ({ q }) => computeClose(q.get("date")) },
    POST: {
      need: "close:edit",
      run: async ({ auth, body, action }) => {
        if (action === "reopen") {
          if (!auth.permissions.includes("settings:edit")) throw new MgmtError("Only the admin can reopen a closed day.", 403);
          await reopenDay(auth, body.date, body.reason);
          return { ok: true };
        }
        return saveClose(auth, body);
      },
    },
  },

  settings: {
    GET: { need: "settings:edit", run: async () => getSettings() },
    PATCH: { need: "settings:edit", run: async ({ auth, body }) => saveSettings(auth, body) },
  },
  products: { PATCH: { need: "settings:edit", run: async ({ auth, body, id }) => saveProductMgmt(auth, { ...body, productId: id }) } },

  attendance: {
    GET: { need: "pay:view", run: async ({ q }) => attendanceFor(q.get("date")) },
    POST: { need: "pay:edit", run: async ({ auth, body }) => markAttendance(auth, body) },
  },
  pay: {
    GET: { need: "pay:view", run: async ({ q, id }) => (id ? workerPayments(id, q.get("month")) : monthPay(q.get("month"))) },
    POST: {
      need: "pay:edit",
      run: async ({ auth, body, id, action }) => {
        if (id && action === "close") return closePayMonth(auth, id);
        if (id && action === "reopen") {
          if (!auth.permissions.includes("settings:edit")) throw new MgmtError("Only the admin can reopen a month.", 403);
          await reopenPayMonth(auth, id, body.reason);
          return { ok: true };
        }
        return payWorker(auth, body);
      },
    },
    DELETE: { need: "pay:edit", run: async ({ auth, id }) => removeWorkerPayment(auth, id!) },
  },
  targets: {
    GET: { need: any("pay:view", "reports:view"), run: async ({ q }) => listTargets(q.get("month")) },
    POST: { need: "pay:edit", run: async ({ auth, body, action }) => (action === "copy" ? copyTargets(auth, body.month) : saveTarget(auth, body)) },
    PATCH: { need: "pay:edit", run: async ({ auth, body, id }) => saveTarget(auth, { ...body, id }) },
    DELETE: { need: "pay:edit", run: async ({ auth, id }) => removeTarget(auth, id!) },
  },
  expenses: {
    GET: { need: "money:view", run: async ({ q }) => listExpenses({ from: q.get("from") || undefined, to: q.get("to") || undefined }) },
    POST: { need: "money:edit", run: async ({ auth, body }) => addExpense(auth, body) },
    DELETE: { need: "money:edit", run: async ({ auth, id }) => removeMoneyEntry(auth, "expense", id!) },
  },
  deposits: {
    GET: { need: "money:view", run: async ({ q }) => listDeposits({ from: q.get("from") || undefined, to: q.get("to") || undefined }) },
    POST: { need: "money:edit", run: async ({ auth, body }) => addDeposit(auth, body) },
    DELETE: { need: "money:edit", run: async ({ auth, id }) => removeMoneyEntry(auth, "deposit", id!) },
  },
  rolls: {
    GET: { need: any("money:view", "production:view"), run: async () => listRollOrders() },
    POST: {
      need: any("money:edit", "production:edit"),
      run: async ({ auth, body, id, action }) => {
        // The production person may start the next batch; ordering and costs are for money:edit.
        if (id && action === "start") return startRollOrder(auth, id, body.date);
        if (id && action === "finish") return finishRollOrder(auth, id, body.date);
        if (!auth.permissions.includes("money:edit")) throw new MgmtError("You don’t have access to this. Ask the admin.", 403);
        return saveRollOrder(auth, body);
      },
    },
    PATCH: { need: "money:edit", run: async ({ auth, body, id }) => saveRollOrder(auth, { ...body, id }) },
    DELETE: { need: "money:edit", run: async ({ auth, id }) => removeRollOrder(auth, id!) },
  },
  cycles: { GET: { need: "reports:view", run: async () => cycles() } },
  analysis: { GET: { need: "reports:view", run: async ({ q }) => analysis({ from: q.get("from") || undefined, to: q.get("to") || undefined }) } },
  summary: {
    GET: { need: "reports:view", run: async ({ q }) => buildSummary(q.get("date")) },
    POST: { need: "settings:edit", run: async ({ body }) => sendSummary(body.date) },
  },
  export: {
    GET: {
      need: any("sales:view", "trips:view", "money:view", "pay:view", "production:view"),
      run: async ({ auth, q }) => {
        const type = String(q.get("type")) as ExportType;
        if (!(type in EXPORTS)) throw new MgmtError("Unknown download.", 404);
        if (!auth.permissions.includes(EXPORTS[type])) throw new MgmtError("You don’t have access to this. Ask the admin.", 403);
        return exportCsv(type, q.get("from"), q.get("to"));
      },
    },
  },

  audit: { GET: { need: "audit:view", run: async ({ q, id }) => (id ? auditEntry(id) : listAudit({ entity: q.get("entity") || undefined, before: q.get("before") || undefined, search: q.get("q") || undefined })) } },
  errors: {
    GET: { need: "errors:view", run: async ({ q }) => listErrors({ before: q.get("before") || undefined }) },
    DELETE: { need: "errors:view", run: async ({ auth }) => clearErrors(auth) },
  },
};

async function handle(req: Request, ctx: { params: Promise<{ path: string[] }> }) {
  const { path } = await ctx.params;
  const [area, id, action] = path;
  const method = req.method as "GET" | "POST" | "PATCH" | "DELETE";
  const h = ROUTES[area]?.[method];
  if (!h || path.length > 3) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const auth = await requireStaff();
  if (auth instanceof Response) return auth;
  const needs = Array.isArray(h.need) ? h.need : [h.need];
  if (!needs.some((p) => auth.permissions.includes(p)))
    return NextResponse.json({ error: "You don’t have access to this. Ask the admin." }, { status: 403 });
  if (id !== undefined && !/^[\w-]{1,64}$/.test(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });

  try {
    let body: Record<string, unknown> = {};
    if (method === "POST" || method === "PATCH") {
      const b = await req.json().catch(() => null);
      if (!b || typeof b !== "object" || Array.isArray(b)) throw new MgmtError("Invalid request");
      body = b;
    }
    const result = await h.run({ auth, q: new URL(req.url).searchParams, body, id, action });
    if (result instanceof Response) return result;
    return NextResponse.json(result ?? { ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    if (e instanceof MgmtError) return NextResponse.json({ error: e.message }, { status: e.status });
    await logError(`${method} /api/m/${path.join("/")}`, e, auth.email);
    return NextResponse.json({ error: "Something went wrong. It has been recorded for the developer." }, { status: 500 });
  }
}

export const GET = handle;
export const POST = handle;
export const PATCH = handle;
export const DELETE = handle;
export const dynamic = "force-dynamic";
