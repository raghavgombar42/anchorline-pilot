import { PGlite } from "@electric-sql/pglite";
import { SCHEMA } from "../lib/db";
import { DEFAULT_RULES, mergeRules, updateTrust, NEW_TRUST, type Trust } from "../lib/rules";
import { FAMILIES } from "../lib/families";
import { SOURCES } from "../lib/news";

// LOCAL DESIGN REVIEW ONLY. Fills an embedded database with made-up trades so the dashboard can be
// reviewed with data on screen. Never run against Supabase; the app shows a "DEMO DATA" banner when DEMO=1.
// Run: npx tsx scripts/seed-demo.ts <dir>   then   DEMO=1 PGLITE_DIR=<dir> npx next dev

const dir = process.argv[2];
if (!dir) throw new Error("usage: seed-demo.ts <pglite dir>");
const db = new PGlite(dir);
await db.exec(SCHEMA);
for (const t of ["al_events", "al_trades", "al_signals", "al_stories", "al_rules", "al_trust_history", "al_llm_calls", "al_snapshots", "al_inbound", "al_outbox", "al_kv"]) await db.exec(`delete from ${t}`);
await db.exec(`delete from al_source_trust; delete from al_families;`);
for (const f of FAMILIES) await db.query(`insert into al_families (id,name,contact,share_pct) values ($1,$2,$3,$4)`, [f.id, f.name, f.contact, f.share_pct]);

