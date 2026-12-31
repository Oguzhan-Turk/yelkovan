import type { RoomInfo } from '../word-game/protocol';
import type { Id, Owner, Team } from '../word-game/rules';
import type { View } from '../word-game/view';
import type { Happened } from './model';

/**
 * The six owls on the shelf (docs/kelime-oyunu.md §14): what each of them does about what everybody has just seen. Pure: what is
 * SHOWN goes in at the moment it is shown, reactions come out, and `owlsAt` says for any moment how each one looks. It
 * is never told anything that only a narrator knows, and a card only once it has turned on this screen.
 *
 * All times are milliseconds of one clock, whichever the caller counts by.
 */
export const OWLS = 6;
/** 0-2, on the left, are for blue; 3-5 for red. */
export const sideOfOwl = (owl: number): Team => (owl < OWLS / 2 ? 'blue' : 'red');

export type OwlPose = 'stand' | 'clap' | 'tilt' | 'crouch' | 'sleep' | 'hide' | 'hop';
/**
 * `free`: wherever the show has them look anyway. `walker`: whoever is on the way to the board. `away`: slowly to the side the
 * walker did not come from. `you`: out of the picture. `next`: at the owl beside them, `Reaction.side` says which.
 */
export type OwlLook = 'free' | 'walker' | 'away' | 'you' | 'next';
/** From the strongest to the weakest: where two meet, the stronger one is seen. */
export const CAUSES = ['cat', 'over', 'walk', 'card', 'clap', 'clue', 'poke', 'idle'] as const;
export type Cause = (typeof CAUSES)[number];

export interface Reaction {
  readonly owl: number;
  readonly pose: OwlPose;
  readonly look: OwlLook;
  readonly from: number;
  /** Infinity for what lasts until something ends it: heads that follow a walk, and sleep. */
  readonly lasts: number;
  readonly cause: Cause;
  /** Stands as tall as it can while it claps: every word of the clue has been found. */
  readonly tall?: true;
  /** The head goes all the way round to where it looks: this one has noticed too late. */
  readonly round?: true;
  /** A feather or two are left in the air. */
  readonly feathers?: true;
  /** Throws a handful of sand into the glass. */
  readonly sand?: true;
  /** For `next`: -1 for the owl on its left in the picture, 1 for the one on its right. It gives them a push. */
  readonly side?: -1 | 1;
}

/** What everybody has seen. A `card` belongs here when it turns on this screen, not when the room opens it. */
export type Cue =
  /** Everybody is new: a game begins, or we have just come in. */
  | { readonly t: 'game' }
  | { readonly t: 'clue' }
  | {
      readonly t: 'card';
      readonly by: Id;
      readonly team: Team;
      readonly owner: Owner;
      readonly alone: boolean;
      /** As many words as the clue said have been found with this one. */
      readonly all: boolean;
      /** There is a glass, and this word has put sand into it. */
      readonly sand: boolean;
    }
  | { readonly t: 'walk'; readonly by: Id }
  /** Whoever walked is on the way back without a card. */
  | { readonly t: 'home' }
  | { readonly t: 'over'; readonly winner: Team | null; readonly why: 'words' | 'cat' | 'broken' }
  /** Somebody who watches has pressed the sign (`RoomInfo.clap`). */
  | { readonly t: 'clap' }
  /** A click on one owl, on this screen alone. */
  | { readonly t: 'poke'; readonly owl: number };

/** What the owls go by from one frame to the next, besides cues. */
export interface Scene {
  /** For how long whoever tells has been thinking, null when no clue is due. */
  readonly thinks: number | null;
  /** What is left in the glass, null without one or while it stands still. */
  readonly left: number | null;
}

/** How one owl looks at a moment. */
export interface OwlNow extends Omit<Reaction, 'owl' | 'from'> {
  /** Milliseconds since this pose began. */
  readonly age: number;
  /** Bends forward: the last seconds of the glass. */
  readonly leans: boolean;
  /** False: draw the pose and do not move it (whoever has asked for less motion). */
  readonly moves: boolean;
}

/** Everything the owls remember. */
export interface Owls {
  readonly reduced: boolean;
  /** Of one owl never two at the same time. */
  readonly reactions: readonly Reaction[];
  /** When each kind of thing was last done, so that nothing is done too often. */
  readonly last: Readonly<Record<string, number>>;
  /**
   * Whom they follow, and how many of that person's walks have begun without having ended here: a card turns a moment after
   * it has opened, and by then somebody else may be on the way, or the same person again.
   */
  readonly walker: { readonly by: Id; readonly walks: number } | null;
  /** How much they have seen: what their timing is mixed from. */
  readonly seen: number;
}
export const newOwls = (reduced = false): Owls => ({ reduced, reactions: [], last: {}, walker: null, seen: 0 });

