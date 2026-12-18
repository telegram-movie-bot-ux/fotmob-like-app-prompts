import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { User } from '@prisma/client';
import type { MatchFacts } from '@pitchside/core';
import { InsightsService } from './insights/insights.service';
import { AskService } from './insights/ask.service';
import type { MessagesApi } from './insights/ai';
import { BillingService } from './billing/billing.service';
import { LiveActivityService } from './liveactivity/live-activity.service';

const cfg: any = { ai: { enabled: true, model: 'test-model', askPerDayPro: 200 }, billing: { revenueCatWebhookSecret: 'shh', entitlement: 'pro' }, push: { logOnly: true }, ingestEnabled: false, devGrantPro: false };

/** Minimal Redis: get/set (with NX), incr, expire, sadd/smembers/srem/del. */
function fakeRedis() {
  const kv = new Map<string, string>(); const sets = new Map<string, Set<string>>();
  return {
    kv,
    async get(k: string) { return kv.get(k) ?? null; },
    async set(k: string, v: string, ...a: unknown[]) { if (a.includes('NX') && kv.has(k)) return null; kv.set(k, v); return 'OK'; },
    async incr(k: string) { const n = Number(kv.get(k) ?? 0) + 1; kv.set(k, String(n)); return n; },
    async expire() { return 1; },
    async del(k: string) { kv.delete(k); sets.delete(k); return 1; },
    async sadd(k: string, v: string) { (sets.get(k) ?? sets.set(k, new Set()).get(k)!).add(v); return 1; },
    async srem(k: string, v: string) { sets.get(k)?.delete(v); return 1; },
    async smembers(k: string) { return [...(sets.get(k) ?? [])]; },
  };
}

const facts: MatchFacts = {
  competition: 'Test League', round: 'Round 1', kickoff: '2026-12-18T15:00:00Z', venue: 'Test Park', status: 'FINISHED', minute: 90,
  score: { home: 2, away: 1 },
  home: { name: 'Home FC', form: 'WWDLW', position: 3, points: 30 } as any,
  away: { name: 'Away United', form: 'LDLWW', position: 8, points: 21 } as any,
  headToHead: null, events: [{ minute: 12, type: 'GOAL', side: 'home', player: 'A. Striker' } as any], stats: [{ label: 'Shots', home: 14, away: 8 }],
  winProbability: { home: 1, draw: 0, away: 0 } as any, biggestSwing: null, playerOfTheMatch: null, topRated: [],
};

const msg = (over: Record<string, unknown>) => ({ id: 'm', type: 'message', role: 'assistant', model: 'test-model', stop_reason: 'end_turn', stop_details: null, content: [], usage: {}, ...over }) as any;

test('insights: uses AI text, falls back to the template on refusal, errors and no AI', async () => {
  let sent: any = null;
  const ai: MessagesApi = { create: async (b) => { sent = b; return msg({ content: [{ type: 'text', text: 'Home FC edged it 2-1.' }] }); } };
  const svc = new InsightsService({} as any, {} as any, fakeRedis() as any, cfg, ai);
  const r = await svc.write('report', facts, 'en');
  assert.deepEqual([r.source, r.text], ['ai', 'Home FC edged it 2-1.']);
  assert.equal(sent.model, 'test-model');
  assert.equal(sent.fallbacks, 'default');
  assert.match(sent.messages[0].content, /<facts>[\s\S]*Home FC[\s\S]*<\/facts>/);

  const refuse = new InsightsService({} as any, {} as any, fakeRedis() as any, cfg, { create: async () => msg({ stop_reason: 'refusal', stop_details: { category: 'cyber' } }) });
  assert.equal((await refuse.write('report', facts, 'en')).source, 'template');
  const broken = new InsightsService({} as any, {} as any, fakeRedis() as any, cfg, { create: async () => { throw new Error('boom'); } });
  assert.equal((await broken.write('report', facts, 'es')).source, 'template');
  const none = new InsightsService({} as any, {} as any, fakeRedis() as any, cfg, null);
  const t = await none.write('report', facts, 'en');
  assert.equal(t.source, 'template');
  assert.match(t.text, /Home FC/);
});

