import "server-only";
import { cache } from "react";
import { NextResponse } from "next/server";
import { authClient } from "@/lib/supabase/server";
import { db } from "@/lib/supabase/admin";
import { permissionsFor, type Permission, type Role } from "@/lib/permissions";

export type { Permission, Role } from "@/lib/permissions";
export type Staff = { id: string; email: string; fullName: string; role: Role; permissions: Permission[] };

export const can = (staff: Pick<Staff, "permissions">, p: Permission) => staff.permissions.includes(p);

/** The signed-in, active staff member for this request, or null. */
export const getStaff = cache(async (): Promise<Staff | null> => {
  const supabase = await authClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  // `permissions` exists once the Phase 1 database update has run; fall back without it.
  let res = await db().from("profiles").select("id, email, full_name, role, active, permissions").eq("id", user.id).maybeSingle();
  if (res.error) res = await db().from("profiles").select("id, email, full_name, role, active").eq("id", user.id).maybeSingle();
  const data = res.data as { id: string; email: string; full_name: string; role: Role; active: boolean; permissions?: string[] } | null;
  if (!data || !data.active) return null;
  return {
    id: data.id,
    email: data.email,
    fullName: data.full_name,
    role: data.role,
    permissions: permissionsFor(data.role, data.permissions ?? []),
  };
});

/**
 * For API routes: returns the staff member, or a 401/403 response to send back.
 *   const auth = await requireStaff("trips:edit"); if (auth instanceof Response) return auth;
 */
export async function requireStaff(permission?: Permission): Promise<Staff | Response> {
  const staff = await getStaff();
  if (!staff) return NextResponse.json({ error: "Please sign in" }, { status: 401 });
  if (permission && !can(staff, permission))
    return NextResponse.json({ error: "You don’t have access to this. Ask the admin." }, { status: 403 });
  return staff;
}
