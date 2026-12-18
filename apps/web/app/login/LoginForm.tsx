'use client';
import Link from 'next/link';
import { useActionState } from 'react';
import { authenticate, type AuthState } from '../actions';

export function LoginForm({ mode, next }: { mode: 'in' | 'up'; next: string }) {
  const [state, action, pending] = useActionState<AuthState, FormData>(authenticate, { error: null });
  const up = mode === 'up';
  return (
    <form action={action} className="card pad auth">
      <input type="hidden" name="mode" value={mode} /><input type="hidden" name="next" value={next} />
      {up && <label>Name (optional)<input name="displayName" autoComplete="name" maxLength={40} defaultValue={state.displayName} key={`n${state.displayName}`} /></label>}
      <label>Email<input name="email" type="email" required autoComplete="email" defaultValue={state.email} key={`e${state.email}`} autoFocus={!state.error} /></label>
      <label>Password<input name="password" type="password" required minLength={8} autoComplete={up ? 'new-password' : 'current-password'} autoFocus={!!state.error} />
        {up && <small className="muted">At least 8 characters.</small>}</label>
      {state.error && <p role="alert" className="error">{state.error}</p>}
      <button className="btn" disabled={pending}>{pending ? '…' : up ? 'Create account' : 'Sign in'}</button>
      <p className="muted">
        {up ? 'Already have an account? ' : 'New to Pitchside? '}
        <Link className="accent-link" href={`/login?mode=${up ? 'in' : 'up'}&next=${encodeURIComponent(next)}`}>{up ? 'Sign in' : 'Create an account'}</Link>
      </p>
    </form>
  );
}
