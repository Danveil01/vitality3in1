"use client";

import { useMemo, useState } from "react";
import type { Product } from "@/lib/types";
import { money, pricePerBag, whatsappHref } from "@/lib/format";

type State = "idle" | "sending" | "done" | "error";

async function post(url: string, body: unknown) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Something went wrong. Please try again.");
  return data;
}

/* ---------------- Newsletter ---------------- */
export function NewsletterForm() {
  const [email, setEmail] = useState("");
  const [state, setState] = useState<State>("idle");
  const [msg, setMsg] = useState("");

  return (
    <form
      className="newsletter-form"
      onSubmit={async (e) => {
        e.preventDefault();
        setState("sending");
        try {
          await post("/api/newsletter", { email });
          setState("done");
          setMsg("Thanks for subscribing!");
          setEmail("");
        } catch (err) {
          setState("error");
          setMsg((err as Error).message);
        }
      }}
    >
      <input
        type="email"
        required
        placeholder="Enter your email"
        aria-label="Email address"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
      />
      <button className="btn btn--accent btn--xs" disabled={state === "sending"}>
        Subscribe
      </button>
      {msg && <p className={`form-note ${state === "error" ? "is-error" : ""}`}>{msg}</p>}
    </form>
  );
}

/* ---------------- Contact ---------------- */
export function ContactForm() {
  const [state, setState] = useState<State>("idle");
  const [error, setError] = useState("");

  if (state === "done")
    return (
      <div className="form-success">
        <h3>Message sent</h3>
        <p>Thank you for reaching out. Our team will get back to you as soon as possible.</p>
        <button className="btn btn--outline btn--sm" onClick={() => setState("idle")}>
          Send another message
        </button>
      </div>
    );

  return (
    <form
      className="form-grid"
      onSubmit={async (e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const data = Object.fromEntries(new FormData(form));
        setState("sending");
        setError("");
        try {
          await post("/api/messages", data);
          form.reset();
          setState("done");
        } catch (err) {
          setState("error");
          setError((err as Error).message);
        }
      }}
    >
      <input name="name" placeholder="Your Name" required maxLength={120} />
      <input name="email" type="email" placeholder="Your Email" required maxLength={160} />
      <input name="phone" type="tel" placeholder="Phone Number" maxLength={40} />
      <input name="subject" placeholder="Subject" maxLength={160} />
      <textarea name="message" placeholder="Your Message" required rows={5} maxLength={4000} className="span-2" />
      <input name="website" className="hp" tabIndex={-1} autoComplete="off" aria-hidden />
      {error && <p className="form-note is-error span-2">{error}</p>}
      <div className="span-2 center">
        <button className="btn btn--primary" disabled={state === "sending"}>
          {state === "sending" ? "Sending…" : "Send Message"}
        </button>
      </div>
    </form>
  );
}

