import type { Point } from '../engine';
import { drawCatFigure } from '../ui/team-art/cats';
import { elevator } from '../ui/team-art/decor';
import { drawVeil, type LightPool } from '../ui/team-art/layer';
import { softGlow } from '../ui/team-art/light';
import { drawSpectatorOwl, plumageOf, type SpectatorOwl } from '../ui/team-art/owl';
import { drawConfetti, drawOwnRing, drawPerson, hash, type TeamPerson } from '../ui/team-art/people';
import { SANS, write } from '../ui/team-art/text';
import { FONT, box, disc, fade, hexToRgb, noise, roundedPath, shade, type Ctx } from '../ui/scene/paint';
import { crest, marked } from './crest';
import { NUMBER, OURS, PLAYERS, TINT, WORDS, lampsOf, other, ownerOf, type Name, type Owner, type Player, type Side, type Word } from './data';
import { deskAt, drawBoard, drawDesk, drawOperator, drawPast, holesOf, type Mood } from './desk';
import { drawField, drawGround, drawLines, drawPool, drawShade, drawSignal, drawTape, drawUnderlight, floorNow, takeNow } from './floors';
import { capitals, letter } from './label';
import { BENCH_ROWS, BETS, BODY, LABEL, benchRow, glassAt, markAt, tileAt, type Bet, type Plan } from './plan';

export interface Figure {
  readonly name: Name;
  readonly at: Point;
  /** `time`: they move, by this clock. */
  readonly pose?: Partial<TeamPerson> & { readonly time?: number };
}
export interface Board {
  readonly word?: string;
  readonly number?: number;
  /** Lamps under it that have gone out: guesses that were made. */
  readonly used?: number;
  /** Who types sees sockets for the number, and the plug that goes into one. */
  readonly typing?: { readonly plug: number | null };
  /** The letters turn: somebody is writing, and nobody else can see what. */
  readonly turning?: boolean;
}
export interface Clue { readonly word: string; readonly number: number }
export interface Hall {
  readonly people: readonly Figure[];
  readonly open?: Readonly<Partial<Record<Word, Side | 'dull'>>>;
  /** The key shows: at the switchboard, to owls, and to everybody once a game is over. */
  readonly key?: boolean;
  readonly turn: Side;
  readonly board: Board;
  readonly viewer?: Name | 'owl';
  readonly moods?: Readonly<Partial<Record<Side, Mood>>>;
  /** Tiles that have come up under those who stand on them, and how far their brass edge is filled. */
  readonly raised?: Readonly<Partial<Record<Word, { readonly up: number; readonly edge: number; readonly drains?: boolean }>>>;
  /** Telephones the floor has spread out to, in the order in which they will ring. */
  readonly queue?: readonly Word[];
  /** The colour has just flooded this one. */
  readonly burst?: Word;
  readonly cat?: boolean;
  readonly ours?: boolean;
  readonly past?: Readonly<Partial<Record<Side, readonly Clue[]>>>;
  readonly dark?: { readonly alpha: number; readonly pools: readonly LightPool[] };
  readonly blank?: readonly { readonly at: number; readonly text: string }[];
  readonly trails?: readonly { readonly name: Name; readonly path: readonly Point[] }[];
  readonly calling?: boolean;
  readonly confetti?: boolean;
  /** What the operator says, and from whose desk. */
  readonly says?: { readonly text: string; readonly from: Side | 'cat' };
  /** The marks at the bench of whoever waits. `own`: only the viewer's own is seen; `won`: this one was right. */
  readonly bets?: { readonly won?: Bet; readonly own?: Bet };
  /** How much sand is still above; the hand that turns it. */
  readonly sand?: number;
  readonly turningGlass?: boolean;
  /** 0..1 of the playing floor's own bench, when they go back to it. */
  readonly pass?: number;
}
const TIME = 7.3;
export const INK = '#191318';
const CARD = '#f6ebcf';
const BRASS = '#c79a52';
const STONE = ['#2b3444', '#323b4b'] as const;

