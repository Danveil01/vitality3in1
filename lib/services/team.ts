import "server-only";
import { db } from "@/lib/supabase/admin";
import type { Role } from "@/lib/auth";
import { GRANTABLE, STAFF_DEFAULT, type Permission } from "@/lib/permissions";
import type { TeamMember } from "@/lib/types";

const ROLES: Role[] = ["super_admin", "admin", "staff", "production", "editor", "sales"];
export class TeamError extends Error {}

/** Who is making the change (only a super admin may hand out or change super admin). */
export type Actor = { id: string; role: Role };

function checkRole(role: Role, actor: Actor) {
  if (!ROLES.includes(role)) throw new TeamError("Choose a role");
  if (role === "super_admin" && actor.role !== "super_admin")
    throw new TeamError("Only the super admin (developer) can give super admin access.");
}

const cleanPermissions = (list: unknown): Permission[] =>
  Array.isArray(list) ? (list.filter((p) => (GRANTABLE as string[]).includes(String(p))) as Permission[]) : [];

type AuthInfo = { invited: boolean };

/** Which logins are still waiting for the person to set a password (from an email invite). */
async function authInfo(): Promise<Map<string, AuthInfo>> {
  const map = new Map<string, AuthInfo>();
  for (let page = 1; page <= 20; page++) {
    const { data, error } = await db().auth.admin.listUsers({ page, perPage: 200 });
    if (error || !data) break;
    for (const u of data.users)
      map.set(u.id, { invited: !!u.invited_at && !u.user_metadata?.password_set });
    if (data.users.length < 200) break;
  }
  return map;
}

export async function listTeam(): Promise<TeamMember[]> {
  const [{ data, error }, auth] = await Promise.all([
    db().from("profiles").select("*").order("created_at"),
    authInfo(),
  ]);
  if (error) throw new Error(error.message);
  return data.map((p) => ({
    id: p.id,
    email: p.email,
    fullName: p.full_name,
    role: p.role,
    permissions: p.permissions ?? [],
    active: p.active,
    status: !p.active ? "deactivated" : auth.get(p.id)?.invited ? "invited" : "active",
    createdAt: p.created_at,
  }));
}

const cleanEmail = (e: string) => {
  const email = e.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new TeamError("Enter a valid email");
  return email;
};

/** Sends an email invite. The person clicks the link, sets a password and lands in the dashboard. */
export async function inviteMember(
  input: { email: string; fullName: string; role: Role; permissions?: unknown },
  redirectTo: string,
  actor: Actor
) {
  const email = cleanEmail(input.email);
  const fullName = input.fullName.trim().slice(0, 120);
  if (!fullName) throw new TeamError("Enter the person's name");
  checkRole(input.role, actor);
  const { data: existing } = await db().from("profiles").select("id").eq("email", email).maybeSingle();
  if (existing) throw new TeamError("This email is already on the team. Use Resend invite or Reset password instead.");

  const { data, error } = await db().auth.admin.inviteUserByEmail(email, {
    data: { full_name: fullName },
    redirectTo,
  });
  if (error || !data.user) throw new TeamError(inviteError(error?.message));
  const { error: pErr } = await db()
    .from("profiles")
    .upsert({ id: data.user.id, email, full_name: fullName, role: input.role, active: true, ...permsFor(input) });
  if (pErr) throw new Error(pErr.message);
}

export async function resendInvite(id: string, redirectTo: string) {
  const { data, error } = await db().auth.admin.getUserById(id);
  if (error || !data.user?.email) throw new TeamError("Team member not found");
  if (!data.user.invited_at || data.user.user_metadata?.password_set)
    throw new TeamError("This person has already set a password. Use Reset password instead.");
  const { error: invErr } = await db().auth.admin.inviteUserByEmail(data.user.email, {
    data: { full_name: data.user.user_metadata?.full_name ?? "" },
    redirectTo,
  });
  if (invErr) throw new TeamError(inviteError(invErr.message));
}

function inviteError(msg = "") {
  if (/rate limit/i.test(msg))
    return "Too many emails sent in the last hour. Wait a while, or set up the Gmail email sender in Supabase (see README).";
  if (/already been registered/i.test(msg))
    return "This person already opened their invite link. Ask them to use “Forgot password?” on the sign-in page.";
  if (/redirect/i.test(msg)) return "Add this site's /admin/set-password address to Supabase > Authentication > URL Configuration.";
  return msg || "Could not send the invite";
}

