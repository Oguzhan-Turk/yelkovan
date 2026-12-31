import { toLook, type Look } from '../meta/look';
import { isWearCode } from '../meta/wardrobe';
import { cleanName } from '../meta/challenge';
import { FLAG } from './config';

/**
 * The flag on the clock tower: it belongs to one person of the
 * building, chosen on the roof with darts (roof.ts). Pure, like the record it is part of: what is kept of it, and what of
 * that is told. There is no id of a profile in here, only the numbers of the guest book, and no client hears those.
 */
export interface Carrier {
  /** Their number in the guest book. */
  readonly n: number;
  /** As they were on that evening: the flag is a picture of it. */
  readonly name: string;
  readonly look: Look;
  readonly wear?: string;
  /** Number of the day the evening began. */
  readonly from: number;
  readonly darts: number;
  /** The freshest title they had on the wall that evening, by its name, and what stood next to it. */
  readonly why?: { readonly title: string; readonly line: string };
}
export interface Flag {
  /** Games of the plaza since the last vote, no further than it takes for the next one. */
  readonly games: number;
  /** Whoever has carried it, the latest last: that one has it. */
  readonly carriers: readonly Carrier[];
}
export const NO_FLAG: Flag = { games: 0, carriers: [] };

export const holderOf = (flag: Flag | undefined): Carrier | null => flag?.carriers.at(-1) ?? null;
/** One more game, of whichever kind. */
export const oneMoreGame = (flag: Flag | undefined): Flag => ({ ...(flag ?? NO_FLAG), games: Math.min(FLAG.games, (flag?.games ?? 0) + 1) });
/** Enough has been played, and there was no vote on this evening yet. */
export const isDue = (flag: Flag | undefined, evening: number): boolean => (flag?.games ?? 0) >= FLAG.games && evening > (holderOf(flag)?.from ?? -Infinity);
export const handedTo = (flag: Flag | undefined, carrier: Carrier): Flag => ({ games: 0, carriers: [...(flag?.carriers ?? []), carrier].slice(-FLAG.carriers) });
/** Two members have become one. */
export const renumbered = (flag: Flag, to: (n: number) => number): Flag => ({ ...flag, carriers: flag.carriers.map((c) => ({ ...c, n: to(c.n) })) });

// --- What is told of it ---------------------------------------------------------------------

/** For whoever is in the building, and for the town: everything it takes to draw the flag and the door of the tower. */
export interface FlagSign {
  readonly name: string;
  readonly look: Look;
  readonly wear?: string;
  readonly since: number;
  readonly darts: number;
  readonly why?: Carrier['why'];
  /** Whoever had it before, the latest first, and for how many days. */
  readonly past: readonly (readonly [name: string, days: number])[];
  /** Somebody is in the building and a vote is due, but whoever has it is not there: it hangs at half mast. */
  readonly low?: true;
}
export function signOf(flag: Flag | undefined, low = false): FlagSign | null {
  const holder = holderOf(flag);
  if (!flag || !holder) return null;
  const { name, look, wear, from, darts, why } = holder;
  const past = flag.carriers.slice(0, -1).map((c, i) => [c.name, flag.carriers[i + 1]!.from - c.from] as const).reverse();
  return { name, look, ...(wear ? { wear } : {}), since: from, darts, ...(why ? { why } : {}), past, ...(low ? { low } : {}) };
}

// --- Reading it, from storage and from the line ------------------------------------------------

type Fields = Readonly<Record<string, unknown>>;
const isFields = (v: unknown): v is Fields => typeof v === 'object' && v !== null && !Array.isArray(v);
const isCount = (v: unknown): v is number => Number.isSafeInteger(v) && Number(v) >= 0;
const isName = (v: unknown): v is string => typeof v === 'string' && v !== '' && v.length <= 200;

const readWhy = (v: unknown): Carrier['why'] => (isFields(v) && isName(v.title) && isName(v.line) ? { title: v.title, line: v.line } : undefined);
/** Name, face and reason, however they came. */
function readFace(v: Fields): Pick<Carrier, 'name' | 'look' | 'wear' | 'darts' | 'why'> | null {
  const look = toLook(v.look);
  const why = readWhy(v.why);
  return isName(v.name) && look && isCount(v.darts) ? { name: v.name, look, ...(isWearCode(v.wear) ? { wear: v.wear } : {}), darts: v.darts, ...(why ? { why } : {}) } : null;
}
/** What a building has kept; undefined when there is nothing, or when it does not make sense: then the flag starts anew, rather than go back to somebody. */
export function readFlag(value: unknown): Flag | undefined {
  if (!isFields(value) || !isCount(value.games) || !Array.isArray(value.carriers)) return undefined;
  const all: readonly unknown[] = value.carriers;
  const carriers = all.flatMap((v): Carrier[] => {
    const face = isFields(v) ? readFace(v) : null;
    return face && isFields(v) && isCount(v.n) && Number.isSafeInteger(v.from) ? [{ n: v.n, ...face, from: v.from as number }] : [];
  });
  if (carriers.length < all.length) return undefined;
  return { games: Math.min(FLAG.games, value.games), carriers: carriers.slice(-FLAG.carriers) };
}
/** What a server has said; null for whatever is no flag. */
export function readSign(value: unknown): FlagSign | null {
  const face = isFields(value) ? readFace(value) : null;
  if (!face || !isFields(value) || !Number.isSafeInteger(value.since)) return null;
  const said = (name: string): string => cleanName(name) || 'Misafir';
  const past = (Array.isArray(value.past) ? value.past : []).filter((p): p is [string, number] => Array.isArray(p) && isName(p[0]) && isCount(p[1])).slice(0, FLAG.carriers).map(([name, days]) => [said(name), days] as const);
  return { ...face, name: said(face.name), since: value.since as number, past, ...(value.low === true ? { low: true as const } : {}) };
}
