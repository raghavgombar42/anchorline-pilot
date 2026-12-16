// "A link that doesn't open scores zero" (brief). Before any buy, the news link is opened the way a
// reader's browser would open it: it must answer 2xx and be an English page. A site that refuses
// readers once is remembered and skipped (kv "bad_link_domains"), so a refusing publisher cannot
// slip through later from a different server location.

export type LinkCheck = { ok: boolean; status: number | null; detail: string; host: string };

/** Domains seen refusing ordinary readers (HTTP 403 "Access Denied") in the 16 Dec link audit of open trades. */
export const KNOWN_BAD_LINK_DOMAINS: Record<string, string> = {
  "finanzen.ch": "returned 403 Access Denied to a normal browser (16 Dec audit)",
  "abcbourse.com": "returned 403 to a normal browser (16 Dec audit)",
};

export const hostOf = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return "";
  }
};

/** Pure: judge a fetched page. Exported for tests. */
export function judgePage(status: number, html: string, host: string): LinkCheck {
  if (status < 200 || status >= 300) return { ok: false, status, host, detail: `Link answered HTTP ${status}: a reader could not open it` };
  const lang = html.match(/<html[^>]*\slang\s*=\s*["']?([a-zA-Z-]+)/i)?.[1]?.toLowerCase() ?? null;
  if (lang && !lang.startsWith("en")) return { ok: false, status, host, detail: `Page is in "${lang}", not English: a reader could not check the reason` };
  return { ok: true, status, host, detail: `Opened: HTTP ${status}${lang ? `, English (${lang})` : ""} at ${host}` };
}

export async function checkLink(url: string, badDomains: Record<string, string> = {}): Promise<LinkCheck> {
  const host = hostOf(url);
  if (!/^https:\/\//i.test(url) || !host) return { ok: false, status: null, host, detail: "Not a normal https link" };
  const bad = { ...KNOWN_BAD_LINK_DOMAINS, ...badDomains };
  const hit = Object.keys(bad).find((d) => host === d || host.endsWith(`.${d}`));
  if (hit) return { ok: false, status: null, host, detail: `${hit} ${bad[hit]}` };
  try {
    const res = await fetch(url, {
      redirect: "follow",
      signal: AbortSignal.timeout(8000),
      cache: "no-store",
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36",
        Accept: "text/html,application/xhtml+xml",
        "Accept-Language": "en-US,en;q=0.9",
      },
    });
    // Only the start of the page is needed to find <html lang>.
    const text = res.body ? await readStart(res, 64_000) : "";
    return judgePage(res.status, text, host);
  } catch (e) {
    return { ok: false, status: null, host, detail: `Link did not open: ${(e as Error).message.slice(0, 80)}` };
  }
}

async function readStart(res: Response, max: number): Promise<string> {
  const reader = res.body!.getReader();
  const dec = new TextDecoder();
  let s = "";
  while (s.length < max) {
    const { done, value } = await reader.read();
    if (done) break;
    s += dec.decode(value, { stream: true });
  }
  reader.cancel().catch(() => {});
  return s;
}
