import { describe, expect, it } from 'vitest';
import { summarizeNight } from '../engine';
import { REFERENCE_BOT, SLOW_BOT, playNight, playSeries } from '../engine/bot';
import { OFFICE } from '../settings/office';
import {
  cleanLine, cleanName, compareRuns, compareSeries, dailyChallenge, decodeChallenge, encodeChallenge, rivalScoreAt, seedOf,
  seriesChallenge, standingAgainst, totalAtMorning, totalScore, type DailyChallenge, type Handover, type SeriesChallenge,
} from './challenge';
import { dailySeed, hash32, planDaily } from './daily';
import { NOTHING_CHOSEN } from './wardrobe';

const daily: DailyChallenge = {
  kind: 'daily', day: 12, score: 18_450, clockMinutes: 312, meter: 98_960,
  hourlyScores: [1500, 4200, 7600, 11_000, 15_900, 18_450], name: 'Ayşe', look: 'green', title: 'gurultu',
};
const series: SeriesChallenge = {
  kind: 'series', setting: 'office', seed: 4_000_000_000, survived: 3, nightScores: [12_000, 14_500, 1500, 16_000, 900], abandoned: [3],
  name: 'Ada', look: 'violet', title: 'kahve',
};
/** Builds a link with a valid checksum around any payload, like a tampering sender could. */
const forge = (payload: unknown, version = 2) => {
  const text = typeof payload === 'string' ? payload : JSON.stringify(payload);
  const b64 = btoa(String.fromCharCode(...new TextEncoder().encode(text))).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
  return `#m${version}.${b64}.${hash32(b64).toString(36).padStart(7, '0')}`;
};
const change = (list: unknown[], over: Record<number, unknown>) => {
  const copy = [...list];
  for (const [i, value] of Object.entries(over)) copy[Number(i)] = value;
  return copy;
};
const dailyFields = (over: Record<number, unknown> = {}) =>
  change(['daily', 12, 18_450, 312, 98_960, [...daily.hourlyScores], 'Ayşe', 2, 'gurultu'], over);
const seriesFields = (over: Record<number, unknown> = {}) =>
  change(['series', 'office', 4_000_000_000, [...series.nightScores], [3], 'Ada', 1, 'kahve'], over);

