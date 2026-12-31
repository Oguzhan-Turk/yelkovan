import type { Hair } from '../scene/features';
import { ell, follow, shape, type At, type Warp } from './path';

/**
 * The eight heads of hair. Everything is measured from the middle of the head, whose skull is 52 wide.
 * A head that turns is a ball that rolls: `around` moves a point over it, so that a fringe follows the face,
 * its ends stay at the ears, and behind the ear that comes forward the hair of the back of the head appears.
 */

/** Not a ball quite: a crown a little flatter, and a jaw that narrows softly. */
export const SKULL = 'M 0 -25 C 15 -25 26 -17 26 -2 C 26 10.5 15.5 25.5 0 25.5 C -15.5 25.5 -26 10.5 -26 -2 C -26 -17 -15 -25 0 -25 Z';
/** Half the width of a head with its hair, at the ears. */
export const EAR = 27.6;
const CROWN = 'C -29.5 -13 -19 -28 0 -28 C 19 -28 29.5 -13 27.6 4.5';
/** Hair without any height. */
const CROPPED = 'C -26.4 -17.4 -15.2 -25.4 0 -25.4 C 15.2 -25.4 26.4 -17.4 26.3 4.5';

/** How far the ears of a head go round that looks that far to the side, -1..1; its face turns less, or it would be gone. */
export const turnOf = (t: number): number => t * 0.72;
/** The same for the face. */
export const yawOf = (t: number): number => t * 0.45;

const STAY: Warp = (x, y) => [x, y];
/** Over the ball by that angle; what would go round the edge stays at the edge. */
export const around = (yaw: number, r = EAR): Warp => (yaw === 0 ? STAY : (x, y): At => {
  const a = Math.asin(Math.min(1, Math.max(-1, x / r))) + yaw;
  return [Math.abs(x) > r ? x : r * Math.sin(Math.min(Math.PI / 2, Math.max(-Math.PI / 2, a))), y];
});

export interface Hairdo {
  /** What stands up from the head or hangs behind it. `yaw`: how far the head has turned; `flick`: how far the hair swings. */
  readonly behind?: (yaw: number, flick: number) => readonly Path2D[];
  /** How wide that is, for the lamps. */
  readonly wide?: number;
  /** It is there under a hat as well. */
  readonly long?: boolean;
  /** The line across the forehead, from the right ear to the left. */
  readonly fringe?: string;
  /** Knots along that line. */
  readonly knots?: readonly At[];
  readonly parting?: string;
  readonly cropped?: boolean;
  /** Seen from behind: the lower edge, from the right ear to the left. */
  readonly nape: string;
}

const NAPE = 'Q 27 14.6 20 20 Q 11 25.6 0 25.8 Q -11 25.6 -20 20 Q -27 14.6 -27.6 4.5';
const at = (x: number, y = 0): Warp => (px, py) => [px + x, py + y];
const piece = (d: string, warp: Warp): Path2D => follow(new Path2D(), d, warp);
/** Swings from its root: the higher, the further. */
const swung = (x: number, flick: number): Warp => (px, py) => [px + x + flick * Math.max(0, -24 - py) * 0.12, py];

/** Round locks side by side, as one outline: no seams for the light to fall into. */
function cloud(from: number, to: number, locks: number, dx: number): Path2D {
  const path = new Path2D();
  const step = (to - from) / locks;
  const on = (a: number, r: number): At => [Math.cos(a) * r + dx, Math.sin(a) * r * 0.965 - 2];
  path.moveTo(...on(from, 31.6));
  for (let i = 0; i < locks; i++) path.quadraticCurveTo(...on(from + step * (i + 0.5), 39.6), ...on(from + step * (i + 1), 31.6));
  path.closePath();
  return path;
}

/** The ear, on the side that comes forward, and the other one. */
const swing = (yaw: number): number => Math.sin(yaw);

