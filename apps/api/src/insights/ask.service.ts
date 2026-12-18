import { HttpException, HttpStatus, Inject, Injectable, Logger, Optional } from '@nestjs/common';
import type Anthropic from '@anthropic-ai/sdk';
import type Redis from 'ioredis';
import { entitlementsFor } from '@pitchside/core';
import type { User } from '@prisma/client';
import { CONFIG, type AppConfig } from '../config';
import { REDIS } from '../common/redis';
import { AI_MESSAGES, FALLBACK, LANG_NAMES, describeAiError, textOf, type MessagesApi } from './ai';

export interface AskTurn { role: 'user' | 'assistant'; text: string }
export interface AskSource { kind: 'team' | 'player' | 'competition' | 'fixture'; id: string; name: string }
export interface AskAnswer { answer: string | null; sources: AskSource[]; remaining: number | null; disabled?: boolean }

export const ASK_SYSTEM = `You are "Ask Pitchside", the stats assistant inside the Pitchside football app.

Answer questions about matches, teams, players, leagues, tables and statistics using only the results of your tools, which read Pitchside's own database. Never use outside knowledge for facts, numbers, results or dates: if the tools do not have it, say plainly that Pitchside doesn't have that data.

How to work:
- Find ids with search first, unless an earlier tool result already gave them. Call independent tools in the same turn.
- League-wide questions: list_competitions, then competition_table or stat_leaders.
- Keep answers short: one to four sentences, or a short list for rankings (at most 10 rows). Give the numbers.
- Answer in the user's language. No betting advice. Don't mention tools, ids or JSON.`;

const id = { type: 'string', description: 'Pitchside id from search or another tool result' } as const;
const obj = (properties: Record<string, unknown>, required: string[]) => ({ type: 'object' as const, properties, required, additionalProperties: false });

/** Read-only tools over the public API. Kept in a fixed order so the prompt prefix stays cacheable. */
export const ASK_TOOLS: Anthropic.Beta.BetaTool[] = [
  { name: 'search', description: 'Find teams, players, competitions and coaches by name (typo-tolerant). Returns ids.', strict: true, input_schema: obj({ query: { type: 'string' } }, ['query']) },
  { name: 'list_competitions', description: 'All competitions Pitchside covers, with ids and type (league or cup).', strict: true, input_schema: obj({}, []) },
  { name: 'competition_table', description: 'Current league table: rank, played, won, drawn, lost, goals, points, form.', strict: true, input_schema: obj({ competition_id: id }, ['competition_id']) },
  { name: 'stat_leaders', description: "A competition's top players this season for goals, assists, goals + assists, average rating, clean sheets and yellow cards.", strict: true, input_schema: obj({ competition_id: id }, ['competition_id']) },
  { name: 'team', description: "A team's overview: next match, recent form, league position, season record, coach, venue, squad.", strict: true, input_schema: obj({ team_id: id }, ['team_id']) },
  { name: 'team_fixtures', description: "A team's recent results and upcoming fixtures.", strict: true, input_schema: obj({ team_id: id }, ['team_id']) },
  { name: 'player', description: "A player's profile, season totals, per-90 numbers with percentiles against same-position players, match ratings and career.", strict: true, input_schema: obj({ player_id: id }, ['player_id']) },
  { name: 'compare_players', description: 'Side-by-side per-90 numbers and percentiles for 2 or 3 players.', strict: true, input_schema: obj({ player_ids: { type: 'array', items: id } }, ['player_ids']) },
  { name: 'match', description: 'One match: score, status, events (goals, cards, subs), lineups with ratings, team stats.', strict: true, input_schema: obj({ fixture_id: id }, ['fixture_id']) },
  { name: 'fixtures_on', description: 'All matches on one day (UTC), grouped by competition.', strict: true, input_schema: obj({ date: { type: 'string', description: 'YYYY-MM-DD' } }, ['date']) },
];

