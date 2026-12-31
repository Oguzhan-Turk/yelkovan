import { createRng, distance, shuffled, stationOf, type Point, type Setting } from '../engine';
import { deriveSeed } from '../engine/rng';
import { SOCKET } from './building';
import { TEAM } from './config';

/** The hidden cat of a floor, "Kedi kim?" (docs/game-design-faz-9.md §7). Only rules that need no room around them. */

export const PRANKS = ['cup', 'fur', 'light'] as const;
export type PrankKind = (typeof PRANKS)[number];

/** What a prank leaves behind, for everybody to see until the morning. */
export interface Trace {
  readonly k: PrankKind;
  /** Where the fur is; null for the other two, which only have one place. */
  readonly station: string | null;
  /** On the room's clock: the machine is wiped dry then, or the light is back. 0 for fur. */
  readonly until: number;
}

/** What the morning finds out. The keys are those of the texts. */
export const VERDICTS = ['caught', 'wrong', 'missed', 'lazy', 'noCatAccused', 'noCatRight', 'noCatUndecided'] as const;
export type VerdictKind = (typeof VERDICTS)[number];

/** Ballot for "there was no cat". People count from 1. */
export const NOBODY = 0;

const CAT_SALT = 0xca7;
const STRAY_SALT = 0x57a;
const diceOf = (kind: number, seed: number, night: number, floor: number, salt: string): number =>
  deriveSeed(seed, kind, night, floor, ...[...salt].map((c) => c.charCodeAt(0)));

/** Somebody who could be the cat tonight. */
export interface Suspect {
  readonly id: number;
  /** Does not want to be. */
  readonly shy: boolean;
  /** Has been the cat in this round. */
  readonly wasCat: boolean;
}

/**
 * Tonight's cat on one floor, or null: one night in four there is none, and nobody is told. `salt`
 * has to be something no client knows. What a client does know would be enough to try out every
 * seed there is, and a seed alone would then give the cat away. `always`: the week's twist, no night
 * without one.
 */
export function pickCat(crew: readonly Suspect[], seed: number, night: number, floor: number, salt: string, always = false): number | null {
  if (crew.length < TEAM.cat.minCrew) return null;
  const rng = createRng(diceOf(CAT_SALT, seed, night, floor, salt));
  const none = rng() < TEAM.cat.noneShare;
  const willing = crew.filter((p) => !p.shy);
  const fresh = willing.filter((p) => !p.wasCat);
  const [cat] = shuffled(rng, fresh.length > 0 ? fresh : willing);
  return (none && !always) || !cat ? null : cat.id;
}

/** The cat that lives in the office has something in mind. Never the lamp: it has no thumbs. */
export interface Stray {
  readonly k: 'cup' | 'fur';
  /** Milliseconds into the night. */
  readonly from: number;
}

/**
 * On a night without a hidden cat: whether the office's own one is up to something. Its trace has
 * to look like anybody's, so the floor lets it happen only where one of the crew could have done it.
 */
export function pickStray(seed: number, night: number, floor: number, salt: string, nightMs: number): Stray | null {
  const { chance, from, to } = TEAM.cat.stray;
  const rng = createRng(diceOf(STRAY_SALT, seed, night, floor, salt));
  if (rng() >= chance) return null;
  return { k: rng() < 1 / 2 ? 'cup' : 'fur', from: (from + (to - from) * rng()) * nightMs };
}

/** Where to stand for a prank; undefined for a station that does not exist. */
export function prankSpot(setting: Setting, k: PrankKind, station: string | null): Point | undefined {
  if (k === 'cup') return setting.room.rest.front;
  if (k === 'light') return SOCKET.front;
  return setting.room.stations.some((s) => s.id === station) ? stationOf(setting, station!).front : undefined;
}

export const inPrankReach = (at: Point, spot: Point, slack = 0): boolean => distance(at, spot) <= TEAM.cat.reach + slack;

