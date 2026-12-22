// What Opus has cost today, in dollars, across every session on this Mac. Each change first
// records the most it may cost, then what it did cost. A change that was stopped, or that
// crashed before reporting a cost, stays at the most it may have cost.
import { randomUUID } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export type Meter = ReturnType<typeof meter>;

export function meter(directory: string, limitUsd: number, now = () => new Date()) {
  const check = (usd: number) => { if (!(usd > 0 && usd <= 50)) throw new Error('A daily limit is required'); };
  check(limitUsd);
  // Local calendar day, so the limit resets overnight at home rather than in the evening.
  const today = () => {
    const d = now();
    return join(directory, [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-'));
  };
  function total(day: string) {
    mkdirSync(day, { recursive: true, mode: 0o700 });
    let sum = 0;
    for (const name of readdirSync(day)) {
      const usd = Number(readFileSync(join(day, name), 'utf8') || NaN);
      if (!(usd >= 0)) throw new Error('Unreadable spending record');
      sum += usd;
    }
    return sum;
  }
  return {
    get limitUsd() { return limitUsd; },
    /** Only the operator's own controls may call this. Today's spending still counts. */
    allow(usd: number) { check(usd); limitUsd = usd; },
    get spentUsd() { return total(today()); },
    /** Set aside `usd`, or return undefined if that could pass today's limit. */
    reserve(usd: number) {
      const day = today();
      if (total(day) + usd > limitUsd) return undefined;
      const file = join(day, randomUUID());
      writeFileSync(file, String(usd), { flag: 'wx', mode: 0o600 });
      return { settle: (actual: number) => writeFileSync(file, String(actual)) };
    },
  };
}
