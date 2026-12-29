"use client";

/**
 * Management system screens (Phase 1): today, trips, sales, customers, daily close,
 * production, vehicles & workers, business settings, audit log and error log.
 * The server checks every rule again; the screens only help people get it right first time.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { money, telHref, whatsappHref } from "@/lib/format";
import { intlPhone, prettyPhone } from "@/lib/validate";
import type { Permission } from "@/lib/permissions";
import type React from "react";

/* ---------------- shared ---------------- */
export type BizTab =
  | "today" | "analysis" | "trips" | "sales" | "customers" | "close" | "production" | "rolls" | "attendance" | "pay" | "targets"
  | "money" | "people" | "bizsettings" | "audit" | "errors";

export type PriceType = "normal" | "bulk" | "3p";
export type Product = { id: string; name: string; unit: string; status: string; prices: Record<PriceType, number | null>; commissionPerUnit: number };
export type Vehicle = { id: string; code: string; kind: string; description: string; active: boolean };
export type Worker = {
  id: string; fullName: string; phone: string; job: string; active: boolean; notes: string;
  payType: "none" | "trip_commission" | "per_bags_produced" | "daily" | "monthly" | "mixed";
  dailyRate: number; monthlySalary: number; ratePer100Bags: number; payout: "month_end" | "daily" | "part"; idNumber: string; guarantor: string;
};
export type Settings = { commission_split: { driver: number; mate: number }; summary_time: string; roll_unit: string; summary_enabled: boolean; summary_last_sent: string; yield_warning_pct: number };
export type Boot = { products: Product[]; vehicles: Vehicle[]; workers: Worker[]; settings: Settings };
export type Customer = { id: string; name: string; phone: string; kind: "normal" | "own_truck" | "3p"; priceType: PriceType; creditLimit: number | null; notes: string; town: string; balance: number };
export type Trip = {
  id: string; date: string; status: "out" | "returned";
  vehicle: { id: string; code: string }; driver: { id: string; name: string }; mate: { id: string; name: string } | null;
  fuelAmount: number; fuelSource: string;
  loads: { productId: string; loaded: number; returned: number; damaged: number }[];
  cashHanded: number | null; momoHanded: number | null; expectedHanded: number | null; difference: number | null;
  receivedBy: string; differenceNote: string; commissionTotal: number | null; driverShare: number | null; mateShare: number | null;
  notes: string; recorded: { qty: Record<string, number>; paid: number; credit: number };
};
type Sale = {
  id: string; date: string; channel: string; tripId: string | null; customerId: string | null; customerName: string; phone: string;
  productId: string; qty: number; priceType: PriceType; unitPrice: number; total: number; paidCash: number; paidMomo: number; credit: number; delivery: string; note: string; createdAt: string;
};

export type BizProps = {
  boot: Boot;
  reloadBoot: () => Promise<void>;
  may: (p: Permission) => boolean;
  flash: (t: string, e?: boolean) => void;
  go: (t: BizTab) => void;
};

export const api = async <T = unknown,>(url: string, init?: RequestInit & { json?: unknown }): Promise<T> => {
  const r = await fetch(url, {
    ...init,
    body: init?.json !== undefined ? JSON.stringify(init.json) : init?.body,
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
    cache: "no-store",
  });
  const data = await r.json().catch(() => ({}));
  if (r.status === 401) window.location.href = "/admin/login";
  if (!r.ok) throw new Error(data.error || "Something went wrong");
  return data as T;
};

export const ghanaToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Accra" }).format(new Date());
export const P = (n: unknown) => Math.round(Number(n || 0) * 100); // pesewas, so totals are exact
export const C = (p: number) => p / 100;
export const productName = (boot: Boot, id: string) => boot.products.find((p) => p.id === id)?.name ?? id;
export const nice = (d: string) => (d === ghanaToday() ? "Today" : new Date(d + "T12:00:00").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" }));
export const time = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Accra" });

export const CHANNELS = [
  { id: "trip", label: "Road sale", help: "Sold from our truck or motorbike" },
  { id: "own_truck", label: "Own truck", help: "Customer collects with their truck" },
  { id: "3p", label: "3P", help: "3P price, pay as you go" },
  { id: "office", label: "Office", help: "Walk-in at the office" },
  { id: "phone", label: "Phone order", help: "Delivered by aboboyaa" },
] as const;
export const CHANNEL_LABEL: Record<string, string> = { ...Object.fromEntries(CHANNELS.map((c) => [c.id, c.label])), website: "Website" };
export const KIND_LABEL: Record<Customer["kind"], string> = { normal: "Normal", own_truck: "Own truck", "3p": "3P" };
export const PT_LABEL: Record<PriceType, string> = { normal: "Normal", bulk: "Bulk", "3p": "3P" };

export function useLoad<T>(url: string | null, flash: BizProps["flash"]) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(false);
  const reload = useCallback(async () => {
    if (!url) return;
    setLoading(true);
    try {
      setData(await api<T>(url));
    } catch (e) {
      flash((e as Error).message, true);
    } finally {
      setLoading(false);
    }
  }, [url, flash]);
  useEffect(() => {
    reload();
  }, [reload]);
  return { data, setData, loading, reload };
}

/** Wraps a save: shows "Please wait", the error or the success message. */
export function useAction(flash: BizProps["flash"]) {
  const [busy, setBusy] = useState(false);
  const run = useCallback(
    async <T,>(fn: () => Promise<T>, ok?: string): Promise<T | undefined> => {
      setBusy(true);
      try {
        const r = await fn();
        if (ok) flash(ok);
        return r;
      } catch (e) {
        flash((e as Error).message, true);
      } finally {
        setBusy(false);
      }
    },
    [flash]
  );
  return { busy, run };
}

export function DateBar({ date, setDate, label = "Day" }: { date: string; setDate: (d: string) => void; label?: string }) {
  const today = ghanaToday();
  const shift = (n: number) => {
    const d = new Date(date + "T12:00:00");
    d.setDate(d.getDate() + n);
    const s = d.toISOString().slice(0, 10);
    if (s <= today) setDate(s);
  };
  return (
    <div className="b-datebar">
      <span>{label}</span>
      <button type="button" className="b-icon" onClick={() => shift(-1)} aria-label="Previous day">‹</button>
      <input type="date" value={date} max={today} onChange={(e) => e.target.value && setDate(e.target.value)} />
      <button type="button" className="b-icon" onClick={() => shift(1)} disabled={date >= today} aria-label="Next day">›</button>
      {date !== today && <button type="button" className="a-btn a-btn--ghost" onClick={() => setDate(today)}>Today</button>}
    </div>
  );
}

export function Field({ label, hint, children, wide }: { label: string; hint?: string; children: React.ReactNode; wide?: boolean }) {
  return (
    <label className={`b-field ${wide ? "is-wide" : ""}`}>
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}

/** Whole-number bag count with big − / + buttons; can also be typed. */
export function Qty({ value, onChange, min = 0, label }: { value: string; onChange: (v: string) => void; min?: number; label?: string }) {
  const n = Number(value) || 0;
  return (
    <div className="b-qty" aria-label={label}>
      <button type="button" onClick={() => onChange(String(Math.max(min, n - 1)))} aria-label="Less">−</button>
      <input inputMode="numeric" value={value} onChange={(e) => onChange(e.target.value.replace(/\D/g, "").slice(0, 6))} onFocus={(e) => e.target.select()} />
      <button type="button" onClick={() => onChange(String(n + 1))} aria-label="More">+</button>
    </div>
  );
}

export const Cedi = ({ value, onChange, placeholder = "0.00" }: { value: string; onChange: (v: string) => void; placeholder?: string }) => (
  <div className="b-cedi">
    <span>GHC</span>
    <input inputMode="decimal" placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value.replace(/[^\d.]/g, "").replace(/(\..*)\./g, "$1").slice(0, 12))} onFocus={(e) => e.target.select()} />
  </div>
);

