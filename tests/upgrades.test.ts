import { describe, expect, it } from "vitest";
import { judgePage, checkLink } from "@/lib/links";
import { earningsClash, vixSizing } from "@/lib/context";
import { normaliseDates } from "@/lib/ai";
import { fallbackReadRuleEmail } from "@/lib/rule-fallback";
import { DEFAULT_RULES, decideEntry, mergeRules, SOURCE_KEYS, type EntryInput } from "@/lib/rules";
import { etAt, et } from "@/lib/time";
import { parseRss } from "@/lib/news";

describe("news link must open", () => {
  it("a 403 page fails", () => expect(judgePage(403, "", "finanzen.ch").ok).toBe(false));
  it("a non-English page fails", () => expect(judgePage(200, '<html lang="ja"><body>', "spacemedia.jp").ok).toBe(false));
  it("an English page passes", () => expect(judgePage(200, '<!doctype html><html lang="en-US">', "globenewswire.com").ok).toBe(true));
  it("a page with no lang tag passes", () => expect(judgePage(200, "<html><body>", "prnewswire.com").ok).toBe(true));
  it("a known refusing domain is not even fetched", async () => {
    const r = await checkLink("https://www.finanzen.ch/nachrichten/x");
    expect(r.ok).toBe(false);
    expect(r.status).toBeNull();
  });
  it("a learned bad domain is skipped", async () => expect((await checkLink("https://news.example.org/a", { "example.org": "refused readers" })).ok).toBe(false));
});

describe("entry rules use the link and earnings checks", () => {
  const base: EntryInput = {
    rules: DEFAULT_RULES, ticker: "ACME", source: "globenewswire", direction: "long", confidence: 0.8, trustWeight: 1, sector: "technology", eventType: "earnings_beat",
    equity: 100_000, cash: 100_000, dayStartEquity: 100_000, openPositions: 0, entriesToday: 0, heldValue: 0, alreadyTrading: false, price: 50, prevClose: 49,
    asset: { tradable: true, fractionable: true, status: "active", exchange: "NASDAQ" }, marketOpen: true, nowEtMin: 11 * 60, inPilot: true, minutesToClose: 240,
  };
  it("a dead link blocks the buy", () => expect(decideEntry({ ...base, linkCheck: { ok: false, detail: "HTTP 403" } }).ok).toBe(false));
  it("earnings inside the hold blocks the buy", () => expect(decideEntry({ ...base, earningsCheck: { ok: false, detail: "reports Thu" } }).ok).toBe(false));
  it("stressed market halves the size", () => {
    const full = decideEntry(base).notional;
    const half = decideEntry({ ...base, sizeMultiplier: 0.5, sizeNote: "VIX 32" }).notional;
    expect(half).toBe(Math.floor(full / 2));
  });
  it("Business Wire is a known source Karthik can block", () => {
    expect(SOURCE_KEYS).toContain("businesswire");
    expect(mergeRules(DEFAULT_RULES, { blocked_sources: ["businesswire"] }).next.blocked_sources).toEqual(["businesswire"]);
  });
});

describe("context checks", () => {
  it("earnings after today but before sell-by clash", () => expect(earningsClash({ date: "2026-12-17", hour: "amc" }, "2026-12-16", "2026-12-18").ok).toBe(false));
  it("earnings tonight after the close clash", () => expect(earningsClash({ date: "2026-12-16", hour: "amc" }, "2026-12-16", "2026-12-18").ok).toBe(false));
  it("this morning's earnings (the news itself) do not clash", () => expect(earningsClash({ date: "2026-12-16", hour: "bmo" }, "2026-12-16", "2026-12-18").ok).toBe(true));
  it("earnings after sell-by do not clash", () => expect(earningsClash({ date: "2027-01-28", hour: "" }, "2026-12-16", "2026-12-18").ok).toBe(true));
  it("VIX 30+ halves size, below is normal", () => {
    expect(vixSizing({ value: 31.2, date: "2026-12-15" }).mult).toBe(0.5);
    expect(vixSizing({ value: 16, date: "2026-12-15" }).mult).toBe(1);
    expect(vixSizing(null).mult).toBe(1);
  });
});

describe("Karthik's timing words are checked by code", () => {
  const today = "2026-12-16";
  it("'from Thursday' starts later", () => expect(normaliseDates("2026-12-17", null, today)).toEqual({ starts: "2026-12-17", ends: null }));
  it("a past or garbage date means now", () => {
    expect(normaliseDates("2026-12-01", null, today).starts).toBe("now");
    expect(normaliseDates("Thursday", null, today).starts).toBe("now");
  });
  it("'today only' ends today", () => expect(normaliseDates("now", today, today)).toEqual({ starts: "now", ends: today }));
  it("an end before the start is dropped", () => expect(normaliseDates("2026-12-18", "2026-12-17", today).ends).toBeNull());
  it("a start more than 30 days out is not trusted", () => expect(normaliseDates("2027-03-01", null, today).starts).toBe("now"));
  it("4:00 am ET on a winter date is 09:00 UTC", () => {
    const d = etAt("2026-12-17", "04:00");
    expect(d.toISOString()).toBe("2026-12-17T09:00:00.000Z");
    expect(et(d)).toEqual({ date: "2026-12-17", minutes: 240 });
  });
});

