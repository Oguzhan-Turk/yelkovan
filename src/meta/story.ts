import { FENER_STORY, type Chapter, type FenerWeather, type Letter, type StoryNight } from '../content/fener-story';
import {
  CONFIG, aloneConfig, parseAlarm, planNight, stationOf, totalOf, worstStation,
  type ConditionKind, type NightPlan, type NightRun, type ScriptedCall,
} from '../engine';
import { LIGHTHOUSE } from '../settings/lighthouse';

/** One night of the story with its place in the whole. */
export interface StoryEntry {
  /** From 1, counted through all chapters. */
  readonly n: number;
  readonly chapter: Chapter;
  /** From 1. */
  readonly chapterNumber: number;
  readonly night: StoryNight;
  /** What the supply boat brings the morning after, on a chapter's last night. */
  readonly letter: Letter | null;
}

const CHAPTERS: readonly Chapter[] = FENER_STORY.chapters;

/** All nights in order. A new chapter in the content is all it takes to make this longer. */
export const STORY_NIGHTS: readonly StoryEntry[] = CHAPTERS.flatMap((chapter, c) =>
  chapter.nights.map((night, i) => ({ chapter, chapterNumber: c + 1, night, letter: i === chapter.nights.length - 1 ? chapter.letter : null })),
).map((entry, i) => ({ n: i + 1, ...entry }));

export const LAST_NIGHT = STORY_NIGHTS.length;

export const storyEntry = (n: number): StoryEntry => STORY_NIGHTS[n - 1]!;

/** "Sis · 7. gece" */
export const storyLabel = ({ chapter, n }: StoryEntry): string => `${chapter.title} · ${n}. gece`;

export const WEATHER: Readonly<Record<FenerWeather, ConditionKind>> = {
  fog: 'dark', storm: 'storm', crowd: 'mix-scale', maintenance: 'mix-rollback', gulls: 'mix-ignore', still: 'sparse-costly', stove: 'rest-broken',
};

const UNDERLINE = { 'all-night': CONFIG.hoursPerNight, 'first-two-hours': 2, none: 0 } as const;

const tierOf = (step: number, { steps, lastTier } = CONFIG.story): number => 1 + ((step - 1) * (lastTier - 1)) / (steps - 1);

/** How often the island's stations give in to their temper: not before İlyas's notes are known, then more with every chapter. */
const storyBluff = (n: number, chapter: number, { fromNight, byChapter }: typeof CONFIG.story.bluff): number =>
  n < fromNight ? 0 : (byChapter[chapter - 1] ?? byChapter.at(-1)!);

/** Minutes since midnight of a clock like "03:17". */
const minutesOf = (clock: string): number => {
  const [hours, minutes] = clock.split(':').map(Number) as [number, number];
  return hours * 60 + minutes;
};

/**
 * The night as everybody lives it. `calm` is the calmer sea somebody has accepted: how
 * often the light went out since then. null: it was not accepted. The script never changes.
 */
export function planStoryNight(n: number, calm: number | null = null, config = CONFIG): NightPlan {
  const { story } = config;
  const { night, chapterNumber } = storyEntry(n);
  const calls: ScriptedCall[] = night.calls.map(({ clock, station, line, answer, free }) => ({
    clockMinutes: minutesOf(clock), station, alarm: parseAlarm(line), answer, free,
  }));
  return planNight(LIGHTHOUSE, {
    seed: story.seed, night: n, tier: tierOf(night.tier, story), calls,
    conditions: night.weather.map((w) => WEATHER[w]),
    highlightHours: UNDERLINE[night.underline],
    bluff: storyBluff(n, chapterNumber, story.bluff),
    patience: story.patience * (calm === null ? 1 : story.gentle),
    cost: calm === null ? 1 : story.mercy ** calm,
  }, aloneConfig(config));
}

/** What the sea shows of Poyraz: its light at 03:17, nothing, or a boat in trouble until it reaches the pier. */
export type Boat = 'passes' | 'absent' | 'adrift';

export function boatIn(n: number): Boat {
  const { calls } = storyEntry(n).night;
  if (calls.some((c) => c.station === 'iskele')) return 'adrift';
  // Somebody speaking, not the silent line of the night it did not come
  return calls.some((c) => c.station === 'telsiz' && c.line.includes('«')) ? 'passes' : 'absent';
}

/** Fills {placeholders} in one go, so nothing inside a value is ever taken for one. */
export function fill(template: string, values: Readonly<Record<string, string | number>>): string {
  return template.replace(/\{(\w+)\}/g, (whole, key: string) => (Object.hasOwn(values, key) ? String(values[key]) : whole));
}

const { ownLog } = FENER_STORY;
/** Light under this at dawn was a close call. */
const CLOSE_CALL = 99_200;

/**
 * The player's own logbook line for a night that was survived: the opener, what the story
 * calls came to, and at most one detail. `failed` is how often the night was lost before.
 */
export function ownLogLine(n: number, run: Pick<NightRun, 'calls' | 'meter' | 'tally' | 'rests'>, failed: number): string {
  const { night } = storyEntry(n);
  const weather = night.weather.join('+') || 'clear';
  const phrase = Object.hasOwn(ownLog.weather, weather) ? ownLog.weather[weather as keyof typeof ownLog.weather] : ownLog.weather.clear;
  const calls = night.calls.map((c, i) => (run.calls[i] ? c.log.right : c.log.other));
  return [fill(ownLog.opener, { n, weather: phrase }), ...calls, ...detail(run, failed)].join(' ');
}

function detail({ meter, tally, rests }: Pick<NightRun, 'meter' | 'tally' | 'rests'>, failed: number): string[] {
  const { details } = ownLog;
  if (failed >= 2) return [fill(details.retried, { k: failed + 1 })];
  // The meter alone would not tell: the combo gives some of it back
  if (meter >= CONFIG.meter.max && totalOf(tally.missed) === 0) return [details.flawless];
  if (meter < CLOSE_CALL) return [details.close];
  const worst = worstStation(tally);
  if (worst && tally.missedAt[worst]! >= 3) {
    return [fill(details.worstStation, { station: stationOf(LIGHTHOUSE, worst).name, k: tally.missedAt[worst]! })];
  }
  return rests >= 3 ? [fill(details.teas, { k: rests })] : [];
}
