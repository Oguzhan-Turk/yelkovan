/**
 * How the record player moves: the arm swings in while the record comes up to speed, and goes
 * back to its rest before the record has run out. Pressed without sound, the arm sets out,
 * thinks better of it, and a sign says why. Pure: the page asks where it is at a time.
 */
import { NEEDLE_DOWN } from '../sound';
import type { PlayerPose } from './room';

/** Since when it plays or stands, and how far the record had turned by then. */
export interface Playing {
  readonly on: boolean;
  readonly since: number;
  readonly turned: number;
  /** When it was last pressed in vain. */
  readonly refused?: number;
}
export const STANDING: Playing = { on: false, since: -Infinity, turned: 0.5 };

/** 33 1/3 turns a minute, in radians per millisecond. */
const SPEED = (2 * Math.PI * (100 / 3)) / 60_000;
/** Milliseconds: the arm on its way in and out, the record up to speed and running out, and the refusal. */
const ARM = { in: NEEDLE_DOWN * 1000, out: 600 } as const;
const RUN = { up: 350, out: 500 } as const;
export const REFUSAL = 1500;
/** The record has as good as stopped. */
const STILL_AFTER = 5 * RUN.out;

const ease = (t: number): number => t * t * (3 - 2 * t);
const over = (t: number, from: number, to: number): number => ease(Math.min(1, Math.max(0, (t - from) / (to - from))));

function turnedAt({ on, since, turned }: Playing, now: number): number {
  const t = now - since;
  if (t === Infinity) return turned;
  const { up, out } = RUN;
  return turned + SPEED * (on ? t - up * (1 - Math.exp(-t / up)) : out * (1 - Math.exp(-t / out)));
}

/** Put on or taken off, from wherever the record is. */
export const switched = (playing: Playing, on: boolean, now: number): Playing => ({ on, since: now, turned: turnedAt(playing, now) % (2 * Math.PI) });

export const isTurning = ({ on, since, refused = -Infinity }: Playing, now: number): boolean => on || now - since < STILL_AFTER || now - refused < REFUSAL;

/** `isMuted`: there is no sound to play with; a record that is on goes round in silence, and the light says why. `isCalm`: nothing is to move, and everything is where it ends up. */
export function poseOf(playing: Playing, now: number, isMuted: boolean, isCalm = false): PlayerPose {
  const { on, since, refused = -Infinity } = playing;
  const light = isMuted ? 'mute' : on ? 'on' : 'ready';
  const asked = now - refused;
  if (isCalm) return { turned: STANDING.turned, arm: on ? 1 : 0, light, sign: asked < REFUSAL ? 1 : 0 };
  const t = now - since;
  const tries = asked < REFUSAL ? 0.35 * (over(asked, 0, 260) - over(asked, 420, 760)) : 0;
  return {
    turned: turnedAt(playing, now), light,
    arm: on ? over(t, 0, ARM.in) : Math.max(1 - over(t, 0, ARM.out), tries),
    sign: over(asked, 120, 260) - over(asked, REFUSAL - 260, REFUSAL),
  };
}
