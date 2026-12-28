const DAY_MS = 24 * 60 * 60 * 1000;
/** Türkiye is UTC+3 all year; the day turns there for everyone, wherever they play. */
const TURKEY_OFFSET_MS = 3 * 60 * 60 * 1000;
/** Day #1, 29 December 2026, as days since 1970. */
const FIRST_DAY = Date.UTC(2026, 11, 29) / DAY_MS;

/** Number of the daily shift at a moment in time. The clock is passed in to keep this pure. */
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

/** The official result of a day; later attempts are practice. */
export interface DailyRecord {
  readonly day: number;
  /** Days in a row with an official shift, this one included. */
  readonly streak: number;
  readonly score: number;
}

/** Records an official attempt, or returns null if this day already has one. */
export function recordDaily(last: DailyRecord | null, day: number, score: number): DailyRecord | null {
  // A clock that was set back must not rewrite a day that is already on the books.
  if (last && day <= last.day) return null;
  return { day, score, streak: last?.day === day - 1 ? last.streak + 1 : 1 };
}

/** The streak as it stands today: alive if today or yesterday was played. */
export function currentStreak(last: DailyRecord | null, today: number): number {
  return last && (last.day === today || last.day === today - 1) ? last.streak : 0;
}
