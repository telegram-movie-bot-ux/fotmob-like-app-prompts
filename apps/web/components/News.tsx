import Link from 'next/link';
import type { NewsArticle, TransferItem } from '@pitchside/core';
import { Crest } from './Bits';

const REL: Record<string, string> = { official: 'Official', high: 'Reliable source', medium: 'Mixed record', low: 'Unverified' };

export function ago(iso: string) {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (m < 60) return `${Math.max(m, 1)} min ago`;
  if (m < 1440) return `${Math.round(m / 60)} h ago`;
  return `${Math.round(m / 1440)} days ago`;
}

export function Badges({ status, reliability }: { status: string | null; reliability: string }) {
  return (
    <>
      {status && <span className={`badge ${status === 'confirmed' ? 'solid' : ''}`}>{status === 'confirmed' ? '✓ Confirmed' : 'Rumour'}</span>}
      <span className={`badge rel-${reliability}`}>{REL[reliability] ?? reliability}</span>
    </>
  );
}

export function NewsItem({ a }: { a: NewsArticle }) {
  return (
    <Link href={`/news/${a.id}`} className="news-row">
      <b>{a.title}</b>
      {a.summary && <span className="muted clamp">{a.summary}</span>}
      <span className="meta">{a.kind === 'transfer' && <Badges status={a.transferStatus} reliability={a.reliability} />}<span className="muted">{a.source} · {ago(a.publishedAt)}</span></span>
    </Link>
  );
}

export function TransferLine({ t }: { t: TransferItem }) {
  const title = t.article?.title ?? `${t.player?.name ?? 'Player'}: ${t.from?.name ?? '?'} → ${t.to?.name ?? '?'}`;
  const body = (
    <>
      {(t.from || t.to) && <span className="move"><Crest src={t.from?.logoUrl} name={t.from?.name ?? '?'} size={22} /> → <Crest src={t.to?.logoUrl} name={t.to?.name ?? '?'} size={22} /></span>}
      <b>{title}</b>
      <span className="meta"><Badges status={t.status} reliability={t.reliability} />{t.fee && <span className="muted">Fee: {t.fee}</span>}<span className="muted">{ago(t.date)}</span></span>
    </>
  );
  return t.article ? <Link href={`/news/${t.article.id}`} className="news-row">{body}</Link>
    : <Link href={t.player ? `/player/${t.player.id}` : '#'} className="news-row">{body}</Link>;
}
