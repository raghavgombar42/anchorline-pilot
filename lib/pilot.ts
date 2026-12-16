import { createHash, randomUUID } from "node:crypto";
import * as alp from "./alpaca";
import { cashDealPrice, readRuleEmail, readStories, type Signal } from "./ai";
import type { Db, Row } from "./db";
import { J } from "./db";
import { fetchUnread, finishMail, isFromKarthik, mailConfigured, newPart, sendMail, deskAddress, deskEmail } from "./mail";
import { fetchAll, SOURCES, type Story } from "./news";
import { buildReport, ruleChangeReply, karthikOtherReply } from "./report";
import { DEFAULT_RULES, NEW_TRUST, decideEntry, decideExit, deadlineFor, mergeRules, trimAmount, updateTrust, type Rules, type Trust } from "./rules";
import { et, etAt, fmtIst, nextDate, LIVE_FROM, PILOT_END, PILOT_START } from "./time";
import { fallbackReadRuleEmail } from "./rule-fallback";
import { FAMILIES } from "./families";
import { checkLink } from "./links";
import { earningsClash, finnhubOn, fredOn, latestVix, nextEarnings, vixSizing } from "./context";

// The pilot: everything that touches the database, the broker and the mailbox, in one tick.
// pg_cron calls /api/tick every minute. A lease row stops two ticks overlapping; every order and
// every email has an idempotency key, so a retried tick never trades or sends twice.

const MIN = 60_000;
const sha = (s: string) => createHash("sha256").update(s).digest("hex");

export async function log(db: Db, type: string, message: string, detail: Record<string, unknown> = {}, ticker: string | null = null, tradeId: string | null = null) {
  await db.q(`insert into al_events (type, message, detail, ticker, trade_id) values ($1,$2,$3::text::jsonb,$4,$5)`, [type, message.slice(0, 1000), JSON.stringify(detail), ticker, tradeId]).catch(() => {});
}

export async function kvGet<T = any>(db: Db, k: string): Promise<{ v: T; at: Date } | null> {
  const [r] = await db.q(`select v, at from al_kv where k = $1`, [k]);
  if (!r) return null;
  return { v: J(r.v), at: new Date(r.at) };
}
export async function kvSet(db: Db, k: string, v: unknown) {
  await db.q(`insert into al_kv (k, v, at) values ($1, $2::text::jsonb, now()) on conflict (k) do update set v = excluded.v, at = excluded.at`, [k, JSON.stringify(v)]);
}

// ------------------------------------------------------------------ seed + rules

export async function seed(db: Db) {
  const [r] = await db.q(`select count(*)::int n from al_rules`);
  if (!Number(r.n)) await db.q(`insert into al_rules (params, origin, summary) values ($1::text::jsonb, 'default', 'Pilot rules from the brief, with conservative sizing')`, [JSON.stringify(DEFAULT_RULES)]);
  for (const f of FAMILIES)
    await db.q(`insert into al_families (id, name, contact, share_pct) values ($1,$2,$3,$4) on conflict (id) do nothing`, [f.id, f.name, f.contact, f.share_pct]);
  for (const [k, s] of Object.entries(SOURCES))
    await db.q(`insert into al_source_trust (source, label) values ($1,$2) on conflict (source) do nothing`, [k, s.label]);
}

export async function currentRules(db: Db): Promise<{ version: number; rules: Rules }> {
  const [r] = await db.q(`select version, params from al_rules order by version desc limit 1`);
  if (!r) return { version: 0, rules: DEFAULT_RULES };
  return { version: Number(r.version), rules: { ...DEFAULT_RULES, ...J(r.params) } };
}

async function trustMap(db: Db): Promise<Map<string, Trust & { label: string }>> {
  const rows = await db.q(`select * from al_source_trust`);
  return new Map(rows.map((r) => [r.source, { label: r.label, alpha: +r.alpha, beta: +r.beta, ema_ret: +r.ema_ret, trades: +r.trades, wins: +r.wins, weight: +r.weight }]));
}

// ------------------------------------------------------------------ market state

export type Market = { isOpen: boolean; etDate: string; etMin: number; minutesToClose: number; nextOpen: Date; tradingDays: string[]; isTradingDay: boolean; inPilot: boolean };

async function market(db: Db, now: Date): Promise<Market> {
  const c = await alp.clock();
  let cal = await kvGet<string[]>(db, "calendar");
  if (!cal || now.getTime() - cal.at.getTime() > 6 * 3600_000) {
    const days = (await alp.calendar("2026-12-01", "2027-01-15")).map((d) => d.date);
    await kvSet(db, "calendar", days);
    cal = { v: days, at: now };
  }
  const e = et(now);
  const isTradingDay = cal.v.includes(e.date);
  return {
    isOpen: c.is_open,
    etDate: e.date,
    etMin: e.minutes,
    minutesToClose: c.is_open ? Math.round((new Date(c.next_close).getTime() - now.getTime()) / MIN) : 0,
    nextOpen: new Date(c.next_open),
    tradingDays: cal.v,
    isTradingDay,
    inPilot: isTradingDay && e.date >= PILOT_START && e.date <= PILOT_END,
  };
}

// ------------------------------------------------------------------ the tick