/** Staff get the parts ticked for them (or the default set); other roles need none. */
function permsFor(input: { role: Role; permissions?: unknown }) {
  if (input.role !== "staff") return { permissions: [] as string[] };
  const chosen = cleanPermissions(input.permissions);
  return { permissions: input.permissions === undefined ? STAFF_DEFAULT : chosen };
}

async function activeAdmins() {
  const { count } = await db()
    .from("profiles")
    .select("id", { count: "exact", head: true })
    .in("role", ["admin", "super_admin"])
    .eq("active", true);
  return count ?? 0;
}
const isAdminLike = (r: string) => r === "admin" || r === "super_admin";

export async function addMember(
  input: { email: string; fullName: string; role: Role; password: string; permissions?: unknown },
  actor: Actor
) {
  const email = input.email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new TeamError("Enter a valid email");
  checkRole(input.role, actor);
  if (!input.password || input.password.length < 8) throw new TeamError("Password must be at least 8 characters");

  const { data, error } = await db().auth.admin.createUser({
    email,
    password: input.password,
    email_confirm: true,
    user_metadata: { full_name: input.fullName.trim() },
  });
  if (error || !data.user) throw new TeamError(error?.message ?? "Could not create login");
  // The database trigger created the profile; now set the chosen role and name.
  const { error: pErr } = await db()
    .from("profiles")
    .upsert({ id: data.user.id, email, full_name: input.fullName.trim(), role: input.role, active: true, ...permsFor(input) });
  if (pErr) throw new Error(pErr.message);
}

export async function updateMember(
  id: string,
  changes: { role?: Role; active?: boolean; fullName?: string; password?: string; permissions?: unknown },
  actor: Actor
) {
  const actingId = actor.id;
  const { data: current } = await db().from("profiles").select("role, active").eq("id", id).single();
  if (!current) throw new TeamError("Team member not found");
  if (current.role === "super_admin" && actor.role !== "super_admin")
    throw new TeamError("Only the super admin can change the super admin's account.");
  const losingAdmin =
    isAdminLike(current.role) && current.active && ((changes.role && !isAdminLike(changes.role)) || changes.active === false);
  if (losingAdmin && (await activeAdmins()) <= 1) throw new TeamError("Keep at least one active admin");
  if (id === actingId && changes.active === false) throw new TeamError("You cannot deactivate yourself");

  const update: Record<string, unknown> = {};
  if (changes.role) {
    checkRole(changes.role, actor);
    update.role = changes.role;
    if (changes.role !== "staff") update.permissions = [];
    else if (current.role !== "staff" && changes.permissions === undefined) update.permissions = STAFF_DEFAULT;
  }
  if (changes.permissions !== undefined) update.permissions = cleanPermissions(changes.permissions);
  if (typeof changes.active === "boolean") update.active = changes.active;
  if (typeof changes.fullName === "string") update.full_name = changes.fullName.trim().slice(0, 120);
  if (Object.keys(update).length) {
    const { error } = await db().from("profiles").update(update).eq("id", id);
    if (error) throw new Error(error.message);
  }
  if (changes.password) {
    if (changes.password.length < 8) throw new TeamError("Password must be at least 8 characters");
    const { data: u } = await db().auth.admin.getUserById(id);
    const { error } = await db().auth.admin.updateUserById(id, {
      password: changes.password,
      user_metadata: { ...(u.user?.user_metadata ?? {}), password_set: true },
    });
    if (error) throw new TeamError(error.message);
  }
  if (typeof changes.active === "boolean") {
    // Block (or unblock) the login itself, not just dashboard access.
    const { error } = await db().auth.admin.updateUserById(id, { ban_duration: changes.active ? "none" : "876000h" });
    if (error) throw new TeamError(error.message);
  }
}

export async function removeMember(id: string, actor: Actor) {
  if (id === actor.id) throw new TeamError("You cannot remove yourself");
  const { data: current } = await db().from("profiles").select("role, active").eq("id", id).single();
  if (current?.role === "super_admin" && actor.role !== "super_admin")
    throw new TeamError("Only the super admin can remove the super admin.");
  if (current && isAdminLike(current.role) && current.active && (await activeAdmins()) <= 1)
    throw new TeamError("Keep at least one active admin");
  const { error } = await db().auth.admin.deleteUser(id);
  if (error) throw new TeamError(error.message);
}
