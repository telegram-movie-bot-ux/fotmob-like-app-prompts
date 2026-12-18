import { isFinished } from '@pitchside/core';
import { PrismaService } from '../common/prisma.service';
import type { NewsSource, RawArticle } from './sources';

/** Simulator articles live on a reserved domain that never resolves. */
export const MOCK_NEWS_HOST = 'news.pitchside.invalid';

const hash = (s: string) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
const slug = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/**
 * Fictional stories built from simulator data, so the news and transfer
 * screens can be tried without a licensed feed: match reports, confirmed
 * transfers, and (deterministic) rumours, in English and Spanish.
 */
export class MockNewsSource implements NewsSource {
  readonly name = 'Pitchside Simulator';
  constructor(private readonly db: PrismaService) {}

  async fetch(now = new Date()): Promise<RawArticle[]> {
    const out: RawArticle[] = [];
    const base = { imageUrl: null, source: this.name };
    const fixtures = await this.db.fixture.findMany({
      where: { kickoff: { gte: new Date(now.getTime() - 2 * 86_400_000), lte: now } },
      include: { homeTeam: true, awayTeam: true, competition: true }, orderBy: { kickoff: 'desc' }, take: 40,
    });
    for (const f of fixtures) {
      if (!isFinished(f.status as never) || f.homeScore == null || f.awayScore == null) continue;
      const [w, l, ws, ls] = f.homeScore >= f.awayScore ? [f.homeTeam, f.awayTeam, f.homeScore, f.awayScore] : [f.awayTeam, f.homeTeam, f.awayScore, f.homeScore];
      const draw = f.homeScore === f.awayScore;
      const when = new Date(f.kickoff.getTime() + 2.2 * 3_600_000);
      if (when > now) continue;
      out.push({ ...base, lang: 'en', tier: 'high', publishedAt: when, url: `https://${MOCK_NEWS_HOST}/en/report/${f.id}`,
        title: draw ? `${f.homeTeam.name} and ${f.awayTeam.name} share the points in ${ws}-${ls} draw` : `${w.name} beat ${l.name} ${ws}-${ls}`,
        summary: `${f.competition.name}, ${f.round ?? ''}: report and reaction from ${f.homeTeam.name} vs ${f.awayTeam.name}.` });
      out.push({ ...base, lang: 'es', tier: 'high', publishedAt: when, url: `https://${MOCK_NEWS_HOST}/es/cronica/${f.id}`,
        title: draw ? `Reparto de puntos entre ${f.homeTeam.name} y ${f.awayTeam.name} (${ws}-${ls})` : `${w.name} vence a ${l.name} por ${ws}-${ls}`,
        summary: `${f.competition.name}: crónica del ${f.homeTeam.name} - ${f.awayTeam.name}.` });
    }

    const moves = await this.db.transfer.findMany({ where: { date: { gte: new Date(now.getTime() - 60 * 86_400_000), lte: now } }, orderBy: { date: 'desc' }, take: 20 });
    for (const t of moves) {
      const [p, to, from] = await Promise.all([
        this.db.player.findUnique({ where: { id: t.playerId } }),
        t.toTeamId ? this.db.team.findUnique({ where: { id: t.toTeamId } }) : null,
        t.fromTeamId ? this.db.team.findUnique({ where: { id: t.fromTeamId } }) : null,
      ]);
      if (!p || !to) continue;
      out.push({ ...base, lang: 'en', tier: 'high', publishedAt: t.date, url: `https://${MOCK_NEWS_HOST}/en/transfer/${slug(t.id)}`,
        title: `Official: ${p.name} completes move to ${to.name}`, summary: `${p.name} joins ${to.name}${from ? ` from ${from.name}` : ''}${t.type ? ` (${t.type})` : ''}.` });
    }

    // Rumours: a few per day, picked deterministically from squads.
    const lineups = await this.db.lineup.findMany({
      where: { fixture: { kickoff: { gte: new Date(now.getTime() - 4 * 86_400_000), lte: now } } }, orderBy: [{ fixtureId: 'asc' }, { teamId: 'asc' }], take: 80,
      include: { fixture: { select: { competition: { select: { gender: true } } } } },
    });
    const squads = new Map<string, { players: string[]; gender: string }>();
    for (const l of lineups) squads.set(l.teamId, { players: (l.players as unknown as { playerId: string }[]).map((p) => p.playerId), gender: l.fixture.competition.gender });
    const teamRows = await this.db.team.findMany({ where: { id: { in: [...squads.keys()] } }, orderBy: { id: 'asc' } });
    const teams = teamRows.map((t) => ({ ...t, squad: squads.get(t.id)!.players, gender: squads.get(t.id)!.gender }));
    const day = now.toISOString().slice(0, 10);
    for (let i = 0; i < Math.min(6, Math.floor(teams.length / 2)); i++) {
      const h = hash(`${day}:${i}`);
      const buyer = teams[h % teams.length];
      const pool = teams.filter((t) => t.gender === buyer.gender && t.id !== buyer.id);
      const seller = pool[(h >>> 8) % Math.max(1, pool.length)];
      if (!seller?.squad.length) continue;
      const p = await this.db.player.findUnique({ where: { id: seller.squad[(h >>> 16) % seller.squad.length] } });
      if (!p) continue;
      const tier = (['high', 'medium', 'low'] as const)[h % 3];
      const at = new Date(Date.parse(`${day}T00:00:00Z`) + ((h >>> 4) % 20) * 3_600_000);
      if (at > now) continue;
      const es = i % 3 === 2;
      out.push({ ...base, lang: es ? 'es' : 'en', tier, publishedAt: at, url: `https://${MOCK_NEWS_HOST}/${es ? 'es' : 'en'}/rumour/${day}-${i}`,
        title: es ? `${buyer.name} negocia el fichaje de ${p.name}` : `${buyer.name} linked with ${seller.name}'s ${p.name}`,
        summary: es ? `El ${buyer.name} sigue de cerca a ${p.name}, según fuentes cercanas al club.` : `${buyer.name} are reportedly monitoring ${p.name} ahead of the window.` });
    }
    return out;
  }
}
