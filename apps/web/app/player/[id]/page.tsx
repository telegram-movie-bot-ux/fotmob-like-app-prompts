import { FollowForm } from '../../../components/FollowForm';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { RADAR_LABEL, ratingBand } from '@pitchside/core';
import { api, orNull } from '../../../lib/api';
import { Crest, Rating } from '../../../components/Bits';
import { PercentileBars, Radar } from '../../../components/Charts';

export const dynamic = 'force-dynamic';

const POS = { GK: 'Goalkeeper', DF: 'Defender', MF: 'Midfielder', FW: 'Forward' } as const;

export default async function PlayerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const d = await orNull(api.player(id));
  if (!d) notFound();
  const p = d.player, s = d.season.total;
  const facts = [['Age', p.age], ['Height', p.heightCm ? `${p.heightCm} cm` : null], ['Country', p.nationality], ['Shirt', d.number != null ? `#${d.number}` : null], ['Position', p.position ? POS[p.position] : null]].filter(([, v]) => v != null);
  const tiles: [string, string | number][] = !s ? [] : p.position === 'GK'
    ? [['Apps', s.appearances], ['Minutes', s.minutes], ['Saves', s.saves], ['Conceded', s.conceded], ['Clean sheets', s.cleanSheets ?? '–'], ['Rating', s.rating?.toFixed(2) ?? '–']]
    : [['Apps', `${s.appearances} (${s.starts})`], ['Minutes', s.minutes], ['Goals', s.goals], ['Assists', s.assists], ['Shots', s.shots], ['Key passes', s.keyPasses], ['Tackles', s.tackles], ['Pass acc.', s.passAccuracy != null ? `${s.passAccuracy}%` : '–'], ['Yellow', s.yellow], ['Rating', s.rating?.toFixed(2) ?? '–']];
  const rows = d.metrics?.rows ?? [];
  const avg = d.matches.length ? d.matches.reduce((a, m) => a + m.rating, 0) / d.matches.length : 0;

  return (
    <>
      <header className="page-head">
        <Crest src={p.photoUrl} name={p.name} size={64} />
        <div style={{ flex: 1 }}><h1>{p.name}</h1>{d.team && <Link href={`/team/${d.team.id}`} className="accent-link">{d.team.name}</Link>}</div>
        <FollowForm kind="player" id={p.id} name={p.name} back={`/player/${p.id}`} />
        {s?.rating != null && <span className={`rating big r-${ratingBand(s.rating)}`}>{s.rating.toFixed(1)}</span>}
      </header>

      <section className="card pad"><div className="stat-tiles">{facts.map(([k, v]) => <div key={k as string}><b>{v}</b><small>{k}</small></div>)}</div></section>

      {s && <section className="card pad"><p className="section-title">Season {d.season.year}/{String(d.season.year + 1).slice(2)}</p>
        <div className="stat-tiles five">{tiles.map(([k, v]) => <div key={k}><b>{v}</b><small>{k}</small></div>)}</div></section>}

      {d.metrics && (
        <section className="card pad">
          <p className="section-title">Compared with {d.metrics.peers} {p.position ? POS[p.position].toLowerCase() : 'player'}s in {d.metrics.competition.name}</p>
          <div className="grid2 center">
            <Radar labels={rows.map((r) => RADAR_LABEL[r.def.key] ?? r.def.label)} series={[{ color: '#C6FF3D', values: rows.map((r) => r.percentile) }]}
              title={rows.map((r) => `${r.def.label}: ${r.percentile ?? 'n/a'} percentile`).join(', ')} />
            <div><PercentileBars rows={rows} /><p className="muted small">Percentile: share of players in the same position they match or beat (min. 450 minutes).</p>
              <Link href={`/compare?ids=${p.id}`} className="btn">⇆ Compare with another player</Link></div>
          </div>
        </section>
      )}

      <section className="card pad">
        <p className="section-title">Match ratings · last {d.matches.length}</p>
        {d.matches.length ? (
          <div className="rating-chart" role="img" aria-label={`Average ${avg.toFixed(2)}. ${d.matches.map((m) => `${m.opponent.name} ${m.rating}`).join(', ')}`}>
            {d.matches.map((m) => (
              <Link key={m.fixtureId} href={`/match/${m.fixtureId}`} title={`${m.wasHome ? 'vs' : 'at'} ${m.opponent.name} · ${m.score.home}-${m.score.away} · ${m.rating}`}>
                <small>{m.rating.toFixed(1)}</small><i className={`r-${ratingBand(m.rating)}`} style={{ height: `${Math.max(8, (m.rating - 4) * 22)}px` }} /><span>{m.goals ? '⚽' : m.opponent.shortName.slice(0, 3).toUpperCase()}</span>
              </Link>
            ))}
          </div>
        ) : <p className="muted">No rated matches yet.</p>}
        {d.matches.length > 0 && <p className="muted small">Average {avg.toFixed(2)}</p>}
      </section>

      <div className="grid2">
        {d.career.length > 0 && <section className="card pad"><p className="section-title">Career</p>
          <table><thead><tr><th>Season</th><th>Team</th><th>Apps</th><th>G</th><th>A</th></tr></thead><tbody>
            {d.career.map((c, i) => <tr key={i}><td className="muted">{c.season}/{String(c.season + 1).slice(2)}</td><td><Link href={`/team/${c.team.id}`}>{c.team.name}</Link> <small className="muted">{c.competition.name}</small></td><td>{c.appearances}</td><td>{c.goals}</td><td>{c.assists}</td></tr>)}
          </tbody></table></section>}
        <section className="card pad">
          {d.transfers.length > 0 && <><p className="section-title">Transfers</p>{d.transfers.map((t) => <div key={t.id} className="info-row"><span>{t.from?.name ?? '—'} → {t.to ? <Link href={`/team/${t.to.id}`}>{t.to.name}</Link> : '—'}</span><span className="muted">{new Date(t.date).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' })} · {t.type}</span></div>)}</>}
          {d.trophies.length > 0 && <><p className="section-title" style={{ marginTop: 14 }}>Trophies</p>{d.trophies.map((t, i) => <div key={i} className="info-row"><span>{t.place === 'Winner' ? '🏆' : '🥈'} {t.league}</span><span className="muted">{t.season} · {t.place}</span></div>)}</>}
          {d.injuries.length > 0 && <><p className="section-title" style={{ marginTop: 14 }}>Injury history</p>{d.injuries.map((t, i) => <div key={i} className="info-row"><span>{t.reason ?? t.type}</span><span className="muted">{t.date ? new Date(t.date).toLocaleDateString('en-GB') : ''}</span></div>)}</>}
          {!d.transfers.length && !d.trophies.length && !d.injuries.length && <p className="muted">No transfers, trophies or injuries recorded.</p>}
        </section>
      </div>
    </>
  );
}
