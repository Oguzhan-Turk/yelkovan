import { describe, expect, it } from 'vitest';
import { createRng } from '../engine/rng';
import { floorsFor, TEAM } from './config';
import { countsOf, dealt, hooksOf, isStale, mixed, moveTo, pastWith, roundsTogether, finalSeats, shortDoor, type Player, type Seated } from './doors';

const people = (seats: readonly (number | null)[], bots: readonly number[] = []): Seated[] => seats.map((seat, i) => ({ id: i + 1, seat, bot: bots.includes(i + 1) }));
const sizes = (seats: ReadonlyMap<number, number>, doors: number): number[] => countsOf([...seats.values()].map((seat) => ({ seat })), doors).sort();
const players = (n: number, bots = 0): Player[] => Array.from({ length: n + bots }, (_, i) => ({ id: i + 1, seat: null, bot: i >= n, past: '' }));
const split = (seats: ReadonlyMap<number, number>): string =>
  [...new Set(seats.values())].map((d) => [...seats].filter(([, seat]) => seat === d).map(([id]) => id).sort((a, b) => a - b).join()).sort().join('|');

describe('a click on a door', () => {
  it('hangs the tag there, from nowhere or from another door', () => {
    expect(moveTo(people([null, null, null, null, null]), 2, 1, 1)).toEqual({ gives: null });
    expect(moveTo(people([0, 0, 0, 1, 1]), 2, 1, 1)).toEqual({ gives: null });
  });
  it('is welcome wherever it makes the floors more even, also after others have left', () => {
    expect(moveTo(people([0, 0, 0, 0, 0]), 2, 2, 1)).toEqual({ gives: null });
  });
  it('sends no co-worker away from a floor that is not full', () => {
    const seats = [0, 0, 0, 0, 0, 1, 1, 1, 2, 2, 2, 2, 2, 3, 3, 3];
    expect(moveTo(people(seats, [8]), 4, 1, 1)).toEqual({ gives: null });
  });
  it('does nothing at the own door, at one that is not there, or for somebody who is not', () => {
    const all = people([0, 0, 0, 1, 1]);
    expect([moveTo(all, 2, 1, 0), moveTo(all, 2, 1, 2), moveTo(all, 2, 1, -1), moveTo(all, 2, 9, 0)]).toEqual([null, null, null, null]);
  });
  it('lets a floor have one more than its share, but not two', () => {
    // 4 + 4: a fifth may come, a sixth may not
    expect(moveTo(people([0, 0, 0, 0, 1, 1, 1, 1]), 2, 5, 0)).toEqual({ gives: null });
    expect(moveTo(people([0, 0, 0, 0, 0, 1, 1, 1]), 2, 6, 0)).toBeNull();
    // Whoever is grey fills the emptiest later on, so the first ones may all go to one door
    expect(moveTo(people([0, 0, 0, null, null, null, null, null]), 2, 4, 0)).toEqual({ gives: null });
    expect(moveTo(people([0, 0, 0, null, null]), 2, 4, 0)).toBeNull();
  });
  it('makes a co-worker give way, who takes the hook that has become free', () => {
    expect(moveTo(people([0, 0, 0, 1, 1], [5]), 2, 1, 1)).toEqual({ gives: null });
    expect(moveTo(people([0, 0, 0, 1, 1], [3]), 2, 4, 0)).toEqual({ gives: { id: 3, to: 1 } });
    // From nowhere: the co-worker goes where the most room is
    expect(moveTo(people([0, 0, 0, null, 1], [3]), 2, 4, 0)).toEqual({ gives: { id: 3, to: 1 } });
  });
  it('lets any two sit together after the lever, whatever the head count', () => {
    for (let n = 5; n <= TEAM.maxPlayers; n++) {
      for (let seed = 1; seed <= 5; seed++) {
        const doors = floorsFor(n);
        const seats = mixed(players(n), doors, createRng(seed));
        const all = players(n).map((p) => ({ ...p, seat: seats.get(p.id)! }));
        for (const a of all) for (const b of all) if (a.seat !== b.seat) expect(moveTo(all, doors, a.id, b.seat) ?? moveTo(all, doors, b.id, a.seat), `${n}: ${a.id} and ${b.id}`).not.toBeNull();
      }
    }
  });
});

describe('the hooks', () => {
  it('are as many as there are people, spread evenly', () => {
    expect(hooksOf(people(Array(13).fill(null)), 3).sort()).toEqual([4, 4, 5]);
    expect(hooksOf(people([1, 1, 1, null, null]), 2)).toEqual([2, 3]);
    expect(hooksOf(people([0, 0, 0, 0, 0, 1, 1, 1]), 2)).toEqual([5, 3]);
  });
  it('show the short door at a difference of two', () => {
    expect(shortDoor(people([0, 0, 0, 0, 0, 1, 1, 1]), 2)).toBe(1);
    expect(shortDoor(people([0, 0, 0, 1, 1]), 2)).toBeNull();
    expect(shortDoor(people([0, 0, 0, null, null]), 2)).toBeNull();
  });
});

