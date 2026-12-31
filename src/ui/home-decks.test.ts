import { describe, expect, it } from 'vitest';
import { HOME_SECRETS } from '../content/home-secrets';
import { HOME_OBJECTS, HOME_SECRET_IDS, RARE_CHANCE, type HomeObject, type HomeObjectId } from '../meta/home-secrets';
import { Chatter, Decks, Leaps, type Dice } from './home-decks';

/** The same throws every time. */
const seeded = (seed = 7): Dice => () => (seed = (seed * 48271) % 2147483647) / 2147483647;
/** Never rare: the die that decides on that is thrown before the one that picks a card. */
const never: Dice = () => 0.999;
const OBJECTS = Object.keys(HOME_OBJECTS) as HomeObjectId[];
/** Pokes as far apart that nobody loses patience. */
const APART = 60_000;

const idOf = (answer: ReturnType<Decks['poke']>): string => (answer.kind === 'reaction' ? answer.id : 'bored');

describe('the secrets of the home screen', () => {
  it('are a list where each way to answer is there once', () => {
    expect(new Set(HOME_SECRET_IDS).size).toBe(HOME_SECRET_IDS.length);
    expect(HOME_SECRET_IDS).toHaveLength(42);
  });

  it('every object has one plain reaction to begin with', () => {
    for (const id of OBJECTS) {
      const { reactions }: HomeObject = HOME_OBJECTS[id];
      expect(reactions.filter((r) => r.after === 0 && !r.made), id).toHaveLength(1);
    }
  });
});

describe('fish', () => {
  it('jump for one touch in three or four, now and then twice in a row, and never keep anybody waiting for more than eight', () => {
    const leaps = new Leaps(seeded(5));
    const gaps: number[] = [];
    for (let i = 0, gap = 0; i < 20_000; i++) {
      gap++;
      if (!leaps.next()) continue;
      gaps.push(gap);
      gap = 0;
    }
    const mean = gaps.reduce((sum, gap) => sum + gap, 0) / gaps.length;
    expect(mean).toBeGreaterThan(3);
    expect(mean).toBeLessThan(4);
    expect(gaps.filter((gap) => gap === 1).length / gaps.length).toBeGreaterThan(0.05);
    expect(new Set(gaps)).toEqual(new Set([1, 2, 3, 4, 5, 6, 7, 8]));
  });

  it('are as unlikely as at the beginning once one has jumped, whatever made it', () => {
    const until = (leaps: Leaps): number => { let n = 1; while (!leaps.next()) n++; return n; };
    const leaps = new Leaps(never);
    expect([until(leaps), until(leaps)]).toEqual([8, 8]);
    for (let i = 0; i < 5; i++) leaps.next();
    leaps.seen();
    expect(until(leaps)).toBe(8);
  });
});

