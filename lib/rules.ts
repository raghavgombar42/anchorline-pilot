import { PILOT_END, weekOf } from "./time";
// The pilot's rules, as pure functions. "AI reads, code decides": nothing in this file calls a
// model, a broker or a database, so every rule is unit-tested (tests/rules.test.ts).

export type Rules = {
  /** No single stock above this % of portfolio equity. Brief: 10. Hard ceiling 10. */
  max_position_pct: number;
  /** Size of a new position, % of equity. */
  target_position_pct: number;
  /** Cash that is never spent, % of equity ("never run out of cash"). */
  min_cash_pct: number;
  max_open_positions: number;
  max_new_trades_per_day: number;
  stop_loss_pct: number;
  take_profit_pct: number;
  /** Sold within this many trading days, counting the entry day. Brief: 3. Hard ceiling 3. */
  max_hold_trading_days: number;
  /** The model's own confidence must reach this. */
  min_confidence: number;
  /** confidence × source trust weight must reach this. */
  min_effective_score: number;
  min_price: number;
  /** Skip a stock that has already moved more than this % from yesterday's close (don't chase). */
  max_day_move_pct: number;
  /** Pause new entries for the day if equity is down this % from the day's open. */
  max_daily_loss_pct: number;
  blocked_tickers: string[];
  allowed_tickers: string[] | null;
  blocked_sectors: string[];
  allowed_sectors: string[] | null;
  blocked_event_types: string[];
  /** News sources Karthik has told the system not to trade on (keys from lib/news.ts SOURCES). */
  blocked_sources: string[];
  trading_paused: boolean;
  /** New entries only between these US Eastern times (HH:MM). */
  entry_start_et: string;
  entry_end_et: string;
  /** Instructions from Karthik that could not be turned into a machine rule: shown and reported, not enforced by code. */
  notes: string[];
};

export const DEFAULT_RULES: Rules = {
  max_position_pct: 10,
  target_position_pct: 5,
  min_cash_pct: 20,
  max_open_positions: 15,
  max_new_trades_per_day: 8,
  stop_loss_pct: 3,
  take_profit_pct: 5,
  max_hold_trading_days: 3,
  min_confidence: 0.65,
  min_effective_score: 0.6,
  min_price: 5,
  max_day_move_pct: 15,
  max_daily_loss_pct: 3,
  blocked_tickers: [],
  allowed_tickers: null,
  blocked_sectors: [],
  allowed_sectors: null,
  blocked_event_types: [],
  blocked_sources: [],
  trading_paused: false,
  entry_start_et: "10:00",
  entry_end_et: "15:20",
  notes: [],
};

/** Rails no email can loosen: they come from the brief itself. An email may only make them stricter. */
export const HARD = {
  paperOnly: true,
  noMargin: true,
  noShorting: true,
  maxPositionPct: 10,
  maxHoldTradingDays: 3,
  minCashPct: 5,
  maxOpenPositions: 15,
  pilotEndDate: PILOT_END,
  minOrderUsd: 200,
} as const;

export const SECTORS = [
  "technology", "communication", "consumer_discretionary", "consumer_staples", "energy", "financials",
  "healthcare", "industrials", "materials", "real_estate", "utilities", "etf", "other",
] as const;

export const EVENT_TYPES = [
  "earnings_beat", "earnings_miss", "guidance_raise", "guidance_cut", "acquisition_target", "acquirer", "merger",
  "regulatory_approval", "regulatory_setback", "contract_win", "product_launch", "partnership", "analyst_upgrade",
  "analyst_downgrade", "buyback", "dividend", "management_change", "legal", "offering_dilution", "macro", "other",
] as const;

export type Check = { rule: string; pass: boolean; detail: string };

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
const round2 = (x: number) => Math.round(x * 100) / 100;

/** Minutes after midnight for "HH:MM". */
export const hm = (s: string) => {
  const [h, m] = s.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
};

