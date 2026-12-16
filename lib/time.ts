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
// Rolling weeks (Raghav, 16 Dec): the brief's window was 14–18 Dec; the submission deadline moved to 16 Dec, so the
// system keeps running week by week to the last trading day of 2026. Weekly history shows each week separately.
export const PILOT_END = process.env.PILOT_END || "2026-12-31";
export const BRIEF_WINDOW = { start: "2026-12-14", end: "2026-12-18" } as const;

/** Monday-to-Friday week buckets from the pilot start. */
export function weekOf(date: string): { n: number; start: string; end: string } {
  const d0 = Date.UTC(2026, 11, 14);
  const [y, m, d] = date.split("-").map(Number);
  const n = Math.floor((Date.UTC(y, m - 1, d) - d0) / (7 * 86400_000)) + 1;
  const s = new Date(d0 + (n - 1) * 7 * 86400_000), e = new Date(s.getTime() + 4 * 86400_000);
  return { n, start: s.toISOString().slice(0, 10), end: e.toISOString().slice(0, 10) };
}
// The system went live for the US session of Tue 15 Dec (ET). Mon 14 Dec was missed: setup finished late.
export const LIVE_FROM = "2026-12-15";
export const MISSED_DAY_NOTE = "Live from the US session of Tue 15 Dec. Mon 14 Dec (the first day of the brief's 14–18 Dec window) was missed because setup finished late; no trades were made that day. The pilot then runs in rolling weeks.";
export const START_EQUITY = 100_000;

/** The instant a US Eastern wall-clock time happens on a date (handles EST/EDT). */
export function etAt(date: string, hhmm = "04:00"): Date {
  const [h, m] = hhmm.split(":").map(Number);
  for (const off of [5, 4]) {
    const d = new Date(`${date}T${String(h + off).padStart(2, "0")}:${String(m).padStart(2, "0")}:00Z`);
    const p = et(d);
    if (p.date === date && p.minutes === h * 60 + m) return d;
  }
  return new Date(`${date}T${String(h + 5).padStart(2, "0")}:${String(m).padStart(2, "0")}:00Z`);
}

/** Next calendar date. */
export const nextDate = (date: string) => new Date(Date.parse(date) + 86400_000).toISOString().slice(0, 10);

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