describe('decks', () => {
  it('begin with the plainest reaction, and open the others in their order', () => {
    for (let seed = 1; seed < 60; seed++) {
      for (const object of OBJECTS) {
        const { reactions, rare }: HomeObject = HOME_OBJECTS[object];
        const decks = new Decks(seeded(seed), () => []);
        for (let poke = 0; poke < 8; poke++) {
          const id = idOf(decks.poke(object, poke * APART));
          if (id !== rare) expect(reactions.find((r) => r.id === id)!.after, `${object} ${id}`).toBeLessThanOrEqual(poke);
          else expect(poke).toBeGreaterThan(0);
        }
      }
    }
  });

  it('never show the same thing twice in a row, and are used up before they start again', () => {
    for (const object of OBJECTS) {
      const { reactions }: HomeObject = HOME_OBJECTS[object];
      const cards = reactions.filter((r) => !r.made).length;
      if (cards < 2) continue;
      const decks = new Decks((() => { const dice = seeded(3); return () => 0.07 + dice() * 0.92; })(), () => []);
      const dealt = Array.from({ length: 400 }, (_, i) => idOf(decks.poke(object, i * APART)));
      dealt.forEach((id, i) => expect(id, `${object} at ${i}`).not.toBe(dealt[i - 1]));
      // Once everything is open: every card comes back within one deck and the next
      const late = dealt.slice(20);
      for (let i = 0; i + 2 * cards - 1 <= late.length; i++) expect(new Set(late.slice(i, i + 2 * cards - 1)).size, object).toBe(cards);
    }
  });

  it('do not begin at the beginning for somebody who has been here before', () => {
    const found = ['meow', 'stretch', 'tail', 'aerial', 'paw', 'sleep'].map((id) => `officeCat.${id}`);
    const firsts = new Set(Array.from({ length: 80 }, (_, i) => idOf(new Decks(seeded(i * 26_843_545 + 1), () => found).poke('officeCat', 0))));
    expect(firsts.size).toBeGreaterThanOrEqual(6);
  });

  it('leave out what is not possible right now, and do not lose it', () => {
    const decks = new Decks(never, () => []);
    const dealt = Array.from({ length: 20 }, (_, i) => idOf(decks.poke('islandCat', i * APART, { can: (id) => id !== 'chase' })));
    expect(dealt).not.toContain('chase');
    expect(Array.from({ length: 5 }, (_, i) => idOf(decks.poke('islandCat', (20 + i) * APART)))).toContain('chase');
  });

  it('hold something rare, one time in fifteen, never first and never twice in a row', () => {
    expect(RARE_CHANCE).toBeCloseTo(1 / 15);
    const always = new Decks(() => 0, () => []);
    expect(Array.from({ length: 5 }, (_, i) => idOf(always.poke('keeper', i * APART)) === 'salute')).toEqual([false, true, false, true, false]);
    const just = new Decks(() => RARE_CHANCE, () => []);
    expect(Array.from({ length: 5 }, (_, i) => idOf(just.poke('keeper', i * APART)))).not.toContain('salute');
    const fair = new Decks(seeded(11), () => []);
    const rare = Array.from({ length: 6000 }, (_, i) => idOf(fair.poke('officeCat', i * APART))).filter((id) => id === 'fish').length;
    expect(rare / 6000).toBeGreaterThan(0.05);
    expect(rare / 6000).toBeLessThan(0.075);
  });

  it('get bored of whoever insists, not of whoever is curious', () => {
    const decks = new Decks(never, () => []);
    const row = (object: HomeObjectId, count: number, from: number, step = 1000): string[] => Array.from({ length: count }, (_, i) => idOf(decks.poke(object, from + i * step)));
    expect(row('officeCat', 7, 0).indexOf('bored')).toBe(6);
    // Something else in between, or a rest, and it is willing again
    row('officeCat', 5, 100_000);
    decks.poke('moon', 105_000);
    expect(row('officeCat', 6, 106_000)).not.toContain('bored');
    expect(row('officeCat', 20, 300_000, 13_000)).not.toContain('bored');
    // Each window for itself
    for (let i = 0; i < 40; i++) expect(decks.poke('darkWindows', 900_000 + i * 1000, { part: String(i % 7) }).kind).toBe('reaction');
    expect(Array.from({ length: 4 }, (_, i) => decks.poke('darkWindows', 990_000 + i * 1000, { part: '1' }).kind).at(-1)).toBe('bored');
  });
});

describe('what is said', () => {
  it('starts with the simplest line, then two or three reactions go by without a word', () => {
    for (const who of ['officeCat', 'islandCat', 'keeper'] as const) {
      const chatter = new Chatter(seeded(5), () => []);
      const said = Array.from({ length: 600 }, () => chatter.line(who));
      expect(said[0]).toBe(HOME_SECRETS[who][0]);
      const lines = said.filter((line) => line !== null);
      lines.forEach((line, i) => expect(line).not.toBe(lines[i - 1]));
      const gaps = said.map((line, i) => (line ? i : -1)).filter((i) => i >= 0).map((at, i, all) => at - (all[i - 1] ?? at - 3));
      expect(Math.min(...gaps)).toBe(3);
      expect(Math.max(...gaps)).toBe(4);
      expect(new Set(lines)).toEqual(new Set(who === 'officeCat' ? [...HOME_SECRETS[who], HOME_SECRETS.officeCatRare] : HOME_SECRETS[who]));
    }
  });

  it('waits for the next reaction where nothing can be said', () => {
    const chatter = new Chatter(seeded(5), () => []);
    expect(chatter.line('keeper', true)).toBeNull();
    expect(chatter.line('keeper')).not.toBeNull();
  });
});
