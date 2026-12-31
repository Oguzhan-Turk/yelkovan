import { ROOM_SIZE, type ConditionKind, type Point, type Station } from '../../engine';
import type { Boat } from '../../meta/story';
import type { Coat, Perch } from './cat';
import type { CharacterPose } from './character';
import type { FeelArt } from './feel';
import type { Ctx, Rgb } from './paint';
import type { Culprit } from './tells';
import type { Dress } from './wardrobe';

/** What the drawings need to know about the moment. */
export interface Stage {
  /** 0..1 through the night. */
  readonly progress: number;
  /** Seconds, for motion; stands still when motion is off. */
  readonly time: number;
  /** Idle motion is off. */
  readonly calm: boolean;
  readonly conditions: readonly ConditionKind[];
  /** Whether the resting place works right now, and whether somebody is using it. */
  readonly restWorks: boolean;
  readonly resting: boolean;
  /** In-game minutes since 00:00, with fractions. */
  readonly minutes: number;
  /** Share of the meter that is left, 0..1. */
  readonly level: number;
  /** Stations with an open alarm. */
  readonly alarms: ReadonlySet<string>;
  /** Where the character stands. */
  readonly at: Point;
  readonly boat: Boat;
  /** What the answers just given do to things that are not part of a station. Nothing, if left out. */
  readonly moment?: Moment;
}

export interface Moment {
  /** How much of its light a station gives, 0..1: less while it is being turned off and on. */
  lit(station: string): number;
  /** How far whatever tells the time has jumped back, 0..1. */
  readonly back: number;
  /** 0..1, fading: some of the meter has just come back. Nothing, if left out. */
  readonly glint?: number;
}

/** Things in the picture that depend on what the player has been through. */
export interface Keepsakes {
  /** The lighthouse story is finished. */
  readonly postcard: boolean;
  /** Without the plates on the stations: whoever asks draws them in a size of its own. */
  readonly plain?: boolean;
  /** So small a picture that the names on the stations need plates of their own size (`widePlate`). */
  readonly smallScreen?: boolean;
}

/**
 * The plate of a station on a small screen: wider and a little higher than the thing it hangs on,
 * so that the name can be read, and still inside the room. `name` is as it is written on it.
 */
export function widePlate({ box: b }: Station, name: string): { readonly x: number; readonly y: number; readonly w: number; readonly h: number; readonly size: number } {
  const w = 23;
  const x = Math.min(ROOM_SIZE - w - 0.3, Math.max(0.3, b.x + b.w / 2 - w / 2));
  return { x, y: b.y + b.h - 4, w, h: 5.3, size: Math.min(3.3, (w - 5.2) / (name.length * 0.61)) };
}

/** How one setting looks. The scene brings everything that is the same everywhere. */
export interface SceneArt {
  /** Everything that never moves. Drawn once per size into an offscreen canvas. */
  drawStatic(ctx: Ctx, conditions: readonly ConditionKind[], keepsakes: Keepsakes): void;
  /** Moving things under the static picture, which then has to leave holes for them. */
  drawBeneath?(ctx: Ctx, stage: Stage): void;
  /** Sky, light and whatever moves behind the stations. */
  drawBackdrop(ctx: Ctx, stage: Stage): void;
  /** Screens and lights of one station. `alarm` is null when quiet, else 0..1 urgency. */
  drawStation(ctx: Ctx, station: Station, alarm: number | null, stage: Stage): void;
  drawRest(ctx: Ctx, stage: Stage): void;
  /** What swallows the view in the dark, and what still shines through it. */
  readonly veil: Rgb;
  drawThroughVeil(ctx: Ctx, stage: Stage): void;
  /** What this place brings to the motions of the four actions. */
  readonly feel: FeelArt;
  /** Stands on the badge of a station that says there is nothing. */
  readonly culprit: Culprit;
  /** Light and weather over everything but bubbles and signs. */
  drawOver?(ctx: Ctx, stage: Stage): void;
  drawCharacter(ctx: Ctx, pose: CharacterPose): void;
  /** `types`: whether it sits on keyboards on the nights when most alarms are nothing. */
  readonly cat: { readonly types?: boolean; readonly coat: Coat; readonly perches: readonly Perch[]; perchAt(station: Station): Perch };
  /** Somebody on a break here, BREAK_PICTURE units large. Nothing of the night is in it. */
  drawBreak(ctx: Ctx, dress: Dress): void;
  /** A wide picture of the place, 100 units across and `height` high. `progress` as in Stage; without a dress nobody is in it. `aside`: the right of the picture is under a sign, so what is small keeps out of there. */
  drawVignette(ctx: Ctx, height: number, progress: number, dress: Dress | null, aside?: boolean): void;
}

/**
 * How bright a red light is right now, 0..1. One steady pace for all of them, below three
 * changes a second: anything faster can hurt people who are sensitive to flashing.
 */
export const alarmBeat = ({ time, calm }: Pick<Stage, 'time' | 'calm'>): number => (calm ? 1 : 0.5 + 0.5 * Math.sin(time * 6));

/** Where the bubble of a station floats. */
export const bubbleAt = ({ box: b, wall, bubble }: Station): Point =>
  bubble ?? (wall === 'top' ? { x: b.x + b.w / 2, y: 7.4 } : { x: b.x + b.w / 2, y: b.y - 4.6 });
