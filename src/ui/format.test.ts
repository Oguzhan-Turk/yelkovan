import { describe, expect, it } from 'vitest';
import { clockDative, formatClock, formatCost, formatScore, formatUptime, shareText } from './format';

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

  it('builds the share text from the design', () => {
    expect(shareText({ clockMinutes: 312, resolved: 41, uptime: 99_184, score: 18_450 }, 'mobile')).toBe(
      "Nöbetçi 🚨 Mobilci olarak 05:12'ye kadar dayandım\n41 incident · uptime %99.184 · 18.450 puan",
    );
  });
});