/** Apply a proposed change on top of the current rules; anything past a hard rail is clamped (stricter wins). */
export function mergeRules(current: Rules, change: Partial<Rules>): { next: Rules; refused: { param: string; asked: unknown; applied: unknown; why: string }[] } {
  const next: Rules = { ...current, ...structuredClone(change) } as Rules;
  const refused: { param: string; asked: unknown; applied: unknown; why: string }[] = [];
  const cap = (param: keyof Rules, lo: number, hi: number, why: string) => {
    const v = Number(next[param]);
    if (!Number.isFinite(v)) {
      refused.push({ param, asked: next[param], applied: current[param], why: "not a number" });
      (next as any)[param] = current[param];
      return;
    }
    const c = clamp(v, lo, hi);
    if (c !== v) refused.push({ param, asked: v, applied: c, why });
    (next as any)[param] = c;
  };
  cap("max_position_pct", 0.5, HARD.maxPositionPct, "the brief caps any single stock at 10% of the portfolio");
  cap("target_position_pct", 0.5, next.max_position_pct, "a new position can't be larger than the per-stock cap");
  cap("min_cash_pct", HARD.minCashPct, 95, "the account must never run out of cash, so at least 5% always stays in cash");
  cap("max_open_positions", 0, HARD.maxOpenPositions, "more than 15 open positions can't be watched safely in this pilot");
  cap("max_new_trades_per_day", 0, 20, "pacing limit");
  cap("stop_loss_pct", 0.5, 20, "stop-loss must be between 0.5% and 20%");
  cap("take_profit_pct", 0.5, 50, "take-profit must be between 0.5% and 50%");
  cap("max_hold_trading_days", 1, HARD.maxHoldTradingDays, "the brief requires every position to be sold within 3 trading days");
  cap("min_confidence", 0.3, 0.99, "confidence threshold must be between 0.3 and 0.99");
  cap("min_effective_score", 0.2, 0.99, "score threshold must be between 0.2 and 0.99");
  cap("min_price", 1, 10000, "penny stocks (under $1) are never traded");
  cap("max_day_move_pct", 1, 50, "range 1–50%");
  cap("max_daily_loss_pct", 0.5, 20, "range 0.5–20%");
  const up = (a: unknown) => (Array.isArray(a) ? [...new Set(a.map((x) => String(x).trim().toUpperCase()).filter((x) => /^[A-Z.]{1,6}$/.test(x)))] : []);
  const low = (a: unknown) => (Array.isArray(a) ? [...new Set(a.map((x) => String(x).trim().toLowerCase()).filter(Boolean))] : []);
  next.blocked_tickers = up(next.blocked_tickers);
  next.allowed_tickers = next.allowed_tickers == null ? null : up(next.allowed_tickers);
  next.blocked_sectors = low(next.blocked_sectors);
  next.allowed_sectors = next.allowed_sectors == null ? null : low(next.allowed_sectors);
  next.blocked_event_types = low(next.blocked_event_types);
  next.blocked_sources = low(next.blocked_sources).filter((s) => SOURCE_KEYS.includes(s));
  next.trading_paused = !!next.trading_paused;
  for (const k of ["entry_start_et", "entry_end_et"] as const) {
    if (!/^\d{1,2}:\d{2}$/.test(String(next[k])) || hm(next[k]) < hm("09:30") || hm(next[k]) > hm("16:00")) {
      if (next[k] !== current[k]) refused.push({ param: k, asked: next[k], applied: current[k], why: "must be a time inside US market hours (09:30–16:00 ET)" });
      next[k] = current[k];
    }
  }
  next.notes = Array.isArray(next.notes) ? next.notes.map(String).slice(-20) : [];
  return { next, refused };
}

// ------------------------------------------------------------------ entry

/** The news sources the system follows (labels in lib/news.ts). */
export const SOURCE_KEYS = ["benzinga", "globenewswire", "prnewswire", "businesswire"];