export function drawHall(ctx: Ctx, p: Plan, s: Hall): void {
  drawRoom(ctx, p, s);
  drawFloor(ctx, p, s);
  drawLean(ctx, p, s.turn);
  drawPast(ctx, p, s);
  for (const side of ['up', 'down'] as const) drawDesk(ctx, p, s, side);
  drawBoard(ctx, p, s);
  drawOwls(ctx, p, s);
  if (s.burst) {
    const at = tileAt(p, WORDS.indexOf(s.burst));
    const state = s.open?.[s.burst];
    if (isLit(state)) softGlow(ctx, at.x + p.tile.w / 2, at.y + p.tile.h * 0.5, p.tile.w * 1.05, takeNow() > 0 ? lampsOf(state).glow : hexToRgb(TINT[state]), 0.8);
  }
  WORDS.forEach((word, i) => { if (s.burst === word) drawTile(ctx, p, s, word, i); });
  drawLines(ctx, p, s);
  if (floorNow() !== 'two') { drawPool(ctx, p, s); for (const f of s.people) drawShade(ctx, f.at, s.turn); }
  // What lies on the floor goes under the words
  for (const { name, path } of s.trails ?? []) drawTrail(ctx, path, PLAYERS[name].hoodie);
  const self = s.people.find((f) => f.name === s.viewer);
  if (self) drawOwnRing(ctx, self.at, TIME, BODY, true);
  WORDS.forEach((_, i) => drawLabel(ctx, p, s, i));
  if (s.cat) drawCat(ctx, p);
  for (const f of [...s.people].sort((a, b) => a.at.y - b.at.y)) {
    drawFigure(ctx, f);
  }
  drawUnderlight(ctx, p, s);
  if (s.dark) {
    ctx.save();
    ctx.scale(p.w / 100, p.h / 100);
    drawVeil(ctx, `rgba(6, 7, 12, ${s.dark.alpha})`, s.dark.pools);
    ctx.restore();
  }
  for (const f of s.people) footName(ctx, f, s.viewer === f.name);
  if (s.confetti) drawConfetti(ctx, p.w, p.h, 80, 11, 3.4);
  if (s.says) {
    const { text, from } = s.says;
    if (from === 'cat') { const at = tileAt(p, WORDS.indexOf('gölge')); drawOperator(ctx, p, text, { x: at.x + p.tile.w / 2 + 52, y: at.y - 34 }, false); }
    else drawOperator(ctx, p, text, holesOf(p, from), true);
  }
}

export function drawRoom(ctx: Ctx, p: Plan, s: Hall): void {
  const wall = p.top - 16;
  ctx.fillStyle = '#1f2736';
  ctx.fillRect(0, 0, p.w, p.h);
  const from = Math.max(8, wall - 172);
  for (let x = 0, i = 0; x < p.w; x += 34, i++) box(ctx, x + 1, from, 32, wall - from, 2, i % 2 ? '#38291f' : '#3e2d22');
  box(ctx, 0, from - 6, p.w, 6, 0, BRASS);
  // A window more, where the window is large enough for it
  if (from > 40) for (let i = 0; i < 6; i++) {
    const x = p.w / 2 + (i - 2.5) * 190 - 65;
    box(ctx, x - 5, 10, 140, from - 26, 5, BRASS);
    box(ctx, x, 15, 130, from - 36, 3, '#101830');
    for (let k = 0; k < 4; k++) { const tall = 6 + noise(i * 5 + k, 3) * (from - 60); ctx.fillStyle = '#0a1024'; ctx.fillRect(x + k * 33, 15 + from - 36 - tall, 28, tall); }
  }
  for (const side of ['up', 'down'] as const) {
    const x = side === 'up' ? Math.min(52, p.left / 2) : p.w - Math.min(52, p.left / 2);
    ctx.save();
    ctx.translate(x, p.top - 2);
    ctx.scale(5.4, 5.4);
    elevator(ctx, 0, 0, 10.4, 15, { label: NUMBER[side], color: TINT[side], open: s.turn === side ? 1 : 0.02 });
    ctx.restore();
  }
  const y = p.top - 17;
  box(ctx, p.w / 2 - 492, y, 984, 15, 3, '#5a3d28');
  box(ctx, p.w / 2 - 492, y, 984, 4, 2, '#d8ab72');
  ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
  ctx.fillRect(p.w / 2 - 486, y + 15, 972, 6);
}