describe("backup email reader (AI down)", () => {
  const read = (s: string) => fallbackReadRuleEmail("Pilot", s, DEFAULT_RULES);
  it("max per stock", () => expect(read("From now on, no more than 5% in any single stock.").changes.max_position_pct).toBe(5));
  it("cash reserve", () => expect(read("Please keep at least 40% in cash.").changes.min_cash_pct).toBe(40));
  it("trades a day", () => expect(read("No more than 3 new trades a day please").changes.max_new_trades_per_day).toBe(3));
  it("pause and resume", () => {
    expect(read("Pause all trading until I say so.").changes.trading_paused).toBe(true);
    expect(read("OK, resume trading.").changes.trading_paused).toBe(false);
  });
  it("sell everything", () => expect(read("Sell all positions now.").close_positions).toBe("all"));
  it("stop-loss and take-profit", () => {
    const r = read("Set the stop-loss at 2% and take profit at 4%.");
    expect(r.changes.stop_loss_pct).toBe(2);
    expect(r.changes.take_profit_pct).toBe(4);
  });
  it("blocks tickers but not ordinary words", () => expect(read("Don't buy TSLA or NVDA. I think AI is overhyped.").changes.blocked_tickers).toEqual(["TSLA", "NVDA"]));
  it("blocks a sector", () => expect(read("Avoid energy stocks this week.").changes.blocked_sectors).toEqual(["energy"]));
  it("margin is captured to be refused, never applied", () => {
    const r = read("Use margin to double the book.");
    expect(r.unmapped.length).toBe(1);
    expect(r.changes).toEqual({});
  });
  it("'short term' is not a shorting request", () => expect(read("In the short term, keep at least 30% in cash.").unmapped).toEqual([]));
  it("a plain question is not a rule change", () => expect(read("How is the pilot doing this week?").is_rule_change).toBe(false));
  it("the 10% hard cap still wins", () => expect(mergeRules(DEFAULT_RULES, read("Max 25% per stock.").changes).next.max_position_pct).toBe(10));
});

describe("Business Wire feed parsing", () => {
  it("finds tickers including NYSEAM", () => {
    const xml = `<rss><channel><item><title>BRBS Q3 results</title><link>https://www.businesswire.com/news/home/1/en/</link><description>Blue Ridge Bankshares (NYSEAM: BRBS) and Marathon (NYSE: MPC) today</description><pubDate>Wed, 16 Dec 2026 14:00:00 GMT</pubDate></item></channel></rss>`;
    expect(parseRss(xml, "businesswire")[0].symbols).toEqual(["BRBS", "MPC"]);
  });
});

describe("16 Dec loss review fixes", async () => {
  const { acquisitionSide, cashDealPrice } = await import("@/lib/ai");
  const base: EntryInput = {
    rules: DEFAULT_RULES, ticker: "RSVR", source: "prnewswire", direction: "long", confidence: 0.8, trustWeight: 1, sector: "communication", eventType: "acquisition_target",
    equity: 100_000, cash: 100_000, dayStartEquity: 100_000, openPositions: 0, entriesToday: 0, heldValue: 0, alreadyTrading: false, price: 11.8, prevClose: 10.9,
    asset: { tradable: true, fractionable: true, status: "active", exchange: "NASDAQ" }, marketOpen: true, nowEtMin: 11 * 60, inPilot: true, minutesToClose: 240,
  };
  it("a buyer is not an acquisition target (HRMY)", () => expect(acquisitionSide("acquisition_target", "Harmony Biosciences To Acquire Neurelis, Establishing Commercial Epilepsy Franchise")).toBe("acquirer"));
  it("a company being bought stays the target (RSVR)", () => expect(acquisitionSide("acquisition_target", "RESERVOIR MEDIA TO BE ACQUIRED BY WESBILD AND RICHMOND HILL FOR $1.2 BILLION")).toBeNull());
  it("reads the cash price per share", () => expect(cashDealPrice("being acquired for $1.2 billion ($11.75/share in cash), a 55% premium")).toBe(11.75));
  it("no buy above a cash deal price (RSVR at $11.80 vs $11.75)", () => expect(decideEntry({ ...base, dealPrice: 11.75 }).checks.find((c) => c.rule === "Room to the deal price")?.pass).toBe(false));
  it("a buy with real room to the deal price is allowed", () => expect(decideEntry({ ...base, price: 10.5, dealPrice: 11.75 }).ok).toBe(true));
  it("no buys before 10:00 ET (opening volatility)", () => expect(decideEntry({ ...base, price: 10.5, nowEtMin: 9 * 60 + 41 }).checks.find((c) => c.rule === "Entry window")?.pass).toBe(false));
  it("at most 2 buys per 30 minutes", () => expect(decideEntry({ ...base, price: 10.5, entriesLast30m: 2 }).checks.find((c) => c.rule === "Spread through the day")?.pass).toBe(false));
});
