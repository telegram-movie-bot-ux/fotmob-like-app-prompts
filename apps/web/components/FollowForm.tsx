import type { FollowKind } from '@pitchside/core';
import { toggleFollow } from '../app/actions';
import { apiAs } from '../lib/api';
import { getToken } from '../lib/session';

/** Server-rendered follow star: a tiny form that posts to a server action, so it works without client JS. */
export async function FollowForm({ kind, id, name, back }: { kind: FollowKind; id: string; name: string; back: string }) {
  const token = await getToken();
  let on = false;
  if (token) {
    const f = await apiAs(token).follows().catch(() => null);
    const list = f ? { team: f.teams.map((x) => x.team.id), competition: f.competitions.map((x) => x.competition.id), player: f.players.map((x) => x.player.id), fixture: f.fixtures.map((x) => x.fixture.id) }[kind] : [];
    on = list.includes(id);
  }
  return (
    <form action={toggleFollow}>
      <input type="hidden" name="kind" value={kind} /><input type="hidden" name="id" value={id} />
      <input type="hidden" name="back" value={back} /><input type="hidden" name="on" value={on ? '1' : '0'} />
      <button className={`follow ${on ? 'on' : ''}`} aria-pressed={on} aria-label={`${on ? 'Unfollow' : 'Follow'} ${name}`}>{on ? '★ Following' : '☆ Follow'}</button>
    </form>
  );
}
