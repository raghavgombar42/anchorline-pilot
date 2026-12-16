import postgres from "postgres";
import * as alp from "../lib/alpaca";
import { geminiJson } from "../lib/ai";
import { deskEmail, imapLogin, mailConfigured } from "../lib/mail";

// Checks every key in .env.local without printing any secret. Run: npm run check-keys
const ok = (m: string) => console.log(`✅ ${m}`);
const bad = (m: string) => console.log(`❌ ${m}`);

async function main() {
  try {
    alp.assertPaperKey();
    const a = await alp.account();
    const c = await alp.clock();
    ok(`Alpaca PAPER account ${a.account_number.slice(0, 4)}… · equity $${Number(a.equity).toLocaleString()} · cash $${Number(a.cash).toLocaleString()} · market ${c.is_open ? "OPEN" : "closed"} (next open ${c.next_open})`);
    const n = await alp.news(new Date(Date.now() - 6 * 3600_000).toISOString(), 5);
    ok(`Alpaca news: ${n.length} items in the last 6h`);
  } catch (e) {
    bad(`Alpaca: ${(e as Error).message}`);
  }
  if (mailConfigured()) {
    try {
      await imapLogin();
      ok(`Mailbox ${deskEmail()}${process.env.DESK_ALIAS ? ` (alias-only mode: ${process.env.DESK_ALIAS})` : ""} — IMAP login works (app password)`);
    } catch (e) {
      bad(`Mailbox IMAP: ${(e as Error).message}`);
    }
    try {
      const nodemailer = (await import("nodemailer")).default;
      const t = nodemailer.createTransport({ host: "smtp.gmail.com", port: 465, secure: true, auth: { user: deskEmail(), pass: String(process.env.DESK_APP_PASSWORD).replace(/\s+/g, "") } });
      await t.verify();
      ok("Mailbox SMTP login works");
    } catch (e) {
      bad(`Mailbox SMTP: ${(e as Error).message}`);
    }
  } else bad("DESK_EMAIL / DESK_APP_PASSWORD not set");
  if (process.env.DATABASE_URL) {
    try {
      const sql = postgres(process.env.DATABASE_URL, { max: 1, prepare: false, connect_timeout: 10 });
      const [r] = await sql`select version()`;
      ok(`Database: ${String(r.version).split(" ").slice(0, 2).join(" ")} · port ${new URL(process.env.DATABASE_URL).port}`);
      await sql.end();
    } catch (e) {
      bad(`Database: ${(e as Error).message.replace(/postgres(ql)?:\/\/\S+/g, "<url>")}`);
    }
  } else bad("DATABASE_URL not set");
  const g = await geminiJson(null, "check", 'Return JSON {"ok":true}', "ping", 50);
  if (g.ok) ok(`Gemini: ${g.model}`);
  else bad(`Gemini: ${g.error}`);
}
main();
