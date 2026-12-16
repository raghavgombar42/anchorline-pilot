// Alpaca, PAPER ONLY. The trading URL is a constant, not configuration: there is no way to point
// this build at a live account. The key is checked too (paper key IDs start "PK"; live ones "AK"),
// and the account number must start "PA" (paper) before any order is sent.

export const ALPACA_TRADING = "https://paper-api.alpaca.markets" as const;
export const ALPACA_DATA = "https://data.alpaca.markets" as const;

export class PaperGuardError extends Error {}

export function alpacaConfigured() {
  return !!(process.env.ALPACA_KEY_ID && process.env.ALPACA_SECRET_KEY);
}

export function assertPaperKey(keyId = process.env.ALPACA_KEY_ID ?? "") {
  const k = keyId.trim();
  if (!k) throw new PaperGuardError("ALPACA_KEY_ID is not set");
  if (!/^PK/i.test(k)) throw new PaperGuardError("Alpaca key does not look like a PAPER key (paper keys start with PK). Refusing to start.");
  if (!ALPACA_TRADING.startsWith("https://paper-api.")) throw new PaperGuardError("Trading URL is not the paper endpoint. Refusing to start.");
}

function headers() {
  assertPaperKey();
  return {
    "APCA-API-KEY-ID": String(process.env.ALPACA_KEY_ID).trim(),
    "APCA-API-SECRET-KEY": String(process.env.ALPACA_SECRET_KEY).trim(),
    "Content-Type": "application/json",
  };
}

export class AlpacaError extends Error {
  constructor(public status: number, message: string, public body?: any) {
    super(message);
  }
}

async function call<T = any>(base: string, path: string, init: RequestInit & { timeoutMs?: number } = {}): Promise<T> {
  const res = await fetch(`${base}${path}`, { ...init, headers: { ...headers(), ...(init.headers ?? {}) }, signal: AbortSignal.timeout(init.timeoutMs ?? 10_000), cache: "no-store" });
  const text = await res.text();
  let body: any = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  if (!res.ok) throw new AlpacaError(res.status, `Alpaca ${init.method ?? "GET"} ${path.split("?")[0]} → HTTP ${res.status}: ${(body?.message ?? String(text)).slice(0, 200)}`, body);
  return body as T;
}
const trade = <T = any>(p: string, i?: RequestInit) => call<T>(ALPACA_TRADING, p, i);
const data = <T = any>(p: string, i?: RequestInit) => call<T>(ALPACA_DATA, p, i);

export type Account = { account_number: string; status: string; equity: string; last_equity: string; cash: string; buying_power: string; long_market_value: string; trading_blocked: boolean; shorting_enabled: boolean; multiplier: string };
export type Position = { symbol: string; qty: string; avg_entry_price: string; market_value: string; current_price: string; lastday_price: string; unrealized_pl: string; unrealized_plpc: string; side: string };
export type Order = { id: string; client_order_id: string; symbol: string; side: string; status: string; notional: string | null; qty: string | null; filled_qty: string; filled_avg_price: string | null; filled_at: string | null; submitted_at: string; created_at: string };
export type Clock = { timestamp: string; is_open: boolean; next_open: string; next_close: string };
export type CalDay = { date: string; open: string; close: string };

let paperChecked = false;
export async function account(): Promise<Account> {
  const a = await trade<Account>("/v2/account");
  if (!/^PA/i.test(a.account_number)) throw new PaperGuardError(`Account ${a.account_number.slice(0, 2)}… is not a paper account. Refusing to trade.`);
  paperChecked = true;
  return a;
}
export type AccountConfig = { max_margin_multiplier: string; no_shorting: boolean; dtbp_check?: string; trade_confirm_email?: string };
/** Account-level guard: margin multiplier 1 (no borrowing) and shorting disabled, set on the paper account itself. */
export const accountConfig = () => trade<AccountConfig>("/v2/account/configurations");
export async function lockAccount(): Promise<AccountConfig> {
  await account(); // paper check first
  return trade<AccountConfig>("/v2/account/configurations", { method: "PATCH", body: JSON.stringify({ max_margin_multiplier: "1", no_shorting: true }) });
}
export const clock = () => trade<Clock>("/v2/clock");
export const calendar = (start: string, end: string) => trade<CalDay[]>(`/v2/calendar?start=${start}&end=${end}`);
export const positions = () => trade<Position[]>("/v2/positions");
export const asset = (symbol: string) => trade<{ symbol: string; tradable: boolean; fractionable: boolean; status: string; exchange: string; name: string }>(`/v2/assets/${encodeURIComponent(symbol)}`);
export const orders = (status: "open" | "closed" | "all" = "all", limit = 200) => trade<Order[]>(`/v2/orders?status=${status}&limit=${limit}&direction=desc`);

