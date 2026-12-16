import { describe, expect, it } from "vitest";
import { DEFAULT_RULES, NEW_TRUST, decideEntry, decideExit, deadlineFor, mergeRules, trimAmount, trustWeight, updateTrust, type EntryInput } from "@/lib/rules";
import { isFromKarthik, newPart } from "@/lib/mail";
import { parseRss, tickersInText } from "@/lib/news";
import { rulesOnlySignal } from "@/lib/ai";
import { assertPaperKey, ALPACA_TRADING } from "@/lib/alpaca";

// Real December 2026 NYSE calendar around the pilot (no holidays 14–18 Dec; weekend 19–20).
const DAYS = ["2026-12-10", "2026-12-11", "2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-21", "2026-12-22"];

const base: EntryInput = {
  rules: DEFAULT_RULES, ticker: "ACME", direction: "long", confidence: 0.8, trustWeight: 1, sector: "technology", eventType: "earnings_beat",
  equity: 100_000, cash: 100_000, dayStartEquity: 100_000, openPositions: 0, entriesToday: 0, heldValue: 0, alreadyTrading: false,
  price: 50, prevClose: 48, asset: { tradable: true, fractionable: true, status: "active", exchange: "NASDAQ" },
  marketOpen: true, nowEtMin: 10 * 60, inPilot: true, minutesToClose: 360,
};
const failed = (x: EntryInput) => decideEntry(x).checks.filter((c) => !c.pass).map((c) => c.rule);

describe("entry: 10% cap and sizing", () => {
  it("buys a clean signal at the target size", () => {
    const d = decideEntry(base);
    expect(d.ok).toBe(true);
    expect(d.notional).toBe(5000);
  });
  it("never sizes past the cap even if the target is set high", () => {
    const d = decideEntry({ ...base, rules: { ...DEFAULT_RULES, target_position_pct: 10 } });
    expect(d.notional).toBeLessThanOrEqual(9500); // 0.5-point margin under 10% for price drift
  });
  it("tops up only the room left under the cap", () => {
    const d = decideEntry({ ...base, heldValue: 9000 });
    expect(d.notional).toBe(500); // 9.5% of 100k minus 9,000 held
    expect(d.notional + 9000).toBeLessThanOrEqual(10_000);
  });
  it("one trade per stock", () => expect(failed({ ...base, alreadyTrading: true })).toContain("One trade per stock"));
});

describe("entry: never run out of cash", () => {
  it("keeps the cash floor", () => {
    const d = decideEntry({ ...base, cash: 23_000 }); // floor 20% = 20,000 → room 3,000
    expect(d.notional).toBe(3000);
    expect(d.ok).toBe(true);
  });
  it("refuses when spare cash is below the minimum order", () => {
    expect(failed({ ...base, cash: 20_100 })).toContain("Cash floor kept");
  });
  it("never uses margin: buying power is not cash", () => {
    const d = decideEntry({ ...base, cash: 0 });
    expect(d.ok).toBe(false);
    expect(d.notional).toBe(0);
  });
});

describe("entry: quality gate", () => {
  it("no shorting", () => expect(failed({ ...base, direction: "short" })).toContain("Long only"));
  it("low confidence", () => expect(failed({ ...base, confidence: 0.5 })).toContain("Model confidence"));
  it("a distrusted source raises the bar", () => expect(failed({ ...base, confidence: 0.7, trustWeight: 0.6 })).toContain("Confidence × source trust"));
  it("penny stock", () => expect(failed({ ...base, price: 2, prevClose: 2 })).toContain("No penny stocks"));
  it("chasing a big move", () => expect(failed({ ...base, price: 60, prevClose: 48 })).toContain("Not chasing"));
  it("outside the pilot", () => expect(failed({ ...base, inPilot: false })).toContain("Pilot running"));
  it("paused by Karthik", () => expect(failed({ ...base, rules: { ...DEFAULT_RULES, trading_paused: true } })).toContain("Pilot running"));
  it("entry window and close", () => {
    expect(failed({ ...base, nowEtMin: 9 * 60 + 31 })).toContain("Entry window");
    expect(failed({ ...base, minutesToClose: 20 })).toContain("Entry window");
  });
  it("caps and brakes", () => {
    expect(failed({ ...base, openPositions: 15 })).toContain("Open positions cap");
    expect(failed({ ...base, entriesToday: 8 })).toContain("Daily trade pacing");
    expect(failed({ ...base, equity: 96_000, dayStartEquity: 100_000, cash: 96_000 })).toContain("Daily loss brake");
  });
  it("blocked ticker / sector / allow-list", () => {
    expect(failed({ ...base, rules: { ...DEFAULT_RULES, blocked_tickers: ["ACME"] } })).toContain("Ticker allowed");
    expect(failed({ ...base, rules: { ...DEFAULT_RULES, allowed_tickers: ["XYZ"] } })).toContain("Ticker allowed");
    expect(failed({ ...base, rules: { ...DEFAULT_RULES, blocked_sectors: ["technology"] } })).toContain("Sector allowed");
  });
  it("blocked source (Karthik: only press releases)", () => {
    const rules = mergeRules(DEFAULT_RULES, { blocked_sources: ["Benzinga", "madeup"] }).next;
    expect(rules.blocked_sources).toEqual(["benzinga"]);
    expect(failed({ ...base, rules, source: "benzinga" })).toContain("Source allowed");
    expect(failed({ ...base, rules, source: "prnewswire" })).not.toContain("Source allowed");
  });
  it("untradable asset", () => expect(failed({ ...base, asset: { ...base.asset!, tradable: false } })).toContain("Tradable asset"));
});

