import { overview } from "@/lib/queries";
import { db } from "@/lib/server";
import { SOURCES } from "@/lib/news";

export const dynamic = "force-dynamic";

const cell = (v: unknown) => {
  const s = v == null ? "" : v instanceof Date ? v.toISOString() : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

// Every trade as CSV: news link, reason, entry, exit, result. Read-only.
export async function GET() {
  const o = await overview(await db());
  const head = ["ticker", "status", "source", "headline", "news_url", "same_news_also_at", "news_at", "event_type", "reason", "confidence", "source_trust", "score", "rules_version", "notional_usd", "entry_price", "opened_at", "trade_date", "deadline_date", "exit_reason", "exit_price", "closed_at", "pnl_usd", "pnl_pct", "client_order_id"];
  const rows = o.trades.map((t) => [t.ticker, t.status, SOURCES[t.source]?.label ?? t.source, t.headline, t.url, t.alt_url ?? "", t.news_at, t.event_type, t.reason, t.confidence, t.trust_at_entry, t.effective_score, t.rules_version, t.notional, t.entry_price, t.opened_at, t.trade_date, t.deadline_date, t.exit_reason, t.exit_price, t.closed_at, t.pnl, t.pnl_pct, t.entry_client_id]);
  const csv = [head, ...rows].map((r) => r.map(cell).join(",")).join("\n");
  return new Response(csv, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": 'attachment; filename="anchorline-trades.csv"' } });
}