const MAX_STEPS = 8;
const MAX_RESULT_CHARS = 14_000;
const DROP_KEYS = new Set(['logoUrl', 'photoUrl', 'imageUrl', 'updatedAt', 'grid', 'venueId', 'seasonId', 'penaltyScore', 'aggregateScore', 'halfTimeScore', 'code']);
const enc = encodeURIComponent;

/** Smaller JSON for the model: drops images and bookkeeping fields, rounds long decimals. */
export function compact(value: unknown, maxChars = MAX_RESULT_CHARS): string {
  const json = JSON.stringify(value, (k, v) => (DROP_KEYS.has(k) || v === null ? undefined : typeof v === 'number' && !Number.isInteger(v) ? Math.round(v * 100) / 100 : v));
  return json.length > maxChars ? `${json.slice(0, maxChars)}… (truncated)` : json;
}

@Injectable()
export class AskService {
  private readonly log = new Logger('Ask');

  constructor(
    @Inject(CONFIG) private readonly cfg: AppConfig,
    @Inject(REDIS) private readonly redis: Redis,
    @Optional() @Inject(AI_MESSAGES) private readonly ai: MessagesApi | null,
  ) {}

  /** Calls the API's own public endpoints, so answers use the same data and caches as the app. */
  async callTool(name: string, input: Record<string, unknown>): Promise<unknown> {
    const s = (k: string) => { const v = input[k]; if (typeof v !== 'string' || !v.trim() || v.length > 100) throw new Error(`missing ${k}`); return v.trim(); };
    const path = (() => {
      switch (name) {
        case 'search': return `/v1/search?q=${enc(s('query'))}`;
        case 'list_competitions': return '/v1/competitions';
        case 'competition_table': return `/v1/competitions/${enc(s('competition_id'))}/standings`;
        case 'stat_leaders': return `/v1/competitions/${enc(s('competition_id'))}/leaders`;
        case 'team': return `/v1/teams/${enc(s('team_id'))}`;
        case 'team_fixtures': return `/v1/teams/${enc(s('team_id'))}/fixtures`;
        case 'player': return `/v1/players/${enc(s('player_id'))}`;
        case 'compare_players': {
          const ids = Array.isArray(input.player_ids) ? input.player_ids.filter((x): x is string => typeof x === 'string').slice(0, 3) : [];
          if (ids.length < 2) throw new Error('need 2 or 3 player ids');
          return `/v1/players/compare?ids=${ids.map(enc).join(',')}`;
        }
        case 'match': return `/v1/fixtures/${enc(s('fixture_id'))}`;
        case 'fixtures_on': { const d = s('date'); if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) throw new Error('date must be YYYY-MM-DD'); return `/v1/fixtures?date=${d}`; }
        default: throw new Error(`unknown tool ${name}`);
      }
    })();
    const res = await fetch(`http://127.0.0.1:${this.cfg.port}${path}`, { signal: AbortSignal.timeout(20_000) });
    if (res.status === 404) return { error: 'not found' };
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  }

  private async useQuota(user: User): Promise<number | null> {
    const ent = entitlementsFor(user.proUntil);
    const limit = ent.askPerDay ?? this.cfg.ai.askPerDayPro;
    const key = `ask:${user.id}:${new Date().toISOString().slice(0, 10)}`;
    const n = await this.redis.incr(key);
    if (n === 1) await this.redis.expire(key, 26 * 3600);
    if (n > limit) {
      throw new HttpException({ statusCode: 429, message: ent.plan === 'free' ? `Free accounts can ask ${limit} questions a day. Pitchside Pro has no daily limit.` : 'Daily limit reached. Try again tomorrow.', upgrade: ent.plan === 'free' }, HttpStatus.TOO_MANY_REQUESTS);
    }
    return ent.askPerDay == null ? null : limit - n;
  }

  async ask(user: User, question: string, history: AskTurn[], lang: string): Promise<AskAnswer> {
    const q = question.trim().slice(0, 500);
    if (!q) throw new HttpException('Ask a question', HttpStatus.BAD_REQUEST);
    if (!this.ai) {
      // Without an AI provider, still help: show what the search matches.
      const found = await this.callTool('search', { query: q }).catch(() => null) as { hits?: { kind: string; id: string; name: string }[] } | null;
      const sources: AskSource[] = (found?.hits ?? [])
        .filter((h): h is { kind: AskSource['kind']; id: string; name: string } => h.kind === 'team' || h.kind === 'player' || h.kind === 'competition')
        .slice(0, 6).map((h) => ({ kind: h.kind, id: h.id, name: h.name }));
      return { answer: null, sources, remaining: null, disabled: true };
    }
    const remaining = await this.useQuota(user);

    const today = new Date().toISOString().slice(0, 10);
    const messages: Anthropic.Beta.BetaMessageParam[] = [
      ...history.filter((t) => t.text?.trim()).slice(-8).map((t): Anthropic.Beta.BetaMessageParam => ({ role: t.role === 'assistant' ? 'assistant' : 'user', content: t.text.slice(0, 2000) })),
      { role: 'user', content: `Today is ${today}. Answer in ${LANG_NAMES[lang] ?? 'English'}.\n\n${q}` },
    ];
    if (messages[0].role !== 'user') messages.shift();
    const sources = new Map<string, AskSource>();

    try {
      for (let step = 0; step < MAX_STEPS; step++) {
        const res = await this.ai.create({
          model: this.cfg.ai.model,
          max_tokens: 8000,
          ...FALLBACK,
          output_config: { effort: 'medium' },
          system: [{ type: 'text', text: ASK_SYSTEM, cache_control: { type: 'ephemeral' } }],
          tools: ASK_TOOLS,
          messages,
        });
        if (res.stop_reason === 'refusal') return { answer: lang === 'es' ? 'No puedo ayudar con esa pregunta.' : "I can't help with that one.", sources: [], remaining };
        const calls = res.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === 'tool_use');
        if (res.stop_reason !== 'tool_use' || !calls.length) {
          return { answer: textOf(res) || (lang === 'es' ? 'No encontré una respuesta.' : "I couldn't find an answer."), sources: [...sources.values()].slice(0, 6), remaining };
        }
        messages.push({ role: 'assistant', content: res.content });
        const results = await Promise.all(calls.map(async (c): Promise<Anthropic.Beta.BetaToolResultBlockParam> => {
          try {
            const out = await this.callTool(c.name, c.input as Record<string, unknown>);
            collectSources(c.name, out, sources);
            return { type: 'tool_result', tool_use_id: c.id, content: compact(out) };
          } catch (e) {
            return { type: 'tool_result', tool_use_id: c.id, content: `Error: ${(e as Error).message}`, is_error: true };
          }
        }));
        messages.push({ role: 'user', content: results });
      }
      return { answer: lang === 'es' ? 'La pregunta necesitaba demasiados pasos. Prueba a concretarla.' : 'That needed too many steps. Try a more specific question.', sources: [...sources.values()].slice(0, 6), remaining };
    } catch (e) {
      this.log.warn(`ask failed: ${describeAiError(e)}`);
      throw new HttpException('The assistant is unavailable right now. Try again in a moment.', HttpStatus.SERVICE_UNAVAILABLE);
    }
  }
}

/** Remembers the entities a tool returned so the app can link to them under the answer. */
export function collectSources(tool: string, out: unknown, into: Map<string, AskSource>) {
  const add = (kind: AskSource['kind'], idv: unknown, name: unknown) => {
    if (typeof idv === 'string' && typeof name === 'string' && !into.has(`${kind}:${idv}`)) into.set(`${kind}:${idv}`, { kind, id: idv, name });
  };
  const o = out as Record<string, any>;
  if (!o || typeof o !== 'object') return;
  if (tool === 'team' && o.team) add('team', o.team.id, o.team.name);
  if (tool === 'player' && o.player) add('player', o.player.id, o.player.name);
  if (tool === 'match' && o.fixture) add('fixture', o.fixture.id, `${o.fixture.homeTeam?.name} – ${o.fixture.awayTeam?.name}`);
  if ((tool === 'competition_table' || tool === 'stat_leaders') && o.competition) add('competition', o.competition.id, o.competition.name);
}
