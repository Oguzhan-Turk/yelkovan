import { describe, expect, it } from 'vitest';
import { TEAM_BOT } from './bot';
import { Party } from './testing';

const SEEDS = 24;
const mean = (values: readonly number[]): number => values.reduce((a, b) => a + b, 0) / values.length;

/** Three floors with the same number of equally good bots; nobody helps out elsewhere. */
function measure(crew: number): { score: number; meter: number; nights: number; load: number } {
  const floors = [];
  const solved = [];
  for (let seed = 1; seed <= SEEDS; seed++) {
    const party = new Party(seed, crew * 3, 0, { ...TEAM_BOT, roves: false });
    floors.push(...party.play(3));
    solved.push(...party.bots.map((b) => b.own!.solved));
  }
  return { score: mean(floors.map((f) => f.score)), meter: mean(floors.map((f) => f.meter)), nights: mean(floors.map((f) => f.nights)), load: mean(solved) };
}

describe('floors of three, four and five people', () => {
  const [three, four, five] = [3, 4, 5].map(measure) as [ReturnType<typeof measure>, ReturnType<typeof measure>, ReturnType<typeof measure>];

  it('end up level when everybody is equally good', () => {
    // One floor's score varies by about 12% from game to game; the size of the crew moves it by far less.
    for (const other of [four, five]) {
      expect(Math.abs(other.score / three.score - 1)).toBeLessThan(0.06);
      expect(Math.abs(other.meter - three.meter)).toBeLessThan(90);
      expect(Math.abs(other.nights - three.nights)).toBeLessThan(0.12);
    }
  });

  it('give everybody the same amount to do', () => {
    for (const other of [four, five]) expect(Math.abs(other.load / three.load - 1)).toBeLessThan(0.08);
  });
});
