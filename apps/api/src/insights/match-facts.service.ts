import { Injectable } from '@nestjs/common';
import {
  deservedResult, prematchRates, winProbSeries, LEAGUE_GOAL_AVG,
  type MatchFacts, type MatchRates, type WinProb, type WinProbPoint, type EventFact,
} from '@pitchside/core';
import { PrismaService } from '../common/prisma.service';
import { MatchCenterService, type FullMatch } from '../fixtures/match-center.service';

export interface WinProbability {
  rates: MatchRates;
  now: WinProb;
  prematch: WinProb;
  series: WinProbPoint[];
  /** xG "deserved result"; null unless the provider supplied xG for both teams. */
  deserved: (WinProb & { verdict: 'home' | 'draw' | 'away'; xg: { home: number; away: number } }) | null;
}

const STAT_FACTS: [string, string][] = [
  ['possession', 'Possession'], ['shots_total', 'Shots'], ['shots_on_target', 'Shots on target'], ['big_chances', 'Big chances'],
  ['expected_goals', 'Expected goals (xG)'], ['corners', 'Corners'], ['saves', 'Saves'], ['fouls', 'Fouls'],
];
const SKIP_EVENTS = new Set(['SUBSTITUTION', 'YELLOW_CARD']);

/** Builds the facts the AI may use, and the win-probability model, from our own data. */
@Injectable()
export class MatchFactsService {
  constructor(private readonly db: PrismaService, private readonly mc: MatchCenterService) {}

  /** Scoring rates from this season's table: goals per game for and against, shrunk towards the league average. */
  async rates(m: FullMatch): Promise<MatchRates> {
    const rows = await this.db.standing.findMany({ where: { competitionId: m.fixture.competitionId } });
    const played = rows.reduce((s, r) => s + r.played, 0);
    const avg = played > 0 ? rows.reduce((s, r) => s + r.goalsFor, 0) / played : LEAGUE_GOAL_AVG;
    const rec = (teamId: string) => rows.find((r) => r.teamId === teamId) ?? null;
    return prematchRates(rec(m.fixture.homeTeam.id), rec(m.fixture.awayTeam.id), avg > 0.3 ? avg : LEAGUE_GOAL_AVG);
  }

  async winProbability(m: FullMatch): Promise<WinProbability> {
    const rates = await this.rates(m);
    const series = winProbSeries(m.fixture, m.events, rates);
    const xg = (teamId: string) => m.stats.find((s) => s.teamId === teamId)?.stats.expected_goals;
    const xh = xg(m.fixture.homeTeam.id), xa = xg(m.fixture.awayTeam.id);
    const pick = (p: WinProbPoint): WinProb => ({ home: p.home, draw: p.draw, away: p.away });
    return {
      rates, series,
      prematch: pick(series[0]),
      now: pick(series[series.length - 1]),
      deserved: xh != null && xa != null && m.fixture.status !== 'SCHEDULED' ? { ...deservedResult(xh, xa), xg: { home: xh, away: xa } } : null,
    };
  }

  async facts(id: string): Promise<{ match: FullMatch; facts: MatchFacts; win: WinProbability }> {
    const m = await this.mc.detail(id);
    const f = m.fixture;
    const [win, preview, table] = await Promise.all([
      this.winProbability(m),
      this.mc.preview(f).catch(() => null),
      this.db.standing.findMany({ where: { competitionId: f.competitionId, teamId: { in: [f.homeTeam.id, f.awayTeam.id] } } }),
    ]);
    const side = (teamId: string) => (teamId === f.homeTeam.id ? 'home' : 'away') as 'home' | 'away';
    const sideFacts = (teamId: string, name: string, form: { result: string }[] | undefined) => {
      const r = table.find((t) => t.teamId === teamId);
      return {
        name, form: form?.length ? form.map((e) => e.result).join('') : null,
        position: r?.rank ?? null, points: r?.points ?? null, played: r?.played ?? null, goalsFor: r?.goalsFor ?? null, goalsAgainst: r?.goalsAgainst ?? null,
      };
    };
    const events: EventFact[] = m.events.filter((e) => !SKIP_EVENTS.has(e.type)).map((e) => ({
      minute: e.addedMinute ? `${e.minute}+${e.addedMinute}` : String(e.minute),
      side: side(e.teamId),
      type: e.type,
      player: e.playerName,
      detail: e.type.includes('GOAL') && e.relatedPlayerName ? `assist: ${e.relatedPlayerName}` : e.detail,
    }));
    const statOf = (teamId: string) => m.stats.find((s) => s.teamId === teamId)?.stats ?? {};
    const hs = statOf(f.homeTeam.id) as Record<string, number | undefined>, as = statOf(f.awayTeam.id) as Record<string, number | undefined>;
    const stats = STAT_FACTS.filter(([k]) => hs[k] != null && as[k] != null).map(([k, label]) => ({ label, home: hs[k]!, away: as[k]! }));
    let swing: MatchFacts['biggestSwing'] = null;
    for (let i = 1; i < win.series.length; i++) {
      const change = Math.round((win.series[i].home - win.series[i - 1].home) * 100);
      if (!swing || Math.abs(change) > Math.abs(swing.change)) swing = { minute: win.series[i].minute, change };
    }
    const rated = m.lineups.flatMap((l) => l.players.filter((p) => p.rating != null).map((p) => ({ name: p.name, side: side(l.teamId), rating: p.rating! })))
      .sort((a, b) => b.rating - a.rating).slice(0, 3);
    const potm = m.playerOfTheMatch;
    const facts: MatchFacts = {
      competition: m.competition.name,
      round: f.round,
      kickoff: f.kickoff,
      venue: m.venue?.name ?? null,
      status: f.status,
      minute: f.minute,
      score: f.score.home != null && f.score.away != null && f.status !== 'SCHEDULED' ? { home: f.score.home, away: f.score.away } : null,
      home: sideFacts(f.homeTeam.id, f.homeTeam.name, preview?.form.home),
      away: sideFacts(f.awayTeam.id, f.awayTeam.name, preview?.form.away),
      headToHead: preview && preview.h2h.fixtures.length ? { meetings: preview.h2h.fixtures.length, homeWins: preview.h2h.homeWins, draws: preview.h2h.draws, awayWins: preview.h2h.awayWins } : null,
      events,
      stats,
      winProbability: win.now,
      biggestSwing: swing && swing.change !== 0 ? swing : null,
      playerOfTheMatch: potm?.player.rating != null ? { name: potm.player.name, side: side(potm.teamId), rating: potm.player.rating } : null,
      topRated: rated,
    };
    return { match: m, facts, win };
  }
}