export type EntryInput = {
  rules: Rules;
  ticker: string;
  /** Source of the news behind the signal. */
  source?: string;
  direction: string;
  confidence: number;
  trustWeight: number;
  sector: string | null;
  eventType: string;
  equity: number;
  cash: number;
  dayStartEquity: number;
  openPositions: number;
  entriesToday: number;
  /** Market value already held in this ticker (0 if none). */
  heldValue: number;
  /** A trade in this ticker is already open or pending. */
  alreadyTrading: boolean;
  price: number | null;
  prevClose: number | null;
  asset: { tradable: boolean; fractionable: boolean; status: string; exchange: string } | null;
  marketOpen: boolean;
  nowEtMin: number;
  /** Today is a trading day inside the pilot window. */
  inPilot: boolean;
  /** Minutes until today's close. */
  minutesToClose: number;
  /** Result of opening the news link (lib/links.ts). Omitted = not checked yet. */
  linkCheck?: { ok: boolean; detail: string };
  /** Earnings inside the hold (lib/context.ts, Finnhub). Omitted = no key / not checked. */
  earningsCheck?: { ok: boolean; detail: string };
  /** Market-stress sizing (lib/context.ts, FRED VIX): 1 normal, 0.5 stressed. */
  sizeMultiplier?: number;
  sizeNote?: string;
  /** Buys placed in the last 30 minutes (spreads entries through the day). */
  entriesLast30m?: number;
  /** For a cash takeover target: the per-share deal price, which caps the upside. */
  dealPrice?: number | null;
};

export type EntryDecision = { ok: boolean; notional: number; effectiveScore: number; checks: Check[] };

