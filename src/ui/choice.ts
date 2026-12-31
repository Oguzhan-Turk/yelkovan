import type { PlaceId } from './places';
import { clamp01 } from './scene/paint';

/**
 * Which place of the home is chosen, and how far that has come (docs/game-design-faz-12.md §10).
 * Everything is worked out from the time it is asked for, so nothing in here runs by itself.
 *
 * The four decisions of docs/yonetmen.md, for a place that is chosen:
 *  - motion: the signboard twitches up before it falls, swings past its rest and settles;
 *    folding away, it leans forward first;
 *  - light: comes first. The place keeps its own, everything else goes down, its door is lit;
 *  - camera: one short lean that says "here", slow at both ends, never by itself;
 *  - sound: one lamp, as the light comes on under a finger. Under the mouse a place only glows,
 *    in silence and without moving.
 * And for one that is started:
 *  - motion: the button goes down under the finger, nothing else moves;
 *  - light: whatever was still to be seen around the place goes out, only its door is left;
 *  - camera: stays where it is, so that the night begins from there;
 *  - sound: that of the button, and then a moment of nothing before the night begins.
 */

const COME_MS = 620;
const GO_MS = 460;
const TWITCH_MS = 120;
const FALL_MS = 210;
const SWING_MS = 900;
const FOLD_MS = 330;
/** From the press on a place until its board does anything: it has to have been seen for a moment. */
export const READY_MS = TWITCH_MS + 300;
const HOVER_MS = 200;
/** From the press that starts a night to the night. */
export const BEGIN_MS = 260;
/** Longer than anything takes: what was turned that long ago has settled. */
const AGES_MS = 10_000;

const soft = (t: number): number => {
  const k = clamp01(t);
  return k * k * (3 - 2 * k);
};

interface Turn {
  /** When it was asked for, and when it began: long ago for one that shall not be seen moving. */
  readonly asked: number;
  readonly at: number;
  readonly from: number;
  readonly to: 0 | 1;
}

export class Choice {
  private chosen: PlaceId | null = null;
  private readonly turns = new Map<PlaceId, Turn>();
  private begun = Infinity;
  /** The place under the mouse, which only glows. */
  private readonly hovers = new Map<PlaceId, Turn>();
  private hovered: PlaceId | null = null;

  get id(): PlaceId | null {
    return this.chosen;
  }

  /** `settled`: as if it had been so for a long time. `known`: it has been, on a page before this one. */
  set(id: PlaceId | null, at: number, settled = false, known = false): void {
    if (id === this.chosen) return;
    const when = settled ? at - AGES_MS : at;
    if (this.chosen) this.turns.set(this.chosen, { asked: at, at: when, from: this.way(this.chosen, at), to: 0 });
    if (id) this.turns.set(id, { asked: known ? at - AGES_MS : at, at: when, from: this.way(id, at), to: 1 });
    this.chosen = id;
  }

  /** The chosen place is being started; null: nothing came of it. */
  begin(at: number | null): void {
    this.begun = at ?? Infinity;
  }

  /** Milliseconds since this place was chosen or let go. */
  since(id: PlaceId, at: number): number {
    return at - (this.turns.get(id)?.asked ?? -Infinity);
  }

  /** 0 at rest, 1 chosen, at an even pace. */
  private way(id: PlaceId, at: number): number {
    const turn = this.turns.get(id);
    if (!turn) return 0;
    const gone = Math.max(0, at - turn.at) / (turn.to ? COME_MS : GO_MS);
    return clamp01(turn.from + (turn.to ? gone : -gone));
  }

  /** How close the picture has come to it, 0..1. */
  lean(id: PlaceId, at: number): number {
    return soft(this.way(id, at));
  }

  /** How far its light has come on, 0..1: ahead of the camera. */
  light(id: PlaceId, at: number): number {
    return soft(this.way(id, at) * 1.7);
  }

  /** The place under the mouse. */
  get under(): PlaceId | null {
    return this.hovered;
  }

  hover(id: PlaceId | null, at: number): void {
    if (id === this.hovered) return;
    for (const [of, to] of [[this.hovered, 0], [id, 1]] as const) if (of) this.hovers.set(of, { asked: at, at, from: this.glow(of, at), to });
    this.hovered = id;
  }

  /** How far the glow of a place under the mouse has come, 0..1. */
  glow(id: PlaceId, at: number): number {
    const turn = this.hovers.get(id);
    if (!turn) return 0;
    const gone = Math.max(0, at - turn.at) / HOVER_MS;
    return clamp01(turn.from + (turn.to ? gone : -gone));
  }

  /** How far everything else has gone out because a night begins, 0..1. */
  beginning(at: number): number {
    return soft((at - this.begun) / BEGIN_MS);
  }

  /** How the signboard hangs, in degrees: 0 is straight down, -92 folded away. null: it cannot be seen. */
  board(id: PlaceId, at: number): number | null {
    const turn = this.turns.get(id);
    if (!turn) return null;
    const t = at - turn.at;
    if (turn.to === 0) {
      if (t >= FOLD_MS) return null;
      return t < 90 ? 7 * soft(t / 90) : 7 - 99 * ((t - 90) / (FOLD_MS - 90)) ** 2;
    }
    if (t < TWITCH_MS) return null;
    const fall = t - TWITCH_MS;
    if (fall < FALL_MS) return -92 * (1 - (fall / FALL_MS) ** 2);
    const after = fall - FALL_MS;
    return after >= SWING_MS ? 0 : 19 * Math.sin((after / 150) * Math.PI) * Math.exp(-after / 165);
  }

  isMoving(at: number): boolean {
    return (this.begun !== Infinity && at - this.begun < BEGIN_MS) || [...this.hovers.values()].some((turn) => at - turn.at < HOVER_MS + 50) || [...this.turns.values()].some((turn) => at - turn.at < TWITCH_MS + FALL_MS + SWING_MS);
  }
}
