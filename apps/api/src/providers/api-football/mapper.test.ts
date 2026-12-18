import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mapFixture, mapStatus, competitionType, mapStandings } from './mapper';
import { RateLimiter, DailyLimitReached } from './rate-limiter';
import { ApiFootballProvider } from './api-football.provider';
import type { AfFixtureItem } from './types';

const item: AfFixtureItem = {
  fixture: { id: 1001, referee: 'A. Ref', date: '2026-12-18T19:45:00+00:00', venue: { id: 55, name: 'Big Ground', city: 'Town' }, status: { long: 'Second Half', short: '2H', elapsed: 67, extra: null } },
  league: { id: 39, name: 'Premier League', country: 'England', logo: 'l.png', flag: 'f.svg', season: 2026, round: 'Regular Season - 17' },
  teams: { home: { id: 1, name: 'Home FC', logo: 'h.png' }, away: { id: 2, name: 'Away Town United', logo: 'a.png' } },
  goals: { home: 2, away: 1 },
  score: { halftime: { home: 1, away: 0 }, fulltime: { home: null, away: null }, extratime: { home: null, away: null }, penalty: { home: null, away: null } },
  events: [
    { time: { elapsed: 12, extra: null }, team: { id: 1, name: 'Home FC' }, player: { id: 10, name: 'Striker' }, assist: { id: 11, name: 'Winger' }, type: 'Goal', detail: 'Normal Goal', comments: null },
    { time: { elapsed: 30, extra: null }, team: { id: 2, name: 'Away' }, player: { id: 20, name: 'Mid' }, assist: { id: null, name: null }, type: 'Card', detail: 'Yellow Card', comments: 'Foul' },
    { time: { elapsed: 45, extra: 2 }, team: { id: 2, name: 'Away' }, player: { id: 21, name: 'Pen Taker' }, assist: { id: null, name: null }, type: 'Goal', detail: 'Penalty', comments: null },
    { time: { elapsed: 60, extra: null }, team: { id: 1, name: 'Home FC' }, player: { id: 12, name: 'Tired' }, assist: { id: 13, name: 'Fresh' }, type: 'subst', detail: 'Substitution 1', comments: null },
    { time: { elapsed: 66, extra: null }, team: { id: 1, name: 'Home FC' }, player: { id: 10, name: 'Striker' }, assist: { id: null, name: null }, type: 'Goal', detail: 'Own Goal', comments: null },
    { time: { elapsed: 66, extra: null }, team: { id: 1, name: 'Home FC' }, player: { id: 10, name: 'Striker' }, assist: { id: null, name: null }, type: 'Var', detail: 'Goal confirmed', comments: null },
  ],
  statistics: [{ team: { id: 1 }, statistics: [{ type: 'Ball Possession', value: '58%' }, { type: 'Total Shots', value: 11 }, { type: 'expected_goals', value: '1.73' }, { type: 'Unknown Stat', value: 3 }, { type: 'Corner Kicks', value: null }] }],
};

test('status mapping', () => {
  assert.equal(mapStatus('NS'), 'SCHEDULED');
  assert.equal(mapStatus('HT'), 'HALF_TIME');
  assert.equal(mapStatus('PEN'), 'FINISHED_PEN');
  assert.equal(mapStatus('???'), 'TBD');
});

test('competition type heuristics', () => {
  assert.equal(competitionType('Premier League', 'England'), 'LEAGUE');
  assert.equal(competitionType('FA Cup', 'England'), 'CUP');
  assert.equal(competitionType('UEFA Champions League', 'World'), 'CUP');
  assert.equal(competitionType('World Cup', 'World'), 'INTERNATIONAL');
});

