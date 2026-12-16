import { Reveal } from "@/components/motion-kit";
import { Card, Empty, EquityChart, Pill } from "@/components/ui";
import { inr, insights } from "@/lib/insights";
import { overview } from "@/lib/queries";
import { db } from "@/lib/server";
import { BRIEF_WINDOW, fmtDay, MISSED_DAY_NOTE, pct, usd } from "@/lib/time";

export const dynamic = "force-dynamic";

const dash = (v: string | null) => v ?? "—";

export default async function Weeks() {
  const d = await db();
  const o = await overview(d);
  const i = await insights(d, o);
  return (
    <Reveal className="space-y-6">
      <div data-reveal>
        <div className="text-[11.5px] font-semibold uppercase tracking-[0.16em] text-brass">Weekly history</div>
        <h1 className="font-display text-[40px] leading-tight text-navy">Week by week</h1>
        <p className="max-w-3xl text-ink-2">
          The brief set the pilot at {fmtDay(BRIEF_WINDOW.start)}–{fmtDay(BRIEF_WINDOW.end)}. The system keeps running in rolling Monday–Friday weeks, and each week is judged on its own: same account, same rules, same numbers as the emails. {MISSED_DAY_NOTE}
        </p>
        <a href="/api/export/trades" className="mt-3 inline-block rounded-lg border border-line bg-paper px-3 py-1.5 text-[13px] text-navy hover:bg-ivory">Export all trades (CSV)</a>
      </div>

      <div data-reveal className="grid gap-6 lg:grid-cols-2">
        {i.weeks.map((w) => (
          <Card key={w.n} kicker={`Week ${w.n}${w.start === BRIEF_WINDOW.start ? " · the brief's window" : ""}`} title={`${fmtDay(w.start)} – ${fmtDay(w.end)}`} action={w.inProgress ? <Pill tone="live">in progress · {w.days} day{w.days === 1 ? "" : "s"} live</Pill> : <Pill tone="quiet">complete</Pill>}>
            <div className="flex flex-wrap items-baseline gap-x-3">
              <span className={`font-display text-[34px] tabular ${w.pnl >= 0 ? "text-up" : "text-down"}`}>{w.pnl >= 0 ? "+" : ""}{usd(w.pnl, 0)}</span>
              <span className="tabular text-ink-2">{pct(w.ret)}{i.fx ? ` · ${inr(w.pnl, i.fx)}` : ""}</span>
            </div>
            <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-2.5 text-[13px] sm:grid-cols-3">
              <Item k="Start → end" v={`${usd(w.startEq, 0)} → ${usd(w.endEq, 0)}`} />
              <Item k="S&P 500 same days" v={w.spy == null ? "—" : pct(w.spy)} />
              <Item k="Ahead of S&P 500" v={w.excess == null ? "—" : `${w.excess >= 0 ? "+" : ""}${w.excess.toFixed(2)} pts`} tone={w.excess} />
              <Item k="Opened / completed" v={`${w.opened} / ${w.completed}`} />
              <Item k="Win rate" v={w.winRate == null ? "—" : `${w.winRate.toFixed(0)}%`} />
              <Item k="Avg win / loss" v={`${w.avgWin == null ? "—" : usd(w.avgWin, 0)} / ${w.avgLoss == null ? "—" : usd(w.avgLoss, 0)}`} />
              <Item k="Best trade" v={dash(w.best ? `${w.best.ticker} ${pct(w.best.pnl_pct)}` : null)} />
              <Item k="Worst trade" v={dash(w.worst ? `${w.worst.ticker} ${pct(w.worst.pnl_pct)}` : null)} />
              <Item k="Worst fall in week" v={`${w.maxDD.toFixed(2)}%`} />
              <Item k="AI cost" v={`$${w.cost.toFixed(3)}`} />
              <Item k="Cost per completed trade" v={w.costPerTrade == null ? "—" : `$${w.costPerTrade.toFixed(3)}`} />
            </dl>
          </Card>
        ))}
      </div>

      <div data-reveal>
        <Card kicker="Whole run" title="Value against the $100,000 start">
          {o.snaps.length ? <EquityChart points={o.snaps} /> : <Empty title="The chart starts with the first snapshot" />}
          <p className="mt-2 text-[12.5px] text-ink-3">
            S&P 500 (SPY) over the same period: {i.bench.spyRet == null ? "not ready yet" : pct(i.bench.spyRet)}
            {i.bench.spyBase ? `, measured from the ${fmtDay(i.bench.spyBase.date)} close (IEX feed)` : ""}. Anchorline: {pct(i.bench.ourRet)}.
          </p>
        </Card>
      </div>
    </Reveal>
  );
}

function Item({ k, v, tone }: { k: string; v: string; tone?: number | null }) {
  return (
    <div>
      <dt className="text-[11px] uppercase tracking-[0.08em] text-ink-3">{k}</dt>
      <dd className={`tabular ${tone == null ? "text-ink" : tone >= 0 ? "text-up" : "text-down"}`}>{v}</dd>
    </div>
  );
}
