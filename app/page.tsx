import Link from "next/link";
import { Blotter, type BlotterTrade } from "@/components/blotter";
import { CostChart, TrustChart } from "@/components/charts";
import { BlurText, Reveal } from "@/components/motion-kit";
import { Card, Empty, EquityChart, Pct, Pill, Progress20 } from "@/components/ui";
import { SOURCES } from "@/lib/news";
import { daysLeft, overview, type Overview } from "@/lib/queries";
import { inr, insights } from "@/lib/insights";
import { ComplianceBoard, ReadinessCard } from "@/components/insight-cards";
import { rulesLines } from "@/lib/report";
import { db } from "@/lib/server";
import { fmtIst, pct, usd } from "@/lib/time";

export const dynamic = "force-dynamic";

const iso = (d: unknown) => (d ? new Date(d as string).toISOString() : null);

function blotterRows(o: Overview): BlotterTrade[] {
  return o.trades.map((t) => {
    const p = o.positions.find((x) => x.symbol === t.ticker && t.status !== "closed");
    const l = o.trustHist.find((h) => h.trade_id === t.id);
    return {
      id: t.id, ticker: t.ticker, source: t.source, sourceLabel: SOURCES[t.source]?.label ?? t.source, headline: t.headline, url: t.url, altUrl: t.alt_url, altNote: t.alt_note, newsAt: iso(t.news_at),
      eventType: String(t.event_type ?? "other"), thesis: t.thesis, reason: t.reason, confidence: t.confidence, trust: t.trust_at_entry, score: t.effective_score,
      rulesVersion: t.rules_version, checks: t.checks, status: t.status, notional: t.notional, qty: t.qty, entryPrice: t.entry_price, openedAt: iso(t.opened_at ?? t.created_at),
      deadline: t.deadline_date, daysLeft: daysLeft(t.deadline_date, o.calendar.today, o.calendar.tradingDays), exitReason: t.exit_reason, exitPrice: t.exit_price,
      closedAt: iso(t.closed_at), pnl: t.pnl, pnlPct: t.pnl_pct, nowPrice: p ? Number(p.price) : null, nowPlPct: p ? Number(p.plpc) : null, clientId: String(t.entry_client_id),
      learned: l ? { before: Number(l.weight_before), after: Number(l.weight_after) } : null,
    };
  });
}

const NAV = [["overview", "Overview"], ["trades", "Trades"], ["rules", "Rules"], ["learning", "Learning"], ["cost", "Cost"], ["mail", "Mailbox"], ["screening", "Screening"], ["log", "Log"]];

