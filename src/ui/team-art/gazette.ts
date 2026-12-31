import { GAZETTE_UI, TABLE_COLUMNS } from '../../content/gazette';
import { besides, type Gazette, type GazetteRow } from '../../team/gazette';
import { box, noise, type Ctx } from '../scene/paint';
import { gear } from './people';
import { PRINT, type Box } from './roof-layout';
import { drawRooftop, type RooftopState } from './rooftop';
import { cleanText, fitText } from './text';

/** Width of the page that teams will post. Its height is what the page needs, the same on every screen. */
export const SHEET_W = 1200;
const MARGIN = 60;
const WIDTH = SHEET_W - MARGIN * 2;
const MIDDLE = SHEET_W / 2;

/** The team photo without its white border and its caption: the newspaper has its own. */
export const PICTURE = { w: WIDTH, h: Math.round((WIDTH * PRINT.h) / PRINT.w) } as const;

export const GAZETTE_SERIF = "Georgia, 'Iowan Old Style', 'Palatino Linotype', Palatino, 'Times New Roman', serif";
const FIGURES = "'Helvetica Neue', Helvetica, Arial, sans-serif";
const PAPER = '#f3e8c9';
const INK = '#221c14';
const SOFT = '#564a38';
const HAIR = '#a89871';
const STRIP_SOFT = '#dccda4';

interface Style {
  readonly size: number;
  readonly bold?: boolean;
  readonly italic?: boolean;
  readonly fill?: string;
  /** For columns of numbers: the figures of a book face dance up and down, and its nought looks like an o. */
  readonly figures?: boolean;
}
const fontOf = ({ size, bold, italic, figures }: Style): string => `${italic ? 'italic ' : ''}${bold ? 700 : 400} ${size}px ${figures ? FIGURES : GAZETTE_SERIF}`;

/** What stands on the page, in the order it is drawn. `y` of a text is its middle. */
export type SheetItem =
  | { readonly is: 'text'; readonly text: string; readonly x: number; readonly y: number; readonly w: number; readonly style: Style; readonly align: 'left' | 'center' | 'right'; /** Reads from the bottom up; `x` is its middle then and `y` where it begins. */ readonly upright?: true }
  | { readonly is: 'box'; readonly at: Box; readonly fill: string }
  /** Behind the name of a co-worker; `x` and `y` are its middle. */
  | { readonly is: 'gear'; readonly x: number; readonly y: number; readonly r: number }
  | { readonly is: 'picture'; readonly at: Box };

export interface Sheet {
  readonly height: number;
  readonly items: readonly SheetItem[];
}

export type Measure = (text: string, font: string) => number;

/** Breaks a text into lines. What is too much for the last one, or a word too long for any, ends in an ellipsis. */
export function wrapText(measure: (text: string) => number, text: string, width: number, maxLines: number): string[] {
  const lines: string[] = [];
  let rest = cleanText(text).split(' ');
  while (rest.length > 0 && lines.length < maxLines) {
    let n = 1;
    while (n < rest.length && measure(rest.slice(0, n + 1).join(' ')) <= width) n += 1;
    const whole = lines.length === maxLines - 1 ? rest : rest.slice(0, n);
    lines.push(fitText(measure, whole.join(' '), width));
    rest = rest.slice(whole.length);
  }
  return lines;
}

