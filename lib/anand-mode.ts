import * as alp from "./alpaca";
import type { Db } from "./db";
import { J } from "./db";
import { et, LIVE_FROM } from "./time";

// "Anand mode": what Mr Anand's idea (everything into the day's hottest story) would have done.
// Never traded. For each live session, the long signal the AI rated most confident is "bought" at that
// day's open and "sold" at its close, all-in, next to the S&P 500 and the real portfolio.

export type AnandDay = { date: string; ticker: string | null; confidence: number | null; headline: string | null; url: string | null; ret: number | null; spy: number | null; note: string };

const sessionOf = (at: Date, days: string[]) => {
  const e = et(at);
  const open = days.includes(e.date) && e.minutes < 16 * 60;
  return open ? e.date : days.find((d) => d > e.date) ?? null;
};

export async function anandMode(db: Db, tradingDays: string[], today: string): Promise<{ days: AnandDay[]; compound: number | null; spyCompound: number | null }> {
  const days = tradingDays.filter((d) => d >= LIVE_FROM && d <= today);
  const sigs = await db.q(
    `select s.ticker, s.confidence::float c, s.created_at, st.headline, st.url from al_signals s join al_stories st on st.id = s.story_id
      where s.direction = 'long' and s.created_at > $1 order by s.confidence desc, s.created_at`,
    [new Date(Date.parse(`${LIVE_FROM}T00:00:00Z`) - 3 * 86400_000)],
  );
  const out: AnandDay[] = [];
  for (const d of days) {
    const cached = await db.q(`select v from al_kv where k = $1`, [`anand:${d}`]);
    if (cached.length) { out.push(J(cached[0].v)); continue; }
    const closed = d < today || (d === today && et().minutes >= 16 * 60 + 5);
    const picks = sigs.filter((s) => sessionOf(new Date(s.created_at), tradingDays) === d).slice(0, 5);
    let row: AnandDay = { date: d, ticker: null, confidence: null, headline: null, url: null, ret: null, spy: null, note: picks.length ? "no US price data for the top ideas" : "no idea flagged for this session" };
    if (!closed) row.note = "session not finished yet";
    else {
      const spyBar = (await alp.dailyBars("SPY", d).catch(() => [])).find((b) => b.date === d);
      for (const p of picks) {
        const bar = (await alp.dailyBars(String(p.ticker), d).catch(() => [])).find((b) => b.date === d);
        if (!bar || !bar.open) continue;
        row = { date: d, ticker: String(p.ticker), confidence: Number(p.c), headline: String(p.headline), url: String(p.url), ret: ((bar.close - bar.open) / bar.open) * 100, spy: spyBar ? ((spyBar.close - spyBar.open) / spyBar.open) * 100 : null, note: "open → close, 100% in one stock" };
        break;
      }
      await db.q(`insert into al_kv (k, v, at) values ($1, $2::text::jsonb, now()) on conflict (k) do update set v = excluded.v, at = now()`, [`anand:${d}`, JSON.stringify(row)]);
    }
    out.push(row);
  }
  const done = out.filter((r) => r.ret != null);
  const comp = (xs: number[]) => (xs.length ? (xs.reduce((m, r) => m * (1 + r / 100), 1) - 1) * 100 : null);
  return { days: out, compound: comp(done.map((r) => r.ret!)), spyCompound: comp(done.filter((r) => r.spy != null).map((r) => r.spy!)) };
}
