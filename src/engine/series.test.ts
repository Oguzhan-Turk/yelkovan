import { describe, expect, it } from 'vitest';
import { planDaily } from '../meta/daily';
import { OFFICE } from '../settings/office';
import { IDLE_BOT, REFERENCE_BOT, SLOW_BOT, TRUSTING_BOT, playNight, playSeries, type BotSkill } from './bot';
import {
  EMPTY_TALLY, abandonNight, currentOffer, finishNight, meterWith, newSeries, nightsSurvived, planNight, planSeriesNight,
  startNight, summarizeNight, trackMeter,
  type NightRun, type Series,
} from './index';

const run = (over: Partial<NightRun> = {}): NightRun => ({
  seed: 1, night: 1, conditions: [], won: true, elapsed: 120, nightSeconds: 120, clockMinutes: 360, meter: 99_600, score: 5000,
  bonus: 0, bestStreak: 9, rests: 1, chain: 'none', cleanHour: false, closest: null, hourlyScores: [1, 2, 3, 4, 5, 5000],
  tally: EMPTY_TALLY, calls: [], ...over,
});
const inNight = (over: Partial<Series> = {}): Series => ({ ...newSeries(7), phase: 'night', ...over });

describe('a series', () => {
  it('goes from night to night, carrying the meter and bringing some back', () => {
    const start = newSeries(7);
    expect(currentOffer(OFFICE, start)).toEqual([]);
    const next = finishNight(startNight(start, null), run({ score: 6250, bonus: 1250, rests: 2, chain: 'solved' }));
    expect(next).toMatchObject({ phase: 'morning', night: 2, meter: 99_850, score: 6250, bestStreak: 9, rests: 2 });
    expect(nightsSurvived(next)).toBe(1);
    const third = finishNight(startNight(next, null), run({ meter: 99_900, rests: 3, bestStreak: 4, chain: 'failed' }));
    expect(third).toMatchObject({ meter: 100_000, score: 11_250, rests: 5, bestStreak: 9, chainsSolved: 1, chainsFailed: 1 });
    expect(third.nights.map((n) => n.score)).toEqual([6250, 5000]);
    expect(planSeriesNight(OFFICE, startNight(next, null)).startMeter).toBe(99_850);
  });

  it('adds what a surprise night really paid, bonus included', () => {
    const night: Series = { ...newSeries(7), phase: 'night' };
    const world = playNight(OFFICE, planNight(OFFICE, { seed: 7, night: 1, tier: 2, conditions: ['dark'] }), REFERENCE_BOT);
    const summary = summarizeNight(world);
    expect(summary.bonus).toBeGreaterThan(0);
    expect(finishNight(night, summary).score).toBe(world.game.hourlyScores.at(-1)! + summary.bonus);
  });

  it('books points a perk paid with the night they were taken for, so nights add up to the total', () => {
    const bonus = { id: 'bonus', stations: [] } as const;
    const morning = finishNight(startNight(newSeries(7), null), run());
    const night = startNight(morning, bonus);
    expect(night.score).toBe(6500);
    for (const after of [finishNight(night, run()), abandonNight(night)]) {
      expect(after.nights.reduce((sum, n) => sum + n.score, 0)).toBe(after.score);
    }
    expect(abandonNight(night).nights.at(-1)).toMatchObject({ score: 1500, abandoned: true });
  });

  it('keeps perks, and takes the fuse into account at once, on top of a full meter too', () => {
    const morning: Series = { ...newSeries(7), night: 2, meter: 99_700 };
    const fuse = { id: 'fuse', stations: [] } as const;
    expect(startNight(morning, fuse)).toMatchObject({ meter: 100_100, perks: [fuse], phase: 'night' });
    expect(meterWith(100_000, fuse)).toBe(100_400);
    // A second fuse fills up to there again, and no higher
    expect(meterWith(100_300, fuse)).toBe(100_400);
    expect(meterWith(99_950, { id: 'shoes', stations: [] })).toBe(99_950);
    expect(meterWith(100_300, { id: 'shoes', stations: [] })).toBe(100_300);
    expect(() => startNight(startNight(morning, null), null)).toThrow();
  });

  it('keeps what stands above full over the morning, until it is lost', () => {
    const night = startNight({ ...newSeries(7), night: 2 }, { id: 'fuse', stations: [] });
    expect(night.meter).toBe(100_400);
    expect(finishNight(night, run({ meter: 100_300 })).meter).toBe(100_300);
    // Below full the morning brings back what it always does, up to full
    expect(finishNight(night, run({ meter: 99_900 })).meter).toBe(100_000);
    expect(planSeriesNight(OFFICE, night).startMeter).toBe(100_400);
  });

  it('is over when a night is lost, and counts the nights before it', () => {
    const over = finishNight(finishNightTwice(), run({ won: false, meter: 98_960, score: 700, clockMinutes: 100 }));
    expect(over).toMatchObject({ phase: 'over', meter: 98_960, score: 10_700 });
    expect(over.nights).toHaveLength(3);
    expect(nightsSurvived(over)).toBe(2);
  });

  function finishNightTwice(): Series {
    let series = newSeries(7);
    for (let i = 0; i < 2; i++) series = finishNight(startNight(series, null), run());
    return startNight(series, null);
  }

  it('charges walking out from where the meter stands, not from where the night began', () => {
    const night = inNight({ meter: 99_900 });
    // Reloaded by accident in the first seconds
    expect(abandonNight(trackMeter(night, 99_900))).toMatchObject({ phase: 'morning', meter: 99_600 });
    // Reloaded because one more alarm would have ended it
    expect(abandonNight(trackMeter(night, 99_040))).toMatchObject({ phase: 'over' });
    // Closed in the very moment it fell
    expect(abandonNight(trackMeter(night, 98_960)).phase).toBe('over');
    expect(trackMeter(newSeries(7), 99_000).meter).toBe(100_000);
  });

  it('charges 0.300 for walking out, without a morning bonus or a night to show for it', () => {
    const next = abandonNight(inNight({ night: 1, meter: 99_800 }));
    expect(next).toMatchObject({ phase: 'morning', night: 2, meter: 99_500, score: 0 });
    expect(nightsSurvived(next)).toBe(0);
    const edge = abandonNight(inNight({ meter: 99_300 }));
    expect(edge.phase).toBe('morning');
    const over = abandonNight(inNight({ meter: 99_299 }));
    expect(over.phase).toBe('over');
    expect(nightsSurvived(over)).toBe(0);
  });
});