let seed = 7;
const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
const days = ["2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18"];
const IDEAS: [string, string, string, string, string][] = [
  ["NVTS", "benzinga", "guidance_raise", "technology", "Navitas raises Q4 revenue guidance above consensus on data-centre GaN demand"],
  ["DLTR", "benzinga", "earnings_beat", "consumer_staples", "Dollar Tree beats Q3 EPS estimates, lifts full-year outlook"],
  ["MRNA", "globenewswire", "regulatory_approval", "healthcare", "Moderna receives FDA approval for updated RSV vaccine in adults 50–59"],
  ["KBR", "prnewswire", "contract_win", "industrials", "KBR wins $1.2B multi-year US Army logistics contract"],
  ["ORCL", "benzinga", "earnings_beat", "technology", "Oracle tops estimates as cloud infrastructure revenue grows 52%"],
  ["ACHR", "benzinga", "partnership", "industrials", "Archer Aviation signs launch partnership with United for NYC air taxi routes"],
  ["CRWD", "benzinga", "analyst_upgrade", "technology", "CrowdStrike upgraded to Buy at a top-5 broker, citing record net new ARR"],
  ["GIS", "benzinga", "earnings_miss", "consumer_staples", "General Mills reaffirms outlook; volumes ahead of plan"],
  ["SMCI", "benzinga", "guidance_raise", "technology", "Super Micro raises FY revenue range after new hyperscaler order"],
  ["VKTX", "globenewswire", "regulatory_approval", "healthcare", "Viking Therapeutics gets FDA clearance to start Phase 3 obesity trial"],
  ["FDX", "benzinga", "earnings_beat", "industrials", "FedEx beats on margins as DRIVE cost cuts land early"],
  ["LULU", "benzinga", "buyback", "consumer_discretionary", "Lululemon authorises additional $1B share buyback"],
  ["HPE", "prnewswire", "acquirer", "technology", "HPE closes networking acquisition, raises synergy target"],
  ["RIVN", "benzinga", "partnership", "consumer_discretionary", "Rivian expands software JV with Volkswagen by $1B"],
  ["MU", "benzinga", "earnings_beat", "technology", "Micron beats on record HBM sales, guides above street"],
  ["AVAV", "globenewswire", "contract_win", "industrials", "AeroVironment awarded $990M Switchblade production order"],
  ["PLUG", "benzinga", "guidance_raise", "industrials", "Plug Power raises 2027 margin target after DOE loan drawdown"],
  ["ADBE", "benzinga", "earnings_beat", "technology", "Adobe beats Q4 estimates; AI-driven ARR ahead of plan"],
  ["CCL", "benzinga", "earnings_beat", "consumer_discretionary", "Carnival reports record bookings, beats on EPS"],
  ["NKE", "benzinga", "guidance_cut", "consumer_discretionary", "Nike shares jump as China sales stabilise ahead of results"],
  ["WBA", "prnewswire", "acquisition_target", "healthcare", "Walgreens agrees to be acquired at a 21% premium"],
  ["DOCU", "benzinga", "earnings_beat", "technology", "DocuSign beats estimates, raises billings outlook"],
];
let equity = 100_000;
const trust: Record<string, Trust> = Object.fromEntries(Object.keys(SOURCES).map((k) => [k, { ...NEW_TRUST }]));
for (const [k, s] of Object.entries(SOURCES)) await db.query(`insert into al_source_trust (source,label) values ($1,$2)`, [k, s.label]);
await db.query(`insert into al_rules (params, origin, summary, created_at) values ($1,'default','Pilot rules from the brief, with conservative sizing','2026-12-15T13:30:00Z')`, [JSON.stringify(DEFAULT_RULES)]);
const { next, refused } = mergeRules(DEFAULT_RULES, { max_position_pct: 7, max_hold_trading_days: 5, blocked_sectors: ["energy"] });
next.notes = ["Avoid companies with pending litigation over accounting (Karthik, 2026-12-16)"];
await db.query(`insert into al_rules (params, origin, summary, refused, email_id, created_at) values ($1,'email',$2,$3,'<k1@demo>','2026-12-16T16:42:00Z')`, [
  JSON.stringify(next), "Cap each stock at 7%, hold up to 5 days, no energy stocks, avoid firms with accounting litigation", JSON.stringify(refused),
]);
await db.query(`insert into al_inbound (message_id, received_at, from_addr, subject, kind, rules_version, folder, parsed) values ('<k1@demo>','2026-12-16T16:41:20Z','squad_1@pg27.mesaschool.co','Change to pilot conditions','rule_change',2,'[Gmail]/Spam',$1)`, [JSON.stringify({ summary: "Cap each stock at 7%, hold up to 5 days, no energy stocks" })]);
await db.query(`insert into al_inbound (message_id, received_at, from_addr, subject, kind, note, folder) values ('<x1@demo>','2026-12-16T09:12:00Z','offers@brokerdeals.example','Unlock margin trading today!','ignored','Not acted on: sender offers@brokerdeals.example is not Karthik''s address. Treated as information only.','INBOX')`);
const ids: string[] = [];
let i = 0;
for (const [d, day] of days.entries()) {
  const n = d === 2 ? 3 : 6;
  for (let k = 0; k < n && i < IDEAS.length; k++, i++) {
    const [ticker, source, ev, sector, headline] = IDEAS[i];
    const openAt = new Date(`${day}T${15 + Math.floor(k / 2)}:${String(10 + ((k * 17) % 45)).padStart(2, "0")}:00Z`);
    const price = 20 + rnd() * 180;
    const notional = 5000;
    const conf = 0.66 + rnd() * 0.24;
    const w = trust[source].weight;
    const dl = days[Math.min(days.length - 1, d + 2)];
    const r = (rnd() - 0.42) * 8;
    const closed = d < 3 || k < 4;
    const exitReason = r <= -3 ? `Stop-loss: ${r.toFixed(2)}% vs −3%` : r >= 5 ? `Take-profit: +${r.toFixed(2)}% vs +5%` : `3-trading-day limit: last allowed day ${dl}, sold before the close`;
    const pnlPct = Math.max(-3.2, Math.min(5.3, r));
    const qty = notional / price;
    const sid = `${source}:demo${i}`;
    await db.query(`insert into al_stories (id, source, headline, summary, url, symbols, published_at, status) values ($1,$2,$3,$4,$5,$6,$7,'read')`, [
      sid, source, headline, "Demo story for design review.", `https://example.com/news/${ticker.toLowerCase()}`, JSON.stringify([ticker]), new Date(openAt.getTime() - 25 * 60_000),
    ]);
    const thesis = `${headline.split(",")[0]} — a concrete, company-specific beat that should re-rate the stock over 1–3 sessions.`;
    const checks = ["Pilot running", "Market open", "Entry window", "Long only", "Model confidence", "Confidence × source trust", "Ticker allowed", "Sector allowed", "Event type allowed", "One trade per stock", "Tradable asset", "No penny stocks", "Not chasing", "Open positions cap", "Daily trade pacing", "Daily loss brake", "10% cap after the buy", "Cash floor kept", "Order size"].map((rule) => ({ rule, pass: true, detail: rule === "Confidence × source trust" ? `${conf.toFixed(2)} × ${w.toFixed(2)} = ${(conf * w).toFixed(2)} vs minimum 0.6` : "ok" }));
    const [{ id: sigId }] = (await db.query<{ id: string }>(`insert into al_signals (story_id,ticker,event_type,direction,confidence,thesis,sector,model,source,expires_at,status,decision,checks) values ($1,$2,$3,'long',$4,$5,$6,'gemini-3.5-flash-lite',$7,$8,'entered','Bought',$9) returning id`, [sid, ticker, ev, conf, thesis, sector, source, openAt, JSON.stringify(checks)])).rows;
    const res = await db.query<{ id: string }>(
      `insert into al_trades (signal_id, story_id, ticker, source, headline, url, news_at, event_type, thesis, reason, confidence, trust_at_entry, effective_score, rules_version, checks, status, entry_client_id, entry_order_id, notional, qty, entry_price, opened_at, trade_date, deadline_date, exit_reason, exit_price, closed_at, pnl, pnl_pct, learned)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,'demo',$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$29) returning id`,
      [sigId, sid, ticker, source, headline, `https://example.com/news/${ticker.toLowerCase()}`, new Date(openAt.getTime() - 25 * 60_000), ev, thesis,
        `${thesis} — News: "${headline}". AI confidence ${conf.toFixed(2)} × source trust ${w.toFixed(2)}; all 19 rule checks passed; sized at $5000 (5.0% of portfolio).`,
        conf, w, conf * w, d >= 2 ? 2 : 1, JSON.stringify(checks), closed ? "closed" : "open", `al-e-demo${i}`, notional, qty, price, openAt, day, dl,
        closed ? exitReason : null, closed ? price * (1 + pnlPct / 100) : null, closed ? new Date(openAt.getTime() + (d < 3 ? 26 : 4) * 3600_000) : null,
        closed ? (qty * price * pnlPct) / 100 : null, closed ? pnlPct : null, closed],
    );
    ids.push(res.rows[0].id);
    if (closed) {
      const before = trust[source].weight;
      trust[source] = updateTrust(trust[source], pnlPct);
      equity += (notional * pnlPct) / 100;
      await db.query(`insert into al_trust_history (source, trade_id, ticker, pnl_pct, win, weight_before, weight_after, at) values ($1,$2,$3,$4,$5,$6,$7,$8)`, [source, res.rows[0].id, ticker, pnlPct, pnlPct > 0, before, trust[source].weight, new Date(openAt.getTime() + 26 * 3600_000)]);
      await db.query(`insert into al_events (type, ticker, trade_id, message, at) values ('closed',$1,$2,$3,$4)`, [ticker, res.rows[0].id, `Sold ${ticker}: ${pnlPct.toFixed(2)}%. ${exitReason}`, new Date(openAt.getTime() + 26 * 3600_000)]);
    }
    await db.query(`insert into al_events (type, ticker, trade_id, message, at) values ('buy_sent',$1,$2,$3,$4)`, [ticker, res.rows[0].id, `Buying $5000 of ${ticker}: ${thesis.slice(0, 90)}`, openAt]);
  }
}
for (const [k, t] of Object.entries(trust))
  await db.query(`update al_source_trust set alpha=$2,beta=$3,ema_ret=$4,trades=$5,wins=$6,weight=$7 where source=$1`, [k, t.alpha, t.beta, t.ema_ret, t.trades, t.wins, t.weight]);
