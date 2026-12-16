import { Reveal } from "@/components/motion-kit";
import { Card, EquityChart, Pct, Pill, Progress20, Stat } from "@/components/ui";
import { overview } from "@/lib/queries";
import { anandMode } from "@/lib/anand-mode";
import { inr, insights } from "@/lib/insights";
import { ReadinessCard } from "@/components/insight-cards";
import { db } from "@/lib/server";
import { pct, usd } from "@/lib/time";

export const dynamic = "force-dynamic";

export default async function AnandView() {
  const d = await db();
  const o = await overview(d);
  const i = await insights(d, o);
  const am = await anandMode(d, o.calendar.tradingDays, o.calendar.today).catch(() => ({ days: [], compound: null, spyCompound: null }));
  const s = o.stats;
  const risks = [
    { ok: s.maxWeight <= o.rules.max_position_pct, label: `Largest single stock ${s.maxWeight.toFixed(1)}% (limit ${o.rules.max_position_pct}%)` },
    { ok: s.cashPct >= o.rules.min_cash_pct - 0.5, label: `Cash ${s.cashPct.toFixed(0)}% (floor ${o.rules.min_cash_pct}%), no margin` },
    { ok: o.trades.every((t) => t.status !== "open" || !t.deadline_date || t.deadline_date >= o.calendar.today), label: "Every holding within its 3-trading-day limit" },
    { ok: o.lastTickAge != null && o.lastTickAge < 240, label: o.lastTickAge == null ? "System clock not started" : `System running (last check ${o.lastTickAge < 90 ? `${o.lastTickAge}s` : `${Math.round(o.lastTickAge / 60)} min`} ago)` },
  ];
  const allOk = risks.every((r) => r.ok);
  return (
    <Reveal className="space-y-6">
      <div data-reveal className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="text-[11.5px] font-medium uppercase tracking-[0.16em] text-brass">Mr Anand · owner · summary</div>
          <h1 className="mt-1 font-display text-[40px] leading-tight text-navy">How the pilot is doing</h1>
        </div>
        <Pill tone={allOk ? "up" : "warn"}>{allOk ? "Risk: all limits respected" : "Risk: check the items below"}</Pill>
      </div>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        <Stat label="Portfolio value" value={usd(s.equity, 0)} sub={`started at $100,000${i.fx ? ` · ${inr(s.equity, i.fx)}` : ""}`} />
        <Stat label="Return" value={pct(s.ret)} tone={s.ret > 0 ? "up" : s.ret < 0 ? "down" : "plain"} sub={`${usd(s.equity - 100000, 0)} so far`} />
        <Stat label="vs S&P 500" value={i.bench.excess == null ? "—" : `${i.bench.excess >= 0 ? "+" : ""}${i.bench.excess.toFixed(2)} pts`} tone={i.bench.excess == null ? "plain" : i.bench.excess >= 0 ? "up" : "down"} sub={i.bench.spyRet == null ? "benchmark starting" : `S&P 500 ${pct(i.bench.spyRet)} same period`} />
        <Stat label="Win rate" value={s.winRate == null ? "—" : `${s.winRate.toFixed(0)}%`} sub={`${s.wins} of ${s.done} closed trades made money`} />
        <Stat label="Trades done" value={`${s.done} / 20`} sub={`${s.open} open now`} />
      </div>
      <div className="grid gap-6 lg:grid-cols-[1.6fr_1fr]">
        <Card kicker="Portfolio" title="Value over the pilot"><EquityChart points={o.snaps} height={240} /></Card>
        <div className="space-y-6">
          <Card kicker="Progress" title="Toward 20 completed trades"><Progress20 done={s.done} open={s.open} /></Card>
          <Card kicker="Best and worst" title="Closed trades">
            <dl className="space-y-2 text-[14px]">
              <div className="flex justify-between"><dt>Best</dt><dd>{s.best ? <><b className="font-mono">{s.best.ticker}</b> <Pct v={s.best.pnl_pct} /></> : "—"}</dd></div>
              <div className="flex justify-between"><dt>Worst</dt><dd>{s.worst ? <><b className="font-mono">{s.worst.ticker}</b> <Pct v={s.worst.pnl_pct} /></> : "—"}</dd></div>
            </dl>
          </Card>
        </div>
      </div>
      <div className="grid gap-6 lg:grid-cols-[1fr_1.3fr]">
        <ReadinessCard i={i} />
        <Card kicker="Anand mode · never traded" title="What if everything went into the day's hottest story?">
          <p className="text-[13px] text-ink-2">Each session, the news idea the AI was most confident about, bought with 100% of the money at the open and sold at the close. Shown only to compare with the real, rule-bound portfolio.</p>
          <div className="-mx-5 mt-3 overflow-x-auto sm:-mx-6">
            <table className="w-full min-w-[460px] text-[13px]">
              <thead><tr className="border-y border-line bg-ivory/70 text-left text-[11px] uppercase tracking-[0.09em] text-ink-3"><th className="py-2 pl-5 sm:pl-6">Session</th><th>Hottest idea</th><th className="text-right">All-in return</th><th className="pr-5 text-right sm:pr-6">S&amp;P 500</th></tr></thead>
              <tbody>
                {am.days.map((r) => (
                  <tr key={r.date} className="border-b border-line align-top">
                    <td className="whitespace-nowrap py-2 pl-5 text-ink-2 sm:pl-6">{r.date.slice(5)}</td>
                    <td className="pr-3">{r.ticker ? <><b className="font-mono text-navy">{r.ticker}</b> <span className="text-ink-3">conf. {r.confidence?.toFixed(2)}</span>{r.url && <a href={r.url} target="_blank" rel="noreferrer" className="block max-w-[260px] truncate text-[12px] text-ink-2 hover:underline">{r.headline}</a>}</> : <span className="text-ink-3">{r.note}</span>}</td>
                    <td className="pr-3 text-right">{r.ret == null ? "—" : <Pct v={r.ret} />}</td>
                    <td className="pr-5 text-right sm:pr-6">{r.spy == null ? "—" : <Pct v={r.spy} />}</td>
                  </tr>
                ))}
                {!am.days.length && <tr><td colSpan={4} className="py-3 pl-6 text-ink-3">Starts with the first finished session.</td></tr>}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-[13px] text-ink">All-in, compounded: <b className="tabular">{am.compound == null ? "—" : pct(am.compound)}</b> · S&amp;P 500 same sessions: <b className="tabular">{am.spyCompound == null ? "—" : pct(am.spyCompound)}</b> · real portfolio: <b className="tabular">{pct(s.ret)}</b>. One bad day all-in can undo weeks; that is why no stock may exceed 10%.</p>
        </Card>
      </div>
      <Card kicker="Risk status" title="The committee's limits">
        <ul className="grid gap-2 sm:grid-cols-2">
          {risks.map((r) => (
            <li key={r.label} className="flex items-center gap-2 text-[14px]"><span className={`size-2.5 rounded-full ${r.ok ? "bg-up" : "bg-warn"}`} />{r.label}</li>
          ))}
        </ul>
        <p className="mt-4 text-[13px] text-ink-2">Why not &ldquo;everything into the hottest stock&rdquo;: the committee&apos;s rule is that no single stock exceeds 10% and every trade has a checkable reason, so one bad decision can&apos;t wipe out the portfolio.</p>
      </Card>
    </Reveal>
  );
}
