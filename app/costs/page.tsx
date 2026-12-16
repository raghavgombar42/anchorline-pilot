import { CostChart } from "@/components/charts";
import { Reveal } from "@/components/motion-kit";
import { Card } from "@/components/ui";
import { inr, insights } from "@/lib/insights";
import { overview } from "@/lib/queries";
import { db } from "@/lib/server";

export const dynamic = "force-dynamic";

// Named assumptions for the "what would a person cost" comparison. Change them here; the page shows them.
const MIN_PER_STORY = 1; // an analyst skimming one story and deciding if it matters
const ANALYST_INR_PER_HOUR = 600;

export default async function Costs() {
  const d = await db();
  const o = await overview(d);
  const i = await insights(d, o);
  const byPurpose = await d.q(`select purpose, count(*)::int calls, count(*) filter (where not ok)::int failed, sum(input_tokens)::int input, sum(output_tokens)::int output, sum(cost_usd)::float cost, round(avg(ms))::int ms from al_llm_calls group by purpose order by cost desc`);
  const byModel = await d.q(`select model, count(*)::int calls, sum(cost_usd)::float cost from al_llm_calls group by model order by calls desc`);
  const total = byPurpose.reduce((s, r) => s + Number(r.cost), 0);
  const calls = byPurpose.reduce((s, r) => s + Number(r.calls), 0);
  const failed = byPurpose.reduce((s, r) => s + Number(r.failed), 0);
  const hours = (o.news.read * MIN_PER_STORY) / 60;
  const humanInr = hours * ANALYST_INR_PER_HOUR;
  const fx = i.fx;
  return (
    <Reveal className="space-y-6">
      <div data-reveal>
        <div className="text-[11.5px] font-semibold uppercase tracking-[0.16em] text-brass">Costs</div>
        <h1 className="font-display text-[40px] leading-tight text-navy">What the AI costs</h1>
        <p className="max-w-3xl text-ink-2">Every AI call is logged with its purpose, model, tokens and time. The pilot runs on Gemini&apos;s free tier, so the bill is $0; the figures below are what the same calls would cost at list price, so the number is honest if the tier ever changes.</p>
      </div>
      <div data-reveal className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile k="Cost at list price" v={`$${total.toFixed(3)}`} s={fx ? `${inr(total, fx)} at ₹${fx.inr.toFixed(2)}/$` : "free tier: $0 billed"} />
        <Tile k="AI calls" v={calls.toLocaleString()} s={`${failed} failed (retried or skipped)`} />
        <Tile k="Per completed trade" v={o.stats.done ? `$${(total / o.stats.done).toFixed(3)}` : "—"} s={`${o.stats.done} completed`} />
        <Tile k="Analyst time it replaces" v={`${hours.toFixed(1)} h`} s={`≈ ₹${Math.round(humanInr).toLocaleString("en-IN")} (assumptions below)`} />
      </div>
      <div data-reveal className="grid gap-6 lg:grid-cols-[1.3fr_1fr]">
        <Card kicker="By day (IST)" title="Calls and cost">
          <CostChart days={o.costs.map((c) => ({ day: c.day, calls: c.calls, input: c.input, output: c.output, cost: c.cost }))} />
        </Card>
        <Card kicker="By model" title="Which model answered">
          <ul className="space-y-2 text-[13.5px]">
            {byModel.map((m) => <li key={String(m.model)} className="flex justify-between gap-3"><span className="font-mono text-[12.5px] text-ink">{String(m.model)}</span><span className="tabular text-ink-3">{m.calls} calls · ${Number(m.cost).toFixed(3)}</span></li>)}
          </ul>
          <p className="mt-3 border-t border-line pt-3 text-[12.5px] text-ink-3">The cheapest model is tried first; if Google reports it busy, the next one is used. Every tick has a time budget so a slow model can&apos;t stall trading.</p>
        </Card>
      </div>
      <div data-reveal>
        <Card kicker="By purpose" title="Where the tokens go">
          <div className="-mx-5 overflow-x-auto sm:-mx-6">
            <table className="w-full min-w-[640px] text-[13px]">
              <thead><tr className="border-y border-line bg-ivory/70 text-left text-[11px] uppercase tracking-[0.09em] text-ink-3"><th className="py-2 pl-5 sm:pl-6">Purpose</th><th className="text-right">Calls</th><th className="text-right">Failed</th><th className="text-right">Tokens in / out</th><th className="text-right">Avg time</th><th className="pr-5 text-right sm:pr-6">Cost</th></tr></thead>
              <tbody>
                {byPurpose.map((r) => (
                  <tr key={String(r.purpose)} className="border-b border-line">
                    <td className="py-2 pl-5 text-ink sm:pl-6">{String(r.purpose).replace(/_/g, " ")}</td><td className="text-right tabular">{r.calls}</td><td className="text-right tabular">{r.failed}</td>
                    <td className="text-right tabular">{Number(r.input).toLocaleString()} / {Number(r.output).toLocaleString()}</td><td className="text-right tabular">{(Number(r.ms) / 1000).toFixed(1)}s</td><td className="pr-5 text-right tabular sm:pr-6">${Number(r.cost).toFixed(4)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-[12.5px] text-ink-3">Assumptions for the comparison: an analyst needs about {MIN_PER_STORY} minute per story to skim it and decide whether it matters, at ₹{ANALYST_INR_PER_HOUR} an hour. {o.news.read.toLocaleString()} stories read so far. This leaves out the analyst&apos;s overnight hours (US market hours are 8 pm – 2:30 am IST), which would make the gap larger.</p>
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
