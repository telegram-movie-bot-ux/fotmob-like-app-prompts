import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ageOn, leaders, metricValue, normalizeName, percentile, profileMetrics, sumSeasons, teamOfTheWeek, venueTable, type PlayerSeasonStats } from './people';
import type { Fixture, Lineup } from './domain';

const team = (id: string) => ({ id, name: id.toUpperCase(), shortName: id, code: null, logoUrl: null, country: null, isNational: false, venueId: null });
const comp = { id: 'c', name: 'L', type: 'LEAGUE' as const, country: { code: null, name: 'X', flagUrl: null }, logoUrl: null, gender: 'MEN' as const, isYouth: false, priority: 1 };
const stats = (id: string, o: Partial<PlayerSeasonStats> = {}): PlayerSeasonStats => ({
  player: { id, name: id, firstName: null, lastName: null, birthDate: null, nationality: null, heightCm: null, photoUrl: null, position: 'FW' },
  team: team('t'), competition: comp, season: 2026, position: 'FW', appearances: 10, starts: 10, minutes: 900, goals: 0, assists: 0, rating: 7,
  shots: 0, shotsOnTarget: 0, keyPasses: 0, passes: 0, passAccuracy: null, tackles: 0, interceptions: 0, duels: 0, duelsWon: 0, dribbles: 0, dribblesWon: 0,
  yellow: 0, red: 0, saves: 0, conceded: 0, cleanSheets: null, ...o,
});

test('per 90 values', () => {
  assert.equal(metricValue(stats('a', { goals: 5, minutes: 900 }), 'goals90'), 0.5);
  assert.equal(metricValue(stats('a', { duels: 10, duelsWon: 6 }), 'duelWinPct'), 60);
  assert.equal(metricValue(stats('a', { minutes: 0 }), 'goals90'), null);
});

test('percentile vs same-position peers with enough minutes', () => {
  const peers = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((g) => stats(`p${g}`, { goals: g }));
  peers.push(stats('few-minutes', { goals: 50, minutes: 100 }));
  peers.push(stats('defender', { goals: 50, position: 'DF' }));
  assert.equal(percentile(stats('me', { goals: 9 }), peers, 'goals90'), 100);
  assert.equal(percentile(stats('me', { goals: 4 }), peers, 'goals90'), 50);
  assert.equal(percentile(stats('gk', { position: 'GK', conceded: 5 }), [], 'conceded90'), null);
});

test('lower-is-better metric inverts', () => {
  const gks = [5, 10, 15, 20, 25].map((c, i) => stats(`g${i}`, { position: 'GK', conceded: c }));
  assert.equal(percentile(stats('best', { position: 'GK', conceded: 5 }), gks, 'conceded90'), 100);
  assert.equal(percentile(stats('worst', { position: 'GK', conceded: 25 }), gks, 'conceded90'), 20);
});

test('profile metrics follow position', () => {
  assert.equal(profileMetrics(stats('gk', { position: 'GK' }), [])[0].def.key, 'saves90');
});

test('sumSeasons weights rating by minutes', () => {
  const s = sumSeasons([stats('a', { minutes: 900, rating: 7, goals: 2 }), stats('a', { minutes: 100, rating: 8, goals: 1 })])!;
  assert.equal(s.goals, 3);
  assert.equal(s.minutes, 1000);
  assert.equal(s.rating, 7.1);
});

test('leaders: rating needs minutes; zero values dropped', () => {
  const rows = [stats('a', { goals: 3 }), stats('b', { goals: 7 }), stats('c', { goals: 0 }), stats('d', { rating: 9.9, minutes: 90 })];
  assert.deepEqual(leaders(rows, 'goals').map((l) => l.stats.player.id), ['b', 'a']);
  assert.ok(!leaders(rows, 'rating').some((l) => l.stats.player.id === 'd'));
});

test('team of the week picks best per position, each player once', () => {
  const mk = (fixtureId: string, teamId: string, base: number): Lineup => ({ fixtureId, teamId, formation: '4-3-3', coach: null, players: [
    { playerId: `${teamId}gk`, name: 'gk', number: 1, position: 'GK', grid: null, rating: base, isStarter: true },
    ...[1, 2, 3, 4].map((i) => ({ playerId: `${teamId}d${i}`, name: 'd', number: i + 1, position: 'DF' as const, grid: null, rating: base + i / 10, isStarter: true })),
    ...[1, 2, 3].map((i) => ({ playerId: `${teamId}m${i}`, name: 'm', number: i + 5, position: 'MF' as const, grid: null, rating: base + i / 10, isStarter: true })),
    ...[1, 2, 3].map((i) => ({ playerId: `${teamId}f${i}`, name: 'f', number: i + 8, position: 'FW' as const, grid: null, rating: base + i / 10, isStarter: true })),
    { playerId: `${teamId}sub`, name: 's', number: 20, position: 'FW', grid: null, rating: 10, isStarter: false },
  ] });
  const xi = teamOfTheWeek([mk('f1', 'a', 6), mk('f2', 'b', 7.5), mk('f3', 'a', 6.2)]);
  assert.equal(xi.length, 11);
  assert.equal(new Set(xi.map((x) => x.player.playerId)).size, 11);
  assert.ok(!xi.some((x) => x.player.playerId === 'bsub'), 'subs excluded');
  assert.equal(xi.filter((x) => x.player.position === 'GK')[0].player.playerId, 'bgk');
});

test('home/away tables', () => {
  const fx = (h: string, a: string, hs: number, as: number): Fixture => ({ id: h + a, competitionId: 'c', seasonId: null, round: null, kickoff: '2026-01-01T00:00:00Z', status: 'FINISHED', minute: 90, addedMinute: null, homeTeam: team(h), awayTeam: team(a), score: { home: hs, away: as }, halfTimeScore: { home: null, away: null }, penaltyScore: { home: null, away: null }, aggregateScore: null, venueId: null, referee: null, updatedAt: '' });
  const list = [fx('x', 'y', 2, 0), fx('y', 'x', 1, 1), fx('z', 'x', 0, 3)];
  const home = venueTable(list, 'home');
  assert.deepEqual(home.map((l) => [l.team.id, l.points]), [['x', 3], ['y', 1], ['z', 0]]);
  const away = venueTable(list, 'away');
  assert.equal(away[0].team.id, 'x');
  assert.equal(away[0].points, 4);
});

test('normalize and age', () => {
  assert.equal(normalizeName('  Atlético  Marisol '), 'atletico marisol');
  assert.equal(ageOn('2000-12-19', new Date('2026-12-18T00:00:00Z')), 25);
  assert.equal(ageOn('2000-12-18', new Date('2026-12-18T00:00:00Z')), 26);
});
