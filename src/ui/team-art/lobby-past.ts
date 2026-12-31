import type { Point } from '../../engine';
import { box, disc, shade, type Ctx } from '../scene/paint';
import { PHOTO, type Box } from './roof-layout';
import { drawRooftop, type RooftopState } from './rooftop';
import { layer } from './layer';
import { LOBBY_OBJECTS } from '../../team/lobby-objects';
import { softGlow } from './light';
import { fit, SANS, write } from './text';

/**
 * What the lobby shows of the building's past (docs/game-design-faz-9.md §8): photos and the table
 * on the wall, the shelf behind the reception, and the plant by the door. It is all drawn from a
 * little data, once, and again only when that changes.
 */
export interface LobbyPast {
  /** Different for everything that looks different. */
  readonly key: string;
  /** "Tablo" and "Sezon 3", who leads, and the freshest title, pinned askew across the lower edge. */
  readonly board: {
    readonly title: string;
    readonly season: string;
    readonly top: readonly (readonly [name: string, score: number])[];
    readonly sheet?: { readonly title: string; readonly who: string; readonly isNew: boolean } | null;
    /** The season may be closed: a golden seal hangs from the board. */
    readonly seal?: boolean;
  };
  /** Of the last rounds, the latest first. */
  readonly photos: readonly RooftopState[];
  /** Numbers of the closed seasons, the latest last. */
  readonly plaques: readonly number[];
  /** 0..2. */
  readonly cups: number;
  /** 0: a pot with nothing in it yet .. 7. */
  readonly plant: number;
}

export const NO_PAST: LobbyPast = { key: '', board: { title: '', season: '', top: [] }, photos: [], plaques: [], cups: 0, plant: 0 };

/** Where things hang and stand, with room for a finger. */
const TABLE_BOARD: Box = { x: 14.5, y: 3.8, w: 12, h: 12.2 };
/** The paper pinned across its lower edge. */
const NOTE: Box = { x: 15.3, y: 11.35, w: 10.4, h: 4.6 };
export const NOTE_PIN: Point = { x: NOTE.x + NOTE.w / 2 + 0.2, y: NOTE.y + 0.55 };
/** The golden seal of a ripe season, on a ribbon from the board's corner, beside it. */
export const SEAL: Point = { x: 27.9, y: 8.3 };
const SEAL_BOX: Box = { x: 26.2, y: 4.2, w: 3.4, h: 7.4 };
const SHELF: Box = { x: 15.4, y: 16.3, w: 11.2, h: 9.2 };
const FRAMES: readonly Box[] = [0, 1, 2].map((i) => ({ x: 85, y: 6.7 + i * 5.2, w: 7.9, h: 4.8 }));
export const PLANT_SPOT: Point = { x: 66.8, y: 95.4 };
/** How high it stands over its pot, by size. */
const GROWTH = [0, 2, 3.6, 5.4, 7.6, 10, 12.4, 14.8] as const;
const MOST_PLAQUES = 5;

export type LobbyThing =
  | { readonly thing: 'board' | 'book' | 'plant' | 'pager' }
  /** By its place among those on the wall, or on the shelf. */
  | { readonly thing: 'photo' | 'plaque' | 'cup'; readonly index: number };

const plaqueX = (i: number): number => SHELF.x + 1.35 + i * 2.13;
const cupX = (i: number): number => SHELF.x + 3.4 + i * 4.4;

const isIn = ({ x, y }: Point, b: Box, margin = 0.4): boolean => x >= b.x - margin && x <= b.x + b.w + margin && y >= b.y - margin && y <= b.y + b.h + margin;

