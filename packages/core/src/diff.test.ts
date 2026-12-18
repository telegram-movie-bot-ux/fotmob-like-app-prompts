import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diffFixture, scoringTeam, newEvents, applyPatch } from './diff';
import { matchClock } from './format';
import type { Fixture } from './domain';

const team = (id: string) => ({ id, name: id, shortName: id, code: null, logoUrl: null, country: null, isNational: false, venueId: null });
const base: Fixture = {
  id: 'f1', competitionId: 'c1', seasonId: null, round: null, kickoff: '2026-12-18T19:45:00Z',
  status: 'LIVE_1H', minute: 10, addedMinute: null, homeTeam: team('h'), awayTeam: team('a'),
  score: { home: 0, away: 0 }, halfTimeScore: { home: null, away: null }, penaltyScore: { home: null, away: null },
  aggregateScore: null, venueId: null, referee: null, updatedAt: '',
};

test('diff returns null when nothing changed', () => {
  assert.equal(diffFixture(base, { ...base, updatedAt: 'x' }), null);
});

test('diff contains only changed fields', () => {
  const p = diffFixture(base, { ...base, minute: 11, score: { home: 1, away: 0 } });
  assert.deepEqual(p, { id: 'f1', competitionId: 'c1', minute: 11, score: { home: 1, away: 0 } });
});

test('scoringTeam detects home/away goals and ignores disallowed', () => {
  assert.equal(scoringTeam(base, { ...base, score: { home: 1, away: 0 } }), 'h');
  assert.equal(scoringTeam(base, { ...base, score: { home: 0, away: 1 } }), 'a');
  assert.equal(scoringTeam({ ...base, score: { home: 1, away: 0 } }, base), null);
  assert.equal(scoringTeam(null, base), null);
});

test('newEvents by id', () => {
  const e = (id: string) => ({ id, fixtureId: 'f1', type: 'GOAL' as const, minute: 1, addedMinute: null, teamId: 'h', playerId: null, playerName: null, relatedPlayerId: null, relatedPlayerName: null, detail: null });
  assert.deepEqual(newEvents([e('1')], [e('1'), e('2')]).map((x) => x.id), ['2']);
});

test('applyPatch keeps teams', () => {
  const next = applyPatch(base, { id: 'f1', competitionId: 'c1', minute: 50 });
  assert.equal(next.minute, 50);
  assert.equal(next.homeTeam.id, 'h');
});

test('matchClock', () => {
  assert.equal(matchClock({ ...base, minute: 45, addedMinute: 2 }), "45+2'");
  assert.equal(matchClock({ ...base, status: 'HALF_TIME' }), 'HT');
  assert.equal(matchClock({ ...base, status: 'SCHEDULED' }, 'en-GB', 'UTC'), '19:45');
});
