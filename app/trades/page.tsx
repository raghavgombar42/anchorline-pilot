import Link from "next/link";
import { Reveal } from "@/components/motion-kit";
import { Card, Empty, Pct, StatusTrade } from "@/components/ui";
import { SOURCES } from "@/lib/news";
import { overview } from "@/lib/queries";
import { db } from "@/lib/server";
import { fmtIst, usd } from "@/lib/time";

export const dynamic = "force-dynamic";

type SP = Promise<Record<string, string | string[] | undefined>>;

export default async function Trades({ searchParams }: { searchParams: SP }) {
  const q = await searchParams;
  const pick = (k: string) => (typeof q[k] === "string" ? (q[k] as string) : "all");
  const status = pick("status"), source = pick("source"), result = pick("result"), sort = pick("sort");
  const o = await overview(await db());
  let rows = o.trades.filter((t) =>
    (status === "all" || (status === "open" ? t.status !== "closed" : t.status === status)) &&
    (source === "all" || t.source === source) &&
    (result === "all" || (result === "win" ? (t.pnl ?? 0) > 0 && t.status === "closed" : result === "loss" ? (t.pnl ?? 0) <= 0 && t.status === "closed" : true)),
  );
  if (sort === "pnl") rows = [...rows].sort((a, b) => (b.pnl_pct ?? -1e9) - (a.pnl_pct ?? -1e9));
  if (sort === "score") rows = [...rows].sort((a, b) => (b.effective_score ?? 0) - (a.effective_score ?? 0));
  const link = (k: string, v: string) => {
    const p = new URLSearchParams({ status, source, result, sort, [k]: v });
    for (const [kk, vv] of [...p.entries()]) if (vv === "all") p.delete(kk);
    return `/trades${p.size ? `?${p}` : ""}`;
  };
  const Chip = ({ k, v, label, cur }: { k: string; v: string; label: string; cur: string }) => (
    <Link href={link(k, v)} className={`rounded-md border px-2.5 py-1 text-[12.5px] ${cur === v ? "border-navy bg-navy text-paper" : "border-line bg-paper text-ink-2 hover:bg-ivory"}`}>{label}</Link>
  );
  return (
    <Reveal className="space-y-6">
      <div data-reveal className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="text-[11.5px] font-semibold uppercase tracking-[0.16em] text-brass">Trades</div>
          <h1 className="font-display text-[40px] leading-tight text-navy">Every trade</h1>
          <p className="max-w-3xl text-ink-2">Each order on the Alpaca paper account carries a client order id starting <code className="font-mono text-[13px]">al-</code>; open a trade for its news, the AI reading, every rule check, the order and the outcome.</p>
        </div>
        <a href="/api/export/trades" className="rounded-lg border border-line bg-paper px-3 py-1.5 text-[13px] text-navy hover:bg-ivory">Export CSV</a>
      </div>
      <div data-reveal className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <div className="flex flex-wrap gap-1.5"><Chip k="status" v="all" label="All" cur={status} /><Chip k="status" v="open" label="Open" cur={status} /><Chip k="status" v="closed" label="Closed" cur={status} /></div>
        <div className="flex flex-wrap gap-1.5"><Chip k="result" v="all" label="Any result" cur={result} /><Chip k="result" v="win" label="Wins" cur={result} /><Chip k="result" v="loss" label="Losses" cur={result} /></div>
        <div className="flex flex-wrap gap-1.5"><Chip k="source" v="all" label="All sources" cur={source} />{Object.entries(SOURCES).map(([k, s]) => <Chip key={k} k="source" v={k} label={s.label.split(" (")[0]} cur={source} />)}</div>
        <div className="flex flex-wrap gap-1.5"><Chip k="sort" v="all" label="Newest" cur={sort} /><Chip k="sort" v="pnl" label="By return" cur={sort} /><Chip k="sort" v="score" label="By score" cur={sort} /></div>
      </div>
      <div data-reveal>
        <Card kicker={`${rows.length} of ${o.trades.length}`} title="Trades">
          {!rows.length ? (
            <Empty title={o.trades.length ? "No trades match these filters" : "No trades yet"}>Trades happen in US market hours (8:00 pm – 2:30 am IST) when a news story passes every rule check.</Empty>
          ) : (
            <div className="-mx-5 overflow-x-auto sm:-mx-6">
              <table className="w-full min-w-[900px] text-[13px]">
                <thead><tr className="border-y border-line bg-ivory/70 text-left text-[11px] uppercase tracking-[0.09em] text-ink-3"><th className="py-2 pl-5 sm:pl-6">Stock</th><th>News that triggered it</th><th>Opened</th><th className="text-right">Size</th><th className="text-right">Score</th><th>Sell by</th><th className="pr-5 text-right sm:pr-6">Result</th></tr></thead>
                <tbody>
                  {rows.map((t) => (
                    <tr key={t.id} className="border-b border-line align-top hover:bg-ivory/40">
                      <td className="py-2.5 pl-5 sm:pl-6"><Link href={`/trade/${t.id}`} className="font-mono font-semibold text-navy hover:underline">{t.ticker}</Link><div className="mt-1"><StatusTrade s={t.status} /></div></td>
                      <td className="max-w-[420px] pr-4"><a href={t.url} target="_blank" rel="noreferrer" className="text-ink hover:underline">{t.headline}</a>{t.alt_url && <a href={t.alt_url} target="_blank" rel="noreferrer" className="ml-1.5 text-[12px] text-navy underline">also at {new URL(t.alt_url).hostname.replace(/^www\./, "")}</a>}<div className="text-[12px] text-ink-3">{SOURCES[t.source]?.label ?? t.source} · {String(t.event_type ?? "other").replace(/_/g, " ")}</div></td>
                      <td className="whitespace-nowrap pr-3 text-ink-2">{fmtIst(t.opened_at ?? t.created_at)}</td>
                      <td className="pr-3 text-right tabular">{usd(t.notional, 0)}</td>
                      <td className="pr-3 text-right tabular">{t.effective_score?.toFixed(2) ?? "—"}</td>
                      <td className="whitespace-nowrap pr-3 text-ink-2">{t.deadline_date ?? "—"}</td>
                      <td className="pr-5 text-right sm:pr-6">{t.status === "closed" ? <><div className="tabular">{usd(t.pnl, 2)}</div><Pct v={t.pnl_pct} /></> : <span className="text-ink-3">open</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>
    </Reveal>
  );
}