/** Puts the page together from top to bottom without drawing anything. */
export function layoutSheet(page: Gazette, date: string, measure: Measure): Sheet {
  const items: SheetItem[] = [];
  let y = 40;

  const rule = (h: number, x = MARGIN, w = WIDTH, fill = INK): void => void items.push({ is: 'box', at: { x, y, w, h }, fill });
  function line(text: string, x: number, at: number, room: number, style: Style, align: 'left' | 'center' | 'right' = 'left'): void {
    const font = fontOf(style);
    const short = fitText((t) => measure(t, font), text, room);
    if (short !== '') items.push({ is: 'text', text: short, x, y: at, w: measure(short, font), style, align });
  }
  /** Several lines from `top` down. Returns where they end. */
  function block(text: string, x: number, top: number, room: number, style: Style, leading: number, maxLines: number, align: 'left' | 'center' = 'left'): number {
    const lines = wrapText((t) => measure(t, fontOf(style)), text, room, maxLines);
    lines.forEach((l, i) => line(l, x, top + (i + 0.5) * style.size * leading, room, style, align));
    return top + lines.length * style.size * leading;
  }
  /** The largest of the sizes at which a text needs no more than `maxLines` and no word is cut. */
  function sizeFor(text: string, room: number, sizes: readonly number[], maxLines: number): number {
    return sizes.find((size) => {
      const m = (t: string): number => measure(t, fontOf({ size, bold: true }));
      return wrapText(m, text, room, maxLines).join(' ') === cleanText(text);
    }) ?? sizes.at(-1)!;
  }
  /** Building and number of the issue. The number always stays: a name that is too wide ends in an ellipsis. */
  function issueWithin(room: number): string {
    const rest = page.issue.slice(page.building.length);
    if (!page.issue.startsWith(page.building)) return page.issue;
    const m = (t: string): number => measure(t, fontOf({ size: 15, bold: true }));
    return m(page.issue) <= room ? page.issue : fitText(m, page.building, room - m(rest)) + rest;
  }
  const columns = (n: number, gap: number) => {
    const w = (WIDTH - gap * (n - 1)) / n;
    return { w, x: (i: number): number => MARGIN + i * (w + gap) };
  };

  // Masthead
  rule(2);
  y += 6;
  line(page.name, MIDDLE, y + 74, WIDTH, { size: sizeFor(page.name, WIDTH, [136, 120, 104], 1), bold: true }, 'center');
  y += 148;
  rule(7);
  y += 11;
  rule(2);
  y += 2;
  line(issueWithin(390), MARGIN, y + 22, 390, { size: sizeFor(page.issue, 390, [21, 18, 15], 1), bold: true });
  line(page.motto, MIDDLE, y + 22, 300, { size: 21, italic: true, fill: SOFT }, 'center');
  line(date, SHEET_W - MARGIN, y + 22, 320, { size: 21, bold: true }, 'right');
  y += 43;
  rule(2);
  y += 26;

  // Lead and photo
  const size = sizeFor(page.lead.head, WIDTH, [100, 92, 84, 76, 68], 1);
  const oneLine = measure(page.lead.head, fontOf({ size, bold: true })) <= WIDTH;
  y = block(page.lead.head, MIDDLE, y, WIDTH, { size: oneLine ? size : sizeFor(page.lead.head, WIDTH, [84, 76, 68, 60], 2), bold: true }, 1.08, 2, 'center') + 10;
  y = block(page.lead.sub, MIDDLE, y, WIDTH - 80, { size: 29, italic: true, fill: SOFT }, 1.32, 2, 'center') + 24;
  items.push({ is: 'box', at: { x: MARGIN - 3, y: y - 3, w: PICTURE.w + 6, h: PICTURE.h + 6 }, fill: INK });
  items.push({ is: 'picture', at: { x: MARGIN, y, ...PICTURE } });
  y += PICTURE.h + 30;

  // Side stories. The cats and the co-workers get a column of their own while there is one to spare.
  const { beside, below } = besides(page);
  if (beside.length > 0) {
    const gap = 44;
    const { w, x } = columns(beside.length, gap);
    const one = beside.length === 1;
    const head = Math.min(...beside.map((s) => sizeFor(s.head, w, one ? [50, 44] : [36, 33, 30, 26], one ? 1 : 3)));
    const top = y;
    const headEnds = beside.map((s, i) => block(s.head, one ? MIDDLE : x(i), top, w, { size: head, bold: true }, 1.14, 3, one ? 'center' : 'left'));
    // All the small text starts on the same line
    const ends = beside.map((s, i) => block(s.sub, one ? MIDDLE : x(i), Math.max(...headEnds) + 8, w, { size: 22, fill: SOFT }, 1.36, 5, one ? 'center' : 'left'));
    y = Math.max(...ends);
    for (let i = 1; i < beside.length; i++) items.push({ is: 'box', at: { x: x(i) - gap / 2, y: top, w: 1, h: y - top }, fill: HAIR });
    y += 24;
  }

  // Awards, light on dark
  if (page.stories.length > 0) {
    items.push({ is: 'box', at: { x: MARGIN, y, w: WIDTH, h: 92 }, fill: INK });
    line(GAZETTE_UI.awards, MARGIN + 24, y + 46, 210, { size: 23, italic: true, fill: STRIP_SOFT });
    const from = MARGIN + 250;
    const each = (WIDTH - 250) / page.stories.length;
    page.stories.forEach(({ award, name }, i) => {
      items.push({ is: 'box', at: { x: from + i * each, y: y + 20, w: 1, h: 52 }, fill: SOFT });
      line(award, from + i * each + 22, y + 33, each - 34, { size: 27, bold: true, fill: PAPER });
      line(name, from + i * each + 22, y + 64, each - 34, { size: 21, fill: STRIP_SOFT });
    });
    y += 92 + 24;
  }

  // The table: one under the other for a small crew, side by side for a crowd
  rule(2);
  y += 14;
  const half = Math.ceil(page.table.length / 2);
  const parts = page.table.length > 12 ? [page.table.slice(0, half), page.table.slice(half)] : [page.table];
  const { w: tableW, x: tableX } = columns(parts.length, 40);
  const bottoms = parts.map((rows, i) => tablePart(rows, tableX(i), y, tableW, parts.length > 1));
  if (parts.length > 1) items.push({ is: 'box', at: { x: MIDDLE, y, w: 1, h: Math.max(...bottoms) - y }, fill: HAIR });
  y = Math.max(...bottoms) + 18;

  // Small print
  rule(2);
  y += 16;
  const notes = [...below.map(({ head, sub }) => `${head}. ${sub}`), ...page.fillers];
  const { w: noteW, x: noteX } = columns(notes.length, 40);
  const top = y;
  const ends = notes.map((text, i) => block(text, noteX(i), top, noteW, { size: 20, italic: true, fill: SOFT }, 1.32, 4));
  y = Math.max(...ends);
  for (let i = 1; i < notes.length; i++) items.push({ is: 'box', at: { x: noteX(i) - 20, y: top, w: 1, h: y - top }, fill: HAIR });
  return { height: Math.ceil(y + 36), items };

  /** Returns where it ends. */
  function tablePart(rows: readonly GazetteRow[], left: number, from: number, width: number, small: boolean): number {
    // Side by side there is no room for the names of the columns, so they stand on end
    const shares = small ? [152, 34, 32, 32, 32, 32, 32] : [270, 64, 106, 96, 96, 106, 96];
    const pad = small ? 14 : 20;
    const rowH = small ? 28 : 34;
    const headH = small ? 70 : 28;
    const rights = shares.map((_, i) => left + shares.slice(0, i + 1).reduce((sum, w) => sum + w, 0));
    const titleAt = rights.at(-1)! + pad;
    const put = (cells: readonly string[], at: number, style: Style, first: Style, middle: Style, bot = false): void => cells.forEach((text, i) => {
      if (i === 0) {
        const mark = bot ? first.size * 1.1 : 0;
        line(text, left, at, shares[0]! - 6 - mark, first);
        const last = items.at(-1);
        if (bot && last?.is === 'text') items.push({ is: 'gear', x: left + last.w + first.size * 0.62, y: at, r: first.size * 0.4 });
      }
      else if (i < shares.length) line(text, rights[i]!, at, shares[i]! - 2, middle, 'right');
      else line(text, titleAt, at, left + width - titleAt, { ...style, italic: true });
    });
    const label: Style = { size: small ? 15 : 18, italic: true, fill: SOFT };
    const labels = TABLE_COLUMNS.map((name, i) => (small && i > 0 && i < shares.length ? '' : name));
    put(labels, from + headH - 15, label, label, label);
    if (small) for (let i = 1; i < shares.length; i++) {
      const text = TABLE_COLUMNS[i]!;
      items.push({ is: 'text', text, x: rights[i]! - 8, y: from + headH - 8, w: measure(text, fontOf(label)), style: label, align: 'left', upright: true });
    }
    let at = from + headH;
    rows.forEach((row, i) => {
      // A heavier line where another floor begins
      const other = i === 0 || rows[i - 1]!.home !== row.home;
      items.push({ is: 'box', at: { x: left, y: at, w: width, h: 1 }, fill: other ? INK : HAIR });
      const style: Style = { size: small ? 16.5 : 21, fill: row.home === null ? SOFT : INK };
      put(row.cells, at + rowH / 2 + 1, style, { ...style, bold: row.home !== null }, { ...style, size: style.size - 1, figures: true }, row.bot);
      at += rowH;
    });
    return at;
  }
}

