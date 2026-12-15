// Time helpers. The market runs on US Eastern time; Anchorline reads in India time.

function parts(d: Date, tz: string) {
  const f = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false });
  const p = Object.fromEntries(f.formatToParts(d).map((x) => [x.type, x.value]));
  const hour = Number(p.hour) % 24;
  return { date: `${p.year}-${p.month}-${p.day}`, minutes: hour * 60 + Number(p.minute) };
}
export const et = (d: Date = new Date()) => parts(d, "America/New_York");
export const ist = (d: Date = new Date()) => parts(d, "Asia/Kolkata");

export const PILOT_START = "2026-12-14";
export const PILOT_END = "2026-12-18";
// The system went live for the US session of Tue 15 Dec (ET). Mon 14 Dec was missed: setup finished late.
export const LIVE_FROM = "2026-12-15";
export const MISSED_DAY_NOTE = "Live from the US session of Tue 15 Dec. Mon 14 Dec (the first day of the 14–18 Dec window) was missed because setup finished late; no trades were made that day.";
export const START_EQUITY = 100_000;

export function fmtIst(d: Date | string | null | undefined, withDate = true): string {
  if (!d) return "—";
  const x = new Date(d);
  return x.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", ...(withDate ? { day: "numeric", month: "short" } : {}), hour: "numeric", minute: "2-digit", hour12: true }) + " IST";
}
export function fmtDay(date: string): string {
  return new Date(`${date}T12:00:00Z`).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
}
export const usd = (n: number | null | undefined, dp = 0) =>
  n == null || !Number.isFinite(Number(n)) ? "—" : `${Number(n) < 0 ? "−" : ""}$${Math.abs(Number(n)).toLocaleString("en-US", { minimumFractionDigits: dp, maximumFractionDigits: dp })}`;
export const pct = (n: number | null | undefined, dp = 2, sign = true) =>
  n == null || !Number.isFinite(Number(n)) ? "—" : `${sign && Number(n) > 0 ? "+" : Number(n) < 0 ? "−" : ""}${Math.abs(Number(n)).toFixed(dp)}%`;
