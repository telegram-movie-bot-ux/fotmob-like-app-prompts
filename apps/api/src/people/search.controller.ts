import { BadRequestException, Controller, Get, Query } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { normalizeName, type SearchHit } from '@pitchside/core';
import { PrismaService } from '../common/prisma.service';

/**
 * Fuzzy search with Postgres trigrams on normalized names: "atletico" finds
 * "Atlético", "harbr city" finds "Harbor City". Prefix matches rank first.
 */
@Controller('v1/search')
export class SearchController {
  constructor(private readonly db: PrismaService) {}

  @Get()
  async search(@Query('q') q = '', @Query('limit') limitRaw = '20'): Promise<{ query: string; hits: SearchHit[] }> {
    const query = normalizeName(q);
    if (query.length < 2) return { query, hits: [] };
    if (query.length > 60) throw new BadRequestException('query too long');
    const limit = Math.min(50, Math.max(1, parseInt(limitRaw, 10) || 20));
    const like = `%${query}%`;
    const prefix = `${query}%`;
    await this.db.$executeRawUnsafe('SET pg_trgm.word_similarity_threshold = 0.4');

    const [teams, players, comps, coaches] = await Promise.all([
      this.db.$queryRaw<{ id: string; name: string; country: string | null; logoUrl: string | null; score: number }[]>(Prisma.sql`
        SELECT id, name, country, "logoUrl", (word_similarity(${query}, "searchName") + CASE WHEN "searchName" LIKE ${prefix} THEN 0.5 ELSE 0 END) AS score
        FROM "Team" WHERE ${query} <% "searchName" OR "searchName" LIKE ${like} ORDER BY score DESC LIMIT ${limit}`),
      this.db.$queryRaw<{ id: string; name: string; position: string | null; team: string | null; photoUrl: string | null; score: number }[]>(Prisma.sql`
        SELECT p.id, p.name, p.position, t.name AS team, p."photoUrl",
          (word_similarity(${query}, p."searchName") + CASE WHEN p."searchName" LIKE ${prefix} THEN 0.5 ELSE 0 END) AS score
        FROM "Player" p LEFT JOIN "SquadMember" s ON s."playerId" = p.id LEFT JOIN "Team" t ON t.id = s."teamId"
        WHERE ${query} <% p."searchName" OR p."searchName" LIKE ${like} ORDER BY score DESC LIMIT ${limit}`),
      this.db.$queryRaw<{ id: string; name: string; countryName: string; logoUrl: string | null; score: number }[]>(Prisma.sql`
        SELECT id, name, "countryName", "logoUrl", (word_similarity(${query}, lower(name)) + CASE WHEN lower(name) LIKE ${prefix} THEN 0.5 ELSE 0 END) AS score
        FROM "Competition" WHERE ${query} <% lower(name) OR lower(name) LIKE ${like} OR lower("countryName") LIKE ${like} ORDER BY score DESC LIMIT ${limit}`),
      this.db.$queryRaw<{ id: string; coachName: string; name: string; score: number }[]>(Prisma.sql`
        SELECT id, "coachName", name, word_similarity(${query}, lower("coachName")) AS score
        FROM "Team" WHERE "coachName" IS NOT NULL AND (${query} <% lower("coachName") OR lower("coachName") LIKE ${like}) ORDER BY score DESC LIMIT ${limit}`),
    ]);

    const hits: SearchHit[] = [
      ...comps.map((c) => ({ kind: 'competition' as const, id: c.id, name: c.name, subtitle: c.countryName, imageUrl: c.logoUrl, score: Number(c.score) + 0.05 })),
      ...teams.map((t) => ({ kind: 'team' as const, id: t.id, name: t.name, subtitle: t.country, imageUrl: t.logoUrl, score: Number(t.score) + 0.04 })),
      ...players.map((p) => ({ kind: 'player' as const, id: p.id, name: p.name, subtitle: [p.position, p.team].filter(Boolean).join(' · ') || null, imageUrl: p.photoUrl, score: Number(p.score) })),
      // A coach hit opens their team.
      ...coaches.map((c) => ({ kind: 'coach' as const, id: c.id, name: c.coachName, subtitle: `Coach · ${c.name}`, imageUrl: null, score: Number(c.score) - 0.02 })),
    ];
    hits.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
    return { query, hits: hits.slice(0, limit) };
  }
}
