'use client';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { io } from 'socket.io-client';
import {
  applyPatch, hasScore, isFinished, isLive, isoDay, matchClock, rooms, WS_NAMESPACE,
  type CompetitionFixtures, type Fixture,
} from '@pitchside/core';
import { api, API_URL } from '../lib/api';

function Row({ f, goal, tz }: { f: Fixture; goal: boolean; tz: string }) {
  const live = isLive(f.status), done = isFinished(f.status);
  const hw = done && (f.score.home ?? 0) > (f.score.away ?? 0), aw = done && (f.score.away ?? 0) > (f.score.home ?? 0);
  return (
    <Link href={`/match/${f.id}`} className={`row ${goal ? 'goal' : ''}`}>
      <span className={`clock ${live ? 'live' : ''}`}>{live && <i className="dot" />}{matchClock(f, 'en-GB', tz)}</span>
      <span>
        <span className={`team ${hw ? 'won' : aw ? 'lost' : ''}`}><span>{f.homeTeam.name}</span><b>{hasScore(f) ? f.score.home : ''}</b></span>
        <span className={`team ${aw ? 'won' : hw ? 'lost' : ''}`}><span>{f.awayTeam.name}</span><b>{hasScore(f) ? f.score.away : ''}</b></span>
      </span>
    </Link>
  );
}

export function Matches() {
  const tz = useMemo(() => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC', []);
  const [date, setDate] = useState(() => isoDay(new Date(), tz));
  const [filter, setFilter] = useState<'all' | 'live'>('all');
  const [groups, setGroups] = useState<CompetitionFixtures[] | null>(null);
  const [error, setError] = useState(false);
  const [goals, setGoals] = useState<Record<string, true>>({});

  useEffect(() => {
    let cancel = false;
    setGroups(null); setError(false);
    api.fixtures(date, tz).then((g) => !cancel && setGroups(g)).catch(() => !cancel && setError(true));
    return () => { cancel = true; };
  }, [date, tz]);

  useEffect(() => {
    const s = io(`${API_URL}${WS_NAMESPACE}`, { transports: ['websocket'] });
    s.on('connect', () => s.emit('subscribe', rooms.allLive));
    s.on('fixture:patch', (p) => setGroups((gs) => gs?.map((g) => g.competition.id !== p.competitionId ? g : { ...g, fixtures: g.fixtures.map((f) => (f.id === p.id ? applyPatch(f, p) : f)) }) ?? gs));
    s.on('fixture:goal', ({ fixtureId }) => {
      setGoals((g) => ({ ...g, [fixtureId]: true }));
      setTimeout(() => setGoals(({ [fixtureId]: _, ...rest }) => rest), 800);
    });
    return () => { s.disconnect(); };
  }, []);

  const today = isoDay(new Date(), tz);
  const days = Array.from({ length: 15 }, (_, i) => {
    const d = new Date(Date.parse(`${today}T12:00:00Z`) + (i - 7) * 86_400_000);
    return { iso: d.toISOString().slice(0, 10), d, off: i - 7 };
  });
  const live = (groups ?? []).flatMap((g) => g.fixtures.filter((f) => isLive(f.status)));

  return (
    <>
      <div className="dates" role="tablist">
        {days.map(({ iso, d, off }) => (
          <button key={iso} role="tab" aria-selected={iso === date} onClick={() => setDate(iso)} className={`date chip ${iso === date ? 'active' : ''}`}>
            {off === 0 ? 'Today' : off === -1 ? 'Yesterday' : off === 1 ? 'Tomorrow' : d.toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' })}
            <b>{d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })}</b>
          </button>
        ))}
      </div>
      <div className="chips">
        <button className={`chip ${filter === 'all' ? 'active' : ''}`} onClick={() => setFilter('all')}>All</button>
        <button className={`chip ${filter === 'live' ? 'active' : ''}`} onClick={() => setFilter('live')}>Live{live.length ? ` (${live.length})` : ''}</button>
      </div>
      {error && <p className="muted">Couldn&apos;t load matches.</p>}
      {!groups && !error && [0, 1, 2].map((i) => <div key={i} className="card" style={{ padding: 16 }}><div className="skeleton" style={{ height: 14, width: 180, marginBottom: 14 }} /><div className="skeleton" style={{ height: 40 }} /></div>)}
      {groups && live.length > 0 && (
        <section className="card live">
          <h3><i className="dot" /> Live now</h3>
          {live.map((f) => <Row key={f.id} f={f} goal={!!goals[f.id]} tz={tz} />)}
        </section>
      )}
      {groups && filter === 'all' && groups.map((g) => (
        <section key={g.competition.id} className="card">
          <h3><Link href={`/league/${g.competition.id}`}>{g.competition.name}</Link> <small>{g.competition.country.name}</small></h3>
          {g.fixtures.map((f) => <Row key={f.id} f={f} goal={!!goals[f.id]} tz={tz} />)}
        </section>
      ))}
      {groups && !groups.length && <p className="muted">No matches on this day.</p>}
    </>
  );
}
