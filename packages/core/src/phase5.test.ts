import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  prematchRates, outcomeProbs, liveWinProb, winProbSeries, deservedResult,
  moderate, scorePrediction, predictionOpen, rankLeaderboard, inviteCode, validPick,
  gameweekOf, gameweekRange, fantasyPrice, validateSquad, fantasyPoints, squadPoints,
  recapSvg, predictionAccuracy, entitlementsFor, hideScore, templateInsight, insightKindFor,
  type MatchEvent, type MatchFacts,
} from './index';

const sum = (p: { home: number; draw: number; away: number }) => p.home + p.draw + p.away;
const team = (id: string) => ({ id, name: id, shortName: id, code: null, logoUrl: null, country: null, isNational: false, venueId: null });

test('win probability: sums to 1, home edge, stronger team favoured', () => {
  const even = prematchRates({ played: 10, goalsFor: 13, goalsAgainst: 13 }, { played: 10, goalsFor: 13, goalsAgainst: 13 });
  const p = outcomeProbs(even.home, even.away);
  assert.ok(Math.abs(sum(p) - 1) < 1e-9);
  assert.ok(p.home > p.away, 'home advantage');
  const strong = prematchRates({ played: 15, goalsFor: 40, goalsAgainst: 8 }, { played: 15, goalsFor: 10, goalsAgainst: 35 });
  assert.ok(outcomeProbs(strong.home, strong.away).home > 0.75);
  // No games played: falls back to league average rates.
  const unknown = prematchRates(null, null);
  assert.ok(unknown.home > unknown.away && unknown.home < 2);
});

test('win probability: game state moves it the right way', () => {
  const r = { home: 1.4, away: 1.2 };
  const leadLate = liveWinProb(r, { minute: 85, homeGoals: 1, awayGoals: 0, homeReds: 0, awayReds: 0 });
  assert.ok(leadLate.home > 0.85, `late lead ${leadLate.home}`);
  const leadEarly = liveWinProb(r, { minute: 10, homeGoals: 1, awayGoals: 0, homeReds: 0, awayReds: 0 });
  assert.ok(leadEarly.home < leadLate.home);
  const red = liveWinProb(r, { minute: 30, homeGoals: 0, awayGoals: 0, homeReds: 1, awayReds: 0 });
  const noRed = liveWinProb(r, { minute: 30, homeGoals: 0, awayGoals: 0, homeReds: 0, awayReds: 0 });
  assert.ok(red.home < noRed.home && red.away > noRed.away);
  assert.deepEqual(liveWinProb(r, { minute: 90, homeGoals: 0, awayGoals: 2, homeReds: 0, awayReds: 0, finished: true }), { home: 0, draw: 0, away: 1 });
});

test('win probability series replays goals, own goals and reds', () => {
  const f = { status: 'FINISHED' as const, minute: 90, homeTeam: team('H'), awayTeam: team('A') };
  const ev = (minute: number, type: MatchEvent['type'], teamId: string): MatchEvent => ({ id: `${minute}${type}`, fixtureId: 'f', type, minute, addedMinute: null, teamId, playerId: null, playerName: null, relatedPlayerId: null, relatedPlayerName: null, detail: null });
  const s = winProbSeries(f, [ev(20, 'GOAL', 'H'), ev(50, 'OWN_GOAL', 'H'), ev(70, 'RED_CARD', 'A')], { home: 1.3, away: 1.1 });
  assert.equal(s[19].homeGoals, 0); assert.equal(s[20].homeGoals, 1);
  assert.equal(s[50].awayGoals, 1, 'own goal by a home player counts for the away side');
  assert.ok(s[20].home > s[19].home);
  const last = s[s.length - 1];
  assert.deepEqual([last.home, last.draw, last.away], [0, 1, 0]);
  assert.equal(winProbSeries({ ...f, status: 'SCHEDULED', minute: null }, [], { home: 1, away: 1 }).length, 1);
});

test('deserved result from xG', () => {
  assert.equal(deservedResult(2.8, 0.4).verdict, 'home');
  assert.equal(deservedResult(0.3, 1.9).verdict, 'away');
  const d = deservedResult(0.1, 0.1);
  assert.equal(d.verdict, 'draw');
});

