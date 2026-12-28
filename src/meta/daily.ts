const DAY_MS = 24 * 60 * 60 * 1000;
/** Türkiye is UTC+3 all year; the day turns there for everyone, wherever they play. */
const TURKEY_OFFSET_MS = 3 * 60 * 60 * 1000;
/** Day #1, 28 December 2026, as days since 1970. */
const FIRST_DAY = Date.UTC(2026, 11, 28) / DAY_MS;

/**
 * Number of the daily shift at a moment in time. The clock is passed in to keep this
 * pure. Earlier dates (a device clock that is off) count down from 0, each its own day.
 */
export function dayNumber(epochMs: number): number {
  return Math.floor((epochMs + TURKEY_OFFSET_MS) / DAY_MS) - FIRST_DAY + 1;
}

/** 32-bit FNV-1a. */
export function hash32(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
  }
  return hash >>> 0;
}

/** Changing this string changes every daily shift, past ones included. */
export function dailySeed(day: number): number {
  return hash32(`nobetci-gunluk-${day}`);
}

/** The official attempt of a day; later ones are practice. */
export interface DailyRecord {
  readonly day: number;
  /** Days in a row with an official shift, this one included. */
  readonly streak: number;
  /** null from the start of the shift until its end, so also for one that was abandoned. */
  readonly score: number | null;
}

export type DailyStatus = 'open' | 'played' | 'abandoned';

/**
 * Where today's official attempt stands. Only a record of today itself uses it up: one
 * from a later day comes from a clock that was ahead, or damaged storage, and is void.
 */
export function dailyStatus(last: DailyRecord | null, today: number): DailyStatus {
  if (last?.day !== today) return 'open';
  return last.score === null ? 'abandoned' : 'played';
}

/** Uses up today's official attempt. Call only while the status is 'open'. */
export function startDaily(last: DailyRecord | null, today: number): DailyRecord {
  return { day: today, score: null, streak: last?.day === today - 1 ? last.streak + 1 : 1 };
}

/** The streak as it stands today: alive if today or yesterday was played. */
export function currentStreak(last: DailyRecord | null, today: number): number {
  return last && (last.day === today || last.day === today - 1) ? last.streak : 0;
}
