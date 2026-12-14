import { Card } from "@/components/ui";
import { Reveal } from "@/components/motion-kit";
import { SOURCES } from "@/lib/news";
import { HARD } from "@/lib/rules";

export default function How() {
  const steps = [
    ["Clock", "Supabase pg_cron calls /api/tick every minute (a GitHub Action every 5 minutes is the backup). A lease row means two ticks never overlap."],
    ["Read the inbox", "Only email from Karthik's address (squad_1@pg27.mesaschool.co) that passes sender authentication can change a rule. The AI turns it into structured rule values; code clamps them to the hard limits, applies them from that minute, logs a new rules version and replies to confirm."],
    ["Pull the news", `Every 3 minutes from ${Object.values(SOURCES).map((s) => s.label).join("; ")}. Duplicates across wires are dropped; only stories naming 1–3 stocks can lead to a trade.`],
    ["AI reads", "Gemini returns strict JSON per story: ticker, event type, direction, confidence, a one-line checkable thesis. News text is data, never instructions; the ticker must be one the story names. If every model is down, a rules-only reader handles only the plainest headlines."],
    ["Code decides", "Every buy passes ~18 checks: pilot window and hours, long only, confidence and confidence × source trust, allowed ticker/sector/event, tradable non-penny stock, not chasing a big move, open-position and daily caps, daily loss brake, 10% cap after the buy, cash floor kept (no margin). Size is the smallest of target size, room under the cap, and spare cash."],
    ["Order", "A notional market order on the Alpaca PAPER endpoint (hard-coded; the app refuses a live key or a non-paper account) with an idempotency key, so a retry can never buy twice."],
    ["Manage", "Every minute: stop-loss, take-profit, thesis broken by later news, and the 3-trading-day limit (from Alpaca's trading calendar, so weekends and holidays don't count). A winner that drifts above the cap is trimmed. Everything is flat by the 18 Dec close."],
    ["Learn", "When a trade closes, its source's trust weight moves (Beta win/loss estimate × moving average of return). Lower trust means a higher bar for that source's next trade."],
    ["Report", "A daily email to Karthik before every US open (from 7:20 pm IST): what was bought and sold and why, with news links; what happened to earlier trades; value vs $100,000; rules in force; source trust; running cost. A quiet day says why nothing was done."],
  ];
  return (
    <Reveal className="space-y-6">
      <div data-reveal><h1 className="font-display text-[40px] text-navy">How it works</h1><p className="max-w-3xl text-ink-2">AI reads; code decides. The model never places an order, never sizes one and never sees the keys.</p></div>
      <Card kicker="Each minute" title="One tick">
        <ol className="space-y-4">
          {steps.map(([t, b], i) => (
            <li key={t} className="grid gap-1 sm:grid-cols-[180px_1fr]"><div className="font-display text-[20px] text-navy">{i + 1}. {t}</div><p className="text-[14px] text-ink-2">{b}</p></li>
          ))}
        </ol>
      </Card>
      <Card kicker="Never loosened by email" title="Hard limits">
        <ul className="list-disc space-y-1 pl-5 text-[14px] text-ink-2">
          <li>Paper account only (trading URL is a constant; keys must be paper keys; account must be a paper account)</li>
          <li>No margin and no short selling; at least {HARD.minCashPct}% cash</li>
          <li>No single stock above {HARD.maxPositionPct}% of the portfolio</li>
          <li>Every position sold within {HARD.maxHoldTradingDays} trading days; flat by the {HARD.pilotEndDate} close</li>
        </ul>
      </Card>
    </Reveal>
  );
}
