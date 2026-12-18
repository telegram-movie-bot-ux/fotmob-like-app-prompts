import { hasScore, isLive, matchClock, type Feed } from '@pitchside/core';

/** What the home-screen widgets, the watch apps and the iOS widget read: one match to show. */
export interface WidgetMatch {
  id: string; competition: string; home: string; away: string; homeCode: string; awayCode: string;
  homeScore: number | null; awayScore: number | null; live: boolean; clock: string; kickoff: string;
}
export interface WidgetSnapshot { updatedAt: string; match: WidgetMatch | null; hideScores: boolean }
export const SNAPSHOT_KEY = 'pitchside:widget';

const code = (t: { code: string | null; name: string }) => t.code ?? t.name.slice(0, 3).toUpperCase();

/** A live match of yours first, otherwise the next one, otherwise the latest result. */
export function buildSnapshot(feed: Feed, hideScores: boolean, timeZone?: string): WidgetSnapshot {
  const f = feed.live[0] ?? feed.upcoming[0] ?? feed.results[0] ?? null;
  return {
    updatedAt: new Date().toISOString(), hideScores,
    match: f && {
      id: f.id, competition: f.competitionName, home: f.homeTeam.name, away: f.awayTeam.name, homeCode: code(f.homeTeam), awayCode: code(f.awayTeam),
      homeScore: hasScore(f) ? f.score.home : null, awayScore: hasScore(f) ? f.score.away : null,
      live: isLive(f.status), clock: matchClock(f, undefined, timeZone), kickoff: f.kickoff,
    },
  };
}
