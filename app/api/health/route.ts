import * as alp from "@/lib/alpaca";
import { aiConfigured, geminiModels } from "@/lib/ai";
import { imapLogin, mailConfigured } from "@/lib/mail";
import { db, json, scrub } from "@/lib/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** Each external check gets 8 s, so the endpoint always answers well inside its 30 s limit. */
const within = <T,>(p: Promise<T>, ms = 8000, what = "check") => Promise.race([p, new Promise<never>((_, rej) => setTimeout(() => rej(new Error(`${what} timed out after ${ms / 1000}s`)), ms))]);

// A 10-second check: database, clock, broker (paper), mailbox, AI. No secrets, no addresses.
export async function GET() {
  const out: Record<string, unknown> = { app: "Anchorline Pilot", time: new Date().toISOString(), commit: process.env.GIT_SHA ?? null, desk_email: process.env.DESK_ALIAS || process.env.DESK_EMAIL || null, reports_to: process.env.REPORT_TO ?? "squad_1@pg27.mesaschool.co" };
  let ok = true;
  try {
    const d = await db();
    out.database = "connected";
    const [kv] = await d.q(`select at, v from al_kv where k = 'last_tick'`);
    const age = kv ? Math.round((Date.now() - new Date(kv.at).getTime()) / 1000) : null;
    out.clock = { last_tick_seconds_ago: age, healthy: age !== null && age < 240 };
    if (!(out.clock as any).healthy) ok = false;
    const [q] = await d.q(`select count(*) filter (where status in ('queued','sending'))::int queued, count(*) filter (where status='failed')::int failed, count(*) filter (where status='sent')::int sent from al_outbox`);
    out.outbox = q;
  } catch (e) {
    ok = false;
    out.database = "error";
    out.database_error = scrub(e);
  }
  try {
    alp.assertPaperKey();
    const [a, c] = await within(Promise.all([alp.account(), alp.clock()]), 8000, "broker");
    out.broker = { status: "connected (PAPER)", endpoint: alp.ALPACA_TRADING, account: `${a.account_number.slice(0, 4)}…`, market_open: c.is_open, next_open: c.next_open };
  } catch (e) {
    ok = false;
    out.broker = { status: "error", error: scrub(e) };
  }
  if (mailConfigured()) {
    try {
      // The clock reads the mailbox every minute; a read in the last 5 minutes proves the login. Only otherwise log in now.
      const d = await db();
      const [r] = await d.q(`select at from al_kv where k = 'inbox_checked_at'`);
      const age = r ? (Date.now() - new Date(r.at).getTime()) / 1000 : Infinity;
      if (age > 300) await within(imapLogin(), 12000, "mailbox login");
      out.email = age <= 300 ? `connected (mailbox read ${Math.round(age)}s ago; IMAP + SMTP app password)` : "connected (IMAP + SMTP app password)";
    } catch (e) {
      ok = false;
      out.email = { status: "error", error: scrub(e) };
    }
  } else {
    ok = false;
    out.email = "not configured";
  }
  out.ai = aiConfigured() ? `Gemini (${geminiModels()[0]} first) with rules-only fallback` : "rules-only";
  return json({ ok, ...out }, ok ? 200 : 503);
}
