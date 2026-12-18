'use client';
import Link from 'next/link';
import { useActionState } from 'react';
import { askAction, leagueAction, postChat, predict, type AskState, type FormState } from '../app/actions';

const Msg = ({ s }: { s: FormState }) => (s.error ? <p role="alert" style={{ color: 'var(--live)' }}>{s.error}</p> : s.ok ? <p role="status" className="muted">{s.ok}</p> : null);

export function ChatForm({ fixtureId }: { fixtureId: string }) {
  const [s, act, pending] = useActionState(postChat, { error: null });
  return (
    <form action={act} className="inline-form">
      <input type="hidden" name="fixtureId" value={fixtureId} />
      <input name="text" maxLength={280} required placeholder="Say something…" aria-label="Chat message" />
      <button className="btn" disabled={pending}>Send</button>
      <Msg s={s} />
    </form>
  );
}

export function PredictForm({ fixtureId, home, away, mine }: { fixtureId: string; home: string; away: string; mine: { home: number; away: number } | null }) {
  const [s, act, pending] = useActionState(predict, { error: null });
  return (
    <form action={act} className="inline-form" style={{ justifyContent: 'center' }}>
      <input type="hidden" name="fixtureId" value={fixtureId} />
      <label>{home} <input type="number" name="home" min={0} max={15} defaultValue={mine?.home ?? 1} style={{ width: 64 }} /></label>
      <label><input type="number" name="away" min={0} max={15} defaultValue={mine?.away ?? 1} style={{ width: 64 }} /> {away}</label>
      <button className="btn" disabled={pending}>{mine ? 'Update' : 'Save'} prediction</button>
      <Msg s={s} />
    </form>
  );
}

export function LeagueForms() {
  const [s, act, pending] = useActionState(leagueAction, { error: null });
  return (
    <>
      <form action={act} className="inline-form">
        <input type="hidden" name="op" value="join" />
        <input name="code" maxLength={6} required placeholder="Invite code" aria-label="Invite code" style={{ textTransform: 'uppercase' }} />
        <button className="btn" disabled={pending}>Join</button>
      </form>
      <form action={act} className="inline-form">
        <input type="hidden" name="op" value="create" />
        <input name="name" maxLength={40} minLength={2} required placeholder="New league name" aria-label="New league name" />
        <button className="btn secondary" disabled={pending}>Create</button>
      </form>
      <Msg s={s} />
    </>
  );
}

const href = (k: string, id: string) => (k === 'fixture' ? `/match/${id}` : k === 'competition' ? `/league/${id}` : `/${k}/${id}`);

export function AskForm({ enabled }: { enabled: boolean }) {
  const [s, act, pending] = useActionState<AskState, FormData>(askAction, { error: null });
  return (
    <>
      <form action={act} className="inline-form">
        <input name="question" maxLength={500} required placeholder="Who has the most goals this season?" aria-label="Your question" defaultValue={s.question} style={{ flex: 1 }} />
        <button className="btn" disabled={pending}>{pending ? 'Looking it up…' : 'Ask'}</button>
      </form>
      {!enabled && <p className="muted">The assistant isn&apos;t set up on this server yet, so you&apos;ll get matching search results instead.</p>}
      {s.error && <p role="alert" style={{ color: 'var(--live)' }}>{s.error}</p>}
      {s.question && !s.error && (
        <section className="card pad" aria-live="polite">
          <p className="muted">{s.question}</p>
          <p style={{ whiteSpace: 'pre-wrap', lineHeight: 1.5 }}>{s.answer ?? (s.disabled ? (s.sources?.length ? 'These match your question:' : 'No matches found.') : 'I couldn’t find an answer.')}</p>
          {!!s.sources?.length && <p>{s.sources.map((x) => <Link key={x.kind + x.id} href={href(x.kind, x.id)} className="chip">{x.name}</Link>)}</p>}
          {s.remaining != null && <p className="muted" style={{ fontSize: 13 }}>{s.remaining} question{s.remaining === 1 ? '' : 's'} left today.</p>}
        </section>
      )}
    </>
  );
}
