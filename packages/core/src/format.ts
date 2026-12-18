import type { Fixture } from './domain';
import { isLive, isFinished } from './domain';

/** "67'", "45+2'", "HT", "FT", "AET", "Pens", or local kickoff "19:45". */
export function matchClock(f: Pick<Fixture, 'status' | 'minute' | 'addedMinute' | 'kickoff'>, locale?: string, timeZone?: string): string {
  switch (f.status) {
    case 'HALF_TIME': return 'HT';
    case 'BREAK_ET': return 'ET break';
    case 'PENALTIES': return 'Pens';
    case 'FINISHED': return 'FT';
    case 'FINISHED_AET': return 'AET';
    case 'FINISHED_PEN': return 'FT (P)';
    case 'POSTPONED': return 'PPD';
    case 'CANCELLED': return 'Canc.';
    case 'ABANDONED': return 'Aband.';
    case 'SUSPENDED': case 'INTERRUPTED': return 'Susp.';
  }
  if (isLive(f.status) && f.minute != null) {
    return f.addedMinute ? `${f.minute}+${f.addedMinute}'` : `${f.minute}'`;
  }
  return new Date(f.kickoff).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit', hour12: false, timeZone });
}

export function hasScore(f: Pick<Fixture, 'status'>): boolean {
  return isLive(f.status) || isFinished(f.status);
}

/** YYYY-MM-DD for a Date in the given IANA time zone (default: UTC). */
export function isoDay(d: Date, timeZone = 'UTC'): string {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
  return parts; // en-CA formats as YYYY-MM-DD
}
