import { BadRequestException, ForbiddenException, HttpException, HttpStatus, Inject, Injectable, Logger, NotFoundException, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Prisma, type User } from '@prisma/client';
import type Redis from 'ioredis';
import {
  CHAT_CHANNEL, entitlementsFor, inviteCode, moderate, predictionOpen, rankLeaderboard, scorePrediction, validPick,
  type ChatMessageView, type ChatSignal, type Lineup, type LeaderboardRow,
} from '@pitchside/core';
import { CONFIG, type AppConfig } from '../config';
import { PrismaService } from '../common/prisma.service';
import { REDIS } from '../common/redis';

const FINISHED = ['FINISHED', 'FINISHED_AET', 'FINISHED_PEN'];
const CHAT_OPEN_BEFORE_MS = 24 * 3600_000;
const CHAT_OPEN_AFTER_MS = 24 * 3600_000;
const REPORTS_TO_HIDE = 3;
const HIDDEN_TO_MUTE = 3;
const MUTE_MS = 24 * 3600_000;
const RATING_WINDOW_MS = 72 * 3600_000;

export const displayName = (u: Pick<User, 'id' | 'displayName'>) => u.displayName?.trim() || `Fan ${u.id.slice(-4).toUpperCase()}`;

@Injectable()
export class SocialService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('Social');
  private timer?: NodeJS.Timeout;

  constructor(private readonly db: PrismaService, @Inject(REDIS) private readonly redis: Redis, @Inject(CONFIG) private readonly cfg: AppConfig) {}

  onModuleInit() {
    if (this.cfg.ingestEnabled) this.timer = setInterval(() => { void this.settlePredictions().catch((e) => this.log.warn(`settle failed: ${(e as Error).message}`)); }, 60_000);
  }
  onModuleDestroy() { if (this.timer) clearInterval(this.timer); }

  private async fixture(id: string) {
    const f = await this.db.fixture.findUnique({ where: { id }, include: { homeTeam: true, awayTeam: true } });
    if (!f) throw new NotFoundException();
    return f;
  }

  /* ---------- Chat ---------- */

  private view(m: { id: string; fixtureId: string; userId: string; text: string; createdAt: Date; user: Pick<User, 'id' | 'displayName' | 'proUntil'> }): ChatMessageView {
    return { id: m.id, fixtureId: m.fixtureId, userId: m.userId, name: displayName(m.user), text: m.text, createdAt: m.createdAt.toISOString(), pro: entitlementsFor(m.user.proUntil).plan === 'pro' };
  }

  async chat(fixtureId: string, before?: string) {
    const f = await this.fixture(fixtureId);
    const rows = await this.db.chatMessage.findMany({
      where: { fixtureId, hidden: false, ...(before ? { createdAt: { lt: new Date(before) } } : {}) },
      orderBy: { createdAt: 'desc' }, take: 50, include: { user: { select: { id: true, displayName: true, proUntil: true } } },
    });
    const now = Date.now(), k = f.kickoff.getTime();
    return { open: now > k - CHAT_OPEN_BEFORE_MS && now < k + CHAT_OPEN_AFTER_MS, messages: rows.reverse().map((m) => this.view(m)) };
  }

  async post(user: User, fixtureId: string, raw: unknown) {
    if (!user.email && !user.appleSub && !user.googleSub) throw new ForbiddenException('Create an account to join the chat.');
    if (user.chatMutedUntil && user.chatMutedUntil > new Date()) throw new ForbiddenException(`You can chat again after ${user.chatMutedUntil.toISOString()}.`);
    const f = await this.fixture(fixtureId);
    const now = Date.now(), k = f.kickoff.getTime();
    if (now < k - CHAT_OPEN_BEFORE_MS || now > k + CHAT_OPEN_AFTER_MS) throw new BadRequestException('The chat for this match is closed.');
    // At most one message every 3 seconds and 20 a minute.
    const burst = await this.redis.set(`chat:rl:${user.id}`, '1', 'PX', 3000, 'NX');
    const minuteKey = `chat:rlm:${user.id}:${Math.floor(now / 60_000)}`;
    const perMin = await this.redis.incr(minuteKey); if (perMin === 1) await this.redis.expire(minuteKey, 70);
    if (!burst || perMin > 20) throw new HttpException('Slow down a little.', HttpStatus.TOO_MANY_REQUESTS);
    const m = moderate(typeof raw === 'string' ? raw : '');
    if (!m.ok) {
      const why = { empty: 'Write something first.', too_long: 'Keep it under 280 characters.', abuse: 'That message breaks the chat rules.', spam: 'Links are not allowed in the chat.' }[m.reason];
      throw new BadRequestException({ statusCode: 400, message: why, reason: m.reason });
    }
    const row = await this.db.chatMessage.create({ data: { fixtureId, userId: user.id, text: m.text }, include: { user: { select: { id: true, displayName: true, proUntil: true } } } });
    const message = this.view(row);
    await this.redis.publish(CHAT_CHANNEL, JSON.stringify({ kind: 'message', message } satisfies ChatSignal));
    return message;
  }

  /** Three reports hide a message; three hidden messages in a day mute the author for 24 hours. */
  async report(user: User, messageId: string) {
    const msg = await this.db.chatMessage.findUnique({ where: { id: messageId } });
    if (!msg) throw new NotFoundException();
    if (msg.userId === user.id) return { ok: true };
    try { await this.db.chatReport.create({ data: { messageId, userId: user.id } }); }
    catch (e) { if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') return { ok: true }; throw e; }
    const updated = await this.db.chatMessage.update({ where: { id: messageId }, data: { reports: { increment: 1 } } });
    if (!updated.hidden && updated.reports >= REPORTS_TO_HIDE) {
      await this.db.chatMessage.update({ where: { id: messageId }, data: { hidden: true } });
      await this.redis.publish(CHAT_CHANNEL, JSON.stringify({ kind: 'hidden', fixtureId: msg.fixtureId, messageId } satisfies ChatSignal));
      const recentHidden = await this.db.chatMessage.count({ where: { userId: msg.userId, hidden: true, createdAt: { gt: new Date(Date.now() - MUTE_MS) } } });
      if (recentHidden >= HIDDEN_TO_MUTE) await this.db.user.update({ where: { id: msg.userId }, data: { chatMutedUntil: new Date(Date.now() + MUTE_MS) } });
    }
    return { ok: true };
  }

  /* ---------- Fan vs algorithm ratings ---------- */

  /** Fans can rate until 3 days after the match (kick-off + 3 h covers the match itself). */
  private ratingsOpen(kickoff: Date) { return Date.now() - kickoff.getTime() < RATING_WINDOW_MS + 3 * 3600_000; }

  async ratings(fixtureId: string, userId?: string) {
    const f = await this.db.fixture.findUnique({ where: { id: fixtureId }, include: { lineups: true } });
    if (!f) throw new NotFoundException();
    const [agg, mine] = await Promise.all([
      this.db.fanRating.groupBy({ by: ['playerId'], where: { fixtureId }, _avg: { rating: true }, _count: { _all: true } }),
      userId ? this.db.fanRating.findMany({ where: { fixtureId, userId } }) : Promise.resolve([]),
    ]);
    const finished = FINISHED.includes(f.status);
    const players = f.lineups.flatMap((l) => (l.players as unknown as Lineup['players']).filter((p) => p.isStarter || p.rating != null).map((p) => {
      const a = agg.find((x) => x.playerId === p.playerId);
      return {
        playerId: p.playerId, name: p.name, teamId: l.teamId, position: p.position,
        algorithm: p.rating, fans: a?._avg.rating != null ? Math.round(a._avg.rating * 10) / 10 : null, votes: a?._count._all ?? 0,
        mine: mine.find((m) => m.playerId === p.playerId)?.rating ?? null,
      };
    }));
    return { open: finished && this.ratingsOpen(f.kickoff), finished, players };
  }

  async rate(user: User, fixtureId: string, body: { ratings?: unknown }) {
    const f = await this.db.fixture.findUnique({ where: { id: fixtureId }, include: { lineups: true } });
    if (!f) throw new NotFoundException();
    if (!FINISHED.includes(f.status)) throw new BadRequestException('Rate players after full time.');
    if (!this.ratingsOpen(f.kickoff)) throw new BadRequestException('Ratings for this match are closed.');
    const valid = new Set(f.lineups.flatMap((l) => (l.players as unknown as Lineup['players']).map((p) => p.playerId)));
    const input = (body?.ratings && typeof body.ratings === 'object' ? body.ratings : {}) as Record<string, unknown>;
    const entries = Object.entries(input).filter(([pid, r]) => valid.has(pid) && typeof r === 'number' && r >= 1 && r <= 10).slice(0, 40) as [string, number][];
    if (!entries.length) throw new BadRequestException('No valid ratings (1-10 for players in this match).');
    await this.db.$transaction(entries.map(([playerId, r]) => this.db.fanRating.upsert({
      where: { userId_fixtureId_playerId: { userId: user.id, fixtureId, playerId } },
      create: { userId: user.id, fixtureId, playerId, rating: Math.round(r * 2) / 2 },
      update: { rating: Math.round(r * 2) / 2 },
    })));
    return this.ratings(fixtureId, user.id);
  }

  /* ---------- Predictions ---------- */

  async predict(user: User, fixtureId: string, body: unknown) {
    if (!validPick(body)) throw new BadRequestException('Send whole-number goals for both teams (0-20).');
    const f = await this.fixture(fixtureId);
    if (!predictionOpen({ kickoff: f.kickoff.toISOString(), status: f.status as never })) throw new BadRequestException('Predictions close at kick-off.');
    return this.db.prediction.upsert({
      where: { userId_fixtureId: { userId: user.id, fixtureId } },
      create: { userId: user.id, fixtureId, home: body.home, away: body.away },
      update: { home: body.home, away: body.away },
    });
  }

  async prediction(fixtureId: string, userId?: string) {
    const [mine, crowd] = await Promise.all([
      userId ? this.db.prediction.findUnique({ where: { userId_fixtureId: { userId, fixtureId } } }) : Promise.resolve(null),
      this.db.prediction.findMany({ where: { fixtureId }, select: { home: true, away: true } }),
    ]);
    const n = crowd.length;
    const share = (fn: (p: { home: number; away: number }) => boolean) => (n ? crowd.filter(fn).length / n : 0);
    return { mine, crowd: { count: n, home: share((p) => p.home > p.away), draw: share((p) => p.home === p.away), away: share((p) => p.home < p.away) } };
  }

  /** Upcoming matches to predict: followed teams first, then the next 48 hours. */
  async upcomingToPredict(user: User) {
    const follows = await this.db.follow.findMany({ where: { userId: user.id, kind: { in: ['team', 'competition'] } } });
    const teamIds = follows.filter((f) => f.kind === 'team').map((f) => f.entityId);
    const compIds = follows.filter((f) => f.kind === 'competition').map((f) => f.entityId);
    const now = new Date();
    const fixtures = await this.db.fixture.findMany({
      where: { status: { in: ['SCHEDULED', 'TBD'] }, kickoff: { gt: now, lt: new Date(now.getTime() + 7 * 86_400_000) },
        ...(teamIds.length || compIds.length ? { OR: [{ homeTeamId: { in: teamIds } }, { awayTeamId: { in: teamIds } }, { competitionId: { in: compIds } }] } : {}) },
      orderBy: { kickoff: 'asc' }, take: 30, include: { homeTeam: true, awayTeam: true, competition: true },
    });
    const mine = await this.db.prediction.findMany({ where: { userId: user.id, fixtureId: { in: fixtures.map((f) => f.id) } } });
    return fixtures.map((f) => ({ fixture: { id: f.id, kickoff: f.kickoff.toISOString(), competition: f.competition.name, home: { id: f.homeTeam.id, name: f.homeTeam.name, logoUrl: f.homeTeam.logoUrl }, away: { id: f.awayTeam.id, name: f.awayTeam.name, logoUrl: f.awayTeam.logoUrl } }, mine: mine.find((p) => p.fixtureId === f.id) ?? null }));
  }

  /** Scores predictions for matches that have finished. Runs every minute on the ingest instance. */
  async settlePredictions() {
    const open = await this.db.prediction.findMany({ where: { points: null }, select: { fixtureId: true }, distinct: ['fixtureId'], take: 200 });
    if (!open.length) return 0;
    const done = await this.db.fixture.findMany({ where: { id: { in: open.map((o) => o.fixtureId) }, status: { in: FINISHED } } });
    let n = 0;
    for (const f of done) {
      if (f.homeScore == null || f.awayScore == null) continue;
      const preds = await this.db.prediction.findMany({ where: { fixtureId: f.id, points: null } });
      await this.db.$transaction(preds.map((p) => {
        const s = scorePrediction(p, { home: f.homeScore!, away: f.awayScore! });
        return this.db.prediction.update({ where: { userId_fixtureId: { userId: p.userId, fixtureId: p.fixtureId } }, data: { points: s.points, exact: s.exact, outcome: s.outcome } });
      }));
      n += preds.length;
    }
    return n;
  }

  /* ---------- Prediction leagues ---------- */

  async createLeague(user: User, name: unknown) {
    const n = typeof name === 'string' ? name.trim().slice(0, 40) : '';
    if (n.length < 2) throw new BadRequestException('Give the league a name.');
    if (!moderate(n).ok) throw new BadRequestException('Choose a different name.');
    for (let i = 0; i < 5; i++) {
      try {
        const league = await this.db.predictionLeague.create({ data: { name: n, code: inviteCode(), ownerId: user.id, members: { create: { userId: user.id } } } });
        return league;
      } catch (e) { if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002')) throw e; }
    }
    throw new HttpException('Try again', HttpStatus.CONFLICT);
  }

  async joinLeague(user: User, code: unknown) {
    const c = typeof code === 'string' ? code.trim().toUpperCase() : '';
    const league = await this.db.predictionLeague.findUnique({ where: { code: c } });
    if (!league) throw new NotFoundException('No league with that code.');
    await this.db.predictionLeagueMember.upsert({ where: { leagueId_userId: { leagueId: league.id, userId: user.id } }, create: { leagueId: league.id, userId: user.id }, update: {} });
    return league;
  }

  async leaveLeague(user: User, leagueId: string) {
    await this.db.predictionLeagueMember.deleteMany({ where: { leagueId, userId: user.id } });
    const left = await this.db.predictionLeagueMember.count({ where: { leagueId } });
    if (!left) await this.db.predictionLeague.delete({ where: { id: leagueId } }).catch(() => {});
    return { ok: true };
  }

  async myLeagues(user: User) {
    const rows = await this.db.predictionLeagueMember.findMany({ where: { userId: user.id }, include: { league: { include: { _count: { select: { members: true } } } } } });
    return rows.map((r) => ({ id: r.league.id, name: r.league.name, code: r.league.code, members: r.league._count.members, owner: r.league.ownerId === user.id }));
  }

  private async board(userIds: string[] | null, me: string): Promise<LeaderboardRow[]> {
    const where = { points: { not: null }, ...(userIds ? { userId: { in: userIds } } : {}) };
    const g = await this.db.prediction.groupBy({ by: ['userId'], where, _sum: { points: true }, _count: { _all: true } });
    const exact = await this.db.prediction.groupBy({ by: ['userId'], where: { ...where, exact: true }, _count: { _all: true } });
    const outcomes = await this.db.prediction.groupBy({ by: ['userId'], where: { ...where, outcome: true }, _count: { _all: true } });
    const ids = [...new Set([...g.map((x) => x.userId), ...(userIds ?? [])])];
    const users = await this.db.user.findMany({ where: { id: { in: ids } }, select: { id: true, displayName: true } });
    const rows = ids.map((uid) => {
      const s = g.find((x) => x.userId === uid);
      return { userId: uid, name: displayName(users.find((u) => u.id === uid) ?? { id: uid, displayName: null }), points: s?._sum.points ?? 0, played: s?._count._all ?? 0,
        exact: exact.find((x) => x.userId === uid)?._count._all ?? 0, outcomes: outcomes.find((x) => x.userId === uid)?._count._all ?? 0 };
    });
    const ranked = rankLeaderboard(rows);
    const top = ranked.slice(0, 50);
    const mine = ranked.find((r) => r.userId === me);
    return mine && !top.includes(mine) ? [...top, mine] : top;
  }

  async leaderboard(user: User, leagueId?: string) {
    if (!leagueId) return { league: null, rows: await this.board(null, user.id) };
    const league = await this.db.predictionLeague.findUnique({ where: { id: leagueId }, include: { members: true } });
    if (!league || !league.members.some((m) => m.userId === user.id)) throw new NotFoundException();
    return { league: { id: league.id, name: league.name, code: league.code }, rows: await this.board(league.members.map((m) => m.userId), user.id) };
  }
}
