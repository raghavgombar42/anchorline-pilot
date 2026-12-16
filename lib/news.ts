import { createHash } from "node:crypto";
import { news as alpacaNews } from "./alpaca";

// The sources the system chooses to follow. Each is free, public and gives a link anyone can open.
// How far each is trusted is NOT fixed here: it starts neutral (weight 1.0) and is learned from
// closed trades (lib/rules.ts updateTrust).

export const SOURCES: Record<string, { label: string; why: string }> = {
  benzinga: { label: "Benzinga (via Alpaca News)", why: "Fast wire coverage of earnings, guidance, deals and analyst actions, already tagged with tickers." },
  globenewswire: { label: "GlobeNewswire (company press releases)", why: "Primary source: the company's own announcement, published at the same time to everyone." },
  prnewswire: { label: "PR Newswire (company press releases)", why: "Primary source: company announcements; the ticker is taken from the (NYSE: XYZ) tag in the text." },
  businesswire: { label: "Business Wire (company press releases)", why: "Primary source: the third big US press-release wire, so a company's own announcement is caught whichever wire it uses." },
};

export type Story = { id: string; source: string; headline: string; summary: string; url: string; symbols: string[]; published_at: string };

const h = (s: string) => createHash("sha1").update(s).digest("hex").slice(0, 16);
const strip = (s: string) =>
  s.replace(/<!\[CDATA\[|\]\]>/g, "").replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();

/** "(NYSE: ABC)", "(Nasdaq: XYZ)", "NASDAQ:XYZ" → tickers. */
export function tickersInText(text: string): string[] {
  const out = new Set<string>();
  const re = /\b(?:NYSEAM|NYSE(?:\s+American)?|NASDAQ|Nasdaq|NasdaqGS|NasdaqGM|NasdaqCM|NYSE Arca|Cboe)\s*:\s*([A-Z]{1,5}(?:\.[A-Z])?)\b/g;
  for (const m of text.matchAll(re)) out.add(m[1]);
  return [...out];
}

export function parseRss(xml: string, source: string): Story[] {
  const items = xml.split(/<item[\s>]/i).slice(1);
  const out: Story[] = [];
  for (const raw of items) {
    const get = (tag: string) => strip((raw.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, "i"))?.[1] ?? ""));
    const title = get("title");
    const link = get("link") || get("guid");
    const desc = get("description");
    const date = get("pubDate") || get("dc:date");
    const cats = [...raw.matchAll(/<category[^>]*>([\s\S]*?)<\/category>/gi)].map((m) => strip(m[1])).join(" ");
    const symbols = tickersInText(`${title} ${desc} ${cats}`);
    if (!title || !/^https?:\/\//.test(link)) continue;
    const t = date ? new Date(date) : new Date();
    out.push({ id: `${source}:${h(link)}`, source, headline: title.slice(0, 400), summary: desc.slice(0, 1200), url: link, symbols, published_at: (isNaN(+t) ? new Date() : t).toISOString() });
  }
  return out;
}

const RSS: Record<string, string> = {
  globenewswire: "https://www.globenewswire.com/RssFeed/orgclass/1/feedTitle/GlobeNewswire%20-%20News%20about%20Public%20Companies",
  prnewswire: "https://www.prnewswire.com/rss/news-releases-list.rss",
  businesswire: "https://feed.businesswire.com/rss/home/?rss=G1QFDERJXkJeEFtRWA==",
};

async function rss(source: string): Promise<Story[]> {
  const res = await fetch(RSS[source], { headers: { "User-Agent": "AnchorlinePilot/1.0 (student paper-trading research)", Accept: "application/rss+xml, application/xml, text/xml" }, signal: AbortSignal.timeout(8000), cache: "no-store" });
  if (!res.ok) throw new Error(`${source} RSS HTTP ${res.status}`);
  return parseRss(await res.text(), source);
}

/** Pull every source; a failing source is reported, never fatal. Only stories naming 1–3 tickers can lead to a trade. */
export async function fetchAll(sinceIso: string, skip: string[] = []): Promise<{ stories: Story[]; errors: string[]; perSource: Record<string, number> }> {
  const errors: string[] = [];
  const perSource: Record<string, number> = {};
  const jobs: Promise<Story[]>[] = [
    skip.includes("benzinga") ? Promise.resolve([]) : alpacaNews(sinceIso, 50).then((items) =>
      items.map((n) => ({
        id: `benzinga:${n.id}`,
        source: "benzinga",
        headline: strip(n.headline).slice(0, 400),
        summary: strip(n.summary ?? "").slice(0, 1200),
        url: n.url,
        symbols: (n.symbols ?? []).filter((s) => /^[A-Z]{1,5}(\.[A-Z])?$/.test(s)),
        published_at: n.created_at,
      })),
    ),
    skip.includes("globenewswire") ? Promise.resolve([]) : rss("globenewswire"),
    skip.includes("prnewswire") ? Promise.resolve([]) : rss("prnewswire"),
    skip.includes("businesswire") ? Promise.resolve([]) : rss("businesswire"),
  ];
  const names = ["benzinga", "globenewswire", "prnewswire", "businesswire"];
  const res = await Promise.allSettled(jobs);
  const stories: Story[] = [];
  res.forEach((r, i) => {
    if (r.status === "fulfilled") {
      const ok = r.value.filter((s) => s.url && s.published_at >= sinceIso);
      if (!skip.includes(names[i])) perSource[names[i]] = ok.length;
      stories.push(...ok);
    } else errors.push(`${names[i]}: ${String(r.reason?.message ?? r.reason).slice(0, 160)}`);
  });
  // Dedupe the same story across wires by normalised headline.
  const seen = new Set<string>();
  const uniq = stories.filter((s) => {
    const k = s.headline.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().slice(0, 90);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  return { stories: uniq, errors, perSource };
}
