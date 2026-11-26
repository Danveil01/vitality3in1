import { NextResponse } from "next/server";
import { requireStaff } from "@/lib/auth";
import { addMember, listTeam, removeMember, TeamError, updateMember } from "@/lib/services/team";

const fail = (e: unknown) =>
  NextResponse.json({ error: (e as Error).message }, { status: e instanceof TeamError ? 400 : 500 });

export async function GET() {
  const auth = await requireStaff("manageTeam");
  if (auth instanceof Response) return auth;
  return NextResponse.json(await listTeam());
}

export async function POST(req: Request) {
  const auth = await requireStaff("manageTeam");
  if (auth instanceof Response) return auth;
  try {
    const b = await req.json();
    await addMember({ email: String(b.email ?? ""), fullName: String(b.fullName ?? ""), role: b.role, password: String(b.password ?? "") });
    return NextResponse.json(await listTeam());
  } catch (e) {
    return fail(e);
  }
}

export async function PATCH(req: Request) {
  const auth = await requireStaff("manageTeam");
  if (auth instanceof Response) return auth;
  try {
    const { id, ...changes } = await req.json();
    await updateMember(String(id), changes, auth.id);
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
    await removeMember(String(id), auth.id);
    return NextResponse.json(await listTeam());
  } catch (e) {
    return fail(e);
  }
}
