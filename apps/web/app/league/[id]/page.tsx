import { FollowForm } from '../../../components/FollowForm';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { api, orNull } from '../../../lib/api';
import { Crest, FixtureLine, Rating, StandingsTable, Tabs } from '../../../components/Bits';

export const dynamic = 'force-dynamic';

const TABS = [['table', 'Table'], ['matches', 'Matches'], ['stats', 'Player stats'], ['totw', 'Team of the Week']] as const;
const LEADERS = [['goals', 'Goals'], ['assists', 'Assists'], ['goalContrib', 'Goals + assists'], ['rating', 'Average rating'], ['cleanSheets', 'Clean sheets'], ['yellow', 'Yellow cards']] as const;

export default async function LeaguePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string; view?: string; stat?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const tab = TABS.some(([k]) => k === sp.tab) ? sp.tab! : 'table';
  const comp = await orNull(api.competition(id));
  if (!comp) notFound();
  const base = `/league/${id}`;

  let body: React.ReactNode = null;
  if (tab === 'table') {
    const view = sp.view === 'home' || sp.view === 'away' ? sp.view : 'all';
    const s = await api.standings(id, view);
    body = (
      <section className="card pad">
        <div className="chips">{(['all', 'home', 'away'] as const).map((v) => <Link key={v} href={`${base}?tab=table&view=${v}`} className={`chip ${v === view ? 'active' : ''}`}>{v === 'all' ? 'All' : v === 'home' ? 'Home' : 'Away'}</Link>)}</div>
        {view === 'all' ? (s.rows.length ? <StandingsTable rows={s.rows} /> : <p className="muted">No table for this competition.</p>) : <StandingsTable lines={s.lines ?? []} />}
        <p className="muted small">xG table: needs an xG data source (switched off for now).</p>
      </section>
    );
  } else if (tab === 'matches') {
    const { rounds } = await api.competitionFixtures(id);
    body = rounds.length ? rounds.slice().reverse().map((r) => (
      <section key={r.round} className="card"><h3>{r.round}</h3><div className="pad-x">{r.fixtures.map((f) => <FixtureLine key={f.id} f={f} />)}</div></section>
    )) : <p className="muted">No matches yet.</p>;
  } else if (tab === 'stats') {
    const stat = LEADERS.some(([k]) => k === sp.stat) ? (sp.stat as (typeof LEADERS)[number][0]) : 'goals';
    const leaders = await api.leaders(id);
    const list = leaders[stat] ?? [];
    body = (
      <section className="card pad">
        <div className="chips wrap">{LEADERS.map(([k, label]) => <Link key={k} href={`${base}?tab=stats&stat=${k}`} className={`chip ${k === stat ? 'active' : ''}`}>{label}</Link>)}</div>
        {list.length ? (
          <table>
            <thead><tr><th>#</th><th>Player</th><th>Apps</th><th>{LEADERS.find(([k]) => k === stat)![1]}</th></tr></thead>
            <tbody>{list.map((e, i) => (
              <tr key={e.player.id}><td>{i + 1}</td><td><Link href={`/player/${e.player.id}`}><b>{e.player.name}</b></Link> <span className="muted">· <Link href={`/team/${e.team.id}`}>{e.team.name}</Link></span></td><td>{e.appearances}</td>
                <td><b>{stat === 'rating' ? <Rating r={e.value} /> : e.value}</b></td></tr>
            ))}</tbody>
          </table>
        ) : <p className="muted">No player stats yet.</p>}
      </section>
    );
  } else {
    const totw = await api.teamOfTheWeek(id);
    body = (
      <section className="card pad">
        <p className="muted">{new Date(totw.from).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} – {new Date(totw.to).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} · best rated starters, 4-3-3</p>
        {totw.entries.length ? (
          <div className="pitch half-pitch" role="img" aria-label={`Team of the week: ${totw.entries.map((e) => `${e.player.name} ${e.player.rating}`).join(', ')}`}>
            <div className="lines" /><div className="box bottom" />
            {totw.entries.map((e) => (
              <Link key={e.player.playerId} href={`/player/${e.player.playerId}`} className="pl" style={{ left: `${e.x * 100}%`, top: `${e.y * 100}%` }}>
                <div className="shirt" style={{ background: '#146B45' }}>{e.player.number}{e.player.rating != null && <Rating r={e.player.rating} />}</div>
                {e.player.name.split(' ').slice(-1)[0]}<small style={{ display: 'block', opacity: .8 }}>{e.team?.shortName}</small>
              </Link>
            ))}
          </div>
        ) : <p className="muted">No rated matches in the last 7 days.</p>}
      </section>
    );
  }

  return (
    <>
      <header className="page-head">
        <Crest src={comp.logoUrl} name={comp.name} size={52} />
        <div><h1>{comp.name}</h1><p className="muted">{comp.country.name}{comp.gender === 'WOMEN' ? ' · Women' : ''}</p></div>
        <FollowForm kind="competition" id={comp.id} name={comp.name} back={`/league/${comp.id}`} />
      </header>
      <Tabs base={base} tabs={TABS} active={tab} />
      {body}
    </>
  );
}
