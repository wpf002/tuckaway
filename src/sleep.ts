export type Phase = 'awake' | 'drowsy' | 'asleep';

/** The last minute of play time, when the sky turns to sunset. */
export const DROWSY_MS = 60_000;
/** napMinutes value meaning "locked until 6 in the morning". */
export const UNTIL_MORNING = -1;

export function phaseFor(usedMs: number, playMinutes: number, asleepUntil: number, now: number): Phase {
  if (now < asleepUntil) return 'asleep';
  if (playMinutes <= 0) return 'awake';
  const limit = playMinutes * 60_000;
  if (usedMs >= limit) return 'asleep';
  if (usedMs >= limit - DROWSY_MS) return 'drowsy';
  return 'awake';
}

/** When the town wakes up again, given when it fell asleep. */
export function napEnd(now: number, napMinutes: number): number {
  if (napMinutes === UNTIL_MORNING) {
    const d = new Date(now);
    const wake = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 6, 0, 0, 0);
    if (wake.getTime() <= now) wake.setDate(wake.getDate() + 1);
    return wake.getTime();
  }
  return now + Math.max(1, napMinutes) * 60_000;
}

export function wakeLabel(napMinutes: number): string {
  if (napMinutes === UNTIL_MORNING) return 'See You In The Morning';
  return 'See You After A Rest';
}
