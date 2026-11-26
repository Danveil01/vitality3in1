import { NextResponse } from "next/server";
import { can, PERMISSIONS, requireStaff, type Permission } from "@/lib/auth";

/** Who is signed in, and what they may do (used by the dashboard to show the right tabs). */
export async function GET() {
  const auth = await requireStaff();
  if (auth instanceof Response) return auth;
  const permissions = (Object.keys(PERMISSIONS) as Permission[]).filter((p) => can(auth.role, p));
  return NextResponse.json({ ...auth, permissions });
}
