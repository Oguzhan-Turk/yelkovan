import { createRng, type ConditionKind } from '../engine';
import { createBag, deriveSeed } from '../engine/rng';

/**
 * The twist of an evening (docs/game-design-faz-9.md §8): one small change to every round of it, made only
 * of things the game has anyway. It turns with the evenings a building plays, not with the calendar: a team
 * that plays every day has another one every day, and one that comes once a week misses none.
 *
 *   cat:       every floor has its hidden cat every night
 *   blackout:  the fuse goes every night
 *   crowd:     a campaign night on all floors, every night
 *   quiet:     few alarms and dear mistakes, every night
 *   plain:     nothing
 */
export const TWISTS = ['cat', 'blackout', 'crowd', 'quiet', 'plain'] as const;
export type Twist = (typeof TWISTS)[number];

const SALT = 0x3ee4;
/** The first evening of a building is an ordinary one, and every third after it. */
const PLAIN_EVERY = 3;
const SPECIAL = TWISTS.filter((t) => t !== 'plain');

/** `evenings`: how many the building has played before this one. The others take turns, and none comes twice in a row. */
export function twistOf(evenings: number): Twist {
  const at = Math.max(0, Math.floor(evenings));
  if (at % PLAIN_EVERY === 0) return 'plain';
  const draw = createBag(createRng(deriveSeed(SALT)), SPECIAL);
  const before = at - Math.ceil(at / PLAIN_EVERY);
  for (let i = 0; i < before; i++) draw();
  return draw();
}

const SURPRISES: Readonly<Partial<Record<Twist, ConditionKind>>> = { crowd: 'mix-scale', quiet: 'sparse-costly' };

/** The surprise a twist brings to every night, instead of the usual ones; null leaves them as they are. */
export const surpriseOf = (twist: Twist): ConditionKind | null => SURPRISES[twist] ?? null;
