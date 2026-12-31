import { describe, expect, it } from 'vitest';
import { timedGames } from './timed-games';

/** One of the long ones (`SIMULATIONS`, vite.config.ts). A few quick games of the same kind are in timer.test.ts. */
describe('a few hundred timed games of dice', () => {
  it('no turn is longer than its clock allows, the game goes on, and nobody learns anything', () => {
    const { turns, ...rest } = timedGames(1, 240);
    expect(turns).toBeGreaterThan(2000);
    for (const [what, n] of Object.entries(rest)) expect(n, what).toBeGreaterThan(10);
  });
});