export const HAIRDOS: Readonly<Record<Hair, Hairdo>> = {
  // A single cowlick at the crown and a stray strand beside it: somebody who has been up all night, and nobody in particular
  tuft: {
    behind: (yaw, flick) => [
      piece('M -4.5 -24 C -6.5 -32.5 -2 -40 8 -41.2 C 13 -41.6 16.2 -39 15.6 -36 C 12.4 -37.8 8.6 -36.8 6.8 -33.6 C 5.4 -31 5.6 -27.6 6.4 -24 Z', swung(-swing(yaw) * 5, flick)),
      piece('M -5.5 -25 C -8 -29.6 -11.4 -31.4 -14.6 -30.8 C -12 -28.8 -10.8 -26.6 -10.4 -23.6 Z', swung(-swing(yaw) * 5, flick)),
    ],
    wide: 20,
    fringe: 'Q 26 -3.5 22 -7.2 Q 16 -3.6 9.5 -4 Q 2 -4.6 -4 -8.6 Q -7 -11 -9.5 -15.6 Q -11 -8 -15 -3.8 Q -18.5 -1.4 -22 -2.8 Q -26 -1.5 -27.6 4.5',
    parting: 'M -9.5 -15.6 Q -8.8 -21 -6 -26.4',
    nape: NAPE,
  },
  buzz: {
    cropped: true,
    fringe: 'Q 25 -9 19 -14 Q 0 -17.5 -19 -14 Q -25 -9 -27.6 4.5',
    nape: 'Q 25.6 9 20 11.6 Q 10 14.4 0 14.4 Q -10 14.4 -20 11.6 Q -25.6 9 -27.6 4.5',
  },
  bald: { nape: 'Q 26 13 18 16 Q 9 18 0 18 Q -9 18 -18 16 Q -26 13 -27.6 4.5' },
  curls: {
    behind: (yaw) => [cloud(Math.PI * 0.8, Math.PI * 2.2, 10, -swing(yaw) * 2.4)],
    wide: 60,
    fringe: 'Q 26 -7 22 -7 L -22 -7 Q -26 -7 -27.6 4.5',
    knots: [[-18, -6.5], [-9, -6.5], [0, -6.5], [9, -6.5], [18, -6.5]],
    nape: 'Q 27 16 20 17 Q 16 23 10 19.5 Q 5 25 0 20.5 Q -5 25 -10 19.5 Q -16 23 -20 17 Q -27 16 -27.6 4.5',
  },
  long: {
    behind: (yaw, flick) => {
      const s = swing(yaw);
      return ([-1, 1] as const).map((d) => {
        // What hangs down the back comes into sight behind the ear, and the lock on the other shoulder leaves it
        const more = Math.max(0, -d * s);
        const inner = 18.5 - more * 17;
        return piece(`M ${d * 27.6} -4 C ${d * 30} 8 ${d * 29.8} 20 ${d * 26.8} 29.5 Q ${d * 23} 32.6 ${d * inner} 29.5 C ${d * (inner + 1.5)} 20 ${d * (inner + 1)} 8 ${d * (inner - 1)} -4 Z`, at(flick * 1.4 + (d * s > 0 ? -d * Math.abs(s) * 3 : 0)));
      });
    },
    wide: 20,
    long: true,
    fringe: 'Q 27 -3 23.5 -7 Q 12 -9.5 0 -15 Q -12 -9.5 -23.5 -7 Q -27 -3 -27.6 4.5',
    parting: 'M 0 -15 Q 0.4 -21 0 -27',
    nape: 'C 29.8 12 29.8 23 27.4 30 Q 25.6 34.4 18 35 Q 0 37.4 -18 35 Q -25.6 34.4 -27.4 30 C -29.8 23 -29.8 12 -27.6 4.5',
  },
  bun: {
    behind: (yaw) => [ell(0.5 - swing(yaw) * 11, -31.5 + Math.abs(swing(yaw)) * 2.4, 9.4, 8.6)],
    wide: 19,
    fringe: 'Q 26.4 -4 22 -9.4 Q 11 -14.6 0 -15 Q -11 -14.6 -22 -9.4 Q -26.4 -4 -27.6 4.5',
    nape: 'Q 26 13 17 14.6 Q 8 17.6 0 17.6 Q -8 17.6 -17 14.6 Q -26 13 -27.6 4.5',
  },
  spikes: {
    behind: (yaw, flick) => [piece('M -23 -12 L -27.5 -27 L -17.5 -23 L -15.5 -37 L -6.5 -27 L 1 -41 L 7 -27 L 16.5 -36.5 L 17.5 -23 L 27.5 -27.5 L 23 -12 Z', swung(-swing(yaw) * 3, flick))],
    wide: 12,
    fringe: 'L 23.4 -7.4 L 17.4 -2.6 L 12 -8.4 L 6 -2.8 L 0 -9.4 L -6 -2.8 L -12 -8.4 L -17.4 -2.6 L -23.4 -7.4 L -27.6 4.5',
    nape: 'L 24 14.6 L 19.6 12.6 L 15 20.4 L 9 16.4 L 3.4 23.4 L -2.6 17.4 L -8.6 22.4 L -13.4 16.4 L -19 18.6 L -22 12.6 L -27.6 4.5',
  },
  parted: {
    behind: (yaw) => [ell(-6 - swing(yaw) * 3, -20.5, 17.5, 10)],
    wide: 16,
    fringe: 'Q 26 -1.5 22 -2.8 Q 18.5 -1.4 15 -3.8 Q 11 -8 9.5 -15.6 Q 7 -11 4 -8.6 Q -2 -4.6 -9.5 -4 Q -16 -3.6 -22 -7.2 Q -26 -3.5 -27.6 4.5',
    parting: 'M 9.5 -15.6 Q 8.8 -21 6 -26.4',
    nape: NAPE,
  },
};