/** What of it is at a point of the picture; only what has something to tell. */
export function pastAt(point: Point, { board, photos, plaques, cups, plant }: LobbyPast): LobbyThing | null {
  if (isIn(point, LOBBY_OBJECTS.board.tap) || (board.seal && isIn(point, SEAL_BOX, 0))) return { thing: 'board' };
  if (isIn(point, LOBBY_OBJECTS.book.tap)) return { thing: 'book' };
  if (isIn(point, LOBBY_OBJECTS.pager.tap)) return { thing: 'pager' };
  const photo = FRAMES.findIndex((f, i) => i < photos.length && isIn(point, f, 0.25));
  if (photo >= 0) return { thing: 'photo', index: photo };
  if (isIn(point, LOBBY_OBJECTS.shelf.tap)) {
    // The nearest of its half: they are too small to be hit exactly
    const upper = point.y < SHELF.y + SHELF.h / 2;
    const [all, at] = upper ? [cups, cupX] : [plaques.length, plaqueX];
    const [index] = Array.from({ length: all }, (_, i) => i).sort((a, b) => Math.abs(at(a) - point.x) - Math.abs(at(b) - point.x));
    return index === undefined ? null : { thing: upper ? 'cup' : 'plaque', index };
  }
  const tall = 5 + GROWTH[plant]!;
  return plant > 0 && isIn(point, { x: PLANT_SPOT.x - 3.6, y: PLANT_SPOT.y - tall, w: 7.2, h: tall }) ? { thing: 'plant' } : null;
}

/** Where to stand for it. */
export function frontOfThing({ thing }: LobbyThing, tap: Point): Point {
  const { board, book, pager, plant, photos, shelf } = LOBBY_OBJECTS;
  const object = { board, book, pager, plant, photo: photos, plaque: shelf, cup: shelf }[thing];
  return object.front(tap);
}

/** Everything on the wall. */
export function drawPast(ctx: Ctx, past: LobbyPast): void {
  layer(ctx, `lobby-past-left:${past.key}`, 14, 4, 16, 22.6, (c) => {
    drawTable(c, past.board);
    drawShelf(c, past);
    if (past.board.seal) drawSeal(c);
  });
  layer(ctx, `lobby-past-right:${past.key}`, 82.6, 5.6, 11.6, 20.4, (c) => FRAMES.forEach((frame, i) => drawFrame(c, frame, past.photos[i], i)));
}

/** A new title has been pinned: its pin catches the light once. */
export function drawGlint(ctx: Ctx, { board }: LobbyPast, age: number): void {
  if (board.sheet?.isNew) shine(ctx, NOTE_PIN, age);
}

/** One glint, a second and a bit of it. */
export function shine(ctx: Ctx, at: Point, age: number): void {
  if (age < 0 || age > 1.4) return;
  const t = age / 1.4;
  const size = 2.6 * Math.sin(Math.PI * t);
  softGlow(ctx, at.x, at.y, 2 + size, [255, 236, 170], 0.75 * Math.sin(Math.PI * t));
  ctx.fillStyle = '#fff6d0';
  for (const turn of [0, Math.PI / 2]) {
    ctx.save();
    ctx.translate(at.x, at.y);
    ctx.rotate(turn + t * 0.7);
    ctx.beginPath();
    ctx.moveTo(-size, 0);
    ctx.quadraticCurveTo(0, -0.18, size, 0);
    ctx.quadraticCurveTo(0, 0.18, -size, 0);
    ctx.fill();
    ctx.restore();
  }
}

/** A pin in the corner of the board, a ribbon from it, and the seal with two tails. */
function drawSeal(ctx: Ctx): void {
  const { x, y } = SEAL;
  const pin = { x: TABLE_BOARD.x + TABLE_BOARD.w - 0.5, y: TABLE_BOARD.y + 0.5 };
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#b5432f';
  ctx.lineWidth = 0.55;
  ctx.beginPath();
  ctx.moveTo(pin.x, pin.y);
  ctx.quadraticCurveTo(x, pin.y + 0.8, x, y - 1.4);
  ctx.stroke();
  disc(ctx, pin.x, pin.y, 0.45, 0.45, '#f5b83d');
  for (const d of [-1, 1]) {
    ctx.fillStyle = d < 0 ? '#b5432f' : '#963423';
    ctx.beginPath();
    ctx.moveTo(x - 0.2 + d * 0.15, y + 0.8);
    ctx.lineTo(x + d * 1.25, y + 3.1);
    ctx.lineTo(x + d * 0.72, y + 2.75);
    ctx.lineTo(x + d * 0.3, y + 3.3);
    ctx.lineTo(x - d * 0.35, y + 0.9);
    ctx.fill();
  }
  disc(ctx, x + 0.2, y + 0.3, 1.75, 1.75, 'rgba(5, 8, 18, 0.35)');
  // Pressed wax has a waved edge
  for (let i = 0; i < 12; i++) disc(ctx, x + Math.cos(i * 0.5236) * 1.45, y + Math.sin(i * 0.5236) * 1.45, 0.38, 0.38, '#e0a12c');
  disc(ctx, x, y, 1.55, 1.55, '#f5b83d');
  disc(ctx, x, y, 1.05, 1.05, '#c98a1f');
  disc(ctx, x, y, 0.9, 0.9, '#ffd56a');
  ctx.fillStyle = '#9a6410';
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? 0.28 : 0.68;
    const a = -Math.PI / 2 + i * (Math.PI / 5);
    ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
  }
  ctx.fill();
  disc(ctx, x - 0.55, y - 0.6, 0.22, 0.22, 'rgba(255, 255, 255, 0.8)');
}

