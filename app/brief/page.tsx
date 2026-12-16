import Link from "next/link";
import { Reveal } from "@/components/motion-kit";
import { Card, Empty, Pill } from "@/components/ui";
import * as alp from "@/lib/alpaca";
import { SOURCES } from "@/lib/news";
import { overview } from "@/lib/queries";
import { db } from "@/lib/server";
import { et, fmtDay, fmtIst, pct } from "@/lib/time";

export const dynamic = "force-dynamic";

// The pre-market brief: what the system read overnight and what today's session will act on.
export default async function Brief() {
  const d = await db();
  const o = await overview(d);
  const since = new Date(Date.now() - 18 * 3600_000);
  const [counts] = await d.q(`select count(*)::int fetched, count(*) filter (where status = 'read')::int read, count(*) filter (where status = 'no_ticker')::int no_ticker from al_stories where fetched_at > $1`, [since]);
  const ideas = await d.q(
    `select s.ticker, s.event_type, s.confidence::float confidence, s.effective_score::float score, s.status, s.decision, s.source, s.thesis, s.created_at, st.headline, st.url
       from al_signals s join al_stories st on st.id = s.story_id where s.created_at > $1 order by s.confidence desc, s.created_at desc limit 12`,
    [since],
  );
  const clock = await alp.clock().catch(() => null);
  const spy = await alp.dailyBars("SPY", new Date(Date.now() - 12 * 86400_000).toISOString().slice(0, 10)).catch(() => []);
  const spy5 = spy.slice(-6);
  const spyDay = spy5.length >= 2 ? ((spy5[spy5.length - 1].close - spy5[spy5.length - 2].close) / spy5[spy5.length - 2].close) * 100 : null;
  const spyWeek = spy5.length >= 2 ? ((spy5[spy5.length - 1].close - spy5[0].close) / spy5[0].close) * 100 : null;
  const sessionDay = clock?.is_open ? et().date : clock ? et(new Date(clock.next_open)).date : o.calendar.today;
  const sellToday = o.trades.filter((t) => t.status !== "closed" && t.deadline_date && t.deadline_date <= sessionDay);
  const holding = o.trades.filter((t) => t.status !== "closed");
  return (
    <Reveal className="space-y-6">
      <div data-reveal>
        <div className="text-[11.5px] font-semibold uppercase tracking-[0.16em] text-brass">Pre-market brief</div>
        <h1 className="font-display text-[40px] leading-tight text-navy">Before the {fmtDay(sessionDay)} session</h1>
        <p className="max-w-3xl text-ink-2">
          {clock?.is_open ? "The US market is open now." : clock ? `The US market opens at ${fmtIst(clock.next_open)} IST.` : ""} The same summary goes out by email at about 7:30 pm IST. AI only read the news below; whether anything is bought is decided by the rule checks at the moment of entry.
        </p>
      </div>
      <div data-reveal className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile k="Stories fetched (18 h)" v={`${counts?.fetched ?? 0}`} s={`${counts?.read ?? 0} read by AI · ${counts?.no_ticker ?? 0} had no US ticker`} />
        <Tile k="Possible buys flagged" v={`${ideas.length}`} s="each still has to pass every check" />
        <Tile k="S&P 500 last session" v={spyDay == null ? "—" : pct(spyDay)} s={spyWeek == null ? "SPY, IEX feed" : `5 sessions ${pct(spyWeek)}`} />
        <Tile k="Positions to sell" v={`${sellToday.length}`} s={`${holding.length} held now · 3-day limit`} />
      </div>
      <div data-reveal className="grid gap-6 lg:grid-cols-[1.5fr_1fr]">
        <Card kicker="Ranked by AI confidence" title="What the news flagged overnight">
          {!ideas.length ? (
            <Empty title="Nothing flagged in the last 18 hours">A story becomes a possible buy only when it names a US-listed company and describes a concrete event.</Empty>
          ) : (
            <ol className="divide-y divide-line">
              {ideas.map((x, n) => (
                <li key={`${x.ticker}-${n}`} className="flex gap-3 py-3">
                  <span className="w-5 shrink-0 tabular text-ink-3">{n + 1}</span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2"><b className="font-mono text-navy">{x.ticker}</b><Pill tone="quiet">{String(x.event_type).replace(/_/g, " ")}</Pill><span className="text-[12px] text-ink-3">confidence {Number(x.confidence).toFixed(2)}{x.score != null ? ` · score ${Number(x.score).toFixed(2)}` : ""}</span></div>
                    <a href={x.url} target="_blank" rel="noreferrer" className="mt-0.5 block text-[13.5px] text-ink hover:underline">{x.headline}</a>
                    <div className="text-[12px] text-ink-3">{SOURCES[x.source]?.label ?? x.source} · {fmtIst(x.created_at)} · {x.status}{x.decision ? `: ${String(x.decision).slice(0, 120)}` : ""}</div>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </Card>
        <Card kicker="3-trading-day rule" title="Positions due to be sold">
          {!holding.length ? (
            <Empty title="No positions held">Nothing to sell today.</Empty>
          ) : (
            <ul className="space-y-2 text-[13.5px]">
              {holding.map((t) => (
                <li key={t.id} className="flex items-center justify-between gap-2">
                  <Link href={`/trade/${t.id}`} className="font-mono font-semibold text-navy hover:underline">{t.ticker}</Link>
                  <span className="text-ink-3">sell by {t.deadline_date}</span>
                  {t.deadline_date && t.deadline_date <= sessionDay ? <Pill tone="warn">today</Pill> : <Pill tone="quiet">later</Pill>}
                </li>
              ))}
            </ul>
          )}
          <p className="mt-3 border-t border-line pt-3 text-[12.5px] text-ink-3">Positions due today are sold in the last 20 minutes before the close at the latest; stop-loss and take-profit can sell them earlier.</p>
        </Card>
      </div>
    </Reveal>
  );
}

function Tile({ k, v, s }: { k: string; v: string; s: string }) {
  return (
    <div className="rounded-2xl border border-line bg-paper p-4 shadow-[var(--shadow-card)]">
      <div className="text-[11px] uppercase tracking-[0.1em] text-ink-3">{k}</div>
      <div className="mt-1 font-display text-[28px] leading-tight text-navy tabular">{v}</div>
      <div className="text-[12px] text-ink-3">{s}</div>
    </div>
  );
}
