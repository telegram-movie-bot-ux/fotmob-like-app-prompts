/** Offset of `timeZone` from UTC at instant `at`, in minutes. */
export function tzOffsetMinutes(timeZone: string, at: Date): number {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(at).map((p) => [p.type, p.value]));
  const asUtc = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute, +parts.second);
  return Math.round((asUtc - at.getTime()) / 60_000);
}

/** UTC [start, end) of a local calendar day in `timeZone`. */
export function zonedDayRange(date: string, timeZone = 'UTC'): { start: Date; end: Date } {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('date must be YYYY-MM-DD');
  const midnightUtc = Date.parse(`${date}T00:00:00Z`);
  const startOff = tzOffsetMinutes(timeZone, new Date(midnightUtc));
  const start = new Date(midnightUtc - startOff * 60_000);
  const nextUtc = midnightUtc + 86_400_000;
  const endOff = tzOffsetMinutes(timeZone, new Date(nextUtc));
  return { start, end: new Date(nextUtc - endOff * 60_000) };
}

export function isValidTimeZone(tz: string): boolean {
  try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return true; } catch { return false; }
}

export const utcDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);