/** Guards the targets in docs/game-design-faz-4.md against careless balance changes. */
describe('balance', () => {
  const seeds = Array.from({ length: 120 }, (_, i) => i * 7919 + 1);
  const survived = (skill: BotSkill) => seeds.map((s) => nightsSurvived(playSeries(OFFICE, s, skill))).sort((a, b) => a - b);
  const median = (sorted: number[]) => sorted[Math.floor(sorted.length / 2)]!;

  it('a quick reader lasts 8 to 10 nights', () => {
    const nights = survived(REFERENCE_BOT);
    expect(median(nights)).toBeGreaterThanOrEqual(8);
    expect(median(nights)).toBeLessThanOrEqual(10);
  }, 60_000);

  it('a slow reader lasts 4 to 5 nights and practically never falls in the first two', () => {
    const nights = survived(SLOW_BOT);
    expect(median(nights)).toBeGreaterThanOrEqual(4);
    expect(median(nights)).toBeLessThanOrEqual(5);
    expect(nights.filter((n) => n < 2).length).toBeLessThanOrEqual(2);
  }, 60_000);

  it('whoever only listens to the stations, and never reads on, is no better off than a slow reader', () => {
    const nights = survived(TRUSTING_BOT);
    const average = (list: number[]) => list.reduce((a, b) => a + b, 0) / list.length;
    expect(median(nights)).toBeLessThanOrEqual(4);
    // Its best runs are those with the cat's pact, which tells which stations not to listen to
    expect(average(nights)).toBeLessThan(average(survived(SLOW_BOT)));
    expect(nights.at(-1)).toBeLessThanOrEqual(11);
  }, 60_000);

  it('somebody who does nothing falls in the first night, but not within a minute', () => {
    for (const seed of seeds.slice(0, 60)) {
      const { game } = playNight(OFFICE, planSeriesNight(OFFICE, startNight(newSeries(seed), null)), IDLE_BOT);
      expect(game.status).toBe('lost');
      expect(game.elapsed).toBeGreaterThan(60);
    }
  });

  it('the daily shift is won by most quick readers and a third of the slow ones', () => {
    const wins = (skill: BotSkill) => {
      const days = Array.from({ length: 210 }, (_, i) => i + 1);
      return days.filter((d) => playNight(OFFICE, planDaily(d), skill).game.status === 'won').length / days.length;
    };
    const [quick, slow] = [wins(REFERENCE_BOT), wins(SLOW_BOT)];
    expect(quick).toBeGreaterThan(0.72);
    expect(quick).toBeLessThan(0.92);
    expect(slow).toBeGreaterThan(0.27);
    expect(slow).toBeLessThan(0.43);
  }, 60_000);
});
