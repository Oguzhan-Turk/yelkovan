/** Returns a float in [0, 1). */
export type Rng = () => number;

/** mulberry32: small, fast, and good enough for shuffling alarms. */
export function createRng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function pick<T>(rng: Rng, items: readonly T[]): T {
  const item = items[Math.floor(rng() * items.length)];
  if (item === undefined) throw new Error('pick() needs a non-empty list');
  return item;
}

/** Hands out items in random order and only repeats once all have been used. */
export function createBag<T>(rng: Rng, items: readonly T[]): () => T {
  let bag: T[] = [];
  let last: T | undefined;
  return () => {
    if (bag.length === 0) {
      bag = [...items];
      for (let i = bag.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [bag[i], bag[j]] = [bag[j]!, bag[i]!];
      }
      // Items are drawn from the end; avoid a back-to-back repeat across refills.
      if (bag.length > 1 && bag[bag.length - 1] === last) bag.unshift(bag.pop()!);
    }
    const item = bag.pop();
    if (item === undefined) throw new Error('createBag() needs a non-empty list');
    last = item;
    return item;
  };
}
