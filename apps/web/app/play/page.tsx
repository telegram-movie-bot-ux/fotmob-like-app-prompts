import Link from 'next/link';
import { apiAs, API_URL } from '../../lib/api';
import { currentUser } from '../../lib/session';
import { LeagueForms } from '../../components/Phase5Forms';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Play · Pitchside' };

/** Predictions, leagues, leaderboard, your season and Pro status. Fantasy squads are picked in the app. */
export default async function PlayPage() {
  const session = await currentUser();
  if (!session || session.user.anonymous) return (
    <>
      <h1>Play</h1>
      <p className="muted">Predict scores, play Fantasy 5 and join leagues with friends.</p>
      <Link href="/login?next=/play" className="btn">Sign in</Link>
    </>
  );
  const me = apiAs(session.token);
  const [upcoming, leagues, board, stats, ent, fantasy] = await Promise.all([
    me.toPredict().catch(() => []), me.myLeagues().catch(() => []), me.leaderboard().catch(() => null),
    me.myStats().catch(() => null), me.entitlements().catch(() => null), me.fantasy().catch(() => null),
  ]);
  return (
    <>
      <h1>Play</h1>
      {stats && (
        <>
          <p className="section-title">Your season {stats.season}</p>
          <div className="tiles">
            <div><b>{stats.matchesWatched}</b>Matches followed live</div>
            <div><b>{Math.round(stats.predictions.accuracy * 100)}%</b>Prediction accuracy</div>
            <div><b>{stats.predictions.points}</b>Prediction points</div>
            <div><b>{stats.fantasy.points}</b>Fantasy points</div>
          </div>
          <p><a href={`${API_URL}${stats.recapPath}`} target="_blank" rel="noreferrer">Open your shareable season card ↗</a></p>
        </>
      )}
      <div className="grid2">
        <section className="card pad">
          <p className="section-title">Predict upcoming matches</p>
          {upcoming.length === 0 && <p className="muted">No matches to predict this week.</p>}
          {upcoming.slice(0, 12).map(({ fixture: f, mine }) => (
            <div key={f.id} className="info-row"><Link href={`/match/${f.id}?tab=predict`}>{f.home.name} – {f.away.name}</Link><b>{mine ? `${mine.home}-${mine.away}` : 'Predict →'}</b></div>
          ))}
        </section>
        <section className="card pad">
          <p className="section-title">Leaderboard</p>
          {board?.rows.slice(0, 10).map((r) => (
            <div key={r.userId} className="info-row"><span>{r.rank}. {r.userId === session.user.id ? <b>{r.name}</b> : r.name}</span><b>{r.points}</b></div>
          ))}
          {!board?.rows.length && <p className="muted">No points yet. They come in at full time.</p>}
        </section>
      </div>
      <section className="card pad">
        <p className="section-title">Your leagues</p>
        {leagues.map((l) => <div key={l.id} className="info-row"><span><b>{l.name}</b> · {l.members} member{l.members === 1 ? '' : 's'}</span><span className="muted">code {l.code}</span></div>)}
        <LeagueForms />
      </section>
      <section className="card pad">
        <p className="section-title">Fantasy 5</p>
        {fantasy?.currentEntry ? <p>This week ({fantasy.currentEntry.gameweek}): <b>{fantasy.currentEntry.points} points</b></p> : <p className="muted">No squad this week.</p>}
        <p className="muted">Pick your five-a-side squad for {fantasy?.next ?? 'next week'} in the Pitchside app.</p>
      </section>
      <section className="card pad">
        <p className="section-title">Pitchside Pro</p>
        {ent?.plan === 'pro' ? <p>You have Pro{ent.proUntil ? ` until ${new Date(ent.proUntil).toLocaleDateString('en-GB')}` : ''}: no ads, unlimited Ask Pitchside, advanced stats.</p>
          : <p className="muted">No ads, unlimited Ask Pitchside and advanced stats. Get Pro in the iOS or Android app; it then works here too.</p>}
      </section>
    </>
  );
}
