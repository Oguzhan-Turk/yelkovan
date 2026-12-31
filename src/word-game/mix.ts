import type { Rng } from '../engine/rng';
import type { Id, Team } from './rules';

/** Who sat where in one game. */
export type Sides = ReadonlyMap<Id, Team>;

/** Every way to put `size` of `n` people on one side, as bits. */
function* halves(n: number, size: number): Generator<number> {
  let bits = (1 << size) - 1;
  while (bits < 1 << n) {
    yield bits;
    // The next larger number with as many ones
    const low = bits & -bits;
    const up = bits + low;
    bits = (((up ^ bits) / low) >> 2) | up;
  }
}

/**
 * Two teams of the same size, or one more, in which the fewest pairs sit together again after the games of this evening. The
 * two teams of the last game do not come back, whatever their colours, as long as there is another way; and among equals
 * not those that sit there already. At most 18 people: beyond that there are too many ways to look at.
 */
export function mixed(ids: readonly Id[], games: readonly Sides[], seated: Sides, roll: Rng): Readonly<Record<Team, readonly Id[]>> {
  const n = ids.length;
  const met = ids.map((a) => ids.map((b) => games.filter((g) => g.has(a) && g.get(a) === g.get(b)).length));
  /** Whether everybody who is in `sides` would sit with the same people again. */
  const sameAs = (sides: Sides | undefined): ((bits: number) => boolean) => {
    let [everybody, blue] = [0, 0];
    ids.forEach((id, i) => { if (sides?.has(id)) { everybody |= 1 << i; if (sides.get(id) === 'blue') blue |= 1 << i; } });
    // A single one of them sits with nobody they know
    return (bits) => (everybody & (everybody - 1)) !== 0 && ((bits & everybody) === blue || (~bits & everybody) === blue);
  };
  const [last, now] = [sameAs(games.at(-1)), sameAs(seated)];
  let best: number[] = [];
  let least = Infinity;
  for (const bits of halves(n, Math.ceil(n / 2))) {
    let again = 0;
    for (let i = 1; i < n; i++) for (let j = 0; j < i; j++) if (((bits >> i) & 1) === ((bits >> j) & 1)) again += met[i]![j]!;
    // In this order: the last game, the pairs, the present seats
    const cost = (last(bits) ? 1e6 : 0) + again + (now(bits) ? 0.5 : 0);
    if (cost < least) [best, least] = [[], cost];
    if (cost === least) best.push(bits);
  }
  const bits = best[Math.floor(roll() * best.length)]!;
  const [one, two] = [ids.filter((_, i) => (bits >> i) & 1), ids.filter((_, i) => !((bits >> i) & 1))];
  return roll() < 0.5 ? { blue: one, red: two } : { blue: two, red: one };
}
