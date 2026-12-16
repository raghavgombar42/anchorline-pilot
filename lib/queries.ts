import type { Db, Row } from "./db";
import { J } from "./db";
import { DEFAULT_RULES, type Rules } from "./rules";
import { et, PILOT_END, PILOT_START, START_EQUITY } from "./time";

// Everything the dashboard reads. Pages only read the database (the tick writes broker state into
// it every minute), so a page never waits on the broker and never fails because the broker is slow.

const n = (x: any) => (x == null ? null : Number(x));

export type Overview = Awaited<ReturnType<typeof overview>>;

export async function overview(db: Db) {
  const kv = Object.fromEntries((await db.q(`select k, v, at from al_kv where k in ('account','positions','last_tick','news_sources','calendar','force_exit')`)).map((r) => [r.k, { v: J(r.v), at: new Date(r.at) }]));
  const acct = kv.account?.v ?? null;
  const positions: Row[] = kv.positions?.v ?? [];
  const trades = (await db.q(`select * from al_trades where status <> 'cancelled' order by coalesce(opened_at, created_at) desc`)).map(tradeRow);
  const cancelled = await db.q(`select count(*)::int n from al_trades where status = 'cancelled'`);
  const snaps = (await db.q(`select at, equity from al_snapshots order by at`)).map((r) => ({ at: new Date(r.at).toISOString(), equity: Number(r.equity) }));
  const rulesRows = await db.q(`select version, params, origin, summary, refused, created_at, email_id from al_rules order by version desc`);
  const scheduled = await db.q(`select id, due_at, changes, summary, kind from al_rule_schedule where done_at is null order by due_at`).catch(() => [] as Row[]);
  const rules: Rules = rulesRows.length ? { ...DEFAULT_RULES, ...J(rulesRows[0].params) } : DEFAULT_RULES;
  const trust = await db.q(`select * from al_source_trust order by weight desc, source`);
  const trustHist = await db.q(`select * from al_trust_history order by at`);
  const costs = await db.q(
    `select to_char(at at time zone 'Asia/Kolkata', 'YYYY-MM-DD') as day, count(*)::int calls, sum(input_tokens)::int input, sum(output_tokens)::int output, sum(cost_usd)::float cost, count(*) filter (where not ok)::int failed
     from al_llm_calls group by 1 order by 1 desc`,
  );
  const events = await db.q(`select * from al_events order by at desc limit 120`);
  const inbound = await db.q(`select message_id, received_at, from_addr, subject, kind, note, rules_version, parsed from al_inbound order by received_at desc limit 30`);
  const outbox = await db.q(`select kind, to_addr, subject, status, created_at, sent_at, attempts, last_error from al_outbox order by created_at desc limit 30`);
  const families = await db.q(`select * from al_families order by id`);
  const [news] = await db.q(`select count(*)::int total, count(*) filter (where status='read')::int read from al_stories`);
  const signals = await db.q(`select s.*, st.headline, st.url from al_signals s join al_stories st on st.id = s.story_id order by s.created_at desc limit 40`);

  const closed = trades.filter((t) => t.status === "closed");
  const wins = closed.filter((t) => (t.pnl ?? 0) > 0);
  const equity = acct ? Number(acct.equity) : START_EQUITY;
  const realized = closed.reduce((s, t) => s + (t.pnl ?? 0), 0);
  const best = [...closed].sort((a, b) => (b.pnl_pct ?? 0) - (a.pnl_pct ?? 0))[0] ?? null;
  const worst = [...closed].sort((a, b) => (a.pnl_pct ?? 0) - (b.pnl_pct ?? 0))[0] ?? null;
  const tradingDays: string[] = kv.calendar?.v ?? [];
  const today = et().date;
  const maxWeight = positions.reduce((m, p) => Math.max(m, (Number(p.value) / equity) * 100), 0);
  const cash = acct ? Number(acct.cash) : START_EQUITY;
  const lastTickAge = kv.last_tick ? Math.round((Date.now() - kv.last_tick.at.getTime()) / 1000) : null;

  return {
    acct, positions, trades, snaps, rules, rulesHistory: rulesRows.map((r): Row => ({ ...r, params: J(r.params), refused: J(r.refused) })),
    scheduled: scheduled.map((r): Row => ({ ...r, changes: J(r.changes) })),
    trust: trust.map((t): Row => ({ ...t, weight: Number(t.weight), trades: Number(t.trades), wins: Number(t.wins), alpha: Number(t.alpha), beta: Number(t.beta), ema_ret: Number(t.ema_ret) })),
    trustHist: trustHist.map((h): Row => ({ ...h, weight_before: Number(h.weight_before), weight_after: Number(h.weight_after), pnl_pct: Number(h.pnl_pct) })),
    costs, events, inbound: inbound.map((i): Row => ({ ...i, parsed: J(i.parsed) })), outbox, families, signals,
    news: { total: news?.total ?? 0, read: news?.read ?? 0, sources: kv.news_sources?.v ?? null },
    lastTick: kv.last_tick?.v ?? null, lastTickAge,
    forceExit: kv.force_exit?.v ?? null,
    stats: {
      equity, ret: ((equity - START_EQUITY) / START_EQUITY) * 100, cash, cashPct: (cash / equity) * 100,
      done: closed.length, open: trades.filter((t) => ["open", "closing", "pending"].includes(t.status)).length, wins: wins.length,
      winRate: closed.length ? (wins.length / closed.length) * 100 : null, realized, best, worst, maxWeight, cancelled: cancelled[0]?.n ?? 0,
      dayChange: acct ? equity - Number(acct.last_equity) : 0,
    },
    calendar: { today, tradingDays, pilotDays: tradingDays.filter((d) => d >= PILOT_START && d <= PILOT_END) },
  };
}

