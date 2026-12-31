import { expect, it } from 'vitest';

const sources = import.meta.glob<string>(['../**/*.ts', '!../**/*.test.ts', '!../content/**'], { query: '?raw', import: 'default', eager: true });
/** "seri" with any Turkish ending. English "series" and ids like "seri-kapisma" are not it. */
const SERI = /(?<!\p{L})seri(?:(?:[ydnms]|l[ae]r)\p{L}*|)(?![\p{L}-])/iu;

it('the long mode is called Uzun Nöbet and the daily streak "üst üste", never "seri"', () => {
  for (const word of ['Yeni seri', 'Seriye başla', 'serin bitsin', 'SERİLER'.toLocaleLowerCase('tr'), 'seridekinden', '3 günlük seri.']) expect(word).toMatch(SERI);
  for (const word of ['series', 'openSeries', "'seri-kapisma'", 'serif', 'serialize']) expect(word).not.toMatch(SERI);

  expect(Object.keys(sources).length).toBeGreaterThan(40);
  const found = Object.entries(sources).flatMap(([file, code]) =>
    code.split('\n').filter((line) => SERI.test(line)).map((line) => `${file}: ${line.trim()}`));
  expect(found).toEqual([]);
});
