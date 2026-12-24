import { after, NextResponse } from "next/server";
import { requireStaff } from "@/lib/auth";
import { alertNewMessage } from "@/lib/services/notify";
import { createMessage, deleteMessage, listMessages, setMessageRead } from "@/lib/services/inbox";

/** Public: the contact form. */
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  if (!body) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  if (typeof body.website === "string" && body.website) return NextResponse.json({ ok: true });
  try {
    const result = await createMessage(body);
    if ("error" in result) return NextResponse.json({ error: result.error }, { status: 400 });
    const m = result.message;
    after(() => alertNewMessage(m));
    return NextResponse.json({ ok: true });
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
