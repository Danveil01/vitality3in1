"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { BlockedPhone, Content, Message, Order, OrderStatus, Post, Product, Subscriber, TeamMember } from "@/lib/types";
import { formatDate, money, telHref, whatsappHref } from "@/lib/format";
import { intlPhone, prettyPhone } from "@/lib/validate";
import { browserClient } from "@/lib/supabase/browser";
import FieldEditor from "./FieldEditor";

type Permission = "editContent" | "viewSubscribers" | "handleOrders" | "handleMessages" | "manageTeam";
type Me = { id: string; email: string; fullName: string; role: "admin" | "editor" | "sales"; permissions: Permission[] };

type Tab =
  | "overview"
  | "site"
  | "home"
  | "about"
  | "products"
  | "blog"
  | "contact"
  | "order"
  | "orders"
  | "messages"
  | "subscribers"
  | "team"
  | "account";

const CONTENT_TABS: { id: Tab; label: string; page?: string; help: string }[] = [
  { id: "site", label: "Contact info & footer", page: "/", help: "Brand name, phone numbers, email, location, delivery zones, opening hours and the “Ready to order” bar." },
  { id: "home", label: "Home page", page: "/", help: "Hero, products intro, Why Vitality and Our Process sections." },
  { id: "about", label: "About page", page: "/about", help: "Banner, Our Heritage, trusted brand points, vision and mission." },
  { id: "products", label: "Products & prices", page: "/products", help: "Each product card, its status and its prices. Prices update the order form too." },
  { id: "blog", label: "Blog posts", page: "/blog", help: "Add, edit, publish or hide articles. Drafts are not shown on the website." },
  { id: "contact", label: "Contact page", page: "/contact", help: "Banner, form text, map location and business hours." },
  { id: "order", label: "Order page", page: "/order", help: "Banner, form text and delivery fee." },
];

const ROLE_LABEL: Record<Me["role"], string> = {
  admin: "Admin: everything",
  editor: "Editor: website content & blog",
  sales: "Sales: orders & messages",
};

const POST_TEMPLATE: Post = {
  slug: "",
  title: "New article",
  category: "Water Tips",
  date: new Date().toISOString().slice(0, 10),
  image: "/images/sachet-splash.png",
  excerpt: "",
  published: false,
  body: "",
};

const PRODUCT_TEMPLATE: Product = {
  id: "",
  name: "New product",
  shortName: "New product",
  tagline: "",
  image: "/images/stock-area.png",
  status: "coming_soon",
  points: [""],
  priceSingle: null,
  priceBulk: null,
  bulkFrom: 10,
  priceTruckDelivery: null,
};

const jsonFetch = (url: string, init?: RequestInit) =>
  fetch(url, { ...init, headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) } }).then(async (r) => {
    const data = await r.json().catch(() => ({}));
    if (r.status === 401) window.location.href = "/admin/login";
    if (!r.ok) throw new Error(data.error || "Something went wrong");
    return data;
  });

