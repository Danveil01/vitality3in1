import "server-only";
import { randomUUID } from "crypto";
import { db } from "@/lib/supabase/admin";

export const MEDIA_BUCKET = "media";
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const TYPES: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/avif": "avif",
};

/**
 * Creates a one-time upload link. The browser sends the file straight to Supabase Storage,
 * which avoids Vercel's 4.5 MB request limit, and the server keeps control of who may upload.
 */
export async function createImageUpload(contentType: string, size: number) {
  const ext = TYPES[contentType];
  if (!ext) return { error: "Use a PNG, JPG, WebP, GIF or AVIF image" };
  if (!(size > 0 && size <= MAX_IMAGE_BYTES)) return { error: "Image must be under 10 MB" };

  const now = new Date();
  const path = `${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, "0")}/${randomUUID()}.${ext}`;
  const { data, error } = await db().storage.from(MEDIA_BUCKET).createSignedUploadUrl(path);
  if (error || !data) throw new Error(error?.message ?? "Could not create upload link");
  const { data: pub } = db().storage.from(MEDIA_BUCKET).getPublicUrl(path);
  return { path, token: data.token, publicUrl: pub.publicUrl };
}