/** One clap of the wings. A `clap` has as many as fit in `lasts`. */
export const BEAT_MS = 400;
/** In the order in which they notice things: the first is hasty, the last always late. */
const ORDER = [1, 3, 0, 5, 2, 4] as const;
const LATE = 4;
export const SLEEPY = 2;
/** The one who gives the sleepy one a push. */
const NEIGHBOUR = 1;
/** Between two of them. */
const GAP = [60, 120] as const;
/** No pose is held for longer, except by heads that follow somebody, and by sleep. */
const HELD_MS = 2000;
const CLAP_MS = 2 * BEAT_MS;
const HOP_MS = 600;
/** Behind the shelf: the first comes up after this, each of the others that much later. */
const CROUCH_MS = 1200;
const UP_MS = (HELD_MS - CROUCH_MS) / (OWLS - 1);
/** The late one looks at whoever walks when they are half way there. */
const LATE_MS = 700;
/** The sleepy one falls asleep when somebody has been thinking for this long, and again only so long after being woken. */
const DOZE_MS = 45_000;
const AWAKE_MS = 15_000;
/** Asleep, and no clue is due any more: the clue may be the next thing we hear, and then it is a push that wakes them. */
const STIR_MS = 300;
const LEAN_MS = 10_000;
/** How long the same thing rests. */
const RESTS = { card: 2500, clap: 2500, round: 20_000, poke: 1000 } as const;

/** Spreads neighbouring numbers over 0 to 1: the same for everybody who has seen as much. */
function mixed(a: number, b: number): number {
  const x = Math.imul((a + 1) * 73_856_093 ^ (b + 1) * 19_349_663, 0x5bd1e995);
  return ((x ^ (x >>> 15)) >>> 0) / 2 ** 32;
}
/** When each of these begins, one after the other. */
function starts(owls: Owls, who: (owl: number) => boolean, now: number): readonly { readonly owl: number; readonly from: number; readonly nth: number }[] {
  let from = now;
  return ORDER.filter(who).map((owl, nth) => {
    if (nth) from += Math.round(GAP[0] + mixed(owls.seen, owl) * (GAP[1] - GAP[0]));
    return { owl, from, nth };
  });
}
const rank = (cause: Cause): number => CAUSES.indexOf(cause);
const endOf = (r: Reaction): number => r.from + r.lasts;

/** Without what belongs to a movement, for whoever has asked for less of it. */
function still({ round: _, feathers: __, sand: ___, ...r }: Reaction): Reaction {
  return r.pose === 'hop' ? { ...r, pose: 'clap' } : r;
}
/** What an owl is doing goes on if it is stronger; what is weaker ends when the new thing begins. */
function add(owls: Owls, more: readonly Reaction[]): Owls {
  let { reactions } = owls;
  for (const r of more.map((one) => (owls.reduced ? still(one) : one))) {
    if (reactions.some((o) => o.owl === r.owl && rank(o.cause) < rank(r.cause) && endOf(o) > r.from)) continue;
    reactions = [...reactions.flatMap((o) => (o.owl !== r.owl || endOf(o) <= r.from ? [o] : o.from >= r.from ? [] : [{ ...o, lasts: r.from - o.from }])), r];
  }
  return { ...owls, reactions };
}
const without = (owls: Owls, cause: Cause): Owls => ({ ...owls, reactions: owls.reactions.filter((r) => r.cause !== cause) });
/** One walk of theirs is over. Heads turn back only when it was the last. */
function arrived(owls: Owls, by: Id | null): Owls {
  const { walker } = owls;
  if (!walker || (by !== null && by !== walker.by)) return owls;
  return walker.walks > 1 ? { ...owls, walker: { ...walker, walks: walker.walks - 1 } } : { ...without(owls, 'walk'), walker: null };
}
const rested = (owls: Owls, what: string, rest: number, now: number): boolean => now - (owls.last[what] ?? -Infinity) >= rest;
const noted = (owls: Owls, what: string, now: number): Owls => ({ ...owls, last: { ...owls.last, [what]: now } });
const isAsleep = (owls: Owls, now: number): boolean => owls.reactions.some((r) => r.pose === 'sleep' && endOf(r) > now);

