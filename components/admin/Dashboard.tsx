"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { BlockedPhone, Content, Message, Order, OrderStatus, Post, Product, Subscriber, TeamMember } from "@/lib/types";
import { formatDate, money, telHref, whatsappHref } from "@/lib/format";
import { intlPhone, prettyPhone } from "@/lib/validate";
import { browserClient } from "@/lib/supabase/browser";
import FieldEditor from "./FieldEditor";
import { BIZ_TABS, BusinessScreen, GROUP_LABEL, api, type BizTab, type Boot } from "./BizIndex";
import { GRANTABLE, PARTS, ROLE_INFO, STAFF_DEFAULT, type Permission, type Role } from "@/lib/permissions";

type Me = { id: string; email: string; fullName: string; role: Role; permissions: Permission[] };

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
  | "account"
  | BizTab;

const CONTENT_TABS: { id: Tab; label: string; page?: string; help: string }[] = [
  { id: "site", label: "Contact info & footer", page: "/", help: "Brand name, phone numbers, email, location, delivery zones, opening hours and the “Ready to order” bar." },
  { id: "home", label: "Home page", page: "/", help: "Hero, products intro, Why Vitality and Our Process sections." },
  { id: "about", label: "About page", page: "/about", help: "Banner, Our Heritage, trusted brand points, vision and mission." },
  { id: "products", label: "Products & prices", page: "/products", help: "Each product card, its status and its prices. Prices update the order form too." },
  { id: "blog", label: "Blog posts", page: "/blog", help: "Add, edit, publish or hide articles. Drafts are not shown on the website." },
  { id: "contact", label: "Contact page", page: "/contact", help: "Banner, form text, map location and business hours." },
  { id: "order", label: "Order page", page: "/order", help: "Banner, form text and delivery fee." },
];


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
  const [boot, setBoot] = useState<Boot | null>(null);
  const reloadBoot = useCallback(async () => {
    try {
      setBoot(await api<Boot>("/api/m/bootstrap"));
    } catch (e) {
      setLoadError((e as Error).message);
    }
  }, []);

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
        const bizTabs = BIZ_TABS.filter((t) => t.need.some((n) => who.permissions.includes(n)));
        if (bizTabs.length) {
          setBoot(await api<Boot>("/api/m/bootstrap"));
          // People who only work on the business side start on their first business screen.
          const siteSide = (["editContent", "handleOrders", "handleMessages", "viewSubscribers"] as Permission[]).some((p) => who.permissions.includes(p));
          if (!siteSide) setTab(bizTabs[0].id);
          else if (who.permissions.includes("reports:view")) setTab("today");
        }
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
  const bizTabs = BIZ_TABS.filter((t) => t.need.some((n) => may(n)));
  if (!me || (may("editContent") && !content) || (bizTabs.length && !boot)) return <div className="a-loading">Loading dashboard…</div>;

  const set = <K extends keyof Content>(k: K, v: Content[K]) => content && setContent({ ...content, [k]: v });
  const current = CONTENT_TABS.find((t) => t.id === tab);
  const currentBiz = bizTabs.find((t) => t.id === tab);
  const siteSide = may("editContent") || may("handleOrders") || may("handleMessages") || may("viewSubscribers");
  const titles: Partial<Record<Tab, string>> = {
    overview: "Overview",
    orders: "Orders",
    messages: "Messages",
    subscribers: "Newsletter",
    team: "Team & access",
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
          {(["daily", "money", "people"] as const).map((g) => {
            const list = bizTabs.filter((t) => t.group === g);
            return list.length ? (
              <div key={g} className="a-navgroup">
                <p className="a-nav-label">{GROUP_LABEL[g]}</p>
                {list.map((t) => (
                  <button key={t.id} className={tab === t.id ? "is-active" : ""} onClick={() => go(t.id)}>
                    <NavIcon name={t.icon} />
                    {t.label}
                  </button>
                ))}
              </div>
            ) : null;
          })}
          {siteSide && <p className="a-nav-label">Website</p>}
          {siteSide && <button className={tab === "overview" ? "is-active" : ""} onClick={() => go("overview")}>Website overview</button>}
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
            <button className={tab === "team" ? "is-active" : ""} onClick={() => go("team")}>Team &amp; access</button>
          )}
          {bizTabs.filter((t) => t.group === "system").map((t) => (
            <button key={t.id} className={tab === t.id ? "is-active" : ""} onClick={() => go(t.id)}><NavIcon name={t.icon} />{t.label}</button>
          ))}
          <button className={tab === "account" ? "is-active" : ""} onClick={() => go("account")}>My account</button>
        </nav>
        <div className="a-side-foot">
          <div className="a-me">
            <strong>{me.fullName || me.email.split("@")[0]}</strong>
            <small>{ROLE_INFO[me.role]?.label ?? me.role}</small>
          </div>
          <Link href="/" target="_blank">View website ↗</Link>
          <button onClick={signOut}>Log out</button>
        </div>
      </aside>

      <div className="a-main">
        <header className="a-top">
          <div className="a-top-row">
            <button className="a-menu" onClick={() => setMenuOpen((o) => !o)} aria-label="Menu">☰</button>
            <h1>{current?.label ?? currentBiz?.label ?? titles[tab]}</h1>
            {current?.page && (
              <Link className="a-btn a-btn--ghost a-preview" href={current.page} target="_blank" title="Preview page">
                <span className="a-preview-text">Preview page </span>↗
              </Link>
            )}
          </div>
          {(current ?? currentBiz) && <p>{(current ?? currentBiz)!.help}</p>}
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
          {currentBiz && boot && <BusinessScreen tab={currentBiz.id} boot={boot} reloadBoot={reloadBoot} may={may} flash={flash} go={go} />}
          {tab === "overview" && siteSide && <Overview me={me} may={may} content={content} orders={orders} messages={messages} subs={subs} go={go} />}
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

