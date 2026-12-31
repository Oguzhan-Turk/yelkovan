import type { PartOf } from '../../meta/wardrobe';
import type { Features } from '../scene/features';
import type { Accessory } from '../scene/wardrobe';
import { MOUTH_Y, drawBeard, drawBlush, drawFeatures, drawGlasses, drawShades, drawSweat, type Expression } from './face';
import { hairOn } from './contrast';
import { HAIRDOS, SKULL, backOf, mane, turnOf, yawOf } from './hair';
import { covers, crowds, drawExtra, drawHat, drawHeadphones, drawHood, drawHoodInside, drawSleepMask, type Turned } from './hats';
import { fill, flush, lamps, light, line, lit, spot, tone, within, type Lamps, type Pen } from './light';
import { clamp01, ell, shape } from './path';

export interface HeadLook extends Features {
  readonly hoodie: string;
  readonly hat: PartOf<'head'>;
  readonly face: PartOf<'face'>;
  readonly extra: { readonly kind: Accessory; readonly color: string } | null;
  /** The line where hair and skin meet, if they need one (contrast.ts). */
  readonly edge?: string | null;
}

export interface HeadPose extends Turned {
  readonly expression: Expression;
  /** Leans to the right of the picture, in radians. */
  readonly tilt: number;
  /** How far the hair swings, -1..1. */
  readonly flick: number;
  /** A hood over it: its colour, and how far up it is; whether hats go on top of it. */
  readonly hood: { readonly color: string; readonly up: number; readonly hats: boolean } | null;
  /** 0..1 of a drop of sweat. */
  readonly sweat: number;
}

/** A face stays clear: the glow is light enough to be seen without a shadow beside it. */
const FACE: Lamps = { warm: 10.5, cool: 5, shade: 0, blur: 0.9 };
/** Where the head turns on the collar. */
const PIVOT = 22;

/** The head, its middle at the origin, 52 units wide. */
export function drawHead(pen: Pen, look: HeadLook, held: HeadPose): void {
  const { c } = pen;
  const pose: HeadPose = look.hair === 'bald' ? { ...held, bald: true } : held;
  c.save();
  c.translate(0, PIVOT);
  c.rotate(pose.tilt);
  c.translate(0, -PIVOT);
  const { hood, t } = pose;
  const hooded = hood !== null && hood.up > 0.3;
  // What is under a hood is under it; on the raincoat hats go on top of the hood instead
  const hat = hooded ? 'bare' : look.hat;
  const extra = hooded ? null : look.extra;
  const { color: hairColor, edge } = hairOn(look.skin, look.hairColor);
  const worn = { ...look, hat, extra, hairColor, edge };
  behind(pen, worn, pose, hooded);
  if (hood && !pose.back) drawHoodInside(pen, pose, hood.color, hood.up);
  if (pose.back) drawBack(pen, worn, pose);
  else drawFront(pen, worn, pose);
  drawHat(pen, hat, pose, look.hoodie, hairColor);
  if (extra) drawExtra(pen, extra.kind, extra.color, pose);
  if (look.face === 'mask' && !hooded) drawSleepMask(pen, pose, '#ff9fc6');
  if (hood) {
    drawHood(pen, pose, hood.color, hood.up);
    if (hood.hats) {
      c.save();
      c.translate(-t * 1.6, -8.6);
      if (look.hat !== 'headphones' && look.hat !== 'bare') drawHat(pen, look.hat, pose, look.hoodie, hairColor);
      if (look.hat === 'headphones') {
        c.scale(1.14, 1);
        drawHeadphones(pen, pose, look.hoodie, 'near');
      }
      if (look.face === 'mask') drawSleepMask(pen, pose, '#ff9fc6');
      c.restore();
    }
  }
  if (pose.sweat > 0.05) drawSweat(pen, 1, pose.sweat);
  c.restore();
}