test('ask: runs tools, returns all results in one turn, collects links, enforces the free quota', async () => {
  const calls: any[] = [];
  const ai: MessagesApi = {
    create: async (b) => {
      calls.push(structuredClone(b.messages));
      if (calls.length === 1) return msg({ stop_reason: 'tool_use', content: [
        { type: 'text', text: 'Looking it up.' },
        { type: 'tool_use', id: 't1', name: 'team', input: { team_id: 'tm1' } },
        { type: 'tool_use', id: 't2', name: 'player', input: { player_id: 'nope' } },
      ] });
      return msg({ content: [{ type: 'text', text: 'Home FC are 3rd.' }] });
    },
  };
  const svc = new AskService(cfg, fakeRedis() as any, ai);
  svc.callTool = async (name, input) => {
    if (name === 'team') return { team: { id: input.team_id, name: 'Home FC' }, position: 3 };
    throw new Error('not found');
  };
  const user = { id: 'u1', proUntil: null } as User;
  const res = await svc.ask(user, 'Where are Home FC?', [], 'en');
  assert.equal(res.answer, 'Home FC are 3rd.');
  assert.deepEqual(res.sources, [{ kind: 'team', id: 'tm1', name: 'Home FC' }]);
  assert.equal(res.remaining, 4);
  const second = calls[1];
  assert.equal(second.length, 3);
  assert.equal(second[1].role, 'assistant');
  assert.equal(second[1].content.length, 3, 'assistant turn is sent back unchanged');
  const results = second[2].content;
  assert.deepEqual(results.map((r: any) => [r.tool_use_id, !!r.is_error]), [['t1', false], ['t2', true]]);

  for (let i = 0; i < 4; i++) await svc.ask(user, 'again', [], 'en');
  await assert.rejects(svc.ask(user, 'one too many', [], 'en'), (e: any) => e.getStatus() === 429 && e.getResponse().upgrade === true);
  const pro = await svc.ask({ id: 'u2', proUntil: new Date(Date.now() + 86_400_000) } as User, 'q', [], 'en');
  assert.equal(pro.remaining, null);
});

test('billing: RevenueCat webhook checks the secret, is idempotent, grants and ends Pro', async () => {
  const users = new Map<string, any>([['u1', { id: 'u1', proUntil: null }]]);
  const db: any = { user: {
    findFirst: async ({ where }: any) => [...users.values()].find((u) => where.id.in.includes(u.id)) ?? null,
    update: async ({ where, data }: any) => Object.assign(users.get(where.id), data),
    updateMany: async () => ({ count: 0 }),
  } };
  const svc = new BillingService(db, fakeRedis() as any, cfg);
  await assert.rejects(svc.webhook('Bearer nope', {}), (e: any) => e.getStatus() === 401);
  const exp = Date.now() + 30 * 86_400_000;
  const ev = { id: 'e1', type: 'INITIAL_PURCHASE', app_user_id: 'u1', entitlement_ids: ['pro'], expiration_at_ms: exp };
  await svc.webhook('Bearer shh', { event: ev });
  assert.equal(users.get('u1').proUntil.getTime(), exp);
  assert.deepEqual(await svc.webhook('Bearer shh', { event: ev }), { ok: true, duplicate: true });
  await svc.webhook('Bearer shh', { event: { id: 'e2', type: 'CANCELLATION', app_user_id: 'u1', entitlement_ids: ['pro'], expiration_at_ms: exp } });
  assert.equal(users.get('u1').proUntil.getTime(), exp, 'cancelling keeps Pro until the period ends');
  await svc.webhook('Bearer shh', { event: { id: 'e3', type: 'EXPIRATION', app_user_id: 'u1', entitlement_ids: ['pro'], expiration_at_ms: Date.now() - 1 } });
  assert.equal(svc.entitlements(users.get('u1')).plan, 'free');
  assert.deepEqual(await svc.webhook('Bearer shh', { event: { id: 'e4', type: 'INITIAL_PURCHASE', app_user_id: 'u1', entitlement_ids: ['other'] } }), { ok: true, ignored: 'other entitlement' });
  await assert.rejects(new BillingService(db, fakeRedis() as any, { ...cfg, billing: { revenueCatWebhookSecret: null, entitlement: 'pro' } }).webhook('Bearer shh', {}), (e: any) => e.getStatus() === 403);
});

