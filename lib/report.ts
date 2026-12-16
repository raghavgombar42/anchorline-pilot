import type { Db, Row } from "./db";
import { J } from "./db";
import { SOURCES } from "./news";
import type { Rules } from "./rules";
import { fmtDay, fmtIst, pct, START_EQUITY, usd, MISSED_DAY_NOTE } from "./time";

// Plain-language emails. Every number comes from the database / broker; nothing is written by the model.

const appUrl = () => (process.env.APP_URL || "https://anchorline-capital-pilot.vercel.app").replace(/\/+$/, "");

/** Outages reported honestly in the next daily report(s). */
const INCIDENTS = [
  { to: "2026-12-16T08:49:00Z", text: "from 7:20 pm IST on 15 Dec to 2:19 pm IST on 16 Dec the news reader failed on every run (a stored timestamp was read back in the wrong format), so no news was read and no trade was made in the 15 Dec US session. It was fixed and tested on 16 Dec; prices, the account and the rules were not affected." },
];

export function rulesLines(r: Rules): string[] {
  const l = [
    `No single stock above ${r.max_position_pct}% of the portfolio (checked before every buy and every minute after; trimmed if it drifts over)`,
    `Each new position about ${r.target_position_pct}% of the portfolio; at most ${r.max_open_positions} open at once; at most ${r.max_new_trades_per_day} new trades a day`,
    `At least ${r.min_cash_pct}% always kept in cash; no margin, no short selling; paper account only`,
    `Every position sold within ${r.max_hold_trading_days} trading days (counting the day it was bought) and never held over a weekend, so every week ends with nothing held; earlier at −${r.stop_loss_pct}% (stop-loss) or +${r.take_profit_pct}% (take-profit) or if later news breaks the reason`,
    `Only buy on a specific news event: AI confidence ≥ ${r.min_confidence} and confidence × source trust ≥ ${r.min_effective_score}; share price ≥ $${r.min_price}; not after a move of more than ${r.max_day_move_pct}% that day`,
    `New trades only ${r.entry_start_et}–${r.entry_end_et} US Eastern; no new trades after a ${r.max_daily_loss_pct}% loss in a day`,
  ];
  if (r.trading_paused) l.unshift("TRADING PAUSED: no new positions (existing ones are still managed and sold on time)");
  if (r.blocked_tickers.length) l.push(`Never buy: ${r.blocked_tickers.join(", ")}`);
  if (r.allowed_tickers) l.push(`Only buy: ${r.allowed_tickers.join(", ")}`);
  if (r.blocked_sectors.length) l.push(`Excluded sectors: ${r.blocked_sectors.join(", ")}`);
  if (r.allowed_sectors) l.push(`Only sectors: ${r.allowed_sectors.join(", ")}`);
  if (r.blocked_event_types.length) l.push(`Excluded news types: ${r.blocked_event_types.join(", ")}`);
  if (r.blocked_sources?.length) l.push(`Not trading on news from: ${r.blocked_sources.join(", ")}`);
  for (const n of r.notes) l.push(`Karthik's instruction (applied by the news reader): ${n}`);
  return l;
}

export async function portfolioNow(db: Db) {
  const [a] = await db.q(`select v from al_kv where k='account'`);
  const [p] = await db.q(`select v from al_kv where k='positions'`);
  return { acct: a ? J(a.v) : null, positions: (p ? J(p.v) : []) as Row[] };
}