const TICK_T0 = { v: 0 };
export async function tick(db: Db, now = new Date(), source = "manual"): Promise<Record<string, unknown>> {
  TICK_T0.v = Date.now();
  const holder = randomUUID();
  await db.q(`insert into al_leases (name, holder, until) values ('tick', null, $1) on conflict do nothing`, [new Date(now.getTime() - 1000)]);
  const got = await db.q(`update al_leases set holder = $1, until = $2 where name = 'tick' and until < $3 returning holder`, [holder, new Date(now.getTime() + 58_000), now] /* Vercel stops a tick at 60 s, so a dead tick frees the next minute's tick */);
  if (!got.length) return { skipped: "another tick is running" };
  const rep: Record<string, unknown> = {};
  const step = async (name: string, fn: () => Promise<unknown>) => {
    const t0 = Date.now();
    try {
      rep[name] = (await fn()) ?? "ok";
    } catch (e) {
      const msg = (e as Error).message.slice(0, 300);
      rep[name] = { error: msg };
      await log(db, "error", `${name} failed: ${msg}`);
      if (e instanceof alp.PaperGuardError) throw e;
    }
    rep[`${name}_ms`] = Date.now() - t0;
  };
  try {
    await step("seed", () => seed(db));
    if (mailConfigured()) await step("inbox", () => processInbox(db));
    await step("schedule", () => applySchedule(db, now));
    let m: Market | null = null;
    if (alp.alpacaConfigured()) {
      await step("market", async () => {
        m = await market(db, now);
        return { open: m.isOpen, et: `${m.etDate} ${Math.floor(m.etMin / 60)}:${String(m.etMin % 60).padStart(2, "0")}`, pilot: m.inPilot };
      });
      if (m) {
        const mk: Market = m;
        await step("sync", () => syncOrders(db, mk));
        await step("portfolio", () => refreshPortfolio(db, now));
        if (mk.isOpen) await step("exits", () => runExits(db, mk));
        await step("news", () => pullNews(db, now));
        await step("read", () => readNews(db, now, mk, TICK_T0.v + 32_000));
        if (mk.isOpen && mk.inPilot) await step("entries", () => runEntries(db, mk, now));
        await step("report", () => maybeReport(db, mk, now));
      }
    }
    if (mailConfigured()) await step("outbox", () => sendOutbox(db, now));
    await kvSet(db, "last_tick", { ...rep, at: now.toISOString() });
    // Tick history for the health page and the "no missed ticks" readiness check.
    const ok = !Object.values(rep).some((v) => v && typeof v === "object" && "error" in (v as object));
    await db.q(`insert into al_ticks (at, source, ms, ok, steps) values ($1,$2,$3,$4,$5::text::jsonb)`, [now, source, Date.now() - TICK_T0.v, ok, JSON.stringify(rep)]).catch(() => {});
    if (now.getUTCMinutes() === 7) await db.q(`delete from al_ticks where at < $1`, [new Date(now.getTime() - 21 * 86400_000)]).catch(() => {});
  } finally {
    await db.q(`update al_leases set until = $2 where name = 'tick' and holder = $1`, [holder, new Date(now.getTime() - 1000)]);
  }
  return rep;
}

// ------------------------------------------------------------------ orders → trades

async function syncOrders(db: Db, m: Market) {
  const out = { opened: 0, closed: 0, cancelled: 0 };
  const { rules } = await currentRules(db);
  for (const t of await db.q(`select * from al_trades where status = 'pending'`)) {
    const o = await alp.orderByClientId(t.entry_client_id);
    if (!o) continue;
    const filled = Number(o.filled_qty || 0);
    if (o.status === "filled" || (filled > 0 && ["canceled", "expired", "done_for_day"].includes(o.status))) {
      const at = new Date(o.filled_at ?? Date.now());
      const d = et(at).date;
      await db.q(`update al_trades set status='open', entry_order_id=$2, qty=$3, entry_price=$4, opened_at=$5, trade_date=$6, deadline_date=$7 where id=$1`, [
        t.id, o.id, filled, Number(o.filled_avg_price), at, d, deadlineFor(d, m.tradingDays, rules.max_hold_trading_days),
      ]);
      await log(db, "filled", `Bought ${t.ticker}: ${filled.toFixed(4)} sh @ $${Number(o.filled_avg_price).toFixed(2)}`, {}, t.ticker, t.id);
      out.opened++;
    } else if (["canceled", "expired", "rejected", "done_for_day"].includes(o.status)) {
      await db.q(`update al_trades set status='cancelled', exit_reason=$2 where id=$1`, [t.id, `Entry order ${o.status}`]);
      await log(db, "order_cancelled", `Entry for ${t.ticker} ${o.status}; nothing bought`, {}, t.ticker, t.id);
      out.cancelled++;
    }
  }
  for (const t of await db.q(`select * from al_trades where status = 'closing'`)) {
    const o = await alp.orderByClientId(t.exit_client_id);
    if (!o) continue;
    if (o.status === "filled") {
      const px = Number(o.filled_avg_price);
      const pnl = (px - Number(t.entry_price)) * Number(t.qty);
      const pnlPct = ((px - Number(t.entry_price)) / Number(t.entry_price)) * 100;
      await db.q(`update al_trades set status='closed', exit_order_id=$2, exit_price=$3, closed_at=$4, pnl=$5, pnl_pct=$6 where id=$1`, [t.id, o.id, px, new Date(o.filled_at ?? Date.now()), pnl, pnlPct]);
      await log(db, "closed", `Sold ${t.ticker} @ $${px.toFixed(2)}: ${pnl >= 0 ? "+" : "−"}$${Math.abs(pnl).toFixed(2)} (${pnlPct.toFixed(2)}%). ${t.exit_reason}`, {}, t.ticker, t.id);
      await learn(db, { ...t, pnl_pct: pnlPct });
      out.closed++;
    } else if (["canceled", "expired", "rejected"].includes(o.status)) {
      await db.q(`update al_trades set status='open', exit_client_id=null where id=$1`, [t.id]);
      await log(db, "exit_retry", `Sell order for ${t.ticker} ${o.status}; will retry next minute`, {}, t.ticker, t.id);
    }
  }
  return out;
}