const isLit = (state: Side | 'dull' | undefined): state is Side => state === 'up' || state === 'down';

function drawFloor(ctx: Ctx, p: Plan, s: Hall): void {
  if (floorNow() !== 'two') drawGround(ctx, p, s);
  else { ctx.fillStyle = '#141925'; ctx.fillRect(0, p.top, p.w, p.h - p.top); }
  for (const side of ['up', 'down'] as const) drawBench(ctx, p, s, side);
  WORDS.forEach((word, i) => drawTile(ctx, p, s, word, i));
}

/** Where a floor waits: three short rows to sit on, the hourglass, and the four marks of the bet. */
export function drawBench(ctx: Ctx, p: Plan, s: Hall, side: Side): void {
  const x = side === 'up' ? 0 : p.w - p.left;
  const plays = s.turn === side;
  const color = TINT[side];
  if (floorNow() === 'two') box(ctx, x + 4, p.top + 4, p.left - 8, p.h - p.top + 20, 6, plays ? shade(color, -0.62) : '#232a38');
  if (floorNow() === 'two') box(ctx, side === 'up' ? x + p.left - 9 : x + 4, p.top + 4, 5, p.h, 2, plays ? color : shade(color, -0.45));
  const mid = x + p.left / 2;
  const half = Math.min(58, p.left / 2 - 8);
  BENCH_ROWS.forEach((_, row) => {
    const y = benchRow(p, row);
    box(ctx, mid - half, y - 52, half * 2, 11, 3, '#6d4a30');
    box(ctx, mid - half, y - 52, half * 2, 3, 2, '#9a6c46');
    for (const d of [-1, 1]) box(ctx, mid + d * (half - 9) - 3, y - 44, 6, 42, 1, '#4a3222');
    box(ctx, mid - half, y - 28, half * 2, 13, 3, '#8a5f3d');
    box(ctx, mid - half, y - 28, half * 2, 4, 2, '#b98455');
    // Passing: the front of their own bench fills the way a tile's edge does
    if (plays && s.pass !== undefined) {
      const share = Math.min(1, Math.max(0, s.pass * 3 - row));
      box(ctx, mid - half, y - 17, half * 2, 6, 2, '#120d0a');
      if (share > 0) box(ctx, mid - half, y - 17, half * 2 * share, 6, 2, '#ffcf6b');
    }
  });
  if (!plays) {
    drawGlass(ctx, glassAt(p, side), s.sand ?? 0.6, s.turningGlass ?? false);
    for (const bet of BETS) drawMark(ctx, p, side, bet, s.bets);
  }
}

export function drawGlass(ctx: Ctx, { x, y }: Point, above: number, turning: boolean): void {
  disc(ctx, x, y + 1, 22, 5, 'rgba(0, 0, 0, 0.45)');
  ctx.save();
  ctx.translate(x, y - 27);
  if (turning) ctx.rotate(0.9);
  const bulb = (d: number): void => { ctx.beginPath(); ctx.moveTo(-14, d * 22); ctx.quadraticCurveTo(-14, d * 8, -1.6, 0); ctx.lineTo(1.6, 0); ctx.quadraticCurveTo(14, d * 8, 14, d * 22); ctx.closePath(); };
  for (const d of [-1, 1]) {
    bulb(d);
    ctx.fillStyle = 'rgba(190, 214, 235, 0.28)';
    ctx.fill();
    ctx.save();
    ctx.clip();
    ctx.fillStyle = '#f2c869';
    if (d < 0) ctx.fillRect(-15, -20 * above, 30, 20 * above);
    else ctx.fillRect(-15, 22 - 20 * (1 - above), 30, 22);
    ctx.restore();
  }
  if (above > 0 && !turning) box(ctx, -0.7, 0, 1.4, 20, 0, '#f2c869');
  for (const d of [-1, 1]) box(ctx, -18, d * 24 - 3, 36, 6, 2, BRASS);
  for (const d of [-1, 1]) box(ctx, d * 16 - 1.2, -22, 2.4, 44, 1, '#8a6632');
  ctx.restore();
}