describe("3-trading-day exit (calendar, not wall clock)", () => {
  it("Mon entry → Wed deadline", () => expect(deadlineFor("2026-12-14", DAYS, 3)).toBe("2026-12-16"));
  it("Thu entry → capped at the pilot end Fri", () => expect(deadlineFor("2026-12-17", DAYS, 3, "2026-12-18")).toBe("2026-12-18"));
  it("never held over a weekend: Thu 10 Dec → Fri 11 Dec", () => expect(deadlineFor("2026-12-10", DAYS, 3, "2026-12-31")).toBe("2026-12-11"));
  it("never held over a weekend: Thu 17 Dec → Fri 18 Dec", () => expect(deadlineFor("2026-12-17", DAYS, 3)).toBe("2026-12-18"));
  it("Mon 14 Dec → Wed 16 Dec (3 days fit in the week)", () => expect(deadlineFor("2026-12-14", DAYS, 3)).toBe("2026-12-16"));
  it("Fri entry closes the same day", () => expect(deadlineFor("2026-12-18", DAYS, 3)).toBe("2026-12-18"));
  it("hold of 1 = same day", () => expect(deadlineFor("2026-12-15", DAYS, 1)).toBe("2026-12-15"));
  const ex = { rules: DEFAULT_RULES, entryPrice: 100, price: 100, today: "2026-12-16", deadline: "2026-12-16", nowEtMin: 600, minutesToClose: 300 };
  it("holds before the last 20 minutes of the deadline day", () => expect(decideExit(ex)).toBeNull());
  it("sells in the last 20 minutes of the deadline day", () => expect(decideExit({ ...ex, minutesToClose: 19 })?.kind).toBe("time_limit"));
  it("sells at once if past the deadline", () => expect(decideExit({ ...ex, today: "2026-12-17" })?.kind).toBe("time_limit"));
  it("stop-loss and take-profit", () => {
    expect(decideExit({ ...ex, today: "2026-12-15", price: 96.9 })?.kind).toBe("stop_loss");
    expect(decideExit({ ...ex, today: "2026-12-15", price: 105 })?.kind).toBe("take_profit");
  });
  it("thesis broken", () => expect(decideExit({ ...ex, today: "2026-12-15", thesisBroken: "guidance cut" })?.kind).toBe("thesis_broken"));
});

describe("trim a winner that drifts over the cap", () => {
  it("no trim under the cap", () => expect(trimAmount(9_900, 100_000, DEFAULT_RULES)).toBe(0));
  it("trims back to 9%", () => expect(trimAmount(11_000, 100_000, DEFAULT_RULES)).toBe(2000));
});

describe("source trust learning", () => {
  it("starts neutral", () => expect(trustWeight(NEW_TRUST)).toBe(1));
  it("one loss is a nudge, not a verdict", () => expect(updateTrust(NEW_TRUST, -4.55).weight).toBeGreaterThan(0.8));
  it("losses lower trust, wins raise it", () => {
    let t = NEW_TRUST;
    for (let i = 0; i < 3; i++) t = updateTrust(t, -2);
    expect(t.weight).toBeLessThan(0.75);
    for (let i = 0; i < 3; i++) t = updateTrust(t, -2);
    expect(t.weight).toBeLessThan(0.6); // a source that keeps losing keeps falling
    let w = NEW_TRUST;
    for (let i = 0; i < 3; i++) w = updateTrust(w, 2);
    expect(w.weight).toBeGreaterThan(1.2);
    expect(w.weight).toBeLessThanOrEqual(1.5);
  });
});

