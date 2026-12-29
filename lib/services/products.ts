import "server-only";
import { db } from "@/lib/supabase/admin";
import { slugify } from "@/lib/format";
import type { Product } from "@/lib/types";

type Row = {
  id: string;
  name: string;
  short_name: string;
  tagline: string;
  image: string;
  status: Product["status"];
  points: string[];
  price_single: number | string | null;
  price_bulk: number | string | null;
  bulk_from: number;
  price_truck_delivery: number | string | null;
  sort_order: number;
};

const num = (v: number | string | null) => (v === null || v === "" ? null : Number(v));

const fromRow = (r: Row): Product => ({
  id: r.id,
  name: r.name,
  shortName: r.short_name,
  tagline: r.tagline,
  image: r.image,
  status: r.status,
  points: r.points ?? [],
  priceSingle: num(r.price_single),
  priceBulk: num(r.price_bulk),
  bulkFrom: r.bulk_from,
  priceTruckDelivery: num(r.price_truck_delivery),
});

const price = (v: unknown) => {
  const n = v === null || v === undefined || v === "" ? null : Number(v);
  return n === null || Number.isNaN(n) || n < 0 ? null : Math.round(n * 100) / 100;
};

export async function listProducts(): Promise<Product[]> {
  const { data, error } = await db().from("products").select("*").order("sort_order");
  if (error) throw new Error(`Could not load products: ${error.message}`);
  return (data as Row[]).map(fromRow);
}

export async function getProduct(id: string): Promise<Product | null> {
  const { data } = await db().from("products").select("*").eq("id", id).maybeSingle();
  return data ? fromRow(data as Row) : null;
}

/** Makes the products table match the list edited in the dashboard (order, edits, adds, removals). */
export async function syncProducts(products: Product[]) {
  const seen = new Set<string>();
  const rows = products.map((p, i) => {
    let id = slugify(p.id || p.shortName || p.name || "product") || "product";
    for (let n = 2; seen.has(id); n++) id = `${slugify(p.id || p.name)}-${n}`;
    seen.add(id);
    return {
      id,
      name: (p.name || "Untitled product").slice(0, 200),
      short_name: (p.shortName || p.name || "").slice(0, 120),
      tagline: (p.tagline || "").slice(0, 300),
      image: (p.image || "").slice(0, 1000),
      status: p.status === "available" ? "available" : "coming_soon",
      points: (p.points || []).map((x) => String(x).slice(0, 300)).filter(Boolean),
      price_single: price(p.priceSingle),
      price_bulk: price(p.priceBulk),
      bulk_from: Math.max(2, Math.floor(Number(p.bulkFrom)) || 10),
      price_truck_delivery: price(p.priceTruckDelivery),
      sort_order: i,
    };
  });

  if (rows.length) {
    const { error } = await db().from("products").upsert(rows);
    if (error) throw new Error(`Could not save products: ${error.message}`);
  }
  const keep = rows.map((r) => r.id);
  let del = db().from("products").delete();
  del = keep.length ? del.not("id", "in", `(${keep.map((k) => `"${k}"`).join(",")})`) : del.neq("id", "");
  const { error } = await del;
  if (error) {
    // A product with sales, trips or stock in the business records can't disappear from history.
    if (error.code === "23503" || /foreign key/i.test(error.message))
      throw new Error("A product you removed already has sales, trips or stock records. Set it to “Coming soon” instead of removing it.");
    throw new Error(`Could not remove products: ${error.message}`);
  }
}