/** A title breaks where its halves are most alike, if it does not fit on one line. */
function halves(ctx: Ctx, text: string, room: number, size: number): readonly string[] {
  if (fit(ctx, text, `800 ${size}px ${SANS}`, Infinity).width <= room) return [text];
  const [at] = [...text.matchAll(/ /g)].map((m) => m.index).sort((a, b) => Math.abs(a - text.length / 2) - Math.abs(b - text.length / 2));
  return at === undefined ? [text] : [text.slice(0, at), text.slice(at + 1)];
}

/** The freshest title, pinned on a paper of its own, a little crooked. */
function drawNote(ctx: Ctx, { title, who, isNew }: NonNullable<LobbyPast['board']['sheet']>): void {
  const { x, y, w, h } = NOTE;
  ctx.save();
  ctx.translate(x + w / 2, y + h / 2);
  ctx.rotate(-0.045);
  box(ctx, -w / 2 + 0.3, -h / 2 + 0.45, w, h, 0.2, 'rgba(5, 8, 18, 0.35)');
  box(ctx, -w / 2, -h / 2, w, h, 0.2, '#fff6c9');
  const lines = halves(ctx, title, w - 1.2, 1.2);
  lines.forEach((text, i) => write(ctx, text, 0, -h / 2 + 1.45 + i * 1.25, { size: 1.2, fill: '#3b2a10', align: 'center', weight: 800, maxWidth: w - 1 }));
  write(ctx, who, 0, -h / 2 + 1.45 + lines.length * 1.25, { size: 1.05, fill: '#8a3c2c', align: 'center', weight: 700, maxWidth: w - 1 });
  ctx.restore();
  disc(ctx, NOTE_PIN.x, NOTE_PIN.y, 0.46, 0.46, isNew ? '#f5b83d' : '#c9563f');
  disc(ctx, NOTE_PIN.x - 0.14, NOTE_PIN.y - 0.14, 0.14, 0.14, 'rgba(255, 255, 255, 0.75)');
}

/** A sheet on cork, ruled by hand by somebody who takes it seriously. */
function drawTable(ctx: Ctx, { title, season, top, sheet }: LobbyPast['board']): void {
  const { x, y, w, h } = TABLE_BOARD;
  box(ctx, x + 0.4, y + 0.5, w, h, 0.6, 'rgba(5, 8, 18, 0.4)');
  box(ctx, x, y, w, h, 0.6, '#c59a72');
  box(ctx, x + 0.6, y + 0.6, w - 1.2, h - 1.2, 0.3, '#a8764c');
  const [left, right] = [x + 0.8, x + w - 0.8];
  box(ctx, left, y + 0.8, w - 1.6, h - 1.6, 0.15, '#fdf6e0');
  for (const px of [left + 0.45, right - 0.45]) disc(ctx, px, y + 1.1, 0.36, 0.36, '#c9563f');
  write(ctx, title, left + 0.6, y + 2.15, { size: 1.35, fill: '#2b2014', weight: 800, maxWidth: 4.4 });
  write(ctx, season, right - 0.45, y + 2.2, { size: 0.95, fill: '#8a5a3c', align: 'right', weight: 700, maxWidth: 5 });
  for (let i = 0; i < 3; i++) {
    const at = y + 3.65 + i * 1.5;
    box(ctx, left + 0.4, at - 0.8, w - 2.4, 0.12, 0, '#d8c69a');
    const [name, score] = top[i] ?? [];
    if (name === undefined) continue;
    disc(ctx, left + 0.95, at, 0.45, 0.45, ['#f5b83d', '#aeb8cc', '#c98a5a'][i]!);
    write(ctx, name, left + 1.8, at, { size: 1.35, fill: '#2b2014', weight: 700, maxWidth: 5.8 });
    write(ctx, String(score), right - 0.4, at, { size: 1.4, fill: '#2b2014', align: 'right', weight: 800, maxWidth: 2.2 });
  }
  if (sheet) drawNote(ctx, sheet);
}

