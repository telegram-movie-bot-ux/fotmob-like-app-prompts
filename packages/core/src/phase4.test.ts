import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildIcs, buildNameIndex, classifyTransfer, decide, defaultPrefs, excerpt, icsFold, inQuietHours, normalizePrefs, renderAlert, tagText,
  type AlertCandidate, type Fixture, type UserFollow,
} from './index';

const cand = (over: Partial<AlertCandidate> = {}): AlertCandidate => ({
  type: 'goal', fixtureId: 'f1', competitionId: 'c1', teamIds: ['h', 'a'], playerIds: ['p9'], dedupeKey: 'k', at: new Date('2026-12-18T15:00:00Z'), ...over,
});

test('decide: team follow gets goals by default, league follow does not', () => {
  const prefs = defaultPrefs();
  assert.deepEqual(decide(cand(), [{ kind: 'team', entityId: 'h', alerts: null }], prefs, 'UTC').send, true);
  assert.deepEqual(decide(cand(), [{ kind: 'competition', entityId: 'c1', alerts: null }], prefs, 'UTC'), { send: false, reason: 'follow-off' });
  assert.deepEqual(decide(cand(), [{ kind: 'team', entityId: 'zzz', alerts: null }], prefs, 'UTC'), { send: false, reason: 'not-following' });
});

test('decide: per-follow override, master switch and most specific follow', () => {
  const prefs = defaultPrefs();
  const follows: UserFollow[] = [{ kind: 'team', entityId: 'h', alerts: { goal: false } }, { kind: 'competition', entityId: 'c1', alerts: { goal: true } }];
  const d = decide(cand(), follows, prefs, 'UTC');
  assert.equal(d.send, true);
  assert.equal(d.send && d.via.kind, 'competition');
  prefs.types.goal = false;
  assert.deepEqual(decide(cand(), follows, prefs, 'UTC'), { send: false, reason: 'type-off' });
});

test('decide: player alerts only through player follows', () => {
  const prefs = defaultPrefs();
  assert.equal(decide(cand({ type: 'playerGoal' }), [{ kind: 'team', entityId: 'h', alerts: null }], prefs, 'UTC').send, false);
  assert.equal(decide(cand({ type: 'playerGoal' }), [{ kind: 'player', entityId: 'p9', alerts: null }], prefs, 'UTC').send, true);
  // transfers reach team followers too
  assert.equal(decide(cand({ type: 'transfer', fixtureId: null, competitionId: null }), [{ kind: 'team', entityId: 'a', alerts: null }], prefs, 'UTC').send, true);
});

test('quiet hours cross midnight and use the user time zone', () => {
  const q = { enabled: true, start: '23:00', end: '07:00' };
  assert.equal(inQuietHours(q, new Date('2026-12-18T23:30:00Z'), 'UTC'), true);
  assert.equal(inQuietHours(q, new Date('2026-12-18T06:59:00Z'), 'UTC'), true);
  assert.equal(inQuietHours(q, new Date('2026-12-18T07:00:00Z'), 'UTC'), false);
  // 20:00 UTC is 01:00 in Tashkent (UTC+5)
  assert.equal(inQuietHours(q, new Date('2026-12-18T20:00:00Z'), 'Asia/Tashkent'), true);
  assert.equal(inQuietHours({ ...q, enabled: false }, new Date('2026-12-18T23:30:00Z'), 'UTC'), false);
  const prefs = defaultPrefs(); prefs.quietHours = q;
  assert.deepEqual(decide(cand({ at: new Date('2026-12-18T02:00:00Z') }), [{ kind: 'team', entityId: 'h', alerts: null }], prefs, 'UTC'), { send: false, reason: 'quiet-hours' });
});

test('normalizePrefs keeps valid values and repairs bad ones', () => {
  const p = normalizePrefs({ types: { goal: false, bogus: true }, quietHours: { enabled: true, start: '25:00', end: '06:30' }, hideScores: 1 });
  assert.equal(p.types.goal, false);
  assert.equal(p.types.kickoff, true);
  assert.deepEqual(p.quietHours, { enabled: true, start: '23:00', end: '06:30' });
  assert.equal(p.hideScores, true);
});

