"use client";

/**
 * Management screens, phases 2–5: analysis, attendance, staff pay, targets & bonuses,
 * expenses & bank deposits, film-roll orders and profit per order.
 */
import { useMemo, useState } from "react";
import { money } from "@/lib/format";
import {
  api, CHANNEL_LABEL, Cedi, Chips, DateBar, Empty, Field, ghanaToday, nice, P, PT_LABEL, useAction, useLoad,
  type BizProps, type Worker,
} from "./Business";

/* ---------------- small building blocks ---------------- */
const thisMonth = () => ghanaToday().slice(0, 7);
const monthLabel = (m: string) => new Date(m.slice(0, 7) + "-15T12:00:00Z").toLocaleDateString("en-GB", { month: "long", year: "numeric" });
const addDays = (d: string, n: number) => {
  const t = new Date(d + "T12:00:00Z");
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
};
const short = (n: number) => (Math.abs(n) >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}k` : String(Math.round(n)));

export function Growth({ value, small }: { value: number | null; small?: boolean }) {
  if (value === null) return <span className={`g-chip is-flat ${small ? "is-sm" : ""}`}>No earlier figures</span>;
  if (Math.abs(value) < 0.5) return <span className={`g-chip is-flat ${small ? "is-sm" : ""}`}>→ About the same</span>;
  return (
    <span className={`g-chip ${value > 0 ? "is-up" : "is-down"} ${small ? "is-sm" : ""}`}>
      {value > 0 ? "▲ Up" : "▼ Down"} {Math.abs(value).toFixed(value >= 100 ? 0 : 1)}%
    </span>
  );
}

function MonthBar({ month, setMonth }: { month: string; setMonth: (m: string) => void }) {
  const shift = (n: number) => {
    const d = new Date(month + "-15T12:00:00Z");
    d.setUTCMonth(d.getUTCMonth() + n);
    const m = d.toISOString().slice(0, 7);
    if (m <= thisMonth()) setMonth(m);
  };
  return (
    <div className="b-datebar">
      <span>Month</span>
      <button type="button" className="b-icon" onClick={() => shift(-1)} aria-label="Previous month">‹</button>
      <strong className="b-monthname">{monthLabel(month)}</strong>
      <button type="button" className="b-icon" onClick={() => shift(1)} disabled={month >= thisMonth()} aria-label="Next month">›</button>
    </div>
  );
}

/** Daily sales as bars with the 7-day average as a line. */
function TrendChart({ points }: { points: { day: string; revenue: number; avg7: number }[] }) {
  const W = 640, H = 210, L = 44, B = 24, T = 10;
  const max = Math.max(1, ...points.map((p) => Math.max(p.revenue, p.avg7)));
  const nice10 = Math.pow(10, Math.floor(Math.log10(max)));
  const top = Math.ceil(max / nice10) * nice10;
  const n = points.length;
  const bw = (W - L) / Math.max(1, n);
  const y = (v: number) => T + (H - T - B) * (1 - v / top);
  const line = points.map((p, i) => `${i ? "L" : "M"}${(L + bw * i + bw / 2).toFixed(1)},${y(p.avg7).toFixed(1)}`).join(" ");
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => top * f);
  const labelAt = n <= 1 ? [0] : [0, Math.floor((n - 1) / 2), n - 1];
  if (!points.some((p) => p.revenue > 0)) return <Empty>No sales in this period yet.</Empty>;
  return (
    <svg className="c-trend" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Daily sales with the 7-day average">
      {ticks.map((t) => (
        <g key={t}>
          <line x1={L} x2={W} y1={y(t)} y2={y(t)} className="c-grid" />
          <text x={L - 6} y={y(t) + 4} className="c-axis" textAnchor="end">{short(t)}</text>
        </g>
      ))}
      {points.map((p, i) => (
        <rect key={p.day} x={L + bw * i + bw * 0.15} y={y(p.revenue)} width={Math.max(1, bw * 0.7)} height={Math.max(0, H - B - y(p.revenue))} rx={Math.min(3, bw * 0.2)} className="c-bar">
          <title>{`${nice(p.day)}: GHC ${p.revenue.toFixed(2)} (7-day average GHC ${p.avg7.toFixed(2)})`}</title>
        </rect>
      ))}
      <path d={line} className="c-line" />
      {labelAt.map((i) => (
        <text key={i} x={L + bw * i + bw / 2} y={H - 6} className="c-axis" textAnchor={i === 0 ? "start" : i === n - 1 ? "end" : "middle"}>
          {new Date(points[i].day + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short" })}
        </text>
      ))}
    </svg>
  );
}

function BarList({ rows, unit = "money", noBags }: { rows: { key: string; label: string; bags: number; revenue: number }[]; unit?: "money" | "bags"; noBags?: boolean }) {
  const v = (r: (typeof rows)[number]) => (unit === "money" ? r.revenue : r.bags);
  const total = rows.reduce((a, r) => a + v(r), 0);
  const max = Math.max(1, ...rows.map(v));
  if (!rows.length) return <Empty>Nothing in this period.</Empty>;
  return (
    <ul className="c-bars">
      {rows.map((r) => (
        <li key={r.key}>
          <div className="c-bars-top">
            <span>{r.label}</span>
            <strong>{unit === "money" ? money(r.revenue) : `${r.bags} bags`}</strong>
          </div>
          <div className="c-track"><i style={{ width: `${(v(r) / max) * 100}%` }} /></div>
          <small>{total > 0 ? Math.round((v(r) / total) * 100) : 0}%{noBags ? "" : ` · ${unit === "money" ? `${r.bags} bags` : money(r.revenue)}`}</small>
        </li>
      ))}
    </ul>
  );
}

function Progress({ pct, levels }: { pct: number; levels: { pct: number; bonus: number }[] }) {
  const end = Math.max(110, ...levels.map((l) => l.pct + 10), Math.min(pct, 300));
  return (
    <div className="c-progress">
      <div className="c-progress-track">
        <i style={{ width: `${Math.min(100, (pct / end) * 100)}%` }} className={pct >= (levels[0]?.pct ?? 100) ? "is-hit" : ""} />
        {levels.map((l) => (
          <b key={l.pct} style={{ left: `${(l.pct / end) * 100}%` }} title={`${l.pct}% → ${money(l.bonus)}`} />
        ))}
      </div>
      <div className="c-levels">
        {levels.map((l) => (
          <span key={l.pct} className={pct >= l.pct ? "is-hit" : ""}>{pct >= l.pct ? "✓ " : ""}{l.pct}% → {money(l.bonus)}</span>
        ))}
      </div>
    </div>
  );
}

/* ---------------- Analysis ---------------- */
type Row = { key: string; label: string; bags: number; revenue: number };
type Cmp = { bags: number; revenue: number; vs: { bags: number; revenue: number }; growth: number | null; label: string };
type AnalysisData = {
  from: string; to: string;
  compare: { today: Cmp; month: Cmp; lastYear: Cmp };
  period: { bags: number; revenue: number; growth: number | null; days: number; avgPerDay: number };
  trend: { day: string; revenue: number; bags: number; avg7: number }[];
  breakdowns: Record<"channel" | "product" | "vehicle" | "driver" | "price_type" | "town" | "customer", Row[]>;
  customers: {
    top: { id: string; name: string; kind: string; spent: number; bags: number; visits: number; daysSince: number }[];
    top3p: { id: string; name: string; spent: number; bags: number; visits: number; daysSince: number }[];
    quiet: { id: string; name: string; phone: string; spent: number; daysSince: number }[];
    newThisMonth: number; total: number;
  };
  warnings: { level: "bad" | "watch"; text: string }[];
  costPerBag: { film: number | null; running: number | null; note: string };
  targets: TargetRow[];
};
const DIMS = [
  { id: "channel", label: "Point of sale" },
  { id: "product", label: "Product" },
  { id: "vehicle", label: "Vehicle" },
  { id: "driver", label: "Driver" },
  { id: "price_type", label: "Price type" },
  { id: "town", label: "Town" },
  { id: "customer", label: "Top customers" },
] as const;

export function AnalysisView({ flash, may }: BizProps) {
  const today = ghanaToday();
  const PERIODS = [
    { id: "7", label: "7 days", from: addDays(today, -6) },
    { id: "30", label: "30 days", from: addDays(today, -29) },
    { id: "month", label: "This month", from: today.slice(0, 8) + "01" },
    { id: "90", label: "90 days", from: addDays(today, -89) },
    { id: "year", label: "This year", from: today.slice(0, 5) + "01-01" },
  ];
  const [period, setPeriod] = useState("30");
  const from = PERIODS.find((p) => p.id === period)!.from;
  const { data } = useLoad<AnalysisData>(`/api/m/analysis?from=${from}&to=${today}`, flash);
  const [dim, setDim] = useState<(typeof DIMS)[number]["id"]>("channel");
  const [unit, setUnit] = useState<"money" | "bags">("money");
  const rows = useMemo(() => {
    const r = data?.breakdowns[dim] ?? [];
    return dim === "channel" ? r.map((x) => ({ ...x, label: CHANNEL_LABEL[x.key] ?? x.label })) : dim === "price_type" ? r.map((x) => ({ ...x, label: PT_LABEL[x.key as "normal"] ?? x.label })) : r;
  }, [data, dim]);

  return (
    <>
      <Chips value={period} options={PERIODS.map((p) => ({ id: p.id, label: p.label }))} onChange={setPeriod} />
      {!data ? <div className="a-loading">Working out the figures…</div> : (
        <>
          <div className="k-grid">
            {(["today", "month", "lastYear"] as const).map((k) => {
              const c = data.compare[k];
              return (
                <div key={k} className={`k-card ${k === "today" ? "is-hero" : ""}`}>
                  <span>{c.label}</span>
                  <strong>{money(c.revenue)}</strong>
                  <small>{c.bags} bags · before {money(c.vs.revenue)}</small>
                  <Growth value={c.growth} />
                </div>
              );
            })}
          </div>

          {data.warnings.length > 0 && (
            <section className="a-card w-card">
              <h2>Warning signs</h2>
              <ul>
                {data.warnings.map((w, i) => <li key={i} className={`is-${w.level}`}>{w.text}</li>)}
              </ul>
            </section>
          )}

          <section className="a-card">
            <div className="c-head">
              <div>
                <h2>Daily sales</h2>
                <p className="a-hint">{money(data.period.revenue)} in {data.period.days} days · {data.period.bags} bags · about {money(data.period.avgPerDay)} a day</p>
              </div>
              <Growth value={data.period.growth} small />
            </div>
            <TrendChart points={data.trend} />
            <p className="c-legend"><i className="is-bar" /> Sales each day <i className="is-line" /> 7-day average (the smooth trend)</p>
          </section>

          <section className="a-card">
            <div className="c-head">
              <h2>Where the sales come from</h2>
              <Chips value={unit} options={[{ id: "money", label: "GHC" }, { id: "bags", label: "Bags" }]} onChange={setUnit} />
            </div>
            <div className="c-tabs">
              {DIMS.map((d) => <button key={d.id} className={dim === d.id ? "is-on" : ""} onClick={() => setDim(d.id)}>{d.label}</button>)}
            </div>
            <BarList rows={rows} unit={unit} />
          </section>

          <div className="k-two">
            <section className="a-card">
              <h2>Customers</h2>
              <div className="k-mini">
                <div><strong>{data.customers.total}</strong><span>buying customers</span></div>
                <div><strong>{data.customers.newThisMonth}</strong><span>new this month</span></div>
                <div><strong>{data.customers.quiet.length}</strong><span>gone quiet (30+ days)</span></div>
              </div>
              <h3 className="k-sub">Top 3P resellers</h3>
              {data.customers.top3p.length === 0 ? <Empty>No 3P sales yet.</Empty> : (
                <ol className="k-rank">
                  {data.customers.top3p.map((c) => <li key={c.id}><span>{c.name}</span><small>{c.bags} bags · {c.visits} visit{c.visits === 1 ? "" : "s"} · last {c.daysSince === 0 ? "today" : `${c.daysSince}d ago`}</small><strong>{money(c.spent)}</strong></li>)}
                </ol>
              )}
              {data.customers.quiet.length > 0 && (
                <>
                  <h3 className="k-sub">Not seen for 30+ days</h3>
                  <ol className="k-rank">
                    {data.customers.quiet.map((c) => <li key={c.id}><span>{c.name}</span><small>{c.daysSince} days · {c.phone}</small><strong>{money(c.spent)}</strong></li>)}
                  </ol>
                </>
              )}
            </section>
            <section className="a-card">
              <h2>Cost per bag</h2>
              <div className="k-mini">
                <div><strong>{data.costPerBag.film === null ? "—" : money(data.costPerBag.film)}</strong><span>film (roll order)</span></div>
                <div><strong>{data.costPerBag.running === null ? "—" : money(data.costPerBag.running)}</strong><span>expenses & fuel this month</span></div>
              </div>
              <p className="a-hint">{data.costPerBag.note}</p>
              <h3 className="k-sub">Targets this month</h3>
              {data.targets.length === 0 ? <Empty>No targets set{may("pay:edit") ? " (see Targets & bonuses)" : ""}.</Empty> : (
                <ul className="k-targets">
                  {data.targets.map((t) => (
                    <li key={t.id}>
                      <div className="c-bars-top"><span>{t.name}</span><strong>{t.pct}%</strong></div>
                      <div className="c-track"><i style={{ width: `${Math.min(100, t.pct)}%` }} className={t.reached ? "is-hit" : ""} /></div>
                      <small>{t.measure === "money" ? money(t.actual) : `${t.actual} bags`} of {t.measure === "money" ? money(t.target) : `${t.target} bags`}{t.reached ? ` · bonus ${money(t.bonus)} earned` : ""}</small>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
          <Downloads may={may} />
        </>
      )}
    </>
  );
}

/* ---------------- Downloads (Excel / CSV) ---------------- */
export function Downloads({ may, from: f0, to: t0 }: { may: BizProps["may"]; from?: string; to?: string }) {
  const today = ghanaToday();
  const [from, setFrom] = useState(f0 ?? today.slice(0, 8) + "01");
  const [to, setTo] = useState(t0 ?? today);
  const items = [
    { type: "sales", label: "Sales", need: "sales:view" },
    { type: "trips", label: "Trips", need: "trips:view" },
    { type: "production", label: "Production", need: "production:view" },
    { type: "expenses", label: "Expenses", need: "money:view" },
    { type: "deposits", label: "Bank deposits", need: "money:view" },
    { type: "pay", label: "Staff payments", need: "pay:view" },
  ] as const;
  const allowed = items.filter((i) => may(i.need));
  if (!allowed.length) return null;
  return (
    <section className="a-card">
      <h2>Download for Excel</h2>
      <div className="b-inline">
        <Field label="From"><input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} /></Field>
        <Field label="To"><input type="date" value={to} max={today} onChange={(e) => setTo(e.target.value)} /></Field>
      </div>
      <div className="d-list">
        {allowed.map((i) => (
          <a key={i.type} className="a-btn a-btn--ghost" href={`/api/m/export?type=${i.type}&from=${from}&to=${to}`}>⬇ {i.label}</a>
        ))}
      </div>
      <p className="a-hint">Files open in Excel or Google Sheets.</p>
    </section>
  );
}

/* ---------------- Attendance ---------------- */
type Att = { workerId: string; name: string; job: string; auto: string; status: string; note: string };
const JOB: Record<string, string> = { driver: "Driver", mate: "Mate", operator: "Operator", other: "Other" };
export function AttendanceView({ may, flash }: BizProps) {
  const [date, setDate] = useState(ghanaToday());
  const { data, setData } = useLoad<Att[]>(`/api/m/attendance?date=${date}`, flash);
  const { busy, run } = useAction(flash);
  const set = async (workerId: string, status: string) => {
    const r = await run(() => api<Att[]>("/api/m/attendance", { method: "POST", json: { date, workerId, status } }));
    if (r) setData(r);
  };
  const count = (s: string) => (data ?? []).filter((a) => a.status === s).length;
  return (
    <>
      <DateBar date={date} setDate={setDate} />
      {data && (
        <div className="k-mini k-mini--4">
          <div><strong>{count("present")}</strong><span>present</span></div>
          <div><strong>{count("absent")}</strong><span>absent</span></div>
          <div><strong>{count("off")}</strong><span>day off</span></div>
          <div><strong>{count("not_marked")}</strong><span>not marked</span></div>
        </div>
      )}
      <section className="a-card">
        <h2>Who worked {nice(date).toLowerCase()}</h2>
        <p className="a-hint">Drivers and mates on a trip, and operators who recorded production, are present automatically. Mark the others.</p>
        {!data ? <div className="a-loading">Loading…</div> : data.length === 0 ? <Empty>No active workers. Add them under Vehicles &amp; workers.</Empty> : (
          <ul className="b-list">
            {data.map((a) => (
              <li key={a.workerId} className="at-row">
                <div>
                  <strong>{a.name} <span className="b-tag">{JOB[a.job] ?? a.job}</span></strong>
                  <small>{a.auto || (a.status === "not_marked" ? "Not marked yet" : a.status === "off" ? "Day off" : a.status === "absent" ? "Absent" : "Marked present")}</small>
                </div>
                {a.auto ? <span className="a-pill p-active">✓ Present</span> : may("pay:edit") ? (
                  <div className="b-seg">
                    {(["present", "absent", "off"] as const).map((s) => (
                      <button key={s} disabled={busy} className={a.status === s ? `is-on at-${s}` : ""} onClick={() => set(a.workerId, a.status === s ? "clear" : s)}>
                        {s === "present" ? "Present" : s === "absent" ? "Absent" : "Off"}
                      </button>
                    ))}
                  </div>
                ) : <span className="a-pill p-deactivated">{a.status.replace("_", " ")}</span>}
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

/* ---------------- Staff pay ---------------- */
type PayLine = {
  worker: { id: string; fullName: string; job: string; payType: Worker["payType"]; payout: Worker["payout"]; active: boolean };
  daysWorked: number; tripBags: number; commission: number; producedBags: number; productionPay: number; dailyPay: number; salary: number;
  bonus: number; bonusDetail: { label: string; amount: number }[]; earned: number;
  paid: { chop: number; advance: number; month_end: number }; paidTotal: number; balance: number; warning: string;
};
type PayData = { month: string; isCurrent: boolean; closed: { closedAt: string } | null; lines: PayLine[]; totals: { earned: number; paid: number; balance: number; bonus: number } };
export const PAY_TYPE_LABEL: Record<Worker["payType"], string> = {
  none: "Not set",
  trip_commission: "Commission per bag",
  per_bags_produced: "Per bags produced",
  daily: "Daily money",
  monthly: "Monthly salary",
  mixed: "Mix",
};
const PAYOUT_LABEL: Record<Worker["payout"], string> = { month_end: "Saved to month end", daily: "Paid all daily", part: "Chop money daily, rest at month end" };

export function PayView({ may, flash }: BizProps) {
  const [month, setMonth] = useState(thisMonth());
  const { data, reload } = useLoad<PayData>(`/api/m/pay?month=${month}`, flash);
  const { busy, run } = useAction(flash);
  const [open, setOpen] = useState<string | null>(null);
  const canEdit = may("pay:edit") && !data?.closed;
  return (
    <>
      <MonthBar month={month} setMonth={setMonth} />
      {!data ? <div className="a-loading">Working out pay…</div> : (
        <>
          <div className="k-grid">
            <div className="k-card is-hero"><span>Earned {data.isCurrent ? "so far" : ""}</span><strong>{money(data.totals.earned)}</strong><small>including bonuses {money(data.totals.bonus)}</small></div>
            <div className="k-card"><span>Already paid</span><strong>{money(data.totals.paid)}</strong><small>chop money, advances, month end</small></div>
            <div className="k-card"><span>Still to pay</span><strong className={data.totals.balance < 0 ? "b-bad" : ""}>{money(data.totals.balance)}</strong><small>{data.closed ? "Month closed ✓" : data.isCurrent ? "the month is still running" : "pay and then close the month"}</small></div>
          </div>
          {data.lines.length === 0 ? <section className="a-card"><Empty>No pay this month. Set each worker’s pay type under Vehicles &amp; workers.</Empty></section> : (
            <div className="p-grid">
              {data.lines.map((l) => (
                <article key={l.worker.id} className={`a-card p-card ${l.balance < 0 ? "is-owes" : ""}`}>
                  <header>
                    <div>
                      <strong>{l.worker.fullName}</strong>
                      <small>{JOB[l.worker.job] ?? l.worker.job} · {PAY_TYPE_LABEL[l.worker.payType]} · {l.daysWorked} day{l.daysWorked === 1 ? "" : "s"}</small>
                    </div>
                    <div className="p-bal">
                      <span>{l.balance < 0 ? "Owes" : "Balance"}</span>
                      <strong>{money(Math.abs(l.balance))}</strong>
                    </div>
                  </header>
                  {l.warning && <p className="b-warn">{l.warning}</p>}
                  <ul className="b-rows p-rows">
                    {l.commission > 0 && <li><span>Trip commission</span><span>{l.tripBags} bags</span><strong>{money(l.commission)}</strong></li>}
                    {l.productionPay > 0 && <li><span>Production</span><span>{l.producedBags} bags</span><strong>{money(l.productionPay)}</strong></li>}
                    {l.dailyPay > 0 && <li><span>Daily money</span><span>{l.daysWorked} days</span><strong>{money(l.dailyPay)}</strong></li>}
                    {l.salary > 0 && <li><span>Salary{data.isCurrent ? " (so far)" : ""}</span><span /><strong>{money(l.salary)}</strong></li>}
                    {l.bonusDetail.map((b, i) => <li key={i} className="p-bonus"><span>🏆 {b.label}</span><span /><strong>{money(b.amount)}</strong></li>)}
                    <li className="is-total"><span>Earned</span><span /><strong>{money(l.earned)}</strong></li>
                    {l.paid.chop > 0 && <li><span>Chop money</span><span /><strong>− {money(l.paid.chop)}</strong></li>}
                    {l.paid.advance > 0 && <li><span>Advances</span><span /><strong>− {money(l.paid.advance)}</strong></li>}
                    {l.paid.month_end > 0 && <li><span>Month-end paid</span><span /><strong>− {money(l.paid.month_end)}</strong></li>}
                  </ul>
                  <footer>
                    <button className="a-linkish" onClick={() => setOpen(open === l.worker.id ? null : l.worker.id)}>{open === l.worker.id ? "Close" : canEdit ? "Pay / history" : "History"}</button>
                    <small>{PAYOUT_LABEL[l.worker.payout]}</small>
                  </footer>
                  {open === l.worker.id && <PayPanel line={l} month={data.month} canEdit={canEdit} flash={flash} onChange={reload} />}
                </article>
              ))}
            </div>
          )}
          {may("pay:edit") && !data.isCurrent && (
            <section className="a-card">
              {data.closed ? (
                <div className="b-inline" style={{ justifyContent: "space-between" }}>
                  <p>✓ {monthLabel(data.month)} was closed on {new Date(data.closed.closedAt).toLocaleDateString("en-GB")}.</p>
                  {may("settings:edit") && (
                    <button className="a-btn a-btn--danger" disabled={busy} onClick={async () => {
                      const reason = prompt("Why reopen this month? (for the audit log)");
                      if (reason && (await run(() => api(`/api/m/pay/${data.month}/reopen`, { method: "POST", json: { reason } }), "Month reopened")) !== undefined) reload();
                    }}>Reopen month</button>
                  )}
                </div>
              ) : (
                <div className="b-inline" style={{ justifyContent: "space-between" }}>
                  <p>When everyone has been paid, close the month so nothing changes afterwards.</p>
                  <button className="a-btn a-btn--primary" disabled={busy} onClick={async () => confirm(`Close pay for ${monthLabel(data.month)}?`) && (await run(() => api(`/api/m/pay/${data.month}/close`, { method: "POST", json: {} }), "Month closed")) !== undefined && reload()}>
                    Close {monthLabel(data.month)}
                  </button>
                </div>
              )}
            </section>
          )}
        </>
      )}
    </>
  );
}

type PayRec = { id: string; pay_date: string; kind: string; amount: number; method: string; purpose: string };
function PayPanel({ line, month, canEdit, flash, onChange }: { line: PayLine; month: string; canEdit: boolean; flash: BizProps["flash"]; onChange: () => void }) {
  const hist = useLoad<PayRec[]>(`/api/m/pay/${line.worker.id}?month=${month}`, flash);
  const { busy, run } = useAction(flash);
  const isCurrent = month.slice(0, 7) === thisMonth();
  const [f, setF] = useState({ kind: isCurrent ? "chop" : "month_end", amount: "", method: "cash", purpose: "" });
  const KIND: Record<string, string> = { chop: "Chop money", advance: "Advance", month_end: "Month-end pay" };
  return (
    <div className="b-detail">
      {canEdit && (
        <form
          className="b-form"
          onSubmit={async (e) => {
            e.preventDefault();
            const r = await run(() => api("/api/m/pay", { method: "POST", json: { ...f, workerId: line.worker.id, month } }), `${KIND[f.kind]} recorded`);
            if (r) { setF({ ...f, amount: "", purpose: "" }); hist.reload(); onChange(); }
          }}
        >
          <Field label="Kind" wide>
            <Chips value={f.kind} options={(isCurrent ? ["chop", "advance", "month_end"] : ["month_end"]).map((k) => ({ id: k, label: KIND[k] }))} onChange={(k) => setF({ ...f, kind: k })} />
          </Field>
          <Field label="Amount">
            <div className="b-inline">
              <Cedi value={f.amount} onChange={(v) => setF({ ...f, amount: v })} />
              {line.balance > 0 && <button type="button" className="a-btn a-btn--ghost" onClick={() => setF({ ...f, amount: line.balance.toFixed(2) })}>All {money(line.balance)}</button>}
            </div>
          </Field>
          <Field label="Paid by"><Chips value={f.method} options={[{ id: "cash", label: "Cash" }, { id: "momo", label: "MoMo" }]} onChange={(v) => setF({ ...f, method: v })} /></Field>
          <Field label={P(f.amount) > P(line.balance) ? "Purpose (required: more than earned)" : "Purpose (optional)"} wide>
            <input value={f.purpose} onChange={(e) => setF({ ...f, purpose: e.target.value })} maxLength={200} placeholder="e.g. hospital, school fees" />
          </Field>
          <div className="b-formfoot"><button className="a-btn a-btn--primary" disabled={busy || !(P(f.amount) > 0)}>{busy ? "Saving…" : `Record ${KIND[f.kind].toLowerCase()}`}</button></div>
        </form>
      )}
      <h3>Payments in {monthLabel(month)}</h3>
      {!hist.data ? null : hist.data.length === 0 ? <Empty>No payments yet.</Empty> : (
        <ul className="b-rows">
          {hist.data.map((p) => (
            <li key={p.id}>
              <span>{nice(p.pay_date)} · {KIND[p.kind]}</span>
              <span>{p.method}{p.purpose ? ` · ${p.purpose}` : ""}</span>
              <strong>
                {money(Number(p.amount))}{" "}
                {canEdit && <button className="a-link-danger" disabled={busy} onClick={async () => confirm("Remove this payment?") && (await run(() => api(`/api/m/pay/${p.id}`, { method: "DELETE" }), "Removed")) !== undefined && (hist.reload(), onChange())}>✕</button>}
              </strong>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/* ---------------- Targets & bonuses ---------------- */
type TargetRow = {
  id: string; month: string; kind: "worker" | "vehicle"; workerId: string | null; vehicleId: string | null; name: string; measure: "bags" | "money";
  target: number; levels: { pct: number; bonus: number }[]; note: string; actual: number; pct: number; projected: number;
  reached: { pct: number; bonus: number } | null; next: { pct: number; bonus: number } | null; bonus: number; shares: { workerId: string; name: string; bags: number; amount: number }[];
};
export function TargetsView({ boot, may, flash }: BizProps) {
  const [month, setMonth] = useState(thisMonth());
  const { data, reload } = useLoad<TargetRow[]>(`/api/m/targets?month=${month}`, flash);
  const { busy, run } = useAction(flash);
  const [adding, setAdding] = useState(false);
  const canEdit = may("pay:edit");
  return (
    <>
      <MonthBar month={month} setMonth={setMonth} />
      {canEdit && (
        <div className="b-inline">
          <button className="a-btn a-btn--primary" onClick={() => setAdding((a) => !a)}>{adding ? "Close" : "+ New target"}</button>
          <button className="a-btn a-btn--ghost" disabled={busy} onClick={async () => (await run(() => api("/api/m/targets/x/copy", { method: "POST", json: { month: month + "-01" } }), "Targets copied from last month")) !== undefined && reload()}>Copy last month’s targets</button>
        </div>
      )}
      {adding && <TargetForm boot={boot} month={month} flash={flash} onDone={(ok) => { setAdding(false); if (ok) reload(); }} />}
      {!data ? <div className="a-loading">Loading…</div> : data.length === 0 ? <section className="a-card"><Empty>No targets for {monthLabel(month)}. Set one for each driver or vehicle: “reach this, earn this extra”.</Empty></section> : (
        <div className="p-grid">
          {data.map((t) => (
            <article key={t.id} className={`a-card t-card ${t.reached ? "is-hit" : ""}`}>
              <header>
                <div>
                  <strong>{t.kind === "vehicle" ? "🚚 " : "👤 "}{t.name}</strong>
                  <small>Target {t.measure === "money" ? money(t.target) : `${t.target} bags`}{t.note ? ` · ${t.note}` : ""}</small>
                </div>
                <div className="t-pct">{t.pct}%</div>
              </header>
              <Progress pct={t.pct} levels={t.levels} />
              <p className="t-line">
                <strong>{t.measure === "money" ? money(t.actual) : `${t.actual} bags`}</strong> so far
                {month === thisMonth() && <> · heading for <strong>{t.measure === "money" ? money(t.projected) : `${Math.round(t.projected)} bags`}</strong></>}
              </p>
              {t.reached ? <p className="t-win">🏆 Bonus earned: {money(t.bonus)}{t.next ? ` · ${t.next.pct}% gives ${money(t.next.bonus)}` : ""}</p> : t.next && (
                <p className="t-next">{t.measure === "money" ? money(Math.max(0, (t.target * t.next.pct) / 100 - t.actual)) : `${Math.max(0, Math.ceil((t.target * t.next.pct) / 100 - t.actual))} bags`} more to earn {money(t.next.bonus)}</p>
              )}
              {t.shares.length > 0 && <p className="a-hint">Shared by bags driven: {t.shares.map((s) => `${s.name} ${money(s.amount)}`).join(", ")}</p>}
              {canEdit && <button className="a-link-danger" disabled={busy} onClick={async () => confirm(`Remove the target for ${t.name}?`) && (await run(() => api(`/api/m/targets/${t.id}`, { method: "DELETE" }), "Target removed")) !== undefined && reload()}>Remove</button>}
            </article>
          ))}
        </div>
      )}
    </>
  );
}

function TargetForm({ boot, month, flash, onDone }: { boot: BizProps["boot"]; month: string; flash: BizProps["flash"]; onDone: (ok: boolean) => void }) {
  const { busy, run } = useAction(flash);
  const [who, setWho] = useState<"worker" | "vehicle">("worker");
  const [f, setF] = useState({ id: "", measure: "bags", target: "", note: "" });
  const [levels, setLevels] = useState([{ pct: "100", bonus: "" }, { pct: "110", bonus: "" }]);
  const drivers = boot.workers.filter((w) => w.active && (w.job === "driver" || w.job === "mate"));
  const vehicles = boot.vehicles.filter((v) => v.active);
  return (
    <form
      className="a-card b-form"
      onSubmit={async (e) => {
        e.preventDefault();
        const r = await run(
          () => api("/api/m/targets", { method: "POST", json: { month: month + "-01", [who === "worker" ? "workerId" : "vehicleId"]: f.id, measure: f.measure, target: f.target, note: f.note, levels: levels.filter((l) => l.bonus !== "").map((l) => ({ pct: Number(l.pct), bonus: l.bonus })) } }),
          "Target saved"
        );
        if (r) onDone(true);
      }}
    >
      <h2>New target for {monthLabel(month)}</h2>
      <Field label="For"><Chips value={who} options={[{ id: "worker", label: "Driver / mate" }, { id: "vehicle", label: "Vehicle" }]} onChange={(v) => { setWho(v); setF({ ...f, id: "" }); }} /></Field>
      <Field label={who === "worker" ? "Driver or mate" : "Vehicle"}>
        <select value={f.id} onChange={(e) => setF({ ...f, id: e.target.value })} required>
          <option value="">Choose…</option>
          {who === "worker" ? drivers.map((w) => <option key={w.id} value={w.id}>{w.fullName}</option>) : vehicles.map((v) => <option key={v.id} value={v.id}>{v.code}</option>)}
        </select>
      </Field>
      <Field label="Measure"><Chips value={f.measure} options={[{ id: "bags", label: "Bags sold" }, { id: "money", label: "Money (GHC)" }]} onChange={(v) => setF({ ...f, measure: v })} /></Field>
      <Field label={f.measure === "bags" ? "Target (bags this month)" : "Target (GHC this month)"}>
        {f.measure === "bags" ? <input inputMode="numeric" value={f.target} onChange={(e) => setF({ ...f, target: e.target.value.replace(/\D/g, "") })} required /> : <Cedi value={f.target} onChange={(v) => setF({ ...f, target: v })} />}
      </Field>
      <div className="t-levels">
        <span>Bonus levels: “reach this % of the target, earn this extra”</span>
        {levels.map((l, i) => (
          <div key={i} className="b-inline">
            <input className="t-pctin" inputMode="numeric" value={l.pct} onChange={(e) => setLevels(levels.map((x, j) => (j === i ? { ...x, pct: e.target.value.replace(/\D/g, "") } : x)))} />
            <span>% →</span>
            <Cedi value={l.bonus} onChange={(v) => setLevels(levels.map((x, j) => (j === i ? { ...x, bonus: v } : x)))} />
            {levels.length > 1 && <button type="button" className="a-link-danger" onClick={() => setLevels(levels.filter((_, j) => j !== i))}>✕</button>}
          </div>
        ))}
        {levels.length < 5 && <button type="button" className="a-linkish" onClick={() => setLevels([...levels, { pct: String(Number(levels[levels.length - 1]?.pct || 100) + 10), bonus: "" }])}>+ Add a level</button>}
      </div>
      {who === "vehicle" && <p className="a-hint">A vehicle’s bonus is shared between the drivers who drove it, by bags each sold.</p>}
      <Field label="Note (optional)" wide><input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} maxLength={300} /></Field>
      <div className="b-formfoot">
        <button type="button" className="a-btn a-btn--ghost" onClick={() => onDone(false)}>Cancel</button>
        <button className="a-btn a-btn--primary" disabled={busy}>{busy ? "Saving…" : "Save target"}</button>
      </div>
    </form>
  );
}

/* ---------------- Expenses & bank deposits ---------------- */
const CATS: Record<string, string> = {
  fuel: "Fuel", vehicle: "Vehicle repair", machine: "Machine repair", electricity: "Electricity", water: "Water", facility: "Facility & devices",
  materials: "Other materials", rent: "Rent", tax: "Tax & permits", other: "Other", trip_fuel: "Fuel on trips",
};
type ExpData = { from: string; to: string; items: { id: string; date: string; category: string; amount: number; paidFrom: string; description: string; vehicle: { code: string } | null }[]; byCategory: Record<string, number>; total: number };
type DepData = { from: string; to: string; items: { id: string; date: string; amount: number; source: string; bank: string; reference: string; note: string }[]; total: number };
const FROM_LABEL: Record<string, string> = { office_cash: "Office cash", momo: "MoMo", bank: "Bank" };

export function MoneyView({ boot, may, flash }: BizProps) {
  const today = ghanaToday();
  const [from, setFrom] = useState(today.slice(0, 8) + "01");
  const [to, setTo] = useState(today);
  const [tab, setTab] = useState("expenses");
  const exp = useLoad<ExpData>(`/api/m/expenses?from=${from}&to=${to}`, flash);
  const dep = useLoad<DepData>(`/api/m/deposits?from=${from}&to=${to}`, flash);
  const { busy, run } = useAction(flash);
  const canEdit = may("money:edit");
  const [e, setE] = useState({ category: "fuel", amount: "", paidFrom: "office_cash", vehicleId: "", description: "", date: today });
  const [d, setD] = useState({ amount: "", source: "office_cash", bank: "", reference: "", note: "", date: today });
  const remove = async (kind: "expenses" | "deposits", id: string) => {
    if (!confirm("Remove this entry?")) return;
    if ((await run(() => api(`/api/m/${kind}/${id}`, { method: "DELETE" }), "Removed")) !== undefined) (kind === "expenses" ? exp : dep).reload();
  };
  const cats = Object.entries(exp.data?.byCategory ?? {}).sort((a, b) => b[1] - a[1]);
  return (
    <>
      <div className="b-datebar">
        <span>Period</span>
        <input type="date" value={from} max={to} onChange={(x) => x.target.value && setFrom(x.target.value)} />
        <span>to</span>
        <input type="date" value={to} max={today} onChange={(x) => x.target.value && setTo(x.target.value)} />
      </div>
      <div className="k-grid">
        <div className="k-card is-hero"><span>Spent</span><strong>{money(exp.data?.total ?? 0)}</strong><small>expenses + fuel on trips</small></div>
        <div className="k-card"><span>Banked</span><strong>{money(dep.data?.total ?? 0)}</strong><small>{dep.data?.items.length ?? 0} deposit{dep.data?.items.length === 1 ? "" : "s"}</small></div>
      </div>
      <Chips value={tab} options={[{ id: "expenses", label: "Expenses" }, { id: "bank", label: "Bank deposits" }, { id: "download", label: "Download" }]} onChange={setTab} />

      {tab === "expenses" && (
        <>
          {canEdit && (
            <form
              className="a-card b-form"
              onSubmit={async (x) => {
                x.preventDefault();
                const r = await run(() => api("/api/m/expenses", { method: "POST", json: { ...e, vehicleId: e.vehicleId || null } }), "Expense saved");
                if (r) { setE({ ...e, amount: "", description: "", vehicleId: "" }); exp.reload(); }
              }}
            >
              <h2>Record an expense</h2>
              <Field label="Kind">
                <select value={e.category} onChange={(x) => setE({ ...e, category: x.target.value })}>
                  {Object.entries(CATS).filter(([k]) => k !== "trip_fuel").map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                </select>
              </Field>
              <Field label="Amount"><Cedi value={e.amount} onChange={(v) => setE({ ...e, amount: v })} /></Field>
              <Field label="Paid from"><Chips value={e.paidFrom} options={Object.entries(FROM_LABEL).map(([id, label]) => ({ id, label }))} onChange={(v) => setE({ ...e, paidFrom: v })} /></Field>
              {(e.category === "vehicle" || e.category === "fuel") && (
                <Field label={e.category === "vehicle" ? "Vehicle" : "Vehicle (optional)"}>
                  <select value={e.vehicleId} onChange={(x) => setE({ ...e, vehicleId: x.target.value })} required={e.category === "vehicle"}>
                    <option value="">—</option>
                    {boot.vehicles.map((v) => <option key={v.id} value={v.id}>{v.code}</option>)}
                  </select>
                </Field>
              )}
              <Field label="Date"><input type="date" value={e.date} max={today} onChange={(x) => setE({ ...e, date: x.target.value })} /></Field>
              <Field label="What for?" wide><input value={e.description} onChange={(x) => setE({ ...e, description: x.target.value })} required minLength={3} maxLength={300} placeholder="e.g. new tyre for GT 1234-21" /></Field>
              <div className="b-formfoot"><button className="a-btn a-btn--primary" disabled={busy || !(P(e.amount) > 0)}>{busy ? "Saving…" : "Save expense"}</button></div>
            </form>
          )}
          {cats.length > 0 && (
            <section className="a-card">
              <h2>By kind</h2>
              <BarList noBags rows={cats.map(([k, v]) => ({ key: k, label: CATS[k] ?? k, bags: 0, revenue: v }))} />
            </section>
          )}
          <section className="a-card">
            <h2>Expenses</h2>
            {!exp.data ? <div className="a-loading">Loading…</div> : exp.data.items.length === 0 ? <Empty>No expenses in this period.</Empty> : (
              <ul className="b-list">
                {exp.data.items.map((x) => (
                  <li key={x.id}>
                    <div><strong>{x.description} <span className="b-tag">{CATS[x.category] ?? x.category}</span></strong><small>{nice(x.date)} · {FROM_LABEL[x.paidFrom]}{x.vehicle ? ` · ${x.vehicle.code}` : ""}</small></div>
                    <div className="b-right"><strong>{money(x.amount)}</strong>{canEdit && <button className="a-link-danger" disabled={busy} onClick={() => remove("expenses", x.id)}>Remove</button>}</div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}

      {tab === "bank" && (
        <>
          {canEdit && (
            <form
              className="a-card b-form"
              onSubmit={async (x) => {
                x.preventDefault();
                const r = await run(() => api("/api/m/deposits", { method: "POST", json: d }), "Deposit saved");
                if (r) { setD({ ...d, amount: "", reference: "", note: "" }); dep.reload(); }
              }}
            >
              <h2>Record a bank deposit</h2>
              <Field label="Amount"><Cedi value={d.amount} onChange={(v) => setD({ ...d, amount: v })} /></Field>
              <Field label="Money came from"><Chips value={d.source} options={[{ id: "office_cash", label: "Office cash" }, { id: "momo", label: "MoMo" }]} onChange={(v) => setD({ ...d, source: v })} /></Field>
              <Field label="Bank"><input value={d.bank} onChange={(x) => setD({ ...d, bank: x.target.value })} required minLength={2} maxLength={80} placeholder="e.g. GCB Techiman" /></Field>
              <Field label="Reference / slip no. (optional)"><input value={d.reference} onChange={(x) => setD({ ...d, reference: x.target.value })} maxLength={80} /></Field>
              <Field label="Date"><input type="date" value={d.date} max={today} onChange={(x) => setD({ ...d, date: x.target.value })} /></Field>
              <p className="a-hint">Cash taken to the bank is taken off the office cash in the daily close.</p>
              <div className="b-formfoot"><button className="a-btn a-btn--primary" disabled={busy || !(P(d.amount) > 0)}>{busy ? "Saving…" : "Save deposit"}</button></div>
            </form>
          )}
          <section className="a-card">
            <h2>Deposits</h2>
            {!dep.data ? <div className="a-loading">Loading…</div> : dep.data.items.length === 0 ? <Empty>No deposits in this period.</Empty> : (
              <ul className="b-list">
                {dep.data.items.map((x) => (
                  <li key={x.id}>
                    <div><strong>{x.bank}</strong><small>{nice(x.date)} · from {FROM_LABEL[x.source]}{x.reference ? ` · ${x.reference}` : ""}</small></div>
                    <div className="b-right"><strong>{money(x.amount)}</strong>{canEdit && <button className="a-link-danger" disabled={busy} onClick={() => remove("deposits", x.id)}>Remove</button>}</div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
      {tab === "download" && <Downloads may={may} from={from} to={to} />}
    </>
  );
}

/* ---------------- Roll orders & profit per order ---------------- */
type RollOrder = { id: string; orderDate: string; supplier: string; quantity: number; cost: number; status: "ordered" | "in_use" | "finished"; startedOn: string | null; endedOn: string | null; note: string; used: number; bags: number };
type Cycle = {
  order: RollOrder; from: string; to: string; days: number; running: boolean; revenue: number; bags: number; costs: Record<string, number>; cost: number;
  profit: number; margin: number | null; costPerBag: number | null; bagsPerRoll: number | null; change: number | null;
};
const COST_LABEL: Record<string, string> = { ...CATS, film: "Film rolls (the order)", pay: "Staff pay", fuel: "Fuel" };

export function RollsView({ boot, may, flash }: BizProps) {
  const orders = useLoad<RollOrder[]>("/api/m/rolls", flash);
  const cyc = useLoad<Cycle[]>(may("reports:view") ? "/api/m/cycles" : null, flash);
  const { busy, run } = useAction(flash);
  const today = ghanaToday();
  const unit = boot.settings.roll_unit === "kg" ? "kg" : "rolls";
  const [f, setF] = useState({ quantity: "", cost: "", supplier: "", orderDate: today, note: "" });
  const [adding, setAdding] = useState(false);
  const current = orders.data?.find((o) => o.status === "in_use");
  const waiting = orders.data?.filter((o) => o.status === "ordered") ?? [];
  const reloadAll = () => { orders.reload(); cyc.reload(); };
  const start = async (o: RollOrder) => {
    const date = prompt(`Start using this order (${o.quantity} ${unit}) from which date? (YYYY-MM-DD)`, today);
    if (!date) return;
    if ((await run(() => api(`/api/m/rolls/${o.id}/start`, { method: "POST", json: { date } }), "New order batch started")) !== undefined) reloadAll();
  };
  return (
    <>
      <section className="a-card r-current">
        {current ? (
          <>
            <div className="c-head">
              <div><span className="a-pill p-active">In use</span><h2>Order of {nice(current.orderDate)}{current.supplier ? ` · ${current.supplier}` : ""}</h2></div>
              <strong className="r-big">{money(current.cost)}</strong>
            </div>
            <div className="c-track r-track"><i style={{ width: `${Math.min(100, (current.used / current.quantity) * 100)}%` }} className={current.used / current.quantity > 0.85 ? "is-warn" : ""} /></div>
            <div className="k-mini k-mini--4">
              <div><strong>{current.used}</strong><span>{unit} used</span></div>
              <div><strong>{Math.max(0, current.quantity - current.used)}</strong><span>{unit} left</span></div>
              <div><strong>{current.bags}</strong><span>bags made</span></div>
              <div><strong>{current.used ? Math.round(current.bags / current.used) : "—"}</strong><span>bags per {unit === "kg" ? "kg" : "roll"}</span></div>
            </div>
            <p className="a-hint">In use since {nice(current.startedOn!)}. When the next order starts being used, press “New order batch” on it below.</p>
          </>
        ) : <Empty>No roll order is in use. Add the order you are using now and press “New order batch”.</Empty>}
      </section>

      <div className="b-inline">
        {may("money:edit") && <button className="a-btn a-btn--primary" onClick={() => setAdding((a) => !a)}>{adding ? "Close" : "+ New roll order"}</button>}
      </div>
      {adding && (
        <form
          className="a-card b-form"
          onSubmit={async (x) => {
            x.preventDefault();
            const r = await run(() => api("/api/m/rolls", { method: "POST", json: f }), "Roll order saved");
            if (r) { setAdding(false); setF({ quantity: "", cost: "", supplier: "", orderDate: today, note: "" }); reloadAll(); }
          }}
        >
          <h2>New roll order</h2>
          <Field label={`Quantity (${unit})`}><input inputMode="decimal" value={f.quantity} onChange={(x) => setF({ ...f, quantity: x.target.value.replace(/[^\d.]/g, "") })} required /></Field>
          <Field label="Total cost"><Cedi value={f.cost} onChange={(v) => setF({ ...f, cost: v })} /></Field>
          <Field label="Supplier (optional)"><input value={f.supplier} onChange={(x) => setF({ ...f, supplier: x.target.value })} maxLength={120} /></Field>
          <Field label="Order / arrival date"><input type="date" value={f.orderDate} max={today} onChange={(x) => setF({ ...f, orderDate: x.target.value })} /></Field>
          <div className="b-formfoot"><button className="a-btn a-btn--primary" disabled={busy}>{busy ? "Saving…" : "Save order"}</button></div>
        </form>
      )}

      {waiting.length > 0 && (
        <section className="a-card">
          <h2>Waiting to be used</h2>
          <ul className="b-list">
            {waiting.map((o) => (
              <li key={o.id}>
                <div><strong>{o.quantity} {unit} · {money(o.cost)}</strong><small>Ordered {nice(o.orderDate)}{o.supplier ? ` · ${o.supplier}` : ""}</small></div>
                <div className="b-right b-inline">
                  {(may("money:edit") || may("production:edit")) && <button className="a-btn a-btn--primary" disabled={busy} onClick={() => start(o)}>New order batch</button>}
                  {may("money:edit") && <button className="a-link-danger" disabled={busy} onClick={async () => confirm("Remove this order?") && (await run(() => api(`/api/m/rolls/${o.id}`, { method: "DELETE" }), "Removed")) !== undefined && reloadAll()}>Remove</button>}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {may("reports:view") && (
        <section className="a-card">
          <h2>Profit per roll order</h2>
          <p className="a-hint">From the day an order starts being used until it runs out: all money made minus all costs (the rolls, expenses, fuel, staff pay).</p>
          {!cyc.data ? <div className="a-loading">Working out profit…</div> : cyc.data.length === 0 ? <Empty>No order has been used yet.</Empty> : (
            <div className="p-grid">
              {cyc.data.map((c) => (
                <article key={c.order.id} className={`r-cycle ${c.profit >= 0 ? "is-profit" : "is-loss"}`}>
                  <header>
                    <div><strong>{nice(c.from)} → {c.running ? "now" : nice(c.to)}</strong><small>{c.days} day{c.days === 1 ? "" : "s"} · {c.order.quantity} {unit} · {c.bagsPerRoll ?? "—"} bags/{unit === "kg" ? "kg" : "roll"}</small></div>
                    {c.running && <span className="a-pill p-invited">Running</span>}
                  </header>
                  <div className="r-profit">
                    <span>{c.profit >= 0 ? "Profit" : "Loss"}</span>
                    <strong>{money(Math.abs(c.profit))}</strong>
                    <small>{c.margin === null ? "" : `${c.margin}% margin`} {c.change !== null && <Growth value={c.change} small />}</small>
                  </div>
                  <ul className="b-rows">
                    <li className="is-total"><span>Money made</span><span>{c.bags} bags</span><strong>{money(c.revenue)}</strong></li>
                    {Object.entries(c.costs).sort((a, b) => b[1] - a[1]).map(([k, v]) => <li key={k}><span>{COST_LABEL[k] ?? k}</span><span /><strong>− {money(v)}</strong></li>)}
                    <li className="is-total"><span>Cost per bag</span><span /><strong>{c.costPerBag === null ? "—" : money(c.costPerBag)}</strong></li>
                  </ul>
                </article>
              ))}
            </div>
          )}
        </section>
      )}
    </>
  );
}
