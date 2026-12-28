import { describe, expect, it } from 'vitest';
import { summarizeRun, type Run } from '../engine';
import { playBot, REFERENCE_BOT } from '../engine/bot';
import { challengeText, clockDative, formatClock, formatCost, formatScore, formatUptime, shareText } from './format';
import { nearMisses } from './near-miss';

describe('format', () => {
  it('formats clock, uptime, cost and score', () => {
    expect(formatClock(0)).toBe('00:00');
    expect(formatClock(312)).toBe('05:12');
    expect(formatUptime(100_000)).toBe('%100.000');
    expect(formatUptime(98_960)).toBe('%98.960');
    expect(formatCost(80)).toBe('−0.080');
    expect(formatScore(950)).toBe('950');
    expect(formatScore(18_450)).toBe('18.450');
    expect(formatScore(1_234_567)).toBe('1.234.567');
  });

  it.each([
    [312, "05:12'ye"], [480, "08:00'e"], [360, "06:00'ya"], [220, "03:40'a"], [80, "01:20'ye"],
    [129, "02:09'a"], [66, "01:06'ya"], [130, "02:10'a"], [170, "02:50'ye"], [0, "00:00'a"],
  ])('dative suffix for %i minutes', (minutes, expected) => {
    expect(clockDative(minutes)).toBe(expected);
  });

  const run = { role: 'mobile', clockMinutes: 312, resolved: 41, uptime: 99_184, score: 18_450 } as const;

  it('builds the share text from the design', () => {
    const lines = '41 incident · uptime %99.184 · 18.450 puan\nUnvan: Staging Avcısı';
    const text = (day: number | null, official: boolean) => shareText({ run, title: 'Staging Avcısı', day, official });
    expect(text(12, true)).toBe(`Nöbetçi #12 🚨 Mobilci · 05:12\n${lines}`);
    expect(text(12, false)).toBe(`Nöbetçi #12 (antrenman) 🚨 Mobilci · 05:12\n${lines}`);
    expect(text(null, false)).toBe(`Nöbetçi 🚨 Mobilci · 05:12\n${lines}`);
    expect(challengeText(run)).toBe("Nöbetçi'de 05:12'ye kadar dayandım, 18.450 puan. Aynı nöbet, sıra sende:");
  });
});

describe('near misses', () => {
  const base: Run = summarizeRun(playBot(1, REFERENCE_BOT));
  const lost = (over: Partial<Run>): Run => ({ ...base, won: false, score: 10_000, elapsed: 100, ...over });
  const rival = { seed: 1, day: null, role: 'mobile', name: 'Ayşe', score: 10_400, clockMinutes: 300, uptime: 99_000, hourlyScores: [], title: null } as const;

  it('knows how close it was', () => {
    expect(nearMisses(lost({ elapsed: 226.3 }), 0, null, '')).toEqual(["08:00'e 14 saniye kalmıştı."]);
    expect(nearMisses(lost({ elapsed: 147 }), 0, null, '')).toEqual(["05:00'e 3 saniye kalmıştı."]);
    expect(nearMisses(lost({}), 10_230, null, '')).toEqual(['Rekoruna 230 puan kaldı.']);
    expect(nearMisses(lost({}), 0, rival, 'Ayşe')).toEqual(['Ayşe ile aranda 400 puan vardı.']);
  });

  it('says nothing when it was not close, and never more than two things', () => {
    expect(nearMisses(lost({}), 50_000, { ...rival, score: 90_000 }, 'Ayşe')).toEqual([]);
    expect(nearMisses({ ...lost({}), won: true, elapsed: 240 }, 9000, null, '')).toEqual([]);
    expect(nearMisses(lost({ elapsed: 230 }), 10_100, rival, 'Ayşe')).toHaveLength(2);
  });
});