test('renderAlert: text, Spanish, and spoiler-free', () => {
  const ctx = { home: 'Harbor City', away: 'Kingsmoor', score: { home: 2, away: 1 }, minute: 67, player: 'T. Yilmaz', assist: 'K. Holm' };
  assert.deepEqual(renderAlert('goal', ctx, 'en'), { title: '⚽ Goal! Harbor City 2-1 Kingsmoor', body: "T. Yilmaz 67' (assist K. Holm)" });
  assert.equal(renderAlert('fullTime', ctx, 'es-ES').title, 'Final: Harbor City 2-1 Kingsmoor');
  const hidden = renderAlert('goal', ctx, 'en', true);
  assert.ok(!hidden.title.includes('2-1') && !hidden.body.includes('Yilmaz'));
  assert.equal(renderAlert('halfTime', ctx, 'en', true).title, 'Half-time: Harbor City – Kingsmoor');
});

test('classifyTransfer: confirmed vs rumour vs not a transfer', () => {
  assert.equal(classifyTransfer('Omar Laurent completes move to Harbor City'), 'confirmed');
  assert.equal(classifyTransfer('Official: Kingsmoor sign striker on loan'), 'confirmed');
  assert.equal(classifyTransfer('Harbor City linked with Stonebridge midfielder'), 'rumour');
  assert.equal(classifyTransfer('Kingsmoor confirm interest in Laurent'), 'rumour');
  assert.equal(classifyTransfer('Atlético Marisol negocia el fichaje de Laurent'), 'rumour');
  assert.equal(classifyTransfer('Laurent ficha por el Atlético Marisol'), 'confirmed');
  assert.equal(classifyTransfer('Harbor City beat Kingsmoor 2-1'), null);
});

test('tagText matches whole names, longest first, accent-insensitive', () => {
  const idx = buildNameIndex([
    { kind: 'team', id: 't1', name: 'Harbor City' }, { kind: 'team', id: 't2', name: 'Harbor City W' },
    { kind: 'team', id: 't3', name: 'Atlético Marisol', aliases: ['Marisol'] }, { kind: 'player', id: 'p1', name: 'Omar Laurent' },
    { kind: 'team', id: 't4', name: 'FC' },
  ]);
  const tags = tagText('Omar Laurent joins Atletico Marisol from Harbor City W. FC', idx).map((t) => t.id).sort();
  assert.deepEqual(tags, ['p1', 't2', 't3']);
  assert.deepEqual(tagText('Harborcity news', idx), []);
});

test('excerpt strips HTML and trims on a word', () => {
  assert.equal(excerpt('<p>Hello&nbsp;<b>world</b> &amp; more</p>'), 'Hello world & more');
  const long = excerpt('word '.repeat(100), 20)!;
  assert.ok(long.endsWith('…') && long.length <= 21);
});

test('buildIcs: valid VEVENTs, escaping, folding, scores when finished', () => {
  const f = (id: string, status: Fixture['status'], score: [number | null, number | null]): Fixture => ({
    id, competitionId: 'c', seasonId: null, round: 'Round 3', kickoff: '2026-12-19T12:30:00Z', status, minute: null, addedMinute: null,
    homeTeam: { id: 'h', name: 'Harbor City', shortName: 'Harbor', code: null, logoUrl: null, country: null, isNational: false, venueId: null },
    awayTeam: { id: 'a', name: 'Kingsmoor, FC', shortName: 'King', code: null, logoUrl: null, country: null, isNational: false, venueId: null },
    score: { home: score[0], away: score[1] }, halfTimeScore: { home: null, away: null }, penaltyScore: { home: null, away: null }, aggregateScore: null, venueId: null, referee: null,
  } as Fixture);
  const ics = buildIcs('My teams', [{ fixture: f('x1', 'SCHEDULED', [null, null]), competition: 'Northland Premier Division', venue: 'Harbor Park' }, { fixture: f('x2', 'FINISHED', [2, 1]), competition: 'Cup' }], new Date('2026-12-18T00:00:00Z'));
  assert.ok(ics.startsWith('BEGIN:VCALENDAR\r\n') && ics.endsWith('END:VCALENDAR\r\n'));
  assert.equal(ics.match(/BEGIN:VEVENT/g)!.length, 2);
  assert.ok(ics.includes('DTSTART:20261219T123000Z') && ics.includes('DTEND:20261219T143000Z'));
  assert.ok(ics.includes('SUMMARY:Harbor City vs Kingsmoor\\, FC'));
  assert.ok(ics.includes('SUMMARY:Harbor City 2-1 Kingsmoor\\, FC'));
  for (const line of ics.split('\r\n')) assert.ok(new TextEncoder().encode(line).length <= 75, line);
  assert.equal(icsFold('x'.repeat(160)).split('\r\n ').join(''), 'x'.repeat(160));
});