/** Whoever got the most ballots; null when that is nobody in particular, or when there were none. */
export function mostSuspected(ballots: readonly number[]): number | null {
  const counts = new Map<number, number>();
  for (const b of ballots) counts.set(b, (counts.get(b) ?? 0) + 1);
  const most = Math.max(0, ...counts.values());
  const first = [...counts].filter(([, n]) => n === most);
  return first.length === 1 ? first[0]![0] : null;
}

/** `accused`: a person, `NOBODY`, or null for no decision. */
export function verdictOn(cat: number | null, pranks: number, accused: number | null): VerdictKind {
  if (cat === null) return accused === null ? 'noCatUndecided' : accused === NOBODY ? 'noCatRight' : 'noCatAccused';
  if (accused === cat) return 'caught';
  // Whoever did nothing wins nothing, whomever the others suspected
  if (pranks < TEAM.cat.toWin) return 'lazy';
  return accused === null || accused === NOBODY ? 'missed' : 'wrong';
}

/** What a verdict does to the floor's meter. `taken`: what the pranks took tonight. */
export function verdictWorth(kind: VerdictKind, taken: number): number {
  const { bounty, slander, right } = TEAM.cat;
  if (kind === 'caught') return taken + bounty;
  // Without a cat whatever is gone was the office's own one, and nobody is made to pay for that
  if (kind === 'noCatRight') return taken + right;
  return kind === 'wrong' ? -slander : kind === 'noCatAccused' || kind === 'noCatUndecided' ? taken : 0;
}

/** One night of "Kedi kim?" on one floor. */
export class CatNight {
  /** Finished, in this order, whether they show yet or not. */
  readonly done: PrankKind[] = [];
  readonly traces: Trace[] = [];
  /** What the pranks have taken from the meter so far. */
  taken = 0;
  private readonly brewing: { readonly k: PrankKind; readonly station: string | null; readonly at: number }[] = [];

  constructor(
    /** null: there is none tonight. The name outlives the person, who may be sent out. */
    readonly cat: { readonly id: number; readonly name: string } | null,
    /** What the office's own cat has in mind, while it has not done it. */
    private idea: Stray | null = null,
  ) {}

  /** What the office's own cat has done. */
  strayed: Stray['k'] | null = null;

  /** It would like to do one of these now, `since` milliseconds into the night. */
  tempted(since: number): readonly Stray['k'][] {
    if (!this.idea || since < this.idea.from) return [];
    const { k, from } = this.idea;
    return since < from + TEAM.cat.stray.picky ? [k] : [k, k === 'cup' ? 'fur' : 'cup'];
  }

  /** And here it goes, as slowly as everybody's. */
  stray(k: Stray['k'], station: string | null, now: number): void {
    this.idea = null;
    this.strayed = k;
    this.brewing.push({ k, station, at: now + TEAM.cat.delayMs });
  }

  /** The cat has stood still for long enough. Shows, and takes effect, only when it had time to leave. */
  finish(k: PrankKind, station: string | null, now: number): void {
    this.done.push(k);
    this.brewing.push({ k, station, at: now + TEAM.cat.delayMs });
  }

  /** What becomes visible now; `allowed` false: it comes to nothing. */
  due(now: number, allowed = true): Trace[] {
    const fresh: Trace[] = [];
    while (this.brewing.length > 0 && this.brewing[0]!.at <= now) {
      const { k, station } = this.brewing.shift()!;
      if (!allowed) {
        this.strayed = null;
        continue;
      }
      fresh.push({ k, station, until: k === 'cup' ? now + TEAM.cat.spillMs : k === 'light' ? now + TEAM.cat.dimMs : 0 });
      this.taken += TEAM.cat.share;
    }
    this.traces.push(...fresh);
    return fresh;
  }

  /** Nobody gets coffee until then. */
  get spilledUntil(): number {
    return this.traces.find((t) => t.k === 'cup')?.until ?? 0;
  }
}
