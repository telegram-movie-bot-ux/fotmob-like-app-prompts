import Link from 'next/link';
import type { SearchHit } from '@pitchside/core';
import { Crest } from './Bits';

const KIND = { team: 'Team', player: 'Player', competition: 'League', coach: 'Coach' } as const;
export const hrefFor = (h: SearchHit) => (h.kind === 'player' ? `/player/${h.id}` : h.kind === 'competition' ? `/league/${h.id}` : `/team/${h.id}`);

export function SearchResults({ hits, href = hrefFor }: { hits: SearchHit[]; href?: (h: SearchHit) => string }) {
  return (
    <ul className="hits">
      {hits.map((h) => (
        <li key={`${h.kind}:${h.id}:${h.name}`}>
          <Link href={href(h)}><Crest src={h.imageUrl} name={h.name} size={30} /><span><b>{h.name}</b>{h.subtitle && <small className="muted">{h.subtitle}</small>}</span><em>{KIND[h.kind]}</em></Link>
        </li>
      ))}
    </ul>
  );
}
