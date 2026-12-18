import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import type { User } from '@prisma/client';
import type Redis from 'ioredis';
import {
  fantasyPoints, fantasyPrice, gameweekOf, gameweekRange, nextGameweek, squadPoints, validateSquad, FANTASY_BUDGET,
  type FantasyMatchLine, type FantasyPick, type Lineup, type LineupPlayer, type Position,
} from '@pitchside/core';
import { PrismaService } from '../common/prisma.service';
import { REDIS } from '../common/redis';
import { displayName } from '../social/social.service';

export interface FantasyPlayer { playerId: string; name: string; position: Position | null; teamId: string; teamName: string; price: number; avgRating: number | null; apps: number }
const FINISHED = ['FINISHED', 'FINISHED_AET', 'FINISHED_PEN'];
const LIVE_OR_DONE = [...FINISHED, 'LIVE_1H', 'HALF_TIME', 'LIVE_2H', 'EXTRA_TIME', 'BREAK_ET', 'PENALTIES'];
const POOL_DAYS = 45;
const SQUAD_ERRORS: Record<string, string> = {
  size: 'Pick exactly five players.', duplicate: 'Each player can only be picked once.', positions: 'You need one goalkeeper, at least one defender, one midfielder and one forward.',
  budget: `Your squad costs more than ${FANTASY_BUDGET}m.`, captain: 'Choose a captain from your five.',
};

@Injectable()
export class FantasyService {
  constructor(private readonly db: PrismaService, @Inject(REDIS) private readonly redis: Redis) {}

  /** Players who appeared recently, priced from their average match rating. Cached for an hour. */
  async pool(): Promise<FantasyPlayer[]> {
    const cached = await this.redis.get('cache:fantasy:pool');
    if (cached) return JSON.parse(cached);
    const since = new Date(Date.now() - POOL_DAYS * 86_400_000);
    const lineups = await this.db.lineup.findMany({ where: { fixture: { kickoff: { gt: since }, status: { in: FINISHED } } }, select: { teamId: true, players: true } });
    const teams = new Map((await this.db.team.findMany({ where: { id: { in: [...new Set(lineups.map((l) => l.teamId))] } }, select: { id: true, name: true } })).map((t) => [t.id, t.name]));
    const acc = new Map<string, { p: LineupPlayer; teamId: string; sum: number; n: number; apps: number }>();
    for (const l of lineups) for (const p of l.players as unknown as LineupPlayer[]) {
      const a = acc.get(p.playerId) ?? { p, teamId: l.teamId, sum: 0, n: 0, apps: 0 };
      a.apps++; if (p.rating != null) { a.sum += p.rating; a.n++; }
      a.teamId = l.teamId; if (p.position) a.p = p;
      acc.set(p.playerId, a);
    }
    const out = [...acc.values()].filter((a) => a.apps >= 2 && a.p.position).map((a): FantasyPlayer => {
      const avg = a.n ? Math.round((a.sum / a.n) * 100) / 100 : null;
      return { playerId: a.p.playerId, name: a.p.name, position: a.p.position, teamId: a.teamId, teamName: teams.get(a.teamId) ?? '', price: fantasyPrice(avg, a.p.position), avgRating: avg, apps: a.apps };
    }).sort((x, y) => y.price - x.price || (y.avgRating ?? 0) - (x.avgRating ?? 0));
    await this.redis.set('cache:fantasy:pool', JSON.stringify(out), 'EX', 3600);
    return out;
  }

  /** Points per player for a gameweek, from the week's matches (live ones count as they go). */
  async weekPoints(gameweek: string, playerIds: string[]): Promise<Record<string, number>> {
    const { start, end } = gameweekRange(gameweek);
    const fixtures = await this.db.fixture.findMany({
      where: { kickoff: { gte: start, lt: end }, status: { in: LIVE_OR_DONE } },
      include: { lineups: true, events: true },
    });
    const pts: Record<string, number> = Object.fromEntries(playerIds.map((id) => [id, 0]));
    const want = new Set(playerIds);
    for (const f of fixtures) for (const l of f.lineups) for (const p of l.players as unknown as Lineup['players']) {
      if (!want.has(p.playerId)) continue;
      const ev = f.events;
      const subOff = ev.find((e) => e.type === 'SUBSTITUTION' && e.playerId === p.playerId);
      const subOn = ev.find((e) => e.type === 'SUBSTITUTION' && e.relatedPlayerId === p.playerId);
      const minutes = p.isStarter ? (subOff ? subOff.minute : Math.min(90, f.minute ?? 90)) : subOn ? Math.max(1, Math.min(90, f.minute ?? 90) - subOn.minute) : 0;
      const home = l.teamId === f.homeTeamId;
      const line: FantasyMatchLine = {
        minutes, rating: p.rating,
        goals: ev.filter((e) => (e.type === 'GOAL' || e.type === 'PENALTY_GOAL') && e.playerId === p.playerId).length,
        assists: ev.filter((e) => (e.type === 'GOAL' || e.type === 'PENALTY_GOAL') && e.relatedPlayerId === p.playerId).length,
        conceded: (home ? f.awayScore : f.homeScore) ?? 0,
        yellow: ev.some((e) => e.type === 'YELLOW_CARD' && e.playerId === p.playerId),
        red: ev.some((e) => (e.type === 'RED_CARD' || e.type === 'SECOND_YELLOW') && e.playerId === p.playerId),
        ownGoals: ev.filter((e) => e.type === 'OWN_GOAL' && e.playerId === p.playerId).length,
        penaltyMissed: ev.filter((e) => e.type === 'PENALTY_MISSED' && e.playerId === p.playerId).length,
      };
      pts[p.playerId] += fantasyPoints(p.position, line);
    }
    return pts;
  }