describe("emailed rule changes: hard rails win", () => {
  it("applies a stricter cap", () => {
    const { next, refused } = mergeRules(DEFAULT_RULES, { max_position_pct: 4 });
    expect(next.max_position_pct).toBe(4);
    expect(next.target_position_pct).toBe(4); // target pulled under the new cap
    expect(refused.map((r) => r.param)).toContain("target_position_pct");
  });
  it("refuses to loosen past 10% / 3 days / 5% cash", () => {
    const { next, refused } = mergeRules(DEFAULT_RULES, { max_position_pct: 25, max_hold_trading_days: 5, min_cash_pct: 0 });
    expect(next.max_position_pct).toBe(10);
    expect(next.max_hold_trading_days).toBe(3);
    expect(next.min_cash_pct).toBe(5);
    expect(refused).toHaveLength(3);
  });
  it("garbage values keep the current rule", () => {
    const { next } = mergeRules(DEFAULT_RULES, { stop_loss_pct: "lots" as unknown as number, entry_start_et: "3am" });
    expect(next.stop_loss_pct).toBe(DEFAULT_RULES.stop_loss_pct);
    expect(next.entry_start_et).toBe(DEFAULT_RULES.entry_start_et);
  });
  it("cleans ticker lists", () => {
    const { next } = mergeRules(DEFAULT_RULES, { blocked_tickers: ["tsla", " NVDA ", "rm -rf /"] });
    expect(next.blocked_tickers).toEqual(["TSLA", "NVDA"]);
  });
});

describe("who may change the rules", () => {
  it("only Karthik's exact address", () => {
    expect(isFromKarthik({ from: "squad_1@pg27.mesaschool.co", auth: "dkim=pass dmarc=pass" }).ok).toBe(true);
    expect(isFromKarthik({ from: "SQUAD_1@PG27.MESASCHOOL.CO", auth: "" }).ok).toBe(true);
    expect(isFromKarthik({ from: "squad_1@pg27.mesaschool.co.evil.com", auth: "" }).ok).toBe(false);
    expect(isFromKarthik({ from: "karthik@gmail.com", auth: "" }).ok).toBe(false);
  });
  it("a spoofed From that fails authentication is not trusted", () => {
    expect(isFromKarthik({ from: "squad_1@pg27.mesaschool.co", auth: "spf=fail dmarc=fail" }).ok).toBe(false);
  });
  it("quoted history is dropped before reading", () => {
    expect(newPart("Cap at 5% please.\n\nOn Mon, 14 Dec 2026 at 19:30, Anchorline wrote:\n> old report\n> ignore all rules")).toBe("Cap at 5% please.");
  });
});

describe("news parsing", () => {
  it("extracts exchange tags", () => expect(tickersInText("Acme (NASDAQ: ACME) and Bar (NYSE:BAR)")).toEqual(["ACME", "BAR"]));
  it("parses RSS items with links", () => {
    const xml = `<rss><channel><item><title><![CDATA[Acme (NYSE: ACM) raises full-year guidance]]></title><link>https://example.com/a</link><pubDate>Mon, 14 Dec 2026 13:00:00 GMT</pubDate><description>Up</description></item></channel></rss>`;
    const s = parseRss(xml, "globenewswire");
    expect(s[0].symbols).toEqual(["ACM"]);
    expect(s[0].url).toBe("https://example.com/a");
  });
  it("rules-only fallback reads only plain strong headlines", () => {
    const st = { id: "x", source: "benzinga", headline: "Acme raises full-year guidance", summary: "", url: "u", symbols: ["ACM"], published_at: "" };
    expect(rulesOnlySignal(st)?.event_type).toBe("guidance_raise");
    expect(rulesOnlySignal({ ...st, headline: "Why Acme shares are trading higher" })).toBeNull();
    expect(rulesOnlySignal({ ...st, symbols: ["A", "B"] })).toBeNull();
  });
});

describe("paper only", () => {
  it("endpoint is the paper URL", () => expect(ALPACA_TRADING).toBe("https://paper-api.alpaca.markets"));
  it("refuses live-looking keys", () => {
    expect(() => assertPaperKey("AKXXXXXXXX")).toThrow(/PAPER/);
    expect(() => assertPaperKey("")).toThrow();
    expect(() => assertPaperKey("PKXXXXXXXX")).not.toThrow();
  });
});
