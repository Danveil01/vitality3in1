import "server-only";
import { db } from "@/lib/supabase/admin";
import { MgmtError } from "./common";

/**
 * Once the office has closed a day (cash and stock counted), nothing on that day can change,
 * otherwise the counted figures would no longer match. The admin can reopen a day if needed.
 */
export async function assertDayOpen(date: string) {
  const { data, error } = await db().from("daily_closes").select("close_date").eq("close_date", date).maybeSingle();
  if (error && !/does not exist|Could not find/i.test(error.message)) throw new Error(error.message);
  if (data) throw new MgmtError(`${date} has already been closed. Ask the admin to reopen the day to make changes.`, 409);
}