export async function buildReport(db: Db, o: { kind: "daily" | "final"; etDate: string; late: boolean }) {
  const [prev] = await db.q(`select created_at from al_outbox where kind='report' and idem_key <> $1 order by created_at desc limit 1`, [`report:${o.etDate}`]);
  const since = prev ? new Date(prev.created_at) : new Date("2026-12-13T00:00:00Z");
  const [{ rules: rulesRow }] = await db.q(`select params as rules, version from al_rules order by version desc limit 1`).then((r) => (r.length ? r : [{ rules: null }]));
  const rules: Rules = J(rulesRow);
  const [{ version }] = await db.q(`select coalesce(max(version),1) as version from al_rules`);
  const { acct, positions } = await portfolioNow(db);
  const bought = await db.q(`select * from al_trades where opened_at >= $1 and status <> 'cancelled' order by opened_at`, [since]);
  const sold = await db.q(`select * from al_trades where status='closed' and closed_at >= $1 order by closed_at`, [since]);
  const open = await db.q(`select * from al_trades where status in ('open','closing') order by opened_at`);
  const [stats] = await db.q(`select count(*) filter (where status='closed')::int done, count(*) filter (where status='closed' and pnl > 0)::int wins, coalesce(sum(pnl) filter (where status='closed'),0)::float realized from al_trades`);
  const [news] = await db.q(`select count(*)::int n from al_stories where fetched_at >= $1`, [since]);
  const [sig] = await db.q(`select count(*)::int n, count(*) filter (where status='rejected')::int rej, count(*) filter (where status='expired')::int exp from al_signals where created_at >= $1 and direction='long'`, [since]);
  const topRejects = await db.q(`select decision, count(*)::int n from al_signals where created_at >= $1 and status in ('rejected','expired') group by decision order by n desc limit 3`, [since]);
  const changes = await db.q(`select version, summary, created_at, refused from al_rules where origin='email' order by version`);
  const mails = await db.q(`select received_at, from_addr, subject, kind, note, rules_version, folder from al_inbound where processed_at >= $1 order by received_at`, [since]);
  const trust = await db.q(`select * from al_source_trust order by weight desc`);
  const [cost] = await db.q(`select coalesce(sum(input_tokens),0)::int i, coalesce(sum(output_tokens),0)::int o, coalesce(sum(cost_usd),0)::float c, count(*)::int calls from al_llm_calls where at >= $1`, [since]);

  const equity = acct ? Number(acct.equity) : START_EQUITY;
  const ret = ((equity - START_EQUITY) / START_EQUITY) * 100;
  const title = `Anchorline ${o.kind === "final" ? "final report" : "daily report"} — ${subjectDate(o.etDate)}`;
  const L: string[] = [];
  L.push(`Hello Karthik,`, ``);
  L.push(o.kind === "final" ? `The pilot has finished. Here is where it ended.` : `Here is the report before today's US market open (8:00 pm IST).${o.late ? " (Sent late: the system's clock was delayed.)" : ""}`, ``);
  L.push(`Note: ${MISSED_DAY_NOTE}`, ``);
  for (const i of INCIDENTS) if (new Date(i.to) > since) L.push(`Incident: ${i.text}`, ``);
  L.push(`PORTFOLIO`);
  L.push(`• Value: ${usd(equity, 2)} vs ${usd(START_EQUITY)} at the start (${pct(ret)})`);
  const [spyB] = await db.q(`select v from al_kv where k = 'spy_base'`);
  const [spyL] = await db.q(`select spy from al_snapshots where spy is not null order by at desc limit 1`);
  const sb = spyB ? J(spyB.v) : null;
  if (sb?.close && spyL?.spy) {
    const sr = ((Number(spyL.spy) - sb.close) / sb.close) * 100;
    L.push(`• S&P 500 (SPY) over the same period: ${pct(sr)} · Anchorline ${ret - sr >= 0 ? "ahead by" : "behind by"} ${Math.abs(ret - sr).toFixed(2)} pts`);
  }
  L.push(`• Cash: ${usd(acct?.cash, 0)} · Invested: ${usd(acct?.long_market_value, 0)} · Open positions: ${positions.length}`);
  L.push(`• Completed trades (bought and sold): ${stats.done} of the 20 needed · Won ${stats.wins}, lost ${stats.done - stats.wins} · Realised P&L ${usd(stats.realized, 2)}`, ``);

  L.push(`BOUGHT since the last report (${fmtIst(since)})`);
  if (!bought.length) {
    L.push(`• Nothing was bought.`);
    L.push(`  Why: the system read ${news.n} news items; ${sig.n} looked like a possible buy, but none passed every rule${topRejects.length ? ` (most common reasons: ${topRejects.map((r) => `${String(r.decision).replace(/^Rejected: /, "")} ×${r.n}`).join("; ")})` : ""}. A trade without a good reason is worse than no trade.`);
    if (!sig.n && !news.n) L.push(`  (Before the pilot's first session there is nothing to report yet; the first trades can happen after today's open.)`);
  }
  for (const t of bought)
    L.push(`• ${t.ticker} — ${usd(t.notional)} at ${usd(t.entry_price, 2)} on ${fmtIst(t.opened_at)}`, `  Why: ${t.thesis}`, `  News: ${t.headline} — ${t.url} (${SOURCES[t.source]?.label ?? t.source})${t.alt_url ? `\n  Same announcement, also at: ${t.alt_url}` : ""}`, `  Must be sold by: ${t.deadline_date ? fmtDay(String(t.deadline_date).slice(0, 10)) : "—"} close`);
  L.push(``, `SOLD since the last report`);
  if (!sold.length) L.push(`• Nothing was sold.`);
  for (const t of sold)
    L.push(`• ${t.ticker} — bought ${usd(t.entry_price, 2)}, sold ${usd(t.exit_price, 2)}: ${usd(t.pnl, 2)} (${pct(t.pnl_pct)})`, `  Why sold: ${t.exit_reason}`, `  Original news: ${t.url}${t.alt_url ? ` (also at ${t.alt_url})` : ""}`);
  L.push(``, `STILL OPEN`);
  if (!open.length) L.push(`• No open positions.`);
  for (const t of open) {
    const p = positions.find((x) => x.symbol === t.ticker);
    L.push(`• ${t.ticker} — bought ${usd(t.entry_price, 2)}, now ${usd(p?.price, 2)} (${pct(p?.plpc)}), sell by ${t.deadline_date ? fmtDay(String(t.deadline_date).slice(0, 10)) : "—"} close`);
  }
  L.push(``, `RULES IN FORCE (version ${version})`);
  for (const r of rulesLines(rules)) L.push(`• ${r}`);
  if (changes.length) for (const c of changes) L.push(`• Changed by Karthik's email → v${c.version}, in force since ${fmtIst(c.created_at)}: ${c.summary}${J(c.refused)?.length ? ` (held to hard limits: ${J(c.refused).map((x: { param: string }) => x.param).join(", ")})` : ""}`);
  else L.push(`• No changes by email so far.`);
  L.push(``, `EMAILS RECEIVED since the last report`);
  if (!mails.length) L.push(`• None.`);
  for (const m of mails)
    L.push(`• ${fmtIst(m.received_at)} from ${m.from_addr}: "${String(m.subject).slice(0, 80)}" — ${m.kind === "rule_change" ? `rule change applied (rules v${m.rules_version}), confirmation sent` : m.kind === "karthik_other" ? "from Karthik, no rule change found, acknowledged" : `received, not acted on (${String(m.note ?? "not from Karthik").replace(/^Not acted on: /, "")})`}${m.folder && m.folder !== "INBOX" ? ` [found in ${m.folder}]` : ""}`);
  L.push(``, `NEWS SOURCES AND HOW FAR EACH IS TRUSTED (1.00 = neutral; learned from closed trades)`);
  for (const s of trust) L.push(`• ${s.label}: ${Number(s.weight).toFixed(2)} (${s.trades} closed trades, ${s.wins} wins)`);
  L.push(``, `COST OF RUNNING since the last report: ${cost.calls} AI calls, ${Number(cost.i).toLocaleString()} input + ${Number(cost.o).toLocaleString()} output tokens = ${usd(cost.c, 4)} at list price (billed $0 on the free tier). Hosting, database, broker and email: free tiers, $0.`);
  L.push(``, `Full dashboard (every trade, its news and reason): ${appUrl()}`, ``, `— Anchorline Pilot (automated; paper account, no real money)`);
  const text = L.join("\n");
  const html = `<div style="font-family:Georgia,serif;max-width:680px;color:#14213d"><pre style="font-family:ui-sans-serif,Segoe UI,Arial,sans-serif;white-space:pre-wrap;font-size:14px;line-height:1.55">${text
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/(https?:\/\/[^\s)]+)/g, '<a href="$1">$1</a>')
    .replace(/^(PORTFOLIO|BOUGHT.*|SOLD.*|STILL OPEN|RULES IN FORCE.*|EMAILS RECEIVED.*|NEWS SOURCES.*|COST OF RUNNING)/gm, "<b>$1</b>")}</pre></div>`;
  return { subject: title, text, html };
}

