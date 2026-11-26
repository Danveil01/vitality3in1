import { NextResponse } from "next/server";
import { requireStaff } from "@/lib/auth";
import { createWebsiteOrder, deleteOrder, listOrders, OrderError, setOrderStatus } from "@/lib/services/orders";
import type { OrderStatus } from "@/lib/types";

/** Public: the order form on the website. */
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  if (!body) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  if (typeof body.website === "string" && body.website) return NextResponse.json({ id: "OK" }); // spam trap
  try {
    const { ref } = await createWebsiteOrder(body);
    return NextResponse.json({ id: ref });
  } catch (e) {
    const status = e instanceof OrderError ? 400 : 500;
    return NextResponse.json({ error: status === 400 ? (e as Error).message : "Could not save your order. Please call us." }, { status });
  }
}

export async function GET() {
  const auth = await requireStaff("handleOrders");
  if (auth instanceof Response) return auth;
  return NextResponse.json(await listOrders());
}

export async function PATCH(req: Request) {
  const auth = await requireStaff("handleOrders");
  if (auth instanceof Response) return auth;
  const { id, status, remove } = await req.json();
  try {
    if (remove) await deleteOrder(String(id));
    else await setOrderStatus(String(id), status as OrderStatus, auth.id);
    return NextResponse.json(await listOrders());
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