export function Chips<T extends string>({ value, options, onChange }: { value: T; options: { id: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="b-chips" role="radiogroup">
      {options.map((o) => (
        <button type="button" key={o.id} role="radio" aria-checked={value === o.id} className={value === o.id ? "is-on" : ""} onClick={() => onChange(o.id)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Diff({ value }: { value: number | null }) {
  if (value === null) return null;
  if (Math.abs(value) < 0.005) return <span className="b-diff is-ok">Correct ✓</span>;
  return <span className={`b-diff ${value < 0 ? "is-short" : "is-over"}`}>{value < 0 ? `Short ${money(-value)}` : `Extra ${money(value)}`}</span>;
}

export const Empty = ({ children }: { children: React.ReactNode }) => <p className="a-empty">{children}</p>;

/* ---------------- Today ---------------- */
type OverviewData = {
  date: string; bagsSold: number; tripsOut: number; tripsReturned: number; tripMoney: number; tripShort: number; otherSales: number; cash: number; momo: number;
  creditGiven: number; produced: number; customersOwing: number; totalOwed: number; byChannel: Record<string, { bags: number; total: number }>; missingPrices: string[];
  fuel: number; expenses: number; wagesPaid: number;
};
export function TodayView({ may, flash, go }: BizProps) {
  const [date, setDate] = useState(ghanaToday());
  const { data } = useLoad<OverviewData>(`/api/m/overview?date=${date}`, flash);
  const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Accra", hour: "numeric", hour12: false }).format(new Date()));
  const hello = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const spent = data ? C(P(data.fuel) + P(data.expenses) + P(data.wagesPaid)) : 0;
  return (
    <>
      <section className="h-hero">
        <div>
          <p>{hello} · {new Date(date + "T12:00:00Z").toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })}</p>
          <strong>{data ? `${data.bagsSold} bags sold` : "…"}</strong>
          <span>{data ? `${money(C(P(data.tripMoney) + P(data.cash) + P(data.momo)))} received from sales · ${data.tripsOut} vehicle${data.tripsOut === 1 ? "" : "s"} out now` : "Loading today’s figures"}</span>
        </div>
        <DateBar date={date} setDate={setDate} />
      </section>
      {data?.missingPrices.length ? (
        <div className="b-warn">
          Set the 3P price and commission per bag for: <strong>{data.missingPrices.join(", ")}</strong>.{" "}
          {may("settings:edit") && <button className="a-linkish" onClick={() => go("bizsettings")}>Open business settings</button>}
        </div>
      ) : null}
      <div className="b-actions">
        {may("trips:edit") && <button onClick={() => go("trips")}><b>🚚</b>Load-out / return</button>}
        {may("sales:edit") && <button onClick={() => go("sales")}><b>🧾</b>Record a sale</button>}
        {may("customers:edit") && <button onClick={() => go("customers")}><b>💵</b>Debt payment</button>}
        {may("money:edit") && <button onClick={() => go("money")}><b>🧰</b>Expense</button>}
        {may("pay:edit") && <button onClick={() => go("pay")}><b>👛</b>Chop money</button>}
        {may("close:edit") && <button onClick={() => go("close")}><b>✅</b>Close the day</button>}
        {may("production:edit") && <button onClick={() => go("production")}><b>🏭</b>Production</button>}
      </div>
      {!data ? (
        <div className="a-loading">Loading…</div>
      ) : (
        <>
          <div className="a-stats b-stats">
            <button className="a-stat" onClick={() => go("trips")}><strong>{money(data.tripMoney)}</strong><span>From {data.tripsReturned} returned trip{data.tripsReturned === 1 ? "" : "s"}</span></button>
            <div className="a-stat"><strong>{money(data.otherSales)}</strong><span>Other sales (cash {money(data.cash)}, MoMo {money(data.momo)})</span></div>
            <div className="a-stat"><strong>{money(data.creditGiven)}</strong><span>Given on credit</span></div>
            <button className="a-stat" onClick={() => go("customers")}><strong>{money(data.totalOwed)}</strong><span>Owed by {data.customersOwing} customer{data.customersOwing === 1 ? "" : "s"}</span></button>
            <button className="a-stat" onClick={() => go("money")}><strong>{money(spent)}</strong><span>Spent (fuel {money(data.fuel)}, expenses {money(data.expenses)}, staff {money(data.wagesPaid)})</span></button>
            <div className="a-stat"><strong>{data.produced}</strong><span>Bags produced</span></div>
            {data.tripShort < 0 && <button className="a-stat is-bad" onClick={() => go("trips")}><strong>{money(-data.tripShort)}</strong><span>Short on trips</span></button>}
          </div>
          {Object.keys(data.byChannel).length > 0 && (
            <section className="a-card">
              <h2>Sales by point of sale</h2>
              <ul className="b-rows">
                {Object.entries(data.byChannel).map(([ch, v]) => (
                  <li key={ch}><span>{CHANNEL_LABEL[ch] ?? ch}</span><span>{v.bags} bags</span><strong>{money(v.total)}</strong></li>
                ))}
              </ul>
            </section>
          )}
          {may("reports:view") && <button className="a-btn a-btn--ghost b-big" onClick={() => go("analysis")}>See trends and analysis →</button>}
        </>
      )}
    </>
  );
}

/* ---------------- Trips ---------------- */
export function TripsView({ boot, may, flash }: BizProps) {
  const [date, setDate] = useState(ghanaToday());
  const day = useLoad<Trip[]>(`/api/m/trips?date=${date}`, flash);
  const out = useLoad<Trip[]>(`/api/m/trips?status=out`, flash);
  const [adding, setAdding] = useState(false);
  const reload = () => Promise.all([day.reload(), out.reload()]);
  const olderOut = (out.data ?? []).filter((t) => t.date !== date);
  const canEdit = may("trips:edit");
  return (
    <>
      {canEdit && !adding && (
        <button className="a-btn a-btn--primary b-big" onClick={() => setAdding(true)}>+ New load-out</button>
      )}
      {adding && <LoadOutForm boot={boot} flash={flash} onDone={async (ok) => { setAdding(false); if (ok) await reload(); }} />}
      {olderOut.length > 0 && (
        <section className="a-card b-alert">
          <h2>Still out from an earlier day</h2>
          <div className="a-cards">{olderOut.map((t) => <TripCard key={t.id} trip={t} boot={boot} canEdit={canEdit} flash={flash} onChange={reload} />)}</div>
        </section>
      )}
      <DateBar date={date} setDate={setDate} />
      {!day.data ? <div className="a-loading">Loading…</div> : day.data.length === 0 ? <Empty>No trips on {nice(date).toLowerCase()}.</Empty> : (
        <div className="a-cards">{day.data.map((t) => <TripCard key={t.id} trip={t} boot={boot} canEdit={canEdit} flash={flash} onChange={reload} />)}</div>
      )}
    </>
  );
}

function LoadOutForm({ boot, flash, onDone }: { boot: Boot; flash: BizProps["flash"]; onDone: (ok: boolean) => void }) {
  const { busy, run } = useAction(flash);
  const vehicles = boot.vehicles.filter((v) => v.active);
  const drivers = boot.workers.filter((w) => w.active && w.job === "driver");
  const mates = boot.workers.filter((w) => w.active && w.job !== "operator");
  const products = boot.products.filter((p) => p.status === "available");
  const [f, setF] = useState({ vehicleId: "", driverId: "", mateId: "", fuelAmount: "", fuelSource: "office", notes: "" });
  const [loads, setLoads] = useState<Record<string, string>>(Object.fromEntries(products.map((p) => [p.id, ""])));
  const bags = Object.values(loads).reduce((a, b) => a + (Number(b) || 0), 0);
  if (!vehicles.length || !drivers.length)
    return (
      <section className="a-card">
        <Empty>First add a vehicle and a driver under <strong>Vehicles &amp; workers</strong>.</Empty>
        <button className="a-btn a-btn--ghost" onClick={() => onDone(false)}>Close</button>
      </section>
    );
  return (
    <form
      className="a-card b-form"
      onSubmit={async (e) => {
        e.preventDefault();
        const r = await run(
          () => api("/api/m/trips", { method: "POST", json: { ...f, mateId: f.mateId || null, loads: Object.entries(loads).map(([productId, qty]) => ({ productId, qty: Number(qty) || 0 })) } }),
          "Load-out saved"
        );
        if (r) onDone(true);
      }}
    >
      <h2>New load-out</h2>
      <Field label="Vehicle">
        <select value={f.vehicleId} onChange={(e) => setF({ ...f, vehicleId: e.target.value })} required>
          <option value="">Choose…</option>
          {vehicles.map((v) => <option key={v.id} value={v.id}>{v.code} ({v.kind})</option>)}
        </select>
      </Field>
      <Field label="Driver">
        <select value={f.driverId} onChange={(e) => setF({ ...f, driverId: e.target.value })} required>
          <option value="">Choose…</option>
          {drivers.map((w) => <option key={w.id} value={w.id}>{w.fullName}</option>)}
        </select>
      </Field>
      <Field label="Mate (optional)">
        <select value={f.mateId} onChange={(e) => setF({ ...f, mateId: e.target.value })}>
          <option value="">No mate</option>
          {mates.filter((w) => w.id !== f.driverId).map((w) => <option key={w.id} value={w.id}>{w.fullName}</option>)}
        </select>
      </Field>
      {products.map((p) => (
        <Field key={p.id} label={`${p.name} loaded`}>
          <Qty value={loads[p.id] ?? ""} onChange={(v) => setLoads({ ...loads, [p.id]: v })} />
        </Field>
      ))}
      <Field label="Fuel money (optional)">
        <Cedi value={f.fuelAmount} onChange={(v) => setF({ ...f, fuelAmount: v })} />
      </Field>
      {Number(f.fuelAmount) > 0 && (
        <Field label="Fuel paid by">
          <Chips value={f.fuelSource} options={[{ id: "office", label: "Office cash" }, { id: "station", label: "Fuel station (credit)" }]} onChange={(v) => setF({ ...f, fuelSource: v })} />
        </Field>
      )}
      <Field label="Note (optional)" wide><input value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} maxLength={500} /></Field>
      <div className="b-formfoot">
        <button type="button" className="a-btn a-btn--ghost" onClick={() => onDone(false)}>Cancel</button>
        <button className="a-btn a-btn--primary" disabled={busy || bags === 0}>{busy ? "Saving…" : `Save load-out (${bags} bags)`}</button>
      </div>
    </form>
  );
}

function TripCard({ trip, boot, canEdit, flash, onChange }: { trip: Trip; boot: Boot; canEdit: boolean; flash: BizProps["flash"]; onChange: () => void }) {
  const [returning, setReturning] = useState(false);
  const { busy, run } = useAction(flash);
  const loaded = trip.loads.reduce((a, l) => a + l.loaded, 0);
  const sold = trip.loads.reduce((a, l) => a + l.loaded - l.returned - l.damaged, 0);
  const recordedBags = Object.values(trip.recorded.qty).reduce((a, b) => a + b, 0);
  return (
    <article className={`a-card b-trip is-${trip.status}`}>
      <header>
        <div>
          <strong>{trip.vehicle.code}</strong>
          <small>{trip.driver.name}{trip.mate ? ` + ${trip.mate.name}` : ""} · {nice(trip.date)}</small>
        </div>
        <span className={`a-pill ${trip.status === "out" ? "p-invited" : "p-active"}`}>{trip.status === "out" ? "Out" : "Returned"}</span>
      </header>
      <ul className="b-rows">
        {trip.loads.map((l) => (
          <li key={l.productId}>
            <span>{productName(boot, l.productId)}</span>
            <span>{l.loaded} loaded</span>
            {trip.status === "returned" && <strong>{l.loaded - l.returned - l.damaged} sold</strong>}
          </li>
        ))}
        {trip.fuelAmount > 0 && <li><span>Fuel</span><span>{trip.fuelSource === "office" ? "office cash" : "station"}</span><strong>{money(trip.fuelAmount)}</strong></li>}
        {recordedBags > 0 && <li><span>Road sales recorded</span><span>{recordedBags} bags</span><strong>{money(trip.recorded.paid)} paid{trip.recorded.credit > 0 ? ` · ${money(trip.recorded.credit)} credit` : ""}</strong></li>}
      </ul>
      {trip.status === "returned" && (
        <div className="b-result">
          <div><span>Expected</span><strong>{money(trip.expectedHanded)}</strong></div>
          <div><span>Handed in</span><strong>{money(C(P(trip.cashHanded) + P(trip.momoHanded)))}</strong><small>cash {money(trip.cashHanded)} · MoMo {money(trip.momoHanded)}</small></div>
          <div><span>Difference</span><Diff value={trip.difference} /></div>
          <div><span>Commission ({sold} bags)</span><strong>{money(trip.commissionTotal)}</strong><small>{trip.driver.name} {money(trip.driverShare)}{trip.mate ? ` · ${trip.mate.name} ${money(trip.mateShare)}` : ""}</small></div>
          {trip.differenceNote && <p className="b-note">“{trip.differenceNote}” · received by {trip.receivedBy}</p>}
          {!trip.differenceNote && <p className="b-note">Received by {trip.receivedBy}</p>}
        </div>
      )}
      {trip.status === "out" && canEdit && !returning && (
        <footer>
          <button className="a-btn a-btn--primary" onClick={() => setReturning(true)}>Record return</button>
          {recordedBags === 0 && (
            <button
              className="a-btn a-btn--danger"
              disabled={busy}
              onClick={async () => confirm(`Remove this load-out of ${trip.vehicle.code} (${loaded} bags)? Only do this if it was entered by mistake.`) && (await run(() => api(`/api/m/trips/${trip.id}`, { method: "DELETE" }), "Load-out removed")) !== undefined && onChange()}
            >
              Remove
            </button>
          )}
        </footer>
      )}
      {returning && <ReturnForm trip={trip} boot={boot} flash={flash} onDone={(ok) => { setReturning(false); if (ok) onChange(); }} />}
    </article>
  );
}

type Preview = { sold: number; expected: number; commission: number; driverShare: number; mateShare: number; driverPct: number };
function ReturnForm({ trip, boot, flash, onDone }: { trip: Trip; boot: Boot; flash: BizProps["flash"]; onDone: (ok: boolean) => void }) {
  const { busy, run } = useAction(flash);
  const [rows, setRows] = useState<Record<string, { returned: string; damaged: string }>>(Object.fromEntries(trip.loads.map((l) => [l.productId, { returned: "0", damaged: "0" }])));
  const [f, setF] = useState({ cash: "", momo: "", receivedBy: "", differenceNote: "" });
  const [preview, setPreview] = useState<Preview | null>(null);
  const [previewErr, setPreviewErr] = useState("");
  const loads = useMemo(() => Object.entries(rows).map(([productId, r]) => ({ productId, returned: Number(r.returned) || 0, damaged: Number(r.damaged) || 0 })), [rows]);
  const seq = useRef(0);
  useEffect(() => {
    const n = ++seq.current;
    const t = setTimeout(async () => {
      try {
        const p = await api<Preview>(`/api/m/trips/${trip.id}/preview`, { method: "POST", json: { loads } });
        if (n === seq.current) { setPreview(p); setPreviewErr(""); }
      } catch (e) {
        if (n === seq.current) { setPreview(null); setPreviewErr((e as Error).message); }
      }
    }, 250);
    return () => clearTimeout(t);
  }, [loads, trip.id]);
  const handed = C(P(f.cash) + P(f.momo));
  const diff = preview && f.cash !== "" ? C(P(handed) - P(preview.expected)) : null;
  return (
    <form
      className="b-form b-return"
      onSubmit={async (e) => {
        e.preventDefault();
        const r = await run(() => api(`/api/m/trips/${trip.id}/return`, { method: "POST", json: { loads, ...f } }), "Return saved");
        if (r) onDone(true);
      }}
    >
      <h3>Return of {trip.vehicle.code}</h3>
      {trip.loads.map((l) => (
        <div key={l.productId} className="b-pair">
          <p>{productName(boot, l.productId)} <small>({l.loaded} loaded)</small></p>
          <Field label="Bags brought back"><Qty value={rows[l.productId].returned} onChange={(v) => setRows({ ...rows, [l.productId]: { ...rows[l.productId], returned: v } })} /></Field>
          <Field label="Damaged / burst"><Qty value={rows[l.productId].damaged} onChange={(v) => setRows({ ...rows, [l.productId]: { ...rows[l.productId], damaged: v } })} /></Field>
        </div>
      ))}
      {previewErr ? <p className="a-error">{previewErr}</p> : preview && (
        <div className="b-expect">
          <span>{preview.sold} bags sold → expected</span>
          <strong>{money(preview.expected)}</strong>
          <small>Commission {money(preview.commission)}{trip.mate ? ` (driver ${money(preview.driverShare)}, mate ${money(preview.mateShare)})` : ""}</small>
        </div>
      )}
      <Field label="Cash handed in"><Cedi value={f.cash} onChange={(v) => setF({ ...f, cash: v })} /></Field>
      <Field label="MoMo handed in"><Cedi value={f.momo} onChange={(v) => setF({ ...f, momo: v })} /></Field>
      <div className="b-expect is-plain"><span>Total handed in {money(handed)}</span><Diff value={diff} /></div>
      <Field label="Received by"><input value={f.receivedBy} onChange={(e) => setF({ ...f, receivedBy: e.target.value })} placeholder="Name of the person who took the money" required minLength={2} /></Field>
      {diff !== null && diff !== 0 && (
        <Field label={diff < 0 ? "Why is it short? (required)" : "Note on the extra money"} wide>
          <textarea rows={2} value={f.differenceNote} onChange={(e) => setF({ ...f, differenceNote: e.target.value })} required={diff < 0} minLength={diff < 0 ? 3 : 0} />
        </Field>
      )}
      <div className="b-formfoot">
        <button type="button" className="a-btn a-btn--ghost" onClick={() => onDone(false)}>Cancel</button>
        <button className="a-btn a-btn--primary" disabled={busy || !!previewErr || f.cash === ""}>{busy ? "Saving…" : "Save return"}</button>
      </div>
    </form>
  );
}

/* ---------------- Customer picker ---------------- */
type Pick = { customer: Customer | null; phone: string; name: string };
function CustomerPicker({ value, onChange, required, kind, flash }: { value: Pick; onChange: (p: Pick) => void; required?: boolean; kind?: Customer["kind"]; flash: BizProps["flash"] }) {
  const [q, setQ] = useState("");
  const [list, setList] = useState<Customer[]>([]);
  useEffect(() => {
    const s = q.trim();
    if (s.length < 2) return setList([]);
    const t = setTimeout(() => {
      api<Customer[]>(`/api/m/customers?q=${encodeURIComponent(s)}${kind ? `&kind=${kind}` : ""}`).then(setList).catch((e) => flash(e.message, true));
    }, 250);
    return () => clearTimeout(t);
  }, [q, kind, flash]);
  if (value.customer) {
    const c = value.customer;
    return (
      <div className="b-picked">
        <div>
          <strong>{c.name}</strong>
          <small>{prettyPhone(c.phone)} · {KIND_LABEL[c.kind]} · {PT_LABEL[c.priceType]} price</small>
          {c.balance > 0 && <em>Owes {money(c.balance)}</em>}
        </div>
        <button type="button" className="a-btn a-btn--ghost" onClick={() => onChange({ customer: null, phone: "", name: "" })}>Change</button>
      </div>
    );
  }
  return (
    <div className="b-picker">
      <input placeholder={`Search name or phone${required ? "" : " (optional)"}`} value={q} onChange={(e) => { setQ(e.target.value); onChange({ customer: null, phone: /\d{6,}/.test(e.target.value) ? e.target.value : value.phone, name: value.name }); }} />
      {list.length > 0 && (
        <ul>
          {list.slice(0, 8).map((c) => (
            <li key={c.id}>
              <button type="button" onClick={() => { onChange({ customer: c, phone: "", name: "" }); setQ(""); setList([]); }}>
                <strong>{c.name}</strong> <small>{prettyPhone(c.phone)} · {KIND_LABEL[c.kind]}{c.balance > 0 ? ` · owes ${money(c.balance)}` : ""}</small>
              </button>
            </li>
          ))}
        </ul>
      )}
      {q.trim().length >= 2 && list.length === 0 && (
        <div className="b-newcust">
          <small>Not found. Add as a new customer:</small>
          <input placeholder="Phone number" inputMode="tel" value={value.phone} onChange={(e) => onChange({ ...value, phone: e.target.value })} />
          <input placeholder="Customer name" value={value.name} onChange={(e) => onChange({ ...value, name: e.target.value })} />
        </div>
      )}
    </div>
  );
}

/* ---------------- Sales ---------------- */
export function SalesView({ boot, may, flash }: BizProps) {
  const [date, setDate] = useState(ghanaToday());
  const sales = useLoad<Sale[]>(`/api/m/sales?date=${date}`, flash);
  const { busy, run } = useAction(flash);
  const totals = useMemo(() => {
    const l = sales.data ?? [];
    return { bags: l.reduce((a, s) => a + s.qty, 0), total: C(l.reduce((a, s) => a + P(s.total), 0)), credit: C(l.reduce((a, s) => a + P(s.credit), 0)) };
  }, [sales.data]);
  return (
    <>
      {may("sales:edit") && <SaleForm boot={boot} flash={flash} date={date} onSaved={sales.reload} />}
      <DateBar date={date} setDate={setDate} />
      <section className="a-card">
        <h2>Sales · {nice(date)} <small className="b-sub">{totals.bags} bags · {money(totals.total)}{totals.credit > 0 ? ` · ${money(totals.credit)} on credit` : ""}</small></h2>
        {!sales.data ? <div className="a-loading">Loading…</div> : sales.data.length === 0 ? <Empty>No sales recorded.</Empty> : (
          <ul className="b-list">
            {sales.data.map((s) => (
              <li key={s.id}>
                <div>
                  <strong>{s.qty} × {productName(boot, s.productId)} <span className="b-tag">{CHANNEL_LABEL[s.channel] ?? s.channel}</span></strong>
                  <small>{time(s.createdAt)}{s.customerName ? ` · ${s.customerName}` : ""} · {PT_LABEL[s.priceType]} {money(s.unitPrice)}</small>
                  {s.credit > 0 && <em>Credit {money(s.credit)}</em>}
                </div>
                <div className="b-right">
                  <strong>{money(s.total)}</strong>
                  {may("sales:edit") && (
                    <button
                      className="a-link-danger"
                      disabled={busy}
                      onClick={async () => {
                        const reason = prompt("Why remove this sale? (for the audit log)");
                        if (reason && (await run(() => api(`/api/m/sales/${s.id}?reason=${encodeURIComponent(reason)}`, { method: "DELETE" }), "Sale removed")) !== undefined) sales.reload();
                      }}
                    >
                      Remove
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

function SaleForm({ boot, flash, date, onSaved }: { boot: Boot; flash: BizProps["flash"]; date: string; onSaved: () => void }) {
  const { busy, run } = useAction(flash);
  const products = boot.products.filter((p) => p.status === "available");
  const [channel, setChannel] = useState<string>("office");
  const [productId, setProductId] = useState(products[0]?.id ?? "");
  const [qty, setQty] = useState("1");
  const [priceType, setPriceType] = useState<PriceType>("normal");
  const [pick, setPick] = useState<Pick>({ customer: null, phone: "", name: "" });
  const [pay, setPay] = useState({ cash: "", momo: "", momoRef: "", delivery: "", note: "" });
  const [tripId, setTripId] = useState("");
  const [trips, setTrips] = useState<Trip[]>([]);
  useEffect(() => {
    if (channel === "trip") api<Trip[]>("/api/m/trips?status=out").then(setTrips).catch(() => setTrips([]));
  }, [channel]);
  useEffect(() => {
    if (channel === "3p") setPriceType("3p");
    else if (pick.customer) setPriceType(pick.customer.priceType === "3p" ? "normal" : pick.customer.priceType);
    else setPriceType((p) => (p === "3p" ? "normal" : p));
  }, [channel, pick.customer]);
  const product = products.find((p) => p.id === productId);
  const unit = product?.prices[priceType] ?? null;
  const totalP = unit === null ? 0 : P(unit) * (Number(qty) || 0);
  const paidP = P(pay.cash) + P(pay.momo);
  const creditP = totalP - paidP;
  const needCustomer = channel === "3p" || channel === "own_truck";
  const blocked3p = channel === "3p" && pick.customer && pick.customer.balance > 0;
  const reset = () => { setQty("1"); setPick({ customer: null, phone: "", name: "" }); setPay({ cash: "", momo: "", momoRef: "", delivery: "", note: "" }); };

  if (!products.length) return <section className="a-card"><Empty>No products are on sale yet.</Empty></section>;
  return (
    <form
      className="a-card b-form"
      onSubmit={async (e) => {
        e.preventDefault();
        const r = await run(
          () =>
            api("/api/m/sales", {
              method: "POST",
              json: {
                channel, date, tripId: channel === "trip" ? tripId : undefined, productId, qty: Number(qty), priceType,
                customerId: pick.customer?.id, phone: pick.customer ? undefined : pick.phone, customerName: pick.customer ? undefined : pick.name,
                paidCash: pay.cash, paidMomo: pay.momo, momoRef: pay.momoRef, delivery: pay.delivery, note: pay.note,
              },
            }),
          "Sale saved"
        );
        if (r) { reset(); onSaved(); }
      }}
    >
      <h2>Record a sale {date !== ghanaToday() && <small className="b-sub">for {nice(date)}</small>}</h2>
      <Field label="Point of sale" wide>
        <Chips value={channel} options={CHANNELS.map((c) => ({ id: c.id, label: c.label }))} onChange={(v) => { setChannel(v); setTripId(""); }} />
        <small>{CHANNELS.find((c) => c.id === channel)?.help}</small>
      </Field>
      {channel === "trip" && (
        <Field label="Which vehicle?" wide>
          <select value={tripId} onChange={(e) => setTripId(e.target.value)} required>
            <option value="">Choose a vehicle that is out…</option>
            {trips.map((t) => <option key={t.id} value={t.id}>{t.vehicle.code} · {t.driver.name}</option>)}
          </select>
          {trips.length === 0 && <small>No vehicle is out right now.</small>}
        </Field>
      )}
      <Field label={needCustomer ? "Customer" : "Customer (needed for credit)"} wide>
        <CustomerPicker value={pick} onChange={setPick} required={needCustomer} kind={channel === "3p" ? "3p" : undefined} flash={flash} />
      </Field>
      {blocked3p && <p className="b-warn">{pick.customer!.name} owes {money(pick.customer!.balance)}. They must pay before taking a new load. Record the payment under Customers.</p>}
      <Field label="Product">
        <select value={productId} onChange={(e) => setProductId(e.target.value)}>
          {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </Field>
      <Field label="Bags"><Qty value={qty} onChange={setQty} min={1} /></Field>
      {channel !== "3p" && (
        <Field label="Price">
          <Chips value={priceType} options={(["normal", "bulk"] as PriceType[]).map((t) => ({ id: t, label: `${PT_LABEL[t]} ${product?.prices[t] !== null && product?.prices[t] !== undefined ? money(product.prices[t]) : "—"}` }))} onChange={setPriceType} />
        </Field>
      )}
      <div className="b-expect">
        <span>Total {channel === "3p" ? `(3P price ${money(unit)})` : ""}</span>
        <strong>{unit === null ? "No price set" : money(C(totalP))}</strong>
      </div>
      <Field label="Paid in cash">
        <div className="b-inline">
          <Cedi value={pay.cash} onChange={(v) => setPay({ ...pay, cash: v })} />
          <button type="button" className="a-btn a-btn--ghost" onClick={() => setPay({ ...pay, cash: (C(totalP - P(pay.momo))).toFixed(2) })}>Full</button>
        </div>
      </Field>
      <Field label="Paid by MoMo">
        <Cedi value={pay.momo} onChange={(v) => setPay({ ...pay, momo: v })} />
      </Field>
      {P(pay.momo) > 0 && <Field label="MoMo reference (optional)"><input value={pay.momoRef} onChange={(e) => setPay({ ...pay, momoRef: e.target.value })} maxLength={60} /></Field>}
      {channel === "phone" && <Field label="Deliver to" wide><input value={pay.delivery} onChange={(e) => setPay({ ...pay, delivery: e.target.value })} placeholder="Town / landmark" maxLength={200} /></Field>}
      <div className={`b-expect is-plain ${creditP < 0 ? "is-bad" : ""}`}>
        {creditP > 0 ? <span>On credit: <strong>{money(C(creditP))}</strong></span> : creditP < 0 ? <span>Paid is more than the total</span> : <span>Fully paid ✓</span>}
      </div>
      <Field label="Note (optional)" wide><input value={pay.note} onChange={(e) => setPay({ ...pay, note: e.target.value })} maxLength={300} /></Field>
      <div className="b-formfoot">
        <button className="a-btn a-btn--primary b-big" disabled={busy || unit === null || creditP < 0 || !!blocked3p || (needCustomer && !pick.customer && !(pick.phone && pick.name))}>
          {busy ? "Saving…" : "Save sale"}
        </button>
      </div>
    </form>
  );
}

/* ---------------- Customers ---------------- */
export function CustomersView({ may, flash }: BizProps) {
  const [q, setQ] = useState("");
  const [kind, setKind] = useState("");
  const [owing, setOwing] = useState(false);
  const [search, setSearch] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setSearch(q), 300);
    return () => clearTimeout(t);
  }, [q]);
  const list = useLoad<Customer[]>(`/api/m/customers?q=${encodeURIComponent(search)}&kind=${kind}&owing=${owing ? 1 : 0}`, flash);
  const [open, setOpen] = useState<string | "new" | null>(null);
  const totalOwed = C((list.data ?? []).reduce((a, c) => a + Math.max(0, P(c.balance)), 0));
  return (
    <>
      <div className="b-toolbar">
        <input placeholder="Search name or phone" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="a-filters">
          {[{ id: "", label: "All" }, { id: "normal", label: "Normal" }, { id: "own_truck", label: "Own truck" }, { id: "3p", label: "3P" }].map((k) => (
            <button key={k.id} className={kind === k.id ? "is-active" : ""} onClick={() => setKind(k.id)}>{k.label}</button>
          ))}
          <button className={owing ? "is-active" : ""} onClick={() => setOwing((o) => !o)}>Owing only</button>
        </div>
        {may("customers:edit") && <button className="a-btn a-btn--primary" onClick={() => setOpen("new")}>+ New customer</button>}
      </div>
      {open === "new" && <CustomerForm flash={flash} onDone={(ok) => { setOpen(null); if (ok) list.reload(); }} />}
      <section className="a-card">
        <h2>Customers {list.data && <small className="b-sub">{list.data.length} shown · owing {money(totalOwed)}</small>}</h2>
        {!list.data ? <div className="a-loading">Loading…</div> : list.data.length === 0 ? <Empty>No customers found.</Empty> : (
          <ul className="b-list">
            {list.data.map((c) => (
              <li key={c.id} className="is-tap">
                <button className="b-rowbtn" onClick={() => setOpen(open === c.id ? null : c.id)}>
                  <div>
                    <strong>{c.name} <span className="b-tag">{KIND_LABEL[c.kind]}</span></strong>
                    <small>{prettyPhone(c.phone)}{c.town ? ` · ${c.town}` : ""}{c.creditLimit !== null ? ` · limit ${money(c.creditLimit)}` : ""}</small>
                  </div>
                  <div className="b-right">{c.balance > 0 ? <em>Owes {money(c.balance)}</em> : <small>Nothing owed</small>}</div>
                </button>
                {open === c.id && <CustomerDetail c={c} may={may} flash={flash} onChange={() => list.reload()} />}
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

function CustomerForm({ c, flash, onDone }: { c?: Customer; flash: BizProps["flash"]; onDone: (ok: boolean) => void }) {
  const { busy, run } = useAction(flash);
  const [f, setF] = useState({ name: c?.name ?? "", phone: c?.phone ?? "", kind: c?.kind ?? "normal", priceType: c?.priceType ?? "normal", creditLimit: c?.creditLimit?.toString() ?? "", notes: c?.notes ?? "", town: c?.town ?? "" });
  return (
    <form
      className={c ? "b-form" : "a-card b-form"}
      onSubmit={async (e) => {
        e.preventDefault();
        const r = await run(() => api(c ? `/api/m/customers/${c.id}` : "/api/m/customers", { method: c ? "PATCH" : "POST", json: f }), "Customer saved");
        if (r) onDone(true);
      }}
    >
      {!c && <h2>New customer</h2>}
      <Field label="Name"><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required minLength={2} maxLength={120} /></Field>
      <Field label="Phone"><input inputMode="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} required /></Field>
      <Field label="Type"><Chips value={f.kind} options={[{ id: "normal", label: "Normal" }, { id: "own_truck", label: "Own truck" }, { id: "3p", label: "3P" }]} onChange={(v) => setF({ ...f, kind: v, priceType: v === "3p" ? "3p" : f.priceType === "3p" ? "normal" : f.priceType })} /></Field>
      {f.kind !== "3p" && <Field label="Usual price"><Chips value={f.priceType} options={[{ id: "normal", label: "Normal" }, { id: "bulk", label: "Bulk" }]} onChange={(v) => setF({ ...f, priceType: v })} /></Field>}
      <Field label="Town / area"><input value={f.town} onChange={(e) => setF({ ...f, town: e.target.value })} maxLength={80} placeholder="e.g. Tuobodom" /></Field>
      <Field label="Credit limit" hint="Leave empty for no limit"><Cedi value={f.creditLimit} onChange={(v) => setF({ ...f, creditLimit: v })} placeholder="No limit" /></Field>
      <Field label="Notes" wide><input value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} maxLength={500} /></Field>
      <div className="b-formfoot">
        <button type="button" className="a-btn a-btn--ghost" onClick={() => onDone(false)}>Cancel</button>
        <button className="a-btn a-btn--primary" disabled={busy}>{busy ? "Saving…" : "Save customer"}</button>
      </div>
    </form>
  );
}

type History = { sales: { id: string; sale_date: string; channel: string; qty: number; total: number; credit: number }[]; payments: { id: string; pay_date: string; amount: number; method: string; momo_ref: string; note: string }[] };
function CustomerDetail({ c, may, flash, onChange }: { c: Customer; may: BizProps["may"]; flash: BizProps["flash"]; onChange: () => void }) {
  const hist = useLoad<History>(`/api/m/customers/${c.id}/history`, flash);
  const { busy, run } = useAction(flash);
  const [editing, setEditing] = useState(false);
  const [pay, setPay] = useState({ amount: "", method: "cash", momoRef: "", note: "" });
  const canEdit = may("customers:edit");
  return (
    <div className="b-detail">
      <div className="b-inline">
        <a className="a-btn a-btn--ghost" href={telHref(c.phone)}>Call</a>
        {c.balance > 0 && (
          <a
            className="a-btn a-btn--ghost"
            target="_blank"
            rel="noreferrer"
            href={whatsappHref(intlPhone(c.phone), `Hello ${c.name.split(" ")[0]}, this is Vitality Purified Mineral Water. A kind reminder that GHC ${c.balance.toFixed(2)} is still to be paid. Thank you for your business!`)}
          >
            WhatsApp reminder
          </a>
        )}
        {canEdit && <button className="a-btn a-btn--ghost" onClick={() => setEditing((v) => !v)}>{editing ? "Close edit" : "Edit"}</button>}
        {canEdit && c.balance <= 0 && (
          <button className="a-btn a-btn--danger" disabled={busy} onClick={async () => confirm(`Remove ${c.name}? Their history is kept.`) && (await run(() => api(`/api/m/customers/${c.id}`, { method: "DELETE" }), "Customer removed")) !== undefined && onChange()}>
            Remove
          </button>
        )}
      </div>
      {editing && <CustomerForm c={c} flash={flash} onDone={(ok) => { setEditing(false); if (ok) onChange(); }} />}
      {canEdit && c.balance > 0 && (
        <form
          className="b-form b-pay"
          onSubmit={async (e) => {
            e.preventDefault();
            const r = await run(() => api(`/api/m/customers/${c.id}/payment`, { method: "POST", json: pay }), "Payment recorded");
            if (r) { setPay({ amount: "", method: "cash", momoRef: "", note: "" }); onChange(); }
          }}
        >
          <h3>Record a payment (owes {money(c.balance)})</h3>
          <Field label="Amount">
            <div className="b-inline">
              <Cedi value={pay.amount} onChange={(v) => setPay({ ...pay, amount: v })} />
              <button type="button" className="a-btn a-btn--ghost" onClick={() => setPay({ ...pay, amount: c.balance.toFixed(2) })}>All</button>
            </div>
          </Field>
          <Field label="Paid by"><Chips value={pay.method} options={[{ id: "cash", label: "Cash" }, { id: "momo", label: "MoMo" }]} onChange={(v) => setPay({ ...pay, method: v })} /></Field>
          {pay.method === "momo" && <Field label="MoMo reference"><input value={pay.momoRef} onChange={(e) => setPay({ ...pay, momoRef: e.target.value })} maxLength={60} /></Field>}
          <div className="b-formfoot"><button className="a-btn a-btn--primary" disabled={busy || !(P(pay.amount) > 0)}>{busy ? "Saving…" : "Save payment"}</button></div>
        </form>
      )}
      {hist.data && (
        <div className="b-hist">
          <h3>History</h3>
          {hist.data.sales.length + hist.data.payments.length === 0 ? <Empty>Nothing yet.</Empty> : (
            <ul className="b-rows">
              {[
                ...hist.data.sales.map((s) => ({ k: "s" + s.id, d: s.sale_date, text: `${s.qty} bags · ${CHANNEL_LABEL[s.channel] ?? s.channel}`, amt: money(Number(s.total)), extra: Number(s.credit) > 0 ? `credit ${money(Number(s.credit))}` : "" })),
                ...hist.data.payments.map((p) => ({ k: "p" + p.id, d: p.pay_date, text: `Paid (${p.method})${p.momo_ref ? ` ${p.momo_ref}` : ""}`, amt: money(Number(p.amount)), extra: "" })),
              ]
                .sort((a, b) => b.d.localeCompare(a.d))
                .slice(0, 30)
                .map((r) => <li key={r.k}><span>{nice(r.d)}</span><span>{r.text}{r.extra ? ` · ${r.extra}` : ""}</span><strong>{r.amt}</strong></li>)}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

/* ---------------- Daily close ---------------- */
type CloseData = {
  date: string; firstClose: boolean; previousClose: string | null; tripsOut: number;
  cash: { opening: number; trips: number; sales: number; debtPaid: number; fuel: number; expenses: number; wages: number; banked: number };
  cashExpected: number; momo: { received: number; paidOut: number }; momoExpected: number; creditGiven: number;
  stock: { productId: string; name: string; opening: number | null; produced: number; loaded: number; returned: number; sold: number; damaged: number; expected: number | null; counted: number | null }[];
  closed: { cashCounted: number; cashDifference: number; note: string; closedAt: string } | null;
};
export function CloseView({ may, flash }: BizProps) {
  const [date, setDate] = useState(ghanaToday());
  const { data, reload } = useLoad<CloseData>(`/api/m/close?date=${date}`, flash);
  const { busy, run } = useAction(flash);
  const [cash, setCash] = useState("");
  const [note, setNote] = useState("");
  const [counts, setCounts] = useState<Record<string, string>>({});
  useEffect(() => { setCash(""); setNote(""); setCounts({}); }, [date]);
  if (!data) return <><DateBar date={date} setDate={setDate} /><div className="a-loading">Loading…</div></>;
  const cashDiff = cash === "" ? null : C(P(cash) - P(data.cashExpected));
  const stockOff = data.stock.some((s) => s.expected !== null && counts[s.productId] !== undefined && counts[s.productId] !== "" && Number(counts[s.productId]) !== s.expected);
  const needNote = (cashDiff !== null && cashDiff !== 0) || stockOff;
  const allCounted = data.stock.every((s) => (counts[s.productId] ?? "") !== "");
  const canClose = may("close:edit") && !data.closed;
  return (
    <>
      <DateBar date={date} setDate={setDate} />
      {data.tripsOut > 0 && !data.closed && <p className="b-warn">{data.tripsOut} vehicle{data.tripsOut > 1 ? "s are" : " is"} still out. Record the return before closing the day.</p>}
      <section className="a-card">
        <h2>Cash {data.closed ? <span className="a-pill p-active">Closed</span> : null}</h2>
        <ul className="b-rows">
          {!data.firstClose && <li><span>Left at the last close</span><span /><strong>{money(data.cash.opening)}</strong></li>}
          <li><span>Handed in from trips</span><span /><strong>{money(data.cash.trips)}</strong></li>
          <li><span>Other sales (cash)</span><span /><strong>{money(data.cash.sales)}</strong></li>
          <li><span>Debt payments (cash)</span><span /><strong>{money(data.cash.debtPaid)}</strong></li>
          {data.cash.fuel > 0 && <li><span>Fuel paid from office</span><span /><strong>− {money(data.cash.fuel)}</strong></li>}
          {data.cash.expenses > 0 && <li><span>Expenses paid in cash</span><span /><strong>− {money(data.cash.expenses)}</strong></li>}
          {data.cash.wages > 0 && <li><span>Staff pay in cash (chop money, advances)</span><span /><strong>− {money(data.cash.wages)}</strong></li>}
          {data.cash.banked > 0 && <li><span>Taken to the bank</span><span /><strong>− {money(data.cash.banked)}</strong></li>}
          <li className="is-total"><span>Cash expected in the drawer</span><span /><strong>{money(data.cashExpected)}</strong></li>
          <li><span>MoMo received{data.momo.paidOut > 0 ? ` (${money(data.momo.received)} in, ${money(data.momo.paidOut)} out)` : ""}</span><span /><strong>{money(data.momoExpected)}</strong></li>
          <li><span>Given on credit today</span><span /><strong>{money(data.creditGiven)}</strong></li>
        </ul>
        {data.closed ? (
          <div className="b-expect is-plain"><span>Counted {money(data.closed.cashCounted)}</span><Diff value={data.closed.cashDifference} /></div>
        ) : canClose && (
          <>
            <Field label="Cash counted in the drawer"><Cedi value={cash} onChange={setCash} /></Field>
            {cashDiff !== null && <div className="b-expect is-plain"><span>Against expected</span><Diff value={cashDiff} /></div>}
          </>
        )}
      </section>
      <section className="a-card">
        <h2>Bags in the store</h2>
        {data.firstClose && !data.closed && <p className="a-hint">This is the first close. Count the bags carefully: this count becomes the starting stock.</p>}
        <div className="b-stock">
          {data.stock.map((s) => {
            const counted = data.closed ? s.counted : counts[s.productId];
            const off = s.expected !== null && counted !== undefined && counted !== "" && counted !== null && Number(counted) !== s.expected;
            return (
              <div key={s.productId} className="b-stockcard">
                <strong>{s.name}</strong>
                <div className="b-moves">
                  <span>Start <b>{s.opening ?? "—"}</b></span>
                  <span>+ Made <b>{s.produced}</b></span>
                  <span>− Loaded <b>{s.loaded}</b></span>
                  <span>+ Back <b>{s.returned}</b></span>
                  <span>− Sold <b>{s.sold}</b></span>
                  <span>− Damaged <b>{s.damaged}</b></span>
                </div>
                <div className="b-stockfoot">
                  <div><small>Expected</small><b>{s.expected ?? "First count"}</b></div>
                  <div>
                    <small>Counted</small>
                    {data.closed ? <b className={off ? "b-bad" : ""}>{s.counted}</b> : canClose ? (
                      <input className="b-count" inputMode="numeric" value={counts[s.productId] ?? ""} onChange={(e) => setCounts({ ...counts, [s.productId]: e.target.value.replace(/\D/g, "").slice(0, 7) })} />
                    ) : <b>—</b>}
                  </div>
                  {off && <span className="b-diff is-short">{Number(counted) - (s.expected ?? 0) > 0 ? "+" : ""}{Number(counted) - (s.expected ?? 0)} bags</span>}
                </div>
              </div>
            );
          })}
        </div>
      </section>
      {data.closed ? (
        <section className="a-card">
          <p>Closed at {time(data.closed.closedAt)}{data.closed.note ? ` · “${data.closed.note}”` : ""}</p>
          {may("settings:edit") && (
            <button
              className="a-btn a-btn--danger"
              disabled={busy}
              onClick={async () => {
                const reason = prompt("Why reopen this day? (for the audit log)");
                if (reason && (await run(() => api("/api/m/close/day/reopen", { method: "POST", json: { date, reason } }), "Day reopened")) !== undefined) reload();
              }}
            >
              Reopen this day
            </button>
          )}
        </section>
      ) : canClose && (
        <form
          className="a-card b-form"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!confirm("Close the day? After closing, nothing on this day can be changed (unless the admin reopens it).")) return;
            const r = await run(
              () => api("/api/m/close", { method: "POST", json: { date, cashCounted: cash, note, stock: data.stock.map((s) => ({ productId: s.productId, counted: Number(counts[s.productId]) })) } }),
              "Day closed"
            );
            if (r) reload();
          }}
        >
          {needNote && <Field label="Why don’t the counts match? (required)" wide><textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} required minLength={3} /></Field>}
          {!needNote && <Field label="Note (optional)" wide><input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} /></Field>}
          <div className="b-formfoot"><button className="a-btn a-btn--primary b-big" disabled={busy || cash === "" || !allCounted || data.tripsOut > 0}>{busy ? "Saving…" : "Close the day"}</button></div>
        </form>
      )}
    </>
  );
}

/* ---------------- Production & damages ---------------- */
const STAGE_LABEL: Record<string, string> = { production: "Production", storage: "Store", loading: "Loading", delivery: "Delivery", other: "Other" };
type ProdEntry = { id: string; date: string; productId: string; qty: number; rollsUsed: number; note: string; operator: { id: string; name: string } | null; createdAt: string };
type Damage = { id: string; date: string; productId: string; qty: number; stage: string; note: string; createdAt: string };
type RollNow = { id: string; status: string; quantity: number; used: number; bags: number };
export function ProductionView({ boot, may, flash, go }: BizProps) {
  const rolls = useLoad<RollNow[]>("/api/m/rolls", flash);
  const roll = rolls.data?.find((r) => r.status === "in_use");
  const [yieldMsg, setYieldMsg] = useState("");
  const [date, setDate] = useState(ghanaToday());
  const prod = useLoad<ProdEntry[]>(may("production:view") ? `/api/m/production?date=${date}` : null, flash);
  const dmg = useLoad<Damage[]>(`/api/m/damages?date=${date}`, flash);
  const { busy, run } = useAction(flash);
  const products = boot.products.filter((p) => p.status === "available");
  const operators = boot.workers.filter((w) => w.active && (w.job === "operator" || w.job === "other"));
  const unit = boot.settings.roll_unit === "kg" ? "kg of roll" : "rolls";
  const [p, setP] = useState({ productId: products[0]?.id ?? "", qty: "", rollsUsed: "", operatorId: "", note: "" });
  const [d, setD] = useState({ productId: products[0]?.id ?? "", qty: "", stage: "storage", note: "" });
  const canProd = may("production:edit");
  const canDmg = may("production:edit") || may("close:edit");
  const del = async (kind: "production" | "damages", id: string) => {
    if (!confirm("Remove this entry?")) return;
    if ((await run(() => api(`/api/m/${kind}/${id}`, { method: "DELETE" }), "Removed")) !== undefined) (kind === "production" ? prod : dmg).reload();
  };
  return (
    <>
      <DateBar date={date} setDate={setDate} />
      {canProd && (
        <form
          className="a-card b-form"
          onSubmit={async (e) => {
            e.preventDefault();
            const r = await run(() => api<{ warning?: string }>("/api/m/production", { method: "POST", json: { ...p, date, operatorId: p.operatorId || null } }), "Production saved");
            if (r) { setP({ ...p, qty: "", rollsUsed: "", note: "" }); setYieldMsg(r.warning ?? ""); prod.reload(); rolls.reload(); }
          }}
        >
          <h2>Bags produced</h2>
          {roll ? (
            <div className="r-strip">
              <span>Roll order in use: <strong>{Math.max(0, roll.quantity - roll.used)}</strong> of {roll.quantity} {unit} left{roll.used ? ` · ${Math.round(roll.bags / roll.used)} bags per roll` : ""}</span>
              <button type="button" className="a-linkish" onClick={() => go("rolls")}>New roll / order batch →</button>
            </div>
          ) : (
            <div className="r-strip is-warn"><span>No roll order is in use, so rolls can’t be tracked.</span><button type="button" className="a-linkish" onClick={() => go("rolls")}>Set it up →</button></div>
          )}
          {yieldMsg && <p className="b-warn">⚠ {yieldMsg}</p>}
          <Field label="Product"><select value={p.productId} onChange={(e) => setP({ ...p, productId: e.target.value })}>{products.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>
          <Field label="Bags"><Qty value={p.qty} onChange={(v) => setP({ ...p, qty: v })} min={1} /></Field>
          <Field label={`Rolls used (${unit})`}><Qty value={p.rollsUsed} onChange={(v) => setP({ ...p, rollsUsed: v })} /></Field>
          <Field label="Operator (optional)">
            <select value={p.operatorId} onChange={(e) => setP({ ...p, operatorId: e.target.value })}>
              <option value="">—</option>
              {operators.map((w) => <option key={w.id} value={w.id}>{w.fullName}</option>)}
            </select>
          </Field>
          <Field label="Note (optional)" wide><input value={p.note} onChange={(e) => setP({ ...p, note: e.target.value })} maxLength={300} /></Field>
          <div className="b-formfoot"><button className="a-btn a-btn--primary" disabled={busy || !(Number(p.qty) > 0)}>{busy ? "Saving…" : "Save production"}</button></div>
        </form>
      )}
      {prod.data && (
        <section className="a-card">
          <h2>Produced · {nice(date)} <small className="b-sub">{prod.data.reduce((a, x) => a + x.qty, 0)} bags · {prod.data.reduce((a, x) => a + x.rollsUsed, 0)} {unit}</small></h2>
          {prod.data.length === 0 ? <Empty>Nothing recorded.</Empty> : (
            <ul className="b-list">
              {prod.data.map((x) => (
                <li key={x.id}>
                  <div><strong>{x.qty} × {productName(boot, x.productId)}</strong><small>{time(x.createdAt)}{x.operator ? ` · ${x.operator.name}` : ""}{x.rollsUsed ? ` · ${x.rollsUsed} ${unit}` : ""}{x.note ? ` · ${x.note}` : ""}</small></div>
                  {canProd && <button className="a-link-danger" disabled={busy} onClick={() => del("production", x.id)}>Remove</button>}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
      {canDmg && (
        <form
          className="a-card b-form"
          onSubmit={async (e) => {
            e.preventDefault();
            const r = await run(() => api("/api/m/damages", { method: "POST", json: { ...d, date } }), "Damaged bags recorded");
            if (r) { setD({ ...d, qty: "", note: "" }); dmg.reload(); }
          }}
        >
          <h2>Damaged bags <small className="b-sub">(in the factory or store; damage on a trip goes on the trip return)</small></h2>
          <Field label="Product"><select value={d.productId} onChange={(e) => setD({ ...d, productId: e.target.value })}>{products.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>
          <Field label="Bags"><Qty value={d.qty} onChange={(v) => setD({ ...d, qty: v })} min={1} /></Field>
          <Field label="Where" wide><Chips value={d.stage} options={[{ id: "production", label: "Production" }, { id: "storage", label: "Store" }, { id: "loading", label: "Loading" }, { id: "other", label: "Other" }]} onChange={(v) => setD({ ...d, stage: v })} /></Field>
          <Field label="What happened?" wide><input value={d.note} onChange={(e) => setD({ ...d, note: e.target.value })} required minLength={3} maxLength={300} /></Field>
          <div className="b-formfoot"><button className="a-btn a-btn--primary" disabled={busy || !(Number(d.qty) > 0)}>{busy ? "Saving…" : "Save damaged bags"}</button></div>
        </form>
      )}
      {dmg.data && dmg.data.length > 0 && (
        <section className="a-card">
          <h2>Damaged · {nice(date)}</h2>
          <ul className="b-list">
            {dmg.data.map((x) => (
              <li key={x.id}>
                <div><strong>{x.qty} × {productName(boot, x.productId)} <span className="b-tag">{STAGE_LABEL[x.stage] ?? x.stage}</span></strong><small>{time(x.createdAt)} · {x.note}</small></div>
                {canDmg && <button className="a-link-danger" disabled={busy} onClick={() => del("damages", x.id)}>Remove</button>}
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

/* ---------------- Vehicles & workers ---------------- */
const PAY_SHORT: Record<Worker["payType"], string> = {
  none: "pay not set", trip_commission: "commission per bag", per_bags_produced: "per bags produced", daily: "daily money", monthly: "monthly salary", mixed: "mixed pay",
};
function WorkerForm({ w, flash, onDone }: { w?: Worker; flash: BizProps["flash"]; onDone: (ok: boolean) => void }) {
  const { busy, run } = useAction(flash);
  const [f, setF] = useState({
    fullName: w?.fullName ?? "", job: w?.job ?? "driver", phone: w?.phone ?? "",
    payType: w?.payType ?? "trip_commission", payout: w?.payout ?? "month_end",
    dailyRate: w?.dailyRate ? String(w.dailyRate) : "", monthlySalary: w?.monthlySalary ? String(w.monthlySalary) : "", ratePer100Bags: w?.ratePer100Bags ? String(w.ratePer100Bags) : "",
    idNumber: w?.idNumber ?? "", guarantor: w?.guarantor ?? "", notes: w?.notes ?? "",
  });
  const show = (part: string) => f.payType === part || f.payType === "mixed";
  return (
    <form
      className="b-form b-addrow"
      onSubmit={async (e) => {
        e.preventDefault();
        const json = { ...f, dailyRate: f.dailyRate || "0", monthlySalary: f.monthlySalary || "0", ratePer100Bags: f.ratePer100Bags || "0" };
        const r = await run(() => api(w ? `/api/m/workers/${w.id}` : "/api/m/workers", { method: w ? "PATCH" : "POST", json }), w ? "Worker saved" : "Worker added");
        if (r) onDone(true);
      }}
    >
      {!w && <h3>New worker</h3>}
      <Field label="Full name"><input value={f.fullName} onChange={(e) => setF({ ...f, fullName: e.target.value })} required minLength={2} maxLength={120} /></Field>
      <Field label="Job">
        <select value={f.job} onChange={(e) => setF({ ...f, job: e.target.value, payType: e.target.value === "operator" ? "per_bags_produced" : e.target.value === "other" ? "monthly" : "trip_commission" })}>
          {Object.entries(JOB_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
      </Field>
      <Field label="Phone (optional)"><input inputMode="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
      <Field label="How is this person paid?">
        <select value={f.payType} onChange={(e) => setF({ ...f, payType: e.target.value as Worker["payType"] })}>
          <option value="trip_commission">Commission per bag (driver / mate on trips)</option>
          <option value="per_bags_produced">Per bags produced (operator)</option>
          <option value="daily">Daily money</option>
          <option value="monthly">Monthly salary</option>
          <option value="mixed">A mix of these</option>
          <option value="none">Not set yet</option>
        </select>
      </Field>
      {(f.payType === "trip_commission" || f.payType === "mixed") && <p className="a-hint b-fullrow">Trip commission is the commission per bag (Business settings), shared with the mate by the split.</p>}
      {show("per_bags_produced") && <Field label="Pay per 100 bags produced"><Cedi value={f.ratePer100Bags} onChange={(v) => setF({ ...f, ratePer100Bags: v })} /></Field>}
      {show("daily") && <Field label="Daily money (per day worked)"><Cedi value={f.dailyRate} onChange={(v) => setF({ ...f, dailyRate: v })} /></Field>}
      {show("monthly") && <Field label="Monthly salary"><Cedi value={f.monthlySalary} onChange={(v) => setF({ ...f, monthlySalary: v })} /></Field>}
      <Field label="When is the pay given?">
        <select value={f.payout} onChange={(e) => setF({ ...f, payout: e.target.value as Worker["payout"] })}>
          <option value="month_end">All saved to month end</option>
          <option value="part">Part today (chop money), the rest at month end</option>
          <option value="daily">All paid each day</option>
        </select>
      </Field>
      <Field label="Ghana Card / ID no. (optional)"><input value={f.idNumber} onChange={(e) => setF({ ...f, idNumber: e.target.value })} maxLength={60} /></Field>
      <Field label="Guarantor (optional)"><input value={f.guarantor} onChange={(e) => setF({ ...f, guarantor: e.target.value })} maxLength={200} placeholder="Name and phone" /></Field>
      <div className="b-formfoot">
        <button type="button" className="a-btn a-btn--ghost" onClick={() => onDone(false)}>Cancel</button>
        <button className="a-btn a-btn--primary" disabled={busy}>{busy ? "Saving…" : w ? "Save" : "Add worker"}</button>
      </div>
    </form>
  );
}

const JOB_LABEL: Record<string, string> = { driver: "Driver", mate: "Mate", operator: "Production operator", other: "Other" };
export function PeopleView({ boot, reloadBoot, may, flash }: BizProps) {
  const { busy, run } = useAction(flash);
  const canEdit = may("people:edit");
  const [v, setV] = useState({ code: "", kind: "truck", description: "" });
  const [editing, setEditing] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const act = async (fn: () => Promise<unknown>, ok: string) => {
    if ((await run(fn, ok)) !== undefined) await reloadBoot();
  };
  return (
    <>
      <section className="a-card">
        <h2>Vehicles ({boot.vehicles.length})</h2>
        {boot.vehicles.length === 0 ? <Empty>No vehicles yet.</Empty> : (
          <ul className="b-list">
            {boot.vehicles.map((x) => (
              <li key={x.id} className={x.active ? "" : "is-off"}>
                <div><strong>{x.code} <span className="b-tag">{x.kind}</span></strong><small>{x.description || (x.active ? "Active" : "Not in use")}</small></div>
                {canEdit && (
                  <div className="b-right b-inline">
                    <button className="a-btn a-btn--ghost" disabled={busy} onClick={() => act(() => api(`/api/m/vehicles/${x.id}`, { method: "PATCH", json: { active: !x.active } }), x.active ? "Marked not in use" : "Back in use")}>{x.active ? "Not in use" : "In use"}</button>
                    <button className="a-link-danger" disabled={busy} onClick={() => confirm(`Remove ${x.code}? Old trips keep its name.`) && act(() => api(`/api/m/vehicles/${x.id}`, { method: "DELETE" }), "Vehicle removed")}>Remove</button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
        {canEdit && (
          <form className="b-form b-addrow" onSubmit={async (e) => { e.preventDefault(); await act(() => api("/api/m/vehicles", { method: "POST", json: v }), "Vehicle added"); setV({ code: "", kind: "truck", description: "" }); }}>
            <Field label="Number plate / name"><input value={v.code} onChange={(e) => setV({ ...v, code: e.target.value })} required minLength={2} maxLength={40} placeholder="GT 1234-21" /></Field>
            <Field label="Type"><select value={v.kind} onChange={(e) => setV({ ...v, kind: e.target.value })}><option value="truck">Truck</option><option value="motorbike">Motorbike</option><option value="tricycle">Tricycle (aboboyaa)</option><option value="other">Other</option></select></Field>
            <Field label="Description (optional)"><input value={v.description} onChange={(e) => setV({ ...v, description: e.target.value })} maxLength={200} /></Field>
            <div className="b-formfoot"><button className="a-btn a-btn--primary" disabled={busy}>Add vehicle</button></div>
          </form>
        )}
      </section>
      <section className="a-card">
        <h2>Workers ({boot.workers.length}) <small className="b-sub">No login: they are only names for trips and production</small></h2>
        {boot.workers.length === 0 ? <Empty>No workers yet.</Empty> : (
          <ul className="b-list">
            {boot.workers.map((x) => (
              <li key={x.id} className={x.active ? "" : "is-off"}>
                <div><strong>{x.fullName} <span className="b-tag">{JOB_LABEL[x.job]}</span></strong><small>{x.phone ? <a href={telHref(x.phone)}>{prettyPhone(x.phone)}</a> : "No phone"} · {PAY_SHORT[x.payType]}{x.active ? "" : " · not active"}</small></div>
                {canEdit && (
                  <div className="b-right b-inline">
                    <button className="a-btn a-btn--ghost" onClick={() => setEditing(editing === x.id ? null : x.id)}>{editing === x.id ? "Close" : "Edit & pay"}</button>
                    <button className="a-btn a-btn--ghost" disabled={busy} onClick={() => act(() => api(`/api/m/workers/${x.id}`, { method: "PATCH", json: { active: !x.active } }), x.active ? "Marked not active" : "Active again")}>{x.active ? "Not active" : "Active"}</button>
                    <button className="a-link-danger" disabled={busy} onClick={() => confirm(`Remove ${x.fullName}? Old trips keep the name.`) && act(() => api(`/api/m/workers/${x.id}`, { method: "DELETE" }), "Worker removed")}>Remove</button>
                  </div>
                )}
                {editing === x.id && <WorkerForm w={x} flash={flash} onDone={async (ok) => { setEditing(null); if (ok) await reloadBoot(); }} />}
              </li>
            ))}
          </ul>
        )}
        {canEdit && (adding ? <WorkerForm flash={flash} onDone={async (ok) => { setAdding(false); if (ok) await reloadBoot(); }} /> : (
          <button className="a-btn a-btn--primary b-addbtn" onClick={() => setAdding(true)}>+ Add a worker</button>
        ))}
      </section>
    </>
  );
}

/* ---------------- Business settings ---------------- */
export function BizSettingsView({ boot, reloadBoot, flash }: BizProps) {
  const { busy, run } = useAction(flash);
  const st = boot.settings;
  const [s, setS] = useState({
    commissionSplitDriver: String(st.commission_split.driver),
    summaryTime: st.summary_time,
    summaryEnabled: st.summary_enabled !== false,
    rollUnit: st.roll_unit,
    yieldWarningPct: String(st.yield_warning_pct ?? 80),
  });
  const [prices, setPrices] = useState<Record<string, { price3p: string; commissionPerUnit: string; unit: string }>>(
    Object.fromEntries(boot.products.map((p) => [p.id, { price3p: p.prices["3p"]?.toFixed(2) ?? "", commissionPerUnit: p.commissionPerUnit ? p.commissionPerUnit.toFixed(2) : "", unit: p.unit || "bag" }]))
  );
  const [preview, setPreview] = useState<{ text: string; whatsapp: string } | null>(null);
  const driver = Math.min(100, Math.max(0, Number(s.commissionSplitDriver) || 0));
  return (
    <>
      <form
        className="a-card b-form"
        onSubmit={async (e) => {
          e.preventDefault();
          if ((await run(() => api("/api/m/settings", { method: "PATCH", json: s }), "Settings saved")) !== undefined) reloadBoot();
        }}
      >
        <h2>How the business works</h2>
        <Field label="Driver’s share of commission (%)" hint={`When there is a mate: driver ${driver}% · mate ${100 - driver}%. Without a mate the driver gets all of it.`}>
          <input inputMode="numeric" value={s.commissionSplitDriver} onChange={(e) => setS({ ...s, commissionSplitDriver: e.target.value.replace(/\D/g, "").slice(0, 3) })} />
        </Field>
        <Field label="Rolls are counted by"><Chips value={s.rollUnit} options={[{ id: "roll", label: "Roll" }, { id: "kg", label: "Kg" }]} onChange={(v) => setS({ ...s, rollUnit: v })} /></Field>
        <Field label="Warn when bags per roll drop below (% of usual)"><input inputMode="numeric" value={s.yieldWarningPct} onChange={(e) => setS({ ...s, yieldWarningPct: e.target.value.replace(/\D/g, "").slice(0, 3) })} /></Field>
        <p className="a-hint">Bags not sold on a trip go back to the store.</p>
        <h3>Daily summary (WhatsApp &amp; email)</h3>
        <Field label="Send every evening">
          <Chips value={s.summaryEnabled ? "on" : "off"} options={[{ id: "on", label: "On" }, { id: "off", label: "Off" }]} onChange={(v) => setS({ ...s, summaryEnabled: v === "on" })} />
        </Field>
        <Field label="Time (Ghana)" hint={st.summary_last_sent ? `Last sent: ${nice(st.summary_last_sent)}` : "Not sent yet"}>
          <input type="time" value={s.summaryTime} onChange={(e) => setS({ ...s, summaryTime: e.target.value })} />
        </Field>
        <div className="b-formfoot">
          <button
            type="button"
            className="a-btn a-btn--ghost"
            disabled={busy}
            onClick={async () => {
              const r = await run(() => api<{ text: string; whatsapp: string }>(`/api/m/summary?date=${ghanaToday()}`));
              if (r) setPreview(r);
            }}
          >
            Preview today’s summary
          </button>
          <button
            type="button"
            className="a-btn a-btn--ghost"
            disabled={busy}
            onClick={async () => {
              if (!confirm("Send today’s summary now?")) return;
              const r = await run(() => api<{ email: string; whatsapp: string }>("/api/m/summary/send/now", { method: "POST", json: { date: ghanaToday() } }));
              if (r) flash(`Email: ${r.email} · WhatsApp: ${r.whatsapp}`, r.email.startsWith("failed") || r.whatsapp.startsWith("failed"));
            }}
          >
            Send now
          </button>
          <button className="a-btn a-btn--primary" disabled={busy}>Save settings</button>
        </div>
        {preview && (
          <div className="s-preview b-fullrow">
            <div><h4>Email</h4><pre>{preview.text}</pre></div>
            <div><h4>WhatsApp</h4><pre className="is-wa">{preview.whatsapp}</pre></div>
          </div>
        )}
      </form>
      <section className="a-card">
        <h2>Prices, commission &amp; unit per product</h2>
        <p className="a-hint">Products are added in <strong>Products &amp; prices</strong> (website), with their normal and bulk prices. Here you set the 3P price, the commission per unit sold on a trip, and the unit (bag, pack, carton, block…), for example for bottled water.</p>
        <ul className="b-list">
          {boot.products.map((p) => (
            <li key={p.id} className="b-prodrow">
              <div><strong>{p.name}</strong><small>Normal {money(p.prices.normal)} · Bulk {money(p.prices.bulk)}{p.status !== "available" ? " · coming soon" : ""}</small></div>
              <div className="b-inline">
                <Field label="3P price"><Cedi value={prices[p.id].price3p} onChange={(v) => setPrices({ ...prices, [p.id]: { ...prices[p.id], price3p: v } })} placeholder="—" /></Field>
                <Field label="Commission / unit"><Cedi value={prices[p.id].commissionPerUnit} onChange={(v) => setPrices({ ...prices, [p.id]: { ...prices[p.id], commissionPerUnit: v } })} /></Field>
                <Field label="Unit"><input value={prices[p.id].unit} onChange={(e) => setPrices({ ...prices, [p.id]: { ...prices[p.id], unit: e.target.value } })} maxLength={20} /></Field>
                <button
                  className="a-btn a-btn--primary"
                  disabled={busy}
                  onClick={async () => {
                    if ((await run(() => api(`/api/m/products/${p.id}`, { method: "PATCH", json: { price3p: prices[p.id].price3p, commissionPerUnit: prices[p.id].commissionPerUnit || "0", unit: prices[p.id].unit } }), `${p.name} saved`)) !== undefined) reloadBoot();
                  }}
                >
                  Save
                </button>
              </div>
            </li>
          ))}
        </ul>
      </section>
      <section className="a-card">
        <h2>Setting up the automatic summary</h2>
        <ol className="s-steps">
          <li>In Railway → Variables, add <code>CRON_SECRET</code> (a long random text, 16+ characters), plus the email (<code>SMTP_USER</code>, <code>SMTP_PASS</code>, <code>ALERT_EMAILS</code>) and WhatsApp (<code>CALLMEBOT_PHONE</code>, <code>CALLMEBOT_APIKEY</code>) variables.</li>
          <li>In GitHub → Settings → Secrets and variables → Actions, add <code>SITE_URL</code> (your website address) and the same <code>CRON_SECRET</code>.</li>
          <li>GitHub then asks the website every evening, and the summary goes out once, after the time above.</li>
        </ol>
      </section>
    </>
  );
}

/* ---------------- Audit & errors ---------------- */
const AUDIT_KINDS: Record<string, string> = {
  trip: "Trips", sale: "Sales", customer: "Customers & payments", day: "Daily close", production: "Production", damage: "Damaged bags",
  vehicle: "Vehicles", worker: "Workers & staff pay", worker_payment: "Removed staff payments", pay_month: "Month-end", attendance: "Attendance",
  target: "Targets", expense: "Expenses", deposit: "Bank deposits", roll_order: "Roll orders", product: "Products", settings: "Settings",
};
type AuditRow = { id: number; at: string; actor_email: string; action: string; entity: string; entity_id: string; summary: string };
export function AuditView({ flash }: BizProps) {
  const [rows, setRows] = useState<AuditRow[]>([]);
  const [q, setQ] = useState("");
  const [entity, setEntity] = useState("");
  const [more, setMore] = useState(true);
  const [open, setOpen] = useState<{ id: number; before: unknown; after: unknown } | null>(null);
  const load = useCallback(async (before?: number) => {
    try {
      const list = await api<AuditRow[]>(`/api/m/audit?q=${encodeURIComponent(q)}&entity=${entity}${before ? `&before=${before}` : ""}`);
      setRows((r) => (before ? [...r, ...list] : list));
      setMore(list.length === 100);
    } catch (e) {
      flash((e as Error).message, true);
    }
  }, [q, entity, flash]);
  useEffect(() => {
    const t = setTimeout(() => load(), 300);
    return () => clearTimeout(t);
  }, [load]);
  return (
    <>
      <div className="b-toolbar">
        <input placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} />
        <select value={entity} onChange={(e) => setEntity(e.target.value)} style={{ width: "auto" }}>
          <option value="">Everything</option>
          {Object.entries(AUDIT_KINDS).map(([x, l]) => <option key={x} value={x}>{l}</option>)}
        </select>
      </div>
      <section className="a-card">
        {rows.length === 0 ? <Empty>No changes recorded yet.</Empty> : (
          <ul className="b-list">
            {rows.map((r) => (
              <li key={r.id} className="is-tap">
                <button
                  className="b-rowbtn"
                  onClick={async () => {
                    if (open?.id === r.id) return setOpen(null);
                    try { const full = await api<{ before: unknown; after: unknown }>(`/api/m/audit/${r.id}`); setOpen({ id: r.id, before: full.before, after: full.after }); } catch (e) { flash((e as Error).message, true); }
                  }}
                >
                  <div><strong>{r.summary}</strong><small>{new Date(r.at).toLocaleString("en-GB", { timeZone: "Africa/Accra", dateStyle: "medium", timeStyle: "short" })} · {r.actor_email || "system"} · {r.action} {r.entity}</small></div>
                </button>
                {open?.id === r.id && (
                  <div className="b-json">
                    {open.before != null && <><h4>Before</h4><pre>{JSON.stringify(open.before, null, 1)}</pre></>}
                    {open.after != null && <><h4>After</h4><pre>{JSON.stringify(open.after, null, 1)}</pre></>}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
        {more && rows.length > 0 && <button className="a-btn a-btn--ghost" onClick={() => load(rows[rows.length - 1].id)}>Load older</button>}
      </section>
    </>
  );
}

type ErrRow = { id: number; at: string; route: string; message: string; detail: string; actor_email: string };
export function ErrorsView({ flash }: BizProps) {
  const { data, reload } = useLoad<ErrRow[]>("/api/m/errors", flash);
  const { busy, run } = useAction(flash);
  const [open, setOpen] = useState<number | null>(null);
  return (
    <section className="a-card">
      <div className="b-inline" style={{ justifyContent: "space-between" }}>
        <h2>Errors {data && <small className="b-sub">{data.length}</small>}</h2>
        {data && data.length > 0 && <button className="a-btn a-btn--danger" disabled={busy} onClick={async () => confirm("Clear the error log?") && (await run(() => api("/api/m/errors", { method: "DELETE" }), "Cleared")) !== undefined && reload()}>Clear</button>}
      </div>
      {!data ? <div className="a-loading">Loading…</div> : data.length === 0 ? <Empty>No errors. 🎉</Empty> : (
        <ul className="b-list">
          {data.map((e) => (
            <li key={e.id} className="is-tap">
              <button className="b-rowbtn" onClick={() => setOpen(open === e.id ? null : e.id)}>
                <div><strong>E{e.id} · {e.message}</strong><small>{new Date(e.at).toLocaleString("en-GB", { timeZone: "Africa/Accra" })} · {e.route} · {e.actor_email}</small></div>
              </button>
              {open === e.id && <div className="b-json"><pre>{e.detail || "(no stack)"}</pre></div>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

