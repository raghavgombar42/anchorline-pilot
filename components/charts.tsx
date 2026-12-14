import { Empty } from "./ui";

// Server-rendered SVG charts: visible without JavaScript, crisp at any size.

const COLORS = ["#13233d", "#b08a4a", "#3f7a8c", "#7a5a9c"];

/** Each source's trust weight after every closed trade, starting at 1.00. */
export function TrustChart({ sources, history }: { sources: { source: string; label: string; weight: number }[]; history: { source: string; weight_before: number; weight_after: number; ticker: string; pnl_pct: number }[] }) {
  const series = sources.map((s, i) => {
    const h = history.filter((x) => x.source === s.source);
    const pts = [1, ...h.map((x) => x.weight_after)];
    return { ...s, pts, color: COLORS[i % COLORS.length], h };
  });
  const maxN = Math.max(1, ...series.map((s) => s.pts.length - 1));
  if (!history.length)
    return <Empty title="Learning starts with the first closed trade">Each source begins at 1.00 (neutral). After every closed trade its line moves up on a win and down on a loss.</Empty>;
  const W = 640, H = 220, P = { l: 40, r: 16, t: 14, b: 28 };
  const X = (i: number) => P.l + (i / maxN) * (W - P.l - P.r);
  const Y = (v: number) => P.t + (1 - (v - 0.3) / 1.2) * (H - P.t - P.b);
  return (
    <figure>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label="Source trust weight after each closed trade">
        {[0.5, 1, 1.5].map((v) => (
          <g key={v}>
            <line x1={P.l} x2={W - P.r} y1={Y(v)} y2={Y(v)} stroke={v === 1 ? "#b08a4a" : "#ece7dd"} strokeDasharray={v === 1 ? "4 4" : undefined} />
            <text x={P.l - 6} y={Y(v) + 4} textAnchor="end" fontSize="11" fill="#7a8291">{v.toFixed(2)}</text>
          </g>
        ))}
        <text x={W - P.r} y={Y(1) - 5} textAnchor="end" fontSize="10.5" fill="#7a5a24">neutral</text>
        <text x={P.l} y={H - 8} fontSize="11" fill="#7a8291">start</text>
        <text x={W - P.r} y={H - 8} textAnchor="end" fontSize="11" fill="#7a8291">closed trades →</text>
        {series.map((s) => (
          <g key={s.source}>
            <path d={s.pts.map((v, i) => `${i ? "L" : "M"}${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join(" ")} fill="none" stroke={s.color} strokeWidth="2.2" strokeLinejoin="round" className="draw-line" style={{ "--len": 1600 } as React.CSSProperties} />
            {s.pts.map((v, i) => (
              <circle key={i} cx={X(i)} cy={Y(v)} r={i === s.pts.length - 1 ? 4 : 2.5} fill={i === 0 ? "#fffdf9" : s.color} stroke={s.color} strokeWidth="1.5">
                {i > 0 && <title>{`${s.label}: ${s.h[i - 1].ticker} ${s.h[i - 1].pnl_pct > 0 ? "+" : ""}${s.h[i - 1].pnl_pct.toFixed(2)}% → ${v.toFixed(2)}`}</title>}
              </circle>
            ))}
          </g>
        ))}
      </svg>
      <figcaption className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-ink-2">
        {series.map((s) => (
          <span key={s.source} className="inline-flex items-center gap-1.5"><span className="h-[3px] w-4 rounded" style={{ background: s.color }} />{s.label} <b className="tabular text-ink">{s.weight.toFixed(2)}</b></span>
        ))}
      </figcaption>
    </figure>
  );
}

/** AI cost per day (list price) with token counts. */
export function CostChart({ days }: { days: { day: string; calls: number; input: number; output: number; cost: number }[] }) {
  if (!days.length) return <Empty title="No AI calls yet">Every model call is logged with its input and output tokens; the daily cost appears here.</Empty>;
  const d = [...days].sort((a, b) => a.day.localeCompare(b.day));
  const max = Math.max(...d.map((x) => Number(x.cost)), 0.0001);
  return (
    <div className="flex h-[220px] items-end gap-3 pt-2" role="img" aria-label="AI running cost per day">
      {d.map((x) => {
        const h = Math.max(4, (Number(x.cost) / max) * 130);
        return (
          <div key={x.day} className="flex flex-1 flex-col items-center gap-1.5">
            <div className="tabular text-[12px] font-medium text-ink">${Number(x.cost).toFixed(3)}</div>
            <div className="w-full max-w-[64px] rounded-t-md bg-gradient-to-t from-navy to-navy-600 rise" style={{ height: h }} title={`${x.calls} calls, ${Number(x.input).toLocaleString()} in / ${Number(x.output).toLocaleString()} out tokens`} />
            <div className="text-[11.5px] text-ink-3">{new Date(`${x.day}T12:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" })}</div>
            <div className="text-[10.5px] text-ink-3 tabular">{x.calls} calls</div>
          </div>
        );
      })}
    </div>
  );
}
