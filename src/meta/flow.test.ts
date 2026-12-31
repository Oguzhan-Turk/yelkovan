import { describe, expect, it } from 'vitest';
import { newSeries, type NightRecord, type Series } from '../engine';
import type { SeriesChallenge } from './challenge';
import { challengeNews, isFirstNightIn, isTooEarly, resumeOf, rivalAtMorning, standingIn } from './flow';
import { NEW_PROFILE, openSeries, receiveChallenge, rememberLink } from './profile';

const night = (over: Partial<NightRecord> = {}): NightRecord =>
  ({ score: 5000, meter: 99_500, solved: 9, missed: 1, clockMinutes: 360, abandoned: false, ...over });
const saved = (over: Partial<Series>) => ({ series: { ...newSeries(1), ...over }, rival: null, earned: [] });
const rival: SeriesChallenge = {
  kind: 'series', setting: 'office', seed: 1, survived: 3, nightScores: [4000, 5000, 6000, 700], abandoned: [], name: 'Ada', look: 'blue', title: null,
};

describe('going on with a saved series', () => {
  it('is only possible when nobody is playing it', () => {
    expect(resumeOf(null, true)).toEqual({ kind: 'none' });
    // At a morning there is nothing to protect, even if the lock is about to be given back.
    for (const held of [true, false, null]) expect(resumeOf(saved({}), held)).toEqual({ kind: 'morning' });
    expect(resumeOf(saved({ phase: 'night' }), true)).toEqual({ kind: 'playing' });
    expect(resumeOf(saved({ phase: 'night' }), false)).toEqual({ kind: 'abandoned', certain: true, fatal: false });
    expect(resumeOf(saved({ phase: 'night' }), null)).toMatchObject({ kind: 'abandoned', certain: false });
  });

  it('says beforehand when settling the night ends the series', () => {
    const fatal = (meter: number) => resumeOf(saved({ phase: 'night', meter }), false);
    expect(fatal(99_300)).toMatchObject({ fatal: false });
    expect(fatal(99_299)).toMatchObject({ fatal: true });
  });
});

describe('against a rival', () => {
  it('counts nights held out, as the verdict does', () => {
    // Nights 2 and 3 walked out of, now in night 5: falling here would be 2 against 3.
    const nights = [night(), night({ abandoned: true }), night({ abandoned: true }), night()];
    expect(standingIn({ ...newSeries(1), night: 5, phase: 'night', nights }, rival)).toEqual({ state: 'chasing', total: 15_000 });
    expect(standingIn({ ...newSeries(1), night: 6, phase: 'night', nights: [...nights, night()] }, rival).state).toBe('decisive');
    expect(standingIn({ ...newSeries(1), night: 7, phase: 'night', nights: [...nights, night(), night()] }, rival).state).toBe('passed');
    // The same night number without walking out
    expect(standingIn({ ...newSeries(1), night: 5, phase: 'night', nights: Array(4).fill(night()) }, rival).state).toBe('passed');
  });

  it('compares a morning with the same number of mornings', () => {
    const at = (nights: NightRecord[]) => rivalAtMorning({ ...newSeries(1), night: nights.length + 1, nights }, rival);
    expect(at([])).toBeNull();
    expect(at([night()])).toBe(4000);
    expect(at([night({ abandoned: true }), night()])).toBe(4000);
    expect(at([night(), night({ abandoned: true })])).toBeNull();
    expect(at([night(), night(), night()])).toBe(15_000);
    expect(at(Array(4).fill(night()))).toBeNull();
  });
});

describe('the latest link from a friend', () => {
  const opened = receiveChallenge(NEW_PROFILE, rival, 10);

  it('waits on the home screen for a week', () => {
    expect(challengeNews(NEW_PROFILE, 10)).toBeNull();
    expect(challengeNews(opened, 10)).toEqual({ state: 'waiting', rival });
    expect(challengeNews(opened, 17)?.state).toBe('waiting');
    expect(challengeNews(opened, 18)).toBeNull();
    expect(challengeNews(opened, 9)).toBeNull();
  });

  it('is running while it is being played, however long that takes, and played afterwards', () => {
    expect(challengeNews(openSeries(opened, 'office', 1, rival), 90)?.state).toBe('running');
    const played = { ...opened, challenge: { ...opened.challenge!, verdict: 'loss' as const } };
    expect(challengeNews(played, 11)).toEqual({ state: 'played', rival, verdict: 'loss' });
    // Opening the same link again does not forget how it went; another one starts afresh.
    expect(receiveChallenge(played, rival, 12).challenge).toMatchObject({ day: 12, verdict: 'loss' });
    expect(receiveChallenge(played, { ...rival, name: 'Ece' }, 12).challenge!.verdict).toBeNull();
  });

  it('is never the player\'s own', () => {
    expect(receiveChallenge(rememberLink(NEW_PROFILE, rival), rival, 10).challenge).toBeNull();
  });
});

it('a daily link from tomorrow has to wait', () => {
  const daily = { kind: 'daily', day: 5, score: 1, clockMinutes: 1, meter: 99_000, hourlyScores: [], name: '', look: 'blue', title: null } as const;
  expect([4, 5, 6].map((today) => isTooEarly(daily, today))).toEqual([true, false, false]);
  expect(isTooEarly(rival, 0)).toBe(false);
});

it('a place is new until a night has been seen to its end there', () => {
  const at = (change: object) => ({ ...NEW_PROFILE, places: { ...NEW_PROFILE.places, office: { ...NEW_PROFILE.places.office, ...change } } });
  expect(isFirstNightIn(NEW_PROFILE, 'office')).toBe(true);
  expect(isFirstNightIn(openSeries(NEW_PROFILE, 'office', 1), 'office')).toBe(true);
  expect(isFirstNightIn(at({ saved: saved({ nights: [night({ abandoned: true })] }) }), 'office')).toBe(true);
  expect(isFirstNightIn(at({ saved: saved({ nights: [night()] }) }), 'office')).toBe(false);
  expect(isFirstNightIn(at({ finished: 1 }), 'office')).toBe(false);
  // The other place is still new
  expect(isFirstNightIn(at({ finished: 1 }), 'lighthouse')).toBe(true);
  expect(isFirstNightIn({ ...NEW_PROFILE, story: { ...NEW_PROFILE.story, fails: 1 } }, 'lighthouse')).toBe(false);
  // Today's shift has just been written down as begun
  expect(isFirstNightIn({ ...NEW_PROFILE, daily: { day: 3, streak: 1, score: null } }, 'office')).toBe(true);
  expect(isFirstNightIn({ ...NEW_PROFILE, daily: { day: 3, streak: 1, score: 40 } }, 'office')).toBe(false);
});
