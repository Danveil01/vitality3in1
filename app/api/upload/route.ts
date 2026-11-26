import { NextResponse } from "next/server";
import { requireStaff } from "@/lib/auth";
import { createImageUpload } from "@/lib/services/media";

/** Step 1 of an upload: returns a one-time link; the browser then uploads the file directly to Supabase. */
export async function POST(req: Request) {
  const auth = await requireStaff("editContent");
  if (auth instanceof Response) return auth;
  const { contentType, size } = await req.json().catch(() => ({}));
  const result = await createImageUpload(String(contentType ?? ""), Number(size));
  if ("error" in result) return NextResponse.json(result, { status: 400 });
  return NextResponse.json(result);
}