/** The owls after they have seen something. */
export function owlsSee(before: Owls, cue: Cue, now: number): Owls {
  if (cue.t === 'game') return { ...newOwls(before.reduced), seen: before.seen + 1 };
  const owls: Owls = { ...before, seen: before.seen + 1, reactions: before.reactions.filter((r) => endOf(r) > now) };
  // Whatever wakes the sleepy one, they do not nod off again at once
  return isAsleep(owls, now) ? noted(sees(owls, cue, now), 'awake', now) : sees(owls, cue, now);
}
function sees(owls: Owls, cue: Exclude<Cue, { t: 'game' }>, now: number): Owls {
  const all = (): boolean => true;
  switch (cue.t) {
    case 'walk': {
      const again = owls.walker?.by === cue.by;
      owls = { ...owls, walker: { by: cue.by, walks: again ? owls.walker!.walks + 1 : 1 } };
      if (owls.reduced || again) return owls;
      const turns = rested(owls, 'round', RESTS.round, now);
      const heads = starts(owls, all, now).map(({ owl, from }): Reaction => ({
        owl, pose: 'stand', look: 'walker', from: owl === LATE ? now + LATE_MS : from, lasts: Infinity, cause: 'walk', ...(owl === LATE && turns ? { round: true as const } : {}),
      }));
      return add(turns ? noted(owls, 'round', now) : owls, heads);
    }
    case 'home':
      return arrived(owls, null);
    case 'card':
      return card(cue.alone ? arrived(owls, cue.by) : owls, cue, now);
    case 'over': {
      const { winner } = cue;
      owls = { ...without(owls, 'walk'), walker: null };
      if (!winner) return owls;
      return add(owls, starts(owls, all, now).map(({ owl, from }): Reaction => {
        // After the cat each of them comes up first
        const up = Math.max(from, ...owls.reactions.filter((r) => r.owl === owl && r.cause === 'cat').map(endOf));
        const wins = sideOfOwl(owl) === winner;
        return { owl, pose: wins ? 'clap' : 'hide', look: 'free', from: up, lasts: wins ? 4 * BEAT_MS : HELD_MS, cause: 'over' };
      }));
    }
    case 'clap':
      if (!rested(owls, 'clap', RESTS.clap, now)) return owls;
      return add(noted(owls, 'clap', now), starts(owls, all, now).map(({ owl, from }): Reaction => ({ owl, pose: 'clap', look: 'free', from, lasts: 3 * BEAT_MS, cause: 'clap' })));
    case 'clue': {
      // Something stronger may be about to wake it: then there is nobody to push
      if (!isAsleep(owls, now) || owls.reactions.some((r) => r.owl === SLEEPY && r.pose !== 'sleep')) return owls;
      const [push, wakes] = [now + GAP[1], now + GAP[1] + 250];
      // Already stirring, they sleep on until the push
      return add({ ...owls, reactions: owls.reactions.map((r) => (r.pose === 'sleep' ? { ...r, lasts: Infinity } : r)) }, [
        { owl: NEIGHBOUR, pose: 'tilt', look: 'next', side: 1, from: push, lasts: 700, cause: 'clue' },
        { owl: SLEEPY, pose: 'stand', look: 'next', side: -1, from: wakes, lasts: 700, cause: 'clue' },
      ]);
    }
    case 'poke': {
      const { owl } = cue;
      if (!ORDER.some((o) => o === owl) || !rested(owls, `poke${owl}`, RESTS.poke, now)) return owls;
      return add(noted(owls, `poke${owl}`, now), [{ owl, pose: 'tilt', look: 'you', from: now, lasts: 900, cause: 'poke' }]);
    }
  }
}
function card(owls: Owls, { team, owner, alone, all, sand }: Extract<Cue, { t: 'card' }>, now: number): Owls {
  if (owner === 'cat') {
    const two = mixed(owls.seen, OWLS) < 0.5;
    return add(owls, starts(owls, () => true, now).map(({ owl, from, nth }): Reaction => ({
      owl, pose: 'crouch', look: 'free', from, lasts: now + CROUCH_MS + nth * UP_MS - from, cause: 'cat', ...(nth === 0 || (two && nth === 3) ? { feathers: true as const } : {}),
    })));
  }
  const right = owner === team;
  const lost: Reaction[] = alone && !right
    ? starts(owls, (owl) => owner === 'none' || sideOfOwl(owl) === team, now).map(({ owl, from }) => ({ owl, pose: 'tilt', look: 'away', from, lasts: 1800, cause: 'card' }))
    : [];
  const glad = owner === 'none' ? null : owner;
  // One applause after the other would be noise; the end of a clue is worth it every time
  if (!glad || (!all && !alone && !rested(owls, `card${glad}`, RESTS.card, now))) return add(owls, lost);
  const claps = starts(owls, (owl) => sideOfOwl(owl) === glad, now).flatMap(({ owl, from, nth }): Reaction[] => {
    const hop = right && alone;
    const handful = sand && nth === 1 ? { sand: true as const } : {};
    return [
      ...(hop ? [{ owl, pose: 'hop', look: 'free', from, lasts: HOP_MS, cause: 'card', ...handful } as const] : []),
      ...(!hop || all ? [{ owl, pose: 'clap', look: 'free', from: from + (hop ? HOP_MS : 0), lasts: CLAP_MS, cause: 'card', ...(all ? { tall: true as const } : {}), ...(hop ? {} : handful) } as const] : []),
    ];
  });
  return add(noted(owls, `card${glad}`, now), [...lost, ...claps]);
}

