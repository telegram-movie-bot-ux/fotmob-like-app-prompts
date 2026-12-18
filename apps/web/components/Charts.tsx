import { percentileColor, type MetricRow } from '@pitchside/core';

/** Percentile radar drawn as plain SVG (server-rendered). */
export function Radar({ labels, series, title }: { labels: string[]; series: { color: string; values: (number | null)[] }[]; title: string }) {
  const size = 340, c = size / 2, r = size / 2 - 62, n = labels.length;
  const pt = (i: number, v: number) => { const a = -Math.PI / 2 + (i * 2 * Math.PI) / n; return [c + Math.cos(a) * r * v, c + Math.sin(a) * r * v]; };
  const poly = (f: (i: number) => number) => labels.map((_, i) => pt(i, f(i)).map((x) => x.toFixed(1)).join(',')).join(' ');
  return (
    <svg viewBox={`0 0 ${size} ${size}`} width="100%" style={{ maxWidth: 380, display: 'block', margin: '0 auto' }} role="img" aria-label={title}>
      {[0.25, 0.5, 0.75, 1].map((k) => <polygon key={k} points={poly(() => k)} fill="none" stroke="var(--border)" />)}
      {labels.map((_, i) => { const [x, y] = pt(i, 1); return <line key={i} x1={c} y1={c} x2={x} y2={y} stroke="var(--border)" />; })}
      {series.map((s, si) => (
        <g key={si}>
          <polygon points={poly((i) => (s.values[i] ?? 0) / 100)} fill={s.color} fillOpacity={0.22} stroke={s.color} strokeWidth={2} />
          {s.values.map((v, i) => { const [x, y] = pt(i, (v ?? 0) / 100); return <circle key={i} cx={x} cy={y} r={3} fill={s.color} />; })}
        </g>
      ))}
      {labels.map((l, i) => {
        const [x, y] = pt(i, 1.24);
        return <text key={i} x={x} y={y} fill="var(--text-muted)" fontSize={11} fontWeight={600} textAnchor="middle" dominantBaseline="middle">
          {l.split('\n').map((line, k, all) => <tspan key={k} x={x} dy={k ? 13 : all.length > 1 ? -6 : 0}>{line}</tspan>)}
        </text>;
      })}
    </svg>
  );
}

export function PercentileBars({ rows }: { rows: MetricRow[] }) {
  return (
    <div>
      {rows.map((r) => (
        <div key={r.def.key} className="pbar">
          <div className="pbar-top"><span>{r.def.label}</span><span><b>{r.value == null ? '–' : r.def.percent ? `${Math.round(r.value)}%` : r.value.toFixed(2)}</b> <span className="muted">{r.percentile == null ? 'n/a' : `${r.percentile}th pct`}</span></span></div>
          <div className="pbar-track"><i style={{ width: `${r.percentile ?? 0}%`, background: percentileColor(r.percentile ?? 0) }} /></div>
        </div>
      ))}
    </div>
  );
}