export function decideEntry(x: EntryInput): EntryDecision {
  const r = x.rules;
  const checks: Check[] = [];
  const add = (rule: string, pass: boolean, detail: string) => checks.push({ rule, pass, detail });
  const eff = round2(clamp(x.confidence * x.trustWeight, 0, 1));

  add("Pilot running", x.inPilot && !r.trading_paused, r.trading_paused ? "Trading paused by Karthik's rule change" : x.inPilot ? `Trading day inside the pilot (to ${PILOT_END})` : "Outside the pilot window");
  add("Market open", x.marketOpen, x.marketOpen ? "US market is open" : "US market closed");
  const t0 = hm(r.entry_start_et), t1 = hm(r.entry_end_et);
  add("Entry window", x.nowEtMin >= t0 && x.nowEtMin <= t1 && x.minutesToClose >= 30, `New trades only ${r.entry_start_et}–${r.entry_end_et} ET (and ≥30 min before close)`);
  add("Long only", x.direction === "long", x.direction === "long" ? "Buy on good news" : `Direction "${x.direction}": no shorting, no trade`);
  add("Model confidence", x.confidence >= r.min_confidence, `${x.confidence.toFixed(2)} vs minimum ${r.min_confidence}`);
  add("Confidence × source trust", eff >= r.min_effective_score, `${x.confidence.toFixed(2)} × ${x.trustWeight.toFixed(2)} = ${eff.toFixed(2)} vs minimum ${r.min_effective_score}`);
  add("Ticker allowed", !r.blocked_tickers.includes(x.ticker) && (!r.allowed_tickers || r.allowed_tickers.includes(x.ticker)), r.blocked_tickers.includes(x.ticker) ? `${x.ticker} is blocked` : r.allowed_tickers && !r.allowed_tickers.includes(x.ticker) ? `${x.ticker} is not on the allowed list` : "Not restricted");
  const sec = (x.sector ?? "other").toLowerCase();
  add("Sector allowed", !r.blocked_sectors.includes(sec) && (!r.allowed_sectors || r.allowed_sectors.includes(sec)), `Sector: ${sec}`);
  add("Source allowed", !x.source || !(r.blocked_sources ?? []).includes(x.source), x.source ? `Source: ${x.source}` : "Source not given");
  add("Event type allowed", !r.blocked_event_types.includes(x.eventType), `Event: ${x.eventType}`);
  add("One trade per stock", !x.alreadyTrading, x.alreadyTrading ? `Already holding/ordering ${x.ticker}` : "No open trade in this stock");
  add("Tradable asset", !!x.asset && x.asset.tradable && x.asset.status === "active" && x.asset.fractionable && /NYSE|NASDAQ|ARCA|AMEX|BATS/i.test(x.asset.exchange),
    x.asset ? `${x.asset.exchange}, ${x.asset.status}${x.asset.tradable ? "" : ", not tradable"}${x.asset.fractionable ? "" : ", not fractionable"}` : "Asset not found");
  add("No penny stocks", (x.price ?? 0) >= r.min_price, x.price ? `Price $${x.price.toFixed(2)} vs minimum $${r.min_price}` : "No live price");
  const move = x.price && x.prevClose ? ((x.price - x.prevClose) / x.prevClose) * 100 : null;
  add("Not chasing", move === null || Math.abs(move) <= r.max_day_move_pct, move === null ? "No previous close (allowed)" : `Moved ${move.toFixed(1)}% today vs limit ${r.max_day_move_pct}%`);
  add("Open positions cap", x.openPositions < r.max_open_positions, `${x.openPositions} open vs cap ${r.max_open_positions}`);
  add("Daily trade pacing", x.entriesToday < r.max_new_trades_per_day, `${x.entriesToday} entries today vs cap ${r.max_new_trades_per_day}`);
  const dayPnl = x.dayStartEquity > 0 ? ((x.equity - x.dayStartEquity) / x.dayStartEquity) * 100 : 0;
  add("Daily loss brake", dayPnl > -r.max_daily_loss_pct, `Today ${dayPnl.toFixed(2)}% vs brake −${r.max_daily_loss_pct}%`);
  if (x.entriesLast30m !== undefined) add("Spread through the day", x.entriesLast30m < 2, `${x.entriesLast30m} buys in the last 30 min vs max 2: buying everything in one minute bets on that minute`);
  if (x.eventType === "acquisition_target" && x.dealPrice && x.price) {
    const room = ((x.dealPrice - x.price) / x.price) * 100;
    add("Room to the deal price", room >= r.stop_loss_pct, `Cash offer ${x.dealPrice.toFixed(2)} vs price ${x.price.toFixed(2)}: ${room.toFixed(1)}% upside left vs ${r.stop_loss_pct}% risked`);
  }
  if (x.linkCheck) add("News link opens", x.linkCheck.ok, x.linkCheck.detail);
  if (x.earningsCheck) add("No earnings before sell-by", x.earningsCheck.ok, x.earningsCheck.detail);
  if (x.sizeNote) add("Market stress (VIX)", true, x.sizeNote);

  // Sizing: the smallest of target size, room under the 10% cap (with a 0.5-point margin for price drift), and cash above the floor.
  const target = (r.target_position_pct / 100) * x.equity * (x.sizeMultiplier ?? 1);
  const capRoom = ((r.max_position_pct - 0.5) / 100) * x.equity - x.heldValue;
  const cashRoom = x.cash - (r.min_cash_pct / 100) * x.equity;
  const notional = Math.floor(Math.max(0, Math.min(target, capRoom, cashRoom)));
  add("10% cap after the buy", x.heldValue + notional <= (r.max_position_pct / 100) * x.equity, `$${(x.heldValue + notional).toFixed(0)} vs cap $${((r.max_position_pct / 100) * x.equity).toFixed(0)} (${r.max_position_pct}% of $${x.equity.toFixed(0)})`);
  add("Cash floor kept", cashRoom >= HARD.minOrderUsd && x.cash - notional >= (r.min_cash_pct / 100) * x.equity, `Cash $${x.cash.toFixed(0)}; after buy $${(x.cash - notional).toFixed(0)} vs floor $${((r.min_cash_pct / 100) * x.equity).toFixed(0)} (no margin)`);
  add("Order size", notional >= HARD.minOrderUsd, `$${notional} (target ${r.target_position_pct}% of equity)`);

  return { ok: checks.every((c) => c.pass), notional, effectiveScore: eff, checks };
}

// ------------------------------------------------------------------ exits

/**
 * The last trading day a position may still be held: entry day + (maxHold − 1) trading days, never past the
 * Friday of the entry's week (each rolling week ends with nothing held, so the brief's 14–18 Dec week is
 * complete on its own) and never past the pilot's end.
 */
