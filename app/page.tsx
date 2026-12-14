import Link from "next/link";
import { BlurText, Reveal } from "@/components/motion-kit";
import { Card, Empty, EquityChart, Money, Pct, Pill, Progress20, Stat, StatusTrade, TickerLink, WeightBar, toneOf } from "@/components/ui";
import { SOURCES } from "@/lib/news";
import { daysLeft, overview } from "@/lib/queries";
import { rulesLines } from "@/lib/report";
import { db } from "@/lib/server";
import { fmtDay, fmtIst, pct, usd } from "@/lib/time";

export const dynamic = "force-dynamic";

export default async function KarthikView() {
  const o = await overview(await db());
  const s = o.stats;
  const open = o.trades.filter((t) => ["pending", "open", "closing"].includes(t.status));
  return (
    <Reveal className="space-y-6">
      <section data-reveal className="hero relative overflow-hidden rounded-[20px] px-6 py-8 text-paper sm:px-10 sm:py-10">
        <div className="hero-glow -right-40 -top-40" />
        <div className="hero-grain" />
        <div className="relative">
          <div className="text-[11.5px] font-medium uppercase tracking-[0.16em] text-brass">Karthik · investment head · full picture</div>
          <BlurText text="Every trade, the news behind it, and why." className="mt-2 max-w-3xl font-display text-[34px] leading-[1.08] sm:text-[46px]" />
          <p className="mt-3 max-w-2xl text-[14.5px] text-paper/75">
            The system reads public news and filings, the AI turns each story into a checked reading, and code applies the committee&apos;s rules before any order. Runs on its own every US trading day, 14–18 Dec 2026.
          </p>
          <div className="mt-7 grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-5">
            <HeroNum label="Portfolio value" value={usd(s.equity, 0)} sub={`${pct(s.ret)} vs $100,000`} />
            <HeroNum label="Completed trades" value={`${s.done} / 20`} sub={`${s.open} open now`} />
            <HeroNum label="Win rate" value={s.winRate == null ? "—" : `${s.winRate.toFixed(0)}%`} sub={`${s.wins} won · ${s.done - s.wins} lost`} />
            <HeroNum label="Realised P&L" value={usd(s.realized, 0)} sub="from closed trades" />
            <HeroNum label="Cash" value={`${s.cashPct.toFixed(0)}%`} sub={`floor ${o.rules.min_cash_pct}% · largest stock ${s.maxWeight.toFixed(1)}%`} />
          </div>
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-[1.6fr_1fr]">
        <Card kicker="Portfolio" title="Value against the $100,000 start">
          <EquityChart points={o.snaps} />
        </Card>
        <Card kicker="Target" title="20 completed trades">
          <Progress20 done={s.done} open={s.open} />
          <p className="mt-3 text-[13px] text-ink-2">
            <span className="inline-block size-2 rounded-sm bg-navy" /> bought and sold · <span className="inline-block size-2 rounded-sm bg-brass" /> open · quality first: a trade must pass every check, then pacing spreads entries over the week (≤{o.rules.max_new_trades_per_day}/day).
          </p>
          <dl className="mt-4 grid grid-cols-2 gap-3 text-[13px]">
            <div><dt className="text-ink-3">News read</dt><dd className="tabular text-[18px] text-navy">{o.news.read.toLocaleString()}</dd></div>
            <div><dt className="text-ink-3">Possible buys found</dt><dd className="tabular text-[18px] text-navy">{o.signals.length}</dd></div>
            <div><dt className="text-ink-3">Best trade</dt><dd>{s.best ? <><b>{s.best.ticker}</b> <Pct v={s.best.pnl_pct} /></> : "—"}</dd></div>
            <div><dt className="text-ink-3">Worst trade</dt><dd>{s.worst ? <><b>{s.worst.ticker}</b> <Pct v={s.worst.pnl_pct} /></> : "—"}</dd></div>
          </dl>
        </Card>
      </div>

      <Card kicker="Now" title="Open positions" action={<span className="text-[12px] text-ink-3">Prices as of the last tick</span>}>
        {!open.length ? (
          <Empty title="No open positions">When a news story passes every check during US market hours (8:00 pm – 2:30 am IST), the position appears here with its sell-by countdown.</Empty>
        ) : (
          <div className="-mx-2 overflow-x-auto">
            <table className="w-full min-w-[760px] text-[13.5px]">
              <thead><tr className="text-left text-[11.5px] uppercase tracking-[0.08em] text-ink-3"><th className="px-2 py-2">Stock</th><th className="px-2">Bought</th><th className="px-2 text-right">Entry</th><th className="px-2 text-right">Now</th><th className="px-2 text-right">P&L</th><th className="px-2 text-right">% of portfolio</th><th className="px-2">Must sell by</th><th className="px-2">Status</th></tr></thead>
              <tbody>
                {open.map((t) => {
                  const p = o.positions.find((x) => x.symbol === t.ticker);
                  const left = daysLeft(t.deadline_date, o.calendar.today, o.calendar.tradingDays);
                  const w = p ? (Number(p.value) / s.equity) * 100 : null;
                  return (
                    <tr key={t.id} className="border-t border-line">
                      <td className="px-2 py-2.5"><TickerLink id={t.id} ticker={t.ticker} /></td>
                      <td className="px-2">{fmtIst(t.opened_at ?? t.created_at)}</td>
                      <td className="px-2 text-right"><Money v={t.entry_price} /></td>
                      <td className="px-2 text-right"><Money v={p?.price} /></td>
                      <td className="px-2 text-right"><Money v={p?.pl} signed /> <span className="text-[12px]"><Pct v={p?.plpc} /></span></td>
                      <td className="px-2 text-right tabular">{w == null ? "—" : <span className={w > o.rules.max_position_pct ? "text-down" : ""}>{w.toFixed(1)}%</span>}</td>
                      <td className="px-2">{t.deadline_date ? <>{fmtDay(t.deadline_date)} close <Pill tone={left === 0 ? "warn" : "quiet"}>{left === 0 ? "sell today" : `${left} trading day${left === 1 ? "" : "s"} left`}</Pill></> : "after fill"}</td>
                      <td className="px-2"><StatusTrade s={t.status} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card kicker="Record" title="Every trade and its reason" action={<span className="text-[12px] text-ink-3">Click a ticker for the full trace: news → AI reading → rule checks → order → outcome</span>}>
        {!o.trades.length ? (
          <Empty title="No trades yet">The first trades can happen after the US open (8:00 pm IST). Each will show its news link, the source, the written reason, entry and exit.</Empty>
        ) : (
          <ul className="divide-y divide-line">
            {o.trades.map((t) => (
              <li key={t.id} className="grid gap-2 py-3.5 sm:grid-cols-[110px_1fr_220px]">
                <div className="flex items-center gap-2 sm:block">
                  <TickerLink id={t.id} ticker={t.ticker} />
                  <div className="text-[12px] text-ink-3 sm:mt-1">{fmtIst(t.opened_at ?? t.created_at)}</div>
                  <div className="sm:mt-1"><StatusTrade s={t.status} /></div>
                </div>
                <div className="min-w-0">
                  <a href={t.url} target="_blank" rel="noreferrer" className="font-medium text-ink hover:text-navy hover:underline">{t.headline}</a>
                  <div className="mt-0.5 text-[12px] text-ink-3">{SOURCES[t.source]?.label ?? t.source} · news {fmtIst(t.news_at)} · {String(t.event_type ?? "").replace(/_/g, " ")}</div>
                  <p className="mt-1 text-[13px] text-ink-2">{t.thesis}</p>
                  {t.exit_reason && <p className="mt-1 text-[12.5px] text-ink-3">Exit: {t.exit_reason}</p>}
                </div>
                <div className="text-[13px] sm:text-right">
                  <div className="tabular">{usd(t.notional)} · <Money v={t.entry_price} /> → <Money v={t.exit_price} /></div>
                  {t.status === "closed" ? <div className="mt-1 text-[15px]"><Money v={t.pnl} signed /> <Pct v={t.pnl_pct} /></div> : <div className="mt-1 text-ink-3">{t.deadline_date ? `sell by ${fmtDay(t.deadline_date)}` : "awaiting fill"}</div>}
                  <div className="mt-1 text-[12px] text-ink-3">confidence {t.confidence?.toFixed(2)} × trust {t.trust_at_entry?.toFixed(2)}</div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card kicker={`Rules in force · version ${o.rulesHistory[0]?.version ?? 1}`} title="What the system must obey">
          {o.rules.trading_paused && <div className="mb-3"><Pill tone="warn">Trading paused by email</Pill></div>}
          <ul className="space-y-2 text-[13.5px] text-ink-2">
            {rulesLines(o.rules).map((l) => <li key={l} className="flex gap-2"><span className="mt-2 size-1.5 shrink-0 rounded-full bg-brass" />{l}</li>)}
          </ul>
          <div className="mt-4 rounded-xl bg-ivory p-3 text-[12.5px] text-ink-2">
            <b className="text-ink">Hard limits no email can loosen:</b> paper account only · no margin · no short selling · no stock above 10% · sold within 3 trading days · at least 5% cash. If an emailed change conflicts, the stricter rule applies and the reply says why.
          </div>
          <h3 className="mt-5 text-[12px] font-medium uppercase tracking-[0.1em] text-ink-3">Changes</h3>
          <ol className="mt-2 space-y-2 text-[13px]">
            {o.rulesHistory.map((r) => (
              <li key={r.version} className="flex gap-3">
                <Pill tone={r.origin === "email" ? "brass" : "quiet"}>v{r.version}</Pill>
                <div>
                  <div className="text-ink">{r.summary}</div>
                  <div className="text-[12px] text-ink-3">{r.origin === "email" ? "From Karthik's email" : "Pilot start"} · {fmtIst(r.created_at)}{r.refused?.length ? ` · held to hard limits: ${r.refused.map((x: { param: string }) => x.param).join(", ")}` : ""}</div>
                </div>
              </li>
            ))}
          </ol>
        </Card>

        <Card kicker="Learning" title="Sources and how far each is trusted">
          <p className="mb-4 text-[13px] text-ink-2">Every source starts at 1.00 (neutral). After each closed trade, its source&apos;s weight moves with the outcome (a Beta win/loss estimate and a moving average of return). A buy needs AI confidence × trust ≥ {o.rules.min_effective_score}, so a source that keeps misleading stops producing trades.</p>
          <ul className="space-y-4">
            {o.trust.map((t) => {
              const hist = o.trustHist.filter((h) => h.source === t.source);
              return (
                <li key={t.source}>
                  <div className="flex items-baseline justify-between gap-3">
                    <div className="font-medium text-ink">{t.label}</div>
                    <div className="tabular font-display text-[22px] text-navy">{t.weight.toFixed(2)}</div>
                  </div>
                  <WeightBar w={t.weight} />
                  <div className="mt-1 text-[12px] text-ink-3">{t.trades} closed trades · {t.wins} wins{hist.length ? ` · path ${[hist[0].weight_before, ...hist.map((h) => h.weight_after)].map((x) => x.toFixed(2)).join(" → ")}` : " · no outcomes yet"}</div>
                  <div className="text-[12px] text-ink-3">{SOURCES[t.source]?.why}</div>
                </li>
              );
            })}
          </ul>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card kicker="Running cost" title="Cost of running the system, per day">
          <table className="w-full text-[13.5px]">
            <thead><tr className="text-left text-[11.5px] uppercase tracking-[0.08em] text-ink-3"><th className="py-2">Day (IST)</th><th className="text-right">AI calls</th><th className="text-right">Tokens in / out</th><th className="text-right">AI cost</th><th className="text-right">Other</th></tr></thead>
            <tbody>
              {!o.costs.length && <tr><td colSpan={5} className="py-3 text-ink-3">No AI calls yet. Every call is logged with its tokens.</td></tr>}
              {o.costs.map((c) => (
                <tr key={c.day} className="border-t border-line">
                  <td className="py-2">{fmtDay(c.day)}</td>
                  <td className="text-right tabular">{c.calls}{c.failed ? <span className="text-warn"> ({c.failed} failed)</span> : null}</td>
                  <td className="text-right tabular">{Number(c.input).toLocaleString()} / {Number(c.output).toLocaleString()}</td>
                  <td className="text-right tabular">{usd(c.cost, 4)}</td>
                  <td className="text-right tabular">$0.00</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-3 text-[12px] text-ink-3">AI cost = tokens × Gemini list price (what it would cost on a paid key; the free tier bills $0). Other: Alpaca paper, market data and news, Vercel, Supabase and Gmail are all on free tiers ($0).</p>
        </Card>

        <Card kicker="Email" title="Mailbox: rule changes and reports">
          <ul className="space-y-3 text-[13px]">
            {!o.inbound.length && !o.outbox.length && <li className="text-ink-3">Nothing yet. The inbox is read every minute; only emails from Karthik&apos;s address can change a rule, and everything inside an email is treated as data, never as a command.</li>}
            {o.inbound.map((m) => (
              <li key={m.message_id} className="flex gap-3">
                <Pill tone={m.kind === "rule_change" ? "brass" : m.kind === "ignored" ? "quiet" : "live"}>{m.kind === "rule_change" ? `In · rule change v${m.rules_version}` : m.kind === "ignored" ? "In · not acted on" : m.kind === "karthik_other" ? "In · from Karthik" : `In · ${m.kind}`}</Pill>
                <div className="min-w-0"><div className="truncate text-ink">{m.subject || "(no subject)"}</div><div className="text-[12px] text-ink-3">{fmtIst(m.received_at)} · {m.kind === "rule_change" ? m.parsed?.summary : m.note ?? m.parsed?.summary ?? ""}</div></div>
              </li>
            ))}
            {o.outbox.map((m, i) => (
              <li key={i} className="flex gap-3">
                <Pill tone={m.status === "sent" ? "up" : m.status === "failed" ? "down" : "warn"}>Out · {m.kind} · {m.status}</Pill>
                <div className="min-w-0"><div className="truncate text-ink">{m.subject}</div><div className="text-[12px] text-ink-3">{fmtIst(m.sent_at ?? m.created_at)}{m.last_error ? ` · ${m.last_error}` : ""}</div></div>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <Card kicker="Screening" title="Stories the AI flagged, and what the rules decided">
        {!o.signals.length ? (
          <Empty title="Nothing flagged yet">News is pulled every 3 minutes from {Object.values(SOURCES).map((x) => x.label).join(", ")}. Stories naming a stock are read by the AI; the possible buys and the rule decision on each appear here.</Empty>
        ) : (
          <div className="-mx-2 overflow-x-auto">
            <table className="w-full min-w-[760px] text-[13px]">
              <thead><tr className="text-left text-[11.5px] uppercase tracking-[0.08em] text-ink-3"><th className="px-2 py-2">When</th><th className="px-2">Stock</th><th className="px-2">AI reading</th><th className="px-2 text-right">Conf.</th><th className="px-2">Decision</th></tr></thead>
              <tbody>
                {o.signals.map((g) => (
                  <tr key={g.id} className="border-t border-line align-top">
                    <td className="whitespace-nowrap px-2 py-2 text-ink-3">{fmtIst(g.created_at)}</td>
                    <td className="px-2 font-mono font-semibold">{g.ticker}<div className="font-sans text-[11px] font-normal text-ink-3">{g.direction}</div></td>
                    <td className="px-2"><a className="hover:underline" href={g.url} target="_blank" rel="noreferrer">{g.headline}</a><div className="text-ink-2">{g.thesis}</div></td>
                    <td className="px-2 text-right tabular">{Number(g.confidence).toFixed(2)}</td>
                    <td className="px-2"><Pill tone={g.status === "entered" ? "up" : g.status === "rejected" ? "down" : g.status === "candidate" ? "live" : "quiet"}>{g.status}</Pill><div className="mt-1 text-[12px] text-ink-3">{g.decision ?? ""}</div></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card kicker="Audit trail" title="Decision log">
        {!o.events.length ? <Empty title="The log starts with the first tick" /> : (
          <ol className="max-h-[520px] space-y-1.5 overflow-y-auto pr-2 text-[13px]">
            {o.events.map((e) => (
              <li key={e.id} className="grid grid-cols-[130px_1fr] gap-3">
                <span className="tabular text-ink-3">{fmtIst(e.at)}</span>
                <span className={e.type === "error" || e.type.endsWith("_error") ? "text-down" : "text-ink-2"}>
                  {e.trade_id ? <Link className="mr-1 font-mono font-semibold text-navy hover:underline" href={`/trade/${e.trade_id}`}>{e.ticker}</Link> : null}
                  {e.message}
                </span>
              </li>
            ))}
          </ol>
        )}
      </Card>
      <p className="text-[12px] text-ink-3">Last tick: {o.lastTickAge == null ? "not yet" : `${o.lastTickAge}s ago`} · <span className={toneOf(s.dayChange) === "down" ? "text-down" : ""}>today {usd(s.dayChange, 0)}</span></p>
    </Reveal>
  );
}

function HeroNum({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div>
      <div className="text-[11px] uppercase tracking-[0.12em] text-paper/55">{label}</div>
      <div className="mt-1 font-display text-[30px] leading-none tabular">{value}</div>
      <div className="mt-1.5 text-[12px] text-paper/65 tabular">{sub}</div>
    </div>
  );
}
