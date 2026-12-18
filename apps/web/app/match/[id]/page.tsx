import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  compareStats, hasScore, isFinished, matchClock, pitchLayout, playerMatchFacts, ratingBand,
  type Fixture, type Lineup, type MatchEvent,
} from '@pitchside/core';
import { api } from '../../../lib/api';

export const dynamic = 'force-dynamic';

const TABS = [['facts', 'Facts'], ['lineups', 'Lineups'], ['stats', 'Stats'], ['h2h', 'H2H'], ['table', 'Table']] as const;
type Tab = (typeof TABS)[number][0];
const ICON: Record<string, string> = { GOAL: '⚽', PENALTY_GOAL: '⚽', OWN_GOAL: '⚽', PENALTY_MISSED: '✕', YELLOW_CARD: '🟨', SECOND_YELLOW: '🟥', RED_CARD: '🟥', SUBSTITUTION: '⇄', VAR: '📺' };
const STAT_LABEL: Record<string, string> = {
  possession: 'Ball possession', expected_goals: 'Expected goals (xG)', shots_total: 'Total shots', shots_on_target: 'Shots on target', shots_off_target: 'Shots off target',
  shots_blocked: 'Blocked shots', shots_inside_box: 'Shots inside box', big_chances: 'Big chances', corners: 'Corners', passes_total: 'Passes', passes_accurate: 'Accurate passes',
  pass_accuracy: 'Pass accuracy', tackles: 'Tackles', duels_won: 'Duels won', saves: 'Goalkeeper saves', fouls: 'Fouls', offsides: 'Offsides', yellow_cards: 'Yellow cards', red_cards: 'Red cards',
};
const isGoal = (e: MatchEvent) => ['GOAL', 'PENALTY_GOAL', 'OWN_GOAL'].includes(e.type);
const Rating = ({ r }: { r: number }) => <span className={`rating r-${ratingBand(r)}`}>{r.toFixed(1)}</span>;

function Timeline({ f, events }: { f: Fixture; events: MatchEvent[] }) {
  if (!events.length) return <p className="muted">No events yet.</p>;
  let h = 0, a = 0, ht = false;
  const out: React.ReactNode[] = [];
  for (const e of events) {
    if (!ht && e.minute > 45 && f.halfTimeScore.home != null) { out.push(<div key="ht" className="divider">Half-time {f.halfTimeScore.home} - {f.halfTimeScore.away}</div>); ht = true; }
    let score = '';
    if (isGoal(e)) { if (e.teamId === f.homeTeam.id) h++; else a++; score = ` ${h} - ${a}`; }
    const home = e.teamId === f.homeTeam.id;
    const sub = e.type === 'SUBSTITUTION';
    const main = <span><b>{(sub ? e.relatedPlayerId : e.playerId) ? <Link href={`/player/${sub ? e.relatedPlayerId : e.playerId}`}>{sub ? e.relatedPlayerName : e.playerName}</Link> : (sub ? e.relatedPlayerName : e.playerName)}</b>{score && <b style={{ color: 'var(--live)' }}>{score}</b>}
      <small>{sub ? `↓ ${e.playerName}` : e.type === 'GOAL' && e.relatedPlayerName ? `↳ ${e.relatedPlayerName}` : e.type === 'PENALTY_GOAL' ? '(P)' : e.type === 'OWN_GOAL' ? '(OG)' : ''}</small></span>;
    const min = <b className="muted">{e.minute}{e.addedMinute ? `+${e.addedMinute}` : ''}&apos;</b>;
    out.push(<div key={e.id} className={`ev ${home ? '' : 'away'}`}>{home ? <>{min}<span>{ICON[e.type]}</span>{main}</> : <>{main}<span>{ICON[e.type]}</span>{min}</>}</div>);
  }
  if (isFinished(f.status)) out.push(<div key="ft" className="divider">Full-time {f.score.home} - {f.score.away}</div>);
  return <>{out}</>;
}

