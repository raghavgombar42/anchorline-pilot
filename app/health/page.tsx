import { Reveal } from "@/components/motion-kit";
import { Card, Pill } from "@/components/ui";
import * as alp from "@/lib/alpaca";
import { insights } from "@/lib/insights";
import { mailConfigured } from "@/lib/mail";
import { SOURCES } from "@/lib/news";
import { overview } from "@/lib/queries";
import { db } from "@/lib/server";
import { fmtIst } from "@/lib/time";

export const dynamic = "force-dynamic";

const ago = (d: Date | string | null | undefined) => {
  if (!d) return "never";
  const s = Math.round((Date.now() - new Date(d).getTime()) / 1000);
  return s < 90 ? `${s}s ago` : s < 5400 ? `${Math.round(s / 60)} min ago` : `${(s / 3600).toFixed(1)} h ago`;
};

export default async function Health() {
  const d = await db();
  const o = await overview(d);
  const i = await insights(d, o);
  const cfg = await alp.accountConfig().catch(() => null);
  const acct = await alp.account().catch(() => null);
  const feeds = (o.news.sources ?? null) as { perSource?: Record<string, number>; errors?: string[]; at?: string } | null;
  const [mail] = await d.q(`select count(*) filter (where status = 'queued')::int queued, count(*) filter (where status = 'sent')::int sent, max(sent_at) last from al_outbox`).catch((): Record<string, any>[] => [{}]) as Record<string, any>[];
  const lights = [
    { name: "Clock (ticks every minute)", ok: o.lastTickAge != null && o.lastTickAge < 180, detail: `last tick ${o.lastTickAge == null ? "never" : `${o.lastTickAge}s ago`}; ${i.clock.total} ticks in 21 days` },
    { name: "Broker: paper account", ok: !!acct, detail: acct ? `PAPER ${acct.account_number.slice(0, 4)}… · ${acct.status}` : "not reachable" },
    { name: "No margin", ok: !!cfg && cfg.max_margin_multiplier === "1" && acct?.multiplier === "1", detail: cfg ? `margin multiplier ${cfg.max_margin_multiplier} (account ${acct?.multiplier ?? "?"}) · buying power = cash` : "config not readable" },
    { name: "No short selling", ok: !!cfg && cfg.no_shorting === true && acct?.shorting_enabled === false, detail: cfg ? `no_shorting ${String(cfg.no_shorting)} · shorting_enabled ${String(acct?.shorting_enabled)}` : "config not readable" },
    { name: "News feeds", ok: !!feeds?.at && Date.now() - new Date(feeds.at).getTime() < 15 * 60_000 && !(feeds.errors ?? []).length, detail: feeds?.at ? `polled ${ago(feeds.at)}${feeds.errors?.length ? ` · ${feeds.errors.length} error(s)` : ""}` : "not polled yet" },
    { name: "Email (desk mailbox)", ok: mailConfigured(), detail: mailConfigured() ? `${mail?.sent ?? 0} sent · last ${mail?.last ? fmtIst(mail.last) : "—"}` : `not connected yet · ${mail?.queued ?? 0} email(s) held in the queue` },
  ];
  return (
    <Reveal className="space-y-6">
      <div data-reveal>
        <div className="text-[11.5px] font-semibold uppercase tracking-[0.16em] text-brass">System health</div>
        <h1 className="font-display text-[40px] leading-tight text-navy">Is it running, and safely?</h1>
        <p className="max-w-3xl text-ink-2">Read live from the broker and the database on each visit. Margin and shorting are switched off on the account itself, so even a bug in this code could not borrow or short.</p>
      </div>
      <div data-reveal className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {lights.map((l) => (
          <div key={l.name} className="rounded-2xl border border-line bg-paper p-4 shadow-[var(--shadow-card)]">
            <div className="flex items-center justify-between gap-2"><span className="font-medium text-ink">{l.name}</span><Pill tone={l.ok ? "up" : "warn"}>{l.ok ? "ok" : "check"}</Pill></div>
            <p className="mt-1.5 text-[12.5px] text-ink-3">{l.detail}</p>
          </div>
        ))}
      </div>
      <div data-reveal className="grid gap-6 lg:grid-cols-[1fr_1.4fr]">
        <Card kicker="Clock" title="Who is calling the tick">
          <ul className="space-y-2 text-[13.5px]">
            {[["pg_cron", "Supabase pg_cron, every minute (main clock)"], ["github", "GitHub Actions, every 5 min (backup)"], ["vercel_cron", "Vercel cron, daily (last resort)"], ["manual", "Manual / test runs"]].map(([k, l]) => (
              <li key={k} className="flex justify-between gap-3"><span className="text-ink-2">{l}</span><span className="tabular text-ink-3">{ago(i.clock.bySource[k])}</span></li>
            ))}
          </ul>
          <p className="mt-3 border-t border-line pt-3 text-[12.5px] text-ink-3">Longest gap between ticks in US market hours: <b className="text-ink">{i.clock.longestGapMin.toFixed(0)} min</b>. A lease in the database stops two ticks overlapping.</p>
          <h3 className="mt-4 text-[11.5px] font-medium uppercase tracking-[0.12em] text-ink-3">News feeds, last poll</h3>
          <ul className="mt-2 space-y-1.5 text-[13px]">
            {Object.entries(SOURCES).map(([k, s]) => <li key={k} className="flex justify-between gap-3"><span className="text-ink-2">{s.label}</span><span className="tabular text-ink-3">{feeds?.perSource?.[k] ?? 0} new</span></li>)}
          </ul>
          {!!feeds?.errors?.length && <p className="mt-2 text-[12px] text-down">{feeds.errors.join(" · ")}</p>}
        </Card>
        <Card kicker={`Last ${i.clock.recentTicks.length}`} title="Recent ticks">
          <div className="-mx-5 overflow-x-auto sm:-mx-6">
            <table className="w-full min-w-[420px] text-[13px]">
              <thead><tr className="border-y border-line bg-ivory/70 text-left text-[11px] uppercase tracking-[0.09em] text-ink-3"><th className="py-2 pl-5 sm:pl-6">Time (IST)</th><th>Called by</th><th className="text-right">Took</th><th className="pr-5 text-right sm:pr-6">Result</th></tr></thead>
              <tbody>
                {i.clock.recentTicks.map((t) => (
                  <tr key={t.at.toISOString()} className="border-b border-line">
                    <td className="py-1.5 pl-5 tabular sm:pl-6">{fmtIst(t.at)}</td><td className="text-ink-2">{t.source}</td><td className="text-right tabular">{(t.ms / 1000).toFixed(1)}s</td>
                    <td className="pr-5 text-right sm:pr-6"><Pill tone={t.ok ? "up" : "warn"}>{t.ok ? "ok" : "step error"}</Pill></td>
                  </tr>
                ))}
                {!i.clock.recentTicks.length && <tr><td colSpan={4} className="py-4 pl-6 text-ink-3">Tick history starts with this release.</td></tr>}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </Reveal>
  );
}
