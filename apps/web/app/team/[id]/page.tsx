import { FollowForm } from '../../../components/FollowForm';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { api, orNull } from '../../../lib/api';
import { Crest, FixtureLine, FormPills, Tabs } from '../../../components/Bits';

export const dynamic = 'force-dynamic';

const TABS = [['overview', 'Overview'], ['squad', 'Squad'], ['matches', 'Matches'], ['transfers', 'Transfers']] as const;
const POS = { GK: 'Goalkeepers', DF: 'Defenders', MF: 'Midfielders', FW: 'Forwards' } as const;
const month = (d: string) => new Date(d).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' });

export default async function TeamPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const tab = TABS.some(([k]) => k === sp.tab) ? sp.tab! : 'overview';
  const d = await orNull(api.team(id));
  if (!d) notFound();
  const base = `/team/${id}`;

  let body: React.ReactNode;
  if (tab === 'overview') {
    const injuries = await api.teamInjuries(id);
    const rec = d.seasonRecord;
    body = (
      <div className="grid2">
        <section className="card pad"><p className="section-title">Next match</p>{d.nextFixture ? <FixtureLine f={d.nextFixture} /> : <p className="muted">No upcoming match.</p>}
          <p className="section-title" style={{ marginTop: 16 }}>Form</p>{d.form.length ? <FormPills form={d.form} /> : <p className="muted">No results yet.</p>}</section>
        {d.position && <section className="card pad"><p className="section-title">League position</p>
          <Link href={`/league/${d.position.competition.id}`} className="big-stat"><b>{d.position.row.rank}</b><span>{d.position.competition.name}<small className="muted">{d.position.row.points} pts · {d.position.row.played} played</small></span></Link></section>}
        {rec && <section className="card pad"><p className="section-title">Season {rec.season} · all competitions</p>
          <div className="stat-tiles">{[['Played', rec.played], ['W-D-L', `${rec.won}-${rec.drawn}-${rec.lost}`], ['Goals', `${rec.goalsFor}:${rec.goalsAgainst}`], ['Clean sheets', rec.cleanSheets]].map(([k, v]) => <div key={k}><b>{v}</b><small>{k}</small></div>)}</div></section>}
        <section className="card pad"><p className="section-title">Injuries & suspensions</p>
          {injuries.length ? injuries.map((i) => <div key={i.id} className="info-row"><span>{i.player ? <Link href={`/player/${i.player.id}`}>{i.player.name}</Link> : '—'}</span><span className="muted">{i.reason ?? i.type}</span></div>) : <p className="muted">No injuries or suspensions.</p>}</section>
        <section className="card pad"><p className="section-title">Club</p>
          {[['Coach', d.coach], ['Stadium', d.venue ? `${d.venue.name}${d.venue.city ? `, ${d.venue.city}` : ''}${d.venue.capacity ? ` (${d.venue.capacity.toLocaleString()})` : ''}` : null], ['Founded', d.founded], ['Country', d.country]].filter(([, v]) => v).map(([k, v]) => <div key={k as string} className="info-row"><span className="muted">{k}</span><span>{v}</span></div>)}
          <div className="info-row"><span className="muted">Competitions</span><span>{d.competitions.map((c, i) => <span key={c.id}>{i ? ', ' : ''}<Link href={`/league/${c.id}`}>{c.name}</Link></span>)}</span></div></section>
      </div>
    );
  } else if (tab === 'squad') {
    body = d.squad.map((g) => (
      <section key={g.position} className="card"><h3>{POS[g.position]}</h3>
        <table><tbody>{g.players.map((p) => (
          <tr key={p.player.id}><td className="muted" style={{ width: 40 }}>{p.number ?? ''}</td><td><Link href={`/player/${p.player.id}`}><b>{p.player.name}</b></Link>{p.injured ? <span title="Injured" style={{ color: 'var(--danger)' }}> ✚</span> : null}</td><td className="muted">{p.player.nationality}</td><td className="muted">{p.player.age ?? ''}</td></tr>
        ))}</tbody></table>
        <p className="muted small pad-x">Market values: not offered by API-Football.</p>
      </section>
    ));
  } else if (tab === 'matches') {
    const fx = await api.teamFixtures(id);
    body = (
      <>
        <section className="card"><h3>Upcoming</h3><div className="pad-x">{fx.upcoming.length ? fx.upcoming.map((f) => <FixtureLine key={f.id} f={f} caption={f.competitionName} />) : <p className="muted">None scheduled.</p>}</div></section>
        <section className="card"><h3>Results</h3><div className="pad-x">{fx.results.length ? fx.results.map((f) => <FixtureLine key={f.id} f={f} caption={f.competitionName} />) : <p className="muted">No results yet.</p>}</div></section>
      </>
    );
  } else {
    const tr = await api.teamTransfers(id);
    const list = (rows: typeof tr.in, dir: 'in' | 'out') => rows.length ? rows.map((t) => {
      const other = dir === 'in' ? t.from : t.to;
      return <div key={t.id} className="info-row"><span>{t.player ? <Link href={`/player/${t.player.id}`}><b>{t.player.name}</b></Link> : '—'} <span className="muted">{dir === 'in' ? 'from' : 'to'} {other ? <Link href={`/team/${other.id}`}>{other.name}</Link> : 'unknown'}</span></span><span className="muted">{month(t.date)} · {t.type ?? ''}</span></div>;
    }) : <p className="muted">No transfers recorded.</p>;
    body = <div className="grid2"><section className="card pad"><p className="section-title">Arrivals</p>{list(tr.in, 'in')}</section><section className="card pad"><p className="section-title">Departures</p>{list(tr.out, 'out')}</section></div>;
  }

  return (
    <>
      <header className="page-head">
        <Crest src={d.team.logoUrl} name={d.team.name} size={56} />
        <div><h1>{d.team.name}</h1><p className="muted">{d.country}</p></div>
        <FollowForm kind="team" id={d.team.id} name={d.team.name} back={`/team/${d.team.id}`} />
      </header>
      <Tabs base={base} tabs={TABS} active={tab} />
      {body}
    </>
  );
}