describe('challenge link', () => {
  it.each([['daily', daily, dailyFields()], ['series', series, seriesFields()]] as const)('%s: survives the round trip', (_, challenge, fields) => {
    const link = encodeChallenge(challenge);
    expect(link).toMatch(/^m2\.[\w.-]+$/);
    expect(link.length).toBeLessThan(250);
    expect(decodeChallenge(link)).toEqual({ status: 'ok', challenge });
    expect(decodeChallenge(`#${link}`)).toEqual({ status: 'ok', challenge });
    expect(decodeChallenge(forge(fields))).toEqual({ status: 'ok', challenge });
    for (const tail of ['.', ')', '...', '?utm_source=x']) expect(decodeChallenge(link + tail).status).toBe('ok');
  });

  it('works for real runs, long ones too', () => {
    const sender = { name: '', look: 'blue', title: null } as const;
    for (const seed of [1, 2, 3]) {
      const run = summarizeNight(playNight(OFFICE, planDaily(seed), REFERENCE_BOT));
      const one = dailyChallenge(run, seed, sender);
      expect(decodeChallenge(encodeChallenge(one))).toEqual({ status: 'ok', challenge: one });
      const many = seriesChallenge('office', playSeries(OFFICE, seed, SLOW_BOT), sender);
      expect(decodeChallenge(encodeChallenge(many))).toEqual({ status: 'ok', challenge: many });
    }
    const long = { ...series, survived: 399, nightScores: Array<number>(400).fill(99_999), abandoned: [] };
    expect(decodeChallenge(encodeChallenge(long)).status).toBe('ok');
  });

  it('tells no link, damaged links and other versions apart', () => {
    for (const none of ['', '#']) expect(decodeChallenge(none)).toEqual({ status: 'none' });
    for (const bad of ['#hakkinda', '#m', '#m2', '#m2WzMy', '#mx.a.b', '#2.2.3']) expect(decodeChallenge(bad)).toEqual({ status: 'broken' });
    expect(decodeChallenge('#m1.WzMyNTkwMTQ3ODhd.0abcdef')).toEqual({ status: 'version' });
    expect(decodeChallenge(forge(dailyFields(), 3))).toEqual({ status: 'version' });
    // Kinds and places a later version may add
    expect(decodeChallenge(forge(['team', 'x', 3]))).toEqual({ status: 'version' });
    expect(decodeChallenge(forge(seriesFields({ 1: 'building' })))).toEqual({ status: 'version' });
    expect(decodeChallenge(forge(['__proto__', 1])).status).toBe('version');
  });

  it('rejects every truncation and every single-character change', () => {
    for (const challenge of [daily, series]) {
      const link = encodeChallenge(challenge);
      for (let i = 1; i < link.length; i++) expect(decodeChallenge(link.slice(0, i)).status).toBe('broken');
      for (let i = 3; i < link.length; i++) {
        const swapped = link[i] === 'A' ? 'B' : 'A';
        expect(decodeChallenge(link.slice(0, i) + swapped + link.slice(i + 1)).status, `at ${i}`).toBe('broken');
      }
    }
  });

  it('rejects crafted payloads with a valid checksum', () => {
    const hostile: unknown[] = [
      'not json', '', '[', 'null', '{}', '[]', '"text"', [], [1, 2, 3], { length: 9 }, ['daily'], ['series'],
      [...dailyFields(), 'extra'], [...seriesFields(), 'extra'],
      dailyFields({ 1: 'x' }), dailyFields({ 1: 1.5 }), dailyFields({ 2: -5 }), dailyFields({ 2: 5_000_000 }), dailyFields({ 2: 40_000 }),
      dailyFields({ 3: 361 }), dailyFields({ 4: 100_001 }), dailyFields({ 4: 0 }), dailyFields({ 5: 'abc' }), dailyFields({ 5: [1, 2] }),
      dailyFields({ 5: [9, 8, 7, 6, 5, 18_450] }), dailyFields({ 5: [null, 0, 0, 0, 0, 18_450] }), dailyFields({ 6: null }), dailyFields({ 7: -1 }), dailyFields({ 7: 'x' }), dailyFields({ 7: '1' }), dailyFields({ 7: '1234567' }), dailyFields({ 7: null }),
      seriesFields({ 1: 5 }), seriesFields({ 2: -1 }), seriesFields({ 2: 2 ** 32 }), seriesFields({ 3: 5 }), seriesFields({ 3: [] }), seriesFields({ 3: [1, -1, 1] }),
      seriesFields({ 3: [1, '2', 3] }), seriesFields({ 3: Array(401).fill(1) }), seriesFields({ 4: 'x' }), seriesFields({ 4: [0] }), seriesFields({ 4: [6] }),
      seriesFields({ 4: [3, 3] }), seriesFields({ 4: [3, 2] }), seriesFields({ 4: Array(9).fill(1) }), seriesFields({ 5: { toString: 'x' } }), seriesFields({ 6: '__proto__' }), 'x'.repeat(9000),
    ];
    for (const payload of hostile) expect(decodeChallenge(forge(payload)).status, JSON.stringify(payload)?.slice(0, 60)).toBe('broken');
    // Bytes that are not UTF-8, and characters outside the alphabet
    const raw = btoa('\xff\xfe\xfa').replace(/=+$/, '').replaceAll('/', '_').replaceAll('+', '-');
    expect(decodeChallenge(`#m2.${raw}.${hash32(raw).toString(36).padStart(7, '0')}`).status).toBe('broken');
    expect(decodeChallenge('#m2.%F0%9F%9A%A8.0000000').status).toBe('broken');
  });

  it('carries what the sender wears, and still reads links from before there was a wardrobe', () => {
    const wear = { ...NOTHING_CHOSEN, head: 'crown', pal: 'gull' } as const;
    for (const challenge of [{ ...daily, look: 'pink', wear }, { ...series, look: 'blue', wear }, { ...daily, look: 'green', wear: { ...wear, hair: 'curls', hairColor: 'pink' } }, { ...series, look: 'blue', wear: { ...wear, skin: 'tan' } }, { ...daily, look: 'green', wear: { ...NOTHING_CHOSEN, beard: 'full' } }] as const) {
      expect(decodeChallenge(encodeChallenge(challenge))).toEqual({ status: 'ok', challenge });
      // Nothing chosen is the same link as ever, so the player's own are recognised
      const bare = { ...challenge, wear: NOTHING_CHOSEN };
      const { wear: _, ...old } = challenge;
      expect(encodeChallenge(bare)).toBe(encodeChallenge(old));
    }
    for (const odd of ['0123', '0123456', '01234567890', '0']) expect(decodeChallenge(forge(dailyFields({ 7: odd }))).status).toBe('broken');
    // Hoodies and parts of a later version
    expect(decodeChallenge(forge(dailyFields({ 7: 55 })))).toEqual({ status: 'ok', challenge: { ...daily, look: 'blue' } });
    expect(decodeChallenge(forge(dailyFields({ 7: '909020' })))).toMatchObject({ status: 'ok', challenge: { look: 'blue', wear: { ...NOTHING_CHOSEN, pal: 'kitten' } } });
  });

  it('accepts a surprise bonus on top of the hours, and drops an unknown title', () => {
    expect(decodeChallenge(forge(dailyFields({ 2: 23_063 }))).status).toBe('ok');
    expect(decodeChallenge(forge(dailyFields({ 8: '<b>Kral</b>' })))).toEqual({ status: 'ok', challenge: { ...daily, title: null } });
  });

  it('cleans names: 12 characters, one line, nothing invisible', () => {
    expect(cleanName('  Ayşe   Nur \n Uzunisimli ')).toBe('Ayşe Nur Uzu');
    expect(cleanName('\u202Eevil\u0000\u200B')).toBe('evil');
    expect(cleanName('Z\u0351\u0352\u0353algo')).toBe('Zalgo');
    expect([...cleanName('🚨'.repeat(20))]).toHaveLength(12);
    for (const blank of [' \t ', '\u3164', '\u2800\u2800', '\u115F\u1160', '\uFFA0', '\u200D\uFE0F']) expect(cleanName(blank)).toBe('');
    // Markup is left as it is: it is shown as text, never parsed.
    expect(cleanName('<img src=x>')).toBe('<img src=x>');
    const forged = decodeChallenge(forge(seriesFields({ 5: 'x'.repeat(300) })));
    expect(forged.status === 'ok' && forged.challenge.name).toBe('x'.repeat(12));
  });
});

