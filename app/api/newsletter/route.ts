import { NextResponse } from "next/server";
import { requireStaff } from "@/lib/auth";
import { listSubscribers, removeSubscriber, subscribe } from "@/lib/services/inbox";

/** Public: the newsletter box on the blog. */
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  try {
    const result = await subscribe(body?.email);
    return NextResponse.json(result, { status: "error" in result ? 400 : 200 });
  } catch {
    return NextResponse.json({ error: "Could not subscribe right now." }, { status: 500 });
  }
}

export async function GET() {
  const auth = await requireStaff("viewSubscribers");
  if (auth instanceof Response) return auth;
  return NextResponse.json(await listSubscribers());
}

export async function DELETE(req: Request) {
  const auth = await requireStaff("viewSubscribers");
  if (auth instanceof Response) return auth;
  const { email } = await req.json();
  await removeSubscriber(String(email));
  return NextResponse.json(await listSubscribers());
}