  private async view(e: { gameweek: string; playerIds: unknown; captainId: string; prices: unknown; points: number | null } | null, editable: boolean) {
    if (!e) return null;
    const ids = e.playerIds as string[];
    const pool = await this.pool();
    const per = await this.weekPoints(e.gameweek, ids);
    const players = ids.map((id) => ({ ...(pool.find((p) => p.playerId === id) ?? { playerId: id, name: '?', position: null, teamId: '', teamName: '', avgRating: null, apps: 0 }), price: (e.prices as Record<string, number>)[id] ?? 0, points: per[id] ?? 0, captain: id === e.captainId }));
    return { gameweek: e.gameweek, editable, captainId: e.captainId, players, points: squadPoints(per, e.captainId), cost: players.reduce((s, p) => s + p.price, 0) };
  }

  async mine(user: User) {
    const now = new Date();
    const current = gameweekOf(now), next = nextGameweek(now);
    const rows = await this.db.fantasyEntry.findMany({ where: { userId: user.id, gameweek: { in: [current, next] } } });
    return {
      budget: FANTASY_BUDGET, current, next, deadline: gameweekRange(next).start.toISOString(),
      currentEntry: await this.view(rows.find((r) => r.gameweek === current) ?? null, false),
      nextEntry: await this.view(rows.find((r) => r.gameweek === next) ?? null, true),
    };
  }

  /** Saves the squad for next week; this week's squad locked when the week began. */
  async save(user: User, body: { playerIds?: unknown; captainId?: unknown }) {
    const ids = Array.isArray(body?.playerIds) ? body.playerIds.filter((x): x is string => typeof x === 'string') : [];
    const captainId = typeof body?.captainId === 'string' ? body.captainId : '';
    const pool = await this.pool();
    const picks: FantasyPick[] = ids.map((id) => { const p = pool.find((x) => x.playerId === id); return { playerId: id, position: p?.position ?? null, price: p?.price ?? 99 }; });
    if (picks.some((p) => p.price === 99)) throw new BadRequestException('One of those players is not available.');
    const err = validateSquad(picks, captainId);
    if (err) throw new BadRequestException({ statusCode: 400, message: SQUAD_ERRORS[err], reason: err });
    const gameweek = nextGameweek(new Date());
    const prices = Object.fromEntries(picks.map((p) => [p.playerId, p.price]));
    await this.db.fantasyEntry.upsert({
      where: { userId_gameweek: { userId: user.id, gameweek } },
      create: { userId: user.id, gameweek, playerIds: ids, captainId, prices },
      update: { playerIds: ids, captainId, prices },
    });
    return this.mine(user);
  }

  /** Week leaderboard (live while the week runs). Finished weeks are stored once and read back. */
  async leaderboard(user: User, gameweek = gameweekOf(new Date())) {
    if (!/^\d{4}-W\d{2}$/.test(gameweek)) throw new BadRequestException('bad gameweek');
    const entries = await this.db.fantasyEntry.findMany({ where: { gameweek }, include: { user: { select: { id: true, displayName: true } } }, take: 5000 });
    const over = gameweekRange(gameweek).end.getTime() < Date.now() - 6 * 3600_000;
    const rows: { userId: string; name: string; points: number }[] = [];
    const allIds = [...new Set(entries.flatMap((e) => e.playerIds as string[]))];
    const per = entries.some((e) => e.points == null || !over) ? await this.weekPoints(gameweek, allIds) : {};
    for (const e of entries) {
      const points = over && e.points != null ? e.points : squadPoints(Object.fromEntries((e.playerIds as string[]).map((id) => [id, per[id] ?? 0])), e.captainId);
      if (over && e.points == null) await this.db.fantasyEntry.update({ where: { userId_gameweek: { userId: e.userId, gameweek } }, data: { points } });
      rows.push({ userId: e.userId, name: displayName(e.user), points });
    }
    rows.sort((a, b) => b.points - a.points || a.name.localeCompare(b.name));
    const ranked = rows.map((r, i) => ({ ...r, rank: i > 0 && rows[i - 1].points === r.points ? 0 : i + 1 }));
    for (let i = 1; i < ranked.length; i++) if (ranked[i].rank === 0) ranked[i].rank = ranked[i - 1].rank;
    const top = ranked.slice(0, 50), me = ranked.find((r) => r.userId === user.id);
    return { gameweek, final: over, rows: me && !top.includes(me) ? [...top, me] : top };
  }
}