export default function Dashboard() {
  const [me, setMe] = useState<Me | null>(null);
  const [tab, setTab] = useState<Tab>("overview");
  const [content, setContent] = useState<Content | null>(null);
  const [saved, setSaved] = useState<string>("");
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<{ text: string; error?: boolean } | null>(null);
  const [orders, setOrdersState] = useState<Order[]>([]);
  const [blocked, setBlocked] = useState<BlockedPhone[]>([]);
  const setOrders = useCallback((data: { orders: Order[]; blocked: BlockedPhone[] } | Order[]) => {
    if (Array.isArray(data)) return setOrdersState(data);
    setOrdersState(data.orders);
    setBlocked(data.blocked ?? []);
  }, []);
  const [messages, setMessages] = useState<Message[]>([]);
  const [subs, setSubs] = useState<Subscriber[]>([]);
  const [menuOpen, setMenuOpen] = useState(false);
  const [loadError, setLoadError] = useState("");

  const may = useCallback((p: Permission) => !!me?.permissions.includes(p), [me]);

  const flash = useCallback((text: string, error = false) => {
    setToast({ text, error });
    setTimeout(() => setToast(null), 3500);
  }, []);

  const loadInbox = useCallback(async (who: Me) => {
    const has = (p: Permission) => who.permissions.includes(p);
    const [o, m, s] = await Promise.all([
      has("handleOrders") ? jsonFetch("/api/orders").catch(() => null) : null,
      has("handleMessages") ? jsonFetch("/api/messages").catch(() => null) : null,
      has("viewSubscribers") ? jsonFetch("/api/newsletter").catch(() => null) : null,
    ]);
    if (o && (Array.isArray(o) || Array.isArray(o.orders))) setOrders(o);
    if (Array.isArray(m)) setMessages(m);
    if (Array.isArray(s)) setSubs(s);
  }, [setOrders]);

  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | undefined;
    (async () => {
      try {
        const who: Me = await jsonFetch("/api/me");
        setMe(who);
        if (who.permissions.includes("editContent")) {
          const c: Content = await jsonFetch("/api/content");
          setContent(c);
          setSaved(JSON.stringify(c));
        }
        await loadInbox(who);
        timer = setInterval(() => loadInbox(who), 60_000);
      } catch (e) {
        setLoadError((e as Error).message);
      }
    })();
    return () => clearInterval(timer);
  }, [loadInbox]);

  useEffect(() => {
    if (content) setDirty(JSON.stringify(content) !== saved);
  }, [content, saved]);

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (dirty) e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const save = async () => {
    if (!content) return;
    setSaving(true);
    try {
      const data = await jsonFetch("/api/content", { method: "PUT", body: JSON.stringify(content) });
      setContent(data.content);
      setSaved(JSON.stringify(data.content));
      flash("Saved. The website is updated.");
    } catch (e) {
      flash((e as Error).message, true);
    } finally {
      setSaving(false);
    }
  };

  const discard = () => {
    if (confirm("Discard all unsaved changes?")) setContent(JSON.parse(saved));
  };

  const signOut = async () => {
    if (dirty && !confirm("You have unsaved changes. Log out anyway?")) return;
    await browserClient().auth.signOut();
    window.location.href = "/admin/login";
  };

  const newOrders = orders.filter((o) => o.status === "new").length;
  const unread = messages.filter((m) => !m.read).length;
  const ctx = useMemo(() => ({ categories: content?.blog.categories ?? [] }), [content?.blog.categories]);

  const go = (t: Tab) => {
    setTab(t);
    setMenuOpen(false);
    window.scrollTo({ top: 0 });
  };

  if (loadError)
    return (
      <div className="a-loading">
        <p>{loadError}</p>
        <button className="a-btn a-btn--ghost" onClick={signOut}>Back to sign in</button>
      </div>
    );
  if (!me || (may("editContent") && !content)) return <div className="a-loading">Loading dashboard…</div>;

  const set = <K extends keyof Content>(k: K, v: Content[K]) => content && setContent({ ...content, [k]: v });
  const current = CONTENT_TABS.find((t) => t.id === tab);
  const titles: Partial<Record<Tab, string>> = {
    overview: "Overview",
    orders: "Orders",
    messages: "Messages",
    subscribers: "Newsletter",
    team: "Team",
    account: "My account",
  };

  return (
    <div className="a-shell">
      <aside className={`a-side ${menuOpen ? "is-open" : ""}`}>
        <div className="a-brand">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/images/dove.png" alt="" />
          <div>
            <strong>{content?.site.brandName ?? "Vitality"}</strong>
            <small>Dashboard</small>
          </div>
        </div>
        <nav>
          <button className={tab === "overview" ? "is-active" : ""} onClick={() => go("overview")}>Overview</button>
          {(may("handleOrders") || may("handleMessages") || may("viewSubscribers")) && <p className="a-nav-label">Inbox</p>}
          {may("handleOrders") && (
            <button className={tab === "orders" ? "is-active" : ""} onClick={() => go("orders")}>
              Orders {newOrders > 0 && <span className="a-badge">{newOrders}</span>}
            </button>
          )}
          {may("handleMessages") && (
            <button className={tab === "messages" ? "is-active" : ""} onClick={() => go("messages")}>
              Messages {unread > 0 && <span className="a-badge">{unread}</span>}
            </button>
          )}
          {may("viewSubscribers") && (
            <button className={tab === "subscribers" ? "is-active" : ""} onClick={() => go("subscribers")}>
              Newsletter <span className="a-count">{subs.length}</span>
            </button>
          )}
          {may("editContent") && (
            <>
              <p className="a-nav-label">Website content</p>
              {CONTENT_TABS.map((t) => (
                <button key={t.id} className={tab === t.id ? "is-active" : ""} onClick={() => go(t.id)}>
                  {t.label}
                </button>
              ))}
            </>
          )}
          <p className="a-nav-label">Settings</p>
          {may("manageTeam") && (
            <button className={tab === "team" ? "is-active" : ""} onClick={() => go("team")}>Team</button>
          )}
          <button className={tab === "account" ? "is-active" : ""} onClick={() => go("account")}>My account</button>
        </nav>
        <div className="a-side-foot">
          <div className="a-me">
            <strong>{me.fullName || me.email.split("@")[0]}</strong>
            <small>{me.role}</small>
          </div>
          <Link href="/" target="_blank">View website ↗</Link>
          <button onClick={signOut}>Log out</button>
        </div>
      </aside>

      <div className="a-main">
        <header className="a-top">
          <div className="a-top-row">
            <button className="a-menu" onClick={() => setMenuOpen((o) => !o)} aria-label="Menu">☰</button>
            <h1>{current?.label ?? titles[tab]}</h1>
            {current?.page && (
              <Link className="a-btn a-btn--ghost a-preview" href={current.page} target="_blank" title="Preview page">
                <span className="a-preview-text">Preview page </span>↗
              </Link>
            )}
          </div>
          {current && <p>{current.help}</p>}
        </header>

        {(dirty || saving) && (
          <div className="a-savebar">
            <span>You have unsaved changes</span>
            <div>
              <button className="a-btn a-btn--ghost" onClick={discard} disabled={saving}>Discard</button>
              <button className="a-btn a-btn--primary" onClick={save} disabled={saving}>
                {saving ? "Saving…" : "Save changes"}
              </button>
            </div>
          </div>
        )}

        <div className="a-content">
          {tab === "overview" && <Overview me={me} may={may} content={content} orders={orders} messages={messages} subs={subs} go={go} />}
          {content && (
            <>
              {tab === "site" && <FieldEditor name="site" value={content.site} ctx={ctx} onChange={(v) => set("site", v)} />}
              {tab === "home" && <FieldEditor name="home" value={content.home} ctx={ctx} onChange={(v) => set("home", v)} />}
              {tab === "about" && <FieldEditor name="about" value={content.about} ctx={ctx} onChange={(v) => set("about", v)} />}
              {tab === "products" && (
                <>
                  <FieldEditor name="products" value={content.products} ctx={ctx} depth={1} template={PRODUCT_TEMPLATE} onChange={(v) => set("products", v)} />
                  <FieldEditor name="productsPage" value={content.productsPage} ctx={ctx} depth={1} onChange={(v) => set("productsPage", v)} />
                </>
              )}
              {tab === "blog" && (
                <>
                  <FieldEditor
                    name="posts"
                    value={content.blog.posts}
                    ctx={ctx}
                    depth={1}
                    template={{ ...POST_TEMPLATE, date: new Date().toISOString().slice(0, 10) }}
                    onChange={(v) => set("blog", { ...content.blog, posts: v })}
                  />
                  <FieldEditor name="categories" value={content.blog.categories} ctx={ctx} depth={1} onChange={(v) => set("blog", { ...content.blog, categories: v })} />
                  <FieldEditor name="banner" value={content.blog.banner} ctx={ctx} depth={1} onChange={(v) => set("blog", { ...content.blog, banner: v })} />
                </>
              )}
              {tab === "contact" && <FieldEditor name="contact" value={content.contact} ctx={ctx} onChange={(v) => set("contact", v)} />}
              {tab === "order" && <FieldEditor name="order" value={content.order} ctx={ctx} onChange={(v) => set("order", v)} />}
            </>
          )}
          {tab === "orders" && may("handleOrders") && <OrdersView orders={orders} blocked={blocked} setOrders={setOrders} flash={flash} />}
          {tab === "messages" && may("handleMessages") && <MessagesView messages={messages} setMessages={setMessages} />}
          {tab === "subscribers" && may("viewSubscribers") && <SubscribersView subs={subs} setSubs={setSubs} />}
          {tab === "team" && may("manageTeam") && <TeamView me={me} flash={flash} />}
          {tab === "account" && <AccountView me={me} setMe={setMe} flash={flash} />}
        </div>
      </div>

      {toast && <div className={`a-toast ${toast.error ? "is-error" : ""}`}>{toast.text}</div>}
    </div>
  );
}

