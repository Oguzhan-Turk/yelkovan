import { describe, expect, it } from 'vitest';
import { roomOf } from '../meta/team-link';
import { HELP, HELP_HIT } from './help';
import { LIFT, asksFirst, roomPage } from './lift';
import { game, room } from './testing';

describe('the lift back to the waiting room', () => {
  it('leads to the main page with the link of the same building', () => {
    const id = 'a1'.repeat(32);
    expect(roomOf(new URL(roomPage(id), 'http://x.test/kelime-salonu.html').hash)).toBe(id);
  });

  it('asks whoever plays in a running game, and nobody else', () => {
    const g = game();
    expect(asksFirst(g.on.teller.client)).toBe(true);
    expect(asksFirst(g.off.desks[0]!.client)).toBe(true);
    expect(asksFirst(g.owl.client)).toBe(false);
    expect(asksFirst(room(2).seats[0]!.client)).toBe(false);
  });

  it('stands in the top right corner, inside the picture and clear of "?"', () => {
    expect([LIFT.x - 4 >= 1112, LIFT.x + LIFT.w + 4 <= 1160, LIFT.y - 4 >= 28, LIFT.y + LIFT.h + 3 <= 84]).toEqual([true, true, true, true]);
    expect(LIFT.x - 4).toBeGreaterThan(HELP.x + HELP_HIT);
  });
});
