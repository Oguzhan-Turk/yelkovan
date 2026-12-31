import { SANS } from '../ui/team-art/text';
import { type Ctx } from '../ui/scene/paint';

/** The letters of the words. A and B are on a Mac only: the game would need a font file of its own for them. C is every machine's own, drawn narrower. */
export const FACES = {
  a: { font: "900 23px 'Avenir Next Condensed'", squeeze: 1, rise: 1.4 },
  b: { font: "700 27px 'DIN Condensed'", squeeze: 1, rise: 3.2 },
  c: { font: `800 21px ${SANS}`, squeeze: 0.82, rise: 1.4 },
} as const;
export type Face = keyof typeof FACES;
let face: Face = 'c';
export const setFace = (next: Face): void => { face = next; };

export const capitals = (word: string): string => word.toLocaleUpperCase('tr');

/** Returns how wide it is. Nothing is made smaller to fit. */
export function letter(ctx: Ctx, text: string, x: number, y: number, fill: string, scale = 1): number {
  const { font, squeeze, rise } = FACES[face];
  ctx.save();
  ctx.translate(x, y + rise * scale);
  ctx.scale(squeeze * scale, scale);
  ctx.font = font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = fill;
  ctx.fillText(text, 0, 0);
  const { width } = ctx.measureText(text);
  ctx.restore();
  return width * squeeze * scale;
}
