"use client";

import { useRef, useState } from "react";
import { browserClient } from "@/lib/supabase/browser";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Json = any;

export type EditorContext = { categories: string[] };

const LABELS: Record<string, string> = {
  cta: "Call-to-action bar",
  whatsapp: "WhatsApp number",
  emails: "Email addresses",
  phones: "Phone numbers",
  helpText: "Help line under the order summary",
  priceSingle: "Price per bag (single)",
  priceBulk: "Price per bag (bulk)",
  bulkFrom: "Bulk price starts at (bags)",
  priceTruckDelivery: "3rd-party truck delivery price",
  deliveryFee: "Delivery fee (GHC)",
  mapQuery: "Map location",
  mapLink: "Google Maps link",
  hoursNote: "Note under hours",
  productsSection: "Products section",
  productsPage: "Products page",
  why: "Why Vitality section",
  process: "Our Process section",
  vm: "Vision & mission",
  slug: "Web address (slug)",
};

const HINTS: Record<string, string> = {
  whatsapp: "Country code + number, digits only. Example: 233537930323",
  body: "Leave an empty line between paragraphs. Start a line with “## ” for a heading and “- ” for a bullet point.",
  slug: "Part of the page link: /blog/your-slug. Leave empty to build it from the title.",
  id: "Short code used in order links. Letters, numbers and dashes.",
  bulkFrom: "The number of bags where the price changes. Example: 30 means 1–29 bags pay the single price and 30 bags or more pay the bulk price.",
  emails: "Shown on the Contact page and in the footer. The first one is the main address.",
  phones: "The first number is also used in the order page help line.",
  copyright: "{year} is replaced with the current year automatically (e.g. © 2019–{year} → © 2019–2027 next year).",
  helpText: "{phone} is replaced with the first phone number from Contact info & footer.",
  deliveryFee: "Leave empty to show the note below instead of a price.",
  priceSingle: "Leave empty while the product is coming soon.",
  mapQuery: "What the map shows: a place name, or exact coordinates like 7.5862, -1.9381 (in Google Maps, right-click your pin and click the numbers to copy them).",
  mapLink: "Your Google Maps share link. Shows a “Get directions” button under the map.",
  published: "Only published posts appear on the website.",
  image: "Upload a new picture (up to 10 MB) or paste an image address.",
  logo: "Square-ish PNG with a transparent background works best.",
  website: "Leave empty to hide the website card.",
};

const ICONS = ["tag", "truck", "shield", "snow", "ice"];

export const humanize = (key: string) =>
  LABELS[key] ??
  key
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/[_-]/g, " ")
    .replace(/^./, (c) => c.toUpperCase());

const isImageKey = (k: string) => /^(image|logo|photo)$/i.test(k);
const isNullableNumber = (k: string) => /^price|deliveryFee$/i.test(k);
const isLongText = (k: string, v: string) =>
  /^(text|body|excerpt|subtitle|tagline|formText|paragraphs|lines)$/i.test(k) || v.length > 90;

function itemTitle(v: Json, i: number) {
  if (v && typeof v === "object")
    return v.title || v.name || v.label || v.day || v.email || `Item ${i + 1}`;
  if (typeof v === "string") return v.slice(0, 60) || `Item ${i + 1}`;
  return `Item ${i + 1}`;
}

/** Makes an empty copy of an existing item so “Add” creates the right shape. */
export function blankLike(v: Json, key = ""): Json {
  if (Array.isArray(v)) return [];
  if (v === null) return null;
  if (typeof v === "string") return key === "date" ? new Date().toISOString().slice(0, 10) : "";
  if (typeof v === "number") return isNullableNumber(key) ? null : v;
  if (typeof v === "boolean") return false;
  if (typeof v === "object") {
    const o: Json = {};
    for (const k of Object.keys(v)) o[k] = blankLike(v[k], k);
    return o;
  }
  return "";
}