/** After a trade closes: move its source's trust weight. */
export async function learn(db: Db, t: Row) {
  await db.tx(async (x) => {
    const [done] = await x.q(`update al_trades set learned = true where id = $1 and learned = false returning id`, [t.id]);
    if (!done) return;
    const [s] = await x.q(`select * from al_source_trust where source = $1 for update`, [t.source]);
    const before: Trust = s ? { alpha: +s.alpha, beta: +s.beta, ema_ret: +s.ema_ret, trades: +s.trades, wins: +s.wins, weight: +s.weight } : NEW_TRUST;
    const after = updateTrust(before, Number(t.pnl_pct));
    await x.q(
      `insert into al_source_trust (source, label, alpha, beta, ema_ret, trades, wins, weight, updated_at) values ($1,$2,$3,$4,$5,$6,$7,$8,now())
       on conflict (source) do update set alpha=$3, beta=$4, ema_ret=$5, trades=$6, wins=$7, weight=$8, updated_at=now()`,
      [t.source, SOURCES[t.source]?.label ?? t.source, after.alpha, after.beta, after.ema_ret, after.trades, after.wins, after.weight],
    );
    await x.q(`insert into al_trust_history (source, trade_id, ticker, pnl_pct, win, weight_before, weight_after) values ($1,$2,$3,$4,$5,$6,$7)`, [
      t.source, t.id, t.ticker, Number(t.pnl_pct), Number(t.pnl_pct) > 0, before.weight, after.weight,
    ]);
    await log(x, "learned", `${SOURCES[t.source]?.label ?? t.source}: trust ${before.weight.toFixed(2)} → ${after.weight.toFixed(2)} after ${t.ticker} ${Number(t.pnl_pct) > 0 ? "win" : "loss"} (${Number(t.pnl_pct).toFixed(2)}%)`, {}, t.ticker, t.id);
  });
}

async function refreshPortfolio(db: Db, now: Date) {
  const [a, ps] = await Promise.all([alp.account(), alp.positions()]);
  const acct = { equity: +a.equity, last_equity: +a.last_equity, cash: +a.cash, buying_power: +a.buying_power, long_market_value: +a.long_market_value, account: `${a.account_number.slice(0, 4)}…`, status: a.status, at: now.toISOString() };
  await kvSet(db, "account", acct);
  await kvSet(db, "positions", ps.map((p) => ({ symbol: p.symbol, qty: +p.qty, avg: +p.avg_entry_price, price: +p.current_price, value: +p.market_value, pl: +p.unrealized_pl, plpc: +p.unrealized_plpc * 100, side: p.side })));
  // Largest single position ever seen (compliance board / readiness).
  const top = ps.reduce((m, p) => (+p.market_value / acct.equity > m.pct / 100 ? { pct: (+p.market_value / acct.equity) * 100, symbol: p.symbol } : m), { pct: 0, symbol: "" });
  const seen = (await kvGet<{ pct: number }>(db, "max_weight_seen"))?.v;
  if (!seen || top.pct > seen.pct) await kvSet(db, "max_weight_seen", { ...top, at: now.toISOString() });
  if (ps.some((p) => p.side !== "long" || +p.qty < 0) || acct.cash < 0) await log(db, "breach", `Account check failed: ${acct.cash < 0 ? "negative cash" : "a short position"}`);
  const [last] = await db.q(`select at from al_snapshots order by at desc limit 1`);
  if (!last || now.getTime() - new Date(last.at).getTime() >= 5 * MIN - 5000) {
    const spy = await alp.snapshots(["SPY"]).then((x) => x.SPY?.price ?? null).catch(() => null);
    await db.q(`insert into al_snapshots (at, equity, cash, long_value, open_positions, spy) values ($1,$2,$3,$4,$5,$6) on conflict do nothing`, [now, acct.equity, acct.cash, acct.long_market_value, ps.length, spy]);
    await refreshContext(db, now);
  }
  return { equity: acct.equity, cash: acct.cash, positions: ps.length };
}

/** Benchmark base (SPY close before the first live session) and the USD→INR rate; refreshed at most every 6 h, never fatal. */
async function refreshContext(db: Db, now: Date) {
  const base = await kvGet(db, "spy_base");
  if (!base) {
    const bars = await alp.dailyBars("SPY", "2026-12-07").catch(() => []);
    const prior = bars.filter((b) => b.date < LIVE_FROM).pop();
    if (prior) await kvSet(db, "spy_base", { date: prior.date, close: prior.close, feed: "iex" });
  }
  const fx = await kvGet(db, "fx");
  if (!fx || now.getTime() - fx.at.getTime() > 6 * 3600_000) {
    const r = await fetch("https://api.frankfurter.app/latest?from=USD&to=INR", { signal: AbortSignal.timeout(8000) }).then((x) => x.json()).catch(() => null);
    const rate = Number(r?.rates?.INR);
    if (rate > 50 && rate < 200) await kvSet(db, "fx", { inr: rate, date: r.date, source: "Frankfurter (ECB reference rate)" });
  }
}

// ------------------------------------------------------------------ exits + trims