test('fixture mapping', () => {
  const b = mapFixture(item);
  assert.equal(b.fixture.id, '1001');
  assert.equal(b.fixture.status, 'LIVE_2H');
  assert.equal(b.fixture.minute, 67);
  assert.deepEqual(b.fixture.score, { home: 2, away: 1 });
  assert.equal(b.fixture.kickoff, '2026-12-18T19:45:00.000Z');
  assert.equal(b.competition.priority, 10);
  assert.equal(b.venue?.name, 'Big Ground');
  assert.equal(b.fixture.awayTeam.shortName, 'Away Town Uni.');
  const types = b.events!.map((e) => e.type);
  assert.deepEqual(types, ['GOAL', 'YELLOW_CARD', 'PENALTY_GOAL', 'SUBSTITUTION', 'OWN_GOAL', 'VAR']);
  assert.equal(b.events![0].relatedPlayerName, 'Winger');
  assert.equal(b.events![2].addedMinute, 2);
  assert.equal(b.events![1].detail, 'Yellow Card (Foul)');
  // ids are stable across calls
  assert.deepEqual(mapFixture(item).events!.map((e) => e.id), b.events!.map((e) => e.id));
  assert.equal(new Set(b.events!.map((e) => e.id)).size, b.events!.length);
  assert.deepEqual(b.stats![0].stats, { possession: 58, shots_total: 11, expected_goals: 1.73 });
});

test('standings mapping', () => {
  const s = mapStandings({ league: { id: 39, name: 'Premier League', country: 'England', logo: null, flag: null, season: 2026, standings: [[
    { rank: 1, team: { id: 1, name: 'Home FC', logo: null }, points: 40, goalsDiff: 20, group: 'Premier League', form: 'WWWDW', description: 'Promotion - Champions League (Group Stage)', all: { played: 17, win: 13, draw: 1, lose: 3, goals: { for: 35, against: 15 } } },
  ]] } });
  assert.equal(s.rows[0].group, null);
  assert.equal(s.rows[0].goalDiff, 20);
  assert.equal(s.season.id, '39:2026');
});

test('rate limiter: per-minute window and daily cap', () => {
  let now = Date.parse('2026-12-18T10:00:00Z');
  const rl = new RateLimiter(2, 3, () => now);
  assert.equal(rl.waitTime(), 0); rl.record();
  assert.equal(rl.waitTime(), 0); rl.record();
  assert.ok(rl.waitTime() > 0, 'third call in a minute must wait');
  now += 61_000;
  assert.equal(rl.waitTime(), 0); rl.record();
  assert.throws(() => rl.waitTime(), DailyLimitReached);
  now = Date.parse('2026-12-19T00:00:01Z');
  assert.equal(rl.remainingToday(), 3, 'resets at UTC midnight');
  rl.observeHeaders({ get: (n) => (n === 'x-ratelimit-requests-remaining' ? '1' : null) });
  assert.equal(rl.remainingToday(), 1, 'trusts server header');
});

test('provider sends key header, batches ids by 20, surfaces API errors', async () => {
  const calls: string[] = [];
  const fakeFetch = (async (url: URL, init: RequestInit) => {
    calls.push(url.toString());
    assert.equal((init.headers as Record<string, string>)['x-apisports-key'], 'k');
    const body = url.searchParams.get('league') === 'bad'
      ? { errors: { token: 'Invalid key' }, results: 0, response: [] }
      : { errors: [], results: 0, paging: { current: 1, total: 1 }, response: [] };
    return new Response(JSON.stringify(body), { headers: { 'x-ratelimit-requests-remaining': '90' } });
  }) as unknown as typeof fetch;
  const p = new ApiFootballProvider({ apiKey: 'k', baseUrl: 'https://example.test', maxPerMinute: 100, maxPerDay: 100, leagues: [] }, fakeFetch);
  await p.fixtureDetails(Array.from({ length: 45 }, (_, i) => String(i)));
  assert.equal(calls.length, 3);
  assert.equal(new URL(calls[0]).searchParams.get('ids')!.split('-').length, 20);
  assert.equal(p.budget().remainingToday, 90);
  await assert.rejects(p.standings('bad', 2026), /Invalid key/);
});
