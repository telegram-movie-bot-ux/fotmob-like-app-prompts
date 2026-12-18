import Link from 'next/link';
import { api } from '../../lib/api';

export const dynamic = 'force-dynamic';

export default async function Leagues() {
  const comps = await api.competitions().catch(() => []);
  const tables = await Promise.all(comps.filter((c) => c.type === 'LEAGUE').map(async (c) => ({ c, s: await api.standings(c.id).catch(() => null) })));
  return (
    <>
      <h1>Leagues</h1>
      {comps.length === 0 && <p className="muted">No competitions yet. Is the API running?</p>}
      {tables.filter((t) => t.s?.rows.length).map(({ c, s }) => (
        <section key={c.id} className="card">
          <h3><Link href={`/league/${c.id}`}>{c.name}</Link> <small>{c.country.name} · {s!.season}</small></h3>
          <table>
            <thead><tr><th>#</th><th>Team</th><th>P</th><th>W</th><th>D</th><th>L</th><th>GD</th><th>Pts</th></tr></thead>
            <tbody>
              {s!.rows.map((r) => (
                <tr key={r.team.id} title={r.zone ?? undefined}>
                  <td style={{ borderLeft: `3px solid ${r.zone?.includes('Relegation') ? 'var(--danger)' : r.zone ? 'var(--live)' : 'transparent'}` }}>{r.rank}</td>
                  <td><Link href={`/team/${r.team.id}`}>{r.team.name}</Link></td><td>{r.played}</td><td>{r.won}</td><td>{r.drawn}</td><td>{r.lost}</td><td>{r.goalDiff > 0 ? `+${r.goalDiff}` : r.goalDiff}</td><td><b>{r.points}</b></td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ))}
      <p className="muted"><Link href="/">← Back to matches</Link></p>
    </>
  );
}