async function runExits(db: Db, m: Market) {
  const { rules } = await currentRules(db);
  const ps = await alp.positions();
  const openOrders = await alp.orders("open", 200);
  const busy = new Set(openOrders.map((o) => o.symbol));
  const acct = (await kvGet<any>(db, "account"))?.v;
  const equity = Number(acct?.equity ?? 100000);
  const force = (await kvGet<{ tickers: string[] | "all"; why: string }>(db, "force_exit"))?.v ?? null;
  const out: string[] = [];
  for (const t of await db.q(`select * from al_trades where status = 'open'`)) {
    const p = ps.find((x) => x.symbol === t.ticker);
    if (!p) {
      await db.q(`update al_trades set status='closed', exit_reason=coalesce(exit_reason,'Position no longer at the broker'), closed_at=now(), pnl=0, pnl_pct=0 where id=$1`, [t.id]);
      await log(db, "warning", `${t.ticker}: no position at the broker; marked closed`, {}, t.ticker, t.id);
      continue;
    }
    if (busy.has(t.ticker)) continue;
    const deadline = deadlineFor(String(t.trade_date).slice(0, 10), m.tradingDays, rules.max_hold_trading_days);
    const [broken] = await db.q(`select thesis from al_signals where ticker=$1 and direction='short' and confidence >= 0.6 and created_at > $2 order by created_at desc limit 1`, [t.ticker, t.opened_at]);
    let d = decideExit({ rules, entryPrice: Number(t.entry_price), price: Number(p.current_price), today: m.etDate, deadline, nowEtMin: m.etMin, minutesToClose: m.minutesToClose, thesisBroken: broken?.thesis ?? null });
    if (!d && force && (force.tickers === "all" || force.tickers.includes(t.ticker))) d = { kind: "thesis_broken", reason: `Karthik's instruction by email: ${force.why}` };
    if (d) {
      const [n] = await db.q(`select count(*)::int n from al_events where trade_id=$1 and type='exit_sent'`, [t.id]);
      const cid = `al-x-${String(t.id).slice(0, 8)}-${Number(n.n) + 1}`;
      await db.q(`update al_trades set status='closing', exit_reason=$2, exit_client_id=$3 where id=$1 and status='open'`, [t.id, d.reason, cid]);
      try {
        await alp.submitOrder({ symbol: t.ticker, side: "sell", qty: Number(p.qty), clientId: cid });
        await log(db, "exit_sent", `Selling ${t.ticker}: ${d.reason}`, { kind: d.kind }, t.ticker, t.id);
        out.push(`${t.ticker}:${d.kind}`);
      } catch (e) {
        await db.q(`update al_trades set status='open', exit_client_id=null where id=$1`, [t.id]);
        throw e;
      }
      continue;
    }
    const trim = trimAmount(Number(p.market_value), equity, rules);
    if (trim > 0) {
      const qty = Math.floor((trim / Number(p.current_price)) * 1e6) / 1e6;
      const cid = `al-t-${String(t.id).slice(0, 8)}-${m.etDate}-${Math.floor(m.etMin / 10)}`;
      await alp.submitOrder({ symbol: t.ticker, side: "sell", qty, clientId: cid });
      await db.q(`update al_trades set qty = qty - $2 where id=$1`, [t.id, qty]);
      await log(db, "trim", `Trimmed ${t.ticker} by ${qty} sh (~$${trim}) to stay under the ${rules.max_position_pct}% cap`, {}, t.ticker, t.id);
      out.push(`${t.ticker}:trim`);
    }
  }
  // A one-off "close positions" instruction is done once nothing it named is still open.
  if (force) {
    const [left] = await db.q(`select count(*)::int n from al_trades where status in ('open','closing')`);
    if (!Number(left.n)) await db.q(`delete from al_kv where k='force_exit'`);
  }
  return out;
}

// ------------------------------------------------------------------ news

async function pullNews(db: Db, now: Date) {
  const last = await kvGet<string>(db, "news_fetched_at");
  if (last && now.getTime() - last.at.getTime() < 3 * MIN) return "fresh";
  const since = new Date(now.getTime() - 16 * 3600_000).toISOString();
  // Per-source retry with backoff: a failing feed is skipped for 3, 6, 12… (max 30) minutes, never fatal.
  const bo: Record<string, { fails: number; until: string }> = (await kvGet(db, "news_backoff"))?.v ?? {};
  const skip = Object.entries(bo).filter(([, b]) => new Date(b.until) > now).map(([k]) => k);
  const { stories, errors, perSource } = await fetchAll(since, skip);
  for (const k of Object.keys(SOURCES)) {
    if (skip.includes(k)) continue;
    const failed = errors.some((e) => e.startsWith(`${k}:`));
    if (failed) {
      const fails = (bo[k]?.fails ?? 0) + 1;
      bo[k] = { fails, until: new Date(now.getTime() + Math.min(30, 3 * 2 ** (fails - 1)) * MIN).toISOString() };
      await log(db, "news_source_down", `${SOURCES[k].label} failed (${fails} in a row); retrying in ${Math.min(30, 3 * 2 ** (fails - 1))} min. Other sources continue.`);
    } else if (bo[k]) delete bo[k];
  }
  await kvSet(db, "news_backoff", bo);
  let added = 0;
  for (const s of stories) {
    const r = await db.q(
      `insert into al_stories (id, source, headline, summary, url, symbols, published_at, status) values ($1,$2,$3,$4,$5,$6::text::jsonb,$7,$8) on conflict (id) do nothing returning id`,
      [s.id, s.source, s.headline, s.summary, s.url, JSON.stringify(s.symbols), s.published_at, s.symbols.length >= 1 && s.symbols.length <= 3 ? "new" : "no_ticker"],
    );
    added += r.length;
  }
  await kvSet(db, "news_fetched_at", now.toISOString());
  await kvSet(db, "news_sources", { perSource, errors, skipped: skip, at: now.toISOString() });
  return { added, perSource, errors };
}

async function readNews(db: Db, now: Date, m: Market, deadline = Date.now() + 35_000) {
  const rows = await db.q(`select * from al_stories where status = 'new' and published_at > $1 order by published_at desc limit 10`, [new Date(now.getTime() - 16 * 3600_000)]);
  if (!rows.length) return "nothing new";
  // Older unread stories are no longer news.
  await db.q(`update al_stories set status='stale' where status='new' and published_at <= $1`, [new Date(now.getTime() - 16 * 3600_000)]);
  const stories: Story[] = rows.map((r) => ({ id: r.id, source: r.source, headline: r.headline, summary: r.summary, url: r.url, symbols: J(r.symbols), published_at: new Date(r.published_at).toISOString() }));
  const { rules } = await currentRules(db);
  const res = await readStories(db, stories, rules.notes, deadline);
  // Model overloaded or out of time: keep the stories unread and retry next tick. Only stories already 45+ min old fall back to the rules-only reader.
  if (!res.ok && /HTTP (429|5\d\d)|timeout|aborted|deadline|fetch failed|JSON/i.test(res.error ?? "")) {
    const oldest = Math.min(...stories.map((s) => new Date(s.published_at).getTime()));
    if (now.getTime() - oldest < 45 * MIN) { await log(db, "ai_retry", `AI reader unavailable (${(res.error ?? "").slice(0, 120)}); ${stories.length} stories kept for the next tick`); return { retry: stories.length, error: res.error }; }
  }
  const ids = stories.map((s) => s.id);
  await db.q(`update al_stories set status='read', note=$2 where id = any($1::text[])`, [ids, res.ok ? res.model : `fallback: ${res.error ?? ""}`.slice(0, 200)]);
  // A signal is fresh for 60 minutes of market time; overnight news waits for the open.
  const expires = m.isOpen ? new Date(now.getTime() + 60 * MIN) : new Date(m.nextOpen.getTime() + 75 * MIN);
  let n = 0;
  for (const s of res.signals) {
    if (!s.ticker || s.direction === "none") continue;
    const st = stories.find((x) => x.id === s.story_id)!;
    await db.q(
      `insert into al_signals (story_id, ticker, event_type, direction, confidence, thesis, sector, model, source, expires_at, status) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) on conflict do nothing`,
      [s.story_id, s.ticker, s.event_type, s.direction, s.confidence, s.thesis, s.sector, s.model, st.source, expires, s.direction === "long" ? "candidate" : "watch"],
    );
    n++;
  }
  return { read: stories.length, signals: n, model: res.model, ...(res.ok ? {} : { error: res.error }) };
}

