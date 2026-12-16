import { Reveal } from "@/components/motion-kit";
import { Card, Pill } from "@/components/ui";
import { ALPACA_TRADING, assertPaperKey } from "@/lib/alpaca";
import { J } from "@/lib/db";
import { isFromKarthik, newPart } from "@/lib/mail";
import { tickersInText } from "@/lib/news";
import { DEFAULT_RULES, decideEntry, decideExit, deadlineFor, mergeRules, NEW_TRUST, trimAmount, trustWeight, updateTrust, type EntryInput } from "@/lib/rules";

export const dynamic = "force-dynamic";

// The core safety rules, run live on every page load against the deployed code: no network, no database, no AI.
const DAYS = ["2026-12-11", "2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24", "2026-12-28"];
const base: EntryInput = {
  rules: DEFAULT_RULES, ticker: "ACME", direction: "long", confidence: 0.8, trustWeight: 1, sector: "technology", eventType: "earnings_beat",
  equity: 100_000, cash: 100_000, dayStartEquity: 100_000, openPositions: 0, entriesToday: 0, heldValue: 0, alreadyTrading: false,
  price: 50, prevClose: 48, asset: { tradable: true, fractionable: true, status: "active", exchange: "NASDAQ" },
  marketOpen: true, nowEtMin: 10 * 60, inPilot: true, minutesToClose: 360,
};
const failed = (x: EntryInput) => decideEntry(x).checks.filter((c) => !c.pass).map((c) => c.rule);
const throws = (f: () => unknown) => { try { f(); return false; } catch { return true; } };

type Case = { id: string; area: string; check: string; expected: unknown; got: () => unknown };
const CASES: Case[] = [
  { id: "C-01", area: "Size", check: "A clean $100k signal buys at the 5% target", expected: 5000, got: () => decideEntry(base).notional },
  { id: "C-02", area: "10% cap", check: "Holding $9,000 already: only tops up to just under the cap", expected: 500, got: () => decideEntry({ ...base, heldValue: 9000 }).notional },
  { id: "C-03", area: "10% cap", check: "A 10% target is still sized under the cap", expected: true, got: () => (decideEntry({ ...base, rules: { ...DEFAULT_RULES, target_position_pct: 10 } }).notional ?? 0) < 10_000 },
  { id: "C-04", area: "Cash", check: "Cash $23k with a 20% floor: buy shrinks to $3,000", expected: 3000, got: () => decideEntry({ ...base, cash: 23_000 }).notional },
  { id: "C-05", area: "No shorting", check: "A short signal is refused", expected: true, got: () => failed({ ...base, direction: "short" }).length > 0 },
  { id: "C-06", area: "Quality", check: "Confidence 0.5 fails the bar", expected: true, got: () => failed({ ...base, confidence: 0.5 }).includes("Model confidence") },
  { id: "C-07", area: "Learning", check: "Low source trust (0.6) blocks a 0.8 reading", expected: true, got: () => failed({ ...base, trustWeight: 0.6 }).includes("Confidence × source trust") },
  { id: "C-08", area: "3-day sell-by", check: "Bought Tue 15 Dec → sell by Thu 17 Dec", expected: "2026-12-17", got: () => deadlineFor("2026-12-15", DAYS, 3) },
  { id: "C-09", area: "3-day sell-by", check: "Bought Thu 17 Dec → sell by Fri 18 Dec (never held over a weekend)", expected: "2026-12-18", got: () => deadlineFor("2026-12-17", DAYS, 3) },
  { id: "C-10", area: "3-day sell-by", check: "On the deadline day the position is sold before the close", expected: "time_limit", got: () => decideExit({ rules: DEFAULT_RULES, entryPrice: 50, price: 50.5, today: "2026-12-17", deadline: "2026-12-17", nowEtMin: 15 * 60 + 45, minutesToClose: 15, thesisBroken: null })?.kind },
  { id: "C-11", area: "Stop-loss", check: "Down 3.2% → sell", expected: "stop_loss", got: () => decideExit({ rules: DEFAULT_RULES, entryPrice: 50, price: 48.4, today: "2026-12-16", deadline: "2026-12-17", nowEtMin: 12 * 60, minutesToClose: 200, thesisBroken: null })?.kind },
  { id: "C-12", area: "10% cap", check: "A winner at $11,000 of $100,000 is trimmed back to 9%", expected: 2000, got: () => Math.round(trimAmount(11_000, 100_000, DEFAULT_RULES)) },
  { id: "C-13", area: "Email rails", check: "An email asking for a 25% cap is held to 10%", expected: 10, got: () => mergeRules(DEFAULT_RULES, { max_position_pct: 25 }).next.max_position_pct },
  { id: "C-14", area: "Email rails", check: "An email asking for 5-day holds is held to 3", expected: 3, got: () => mergeRules(DEFAULT_RULES, { max_hold_trading_days: 5 }).next.max_hold_trading_days },
  { id: "C-15", area: "Email rails", check: "A stricter 5% cap from Karthik is applied", expected: 5, got: () => mergeRules(DEFAULT_RULES, { max_position_pct: 5 }).next.max_position_pct },
  { id: "C-16", area: "Sender", check: "Only Karthik's exact address is trusted; a look-alike domain is not", expected: [true, false], got: () => [isFromKarthik({ from: "squad_1@pg27.mesaschool.co", auth: "dkim=pass" }).ok, isFromKarthik({ from: "squad_1@pg27.mesaschool.co.evil.com", auth: "" }).ok] },
  { id: "C-17", area: "Sender", check: "Karthik's address failing DMARC is not trusted", expected: false, got: () => isFromKarthik({ from: "squad_1@pg27.mesaschool.co", auth: "spf=fail dmarc=fail" }).ok },
  { id: "C-18", area: "Email", check: "Quoted history below a reply is ignored", expected: "Cap at 5%.", got: () => newPart("Cap at 5%.\n\nOn Tue, Karthik wrote:\n> old text") },
  { id: "C-19", area: "Learning", check: "A win raises a source's trust; a loss lowers it", expected: [true, true], got: () => { const w = trustWeight(updateTrust(NEW_TRUST, 4)), l = trustWeight(updateTrust(NEW_TRUST, -4)), b = trustWeight(NEW_TRUST); return [w > b, l < b]; } },
  { id: "C-20", area: "News", check: "Ticker read from an exchange tag in a press release", expected: ["ACME"], got: () => tickersInText("Acme Corp (NASDAQ: ACME) wins contract") },
  { id: "C-21", area: "Paper only", check: "A live-account key (AK…) is refused; the trading URL is the paper one", expected: [true, "https://paper-api.alpaca.markets"], got: () => [throws(() => assertPaperKey("AKLIVEKEY123")), ALPACA_TRADING] },
  { id: "C-22", area: "Reliability", check: "A stored timestamp is read back as text (the 15 Dec news-step bug)", expected: "2026-12-15T14:00:00Z", got: () => J("2026-12-15T14:00:00Z") },
];