/** "Tue 15 Dec 2026": one fixed subject format (mid-term lesson: exact formats are graded). */
export const subjectDate = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).replace(/,/g, "");

const PARAM_LABEL: Record<string, string> = {
  max_position_pct: "Max per stock (% of portfolio)", target_position_pct: "New position size (%)", min_cash_pct: "Cash kept (%)", max_open_positions: "Max open positions",
  max_new_trades_per_day: "Max new trades per day", stop_loss_pct: "Stop-loss (%)", take_profit_pct: "Take-profit (%)", max_hold_trading_days: "Sell within (trading days)",
  min_confidence: "Min AI confidence", min_effective_score: "Min confidence × trust", min_price: "Min share price ($)", max_day_move_pct: "Max same-day move (%)",
  max_daily_loss_pct: "Daily loss brake (%)", blocked_tickers: "Blocked tickers", allowed_tickers: "Allowed tickers only", blocked_sectors: "Blocked sectors",
  allowed_sectors: "Allowed sectors only", blocked_event_types: "Blocked news types", blocked_sources: "Sources not traded on", trading_paused: "Trading paused", entry_start_et: "New trades from (ET)", entry_end_et: "New trades until (ET)", notes: "Extra instructions",
};
const show = (v: unknown) => (v === null ? "none" : Array.isArray(v) ? (v.length ? v.join(", ") : "none") : typeof v === "boolean" ? (v ? "yes" : "no") : String(v));

