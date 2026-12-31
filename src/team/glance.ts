import { isObject, toList } from '../meta/saved';
import { GLANCE } from './config';
import { readSign, type FlagSign } from './flag';

/**
 * Who is in the building right now, for whoever stands in the town and looks up at it.
 * One question over plain HTTP, `GET /rooms/<id>/who`: asked by browsers that know the building's link, answered with names
 * and numbers, and with nothing that would let anybody be somebody else.
 */
export interface Crowd {
  readonly n: number;
  /** Some of their names, as many as a sign has room for. */
  readonly names: readonly string[];
}
export interface Glance {
  /** In the waiting room; or, while a night is played, on its floors. */
  readonly down: Crowd;
  /** Floors with a night of Ekip Gecesi on them; 0: none is played. */
  readonly floors: number;
  /** In the studio of the word game. */
  readonly up: Crowd;
  /** They are playing there. */
  readonly live: boolean;
}
/** The whole answer: who is there, and whose flag flies on the tower, which it does also while nobody is there. */
export interface Outlook extends Glance {
  readonly flag?: FlagSign;
}
/** Of an answer, whatever it says about people. Null: none was ever given to anybody. */
export const readFlagOf = (value: unknown): FlagSign | null => (isObject(value) ? readSign(value.flag) : null);

/** Somebody without a name counts, and is not called anything. */
const crowdOf = (names: readonly string[]): Crowd => ({ n: names.length, names: names.filter((name) => name !== '').slice(0, GLANCE.names) });

export const glanceOf = (down: readonly string[], floors: number, up: readonly string[], live: boolean): Glance =>
  ({ down: crowdOf(down), floors: down.length > 0 ? floors : 0, up: crowdOf(up), live: live && up.length > 0 });

const MAX_NAME = 24;
const countOf = (value: unknown, most: number): number => (typeof value === 'number' && Number.isInteger(value) ? Math.min(most, Math.max(0, value)) : 0);
function readCrowd(value: unknown): Crowd {
  const { n, names } = isObject(value) ? value : { n: 0, names: [] };
  const count = countOf(n, 999);
  return { n: count, names: toList(names).filter((name): name is string => typeof name === 'string' && name !== '').map((name) => name.slice(0, MAX_NAME)).slice(0, Math.min(count, GLANCE.names)) };
}
/** What a server has said. Null: nobody is there, or it cannot be read; to whoever looks up at the building both are the same. */
export function readGlance(value: unknown): Glance | null {
  if (!isObject(value)) return null;
  const [down, up] = [readCrowd(value.down), readCrowd(value.up)];
  if (down.n + up.n === 0) return null;
  return { down, floors: down.n > 0 ? countOf(value.floors, 99) : 0, up, live: value.live === true && up.n > 0 };
}
