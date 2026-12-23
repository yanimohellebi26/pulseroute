// Brakes for a public instance: requests per visitor and per day, as sliding windows.
// The counters live in memory, so each serverless instance has its own: this slows abuse
// down, it is not a spending cap. A limit of 0 is disabled.
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

export class LimitReached extends Error {
  constructor(message, retryAfterMs) {
    super(message);
    this.retryAfter = Math.max(1, Math.ceil(retryAfterMs / 1000));
  }
}

export function createLimiter({ perHour = 0, perDay = 0, now = Date.now } = {}) {
  const visitors = new Map();
  let all = [];

  return function hit(visitor) {
    const time = now();
    all = all.filter((stamp) => stamp > time - DAY);
    for (const [key, stamps] of visitors) {
      if (stamps.at(-1) <= time - HOUR) visitors.delete(key);
    }
    if (perDay && all.length >= perDay) {
      throw new LimitReached("The demo has used all its requests for today. Try again tomorrow.", all[0] + DAY - time);
    }
    const recent = (visitors.get(visitor) || []).filter((stamp) => stamp > time - HOUR);
    if (perHour && recent.length >= perHour) {
      const wait = recent[0] + HOUR - time;
      throw new LimitReached(
        `You have sent ${perHour} situations in an hour. Try again in ${Math.ceil(wait / 60_000)} min.`,
        wait,
      );
    }
    recent.push(time);
    visitors.set(visitor, recent);
    all.push(time);
  };
}
