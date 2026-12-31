import { describe, expect, it } from 'vitest';
import { LOBBY_OBJECTS, frontOf } from '../../team/lobby-objects';
import { BELL_CARD, SLEEPER, SLEEPER_BOX, sleeperClear, usingAt } from './lobby';

describe('the card about the cat on the desk', () => {
  const middle = { x: BELL_CARD.x + BELL_CARD.w / 2, y: BELL_CARD.y + BELL_CARD.h / 2 };
  const { tap } = LOBBY_OBJECTS.bell;

  it('covers nothing of the cat, asleep or awake', () => {
    expect(BELL_CARD.y).toBeGreaterThanOrEqual(SLEEPER_BOX.y + SLEEPER_BOX.h);
    expect(SLEEPER.y).toBeLessThan(BELL_CARD.y);
    expect(Math.abs(SLEEPER.x - middle.x)).toBeLessThan(1);
  });

  it('is under no name while the cat is up, for the bell or with it', () => {
    expect(sleeperClear(2, Infinity, false)[0]).toEqual(SLEEPER_BOX);
    expect(sleeperClear(Infinity, 1, false)).toEqual([SLEEPER_BOX]);
    expect(sleeperClear(Infinity, Infinity, false)[0]!.h).toBeLessThan(SLEEPER_BOX.h);
  });

  it('is the bell to a finger, and so is the cat', () => {
    expect(frontOf(middle)).toEqual(frontOf({ x: tap.x + tap.w - 1, y: tap.y + tap.h / 2 }));
    expect(frontOf(SLEEPER)).toEqual(frontOf(middle));
  });

  it('is left in sight by the name of whoever stands at the bell', () => {
    const looked = usingAt(frontOf(middle))!;
    expect(looked.y).toBeLessThanOrEqual(BELL_CARD.y);
    expect(looked.x).toBeLessThanOrEqual(BELL_CARD.x);
  });
});
