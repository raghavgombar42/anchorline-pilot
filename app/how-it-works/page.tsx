import Link from "next/link";
import { Card, Empty } from "@/components/ui";
import { Reveal } from "@/components/motion-kit";
import { SOURCES } from "@/lib/news";
import { HARD } from "@/lib/rules";
import { overview } from "@/lib/queries";
import { db } from "@/lib/server";
import { fmtIst, usd } from "@/lib/time";

export const dynamic = "force-dynamic";

type Node = { name: string; detail: string; live?: string };

function Column({ title, tone, sub, nodes }: { title: string; tone: "input" | "ai" | "code" | "output"; sub: string; nodes: Node[] }) {
  const head = {
    input: "bg-ivory text-ink border-line",
    ai: "bg-brass/15 text-navy border-brass/40",
    code: "bg-navy text-ivory border-navy",
    output: "bg-ivory text-ink border-line",
  }[tone];
  return (
    <div className="relative flex flex-col gap-2.5">
      <div className={`rounded-xl border px-4 py-3 ${head}`}>
        <div className="text-[11px] font-semibold uppercase tracking-[0.14em] opacity-80">{title}</div>
        <div className="mt-0.5 text-[12.5px] opacity-80">{sub}</div>
      </div>
      {nodes.map((n) => (
        <div key={n.name} className={`rounded-xl border bg-paper px-4 py-3 shadow-[var(--shadow-card)] ${tone === "ai" ? "border-brass/50" : "border-line"}`}>
          <div className="font-medium text-navy">{n.name}</div>
          <p className="mt-0.5 text-[12.5px] leading-snug text-ink-2">{n.detail}</p>
          {n.live ? <div className="mt-1.5 inline-block rounded-md bg-ivory px-2 py-0.5 text-[11.5px] tabular text-ink">{n.live}</div> : null}
        </div>
      ))}
    </div>
  );
}

function Arrow() {
  return (
    <div aria-hidden className="hidden items-center justify-center lg:flex">
      <svg width="28" height="16" viewBox="0 0 28 16"><path d="M0 8h24m-6-6 6 6-6 6" fill="none" stroke="var(--color-brass)" strokeWidth="1.6" /></svg>
    </div>
  );
}

