import type { Point } from '../../engine';
import type { Ctx } from '../scene/paint';
import { drawFigure, type Figure } from './figure';
import { foresee, roomAhead } from './sprites';

/**
 * The pictures a room is about to need, made before it is shown. Whatever is drawn for the first time takes a
 * hundred times as long as its picture later on, and a full room has all of its first times at once: on the
 * very first step. A ride in the lift, or a page that opens, is time enough to have them ready.
 */

export interface Expected {
  /** As it will be drawn first: the look, the pose, what is in its hands, and the same `ratio` and `calm`. */
  readonly figure: Omit<Figure, 'at'>;
  /** Pixels of the canvas in one unit of the game, where it will be drawn: what `ctx.getTransform().a` says there. */
  readonly scale: number;
}

const STRIDES = 12;
/** To both sides, towards us, and away: how people go through a room, the most usual first. Large ones may not all find room. */
const WAYS: readonly Point[] = [{ x: 1, y: 0 }, { x: -1, y: 0 }, { x: 0, y: 1 }, { x: 0, y: -1 }];
/** Times when nobody blinks: no hair stirs, and it stirs to one side and to the other. */
const QUIET = [1.85, 0.92, 2.77] as const;

/** What somebody does in the first moments, the likeliest first: just what they are expected with, a few breaths of it, and then they walk. */
export const FIRST_MOMENTS: readonly Partial<Figure>[] = [
  {}, ...[QUIET[0], 0.35, 0.7, 2.1, 2.5].map((time) => ({ time })),
  ...WAYS.flatMap((facing) => Array.from({ length: STRIDES }, (_, i) => ({ facing, time: QUIET[(i + Math.floor(i / 6)) % 3]!, working: false, gait: 1, stride: (i / STRIDES) * Math.PI * 2 }))),
];

interface Pace {
  /** Milliseconds of each frame that may go into this. */
  readonly budget?: number;
  readonly next?: (then: () => void) => void;
  readonly clock?: () => number;
}

/** Frames it waits for room before it gives up: the pictures of the room we come from take a while to be out of use. */
const WAITS = 900;

/** Makes them a few at a time, and stops by itself when they are all there or enough memory is taken for good. Returns how to stop it before. */
export function warm(expected: readonly Expected[], { budget = 5, next = requestAnimationFrame, clock = () => performance.now() }: Pace = {}): () => void {
  const ctx: Ctx | null = document.createElement('canvas').getContext('2d');
  let at = 0;
  const all = FIRST_MOMENTS.length * expected.length;
  let stopped = !ctx;
  let waited = 0;
  const isRoom = roomAhead();

  const some = (): void => {
    if (stopped) return;
    const until = clock() + budget;
    // Everybody's first moment before anybody's second: the room is not shown one by one
    do {
      if (at >= all) return;
      if (!isRoom()) {
        if (++waited <= WAITS) next(some);
        return;
      }
      const { figure, scale } = expected[at % expected.length]!;
      const moment = FIRST_MOMENTS[Math.floor(at / expected.length)]!;
      ctx!.setTransform(scale, 0, 0, scale, 0, 0);
      foresee(() => drawFigure(ctx!, { ...figure, ...moment, at: { x: 0, y: 0 } }));
      at += 1;
    } while (clock() < until);
    next(some);
  };
  next(some);
  return () => { stopped = true; };
}
