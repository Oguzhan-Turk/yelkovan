import { dayNumber } from '../meta/daily';
import type { Draw } from '../word-game/boards';
import type { Pace } from '../word-game/config';
import { heldFace, holding } from './mirror';
import type { FinishedGame, Reader } from './record';
import { bookWords, claim, drew, claimedTonight, isStranger, nameOfMember, namesFor, paced, recognised, streakFor, unclaim, type BuildingRecord } from './record';

/**
 * What the building and its studio (src/word-game) say to each other, from server to server: here are the secret ids that no
 * message to a client may have. Pure: a record and a question go in, the next record and the answer come out.
 */
export interface Visitor extends Reader {
  readonly who: string;
  /** Code of what they came in with. */
  readonly wear?: string;
}
export type Errand =
  /** Who is in the studio now? */
  | { readonly t: 'look' }
  | { readonly t: 'claim'; readonly by: Visitor; readonly n: number }
  | { readonly t: 'unclaim'; readonly by: Visitor }
  /** `at`: when it was over, in milliseconds. It may have waited for the building since. */
  | { readonly t: 'game'; readonly game: FinishedGame; readonly at: number }
  /** A game has started: its words are used up, and this is the glass it is played with. Without one, nobody has decided about it. */
  | { readonly t: 'drawn'; readonly draw: Draw; readonly pace?: Pace | null };
export interface Question {
  readonly errand: Errand;
  /** Everybody with a profile who is in the studio. */
  readonly people: readonly Visitor[];
  /** The day on which this evening began there; null: it begins now. */
  readonly evening: number | null;
  /** A game is running there: a lamp by the lift says so. */
  readonly live?: boolean;
}
/** How the building knows those people, whatever was asked. */
export interface Answer {
  readonly evening: number;
  readonly known: readonly { readonly who: string; readonly streak: number; readonly isStranger: boolean; readonly claimed: number | null; /** The one the mirror holds for them this evening (mirror.ts). */ readonly face?: string }[];
  /** Everybody who is not in the building, for whoever it does not know. */
  readonly names: readonly (readonly [n: number, name: string, evening: number])[];
  /** After `claim`: what they are called now; null when it did nothing. After `unclaim`: whether it did. */
  readonly name?: string | null;
  readonly undone?: boolean;
  /** After `game`: what the sign says. */
  readonly line?: string | null;
  /** Where the building's words stand; null before its first game. */
  readonly draw: Draw | null;
  /** The glass of its last game; null for none, and before the first. */
  readonly pace: Pace | null;
  /** The profile of whoever called the lift up to the studio last: they start there. Left out when the building does not know. */
  readonly caller?: string;
}

/** `downstairs`: ids of those in the rest of the building. `at`: the moment, in milliseconds. `caller`: who called the lift, if anybody knows. */
export function answer(before: BuildingRecord, { errand, people, evening: began }: Question, day: number, downstairs: readonly string[], at: number, caller: string | null = null): { readonly record: BuildingRecord; readonly answer: Answer } {
  const evening = began ?? day;
  const here = [...downstairs, ...people.flatMap(({ who, former = [] }) => [who, ...former])];
  let record = people.reduce((r, { who, former }) => recognised(r, who, former ?? []), before);
  let more: Pick<Answer, 'name' | 'undone' | 'line'> = {};
  if (errand.t === 'claim') {
    const next = claim(record, errand.by, errand.n, evening, here);
    more = { name: next && nameOfMember(next, errand.n) };
    record = next ?? record;
  } else if (errand.t === 'unclaim') {
    const next = unclaim(record, errand.by, evening);
    more = { undone: next !== null };
    record = next ?? record;
  } else if (errand.t === 'game') {
    // A game that had to wait belongs to its own day, and to the evening it was played in
    const then = day - Math.max(0, dayNumber(at) - dayNumber(errand.at));
    const { record: next, line } = bookWords(record, errand.game, then, Math.min(evening, then), errand.at);
    more = { line };
    record = next;
  } else if (errand.t === 'drawn') {
    record = drew(record, errand.draw);
    if (errand.pace !== undefined) record = paced(record, errand.pace);
    const mirror = holding(record.mirror, at, people.map((p) => ({ ids: [p.who, ...(p.former ?? [])], wear: p.wear })));
    if (mirror) record = { ...record, mirror };
  }
  const faceOf = ({ who, former = [] }: Visitor): { readonly face?: string } => {
    const face = heldFace(record.mirror, at, [who, ...former]);
    return face === null ? {} : { face };
  };
  const known = people.map((p) => ({ who: p.who, streak: streakFor(record, p.who), isStranger: isStranger(record, p), claimed: claimedTonight(record, p, evening)?.n ?? null, ...faceOf(p) }));
  return { record, answer: { evening, known, names: known.some((k) => k.isStranger) ? namesFor(record, here) : [], draw: record.draw ?? null, pace: record.pace ?? null, ...(caller === null ? {} : { caller }), ...more } };
}
