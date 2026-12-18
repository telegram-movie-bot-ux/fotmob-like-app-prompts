import { BadRequestException, Inject, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import type { User } from '@prisma/client';
import type Redis from 'ioredis';
import { LIVE_CHANNEL, matchClock, type LiveMessage, type MatchStatus } from '@pitchside/core';
import { CONFIG, type AppConfig } from '../config';
import { PrismaService } from '../common/prisma.service';
import { REDIS, REDIS_SUB } from '../common/redis';
import { PushService } from '../notify/push.service';

/** Must match PitchsideMatchAttributes.ContentState in the iOS widget target. */
export interface MatchContentState { home: number; away: number; minute: string; status: MatchStatus; lastEvent: string | null }
const FINISHED: MatchStatus[] = ['FINISHED', 'FINISHED_AET', 'FINISHED_PEN', 'ABANDONED', 'CANCELLED', 'POSTPONED'];
const UPDATE_EVERY_MS = 30_000;
const TOKEN_RE = /^[0-9a-fA-F]{32,200}$/;

/**
 * Keeps iOS Live Activities and the Android live-score card up to date.
 * - iOS: the app registers a push-to-start token per device and an update token per running activity.
 *   Updates are sent on score changes (urgent) and at most every 30s for the clock.
 * - Android: users who pinned a match get a quiet notification tagged with the match id, so each
 *   update replaces the last one instead of stacking.
 */
@Injectable()
export class LiveActivityService implements OnModuleInit {
  private readonly log = new Logger('LiveActivity');
  private queue: Promise<void> = Promise.resolve();

  constructor(
    private readonly db: PrismaService,
    private readonly push: PushService,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(REDIS_SUB) private readonly sub: Redis,
    @Inject(CONFIG) private readonly cfg: AppConfig,
  ) {}

  async onModuleInit() {
    if (!this.cfg.ingestEnabled) return;
    await this.sub.subscribe(LIVE_CHANNEL);
    this.sub.on('message', (ch, raw) => {
      if (ch !== LIVE_CHANNEL) return;
      this.queue = this.queue.then(() => this.onLive(JSON.parse(raw))).catch((e) => this.log.warn(`update failed: ${(e as Error).message}`));
    });
  }

  /* ---------- token registration (called by the app) ---------- */

  async register(user: User, body: { token?: unknown; kind?: unknown; fixtureId?: unknown }) {
    const token = typeof body?.token === 'string' ? body.token : '';
    const kind = body?.kind === 'start' ? 'start' : body?.kind === 'update' ? 'update' : null;
    const fixtureId = typeof body?.fixtureId === 'string' ? body.fixtureId : null;
    if (!TOKEN_RE.test(token) || !kind || (kind === 'update' && !fixtureId)) throw new BadRequestException('token, kind (start|update) and fixtureId for updates are required');
    if (fixtureId && !(await this.db.fixture.findUnique({ where: { id: fixtureId }, select: { id: true } }))) throw new BadRequestException('unknown fixture');
    if (kind === 'start') await this.db.liveActivityToken.updateMany({ where: { userId: user.id, kind: 'start', NOT: { token } }, data: { endedAt: new Date() } });
    await this.db.liveActivityToken.upsert({
      where: { token },
      create: { token, userId: user.id, kind, fixtureId: kind === 'update' ? fixtureId : null },
      update: { userId: user.id, kind, fixtureId: kind === 'update' ? fixtureId : null, endedAt: null },
    });
    return { ok: true };
  }

  async end(user: User, token: string) {
    await this.db.liveActivityToken.updateMany({ where: { token, userId: user.id }, data: { endedAt: new Date() } });
    return { ok: true };
  }

  /** Android: pin or unpin the live-score card for a match. */
  async pin(user: User, fixtureId: string, on: boolean) {
    const key = `livecard:${fixtureId}`;
    if (on) { await this.redis.sadd(key, user.id); await this.redis.expire(key, 6 * 3600); }
    else await this.redis.srem(key, user.id);
    return { pinned: on };
  }

  /* ---------- updates ---------- */

  private async state(fixtureId: string, lastEvent: string | null = null) {
    const f = await this.db.fixture.findUnique({ where: { id: fixtureId }, include: { homeTeam: true, awayTeam: true, competition: true } });
    if (!f) return null;
    const status = f.status as MatchStatus;
    const s: MatchContentState = {
      home: f.homeScore ?? 0, away: f.awayScore ?? 0, status,
      minute: matchClock({ status, minute: f.minute, addedMinute: f.addedMinute, kickoff: f.kickoff.toISOString() }, 'en-GB', 'UTC'),
      lastEvent,
    };
    return { f, s };
  }

  async onLive(m: LiveMessage) {
    const fixtureId = m.kind === 'patch' ? m.patch.id : m.fixtureId;
    let lastEvent: string | null = null;
    if (m.kind === 'goal' && m.event) lastEvent = `⚽ ${m.event.playerName ?? ''} ${m.event.minute}'`.trim();
    if (m.kind === 'events') {
      const red = m.added.find((e) => e.type === 'RED_CARD' || e.type === 'SECOND_YELLOW');
      if (!red) return;
      lastEvent = `🟥 ${red.playerName ?? ''} ${red.minute}'`.trim();
    }
    const urgent = m.kind !== 'patch' || !!m.patch.status || !!m.patch.score;
    // Clock-only patches are throttled; goals, cards and status changes always go out.
    if (!urgent && !(await this.redis.set(`la:tick:${fixtureId}`, '1', 'PX', UPDATE_EVERY_MS, 'NX'))) return;
    const st = await this.state(fixtureId, lastEvent);
    if (!st) return;
    if (lastEvent) await this.redis.set(`la:last:${fixtureId}`, lastEvent, 'EX', 6 * 3600);
    else st.s.lastEvent = await this.redis.get(`la:last:${fixtureId}`);

    const ended = FINISHED.includes(st.s.status);
    if (m.kind === 'patch' && m.patch.status === 'LIVE_1H') await this.pushToStart(st.f, st.s);
    await this.updateActivities(fixtureId, st.s, urgent, ended);
    await this.updateAndroidCards(st.f, st.s, ended);
  }

  private async updateActivities(fixtureId: string, s: MatchContentState, urgent: boolean, ended: boolean) {
    const tokens = await this.db.liveActivityToken.findMany({ where: { fixtureId, kind: 'update', endedAt: null }, take: 10_000 });
    if (!tokens.length) return;
    const now = Math.floor(Date.now() / 1000);
    const aps = ended
      ? { timestamp: now, event: 'end', 'content-state': s, 'dismissal-date': now + 30 * 60 }
      : { timestamp: now, event: 'update', 'content-state': s, 'stale-date': now + 5 * 60, ...(urgent && s.lastEvent ? { alert: { title: s.lastEvent, body: `${s.home}-${s.away}` } } : {}) };
    for (const t of tokens) {
      const r = await this.push.liveActivity(t.token, aps, urgent);
      if (r === 'dead-token' || ended) await this.db.liveActivityToken.update({ where: { token: t.token }, data: { endedAt: new Date() } });
    }
  }

  /** At kick-off, starts an activity on the iPhones of users who follow either team. */
  private async pushToStart(f: { id: string; homeTeamId: string; awayTeamId: string; homeTeam: { name: string; code: string | null }; awayTeam: { name: string; code: string | null }; competition: { name: string } }, s: MatchContentState) {
    if (!(await this.redis.set(`la:started:${f.id}`, '1', 'EX', 12 * 3600, 'NX'))) return;
    const followers = await this.db.follow.findMany({ where: { kind: 'team', entityId: { in: [f.homeTeamId, f.awayTeamId] } }, select: { userId: true }, take: 50_000 });
    if (!followers.length) return;
    const tokens = await this.db.liveActivityToken.findMany({ where: { kind: 'start', endedAt: null, userId: { in: [...new Set(followers.map((x) => x.userId))] } } });
    const now = Math.floor(Date.now() / 1000);
    for (const t of tokens) {
      await this.push.liveActivity(t.token, {
        timestamp: now, event: 'start', 'content-state': s, 'stale-date': now + 5 * 60,
        'attributes-type': 'PitchsideMatchAttributes',
        attributes: { fixtureId: f.id, homeName: f.homeTeam.name, awayName: f.awayTeam.name, homeCode: f.homeTeam.code ?? f.homeTeam.name.slice(0, 3).toUpperCase(), awayCode: f.awayTeam.code ?? f.awayTeam.name.slice(0, 3).toUpperCase(), competition: f.competition.name },
        alert: { title: `${f.homeTeam.name} v ${f.awayTeam.name}`, body: 'Kick-off' },
      }, true);
    }
  }

  private async updateAndroidCards(f: { id: string; homeTeam: { name: string }; awayTeam: { name: string } }, s: MatchContentState, ended: boolean) {
    const users = await this.redis.smembers(`livecard:${f.id}`);
    if (!users.length) return;
    const devices = await this.db.device.findMany({ where: { userId: { in: users }, platform: 'android', disabledAt: null } });
    await this.push.sendToDevices(devices, {
      title: `${f.homeTeam.name} ${s.home}–${s.away} ${f.awayTeam.name}`,
      body: [s.minute, s.lastEvent].filter(Boolean).join(' · '),
      data: { fixtureId: f.id, kind: 'live-card', ended: String(ended) },
      collapseKey: `live-${f.id}`, channelId: 'live-score', quiet: true, ttlSeconds: 120,
    });
    if (ended) await this.redis.del(`livecard:${f.id}`);
  }
}