test('live activities: urgent goal updates, throttled clock ticks, end on full time, Android card', async () => {
  const fixture: any = { id: 'f1', status: 'LIVE_1H', minute: 10, addedMinute: null, kickoff: new Date(), homeScore: 0, awayScore: 0, homeTeamId: 'h', awayTeamId: 'a', homeTeam: { name: 'Home FC', code: 'HOM' }, awayTeam: { name: 'Away United', code: 'AWY' }, competition: { name: 'Test League' } };
  const tokens = [{ token: 'tok1', fixtureId: 'f1', kind: 'update', endedAt: null as Date | null }];
  const db: any = {
    fixture: { findUnique: async () => fixture },
    liveActivityToken: {
      findMany: async ({ where }: any) => tokens.filter((t) => t.kind === where.kind && t.fixtureId === where.fixtureId && !t.endedAt),
      update: async ({ where, data }: any) => Object.assign(tokens.find((t) => t.token === where.token)!, data),
    },
    follow: { findMany: async () => [] },
    device: { findMany: async () => [{ id: 'd1', provider: 'fcm', token: 'android-1', platform: 'android' }] },
  };
  const sent: any[] = []; const cards: any[] = [];
  const push: any = { liveActivity: async (token: string, aps: any, urgent: boolean) => { sent.push({ token, aps, urgent }); return 'ok'; }, sendToDevices: async (_d: any, m: any) => { cards.push(m); return 1; } };
  const redis = fakeRedis();
  const svc = new LiveActivityService(db, push, redis as any, redis as any, cfg);
  await svc.pin({ id: 'u1' } as User, 'f1', true);

  await svc.onLive({ kind: 'patch', patch: { id: 'f1', competitionId: 'c', minute: 11 }, homeTeamId: 'h', awayTeamId: 'a' });
  await svc.onLive({ kind: 'patch', patch: { id: 'f1', competitionId: 'c', minute: 12 }, homeTeamId: 'h', awayTeamId: 'a' });
  assert.equal(sent.length, 1, 'second clock tick within 30s is skipped');
  assert.equal(sent[0].urgent, false);
  assert.equal(sent[0].aps['content-state'].minute, "10'");

  fixture.homeScore = 1; fixture.minute = 23;
  await svc.onLive({ kind: 'goal', fixtureId: 'f1', competitionId: 'c', teamId: 'h', homeTeamId: 'h', awayTeamId: 'a', score: { home: 1, away: 0 }, event: { minute: 23, playerName: 'A. Striker' } as any });
  const goal = sent[1];
  assert.equal(goal.urgent, true);
  assert.deepEqual([goal.aps.event, goal.aps['content-state'].home, goal.aps['content-state'].lastEvent], ['update', 1, "⚽ A. Striker 23'"]);
  assert.ok(goal.aps.alert);
  assert.equal(cards.at(-1).collapseKey, 'live-f1');
  assert.equal(cards.at(-1).quiet, true);
  assert.match(cards.at(-1).title, /Home FC 1–0 Away United/);

  fixture.status = 'FINISHED';
  await svc.onLive({ kind: 'patch', patch: { id: 'f1', competitionId: 'c', status: 'FINISHED' }, homeTeamId: 'h', awayTeamId: 'a' });
  assert.equal(sent[2].aps.event, 'end');
  assert.equal(sent[2].aps['content-state'].minute, 'FT');
  assert.equal(sent[2].aps['content-state'].lastEvent, "⚽ A. Striker 23'", 'last event is remembered');
  assert.ok(tokens[0].endedAt, 'token retired after the end');
  assert.deepEqual(await redis.smembers('livecard:f1'), []);
});
