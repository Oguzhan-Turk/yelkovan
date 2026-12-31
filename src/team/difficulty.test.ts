import { describe, expect, it } from 'vitest';
import { PEOPLE, type TeamBotSkill } from './bot';
import { Party } from './testing';

const GAMES = 12;
const KINDS = [PEOPLE.strong, PEOPLE.usual, PEOPLE.weak];
/** A third of each; whom an odd number has one more of changes from game to game. */
const mixed = (seed: number) => (index: number): TeamBotSkill => KINDS[(index + seed) % 3]!;

/** Share of games, of three nights unless told otherwise, in which the whole building is saved. */
function saved(players: number, skill: (seed: number) => (index: number) => TeamBotSkill, games = GAMES, nights = 3): number {
  let full = 0;
  for (let seed = 1; seed <= games; seed++) {
    const party = new Party(seed + 9000, players, 0, skill(seed));
    party.play(nights);
    if (party.bots[0]!.end!.full) full += 1;
  }
  return full / games;
}
const mean = (values: readonly number[]): number => values.reduce((a, b) => a + b, 0) / values.length;

/**
 * A weekly game among colleagues, and every week a few more or fewer of them turn up:
 * everybody should save the building now and then, nobody every time, and a week with ten
 * must not feel different from a week with twelve. The bands are wide because so few games
 * say little; the numbers in config.ts were tuned with hundreds for every size of group.
 */
describe('a building of nine to fifteen people', () => {
  const sizes = [9, 10, 11, 12, 13, 14, 15];
  const mixedGroups = sizes.map((n) => saved(n, mixed, 4 * GAMES));
  const ends = [9, 10, 15];
  const weakGroups = ends.map((n) => saved(n, () => () => PEOPLE.weak, 2.5 * GAMES));
  // About nine of ten: too close to the limit for as few games as the others get
  const strongGroups = ends.map((n) => saved(n, () => () => PEOPLE.strong, 2.5 * GAMES));

  it('is saved about every other time by a mixed group', () => {
    expect(mean(mixedGroups)).toBeGreaterThan(0.38);
    expect(mean(mixedGroups)).toBeLessThan(0.68);
  });
  it('is neither hopeless nor a gift for any size of group', () => {
    mixedGroups.forEach((share, i) => {
      expect(share, `${sizes[i]} people`).toBeGreaterThanOrEqual(0.25);
      expect(share, `${sizes[i]} people`).toBeLessThanOrEqual(0.85);
    });
  });
  it('is within reach for people who play for the first time', () => {
    // One evening in five, by the hundreds of games in config.ts
    expect(mean(weakGroups)).toBeGreaterThan(0.12);
    expect(Math.min(...weakGroups)).toBeGreaterThan(0);
  });
  it('is not a matter of course for a practised group, but skill counts', () => {
    expect(mean(strongGroups)).toBeLessThan(0.95);
    expect(mean(strongGroups)).toBeGreaterThan(mean(mixedGroups));
    expect(mean(mixedGroups)).toBeGreaterThan(mean(weakGroups));
  });
});

describe('a round of any length', () => {
  const lengths = [2, 3, 4, 5];
  const shares = (skill: (seed: number) => (index: number) => TeamBotSkill) => lengths.map((nights) => saved(12, skill, 3 * GAMES, nights));

  it('is saved about as often by a mixed group, so that none is a gift', () => {
    shares(mixed).forEach((share, i) => {
      expect(share, `${lengths[i]} nights`).toBeGreaterThan(0.4);
      expect(share, `${lengths[i]} nights`).toBeLessThan(0.82);
    });
  });
  it('is hard for newcomers, but not out of reach', () => {
    shares(() => () => PEOPLE.weak).forEach((share, i) => {
      expect(share, `${lengths[i]} nights`).toBeGreaterThan(0.04);
      expect(share, `${lengths[i]} nights`).toBeLessThan(0.5);
    });
  });
});
