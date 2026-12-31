import type { Ctx } from '../scene/paint';

export const SANS = "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";
const ELLIPSIS = '…';

/** Firefox before 125 has none: there an emoji made of several parts may lose some of them. */
const segmenter = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter('tr', { granularity: 'grapheme' }) : null;
const lettersOf = (text: string): string[] => (segmenter ? Array.from(segmenter.segment(text), (s) => s.segment) : [...text]);

/**
 * Names and titles come from other players. Drops control characters and anything that turns
 * the writing direction around, and tames letters buried under a pile of accents.
 */
export function cleanText(text: string): string {
  return text
    .replace(/[\u200b\u200e\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, '')
    .replace(/[\p{Cc}\s]+/gu, ' ')
    .replace(/(\p{Mn}{2})\p{Mn}+/gu, '$1')
    .trim();
}

/** The text itself if it fits, else as much of it as fits in front of an ellipsis. */
export function fitText(measure: (text: string) => number, text: string, maxWidth: number): string {
  const clean = cleanText(text);
  if (measure(clean) <= maxWidth) return clean;
  const letters = lettersOf(clean);
  let low = 0;
  let high = letters.length - 1;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (measure(letters.slice(0, middle).join('').trimEnd() + ELLIPSIS) <= maxWidth) low = middle;
    else high = middle - 1;
  }
  const short = letters.slice(0, low).join('').trimEnd() + ELLIPSIS;
  return low === 0 && measure(short) > maxWidth ? '' : short;
}

interface Fitted {
  readonly text: string;
  readonly width: number;
}

const MEMORY = 600;
const fitted = new Map<string, Fitted>();

/** `fitText` in the given font, remembered: the same names are drawn sixty times a second. */
export function fit(ctx: Ctx, text: string, font: string, maxWidth: number): Fitted {
  const key = `${font}|${maxWidth.toFixed(2)}|${text}`;
  let entry = fitted.get(key);
  if (!entry) {
    ctx.font = font;
    const short = fitText((t) => ctx.measureText(t).width, text, maxWidth);
    entry = { text: short, width: ctx.measureText(short).width };
    if (fitted.size >= MEMORY) fitted.clear();
    fitted.set(key, entry);
  }
  return entry;
}

export interface WriteOptions {
  readonly size: number;
  readonly fill: string;
  readonly align?: CanvasTextAlign;
  readonly weight?: number;
  readonly family?: string;
  readonly maxWidth?: number;
  readonly outline?: string;
}

/** One line of text, shortened to `maxWidth`. Returns the width it takes. */
export function write(
  ctx: Ctx,
  text: string,
  x: number,
  y: number,
  { size, fill, align = 'left', weight = 700, family = SANS, maxWidth = Infinity, outline }: WriteOptions,
): number {
  const font = `${weight} ${size}px ${family}`;
  const line = fit(ctx, text, font, maxWidth);
  ctx.font = font;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  if (outline) {
    ctx.strokeStyle = outline;
    ctx.lineWidth = size * 0.26;
    ctx.lineJoin = 'round';
    ctx.strokeText(line.text, x, y);
  }
  ctx.fillStyle = fill;
  ctx.fillText(line.text, x, y);
  return line.width;
}
