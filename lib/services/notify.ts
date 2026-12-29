import "server-only";
import nodemailer from "nodemailer";
import { money } from "@/lib/format";
import { prettyPhone } from "@/lib/validate";

/**
 * Alerts to staff when an order or message arrives. Each channel switches on only
 * when its settings exist (Railway > Variables), so nothing breaks if they're missing.
 *
 *   Email (Gmail):    SMTP_USER, SMTP_PASS (Gmail app password), ALERT_EMAILS (comma separated)
 *                     optional SMTP_HOST (default smtp.gmail.com), SMTP_PORT (default 465)
 *   WhatsApp (free):  CALLMEBOT_PHONE (e.g. +233537930323), CALLMEBOT_APIKEY
 *   Link in alerts:   SITE_URL (e.g. https://vitalitywatergh.com)
 */

const env = (k: string) => process.env[k]?.trim() || "";

async function sendEmail(subject: string, text: string, replyTo?: string) {
  const user = env("SMTP_USER");
  const pass = env("SMTP_PASS").replace(/\s+/g, "");
  const to = env("ALERT_EMAILS");
  if (!user || !pass || !to) return;
  const transport = nodemailer.createTransport({
    host: env("SMTP_HOST") || "smtp.gmail.com",
    port: Number(env("SMTP_PORT")) || 465,
    secure: (Number(env("SMTP_PORT")) || 465) === 465,
    auth: { user, pass },
    connectionTimeout: 10_000,
  });
  await transport.sendMail({
    from: { name: "Vitality Website", address: user },
    to: to.split(",").map((s) => s.trim()).filter(Boolean),
    subject: subject.replace(/[\r\n]+/g, " ").slice(0, 200),
    text,
    replyTo: replyTo || undefined,
  });
}

async function sendWhatsApp(text: string) {
  const phone = env("CALLMEBOT_PHONE");
  const apikey = env("CALLMEBOT_APIKEY");
  if (!phone || !apikey) return;
  const url =
    "https://api.callmebot.com/whatsapp.php?" +
    new URLSearchParams({ phone, apikey, text: text.slice(0, 1500) }).toString();
  const res = await fetch(url, { signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`CallMeBot replied ${res.status}`);
}

/** Runs every channel; a failure in one is logged and never affects the customer. */
async function alertAll(subject: string, text: string, waText: string, replyTo?: string) {
  const results = await Promise.allSettled([sendEmail(subject, text, replyTo), sendWhatsApp(waText)]);
  results.forEach((r, i) => {
    if (r.status === "rejected") console.error(`[alerts] ${i === 0 ? "email" : "whatsapp"} failed:`, r.reason);
  });
}

const dashboardLink = () => (env("SITE_URL") ? `${env("SITE_URL").replace(/\/$/, "")}/admin` : "");

export function alertNewOrder(o: {
  ref: string;
  name: string;
  phone: string;
  email: string;
  address: string;
  quantity: number;
  productName: string;
  unit: number | null;
  lineTotal: number | null;
  deliveryDate: string | null;
  notes: string;
}) {
  const lines = [
    `New order ${o.ref}`,
    `${o.quantity} × ${o.productName} @ ${money(o.unit)} = ${money(o.lineTotal)}`,
    `Customer: ${o.name}`,
    `Phone: ${prettyPhone(o.phone)}`,
    o.email ? `Email: ${o.email}` : null,
    `Address: ${o.address}`,
    o.deliveryDate ? `Deliver on: ${o.deliveryDate}` : null,
    o.notes ? `Notes: ${o.notes}` : null,
    "",
    "Call the customer to confirm, then mark the order Confirmed in the dashboard.",
    dashboardLink() || null,
  ];
  const text = lines.filter((l) => l !== null).join("\n");
  return alertAll(
    `New order ${o.ref}: ${o.quantity} × ${o.productName}, ${money(o.lineTotal)}`,
    text,
    `🆕 ${text}`,
    o.email
  );
}

export function alertNewMessage(m: { name: string; email: string; phone: string; subject: string; message: string }) {
  const text = [
    `New message from the website`,
    `From: ${m.name} <${m.email}>`,
    m.phone ? `Phone: ${m.phone}` : null,
    m.subject ? `Subject: ${m.subject}` : null,
    "",
    m.message,
    dashboardLink() ? `\n${dashboardLink()}` : null,
  ]
    .filter((l) => l !== null)
    .join("\n");
  return alertAll(
    `New message: ${m.subject || m.name}`,
    text,
    `✉️ ${text.slice(0, 600)}${text.length > 600 ? "…" : ""}`,
    m.email
  );
}

/** For reports (the daily summary): sends on both channels and says what happened to each. */
export async function sendReport(subject: string, text: string, waText: string) {
  const emailOn = !!(env("SMTP_USER") && env("SMTP_PASS") && env("ALERT_EMAILS"));
  const waOn = !!(env("CALLMEBOT_PHONE") && env("CALLMEBOT_APIKEY"));
  const [e, w] = await Promise.allSettled([emailOn ? sendEmail(subject, text) : null, waOn ? sendWhatsApp(waText) : null]);
  const say = (on: boolean, r: PromiseSettledResult<unknown>) =>
    !on ? "not set up" : r.status === "fulfilled" ? "sent" : `failed: ${String((r as PromiseRejectedResult).reason?.message ?? r.reason).slice(0, 120)}`;
  return { email: say(emailOn, e), whatsapp: say(waOn, w) };
}
