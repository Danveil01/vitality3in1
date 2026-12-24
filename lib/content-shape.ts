import ORDER from "./content-order.json";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Json = any;

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/**
 * The database stores content as JSONB, which re-sorts object keys. This puts every
 * field back in the order the dashboard should show them (from content-order.json).
 * Unknown keys are kept, after the known ones.
 */
function orderLike(value: Json, template: Json): Json {
  if (Array.isArray(value)) {
    const t = Array.isArray(template) && template.length ? template[0] : undefined;
    return value.map((v) => orderLike(v, t));
  }
  if (!isObj(value) || !isObj(template)) return value;
  const out: Record<string, Json> = {};
  for (const k of Object.keys(template)) if (k in value) out[k] = orderLike(value[k], template[k]);
  for (const k of Object.keys(value)) if (!(k in out)) out[k] = value[k];
  return out;
}

/** Brings content saved by older versions up to date, then fixes the field order. */
export function normalizeContent<T>(data: Json): T {
  const d = structuredClone(data ?? {});
  if (isObj(d.site)) {
    if (!Array.isArray(d.site.emails)) d.site.emails = d.site.email ? [String(d.site.email)] : [];
    delete d.site.email;
  }
  return orderLike(d, ORDER) as T;
}