/* ---------------- helpers ---------------- */
const STATUS_SHORT: Record<OrderStatus, string> = {
  new: "Pending",
  confirmed: "Confirmed",
  unreachable: "Unreachable",
  delivered: "Delivered",
  cancelled: "Cancelled",
};
const bagsIn = (o: Order) => o.items.reduce((s, i) => s + i.quantity, 0);
const itemsText = (o: Order) => o.items.map((i) => `${i.quantity} × ${i.productName}`).join(", ");

/* ---------------- Overview ---------------- */
function Overview({
  me,
  may,
  content,
  orders,
  messages,
  subs,
  go,
}: {
  me: Me;
  may: (p: Permission) => boolean;
  content: Content | null;
  orders: Order[];
  messages: Message[];
  subs: Subscriber[];
  go: (t: Tab) => void;
}) {
  const today = new Date().toISOString().slice(0, 10);
  const live = orders.filter((o) => o.status !== "cancelled");
  return (
    <>
      <p className="a-welcome">
        {me.fullName ? `Welcome, ${me.fullName.split(" ")[0]}.` : "Welcome back."}
        {!me.fullName && (
          <>
            {" "}
            <button className="a-linkish" onClick={() => go("account")}>Add your name</button>
          </>
        )}
      </p>
      <div className="a-stats">
        {may("handleOrders") && (
          <>
            <button className="a-stat" onClick={() => go("orders")}>
              <strong>{orders.filter((o) => o.status === "new").length}</strong>
              <span>Orders to confirm</span>
            </button>
            <div className="a-stat">
              <strong>{orders.filter((o) => o.createdAt.startsWith(today)).length}</strong>
              <span>Orders today</span>
            </div>
            <div className="a-stat">
              <strong>{live.reduce((s, o) => s + bagsIn(o), 0)}</strong>
              <span>Bags ordered (recent)</span>
            </div>
          </>
        )}
        {may("handleMessages") && (
          <button className="a-stat" onClick={() => go("messages")}>
            <strong>{messages.filter((m) => !m.read).length}</strong>
            <span>Unread messages</span>
          </button>
        )}
        {may("viewSubscribers") && (
          <button className="a-stat" onClick={() => go("subscribers")}>
            <strong>{subs.length}</strong>
            <span>Newsletter subscribers</span>
          </button>
        )}
        {content && (
          <button className="a-stat" onClick={() => go("blog")}>
            <strong>{content.blog.posts.filter((p) => p.published).length}</strong>
            <span>Published articles</span>
          </button>
        )}
      </div>

      {may("handleOrders") && (
        <section className="a-card">
          <h2>Latest orders</h2>
          {orders.length === 0 ? (
            <p className="a-empty">No orders yet. Orders placed on the website appear here.</p>
          ) : (
            <ul className="a-mini-orders">
              {orders.slice(0, 5).map((o) => (
                <li key={o.id}>
                  <button onClick={() => go("orders")}>
                    <span className="a-mini-top">
                      <strong>{o.ref}</strong>
                      <span className={`a-status s-${o.status}`}>{STATUS_SHORT[o.status]}</span>
                    </span>
                    <span>{o.name} · {itemsText(o)}</span>
                    <span className="a-muted">{formatDate(o.createdAt)} · <b>{money(o.subtotal)}</b></span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {content && (
        <section className="a-card">
          <h2>Quick edits</h2>
          <div className="a-quick">
            <button onClick={() => go("products")}>Change prices</button>
            <button onClick={() => go("blog")}>Write a blog post</button>
            <button onClick={() => go("home")}>Edit home page</button>
            <button onClick={() => go("site")}>Update phone numbers</button>
          </div>
        </section>
      )}
    </>
  );
}

/* ---------------- Orders ---------------- */
const STATUS_LABEL: Record<OrderStatus, string> = {
  new: "Pending: not confirmed",
  confirmed: "Confirmed",
  unreachable: "Unreachable / wrong number",
  delivered: "Delivered",
  cancelled: "Cancelled",
};
const FILTERS: { id: OrderStatus | "all"; label: string }[] = [
  { id: "all", label: "All" },
  { id: "new", label: "Pending" },
  { id: "confirmed", label: "Confirmed" },
  { id: "unreachable", label: "Unreachable" },
  { id: "delivered", label: "Delivered" },
  { id: "cancelled", label: "Cancelled" },
];

function OrdersView({
  orders,
  blocked,
  setOrders,
  flash,
}: {
  orders: Order[];
  blocked: BlockedPhone[];
  setOrders: (o: { orders: Order[]; blocked: BlockedPhone[] }) => void;
  flash: (t: string, e?: boolean) => void;
}) {
  const [filter, setFilter] = useState<OrderStatus | "all">("all");
  const list = orders.filter((o) => filter === "all" || o.status === filter);
  const patch = async (body: object, ok?: string) => {
    try {
      setOrders(await jsonFetch("/api/orders", { method: "PATCH", body: JSON.stringify(body) }));
      if (ok) flash(ok);
    } catch (e) {
      flash((e as Error).message, true);
    }
  };
  return (
    <>
      <p className="a-hint a-orders-help">
        Every new order starts as <b>Pending</b>. Call or WhatsApp the customer, then mark it <b>Confirmed</b> (ready for
        delivery) or <b>Unreachable</b>. Only confirmed orders can be marked Delivered. Unreachable orders close
        automatically after 48 hours.
      </p>
      <div className="a-filters">
        {FILTERS.map((f) => (
          <button key={f.id} className={filter === f.id ? "is-active" : ""} onClick={() => setFilter(f.id)}>
            {f.label} ({f.id === "all" ? orders.length : orders.filter((o) => o.status === f.id).length})
          </button>
        ))}
        <a className="a-btn a-btn--ghost" href={`data:text/csv;charset=utf-8,${encodeURIComponent(toCsv(orders))}`} download="vitality-orders.csv">
          Download CSV
        </a>
      </div>
      {list.length === 0 && <p className="a-empty">No orders here.</p>}
      <div className="a-cards">
        {list.map((o) => (
          <article key={o.id} className={`a-card a-order st-${o.status}`}>
            <header>
              <div>
                <strong>{o.ref}</strong>
                <small>{new Date(o.createdAt).toLocaleString("en-GB")} · {o.source}</small>
              </div>
              <select value={o.status} onChange={(e) => patch({ id: o.id, status: e.target.value })} className={`s-${o.status}`}>
                {(Object.keys(STATUS_LABEL) as OrderStatus[]).map((st) => (
                  <option key={st} value={st} disabled={st === "delivered" && !["confirmed", "delivered"].includes(o.status)}>
                    {STATUS_LABEL[st]}
                  </option>
                ))}
              </select>
            </header>
            {o.blocked && <p className="a-blocked-note">⚠ This number is on the blocked list.</p>}
            <dl>
              <dt>Customer</dt><dd>{o.name}</dd>
              <dt>Phone</dt><dd><a href={telHref(o.phone)}>{prettyPhone(o.phone)}</a></dd>
              {o.email && (<><dt>Email</dt><dd><a href={`mailto:${o.email}`}>{o.email}</a></dd></>)}
              <dt>Address</dt><dd>{o.address}</dd>
              <dt>Items</dt>
              <dd>
                {o.items.map((i, k) => (
                  <div key={k}>
                    {i.quantity} × {i.productName} <span className="a-muted">@ {money(i.unitPrice)}</span>
                  </div>
                ))}
              </dd>
              <dt>Subtotal</dt><dd><b>{money(o.subtotal)}</b></dd>
              {o.deliveryDate && (<><dt>Deliver on</dt><dd>{formatDate(o.deliveryDate)}</dd></>)}
              {o.notes && (<><dt>Notes</dt><dd>{o.notes}</dd></>)}
            </dl>
            {o.status === "new" && (
              <div className="a-confirm-row">
                <button className="a-btn a-btn--primary" onClick={() => patch({ id: o.id, status: "confirmed" }, `${o.ref} confirmed`)}>
                  ✓ Mark confirmed
                </button>
                <button className="a-btn a-btn--ghost" onClick={() => patch({ id: o.id, status: "unreachable" }, `${o.ref} marked unreachable`)}>
                  Unreachable / wrong number
                </button>
              </div>
            )}
            <footer>
              <a className="a-btn a-btn--ghost" href={telHref(o.phone)}>Call</a>
              <a
                className="a-btn a-btn--ghost"
                target="_blank"
                rel="noreferrer"
                href={whatsappHref(intlPhone(o.phone), `Hello ${o.name}, this is Vitality. We have received your order ${o.ref} (${itemsText(o)}). Please reply to confirm.`)}
              >
                WhatsApp customer
              </a>
              {o.blocked ? (
                <button className="a-btn a-btn--ghost" onClick={() => patch({ unblock: o.phone }, "Number unblocked")}>Unblock number</button>
              ) : (
                <button
                  className="a-btn a-btn--ghost"
                  onClick={() => {
                    if (!confirm(`Block ${prettyPhone(o.phone)}? This number will not be able to order on the website.`)) return;
                    patch({ block: o.phone, reason: `Order ${o.ref}` }, "Number blocked");
                  }}
                >
                  Block number
                </button>
              )}
              <button className="a-btn a-btn--danger" onClick={() => confirm("Delete this order permanently?") && patch({ id: o.id, remove: true })}>
                Delete
              </button>
            </footer>
          </article>
        ))}
      </div>

      <section className="a-card">
        <h2>Blocked numbers ({blocked.length})</h2>
        {blocked.length === 0 ? (
          <p className="a-empty">No blocked numbers. Use “Block number” on an order that keeps coming back fake.</p>
        ) : (
          <ul className="a-blocked">
            {blocked.map((b) => (
              <li key={b.phone}>
                <div>
                  <strong>{prettyPhone(b.phone)}</strong>
                  <small>{b.reason || "Blocked"} · {formatDate(b.createdAt)}</small>
                </div>
                <button className="a-btn a-btn--ghost" onClick={() => patch({ unblock: b.phone }, "Number unblocked")}>Unblock</button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

function toCsv(orders: Order[]) {
  const head = ["ref", "date", "status", "source", "name", "phone", "email", "address", "items", "bags", "subtotal", "delivery_date", "notes"];
  const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const rows = orders.map((o) =>
    [o.ref, o.createdAt, o.status, o.source, o.name, o.phone, o.email, o.address, itemsText(o), bagsIn(o), o.subtotal, o.deliveryDate, o.notes]
      .map(esc)
      .join(",")
  );
  return [head.join(","), ...rows].join("\n");
}

/* ---------------- Messages ---------------- */
function MessagesView({ messages, setMessages }: { messages: Message[]; setMessages: (m: Message[]) => void }) {
  const patch = async (body: object) => setMessages(await jsonFetch("/api/messages", { method: "PATCH", body: JSON.stringify(body) }));
  if (!messages.length) return <p className="a-empty">No messages yet. Messages from the contact form appear here.</p>;
  return (
    <div className="a-cards">
      {messages.map((m) => (
        <article key={m.id} className={`a-card a-msg ${m.read ? "" : "is-unread"}`}>
          <header>
            <div>
              <strong>{m.subject || "(no subject)"}</strong>
              <small>{m.name} · {new Date(m.createdAt).toLocaleString("en-GB")}</small>
            </div>
            {!m.read && <span className="a-badge">New</span>}
          </header>
          <p className="a-msg-body">{m.message}</p>
          <footer>
            <a className="a-btn a-btn--ghost" href={`mailto:${m.email}?subject=${encodeURIComponent("Re: " + (m.subject || "Your message to Vitality"))}`}>
              Reply by email
            </a>
            {m.phone && <a className="a-btn a-btn--ghost" href={telHref(m.phone)}>Call {m.phone}</a>}
            <button className="a-btn a-btn--ghost" onClick={() => patch({ id: m.id, read: !m.read })}>
              Mark as {m.read ? "unread" : "read"}
            </button>
            <button className="a-btn a-btn--danger" onClick={() => confirm("Delete this message?") && patch({ id: m.id, remove: true })}>
              Delete
            </button>
          </footer>
        </article>
      ))}
    </div>
  );
}

/* ---------------- Subscribers ---------------- */
function SubscribersView({ subs, setSubs }: { subs: Subscriber[]; setSubs: (s: Subscriber[]) => void }) {
  if (!subs.length) return <p className="a-empty">No subscribers yet.</p>;
  return (
    <section className="a-card">
      <div className="a-filters">
        <button
          className="a-btn a-btn--ghost"
          onClick={() => {
            navigator.clipboard.writeText(subs.map((s) => s.email).join(", "));
            alert("Emails copied");
          }}
        >
          Copy all emails
        </button>
      </div>
      <table className="a-table">
        <thead><tr><th>Email</th><th>Subscribed</th><th /></tr></thead>
        <tbody>
          {subs.map((s) => (
            <tr key={s.email}>
              <td>{s.email}</td>
              <td>{formatDate(s.createdAt)}</td>
              <td>
                <button
                  className="a-link-danger"
                  onClick={async () => {
                    if (!confirm(`Remove ${s.email}?`)) return;
                    setSubs(await jsonFetch("/api/newsletter", { method: "DELETE", body: JSON.stringify({ email: s.email }) }));
                  }}
                >
                  Remove
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

/* ---------------- Team (admin only) ---------------- */
const MEMBER_STATUS: Record<TeamMember["status"], string> = {
  active: "Active",
  invited: "Invited: waiting to set password",
  deactivated: "Deactivated",
};

function TeamView({ me, flash }: { me: Me; flash: (t: string, e?: boolean) => void }) {
  const [team, setTeam] = useState<TeamMember[]>([]);
  const [busy, setBusy] = useState(false);
  const blank = { fullName: "", email: "", role: "sales", password: "" };
  const [form, setForm] = useState(blank);
  const [usePassword, setUsePassword] = useState(false);

  useEffect(() => {
    jsonFetch("/api/team").then(setTeam).catch((e) => flash(e.message, true));
  }, [flash]);

  const call = async (method: string, body: object, ok: string) => {
    setBusy(true);
    try {
      setTeam(await jsonFetch("/api/team", { method, body: JSON.stringify(body) }));
      flash(ok);
      return true;
    } catch (e) {
      flash((e as Error).message, true);
      return false;
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <section className="a-card">
        <h2>Invite a team member</h2>
        <p className="a-hint">
          {usePassword
            ? "They sign in at /admin with this email and the temporary password, then change it in My account."
            : "We email them a link. They click it, choose their own password and land in the dashboard."}
        </p>
        <form
          className="a-team-form"
          onSubmit={async (e) => {
            e.preventDefault();
            const body = usePassword ? form : { ...form, password: "" };
            if (await call("POST", body, usePassword ? "Team member added" : `Invite sent to ${form.email}`)) setForm(blank);
          }}
        >
          <input placeholder="Full name" value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} required />
          <input type="email" placeholder="Email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required />
          <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
            <option value="sales">{ROLE_LABEL.sales}</option>
            <option value="editor">{ROLE_LABEL.editor}</option>
            <option value="admin">{ROLE_LABEL.admin}</option>
          </select>
          {usePassword && (
            <input placeholder="Temporary password (8+ characters)" minLength={8} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required />
          )}
          <button className="a-btn a-btn--primary" disabled={busy}>
            {busy ? "Please wait…" : usePassword ? "Add member" : "Send invite"}
          </button>
        </form>
        <button type="button" className="a-linkish a-small" onClick={() => setUsePassword((v) => !v)}>
          {usePassword ? "← Send an email invite instead" : "Email not arriving? Set a temporary password instead"}
        </button>
      </section>

      <section className="a-card">
        <h2>Team ({team.length})</h2>
        <div className="a-team-list">
          {team.map((t) => (
            <article key={t.id} className={`a-member is-${t.status}`}>
              <div className="a-member-head">
                <div>
                  <strong>
                    {t.fullName || t.email.split("@")[0]}
                    {t.id === me.id && <span className="a-tag">you</span>}
                  </strong>
                  <small>{t.email}</small>
                </div>
                <span className={`a-pill p-${t.status}`}>{MEMBER_STATUS[t.status]}</span>
              </div>
              <div className="a-member-controls">
                <label>
                  <span>Role</span>
                  <select value={t.role} disabled={busy} onChange={(e) => call("PATCH", { id: t.id, role: e.target.value }, "Role updated")}>
                    <option value="admin">Admin</option>
                    <option value="editor">Editor</option>
                    <option value="sales">Sales</option>
                  </select>
                </label>
                <div className="a-row-actions">
                  {t.status === "invited" ? (
                    <>
                      <button className="a-btn a-btn--ghost" disabled={busy} onClick={() => call("PATCH", { id: t.id, resend: true }, `Invite sent again to ${t.email}`)}>
                        Resend invite
                      </button>
                      <button className="a-btn a-btn--danger" disabled={busy} onClick={() => confirm(`Cancel the invite for ${t.email}?`) && call("DELETE", { id: t.id }, "Invite cancelled")}>
                        Cancel invite
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        className="a-btn a-btn--ghost"
                        disabled={busy}
                        onClick={() => {
                          const name = prompt("Full name:", t.fullName);
                          if (name && name.trim()) call("PATCH", { id: t.id, fullName: name }, "Name updated");
                        }}
                      >
                        Edit name
                      </button>
                      <button
                        className="a-btn a-btn--ghost"
                        disabled={busy}
                        onClick={() => {
                          const pw = prompt(`New password for ${t.email} (8+ characters):`);
                          if (pw) call("PATCH", { id: t.id, password: pw }, "Password changed");
                        }}
                      >
                        Reset password
                      </button>
                      {t.id !== me.id && (
                        <>
                          <button className="a-btn a-btn--ghost" disabled={busy} onClick={() => call("PATCH", { id: t.id, active: !t.active }, t.active ? "Deactivated" : "Reactivated")}>
                            {t.active ? "Deactivate" : "Reactivate"}
                          </button>
                          <button className="a-btn a-btn--danger" disabled={busy} onClick={() => confirm(`Remove ${t.email} permanently?`) && call("DELETE", { id: t.id }, "Removed")}>
                            Remove
                          </button>
                        </>
                      )}
                    </>
                  )}
                </div>
              </div>
            </article>
          ))}
        </div>
      </section>
    </>
  );
}

/* ---------------- My account ---------------- */
function AccountView({
  me,
  setMe,
  flash,
}: {
  me: Me;
  setMe: (m: Me) => void;
  flash: (t: string, e?: boolean) => void;
}) {
  const [name, setName] = useState(me.fullName);
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <>
      <section className="a-card">
        <h2>Your name</h2>
        <p className="a-hint">{me.email} · {ROLE_LABEL[me.role]}</p>
        <form
          className="a-team-form"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            try {
              setMe(await jsonFetch("/api/me", { method: "PATCH", body: JSON.stringify({ fullName: name }) }));
              flash("Name saved");
            } catch (er) {
              flash((er as Error).message, true);
            } finally {
              setBusy(false);
            }
          }}
        >
          <input placeholder="Full name" value={name} onChange={(e) => setName(e.target.value)} required maxLength={120} />
          <button className="a-btn a-btn--primary" disabled={busy}>Save name</button>
        </form>
      </section>
      <section className="a-card">
        <h2>Change password</h2>
        <form
          className="a-team-form"
          onSubmit={async (e) => {
            e.preventDefault();
            if (pw !== pw2) return flash("The two passwords don't match", true);
            setBusy(true);
            const { error } = await browserClient().auth.updateUser({ password: pw, data: { password_set: true } });
            setBusy(false);
            if (error) flash(error.message, true);
            else {
              flash("Password changed");
              setPw("");
              setPw2("");
            }
          }}
        >
          <input type="password" placeholder="New password (8+ characters)" minLength={8} value={pw} onChange={(e) => setPw(e.target.value)} required />
          <input type="password" placeholder="Repeat new password" minLength={8} value={pw2} onChange={(e) => setPw2(e.target.value)} required />
          <button className="a-btn a-btn--primary" disabled={busy}>Change password</button>
        </form>
      </section>
    </>
  );
}
