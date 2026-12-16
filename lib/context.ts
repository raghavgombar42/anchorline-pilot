// Market context from two free APIs. Both are optional: with no key the check is skipped and the
// dashboard says so. Neither can create a trade; they can only stop or shrink one.
//
// • Finnhub earnings calendar (FINNHUB_API_KEY): don't buy a stock that reports earnings before
//   its sell-by date. A result the news didn't cover could swing it either way.
// • FRED VIXCLS, the CBOE volatility index (FRED_API_KEY): when markets are stressed (VIX ≥ 30)
//   new positions are half size.

export const finnhubOn = () => !!process.env.FINNHUB_API_KEY?.trim();
export const fredOn = () => !!process.env.FRED_API_KEY?.trim();

export const VIX_STRESS = 30;

export type Earnings = { date: string; hour: string } | null;

/** Pure: does a known earnings date fall inside the hold? Exported for tests. */
export function earningsClash(e: Earnings, today: string, sellBy: string): { ok: boolean; detail: string } {
  if (!e) return { ok: true, detail: `No earnings date from today to sell-by ${sellBy} (Finnhub)` };
  const after = e.date > today || (e.date === today && /amc/i.test(e.hour));
  if (after && e.date <= sellBy) return { ok: false, detail: `Reports earnings ${e.date}${e.hour ? ` (${e.hour})` : ""}, before sell-by ${sellBy}: an unread result could swing the price (Finnhub)` };
  return { ok: true, detail: `Next earnings ${e.date}: outside the hold to ${sellBy} (Finnhub)` };
}

/** Next earnings date for a ticker from today to `to`, or null. Throws on API failure. */
export async function nextEarnings(ticker: string, from: string, to: string): Promise<Earnings> {
  const u = `https://finnhub.io/api/v1/calendar/earnings?from=${from}&to=${to}&symbol=${encodeURIComponent(ticker)}`;
  const res = await fetch(u, { headers: { "X-Finnhub-Token": String(process.env.FINNHUB_API_KEY).trim() }, signal: AbortSignal.timeout(6000), cache: "no-store" });
  if (!res.ok) throw new Error(`Finnhub HTTP ${res.status}`);
  const j = (await res.json()) as { earningsCalendar?: { date: string; hour?: string; symbol: string }[] };
  const rows = (j.earningsCalendar ?? []).filter((r) => r.symbol === ticker && r.date >= from).sort((a, b) => a.date.localeCompare(b.date));
  return rows[0] ? { date: rows[0].date, hour: rows[0].hour ?? "" } : null;
}

/** Latest VIX close from FRED, or throws. */
export async function latestVix(): Promise<{ value: number; date: string }> {
  const u = `https://api.stlouisfed.org/fred/series/observations?series_id=VIXCLS&file_type=json&sort_order=desc&limit=10&api_key=${encodeURIComponent(String(process.env.FRED_API_KEY).trim())}`;
  const res = await fetch(u, { signal: AbortSignal.timeout(6000), cache: "no-store" });
  if (!res.ok) throw new Error(`FRED HTTP ${res.status}`);
  const j = (await res.json()) as { observations?: { date: string; value: string }[] };
  const o = (j.observations ?? []).find((x) => x.value !== "." && !isNaN(Number(x.value)));
  if (!o) throw new Error("FRED: no VIX value");
  return { value: Number(o.value), date: o.date };
}

/** Pure: size multiplier from VIX. */
export function vixSizing(v: { value: number; date: string } | null): { mult: number; detail: string } {
  if (!v) return { mult: 1, detail: "VIX not available: normal size" };
  return v.value >= VIX_STRESS
    ? { mult: 0.5, detail: `VIX ${v.value.toFixed(1)} (${v.date}) ≥ ${VIX_STRESS}: stressed market, half-size position (FRED)` }
    : { mult: 1, detail: `VIX ${v.value.toFixed(1)} (${v.date}) < ${VIX_STRESS}: normal size (FRED)` };
}