/* ---------------- image field ---------------- */
function ImageField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  return (
    <div className="img-field">
      <div className="img-preview">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {value ? <img src={value} alt="" /> : <span>No image</span>}
      </div>
      <div className="img-controls">
        <input value={value} onChange={(e) => onChange(e.target.value)} placeholder="/images/… or https://…" />
        <div className="row">
          <button type="button" className="a-btn" disabled={busy} onClick={() => ref.current?.click()}>
            {busy ? "Uploading…" : "Upload image"}
          </button>
          {err && <span className="a-error">{err}</span>}
        </div>
        <input
          ref={ref}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif,image/avif"
          hidden
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (!f) return;
            setBusy(true);
            setErr("");
            try {
              // 1) ask our server for a one-time upload link, 2) send the file straight to Supabase Storage
              const res = await fetch("/api/upload", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ contentType: f.type, size: f.size }),
              });
              const data = await res.json();
              if (!res.ok) throw new Error(data.error || "Upload failed");
              const { error } = await browserClient()
                .storage.from("media")
                .uploadToSignedUrl(data.path, data.token, f, { contentType: f.type });
              if (error) throw new Error(error.message);
              onChange(data.publicUrl);
            } catch (er) {
              setErr((er as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        />
      </div>
    </div>
  );
}

/* ---------------- recursive editor ---------------- */
export default function FieldEditor({
  name,
  value,
  onChange,
  ctx,
  depth = 0,
  template,
}: {
  name: string;
  value: Json;
  onChange: (v: Json) => void;
  ctx: EditorContext;
  depth?: number;
  template?: Json;
}) {
  const label = humanize(name);
  const hint = HINTS[name];

  // --- arrays
  if (Array.isArray(value)) {
    const move = (i: number, d: number) => {
      const j = i + d;
      if (j < 0 || j >= value.length) return;
      const next = [...value];
      [next[i], next[j]] = [next[j], next[i]];
      onChange(next);
    };
    const add = () => {
      const proto = template ?? (value.length ? blankLike(value[0]) : "");
      onChange([...value, structuredClone(proto)]);
    };
    const simple = value.every((v) => typeof v !== "object" || v === null);
    return (
      <fieldset className={`a-array depth-${depth}`}>
        <legend>{label}</legend>
        {hint && <p className="a-hint">{hint}</p>}
        {value.map((item, i) =>
          simple ? (
            <div className="a-simple-row" key={i}>
              {String(item).length > 70 || /paragraphs|lines/.test(name) ? (
                <textarea rows={3} value={item ?? ""} onChange={(e) => onChange(value.map((v, k) => (k === i ? e.target.value : v)))} />
              ) : (
                <input value={item ?? ""} onChange={(e) => onChange(value.map((v, k) => (k === i ? e.target.value : v)))} />
              )}
              <RowTools onUp={() => move(i, -1)} onDown={() => move(i, 1)} onRemove={() => onChange(value.filter((_, k) => k !== i))} />
            </div>
          ) : (
            <details className="a-item" key={i} open={value.length <= 1}>
              <summary>
                <span className="a-item-title">{itemTitle(item, i)}</span>
                {item?.published === false && <span className="a-tag">Draft</span>}
                {item?.status === "coming_soon" && <span className="a-tag">Coming soon</span>}
                <RowTools onUp={() => move(i, -1)} onDown={() => move(i, 1)} onRemove={() => onChange(value.filter((_, k) => k !== i))} />
              </summary>
              <div className="a-item-body">
                <FieldEditor name={`${name}-item`} value={item} ctx={ctx} depth={depth + 1} onChange={(v) => onChange(value.map((x, k) => (k === i ? v : x)))} />
              </div>
            </details>
          )
        )}
        <button type="button" className="a-btn a-btn--ghost" onClick={add}>
          + Add {simple ? "line" : name.endsWith("s") ? humanize(name).replace(/s$/, "").toLowerCase() : "item"}
        </button>
      </fieldset>
    );
  }

  // --- objects
  if (value && typeof value === "object") {
    const fields = Object.keys(value).map((k) => (
      <FieldEditor key={k} name={k} value={value[k]} ctx={ctx} depth={depth + 1} onChange={(v) => onChange({ ...value, [k]: v })} />
    ));
    if (name.endsWith("-item") || depth === 0) return <div className="a-object">{fields}</div>;
    return (
      <fieldset className={`a-object a-group depth-${depth}`}>
        <legend>{label}</legend>
        {fields}
      </fieldset>
    );
  }

  // --- single fields
  let input: React.ReactNode;
  if (typeof value === "boolean") {
    input = (
      <label className="a-switch">
        <input type="checkbox" checked={value} onChange={(e) => onChange(e.target.checked)} />
        <span>{value ? "Yes" : "No"}</span>
      </label>
    );
  } else if (name === "status") {
    input = (
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="available">Available (can be ordered)</option>
        <option value="coming_soon">Coming soon</option>
      </select>
    );
  } else if (name === "icon") {
    input = (
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        {ICONS.map((i) => (
          <option key={i} value={i}>{i}</option>
        ))}
      </select>
    );
  } else if (name === "category" && ctx.categories.length) {
    input = (
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        {!ctx.categories.includes(value) && <option value={value}>{value || "Choose…"}</option>}
        {ctx.categories.map((c) => (
          <option key={c} value={c}>{c}</option>
        ))}
      </select>
    );
  } else if (name === "date") {
    input = <input type="date" value={value ?? ""} onChange={(e) => onChange(e.target.value)} />;
  } else if (typeof value === "number" || (value === null && isNullableNumber(name)) || isNullableNumber(name)) {
    input = (
      <input
        type="number"
        step={name === "bulkFrom" ? 1 : 0.01}
        min={name === "bulkFrom" ? 2 : 0}
        value={value ?? ""}
        placeholder="Not set"
        onChange={(e) => onChange(e.target.value === "" ? (isNullableNumber(name) ? null : 0) : Number(e.target.value))}
      />
    );
  } else if (isImageKey(name)) {
    input = <ImageField value={value ?? ""} onChange={onChange} />;
  } else if (typeof value === "string" && isLongText(name, value)) {
    input = (
      <textarea
        rows={name === "body" ? 18 : Math.min(8, Math.max(2, Math.ceil(value.length / 90)))}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    );
  } else {
    input = <input value={value ?? ""} onChange={(e) => onChange(e.target.value)} />;
  }

  return (
    <div className="a-field">
      <label>{label}</label>
      {input}
      {hint && <p className="a-hint">{hint}</p>}
    </div>
  );
}

function RowTools({ onUp, onDown, onRemove }: { onUp: () => void; onDown: () => void; onRemove: () => void }) {
  const stop = (fn: () => void) => (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    fn();
  };
  return (
    <span className="a-tools">
      <button type="button" title="Move up" onClick={stop(onUp)}>↑</button>
      <button type="button" title="Move down" onClick={stop(onDown)}>↓</button>
      <button
        type="button"
        title="Remove"
        className="danger"
        onClick={stop(() => {
          if (confirm("Remove this item?")) onRemove();
        })}
      >
        ✕
      </button>
    </span>
  );
}
