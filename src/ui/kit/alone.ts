import type { PartOf } from '../../meta/wardrobe';
import { PLAIN } from '../scene/features';
import type { Ctx } from '../scene/paint';
import { drawGlasses, drawShades } from './face';
import { drawHat, drawHeadphones, drawSleepMask } from './hats';
import { drawHeld, drawPatch } from './hold';
import { drawCompanion, momentOf } from './pals';
import { PER_UNIT, inKit } from './pen';

/** Things without anybody who has them: on a card of the wardrobe, on a table, in the air. All in the units of the game. */

const HOODIE = '#6fb7ff';

/** What somebody carries. A mug stands on (`x`, `y`); of everything else it is the middle, or near it. */
export const itemAlone = (ctx: Ctx, kind: PartOf<'hand'>, x: number, y: number): void =>
  inKit(ctx, (pen) => drawHeld(pen, kind, [x * PER_UNIT, y * PER_UNIT], { side: 1, skin: PLAIN.skin, accent: HOODIE, time: null, lying: true }), { detail: 'full' });

/** What follows somebody around, sitting still; the ground is at the origin. */
export const palAlone = (ctx: Ctx, kind: PartOf<'pal'>): void =>
  inKit(ctx, (pen) => drawCompanion(pen, kind, 1, momentOf(kind, { stride: 0, gait: 0, time: 1, calm: true })), { detail: 'full' });

export const patchAlone = (ctx: Ctx, kind: PartOf<'back'>): void => inKit(ctx, (pen) => drawPatch(pen, kind, true), { detail: 'full' });

/** For the origin in the middle of the head that is not there. */
export function hatAlone(ctx: Ctx, kind: PartOf<'head'>): void {
  const ahead = { t: 0, back: false };
  inKit(ctx, (pen) => {
    if (kind === 'headphones') drawHeadphones(pen, ahead, HOODIE, 'far');
    drawHat(pen, kind, ahead, HOODIE, PLAIN.hairColor);
  }, { detail: 'full' });
}
export const faceAlone = (ctx: Ctx, kind: PartOf<'face'>): void =>
  inKit(ctx, (pen) => {
    if (kind === 'glasses') drawGlasses(pen, '#2c2440', 0);
    else if (kind === 'shades') drawShades(pen, 0);
    else if (kind === 'mask') drawSleepMask(pen, { t: 0, back: false }, '#ff9fc6');
  }, { detail: 'full' });
