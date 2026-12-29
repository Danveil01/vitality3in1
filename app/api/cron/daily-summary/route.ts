import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { logError } from "@/lib/services/mgmt/common";
import { summaryIfDue } from "@/lib/services/mgmt/summary";

/**
 * Called by the scheduler (GitHub Actions, see .github/workflows/daily-summary.yml) every evening.
 * It sends the day's summary once, after the time set in Business settings.
 * Protected by CRON_SECRET (Railway > Variables), sent as "Authorization: Bearer <secret>".
 */
export const dynamic = "force-dynamic";

function allowed(req: Request) {
  const secret = process.env.CRON_SECRET?.trim() ?? "";
  if (secret.length < 16) return false;
  const given = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const a = Buffer.from(given);
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}

async function handle(req: Request) {
  if (!allowed(req)) return NextResponse.json({ error: "Not allowed" }, { status: 401 });
  try {
    return NextResponse.json(await summaryIfDue());
  } catch (e) {
    await logError("cron daily-summary", e);
    return NextResponse.json({ error: "Summary failed. See the error log." }, { status: 500 });
  }
}
export const GET = handle;
export const POST = handle;
