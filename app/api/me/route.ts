import { NextResponse } from "next/server";
import { can, PERMISSIONS, requireStaff, type Permission } from "@/lib/auth";
import { db } from "@/lib/supabase/admin";

/** Who is signed in, and what they may do (used by the dashboard to show the right tabs). */
export async function GET() {
  const auth = await requireStaff();
  if (auth instanceof Response) return auth;
  const permissions = (Object.keys(PERMISSIONS) as Permission[]).filter((p) => can(auth.role, p));
  return NextResponse.json({ ...auth, permissions });
}

/** Change my own display name. */
export async function PATCH(req: Request) {
  const auth = await requireStaff();
  if (auth instanceof Response) return auth;
  const { fullName } = await req.json().catch(() => ({}));
  const name = String(fullName ?? "").trim().slice(0, 120);
  if (!name) return NextResponse.json({ error: "Enter your name" }, { status: 400 });
  const { error } = await db().from("profiles").update({ full_name: name }).eq("id", auth.id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const permissions = (Object.keys(PERMISSIONS) as Permission[]).filter((p) => can(auth.role, p));
  return NextResponse.json({ ...auth, fullName: name, permissions });
}