export type TradeRow = ReturnType<typeof tradeRow>;
function tradeRow(t: Row) {
  return {
    id: String(t.id), ticker: String(t.ticker), source: String(t.source), headline: String(t.headline), url: String(t.url), alt_url: t.alt_url ? String(t.alt_url) : null, alt_note: t.alt_note ? String(t.alt_note) : null, news_at: t.news_at, event_type: t.event_type,
    thesis: String(t.thesis), reason: String(t.reason), confidence: n(t.confidence), trust_at_entry: n(t.trust_at_entry), effective_score: n(t.effective_score),
    rules_version: n(t.rules_version), checks: (J(t.checks) ?? []) as { rule: string; pass: boolean; detail: string }[], status: String(t.status),
    entry_client_id: t.entry_client_id, entry_order_id: t.entry_order_id, notional: n(t.notional), qty: n(t.qty), entry_price: n(t.entry_price), opened_at: t.opened_at,
    trade_date: t.trade_date ? String(t.trade_date instanceof Date ? t.trade_date.toISOString() : t.trade_date).slice(0, 10) : null,
    deadline_date: t.deadline_date ? String(t.deadline_date instanceof Date ? t.deadline_date.toISOString() : t.deadline_date).slice(0, 10) : null,
    exit_reason: t.exit_reason, exit_client_id: t.exit_client_id, exit_order_id: t.exit_order_id, exit_price: n(t.exit_price), closed_at: t.closed_at, pnl: n(t.pnl), pnl_pct: n(t.pnl_pct),
    exit_date: t.closed_at ? et(new Date(t.closed_at)).date : null,
    created_at: t.created_at, signal_id: t.signal_id, story_id: t.story_id,
  };
}

export async function tradeDetail(db: Db, id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const [t] = await db.q(`select * from al_trades where id = $1`, [id]);
  if (!t) return null;
  const [story] = t.story_id ? await db.q(`select * from al_stories where id = $1`, [t.story_id]) : [];
  const [signal] = t.signal_id ? await db.q(`select * from al_signals where id = $1`, [t.signal_id]) : [];
  const events = await db.q(`select * from al_events where trade_id = $1 order by at`, [id]);
  const [learn] = await db.q(`select * from al_trust_history where trade_id = $1`, [id]);
  const [rules] = t.rules_version ? await db.q(`select version, summary, origin from al_rules where version = $1`, [t.rules_version]) : [];
  return { trade: tradeRow(t), story: story ? ({ ...story, symbols: J(story.symbols) } as Row) : null, signal, events, learn, rules };
}

/** Trading days left before a position must be sold (0 = sell today). */
export function daysLeft(deadline: string | null, today: string, tradingDays: string[]): number | null {
  if (!deadline) return null;
  if (today > deadline) return 0;
  return tradingDays.filter((d) => d > today && d <= deadline).length;
}