/** Behind the ear that has come forward the hair goes down to the nape. */
const BEHIND_EAR = { x: 19.4, y: 16.2 } as const;

const cache = new Map<string, Path2D>();
/** The hair on a head that has turned by `yaw`, seen from the front. */
export function mane(hair: Hair, yaw: number): Path2D | null {
  const { fringe, cropped } = HAIRDOS[hair];
  if (!fringe) return null;
  // In steps that nobody sees, so that a head at rest is worked out once
  const step = Math.round(yaw * 64);
  const key = `${hair}${step}`;
  let path = cache.get(key);
  if (path) return path;
  const turn = step / 64;
  const over = around(turn);
  const edge = cropped ? 26.3 : EAR;
  path = new Path2D();
  /** On the side that turns away the hair ends at the temple: the face is what is seen there. */
  const f = Math.min(1, Math.abs(turn) / 0.45);
  const away = (x: number, y: number): number => (x * turn > 0 && Math.abs(x) > 20 && y > -11 ? y + (-11 - y) * f : y);
  if (turn > 0) {
    path.moveTo(-BEHIND_EAR.x, BEHIND_EAR.y);
    path.quadraticCurveTo(-edge + 0.4, 11, -edge, 4.5);
  } else path.moveTo(-edge * (1 - f * 0.07), away(-edge, 4.5));
  follow(path, cropped ? CROPPED : CROWN, (x, y) => (x * turn > 0 && y > 0 ? [x * (1 - f * 0.07), away(x, y)] : [x, y]));
  if (turn < 0) {
    path.quadraticCurveTo(edge - 0.4, 11, BEHIND_EAR.x, BEHIND_EAR.y);
    const [x, y] = over(edge, 4.5);
    path.quadraticCurveTo(x - 0.4, 12, x, y);
  }
  follow(path, fringe, (x, y) => over(Math.min(edge, Math.max(-edge, x)), away(x, y)));
  if (turn > 0) path.quadraticCurveTo(over(-edge, 0)[0] + 0.4, 12, -BEHIND_EAR.x, BEHIND_EAR.y);
  path.closePath();
  cache.set(key, path);
  return path;
}

/** The hair of a head seen from behind, all of it. */
export const backOf = (hair: Hair): Path2D => shape(`M -27.6 4.5 ${HAIRDOS[hair].cropped ? 'C -26.8 -17.4 -15.2 -25.4 0 -25.4 C 15.2 -25.4 26.8 -17.4 27.6 4.5' : CROWN} ${HAIRDOS[hair].nape} Z`);
