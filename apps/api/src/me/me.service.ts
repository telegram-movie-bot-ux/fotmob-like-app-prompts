import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma, User } from '@prisma/client';
import {
  ALERTS_FOR_KIND, buildIcs, LIVE_STATUSES, normalizePrefs,
  type AlertSwitches, type Fixture, type FollowKind, type NotificationPrefs,
} from '@pitchside/core';
import { PrismaService } from '../common/prisma.service';
import { CONFIG, type AppConfig } from '../config';
import { toFixture, toTeam } from '../ingest/store';
import { toCompetition } from '../competitions/competitions.controller';
import { toPlayer } from '../people/mappers';
import { toArticle } from '../news/news.service';
import { AuthService, publicUser } from '../auth/auth.service';

export const FOLLOW_KINDS: FollowKind[] = ['team', 'competition', 'player', 'fixture'];
const MAX_FOLLOWS = 500;
const FIX_INCLUDE = { homeTeam: true, awayTeam: true } as const;

@Injectable()
export class MeService {
  constructor(private readonly db: PrismaService, private readonly auth: AuthService, @Inject(CONFIG) private readonly cfg: AppConfig) {}

  me(u: User) { return { user: publicUser(u), prefs: normalizePrefs(u.prefs) }; }

  async update(u: User, body: Record<string, unknown>) {
    const data: Prisma.UserUpdateInput = this.auth.profileFields(body);
    if (body.prefs !== undefined) data.prefs = normalizePrefs({ ...normalizePrefs(u.prefs), ...(body.prefs as Partial<NotificationPrefs>) }) as unknown as Prisma.InputJsonValue;
    if (body.onboarded === true && !u.onboardedAt) data.onboardedAt = new Date();
    return this.me(await this.db.user.update({ where: { id: u.id }, data }));
  }

  /* ---------- Follows ---------- */

  private kind(k: string): FollowKind {
    if (!FOLLOW_KINDS.includes(k as FollowKind)) throw new BadRequestException(`kind must be one of ${FOLLOW_KINDS.join(', ')}`);
    return k as FollowKind;
  }