// ------------------------------------------------------------------ entries

/** VIX from FRED, cached 6 h. Without a key: normal size, and the check says why. */
async function vixNow(db: Db): Promise<{ mult: number; detail: string }> {
  if (!fredOn()) return { mult: 1, detail: "FRED key not set: VIX not checked, normal size" };
  const c = await kvGet<{ value: number; date: string }>(db, "vix");
  if (c && Date.now() - c.at.getTime() < 6 * 3600_000) return vixSizing(c.v);
  try {
    const v = await latestVix();
    await kvSet(db, "vix", v);
    return vixSizing(v);
  } catch {
    return vixSizing(c?.v ?? null);
  }
}


async function runEntries(db: Db, m: Market, now: Date) {
  await db.q(`update al_signals set status='expired', decision='Expired before a trade was possible' where status='candidate' and expires_at < $1`, [now]);
  const cands = await db.q(`select s.*, st.headline, st.summary, st.url, st.published_at from al_signals s join al_stories st on st.id = s.story_id where s.status='candidate' and s.direction='long' order by s.confidence desc, s.created_at limit 8`);
  if (!cands.length) return "no candidates";
  const { version, rules } = await currentRules(db);
  const trust = await trustMap(db);
  const acct = await alp.account();
  const ps = await alp.positions();
  const out: string[] = [];
  let enteredThisTick = 0;
  const sizing = await vixNow(db);
  const badDomains = (await kvGet<Record<string, string>>(db, "bad_link_domains"))?.v ?? {};
  let linkChecks = 0;
  for (const c of cands) {
    if (linkChecks >= 3) break; // each check can take 8 s; the rest wait for the next minute
    if (enteredThisTick >= 2) break; // spread entries through the day
    const [{ n: entriesToday }] = await db.q(`select count(*)::int n from al_trades where status <> 'cancelled' and coalesce(trade_date, to_char(created_at at time zone 'America/New_York', 'YYYY-MM-DD')) = $1`, [m.etDate]);
    const [{ n: openCount }] = await db.q(`select count(*)::int n from al_trades where status in ('pending','open','closing')`);
    const [{ n: live }] = await db.q(`select count(*)::int n from al_trades where ticker=$1 and status in ('pending','open','closing')`, [c.ticker]);
    const [asset, snap] = await Promise.all([alp.asset(c.ticker).catch(() => null), alp.snapshots([c.ticker]).catch(() => ({} as Record<string, alp.Snapshot>))]);
    const held = ps.find((p) => p.symbol === c.ticker);
    const w = trust.get(c.source)?.weight ?? 1;
    const base = {
      rules, ticker: c.ticker, source: c.source, direction: c.direction, confidence: Number(c.confidence), trustWeight: w, sector: c.sector, eventType: c.event_type,
      equity: +acct.equity, cash: +acct.cash, dayStartEquity: +acct.last_equity, openPositions: Number(openCount), entriesToday: Number(entriesToday),
      heldValue: held ? +held.market_value : 0, alreadyTrading: Number(live) > 0 || !!held, price: snap[c.ticker]?.price ?? null, prevClose: snap[c.ticker]?.prevClose ?? null,
      asset, marketOpen: m.isOpen, nowEtMin: m.etMin, inPilot: m.inPilot, minutesToClose: m.minutesToClose,
      sizeMultiplier: sizing.mult, sizeNote: sizing.detail,
      entriesLast30m: Number((await db.q(`select count(*)::int n from al_trades where status <> 'cancelled' and created_at > $1`, [new Date(now.getTime() - 30 * MIN)]))[0].n),
      dealPrice: cashDealPrice(`${c.headline} ${c.summary ?? ""} ${c.thesis}`),
    };
    let d = decideEntry(base);
    if (d.ok) {
      linkChecks++;
      // The network checks run only for a signal that is otherwise ready to buy.
      const sellBy = deadlineFor(m.etDate, m.tradingDays, rules.max_hold_trading_days);
      const [linkCheck, earningsCheck] = await Promise.all([
        checkLink(String(c.url), badDomains),
        finnhubOn()
          ? nextEarnings(c.ticker, m.etDate, sellBy).then((e) => earningsClash(e, m.etDate, sellBy)).catch((e) => ({ ok: true, detail: `Finnhub unavailable (${(e as Error).message.slice(0, 60)}): earnings not checked` }))
          : Promise.resolve(undefined),
      ]);
      if (!linkCheck.ok && linkCheck.status && [401, 403, 451].includes(linkCheck.status) && linkCheck.host) {
        badDomains[linkCheck.host] = `refused readers with HTTP ${linkCheck.status} (${m.etDate})`;
        await kvSet(db, "bad_link_domains", badDomains);
      }
      d = decideEntry({ ...base, linkCheck, earningsCheck });
    }
    const failed = d.checks.filter((x) => !x.pass);
    // Waiting conditions (pacing, entry window, caps) keep the signal for a later minute; substantive failures reject it.
    const waitOnly = failed.length > 0 && failed.every((x) => ["Entry window", "Spread through the day", "Daily trade pacing", "Open positions cap", "Market open", "Daily loss brake", "Cash floor kept", "Order size"].includes(x.rule));
    if (!d.ok) {
      if (!waitOnly) await db.q(`update al_signals set status='rejected', checks=$2::text::jsonb, effective_score=$3, decision=$4 where id=$1`, [c.id, JSON.stringify(d.checks), d.effectiveScore, `Rejected: ${failed.map((x) => x.rule).join(", ")}`]);
      else await db.q(`update al_signals set checks=$2::text::jsonb, effective_score=$3, decision=$4 where id=$1`, [c.id, JSON.stringify(d.checks), d.effectiveScore, `Waiting: ${failed.map((x) => x.rule).join(", ")}`]);
      continue;
    }
    const cid = `al-e-${sha(`${c.story_id}:${c.ticker}`).slice(0, 20)}`;
    const reason = `${c.thesis} — News: "${c.headline}" (${SOURCES[c.source]?.label ?? c.source}, ${new Date(c.published_at).toISOString().slice(0, 16).replace("T", " ")} UTC). AI confidence ${Number(c.confidence).toFixed(2)} × source trust ${w.toFixed(2)} = ${d.effectiveScore.toFixed(2)}; all ${d.checks.length} rule checks passed; sized at $${d.notional} (${((d.notional / +acct.equity) * 100).toFixed(1)}% of portfolio).`;
    const [tr] = await db.q(
      `insert into al_trades (signal_id, story_id, ticker, source, headline, url, news_at, event_type, thesis, reason, confidence, trust_at_entry, effective_score, rules_version, checks, entry_client_id, notional, trade_date)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15::text::jsonb,$16,$17,$18) on conflict do nothing returning id`,
      [c.id, c.story_id, c.ticker, c.source, c.headline, c.url, c.published_at, c.event_type, c.thesis, reason, c.confidence, w, d.effectiveScore, version, JSON.stringify(d.checks), cid, d.notional, m.etDate],
    );
    if (!tr) continue;
    try {
      const o = await alp.submitOrder({ symbol: c.ticker, side: "buy", notional: d.notional, clientId: cid });
      await db.q(`update al_trades set entry_order_id=$2 where id=$1`, [tr.id, o.id]);
      await db.q(`update al_signals set status='entered', checks=$2::text::jsonb, effective_score=$3, decision='Bought' where id=$1`, [c.id, JSON.stringify(d.checks), d.effectiveScore]);
      await log(db, "buy_sent", `Buying $${d.notional} of ${c.ticker}: ${c.thesis}`, { url: c.url }, c.ticker, tr.id);
      out.push(c.ticker);
      enteredThisTick++;
    } catch (e) {
      await db.q(`update al_trades set status='cancelled', exit_reason=$2 where id=$1`, [tr.id, `Order rejected: ${(e as Error).message.slice(0, 200)}`]);
      await db.q(`update al_signals set status='rejected', decision=$2 where id=$1`, [c.id, `Broker rejected the order: ${(e as Error).message.slice(0, 200)}`]);
      await log(db, "order_rejected", `${c.ticker}: ${(e as Error).message}`, {}, c.ticker, tr.id);
    }
  }
  return out.length ? out : "no trade passed every check";
}