function drawShelf(ctx: Ctx, { plaques, cups }: LobbyPast): void {
  const { x, y, w, h } = SHELF;
  box(ctx, x + 0.4, y + 0.5, w, h, 0.5, 'rgba(5, 8, 18, 0.4)');
  box(ctx, x, y, w, h, 0.5, '#6b4634');
  box(ctx, x + 0.6, y + 0.6, w - 1.2, h - 1.2, 0.2, '#3a2622');
  const [upper, lower] = [y + 4.6, y + h - 0.7];
  for (const at of [upper, lower]) {
    box(ctx, x + 0.4, at, w - 0.8, 0.6, 0.1, '#a57a58');
    box(ctx, x + 0.4, at, w - 0.8, 0.18, 0, '#d2a87e');
  }
  for (let i = 0; i < cups; i++) cup(ctx, cupX(i), upper, i === 0 ? '#c3cddd' : '#f5b83d', TROPHY[i] ?? '');
  plaques.slice(-MOST_PLAQUES).forEach((n, i) => {
    const at = plaqueX(i);
    box(ctx, at - 0.92, lower - 2.9, 1.84, 2.9, 0.3, '#8a5a3c');
    box(ctx, at - 0.68, lower - 2.6, 1.36, 2.2, 0.2, '#f5c65a');
    box(ctx, at - 0.68, lower - 2.6, 1.36, 0.35, 0.15, '#fff1c4');
    write(ctx, String(n), at, lower - 1.4, { size: 1.35, fill: '#5b3a0c', align: 'center', weight: 800, maxWidth: 1.3 });
  });
}
const TROPHY = ['5', '10'];