function drawMark(ctx: Ctx, p: Plan, side: Side, bet: Bet, bets: Hall['bets']): void {
  const { x, y } = markAt(p, side, bet);
  const lit = bets?.won === bet || bets?.own === bet;
  const color = bet === 'ours' ? TINT[side] : bet === 'theirs' ? TINT[other(side)] : bet === 'cat' ? '#e8b64c' : '#d8cfb8';
  if (lit) softGlow(ctx, x, y + 4, 44, hexToRgb(color), 0.95);
  box(ctx, x - 27, y - 8, 54, 34, 5, lit ? color : shade(color, -0.55));
  box(ctx, x - 25, y - 6, 50, 30, 4, lit ? shade(color, 0.15) : '#171b25');
  symbol(ctx, bet === 'ours' ? side : bet === 'theirs' ? other(side) : bet, x, y + 16, 7, lit ? INK : color);
}

/** A floor is its number, the one over its lift; the cat is a cat, and nobody is a card with a line through it. */
export function symbol(ctx: Ctx, what: Side | 'none' | 'cat', x: number, y: number, r: number, color: string): void {
  if (what === 'none') { ctx.strokeStyle = color; ctx.lineWidth = r * 0.24; ctx.strokeRect(x - r * 1.5, y - r * 0.8, r * 3, r * 1.6); box(ctx, x - r * 2.2, y - r * 0.15, r * 4.4, r * 0.3, 0, color); return; }
  if (what !== 'cat' && marked() === 'none') return;
  if (what !== 'cat' && marked() === 'animal') { crest(ctx, what, x, y, r * (what === 'up' ? 0.9 : 1.05), color, '#14101f'); return; }
  if (what !== 'cat') { write(ctx, NUMBER[what], x, y + r * 0.08, { size: r * 2.4, fill: color, align: 'center', weight: 800, family: FONT }); return; }
  disc(ctx, x, y + r * 0.15, r * 0.95, r * 0.8, color);
  ctx.beginPath();
  for (const d of [-1, 1]) { ctx.moveTo(x + d * r * 0.95, y); ctx.lineTo(x + d * r * 0.85, y - r * 1.1); ctx.lineTo(x + d * r * 0.1, y - r * 0.5); }
  ctx.fill();
  for (const d of [-1, 1]) disc(ctx, x + d * r * 0.38, y + r * 0.1, r * 0.17, r * 0.26, '#14101f');
}