describe('the lever', () => {
  it('spreads everybody evenly, at any head count, and gives everybody a floor', () => {
    for (let n = 5; n <= TEAM.maxPlayers; n++) {
      for (const real of [1, 2, 5, n - 1, n]) {
        const doors = floorsFor(n);
        const seats = mixed(players(real, n - real), doors, createRng(n));
        expect(seats.size).toBe(n);
        const all = sizes(seats, doors);
        expect(all.at(-1)! - all[0]!, `${real} of ${n}: ${all.join()}`).toBeLessThanOrEqual(1);
      }
    }
  });
  it('leaves nobody real alone among co-workers', () => {
    for (let real = 2; real <= 8; real++) {
      for (let seed = 1; seed <= 20; seed++) {
        const seats = mixed(players(real, 13 - real), 3, createRng(seed));
        const counts = countsOf([...seats].filter(([id]) => id <= real).map(([, seat]) => ({ seat })), 3);
        expect(counts, `${real}`).not.toContain(1);
      }
    }
  });
  it('never brings back what hangs there', () => {
    for (const n of [5, 6, 8, 13, 20]) {
      const doors = floorsFor(n);
      let now = players(n);
      for (let seed = 1; seed <= 30; seed++) {
        const seats = mixed(now, doors, createRng(seed));
        const next = now.map((p) => ({ ...p, seat: seats.get(p.id)! }));
        if (now[0]!.seat !== null) expect(split(seats)).not.toBe(split(new Map(now.map((p) => [p.id, p.seat!]))));
        now = next;
      }
    }
  });
  it('remembers the evening: fewer pairs meet again than by chance', () => {
    const repeats = (remembers: boolean): number => {
      let sum = 0;
      for (let evening = 1; evening <= 12; evening++) {
        let now = players(12);
        const roll = createRng(evening);
        for (let round = 0; round < 3; round++) {
          const seats = mixed(now.map((p) => (remembers ? p : { ...p, past: '' })), 3, roll);
          for (const a of now) for (const b of now) if (a.id < b.id && seats.get(a.id) === seats.get(b.id)) sum += roundsTogether(a.past, b.past);
          now = now.map((p) => ({ ...p, seat: seats.get(p.id)!, past: pastWith(p.past, seats.get(p.id)!) }));
        }
      }
      return sum;
    };
    expect(repeats(true)).toBeLessThan(repeats(false) * 0.7);
  });
  it('is quick with a full house', () => {
    const all = players(20).map((p) => ({ ...p, past: '01230123' }));
    const start = performance.now();
    for (let i = 0; i < 10; i++) mixed(all, 4, createRng(i));
    expect((performance.now() - start) / 10).toBeLessThan(60);
  });
});

describe('who was where', () => {
  it('is counted from the latest round back, also for whoever came later', () => {
    expect(roundsTogether('012', '2')).toBe(1);
    expect(roundsTogether('0-1', '0-2')).toBe(1);
    expect(pastWith('0'.repeat(TEAM.mix.remembers), 3)).toBe(`${'0'.repeat(TEAM.mix.remembers - 1)}3`);
  });
  it('is stale after two rounds on the same floors, until somebody moves', () => {
    const all: Player[] = [{ id: 1, seat: 0, bot: false, past: '100' }, { id: 2, seat: 1, bot: false, past: '11' }];
    expect(isStale(all)).toBe(true);
    expect(isStale([{ ...all[0]!, seat: 1 }, all[1]!])).toBe(false);
    expect(isStale([all[0]!, { ...all[1]!, past: '1' }])).toBe(false);
  });
});

describe('when the lifts leave', () => {
  it('whoever has no floor goes to the emptiest, and nobody else is moved', () => {
    const { doors, seats } = finalSeats(people([0, 0, 0, 0, null, null, null, 1]), 2, createRng(1));
    expect(doors).toBe(2);
    expect([1, 2, 3, 4].map((id) => seats.get(id))).toEqual([0, 0, 0, 0]);
    expect(sizes(seats, 2)).toEqual([4, 4]);
  });
  it('fills the short floors with co-workers last', () => {
    const seats = dealt(people([null, null, null, null, null], [1, 2, 3]), 2, createRng(4));
    expect(seats.get(4)).not.toBe(seats.get(5));
  });
  it('sends co-workers over to where somebody has gone, and moves no real person', () => {
    const { seats } = finalSeats(people([0, 0, 0, 0, 0, 1, 1], [4, 5]), 2, createRng(1));
    expect(sizes(seats, 2)).toEqual([3, 4]);
    expect([1, 2, 3, 6, 7].map((id) => seats.get(id))).toEqual([0, 0, 0, 1, 1]);
  });
  it('leaves nobody alone when the others have gone: then there are fewer floors', () => {
    expect(finalSeats(people([0, 0, 0, 1]), 2, createRng(1))).toMatchObject({ doors: 1 });
    expect(finalSeats(people([0, 0, 1, 1]), 2, createRng(1))).toMatchObject({ doors: 2 });
  });
});
