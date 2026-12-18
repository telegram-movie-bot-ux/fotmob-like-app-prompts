import { redirect } from 'next/navigation';
import { currentUser } from '../../lib/session';
import { LoginForm } from './LoginForm';

export const dynamic = 'force-dynamic';

export default async function Login({ searchParams }: { searchParams: Promise<{ mode?: string; next?: string }> }) {
  const sp = await searchParams;
  const next = sp.next?.startsWith('/') && !sp.next.startsWith('//') ? sp.next : '/following';
  const me = await currentUser();
  if (me && !me.user.anonymous) redirect(next);
  const mode = sp.mode === 'up' ? 'up' : 'in';
  return (
    <div style={{ maxWidth: 420 }}>
      <h1>{mode === 'up' ? 'Create your account' : 'Sign in'}</h1>
      <p className="muted">Your follows, alerts and calendar are the same on the web, iPhone and Android. Apple and Google sign-in are in the mobile app.</p>
      <LoginForm mode={mode} next={next} />
    </div>
  );
}