// ------------------------------------------------------------------ daily report

async function maybeReport(db: Db, m: Market, now: Date) {
  // Before each US open: from 8:50 am ET (7:20 pm IST) on every pilot trading day.
  if (m.inPilot && m.etMin >= 8 * 60 + 50) {
    const key = `report:${m.etDate}`;
    const [exists] = await db.q(`select 1 from al_outbox where idem_key = $1`, [key]);
    if (!exists) {
      const r = await buildReport(db, { kind: "daily", etDate: m.etDate, late: m.etMin > 9 * 60 + 30 });
      await enqueue(db, { kind: "report", to: process.env.REPORT_TO ?? "squad_1@pg27.mesaschool.co", subject: r.subject, text: r.text, html: r.html, idem: key });
      await log(db, "report", `Daily report queued for ${m.etDate}`);
      return "queued";
    }
  }
  // After the last close: a final wrap-up.
  if (m.etDate === PILOT_END && m.etMin >= 16 * 60 + 10) {
    const key = `final:${PILOT_END}`;
    const [exists] = await db.q(`select 1 from al_outbox where idem_key = $1`, [key]);
    if (!exists) {
      const r = await buildReport(db, { kind: "final", etDate: m.etDate, late: false });
      await enqueue(db, { kind: "report", to: process.env.REPORT_TO ?? "squad_1@pg27.mesaschool.co", subject: r.subject, text: r.text, html: r.html, idem: key });
      return "final queued";
    }
  }
  return "not due";
}

// ------------------------------------------------------------------ email in