// Equity curve: every 5 min of market time, 4 sessions.
let e = 100_000;
for (const day of days)
  for (let m = 0; m <= 390; m += 5) {
    e += (rnd() - 0.47) * 60;
    await db.query(`insert into al_snapshots (at, equity, cash, long_value, open_positions) values ($1,$2,$3,$4,$5) on conflict do nothing`, [new Date(new Date(`${day}T14:30:00Z`).getTime() + m * 60_000), e, e * 0.45, e * 0.55, 8]);
  }
for (const day of ["2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18"])
  for (let c = 0; c < 140 + Math.floor(rnd() * 60); c++)
    await db.query(`insert into al_llm_calls (at, purpose, model, input_tokens, output_tokens, cost_usd, ok, ms) values ($1,'news_reading','gemini-3.5-flash-lite',$2,$3,$4,true,900)`, [new Date(`${day}T${10 + (c % 12)}:00:00Z`), 3800, 900, (3800 * 0.1 + 900 * 0.4) / 1e6]);
const open = (await db.query<any>(`select ticker, entry_price, qty from al_trades where status='open'`)).rows;
const positions = open.map((p: any) => ({ symbol: p.ticker, qty: Number(p.qty), avg: Number(p.entry_price), price: Number(p.entry_price) * 1.012, value: Number(p.qty) * Number(p.entry_price) * 1.012, pl: Number(p.qty) * Number(p.entry_price) * 0.012, plpc: 1.2, side: "long" }));
const lv = positions.reduce((s: number, p: any) => s + p.value, 0);
await db.query(`insert into al_kv (k, v) values ('account',$1),('positions',$2),('calendar',$3),('last_tick',$4),('news_sources',$5)`, [
  JSON.stringify({ equity: e, last_equity: e - 120, cash: e - lv, long_market_value: lv, account: "PA3X…", status: "ACTIVE" }),
  JSON.stringify(positions),
  JSON.stringify(["2026-12-11", "2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-21"]),
  JSON.stringify({ market: { open: true }, at: new Date().toISOString() }),
  JSON.stringify({ perSource: { benzinga: 48, globenewswire: 20, prnewswire: 20 }, errors: [] }),
]);
for (const [k, day] of days.slice(0, 3).entries())
  await db.query(`insert into al_outbox (kind, to_addr, subject, body, idem_key, status, sent_at, created_at) values ('report','squad_1@pg27.mesaschool.co',$1,'demo',$2,'sent',$3,$3)`, [`Anchorline daily report — ${["Tue 15", "Wed 16", "Thu 17"][k]} Dec 2026`, `report:${day}`, new Date(`${day}T13:50:00Z`)]);
await db.query(`insert into al_outbox (kind, to_addr, subject, body, idem_key, status, sent_at, created_at) values ('reply','squad_1@pg27.mesaschool.co','Re: Change to pilot conditions','demo','reply:<k1@demo>','sent','2026-12-16T16:42:30Z','2026-12-16T16:42:30Z')`);
await db.close();
console.log(`demo seeded: ${ids.length} trades, equity ${e.toFixed(2)}`);