function drawTile(ctx: Ctx, p: Plan, s: Hall, word: Word, i: number): void {
  if (floorNow() !== 'two') { drawField(ctx, p, s, word, i); return; }
  const at = tileAt(p, i);
  const { w, h } = p.tile;
  const state = s.open?.[word];
  const { up = 0, edge = 0, drains = false } = s.raised?.[word] ?? {};
  const [col, row] = [i % 5, Math.floor(i / 5)];
  const y = at.y - up;
  const deep = h - 6;
  if (state === 'dull') {
    // Gone down: a hole with a dead lamp in it
    box(ctx, at.x + 2, y + 1, w - 4, h - 2, 3, '#0b0d13');
    box(ctx, at.x + 6, y + 9, w - 12, h - 14, 2, '#14171f');
    ctx.strokeStyle = 'rgba(200, 190, 170, 0.12)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (const [a, b, c, d] of [[0.2, 0.3, 0.34, 0.6], [0.34, 0.6, 0.26, 0.95], [0.34, 0.6, 0.62, 0.72], [0.62, 0.72, 0.7, 0.95]] as const) { ctx.moveTo(at.x + w * a, y + h * b); ctx.lineTo(at.x + w * c, y + h * d); }
    ctx.stroke();
    return;
  }
  if (up > 0) { ctx.fillStyle = 'rgba(0, 0, 0, 0.5)'; ctx.fillRect(at.x - 2, at.y + h - 4, w + 4, 9); box(ctx, at.x + 2, y + deep, w - 4, up + 5, 2, '#0e121b'); }
  box(ctx, at.x + 2, y + 1, w - 4, deep, 3, isLit(state) ? shade(TINT[state], -0.22) : shade(STONE[(col + row) % 2]!, noise(col, row + 200) * 0.04));
  ctx.save();
  roundedPath(ctx, at.x + 2, y + 1, w - 4, deep, 3);
  ctx.clip();
  if (isLit(state)) {
    softGlow(ctx, at.x + w / 2, y + h * 0.62, w * 0.62, hexToRgb(TINT[state]), 1);
    fade(ctx, 0.28);
    write(ctx, NUMBER[state], at.x + w / 2, y + h * 0.63, { size: 66, fill: INK, align: 'center', weight: 800, family: FONT });
    ctx.globalAlpha = 1;
  }
  const owner = ownerOf(word);
  if (s.key && !state && owner !== 'none') {
    ctx.fillStyle = owner === 'cat' ? 'rgba(0, 0, 0, 0.8)' : shade(TINT[owner], -0.5);
    fade(ctx, owner === 'cat' ? 1 : 0.6);
    ctx.fillRect(at.x, y, w, h);
    ctx.globalAlpha = 1;
  }
  if (up > 0) softGlow(ctx, at.x + w / 2, y + h * 0.7, w * 0.6, [255, 214, 140], 0.4 * Math.min(1, up / 12));
  ctx.restore();
  // The brass edge in front, below everybody's feet: it fills while enough of them stay
  const ey = y + h - 5;
  if (edge > 0 || up > 0) {
    box(ctx, at.x + 2, ey - 1.5, w - 4, 8, 2, '#0a0705');
    if (drains) box(ctx, at.x + 3, ey, (w - 6) * Math.min(1, edge + 0.42), 5, 2, 'rgba(255, 207, 107, 0.28)');
    if (edge > 0) { softGlow(ctx, at.x + 3 + (w - 6) * edge, ey + 2, 30, [255, 207, 107], 0.8); box(ctx, at.x + 3, ey, (w - 6) * edge, 5, 2, '#ffd470'); }
  } else box(ctx, at.x + 2, ey, w - 4, 2.4, 1, isLit(state) ? shade(TINT[state], 0.5) : '#7c6038');
}

