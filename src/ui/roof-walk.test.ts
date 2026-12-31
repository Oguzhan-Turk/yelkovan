import { describe, expect, it } from 'vitest';
import { TO_DOOR, WALK, stepOf } from './roof-walk';

const along = (way: 'in' | 'out', ms: number) => Array.from({ length: ms / 10 + 1 }, (_, i) => ({ t: i * 10, ...stepOf(way, i * 10) }));

describe('the way over the roof', () => {
  it('in: he reaches the door, it is open, he is gone, and only then the window comes alive; all within a second and a half', () => {
    const steps = along('in', WALK.inMs);
    expect(WALK.inMs).toBeLessThanOrEqual(1500);
    expect(steps[0]).toMatchObject({ x: 0, size: 1, shown: 1, open: 0, alive: 0 });
    expect(steps.at(-1)).toMatchObject({ x: TO_DOOR, shown: 0, open: 0, alive: 1 });
    for (const s of steps) {
      if (s.shown < 1) expect(s.x).toBeGreaterThan(TO_DOOR * 0.99);
      if (s.shown < 0.95 && s.shown > 0) expect(s.open).toBeGreaterThan(0.95);
      if (s.alive > 0) expect(s.shown).toBe(0);
    }
  });
  it('out: he comes through the open door, and ends where he always stands, looking as he always does', () => {
    const steps = along('out', WALK.outMs);
    expect(steps[0]).toMatchObject({ x: TO_DOOR, shown: 0 });
    for (const s of steps) if (s.shown > 0 && s.shown < 1) expect(s.open).toBeGreaterThan(0.5);
    const last = steps.at(-1)!;
    expect(last).toMatchObject({ size: 1, shown: 1, gait: 0, open: 0 });
    expect([last.x, last.facing.x, last.facing.y].map((n) => Math.round(n * 1000) / 1000)).toEqual([0, 0.42, 0.9]);
  });
  it('is walked and not run: an even pace, never much above its mean', () => {
    for (const [way, ms] of [['in', WALK.inMs], ['out', WALK.outMs]] as const) {
      const moves = along(way, ms).map(({ x }, i, all) => (i ? Math.abs(x - all[i - 1]!.x) : 0)).filter((d) => d > 0);
      const mean = TO_DOOR / moves.length;
      expect(Math.max(...moves)).toBeLessThan(mean * 1.3);
      // Units of the building in a second; it was over 50 when it looked like running
      expect(Math.max(...moves) * 100).toBeLessThan(32);
    }
  });
  it('never jumps', () => {
    for (const [way, ms] of [['in', WALK.inMs], ['out', WALK.outMs]] as const) {
      const steps = along(way, ms);
      for (const [i, s] of steps.entries()) if (i > 0) expect(Math.abs(s.x - steps[i - 1]!.x)).toBeLessThan(1);
    }
  });
});
