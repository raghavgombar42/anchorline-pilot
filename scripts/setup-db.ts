import postgres from "postgres";
import { SCHEMA } from "../lib/db";

// One-time database setup on Supabase: tables, then the every-minute clock (pg_cron + pg_net)
// that calls /api/tick on the live app, plus housekeeping jobs.
// Run: npm run setup-db  (uses APP_URL and CRON_SECRET from .env.local)

async function main() {
  const appUrl = (process.argv[2] ?? process.env.APP_URL ?? "").replace(/\/+$/, "");
  const url = process.env.DATABASE_URL?.trim();
  const secret = process.env.CRON_SECRET?.trim();
  if (!url) throw new Error("DATABASE_URL is empty");
  const sql = postgres(url, { max: 1, prepare: false, onnotice: () => {} });
  await sql.unsafe(SCHEMA);
  console.log("✅ tables ready");
  if (!appUrl || !secret) {
    console.log("ℹ No APP_URL or CRON_SECRET: clock not scheduled.");
    await sql.end();
    return;
  }
  await sql.unsafe(`create extension if not exists pg_cron`);
  await sql.unsafe(`create extension if not exists pg_net`);
  await sql.unsafe(`select cron.unschedule(jobid) from cron.job where jobname like 'anchorline-%'`);
  const cmd = `select net.http_post(url := '${appUrl}/api/tick', headers := jsonb_build_object('Authorization', 'Bearer ${secret.replace(/'/g, "")}', 'Content-Type', 'application/json'), body := '{}'::jsonb, timeout_milliseconds := 58000)`;
  await sql.unsafe(`select cron.schedule('anchorline-tick', '* * * * *', $cron$${cmd}$cron$)`);
  await sql.unsafe(
    `select cron.schedule('anchorline-idle-reaper', '*/5 * * * *', $cron$select pg_terminate_backend(pid) from pg_stat_activity where state = 'idle' and usename <> 'supabase_admin' and state_change < now() - interval '5 minutes' and pid <> pg_backend_pid()$cron$)`,
  );
  const jobs = await sql`select jobname, schedule, active from cron.job where jobname like 'anchorline-%'`;
  console.log("✅ clock scheduled:", jobs.map((j) => `${j.jobname} (${j.schedule})`).join(", "));
  await sql.end();
}
main().catch((e) => {
  console.error("❌", (e as Error).message.replace(/postgres(ql)?:\/\/\S+/g, "<url>"));
  process.exit(1);
});
