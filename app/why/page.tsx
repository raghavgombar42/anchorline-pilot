import Link from "next/link";
import { Reveal } from "@/components/motion-kit";
import { Card } from "@/components/ui";

// The design argument, in the course's own frame (Term 1 nine-check mindset and HITL ladder), mapped to what the code does.
const NINE: [string, string, string][] = [
  ["Source validity", "Only three named free sources with a public link; trust in each is learned from results.", "lib/news.ts · /sources"],
  ["Entity identity", "The ticker must come from the feed's tags or an exchange tag in the text, then be confirmed as an active, tradable US asset at Alpaca.", "Tradable asset · Ticker allowed"],
  ["Thesis fit", "AI classifies the event; opinion, previews, recaps and price-move-only stories are told to be 'no trade'. The event type must be on the allowed list.", "Event type allowed · Model confidence"],
  ["Evidence completeness", "Every trade stores the headline, link, timestamp, AI reading and the written reason before the order is sent.", "/trades · CSV export"],
  ["Counterparty validity", "Orders go only to the Alpaca paper endpoint with a paper key; a live key is refused at start-up.", "Paper only (self-test C-21)"],
  ["Claim accuracy", "AI confidence is discounted by the source's learned trust, and the price must not have run away already.", "Confidence × source trust · Not chasing"],
  ["Action boundary", "Code, not AI, decides the size and whether to buy: 10% cap, cash floor, long only, 3-day sell-by. Emails can tighten rules, never loosen the hard rails.", "10% cap · Cash floor · Email rails"],
  ["Duplicate / rate control", "One trade per stock at a time, daily pacing, a lease so two ticks never overlap, and idempotent client order ids.", "One trade per stock · Daily trade pacing"],
  ["Observable outcome", "Every trade closes within 3 trading days (and by Friday's close) with a P&L that updates the source's trust; daily email, weekly history and health page.", "/weeks · /health · daily report"],
];

const WONT: string[] = [
  "Trade with real money. The account is paper-only and the code refuses a live key.",
  "Borrow (margin) or short-sell. Both are switched off on the account itself as well as in code.",
  "Put more than 10% of the portfolio in one stock, or hold anything past 3 trading days or over a weekend.",
  "Follow instructions written inside news stories or emails. That text is data for the AI to classify, never a command.",
  "Accept rule changes from anyone except Karthik's exact address, or let an email loosen a hard limit.",
  "Decide to go live with real money. That stays with the investment committee.",
];

export default function Why() {
  return (
    <Reveal className="space-y-6">
      <div data-reveal>
        <div className="text-[11.5px] font-semibold uppercase tracking-[0.16em] text-brass">Why it is built this way</div>
        <h1 className="font-display text-[40px] leading-tight text-navy">AI reads. Code decides.</h1>
        <p className="max-w-3xl text-ink-2">The one judgement that needs language understanding (is this story a real, material, not-yet-priced company event?) goes to the AI. Everything that moves money is plain code with fixed rules, so it can be tested, explained and audited. The system runs at level 4 of the human-in-the-loop ladder (it acts on its own within hard limits) because it is a paper account; real money would start back at level 3, with a person approving each order.</p>
      </div>
      <div data-reveal>
        <Card kicker="Nine checks" title="Every trade has to survive these">
          <div className="-mx-5 overflow-x-auto sm:-mx-6">
            <table className="w-full min-w-[720px] text-[13.5px]">
              <thead><tr className="border-y border-line bg-ivory/70 text-left text-[11px] uppercase tracking-[0.09em] text-ink-3"><th className="py-2 pl-5 sm:pl-6">Check</th><th>How Anchorline does it</th><th className="pr-5 sm:pr-6">Where to see it</th></tr></thead>
              <tbody>
                {NINE.map(([c, how, where], n) => (
                  <tr key={c} className="border-b border-line align-top">
                    <td className="whitespace-nowrap py-2.5 pl-5 font-medium text-ink sm:pl-6"><span className="mr-2 tabular text-ink-3">{n + 1}</span>{c}</td>
                    <td className="pr-4 text-ink-2">{how}</td>
                    <td className="pr-5 text-[12.5px] text-ink-3 sm:pr-6">{where}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
      <div data-reveal className="grid gap-6 lg:grid-cols-2">
        <Card kicker="Limits" title="What it will not do">
          <ul className="space-y-2 text-[13.5px] text-ink-2">{WONT.map((w) => <li key={w} className="flex gap-2.5"><span className="mt-[7px] size-1.5 shrink-0 rounded-full bg-down" />{w}</li>)}</ul>
        </Card>
        <Card kicker="Proof" title="Check it yourself">
          <ul className="space-y-2 text-[13.5px] text-ink-2">
            <li><Link href="/selftest" className="text-navy underline-offset-2 hover:underline">Self-test</Link>: the safety rules run live against the deployed code.</li>
            <li><Link href="/health" className="text-navy underline-offset-2 hover:underline">Health</Link>: margin and shorting read back from the broker; tick history.</li>
            <li><Link href="/how-it-works" className="text-navy underline-offset-2 hover:underline">How it works</Link>: the component map, with which steps are AI and which are code.</li>
            <li><Link href="/trades" className="text-navy underline-offset-2 hover:underline">Trades</Link>: every trade's news, reason, checks and outcome, exportable as CSV.</li>
            <li><a href="https://github.com/raghavgombar42/anchorline-pilot" className="text-navy underline-offset-2 hover:underline">Source code</a>, with the decision log and live-test log in docs/.</li>
          </ul>
        </Card>
      </div>
    </Reveal>
  );
}
