import { Logger } from '@nestjs/common';
import type { InjuryRecord, Player, PlayerSeasonStats, TeamProfile, TransferRecord, TrophyRecord } from '@pitchside/core';
import type { FixtureBundle, FootballProvider, ProviderBudget, StandingsBundle } from '../football-provider';
import { mapInjuries, mapPlayer, mapPlayerSeasons, mapTeamProfile, mapTransfers, mapTrophies } from './people-mapper';
import { mapFixture, mapStandings } from './mapper';
import { RateLimiter } from './rate-limiter';
import type { AfEnvelope, AfFixtureItem, AfInjury, AfPlayerStatsItem, AfSquad, AfStandingsItem, AfTeamInfo, AfTransfers, AfTrophy } from './types';

export interface ApiFootballOptions {
  apiKey: string;
  baseUrl: string;
  maxPerMinute: number;
  maxPerDay: number;
  /** Only keep these league ids (empty = all). */
  leagues: number[];
}

/** API-Football allows up to 20 fixture ids per /fixtures?ids= call. */
const IDS_PER_CALL = 20;

export class ApiFootballProvider implements FootballProvider {
  readonly name = 'api-football';
  private readonly log = new Logger('ApiFootball');
  private readonly limiter: RateLimiter;

  constructor(private readonly opts: ApiFootballOptions, private readonly fetchImpl: typeof fetch = fetch) {
    if (!opts.apiKey) throw new Error('API_FOOTBALL_KEY is not set');
    this.limiter = new RateLimiter(opts.maxPerMinute, opts.maxPerDay);
  }

  budget(): ProviderBudget {
    return { remainingToday: this.limiter.remainingToday(), maxPerDay: this.opts.maxPerDay };
  }

  private async get<T>(path: string, params: Record<string, string | number>): Promise<T[]> {
    return (await this.getPages<T>(path, params)).items;
  }

  /** Fetches `onlyPage`, or every page when it's omitted. */
  private async getPages<T>(path: string, params: Record<string, string | number>, onlyPage?: number): Promise<{ items: T[]; totalPages: number }> {
    const out: T[] = [];
    let page = onlyPage ?? 1;
    for (;;) {
      await this.limiter.acquire();
      const url = new URL(path, this.opts.baseUrl);
      for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));
      if (page > 1) url.searchParams.set('page', String(page));
      const res = await this.fetchImpl(url, { headers: { 'x-apisports-key': this.opts.apiKey } });
      this.limiter.observeHeaders(res.headers);
      if (!res.ok) throw new Error(`API-Football ${path} -> HTTP ${res.status}`);
      const body = (await res.json()) as AfEnvelope<T>;
      const errors = Array.isArray(body.errors) ? body.errors : Object.values(body.errors ?? {});
      if (errors.length) throw new Error(`API-Football ${path}: ${errors.join('; ')}`);
      out.push(...body.response);
      const total = body.paging?.total ?? 1;
      if (onlyPage != null || !body.paging || body.paging.current >= total) return { items: out, totalPages: total };
      page++;
    }
  }

  private keep(items: AfFixtureItem[]): AfFixtureItem[] {
    if (!this.opts.leagues.length) return items;
    const set = new Set(this.opts.leagues);
    return items.filter((i) => set.has(i.league.id));
  }

  async fixturesByDate(date: string): Promise<FixtureBundle[]> {
    const items = await this.get<AfFixtureItem>('/fixtures', { date, timezone: 'UTC' });
    return this.keep(items).map(mapFixture);
  }

  async liveFixtures(): Promise<FixtureBundle[]> {
    // One request returns every live match with its events.
    const items = await this.get<AfFixtureItem>('/fixtures', { live: this.opts.leagues.length ? this.opts.leagues.join('-') : 'all' });
    return this.keep(items).map(mapFixture);
  }

  async fixtureDetails(externalIds: string[]): Promise<FixtureBundle[]> {
    const out: FixtureBundle[] = [];
    for (let i = 0; i < externalIds.length; i += IDS_PER_CALL) {
      const batch = externalIds.slice(i, i + IDS_PER_CALL);
      const items = await this.get<AfFixtureItem>('/fixtures', { ids: batch.join('-') });
      out.push(...items.map(mapFixture));
    }
    return out;
  }

  async standings(competitionExternalId: string, seasonYear: number): Promise<StandingsBundle[]> {
    const items = await this.get<AfStandingsItem>('/standings', { league: competitionExternalId, season: seasonYear });
    return items.map(mapStandings);
  }

  async teamLastFixtures(teamExternalId: string, n: number): Promise<FixtureBundle[]> {
    const items = await this.get<AfFixtureItem>('/fixtures', { team: teamExternalId, last: n, timezone: 'UTC' });
    return items.map(mapFixture);
  }

  async headToHead(teamA: string, teamB: string, n: number): Promise<FixtureBundle[]> {
    const items = await this.get<AfFixtureItem>('/fixtures/headtohead', { h2h: `${teamA}-${teamB}`, last: n, timezone: 'UTC' });
    return items.map(mapFixture);
  }

  async teamProfile(teamExternalId: string): Promise<TeamProfile> {
    const [info] = await this.get<AfTeamInfo>('/teams', { id: teamExternalId });
    if (!info) throw new Error(`team ${teamExternalId} not found`);
    const [squad] = await this.get<AfSquad>('/players/squads', { team: teamExternalId });
    return mapTeamProfile(info, squad);
  }

  async teamTransfers(teamExternalId: string): Promise<TransferRecord[]> {
    return mapTransfers(await this.get<AfTransfers>('/transfers', { team: teamExternalId }));
  }

  async teamInjuries(teamExternalId: string, seasonYear: number): Promise<InjuryRecord[]> {
    return mapInjuries(await this.get<AfInjury>('/injuries', { team: teamExternalId, season: seasonYear }));
  }

  async leaguePlayerStats(competitionExternalId: string, seasonYear: number, page: number) {
    const { items, totalPages } = await this.getPages<AfPlayerStatsItem>('/players', { league: competitionExternalId, season: seasonYear }, page);
    return { rows: items.flatMap(mapPlayerSeasons), totalPages };
  }

  async playerProfile(playerExternalId: string, seasonYear: number): Promise<{ player: Player; seasons: PlayerSeasonStats[]; trophies: TrophyRecord[]; transfers: TransferRecord[] }> {
    const [item] = await this.get<AfPlayerStatsItem>('/players', { id: playerExternalId, season: seasonYear });
    if (!item) throw new Error(`player ${playerExternalId} has no data for ${seasonYear}`);
    const seasons = mapPlayerSeasons(item);
    const [trophies, transfers] = await Promise.all([
      this.get<AfTrophy>('/trophies', { player: playerExternalId }),
      this.get<AfTransfers>('/transfers', { player: playerExternalId }),
    ]);
    return { player: seasons[0]?.player ?? mapPlayer(item.player, null), seasons, trophies: mapTrophies(trophies), transfers: mapTransfers(transfers) };
  }

  async competitionFixtures(competitionExternalId: string, seasonYear: number): Promise<FixtureBundle[]> {
    return (await this.get<AfFixtureItem>('/fixtures', { league: competitionExternalId, season: seasonYear, timezone: 'UTC' })).map(mapFixture);
  }
}
