import type { Db, Row } from "./db";
import { J } from "./db";
import type { Overview } from "./queries";
import { HARD } from "./rules";
import { et, LIVE_FROM, START_EQUITY, weekOf } from "./time";

// Derived views shared by the dashboard pages and the daily report: S&P 500 benchmark, compliance
// board, readiness verdict and weekly history. Read-only; everything comes from the database.

export type Insights = Awaited<ReturnType<typeof insights>>;

const num = (x: unknown) => (x == null ? null : Number(x));

export async function insights(db: Db, o: Overview) {
  const kv = Object.fromEntries((await db.q(`select k, v, at from al_kv where k in ('spy_base','fx','max_weight_seen')`)).map((r) => [r.k, J(r.v)]));
  const snaps = (await db.q(`select at, equity, cash, spy from al_snapshots order by at`)).map((r) => ({ at: new Date(r.at), equity: Number(r.equity), cash: Number(r.cash), spy: num(r.spy) }));
  const ticks = (await db.q(`select at, source, ms, ok from al_ticks where at > now() - interval '21 days' order by at`)).map((r) => ({ at: new Date(r.at), source: String(r.source ?? ""), ms: Number(r.ms ?? 0), ok: !!r.ok }));
  const breaches = (await db.q(`select at, message from al_events where type = 'breach' order by at desc limit 20`)) as Row[];

  // ---- benchmark: SPY from the close before the first live session
  const spyBase: { date: string; close: number } | null = kv.spy_base ?? null;
  const lastSpy = [...snaps].reverse().find((s) => s.spy)?.spy ?? null;
  const spyRet = spyBase && lastSpy ? ((lastSpy - spyBase.close) / spyBase.close) * 100 : null;
  const ourRet = o.stats.ret;
  const excess = spyRet == null ? null : ourRet - spyRet;

  // ---- drawdown from equity snapshots
  let peak = START_EQUITY, maxDD = 0;
  for (const s of snaps) {
    peak = Math.max(peak, s.equity);
    maxDD = Math.max(maxDD, ((peak - s.equity) / peak) * 100);
  }
  const lowestCashPct = snaps.length ? Math.min(...snaps.map((s) => (s.cash / s.equity) * 100)) : 100;

  // ---- clock gaps during US market hours (09:30–16:00 ET on trading days)
  const inMarket = (d: Date) => {
    const e = et(d);
    return o.calendar.tradingDays.includes(e.date) && e.minutes >= 9 * 60 + 30 && e.minutes <= 16 * 60;
  };
  let longestGapMin = 0;
  for (let i = 1; i < ticks.length; i++) {
    if (!inMarket(ticks[i].at) || !inMarket(ticks[i - 1].at)) continue;
    longestGapMin = Math.max(longestGapMin, (ticks[i].at.getTime() - ticks[i - 1].at.getTime()) / 60_000);
  }
  const recentTicks = [...ticks].reverse().slice(0, 30);
  const bySource = ticks.reduce<Record<string, Date>>((m, t) => ((m[t.source] = t.at), m), {});

  // ---- compliance board
  const closed = o.trades.filter((t) => t.status === "closed");
  const live = o.trades.filter((t) => ["open", "closing", "pending"].includes(t.status));
  const today = o.calendar.today;
  const holdDay = (t: (typeof o.trades)[number]) => {
    if (!t.trade_date) return 0;
    const days = o.calendar.tradingDays.filter((d) => d >= t.trade_date! && d <= today);
    return Math.max(1, days.length);
  };
  const oldest = live.reduce((m, t) => Math.max(m, holdDay(t)), 0);
  const noLink = o.trades.filter((t) => !t.url || !t.reason).length;
  const lateExits = closed.filter((t) => t.deadline_date && t.exit_date && t.exit_date > t.deadline_date).length;
  const overdue = live.filter((t) => t.deadline_date && t.deadline_date < today).length;
  const maxSeen: { pct: number; symbol: string } = kv.max_weight_seen ?? { pct: 0, symbol: "" };
  const capBreach = maxSeen.pct > HARD.maxPositionPct + 0.5 ? 1 : 0; // a drift just over the cap is trimmed the same minute
  const breachCount = breaches.length + lateExits + overdue + capBreach;

  const compliance = {
    largestNow: o.stats.maxWeight,
    largestEver: maxSeen,
    cashNow: o.stats.cashPct,
    lowestCashPct,
    oldestHold: oldest,
    noLink,
    breaches: breachCount,
    breachList: [
      ...breaches.map((b) => `${new Date(b.at).toISOString().slice(0, 16)} ${b.message}`),
      ...(lateExits ? [`${lateExits} trade(s) sold after their 3-day deadline`] : []),
      ...(overdue ? [`${overdue} position(s) past their deadline`] : []),
      ...(capBreach ? [`Largest position reached ${maxSeen.pct.toFixed(1)}% (${maxSeen.symbol})`] : []),
    ],
  };

  // ---- readiness verdict (rules, not opinion; going live stays the committee's decision)
  const checks = [
    { label: "At least 20 completed trades", pass: o.stats.done >= 20, detail: o.stats.done >= 20 ? `${o.stats.done} completed` : `${20 - o.stats.done} more needed (${o.stats.done}/20)` },
    { label: "Zero rule breaches", pass: breachCount === 0, detail: breachCount ? `${breachCount} found` : "none" },
    { label: "Every trade has a news link and a reason", pass: noLink === 0, detail: noLink ? `${noLink} missing` : "all present" },
    { label: "Beat the S&P 500 over the same period", pass: excess != null && excess > 0, detail: excess == null ? "benchmark not ready" : `${excess >= 0 ? "+" : ""}${excess.toFixed(2)} pts vs S&P 500` },
    { label: "Worst fall from a peak under 5%", pass: maxDD < 5, detail: `${maxDD.toFixed(2)}%` },
    { label: "No clock gap over 10 min in market hours", pass: longestGapMin <= 10, detail: ticks.length ? `longest gap ${longestGapMin.toFixed(0)} min` : "no market-hours ticks yet" },
  ];
  const ready = checks.every((c) => c.pass);

  // ---- weekly history (Mon–Fri weeks from 14 Dec)
  const fx: { inr: number; date: string; source: string } | null = kv.fx ?? null;
  const weekKeys = new Map<number, { n: number; start: string; end: string }>();
  for (const d of o.calendar.tradingDays.filter((d) => d >= LIVE_FROM && d <= today)) weekKeys.set(weekOf(d).n, weekOf(d));
  if (!weekKeys.size) weekKeys.set(weekOf(today).n, weekOf(today));
  const costRows = await db.q(`select to_char(at at time zone 'America/New_York', 'YYYY-MM-DD') d, sum(cost_usd)::float c from al_llm_calls group by 1`);
  const weeks = [...weekKeys.values()].map((w) => {
    const inW = (d: string | null | undefined) => !!d && d >= w.start && d <= w.end;
    const ws = snaps.filter((s) => inW(et(s.at).date));
    const before = snaps.filter((s) => et(s.at).date < w.start).pop();
    const startEq = before?.equity ?? START_EQUITY;
    const endEq = ws.length ? ws[ws.length - 1].equity : startEq;
    const spyStart = before?.spy ?? (w.start <= LIVE_FROM ? spyBase?.close ?? null : null);
    const spyEnd = [...ws].reverse().find((s) => s.spy)?.spy ?? null;
    const spyW = spyStart && spyEnd ? ((spyEnd - spyStart) / spyStart) * 100 : null;
    const ret = ((endEq - startEq) / startEq) * 100;
    let pk = startEq, dd = 0;
    for (const s of ws) { pk = Math.max(pk, s.equity); dd = Math.max(dd, ((pk - s.equity) / pk) * 100); }
    const opened = o.trades.filter((t) => inW(t.trade_date));
    const done = closed.filter((t) => inW(t.exit_date));
    const wins = done.filter((t) => (t.pnl ?? 0) > 0), losses = done.filter((t) => (t.pnl ?? 0) <= 0);
    const avg = (xs: typeof done) => (xs.length ? xs.reduce((s, t) => s + (t.pnl ?? 0), 0) / xs.length : null);
    const cost = costRows.filter((r) => inW(r.d)).reduce((s, r) => s + Number(r.c), 0);
    const sorted = [...done].sort((a, b) => (b.pnl_pct ?? 0) - (a.pnl_pct ?? 0));
    return {
      ...w,
      inProgress: today <= w.end,
      days: o.calendar.tradingDays.filter((d) => d >= w.start && d <= w.end && d >= LIVE_FROM).length,
      startEq, endEq, pnl: endEq - startEq, ret, spy: spyW, excess: spyW == null ? null : ret - spyW, maxDD: dd,
      opened: opened.length, completed: done.length, winRate: done.length ? (wins.length / done.length) * 100 : null,
      avgWin: avg(wins), avgLoss: avg(losses), best: sorted[0] ?? null, worst: sorted[sorted.length - 1] ?? null,
      cost, costPerTrade: done.length ? cost / done.length : null,
    };
  });

  return {
    bench: { spyBase, lastSpy, spyRet, ourRet, excess },
    maxDD, lowestCashPct, compliance, checks, ready, weeks, fx,
    clock: { longestGapMin, recentTicks, bySource, total: ticks.length },
  };
}

export const inr = (usd: number | null | undefined, fx: { inr: number } | null) =>
  usd == null || !fx ? null : `₹${Math.round(usd * fx.inr).toLocaleString("en-IN")}`;
