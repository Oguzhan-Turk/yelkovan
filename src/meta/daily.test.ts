import { describe, expect, it } from 'vitest';
import { CONFIG } from '../engine';
import { OFFICE } from '../settings/office';
import { currentStreak, dailySeed, dailyStatus, dailySurprise, dayNumber, hash32, planDaily, startDaily } from './daily';

const at = (iso: string) => dayNumber(Date.parse(iso));

describe('daily shift', () => {
  it('starts with #1 on 28 December 2026 and turns at midnight in Türkiye', () => {
    expect(at('2026-12-27T20:59:59Z')).toBe(0);
    expect(at('2026-12-27T21:00:00Z')).toBe(1);
    expect(at('2026-12-28T20:59:59Z')).toBe(1);
    expect(at('2026-12-28T21:00:00Z')).toBe(2);
    expect(at('1970-01-01T00:00:00Z')).toBeLessThan(-20_000);
  });

  it('has its own fixed seed per day', () => {
    expect(new Set(Array.from({ length: 1000 }, (_, i) => dailySeed(i - 500))).size).toBe(1000);
    // Pinned: a change here would give two versions of the game different nights on the same day.
    expect(dailySeed(1)).toBe(hash32('nobetci-gunluk-1'));
    expect(dailySeed(1)).toBe(3259014788);
  });

  it('has a surprise from the date: every kind and one plain day in seven, never the same twice in a row', () => {
    const kinds = OFFICE.surprises.length + 1;
    for (let week = -5; week < 60; week++) {
      const days = Array.from({ length: kinds }, (_, i) => dailySurprise(week * kinds + 1 + i));
      expect(new Set(days).size).toBe(kinds);
    }
    for (let day = -200; day < 400; day++) expect(dailySurprise(day)).not.toBe(dailySurprise(day + 1));
  });

  it('is one night for everybody: no help, full meter, always as hard', () => {
    const plan = planDaily(5);
    // Its night number is 1, and first nights normally come with every clue highlighted
    expect(plan.night).toBe(1);
    expect(planDaily(5)).toEqual(plan);
    expect(planDaily(6).script).not.toEqual(plan.script);
    expect(plan).toMatchObject({ perks: [], startMeter: 100_000, tier: 7 });
    for (const tier of [1, 2, 7]) {
      const daily = { ...CONFIG.daily, tier };
      expect(planDaily(5, { ...CONFIG, daily }).config.highlight).toEqual({ hours: 0, stations: [] });
    }
    expect(plan.conditions).toEqual([dailySurprise(5)].filter(Boolean));
  });

  it('uses up the official attempt at the start and counts the streak', () => {
    const one = startDaily(null, 5);
    expect(one).toEqual({ day: 5, streak: 1, score: null });
    expect(startDaily(one, 6).streak).toBe(2);
    expect(startDaily(one, 7).streak).toBe(1);
    expect([dailyStatus(null, 5), dailyStatus(one, 5), dailyStatus({ ...one, score: 0 }, 5), dailyStatus(one, 6)])
      .toEqual(['open', 'abandoned', 'played', 'open']);
  });

  it('ignores a record from the future: the clock was ahead, or storage is damaged', () => {
    for (const day of [6, 400, Number.MAX_SAFE_INTEGER]) {
      const last = { day, streak: 9, score: 10 };
      expect(dailyStatus(last, 5)).toBe('open');
      expect(currentStreak(last, 5)).toBe(0);
      expect(startDaily(last, 5)).toEqual({ day: 5, streak: 1, score: null });
    }
  });

  it('shows a streak until a whole day is missed', () => {
    const last = { day: 6, streak: 4, score: 1 };
    expect([6, 7, 8].map((today) => currentStreak(last, today))).toEqual([4, 4, 0]);
  });
});
