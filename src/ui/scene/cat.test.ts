import { describe, expect, it } from 'vitest';
import { Cat, type Perch } from './cat';

const NAP: Perch = { floor: { x: 80, y: 90 }, seat: { x: 89, y: 92 }, nap: true };
const FAR: Perch = { floor: { x: 21, y: 40 }, seat: { x: 9, y: 36 }, station: 'far' };
const NEAR: Perch = { floor: { x: 79, y: 81 }, station: 'near' };
const COAT = { fur: '', stripe: '', cream: '' };
const FRAME = 1 / 60;

/** Seconds until a guide that is sent to `perch` is up there and still. */
function arrival(perch: Perch, calm = false): number {
  const cat = new Cat([NAP, FAR, NEAR], COAT, 'guide', calm, 1.5);
  const there = perch.seat ?? perch.floor;
  for (let seconds = FRAME; seconds < 5; seconds += FRAME) {
    cat.update(FRAME, new Set([perch.station!]), perch);
    const { x, y } = cat.position;
    if (Math.hypot(x - there.x, y - there.y) < 0.1) return seconds;
  }
  return Infinity;
}

describe('the guiding cat', () => {
  it('is sitting at a station when the rules count it as there, however far it is', () => {
    for (const perch of [FAR, NEAR]) expect(arrival(perch)).toBeCloseTo(1.5, 0.9);
  });

  it('takes as long where nothing moves', () => {
    expect(arrival(FAR, true)).toBeCloseTo(1.5, 1);
  });

  it('does not stay by a ringing station it was not sent to', () => {
    for (const calm of [false, true]) {
      const cat = new Cat([NAP, FAR], COAT, 'guide', calm, 1.5);
      for (let i = 0; i < 180; i++) cat.update(FRAME, new Set(['far']), FAR);
      // Long enough for the stroll to the other end of the room
      for (let i = 0; i < 480; i++) cat.update(FRAME, new Set(['far']), null);
      expect(cat.position).toEqual(NAP.seat);
    }
  });
});
