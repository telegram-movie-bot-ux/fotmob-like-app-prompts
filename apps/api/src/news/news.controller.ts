import { Controller, Get, NotFoundException, Param, Query, UseGuards } from '@nestjs/common';
import type { Prisma, User } from '@prisma/client';
import type { TransferItem } from '@pitchside/core';
import { PrismaService } from '../common/prisma.service';
import { CurrentUser, OptionalAuthGuard } from '../auth/auth.guard';
import { toTeam } from '../ingest/store';
import { toArticle } from './news.service';

const LIMIT = (v?: string) => Math.min(50, Math.max(1, Number(v) || 20));

@Controller('v1')
@UseGuards(OptionalAuthGuard)
export class NewsController {
  constructor(private readonly db: PrismaService) {}

  /** Tag filters for "following": every followed team, player and league. */
  private async followedTags(user: User | null): Promise<Prisma.ArticleTagWhereInput[] | null> {
    if (!user) return null;
    const f = await this.db.follow.findMany({ where: { userId: user.id, kind: { in: ['team', 'player', 'competition'] } } });
    return f.map((x) => ({ kind: x.kind, entityId: x.entityId }));
  }

  /**
   * News list. scope=following needs a session (falls back to empty).
   * Filter by one entity with team=, player= or competition=; by language with lang=en,es.
   */
  @Get('news')
  async list(@CurrentUser() user: User | null, @Query() q: Record<string, string | undefined>) {
    const where: Prisma.NewsArticleWhereInput = {};
    if (q.kind === 'news' || q.kind === 'transfer') where.kind = q.kind;
    if (q.lang) where.lang = { in: q.lang.split(',').slice(0, 5) };
    if (q.before && !Number.isNaN(Date.parse(q.before))) where.publishedAt = { lt: new Date(q.before) };
    const one = (['team', 'player', 'competition'] as const).find((k) => q[k]);
    if (one) where.tags = { some: { kind: one, entityId: q[one] } };
    else if (q.scope === 'following') {
      const tags = await this.followedTags(user);
      if (!tags?.length) return { articles: [], next: null };
      where.tags = { some: { OR: tags } };
    }
    const limit = LIMIT(q.limit);
    const rows = await this.db.newsArticle.findMany({ where, include: { tags: true }, orderBy: { publishedAt: 'desc' }, take: limit });
    return { articles: rows.map(toArticle), next: rows.length === limit ? rows[rows.length - 1].publishedAt.toISOString() : null };
  }

  @Get('news/:id')
  async one(@Param('id') id: string) {
    const a = await this.db.newsArticle.findUnique({ where: { id }, include: { tags: true } });
    if (!a) throw new NotFoundException();
    return toArticle(a);
  }

  /**
   * Transfer centre: confirmed moves from match data (reliability "official")
   * and transfer stories from news sources (confirmed or rumour).
   */
  @Get('transfers')
  async transfers(@CurrentUser() user: User | null, @Query() q: Record<string, string | undefined>): Promise<{ items: TransferItem[] }> {
    const limit = LIMIT(q.limit) * 2;
    const since = new Date(Date.now() - 90 * 86_400_000);
    let teamIds: string[] | null = null, playerIds: string[] | null = null, tags: Prisma.ArticleTagWhereInput[] | null = null;
    if (q.scope === 'following') {
      const f = user ? await this.db.follow.findMany({ where: { userId: user.id } }) : [];
      teamIds = f.filter((x) => x.kind === 'team').map((x) => x.entityId);
      playerIds = f.filter((x) => x.kind === 'player').map((x) => x.entityId);
      tags = f.filter((x) => x.kind !== 'fixture').map((x) => ({ kind: x.kind, entityId: x.entityId }));
      if (!tags.length) return { items: [] };
    }
    const wantConfirmed = q.status !== 'rumour', wantRumour = q.status !== 'confirmed';

    const moves = wantConfirmed ? await this.db.transfer.findMany({
      where: { date: { gte: since, lte: new Date() }, ...(teamIds ? { OR: [{ fromTeamId: { in: teamIds } }, { toTeamId: { in: teamIds } }, { playerId: { in: playerIds! } }] } : {}) },
      orderBy: { date: 'desc' }, take: limit,
    }) : [];
    const teams = new Map((await this.db.team.findMany({ where: { id: { in: moves.flatMap((m) => [m.fromTeamId, m.toTeamId]).filter((x): x is string => !!x) } } })).map((t) => [t.id, toTeam(t)]));
    const players = new Map((await this.db.player.findMany({ where: { id: { in: moves.map((m) => m.playerId) } }, select: { id: true, name: true } })).map((p) => [p.id, p]));

    const articles = await this.db.newsArticle.findMany({
      where: {
        kind: 'transfer', publishedAt: { gte: since },
        ...(wantConfirmed && wantRumour ? {} : { transferStatus: wantRumour ? 'rumour' : 'confirmed' }),
        ...(tags ? { tags: { some: { OR: tags } } } : {}),
        ...(q.lang ? { lang: { in: q.lang.split(',').slice(0, 5) } } : {}),
      },
      include: { tags: true }, orderBy: { publishedAt: 'desc' }, take: limit,
    });

    const items: TransferItem[] = [
      ...moves.map((m) => ({
        id: `move:${m.id}`, status: 'confirmed' as const, reliability: 'official' as const, date: m.date.toISOString(),
        player: players.get(m.playerId) ?? null, from: m.fromTeamId ? teams.get(m.fromTeamId) ?? null : null, to: m.toTeamId ? teams.get(m.toTeamId) ?? null : null,
        fee: m.type, article: null,
      })),
      ...articles.map((a) => {
        const art = toArticle(a);
        const p = art.tags.find((t) => t.kind === 'player');
        return { id: `article:${a.id}`, status: (a.transferStatus ?? 'rumour') as TransferItem['status'], reliability: art.reliability, date: art.publishedAt,
          player: p ? { id: p.id, name: p.name } : null, from: null, to: null, fee: null, article: art };
      }),
    ].sort((a, b) => b.date.localeCompare(a.date)).slice(0, LIMIT(q.limit));
    return { items };
  }
}