export default async function How() {
  const o = await overview(await db());
  const llmCalls = o.costs.reduce((s, c) => s + Number(c.calls), 0);
  const llmCost = o.costs.reduce((s, c) => s + Number(c.cost), 0);
  const karthikMail = o.inbound.filter((m) => m.kind === "rule_change" || m.kind === "karthik_other").length;
  const ignoredMail = o.inbound.filter((m) => m.kind === "ignored").length;
  const reports = o.outbox.filter((m) => m.kind === "report" && m.status === "sent").length;
  const replies = o.outbox.filter((m) => m.kind === "reply" && m.status === "sent").length;
  const orders = o.trades.length * 2 - o.trades.filter((t) => t.status !== "closed").length;
  const shareSum = o.families.reduce((s, f) => s + Number(f.share_pct), 0);
  const emailVersions = o.rulesHistory.filter((r) => r.origin === "email").length;
  const recent = [...o.trustHist].reverse().slice(0, 8);
  const label = (s: string) => SOURCES[s]?.label.split(" (")[0] ?? s;

  const input: Node[] = [
    { name: `News feeds (${Object.keys(SOURCES).length} sources)`, detail: Object.values(SOURCES).map((s) => s.label.split(" (")[0]).join(" · ") + ". The system picked them; trust per source is learned.", live: `${o.news.total} stories pulled` },
    { name: "Karthik's emails", detail: "Desk inbox, INBOX and Spam. Only his exact, authenticated address can change rules; everything else is data.", live: `${karthikMail} from Karthik · ${ignoredMail} not acted on` },
    { name: "Alpaca paper account", detail: "Cash, equity, positions, orders and the trading calendar (company data).", live: o.acct ? `${usd(o.stats.equity)} · ${o.positions.length} positions` : "connects at go-live" },
    { name: "Family records", detail: "14 families and their share of the pool, used for the family view.", live: `${o.families.length} families · ${shareSum.toFixed(0)}% allocated` },
    { name: "Market prices", detail: "Latest trade and day move (IEX snapshot) for each candidate and holding." },
  ];
  const ai: Node[] = [
    { name: "News reader", detail: "One story in → strict JSON out: ticker (must be named in the story), event type, long/short, confidence 0–1, one checkable thesis. It cannot trade.", live: `${o.news.read} stories read` },
    { name: "Email → rules parser", detail: "Karthik's words in → whitelisted rule keys and values out, plus notes it couldn't map. Code validates and clamps them.", live: `${emailVersions} rule change${emailVersions === 1 ? "" : "s"} parsed` },
  ];
  const code: Node[] = [
    { name: "Quality gate", detail: "~19 checks per buy: window, hours, long only, confidence × source trust ≥ bar, lists, price, not chasing, caps, loss brake, 10% after the buy, cash floor." },
    { name: "Sizing + 10% cap", detail: "Smallest of target size, room under the cap, spare cash above the floor. Over-cap holdings are trimmed every minute." },
    { name: "Orders (idempotent)", detail: "Notional market orders on the hard-coded paper URL with a client order id, so a retry never doubles." },
    { name: "Exits", detail: "Stop-loss, take-profit, thesis broken by later news, and the 3-trading-day deadline from Alpaca's calendar." },
    { name: "Learning", detail: "On each close: the source's trust weight moves (Beta win estimate × average return), within 0.30–1.50." },
    { name: "Rails + clock", detail: "Email rules merged stricter-wins; lease row so ticks never overlap; every step logged." },
  ];
  const output: Node[] = [
    { name: "Paper orders", detail: "Buys and sells on the Alpaca paper account, each tied to a story.", live: `${Math.max(0, orders)} orders · ${o.stats.done} completed trades` },
    { name: "Daily report email", detail: "To Karthik before every US open (from 7:20 pm IST), quiet days included. One subject format.", live: `${reports} sent` },
    { name: "Rule-change replies", detail: "Confirms what changed, from when (IST), what was clamped and why.", live: `${replies} sent` },
    { name: "Dashboard (3 views)", detail: "Karthik full picture · Family · Mr Anand. No login; reads the database only." },
    { name: "Decision log", detail: "Every tick, read, check, order, exit, email and trust update, timestamped." },
  ];

  const feeds = [
    ["News", "every 3 min", "Normalised headline across wires; story id = hash of source + id; insert-if-new", `Per-source backoff 3 → 6 → 12 → 30 min, logged as news_source_down; other sources keep running`, "No new stories that cycle → nothing to read; open positions are still managed"],
    ["Inbox", "every minute", "Message-ID primary key; each mail processed once", "Karthik parse retried up to 5 ticks; IMAP error retried next tick", "Mail found in Spam is processed and moved to INBOX; folder shown in the mailbox log"],
    ["Broker sync", "every minute", "Orders matched by client order id (al-…)", "Next tick re-reads the broker; a submit first checks the id already exists", "Broker down → no new buys; status light turns red; the clock keeps trying"],
    ["Outbox (email)", "every minute", "idem_key per email: report:<date>, reply:<message-id>", "Backoff 2, 4, 8, 16, 30 min; failed after 6 attempts", "A failed send shows in the mailbox log and /api/health"],
    ["Clock", "every minute", "Lease row (3 min) so two ticks never overlap", "GitHub Action every 5 min is the backup caller", "/api/health reports the last tick age; red after 4 min"],
  ];

  return (
    <Reveal className="space-y-6">
      <div data-reveal>
        <div className="text-[11.5px] font-semibold uppercase tracking-[0.16em] text-brass">Component map</div>
        <h1 className="font-display text-[40px] leading-tight text-navy">How it works</h1>
        <p className="max-w-3xl text-ink-2">AI reads; code decides. Only two steps use a model, both turning text into structured data. The model never places an order, never sizes one and never sees the keys. Numbers below are live from the database.</p>
      </div>

      <div data-reveal className="grid gap-4 lg:grid-cols-[1fr_auto_0.9fr_auto_1.1fr_auto_1fr]">
        <Column title="Input" tone="input" sub="Data the system reads" nodes={input} />
        <Arrow />
        <Column title="AI" tone="ai" sub="Only true model steps" nodes={ai} />
        <Arrow />
        <Column title="Code" tone="code" sub="Deterministic, tested rules" nodes={code} />
        <Arrow />
        <Column title="Output" tone="output" sub="What it changes" nodes={output} />
      </div>

      <div data-reveal className="grid gap-6 lg:grid-cols-[0.9fr_1.1fr]">
        <Card kicker="Feedback loop" title="Outcomes change the next decision">
          <svg viewBox="0 0 360 250" className="mx-auto w-full max-w-[420px]" role="img" aria-label="Feedback loop: source, AI reading, score, trade, outcome, trust update, back to score">
            <defs><marker id="ah" markerWidth="8" markerHeight="8" refX="6" refY="4" orient="auto"><path d="M0 0 8 4 0 8z" fill="var(--color-brass)" /></marker></defs>
            <ellipse cx="180" cy="125" rx="128" ry="86" fill="none" stroke="var(--color-line)" strokeWidth="1.5" strokeDasharray="4 5" />
            {[
              [180, 39, "News source"],
              [300, 92, "AI confidence"],
              [300, 160, "Score = conf × trust"],
              [180, 211, "Trade + outcome"],
              [60, 160, "Trust update"],
              [60, 92, "Weight for next story"],
            ].map(([x, y, t], i) => (
              <g key={i}>
                <rect x={Number(x) - 62} y={Number(y) - 14} width="124" height="28" rx="14" fill={i === 4 ? "var(--color-navy)" : "var(--color-paper)"} stroke={i === 4 ? "var(--color-navy)" : "var(--color-line)"} />
                <text x={Number(x)} y={Number(y) + 4} textAnchor="middle" fontSize="11" fill={i === 4 ? "var(--color-ivory)" : "var(--color-ink)"}>{t}</text>
              </g>
            ))}
            <path d="M232 50 Q 285 60 292 76" fill="none" stroke="var(--color-brass)" strokeWidth="1.5" markerEnd="url(#ah)" />
            <path d="M300 107 L 300 143" fill="none" stroke="var(--color-brass)" strokeWidth="1.5" markerEnd="url(#ah)" />
            <path d="M290 175 Q 270 205 245 207" fill="none" stroke="var(--color-brass)" strokeWidth="1.5" markerEnd="url(#ah)" />
            <path d="M118 207 Q 85 200 70 177" fill="none" stroke="var(--color-brass)" strokeWidth="1.5" markerEnd="url(#ah)" />
            <path d="M60 145 L 60 109" fill="none" stroke="var(--color-brass)" strokeWidth="1.5" markerEnd="url(#ah)" />
            <path d="M122 92 Q 200 110 236 152" fill="none" stroke="var(--color-brass)" strokeWidth="1.5" strokeDasharray="3 3" markerEnd="url(#ah)" />
          </svg>
          <p className="mt-2 text-[13px] text-ink-2">A buy needs AI confidence × source trust ≥ {o.rules.min_effective_score}. Every closed trade moves its source&apos;s trust (Beta win estimate × moving average of return, kept within 0.30–1.50), so a source that keeps losing needs a stronger story next time.</p>
          <div className="mt-3 grid grid-cols-3 gap-2">
            {o.trust.map((t) => (
              <div key={t.source} className="rounded-lg border border-line bg-ivory/60 px-3 py-2 text-center">
                <div className="font-display text-[22px] tabular text-navy">{t.weight.toFixed(2)}</div>
                <div className="text-[11.5px] text-ink-3">{label(t.source)} · {t.wins}/{t.trades} wins</div>
              </div>
            ))}
          </div>
        </Card>

        <Card kicker="Real numbers" title="The last trust updates">
          {!recent.length ? (
            <Empty title="No closed trades yet">When the first trade closes, its source&apos;s weight before and after appears here, and the next score for that source uses the new weight.</Empty>
          ) : (
            <div className="-mx-5 overflow-x-auto sm:-mx-6">
              <table className="w-full min-w-[480px] text-[13px]">
                <thead><tr className="border-y border-line bg-ivory/70 text-left text-[11px] uppercase tracking-[0.09em] text-ink-3"><th className="py-2 pl-5 sm:pl-6">When</th><th>Trade</th><th>Source</th><th className="text-right">Return</th><th className="pr-5 text-right sm:pr-6">Trust</th></tr></thead>
                <tbody>
                  {recent.map((h) => (
                    <tr key={h.id} className="border-b border-line">
                      <td className="whitespace-nowrap py-2 pl-5 text-ink-3 sm:pl-6">{fmtIst(h.at)}</td>
                      <td>{h.trade_id ? <Link className="font-mono font-semibold text-navy hover:underline" href={`/trade/${h.trade_id}`}>{h.ticker}</Link> : h.ticker}</td>
                      <td className="text-ink-2">{label(h.source)}</td>
                      <td className={`text-right tabular ${h.pnl_pct > 0 ? "text-up" : "text-down"}`}>{h.pnl_pct > 0 ? "+" : ""}{h.pnl_pct.toFixed(2)}%</td>
                      <td className="pr-5 text-right tabular sm:pr-6">{h.weight_before.toFixed(2)} → <b className={h.weight_after >= h.weight_before ? "text-up" : "text-down"}>{h.weight_after.toFixed(2)}</b></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>

      <div data-reveal>
        <Card kicker="Feed loops" title="Cadence, dedupe, retry and failure">
          <div className="-mx-5 overflow-x-auto sm:-mx-6">
            <table className="w-full min-w-[860px] text-[13px]">
              <thead><tr className="border-y border-line bg-ivory/70 text-left text-[11px] uppercase tracking-[0.09em] text-ink-3"><th className="py-2 pl-5 sm:pl-6">Loop</th><th>Cadence</th><th>Dedupe</th><th>Retry / backoff</th><th className="pr-5 sm:pr-6">If it fails</th></tr></thead>
              <tbody>
                {feeds.map(([n, c, d, r, f]) => (
                  <tr key={n} className="border-b border-line align-top">
                    <td className="py-2.5 pl-5 font-medium text-navy sm:pl-6">{n}</td>
                    <td className="whitespace-nowrap pr-4 tabular">{c}</td>
                    <td className="pr-4 text-ink-2">{d}</td>
                    <td className="pr-4 text-ink-2">{r}</td>
                    <td className="pr-5 text-ink-2 sm:pr-6">{f}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-[12.5px] text-ink-3">AI calls so far: {llmCalls} (${llmCost.toFixed(3)} at list price; billed $0 on the free tier). If every model is down, a rules-only reader handles only the plainest headlines, and nothing is bought on a story it can&apos;t read.</p>
        </Card>
      </div>

      <div data-reveal>
        <Card kicker="Never loosened by email" title="Hard limits">
          <ul className="grid gap-2 text-[14px] text-ink-2 sm:grid-cols-2">
            <li className="rounded-lg border border-line bg-ivory/60 px-3 py-2">Paper account only: the trading URL is a constant, keys must be paper keys, the account must be a paper account</li>
            <li className="rounded-lg border border-line bg-ivory/60 px-3 py-2">No margin and no short selling; at least {HARD.minCashPct}% cash always</li>
            <li className="rounded-lg border border-line bg-ivory/60 px-3 py-2">No single stock above {HARD.maxPositionPct}% of the portfolio, checked at order time and every minute</li>
            <li className="rounded-lg border border-line bg-ivory/60 px-3 py-2">Every position sold within {HARD.maxHoldTradingDays} trading days, and never over a weekend: every Friday ends with nothing held</li>
          </ul>
        </Card>
      </div>
    </Reveal>
  );
}
