import { NextResponse } from "next/server";
import { requireStaff } from "@/lib/auth";
import { createMessage, deleteMessage, listMessages, setMessageRead } from "@/lib/services/inbox";

/** Public: the contact form. */
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  if (!body) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  if (typeof body.website === "string" && body.website) return NextResponse.json({ ok: true });
  try {
    const result = await createMessage(body);
    return NextResponse.json(result, { status: "error" in result ? 400 : 200 });
  } catch {
    return NextResponse.json({ error: "Could not send your message. Please call us." }, { status: 500 });
  }
}

export async function GET() {
  const auth = await requireStaff("handleMessages");
  if (auth instanceof Response) return auth;
  return NextResponse.json(await listMessages());
}

export async function PATCH(req: Request) {
  const auth = await requireStaff("handleMessages");
  if (auth instanceof Response) return auth;
  const { id, read, remove } = await req.json();
  if (remove) await deleteMessage(String(id));
  else await setMessageRead(String(id), !!read);
  return NextResponse.json(await listMessages());
}
