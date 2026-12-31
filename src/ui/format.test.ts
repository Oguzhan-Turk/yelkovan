import { describe, expect, it } from 'vitest';
import { EMPTY_TALLY, summarizeNight, type NightRun } from '../engine';
import { REFERENCE_BOT, playNight } from '../engine/bot';
import { plan } from '../engine/testing';
import { SETTING_IDS, settingById } from '../settings';
import { LIGHTHOUSE } from '../settings/lighthouse';
import { OFFICE } from '../settings/office';
import {
  actionName, clockDative, dailyChallengeText, dailyLabel, dailyShareText, fooledLine, formatClock, formatCost, formatGain, formatMeter, formatScore,
  seriesChallengeText, seriesShareText,
} from './format';
import { dailyNearMisses, seriesNearMisses } from './near-miss';

describe('format', () => {
  it('formats clock, meter, cost and score', () => {
    expect(formatClock(0)).toBe('00:00');
    expect(formatClock(312)).toBe('05:12');
    expect(formatMeter(100_000)).toBe('%100.000');
    expect(formatMeter(98_960)).toBe('%98.960');
    expect(formatCost(80)).toBe('−0.080');
    expect(formatGain(250)).toBe('+0.250');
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

  const series = { mode: 'Uzun Nöbet', survived: 8, fellIn: 9, score: 61_200 };

  it('builds the share text of a series from the design', () => {
    expect(seriesShareText(series, 'Kahve Bağımlısı')).toBe('Yelkovan 🌙 8 gece dayandı\nUzun Nöbet · 9. gecede düştü · 61.200 puan\nUnvan: Kahve Bağımlısı');
    expect(seriesShareText({ mode: 'Uzun Nöbet', survived: 0, fellIn: 1, score: 900 }, 'X')).toBe('Yelkovan 🌙 İlk sabahı göremedi\nUzun Nöbet · 1. gecede düştü · 900 puan\nUnvan: X');
    expect(seriesChallengeText(series)).toBe("Yelkovan, Uzun Nöbet: 8 gece dayandım, 61.200 puan. Aynı geceler, sıra sende:");
  });

  it('calls the daily shift what the menu calls it', () => {
    expect(dailyLabel(2, true)).toBe('Günün Nöbeti #2');
    expect(dailyLabel(2, false)).toBe('Günün Nöbeti #2 (antrenman)');
  });

  it('does not wave a caller away', () => {
    for (const { words } of [OFFICE, LIGHTHOUSE]) {
      expect(actionName(words, 'ignore', true)).toBe('Dinle');
      expect(actionName(words, 'ignore', false)).toBe(words.actions.ignore);
      expect(actionName(words, 'scale', true)).toBe(words.actions.scale);
    }
  });

  it('builds the share text of a daily shift', () => {
    const info = { day: 12, official: true, won: false, clockMinutes: 252, score: 18_450, surprise: 'Sessiz gece' };
    expect(dailyShareText(info, 'X')).toBe("Yelkovan #12 🌙 04:12'ye kadar dayandı\nSessiz gece · 18.450 puan\nUnvan: X");
    expect(dailyShareText({ ...info, official: false, won: true, surprise: null }, 'X')).toBe('Yelkovan #12 (antrenman) 🌙 sabahı gördü\n18.450 puan\nUnvan: X');
    expect(dailyChallengeText(info)).toBe("Günün Nöbeti #12: 04:12'ye kadar dayandım, 18.450 puan. Aynı gece, sıra sende:");
  });
});

describe('near misses', () => {
  const base = summarizeNight(playNight(OFFICE, plan(), REFERENCE_BOT));
  const lost = (over: Partial<NightRun> = {}): NightRun => ({ ...base, won: false, score: 10_000, elapsed: 50, ...over });
  const sender = { name: 'Ada', look: 'blue', title: null } as const;
  const daily = { ...sender, kind: 'daily', day: 1, score: 10_400, clockMinutes: 300, meter: 99_000, hourlyScores: [] } as const;
  const series = { ...sender, kind: 'series', setting: 'office', seed: 1, survived: 5, nightScores: [10, 10, 10, 10, 10, 50], abandoned: [] } as const;

  it('knows how close a daily shift was', () => {
    expect(dailyNearMisses(lost({ elapsed: 106.3 }), null, '')).toEqual(["06:00'ya 14 saniye kalmıştı."]);
    expect(dailyNearMisses(lost({ elapsed: 57 }), null, '')).toEqual(["03:00'e 3 saniye kalmıştı."]);
    expect(dailyNearMisses(lost(), daily, 'Ada')).toEqual(['Ada ile aranda 400 puan vardı.']);
    expect(dailyNearMisses(lost({ won: true, elapsed: 120 }), { ...daily, score: 90_000 }, 'Ada')).toEqual([]);
  });

  it('knows how close a series was, in nights first', () => {
    const none = { nights: 0, score: 0 };
    expect(seriesNearMisses(lost(), { survived: 4, score: 1 }, none, series, 'Ada')).toEqual(['Ada ile aranda 1 gece vardı.']);
    expect(seriesNearMisses(lost(), { survived: 5, score: 95 }, none, series, 'Ada')).toEqual(['Ada ile aranda 5 puan vardı.']);
    expect(seriesNearMisses(null, { survived: 4, score: 1 }, { nights: 5, score: 9 }, null, '')).toEqual(['Rekoruna 1 gece kaldı.']);
    expect(seriesNearMisses(null, { survived: 5, score: 95 }, { nights: 5, score: 100 }, null, '')).toEqual(['Rekoruna 5 puan kaldı.']);
    expect(seriesNearMisses(lost(), { survived: 9, score: 95 }, { nights: 5, score: 100 }, series, 'Ada')).toEqual([]);
    expect(seriesNearMisses(lost({ elapsed: 110 }), { survived: 4, score: 1 }, { nights: 5, score: 9 }, series, 'Ada')).toHaveLength(2);
  });
});

it('names whoever fooled the player, with the right ending for every station there is', () => {
  const fooled = (station: string, n = 4) => fooledLine({ ...EMPTY_TALLY, fooledAt: { [station]: n } });
  expect(SETTING_IDS.flatMap((id) => settingById(id).room.stations.map((s) => fooled(s.id)))).toEqual([
    "En çok Ödeme'ye kandın (4 kez).", "En çok Giriş'e kandın (4 kez).", "En çok Ana Sayfa'ya kandın (4 kez).",
    "En çok Arama'ya kandın (4 kez).", "En çok Uygulama'ya kandın (4 kez).", "En çok Bildirim'e kandın (4 kez).",
    "En çok Fener'e kandın (4 kez).", "En çok Sis Düdüğü'ne kandın (4 kez).", "En çok Jeneratör'e kandın (4 kez).",
    "En çok Pompa'ya kandın (4 kez).", "En çok Telsiz'e kandın (4 kez).", "En çok İskele'ye kandın (4 kez).",
  ]);
  expect(fooledLine({ ...EMPTY_TALLY, missedAt: { pompa: 9 }, fooledAt: { fener: 1, iskele: 2 } })).toBe("En çok İskele'ye kandın (2 kez).");
  expect(fooledLine({ ...EMPTY_TALLY, missedAt: { pompa: 9 } })).toBeNull();
});
