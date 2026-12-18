import type { Fixture, WinProbability } from '@pitchside/core';

const pct = (x: number) => `${Math.round(x * 100)}%`;
const AWAY = '#4DABF7';

/** Stacked home / draw / away chances by minute, drawn on the server as SVG. */
export function WinProbChart({ f, wp, xg }: { f: Fixture; wp: WinProbability; xg: boolean }) {
  const s = wp.series, W = 640, H = 140;
  const maxM = Math.max(90, s.at(-1)?.m ?? 90);
  const x = (m: number) => (m / maxM) * W, y = (v: number) => H - v * H;
  const area = (lo: (i: number) => number, hi: (i: number) => number) =>
    s.length < 2 ? '' : `M${s.map((p, i) => `${x(p.m).toFixed(1)},${y(hi(i)).toFixed(1)}`).join('L')}L${s.map((p, i) => [x(p.m), y(lo(i))]).reverse().map(([a, b]) => `${a.toFixed(1)},${b.toFixed(1)}`).join('L')}Z`;
  const goals = s.filter((p, i) => i > 0 && (p.sh !== s[i - 1].sh || p.sa !== s[i - 1].sa));
  const verdict = wp.deserved && (wp.deserved.verdict === 'draw' ? 'a draw' : wp.deserved.verdict === 'home' ? f.homeTeam.name : f.awayTeam.name);
  return (
    <section className="card pad">
      <p className="section-title">Win probability</p>
      <div className="wp-legend" aria-label={`${f.homeTeam.name} ${pct(wp.now.home)}, draw ${pct(wp.now.draw)}, ${f.awayTeam.name} ${pct(wp.now.away)}`}>
        <div><b style={{ color: 'var(--primary)' }}>{pct(wp.now.home)}</b><span className="muted">{f.homeTeam.shortName}</span></div>
        <div><b className="muted">{pct(wp.now.draw)}</b><span className="muted">Draw</span></div>
        <div><b style={{ color: AWAY }}>{pct(wp.now.away)}</b><span className="muted">{f.awayTeam.shortName}</span></div>
      </div>
      {s.length > 1 && (
        <svg viewBox={`0 0 ${W} ${H + 16}`} width="100%" aria-hidden>
          <path d={area(() => 0, (i) => s[i].h)} fill="var(--primary)" opacity={0.85} />
          <path d={area((i) => s[i].h, (i) => s[i].h + s[i].d)} fill="var(--text-muted)" opacity={0.35} />
          <path d={area((i) => s[i].h + s[i].d, () => 1)} fill={AWAY} opacity={0.8} />
          {goals.map((g) => <line key={g.m} x1={x(g.m)} x2={x(g.m)} y1={0} y2={H} stroke="var(--accent)" strokeWidth={2} />)}
          {[0, 45, 90].map((m) => <text key={m} x={Math.min(Math.max(x(m), 10), W - 12)} y={H + 13} fontSize={11} fill="var(--text-muted)" textAnchor="middle">{m}&apos;</text>)}
        </svg>
      )}
      <p className="muted" style={{ fontSize: 13 }}>Before kick-off: {pct(wp.prematch.home)} · {pct(wp.prematch.draw)} · {pct(wp.prematch.away)}</p>
      {xg && wp.deserved && <p style={{ fontSize: 14 }}>On chances (xG), the deserved result was <b>{verdict}</b> ({pct(Math.max(wp.deserved.home, wp.deserved.draw, wp.deserved.away))}).</p>}
    </section>
  );
}