test('moderation: blocks abuse, masks swearing, strips links, calms shouting', () => {
  assert.deepEqual(moderate('   '), { ok: false, reason: 'empty' });
  assert.deepEqual(moderate('x'.repeat(281)), { ok: false, reason: 'too_long' });
  assert.equal((moderate('you are a r3tard') as { reason: string }).reason, 'abuse');
  assert.equal((moderate('just k y s') as { ok: boolean }).ok, true, 'spaced letters alone are not matched');
  assert.equal((moderate('kys') as { reason: string }).reason, 'abuse');
  const m = moderate('what a fuuuucking goal');
  assert.ok(m.ok && m.masked && !/fu+ck/i.test(m.text), JSON.stringify(m));
  assert.deepEqual(moderate('free tickets www.scam.example and bet.xyz'), { ok: true, text: 'free tickets and', masked: false });
  assert.equal((moderate('https://spam.example/win') as { reason: string }).reason, 'spam');
  const loud = moderate('WHAT A SAVE BY THE KEEPER');
  assert.ok(loud.ok && loud.text === 'What a save by the keeper');
  assert.ok((moderate('Scunthorpe win at Arsenal') as { ok: boolean }).ok, 'no false positive inside words');
  assert.ok((moderate('noooooooo') as { text: string }).text === 'nooo');
});

test('predictions: scoring, locking, leaderboard ties, codes', () => {
  assert.deepEqual(scorePrediction({ home: 2, away: 1 }, { home: 2, away: 1 }), { points: 3, exact: true, outcome: true });
  assert.deepEqual(scorePrediction({ home: 1, away: 0 }, { home: 3, away: 1 }), { points: 1, exact: false, outcome: true });
  assert.deepEqual(scorePrediction({ home: 1, away: 1 }, { home: 0, away: 2 }), { points: 0, exact: false, outcome: false });
  const now = new Date('2026-12-18T12:00:00Z');
  assert.equal(predictionOpen({ kickoff: '2026-12-18T15:00:00Z', status: 'SCHEDULED' }, now), true);
  assert.equal(predictionOpen({ kickoff: '2026-12-18T11:00:00Z', status: 'SCHEDULED' }, now), false);
  assert.equal(predictionOpen({ kickoff: '2026-12-18T15:00:00Z', status: 'LIVE_1H' }, now), false);
  assert.ok(validPick({ home: 0, away: 3 }) && !validPick({ home: -1, away: 0 }) && !validPick({ home: 1.5, away: 0 }));
  const lb = rankLeaderboard([
    { userId: 'a', name: 'Ana', points: 10, exact: 2, outcomes: 4, played: 8 },
    { userId: 'b', name: 'Ben', points: 12, exact: 1, outcomes: 9, played: 12 },
    { userId: 'c', name: 'Cy', points: 10, exact: 2, outcomes: 4, played: 6 },
  ]);
  assert.deepEqual(lb.map((r) => [r.userId, r.rank]), [['b', 1], ['c', 2], ['a', 2]]);
  const code = inviteCode(() => 0.5);
  assert.match(code, /^[A-HJ-NP-Z2-9]{6}$/);
});

test('fantasy: weeks, prices, squad rules, points', () => {
  assert.equal(gameweekOf(new Date('2026-12-18T10:00:00Z')), '2026-W51');
  assert.equal(gameweekOf(new Date('2027-01-01T10:00:00Z')), '2026-W53');
  const { start, end } = gameweekRange('2026-W51');
  assert.equal(start.toISOString(), '2026-12-14T00:00:00.000Z');
  assert.equal(end.toISOString(), '2026-12-21T00:00:00.000Z');
  assert.equal(gameweekOf(start), '2026-W51');
  assert.equal(fantasyPrice(null, 'MF'), 5);
  assert.equal(fantasyPrice(8.5, 'FW'), 12);
  assert.equal(fantasyPrice(5.5, 'GK'), 4);
  const pick = (id: string, position: 'GK' | 'DF' | 'MF' | 'FW', price = 8) => ({ playerId: id, position, price });
  const squad = [pick('g', 'GK', 5), pick('d', 'DF', 7), pick('m', 'MF', 9), pick('f', 'FW', 10), pick('x', 'MF', 9)];
  assert.equal(validateSquad(squad, 'f'), null);
  assert.equal(validateSquad(squad, 'nobody'), 'captain');
  assert.equal(validateSquad([...squad.slice(0, 4), pick('g2', 'GK', 4)], 'f'), 'positions');
  assert.equal(validateSquad(squad.map((p) => ({ ...p, price: 9 })), 'f'), 'budget');
  assert.equal(validateSquad([...squad.slice(0, 4), squad[0]], 'f'), 'duplicate');
  const line = { minutes: 90, rating: 8.0, goals: 1, assists: 1, conceded: 0, yellow: false, red: false, ownGoals: 0, penaltyMissed: 0 };
  assert.equal(fantasyPoints('DF', line), 2 + 6 + 3 + 4 + 2);
  assert.equal(fantasyPoints('FW', { ...line, minutes: 20, goals: 0, assists: 0, rating: 6.5, yellow: true }), 1 - 1);
  assert.equal(fantasyPoints('GK', { ...line, goals: 0, assists: 0, conceded: 4, rating: 6 }), 2 - 2);
  assert.equal(fantasyPoints('MF', { ...line, minutes: 0 }), 0);
  assert.equal(squadPoints({ a: 5, b: 3 }, 'a'), 13);
});