export function deadlineFor(entryDate: string, tradingDays: string[], maxHold: number, pilotEnd: string = HARD.pilotEndDate): string {
  const weekEnd = weekOf(entryDate).end;
  if (weekEnd < pilotEnd) pilotEnd = weekEnd;
  const days = [...new Set(tradingDays)].sort();
  let i = days.indexOf(entryDate);
  if (i < 0) i = days.findIndex((d) => d > entryDate); // entered on a non-trading day: count from the next one
  if (i < 0) return entryDate < pilotEnd ? entryDate : pilotEnd;
  const d = days[Math.min(days.length - 1, i + Math.max(1, maxHold) - 1)];
  return d > pilotEnd ? (days.filter((x) => x <= pilotEnd).pop() ?? pilotEnd) : d;
}

export type ExitInput = {
  rules: Rules;
  entryPrice: number;
  price: number;
  today: string;
  deadline: string;
  nowEtMin: number;
  /** Minutes until today's close (from the broker's clock). */
  minutesToClose: number;
  thesisBroken?: string | null;
};

/** Sell window: the last 20 minutes of the deadline day, so a failed order still has many retries before the close. */
export const EXIT_BEFORE_CLOSE_MIN = 20;

export function decideExit(x: ExitInput): { reason: string; kind: "stop_loss" | "take_profit" | "time_limit" | "thesis_broken" } | null {
  const ret = ((x.price - x.entryPrice) / x.entryPrice) * 100;
  if (x.today > x.deadline) return { kind: "time_limit", reason: `Past its last allowed day (${x.deadline}); sold at once` };
  if (ret <= -x.rules.stop_loss_pct) return { kind: "stop_loss", reason: `Stop-loss: ${ret.toFixed(2)}% vs −${x.rules.stop_loss_pct}%` };
  if (ret >= x.rules.take_profit_pct) return { kind: "take_profit", reason: `Take-profit: +${ret.toFixed(2)}% vs +${x.rules.take_profit_pct}%` };
  if (x.thesisBroken) return { kind: "thesis_broken", reason: `Thesis broken: ${x.thesisBroken}` };
  if (x.today === x.deadline && x.minutesToClose <= EXIT_BEFORE_CLOSE_MIN)
    return { kind: "time_limit", reason: `3-trading-day limit: last allowed day ${x.deadline}, sold before the close` };
  return null;
}

/** If a winner has drifted above the cap, sell enough to bring it back to (cap − 1) points. Returns dollars to sell, or 0. */
export function trimAmount(marketValue: number, equity: number, rules: Rules): number {
  const cap = (rules.max_position_pct / 100) * equity;
  if (marketValue <= cap) return 0;
  const target = ((rules.max_position_pct - 1) / 100) * equity;
  return Math.ceil(marketValue - target);
}

// ------------------------------------------------------------------ trust

export type Trust = { alpha: number; beta: number; ema_ret: number; trades: number; wins: number; weight: number };
/** Prior of 5 wins / 5 losses: trust moves with a run of results, not with one trade (one −4.5% loss → about 0.87). */
export const NEW_TRUST: Trust = { alpha: 5, beta: 5, ema_ret: 0, trades: 0, wins: 0, weight: 1 };

/** Weight from a Beta(win, loss) posterior and an EMA of returns. 1.0 = neutral; a source that keeps losing falls toward 0.3. */
export function trustWeight(t: Pick<Trust, "alpha" | "beta" | "ema_ret">): number {
  const winRate = t.alpha / (t.alpha + t.beta);
  const retAdj = clamp(t.ema_ret * 5, -0.3, 0.3); // +2% average return → +0.1
  return round2(clamp(2 * winRate * (1 + retAdj), 0.3, 1.5));
}

/** Learn from one closed trade. pnlPct is in percent (e.g. 1.8 for +1.8%). */
export function updateTrust(t: Trust, pnlPct: number): Trust {
  const win = pnlPct > 0;
  const n = { ...t, alpha: t.alpha + (win ? 1 : 0), beta: t.beta + (win ? 0 : 1), ema_ret: round4(0.2 * (pnlPct / 100) + 0.8 * t.ema_ret), trades: t.trades + 1, wins: t.wins + (win ? 1 : 0) };
  return { ...n, weight: trustWeight(n) };
}
const round4 = (x: number) => Math.round(x * 10000) / 10000;