/** The light of the hall is on the side of whoever plays. */
export function drawLean(ctx: Ctx, p: Plan, turn: Side): void {
  const g = turn === 'up' ? ctx.createLinearGradient(0, 0, p.w, 0) : ctx.createLinearGradient(p.w, 0, 0, 0);
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  // A floor with a warmth of its own needs less of it, or it goes grey
  const much = floorNow() === 'two' ? 1 : 0.4;
  g.addColorStop(0, `rgba(255, 214, 150, ${0.3 * much})`);
  g.addColorStop(0.45, `rgba(255, 206, 140, ${0.1 * much})`);
  g.addColorStop(0.75, 'rgba(255, 200, 130, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, p.top, p.w, p.h - p.top);
  ctx.restore();
}

/** Nine windows, one of them lit: the building's own. */
export function houseMark(ctx: Ctx, x: number, y: number, size: number): void {
  box(ctx, x - size / 2, y - size / 2, size, size, 2, '#2a2946');
  const c = size / 3.6;
  for (let i = 0; i < 9; i++) box(ctx, x + ((i % 3) - 1) * c - c * 0.38, y + (Math.floor(i / 3) - 1) * c - c * 0.38, c * 0.76, c * 0.76, 0.6, i === 4 ? '#ffc861' : '#8d90c0');
}

/** The middle of a word: the pictures and the measurements both ask here. */
export function labelSpot(p: Plan, i: number): Point {
  const at = tileAt(p, i);
  return { x: at.x + p.tile.w / 2, y: at.y + LABEL.top + LABEL.h / 2 };
}

function drawLabel(ctx: Ctx, p: Plan, s: Hall, i: number): void {
  const word = WORDS[i]!;
  const state = s.open?.[word];
  const up = s.raised?.[word]?.up ?? 0;
  const written = s.blank?.find((b) => b.at === i);
  const text = capitals(s.blank ? written?.text ?? '' : s.ours && word === 'masa' ? OURS : word);
  const spot = labelSpot(p, i);
  const [x, y] = [spot.x, spot.y - up];
  const [w, h] = [p.tile.w - 22, LABEL.h];
  const [left, top] = [x - w / 2, y - h / 2];
  const owner = ownerOf(word);
  const key = s.key && !state ? owner : null;
  const sewn = floorNow() === 'C';
  if (takeNow() > 0 && (state || (key && key !== 'cat'))) { drawOpened(ctx, { left, top, w, h, x, y }, text, state ?? null, key); if (text === capitals(OURS)) houseMark(ctx, left + w - 15, y, 17); return; }
  if (state === 'dull') {
    if (sewn) { drawTape(ctx, left, top, w, h, '#57493f'); const wide = letter(ctx, text, x, y, '#a3937f'); box(ctx, x - wide / 2 - 7, y - 0.8, wide + 14, 2.2, 1, '#a3937f'); return; }
    // Used up: the back of the card in a blackened holder, and a line through what it said
    box(ctx, left, top, w, h, 3, '#23211f');
    box(ctx, left + 3, top + 3, w - 6, h - 6, 1, '#35312c');
    const wide = letter(ctx, text, x, y, '#918876');
    box(ctx, x - wide / 2 - 7, y - 0.8, wide + 14, 2.2, 1, '#918876');
    drawSignal(ctx, left + w - 13, y, state);
    return;
  }
  if (!sewn) box(ctx, left, top + 1.5, w, h, 4, 'rgba(0, 0, 0, 0.45)');
  if (!sewn) box(ctx, left, top, w, h, 4, isLit(state) ? shade(TINT[state], -0.45) : BRASS);
  if (!sewn) box(ctx, left, top, w, 1.6, 1, isLit(state) ? shade(TINT[state], 0.4) : '#efcf90');
  const card = isLit(state) ? shade(TINT[state], 0.3) : key === 'cat' ? '#0b0a0d' : key === 'none' ? '#a39b87' : CARD;
  if (sewn) drawTape(ctx, left, top, w, h, card);
  else box(ctx, left + 3, top + 3, w - 6, h - 6, 1.5, card);
  drawSignal(ctx, left + w - 13, y, state);
  const side = isLit(state) ? state : key === 'up' || key === 'down' ? key : null;
  if (side) { box(ctx, left + 3, top + 3, 24, h - 6, 1.5, isLit(state) ? INK : TINT[side]); symbol(ctx, side, left + 15, y, 7.2, isLit(state) ? TINT[side] : INK); }
  if (key === 'cat') symbol(ctx, 'cat', left + 16, y, 8, '#ffcf6b');
  if (text) letter(ctx, text, x + (side ? 9 : 0), y, key === 'cat' ? CARD : INK);
  if (s.blank) pencil(ctx, written ? x + (text ? 62 : 0) : left + w - 22, y - (written ? 6 : 0), !!written);
  if (text === capitals(OURS)) houseMark(ctx, floorNow() === 'A' ? left + 16 : left + w - 15, y, 17);
}

/** The label of a word that is known. The card stays a card and gets a tab; in the third take it is enamel. */
function drawOpened(ctx: Ctx, { left, top, w, h, x, y }: { left: number; top: number; w: number; h: number; x: number; y: number }, text: string, state: Side | 'dull' | null, key: Owner | null): void {
  const side = isLit(state ?? undefined) ? (state as Side) : key === 'up' || key === 'down' ? key : null;
  if (!side) {
    // Nobody's: still in its holder, no longer in the light
    box(ctx, left, top, w, h, 4, '#4b3a22');
    box(ctx, left + 3, top + 3, w - 6, h - 6, 1.5, '#352e26');
    const wide = letter(ctx, text, x, y, '#94886f');
    if (state === 'dull') box(ctx, x - wide / 2 - 6, y - 0.6, wide + 12, 1.6, 0.8, '#94886f');
    return;
  }
  const lamps = lampsOf(side);
  const enamel = takeNow() === 3 && state !== null;
  box(ctx, left, top + 1.5, w, h, 4, 'rgba(0, 0, 0, 0.45)');
  box(ctx, left, top, w, h, 4, BRASS);
  box(ctx, left, top, w, 1.6, 1, '#efcf90');
  box(ctx, left + 3, top + 3, w - 6, h - 6, 1.5, enamel ? lamps.plate : '#ded2b4');
  if (enamel) { box(ctx, left + 4, top + 4, w - 8, 3, 1.5, 'rgba(255, 255, 255, 0.2)'); for (const d of [left + 32, left + w - 9]) disc(ctx, d, y, 1.7, 1.7, '#efcf90'); }
  box(ctx, left + 3, top + 3, 22, h - 6, 1.5, enamel ? '#fbf3dc' : lamps.plate);
  symbol(ctx, side, left + 14, y, 7.2, enamel ? lamps.plate : '#fbf3dc');
  letter(ctx, text, x + 9, y, enamel ? '#fbf3dc' : INK);
}

function pencil(ctx: Ctx, x: number, y: number, writes: boolean): void {
  ctx.save();
  ctx.translate(x, y + (writes ? 10 : 0));
  ctx.rotate(writes ? -0.9 : -0.12);
  box(ctx, writes ? 5 : -13, -2.6, 24, 5.2, 1, '#e2a63c');
  ctx.fillStyle = '#f3dcb4';
  ctx.beginPath();
  const tip = writes ? 5 : -13;
  ctx.moveTo(tip, -2.6); ctx.lineTo(tip - 6, 0); ctx.lineTo(tip, 2.6);
  ctx.fill();
  disc(ctx, tip - 5, 0, 1.3, 1, INK);
  box(ctx, tip + 21, -2.6, 5, 5.2, 1.5, '#d9685c');
  ctx.restore();
}

/** Shoes in the colour of who wore them, from place to place. */
function drawTrail(ctx: Ctx, path: readonly Point[], color: string): void {
  let n = 0;
  for (let i = 1; i < path.length; i++) {
    const [a, b] = [path[i - 1]!, path[i]!];
    const far = Math.hypot(b.x - a.x, b.y - a.y);
    const turn = Math.atan2(b.y - a.y, b.x - a.x);
    for (let d = 0; d < far; d += 17, n++) {
      const t = d / far;
      ctx.save();
      ctx.translate(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t);
      ctx.rotate(turn);
      const side = n % 2 ? 4.6 : -4.6;
      for (const [grow, ink] of [[1.3, 'rgba(8, 9, 14, 0.75)'], [0, shade(color, 0.15)]] as const) { disc(ctx, 1.5, side, 5.2 + grow, 2.9 + grow, ink); disc(ctx, -5.6, side, 2.4 + grow, 2.2 + grow, ink); }
      ctx.restore();
    }
  }
}

/** Everybody keeps their own hoodie; over it goes the bib of a kick-about in the yard, with the number of the floor. */
const bib = (side: Side): NonNullable<TeamPerson['bib']> => ({
  key: `${side}/${TINT[side]}/${marked()}`,
  paint: (ctx, turn, back) => {
    const w = 5.9 - Math.abs(turn) * 0.9;
    box(ctx, -w / 2 - 0.22, -9.35, w + 0.44, 5.1, 1.1, '#17131a');
    box(ctx, -w / 2, -9.15, w, 4.7, 0.9, TINT[side]);
    if (back || marked() === 'none') return;
    if (marked() === 'animal') crest(ctx, side, turn * 0.7, -6.7, side === 'up' ? 1.75 : 1.85, INK, TINT[side]);
    else write(ctx, NUMBER[side], turn * 0.7, -6.6, { size: 5, fill: INK, align: 'center', weight: 800, family: FONT });
  },
});

export function drawFigure(ctx: Ctx, { name, at, pose = {} }: Figure): void {
  drawPlayer(ctx, PLAYERS[name], at, pose);
}
export function drawPlayer(ctx: Ctx, { name, id = name, side, hoodie, extra, color, wear, features }: Player, at: Figure['at'], pose: NonNullable<Figure['pose']> = {}): void {
  const { time, ...posture } = pose;
  const facing = pose.facing ?? { x: side === 'up' ? 0.25 : -0.25, y: 1 };
  ctx.save();
  ctx.translate(at.x, at.y);
  ctx.scale(BODY, BODY);
  // What stands up from a head would stand on a word: tall hats are left at the lift
  const worn = extra === 'party' || extra === 'sprout' ? 'none' : extra;
  drawPerson(ctx, { id, name, hoodie, extra: { kind: worn, color }, ...(wear && { wear }), ...(features && { features }), bib: bib(side), ...posture, facing, at: { x: 0, y: 0 } }, time === undefined ? TIME : time - (hash(id) % 100) * 0.37, time === undefined);
  ctx.restore();
}

/** Over the shins: above the head a name would lie on the word, and below the shoes on the next one. */
export function footName(ctx: Ctx, { name, at, pose }: Figure, own: boolean): void {
  const size = own ? 11 : 10;
  ctx.font = `700 ${size}px ${SANS}`;
  const w = ctx.measureText(name).width + 8;
  const y = at.y - 7 - (pose?.hop ? 1 : 0);
  box(ctx, at.x - w / 2, y, w, size * 1.2, size * 0.6, own ? '#ffffff' : 'rgba(10, 12, 18, 0.88)');
  write(ctx, name, at.x, y + size * 0.63, { size, fill: own ? '#0c111c' : shade(TINT[PLAYERS[name].side], 0.5), align: 'center', weight: 700 });
}

export function drawOwls(ctx: Ctx, p: Plan, s: Hall): void {
  [p.w / 2 - 208, p.w / 2 + 208].forEach((x, i) => {
    const own = s.viewer === 'owl' && i === 0;
    const owl: SpectatorOwl = { id: `${i}`, name: '', plumage: plumageOf(i ? 4 : 2), at: { x: 0, y: 0 }, pose: { turn: s.cat ? (i ? -0.2 : 0.7) : i ? -0.55 : 0.55, awake: s.cat ? 1.18 : 1 }, own };
    ctx.save();
    // On the rail under the board, never on the floor: up there they cannot point at anything
    ctx.translate(x, p.top - 16);
    const k = own ? 5.6 : 4;
    ctx.scale(k, k);
    drawSpectatorOwl(ctx, owl);
    ctx.restore();
  });
}

function drawCat(ctx: Ctx, p: Plan): void {
  const at = tileAt(p, WORDS.indexOf('gölge'));
  const x = at.x + p.tile.w / 2;
  const y = at.y + p.tile.h - 8;
  box(ctx, at.x + 2, at.y + LABEL.top + LABEL.h + 2, p.tile.w - 4, p.tile.h - LABEL.h - 10, 3, '#050409');
  softGlow(ctx, x, y - 70, 190, [255, 190, 90], 0.6);
  ctx.save();
  ctx.translate(x - 8, y);
  ctx.scale(21, 21);
  drawCatFigure(ctx, 'smokin', 'sit', 1, { calm: true });
  ctx.restore();
}
export { deskAt };
