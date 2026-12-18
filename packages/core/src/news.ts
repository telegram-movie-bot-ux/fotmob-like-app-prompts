import { normalizeName } from './people';
import type { ID, Team } from './domain';

/* ---------- Articles ---------- */

export type TransferStatus = 'rumour' | 'confirmed';
/** How much to trust a story: `official` = club/provider data, then source tiers set by us. */
export type Reliability = 'official' | 'high' | 'medium' | 'low';
export type TagKind = 'team' | 'player' | 'competition';

export interface NewsArticle {
  id: ID;
  url: string;
  title: string;
  /** Short excerpt only: the full story stays with the licensed source. */
  summary: string | null;
  imageUrl: string | null;
  source: string;
  lang: string;
  publishedAt: string;
  kind: 'news' | 'transfer';
  transferStatus: TransferStatus | null;
  reliability: Reliability;
  tags: { kind: TagKind; id: ID; name: string }[];
}

/** One row of the transfer centre: a confirmed move from data, or a story. */
export interface TransferItem {
  id: string;
  status: TransferStatus;
  reliability: Reliability;
  date: string;
  player: { id: ID; name: string } | null;
  from: Team | null;
  to: Team | null;
  fee: string | null;
  article: NewsArticle | null;
}

/* ---------- Transfer classification ---------- */

const CONFIRMED = [
  'completes move', 'completed move', 'signs for', 'has signed', 'signs with', 'joins', 'joined', 'officially', 'official:', 'confirmed', 'confirm signing',
  'unveiled', 'seals move', 'seals switch', 'agrees to join', 'pen-to-paper', 'here we go',
  'ficha por', 'fichaje oficial', 'oficial:', 'se une', 'firma con', 'firma por', 'presentado', 'cerrado el fichaje', 'confirma el fichaje',
];
const RUMOUR = [
  'linked', 'eyeing', 'eye', 'target', 'interest in', 'interested', 'monitoring', 'considering', 'in talks', 'talks with', 'bid for', 'offer for', 'set to',
  'close to', 'could join', 'could move', 'want', 'wants', 'chasing', 'scouting', 'shortlist', 'rumour', 'rumor', 'reportedly', 'approach',
  'interesa', 'interés', 'sigue a', 'negocia', 'negociaciones', 'en la órbita', 'suena para', 'podría fichar', 'oferta por', 'cerca de', 'rumor', 'quiere',
];
const TRANSFER_WORDS = ['transfer', 'fichaje', 'signing', 'loan', 'cesión', 'traspaso', 'move', 'deal', 'contract', 'contrato', 'bid', 'oferta', 'fee'];

const has = (text: string, words: string[]) => words.some((w) => new RegExp(`(^|[^\\p{L}])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^\\p{L}])`, 'iu').test(text));

/**
 * Is this story about a transfer, and is it confirmed or a rumour?
 * Rumour words win over "confirmed" ("X confirms interest in Y" is a rumour).
 */
export function classifyTransfer(title: string, summary = ''): TransferStatus | null {
  const text = `${title} ${summary}`.toLowerCase();
  const rumour = has(text, RUMOUR);
  const confirmed = has(text, CONFIRMED);
  if (rumour) return 'rumour';
  if (confirmed && (has(text, TRANSFER_WORDS) || /joins|signs|ficha|firma|se une/i.test(text))) return 'confirmed';
  if (has(text, TRANSFER_WORDS) && /\b(loan|cesión|traspaso|transfer|fichaje)\b/i.test(text)) return 'rumour';
  return null;
}

/** Badge for the transfer centre: a confirmed story keeps its source's tier, a rumour can't be better than "medium" from a low-tier source. */
export function reliabilityFor(sourceTier: Exclude<Reliability, 'official'>, status: TransferStatus | null): Reliability {
  if (status === 'rumour' && sourceTier === 'low') return 'low';
  return sourceTier;
}

/* ---------- Tagging stories with teams, players and leagues ---------- */

export interface NameEntry { kind: TagKind; id: ID; name: string; /** Extra names to match, e.g. short name. */ aliases?: string[] }

export interface NameIndex { entries: { kind: TagKind; id: ID; name: string; pattern: string }[] }

/** Names shorter than this (after normalising) are too ambiguous to match on their own. */
const MIN_LEN = 4;

export function buildNameIndex(list: NameEntry[]): NameIndex {
  const entries: NameIndex['entries'] = [];
  for (const e of list) {
    for (const n of new Set([e.name, ...(e.aliases ?? [])])) {
      const pattern = normalizeName(n);
      if (pattern.length >= MIN_LEN) entries.push({ kind: e.kind, id: e.id, name: e.name, pattern });
    }
  }
  // Longest first, so "Harbor City W" wins over "Harbor City" on the same words.
  entries.sort((a, b) => b.pattern.length - a.pattern.length);
  return { entries };
}

/** Finds every indexed name that appears as whole words in the text. */
export function tagText(text: string, index: NameIndex): { kind: TagKind; id: ID; name: string }[] {
  let hay = ` ${normalizeName(text)} `;
  const found = new Map<string, { kind: TagKind; id: ID; name: string }>();
  for (const e of index.entries) {
    const needle = ` ${e.pattern} `;
    if (hay.includes(needle)) {
      found.set(`${e.kind}:${e.id}`, { kind: e.kind, id: e.id, name: e.name });
      hay = hay.split(needle).join(' \u0000 '); // consume, so a shorter name inside it doesn't also match
    }
  }
  return [...found.values()];
}

/** Trims a feed's description to a short plain-text excerpt. */
export function excerpt(html: string | null | undefined, max = 280): string | null {
  if (!html) return null;
  const text = html.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();
  if (!text) return null;
  return text.length <= max ? text : `${text.slice(0, max).replace(/\s+\S*$/, '')}…`;
}
