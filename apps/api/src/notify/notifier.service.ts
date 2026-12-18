import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import type Redis from 'ioredis';
import { Prisma } from '@prisma/client';
import {
  ALERT_CHANNEL, decide, LIVE_CHANNEL, normalizePrefs, renderAlert,
  type AlertCandidate, type AlertContext, type AlertSignal, type AlertType, type FollowKind, type LiveMessage, type MatchEvent, type UserFollow,
} from '@pitchside/core';
import { PrismaService } from '../common/prisma.service';
import { REDIS, REDIS_SUB } from '../common/redis';
import { CONFIG, type AppConfig } from '../config';
import { PushService } from './push.service';

type Ctx = AlertContext & { data: Record<string, string>; collapseKey?: string; threadId?: string };

const SCORE_TYPES = new Set<AlertType>(['goal', 'halfTime', 'fullTime']);

/**
 * Turns match changes, upcoming kick-offs, lineups, transfers and news into
 * notifications for the users who follow them, honouring each user's settings.
 */
@Injectable()
export class NotifierService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('Notifier');
  private timer: NodeJS.Timeout | null = null;
  private queue: Promise<void> = Promise.resolve();

  constructor(
    private readonly db: PrismaService,
    private readonly push: PushService,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(REDIS_SUB) private readonly sub: Redis,
    @Inject(CONFIG) private readonly cfg: AppConfig,
  ) {}

  async onModuleInit() {
    await this.sub.subscribe(LIVE_CHANNEL, ALERT_CHANNEL);
    this.sub.on('message', (ch, raw) => {
      if (ch !== LIVE_CHANNEL && ch !== ALERT_CHANNEL) return;
      // One at a time, in order, so a goal never overtakes its kick-off.
      this.queue = this.queue.then(() => (ch === LIVE_CHANNEL ? this.onLive(JSON.parse(raw)) : this.onSignal(JSON.parse(raw)))).catch((e) => this.log.warn(`alert failed: ${(e as Error).message}`));
    });
    // Time-based alerts are found by scanning; only the ingest instance needs to.
    if (this.cfg.ingestEnabled) this.timer = setInterval(() => { void this.scan().catch((e) => this.log.warn(`scan failed: ${(e as Error).message}`)); }, 60_000);
  }

  onModuleDestroy() { if (this.timer) clearInterval(this.timer); }

  /* ---------- Live match changes ---------- */

  async onLive(m: LiveMessage) {
    if (m.kind === 'patch') {
      const s = m.patch.status;
      if (!s) return;
      // A first-ever snapshot of a match already under way isn't a kick-off.
      if (s === 'LIVE_1H' && (m.patch.minute == null || m.patch.minute <= 5)) await this.fixtureAlert('kickoff', m.patch.id, `kickoff:${m.patch.id}`);
      else if (s === 'HALF_TIME') await this.fixtureAlert('halfTime', m.patch.id, `ht:${m.patch.id}`);
      else if (s === 'FINISHED' || s === 'FINISHED_AET' || s === 'FINISHED_PEN') await this.fixtureAlert('fullTime', m.patch.id, `ft:${m.patch.id}`);
    } else if (m.kind === 'goal') {
      const e = m.event;
      await this.fixtureAlert('goal', m.fixtureId, `goal:${m.fixtureId}:${e?.id ?? `${m.score.home}-${m.score.away}`}`, e, { teamId: m.teamId });
    } else if (m.kind === 'events') {
      for (const e of m.added) {
        if (e.type === 'RED_CARD' || e.type === 'SECOND_YELLOW') await this.fixtureAlert('redCard', m.fixtureId, `red:${e.id}`, e);
        else if (e.type === 'VAR') await this.fixtureAlert('var', m.fixtureId, `var:${e.id}`, e);
        else if (e.type === 'PENALTY_MISSED') await this.fixtureAlert('penaltyMissed', m.fixtureId, `penmiss:${e.id}`, e);
        else if (e.type === 'SUBSTITUTION' && e.relatedPlayerId) await this.fixtureAlert('playerSubOn', m.fixtureId, `subon:${e.id}`, e, { players: [e.relatedPlayerId], player: e.relatedPlayerName });
        else if ((e.type === 'GOAL' || e.type === 'PENALTY_GOAL') && e.playerId) {
          await this.fixtureAlert('playerGoal', m.fixtureId, `pgoal:${e.id}`, e, { players: [e.playerId] });
          if (e.relatedPlayerId) await this.fixtureAlert('playerAssist', m.fixtureId, `passist:${e.id}`, e, { players: [e.relatedPlayerId], player: e.relatedPlayerName });
        }
      }
    }
  }

  private async fixtureAlert(type: AlertType, fixtureId: string, dedupeKey: string, e: MatchEvent | null = null, extra: { teamId?: string; players?: string[]; player?: string | null } = {}) {
    const f = await this.db.fixture.findUnique({ where: { id: fixtureId }, include: { homeTeam: true, awayTeam: true } });
    if (!f) return;
    const teamName = (id?: string | null) => (id === f.homeTeamId ? f.homeTeam.name : id === f.awayTeamId ? f.awayTeam.name : null);
    const ctx: Ctx = {
      home: f.homeTeam.name, away: f.awayTeam.name, score: { home: f.homeScore, away: f.awayScore },
      minute: e?.minute ?? f.minute, player: extra.player ?? e?.playerName ?? null, assist: e?.relatedPlayerName ?? null,
      team: teamName(e?.teamId ?? extra.teamId), detail: e?.detail ?? null,
      data: { type, fixtureId, url: `/match/${fixtureId}` },
      collapseKey: SCORE_TYPES.has(type) ? `score-${fixtureId}` : undefined, threadId: fixtureId,
    };
    await this.deliver({
      type, fixtureId, competitionId: f.competitionId, teamIds: [f.homeTeamId, f.awayTeamId],
      playerIds: extra.players ?? (e?.playerId ? [e.playerId] : []), dedupeKey, at: new Date(),
    }, ctx);
  }

  /* ---------- Scheduled checks ---------- */

  async scan(now = new Date()) {
    // Reminders: 30 minutes before kick-off (window tolerates a missed minute).
    const soon = await this.db.fixture.findMany({
      where: { status: { in: ['SCHEDULED', 'TBD'] }, kickoff: { gt: new Date(now.getTime() + 25 * 60_000), lte: new Date(now.getTime() + 32 * 60_000) } },
      select: { id: true },
    });
    for (const f of soon) await this.fixtureAlert('reminder', f.id, `reminder:${f.id}`);

    // Lineups: first time both are stored for a match that hasn't started and kicks off within 90 minutes.
    const withLineups = await this.db.lineup.groupBy({
      by: ['fixtureId'], _count: true,
      where: { fixture: { kickoff: { gte: new Date(now.getTime() - 30 * 60_000), lte: new Date(now.getTime() + 90 * 60_000) }, status: { in: ['SCHEDULED', 'TBD'] } } },
    });
    for (const l of withLineups) {
      if (l._count < 2) continue;
      if (await this.redis.set(`alert:lineups:${l.fixtureId}`, '1', 'EX', 86_400, 'NX')) await this.fixtureAlert('lineups', l.fixtureId, `lineups:${l.fixtureId}`);
    }

    // Transfers: newly stored, and dated within the last week (not old history from a first sync).
    const moves = await this.db.transfer.findMany({
      where: { createdAt: { gte: new Date(now.getTime() - 15 * 60_000) }, date: { gte: new Date(now.getTime() - 7 * 86_400_000) } },
      take: 200,
    });
    for (const t of moves) {
      if (!(await this.redis.set(`alert:transfer:${t.id}`, '1', 'EX', 7 * 86_400, 'NX'))) continue;
      const [player, from, to] = await Promise.all([
        this.db.player.findUnique({ where: { id: t.playerId }, select: { name: true } }),
        t.fromTeamId ? this.db.team.findUnique({ where: { id: t.fromTeamId }, select: { name: true } }) : null,
        t.toTeamId ? this.db.team.findUnique({ where: { id: t.toTeamId }, select: { name: true } }) : null,
      ]);
      await this.deliver(
        { type: 'transfer', fixtureId: null, competitionId: null, teamIds: [t.fromTeamId, t.toTeamId].filter((x): x is string => !!x), playerIds: [t.playerId], dedupeKey: `transfer:${t.id}`, at: now },
        { home: '', away: '', player: player?.name ?? '?', from: from?.name ?? null, to: to?.name ?? null, detail: t.type, data: { type: 'transfer', playerId: t.playerId, url: `/player/${t.playerId}` } },
      );
    }
  }

  /* ---------- News ---------- */

  async onSignal(s: AlertSignal) {
    if (s.kind !== 'news') return;
    const a = await this.db.newsArticle.findUnique({ where: { id: s.articleId }, include: { tags: true } });
    if (!a || Date.now() - a.publishedAt.getTime() > 6 * 3_600_000) return;
    const ids = (k: string) => a.tags.filter((t) => t.kind === k).map((t) => t.entityId);
    await this.deliver(
      { type: 'news', fixtureId: null, competitionId: null, teamIds: ids('team'), playerIds: ids('player'), dedupeKey: `news:${a.id}`, at: new Date() },
      { home: '', away: '', headline: a.title, detail: a.source, data: { type: 'news', articleId: a.id, url: a.url } },
    );
  }

  /* ---------- Delivery ---------- */

  /** Finds followers, applies each user's settings, records the notification once, and pushes it. */
  async deliver(c: AlertCandidate, ctx: Ctx): Promise<number> {
    const keys: { kind: FollowKind; entityId: string }[] = [
      ...(c.fixtureId ? [{ kind: 'fixture' as const, entityId: c.fixtureId }] : []),
      ...(c.competitionId ? [{ kind: 'competition' as const, entityId: c.competitionId }] : []),
      ...c.teamIds.map((id) => ({ kind: 'team' as const, entityId: id })),
      ...c.playerIds.map((id) => ({ kind: 'player' as const, entityId: id })),
    ];
    if (!keys.length) return 0;
    const rows = await this.db.follow.findMany({ where: { OR: keys }, include: { user: { select: { id: true, prefs: true, lang: true, timeZone: true } } } });
    const byUser = new Map<string, { user: (typeof rows)[number]['user']; follows: UserFollow[] }>();
    for (const r of rows) {
      const u = byUser.get(r.userId) ?? { user: r.user, follows: [] };
      u.follows.push({ kind: r.kind as FollowKind, entityId: r.entityId, alerts: (r.alerts as UserFollow['alerts']) ?? null });
      byUser.set(r.userId, u);
    }
    let sent = 0;
    for (const { user, follows } of byUser.values()) {
      const prefs = normalizePrefs(user.prefs);
      const d = decide(c, follows, prefs, user.timeZone);
      if (!d.send) continue;
      const { title, body } = renderAlert(c.type, ctx, user.lang, prefs.hideScores);
      // The unique (user, dedupeKey) row is the lock: whoever inserts it sends it.
      let id: string;
      try {
        id = (await this.db.notification.create({ data: { userId: user.id, type: c.type, title, body, data: ctx.data, dedupeKey: c.dedupeKey } })).id;
      } catch (e) {
        if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') continue;
        throw e;
      }
      const devices = await this.db.device.findMany({ where: { userId: user.id, disabledAt: null }, select: { id: true, provider: true, token: true } });
      const n = devices.length ? await this.push.sendToDevices(devices, {
        title, body, data: { ...ctx.data, notificationId: id }, collapseKey: ctx.collapseKey, threadId: ctx.threadId, ttlSeconds: c.type === 'transfer' || c.type === 'news' ? 86_400 : 1800,
      }) : 0;
      if (n) await this.db.notification.update({ where: { id }, data: { delivered: n } });
      sent++;
    }
    if (sent) this.log.log(`${c.type} → ${sent} user(s) [${c.dedupeKey}]`);
    return sent;
  }
}
