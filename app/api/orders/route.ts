import { after, NextResponse } from "next/server";
import { requireStaff } from "@/lib/auth";
import {
  blockPhone,
  createWebsiteOrder,
  deleteOrder,
  listBlocked,
  listOrders,
  OrderError,
  setOrderStatus,
  unblockPhone,
} from "@/lib/services/orders";
import { alertNewOrder } from "@/lib/services/notify";
import type { OrderStatus } from "@/lib/types";

/** Public: the order form on the website. */
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  if (!body) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  if (typeof body.website === "string" && body.website) return NextResponse.json({ id: "OK" }); // spam trap
  try {
    const order = await createWebsiteOrder(body);
    // Alerts go out after the customer gets their answer, so they never slow the form down.
    if (!order.duplicate) {
      const notes = typeof body.notes === "string" ? body.notes.slice(0, 500) : "";
      after(() => alertNewOrder({ ...order, notes }));
    }
    return NextResponse.json({ id: order.ref, phone: order.phone });
  } catch (e) {
    const status = e instanceof OrderError ? 400 : 500;
    return NextResponse.json({ error: status === 400 ? (e as Error).message : "Could not save your order. Please call us." }, { status });
  }
}

const listAll = async () => {
  const [orders, blocked] = await Promise.all([listOrders(), listBlocked()]);
  return { orders, blocked };
};

export async function GET() {
  const auth = await requireStaff("handleOrders");
  if (auth instanceof Response) return auth;
  return NextResponse.json(await listAll());
}

export async function PATCH(req: Request) {
  const auth = await requireStaff("handleOrders");
  if (auth instanceof Response) return auth;
  const { id, status, remove, block, unblock, reason } = await req.json();
  try {
    if (remove) await deleteOrder(String(id));
    else if (block) await blockPhone(String(block), String(reason ?? ""), auth.id);
    else if (unblock) await unblockPhone(String(unblock));
    else await setOrderStatus(String(id), status as OrderStatus, auth.id);
    return NextResponse.json(await listAll());
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
