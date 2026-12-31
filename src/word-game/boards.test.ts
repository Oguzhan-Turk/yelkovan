import { describe, expect, it } from 'vitest';
import { WORDS } from '../content/word-list';
import { boards, fingerprint } from './boards';

const passes = (base: number, many: number): string[][] => Array.from({ length: many * 16 }, (_, game) => [...boards(WORDS, base, game)]);
const clash = (on: readonly string[]): string[] => on.flatMap((a) => on.filter((b) => a !== b && b.includes(a)).map((b) => `${a} ${b}`));

describe('the words of a game', () => {
  const played = passes(7, 3);
  it('are twenty-five, none twice', () => {
    for (const on of played) expect(new Set(on).size).toBe(25);
  });
  it('do not come twice within the sixteen games of a pass, and each comes once in it', () => {
    for (let no = 0; no < 3; no++) expect(played.slice(no * 16, (no + 1) * 16).flat().sort()).toEqual([...WORDS].sort());
  });
  it('never hold one another, over many seeds', () => {
    for (let base = 0; base < 40; base++) for (const game of [0, 5, 11, 15, 16, 31]) expect(clash(boards(WORDS, base, game)), `${base} ${game}`).toEqual([]);
  });
  it('leave the last four boards of a pass out of the first four of the next', () => {
    for (let base = 0; base < 20; base++) {
      const before = new Set([12, 13, 14, 15].flatMap((g) => boards(WORDS, base, g)));
      const after = [16, 17, 18, 19].flatMap((g) => boards(WORDS, base, g));
      expect(after.filter((w) => before.has(w))).toEqual([]);
    }
  });
  it('are the same for the same numbers, and others for others', () => {
    expect(boards(WORDS, 7, 21)).toEqual(boards(WORDS, 7, 21));
    expect(boards(WORDS, 8, 0)).not.toEqual(boards(WORDS, 7, 0));
    expect(boards(WORDS, 7, 16)).not.toEqual(boards(WORDS, 7, 0));
  });
  it('come from a list of any length, everybody as often as anybody in the long run', () => {
    const list = Array.from({ length: 60 }, (_, i) => `W${i}.`);
    const seen = new Map<string, number>();
    for (let game = 0; game < 600; game++) for (const word of boards(list, 3, game)) seen.set(word, (seen.get(word) ?? 0) + 1);
    // Two boards a pass: fifty of sixty, so each comes in about five passes of six
    for (const word of list) expect(seen.get(word)! / 300).toBeGreaterThan(0.75);
    expect(() => boards(list.slice(0, 24), 1, 0)).toThrow();
  });
  it('know another list by its fingerprint', () => {
    expect(fingerprint(WORDS)).toBe(fingerprint([...WORDS]));
    expect(fingerprint([...WORDS.slice(1), 'YENİ'])).not.toBe(fingerprint(WORDS));
  });
});
