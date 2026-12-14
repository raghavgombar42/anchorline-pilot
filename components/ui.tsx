import Link from "next/link";
import { pct, usd } from "@/lib/time";

export function Card({ children, className = "", title, kicker, action }: { children: React.ReactNode; className?: string; title?: string; kicker?: string; action?: React.ReactNode }) {
  return (
    <section data-reveal className={`card p-5 sm:p-6 ${className}`}>
      {(title || kicker) && (
        <header className="mb-4 flex items-end justify-between gap-3">
          <div>
            {kicker && <div className="text-[11px] font-medium uppercase tracking-[0.14em] text-brass">{kicker}</div>}
            {title && <h2 className="font-display text-[24px] leading-tight text-navy">{title}</h2>}
          </div>
          {action}
        </header>
      )}
      {children}
    </section>
  );
}

export function Stat({ label, value, sub, tone = "plain" }: { label: string; value: React.ReactNode; sub?: React.ReactNode; tone?: "plain" | "up" | "down" | "warn" }) {
  const c = tone === "up" ? "text-up" : tone === "down" ? "text-down" : tone === "warn" ? "text-warn" : "text-navy";
  return (
    <div data-reveal className="card px-5 py-4">
      <div className="text-[11.5px] font-medium uppercase tracking-[0.12em] text-ink-3">{label}</div>
      <div className={`mt-1 font-display text-[32px] leading-none tabular ${c}`}>{value}</div>
      {sub && <div className="mt-2 text-[12.5px] text-ink-2 tabular">{sub}</div>}
    </div>
  );
}

