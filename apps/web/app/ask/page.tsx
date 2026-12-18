import Link from 'next/link';
import { api } from '../../lib/api';
import { currentUser } from '../../lib/session';
import { AskForm } from '../../components/Phase5Forms';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Ask Pitchside' };

export default async function AskPage() {
  const [session, cfg] = await Promise.all([currentUser(), api.config().catch(() => null)]);
  return (
    <>
      <h1>Ask Pitchside</h1>
      <p className="muted">Questions about any team, player or league, answered from Pitchside&apos;s own stats.</p>
      {session && !session.user.anonymous ? <AskForm enabled={!!cfg?.flags.ask} /> : <p><Link href="/login?next=/ask" className="btn">Sign in to ask</Link></p>}
    </>
  );
}
