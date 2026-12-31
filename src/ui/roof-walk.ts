/**
 * The way home and out again, over the roof of the building one lives in: to the door, in, and the
 * light behind the one window comes alive; or out of the door and back to one's place. Pure: where
 * everything is so many milliseconds after it began (docs/yonetmen.md §1: gather, go, settle).
 */
import { mix } from './scene/paint';

/** From his place on the roof to the middle of the door, in units of the building. */
export const TO_DOOR = 22.4;

export const WALK = {
  /** All of the way in, at the pace of somebody who goes home: whoever has pressed waits no longer than this for the flat. */
  inMs: 1460,
  /** He is inside, and the light comes up; the picture closes in on the window from here on. */
  insideMs: 1040,
  outMs: 1400,
} as const;

export interface Step {
  /** From his place, in units of the building. */
  readonly x: number;
  /** 1 at his place, less at the door, which stands further back. */
  readonly size: number;
  /** 0..1: how much of him is on this side of the door. */
  readonly shown: number;
  readonly facing: { readonly x: number; readonly y: number };
  readonly stride: number;
  readonly gait: number;
  /** 0..1: how far the door stands open. */
  readonly open: number;
  /** 0..1: how much brighter the window is than on any other night, and how far somebody has come to stand in it. */
  readonly alive: number;
}

const over = (t: number, from: number, to: number): number => {
  const k = Math.min(1, Math.max(0, (t - from) / (to - from)));
  return k * k * (3 - 2 * k);
};
/** An even pace, only gathered at the start and settled at the end. */
const paced = (t: number, from: number, to: number): number => {
  const ease = 0.16;
  const k = Math.min(1, Math.max(0, (t - from) / (to - from)));
  const steady = 1 / (1 - ease);
  if (k < ease) return (steady * k * k) / (2 * ease);
  if (k > 1 - ease) return 1 - (steady * (1 - k) * (1 - k)) / (2 * ease);
  return steady * (k - ease / 2);
};
/** Radians of his legs for each unit of the way: as on the floor of a night (scene.ts), for the size he is drawn at here. */
const PACE = 0.83;

export function stepOf(way: 'in' | 'out', t: number): Step {
  if (way === 'in') {
    const gone = paced(t, 40, 920);
    const through = over(t, 880, WALK.insideMs);
    return {
      x: TO_DOOR * gone, size: mix(1, 0.88, over(t, 560, WALK.insideMs)), shown: 1 - over(t, 930, WALK.insideMs),
      facing: { x: mix(0.95, 0.1, through), y: mix(0.35, -1, through) },
      stride: TO_DOOR * gone * PACE + through * 3, gait: over(t, 0, 140),
      open: over(t, 640, 840) - over(t, WALK.insideMs, WALK.insideMs + 180), alive: over(t, WALK.insideMs + 20, WALK.insideMs + 300),
    };
  }
  const out = over(t, 90, 260);
  const back = paced(t, 250, 1130);
  const rest = over(t, 1080, WALK.outMs);
  return {
    x: TO_DOOR * (1 - back), size: mix(0.88, 1, over(t, 210, 700)), shown: out,
    facing: { x: mix(mix(0, -0.95, over(t, 200, 320)), 0.42, rest), y: mix(mix(1, 0.35, over(t, 200, 320)), 0.9, rest) },
    stride: TO_DOOR * back * PACE + out * 2, gait: over(t, 90, 190) * (1 - rest),
    open: over(t, 0, 130) - over(t, 480, 680), alive: 0,
  };
}
