import type {
  InjuryRecord, Player, PlayerSeasonStats, Position, TeamProfile, TransferRecord, TrophyRecord,
  Competition, Fixture, Lineup, LineupPlayer, MatchEvent, MatchStatus, Season, StandingRow, Team,
  TeamMatchStat, Venue,
} from '@pitchside/core';
import type { FixtureBundle, FootballProvider, ProviderBudget, StandingsBundle } from '../football-provider';

/**
 * A deterministic match simulator with fictional leagues and clubs, so the
 * whole stack (ingest, diffs, WebSockets, apps) runs without an API key.
 * Today's matches are spread around server start so some are always live.
 * MOCK_SPEED=10 makes a match last ~10 real minutes.
 */

function rng(seed: string) {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) { h = Math.imul(h ^ seed.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
  return () => {
    h = Math.imul(h ^ (h >>> 16), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
}
const pick = <T,>(r: () => number, a: readonly T[]) => a[Math.floor(r() * a.length)];
const int = (r: () => number, lo: number, hi: number) => lo + Math.floor(r() * (hi - lo + 1));

const LEAGUES: { id: string; name: string; country: string; type: Competition['type']; gender?: 'WOMEN'; clubs: string[] }[] = [
  { id: 'nl1', name: 'Northland Premier Division', country: 'Northland', type: 'LEAGUE', clubs: ['Harbor City', 'Ironvale United', 'Kingsmoor', 'Redcliff Rovers', 'Ashford Athletic', 'Bramblegate', 'Port Wexley', 'Stonebridge FC'] },
  { id: 'sl1', name: 'Solaria Liga Mayor', country: 'Solaria', type: 'LEAGUE', clubs: ['Real Ventoso', 'Atlético Marisol', 'CD Puerto Alto', 'Sporting Vallecruz', 'Unión Arenas', 'Deportivo Sierra', 'CF Lunaroja', 'Racing Costa'] },
  { id: 'ec1', name: 'Continental Champions Cup', country: 'Continental', type: 'CUP', clubs: ['Harbor City', 'Real Ventoso', 'Volkberg 04', 'Olympique Lumière', 'Ironvale United', 'Atlético Marisol', 'AC Torrevia', 'Dynamo Kestrel'] },
  { id: 'nw1', name: 'Northland Women\'s League', country: 'Northland', type: 'LEAGUE', gender: 'WOMEN', clubs: ['Harbor City W', 'Kingsmoor W', 'Ashford W', 'Port Wexley W', 'Redcliff W', 'Bramblegate W'] },
];

const FIRST = ['Leo', 'Marco', 'Tomas', 'Kai', 'Elias', 'Noah', 'Rafael', 'Jonas', 'Mateo', 'Ilya', 'Sami', 'Theo', 'Luca', 'Arno', 'Dario', 'Felix', 'Hugo', 'Ivan', 'Jules', 'Omar'];
const FIRST_W = ['Ava', 'Lena', 'Maya', 'Sofia', 'Nora', 'Iris', 'Clara', 'Elin', 'Mila', 'Zoe', 'Ines', 'Freya', 'Lucia', 'Ada', 'Vera', 'Lea'];
const LAST = ['Varga', 'Okafor', 'Lindqvist', 'Moreau', 'Castell', 'Brandt', 'Novak', 'Haddad', 'Ferreira', 'Kowal', 'Rinaldi', 'Sato', 'Mbeki', 'Duarte', 'Holm', 'Petrov', 'Quist', 'Adler', 'Bianchi', 'Torres', 'Yilmaz', 'Keane', 'Oduya', 'Laurent'];

const FORMATION_433 = ['1:1', '2:4', '2:3', '2:2', '2:1', '3:3', '3:2', '3:1', '4:3', '4:2', '4:1'];
const POSITIONS: LineupPlayer['position'][] = ['GK', 'DF', 'DF', 'DF', 'DF', 'MF', 'MF', 'MF', 'FW', 'FW', 'FW'];

const slug = (s: string) => s.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

function team(name: string): Team {
  return { id: slug(name), name, shortName: name.length > 14 ? name.slice(0, 13) + '.' : name, code: name.replace(/[^A-Z]/g, '').slice(0, 3).padEnd(3, name[1]?.toUpperCase() ?? 'X'), logoUrl: null, country: null, isNational: false, venueId: `v-${slug(name)}` };
}

function squad(t: Team, women: boolean): { id: string; name: string; number: number; position: LineupPlayer['position'] }[] {
  const r = rng(`squad:${t.id}`);
  return Array.from({ length: 18 }, (_, i) => ({
    id: `${t.id}-p${i + 1}`,
    name: `${pick(r, women ? FIRST_W : FIRST)} ${pick(r, LAST)}`,
    number: i === 0 ? 1 : i < 11 ? i + 1 : i + 3,
    position: i < 11 ? POSITIONS[i] : (['GK', 'DF', 'MF', 'MF', 'FW', 'DF', 'FW'] as const)[i - 11],
  }));
}

const competition = (l: (typeof LEAGUES)[number], i: number): Competition => ({
  id: l.id, name: l.name, type: l.type, country: { code: null, name: l.country, flagUrl: null }, logoUrl: null,
  gender: l.gender ?? 'MEN', isYouth: false, priority: l.type === 'CUP' ? 5 : 10 + i,
});

interface Plan { fixture: Omit<Fixture, 'status' | 'minute' | 'addedMinute' | 'score' | 'halfTimeScore' | 'updatedAt'>; comp: Competition; added1: number; added2: number; goals: { min: number; team: 0 | 1; scorer: number; assist: number | null; kind: 'GOAL' | 'PENALTY_GOAL' | 'OWN_GOAL' }[]; cards: { min: number; team: 0 | 1; player: number; red: boolean }[]; subs: { min: number; team: 0 | 1; off: number; on: number }[]; women: boolean }

/** Virtual "minutes since kickoff" -> match state. */
function clock(t: number, added1: number, added2: number): { status: MatchStatus; minute: number | null; added: number | null; playedTo: number } {
  if (t < 0) return { status: 'SCHEDULED', minute: null, added: null, playedTo: 0 };
  if (t < 45 + added1) { const m = Math.floor(t) + 1; return m > 45 ? { status: 'LIVE_1H', minute: 45, added: m - 45, playedTo: 45 + (m - 45) / 100 } : { status: 'LIVE_1H', minute: m, added: null, playedTo: m }; }
  const ht = 45 + added1;
  if (t < ht + 15) return { status: 'HALF_TIME', minute: 45, added: null, playedTo: 45.99 };
  const s = t - ht - 15;
  if (s < 45 + added2) { const m = 46 + Math.floor(s); return m > 90 ? { status: 'LIVE_2H', minute: 90, added: m - 90, playedTo: 90 + (m - 90) / 100 } : { status: 'LIVE_2H', minute: m, added: null, playedTo: m }; }
  return { status: 'FINISHED', minute: 90, added: null, playedTo: 999 };
}

export class MockProvider implements FootballProvider {
  readonly name = 'mock';
  private readonly anchor: number;

  constructor(private readonly speed = 1, private readonly realNow: () => number = Date.now, anchor?: number) {
    this.anchor = anchor ?? Math.floor(this.realNow() / 300_000) * 300_000;
  }

  budget(): ProviderBudget { return { remainingToday: null, maxPerDay: null }; }

  /** Simulated wall clock: runs `speed` times faster than real time after the anchor. */
  now(): number { return this.anchor + (this.realNow() - this.anchor) * this.speed; }

  private day(ms: number) { return new Date(ms).toISOString().slice(0, 10); }

  private plans(date: string): Plan[] {
    const today = this.day(this.anchor);
    const r = rng(`day:${date}`);
    const out: Plan[] = [];
    // Offsets (minutes from anchor) for today's matches, so there's always a mix of FT / live / upcoming.
    const todayOffsets = [-160, -115, -75, -50, -30, -12, -3, 10, 25, 50, 90, 140, 200, 260];
    let k = 0;
    LEAGUES.forEach((l, li) => {
      const comp = competition(l, li);
      const clubs = [...l.clubs].sort(() => r() - 0.5);
      const women = l.gender === 'WOMEN';
      for (let i = 0; i + 1 < clubs.length; i += 2) {
        const home = team(clubs[i]), away = team(clubs[i + 1]);
        const id = `${l.id}-${date}-${home.id}-${away.id}`;
        let kickoff: number;
        if (date === today) kickoff = this.anchor + todayOffsets[k++ % todayOffsets.length] * 60_000;
        else kickoff = Date.parse(`${date}T00:00:00Z`) + [12.5, 15, 17.5, 20][(i / 2) % 4] * 3_600_000 + li * 900_000;
        const mr = rng(`match:${id}`);
        const goals: Plan['goals'] = [];
        for (const side of [0, 1] as const) {
          const n = Math.min(4, Math.floor(-Math.log(1 - mr()) * (side === 0 ? 1.5 : 1.15)));
          for (let g = 0; g < n; g++) {
            const kindRoll = mr();
            goals.push({ min: int(mr, 2, 90), team: side, scorer: int(mr, 6, 10), assist: mr() < 0.7 ? int(mr, 2, 9) : null, kind: kindRoll < 0.08 ? 'OWN_GOAL' : kindRoll < 0.18 ? 'PENALTY_GOAL' : 'GOAL' });
          }
        }
        const cards: Plan['cards'] = [];
        for (let c = int(mr, 1, 6); c > 0; c--) cards.push({ min: int(mr, 8, 90), team: mr() < 0.5 ? 0 : 1, player: int(mr, 1, 10), red: mr() < 0.06 });
        const subs: Plan['subs'] = [];
        for (const side of [0, 1] as const) {
          const offPool = [5, 6, 7, 8, 9, 10].sort(() => mr() - 0.5); // three different outfield players come off
          for (let s = 0; s < 3; s++) subs.push({ min: int(mr, 55, 85), team: side, off: offPool[s], on: 11 + s });
        }
        out.push({
          comp, women, added1: int(mr, 1, 4), added2: int(mr, 2, 6), goals, cards, subs,
          fixture: {
            id, competitionId: comp.id, seasonId: `${comp.id}:2026`, round: comp.type === 'CUP' ? 'Quarter-finals' : `Matchday ${int(r, 10, 20)}`,
            kickoff: new Date(kickoff).toISOString(), homeTeam: home, awayTeam: away,
            penaltyScore: { home: null, away: null }, aggregateScore: null, venueId: home.venueId, referee: `${pick(mr, FIRST)} ${pick(mr, LAST)}`,
          },
        });
      }
    });
    return out;
  }

  private build(p: Plan, detail: boolean): FixtureBundle {
    const t = (this.now() - Date.parse(p.fixture.kickoff)) / 60_000;
    const c = clock(t, p.added1, p.added2);
    const teams = [p.fixture.homeTeam, p.fixture.awayTeam];
    const squads = teams.map((tm) => squad(tm, p.women));
    const played = (min: number) => c.status !== 'SCHEDULED' && min <= c.playedTo;
    const goalsSoFar = p.goals.filter((g) => played(g.min));
    const count = (side: 0 | 1, upTo = 999) => goalsSoFar.filter((g) => g.min <= upTo && (g.kind === 'OWN_GOAL' ? g.team !== side : g.team === side)).length;
    const started = c.status !== 'SCHEDULED';
    const fixture: Fixture = {
      ...p.fixture,
      status: c.status, minute: c.minute, addedMinute: c.added,
      score: started ? { home: count(0), away: count(1) } : { home: null, away: null },
      halfTimeScore: c.status !== 'LIVE_1H' && c.playedTo > 45 ? { home: count(0, 45.99), away: count(1, 45.99) } : { home: null, away: null },
      updatedAt: new Date().toISOString(),
    };
    const venue: Venue = { id: p.fixture.venueId!, name: `${p.fixture.homeTeam.name} Arena`, city: p.fixture.homeTeam.name.split(' ')[0], capacity: 20000 + (p.fixture.homeTeam.id.length * 1717) % 40000, imageUrl: null };
    const season: Season = { id: `${p.comp.id}:2026`, competitionId: p.comp.id, year: 2026, label: '2026/27', isCurrent: true, startDate: null, endDate: null };
    const bundle: FixtureBundle = { competition: p.comp, season, venue, fixture };
    if (!started) return bundle;

    const ev: MatchEvent[] = [];
    const mk = (type: MatchEvent['type'], min: number, side: 0 | 1, pl: number, rel: number | null, i: number, detail: string | null): MatchEvent => {
      const minute = min > 90 ? 90 : min > 45 && min < 46 ? 45 : Math.floor(min);
      return {
        id: `${p.fixture.id}-${type}-${i}`, fixtureId: p.fixture.id, type, minute, addedMinute: null, teamId: teams[side].id,
        playerId: squads[side][pl].id, playerName: squads[side][pl].name,
        relatedPlayerId: rel != null ? squads[side][rel].id : null, relatedPlayerName: rel != null ? squads[side][rel].name : null, detail,
      };
    };
    p.goals.forEach((g, i) => { if (played(g.min)) {
      if (g.kind === 'OWN_GOAL') { const other = (1 - g.team) as 0 | 1; ev.push(mk('OWN_GOAL', g.min, other, int(rng(`og${i}`), 2, 5), null, i, 'Own goal')); }
      else ev.push(mk(g.kind, g.min, g.team, g.scorer, g.kind === 'GOAL' ? g.assist : null, i, g.kind === 'PENALTY_GOAL' ? 'Penalty' : null));
    } });
    p.cards.forEach((cd, i) => { if (played(cd.min)) ev.push(mk(cd.red ? 'RED_CARD' : 'YELLOW_CARD', cd.min, cd.team, cd.player, null, i, null)); });
    p.subs.forEach((s, i) => { if (played(s.min)) ev.push(mk('SUBSTITUTION', s.min, s.team, s.off, s.on, i, null)); });
    ev.sort((a, b) => a.minute - b.minute);
    bundle.events = ev;

    if (detail) {
      const progress = Math.min(1, c.playedTo / 90);
      const sr = rng(`stats:${p.fixture.id}`);
      const poss = int(sr, 38, 62);
      bundle.stats = [0, 1].map((side) => {
        const shots = Math.round((int(sr, 8, 18) + count(side as 0 | 1) * 2) * progress);
        const onT = Math.min(shots, Math.round(shots * (0.3 + sr() * 0.2)) + count(side as 0 | 1));
        const passes = Math.round((side ? 100 - poss : poss) * 9 * progress);
        const acc = int(sr, 74, 90);
        const s: TeamMatchStat = { fixtureId: p.fixture.id, teamId: teams[side].id, stats: {
          possession: side ? 100 - poss : poss, shots_total: shots, shots_on_target: onT, shots_off_target: shots - onT,
          corners: Math.round(int(sr, 2, 9) * progress), fouls: Math.round(int(sr, 6, 15) * progress), offsides: Math.round(int(sr, 0, 4) * progress),
          yellow_cards: ev.filter((e) => e.type === 'YELLOW_CARD' && e.teamId === teams[side].id).length,
          red_cards: ev.filter((e) => e.type === 'RED_CARD' && e.teamId === teams[side].id).length,
          saves: Math.max(0, Math.round(int(sr, 1, 6) * progress)), passes_total: passes, passes_accurate: Math.round(passes * acc / 100), pass_accuracy: acc,
          expected_goals: Math.round((count(side as 0 | 1) * 0.6 + sr() * 1.4) * progress * 100) / 100,
        } };
        return s;
      });
      bundle.lineups = [0, 1].map((side): Lineup => {
        const rr = rng(`rating:${p.fixture.id}:${side}`);
        return {
          fixtureId: p.fixture.id, teamId: teams[side].id, formation: '4-3-3', coach: `${pick(rr, FIRST)} ${pick(rr, LAST)}`,
          players: squads[side].map((pl, i) => {
            const scored = ev.filter((e) => e.playerId === pl.id && (e.type === 'GOAL' || e.type === 'PENALTY_GOAL')).length;
            const assisted = ev.filter((e) => e.relatedPlayerId === pl.id && e.type === 'GOAL').length;
            const cameOn = ev.some((e) => e.type === 'SUBSTITUTION' && e.relatedPlayerId === pl.id);
            const base = 6 + rr() * 1.4 + scored * 0.9 + assisted * 0.5;
            return { playerId: pl.id, name: pl.name, number: pl.number, position: pl.position, grid: i < 11 ? FORMATION_433[i] : null,
              rating: i < 11 || cameOn ? Math.min(10, Math.round(base * 10) / 10) : null, isStarter: i < 11 };
          }),
        };
      });
    }
    return bundle;
  }

  async fixturesByDate(date: string): Promise<FixtureBundle[]> {
    return this.plans(date).map((p) => this.build(p, false));
  }

  async liveFixtures(): Promise<FixtureBundle[]> {
    const today = this.day(this.now());
    const dates = new Set([today, this.day(this.anchor)]);
    return [...dates].flatMap((d) => this.plans(d)).map((p) => this.build(p, false))
      .filter((b) => !['SCHEDULED', 'FINISHED'].includes(b.fixture.status));
  }

  async fixtureDetails(ids: string[]): Promise<FixtureBundle[]> {
    const byDate = new Map<string, string[]>();
    for (const id of ids) { const d = id.match(/\d{4}-\d{2}-\d{2}/)?.[0]; if (d) byDate.set(d, [...(byDate.get(d) ?? []), id]); }
    const out: FixtureBundle[] = [];
    for (const [d, list] of byDate) for (const p of this.plans(d)) if (list.includes(p.fixture.id)) out.push(this.build(p, true));
    return out;
  }

  async standings(competitionExternalId: string, seasonYear: number): Promise<StandingsBundle[]> {
    const li = LEAGUES.findIndex((l) => l.id === competitionExternalId);
    if (li < 0 || LEAGUES[li].type !== 'LEAGUE') return [];
    const l = LEAGUES[li];
    const r = rng(`table:${l.id}:${seasonYear}`);
    const rows = l.clubs.map((name) => {
      const played = 15, won = int(r, 2, 11), drawn = int(r, 0, played - won), lost = played - won - drawn;
      const gf = won * 2 + drawn + int(r, 0, 6), ga = lost * 2 + drawn + int(r, 0, 5);
      return { team: team(name), played, won, drawn, lost, goalsFor: gf, goalsAgainst: ga, goalDiff: gf - ga, points: won * 3 + drawn, form: Array.from({ length: 5 }, () => pick(r, ['W', 'D', 'L'])).join('') };
    }).sort((a, b) => b.points - a.points || b.goalDiff - a.goalDiff || b.goalsFor - a.goalsFor);
    const n = rows.length;
    const comp = competition(l, li);
    const season: Season = { id: `${l.id}:${seasonYear}`, competitionId: l.id, year: seasonYear, label: `${seasonYear}/${String(seasonYear + 1).slice(2)}`, isCurrent: true, startDate: null, endDate: null };
    const table: StandingRow[] = rows.map((row, i) => ({
      ...row, competitionId: l.id, seasonId: season.id, group: null, rank: i + 1,
      zone: i < 2 ? 'Continental Champions Cup' : i === 2 ? 'Continental Cup qualifiers' : i >= n - 2 ? 'Relegation' : null,
    }));
    return [{ competition: comp, season, rows: table }];
  }

  /** Walks back day by day through simulated history. */
  private history(match: (p: Plan) => boolean, n: number, maxDays: number): FixtureBundle[] {
    const out: FixtureBundle[] = [];
    const nowMs = this.now();
    for (let d = 0; d < maxDays && out.length < n; d++) {
      const date = this.day(nowMs - d * 86_400_000);
      for (const p of this.plans(date).filter(match).sort((a, b) => b.fixture.kickoff.localeCompare(a.fixture.kickoff))) {
        const b = this.build(p, false);
        if (b.fixture.status === 'FINISHED' && out.length < n) out.push(b);
      }
    }
    return out;
  }

  async teamLastFixtures(teamExternalId: string, n: number): Promise<FixtureBundle[]> {
    return this.history((p) => p.fixture.homeTeam.id === teamExternalId || p.fixture.awayTeam.id === teamExternalId, n, 30);
  }

  async headToHead(a: string, b: string, n: number): Promise<FixtureBundle[]> {
    const ids = new Set([a, b]);
    return this.history((p) => ids.has(p.fixture.homeTeam.id) && ids.has(p.fixture.awayTeam.id) && p.fixture.homeTeam.id !== p.fixture.awayTeam.id, n, 180);
  }

  /* ---------- People (fictional) ---------- */

  private clubLeagues(teamId: string) { return LEAGUES.filter((l) => l.clubs.some((c) => slug(c) === teamId)); }
  private clubName(teamId: string) { for (const l of LEAGUES) for (const c of l.clubs) if (slug(c) === teamId) return c; return null; }
  private allClubs() { return [...new Set(LEAGUES.flatMap((l) => l.clubs))]; }

  private bio(teamId: string, i: number, women: boolean): Player {
    const t = team(this.clubName(teamId) ?? teamId);
    const sq = squad(t, women)[i];
    const r = rng(`bio:${sq.id}`);
    const year = 2026 - int(r, 18, 34);
    return {
      id: sq.id, name: sq.name, firstName: sq.name.split(' ')[0], lastName: sq.name.split(' ').slice(1).join(' '),
      birthDate: `${year}-${String(int(r, 1, 12)).padStart(2, '0')}-${String(int(r, 1, 28)).padStart(2, '0')}`,
      nationality: pick(r, ['Northland', 'Solaria', 'Volkland', 'Lumière', 'Torrevia', 'Kestrelia']),
      heightCm: sq.position === 'GK' ? int(r, 185, 198) : int(r, women ? 158 : 168, women ? 182 : 194), photoUrl: null, position: sq.position,
    };
  }

  private playerSeason(p: Player, teamId: string, comp: Competition, season: number, games: number): PlayerSeasonStats {
    const r = rng(`season:${p.id}:${comp.id}:${season}:${teamId}`);
    const pos = p.position as Position;
    const idx = Number(p.id.split('-p').pop());
    const starter = idx <= 11;
    const apps = starter ? int(r, Math.floor(games * 0.7), games) : int(r, 0, Math.floor(games * 0.6));
    const starts = starter ? Math.max(0, apps - int(r, 0, 2)) : int(r, 0, Math.floor(apps / 3));
    const minutes = starts * int(r, 70, 90) + (apps - starts) * int(r, 10, 30);
    const f = minutes / 90;
    const by = (gk: number, df: number, mf: number, fw: number) => ({ GK: gk, DF: df, MF: mf, FW: fw })[pos] * f * (0.6 + r() * 0.8);
    const shots = Math.round(by(0, 0.6, 1.4, 2.8));
    const goals = Math.min(shots, Math.round(by(0, 0.04, 0.12, 0.45)));
    const passes = Math.round(by(28, 48, 52, 24));
    const duels = Math.round(by(1, 9, 8, 10));
    const dribbles = Math.round(by(0, 0.4, 1.5, 2.5));
    return {
      player: p, team: team(this.clubName(teamId) ?? teamId), competition: comp, season, position: pos,
      appearances: apps, starts, minutes,
      goals, assists: Math.round(by(0, 0.05, 0.15, 0.2)), rating: apps ? Math.round((6.4 + r() * 1.1 + (goals / Math.max(1, f)) * 0.8) * 100) / 100 : null,
      shots, shotsOnTarget: Math.round(shots * (0.3 + r() * 0.2)), keyPasses: Math.round(by(0, 0.4, 1.6, 1.2)), passes,
      passAccuracy: apps ? int(r, pos === 'FW' ? 68 : 76, pos === 'FW' ? 82 : 91) : null,
      tackles: Math.round(by(0, 2.2, 1.9, 0.6)), interceptions: Math.round(by(0, 1.4, 0.9, 0.2)),
      duels, duelsWon: Math.round(duels * (0.4 + r() * 0.25)), dribbles, dribblesWon: Math.round(dribbles * (0.4 + r() * 0.3)),
      yellow: int(r, 0, Math.ceil(apps / 5)), red: r() < 0.05 ? 1 : 0,
      saves: Math.round(by(3, 0, 0, 0)), conceded: Math.round(by(1.2, 0, 0, 0)), cleanSheets: pos === 'GK' ? int(r, 0, Math.floor(starts / 3)) : null,
    };
  }

  async teamProfile(teamExternalId: string): Promise<TeamProfile> {
    const name = this.clubName(teamExternalId);
    if (!name) throw new Error(`unknown team ${teamExternalId}`);
    const t = team(name);
    const women = this.clubLeagues(teamExternalId).some((l) => l.gender === 'WOMEN');
    const r = rng(`club:${t.id}`);
    return {
      team: { ...t, country: this.clubLeagues(t.id)[0]?.country ?? null },
      founded: int(r, 1878, 1975),
      venue: { id: t.venueId!, name: `${name} Arena`, city: name.split(' ')[0], capacity: 20000 + (t.id.length * 1717) % 40000, imageUrl: null },
      coach: `${pick(r, FIRST)} ${pick(r, LAST)}`,
      squad: squad(t, women).map((_, i) => { const p = this.bio(t.id, i, women); return { player: p, number: squad(t, women)[i].number, position: p.position }; }),
    };
  }

  async teamTransfers(teamExternalId: string): Promise<TransferRecord[]> {
    const name = this.clubName(teamExternalId);
    if (!name) return [];
    const women = this.clubLeagues(teamExternalId).some((l) => l.gender === 'WOMEN');
    const others = this.allClubs().filter((c) => c !== name && c.endsWith(' W') === women);
    const r = rng(`transfers:${teamExternalId}`);
    const out: TransferRecord[] = [];
    for (let i = 0; i < 6; i++) {
      const incoming = i % 2 === 0;
      const other = team(pick(r, others));
      const date = new Date(Date.parse('2026-12-01T00:00:00Z') - int(r, 20, 520) * 86_400_000).toISOString().slice(0, 10);
      const p: Player = incoming ? this.bio(teamExternalId, int(r, 1, 17), women)
        : { id: `${teamExternalId}-x${i}`, name: `${pick(r, women ? FIRST_W : FIRST)} ${pick(r, LAST)}`, firstName: null, lastName: null, birthDate: null, nationality: null, heightCm: null, photoUrl: null, position: pick(r, ['DF', 'MF', 'FW'] as const) };
      out.push({ id: `${teamExternalId}:t${i}`, player: p, date, from: incoming ? other : team(name), to: incoming ? team(name) : other, type: pick(r, ['Transfer', 'Loan', 'Free']) });
    }
    return out.sort((a, b) => b.date.localeCompare(a.date));
  }

  async teamInjuries(teamExternalId: string): Promise<InjuryRecord[]> {
    const name = this.clubName(teamExternalId);
    if (!name) return [];
    const women = this.clubLeagues(teamExternalId).some((l) => l.gender === 'WOMEN');
    const r = rng(`injuries:${teamExternalId}:${this.day(this.now())}`);
    return Array.from({ length: int(r, 0, 2) }, (_, i) => {
      const p = this.bio(teamExternalId, int(r, 2, 17), women);
      return { id: `${p.id}:inj${i}`, player: p, team: team(name), date: this.day(this.now() - int(r, 1, 20) * 86_400_000),
        type: r() < 0.2 ? 'Questionable' : 'Missing Fixture', reason: pick(r, ['Hamstring injury', 'Knee injury', 'Ankle injury', 'Illness', 'Suspended', 'Calf injury']) };
    });
  }

  async leaguePlayerStats(competitionExternalId: string, seasonYear: number, _page: number) {
    const li = LEAGUES.findIndex((l) => l.id === competitionExternalId);
    if (li < 0) return { rows: [], totalPages: 1 };
    const l = LEAGUES[li];
    const comp = competition(l, li);
    const games = l.type === 'CUP' ? 6 : 15;
    const rows = l.clubs.flatMap((c) => squad(team(c), l.gender === 'WOMEN').map((_, i) => this.playerSeason(this.bio(slug(c), i, l.gender === 'WOMEN'), slug(c), comp, seasonYear, games)));
    return { rows: rows.filter((x) => x.appearances > 0), totalPages: 1 };
  }

  async playerProfile(playerExternalId: string, seasonYear: number) {
    const m = playerExternalId.match(/^(.+)-p(\d+)$/);
    if (!m) throw new Error(`unknown player ${playerExternalId}`);
    const [, teamId, n] = m;
    const leagues = this.clubLeagues(teamId);
    const women = leagues.some((l) => l.gender === 'WOMEN');
    const player = this.bio(teamId, Number(n) - 1, women);
    const r = rng(`career:${player.id}`);
    const seasons: PlayerSeasonStats[] = leagues.map((l) => this.playerSeason(player, teamId, competition(l, LEAGUES.indexOf(l)), seasonYear, l.type === 'CUP' ? 6 : 15));
    // Earlier seasons, some at another club.
    const others = this.allClubs().filter((c) => slug(c) !== teamId && c.endsWith(' W') === women);
    let club = teamId;
    const transfers: TransferRecord[] = [];
    for (let y = seasonYear - 1; y >= seasonYear - 3; y--) {
      if (r() < 0.35) {
        const prev = slug(pick(r, others));
        transfers.push({ id: `${player.id}:${y}`, player, date: `${y + 1}-07-${String(int(r, 1, 28)).padStart(2, '0')}`, from: team(this.clubName(prev)!), to: team(this.clubName(club)!), type: pick(r, ['Transfer', 'Loan', 'Free']) });
        club = prev;
      }
      const l = this.clubLeagues(club).find((x) => x.type === 'LEAGUE') ?? LEAGUES[0];
      seasons.push(this.playerSeason(player, club, competition(l, LEAGUES.indexOf(l)), y, 30));
    }
    const trophies: TrophyRecord[] = r() < 0.6 ? [{ league: leagues[0]?.name ?? 'League', country: leagues[0]?.country ?? null, season: `${seasonYear - 2}/${String(seasonYear - 1).slice(2)}`, place: pick(r, ['Winner', '2nd Place']) }] : [];
    return { player, seasons: seasons.filter((s) => s.appearances > 0), trophies, transfers };
  }

  async competitionFixtures(competitionExternalId: string): Promise<FixtureBundle[]> {
    const out: FixtureBundle[] = [];
    const nowMs = this.now();
    for (let d = -28; d <= 10; d++) {
      for (const p of this.plans(this.day(nowMs + d * 86_400_000))) if (p.comp.id === competitionExternalId) out.push(this.build(p, false));
    }
    return out;
  }

  /** Competitions this provider knows, for the initial standings sync. */
  static leagueIds(): string[] { return LEAGUES.filter((l) => l.type === 'LEAGUE').map((l) => l.id); }
}
