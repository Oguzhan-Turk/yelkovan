import { describe, expect, it } from 'vitest';
import { planDarts, slotsOf, stuckAt } from './dart-plan';

const WINDOWS = [[1173, 781], [1920, 1080], [2560, 900], [390, 844], [320, 568], [844, 390], [768, 1024]] as const;

describe('the roof while darts fly', () => {
  it('has room for everybody in every window, nobody over anybody, and the clock over all of them', () => {
    for (const [width, height] of WINDOWS) for (let n = 3; n <= 26; n++) {
      const { k, left, w, h, spots, size, tower, far } = planDarts(width, height, n);
      const where = `${width}x${height} with ${n}`;
      expect(w * k, where).toBeCloseTo(width, 3);
      expect(h * k, where).toBeCloseTo(height, 3);
      expect(left, where).toBeGreaterThanOrEqual(0);
      expect(left + w, where).toBeLessThanOrEqual(1600.01);
      for (const [i, p] of spots.entries()) {
        expect(p.x - size * 9, where).toBeGreaterThan(left);
        expect(p.x + size * 9, where).toBeLessThan(left + w);
        expect(p.y, where).toBeGreaterThan(far - 1);
        expect(p.y, where).toBeLessThan(h - 40);
        // The face of the clock is free
        expect(p.y - size * 21, where).toBeGreaterThan(tower.y - 31 * tower.size);
        for (const q of spots.slice(i + 1)) if (q.row === p.row) expect(Math.abs(p.x - q.x), where).toBeGreaterThan(size * 18);
        for (const q of spots) if (q.row === p.row + 1) expect(p.y - q.y, where).toBeGreaterThan(size * 20);
      }
      // Large enough for a finger
      if (n <= 12) expect(size * 9 * k, where).toBeGreaterThan(width < 400 || height < 400 ? 20 : 34);
    }
  });
  it('is as large as possible for a team of eight on a laptop', () => {
    const { size, k } = planDarts(1173, 781, 8);
    expect(size * 20 * k).toBeGreaterThan(110);
  });
});

describe('a dart that sticks', () => {
  it('leaves the face free, and two are never in the same place', () => {
    const all = Array.from({ length: 24 }, (_, i) => stuckAt(i));
    for (const [i, { head }] of all.entries()) {
      expect(Math.hypot(head.x, head.y + 12.9)).toBeGreaterThan(5.8);
      for (const other of all.slice(i + 1)) expect(Math.hypot(head.x - other.head.x, head.y - other.head.y)).toBeGreaterThan(1.8);
    }
    for (const [i, { head }] of all.slice(0, 12).entries()) for (const other of all.slice(i + 1, 12)) expect(Math.hypot(head.x - other.head.x, head.y - other.head.y)).toBeGreaterThan(3.1);
  });
  it('stays where it is while others come and go', () => {
    const first = slotsOf([[1, 9], [2, 9], [3, 9]], new Map());
    expect([...first.values()].map((d) => d.slot)).toEqual([0, 1, 2]);
    const second = slotsOf([[1, 9], [3, 9], [2, 8], [4, 9]], first);
    expect(second.get(3)).toEqual({ at: 9, slot: 2 });
    expect(second.get(2)).toEqual({ at: 8, slot: 0 });
    expect(second.get(4)).toEqual({ at: 9, slot: 1 });
  });
});