export default async function KarthikView() {
  const d = await db();
  const o = await overview(d);
  const i = await insights(d, o);
  const s = o.stats;
  const desk = process.env.DESK_ALIAS || process.env.DESK_EMAIL || "desk address set at go-live";
  return (
    <Reveal className="space-y-6">
      <section id="overview" data-reveal className="hero relative scroll-mt-24 overflow-hidden rounded-[22px] px-6 py-8 text-paper sm:px-10 sm:py-11">
        <div className="hero-glow -right-40 -top-40" />
        <div className="hero-grain" />
        <div className="relative">
          <div className="flex flex-wrap items-center gap-3 text-[11.5px] font-medium uppercase tracking-[0.16em] text-brass">
            <span>Karthik · investment head</span><span className="h-px w-8 bg-brass/50" /><span className="text-paper/60">Pilot from 15 Dec 2026 · rolling weeks · paper account</span>
          </div>
          <BlurText text="Every trade, the news behind it, and why." className="mt-3 max-w-3xl font-display text-[36px] leading-[1.05] sm:text-[52px]" />
          <p className="mt-3 max-w-2xl text-[15px] text-paper/70">AI reads company news and filings; code applies the committee&apos;s rules before any order. It runs on its own every US trading day, and every decision is kept below.</p>
          <dl className="mt-8 grid grid-cols-2 gap-px overflow-hidden rounded-2xl bg-paper/10 sm:grid-cols-3 lg:grid-cols-6">
            <HeroNum label="Portfolio value" value={usd(s.equity, 0)} sub={`${pct(s.ret)} vs $100,000${i.fx ? ` · ${inr(s.equity, i.fx)}` : ""}`} tone={s.ret} />
            <HeroNum label="vs S&P 500" value={i.bench.excess == null ? "—" : `${i.bench.excess >= 0 ? "+" : ""}${i.bench.excess.toFixed(2)}`} unit={i.bench.excess == null ? undefined : "pts"} sub={i.bench.spyRet == null ? "from the first snapshot" : `S&P 500 ${pct(i.bench.spyRet)} same period`} tone={i.bench.excess ?? 0} />
            <HeroNum label="Completed trades" value={`${s.done}`} unit="/ 20" sub={`${s.open} open now`} />
            <HeroNum label="Win rate" value={s.winRate == null ? "—" : `${s.winRate.toFixed(0)}%`} sub={`${s.wins} won · ${s.done - s.wins} lost`} />
            <HeroNum label="Realised P&L" value={`${s.realized > 0 ? "+" : ""}${usd(s.realized, 0)}`} sub="from closed trades" tone={s.realized} />
            <HeroNum label="Cash held" value={`${s.cashPct.toFixed(0)}%`} sub={`floor ${o.rules.min_cash_pct}% · top stock ${s.maxWeight.toFixed(1)}%`} />
          </dl>
        </div>
      </section>

      <nav data-reveal aria-label="Sections" className="sticky top-2 z-20 sm:top-[73px] -mx-1 flex gap-1 overflow-x-auto rounded-xl border border-line bg-paper/90 p-1 text-[12.5px] shadow-[var(--shadow-card)] backdrop-blur">
        {NAV.map(([id, l]) => <a key={id} href={`#${id}`} className="whitespace-nowrap rounded-lg px-3 py-1.5 text-ink-2 hover:bg-ivory hover:text-navy">{l}</a>)}
      </nav>

      <div className="grid gap-6 lg:grid-cols-[1.65fr_1fr]">
        <Card kicker="Portfolio" title="Value against the $100,000 start" action={<span className={`text-[13px] tabular ${s.dayChange >= 0 ? "text-up" : "text-down"}`}>today {s.dayChange >= 0 ? "+" : ""}{usd(s.dayChange, 0)}</span>}>
          <EquityChart points={o.snaps} />
        </Card>
        <Card kicker="Target" title="Toward 20 completed trades">
          <div className="flex items-baseline gap-2"><span className="font-display text-[44px] leading-none text-navy tabular">{s.done}</span><span className="text-ink-3">of 20 · {s.open} open</span></div>
          <div className="mt-3"><Progress20 done={s.done} open={s.open} /></div>
          <p className="mt-3 text-[12.5px] text-ink-2">Quality first: a buy must pass every check. Pacing then spreads entries (≤{o.rules.max_new_trades_per_day} a day, ≤2 a minute) and every trade is sold within 3 trading days. The brief asked for 20 by 18 Dec; the pilot then continues in rolling weeks (see Weekly).</p>
          <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 border-t border-line pt-4 text-[13px]">
            <div><dt className="text-ink-3">News read</dt><dd className="tabular text-[20px] text-navy">{o.news.read.toLocaleString()}</dd></div>
            <div><dt className="text-ink-3">Possible buys flagged</dt><dd className="tabular text-[20px] text-navy">{o.signals.length}</dd></div>
            <div><dt className="text-ink-3">Best trade</dt><dd>{s.best ? <><b className="font-mono">{s.best.ticker}</b> <Pct v={s.best.pnl_pct} /></> : "—"}</dd></div>
            <div><dt className="text-ink-3">Worst trade</dt><dd>{s.worst ? <><b className="font-mono">{s.worst.ticker}</b> <Pct v={s.worst.pnl_pct} /></> : "—"}</dd></div>
          </dl>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_1.25fr]">
        <ReadinessCard i={i} />
        <ComplianceBoard i={i} />
      </div>

      <div id="trades" className="scroll-mt-36">
        <Card kicker="Trade blotter" title="Every trade, its news and its reason">
          {!o.trades.length ? (
            <Empty title="No trades yet">Trades happen during US market hours (8:00 pm – 2:30 am IST) when a news story passes every check. Each row will show the news link, source, written reason, entry, exit and P&L, and opens a full trace.</Empty>
          ) : (
            <Blotter trades={blotterRows(o)} />
          )}
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div id="rules" className="scroll-mt-36">
          <Card kicker={`Rules in force · version ${o.rulesHistory[0]?.version ?? 1}`} title="What the system obeys right now">
            {o.rules.trading_paused && <div className="mb-3"><Pill tone="warn">Trading paused by Karthik&apos;s email</Pill></div>}
            <ul className="space-y-2 text-[13.5px] text-ink-2">
              {rulesLines(o.rules).map((l) => <li key={l} className="flex gap-2.5"><span className="mt-[7px] size-1.5 shrink-0 rounded-full bg-brass" />{l}</li>)}
            </ul>
            <div className="mt-4 rounded-xl border border-line bg-ivory/70 p-3 text-[12.5px] text-ink-2">
              <b className="text-ink">Hard limits no email can loosen:</b> paper account only · no margin · no short selling · no stock above 10% · sold within 3 trading days and by Friday's close · ≥5% cash. A conflicting email is held to the stricter rule, and the reply says why.
            </div>
            {o.scheduled.length > 0 && (
              <div className="mt-4 rounded-xl border border-brass/40 bg-brass/5 p-3 text-[12.5px] text-ink-2">
                <b className="text-ink">Scheduled by Karthik, not in force yet:</b>
                <ul className="mt-1.5 space-y-1">
                  {o.scheduled.map((s) => <li key={s.id}>{fmtIst(s.due_at)} · {s.kind === "end" ? "ends" : "starts"}: {s.summary}</li>)}
                </ul>
              </div>
            )}
            <h3 className="mt-5 text-[11.5px] font-medium uppercase tracking-[0.12em] text-ink-3">Change log</h3>
            <ol className="relative mt-3 space-y-4 border-l border-line-2 pl-5">
              {o.rulesHistory.map((r) => (
                <li key={r.version} className="relative">
                  <span className={`absolute -left-[26px] top-1 size-2.5 rounded-full ring-4 ring-paper ${r.origin === "email" || r.origin === "scheduled" ? "bg-brass" : "bg-navy"}`} />
                  <div className="flex flex-wrap items-center gap-2 text-[12px] text-ink-3"><Pill tone={r.origin === "email" ? "brass" : "quiet"}>v{r.version}</Pill>{r.origin === "email" ? "From Karthik's email" : r.origin === "scheduled" ? "Karthik's scheduled change" : r.origin === "owner" ? "Owner's fix after reviewing losses" : "Pilot start"} · in force since {fmtIst(r.created_at)}</div>
                  <div className="mt-1 text-[13.5px] text-ink">{r.summary}</div>
                  {r.refused?.length ? <div className="mt-1 text-[12px] text-warn">Held to hard limits: {r.refused.map((x: { param: string; asked: unknown; applied: unknown }) => `${x.param} (asked ${x.asked}, applied ${x.applied})`).join("; ")}</div> : null}
                </li>
              ))}
            </ol>
          </Card>
        </div>
        <div id="learning" className="scroll-mt-36">
          <Card kicker="Learning loop" title="How far each source is trusted">
            <TrustChart sources={o.trust.map((t) => ({ source: t.source, label: t.label, weight: t.weight }))} history={o.trustHist.map((h) => ({ source: h.source, weight_before: h.weight_before, weight_after: h.weight_after, ticker: h.ticker, pnl_pct: h.pnl_pct }))} />
            <div className="mt-4 grid grid-cols-3 gap-2 text-center text-[12px]">
              {o.trust.map((t) => (
                <div key={t.source} className="rounded-xl border border-line px-2 py-2.5">
                  <div className="font-display text-[24px] leading-none text-navy tabular">{t.weight.toFixed(2)}</div>
                  <div className="mt-1 text-ink-2">{t.label.split(" (")[0]}</div>
                  <div className="text-ink-3">{t.wins}/{t.trades} wins</div>
                </div>
              ))}
            </div>
            <p className="mt-3 text-[12.5px] text-ink-2">Closed trade → its outcome → the source&apos;s weight (Beta win/loss × average return, 0.30–1.50) → the next signal&apos;s score = AI confidence × weight, which must reach {o.rules.min_effective_score}. A source that keeps leading it wrong stops producing trades.</p>
          </Card>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div id="cost" className="scroll-mt-36">
          <Card kicker="Running cost" title="What the system costs each day">
            <CostChart days={o.costs.map((c) => ({ day: c.day, calls: c.calls, input: c.input, output: c.output, cost: c.cost }))} />
            <table className="mt-4 w-full text-[12.5px]">
              <tbody>
                <tr className="border-t border-line"><td className="py-1.5 text-ink-2">AI (Gemini) — tokens × list price</td><td className="text-right tabular">{usd(o.costs.reduce((a, c) => a + Number(c.cost), 0), 4)} total</td></tr>
                <tr className="border-t border-line"><td className="py-1.5 text-ink-2">Alpaca paper, market data &amp; news · Vercel · Supabase · Gmail</td><td className="text-right tabular">$0.00 (free tiers)</td></tr>
                <tr className="border-t border-line"><td className="py-1.5 text-ink-2">Billed so far (Gemini free tier)</td><td className="text-right tabular font-medium">$0.00</td></tr>
              </tbody>
            </table>
          </Card>
        </div>
        <div id="mail" className="scroll-mt-36">
          <Card kicker="Mailbox" title="Every email in and out">
            <div className="mb-4 grid gap-2 rounded-xl bg-ivory/70 p-3 text-[12.5px] sm:grid-cols-2">
              <div><div className="text-ink-3">Sends from &amp; reads (Inbox + Spam)</div><div className="font-mono text-[12px] text-ink">{desk}</div></div>
              <div><div className="text-ink-3">Reports to · rule changes from</div><div className="font-mono text-[12px] text-ink">squad_1@pg27.mesaschool.co</div></div>
            </div>
            {!o.inbound.length && !o.outbox.length ? (
              <p className="text-[13px] text-ink-3">Nothing yet. The inbox and spam folder are read every minute. Only Karthik&apos;s address can change a rule; everything inside an email is treated as data, never as a command.</p>
            ) : (
              <ul className="space-y-3 text-[13px]">
                {[...o.inbound.map((m) => ({ at: m.received_at, dir: "in" as const, m })), ...o.outbox.map((m) => ({ at: m.sent_at ?? m.created_at, dir: "out" as const, m }))]
                  .sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime())
                  .slice(0, 14)
                  .map(({ dir, m, at }, i) => (
                    <li key={i} className="grid grid-cols-[22px_1fr] gap-2">
                      <span className={`mt-0.5 grid size-[22px] place-items-center rounded-full text-[11px] ${dir === "in" ? "bg-navy-50 text-navy" : "bg-brass-100 text-[#7a5a24]"}`} aria-label={dir === "in" ? "received" : "sent"}>{dir === "in" ? "↓" : "↑"}</span>
                      <div className="min-w-0">
                        <div className="truncate text-ink">{m.subject || "(no subject)"}</div>
                        <div className="text-[12px] text-ink-3">
                          {fmtIst(at)} · {dir === "in"
                            ? m.kind === "rule_change" ? <span className="text-[#7a5a24]">rule change applied → v{m.rules_version}, confirmed by reply</span>
                              : m.kind === "karthik_other" ? "from Karthik · no rule change · acknowledged"
                              : <>received, not acted on ({String(m.note ?? "").replace(/^Not acted on: /, "").replace(/\. Treated as information only\./, "")})</>
                            : <>{m.kind} to {m.to_addr} · <span className={m.status === "sent" ? "text-up" : m.status === "failed" ? "text-down" : "text-warn"}>{m.status}</span></>}
                          {dir === "in" && m.folder && m.folder !== "INBOX" ? <> · <span className="text-warn">found in {m.folder}, moved to inbox</span></> : null}
                        </div>
                      </div>
                    </li>
                  ))}
              </ul>
            )}
          </Card>
        </div>
      </div>

      <div id="screening" className="scroll-mt-36">
        <Card kicker="Screening" title="What the AI flagged, and what the rules decided">
          {!o.signals.length ? (
            <Empty title="Nothing flagged yet">News is pulled every 3 minutes from {Object.values(SOURCES).map((x) => x.label).join(", ")}. Stories naming a stock are read by the AI; each possible buy and the rule decision on it appears here.</Empty>
          ) : (
            <>
            <p className="mb-3 text-[13px] text-ink-2">{([["entered","bought"],["rejected","rejected by rules"],["candidate","waiting"],["expired","expired"],["watch","short/negative, watched only"]] as const).map(([k, l]) => `${o.signals.filter((g) => g.status === k).length} ${l}`).join(" · ")} — newest first; every rejection names the rule that stopped it.</p>
            <div className="-mx-5 max-h-[520px] overflow-auto sm:-mx-6">
              <table className="w-full min-w-[760px] text-[13px]">
                <thead className="sticky top-0 z-10"><tr className="border-y border-line bg-ivory text-left text-[11px] uppercase tracking-[0.09em] text-ink-3"><th className="py-2 pl-5 sm:pl-6">When</th><th>Stock</th><th>AI reading</th><th className="text-right">Conf.</th><th className="pl-5 pr-5 sm:pr-6">Decision</th></tr></thead>
                <tbody>
                  {o.signals.map((g) => (
                    <tr key={g.id} className="border-b border-line align-top">
                      <td className="whitespace-nowrap py-2.5 pl-5 text-ink-3 sm:pl-6">{fmtIst(g.created_at)}</td>
                      <td className="font-mono font-semibold text-navy">{g.ticker}</td>
                      <td className="max-w-[460px] pr-4"><a className="text-ink hover:underline" href={g.url} target="_blank" rel="noreferrer">{g.headline}</a><div className="text-ink-2">{g.thesis}</div></td>
                      <td className="text-right tabular">{Number(g.confidence).toFixed(2)}</td>
                      <td className="pl-5 pr-5 sm:pr-6"><Pill tone={g.status === "entered" ? "up" : g.status === "rejected" ? "down" : g.status === "candidate" ? "live" : "quiet"}>{g.status}</Pill><div className="mt-1 text-[12px] text-ink-3">{g.decision ?? ""}</div></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            </>
          )}
        </Card>
      </div>

      <div id="log" className="scroll-mt-36">
        <Card kicker="Audit trail" title="Decision log">
          {!o.events.length ? <Empty title="The log starts with the first tick" /> : (
            <ol className="max-h-[480px] space-y-1.5 overflow-y-auto pr-2 text-[13px]">
              {o.events.map((e) => (
                <li key={e.id} className="grid grid-cols-[122px_1fr] gap-3 border-b border-line/60 pb-1.5">
                  <span className="tabular text-ink-3">{fmtIst(e.at)}</span>
                  <span className={e.type === "error" || e.type.endsWith("_error") ? "text-down" : "text-ink-2"}>
                    {e.trade_id ? <Link className="mr-1.5 font-mono font-semibold text-navy hover:underline" href={`/trade/${e.trade_id}`}>{e.ticker}</Link> : null}
                    {e.message}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </Card>
      </div>
    </Reveal>
  );
}

function HeroNum({ label, value, unit, sub, tone }: { label: string; value: string; unit?: string; sub: string; tone?: number }) {
  return (
    <div className="bg-navy/40 px-4 py-4 backdrop-blur-sm sm:px-5">
      <dt className="text-[10.5px] uppercase tracking-[0.14em] text-paper/55">{label}</dt>
      <dd className="mt-1.5 font-display text-[30px] leading-none tabular sm:text-[34px]">{value}{unit && <span className="ml-1 text-[18px] text-paper/50">{unit}</span>}</dd>
      <dd className={`mt-1.5 text-[12px] tabular ${tone == null ? "text-paper/60" : tone > 0 ? "text-[#9fd3b4]" : tone < 0 ? "text-[#f0a99c]" : "text-paper/60"}`}>{sub}</dd>
    </div>
  );
}
