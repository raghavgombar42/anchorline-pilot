import Link from "next/link";
import type { Insights } from "@/lib/insights";
import { HARD } from "@/lib/rules";
import { Card } from "./ui";

const sign = (n: number, dp = 2) => `${n >= 0 ? "+" : ""}${n.toFixed(dp)}`;

/** "Ready for real money?" A rules-based verdict, never advice: going live stays the committee's call. */
export function ReadinessCard({ i }: { i: Insights }) {
  return (
    <Card kicker="Readiness" title="Ready for real money?" action={<span className={`rounded-full px-3 py-1 text-[12px] font-semibold tracking-wide ${i.ready ? "bg-up-bg text-up" : "bg-warn-bg text-warn"}`}>{i.ready ? "YES, BY THE RULES" : "NOT YET"}</span>}>
      <ul className="space-y-2 text-[13.5px]">
        {i.checks.map((c) => (
          <li key={c.label} className="flex items-start gap-2.5">
            <span aria-hidden className={`mt-[3px] grid size-4 shrink-0 place-items-center rounded-full text-[10px] font-bold ${c.pass ? "bg-up text-paper" : "bg-line-2 text-ink-3"}`}>{c.pass ? "✓" : "·"}</span>
            <span className="flex-1 text-ink">{c.label}</span>
            <span className="tabular text-[12.5px] text-ink-3">{c.detail}</span>
          </li>
        ))}
      </ul>
      <p className="mt-3 border-t border-line pt-3 text-[12px] text-ink-3">Evidence from the records, not advice. Going live with real money stays the investment committee&apos;s decision.</p>
    </Card>
  );
}

/** Live compliance numbers against the hard limits, recomputed on every page load. */
export function ComplianceBoard({ i }: { i: Insights }) {
  const c = i.compliance;
  const tiles = [
    { label: "Largest position", value: `${c.largestNow.toFixed(1)}%`, sub: `limit ${HARD.maxPositionPct}% · highest seen ${c.largestEver.pct.toFixed(1)}%`, ok: c.largestEver.pct <= HARD.maxPositionPct + 0.5 },
    { label: "Lowest cash", value: `${c.lowestCashPct.toFixed(0)}%`, sub: `now ${c.cashNow.toFixed(0)}% · never below 0`, ok: c.lowestCashPct >= 0 },
    { label: "Oldest holding", value: `day ${c.oldestHold} of ${HARD.maxHoldTradingDays}`, sub: "sold by its deadline", ok: c.oldestHold <= HARD.maxHoldTradingDays },
    { label: "Trades without a link", value: `${c.noLink}`, sub: "news link + reason stored", ok: c.noLink === 0 },
    { label: "Rule breaches", value: `${c.breaches}`, sub: c.breaches ? c.breachList[0] : "none", ok: c.breaches === 0 },
    { label: "vs S&P 500", value: i.bench.excess == null ? "—" : `${sign(i.bench.excess)} pts`, sub: i.bench.spyRet == null ? "benchmark starts with the first snapshot" : `S&P 500 ${sign(i.bench.spyRet)}% · us ${sign(i.bench.ourRet)}%`, ok: i.bench.excess == null || i.bench.excess >= 0 },
  ];
  return (
    <Card kicker="Compliance board" title="The limits, checked live" action={<Link href="/health" className="text-[12.5px] text-navy underline-offset-2 hover:underline">Health →</Link>}>
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
        {tiles.map((t) => (
          <div key={t.label} className="rounded-xl border border-line bg-ivory/50 px-3 py-2.5">
            <div className="flex items-center gap-1.5 text-[11px] uppercase tracking-[0.1em] text-ink-3"><span className={`size-1.5 rounded-full ${t.ok ? "bg-up" : "bg-down"}`} />{t.label}</div>
            <div className="mt-1 font-display text-[22px] leading-tight text-navy tabular">{t.value}</div>
            <div className="text-[11.5px] leading-snug text-ink-3">{t.sub}</div>
          </div>
        ))}
      </div>
    </Card>
  );
}