/** Every frame: falling asleep comes from here, which is why it gives the owls back as well. */
export function owlsAt(before: Owls, scene: Scene, now: number): readonly [Owls, readonly OwlNow[]] {
  const owls = dozing(before.reactions.some((r) => endOf(r) <= now) ? { ...before, reactions: before.reactions.filter((r) => endOf(r) > now) } : before, scene, now);
  const looks = Array.from({ length: OWLS }, (_, owl): OwlNow => {
    const found = owls.reactions.find((r) => r.owl === owl && r.from <= now);
    const moves = !owls.reduced;
    // One after the other here as well
    const leans = scene.left !== null && scene.left <= LEAN_MS - ORDER.findIndex((o) => o === owl) * GAP[0];
    if (!found) return { pose: 'stand', look: 'free', lasts: Infinity, cause: 'idle', age: 0, leans, moves };
    const { owl: _owl, from, ...rest } = found;
    return { ...rest, age: now - from, leans: leans && (rest.pose === 'stand' || rest.pose === 'tilt'), moves };
  });
  return [owls, looks];
}
function dozing(owls: Owls, { thinks, left }: Scene, now: number): Owls {
  const sleep = owls.reactions.find((r) => r.pose === 'sleep');
  const tense = left !== null && left <= LEAN_MS;
  if (sleep) {
    // The last grains wake everybody
    if (tense) return noted({ ...owls, reactions: owls.reactions.filter((r) => r !== sleep) }, 'awake', now);
    if (thinks === null && sleep.lasts === Infinity) return { ...owls, reactions: owls.reactions.map((r) => (r === sleep ? { ...r, lasts: now - r.from + STIR_MS } : r)) };
    return owls;
  }
  if (tense || thinks === null || thinks < DOZE_MS || !rested(owls, 'awake', AWAKE_MS, now) || owls.reactions.some((r) => r.owl === SLEEPY)) return owls;
  return add(owls, [{ owl: SLEEPY, pose: 'sleep', look: 'free', from: now, lasts: Infinity, cause: 'idle' }]);
}

/**
 * What the model says has happened, as the owls see it: only what is the same for everybody in the room. `before` and `after` are
 * the views around it. A `card` among them is to be handed on when it turns here, and what follows it (`over`) after it.
 */
export function cuesOf(happened: readonly Happened[], before: View | null, after: View): readonly Cue[] {
  const opened = happened.filter((h) => h.t === 'open').length;
  return happened.flatMap((h): readonly Cue[] => {
    switch (h.t) {
      case 'game':
        return [{ t: 'game' }, ...(after.walk ? [{ t: 'walk', by: after.walk.by } as const] : [])];
      case 'clue':
      case 'home':
        return [{ t: h.t }];
      case 'walk':
        return [{ t: 'walk', by: h.by }];
      case 'open': {
        const right = h.owner === h.team;
        // Several at once were missed: which of them completed a clue is not told any more
        const all = right && opened === 1 && !!before?.clue && before.turn === h.team && before.used + 1 === before.clue.number;
        const sand = right && !after.over && after.clock?.part === 'guess' && after.turn === h.team;
        return [{ t: 'card', by: h.by, team: h.team, owner: h.owner, alone: h.alone, all, sand }];
      }
      case 'over':
        return [{ t: 'over', winner: h.winner, why: h.why }];
      default:
        return [];
    }
  });
}
/** Somebody has pressed the sign since. Whoever has just come in has missed it. */
export const clapped = (before: RoomInfo | null, after: RoomInfo | null): boolean => !!before && (after?.clap?.count ?? 0) > (before.clap?.count ?? 0);