/* ---------------- menu icons (simple line icons, no extra library) ---------------- */
const ICONS: Record<string, string> = {
  home: "M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z",
  chart: "M4 20V10M10 20V4M16 20v-7M22 20H2",
  truck: "M1 6h13v10H1zM14 10h4l3 3v3h-7M5.5 19a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM17.5 19a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z",
  receipt: "M5 3h14v18l-3-2-2 2-2-2-2 2-2-2-3 2zM8 8h8M8 12h8M8 16h5",
  users: "M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21v-1a6 6 0 0 1 12 0v1M16 3.5a4 4 0 0 1 0 7M18 14a6 6 0 0 1 4 6v1",
  check: "M4 12l5 5L20 6",
  factory: "M2 21V10l6 4V10l6 4V4h6v17zM6 18h2M11 18h2M16 18h2",
  roll: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z",
  wallet: "M3 7h18v13H3zM3 7l3-4h12l3 4M16 13h2",
  calendar: "M3 5h18v16H3zM3 10h18M8 3v4M16 3v4",
  cash: "M2 6h20v12H2zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 9v.01M18 15v.01",
  trophy: "M7 4h10v4a5 5 0 0 1-10 0zM7 6H3a3 3 0 0 0 4 4M17 6h4a3 3 0 0 1-4 4M12 13v4M8 21h8M9 17h6",
  id: "M3 5h18v14H3zM9 13a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM5 17a4 4 0 0 1 8 0M15 9h3M15 13h3",
  gear: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z",
  list: "M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01",
  bug: "M8 6a4 4 0 0 1 8 0v2H8zM6 10h12v4a6 6 0 0 1-12 0zM2 13h4M18 13h4M4 7l3 2M20 7l-3 2M4 20l3-3M20 20l-3-3",
};
function NavIcon({ name }: { name: string }) {
  return (
    <svg className="a-navicon" viewBox="0 0 24 24" aria-hidden="true">
      <path d={ICONS[name] ?? ICONS.list} />
    </svg>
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

const SITE_EXTRAS: { id: Permission; label: string }[] = [
  { id: "handleOrders", label: "Website orders" },
  { id: "handleMessages", label: "Website messages" },
  { id: "editContent", label: "Edit website content" },
  { id: "viewSubscribers", label: "Newsletter list" },
];

function RoleSelect({ value, me, onChange, disabled }: { value: Role; me: Me; onChange: (r: Role) => void; disabled?: boolean }) {
  const roles = (Object.keys(ROLE_INFO) as Role[]).filter((r) => r !== "super_admin" || me.role === "super_admin" || value === "super_admin");
  return (
    <span className="b-role">
      <select value={value} disabled={disabled} onChange={(e) => onChange(e.target.value as Role)}>
        {roles.map((r) => (
          <option key={r} value={r}>{ROLE_INFO[r].label}</option>
        ))}
      </select>
      <small>{ROLE_INFO[value]?.help}</small>
    </span>
  );
}

/** For "staff": choose None / View / Edit for each business part, plus website extras. */
function AccessEditor({ value, onChange, disabled }: { value: string[]; onChange: (v: string[]) => void; disabled?: boolean }) {
  const set = new Set(value.filter((p) => (GRANTABLE as string[]).includes(p)));
  const level = (part: string) => (set.has(`${part}:edit`) ? "edit" : set.has(`${part}:view`) ? "view" : "none");
  const choose = (part: string, l: string) => {
    set.delete(`${part}:edit`);
    set.delete(`${part}:view`);
    if (l !== "none") set.add(`${part}:${l}`);
    onChange([...set]);
  };
  return (
    <div className="b-access">
      {PARTS.map((p) => (
        <div key={p.id} className="b-access-row">
          <span>{p.label}</span>
          <div className="b-seg">
            {(["none", "view", "edit"] as const).map((l) => (
              <button type="button" key={l} disabled={disabled} className={level(p.id) === l ? "is-on" : ""} onClick={() => choose(p.id, l)}>
                {l === "none" ? "No access" : l === "view" ? "View" : "View & edit"}
              </button>
            ))}
          </div>
        </div>
      ))}
      <div className="b-access-extras">
        {SITE_EXTRAS.map((x) => (
          <label key={x.id}>
            <input
              type="checkbox"
              disabled={disabled}
              checked={set.has(x.id)}
              onChange={(e) => {
                if (e.target.checked) set.add(x.id);
                else set.delete(x.id);
                onChange([...set]);
              }}
            />
            {x.label}
          </label>
        ))}
      </div>
    </div>
  );
}

function MemberAccess({ t, busy, save }: { t: TeamMember; busy: boolean; save: (perms: string[]) => void }) {
  const [draft, setDraft] = useState<string[]>(t.permissions ?? []);
  const changed = JSON.stringify([...draft].sort()) !== JSON.stringify([...(t.permissions ?? [])].sort());
  return (
    <details className="b-access-wrap">
      <summary>What {t.fullName.split(" ")[0] || "they"} can use ({(t.permissions ?? []).length} ticked)</summary>
      <AccessEditor value={draft} onChange={setDraft} disabled={busy} />
      {changed && <button className="a-btn a-btn--primary" disabled={busy} onClick={() => save(draft)}>Save access</button>}
    </details>
  );
}

function TeamView({ me, flash }: { me: Me; flash: (t: string, e?: boolean) => void }) {
  const [team, setTeam] = useState<TeamMember[]>([]);
  const [busy, setBusy] = useState(false);
  const blank = { fullName: "", email: "", role: "staff" as Role, password: "", permissions: [...STAFF_DEFAULT] as string[] };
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
          <RoleSelect value={form.role} me={me} onChange={(role) => setForm({ ...form, role })} />
          {form.role === "staff" && (
            <div className="b-access-new">
              <p className="a-hint">Choose what this person can use (for example a manager, secretary or sales rep):</p>
              <AccessEditor value={form.permissions} onChange={(permissions) => setForm({ ...form, permissions })} />
            </div>
          )}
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
                  <RoleSelect value={t.role} me={me} disabled={busy || (t.role === "super_admin" && me.role !== "super_admin")} onChange={(role) => call("PATCH", { id: t.id, role }, "Role updated")} />
                </label>
                {t.role === "staff" && <MemberAccess key={(t.permissions ?? []).join()} t={t} busy={busy} save={(permissions) => call("PATCH", { id: t.id, permissions }, "Access saved")} />}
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
        <p className="a-hint">{me.email} · {ROLE_INFO[me.role]?.label ?? me.role}</p>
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