function Pitch({ f, lineups, events }: { f: Fixture; lineups: Lineup[]; events: MatchEvent[] }) {
  const home = lineups.find((l) => l.teamId === f.homeTeam.id), away = lineups.find((l) => l.teamId === f.awayTeam.id);
  const facts = playerMatchFacts(events);
  const spots = [
    ...(away ? pitchLayout(away, 'top').map((s) => ({ ...s, kit: '#3B4A9E' })) : []),
    ...(home ? pitchLayout(home, 'bottom').map((s) => ({ ...s, kit: '#146B45' })) : []),
  ];
  return (
    <>
      <p><b>{f.awayTeam.name}</b> <span className="muted">{away?.formation}</span></p>
      <div className="pitch" role="img" aria-label={`Lineups: ${f.homeTeam.name} ${home?.formation ?? ''}, ${f.awayTeam.name} ${away?.formation ?? ''}`}>
        <div className="lines" /><div className="half" /><div className="circle" /><div className="box top" /><div className="box bottom" />
        {spots.map(({ player: p, x, y, kit }) => {
          const fx = facts.get(p.playerId);
          return (
            <Link key={`${kit}${p.playerId}`} href={`/player/${p.playerId}`} className="pl" style={{ left: `${x * 100}%`, top: `${y * 100}%` }}
              title={`${p.name}${fx?.goals ? ` · ${fx.goals} goal(s)` : ''}${fx?.subOff != null ? ` · off ${fx.subOff}'` : ''}`}>
              <div className="shirt" style={{ background: kit }}>{p.number}{p.rating != null && <Rating r={p.rating} />}</div>
              {p.name.split(' ').slice(-1)[0]}{fx?.goals ? ' ⚽' : ''}{fx?.red ? ' 🟥' : fx?.yellow ? ' 🟨' : ''}{fx?.subOff != null ? ' ⇄' : ''}
            </Link>
          );
        })}
      </div>
      <p><b>{f.homeTeam.name}</b> <span className="muted">{home?.formation}</span></p>
      <div className="bench">
        {[home, away].map((l, i) => l && (
          <div key={i}>
            <p className="section-title">{(i ? f.awayTeam : f.homeTeam).name} · Substitutes</p>
            {l.players.filter((p) => !p.isStarter).map((p) => (
              <div className="p" key={p.playerId}><b className="muted" style={{ width: 22, textAlign: 'right' }}>{p.number}</b><Link href={`/player/${p.playerId}`} style={{ flex: 1 }}>{p.name}{facts.get(p.playerId)?.subOn != null && <span style={{ color: 'var(--live)' }}> ↑ {facts.get(p.playerId)!.subOn}&apos;</span>}</Link>{p.rating != null && <Rating r={p.rating} />}</div>
            ))}
            {l.coach && <p className="muted">Coach: {l.coach}</p>}
          </div>
        ))}
      </div>
    </>
  );
}

export default async function Match({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const tab: Tab = (TABS.find(([k]) => k === sp.tab)?.[0]) ?? 'facts';
  const m = await api.match(id).catch(() => null);
  if (!m) notFound();
  const f = m.fixture;
  const [cfg, preview, table] = await Promise.all([
    api.config().catch(() => null),
    tab === 'h2h' ? api.preview(id).catch(() => null) : null,
    api.standings(m.competition.id).catch(() => null),
  ]);
  const hasTable = m.competition.type === 'LEAGUE' || !!table?.rows.length;
  const goals = (tid: string) => m.events.filter((e) => isGoal(e) && e.teamId === tid).map((e) => `${e.playerName?.split(' ').slice(-1)[0]} ${e.minute}'`).join(', ');

  let body: React.ReactNode;
  if (tab === 'facts') body = (
    <>
      {m.playerOfTheMatch && (
        <section className="card pad" style={{ borderColor: 'var(--accent)' }}>
          <p className="section-title">Player of the Match</p>
          <div className="potm"><div style={{ flex: 1 }}><Link href={`/player/${m.playerOfTheMatch.player.playerId}`}><b>{m.playerOfTheMatch.player.name}</b></Link><div className="muted">{m.playerOfTheMatch.teamId === f.homeTeam.id ? f.homeTeam.name : f.awayTeam.name}</div></div><Rating r={m.playerOfTheMatch.player.rating!} /></div>
        </section>
      )}
      <section className="card pad"><p className="section-title">Timeline</p><Timeline f={f} events={m.events} /></section>
      <section className="card pad">
        <p className="section-title">Match info</p>
        <div className="info-row"><span className="muted">Kick-off</span><span>{new Date(f.kickoff).toUTCString().slice(0, 22)} UTC</span></div>
        <div className="info-row"><span className="muted">{m.competition.name}</span><span>{f.round}</span></div>
        {m.venue && <div className="info-row"><span className="muted">Venue</span><span>{[m.venue.name, m.venue.city].filter(Boolean).join(', ')}{m.venue.capacity ? ` · ${m.venue.capacity.toLocaleString('en')}` : ''}</span></div>}
        {f.referee && <div className="info-row"><span className="muted">Referee</span><span>{f.referee}</span></div>}
      </section>
    </>
  );
  else if (tab === 'lineups') body = m.lineups.length ? <section className="card pad"><Pitch f={f} lineups={m.lineups} events={m.events} /></section> : <p className="muted">Lineups are usually announced about an hour before kick-off.</p>;
  else if (tab === 'stats') {
    const rows = compareStats(m.stats, f.homeTeam.id, f.awayTeam.id, { xg: !!cfg?.flags.xg });
    const fmt = (v: number, pct?: boolean) => (pct ? `${Math.round(v)}%` : Number.isInteger(v) ? v : v.toFixed(2));
    body = rows.length ? (
      <section className="card pad">
        {rows.map(({ def, home, away, homeShare }) => (
          <div className="stat" key={def.key}>
            <div className="nums"><span className={home > away ? 'lead-num' : 'muted'}>{fmt(home, def.percent)}</span><span>{STAT_LABEL[def.key]}</span><span className={away > home ? 'lead-num' : 'muted'}>{fmt(away, def.percent)}</span></div>
            <div className="bars"><div className="bar"><i className={home > away ? 'lead' : ''} style={{ width: `${homeShare * 100}%` }} /></div><div className="bar"><i className={away > home ? 'lead' : ''} style={{ width: `${(1 - homeShare) * 100}%` }} /></div></div>
          </div>
        ))}
      </section>
    ) : <p className="muted">Stats appear once the match starts.</p>;
  } else if (tab === 'h2h') body = !preview ? <p className="muted">Couldn&apos;t load form and head-to-head.</p> : (
    <>
      <section className="card pad">
        <p className="section-title">Recent form</p>
        {([[f.homeTeam, preview.form.home], [f.awayTeam, preview.form.away]] as const).map(([t, list]) => (
          <div key={t.id}><b>{t.name}</b><div className="form">{list.map((e) => <Link key={e.fixtureId} href={`/match/${e.fixtureId}?tab=facts`} className={e.result} title={`${e.wasHome ? 'vs' : '@'} ${e.opponent}`}>{e.goalsFor}-{e.goalsAgainst}</Link>)}</div></div>
        ))}
      </section>
      <section className="card pad">
        <p className="section-title">Head-to-head</p>
        {preview.h2h.fixtures.length === 0 ? <p className="muted">These teams haven&apos;t met recently.</p> : (
          <>
            <div className="h2h-sum"><div><b>{preview.h2h.homeWins}</b>{f.homeTeam.shortName} wins</div><div><b>{preview.h2h.draws}</b>Draws</div><div><b>{preview.h2h.awayWins}</b>{f.awayTeam.shortName} wins</div></div>
            <div className="h2h-bar"><i style={{ flex: preview.h2h.homeWins, background: 'var(--primary)' }} /><i style={{ flex: preview.h2h.draws, background: 'var(--text-muted)' }} /><i style={{ flex: preview.h2h.awayWins, background: '#4DABF7' }} /></div>
            <table><tbody>{preview.h2h.fixtures.map((x) => (
              <tr key={x.id}><td className="muted" style={{ textAlign: 'left' }}>{new Date(x.kickoff).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: '2-digit' })}</td><td style={{ textAlign: 'right' }}>{x.homeTeam.name}</td><td style={{ textAlign: 'center' }}><Link href={`/match/${x.id}`}><b>{x.score.home}-{x.score.away}</b></Link></td><td style={{ textAlign: 'left' }}>{x.awayTeam.name}</td></tr>
            ))}</tbody></table>
          </>
        )}
      </section>
    </>
  );
  else body = table?.rows.length ? (
    <section className="card">
      <h3>{m.competition.name} <small>{table.season}</small></h3>
      <table>
        <thead><tr><th>#</th><th>Team</th><th>P</th><th>W</th><th>D</th><th>L</th><th>GD</th><th>Pts</th></tr></thead>
        <tbody>{table.rows.map((r) => (
          <tr key={`${r.group}${r.team.id}`} className={r.team.id === f.homeTeam.id || r.team.id === f.awayTeam.id ? 'hl' : ''}>
            <td>{r.rank}</td><td><Link href={`/team/${r.team.id}`}>{r.team.name}</Link></td><td>{r.played}</td><td>{r.won}</td><td>{r.drawn}</td><td>{r.lost}</td><td>{r.goalDiff > 0 ? `+${r.goalDiff}` : r.goalDiff}</td><td><b>{r.points}</b></td>
          </tr>
        ))}</tbody>
      </table>
    </section>
  ) : <p className="muted">No table for this competition.</p>;

  return (
    <>
      <p className="muted"><Link href="/">← Matches</Link> · {m.competition.name}{f.round ? ` · ${f.round}` : ''}</p>
      <section className="card" style={{ padding: 24, display: 'grid', gridTemplateColumns: '1fr auto 1fr', alignItems: 'center', textAlign: 'center', gap: 12 }}>
        <div><h2 style={{ margin: 0 }}><Link href={`/team/${f.homeTeam.id}`}>{f.homeTeam.name}</Link></h2><div className="muted" style={{ fontSize: 13 }}>{goals(f.homeTeam.id)}</div></div>
        <div>
          <div style={{ fontSize: 44, fontWeight: 900 }}>{hasScore(f) ? `${f.score.home} – ${f.score.away}` : matchClock(f, 'en-GB', 'UTC')}</div>
          <div className="muted">{hasScore(f) ? matchClock(f) : new Date(f.kickoff).toUTCString().slice(0, 16)}</div>
          {f.halfTimeScore.home != null && <div className="muted" style={{ fontSize: 12 }}>HT {f.halfTimeScore.home}-{f.halfTimeScore.away}</div>}
        </div>
        <div><h2 style={{ margin: 0 }}><Link href={`/team/${f.awayTeam.id}`}>{f.awayTeam.name}</Link></h2><div className="muted" style={{ fontSize: 13 }}>{goals(f.awayTeam.id)}</div></div>
      </section>
      <nav className="tabs" aria-label="Match sections">
        {TABS.filter(([k]) => k !== 'table' || hasTable).map(([k, label]) => <Link key={k} href={`/match/${id}?tab=${k}`} className={tab === k ? 'active' : ''} aria-current={tab === k ? 'page' : undefined}>{label}</Link>)}
      </nav>
      {body}
    </>
  );
}
