/**
 * Keeps API-Football calls inside the plan's per-minute and per-day limits.
 * The server's own x-ratelimit headers are trusted over our local count.
 */
export class RateLimiter {
  private minuteWindow: number[] = [];
  private dayKey = '';
  private usedToday = 0;
  private serverRemainingToday: number | null = null;

  constructor(readonly maxPerMinute: number, readonly maxPerDay: number, private now: () => number = Date.now) {}

  private rollDay() {
    const key = new Date(this.now()).toISOString().slice(0, 10);
    if (key !== this.dayKey) { this.dayKey = key; this.usedToday = 0; this.serverRemainingToday = null; }
  }

  remainingToday(): number {
    this.rollDay();
    const local = this.maxPerDay - this.usedToday;
    return this.serverRemainingToday == null ? local : Math.min(local, this.serverRemainingToday);
  }

  /** Milliseconds to wait before the next request is allowed (0 = go now). Throws when the day is spent. */
  waitTime(): number {
    this.rollDay();
    if (this.remainingToday() <= 0) throw new DailyLimitReached();
    const t = this.now();
    this.minuteWindow = this.minuteWindow.filter((x) => t - x < 60_000);
    if (this.minuteWindow.length < this.maxPerMinute) return 0;
    return 60_000 - (t - this.minuteWindow[0]) + 25;
  }

  record() { this.rollDay(); this.usedToday++; this.minuteWindow.push(this.now()); }

  observeHeaders(h: { get(name: string): string | null }) {
    const day = h.get('x-ratelimit-requests-remaining');
    if (day != null && !Number.isNaN(Number(day))) this.serverRemainingToday = Number(day);
  }

  async acquire() {
    for (;;) {
      const w = this.waitTime();
      if (w === 0) { this.record(); return; }
      await new Promise((r) => setTimeout(r, w));
    }
  }
}

export class DailyLimitReached extends Error {
  constructor() { super('API-Football daily request limit reached'); }
}
