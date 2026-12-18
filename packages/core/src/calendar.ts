import { isFinished, type Fixture } from './domain';

/** Escapes a value for an iCalendar TEXT property. */
export const icsEscape = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

/** Folds lines longer than 75 octets, as RFC 5545 requires. */
export function icsFold(line: string): string {
  const bytes = new TextEncoder().encode(line);
  if (bytes.length <= 75) return line;
  const out: string[] = [];
  let cur = '', len = 0;
  for (const ch of line) {
    const n = new TextEncoder().encode(ch).length;
    if (len + n > (out.length ? 74 : 75)) { out.push(cur); cur = ''; len = 0; }
    cur += ch; len += n;
  }
  out.push(cur);
  return out.join('\r\n ');
}

const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

export interface IcsFixture { fixture: Fixture; competition: string; venue?: string | null; url?: string }

/**
 * Builds an iCalendar feed of fixtures. Times are UTC so every calendar app
 * shows them in the user's own zone. Finished matches show the score.
 */
export function buildIcs(name: string, items: IcsFixture[], now = new Date()): string {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Pitchside//Fixtures//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    `X-WR-CALNAME:${icsEscape(name)}`, 'X-PUBLISHED-TTL:PT6H', 'REFRESH-INTERVAL;VALUE=DURATION:PT6H'];
  for (const { fixture: f, competition, venue, url } of items) {
    const start = new Date(f.kickoff);
    const end = new Date(start.getTime() + 2 * 3_600_000);
    const done = isFinished(f.status) && f.score.home != null;
    const summary = done ? `${f.homeTeam.name} ${f.score.home}-${f.score.away} ${f.awayTeam.name}` : `${f.homeTeam.name} vs ${f.awayTeam.name}`;
    const status = f.status === 'CANCELLED' || f.status === 'ABANDONED' ? 'CANCELLED' : f.status === 'POSTPONED' || f.status === 'TBD' ? 'TENTATIVE' : 'CONFIRMED';
    lines.push('BEGIN:VEVENT', `UID:${f.id}@pitchside`, `DTSTAMP:${stamp(now)}`, `DTSTART:${stamp(start)}`, `DTEND:${stamp(end)}`,
      `SUMMARY:${icsEscape(summary)}`, `DESCRIPTION:${icsEscape([competition, f.round].filter(Boolean).join(' · '))}`, `STATUS:${status}`);
    if (venue) lines.push(`LOCATION:${icsEscape(venue)}`);
    if (url) lines.push(`URL:${url}`);
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.map(icsFold).join('\r\n') + '\r\n';
}
