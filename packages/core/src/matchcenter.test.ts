import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compareStats, headToHead, pitchLayout, playerMatchFacts, playerOfTheMatch, ratingBand, teamForm } from './matchcenter';
import type { Fixture, Lineup, LineupPlayer } from './domain';

const pl = (n: number, grid: string | null, pos: LineupPlayer['position'], rating: number | null = null, starter = true): LineupPlayer =>
  ({ playerId: `p${n}`, name: `P${n}`, number: n, position: pos, grid, rating, isStarter: starter });

const lineup433: Lineup = { fixtureId: 'f', teamId: 'h', formation: '4-3-3', coach: null, players: [
  pl(1, '1:1', 'GK'), pl(2, '2:4', 'DF'), pl(3, '2:3', 'DF'), pl(4, '2:2', 'DF'), pl(5, '2:1', 'DF'),
  pl(6, '3:3', 'MF'), pl(7, '3:2', 'MF'), pl(8, '3:1', 'MF'), pl(9, '4:3', 'FW'), pl(10, '4:2', 'FW'), pl(11, '4:1', 'FW', 8.4), pl(12, null, 'FW', 6.1, false),
] };

test('pitch layout uses grid rows, own half only, mirrored for away', () => {
  const bottom = pitchLayout(lineup433, 'bottom');
  assert.equal(bottom.length, 11);
  const gk = bottom.find((s) => s.player.playerId === 'p1')!;
  assert.ok(gk.y > 0.9 && Math.abs(gk.x - 0.5) < 1e-9);
  assert.ok(bottom.every((s) => s.y >= 0.5), 'bottom team stays in bottom half');
  const top = pitchLayout(lineup433, 'top');
  assert.ok(top.every((s) => s.y <= 0.5), 'top team stays in top half');
  // 4 defenders spread across the width
  const defs = bottom.filter((s) => ['p2', 'p3', 'p4', 'p5'].includes(s.player.playerId)).map((s) => s.x).sort();
  assert.deepEqual(defs.map((x) => x.toFixed(1)), ['0.2', '0.4', '0.6', '0.8']);
});

test('pitch layout falls back to formation when no grid', () => {
  const noGrid = { ...lineup433, formation: '4-4-2', players: lineup433.players.map((p) => ({ ...p, grid: null })) };
  const spots = pitchLayout(noGrid);
  assert.equal(spots.length, 11);
  assert.equal(new Set(spots.map((s) => s.y.toFixed(3))).size, 4); // GK + 3 lines
});

test('player of the match only after full time', () => {
  assert.equal(playerOfTheMatch({ status: 'LIVE_2H' }, [lineup433]), null);
  assert.equal(playerOfTheMatch({ status: 'FINISHED' }, [lineup433])?.player.playerId, 'p11');
  assert.equal(ratingBand(8.4), 'great');
  assert.equal(ratingBand(5.9), 'poor');
});

test('player facts from events', () => {
  const f = playerMatchFacts([
    { id: '1', fixtureId: 'f', type: 'GOAL', minute: 10, addedMinute: null, teamId: 'h', playerId: 'p9', playerName: null, relatedPlayerId: 'p7', relatedPlayerName: null, detail: null },
    { id: '2', fixtureId: 'f', type: 'SUBSTITUTION', minute: 70, addedMinute: null, teamId: 'h', playerId: 'p9', playerName: null, relatedPlayerId: 'p12', relatedPlayerName: null, detail: null },
  ]);
  assert.equal(f.get('p9')!.goals, 1);
  assert.equal(f.get('p7')!.assists, 1);
  assert.equal(f.get('p9')!.subOff, 70);
  assert.equal(f.get('p12')!.subOn, 70);
});

test('stats comparison hides xG unless enabled and skips missing rows', () => {
  const s = [{ fixtureId: 'f', teamId: 'h', stats: { possession: 60, expected_goals: 1.2, shots_total: 0 } }, { fixtureId: 'f', teamId: 'a', stats: { possession: 40, expected_goals: 0.4, shots_total: 0 } }];
  const rows = compareStats(s, 'h', 'a', { xg: false });
  assert.deepEqual(rows.map((r) => r.def.key), ['possession', 'shots_total']);
  assert.equal(rows[0].homeShare, 0.6);
  assert.equal(rows[1].homeShare, 0.5);
  assert.equal(compareStats(s, 'h', 'a', { xg: true }).length, 3);
});

const team = (id: string) => ({ id, name: id.toUpperCase(), shortName: id, code: null, logoUrl: null, country: null, isNational: false, venueId: null });
const fx = (id: string, day: number, h: string, a: string, hs: number, as: number, pen?: [number, number]): Fixture => ({
  id, competitionId: 'c', seasonId: null, round: null, kickoff: `2026-12-${String(day).padStart(2, '0')}T15:00:00.000Z`, status: pen ? 'FINISHED_PEN' : 'FINISHED',
  minute: 90, addedMinute: null, homeTeam: team(h), awayTeam: team(a), score: { home: hs, away: as }, halfTimeScore: { home: null, away: null },
  penaltyScore: { home: pen?.[0] ?? null, away: pen?.[1] ?? null }, aggregateScore: null, venueId: null, referee: null, updatedAt: '',
});

test('team form: most recent first, before a date, penalties decide', () => {
  const list = [fx('1', 1, 'x', 'y', 2, 0), fx('2', 3, 'z', 'x', 1, 1), fx('3', 5, 'x', 'w', 0, 1), fx('4', 7, 'w', 'x', 1, 1, [3, 4]), fx('5', 9, 'x', 'y', 5, 0)];
  const form = teamForm('x', list, 5, '2026-12-08T00:00:00Z');
  assert.deepEqual(form.map((f) => f.result), ['W', 'L', 'D', 'W']);
  assert.equal(form[1].opponent, 'W');
  assert.equal(form[1].wasHome, true);
});

test('head to head counts from home team view regardless of venue', () => {
  const list = [fx('1', 1, 'x', 'y', 2, 0), fx('2', 2, 'y', 'x', 3, 1), fx('3', 3, 'x', 'y', 1, 1), fx('4', 4, 'x', 'z', 9, 0)];
  const h = headToHead('x', 'y', list);
  assert.deepEqual([h.homeWins, h.draws, h.awayWins], [1, 1, 1]);
  assert.equal(h.fixtures[0].id, '3');
});