function cup(ctx: Ctx, x: number, y: number, color: string, text: string): void {
  softGlow(ctx, x, y - 2, 3, [255, 220, 150], 0.35);
  box(ctx, x - 1, y - 0.6, 2, 0.6, 0.1, '#4a3440');
  box(ctx, x - 0.3, y - 1.3, 0.6, 0.8, 0, shade(color, -0.25));
  ctx.strokeStyle = shade(color, -0.12);
  ctx.lineWidth = 0.32;
  for (const d of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(x + d * 1.25, y - 2.55, 0.62, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x - 1.35, y - 3.5);
  ctx.lineTo(x + 1.35, y - 3.5);
  ctx.quadraticCurveTo(x + 1.25, y - 1.3, x, y - 1.1);
  ctx.quadraticCurveTo(x - 1.25, y - 1.3, x - 1.35, y - 3.5);
  ctx.fill();
  box(ctx, x - 1.45, y - 3.7, 2.9, 0.4, 0.2, shade(color, 0.3));
  write(ctx, text, x, y - 2.45, { size: 1.25, fill: '#3b2a10', align: 'center', weight: 800 });
}

/** A nail and a frame are there from the first day on; what is missing is a photo. */
function drawFrame(ctx: Ctx, { x, y, w, h }: Box, photo: RooftopState | undefined, index: number): void {
  ctx.save();
  ctx.translate(x + w / 2, y + h / 2);
  // Nobody has a spirit level at that hour
  ctx.rotate([-0.012, 0.014, -0.008][index]!);
  box(ctx, -w / 2 + 0.3, -h / 2 + 0.4, w, h, 0.3, 'rgba(5, 8, 18, 0.4)');
  box(ctx, -w / 2, -h / 2, w, h, 0.3, ['#c59a72', '#8a5a3c', '#d2a87e'][index]!);
  const [iw, ih] = [w - 0.9, h - 0.9];
  box(ctx, -iw / 2, -ih / 2, iw, ih, 0.05, photo ? '#f6f0e3' : '#2a2338');
  if (photo) {
    const scale = Math.min(iw / PHOTO.w, ih / PHOTO.h);
    ctx.scale(scale, scale);
    ctx.translate(-PHOTO.w / 2, -PHOTO.h / 2);
    drawRooftop(ctx, { ...photo, calm: true }, 0);
  } else {
    ctx.fillStyle = 'rgba(255, 230, 200, 0.07)';
    ctx.beginPath();
    ctx.moveTo(-iw / 2, ih / 2);
    ctx.lineTo(-iw / 6, -ih / 2);
    ctx.lineTo(iw / 6, -ih / 2);
    ctx.lineTo(-iw / 8, ih / 2);
    ctx.fill();
  }
  ctx.restore();
}

/** By the door: grows with every week somebody has played, and never withers. */
export function drawGrowing(ctx: Ctx, size: number): void {
  const { x, y } = PLANT_SPOT;
  const pot = 2 + Math.min(size, 6) * 0.12;
  const rim = y - pot * 1.7;
  const high = GROWTH[size] ?? 0;
  disc(ctx, x, y, pot * 1.5, 1.1, 'rgba(5, 8, 18, 0.45)');
  disc(ctx, x, rim, pot * 0.95, 0.5, '#3a2622');
  if (high > 0) {
    ctx.strokeStyle = '#5f7a3c';
    ctx.lineWidth = 0.4 + size * 0.07;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x, rim);
    ctx.quadraticCurveTo(x + 0.5, rim - high * 0.5, x, rim - high);
    ctx.stroke();
    // In pairs up the stem, the largest in the middle
    const pairs = size;
    for (let i = 0; i < pairs; i++) {
      const up = (i + 0.7) / pairs;
      const long = (1.1 + size * 0.33) * (1 - Math.abs(up - 0.45) * 0.9);
      for (const d of [-1, 1]) {
        ctx.save();
        ctx.translate(x + Math.sin(up * Math.PI) * 0.25, rim - high * up);
        ctx.rotate(d > 0 ? -0.5 - up * 0.35 : Math.PI + 0.5 + up * 0.35);
        disc(ctx, long * 0.9, 0, long, long * 0.36, ['#2f6f58', '#3f8a68', '#4b9c74'][(i + (d > 0 ? 1 : 0)) % 3]!);
        box(ctx, long * 0.1, -0.06, long * 1.5, 0.12, 0, 'rgba(210, 245, 200, 0.28)');
        ctx.restore();
      }
    }
    ctx.save();
    ctx.translate(x, rim - high);
    for (const turn of [-2.1, -1.57, -1.04]) {
      ctx.save();
      ctx.rotate(turn);
      disc(ctx, 0.9 + size * 0.1, 0, 0.95 + size * 0.12, 0.42 + size * 0.03, '#5fb383');
      ctx.restore();
    }
    ctx.restore();
    // Flowers come late, the last one on top
    const flowers = size >= 7 ? 5 : size === 6 ? 3 : size === 5 ? 1 : 0;
    for (let i = 0; i < flowers; i++) {
      const up = [1, 0.62, 0.42, 0.8, 0.24][i]!;
      const fx = x + (i === 0 ? 0 : (i % 2 ? 1 : -1) * (1.5 + size * 0.12));
      const fy = rim - high * up - (i === 0 ? 1.1 : 0.8);
      for (let k = 0; k < 5; k++) disc(ctx, fx + Math.cos(k * 1.257) * 0.62, fy + Math.sin(k * 1.257) * 0.62, 0.5, 0.5, i % 2 ? '#ffe27a' : '#ff9fc6');
      disc(ctx, fx, fy, 0.38, 0.38, '#fff1c4');
    }
  }
  box(ctx, x - pot, rim, pot * 2, pot * 1.7, 0.8, '#4a6a9a');
  box(ctx, x - pot * 1.16, rim - 0.4, pot * 2.32, 1.1, 0.45, '#5f83b8');
  // Three stripes, painted by the one who brought it
  for (let i = 0; i < 3; i++) box(ctx, x - pot * 0.6 + i * pot * 0.45, rim + 1.4, pot * 0.28, 0.5, 0.2, '#ffd98a');
}
