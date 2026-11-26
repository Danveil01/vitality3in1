import "server-only";
import { cache } from "react";
import { NextResponse } from "next/server";
import { authClient } from "@/lib/supabase/server";
import { db } from "@/lib/supabase/admin";

export type Role = "admin" | "editor" | "sales";
export type Staff = { id: string; email: string; fullName: string; role: Role };

/** What each role may do. Add new permissions here as the management system grows. */
export const PERMISSIONS = {
  editContent: ["admin", "editor"],
  viewSubscribers: ["admin", "editor"],
  handleOrders: ["admin", "sales"],
  handleMessages: ["admin", "sales"],
  manageTeam: ["admin"],
} as const satisfies Record<string, readonly Role[]>;

export type Permission = keyof typeof PERMISSIONS;

export const can = (role: Role, p: Permission) => (PERMISSIONS[p] as readonly Role[]).includes(role);

/** The signed-in, active staff member for this request, or null. */
export const getStaff = cache(async (): Promise<Staff | null> => {
  const supabase = await authClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const { data } = await db()
    .from("profiles")
    .select("id, email, full_name, role, active")
    .eq("id", user.id)
    .maybeSingle();
  if (!data || !data.active) return null;
  return { id: data.id, email: data.email, fullName: data.full_name, role: data.role };
});

/**
 * For API routes: returns the staff member, or a 401/403 response to send back.
 *   const auth = await requireStaff("editContent"); if (auth instanceof Response) return auth;
 */
export async function requireStaff(permission?: Permission): Promise<Staff | Response> {
  const staff = await getStaff();
  if (!staff) return NextResponse.json({ error: "Please sign in" }, { status: 401 });
  if (permission && !can(staff.role, permission))
    return NextResponse.json({ error: "Your role cannot do this" }, { status: 403 });
  return staff;
}
