import { tick } from "@/lib/pilot";
import { authorisedCron, db, json, scrub } from "@/lib/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// The clock. Supabase pg_cron calls this every minute; a GitHub Action every 5 minutes is the backup.
async function handle(req: Request) {
  if (!authorisedCron(req)) return json({ ok: false, message: "Not authorised." }, 401);
  try {
    const report = await tick(await db());
    return json({ ok: true, ...report });
  } catch (e) {
    console.error("tick failed", e);
    return json({ ok: false, message: scrub(e) }, 500);
  }
}
export const GET = handle;
export const POST = handle;
