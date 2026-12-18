import Link from 'next/link';
import { hasScore, matchClock, ratingBand, type Fixture, type FormEntry, type StandingRow, type TableLine } from '@pitchside/core';

export const Rating = ({ r }: { r: number }) => <span className={`rating r-${ratingBand(r)}`}>{r.toFixed(1)}</span>;

export function Crest({ src, name, size = 24 }: { src?: string | null; name: string; size?: number }) {
  const initials = name.split(' ').filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
  return src
    // eslint-disable-next-line @next/next/no-img-element
    ? <img src={src} alt="" width={size} height={size} style={{ objectFit: 'contain' }} />
    : <span className="crest" style={{ width: size, height: size, fontSize: size * 0.38 }} aria-hidden>{initials}</span>;
}

export function Tabs({ base, tabs, active }: { base: string; tabs: readonly (readonly [string, string])[]; active: string }) {
  return (
    <nav className="tabs" aria-label="Sections">
      {tabs.map(([k, label]) => <Link key={k} href={`${base}?tab=${k}`} className={active === k ? 'active' : ''} aria-current={active === k ? 'page' : undefined}>{label}</Link>)}
    </nav>
  );
}

export function FixtureLine({ f, caption }: { f: Fixture; caption?: string | null }) {
  const day = new Date(f.kickoff).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
  return (
    <Link href={`/match/${f.id}`} className="fx">
      <span className="muted">{day}{caption ? <small>{caption}</small> : null}</span>
      <span className="fx-team r">{f.homeTeam.name} <Crest src={f.homeTeam.logoUrl} name={f.homeTeam.name} size={18} /></span>
      <b className="fx-score">{hasScore(f) ? `${f.score.home} - ${f.score.away}` : matchClock(f)}</b>
      <span className="fx-team"><Crest src={f.awayTeam.logoUrl} name={f.awayTeam.name} size={18} /> {f.awayTeam.name}</span>
    </Link>
  );
}

export function FormPills({ form }: { form: FormEntry[] }) {
  return <div className="form">{form.map((e) => <Link key={e.fixtureId} href={`/match/${e.fixtureId}`} className={e.result} title={`${e.wasHome ? 'vs' : 'at'} ${e.opponent}`}>{e.goalsFor}-{e.goalsAgainst}</Link>)}</div>;
}

const zone = (z: string | null) => (z?.includes('Relegation') ? 'var(--danger)' : z ? 'var(--live)' : 'transparent');

export function StandingsTable({ rows, lines, highlight = [] }: { rows?: StandingRow[]; lines?: TableLine[]; highlight?: string[] }) {
  const hl = new Set(highlight);
  if (lines) return (
    <table>
      <thead><tr><th>#</th><th>Team</th><th>P</th><th>W</th><th>D</th><th>L</th><th>GD</th><th>Pts</th></tr></thead>
      <tbody>{lines.map((l, i) => (
        <tr key={l.team.id} className={hl.has(l.team.id) ? 'hl' : ''}><td>{i + 1}</td><td><Link href={`/team/${l.team.id}`}>{l.team.name}</Link></td><td>{l.played}</td><td>{l.won}</td><td>{l.drawn}</td><td>{l.lost}</td><td>{l.goalsFor - l.goalsAgainst}</td><td><b>{l.points}</b></td></tr>
      ))}</tbody>
    </table>
  );
  return (
    <table>
      <thead><tr><th>#</th><th>Team</th><th>P</th><th>W</th><th>D</th><th>L</th><th>GD</th><th>Pts</th><th className="hide-sm">Form</th></tr></thead>
      <tbody>{(rows ?? []).map((r) => (
        <tr key={`${r.group}-${r.team.id}`} className={hl.has(r.team.id) ? 'hl' : ''} title={r.zone ?? undefined}>
          <td style={{ borderLeft: `3px solid ${zone(r.zone)}` }}>{r.rank}</td>
          <td><Link href={`/team/${r.team.id}`} className="inline"><Crest src={r.team.logoUrl} name={r.team.name} size={18} /> {r.team.name}</Link></td>
          <td>{r.played}</td><td>{r.won}</td><td>{r.drawn}</td><td>{r.lost}</td><td>{r.goalDiff > 0 ? `+${r.goalDiff}` : r.goalDiff}</td><td><b>{r.points}</b></td>
          <td className="hide-sm form-mini">{(r.form ?? '').split('').map((c, i) => <i key={i} className={c} />)}</td>
        </tr>
      ))}</tbody>
    </table>
  );
}