describe('hand-over link', () => {
  const link: Handover = { kind: 'handover', line: 'Çay demliğin altında. Gerisi hallolur.', name: 'Ada', n: 4 };
  const read = (...fields: unknown[]) => decodeChallenge(forge(['handover', ...fields]));

  it('carries the line, the name and the number there and back', () => {
    for (const one of [link, { ...link, name: '' }, { ...link, n: 9999, line: 'ş'.repeat(80) }]) {
      expect(decodeChallenge(`#${encodeChallenge(one)}`)).toEqual({ status: 'ok', challenge: one });
      expect(encodeChallenge(one)).toMatch(/^m2\.[\w.-]+$/);
    }
  });

  it('counts anything that is no keeper number as the first', () => {
    for (const n of [0, -1, 10_000, 1.5, '7', null, 1e99, [], undefined]) {
      expect(read('Işık.', 'Ada', n), String(n)).toMatchObject({ status: 'ok', challenge: { n: 1 } });
    }
    expect(read('Işık.', 'Ada', 9999)).toMatchObject({ challenge: { n: 9999 } });
  });

  it('cleans the line like a name: one line, 80 characters, nothing invisible; markup stays text', () => {
    const line = (raw: string) => { const r = read(raw, '', 1); return r.status === 'ok' && r.challenge.kind === 'handover' ? r.challenge.line : r.status; };
    expect(line('  Bir\n iki\t üç \u202E')).toBe('Bir iki üç');
    expect([...(line('🚨'.repeat(200)) as string)]).toHaveLength(80);
    expect(line('<img src=x onerror=alert(1)>')).toBe('<img src=x onerror=alert(1)>');
    expect(cleanLine('a'.repeat(100))).toHaveLength(80);
  });

  it('is damaged without a line or with the wrong shape', () => {
    for (const fields of [['', 'Ada', 1], ['\u200B ', 'Ada', 1], [5, 'Ada', 1], ['x', 5, 1], ['x', 'Ada'], ['x', 'Ada', 1, 2], []]) {
      expect(read(...fields).status, JSON.stringify(fields)).toBe('broken');
    }
    const text = encodeChallenge(link);
    for (let i = 1; i < text.length; i++) expect(decodeChallenge(text.slice(0, i)).status).toBe('broken');
  });
});

