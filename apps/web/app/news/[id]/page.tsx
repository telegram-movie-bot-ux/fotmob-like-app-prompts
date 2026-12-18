import Link from 'next/link';
import { notFound } from 'next/navigation';
import { api, orNull } from '../../../lib/api';
import { Badges, ago } from '../../../components/News';

export const dynamic = 'force-dynamic';

const MOCK_HOST = 'news.pitchside.invalid';

export default async function Article({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const a = await orNull(api.article(id));
  if (!a) notFound();
  const mock = new URL(a.url).hostname === MOCK_HOST;
  const href = (t: (typeof a.tags)[number]) => (t.kind === 'team' ? `/team/${t.id}` : t.kind === 'player' ? `/player/${t.id}` : `/league/${t.id}`);
  return (
    <article style={{ maxWidth: 720 }}>
      <p className="muted"><Link href="/news">← News</Link></p>
      <h1>{a.title}</h1>
      <p className="meta">{a.kind === 'transfer' && <Badges status={a.transferStatus} reliability={a.reliability} />}<span className="muted">{a.source} · {ago(a.publishedAt)}</span></p>
      {a.summary && <p style={{ fontSize: 18, lineHeight: 1.55 }}>{a.summary}</p>}
      {mock ? <p className="muted">This story comes from the built-in simulator, so there is no original to read.</p>
        : <a className="btn" href={a.url} target="_blank" rel="noopener noreferrer">Read the full story at {a.source} ↗</a>}
      {a.tags.length > 0 && <p className="tags">{a.tags.map((t) => <Link key={t.kind + t.id} className="chip" href={href(t)}>{t.name}</Link>)}</p>}
    </article>
  );
}
