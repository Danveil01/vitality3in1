import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { db } from "@/lib/supabase/admin";
import { supabaseEnv } from "@/lib/env";
import { siteUrl } from "@/lib/site-url";

/**
 * "Forgot password?" on the sign-in page. Emails a link to /admin/set-password.
 * Only staff emails get a link, and the answer is the same either way (so it can't be
 * used to find out who works here).
 */
export async function POST(req: Request) {
  const { email } = await req.json().catch(() => ({}));
  const clean = String(email ?? "").trim().toLowerCase();
  const ok = NextResponse.json({ ok: true });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) return ok;

  const { data: staff } = await db().from("profiles").select("id, active").eq("email", clean).maybeSingle();
  if (!staff?.active) return ok;

  const { url, anonKey } = supabaseEnv();
  // "implicit" makes the link work on any phone or computer, not only the one that asked.
  const supabase = createClient(url, anonKey, {
    auth: { flowType: "implicit", persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { error } = await supabase.auth.resetPasswordForEmail(clean, { redirectTo: `${siteUrl(req)}/admin/set-password` });
  if (error) {
    console.error("[forgot password]", error.message);
    if (/rate limit/i.test(error.message))
      return NextResponse.json({ error: "Too many emails were sent recently. Please try again in an hour." }, { status: 429 });
  }
  return ok;
}
