import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import type Redis from 'ioredis';
import type { Prisma } from '@prisma/client';
import { ALERT_CHANNEL, buildNameIndex, classifyTransfer, reliabilityFor, tagText, type AlertSignal, type NameIndex, type NewsArticle } from '@pitchside/core';
import { PrismaService } from '../common/prisma.service';
import { REDIS } from '../common/redis';
import { CONFIG, type AppConfig } from '../config';
import { MockNewsSource } from './mock-news.source';
import { RssSource, type NewsSource, type RawArticle } from './sources';

type ArticleRow = Prisma.NewsArticleGetPayload<{ include: { tags: true } }>;

export const toArticle = (a: ArticleRow): NewsArticle => ({
  id: a.id, url: a.url, title: a.title, summary: a.summary, imageUrl: a.imageUrl, source: a.source, lang: a.lang,
  publishedAt: a.publishedAt.toISOString(), kind: a.kind as NewsArticle['kind'], transferStatus: a.transferStatus as NewsArticle['transferStatus'],
  reliability: a.reliability as NewsArticle['reliability'], tags: a.tags.map((t) => ({ kind: t.kind as 'team', id: t.entityId, name: t.name })),
});

/** Pulls articles from every configured source, classifies and tags them. */
@Injectable()
export class NewsService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('News');
  private readonly sources: NewsSource[];
  private index: { built: number; idx: NameIndex } | null = null;
  private timer: NodeJS.Timeout | null = null;

  constructor(private readonly db: PrismaService, @Inject(REDIS) private readonly redis: Redis, @Inject(CONFIG) private readonly cfg: AppConfig) {
    this.sources = [...cfg.news.feeds.map((f) => new RssSource(f)), ...(cfg.news.mock ? [new MockNewsSource(db)] : [])];
  }

  onModuleInit() {
    if (!this.cfg.ingestEnabled || !this.sources.length) return;
    const run = () => void this.refresh().catch((e) => this.log.warn(`refresh failed: ${(e as Error).message}`));
    setTimeout(run, 5_000).unref();
    this.timer = setInterval(run, this.cfg.news.refreshMinutes * 60_000);
  }
  onModuleDestroy() { if (this.timer) clearInterval(this.timer); }

  get sourceNames() { return this.sources.map((s) => s.name); }

  private async nameIndex(): Promise<NameIndex> {
    if (this.index && Date.now() - this.index.built < 3_600_000) return this.index.idx;
    const [teams, comps, players] = await Promise.all([
      this.db.team.findMany({ select: { id: true, name: true, shortName: true } }),
      this.db.competition.findMany({ select: { id: true, name: true } }),
      // Full names only (filtered below): surnames alone are too ambiguous.
      this.db.player.findMany({ select: { id: true, name: true } }),
    ]);
    const idx = buildNameIndex([
      ...teams.map((t) => ({ kind: 'team' as const, id: t.id, name: t.name, aliases: t.shortName.length >= 6 ? [t.shortName] : [] })),
      ...comps.map((c) => ({ kind: 'competition' as const, id: c.id, name: c.name })),
      ...players.filter((p) => p.name.includes(' ')).map((p) => ({ kind: 'player' as const, id: p.id, name: p.name })),
    ]);
    this.index = { built: Date.now(), idx };
    return idx;
  }

  /** Fetches every source; returns how many new articles were stored. */
  async refresh(): Promise<number> {
    const lock = await this.redis.set('news:refresh:lock', '1', 'EX', 120, 'NX');
    if (!lock) return 0;
    try {
      const raw = (await Promise.all(this.sources.map((s) => s.fetch()))).flat();
      if (!raw.length) return 0;
      const known = new Set((await this.db.newsArticle.findMany({ where: { url: { in: raw.map((r) => r.url) } }, select: { url: true } })).map((a) => a.url));
      const fresh = raw.filter((r) => !known.has(r.url));
      const idx = await this.nameIndex();
      let added = 0;
      for (const r of fresh) {
        const id = await this.store(r, idx);
        if (!id) continue;
        added++;
        if (Date.now() - r.publishedAt.getTime() < 2 * 3_600_000) {
          await this.redis.publish(ALERT_CHANNEL, JSON.stringify({ kind: 'news', articleId: id } satisfies AlertSignal));
        }
      }
      if (added) this.log.log(`${added} new article(s) from ${this.sources.length} source(s)`);
      return added;
    } finally {
      await this.redis.del('news:refresh:lock');
    }
  }

  private async store(r: RawArticle, idx: NameIndex): Promise<string | null> {
    const status = classifyTransfer(r.title, r.summary ?? '');
    const tags = tagText(`${r.title}. ${r.summary ?? ''}`, idx);
    try {
      const a = await this.db.newsArticle.create({
        data: {
          url: r.url, title: r.title, summary: r.summary, imageUrl: r.imageUrl, source: r.source, lang: r.lang, publishedAt: r.publishedAt,
          kind: status ? 'transfer' : 'news', transferStatus: status, reliability: reliabilityFor(r.tier, status),
          tags: { create: tags.map((t) => ({ kind: t.kind, entityId: t.id, name: t.name })) },
        },
      });
      return a.id;
    } catch { return null; } // lost a race on the unique url
  }
}
