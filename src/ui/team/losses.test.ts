import { describe, expect, it } from 'vitest';
import { OFFICE } from '../../settings/office';
import { bubbleAt } from '../scene/art';
import { missNail } from './floor-show';
import { HEAP, Heap, SMALL, isSmall } from './losses';

describe('which losses are worth a number', () => {
  it('a colleague\'s slip and a prank are only counted; what we did ourselves, and an alarm nobody came to, are not', () => {
    expect(isSmall('wrong', 'meter', 28, false)).toBe(true);
    expect(isSmall('prank', 'meter', 20, false)).toBe(true);
    expect(isSmall('wrong', 'meter', 28, true)).toBe(false);
    expect(isSmall('missed', 'meter', 40, false)).toBe(false);
    expect(isSmall('wrong', 'meter', SMALL, false)).toBe(false);
    expect(isSmall('rude', 'score', 5, false)).toBe(false);
  });

  it('says them together once they are as much as a missed alarm, and begins anew', () => {
    const heap = new Heap();
    expect(heap.add('wrong', 40)).toBeNull();
    expect(heap.add('prank', 20)).toBeNull();
    expect(heap.add('wrong', 45)).toEqual({ n: 105, causes: ['wrong', 'prank'] });
    expect(105).toBeGreaterThanOrEqual(HEAP);
    expect(heap.add('wrong', 45)).toBeNull();
  });
});

it('what a missed alarm has cost hangs below the clock of the next one there', () => {
  for (const s of OFFICE.room.stations) {
    const nail = missNail(s);
    // Half of a clock, and half of the tag above its string
    expect(nail.y - bubbleAt(s).y, s.id).toBeGreaterThan(7);
    expect(nail.y, s.id).toBeLessThan(s.box.y + s.box.h);
  }
});
