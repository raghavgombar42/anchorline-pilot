// Backup reader for Karthik's emails, used only when the AI reader has been unavailable for ~15
// minutes. It recognises the common, unambiguous phrasings and nothing else; whatever it finds
// still goes through mergeRules' hard limits, and the reply says the backup reader was used.

import { SECTORS, type Rules } from "./rules";
import type { RuleChangeReading } from "./ai";

const WORDS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, zero: 0 };
const num = (s: string) => (s.toLowerCase() in WORDS ? WORDS[s.toLowerCase()] : Number(s));
const N = String.raw`(\d+(?:\.\d+)?|one|two|three|four|five|six|seven|eight|nine|ten|zero)`;
const NOT_TICKERS = new Set(["I", "A", "AI", "OK", "US", "ET", "IST", "PM", "AM", "CEO", "IPO", "ETF", "PS", "FYI", "ASAP", "NO", "ALL", "NEW", "ANY"]);

export function fallbackReadRuleEmail(subject: string, body: string, current: Rules): RuleChangeReading {
  const t = `${subject}\n${body}`.replace(/\s+/g, " ");
  const c: Partial<Rules> = {};
  const said: string[] = [];
  const m = (re: RegExp) => t.match(re);
  let x: RegExpMatchArray | null;

  if ((x = m(new RegExp(String.raw`(?:max(?:imum)?|cap|no more than|limit|at most|not more than)\b[^.%]{0,40}?${N}\s*(?:%|percent)[^.]{0,30}?\b(?:per|in (?:any|one|a)|single|each|one)\b[^.]{0,12}?\b(?:stock|position|name|company|holding)`, "i")))
    || (x = m(new RegExp(String.raw`(?:single|any one|each|one)\s+(?:stock|position|name)[^.%]{0,30}?${N}\s*(?:%|percent)`, "i")))) {
    c.max_position_pct = num(x[1]); said.push(`max ${x[1]}% per stock`);
  }
  if ((x = m(new RegExp(String.raw`(?:keep|hold|maintain|at least|minimum|min)\b[^.%]{0,25}?${N}\s*(?:%|percent)\s*(?:of the portfolio\s*)?(?:in\s+)?cash`, "i")))
    || (x = m(new RegExp(String.raw`cash\s*(?:reserve|buffer|floor)?[^.%\d]{0,20}${N}\s*(?:%|percent)`, "i")))) {
    c.min_cash_pct = num(x[1]); said.push(`cash ≥ ${x[1]}%`);
  }
  if ((x = m(new RegExp(String.raw`(?:no more than|max(?:imum)?|at most|limit (?:to|of)?|cap (?:at)?|up to)\s*${N}\s*(?:new\s+)?(?:trades?|buys?|positions?|entries)\s*(?:a|per|each)\s*day`, "i")))) {
    c.max_new_trades_per_day = num(x[1]); said.push(`${x[1]} new trades a day`);
  }
  if ((x = m(new RegExp(String.raw`stop[- ]?loss[^.\d]{0,20}${N}\s*(?:%|percent)`, "i")))) { c.stop_loss_pct = num(x[1]); said.push(`stop-loss ${x[1]}%`); }
  if ((x = m(new RegExp(String.raw`(?:take[- ]?profit|profit target)[^.\d]{0,20}${N}\s*(?:%|percent)`, "i")))) { c.take_profit_pct = num(x[1]); said.push(`take-profit ${x[1]}%`); }
  if ((x = m(new RegExp(String.raw`(?:hold|sell|exit|close)[^.\d]{0,25}?(?:within|after|for)?\s*(?:at most|max(?:imum)?|no more than)?\s*${N}\s*(?:trading\s+)?days?`, "i")))) {
    const d = num(x[1]); if (d >= 1 && d <= 10) { c.max_hold_trading_days = d; said.push(`hold ≤ ${d} trading days`); }
  }
  const pause = /\b(?:pause|stop|halt|freeze|suspend)\b[^.]{0,20}\b(?:all\s+)?(?:trading|buying|new (?:trades|buys|positions|entries))\b/i.test(t) || /\bno (?:new )?trades\b/i.test(t);
  const resume = /\b(?:resume|restart|re-?start|unpause|start)\b[^.]{0,10}\btrading\b/i.test(t);
  if (resume && !pause) { c.trading_paused = false; said.push("resume trading"); }
  else if (pause) { c.trading_paused = true; said.push("pause new trades"); }
  const closeAll = /\b(?:sell|close|exit|liquidate|flatten)\b[^.]{0,20}\b(?:all|everything|every position|all positions|the whole portfolio)\b/i.test(t);

  // Sectors: "no energy stocks", "avoid healthcare".
  const secs = SECTORS.filter((s) => s !== "other" && s !== "etf").filter((s) => new RegExp(String.raw`(?:avoid|block|no|stop buying|don'?t buy|do not buy|stay out of)\s+(?:any\s+|more\s+)?${s.replace("_", "[ _-]")}\b`, "i").test(t));
  if (secs.length) { c.blocked_sectors = [...new Set([...current.blocked_sectors, ...secs])]; said.push(`block sectors ${secs.join(", ")}`); }
  // Tickers: "don't buy TSLA or NVDA", "avoid $AAPL" (case-sensitive, so ordinary words are not tickers).
  const tk = t.match(/(?:[Aa]void|[Bb]lock|[Dd]on'?t (?:buy|trade|touch)|[Dd]o not (?:buy|trade|touch)|[Nn]o more|[Ss]tay away from)\s+((?:\$?[A-Z]{1,5}\b(?:\s*(?:,|and|or|&)\s*)?)+)/);
  if (tk) {
    const tickers = (tk[1].match(/\$?[A-Z]{1,5}\b/g) ?? []).map((s) => s.replace("$", "")).filter((s) => !NOT_TICKERS.has(s));
    if (tickers.length) { c.blocked_tickers = [...new Set([...current.blocked_tickers, ...tickers])]; said.push(`block ${tickers.join(", ")}`); }
  }
  // Requests that touch the brief's hard limits are captured so they can be refused, never applied.
  const unmapped: string[] = [];
  if (/\bmargin\b|\bshort[- ]?sell|\bshorting\b|\bgo short\b|leverag|borrow|live (?:account|trading)|real money/i.test(t)) unmapped.push("Use margin, short selling, leverage or a live account");

  const any = Object.keys(c).length > 0 || closeAll || unmapped.length > 0;
  return {
    is_rule_change: any,
    changes: c,
    close_positions: closeAll ? "all" : "none",
    unmapped,
    summary: any ? `Backup reader found: ${[...said, ...(closeAll ? ["sell all positions"] : []), ...unmapped.map((u) => u.toLowerCase())].join("; ")}` : "",
    model: "backup reader (no AI)",
    starts: "now",
    ends: null,
  };
}
