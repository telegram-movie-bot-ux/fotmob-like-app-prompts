import { api } from '../../lib/api';
import { SearchResults } from '../../components/SearchResults';

export const dynamic = 'force-dynamic';

export default async function SearchPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const q = ((await searchParams).q ?? '').trim();
  const res = q.length >= 2 ? await api.search(q) : null;
  return (
    <>
      <h1>Search</h1>
      <form role="search" action="/search">
        <input className="search" name="q" defaultValue={q} placeholder="Teams, players, leagues, coaches" aria-label="Search teams, players, leagues and coaches" autoFocus />
      </form>
      {q.length > 0 && q.length < 2 && <p className="muted">Type at least 2 letters.</p>}
      {res && (res.hits.length ? <SearchResults hits={res.hits} /> : <p className="muted">No results for “{q}”.</p>)}
    </>
  );
}