async function processInbox(db: Db) {
  const last = await kvGet(db, "inbox_checked_at");
  if (last && Date.now() - last.at.getTime() < 50_000) return "fresh";
  // Already-handled emails are skipped by Message-ID, so an email someone opened on their phone is still acted on.
  const mails = await fetchUnread(4, 15, async (ids) => {
    if (!ids.length) return new Set<string>();
    const rows = await db.q(`select message_id from al_inbound where message_id = any($1::text[]) and kind not in ('processing', 'retry')`, [ids]);
    return new Set(rows.map((r) => String(r.message_id)));
  });
  await kvSet(db, "inbox_checked_at", new Date().toISOString());
  const seen: { folder: string; uid: number; rescue?: boolean }[] = [];
  const out: string[] = [];
  for (const mail of mails) {
    const ins = await db.q(`insert into al_inbound (message_id, uid, received_at, from_addr, subject, body, kind, folder) values ($1,$2,$3,$4,$5,$6,'processing',$7) on conflict (message_id) do nothing returning message_id`, [
      mail.messageId, mail.uid, mail.date, mail.from, mail.subject.slice(0, 300), newPart(mail.text).slice(0, 4000), mail.folder,
    ]);
    if (!ins.length) {
      const [prev] = await db.q(`select kind from al_inbound where message_id=$1`, [mail.messageId]);
      if (prev?.kind !== "processing" && prev?.kind !== "retry") seen.push(K(mail));
      if (prev?.kind !== "retry") continue;
    }
    if (mail.from === deskEmail() || mail.from === deskAddress() || /mailer-daemon|postmaster|no-?reply/i.test(mail.from)) {
      await db.q(`update al_inbound set kind='ignored', note=$2 where message_id=$1`, [mail.messageId, "own mail, bounce or no-reply sender"]);
      seen.push(K(mail));
      continue;
    }
    const who = isFromKarthik(mail);
    if (!who.ok) {
      await db.q(`update al_inbound set kind='ignored', note=$2 where message_id=$1`, [mail.messageId, `Not acted on: ${who.why}. Treated as information only.`]);
      await log(db, "email_ignored", `Email "${mail.subject.slice(0, 80)}" from ${mail.from} not acted on: ${who.why}`);
      seen.push(K(mail));
      out.push("ignored");
      continue;
    }
    const body = newPart(mail.text);
    const cur = await currentRules(db);
    const today = et().date;
    let reading = await readRuleEmail(db, cur.rules, mail.subject, body, today);
    if (!reading) {
      const [r] = await db.q(`select count(*)::int n from al_events where type='email_retry' and detail->>'id' = $1`, [mail.messageId]);
      if (Number(r.n) < 15) {
        await db.q(`update al_inbound set kind='retry' where message_id=$1`, [mail.messageId]);
        await log(db, "email_retry", `Couldn't read Karthik's email "${mail.subject.slice(0, 80)}" (AI unavailable); retrying next minute`, { id: mail.messageId });
        continue; // stays unread; retried next tick
      }
      // ~15 minutes without the AI: the backup reader handles the common, unambiguous phrasings.
      const fb = fallbackReadRuleEmail(mail.subject, body, cur.rules);
      if (fb.is_rule_change) {
        reading = fb;
        await log(db, "email_fallback", `AI reader down for 15 tries; backup reader used on "${mail.subject.slice(0, 80)}"`, { id: mail.messageId });
      }
    }
    if (!reading) {
      await db.q(`update al_inbound set kind='unparsed', note='AI unavailable after 15 tries and the backup reader found no rule; no rule changed' where message_id=$1`, [mail.messageId]);
      await enqueue(db, { kind: "reply", to: mail.from, subject: re(mail.subject), text: `Hello Karthik,\n\nI received your email but could not read it reliably (the AI reader was unavailable for 15 minutes and the backup reader found no rule I could apply safely), so I have NOT changed any rule. Please resend it, or the owner will apply it by hand.\n\nAnchorline Pilot`, idem: `reply:${mail.messageId}`, inReplyTo: mail.messageId });
      seen.push(K(mail));
      continue;
    }
    if (!reading.is_rule_change) {
      await db.q(`update al_inbound set kind='karthik_other', parsed=$2::text::jsonb where message_id=$1`, [mail.messageId, JSON.stringify(reading)]);
      const r = await karthikOtherReply(db, reading.summary);
      await enqueue(db, { kind: "reply", to: mail.from, subject: re(mail.subject), text: r, idem: `reply:${mail.messageId}`, inReplyTo: mail.messageId });
      await log(db, "email_karthik", `Karthik wrote "${mail.subject.slice(0, 80)}": no rule change found; acknowledged`);
      seen.push(K(mail));
      continue;
    }
    // A change that starts later is stored and applied by the tick on that day; nothing changes now.
    if (reading.starts && reading.starts !== "now") {
      const due = etAt(reading.starts, "04:00");
      const preview = mergeRules(cur.rules, reading.changes);
      await db.q(`insert into al_rule_schedule (due_at, changes, close_positions, summary, email_id, kind) values ($1,$2::text::jsonb,$3::text::jsonb,$4,$5,'start')`, [due, JSON.stringify(reading.changes), JSON.stringify(reading.close_positions), reading.summary || mail.subject, mail.messageId]);
      if (reading.ends) await scheduleEnd(db, reading.ends, reading.changes, preview.next, cur.rules, reading.summary || mail.subject, mail.messageId);
      await db.q(`update al_inbound set kind='rule_change', parsed=$2::text::jsonb where message_id=$1`, [mail.messageId, JSON.stringify(reading)]);
      const changed = (Object.keys(preview.next) as (keyof Rules)[]).filter((k) => JSON.stringify(preview.next[k]) !== JSON.stringify(cur.rules[k]));
      const text = ruleChangeReply({ before: cur.rules, after: preview.next, changed, refused: preview.refused, unmapped: reading.unmapped, summary: reading.summary, version: cur.version, closePositions: reading.close_positions, startsAt: due, endsOn: reading.ends, reader: reading.model });
      await enqueue(db, { kind: "reply", to: mail.from, subject: re(mail.subject), text, idem: `reply:${mail.messageId}`, inReplyTo: mail.messageId });
      await log(db, "rule_scheduled", `Karthik's change scheduled for ${fmtIst(due)}: ${reading.summary}`, { changes: reading.changes });
      seen.push(K(mail));
      out.push(`scheduled ${reading.starts}`);
      continue;
    }
    const { next, refused } = mergeRules(cur.rules, reading.changes);
    // A free-text request that touches a hard rail (margin, shorting, live money, leverage) is refused, never kept as an instruction for the news reader.
    const railRe = /margin|short|leverag|borrow|live (account|trading)|real money/i;
    for (const u of reading.unmapped.filter((u) => railRe.test(u))) refused.push({ param: "hard limit", asked: u, applied: "not done", why: "the brief forbids margin, short selling and live money; no email can change that" });
    const keep = reading.unmapped.filter((u) => !railRe.test(u));
    if (keep.length) next.notes = [...next.notes, ...keep.map((u) => `${u} (Karthik, ${new Date(mail.date).toISOString().slice(0, 10)})`)].slice(-20);
    const changed = (Object.keys(next) as (keyof Rules)[]).filter((k) => JSON.stringify(next[k]) !== JSON.stringify(cur.rules[k]));
    const [v] = await db.q(`insert into al_rules (params, origin, email_id, summary, refused) values ($1::text::jsonb, 'email', $2, $3, $4::text::jsonb) returning version`, [
      JSON.stringify(next), mail.messageId, reading.summary || mail.subject, JSON.stringify(refused),
    ]);
    if (reading.close_positions !== "none") await kvSet(db, "force_exit", { tickers: reading.close_positions, why: reading.summary || mail.subject });
    await db.q(`update al_inbound set kind='rule_change', parsed=$2::text::jsonb, rules_version=$3 where message_id=$1`, [mail.messageId, JSON.stringify(reading), v.version]);
    if (reading.ends) await scheduleEnd(db, reading.ends, reading.changes, next, cur.rules, reading.summary || mail.subject, mail.messageId);
    const text = ruleChangeReply({ before: cur.rules, after: next, changed, refused, unmapped: keep, summary: reading.summary, version: Number(v.version), closePositions: reading.close_positions, endsOn: reading.ends, reader: reading.model });
    await enqueue(db, { kind: "reply", to: mail.from, subject: re(mail.subject), text, idem: `reply:${mail.messageId}`, inReplyTo: mail.messageId });
    await log(db, "rule_change", `Rules v${v.version} from Karthik's email: ${reading.summary}. Changed: ${changed.join(", ") || "none"}${refused.length ? `; held to hard limits: ${refused.map((r) => r.param).join(", ")}` : ""}`, { changed, refused });
    seen.push(K(mail));
    out.push(`rules v${v.version}`);
  }
  await finishMail(seen).catch((e) => log(db, "email_error", `Could not mark mail read: ${(e as Error).message.slice(0, 160)}`));
  return { read: mails.length, acted: out };
}

