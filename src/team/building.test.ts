import { describe, expect, it } from 'vitest';
import { distance } from '../engine';
import { OFFICE } from '../settings/office';
import { besideDoor, lineUp, outside } from './building';

describe('the crew of a floor as the night begins', () => {
  const { start, floor } = OFFICE.room;
  it('stands next to each other around the middle, whoever is alone in the middle', () => {
    expect(lineUp(start, 0, 1).x).toBe(start.x);
    for (let count = 2; count <= 7; count++) {
      const spots = Array.from({ length: count }, (_, i) => lineUp(start, i, count));
      expect(spots[0]!.x + spots[count - 1]!.x).toBeCloseTo(2 * start.x);
      spots.forEach((spot, i) => {
        expect(spot.x > floor.x && spot.x < floor.x + floor.w && spot.y > floor.y && spot.y < floor.y + floor.h).toBe(true);
        for (const other of spots.slice(i + 1)) expect(distance(spot, other), `${count}`).toBeGreaterThanOrEqual(5);
      });
    }
  });
});

it('whoever is sent to a door gets a spot of their own that nobody stands on, the nearest first', () => {
  for (const doors of [2, 3, 4]) for (let door = 0; door < doors; door++) {
    expect(besideDoor(door, doors, 0, [])).toEqual(outside(door, doors, 0));
    const standing = [outside(door, doors, 0), outside(door, doors, 2)];
    const sent = [0, 1, 2].map((rank) => besideDoor(door, doors, rank, standing));
    expect(sent[0]).toEqual(outside(door, doors, 1));
    [...sent, ...standing].forEach((spot, i, all) => { for (const other of all.slice(i + 1)) expect(distance(spot, other)).toBeGreaterThan(3); });
    // With all of them taken it is still before that door
    expect(besideDoor(door, doors, 7, Array.from({ length: 6 }, (_, i) => outside(door, doors, i)))).toEqual(outside(door, doors, 1));
  }
});