/** What stands up from the head or hangs down behind it. */
function behind(pen: Pen, { hair, hairColor, hat, extra, hoodie }: HeadLook, pose: HeadPose, hooded: boolean): void {
  const { behind: more, wide = 20, long } = HAIRDOS[hair];
  // Pressed into curls, and behind everything else
  const far = (): void => { if (hat === 'headphones') drawHeadphones(pen, pose, hoodie, 'far'); };
  if (hair !== 'curls') far();
  if (!more || (pose.back && (long || hair === 'bun'))) return;
  const hidden = hooded || covers(hat) || covers(extra?.kind);
  if (hidden && !long) return;
  if (hair === 'tuft' && (crowds(hat) || crowds(extra?.kind))) return;
  const draw = (): void => {
    const parts = more(yawOf(pose.t), pose.flick);
    for (const part of parts) fill(pen, part, hairColor);
    light(pen, parts, lamps(wide));
  };
  if (!hidden) {
    draw();
    if (hair === 'curls') far();
    return;
  }
  // Under a hat only what hangs down is seen; under a hood it lies inside
  if (hooded) return;
  within(pen, shape('M -60 -6 L 60 -6 L 60 60 L -60 60 Z'), draw);
}

/** Headphones, a beanie and a hood are over them. */
const showsEars = ({ hat, extra }: HeadLook, hood: HeadPose['hood']): boolean => hat !== 'headphones' && hat !== 'beanie' && extra?.kind !== 'beanie' && hood === null;

const earOf = (d: 1 | -1, t: number): Path2D => ell(d * 25.6 * Math.cos(turnOf(t)), 5, 4.2 + Math.abs(t) * 0.8, 5.4);

function drawFront(pen: Pen, look: HeadLook, { t, expression, hood }: HeadPose): void {
  const { c, plain } = pen;
  const { skin, hair, hairColor } = look;
  const yaw = yawOf(t);
  const skull = shape(SKULL);
  const over = mane(hair, yaw);
  const parts = [skull];
  /** The ear on the side that comes forward lies on the hair; the other one goes behind the face. */
  const near: 1 | -1 = t > 0 ? -1 : 1;
  const turned = Math.abs(t) > 0.12;
  // Long hair falls over them, and is behind the one that comes forward
  const ears = showsEars(look, hood) && (turned || !HAIRDOS[hair].long);
  if (ears) {
    const far = earOf(-near as 1 | -1, t);
    fill(pen, far, skin);
    parts.push(far);
    if (!turned) {
      const other = earOf(near, t);
      fill(pen, other, skin);
      parts.push(other);
    }
  }
  fill(pen, skull, skin);
  within(pen, skull, () => {
    const red = Math.max(expression.mood === 'caught' ? 0.6 : 0, expression.cold * 0.6);
    if (red > 0) drawBlush(pen, red, yaw);
    drawBeard(pen, look, yaw, look.edge);
    if (over) {
      // What the hair keeps from the lamp, on the forehead
      c.save();
      c.translate(0.7, 1.8);
      fill(pen, over, look.edge ?? flush(skin, 0.24));
      c.restore();
    } else drawWreath(pen, look, t);
  });
  if (over) {
    // What is cut that short lets the skin through
    fill(pen, over, hairColor, HAIRDOS[hair].cropped ? 0.82 : 1);
    for (const [x, y] of HAIRDOS[hair].knots ?? []) fill(pen, ell(Math.sin(Math.asin(x / 27.6) + yaw) * 27.6, y, 6.4 * (1 - Math.abs(t) * 0.12), 5.8), hairColor);
    parts.push(over);
    const { parting } = HAIRDOS[hair];
    if (parting && !plain) {
      c.save();
      c.translate(Math.sin(yaw) * 24, 0);
      // It goes out of sight where the head turns away
      line(pen, shape(parting), tone(hairColor, 0.2), 0.9, clamp01(1.5 - Math.abs(t) * 2.4));
      c.restore();
    }
  }
  // The hair lies on the skull and is lit with it: one head, not two things
  light(pen, parts, FACE);
  // Not lit: eyes are as dark at the edge of a face as in its middle
  within(pen, skull, () => drawFeatures(pen, look, expression, yaw));
  if (ears && turned) drawNearEar(pen, look, near, t);
  if (look.face === 'glasses') drawGlasses(pen, '#2c2440', yaw);
  if (look.face === 'shades') drawShades(pen, yaw);
  if (look.extra?.kind === 'glasses') drawGlasses(pen, tone(look.extra.color, -0.45), yaw);
}

/** On the side of the head, with its inside: only from there is it seen like that. */
function drawNearEar(pen: Pen, { skin }: HeadLook, d: 1 | -1, t: number): void {
  const ear = earOf(d, t);
  lit(pen, ear, skin, lamps(9, d > 0 ? 'warm' : 'both'));
  if (!pen.plain) fill(pen, ell(d * 25.6 * Math.cos(turnOf(t)) + Math.sign(t) * 0.6, 5.2, 2, 3), flush(skin, 0.28));
}