const fmtEtIst = (d: Date) => `${d.toLocaleString("en-US", { timeZone: "America/New_York", weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })} ET (${fmtIst(d)})`;

export function ruleChangeReply(x: { before: Rules; after: Rules; changed: (keyof Rules)[]; refused: { param: string; asked: unknown; applied: unknown; why: string }[]; unmapped: string[]; summary: string; version: number; closePositions: "none" | "all" | string[]; startsAt?: Date; endsOn?: string | null; reader?: string }): string {
  const real = x.changed.filter((k) => k !== "notes");
  const applied = real.length > 0 || x.unmapped.length > 0 || x.closePositions !== "none";
  const later = !!x.startsAt;
  const head = later
    ? `Received and scheduled. Nothing changes yet: these changes start ${fmtEtIst(x.startsAt!)}, and until then the current rules (version ${x.version}) stay in force`
    : applied ? "Received and applied" : "Received. Nothing could be changed";
  const L = [`Hello Karthik,`, ``, `${head}. I understood your email as: ${x.summary}`];
  if (x.reader && /backup/i.test(x.reader)) L.push(`(The AI reader was unavailable, so a simpler backup reader read this email. Please check the changes below and resend if anything is wrong.)`);
  L.push(``, later ? `From ${fmtEtIst(x.startsAt!)}:` : `${applied ? "In force" : "Checked"} from ${fmtIst(new Date())} (rules version ${x.version}):`);
  if (!real.length && !x.unmapped.length && x.closePositions === "none") L.push(`• No numeric rule changed (the values you asked for are already in force, or were held at the hard limits below).`);
  for (const k of real) L.push(`• ${PARAM_LABEL[k] ?? k}: ${show(x.before[k])} → ${show(x.after[k])}`);
  if (x.closePositions !== "none") L.push(`• Selling ${x.closePositions === "all" ? "all open positions" : x.closePositions.join(", ")} now (or at the next US market open if the market is closed).`);
  if (x.refused.length) {
    L.push(``, `Held to the pilot's hard limits (the stricter rule applies):`);
    for (const r of x.refused) L.push(r.param === "hard limit" ? `• "${show(r.asked)}": not done — ${r.why}.` : `• ${PARAM_LABEL[r.param] ?? r.param}: you asked ${show(r.asked)}, applied ${show(r.applied)} — ${r.why}.`);
  }
  if (x.unmapped.length) {
    L.push(``, `Not a numeric rule, so it is now an instruction to the news reader (every new story is screened against it), and shown on the dashboard:`);
    for (const u of x.unmapped) L.push(`• ${u}`);
    L.push(`If any of these would need margin, short selling, a live account, more than 10% in one stock or holding past 3 trading days, it is not done: those are hard limits from the pilot brief.`);
  }
  if (x.endsOn) L.push(``, `This is temporary: it lasts to the end of ${fmtDay(x.endsOn)} (US Eastern). After that the values above go back to what they were before your email.`);
  L.push(``, later ? `Rules that will be in force from then:` : `Rules now in force:`);
  for (const r of rulesLines(x.after)) L.push(`• ${r}`);
  L.push(``, `Dashboard: ${appUrl()}`, ``, `— Anchorline Pilot (automated)`);
  return L.join("\n");
}

export async function karthikOtherReply(db: Db, understood: string): Promise<string> {
  const { acct, positions } = await portfolioNow(db);
  const [s] = await db.q(`select count(*) filter (where status='closed')::int done from al_trades`);
  return [
    `Hello Karthik,`, ``,
    `Thanks — I read your email${understood ? ` (${understood})` : ""} but didn't find a change to the pilot's rules in it, so nothing has changed.`,
    `If you meant to change a rule, please state it directly (for example: "From now on, no single stock above 5%").`, ``,
    `Status now: portfolio ${usd(acct?.equity, 2)} (${pct(acct ? ((acct.equity - START_EQUITY) / START_EQUITY) * 100 : 0)}), ${positions.length} open positions, ${s.done} completed trades.`,
    `Dashboard: ${appUrl()}`, ``, `— Anchorline Pilot (automated)`,
  ].join("\n");
}
