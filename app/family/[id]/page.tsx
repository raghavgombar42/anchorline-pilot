import Link from "next/link";
import { notFound } from "next/navigation";
import { Reveal } from "@/components/motion-kit";
import { Card, Empty, EquityChart, Money, Pct } from "@/components/ui";
import { overview } from "@/lib/queries";
import { inr, insights } from "@/lib/insights";
import { PrintButton } from "@/components/print-button";
import { db } from "@/lib/server";
import { fmtDay, fmtIst, pct, START_EQUITY, usd } from "@/lib/time";

export const dynamic = "force-dynamic";

export default async function FamilyPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const d = await db();
  const o = await overview(d);
  const i = await insights(d, o);
  const fam = o.families.find((f) => String(f.id) === id);
  if (!fam) notFound();
  const share = Number(fam.share_pct) / 100;
  const start = START_EQUITY * share;
  const value = o.stats.equity * share;
  const gain = value - start;
  const trades = o.trades;
  return (
    <Reveal className="space-y-6">
      <section data-reveal className="card overflow-hidden">
        <div className="hero relative px-6 py-8 text-paper sm:px-10">
          <div className="hero-grain" />
          <div className="relative">
            <div className="text-[11.5px] font-medium uppercase tracking-[0.16em] text-brass">Family view · for {fam.contact}</div>
            <h1 className="mt-2 font-display text-[38px] leading-tight sm:text-[46px]">{fam.name}</h1>
            <p className="mt-2 max-w-2xl text-paper/75">
              Your family owns <b className="text-paper">{Number(fam.share_pct)}%</b> of Anchorline&apos;s $100,000 practice portfolio, so you share in every trade&apos;s gain or loss in that proportion. This is a paper (pretend-money) pilot.
            </p>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-px bg-line sm:grid-cols-4">
          {[
            ["Your share at the start", usd(start, 0), inr(start, i.fx)],
            ["Your share today", usd(value, 2), inr(value, i.fx)],
            ["Gain or loss", `${gain >= 0 ? "+" : "−"}${usd(Math.abs(gain), 2)}`, i.fx ? `${gain >= 0 ? "+" : "−"}${inr(Math.abs(gain), i.fx)}` : null],
            ["Return", pct(o.stats.ret), i.bench.spyRet == null ? null : `S&P 500 ${pct(i.bench.spyRet)}`],
          ].map(([k, v, sub]) => (
            <div key={k} className="bg-paper px-6 py-4">
              <div className="text-[11.5px] uppercase tracking-[0.1em] text-ink-3">{k}</div>
              <div className={`mt-1 font-display text-[28px] tabular ${k === "Gain or loss" || k === "Return" ? (gain >= 0 ? "text-up" : "text-down") : "text-navy"}`}>{v}</div>
              {sub && <div className="text-[12px] tabular text-ink-3">{sub}</div>}
            </div>
          ))}
        </div>
      </section>

      <div data-reveal className="flex flex-wrap items-center justify-between gap-2 text-[12.5px] text-ink-3 print:hidden">
        <span>{i.fx ? `₹ figures at ${i.fx.inr.toFixed(2)} per dollar (${i.fx.source}, ${i.fx.date}).` : ""}</span>
        <PrintButton label="Print or save as PDF" />
      </div>

      <Card kicker="In plain words" title="How your money is doing">
        <p className="max-w-3xl text-[15px] leading-relaxed text-ink-2">
          {o.stats.done === 0 && o.stats.open === 0
            ? "The system hasn't bought anything yet. It only buys when a specific piece of company news passes all of the committee's safety checks, and it trades during US market hours (8:00 pm to 2:30 am India time). Your share is safely in cash until then."
            : `So far the system has finished ${o.stats.done} trade${o.stats.done === 1 ? "" : "s"} (${o.stats.wins} made money) and has ${o.stats.open} open. Your family's share has ${gain >= 0 ? "grown" : "fallen"} by ${usd(Math.abs(gain), 2)}. No single company is ever more than 10% of the portfolio, at least ${o.rules.min_cash_pct}% is always kept in cash, and every holding is sold within 3 trading days.`}
        </p>
        <div className="mt-5"><EquityChart points={o.snaps.map((p) => ({ at: p.at, equity: p.equity }))} /></div>
        <p className="mt-2 text-[12px] text-ink-3">Chart shows the whole portfolio; your share is {Number(fam.share_pct)}% of every point.</p>
      </Card>

      <Card kicker="Trades" title="What was bought and sold for you">
        {!trades.length ? <Empty title="No trades yet">Each trade will appear here with the news it came from and what it earned or lost for your family.</Empty> : (
          <ul className="divide-y divide-line">
            {trades.map((t) => (
              <li key={t.id} className="grid gap-1 py-3 sm:grid-cols-[1fr_200px]">
                <div>
                  <div className="font-medium text-ink"><Link href={`/trade/${t.id}`} className="font-mono text-navy hover:underline">{t.ticker}</Link> — {t.status === "closed" ? "bought and sold" : t.status === "pending" ? "being bought" : "currently held"}</div>
                  <div className="text-[13px] text-ink-2">Why: {t.thesis}</div>
                  <a href={t.url} target="_blank" rel="noreferrer" className="text-[12.5px] text-ink-3 underline underline-offset-4">Read the news: {t.headline}</a>{t.alt_url && <> · <a href={t.alt_url} target="_blank" rel="noreferrer" className="text-[12.5px] text-ink-3 underline underline-offset-4">same news, {new URL(t.alt_url).hostname.replace(/^www\./, "")}</a></>}
                </div>
                <div className="text-[13px] sm:text-right">
                  <div className="text-ink-3">{fmtIst(t.opened_at ?? t.created_at)}{t.closed_at ? ` → ${fmtIst(t.closed_at)}` : t.deadline_date ? ` · sell by ${fmtDay(t.deadline_date)}` : ""}</div>
                  {t.pnl != null && <div>Your share: <Money v={t.pnl * share} signed /> <Pct v={t.pnl_pct} /></div>}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card kicker="The 14 families" title="How the $100,000 is split">
        <p className="mb-3 text-[13px] text-ink-2">Each family owns a fixed share of the whole pilot portfolio (like units in a pooled fund); values move together with the portfolio. Choose a family to see its own view.</p>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {o.families.map((f) => (
            <Link key={f.id} href={`/family/${f.id}`} className={`flex items-center justify-between rounded-xl border px-3 py-2 text-[13px] transition-colors ${String(f.id) === id ? "border-navy bg-navy-50" : "border-line hover:border-line-2 hover:bg-ivory"}`}>
              <span>{f.name}</span>
              <span className="tabular text-ink-2">{Number(f.share_pct)}% · {usd(o.stats.equity * (Number(f.share_pct) / 100), 0)}</span>
            </Link>
          ))}
        </div>
      </Card>
    </Reveal>
  );
}