describe('the rival', () => {
  it('replays a daily shift along the clock', () => {
    const score = (seconds: number) => rivalScoreAt(daily, seconds);
    expect([0, 10, 20, 40].map(score)).toEqual([0, 750, 1500, 4200]);
    // Fell at 05:12, so everything is in by then and nothing comes after.
    expect(score((312 / 60) * 20)).toBe(18_450);
    for (let s = 1; s <= 120; s++) expect(score(s)).toBeGreaterThanOrEqual(score(s - 1));
    expect(rivalScoreAt({ ...daily, clockMinutes: 0, score: 0, hourlyScores: Array<number>(6).fill(0) }, 100)).toBe(0);
  });

  it('is measured in nights held out, not in night numbers', () => {
    // Nights 1, 2 and 4 were held out, 3 was walked out of (a perk had paid 1500 before it), 5 was the end.
    expect([1, 2, 3].map((held) => totalAtMorning(series, held))).toEqual([12_000, 26_500, 44_000]);
    expect(standingAgainst(series, 0)).toEqual({ state: 'chasing', total: 12_000 });
    expect(standingAgainst(series, 2)).toEqual({ state: 'chasing', total: 44_000 });
    expect(standingAgainst(series, 3)).toEqual({ state: 'decisive', total: 44_900 });
    expect(standingAgainst(series, 4)).toEqual({ state: 'passed', total: 44_900 });
    expect([totalScore(series), totalScore(daily)]).toEqual([44_900, 18_450]);
    expect([seedOf(series), seedOf(daily)]).toEqual([4_000_000_000, dailySeed(12)]);
  });

  it('who walked out of the last night too has held out all the others', () => {
    const decoded = decodeChallenge(forge(seriesFields({ 4: [3, 5] })));
    expect(decoded.status === 'ok' && decoded.challenge).toMatchObject({ survived: 3, abandoned: [3, 5] });
  });

  it('is beaten by nights first, points second', () => {
    expect([compareRuns(2, 1), compareRuns(1, 2), compareRuns(1, 1)]).toEqual(['win', 'loss', 'tie']);
    expect(compareSeries({ survived: 4, nightScores: [1] }, series)).toBe('win');
    expect(compareSeries({ survived: 2, nightScores: [999_999] }, series)).toBe('loss');
    expect(compareSeries({ survived: 3, nightScores: [44_901] }, series)).toBe('win');
    expect(compareSeries(series, series)).toBe('tie');
  });
});