/** The team photo as the paper prints it, `width` wide: only the picture, a little yellowed. */
export function drawGazettePicture(ctx: Ctx, roof: RooftopState, width: number): void {
  const scale = width / PRINT.w;
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, width, PRINT.h * scale);
  ctx.clip();
  ctx.save();
  ctx.scale(scale, scale);
  ctx.translate(-PRINT.x, -PRINT.y);
  drawRooftop(ctx, { ...roof, calm: true }, 0);
  ctx.restore();
  ctx.globalCompositeOperation = 'multiply';
  ctx.fillStyle = '#fbefcf';
  ctx.fillRect(0, 0, width, PRINT.h * scale);
  ctx.restore();
}

/** Draws the whole page onto a canvas of its own, ready for `toBlob`. */
export function renderGazette(canvas: HTMLCanvasElement, page: Gazette, roof: RooftopState): void {
  const ctx = canvas.getContext('2d')!;
  const sheet = layoutSheet(page, roof.date, (text, font) => {
    ctx.font = font;
    return ctx.measureText(text).width;
  });
  // Sizing it empties a canvas, so nothing is drawn before
  canvas.width = SHEET_W;
  canvas.height = sheet.height;
  drawPaper(ctx, sheet.height);
  for (const item of sheet.items) {
    if (item.is === 'box') {
      ctx.fillStyle = item.fill;
      ctx.fillRect(item.at.x, item.at.y, item.at.w, item.at.h);
    } else if (item.is === 'gear') gear(ctx, item.x, item.y, item.r, SOFT);
    else if (item.is === 'picture') {
      ctx.save();
      ctx.translate(item.at.x, item.at.y);
      drawGazettePicture(ctx, roof, PICTURE.w);
      ctx.restore();
    } else {
      ctx.font = fontOf(item.style);
      ctx.textAlign = item.align;
      ctx.textBaseline = 'middle';
      ctx.fillStyle = item.style.fill ?? INK;
      ctx.save();
      ctx.translate(item.x, item.y);
      if (item.upright) ctx.rotate(-Math.PI / 2);
      ctx.fillText(item.text, 0, 0);
      ctx.restore();
    }
  }
}

function drawPaper(ctx: Ctx, height: number): void {
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, SHEET_W, height);
  for (let i = 0; i < 900; i++) box(ctx, noise(i, 301) * SHEET_W, noise(i, 302) * height, 2 + noise(i, 303) * 5, 1, 0, 'rgba(120, 92, 48, 0.09)');
}