/** All the hair a bald head has, over the ears. */
function drawWreath(pen: Pen, { hair, hairColor }: HeadLook, t: number): void {
  if (hair !== 'bald') return;
  for (const d of [-1, 1]) {
    const near = d * t < 0;
    // On the side that turns away it goes round the corner
    if (d * t > 0.55) continue;
    fill(pen, ell(d * (25.4 - (near ? Math.abs(t) * 5 : 0)), near ? 1.6 : 1, 4 + (near ? Math.abs(t) * 5 : 0), 7.6), hairColor);
  }
  spot(pen, -8 + t * 4, -15, 9, 5, [255, 255, 255], 0.34);
}

/** From behind: hair, and where the head looks a little to the side, a cheek and the ear on that side. */
function drawBack(pen: Pen, look: HeadLook, { t, hood }: HeadPose): void {
  const { c } = pen;
  const { skin, hair, hairColor } = look;
  const skull = shape(SKULL);
  const parts = [skull];
  fill(pen, skull, skin);
  const lead: 1 | -1 = t >= 0 ? 1 : -1;
  // Long hair falls over them
  const ears = showsEars(look, hood) && !HAIRDOS[hair].long;
  const over = backOf(hair);
  const turned = Math.abs(t) > 0.12;
  if (ears) for (const d of [-1, 1] as const) {
    if (turned && d === lead) continue;
    const ear = earOf(d, t);
    fill(pen, ear, skin);
    parts.push(ear);
  }
  /** The hair of the back of the head goes round with it and leaves the cheek free; long hair hides it. */
  const narrow = HAIRDOS[hair].long ? 1 : 1 - Math.abs(t) * 0.17;
  const at = -lead * 27.6 * (1 - narrow);
  const draw = (): void => {
    if (hair === 'bald') {
      within(pen, skull, () => fill(pen, shape('M -30 -4 Q -23 -5 -19 0 Q -11 8.6 0 8.6 Q 11 8.6 19 0 Q 23 -5 30 -4 L 30 14 Q 17 24.6 0 24.6 Q -17 24.6 -30 14 Z'), hairColor));
      spot(pen, -6, -15, 9, 5, [255, 255, 255], 0.3);
    } else fill(pen, over, hairColor);
  };
  c.save();
  c.translate(at, 0);
  c.scale(narrow, 1);
  draw();
  c.restore();
  // Above the ears there is hair all around: only the cheek is free
  if (turned && hair !== 'bald') within(pen, shape('M -40 -60 L 40 -60 L 40 5 L -40 5 Z'), () => fill(pen, over, hairColor));
  light(pen, hair === 'bald' ? parts : [...parts, over], FACE);
  if (hair === 'bald') drawCreases(pen, skin);
  // A bun sits on the back of the head
  const { behind: more, wide = 20 } = HAIRDOS[hair];
  const hidden = hood !== null || crowds(look.hat) || crowds(look.extra?.kind);
  if (hair === 'bun' && !hidden) {
    const [bun] = more!(-yawOf(t), 0);
    lit(pen, bun!, hairColor, lamps(wide));
    if (!pen.plain) line(pen, shape('M -8 -25 Q 0 -21.4 9 -25'), tone(hairColor, -0.24), 1.4);
  }
  if (hair === 'curls' && !pen.plain) for (const [x, y] of [[-12, -14], [2, -18], [13, -9], [-15, 1], [-3, -3], [9, 5], [-8, 13]] as const) {
    line(pen, shape(`M ${x - 4} ${y} Q ${x} ${y + 5} ${x + 4} ${y - 0.6}`), tone(hairColor, look.edge ? 0.12 : -0.22), 1.3, 0.8);
  }
  if (ears && turned) drawNearEar(pen, look, lead, t);
}

function drawCreases(pen: Pen, skin: string): void {
  if (!pen.plain) line(pen, shape('M -7 19.4 Q 0 21.4 7 19.4'), flush(skin, 0.3), 1.1, 0.8);
}

/** Where things are on a head that looks that way, from its middle: for whatever is drawn over it. */
export const mouthOf = (t: number): readonly [number, number] => [Math.sin(yawOf(t)) * 26, MOUTH_Y];
