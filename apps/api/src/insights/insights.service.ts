import { createHash } from 'node:crypto';
import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import type Redis from 'ioredis';
import { insightKindFor, templateInsight, type Insight, type InsightKind, type MatchFacts } from '@pitchside/core';
import { CONFIG, type AppConfig } from '../config';
import { PrismaService } from '../common/prisma.service';
import { REDIS } from '../common/redis';
import { AI_MESSAGES, FALLBACK, LANG_NAMES, describeAiError, textOf, type MessagesApi } from './ai';
import { MatchFactsService } from './match-facts.service';

/** Kept identical between requests so it is served from the prompt cache. */
export const INSIGHT_SYSTEM = `You are Pitchside's football writer. You write short match texts for a live-score app.

Rules:
- Use only the facts inside <facts>. Do not add players, injuries, suspensions, quotes, transfers, managers, weather, odds or any number that is not in the facts. If a fact is missing, leave the topic out.
- "form" lists recent results, oldest first, most recent last (W win, D draw, L loss). "winProbability" comes from Pitchside's own model; call it "our model", not bookmakers.
- Event minutes like "45+2" are stoppage time. OWN_GOAL counts for the other team. SECOND_YELLOW is a sending-off.
- Plain prose: no headings, lists, emoji or markdown. One or two short paragraphs.
- Neutral and lively; no betting advice.`;

const BRIEF: Record<InsightKind, string> = {
  preview: 'Write a match preview of 70-110 words: the stakes from the table, both teams\' form, the head-to-head if given, and what our model expects.',
  live: 'Write a live update of 40-70 words: the score and minute, what has happened so far, and how the match stands now.',
  report: 'Write a match report of 90-140 words: the result, how and when it was decided, standout players, and anything notable in the numbers.',
};

/** Facts that change the text: a new text is written only when one of these changes (kick-off, goals, cards, half-time, full-time, lineups). */
export function factsKey(kind: InsightKind, f: MatchFacts): string {
  const phase = kind === 'preview' ? `${f.home.form}|${f.away.form}|${f.home.position}|${f.away.position}` :
    `${f.status === 'HALF_TIME' ? 'HT' : f.status}|${f.score?.home}-${f.score?.away}|${f.events.length}|${kind === 'report' ? f.playerOfTheMatch?.name : ''}`;
  return createHash('sha1').update(`${kind}|${phase}`).digest('hex').slice(0, 16);
}

@Injectable()
export class InsightsService {
  private readonly log = new Logger('Insights');

  constructor(
    private readonly db: PrismaService,
    private readonly facts: MatchFactsService,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(CONFIG) private readonly cfg: AppConfig,
    @Optional() @Inject(AI_MESSAGES) private readonly ai: MessagesApi | null,
  ) {}

  /** Preview before kick-off, live update while on, report after; cached until the facts change. */
  async forFixture(fixtureId: string, lang: string): Promise<Insight & { facts: MatchFacts }> {
    const { facts } = await this.facts.facts(fixtureId);
    const kind = insightKindFor(facts.status);
    const key = factsKey(kind, facts);
    const found = await this.db.insight.findUnique({ where: { fixtureId_kind_lang_factsKey: { fixtureId, kind, lang, factsKey: key } } });
    if (found) return { kind, lang, text: found.text, source: found.source as Insight['source'], generatedAt: found.createdAt.toISOString(), facts };

    // One writer per match state; others get the template now and the AI text on their next refresh.
    const lock = await this.redis.set(`lock:insight:${fixtureId}:${kind}:${lang}:${key}`, '1', 'EX', 90, 'NX');
    if (!lock) return { kind, lang, text: templateInsight(kind, facts, lang), source: 'template', generatedAt: new Date().toISOString(), facts };

    const written = await this.write(kind, facts, lang);
    const row = await this.db.insight.upsert({
      where: { fixtureId_kind_lang_factsKey: { fixtureId, kind, lang, factsKey: key } },
      create: { fixtureId, kind, lang, factsKey: key, text: written.text, source: written.source, model: written.model },
      update: {},
    });
    return { kind, lang, text: row.text, source: row.source as Insight['source'], generatedAt: row.createdAt.toISOString(), facts };
  }

  async write(kind: InsightKind, facts: MatchFacts, lang: string): Promise<{ text: string; source: 'ai' | 'template'; model: string | null }> {
    const fallback = { text: templateInsight(kind, facts, lang), source: 'template' as const, model: null };
    if (!this.ai) return fallback;
    try {
      const res = await this.ai.create({
        model: this.cfg.ai.model,
        max_tokens: 4000,
        ...FALLBACK,
        output_config: { effort: 'low' },
        system: [{ type: 'text', text: INSIGHT_SYSTEM, cache_control: { type: 'ephemeral' } }],
        messages: [{ role: 'user', content: `<facts>\n${JSON.stringify(facts)}\n</facts>\n\n${BRIEF[kind]} Write in ${LANG_NAMES[lang] ?? 'English'}.` }],
      });
      if (res.stop_reason === 'refusal') { this.log.warn(`declined (${res.stop_details?.category ?? 'no category'}); using template`); return fallback; }
      const text = textOf(res);
      if (!text || res.stop_reason === 'max_tokens') return fallback;
      return { text, source: 'ai', model: res.model };
    } catch (e) {
      this.log.warn(`AI insight failed (${describeAiError(e)}); using template`);
      return fallback;
    }
  }
}