/** "For today only": after the last day, the changed values go back to what they were before. */
async function scheduleEnd(db: Db, ends: string, changes: Partial<Rules>, after: Rules, before: Rules, summary: string, emailId: string) {
  const back: Record<string, unknown> = {};
  for (const k of Object.keys(changes) as (keyof Rules)[]) if (JSON.stringify(after[k]) !== JSON.stringify(before[k])) back[k] = before[k];
  if (!Object.keys(back).length) return;
  await db.q(`insert into al_rule_schedule (due_at, changes, summary, email_id, kind) values ($1,$2::text::jsonb,$3,$4,'end')`, [etAt(nextDate(ends), "04:00"), JSON.stringify(back), `End of: ${summary}`, emailId]);
}

/** Apply scheduled changes that are due, oldest first, each on top of the rules in force at that moment. */
async function applySchedule(db: Db, now: Date) {
  const due = await db.q(`select * from al_rule_schedule where done_at is null and due_at <= $1 order by due_at, id`, [now]);
  const out: string[] = [];
  for (const s of due) {
    const cur = await currentRules(db);
    const { next, refused } = mergeRules(cur.rules, J(s.changes));
    const [v] = await db.q(`insert into al_rules (params, origin, email_id, summary, refused) values ($1::text::jsonb, 'scheduled', $2, $3, $4::text::jsonb) returning version`, [JSON.stringify(next), s.email_id, s.summary, JSON.stringify(refused)]);
    const cp = J(s.close_positions);
    if (cp && cp !== "none") await kvSet(db, "force_exit", { tickers: cp, why: s.summary });
    await db.q(`update al_rule_schedule set done_at=$2, applied_version=$3 where id=$1`, [s.id, now, v.version]);
    await log(db, "rule_change", `Rules v${v.version}: scheduled change now in force (${s.kind === "end" ? "ended" : "started"}): ${s.summary}`, { schedule_id: s.id });
    out.push(`v${v.version}`);
  }
  return out.length ? out.join(", ") : "none due";
}

/** The mail to mark read; Karthik's mail found in Spam is also moved back to the inbox. */
const K = (m: { folder: string; uid: number; from: string; auth: string }) => ({ folder: m.folder, uid: m.uid, rescue: m.folder !== "INBOX" && isFromKarthik(m).ok });

const re = (s: string) => (/^re:/i.test(s) ? s : `Re: ${s}`);

// ------------------------------------------------------------------ email out

export async function enqueue(db: Db, m: { kind: string; to: string; subject: string; text: string; html?: string | null; idem: string; inReplyTo?: string | null }) {
  await db.q(`insert into al_outbox (kind, to_addr, subject, body, html, idem_key, in_reply_to) values ($1,$2,$3,$4,$5,$6,$7) on conflict (idem_key) do nothing`, [
    m.kind, m.to, m.subject, m.text, m.html ?? null, m.idem, m.inReplyTo ?? null,
  ]);
}

export async function sendOutbox(db: Db, now = new Date()) {
  // No mailbox yet: hold every email in the queue (no attempt counted) so it goes out as soon as the desk mailbox is set.
  if (!mailConfigured()) return { sent: 0, failed: 0, held: true };
  await db.q(`update al_outbox set status='queued' where status='sending' and next_attempt_at < $1`, [new Date(now.getTime() - 10 * MIN)]);
  const q = await db.q(`select * from al_outbox where status='queued' and (attempts = 0 or next_attempt_at <= $1) order by created_at limit 10`, [now]);
  let sent = 0, failed = 0;
  for (const m of q) {
    const [claim] = await db.q(`update al_outbox set status='sending', attempts = attempts + 1, next_attempt_at = $2 where id=$1 and status='queued' returning attempts`, [m.id, now]);
    if (!claim) continue;
    try {
      const mid = `<${sha(m.idem_key).slice(0, 24)}@anchorline-pilot>`;
      const r = await sendMail({ to: m.to_addr, subject: m.subject, text: m.body, html: m.html, inReplyTo: m.in_reply_to, messageId: mid });
      await db.q(`update al_outbox set status='sent', sent_at=now(), message_id=$2, last_error=null where id=$1`, [m.id, r.messageId]);
      await log(db, "email_sent", `Sent "${m.subject.slice(0, 100)}" to ${m.to_addr}`);
      sent++;
    } catch (e) {
      const n = Number(claim.attempts);
      const dead = n >= 6;
      await db.q(`update al_outbox set status=$2, last_error=$3, next_attempt_at=$4 where id=$1`, [m.id, dead ? "failed" : "queued", (e as Error).message.slice(0, 300), new Date(now.getTime() + Math.min(30, 2 ** n) * MIN)]);
      await log(db, "email_error", `Email "${m.subject.slice(0, 60)}" failed (try ${n}): ${(e as Error).message.slice(0, 200)}`);
      failed++;
    }
  }
  return { sent, failed };
}
