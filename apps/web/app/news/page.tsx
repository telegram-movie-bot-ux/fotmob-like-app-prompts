import Link from 'next/link';
import { api, apiAs } from '../../lib/api';
import { getToken } from '../../lib/session';
import { NewsItem, TransferLine } from '../../components/News';

export const dynamic = 'force-dynamic';

type SP = { tab?: string; scope?: string; status?: string; lang?: string };

export default async function News({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const token = await getToken();
  const tab = sp.tab === 'transfers' ? 'transfers' : 'news';
  const scope = sp.scope === 'following' && token ? 'following' : 'all';
  const status = sp.status === 'rumour' || sp.status === 'confirmed' ? sp.status : undefined;
  const lang = sp.lang === 'es' ? 'es' : 'en';
  const client = token ? apiAs(token) : api;
  const href = (p: Partial<SP>) => `/news?${new URLSearchParams(Object.entries({ tab, scope, status, lang, ...p }).filter(([, v]) => v) as [string, string][])}`;
  const chip = (label: string, p: Partial<SP>, active: boolean) => <Link className={`chip ${active ? 'active' : ''}`} href={href(p)}>{label}</Link>;

  const news = tab === 'news' ? await client.news({ scope, lang, kind: 'news', limit: 40 }).catch(() => null) : null;
  const transfers = tab === 'transfers' ? await client.transfers({ scope, status, lang, limit: 60 }).catch(() => null) : null;
  const empty = tab === 'news' ? news?.articles.length === 0 : transfers?.items.length === 0;

  return (
    <>
      <h1>{tab === 'news' ? 'News' : 'Transfer centre'}</h1>
      <nav className="tabs" aria-label="Section">
        <Link className={tab === 'news' ? 'active' : ''} href={href({ tab: 'news', status: undefined })}>News</Link>
        <Link className={tab === 'transfers' ? 'active' : ''} href={href({ tab: 'transfers' })}>Transfers</Link>
      </nav>
      <div className="chips">
        {token ? chip('★ Following', { scope: 'following' }, scope === 'following') : <Link className="chip" href="/login?next=/news">★ Following (sign in)</Link>}
        {chip('All', { scope: 'all' }, scope === 'all')}
        <span style={{ width: 12 }} />
        {tab === 'transfers' && <>{chip('Any', { status: '' }, !status)}{chip('Rumours', { status: 'rumour' }, status === 'rumour')}{chip('Confirmed', { status: 'confirmed' }, status === 'confirmed')}</>}
        <span style={{ width: 12 }} />
        {chip('English', { lang: 'en' }, lang === 'en')}{chip('Español', { lang: 'es' }, lang === 'es')}
      </div>
      <section className="card">
        {news?.articles.map((a) => <NewsItem key={a.id} a={a} />)}
        {transfers?.items.map((t) => <TransferLine key={t.id} t={t} />)}
        {(news === null && transfers === null) && <p className="pad muted">Could not load. Is the API running?</p>}
        {empty && <p className="pad muted">{scope === 'following' ? 'Nothing about the teams and players you follow yet.' : 'Nothing here yet.'}</p>}
      </section>
      <p className="muted small">Headlines and short excerpts link to the original publisher. Rumours carry the source&apos;s reliability rating.</p>
    </>
  );
}
