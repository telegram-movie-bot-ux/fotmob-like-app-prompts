import { randomBytes } from 'node:crypto';
import { Injectable, NotFoundException } from '@nestjs/common';
import type { User } from '@prisma/client';
import { predictionAccuracy, recapSvg, type PersonalStats } from '@pitchside/core';
import { PrismaService } from '../common/prisma.service';
import { displayName } from '../social/social.service';

const LIVE_WINDOW = ['LIVE_1H', 'HALF_TIME', 'LIVE_2H', 'EXTRA_TIME', 'BREAK_ET', 'PENALTIES', 'INTERRUPTED'];

/** Season runs from July to June. */
export function seasonOf(d: Date) {
  const y = d.getUTCMonth() >= 6 ? d.getUTCFullYear() : d.getUTCFullYear() - 1;
  return { label: `${y}/${String(y + 1).slice(2)}`, start: new Date(Date.UTC(y, 6, 1)), end: new Date(Date.UTC(y + 1, 6, 1)) };
}

@Injectable()
export class StatsService {
  constructor(private readonly db: PrismaService) {}

  /** Counts a match as watched when the app opens it while it's on. */
  async watched(user: User, fixtureId: string) {
    const f = await this.db.fixture.findUnique({ where: { id: fixtureId }, select: { status: true } });
    if (!f) throw new NotFoundException();
    if (!LIVE_WINDOW.includes(f.status)) return { counted: false };
    await this.db.watched.upsert({ where: { userId_fixtureId: { userId: user.id, fixtureId } }, create: { userId: user.id, fixtureId }, update: {} });
    return { counted: true };
  }

  async stats(user: User, at = new Date()): Promise<PersonalStats> {
    const season = seasonOf(at);
    const inSeason = { gte: season.start, lt: season.end };
    const [watched, preds, fantasy, ratings, chats, teamFollow] = await Promise.all([
      this.db.watched.findMany({ where: { userId: user.id, at: inSeason }, select: { fixtureId: true } }),
      this.db.prediction.findMany({ where: { userId: user.id, createdAt: inSeason } }),
      this.db.fantasyEntry.findMany({ where: { userId: user.id, updatedAt: inSeason } }),
      this.db.fanRating.count({ where: { userId: user.id, createdAt: inSeason } }),
      this.db.chatMessage.count({ where: { userId: user.id, createdAt: inSeason } }),
      this.db.follow.findFirst({ where: { userId: user.id, kind: 'team' }, orderBy: { createdAt: 'asc' } }),
    ]);
    const games = watched.length ? await this.db.fixture.findMany({ where: { id: { in: watched.map((w) => w.fixtureId) } }, select: { homeScore: true, awayScore: true } }) : [];
    const settled = preds.filter((p) => p.points != null);
    const exactOnes = settled.filter((p) => p.exact);
    let bestPrediction: string | null = null;
    if (exactOnes.length) {
      const f = await this.db.fixture.findUnique({ where: { id: exactOnes[exactOnes.length - 1].fixtureId }, include: { homeTeam: true, awayTeam: true } });
      if (f) bestPrediction = `${f.homeTeam.name} ${f.homeScore}-${f.awayScore} ${f.awayTeam.name}`;
    }
    const team = teamFollow ? await this.db.team.findUnique({ where: { id: teamFollow.entityId }, select: { name: true } }) : null;
    const fantasyPts = fantasy.map((e) => e.points ?? 0);
    const outcomes = settled.filter((p) => p.outcome).length;
    return {
      season: season.label,
      displayName: displayName(user),
      matchesWatched: watched.length,
      goalsWatched: games.reduce((s, g) => s + (g.homeScore ?? 0) + (g.awayScore ?? 0), 0),
      favouriteTeam: team?.name ?? null,
      predictions: { made: settled.length, points: settled.reduce((s, p) => s + (p.points ?? 0), 0), exact: exactOnes.length, outcomes, accuracy: predictionAccuracy(settled.length, outcomes) },
      fantasy: { weeks: fantasy.length, points: fantasyPts.reduce((a, b) => a + b, 0), best: fantasyPts.length ? Math.max(...fantasyPts) : null },
      fanRatings: ratings,
      chatMessages: chats,
      bestPrediction,
    };
  }

  async rotate(user: User) {
    const token = randomBytes(18).toString('base64url');
    await this.db.user.update({ where: { id: user.id }, data: { recapToken: token } });
    return token;
  }

  /** Public card behind a secret token, so it can be shared as a link or image. */
  async recapByToken(token: string): Promise<string> {
    const user = await this.db.user.findUnique({ where: { recapToken: token } });
    if (!user) throw new NotFoundException();
    return recapSvg(await this.stats(user));
  }
}
