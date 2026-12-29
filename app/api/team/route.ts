import { NextResponse } from "next/server";
import { requireStaff } from "@/lib/auth";
import { siteUrl } from "@/lib/site-url";
import {
  addMember,
  inviteMember,
  listTeam,
  removeMember,
  resendInvite,
  TeamError,
  updateMember,
} from "@/lib/services/team";

const fail = (e: unknown) =>
  NextResponse.json({ error: (e as Error).message }, { status: e instanceof TeamError ? 400 : 500 });

export async function GET() {
  const auth = await requireStaff("manageTeam");
  if (auth instanceof Response) return auth;
  return NextResponse.json(await listTeam());
}

/** Add a member: by email invite (normal), or with a temporary password (fallback). */
export async function POST(req: Request) {
  const auth = await requireStaff("manageTeam");
  if (auth instanceof Response) return auth;
  try {
    const b = await req.json();
    const member = { email: String(b.email ?? ""), fullName: String(b.fullName ?? ""), role: b.role, permissions: b.permissions };
    if (b.password) await addMember({ ...member, password: String(b.password) }, auth);
    else await inviteMember(member, `${siteUrl(req)}/admin/set-password`, auth);
    return NextResponse.json(await listTeam());
  } catch (e) {
    return fail(e);
  }
}

export async function PATCH(req: Request) {
  const auth = await requireStaff("manageTeam");
  if (auth instanceof Response) return auth;
  try {
    const { id, resend, ...changes } = await req.json();
    if (resend) await resendInvite(String(id), `${siteUrl(req)}/admin/set-password`);
    else await updateMember(String(id), changes, auth);
    return NextResponse.json(await listTeam());
  } catch (e) {
    return fail(e);
  }
}

export async function DELETE(req: Request) {
  const auth = await requireStaff("manageTeam");
  if (auth instanceof Response) return auth;
  try {
    const { id } = await req.json();
    await removeMember(String(id), auth);
    return NextResponse.json(await listTeam());
  } catch (e) {
    return fail(e);
  }
}