test('recap card, accuracy, plans, spoilers', () => {
  const svg = recapSvg({ season: '2026/27', displayName: 'Ana <Fan>', matchesWatched: 42, goalsWatched: 97, favouriteTeam: 'Harbor City',
    predictions: { made: 50, points: 61, exact: 7, outcomes: 26, accuracy: 0.52 }, fantasy: { weeks: 10, points: 312, best: 51 }, fanRatings: 120, chatMessages: 33, bestPrediction: 'Harbor City 3-1 Kingsmoor' });
  assert.match(svg, /^<svg[^>]+width="1080"/);
  assert.ok(svg.includes('Ana &lt;Fan&gt;') && svg.includes('52%') && !svg.includes('<Fan>'));
  assert.equal(predictionAccuracy(0, 0), 0);
  const now = new Date('2026-12-18T00:00:00Z');
  assert.equal(entitlementsFor(null, now).plan, 'free');
  assert.equal(entitlementsFor(new Date('2027-01-01'), now).askPerDay, null);
  assert.equal(entitlementsFor(new Date('2026-12-01'), now).ads, true);
  const f = { id: 'x', status: 'FINISHED' as const };
  assert.equal(hideScore(f, true, new Set()), true);
  assert.equal(hideScore(f, true, new Set(['x'])), false);
  assert.equal(hideScore({ id: 'y', status: 'SCHEDULED' }, true, new Set()), false);
  assert.equal(hideScore(f, false, new Set()), false);
});

test('template insights use only the fact sheet', () => {
  const facts: MatchFacts = {
    competition: 'Northland Premier Division', round: 'Matchday 17', kickoff: '2026-12-19T15:00:00Z', venue: null, status: 'FINISHED', minute: 90,
    score: { home: 2, away: 1 },
    home: { name: 'Harbor City', form: 'WWDLW', position: 2, points: 34, played: 16, goalsFor: 30, goalsAgainst: 15 },
    away: { name: 'Kingsmoor', form: 'LDLLW', position: 11, points: 18, played: 16, goalsFor: 17, goalsAgainst: 25 },
    headToHead: { meetings: 6, homeWins: 3, draws: 2, awayWins: 1 },
    events: [{ minute: '12', side: 'home', type: 'GOAL', player: 'Ava Kowal', detail: null }, { minute: '80', side: 'away', type: 'PENALTY_GOAL', player: 'Leo Keane', detail: null }, { minute: '88', side: 'home', type: 'GOAL', player: 'Nora Laurent', detail: null }],
    stats: [{ label: 'Possession', home: 58, away: 42 }, { label: 'Shots', home: 15, away: 8 }],
    winProbability: { home: 1, draw: 0, away: 0 }, biggestSwing: { minute: 88, change: 41 },
    playerOfTheMatch: { name: 'Ava Kowal', side: 'home', rating: 8.4 }, topRated: [],
  };
  const report = templateInsight('report', facts, 'en');
  assert.match(report, /^Harbor City beat Kingsmoor 2-1 in the Northland Premier Division\./);
  assert.ok(report.includes("Leo Keane 80' (pen)") && report.includes('Player of the Match: Ava Kowal (8.4)') && report.includes('88th minute'));
  const preview = templateInsight('preview', { ...facts, status: 'SCHEDULED', score: null, events: [], winProbability: { home: 0.55, draw: 0.25, away: 0.2 } }, 'es');
  assert.ok(preview.startsWith('Harbor City recibe a Kingsmoor') && preview.includes('2.º con 34 puntos') && preview.includes('empate 25%'), preview);
  assert.equal(insightKindFor('LIVE_2H'), 'live');
  assert.equal(insightKindFor('TBD'), 'preview');
});