/* ---------------- Order ---------------- */
export function OrderForm({
  products,
  initialProduct,
  deliveryFee,
  deliveryFeeNote,
  helpText,
  whatsapp,
}: {
  products: Product[];
  initialProduct?: string;
  deliveryFee: number | null;
  deliveryFeeNote: string;
  helpText: string;
  whatsapp: string;
}) {
  const available = products.filter((p) => p.status === "available");
  const [productId, setProductId] = useState(
    available.find((p) => p.id === initialProduct)?.id ?? available[0]?.id ?? ""
  );
  const [qty, setQty] = useState(1);
  const [state, setState] = useState<State>("idle");
  const [error, setError] = useState("");
  const [done, setDone] = useState<{ id: string; text: string } | null>(null);

  const product = products.find((p) => p.id === productId);
  const unit = product ? pricePerBag(product, qty) : null;
  const subtotal = unit !== null ? unit * qty : null;
  const total = subtotal !== null && deliveryFee !== null ? subtotal + deliveryFee : subtotal;

  const summary = useMemo(
    () => (
      <aside className="order-summary">
        <h3>Order Summary</h3>
        {product ? (
          <div className="summary-product">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={product.image} alt="" />
            <div>
              <strong>{product.shortName}</strong>
              <small>{product.tagline}</small>
            </div>
          </div>
        ) : (
          <p>Select a product</p>
        )}
        <dl>
          <dt>Price per bag</dt>
          <dd>{money(unit)}</dd>
          <dt>Quantity</dt>
          <dd>{qty}</dd>
          <dt>Subtotal</dt>
          <dd>{money(subtotal)}</dd>
          <dt>Delivery fee</dt>
          <dd>{deliveryFee === null ? deliveryFeeNote : money(deliveryFee)}</dd>
          <dt className="total">Estimated total</dt>
          <dd className="total">{money(total)}</dd>
        </dl>
        {product && qty < product.bulkFrom && product.priceBulk !== null && (
          <p className="summary-tip">
            Order {product.bulkFrom}+ bags to pay {money(product.priceBulk)} per bag.
          </p>
        )}
        <p className="summary-help">{helpText}</p>
      </aside>
    ),
    [product, unit, qty, subtotal, total, deliveryFee, deliveryFeeNote, helpText]
  );

  if (done)
    return (
      <div className="order-layout">
        <div className="form-success">
          <h3>Order received</h3>
          <p>
            Thank you! Your order reference is <strong>{done.id}</strong>. We will call you shortly to confirm
            the delivery time.
          </p>
          <p>Want a faster reply? Send the order to us on WhatsApp too.</p>
          <div className="btn-row">
            <a className="btn btn--accent btn--sm" href={whatsappHref(whatsapp, done.text)} target="_blank" rel="noreferrer">
              Send on WhatsApp
            </a>
            <button className="btn btn--outline btn--sm" onClick={() => setDone(null)}>
              Place another order
            </button>
          </div>
        </div>
        {summary}
      </div>
    );

  return (
    <div className="order-layout">
      <form
        className="order-form"
        onSubmit={async (e) => {
          e.preventDefault();
          const form = e.currentTarget;
          const data = Object.fromEntries(new FormData(form)) as Record<string, string>;
          setState("sending");
          setError("");
          try {
            const res = await post("/api/orders", { ...data, productId, quantity: qty });
            const text =
              `Hello Vitality, I just placed order ${res.id}.\n` +
              `${qty} x ${product?.shortName}\nName: ${data.name}\nPhone: ${data.phone}\nAddress: ${data.address}`;
            setDone({ id: res.id, text });
            setState("done");
            form.reset();
          } catch (err) {
            setState("error");
            setError((err as Error).message);
          }
        }}
      >
        <h3 className="form-section">Customer Information</h3>
        <div className="form-grid">
          <input name="name" placeholder="Full Name" required maxLength={120} />
          <input name="phone" type="tel" placeholder="Phone Number" required maxLength={40} />
          <input name="email" type="email" placeholder="Email Address (optional)" maxLength={160} />
          <input name="address" placeholder="Delivery Address" required maxLength={300} />
        </div>

        <h3 className="form-section">Order Details</h3>
        <div className="form-grid form-grid--3">
          <label>
            <span>Product Type</span>
            <select value={productId} onChange={(e) => setProductId(e.target.value)} required>
              {products.map((p) => (
                <option key={p.id} value={p.id} disabled={p.status !== "available"}>
                  {p.shortName}
                  {p.status !== "available" ? " (coming soon)" : ""}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>Quantity (bags)</span>
            <input
              type="number"
              min={1}
              max={10000}
              value={qty}
              onChange={(e) => setQty(Math.max(1, Math.min(10000, Number(e.target.value) || 1)))}
              required
            />
          </label>
          <label>
            <span>Preferred delivery date</span>
            <input name="deliveryDate" type="date" />
          </label>
        </div>
        <label className="block">
          <span>Additional Notes (Optional)</span>
          <textarea
            name="notes"
            rows={3}
            maxLength={2000}
            placeholder="e.g. preferred delivery time, landmark near your location…"
          />
        </label>
        <input name="website" className="hp" tabIndex={-1} autoComplete="off" aria-hidden />
        <p className="form-hint">Your information is secure and will only be used to process your order.</p>
        {error && <p className="form-note is-error">{error}</p>}
        <div className="center">
          <button className="btn btn--primary" disabled={state === "sending" || !product}>
            {state === "sending" ? "Sending…" : "Submit Order"}
          </button>
        </div>
      </form>
      {summary}
    </div>
  );
}
