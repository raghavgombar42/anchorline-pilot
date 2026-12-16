"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";

// Trade blotter + "why this trade" drawer: news → AI reading → every rule check → order → outcome.
// All data arrives from the server as plain props; the drawer needs no extra request.

export type BlotterTrade = {
  id: string; ticker: string; source: string; sourceLabel: string; headline: string; url: string; altUrl?: string | null; altNote?: string | null; newsAt: string | null; eventType: string;
  thesis: string; reason: string; confidence: number | null; trust: number | null; score: number | null; rulesVersion: number | null;
  checks: { rule: string; pass: boolean; detail: string }[]; status: string; notional: number | null; qty: number | null;
  entryPrice: number | null; openedAt: string | null; deadline: string | null; daysLeft: number | null; exitReason: string | null;
  exitPrice: number | null; closedAt: string | null; pnl: number | null; pnlPct: number | null; nowPrice: number | null; nowPlPct: number | null;
  clientId: string; learned: { before: number; after: number } | null;
};

const usd = (n: number | null | undefined, dp = 2) => (n == null ? "—" : `${n < 0 ? "−" : ""}$${Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: dp, maximumFractionDigits: dp })}`);
const pct = (n: number | null | undefined) => (n == null ? "—" : `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n).toFixed(2)}%`);
const tone = (n: number | null | undefined) => (n == null ? "text-ink-3" : n > 0 ? "text-up" : n < 0 ? "text-down" : "text-ink-2");
const ist = (d: string | null) =>
  d ? new Date(d).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true }) : "—";
const day = (d: string | null) => (d ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }) : "—");

const STATUS: Record<string, [string, string]> = {
  pending: ["Order sent", "bg-live-bg text-live"], open: ["Open", "bg-brass-100 text-[#7a5a24]"], closing: ["Selling", "bg-warn-bg text-warn"], closed: ["Closed", "bg-quiet-bg text-quiet"],
};

export function Blotter({ trades }: { trades: BlotterTrade[] }) {
  const [filter, setFilter] = useState<"all" | "open" | "closed">("all");
  const [sel, setSel] = useState<BlotterTrade | null>(null);
  const rows = useMemo(() => trades.filter((t) => (filter === "all" ? true : filter === "closed" ? t.status === "closed" : t.status !== "closed")), [trades, filter]);
  const counts = { all: trades.length, open: trades.filter((t) => t.status !== "closed").length, closed: trades.filter((t) => t.status === "closed").length };
  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div role="tablist" aria-label="Filter trades" className="flex rounded-lg border border-line bg-ivory p-0.5 text-[12.5px]">
          {(["all", "open", "closed"] as const).map((f) => (
            <button key={f} role="tab" aria-selected={filter === f} onClick={() => setFilter(f)} className={`rounded-md px-3 py-1 capitalize transition-colors ${filter === f ? "bg-paper text-navy shadow-[var(--shadow-card)]" : "text-ink-2 hover:text-ink"}`}>
              {f} <span className="tabular text-ink-3">{counts[f]}</span>
            </button>
          ))}
        </div>
        <span className="text-[12px] text-ink-3">Select a row for the full trace: news → AI → rule checks → order → outcome</span>
      </div>
      <div className="-mx-5 overflow-x-auto sm:-mx-6">
        <table className="w-full min-w-[880px] text-[13.5px]">
          <thead>
            <tr className="border-y border-line bg-ivory/70 text-left text-[11px] uppercase tracking-[0.09em] text-ink-3">
              <th className="py-2 pl-5 sm:pl-6">Stock</th><th>News that triggered it</th><th>Opened</th><th className="text-right">Size</th><th className="text-right">Entry → exit</th><th className="pr-5 text-right sm:pr-6">P&L</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((t) => {
              const [lbl, cls] = STATUS[t.status] ?? [t.status, "bg-quiet-bg text-quiet"];
              return (
                <tr key={t.id} onClick={() => setSel(t)} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), setSel(t))} tabIndex={0} aria-label={`${t.ticker}: open the trade trace`}
                  className="group cursor-pointer border-b border-line align-top transition-colors hover:bg-navy-50/60 focus-visible:bg-navy-50/60">
                  <td className="py-3 pl-5 sm:pl-6">
                    <div className="font-mono text-[14px] font-semibold text-navy">{t.ticker}</div>
                    <span className={`mt-1 inline-block rounded-full px-2 py-0.5 text-[11px] font-medium ${cls}`}>{lbl}</span>
                  </td>
                  <td className="max-w-[420px] py-3 pr-4">
                    <div className="line-clamp-2 font-medium text-ink group-hover:text-navy">{t.headline}</div>
                    <div className="mt-0.5 text-[12px] text-ink-3">{t.sourceLabel} · {t.eventType.replace(/_/g, " ")} · score {t.score?.toFixed(2) ?? "—"}</div>
                  </td>
                  <td className="whitespace-nowrap py-3 pr-4 text-ink-2">{ist(t.openedAt)}<div className="text-[12px] text-ink-3">{t.status === "closed" ? `closed ${ist(t.closedAt)}` : t.deadline ? `sell by ${day(t.deadline)}${t.daysLeft === 0 ? " · today" : t.daysLeft != null ? ` · ${t.daysLeft}d left` : ""}` : "awaiting fill"}</div></td>
                  <td className="py-3 pr-4 text-right tabular">{usd(t.notional, 0)}</td>
                  <td className="whitespace-nowrap py-3 pr-4 text-right tabular">{usd(t.entryPrice)} → {t.status === "closed" ? usd(t.exitPrice) : <span className="text-ink-3">{usd(t.nowPrice)}</span>}</td>
                  <td className={`whitespace-nowrap py-3 pr-5 text-right tabular sm:pr-6 ${tone(t.pnl ?? t.nowPlPct)}`}>
                    {t.status === "closed" ? <><div className="font-medium">{t.pnl != null && t.pnl > 0 ? "+" : ""}{usd(t.pnl)}</div><div className="text-[12px]">{pct(t.pnlPct)}</div></> : <><div className="text-[12px] text-ink-3">unrealised</div><div>{pct(t.nowPlPct)}</div></>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <Drawer t={sel} onClose={() => setSel(null)} />
    </>
  );
}

