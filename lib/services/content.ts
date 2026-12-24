import "server-only";
import { cache } from "react";
import { connection } from "next/server";
import { db } from "@/lib/supabase/admin";
import type { Content } from "@/lib/types";
import { normalizeContent } from "@/lib/content-shape";
import { listProducts, syncProducts } from "./products";

type StoredContent = Omit<Content, "products">;

/** Website content + products, read once per request. Pages render fresh on every visit. */
export const getContent = cache(async (): Promise<Content> => {
  await connection();
  return readContent();
});

export async function readContent(): Promise<Content> {
  const [{ data, error }, products] = await Promise.all([
    db().from("site_content").select("data").eq("id", "main").maybeSingle(),
    listProducts(),
  ]);
  if (error) throw new Error(`Could not load website content: ${error.message}`);
  if (!data) throw new Error("Website content is missing. Run supabase/seed.sql in the Supabase SQL editor.");
  return { ...normalizeContent<StoredContent>(data.data), products };
}

/** Saves dashboard edits. Keeps the previous version in content_history. */
export async function saveContent(content: Content, staffId: string) {
  const { products, ...rest } = content;
  const current = await db().from("site_content").select("data").eq("id", "main").maybeSingle();
  if (current.data) {
    await db().from("content_history").insert({ content_id: "main", data: current.data.data, saved_by: staffId });
  }
  const { error } = await db()
    .from("site_content")
    .upsert({ id: "main", data: rest, updated_by: staffId });
  if (error) throw new Error(error.message);
  await syncProducts(products);
  return readContent();
}
