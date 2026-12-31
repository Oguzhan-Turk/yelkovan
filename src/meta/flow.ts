import { CONFIG, nightsSurvived, type Series } from '../engine';
import { challengeId, standingAgainst, totalAtMorning, type Challenge, type SeriesChallenge, type Standing, type Verdict } from './challenge';
import type { SettingId } from '../settings';
import type { Profile, SavedSeries } from './profile';

/** What can be done with the series saved in a place. */
export type Resume =
  | { readonly kind: 'none' }
  /** Waiting at its morning. */
  | { readonly kind: 'morning' }
  /** Another tab is in the middle of the night: hands off. */
  | { readonly kind: 'playing' }
  /**
   * The night was walked out of; going on settles it. `certain` is false where the browser
   * cannot tell whether another tab is still playing it.
   */
  | { readonly kind: 'abandoned'; readonly certain: boolean; readonly fatal: boolean };

/** Whether walking out of a night with the meter where it is ends the series. */
export const isFatalToLeave = (meter: number): boolean => meter - CONFIG.meter.abandoned < CONFIG.meter.floor;

/** `held`: whether some tab is playing a night here; null when that cannot be known. */
export function resumeOf(saved: SavedSeries | null, held: boolean | null): Resume {
  if (!saved) return { kind: 'none' };
  const { phase, meter } = saved.series;
  if (phase !== 'night') return { kind: 'morning' };
  if (held) return { kind: 'playing' };
  return { kind: 'abandoned', certain: held === false, fatal: isFatalToLeave(meter) };
}

/** Things that stand around in the scenes because of what the player has lived through. */
export const keepsakesOf = ({ story }: Pick<Profile, 'story'>): { readonly postcard: boolean } => ({ postcard: story.ended });

/** Whether the player has never seen a night in this place to its end, so that nobody has shown them how to get around there. */
export function isFirstNightIn({ daily, places, story }: Pick<Profile, 'daily' | 'places' | 'story'>, place: SettingId): boolean {
  const { finished, saved } = places[place];
  if (finished > 0 || saved?.series.nights.some((n) => !n.abandoned)) return false;
  // Today's shift is written down when it begins, and gets its points at the end
  return place === 'lighthouse' ? story.logs.length === 0 && story.fails === 0 : daily === null || (daily.score === null && daily.streak === 1);
}

/** How the player stands against a rival in the night that `series` is in. */
export const standingIn = (series: Series, rival: SeriesChallenge): Standing => standingAgainst(rival, nightsSurvived(series));

/** The rival's points on the morning the player has just reached; null when there is nothing to compare. */
export function rivalAtMorning(series: Series, rival: SeriesChallenge): number | null {
  const held = nightsSurvived(series);
  if (held === 0 || held > rival.survived || series.nights.at(-1)?.abandoned) return null;
  return totalAtMorning(rival, held);
}

/** A daily shift cannot be played before its day, whatever a link says. */
export const isTooEarly = (challenge: Challenge, today: number): boolean => challenge.kind === 'daily' && challenge.day > today;

/** Days a link stays on the home screen after it was last opened. */
const NEWS_DAYS = 7;

/** What the home screen says about the latest link from a friend; null when there is nothing to say. */
export type ChallengeNews =
  | { readonly state: 'waiting' | 'running'; readonly rival: Challenge }
  | { readonly state: 'played'; readonly rival: Challenge; readonly verdict: Verdict };

export function challengeNews({ challenge, places }: Pick<Profile, 'challenge' | 'places'>, today: number): ChallengeNews | null {
  if (!challenge) return null;
  const { rival, day, verdict } = challenge;
  const id = challengeId(rival);
  if (Object.values(places).some((p) => p.saved?.rival && challengeId(p.saved.rival) === id)) return { state: 'running', rival };
  // A day from the future comes from a clock that was ahead
  if (today - day > NEWS_DAYS || day > today) return null;
  return verdict ? { state: 'played', rival, verdict } : { state: 'waiting', rival };
}