export function Pill({ children, tone = "quiet" }: { children: React.ReactNode; tone?: "up" | "down" | "quiet" | "warn" | "live" | "brass" }) {
  const m = { up: "bg-up-bg text-up", down: "bg-down-bg text-down", quiet: "bg-quiet-bg text-quiet", warn: "bg-warn-bg text-warn", live: "bg-live-bg text-live", brass: "bg-brass-100 text-[#7a5a24]" }[tone];
  return <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11.5px] font-medium ${m}`}>{children}</span>;
}

export const toneOf = (x: number | null | undefined) => (x == null ? "quiet" : x > 0 ? "up" : x < 0 ? "down" : "quiet");

export function Money({ v, dp = 2, signed = false }: { v: number | null | undefined; dp?: number; signed?: boolean }) {
  if (v == null) return <span className="text-ink-3">—</span>;
  const c = signed ? (v > 0 ? "text-up" : v < 0 ? "text-down" : "") : "";
  return <span className={`tabular ${c}`}>{signed && v > 0 ? "+" : ""}{usd(v, dp)}</span>;
}
export function Pct({ v, dp = 2 }: { v: number | null | undefined; dp?: number }) {
  if (v == null) return <span className="text-ink-3">—</span>;
  return <span className={`tabular ${v > 0 ? "text-up" : v < 0 ? "text-down" : ""}`}>{pct(v, dp)}</span>;
}

export function Empty({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed border-line-2 bg-ivory/60 px-5 py-6 text-center">
      <div className="font-medium text-ink">{title}</div>
      {children && <div className="mx-auto mt-1 max-w-xl text-[13px] text-ink-2">{children}</div>}
    </div>
  );
}

export function StatusTrade({ s }: { s: string }) {
  const m: Record<string, [string, "up" | "down" | "quiet" | "warn" | "live" | "brass"]> = {
    pending: ["Order sent", "live"], open: ["Open", "brass"], closing: ["Selling", "warn"], closed: ["Closed", "quiet"], cancelled: ["Cancelled", "quiet"],
  };
  const [l, t] = m[s] ?? [s, "quiet"];
  return <Pill tone={t}>{l}</Pill>;
}

export function TickerLink({ id, ticker }: { id: string; ticker: string }) {
  return (
    <Link href={`/trade/${id}`} className="font-mono text-[13px] font-semibold text-navy underline decoration-line-2 underline-offset-4 hover:decoration-brass">
      {ticker}
    </Link>
  );
}

/** Equity vs the $100k start, drawn on the server as SVG (no client JS needed to see it). */
export function EquityChart({ points, start = 100_000, height = 220 }: { points: { at: string; equity: number }[]; start?: number; height?: number }) {
  if (points.length < 2)
    return <Empty title="The equity curve starts with the first market session">A point is recorded every 5 minutes once the system is running (US market: 8:00 pm – 2:30 am IST).</Empty>;
  const W = 800, H = height, P = { l: 72, r: 12, t: 12, b: 26 };
  const xs = points.map((p) => new Date(p.at).getTime());
  const ys = points.map((p) => p.equity);
  const lo = Math.min(start, ...ys), hi = Math.max(start, ...ys);
  const pad = Math.max(50, (hi - lo) * 0.15);
  const y0 = lo - pad, y1 = hi + pad;
  // Plot by sample index so nights and weekends don't leave long flat gaps.
  const X = (i: number) => P.l + (i / (points.length - 1)) * (W - P.l - P.r);
  const Y = (v: number) => P.t + (1 - (v - y0) / (y1 - y0)) * (H - P.t - P.b);
  const d = points.map((p, i) => `${i ? "L" : "M"}${X(i).toFixed(1)},${Y(p.equity).toFixed(1)}`).join(" ");
  const area = `${d} L${X(points.length - 1).toFixed(1)},${H - P.b} L${P.l},${H - P.b} Z`;
  const last = ys[ys.length - 1];
  const up = last >= start;
  const ticks = [y0 + (y1 - y0) * 0.1, (y0 + y1) / 2, y1 - (y1 - y0) * 0.1];
  const dayMarks: { i: number; label: string }[] = [];
  let prevDay = "";
  points.forEach((p, i) => {
    const day = new Date(p.at).toLocaleDateString("en-IN", { timeZone: "America/New_York", day: "numeric", month: "short" });
    if (day !== prevDay) dayMarks.push({ i, label: day });
    prevDay = day;
  });
  void xs;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={`Portfolio value from ${usd(ys[0])} to ${usd(last)} against the $100,000 start`}>
      <defs>
        <linearGradient id="eq" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor={up ? "#2f6b4f" : "#a3493c"} stopOpacity="0.18" />
          <stop offset="100%" stopColor={up ? "#2f6b4f" : "#a3493c"} stopOpacity="0" />
        </linearGradient>
      </defs>
      {ticks.map((t) => (
        <g key={t}>
          <line x1={P.l} x2={W - P.r} y1={Y(t)} y2={Y(t)} stroke="#e7e2d8" />
          <text x={P.l - 8} y={Y(t) + 4} textAnchor="end" fontSize="11" fill="#7a8291" className="tabular">{usd(t)}</text>
        </g>
      ))}
      <line x1={P.l} x2={W - P.r} y1={Y(start)} y2={Y(start)} stroke="#b08a4a" strokeDasharray="4 4" />
      <text x={W - P.r} y={Y(start) - 6} textAnchor="end" fontSize="11" fill="#7a5a24">$100,000 start</text>
      {dayMarks.map((m) => (
        <g key={m.i}>
          <line x1={X(m.i)} x2={X(m.i)} y1={P.t} y2={H - P.b} stroke="#efeae0" />
          <text x={X(m.i) + 4} y={H - 8} fontSize="11" fill="#7a8291">{m.label}</text>
        </g>
      ))}
      <path d={area} fill="url(#eq)" />
      <path d={d} fill="none" stroke={up ? "#2f6b4f" : "#a3493c"} strokeWidth="2" className="draw-line" style={{ "--len": 3000 } as React.CSSProperties} />
      <circle cx={X(points.length - 1)} cy={Y(last)} r="4" fill={up ? "#2f6b4f" : "#a3493c"} />
    </svg>
  );
}

/** Progress toward the 20 completed trades. */
export function Progress20({ done, open }: { done: number; open: number }) {
  const cells = Array.from({ length: 20 }, (_, i) => (i < done ? "done" : i < done + open ? "open" : "todo"));
  return (
    <div className="flex flex-wrap gap-1" aria-label={`${done} of 20 trades completed, ${open} open`}>
      {cells.map((c, i) => (
        <span key={i} className={`h-2.5 w-[calc((100%-19*4px)/20)] min-w-2 rounded-sm ${c === "done" ? "bg-navy" : c === "open" ? "bg-brass" : "bg-line"}`} />
      ))}
    </div>
  );
}

export function WeightBar({ w }: { w: number }) {
  const pctW = Math.min(100, (w / 1.5) * 100);
  return (
    <div className="relative h-2 w-full rounded-full bg-line">
      <div className={`absolute inset-y-0 left-0 rounded-full ${w >= 1 ? "bg-navy" : "bg-down"}`} style={{ width: `${pctW}%` }} />
      <div className="absolute inset-y-[-3px] w-px bg-brass" style={{ left: `${(1 / 1.5) * 100}%` }} title="1.00 = neutral" />
    </div>
  );
}
