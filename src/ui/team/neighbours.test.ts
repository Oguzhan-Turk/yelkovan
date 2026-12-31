import { describe, expect, it } from 'vitest';
import type { FloorBrief } from '../../team/protocol';
import { PANES } from '../team-art/house';
import { moodOf, panesOf, percentOf, strollOf } from './neighbours';

const NOW = 50_000;
const floor = (over: Partial<FloorBrief> = {}): FloorBrief => ({ meter: 100_000, score: 0, alive: true, heads: 4, guests: 0, help: 0, chain: 0, danger: false, rings: [], lamps: 0, who: [], ...over });
const lit = (f: FloorBrief): number => panesOf(f, 2, NOW).filter((p) => p.light > 0.3).length;

describe('the windows of a floor', () => {
  it('are its meter: all of them warm, then fewer and restless, then none', () => {
    const all = [100_000, 99_700, 99_500, 99_350, 99_200, 99_050].map((meter) => lit(floor({ meter })));
    expect(all[0]).toBe(6);
    all.slice(1).forEach((n, i) => expect(n).toBeLessThanOrEqual(all[i]!));
    expect(all.at(-1)).toBeGreaterThan(0);
    expect(all.at(-1)).toBeLessThan(3);
    expect(lit(floor({ alive: false }))).toBe(0);
    expect(panesOf(floor(), 0, NOW).some((p) => p.flickers)).toBe(false);
    expect(panesOf(floor({ meter: 99_300 }), 0, NOW).some((p) => p.flickers)).toBe(true);
    expect([moodOf(floor()), moodOf(floor({ meter: 99_300 })), moodOf(floor({ alive: false }))]).toEqual(['well', 'trouble', 'fallen']);
  });

  it('turn red for a call, in the windows that ring where that is known', () => {
    expect(panesOf(floor(), 1, NOW).filter((p) => p.calls)).toHaveLength(0);
    expect(panesOf(floor({ help: NOW + 1 }), 1, NOW).filter((p) => p.calls)).toHaveLength(3);
    expect(panesOf(floor({ help: NOW + 1, alive: false }), 1, NOW).filter((p) => p.calls)).toHaveLength(0);
    const known = panesOf(floor({ help: NOW + 1 }), 1, NOW, { people: [], ringing: new Map([['giris', 0.5]]) });
    expect(known.map((p) => p.calls)).toEqual([false, false, false, true, false, false]);
    expect(known[3]!.alarm).toBe(0.5);
  });

  it('say how much with as few digits as it takes', () => {
    expect([100_000, 99_999, 99_960, 99_049].map(percentOf)).toEqual(['100', '99.9', '99.9', '99.0']);
  });
});

it('somebody whose place nobody knows is always at a window or on the way to one, and never jumps', () => {
  for (const [nth, id] of ['Ada', 'Mert', 'Gececi', 'Kurye 2'].entries()) {
    let before = strollOf(id, nth, 0).x;
    for (let t = 0; t < 90; t += 1 / 12) {
      const { x, gait } = strollOf(id, nth, t);
      expect(x).toBeGreaterThan(PANES[0]!.x);
      expect(x).toBeLessThan(PANES.at(-1)!.x + PANES.at(-1)!.w);
      expect(Math.abs(x - before)).toBeLessThan(6);
      if (gait === 0) expect(PANES.some((p) => x > p.x && x < p.x + p.w)).toBe(true);
      before = x;
    }
  }
});