function Drawer({ t, onClose }: { t: BlotterTrade | null; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  useEffect(() => {
    if (!t) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    ref.current?.focus();
    const o = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", k);
      document.body.style.overflow = o;
    };
  }, [t, onClose]);
  if (!mounted) return null;
  // Portal: the cards' entrance animation keeps a transform on ancestors, which would trap a fixed panel.
  return createPortal(
    <div className={`fixed inset-0 z-50 ${t ? "" : "pointer-events-none"}`} aria-hidden={!t}>
      <div onClick={onClose} className={`absolute inset-0 bg-navy/30 backdrop-blur-[2px] transition-opacity duration-300 ${t ? "opacity-100" : "opacity-0"}`} />
      <aside ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={t ? `Why ${t.ticker} was traded` : undefined}
        className={`absolute inset-y-0 right-0 flex w-full max-w-[620px] flex-col bg-paper shadow-[var(--shadow-pop)] outline-none transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${t ? "translate-x-0" : "translate-x-full"}`}>
        {t && (
          <>
            <header className="flex items-start justify-between gap-4 border-b border-line px-6 py-5">
              <div>
                <div className="text-[11px] font-medium uppercase tracking-[0.14em] text-brass">Why this trade</div>
                <div className="mt-1 flex items-baseline gap-3">
                  <h2 className="font-mono text-[28px] font-semibold text-navy">{t.ticker}</h2>
                  {t.status === "closed" && <span className={`text-[17px] tabular ${tone(t.pnl)}`}>{t.pnl != null && t.pnl > 0 ? "+" : ""}{usd(t.pnl)} · {pct(t.pnlPct)}</span>}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Link href={`/trade/${t.id}`} className="rounded-lg border border-line px-3 py-1.5 text-[12.5px] text-ink-2 hover:border-line-2 hover:text-navy">Full page</Link>
                <button onClick={onClose} className="rounded-lg border border-line px-3 py-1.5 text-[12.5px] text-ink-2 hover:border-line-2 hover:text-navy" aria-label="Close">Close ✕</button>
              </div>
            </header>
            <div className="flex-1 overflow-y-auto px-6 py-5">
              <ol className="relative space-y-6 border-l border-line-2 pl-6">
                <Step n={1} title="The news" at={t.newsAt}>
                  <a href={t.url} target="_blank" rel="noreferrer" className="font-medium text-navy underline decoration-line-2 underline-offset-4 hover:decoration-brass">{t.headline} ↗</a>
                  <div className="mt-1 text-[12px] text-ink-3">{t.sourceLabel}</div>
                  {t.altUrl && <div className="mt-1.5 text-[12px] text-ink-2">Same announcement, also at: <a href={t.altUrl} target="_blank" rel="noreferrer" className="text-navy underline underline-offset-4">{new URL(t.altUrl).hostname.replace(/^www\./, "")} ↗</a>{t.altNote ? <span className="text-ink-3"> · {t.altNote}</span> : null}</div>}
                </Step>
                <Step n={2} title="The AI's reading">
                  <p className="text-[14px] text-ink">{t.thesis}</p>
                  <div className="mt-2 grid grid-cols-3 gap-2 text-center">
                    <Metric k="AI confidence" v={t.confidence?.toFixed(2)} />
                    <Metric k="Source trust" v={t.trust?.toFixed(2)} />
                    <Metric k="Score (×)" v={t.score?.toFixed(2)} strong />
                  </div>
                  <p className="mt-2 text-[12px] text-ink-3">{t.eventType.replace(/_/g, " ")}. The model only reads: it can&apos;t place orders, choose size, or name a stock the story doesn&apos;t name.</p>
                </Step>
                <Step n={3} title={`Rule checks · rules v${t.rulesVersion ?? "—"}`}>
                  <ul className="space-y-1">
                    {t.checks.map((c) => (
                      <li key={c.rule} className="flex gap-2 text-[13px]">
                        <span className={`mt-[5px] grid size-3.5 shrink-0 place-items-center rounded-full text-[9px] text-paper ${c.pass ? "bg-up" : "bg-down"}`}>{c.pass ? "✓" : "✕"}</span>
                        <span><b className="font-medium text-ink">{c.rule}</b>{c.detail && c.detail !== "ok" ? <span className="text-ink-2"> — {c.detail}</span> : null}</span>
                      </li>
                    ))}
                  </ul>
                </Step>
                <Step n={4} title="The order" at={t.openedAt}>
                  <p className="text-[13.5px] text-ink-2">Market buy of <b className="text-ink">{usd(t.notional, 0)}</b> on the Alpaca <b className="text-ink">paper</b> account{t.entryPrice ? <> — filled {t.qty?.toFixed(4)} sh at <b className="text-ink">{usd(t.entryPrice)}</b></> : " — awaiting fill"}.</p>
                  <p className="mt-1 text-[12px] text-ink-3">Idempotency key <code className="font-mono">{t.clientId}</code> · must sell by {day(t.deadline)} close</p>
                </Step>
                <Step n={5} title="The outcome" at={t.closedAt}>
                  {t.status === "closed" ? (
                    <>
                      <p className="text-[13.5px] text-ink-2">Sold at <b className="text-ink">{usd(t.exitPrice)}</b>: <span className={tone(t.pnl)}>{usd(t.pnl)} ({pct(t.pnlPct)})</span>.</p>
                      <p className="mt-1 text-[13px] text-ink-2">Why: {t.exitReason}</p>
                      {t.learned && <p className="mt-2 rounded-lg bg-ivory px-3 py-2 text-[12.5px] text-ink-2">Learning: {t.sourceLabel} trust <b className="tabular">{t.learned.before.toFixed(2)} → {t.learned.after.toFixed(2)}</b></p>}
                    </>
                  ) : (
                    <p className="text-[13.5px] text-ink-3">Still {t.status}: closes on stop-loss, take-profit, broken thesis or the 3-trading-day limit, whichever comes first. Now {pct(t.nowPlPct)}.</p>
                  )}
                </Step>
              </ol>
              <div className="mt-6 rounded-xl border border-line bg-ivory/60 p-4 text-[12.5px] text-ink-2"><b className="text-ink">Written reason on record:</b> {t.reason}</div>
            </div>
          </>
        )}
      </aside>
    </div>,
    document.body,
  );
}

function Step({ n, title, at, children }: { n: number; title: string; at?: string | null; children: React.ReactNode }) {
  return (
    <li className="relative">
      <span className="absolute -left-[33px] top-0.5 grid size-[18px] place-items-center rounded-full bg-navy text-[10px] font-semibold text-paper">{n}</span>
      <div className="flex flex-wrap items-baseline gap-2"><h3 className="font-display text-[19px] leading-tight text-navy">{title}</h3>{at ? <span className="text-[12px] text-ink-3">{ist(at)} IST</span> : null}</div>
      <div className="mt-1.5">{children}</div>
    </li>
  );
}
function Metric({ k, v, strong }: { k: string; v?: string; strong?: boolean }) {
  return (
    <div className={`rounded-lg border px-2 py-2 ${strong ? "border-navy bg-navy text-paper" : "border-line bg-ivory/60"}`}>
      <div className={`text-[10.5px] uppercase tracking-[0.08em] ${strong ? "text-brass-100/80" : "text-ink-3"}`}>{k}</div>
      <div className="font-display text-[22px] tabular leading-tight">{v ?? "—"}</div>
    </div>
  );
}
