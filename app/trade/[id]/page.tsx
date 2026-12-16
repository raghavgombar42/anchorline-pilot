import Link from "next/link";
import { notFound } from "next/navigation";
import { Reveal } from "@/components/motion-kit";
import { Card, Money, Pct, Pill, StatusTrade } from "@/components/ui";
import { SOURCES } from "@/lib/news";
import { tradeDetail } from "@/lib/queries";
import { db } from "@/lib/server";
import { fmtDay, fmtIst, usd } from "@/lib/time";

export const dynamic = "force-dynamic";

export default async function TradeTrace({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const d = await tradeDetail(await db(), id);
  if (!d) notFound();
  const t = d.trade;
  const steps: { k: string; title: string; body: React.ReactNode; at?: unknown }[] = [
    {
      k: "1", title: "The news", at: t.news_at,
      body: (
        <>
          <a href={t.url} target="_blank" rel="noreferrer" className="text-[15px] font-medium text-navy underline underline-offset-4">{t.headline}</a>
          <div className="mt-1 text-[12.5px] text-ink-3">{SOURCES[t.source]?.label ?? t.source} · published {fmtIst(t.news_at)} · tickers named: {(d.story?.symbols ?? []).join(", ") || t.ticker}</div>
          {t.alt_url && <div className="mt-1.5 text-[12.5px] text-ink-2">Same announcement, also at: <a href={t.alt_url} target="_blank" rel="noreferrer" className="text-navy underline underline-offset-4">{new URL(t.alt_url).hostname.replace(/^www\./, "")} ↗</a>{t.alt_note ? <span className="text-ink-3"> · {t.alt_note}</span> : null}</div>}
          {d.story?.summary && <p className="mt-2 text-[13px] text-ink-2">{String(d.story.summary).slice(0, 600)}</p>}
        </>
      ),
    },
    {
      k: "2", title: "The AI's reading", at: d.signal?.created_at,
      body: (
        <>
          <p className="text-[14px] text-ink">{t.thesis}</p>
          <div className="mt-2 flex flex-wrap gap-2 text-[12px]">
            <Pill tone="live">{String(t.event_type ?? "").replace(/_/g, " ")}</Pill>
            <Pill tone="up">direction: {d.signal?.direction ?? "long"}</Pill>
            <Pill tone="quiet">confidence {t.confidence?.toFixed(2)}</Pill>
            <Pill tone="quiet">sector {d.signal?.sector ?? "—"}</Pill>
            <Pill tone="quiet">model {d.signal?.model ?? "—"}</Pill>
          </div>
          <p className="mt-2 text-[12px] text-ink-3">The model only reads. It cannot place orders or choose size; its ticker must be one the story itself names.</p>
        </>
      ),
    },
    {
      k: "3", title: `Rule checks (rules v${t.rules_version ?? "—"})`,
      body: (
        <ul className="grid gap-1.5 sm:grid-cols-2">
          {t.checks.map((c) => (
            <li key={c.rule} className="flex gap-2 text-[13px]"><span className={`mt-1.5 size-2 shrink-0 rounded-full ${c.pass ? "bg-up" : "bg-down"}`} /><span><b className="font-medium text-ink">{c.rule}</b> — <span className="text-ink-2">{c.detail}</span></span></li>
          ))}
        </ul>
      ),
    },
    {
      k: "4", title: "The order", at: t.opened_at,
      body: (
        <div className="text-[13.5px] text-ink-2">
          Market buy of {usd(t.notional)} {t.ticker} on the Alpaca <b>paper</b> account, idempotency key <code className="font-mono text-[12px]">{t.entry_client_id}</code>.{" "}
          {t.entry_price ? <>Filled {t.qty?.toFixed(4)} shares at <Money v={t.entry_price} /> on {fmtIst(t.opened_at)}. Must be sold by the close on {t.deadline_date ? fmtDay(t.deadline_date) : "—"} (3 trading days counting the entry day).</> : "Waiting for the fill."}
        </div>
      ),
    },
    {
      k: "5", title: "The outcome", at: t.closed_at,
      body:
        t.status === "closed" ? (
          <div className="text-[13.5px] text-ink-2">
            Sold at <Money v={t.exit_price} /> on {fmtIst(t.closed_at)}: <span className="text-[16px]"><Money v={t.pnl} signed /> <Pct v={t.pnl_pct} /></span>
            <div className="mt-1">Why sold: {t.exit_reason}</div>
            {d.learn && <div className="mt-1">Learning: {SOURCES[t.source]?.label ?? t.source} trust {Number(d.learn.weight_before).toFixed(2)} → {Number(d.learn.weight_after).toFixed(2)}.</div>}
          </div>
        ) : (
          <div className="text-[13.5px] text-ink-3">Still {t.status}. It will close on a stop-loss, take-profit, broken thesis, or the 3-trading-day limit — whichever comes first.</div>
        ),
    },
  ];
  return (
    <Reveal className="space-y-6">
      <div data-reveal>
        <Link href="/" className="text-[13px] text-ink-3 hover:text-navy">← All trades</Link>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <h1 className="font-mono text-[34px] font-semibold text-navy">{t.ticker}</h1>
          <StatusTrade s={t.status} />
          {t.pnl != null && <span className="text-[18px]"><Money v={t.pnl} signed /> <Pct v={t.pnl_pct} /></span>}
        </div>
        <p className="mt-2 max-w-3xl text-[14px] text-ink-2"><b className="text-ink">Written reason:</b> {t.reason}</p>
      </div>
      <Card kicker="Why this trade" title="News → AI reading → rule checks → order → outcome">
        <ol className="relative space-y-6 border-l border-line-2 pl-6">
          {steps.map((s) => (
            <li key={s.k} className="relative">
              <span className="absolute -left-[33px] top-0 grid size-[18px] place-items-center rounded-full bg-navy text-[10px] font-semibold text-paper">{s.k}</span>
              <div className="flex flex-wrap items-baseline gap-2"><h3 className="font-display text-[20px] text-navy">{s.title}</h3>{s.at ? <span className="text-[12px] text-ink-3">{fmtIst(s.at as string)}</span> : null}</div>
              <div className="mt-1.5">{s.body}</div>
            </li>
          ))}
        </ol>
      </Card>
      <Card kicker="Log" title="Everything recorded for this trade">
        <ol className="space-y-1.5 text-[13px]">
          {d.events.map((e) => <li key={e.id} className="grid grid-cols-[130px_1fr] gap-3"><span className="text-ink-3">{fmtIst(e.at)}</span><span className="text-ink-2">{e.message}</span></li>)}
        </ol>
      </Card>
    </Reveal>
  );
}
