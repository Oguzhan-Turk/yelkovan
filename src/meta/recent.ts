import { toList } from './saved';

/**
 * Lists that keep only the latest of something. Two of them can only become one without bringing
 * old things back if it is known what came after what, so beside each entry stands its number in
 * the order they came: a count that only goes up. Merging is then the same from both sides, in
 * any order, and as often as one likes.
 */
export interface Recent<T> {
  /** The newest last. */
  readonly list: readonly T[];
  /** The number of each. Any other length than that of the list: from before they were written down. */
  readonly at: readonly number[];
}

const numbersOf = ({ list, at }: Recent<unknown>): readonly number[] => (at.length === list.length ? at : list.map((_, i) => i));

/** Puts something at the end, where the newest is. */
export function append<T>(recent: Recent<T>, item: T, most: number): Recent<T> {
  const at = numbersOf(recent);
  return { list: [...recent.list, item].slice(-most), at: [...at, Math.max(-1, ...at) + 1].slice(-most) };
}

/**
 * The latest of both. Something that is in a list more than once is told apart by counting from
 * the newest: it is there as often as in the list that has it more often.
 */
export function mergeRecent<T>(a: Recent<T>, b: Recent<T>, most: number, nameOf: (item: T) => string): Recent<T> {
  const all = new Map<string, { readonly item: T; readonly name: string; readonly nth: number; readonly at: number }>();
  for (const recent of [a, b]) {
    const seen = new Map<string, number>();
    const at = numbersOf(recent);
    for (let i = recent.list.length - 1; i >= 0; i--) {
      const item = recent.list[i]!;
      const name = nameOf(item);
      const nth = seen.get(name) ?? 0;
      seen.set(name, nth + 1);
      const key = `${nth} ${name}`;
      const known = all.get(key);
      if (!known || known.at < at[i]!) all.set(key, { item, name, nth, at: at[i]! });
    }
  }
  const sorted = [...all.values()].sort((x, y) => x.at - y.at || (x.name < y.name ? -1 : x.name > y.name ? 1 : y.nth - x.nth)).slice(-most);
  return { list: sorted.map((x) => x.item), at: sorted.map((x) => x.at) };
}

/** Where a list without numbers begins that came with a link: it was written before everything that has some. */
const FROM_A_LINK = -1000;
const MOST = 1e9;

/** Reads the numbers of a list. `fromLink`: it came from another device. */
export function parseNumbers(value: unknown, list: readonly unknown[], fromLink: boolean): readonly number[] {
  const at = toList(value);
  const isWhole = at.length === list.length && at.every((n, i) => Number.isSafeInteger(n) && Math.abs(Number(n)) <= MOST && (i === 0 || Number(n) >= Number(at[i - 1])));
  if (isWhole) return at as number[];
  return fromLink ? list.map((_, i) => FROM_A_LINK + i) : [];
}
