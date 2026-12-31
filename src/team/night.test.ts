import { describe, expect, it } from 'vitest';

import { OFFICE } from '../settings/office';
import { floorsFor, TEAM } from './config';
import { blackoutMoment, blackoutNight, mercyAfter, nightCost, planTeamNight, tallyVotes, teamSurprise } from './night';

const SEEDS = Array.from({ length: 60 }, (_, i) => i * 7919 + 1);
const night = (seed: number, number: number, people: number) => planTeamNight(OFFICE, { seed, night: number, people, meter: 100_000, perks: [] });

describe('the plan of a night', () => {
  it('has as many floors as the table says', () => {
    const table = { 2: 1, 4: 1, 5: 2, 8: 2, 9: 3, 15: 3, 16: 4, 20: 4 };
    for (const [players, floors] of Object.entries(table)) expect(floorsFor(Number(players)), players).toBe(floors);
  });

  it('is the same script on every floor, only closer together with more people', () => {
    for (const seed of SEEDS.slice(0, 20)) {
      // The first night has no chain, so nothing is cut out of the order of alarms.
      const [three, five] = [night(seed, 1, 3).script.entries, night(seed, 1, 5).script.entries];
      expect(five.length).toBeGreaterThan(three.length * 1.5);
      three.forEach((entry, i) => expect({ ...five[i], at: 0 }).toEqual({ ...entry, at: 0 }));
      expect(five[0]!.at).toBe(three[0]!.at);
    }
  });

  it('brings the same chain at the same moment, for two only two stations long', () => {
    for (const seed of SEEDS.slice(0, 20)) {
      const [two, three, five] = [2, 3, 5].map((people) => night(seed, 2, people).script.chain!);
      expect(five).toEqual(three);
      expect(two!.at).toBe(three!.at);
      expect(three!.story.parts).toHaveLength(3);
      expect(two!.story.parts).toEqual(three!.story.parts.slice(0, 2));
    }
  });

  it('puts the blackout into night two or three, clear of the chain and the morning', () => {
    const nights = new Set<number>();
    for (const seed of SEEDS) {
      const number = blackoutNight(OFFICE, seed, 3);
      nights.add(number);
      const plan = night(seed, number, 4);
      const at = blackoutMoment(seed, plan);
      const chain = plan.script.chain!.at * 1000;
      expect(at % TEAM.stepMs).toBe(0);
      expect(at).toBeGreaterThanOrEqual(TEAM.blackout.earliestMs);
      expect(at + TEAM.blackout.limitMs).toBeLessThan(120_000);
      expect(at + TEAM.blackout.limitMs <= chain || at > chain + 10_000, `${at} ${chain}`).toBe(true);
    }
    expect([...nights].sort()).toEqual([2, 3]);
    expect(blackoutNight(OFFICE, 1, 2)).toBe(2);
  });

  it('has a surprise in night two or three, never darkness on top of the blackout', () => {
    for (const seed of SEEDS) {
      expect(teamSurprise(OFFICE, seed, 1)).toBeNull();
      const kinds = [2, 3].map((n) => teamSurprise(OFFICE, seed, n));
      expect(kinds.filter((k) => k !== null)).toHaveLength(1);
      expect(kinds).not.toContain('dark');
    }
  });
});

describe('the vote', () => {
  it('goes to the majority, and to the seed when it is a tie', () => {
    expect(tallyVotes([1, 3, 0], 1, 1, 0)).toBe(1);
    const ties = SEEDS.map((seed) => tallyVotes([2, 0, 2], seed, 1, 0));
    expect(new Set(ties)).toEqual(new Set([0, 2]));
    expect(ties).toEqual(SEEDS.map((seed) => tallyVotes([2, 0, 2], seed, 1, 0)));
    expect(new Set(SEEDS.map((seed) => tallyVotes([0, 0, 0], seed, 1, 0)))).toEqual(new Set([0, 1, 2]));
  });
});

describe('mercy', () => {
  const played = (...losses: number[]) => [{ night: 1, losses, mercy: 1 }];
  const usual = TEAM.mercy.usualLoss * nightCost(1);

  it('makes mistakes cheaper after a bad night and dearer after a good one, within bounds', () => {
    expect(mercyAfter([], 3)).toBe(1);
    expect(mercyAfter(played(usual, usual, usual), 3)).toBeCloseTo(1, 9);
    expect(mercyAfter(played(usual * 2), 3)).toBeLessThan(1);
    expect(mercyAfter(played(usual / 2), 3)).toBeGreaterThan(1);
    expect(mercyAfter(played(1e9), 3)).toBe(TEAM.mercy.min);
    expect(mercyAfter(played(0), 3)).toBe(TEAM.mercy.max);
    // Fewer floors make a building easier to save, so mistakes weigh more there.
    expect(mercyAfter([], 1)).toBeGreaterThan(mercyAfter([], 2));
    expect(mercyAfter([], 2)).toBeGreaterThan(mercyAfter([], 3));
    expect(mercyAfter(played(0), 1)).toBe(TEAM.mercy.max);
    // It listens to the building, not to a floor.
    expect(mercyAfter(played(usual / 2, usual * 1.5), 3)).toBeCloseTo(1, 9);
  });

  it('changes what mistakes cost and nothing about the alarms', () => {
    const at = (mercy: number) => planTeamNight(OFFICE, { seed: 3, night: 2, people: 4, meter: 100_000, perks: [], mercy });
    expect(at(0.5).config.meter.cost.timeout / at(1).config.meter.cost.timeout).toBeCloseTo(0.5, 1);
    expect(at(0.5).script).toEqual(at(1).script);
    // Three missed parts of a chain in the dearest night still leave a full meter above the floor.
    const kinds = new Set<string | null>();
    for (const seed of SEEDS.slice(0, 30)) {
      for (const night of [1, 2, 3, 4, 5]) {
        kinds.add(teamSurprise(OFFICE, seed, night));
        for (const people of [2, 3, 4, 5]) {
          const { cost, max, floor } = planTeamNight(OFFICE, { seed, night, people, meter: 100_000, perks: [], mercy: TEAM.mercy.max }).config.meter;
          expect(cost.timeout * Math.min(people, 3)).toBeLessThan(max - floor);
        }
      }
    }
    expect(kinds).toContain('sparse-costly');
  });
});