export async function orderByClientId(clientId: string): Promise<Order | null> {
  try {
    return await trade<Order>(`/v2/orders:by_client_order_id?client_order_id=${encodeURIComponent(clientId)}`);
  } catch (e) {
    if (e instanceof AlpacaError && e.status === 404) return null;
    throw e;
  }
}

/** Submit a market order with our own idempotency key. If that key was already used, return the existing order instead. */
export async function submitOrder(o: { symbol: string; side: "buy" | "sell"; notional?: number; qty?: number; clientId: string }): Promise<Order> {
  if (!paperChecked) await account(); // refuse before the first order if this isn't a paper account
  if (o.side === "sell" && !o.qty && !o.notional) throw new Error("sell needs qty or notional");
  const existing = await orderByClientId(o.clientId);
  if (existing) return existing;
  const body: Record<string, unknown> = { symbol: o.symbol, side: o.side, type: "market", time_in_force: "day", client_order_id: o.clientId };
  if (o.notional) body.notional = o.notional.toFixed(2);
  else body.qty = String(o.qty);
  try {
    return await trade<Order>("/v2/orders", { method: "POST", body: JSON.stringify(body) });
  } catch (e) {
    // Two ticks racing on the same key: Alpaca rejects the second; fetch the first.
    if (e instanceof AlpacaError && /client_order_id/i.test(e.message)) {
      const again = await orderByClientId(o.clientId);
      if (again) return again;
    }
    throw e;
  }
}

export type Snapshot = { price: number | null; prevClose: number | null; dayVolume: number | null };
export async function snapshots(symbols: string[]): Promise<Record<string, Snapshot>> {
  const out: Record<string, Snapshot> = {};
  if (!symbols.length) return out;
  const j = await data<Record<string, any>>(`/v2/stocks/snapshots?symbols=${symbols.map(encodeURIComponent).join(",")}&feed=iex`);
  for (const s of symbols) {
    const x = j?.[s];
    if (!x) continue;
    out[s] = {
      price: Number(x.latestTrade?.p ?? x.minuteBar?.c ?? x.dailyBar?.c) || null,
      prevClose: Number(x.prevDailyBar?.c) || null,
      dayVolume: Number(x.dailyBar?.v) || null,
    };
  }
  return out;
}

/** Daily closing prices (IEX feed), oldest first. Used for the S&P 500 (SPY) benchmark. */
export async function dailyBars(symbol: string, start: string): Promise<{ date: string; open: number; close: number }[]> {
  const j = await data<{ bars?: { t: string; o: number; c: number }[] }>(`/v2/stocks/${encodeURIComponent(symbol)}/bars?timeframe=1Day&start=${start}&feed=iex&limit=60&adjustment=raw`);
  return (j?.bars ?? []).map((b) => ({ date: b.t.slice(0, 10), open: Number(b.o), close: Number(b.c) }));
}

export type AlpacaNews = { id: number; headline: string; summary: string; url: string; symbols: string[]; source: string; author: string; created_at: string; updated_at: string };
export async function news(sinceIso: string, limit = 50): Promise<AlpacaNews[]> {
  const j = await data<{ news: AlpacaNews[] }>(`/v1beta1/news?start=${encodeURIComponent(sinceIso)}&limit=${limit}&sort=desc&exclude_contentless=false`);
  return j?.news ?? [];
}
