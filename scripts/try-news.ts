import { parseRss, tickersInText } from "../lib/news";
import { readStories } from "../lib/ai";
// Dry run: fetch the two press-release feeds, show ticker-tagged stories, and let the AI read up to 8.
const feeds: Record<string, string> = {
  globenewswire: "https://www.globenewswire.com/RssFeed/orgclass/1/feedTitle/GlobeNewswire%20-%20News%20about%20Public%20Companies",
  prnewswire: "https://www.prnewswire.com/rss/news-releases-list.rss",
};
const all = [];
for (const [k, u] of Object.entries(feeds)) {
  const r = await fetch(u, { headers: { "User-Agent": "AnchorlinePilot/1.0 (student paper-trading research)" } });
  const s = parseRss(await r.text(), k);
  console.log(k, r.status, "items", s.length, "with tickers", s.filter((x) => x.symbols.length).length);
  all.push(...s.filter((x) => x.symbols.length >= 1 && x.symbols.length <= 3));
}
const pick = all.slice(0, 8);
for (const s of pick) console.log("-", s.symbols.join(","), "|", s.headline.slice(0, 100));
const res = await readStories(null, pick);
console.log("model", res.model, "ok", res.ok, res.error ?? "");
for (const g of res.signals) console.log(g.ticker || "(none)", g.direction, g.confidence, g.event_type, "|", g.thesis.slice(0, 120));
console.log(tickersInText("Acme Corp (NASDAQ: ACME) and Foo (NYSE:FOO.B)"));
