import Link from 'next/link';
import { apiAs } from '../../lib/api';
import { currentUser } from '../../lib/session';
import { FixtureLine, Rating } from '../../components/Bits';
import { NewsItem } from '../../components/News';
import { signOut } from '../actions';
import type { FeedFixture } from '@pitchside/core';

export const dynamic = 'force-dynamic';

function Fixtures({ title, items, live }: { title: string; items: FeedFixture[]; live?: boolean }) {
  if (!items.length) return null;
  return (
    <section className={`card ${live ? 'live' : ''}`}>
      <h3>{title}</h3>
      {items.map((f) => <FixtureLine key={f.id} f={f} caption={f.competitionName} />)}
    </section>
  );
}

export default async function Following() {
  const me = await currentUser();
  if (!me || me.user.anonymous) {
    return (
      <div style={{ maxWidth: 520 }}>
        <h1>Following</h1>
        <section className="card pad">
          <p>Sign in to see live scores, fixtures, results and news for the teams, leagues and players you follow, the same as in the app.</p>
          <p style={{ display: 'flex', gap: 10 }}>
            <Link className="btn" href="/login?mode=up">Create account</Link><Link className="btn secondary" href="/login">Sign in</Link>
          </p>
        </section>
      </div>
    );
  }
  const client = apiAs(me.token);
  const [feed, cal] = await Promise.all([client.feed().catch(() => null), client.calendar().catch(() => null)]);
  const total = feed ? Object.values(feed.counts).reduce((a, b) => a + b, 0) : 0;
  return (
    <>
      <header style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <h1 style={{ flex: 1 }}>Following</h1>
        <span className="muted">{me.user.displayName ?? me.user.email}</span>
        <form action={signOut}><button className="btn secondary">Sign out</button></form>
      </header>
      {!feed && <p className="muted">Could not load your feed. Is the API running?</p>}
      {feed && total === 0 && <section className="card pad"><p>You aren&apos;t following anything yet. Tap ☆ Follow on any <Link className="accent-link" href="/leagues">league</Link>, team or player.</p></section>}
      {feed && (
        <div className="grid-2">
          <div>
            <Fixtures title="Live now" items={feed.live} live />
            <Fixtures title="Upcoming" items={feed.upcoming.slice(0, 12)} />
            <Fixtures title="Recent results" items={feed.results.slice(0, 12)} />
          </div>
          <div>
            {feed.players.length > 0 && (
              <section className="card"><h3>Your players</h3>
                {feed.players.map(({ player, last }) => (
                  <Link key={player.id} href={`/player/${player.id}`} className="news-row" style={{ flexDirection: 'row', alignItems: 'center' }}>
                    <b style={{ flex: 1 }}>{player.name}</b>{last?.rating != null && <Rating r={last.rating} />}
                  </Link>
                ))}
              </section>
            )}
            {feed.news.length > 0 && <section className="card"><h3>News about your picks <small><Link href="/news?scope=following">All</Link></small></h3>{feed.news.slice(0, 6).map((a) => <NewsItem key={a.id} a={a} />)}</section>}
            {cal && (
              <section className="card pad">
                <p className="section-title">Calendar</p>
                <p className="muted">Add your teams&apos; fixtures to Apple, Google or Outlook Calendar. It updates by itself.</p>
                <p style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}><a className="btn" href={cal.webcal}>Subscribe</a><a className="btn secondary" href={cal.url}>Download .ics</a></p>
              </section>
            )}
          </div>
        </div>
      )}
    </>
  );
}
