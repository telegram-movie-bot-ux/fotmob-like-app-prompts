import { Logger } from '@nestjs/common';
import { XMLParser } from 'fast-xml-parser';
import { excerpt } from '@pitchside/core';
import type { NewsFeedConfig } from '../config';

export interface RawArticle {
  url: string;
  title: string;
  summary: string | null;
  imageUrl: string | null;
  publishedAt: Date;
  lang: string;
  source: string;
  tier: 'high' | 'medium' | 'low';
}

export interface NewsSource { readonly name: string; fetch(): Promise<RawArticle[]> }

const text = (v: unknown): string => {
  if (v == null) return '';
  if (typeof v === 'string' || typeof v === 'number') return String(v);
  if (Array.isArray(v)) return text(v[0]);
  if (typeof v === 'object') { const o = v as Record<string, unknown>; return text(o['#text'] ?? o['@_href'] ?? ''); }
  return '';
};
const arr = <T>(v: T | T[] | undefined): T[] => (v == null ? [] : Array.isArray(v) ? v : [v]);

/** Parses RSS 2.0 or Atom. Keeps only headline, a short excerpt, image and link. */
export function parseFeed(xml: string, feed: NewsFeedConfig): RawArticle[] {
  const doc = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@_', textNodeName: '#text', processEntities: true }).parse(xml) as Record<string, any>;
  const items: Record<string, any>[] = doc.rss ? arr(doc.rss.channel?.item) : doc.feed ? arr(doc.feed.entry) : doc['rdf:RDF'] ? arr(doc['rdf:RDF'].item) : [];
  const out: RawArticle[] = [];
  for (const it of items) {
    const atomLink = arr(it.link).find((l: any) => typeof l === 'object' && (!l['@_rel'] || l['@_rel'] === 'alternate'));
    const url = (atomLink ? atomLink['@_href'] : text(it.link) || text(it.guid)).trim();
    const title = excerpt(text(it.title), 200);
    if (!/^https?:\/\//i.test(url) || !title) continue;
    const when = new Date(text(it.pubDate) || text(it.published) || text(it.updated) || text(it['dc:date']));
    const media = arr(it['media:content'])[0] ?? arr(it['media:thumbnail'])[0] ?? arr(it.enclosure).find((e: any) => String(e?.['@_type'] ?? '').startsWith('image'));
    out.push({
      url, title,
      summary: excerpt(text(it.description) || text(it.summary) || text(it['content:encoded']) || text(it.content)),
      imageUrl: media?.['@_url'] && /^https:\/\//.test(media['@_url']) ? media['@_url'] : null,
      publishedAt: Number.isNaN(when.getTime()) ? new Date() : when,
      lang: feed.lang, source: feed.name, tier: feed.tier,
    });
  }
  return out;
}

/** A licensed RSS/Atom feed. */
export class RssSource implements NewsSource {
  private readonly log = new Logger('RssSource');
  constructor(private readonly feed: NewsFeedConfig, private readonly fetchFn: typeof fetch = fetch) {}
  get name() { return this.feed.name; }
  async fetch(): Promise<RawArticle[]> {
    try {
      const res = await this.fetchFn(this.feed.url, { headers: { 'user-agent': 'PitchsideNews/1.0', accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml' }, signal: AbortSignal.timeout(15_000) });
      if (!res.ok) { this.log.warn(`${this.feed.name}: HTTP ${res.status}`); return []; }
      return parseFeed(await res.text(), this.feed);
    } catch (e) {
      this.log.warn(`${this.feed.name}: ${(e as Error).message}`);
      return [];
    }
  }
}
