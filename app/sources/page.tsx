import { Reveal } from "@/components/motion-kit";
import { Card, Pill } from "@/components/ui";
import { SOURCES } from "@/lib/news";
import { overview } from "@/lib/queries";
import { db } from "@/lib/server";
import { fmtIst } from "@/lib/time";
import { finnhubOn, fredOn, VIX_STRESS } from "@/lib/context";
import { KNOWN_BAD_LINK_DOMAINS } from "@/lib/links";

export const dynamic = "force-dynamic";

// Why these sources, how trust in each is learned, and what was considered and left out.
const NOT_USED: [string, string][] = [
  ["X / Twitter and Reddit", "Rumour and opinion move faster than facts there, and the free API access needed to read them reliably isn't available. A trade needs a link anyone can open and check."],
  ["Yahoo Finance and Google Finance pages", "No official free API; scraping breaks without warning and the pages mostly repeat wire stories already covered."],
  ["SEC EDGAR 8-K filings", "Primary and free, but the live feed only lists item numbers (e.g. \"Item 2.02\"), not what happened; the facts are in the company's press release, which the three wires above already carry at the same moment."],
  ["NewsAPI, Alpha Vantage news", "Free tiers are delayed or capped (Alpha Vantage: 25 calls a day), too little for a minute-by-minute desk."],
  ["Paid terminals and newsletters", "The brief allows free tiers only."],
  ["Analyst price-target notes", "Opinions, not events. The AI is told to treat them as no-trade unless the note carries new facts."],
];

const tier = (w: number) => (w >= 1.15 ? { l: "trusted", t: "up" as const } : w <= 0.75 ? { l: "probation", t: "down" as const } : { l: "neutral", t: "quiet" as const });

export default async function Sources() {
  const d = await db();
  const o = await overview(d);
  const perSource = await d.q(`select source, count(*)::int stories, count(*) filter (where status = 'read')::int read, max(published_at) latest from al_stories group by source`);
  const sig = await d.q(`select source, count(*)::int signals, count(*) filter (where status = 'traded')::int traded from al_signals group by source`);
  const by = <T extends { source: string }>(rows: T[], k: string) => rows.find((r) => r.source === k);
  return (
    <Reveal className="space-y-6">
      <div data-reveal>
        <div className="text-[11.5px] font-semibold uppercase tracking-[0.16em] text-brass">Sources</div>
        <h1 className="font-display text-[40px] leading-tight text-navy">Where the news comes from, and how far it is trusted</h1>
        <p className="max-w-3xl text-ink-2">The system follows four free sources that give a public link for every story. Each starts neutral (trust 1.0). After every closed trade, its source gains trust on a win and loses it on a loss (a Beta win/loss count plus a running average of returns), bounded between 0.3 and 1.5. A buy needs AI confidence × source trust to clear the bar, so a source that keeps losing has to bring stronger stories.</p>
      </div>
      <div data-reveal>
        <Card kicker="Trust ledger" title="Sources followed">
          <div className="-mx-5 overflow-x-auto sm:-mx-6">
            <table className="w-full min-w-[820px] text-[13px]">
              <thead><tr className="border-y border-line bg-ivory/70 text-left text-[11px] uppercase tracking-[0.09em] text-ink-3"><th className="py-2 pl-5 sm:pl-6">Source</th><th>Why it is followed</th><th className="text-right">Stories</th><th className="text-right">Flagged</th><th className="text-right">Trades · won</th><th className="text-right">Trust</th><th className="pr-5 sm:pr-6">Status</th></tr></thead>
              <tbody>
                {Object.entries(SOURCES).map(([k, s]) => {
                  const t = o.trust.find((x) => x.source === k);
                  const w = t ? Number(t.weight) : 1;
                  const st = by(perSource as { source: string; stories: number; read: number; latest: string }[], k);
                  const sg = by(sig as { source: string; signals: number; traded: number }[], k);
                  return (
                    <tr key={k} className="border-b border-line align-top">
                      <td className="py-2.5 pl-5 font-medium text-ink sm:pl-6">{s.label}<div className="text-[11.5px] font-normal text-ink-3">latest {st?.latest ? fmtIst(st.latest) : "—"}</div></td>
                      <td className="max-w-[360px] pr-3 text-ink-2">{s.why}</td>
                      <td className="pr-3 text-right tabular">{st?.stories ?? 0}</td>
                      <td className="pr-3 text-right tabular">{sg?.signals ?? 0}</td>
                      <td className="pr-3 text-right tabular">{t ? `${t.trades} · ${t.wins}` : "0 · 0"}</td>
                      <td className="pr-3 text-right font-mono tabular">{w.toFixed(2)}</td>
                      <td className="pr-5 sm:pr-6"><Pill tone={tier(w).t}>{t && Number(t.trades) ? tier(w).l : "neutral (no trades yet)"}</Pill></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
      <div data-reveal>
        <Card kicker="Context feeds" title="Data that can stop or shrink a trade, never start one">
          <ul className="divide-y divide-line text-[13.5px]">
            <li className="grid gap-1 py-2.5 sm:grid-cols-[240px_1fr_auto]"><b className="text-ink">Link check (every buy)</b><span className="text-ink-2">Before a buy, the news link is opened like a reader's browser would: it must load (HTTP 2xx) and be in English. A publisher that refuses readers is remembered and skipped. Seeded from the 16 Dec audit: {Object.keys(KNOWN_BAD_LINK_DOMAINS).join(", ")}.</span><Pill tone="up">on</Pill></li>
            <li className="grid gap-1 py-2.5 sm:grid-cols-[240px_1fr_auto]"><b className="text-ink">Finnhub earnings calendar</b><span className="text-ink-2">No buy if the company reports earnings before the sell-by date: a result the news didn&apos;t cover could swing it either way.</span><Pill tone={finnhubOn() ? "up" : "quiet"}>{finnhubOn() ? "on" : "no key yet"}</Pill></li>
            <li className="grid gap-1 py-2.5 sm:grid-cols-[240px_1fr_auto]"><b className="text-ink">FRED · VIX (CBOE volatility index)</b><span className="text-ink-2">When VIX closes at {VIX_STRESS} or above, markets are stressed and every new position is half size.</span><Pill tone={fredOn() ? "up" : "quiet"}>{fredOn() ? "on" : "no key yet"}</Pill></li>
            <li className="grid gap-1 py-2.5 sm:grid-cols-[240px_1fr_auto]"><b className="text-ink">Frankfurter (ECB) USD→INR</b><span className="text-ink-2">Shows every figure in rupees for the family and Mr Anand.</span><Pill tone="up">on</Pill></li>
          </ul>
        </Card>
      </div>
      <div data-reveal>
        <Card kicker="Considered, not used" title="What was left out, and why">
          <ul className="divide-y divide-line">
            {NOT_USED.map(([n, why]) => <li key={n} className="grid gap-1 py-2.5 sm:grid-cols-[240px_1fr]"><b className="text-[13.5px] text-ink">{n}</b><span className="text-[13.5px] text-ink-2">{why}</span></li>)}
          </ul>
        </Card>
      </div>
    </Reveal>
  );
}
