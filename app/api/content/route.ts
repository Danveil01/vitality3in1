import { NextResponse } from "next/server";
import { requireStaff } from "@/lib/auth";
import { readContent, saveContent } from "@/lib/services/content";
import { slugify } from "@/lib/format";
import type { Content } from "@/lib/types";

export async function GET() {
  const auth = await requireStaff("editContent");
  if (auth instanceof Response) return auth;
  return NextResponse.json(await readContent());
}

const REQUIRED: (keyof Content)[] = ["site", "home", "about", "products", "productsPage", "blog", "contact", "order"];

export async function PUT(req: Request) {
  const auth = await requireStaff("editContent");
  if (auth instanceof Response) return auth;

  const body = (await req.json().catch(() => null)) as Content | null;
  if (!body || typeof body !== "object" || REQUIRED.some((k) => !(k in body)) || !Array.isArray(body.products))
    return NextResponse.json({ error: "Content is missing sections" }, { status: 400 });

  // Blog slugs must be unique and URL-safe.
  const seen = new Set<string>();
  for (const post of body.blog.posts ?? []) {
    let slug = slugify(post.slug || post.title || "post") || "post";
    for (let n = 2; seen.has(slug); n++) slug = `${slugify(post.slug || post.title)}-${n}`;
    seen.add(slug);
    post.slug = slug;
  }

  try {
    const content = await saveContent(body, auth.id);
    return NextResponse.json({ ok: true, content });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