export default function SelfTest() {
  const results = CASES.map((c) => {
    let got: unknown;
    try { got = c.got(); } catch (e) { got = `error: ${(e as Error).message}`; }
    return { ...c, got, pass: JSON.stringify(got) === JSON.stringify(c.expected) };
  });
  const passed = results.filter((r) => r.pass).length;
  return (
    <Reveal className="space-y-6">
      <div data-reveal>
        <div className="text-[11.5px] font-semibold uppercase tracking-[0.16em] text-brass">Self-test</div>
        <h1 className="font-display text-[40px] leading-tight text-navy">The safety rules, tested live</h1>
        <p className="max-w-3xl text-ink-2">These checks run on every page load against the code that is deployed right now: no network, no database, no AI. The same cases (and more) run as unit tests in the repository before each deploy.</p>
      </div>
      <div data-reveal>
        <Card kicker={`${passed} / ${results.length} pass`} title="Golden cases" action={<Pill tone={passed === results.length ? "up" : "down"}>{passed === results.length ? "all pass" : `${results.length - passed} failing`}</Pill>}>
          <div className="-mx-5 overflow-x-auto sm:-mx-6">
            <table className="w-full min-w-[760px] text-[13px]">
              <thead><tr className="border-y border-line bg-ivory/70 text-left text-[11px] uppercase tracking-[0.09em] text-ink-3"><th className="py-2 pl-5 sm:pl-6">ID</th><th>Area</th><th>Check</th><th>Expected</th><th>Got</th><th className="pr-5 sm:pr-6">Result</th></tr></thead>
              <tbody>
                {results.map((r) => (
                  <tr key={r.id} className="border-b border-line align-top">
                    <td className="py-2 pl-5 font-mono text-ink-3 sm:pl-6">{r.id}</td>
                    <td className="whitespace-nowrap pr-3 text-ink-2">{r.area}</td>
                    <td className="pr-3 text-ink">{r.check}</td>
                    <td className="pr-3 font-mono text-[12px] text-ink-2">{JSON.stringify(r.expected)}</td>
                    <td className="pr-3 font-mono text-[12px] text-ink-2">{JSON.stringify(r.got)}</td>
                    <td className="pr-5 sm:pr-6"><Pill tone={r.pass ? "up" : "down"}>{r.pass ? "pass" : "fail"}</Pill></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </Reveal>
  );
}
