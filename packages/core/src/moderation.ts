/**
 * Chat moderation that runs before a message is stored or shown.
 * Blocks slurs and abuse outright, masks milder swearing, strips links
 * (the most common spam), and caps shouting and repeated characters.
 * Word lists are deliberately short and pattern-based; extend them per market.
 */
export type ModerationResult =
  | { ok: true; text: string; masked: boolean }
  | { ok: false; reason: 'empty' | 'too_long' | 'abuse' | 'spam' };

export const CHAT_MAX_LENGTH = 280;

// Masked, message still posted.
const MILD = ['fuck', 'fucking', 'shit', 'bullshit', 'bitch', 'bastard', 'dick', 'crap', 'asshole', 'wanker', 'mierda', 'joder', 'cabron', 'gilipollas', 'puta'];
// Message blocked. Patterns for abuse aimed at people (slurs, threats, self-harm baiting).
const BLOCK: RegExp[] = [
  /\bn[i1!]gg(?:a|er|ah?)s?\b/, /\bf[a@]gg?(?:ot)?s?\b/, /\bretard(?:ed|s)?\b/, /\bk[i1]ke\b/, /\bsp[i1]c\b/, /\bchink\b/, /\bmaric[oó]n\b/, /\bsudaca\b/,
  /\bkill\s+(?:your|ur)self\b/, /\bkys\b/, /\b(?:i\s*(?:will|'ll)|gonna)\s+(?:kill|stab|shoot)\b/, /\bmuere(?:te)?\b/,
];
const LEET: Record<string, string> = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '@': 'a', '$': 's' };

/** Lower-case, undo common digit/symbol swaps and accents, collapse runs of the same letter (fuuuck -> fuck). */
export function normalizeForFilter(text: string): string {
  return text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[01345 7@$]/g, (c) => LEET[c] ?? c)
    .replace(/(.)\1{2,}/g, '$1$1').replace(/(\w)\1+(?=\w*\b)/g, '$1$1');
}

const URL_RE = /\b(?:https?:\/\/|www\.)\S+|\b[a-z0-9-]+\.(?:com|net|org|io|xyz|ru|tk|gg|bet|top|link)\b\S*/gi;

export function moderate(raw: string): ModerationResult {
  let text = raw.replace(/\s+/g, ' ').trim();
  if (!text) return { ok: false, reason: 'empty' };
  if (text.length > CHAT_MAX_LENGTH) return { ok: false, reason: 'too_long' };
  const norm = normalizeForFilter(text);
  const squashed = norm.replace(/[^a-z\s']/g, '');
  if (BLOCK.some((re) => re.test(norm) || re.test(squashed))) return { ok: false, reason: 'abuse' };
  const withoutLinks = text.replace(URL_RE, '').replace(/\s+/g, ' ').trim();
  if (!withoutLinks) return { ok: false, reason: 'spam' };
  text = withoutLinks.replace(/(.)\1{4,}/g, '$1$1$1');
  const letters = text.replace(/[^A-Za-z]/g, '');
  if (letters.length >= 12 && letters === letters.toUpperCase()) text = text.charAt(0) + text.slice(1).toLowerCase();
  let masked = false;
  for (const w of MILD) {
    const re = new RegExp(`\\b${w.split('').map((c) => `${c}+`).join('[^a-z]?')}\\b`, 'gi');
    text = text.replace(re, (m) => { masked = true; return m[0] + '*'.repeat(Math.max(m.length - 1, 2)); });
  }
  return { ok: true, text, masked };
}
