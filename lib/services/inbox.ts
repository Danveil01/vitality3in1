import "server-only";
import { db } from "@/lib/supabase/admin";
import { checkContact, normalizeGhanaPhone } from "@/lib/validate";
import type { Message, Subscriber } from "@/lib/types";

const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/* ---------------- contact messages ---------------- */

export async function createMessage(input: Record<string, unknown>) {
  const row = {
    name: str(input.name, 120),
    email: str(input.email, 160),
    phone: str(input.phone, 40),
    subject: str(input.subject, 160),
    message: str(input.message, 4000),
  };
  row.name = row.name.replace(/\s+/g, " ");
  const problem = Object.values(checkContact(row))[0];
  if (problem) return { error: problem };
  if (row.phone) row.phone = normalizeGhanaPhone(row.phone) ?? row.phone;
  const { error } = await db().from("messages").insert(row);
  if (error) throw new Error(error.message);
  return { ok: true as const, message: row };
}

export async function listMessages(): Promise<Message[]> {
  const { data, error } = await db().from("messages").select("*").order("created_at", { ascending: false }).limit(500);
  if (error) throw new Error(error.message);
  return data.map((m) => ({
    id: m.id,
    createdAt: m.created_at,
    read: m.read,
    name: m.name,
    email: m.email,
    phone: m.phone,
    subject: m.subject,
    message: m.message,
  }));
}

export async function setMessageRead(id: string, read: boolean) {
  const { error } = await db().from("messages").update({ read }).eq("id", id);
  if (error) throw new Error(error.message);
}

export async function deleteMessage(id: string) {
  const { error } = await db().from("messages").delete().eq("id", id);
  if (error) throw new Error(error.message);
}

/* ---------------- newsletter ---------------- */

export async function subscribe(emailInput: unknown) {
  const email = typeof emailInput === "string" ? emailInput.trim().toLowerCase().slice(0, 160) : "";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "Please enter a valid email." };
  const { error } = await db().from("subscribers").upsert({ email }, { onConflict: "email", ignoreDuplicates: true });
  if (error) throw new Error(error.message);
  return { ok: true };
}

export async function listSubscribers(): Promise<Subscriber[]> {
  const { data, error } = await db().from("subscribers").select("*").order("created_at", { ascending: false });
  if (error) throw new Error(error.message);
  return data.map((s) => ({ email: s.email, createdAt: s.created_at }));
}

export async function removeSubscriber(email: string) {
  const { error } = await db().from("subscribers").delete().eq("email", email);
  if (error) throw new Error(error.message);
}