  private alerts(kind: FollowKind, raw: unknown): AlertSwitches | null {
    if (raw == null) return null;
    if (typeof raw !== 'object') throw new BadRequestException('alerts must be an object');
    const out: AlertSwitches = {};
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      if (!ALERTS_FOR_KIND[kind].includes(k as never) || typeof v !== 'boolean') throw new BadRequestException(`"${k}" is not an alert for a ${kind}`);
      out[k as keyof AlertSwitches] = v;
    }
    return out;
  }

  private async exists(kind: FollowKind, id: string) {
    const where = { where: { id }, select: { id: true } };
    const found = kind === 'team' ? await this.db.team.findUnique(where) : kind === 'competition' ? await this.db.competition.findUnique(where)
      : kind === 'player' ? await this.db.player.findUnique(where) : await this.db.fixture.findUnique(where);
    if (!found) throw new NotFoundException(`No ${kind} ${id}`);
  }

  async follow(u: User, kindRaw: string, id: string, body: { alerts?: unknown }) {
    const kind = this.kind(kindRaw);
    await this.exists(kind, id);
    const alerts = this.alerts(kind, body?.alerts);
    if ((await this.db.follow.count({ where: { userId: u.id } })) >= MAX_FOLLOWS) throw new BadRequestException(`You can follow up to ${MAX_FOLLOWS} things`);
    const key = { userId_kind_entityId: { userId: u.id, kind, entityId: id } };
    const json = alerts ? (alerts as Prisma.InputJsonValue) : undefined;
    await this.db.follow.upsert({ where: key, create: { userId: u.id, kind, entityId: id, alerts: json }, update: body?.alerts !== undefined ? { alerts: json ?? undefined } : {} });
    return { kind, id, alerts };
  }

  async unfollow(u: User, kindRaw: string, id: string) {
    await this.db.follow.deleteMany({ where: { userId: u.id, kind: this.kind(kindRaw), entityId: id } });
  }

  /** Adds many follows at once (onboarding, or moving follows saved on the device). Unknown ids are skipped. */
  async followMany(u: User, items: unknown) {
    if (!Array.isArray(items)) throw new BadRequestException('items must be an array');
    const want = items.slice(0, 200).filter((i): i is { kind: string; id: string } => !!i && typeof i.kind === 'string' && typeof i.id === 'string' && FOLLOW_KINDS.includes(i.kind as FollowKind));
    const ok: { userId: string; kind: string; entityId: string }[] = [];
    for (const k of FOLLOW_KINDS) {
      const ids = want.filter((w) => w.kind === k).map((w) => w.id);
      if (!ids.length) continue;
      const q = { where: { id: { in: ids } }, select: { id: true } };
      const found = k === 'team' ? await this.db.team.findMany(q) : k === 'competition' ? await this.db.competition.findMany(q) : k === 'player' ? await this.db.player.findMany(q) : await this.db.fixture.findMany(q);
      ok.push(...found.map((f) => ({ userId: u.id, kind: k, entityId: f.id })));
    }
    const r = await this.db.follow.createMany({ data: ok, skipDuplicates: true });
    return { added: r.count, skipped: want.length - ok.length };
  }

  /** Follows with display details, grouped by kind. */
  async follows(u: User) {
    const rows = await this.db.follow.findMany({ where: { userId: u.id }, orderBy: { createdAt: 'asc' } });
    const ids = (k: FollowKind) => rows.filter((r) => r.kind === k).map((r) => r.entityId);
    const [teams, comps, players, fixtures] = await Promise.all([
      this.db.team.findMany({ where: { id: { in: ids('team') } } }),
      this.db.competition.findMany({ where: { id: { in: ids('competition') } } }),
      this.db.player.findMany({ where: { id: { in: ids('player') } } }),
      this.db.fixture.findMany({ where: { id: { in: ids('fixture') } }, include: FIX_INCLUDE }),
    ]);
    const alertsOf = (k: string, id: string) => (rows.find((r) => r.kind === k && r.entityId === id)?.alerts as AlertSwitches | null) ?? null;
    return {
      teams: teams.map((t) => ({ team: toTeam(t), alerts: alertsOf('team', t.id) })),
      competitions: comps.map((c) => ({ competition: toCompetition(c), alerts: alertsOf('competition', c.id) })),
      players: players.map((p) => ({ player: toPlayer(p), alerts: alertsOf('player', p.id) })),
      fixtures: fixtures.map((f) => ({ fixture: toFixture(f), alerts: alertsOf('fixture', f.id) })),
    };
  }

  /* ---------- Devices ---------- */

  async addDevice(u: User, body: { token?: unknown; provider?: unknown; platform?: unknown }) {
    const token = typeof body.token === 'string' ? body.token.trim() : '';
    const provider = String(body.provider ?? '');
    const platform = String(body.platform ?? '');
    if (!token || token.length > 4096) throw new BadRequestException('token required');
    if (!['fcm', 'apns', 'log'].includes(provider)) throw new BadRequestException('provider must be fcm, apns or log');
    if (!['ios', 'android', 'web'].includes(platform)) throw new BadRequestException('platform must be ios, android or web');
    // A token belongs to one install: re-registering moves it to this user and re-enables it.
    const d = await this.db.device.upsert({
      where: { token }, create: { userId: u.id, token, provider, platform },
      update: { userId: u.id, provider, platform, lastSeenAt: new Date(), disabledAt: null },
    });
    return { id: d.id };
  }

  async removeDevice(u: User, token: string) { await this.db.device.deleteMany({ where: { userId: u.id, token } }); }

  /* ---------- Inbox ---------- */

  async notifications(u: User, limit = 50) {
    const [items, unread] = await Promise.all([
      this.db.notification.findMany({ where: { userId: u.id }, orderBy: { createdAt: 'desc' }, take: Math.min(100, limit) }),
      this.db.notification.count({ where: { userId: u.id, readAt: null } }),
    ]);
    return { unread, items: items.map((n) => ({ id: n.id, type: n.type, title: n.title, body: n.body, data: n.data, createdAt: n.createdAt.toISOString(), read: !!n.readAt })) };
  }

  async markRead(u: User, ids?: unknown) {
    const where: Prisma.NotificationWhereInput = { userId: u.id, readAt: null, ...(Array.isArray(ids) ? { id: { in: ids.filter((x): x is string => typeof x === 'string') } } : {}) };
    return { updated: (await this.db.notification.updateMany({ where, data: { readAt: new Date() } })).count };
  }

  /* ---------- Following feed ---------- */

  async feed(u: User) {
    const rows = await this.db.follow.findMany({ where: { userId: u.id } });
    const ids = (k: FollowKind) => rows.filter((r) => r.kind === k).map((r) => r.entityId);
    const teamIds = ids('team'), compIds = ids('competition'), playerIds = ids('player'), fixtureIds = ids('fixture');
    const now = Date.now();
    const mine: Prisma.FixtureWhereInput = { OR: [{ homeTeamId: { in: teamIds } }, { awayTeamId: { in: teamIds } }, { id: { in: fixtureIds } }] };
    const withComps: Prisma.FixtureWhereInput = { OR: [...mine.OR!, { competitionId: { in: compIds } }] };
    const [live, upcoming, results, comps] = await Promise.all([
      this.db.fixture.findMany({ where: { AND: [withComps, { status: { in: [...LIVE_STATUSES] } }] }, include: FIX_INCLUDE, orderBy: { kickoff: 'asc' }, take: 30 }),
      this.db.fixture.findMany({ where: { AND: [{ OR: [...mine.OR!, { competitionId: { in: compIds }, kickoff: { lte: new Date(now + 2 * 86_400_000) } }] }, { status: { in: ['SCHEDULED', 'TBD'] } }, { kickoff: { gte: new Date(now - 3_600_000), lte: new Date(now + 10 * 86_400_000) } }] }, include: FIX_INCLUDE, orderBy: { kickoff: 'asc' }, take: 20 }),
      this.db.fixture.findMany({ where: { AND: [withComps, { status: { in: ['FINISHED', 'FINISHED_AET', 'FINISHED_PEN'] } }, { kickoff: { gte: new Date(now - 3 * 86_400_000) } }] }, include: FIX_INCLUDE, orderBy: { kickoff: 'desc' }, take: 20 }),
      this.db.competition.findMany({ select: { id: true, name: true } }),
    ]);
    const compName = new Map(comps.map((c) => [c.id, c.name]));
    const fx = (f: (typeof live)[number]) => ({ ...toFixture(f), competitionName: compName.get(f.competitionId) ?? '' });
    const tagOr = rows.filter((r) => r.kind !== 'fixture').map((r) => ({ kind: r.kind, entityId: r.entityId }));
    const news = tagOr.length ? await this.db.newsArticle.findMany({
      where: { publishedAt: { gte: new Date(now - 7 * 86_400_000) }, tags: { some: { OR: tagOr } }, lang: u.lang },
      include: { tags: true }, orderBy: { publishedAt: 'desc' }, take: 15,
    }) : [];
    // Followed players: their latest rated match.
    const playerForm = playerIds.length ? await this.playerForm(playerIds) : [];
    return {
      counts: { teams: teamIds.length, competitions: compIds.length, players: playerIds.length, fixtures: fixtureIds.length },
      live: live.map(fx), upcoming: upcoming.map(fx), results: results.map(fx),
      news: news.map(toArticle), players: playerForm,
    };
  }

  private async playerForm(playerIds: string[]) {
    const players = await this.db.player.findMany({ where: { id: { in: playerIds } } });
    const out = [];
    for (const p of players) {
      const rows = await this.db.$queryRaw<{ fixtureId: string }[]>`
        SELECT l."fixtureId" FROM "Lineup" l JOIN "Fixture" f ON f.id = l."fixtureId"
        WHERE l.players @> ${JSON.stringify([{ playerId: p.id }])}::jsonb AND f.status IN ('FINISHED','FINISHED_AET','FINISHED_PEN')
        ORDER BY f.kickoff DESC LIMIT 1`;
      let last: { fixture: Fixture; rating: number | null } | null = null;
      if (rows[0]) {
        const [f, l] = await Promise.all([
          this.db.fixture.findUnique({ where: { id: rows[0].fixtureId }, include: FIX_INCLUDE }),
          this.db.lineup.findMany({ where: { fixtureId: rows[0].fixtureId } }),
        ]);
        const entry = l.flatMap((x) => x.players as unknown as { playerId: string; rating: number | null }[]).find((x) => x.playerId === p.id);
        if (f) last = { fixture: toFixture(f), rating: entry?.rating ?? null };
      }
      out.push({ player: toPlayer(p), last });
    }
    return out;
  }

  /* ---------- Calendar ---------- */

  calendarLinks(u: User) {
    const url = `${this.cfg.publicUrl}/v1/calendar/${u.calendarToken}.ics`;
    return { url, webcal: url.replace(/^https?:/, 'webcal:') };
  }

  async rotateCalendar(u: User) {
    const { randomBytes } = await import('node:crypto');
    return this.calendarLinks(await this.db.user.update({ where: { id: u.id }, data: { calendarToken: randomBytes(18).toString('base64url') } }));
  }

  /** Fixtures of followed teams and followed matches, 30 days back to 6 months ahead. */
  async calendarFor(token: string): Promise<string | null> {
    const u = await this.db.user.findUnique({ where: { calendarToken: token } });
    if (!u) return null;
    const rows = await this.db.follow.findMany({ where: { userId: u.id, kind: { in: ['team', 'fixture'] } } });
    const teamIds = rows.filter((r) => r.kind === 'team').map((r) => r.entityId);
    return this.ics(u.lang === 'es' ? 'Pitchside · Mis equipos' : 'Pitchside · My teams', {
      OR: [{ homeTeamId: { in: teamIds } }, { awayTeamId: { in: teamIds } }, { id: { in: rows.filter((r) => r.kind === 'fixture').map((r) => r.entityId) } }],
    });
  }

  async teamCalendar(teamId: string): Promise<string | null> {
    const t = await this.db.team.findUnique({ where: { id: teamId } });
    if (!t) return null;
    return this.ics(`${t.name} · Pitchside`, { OR: [{ homeTeamId: teamId }, { awayTeamId: teamId }] });
  }

  private async ics(name: string, where: Prisma.FixtureWhereInput) {
    const now = Date.now();
    const fixtures = await this.db.fixture.findMany({
      where: { AND: [where, { kickoff: { gte: new Date(now - 30 * 86_400_000), lte: new Date(now + 183 * 86_400_000) } }] },
      include: { ...FIX_INCLUDE, competition: { select: { name: true } } }, orderBy: { kickoff: 'asc' }, take: 500,
    });
    const venues = new Map((await this.db.venue.findMany({ where: { id: { in: fixtures.map((f) => f.venueId).filter((x): x is string => !!x) } } })).map((v) => [v.id, v]));
    return buildIcs(name, fixtures.map((f) => {
      const v = f.venueId ? venues.get(f.venueId) : null;
      return { fixture: toFixture(f), competition: f.competition.name, venue: v ? [v.name, v.city].filter(Boolean).join(', ') : null };
    }));
  }

  /* ---------- Onboarding ---------- */

  /** Leagues from the user's country first, then the biggest; their top teams and best-rated players. */
  async onboarding(country: string | null) {
    const comps = (await this.db.competition.findMany({ orderBy: { priority: 'asc' } })).map(toCompetition);
    const cc = country?.toUpperCase() ?? null;
    const local = comps.filter((c) => cc && c.country.code?.toUpperCase() === cc);
    const rest = comps.filter((c) => !local.includes(c));
    const ordered = [...local, ...rest].slice(0, 30);
    const top = ordered.slice(0, 6).map((c) => c.id);
    const standings = await this.db.standing.findMany({ where: { competitionId: { in: top } }, orderBy: [{ rank: 'asc' }], take: 120 });
    const standingTeams = new Map((await this.db.team.findMany({ where: { id: { in: standings.map((s) => s.teamId) } } })).map((t) => [t.id, toTeam(t)]));
    const teamSeen = new Set<string>();
    const teams = [];
    for (const s of standings) if (!teamSeen.has(s.teamId) && standingTeams.has(s.teamId)) { teamSeen.add(s.teamId); teams.push({ team: standingTeams.get(s.teamId)!, competitionId: s.competitionId }); }
    const stats = await this.db.playerSeasonStat.findMany({ where: { competitionId: { in: top }, minutes: { gte: 450 }, rating: { not: null } }, orderBy: { rating: 'desc' }, take: 60 });
    const players = await this.db.player.findMany({ where: { id: { in: [...new Set(stats.map((s) => s.playerId))] } } });
    const teamsById = new Map((await this.db.team.findMany({ where: { id: { in: stats.map((s) => s.teamId) } } })).map((t) => [t.id, toTeam(t)]));
    const pById = new Map(players.map((p) => [p.id, toPlayer(p)]));
    const playerSeen = new Set<string>();
    const playerList = [];
    for (const s of stats) {
      if (playerSeen.has(s.playerId) || !pById.get(s.playerId)) continue;
      playerSeen.add(s.playerId);
      playerList.push({ player: pById.get(s.playerId)!, team: teamsById.get(s.teamId) ?? null, rating: s.rating });
      if (playerList.length >= 24) break;
    }
    return { localCountry: local[0]?.country.name ?? null, competitions: ordered, teams: teams.slice(0, 40), players: playerList };
  }

}
