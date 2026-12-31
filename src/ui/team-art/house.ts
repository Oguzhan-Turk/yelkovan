import type { Point, Station } from '../../engine';
import { OFFICE } from '../../settings/office';
import type { Stage } from '../scene/art';
import { OFFICE_ART } from '../scene/office';
import { fade, FONT, box, clamp01, disc, mixRgb, noise, rgba, roundedPath, shade, type Ctx, type Rgb } from '../scene/paint';
import type { Dress } from '../scene/wardrobe';
import { ROOF_LINE, bolt, drawCity, drawRoof, drawStreet, drawTwinkle } from './building';
import { SITTING, drawOwl, type Plumage } from './owl';
import { HOUSE_W, PEOPLED, rowsOf, type HousePlan, type Row } from './house-plan';
import { softGlow } from './light';
import { drawPerson } from './people';
import { floorColor } from './status';
import { write } from './text';

/**
 * The building around the room one is in: sky, street, roof, the other floors, the ground floor and the
 * basement. Its windows are the meter of every floor. Units are those of a room, 0..100 across; the
 * pavement is y = 0 and up is negative (see house-plan.ts).
 */

const SLAB = '#53649a';
const EDGE = '#6f81b5';
export const CALL_RED: Rgb = [255, 74, 64];
/** How high the things on the roof are. */
const ROOF_TALL = 25;
/** The city is further away than our building. */
const FAR = 0.62;
const SHAFT = { x: 44.4, w: 11.2 } as const;
/** The six windows of every floor, the same for all. */
export const PANES = [8.4, 20.2, 32, 57, 68.8, 80.6].map((x) => ({ x, w: 11 }));
/** What stands behind each of them, as one would pass it on the way through the room. */
export const BEHIND: readonly Station[] = ['ana-sayfa', 'arama', 'odeme', 'giris', 'uygulama', 'bildirim'].map((id) => OFFICE.room.stations.find((s) => s.id === id)!);

const WARM_TOP: Rgb = [255, 226, 158];
const WARM_LOW: Rgb = [240, 168, 74];
const WEAK_TOP: Rgb = [226, 142, 62];
const WEAK_LOW: Rgb = [128, 70, 40];
const DARK_TOP: Rgb = [30, 39, 68];
const DARK_LOW: Rgb = [18, 24, 46];

export type Mood = 'well' | 'trouble' | 'fallen';

export interface PaneLook {
  /** 0 dark .. 1 warm and steady. */
  readonly light: number;
  /** It drops out now and then. */
  readonly flickers: boolean;
  /** 0..1 urgency of what rings behind it; null for nothing, or where nobody has told us. */
  readonly alarm: number | null;
  /** The call for help comes out of this one. */
  readonly calls: boolean;
}

export interface Resident {
  readonly id: string;
  readonly dress: Dress;
  /** Across the building, like the windows. */
  readonly x: number;
  readonly facing: Point;
  readonly gait: number;
  readonly stride: number;
  readonly working: boolean;
  readonly waving: boolean;
  /** Colour of the floor they came from, if this is not theirs. */
  readonly home: string | null;
}

export interface FloorLook {
  readonly index: number;
  readonly mood: Mood;
  /** "99.4", without the sign. */
  readonly percent: string;
  readonly panes: readonly PaneLook[];
  readonly people: readonly Resident[];
  /** Those who only watch, on the sills. */
  readonly owls?: readonly { readonly x: number; readonly plumage: Plumage; readonly turn: number }[];
}

/** How bright a window is right now. Below three changes a second. */
export function paneLight(pane: PaneLook, seed: number, time: number, calm: boolean): number {
  if (!pane.flickers || calm) return pane.light;
  return pane.light * (noise(Math.floor(time * 2.6), seed) < 0.3 ? 0.4 : 1);
}

const stageAt = (night: number, time: number, calm: boolean): Stage => ({
  progress: night, time, calm, conditions: [], restWorks: true, resting: false, minutes: night * 360, level: 1, alarms: new Set(), at: { x: 50, y: 60 }, boat: 'absent',
});

// --- What never moves --------------------------------------------------------------------

/** Sky, city and ground, `side` units to either side of the building and `top` above the pavement. */
export function drawFar(ctx: Ctx, side: number, top: number, night: number): void {
  ctx.save();
  ctx.translate(50, 0);
  ctx.scale(FAR, FAR);
  drawCity(ctx, side / FAR, top / FAR, night);
  ctx.fillStyle = '#1a1a26';
  ctx.fillRect(-side / FAR, 40, (side * 2) / FAR, 200);
  ctx.restore();
}

export function drawStars(ctx: Ctx, side: number, top: number, night: number, time: number, calm: boolean): void {
  ctx.save();
  ctx.translate(50, 0);
  drawTwinkle(ctx, side, top, night, time, calm);
  ctx.restore();
}

/** Lamps on the pavement to either side; they do not hang on our fuse. */
/** Two at our corners, and more down the street. */
const lampsUpTo = (side: number): number[] => {
  const all = [43, 164];
  for (let x = 52; 9 + x < side + 50; x += 52) all.push(43 - x, 164 + x);
  return all;
};

export function drawLamps(ctx: Ctx, side: number, dark: boolean, time: number, calm: boolean): void {
  for (const x of lampsUpTo(side)) {
    ctx.save();
    ctx.translate(x, 0);
    drawStreet(ctx, dark, time, calm);
    ctx.restore();
  }
}

export interface RoofLook {
  readonly name: string;
  readonly watching: readonly Plumage[];
  readonly night: number;
}

export function drawHouseTop(ctx: Ctx, plan: HousePlan, { name, watching, night }: RoofLook, time: number, calm: boolean): void {
  const { top } = rowsOf(plan);
  const wall = ctx.createLinearGradient(0, top, 0, 0);
  wall.addColorStop(0, '#2b3a66');
  wall.addColorStop(1, '#1f2a4e');
  ctx.fillStyle = wall;
  ctx.fillRect(-3, top, HOUSE_W, -top);
  if (plan.roof > 0) {
    const k = plan.roof / ROOF_TALL;
    ctx.save();
    ctx.translate(50, top - 1.4);
    for (let x = -50; x <= 50; x += 5) box(ctx, x, -2.4 * Math.min(1, k * 2), 0.35, 2.4 * Math.min(1, k * 2), 0, '#7f91c4');
    box(ctx, -51, -2.7 * Math.min(1, k * 2), 102, 0.45, 0.2, '#93a4d6');
    ctx.scale(k, k);
    ctx.translate(0, -ROOF_LINE);
    drawRoof(ctx, { name, owls: watching, night, calm }, time);
    ctx.restore();
  }
  box(ctx, -4.4, top - 1.6, HOUSE_W + 2.8, 2.6, 0.5, '#4a5a8a');
  box(ctx, -4.4, top - 1.6, HOUSE_W + 2.8, 0.7, 0.3, EDGE);
}

function shaft(ctx: Ctx, y: number, h: number): void {
  ctx.fillStyle = '#0a0f20';
  ctx.fillRect(SHAFT.x, y, SHAFT.w, h);
  ctx.fillStyle = '#26325a';
  for (const dx of [0.8, SHAFT.w - 1.3]) ctx.fillRect(SHAFT.x + dx, y, 0.5, h);
  for (let dy = 1.6; dy < h; dy += 3.4) ctx.fillRect(SHAFT.x + 0.8, y + dy, SHAFT.w - 1.6, 0.25);
  ctx.fillStyle = '#3a4877';
  ctx.fillRect(SHAFT.x + SHAFT.w / 2 - 0.15, y, 0.3, h);
}

/** Letters never smaller than this many pixels of the page. */
const LEAST_PX = 7.6;

/** Number and share of a floor, small, at the end of its row. `isOpen`: we look into that floor, and its number stands over its lift: here it would be a second floor of that name. */
function plate(ctx: Ctx, floor: number, percent: string | null, { y, h }: Row, ink: string, unit: number): void {
  const color = floorColor(floor);
  const [top, high] = [y + Math.min(1.6, h * 0.16), h - Math.min(3, h * 0.28)];
  const least = LEAST_PX / unit;
  box(ctx, -1, top, 8.2, high, Math.min(0.9, high * 0.2), '#0d1428');
  box(ctx, -1, top, 1, high, 0.4, color);
  // In a small picture the windows have to do: a number that is cut off says nothing
  const both = percent !== null && high > 3.2 + least * 1.6 && percent.length * Math.max(1.75, least) * 0.6 < 8;
  // A little smaller before it goes: a number that comes and goes with its length is worse
  const size = percent === null ? least : Math.max(Math.min(Math.max(1.75, least), 4.9 / (percent.length * 0.6)), 6.4 / unit);
  // A low row has them side by side, as far as they fit
  const beside = !both && percent !== null && high > size * 0.9 && percent.length * size * 0.6 < 5.1;
  const number = both ? Math.min(5, high * 0.46) : Math.min(beside ? 2.5 : 5, Math.max(least, high * 0.72));
  write(ctx, String(floor + 1), beside ? 1.05 : 3.6, top + high * (both ? 0.33 : 0.53), { size: number, fill: color, align: 'center', weight: 800, family: FONT });
  if (both) write(ctx, percent, 3.6, top + high - size * 0.72, { size, fill: ink, align: 'center', weight: 700, family: FONT, maxWidth: 7.2 });
  if (beside) write(ctx, percent, 5.4, top + high * 0.55, { size, fill: ink, align: 'center', weight: 700, family: FONT, maxWidth: 6 });
}

const inkOf = (mood: Mood): string => (mood === 'well' ? '#ffd98a' : mood === 'trouble' ? '#ff9a63' : '#8d9cc0');

/** What is left to an open floor, in its sill: the bar is full at 100 and gone at 99, where the round ends. */
function gauge(ctx: Ctx, { mood, percent }: FloorLook, { y, h }: Row, unit: number, shown: number): void {
  if (shown <= 0) return;
  const [x, w] = [9, 88];
  const high = Math.min(1.3, Math.max(2.5 / unit, h * 0.24));
  const mid = y + h * 0.52;
  const left = mood === 'fallen' ? 0 : percent === '' ? 1 : clamp01(Number(percent) - 99);
  ctx.save();
  fade(ctx, shown);
  box(ctx, x, mid - high / 2, w, high, high / 2, '#121a34');
  if (left > 0) box(ctx, x, mid - high / 2, Math.max(high, w * left), high, high / 2, mood === 'well' ? '#ffc861' : '#ff7a45');
  const size = Math.max(Math.min(Math.max(1.75, LEAST_PX / unit), 1.7 * h), 6.4 / unit);
  if (percent !== '') write(ctx, percent, 3.9, mid + 0.1, { size, fill: inkOf(mood), align: 'center', weight: 700, family: FONT, maxWidth: 8 });
  ctx.restore();
}

/** One floor from outside: who is there and what they stand at, or, where there is no room for that, only its windows. */
export function drawFloorRow(ctx: Ctx, look: FloorLook, row: Row, { power, night, time, calm, unit, isOpen = false, windows = 1, sill = 0 }: { readonly power: number; readonly night: number; readonly time: number; readonly calm: boolean; readonly unit: number; readonly isOpen?: boolean; /** 0..1, see `windowsOf` and `sillOf`. */ readonly windows?: number; readonly sill?: number }): void {
  const { y, h } = row;
  const peopled = h >= PEOPLED;
  const u = h / 17;
  const paneTop = peopled ? y + 2.1 * u : y + Math.min(1.5, h * 0.24);
  const paneH = peopled ? h - 4 * u : h - Math.min(2.6, h * 0.46);
  const line = paneTop + paneH;
  box(ctx, -3, y, HOUSE_W, h, 0, '#273460');
  // Low before the open room it is only its sill: no ceiling, no lift and no windows of its own
  if (isOpen && windows === 0) return gauge(ctx, look, row, unit, sill * power);
  if (!isOpen) {
    box(ctx, -3, y, HOUSE_W, Math.min(1.1, h * 0.14), 0, SLAB);
    shaft(ctx, y + Math.min(1.1, h * 0.14), h - Math.min(1.1, h * 0.14));
  }
  if (peopled) for (const dx of [-0.9, SHAFT.w]) box(ctx, SHAFT.x + dx, line - 10 * u, 0.9, h - (line - y) + 10 * u, 0.2, floorColor(look.index));

  look.panes.forEach((pane, i) => {
    const { x, w } = PANES[i]!;
    const lit = paneLight(pane, i + look.index * 7, time, calm) * power;
    const [top, low] = look.mood === 'well' ? [WARM_TOP, WARM_LOW] : [WEAK_TOP, WEAK_LOW];
    box(ctx, x - 0.7, paneTop - 0.5, w + 1.4, paneH + 1, 0.6, '#101831');
    if (peopled) box(ctx, x - 1, line + 0.4, w + 2, 0.8, 0.3, EDGE);
    ctx.save();
    roundedPath(ctx, x, paneTop, w, paneH, 0.5);
    ctx.clip();
    const back = ctx.createLinearGradient(0, paneTop, 0, line);
    back.addColorStop(0, rgba(mixRgb(DARK_TOP, top, lit)));
    back.addColorStop(1, rgba(mixRgb(DARK_LOW, low, lit)));
    ctx.fillStyle = back;
    ctx.fillRect(x, paneTop, w, paneH);
    if (peopled) behindGlass(ctx, look, i, lit, line, u, night, time, calm);
    else heads(ctx, look, i, paneTop, paneH, lit, time, calm);
    if (look.mood === 'fallen' && i === 1 && peopled && (calm || (time + look.index) % 5.1 > 0.18)) for (const dx of [-0.6, 0.7]) disc(ctx, x + 6 + dx, line - 3 * u, 0.35, 0.45, '#d9f59a');
    ctx.fillStyle = 'rgba(13, 20, 40, 0.7)';
    ctx.fillRect(x + w / 2 - 0.2, paneTop, 0.4, paneH);
    ctx.restore();
  });
  if (peopled) {
    // Stairs at the far end
    box(ctx, 94, paneTop - 0.4, 4.6, paneH + 0.8, 0.6, '#101831');
    box(ctx, 94.5, paneTop, 3.6, paneH, 0.4, rgba(mixRgb(DARK_TOP, WARM_LOW, 0.45 * power * (look.mood === 'well' ? 1 : 0.3))));
    for (let i = 1; i < 4; i++) box(ctx, 94.5, paneTop + (paneH * i) / 4, 3.6, 0.35, 0, 'rgba(13, 20, 40, 0.6)');
  }
  plate(ctx, look.index, look.percent, row, inkOf(look.mood), unit);
  if (windows < 1) box(ctx, -3, y, HOUSE_W, h, 0, rgba([39, 52, 96], 1 - windows));
}

/** A low row: red where something rings, and whoever is there from the shoulders up. */
function heads(ctx: Ctx, { panes, people }: FloorLook, i: number, top: number, h: number, lit: number, time: number, calm: boolean): void {
  const { x, w } = PANES[i]!;
  const { alarm } = panes[i]!;
  if (alarm !== null) {
    const beat = calm ? 0.8 : 0.65 + 0.35 * Math.sin(time * (3 + 4 * alarm));
    box(ctx, x + 0.7, top + h * 0.12, 3.6, h * 0.76, 0.3, rgba(mixRgb([150, 40, 44], [255, 92, 80], beat)));
    box(ctx, x + 2.2, top + h * 0.26, 0.6, h * 0.3, 0.1, '#ffffff');
    box(ctx, x + 2.2, top + h * 0.64, 0.6, h * 0.12, 0.1, '#ffffff');
  }
  if (lit < 0.2 || h < 1.1) return;
  const k = h / 13.5;
  for (const p of people) if (p.x > x - 2 && p.x < x + w + 2) resident(ctx, { ...p, home: null }, top + h + 8 * k, k, time, calm);
}

/** The same stations as in our room, and the same people. */
function behindGlass(ctx: Ctx, { panes, people, owls = [] }: FloorLook, i: number, lit: number, line: number, u: number, night: number, time: number, calm: boolean): void {
  const { x, w } = PANES[i]!;
  const station = BEHIND[i]!;
  const { alarm } = panes[i]!;
  if (lit > 0.5) box(ctx, x + w * 0.2, line - 13 * u, w * 0.6, 0.5, 0.2, '#fffaf0');
  ctx.fillStyle = 'rgba(38, 28, 40, 0.42)';
  ctx.fillRect(x, line - 1.4 * u, w, 1.4 * u);
  const k = 0.5 * u;
  const { box: b } = station;
  ctx.save();
  ctx.translate(x + w / 2, line - 0.7 * u);
  ctx.scale(k, k);
  ctx.translate(-(b.x + b.w / 2), -(b.y + b.h));
  if (lit > 0.3 || alarm !== null) OFFICE_ART.feel.part(station)!.draw(ctx);
  else box(ctx, b.x, b.y + (station.look === 'rack' ? 0 : 4), b.w, b.h - (station.look === 'rack' ? 0 : 4), 1, 'rgba(12, 18, 38, 0.6)');
  if (alarm !== null) OFFICE_ART.drawStation(ctx, station, alarm, stageAt(night, time, calm));
  ctx.restore();
  for (const p of people) if (p.x > x - 4 && p.x < x + w + 4) resident(ctx, p, line + 0.1, 0.54 * u, time, calm);
  for (const o of owls) if (o.x >= x - 1 && o.x < x + w + 1) {
    ctx.save();
    ctx.translate(o.x, line - 1.2 * u);
    ctx.scale(0.62 * u, 0.62 * u);
    drawOwl(ctx, o.plumage, { ...SITTING, turn: o.turn });
    ctx.restore();
  }
  if (lit < 0.3) {
    ctx.fillStyle = `rgba(12, 17, 38, ${0.55 * (1 - lit)})`;
    ctx.fillRect(x, line - 14 * u, w, 14 * u);
  }
}

function resident(ctx: Ctx, p: Resident, feet: number, scale: number, time: number, calm: boolean): void {
  ctx.save();
  ctx.translate(p.x, feet);
  ctx.scale(scale, scale);
  // What lies on the floor cannot be seen from outside
  const { wear } = p.dress;
  drawPerson(ctx, {
    id: p.id, name: '', ...p.dress, ...(wear && { wear: { ...wear, pal: null } }), at: { x: 0, y: 0 }, facing: p.facing, gait: p.gait, stride: p.stride, working: p.working,
    ...(p.waving && { cheer: 'both' as const, dismay: 1 }),
  }, time, calm);
  if (p.home) {
    // The plate of the floor they came from
    box(ctx, -2.2, -23.4, 4.4, 4.4, 1.1, p.home);
    box(ctx, -1.6, -22.8, 3.2, 3.2, 0.7, '#0d1428');
  }
  ctx.restore();
}

/** What comes out of the windows, once everything else has got its light. `call`: how loud, `beat`: how red just now. */
export function shineFloorRow(ctx: Ctx, look: FloorLook, { y, h }: Row, { power, call, beat, glow, time, calm }: { readonly power: number; readonly call: number; readonly beat: number; readonly glow: number; readonly time: number; readonly calm: boolean }): void {
  const u = h / 17;
  const mid = y + h / 2;
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  look.panes.forEach((pane, i) => {
    const { x, w } = PANES[i]!;
    const lit = paneLight(pane, i + look.index * 7, time, calm) * power;
    softGlow(ctx, x + w / 2, mid, Math.max(5, 9 * u), look.mood === 'well' ? [255, 192, 92] : [255, 140, 50], lit * glow * (look.mood === 'well' ? 0.16 : 0.12));
    if (call <= 0 || !pane.calls) return;
    // It beats, but never so low that something else takes over
    const strength = call * (0.68 + 0.32 * beat);
    softGlow(ctx, x + w / 2, mid, Math.max(8, 13 * u), CALL_RED, strength * 0.78);
    softGlow(ctx, x + w / 2, mid, Math.max(18, 30 * u), CALL_RED, strength * 0.55);
  });
  ctx.restore();
  if (call <= 0) return;
  look.panes.forEach((pane, i) => {
    if (!pane.calls) return;
    const { x, w } = PANES[i]!;
    const r = Math.max(0.85 * u, 0.6);
    box(ctx, x + w / 2 - r * 1.2, y + 1.9 * u - 0.1, r * 2.4, r * 0.7, 0.2, '#39435c');
    ctx.fillStyle = rgba(mixRgb([120, 26, 28], [255, 120, 104], beat * call));
    ctx.beginPath();
    ctx.arc(x + w / 2, y + 1.9 * u, r, Math.PI, 0);
    ctx.fill();
  });
}

/** The walls to either side of the room, and the edge of the front wall that is cut low before it. */
export function drawWallsAround(ctx: Ctx, { y, h }: Row): void {
  if (h <= 0) return;
  box(ctx, -3, y, 3, h, 0, '#2b3a66');
  box(ctx, 100, y, 3, h, 0, '#2b3a66');
  box(ctx, -3, y, 0.6, h, 0, EDGE);
  box(ctx, 102.4, y, 0.6, h, 0, EDGE);
  box(ctx, -3, y + h - 0.3, HOUSE_W, 1, 0.2, '#7f91c4');
}

/** The cabin where nobody has opened the doors for it. `floor`: its lower edge. `dim` 0..1: it steps back for the one that stands open. */
export function drawCabin(ctx: Ctx, floor: number, h: number, riders: readonly { readonly id: string; readonly dress: Dress }[], dim: number, time: number, calm: boolean): void {
  const { x, w } = SHAFT;
  box(ctx, x + 1.3, floor - h, w - 2.6, h, 0.6, '#c8d2ea');
  const light = ctx.createLinearGradient(0, floor - h, 0, floor);
  light.addColorStop(0, '#fff1c4');
  light.addColorStop(1, '#f0b45c');
  ctx.fillStyle = light;
  ctx.fillRect(x + 2, floor - h + h * 0.06, w - 4, h * 0.88);
  riders.slice(0, 2).forEach(({ id, dress }, i, all) => resident(ctx, { id, dress, x: x + w / 2 + (i - (all.length - 1) / 2) * 3.4, facing: { x: 0, y: 1 }, gait: 0, stride: 0, working: false, waving: false, home: null }, floor - h * 0.06, (h / 17) * 0.62, time, calm));
  if (dim > 0) box(ctx, x + 1.3, floor - h, w - 2.6, h, 0.6, `rgba(10, 14, 32, ${0.5 * dim})`);
}

export function drawLobbyRow(ctx: Ctx, { y, h }: Row, power: number): void {
  if (h < 1) return;
  const u = h / 7.5;
  box(ctx, -3, y, HOUSE_W, 0.8 * u, 0, SLAB);
  const room = ctx.createLinearGradient(0, y, 0, y + h);
  room.addColorStop(0, rgba(mixRgb([20, 27, 52], [138, 106, 86], power)));
  room.addColorStop(1, rgba(mixRgb([15, 20, 40], [74, 58, 76], power)));
  ctx.fillStyle = room;
  ctx.fillRect(1, y + 0.8 * u, 98, h - 0.8 * u);
  box(ctx, 1, y + h - 0.6 * u, 98, 0.6 * u, 0, power > 0.5 ? '#b99a78' : '#1b2342');
  box(ctx, 26, y + h - 3 * u, 11, 2.4 * u, 0.8 * u, shade('#7462a8', -0.2));
  box(ctx, 62, y + h - 4.2 * u, 14, 3.6 * u, 0.5, '#6b4634');
  box(ctx, 61.4, y + h - 4.7 * u, 15.2, 0.9 * u, 0.3, '#c59a72');
  disc(ctx, 65, y + h - 5 * u, 0.6, 0.5 * u, '#f5b83d');
  shaft(ctx, y + 0.8 * u, h - 0.8 * u);
  for (const x of [6, 11.4]) box(ctx, x, y + 2 * u, 4.8, h - 2 * u, 0.2, rgba(mixRgb([29, 38, 72], [255, 206, 130], power * 0.9)));
  for (let i = 0; i < 9; i++) box(ctx, 4 + i * 1.6, y + 0.6 * u, 1.6, 1.7 * u, 0.2, i % 2 ? '#e8dcc6' : '#c4733d');
}

export interface BaseLook {
  readonly power: number;
  /** 0..1: how red it is right now, while the fuse is out. */
  readonly alarm: number;
  /** The switches by floor: up or not. */
  readonly held: readonly boolean[];
  /** `holds`: the floor whose switch they keep up. */
  readonly people: readonly { readonly id: string; readonly dress: Dress; readonly x: number; readonly holds: number | null; readonly gait?: number; readonly stride?: number }[];
}

export function drawBaseRow(ctx: Ctx, { y, h }: Row, { power, alarm, held, people }: BaseLook, time: number, calm: boolean): void {
  if (h < 1) return;
  const u = h / 13;
  const floor = y + h - u;
  box(ctx, -3, y, HOUSE_W, h, 0, '#272b3d');
  const room = ctx.createLinearGradient(0, y, 0, floor);
  room.addColorStop(0, rgba(mixRgb([21, 25, 40], [96, 76, 66], power)));
  room.addColorStop(1, rgba(mixRgb([16, 19, 32], [54, 46, 58], power)));
  ctx.fillStyle = room;
  ctx.fillRect(-1, y + u, 102, h - 2 * u);
  if (alarm > 0) {
    ctx.fillStyle = rgba(CALL_RED, alarm * 0.42);
    ctx.fillRect(-1, y + u, 102, h - 2 * u);
  }
  for (const [dy, w, c] of [[1.8, 1, '#6b4a3c'], [3.3, 0.7, '#46607a']] as const) {
    box(ctx, -1, y + dy * u, 102, w * u, 0, c);
    box(ctx, -1, y + dy * u, 102, 0.2 * u, 0, 'rgba(255, 255, 255, 0.2)');
  }
  box(ctx, 10, floor - 7 * u, 6.4, 7 * u, 1.6 * u, '#5a6178');
  disc(ctx, 13.2, floor - 3.8 * u, 1.6 * u, 1.6 * u, '#1a1420');
  disc(ctx, 13.2, floor - 3.6 * u, 1.05 * u, 1.05 * u, power > 0.5 ? '#ff9f3e' : '#4a2030');
  ctx.strokeStyle = '#a57a58';
  ctx.lineWidth = 0.4;
  ctx.beginPath();
  ctx.moveTo(90, floor - 0.6 * u);
  ctx.lineTo(91.4, floor - 7.4 * u);
  ctx.stroke();
  // One switch for every floor, next to the lift
  const from = SHAFT.x - 1.6 - held.length * 4.2;
  box(ctx, from - 0.7, floor - 8 * u, held.length * 4.2 + 1, 6 * u, 0.6 * u, '#39435f');
  held.forEach((up, i) => {
    const x = from + i * 4.2;
    box(ctx, x, floor - 7.2 * u, 3.5, 4.4 * u, 0.4 * u, '#0d1428');
    box(ctx, x + 1.2, floor - (up ? 6.9 : 5) * u, 1.1, 2 * u, 0.3, floorColor(i));
    disc(ctx, x + 2.9, floor - 6.6 * u, 0.36, 0.36 * u, up ? '#45d69a' : '#ff5f57');
  });
  shaft(ctx, y + u, h - 2 * u);
  const small = Math.min(3.6, h * 0.5);
  box(ctx, -1, y + h * 0.13, 8.2, h * 0.74, Math.min(0.9, h * 0.1), '#0d1428');
  bolt(ctx, 1.6, y + h / 2, small * 0.44, alarm > 0 ? '#ff8a7a' : '#ffd98a');
  write(ctx, 'B', 4.8, y + h / 2 + 0.1, { size: small, fill: alarm > 0 ? '#ffb3a8' : '#ffd98a', align: 'center', weight: 800, family: FONT });
  if (h >= PEOPLED) people.forEach(({ x, holds, ...p }) => resident(ctx, { gait: 0, stride: 0, ...p, x: holds === null ? Math.min(92, Math.max(18, x)) : from + holds * 4.2 + 1.7, facing: { x: holds === null ? (x < 50 ? 0.7 : -0.7) : 0, y: holds === null ? 0.6 : -1 }, working: holds !== null, waving: false, home: null }, floor + 0.1, 0.42 * u, time, calm));
}

/** Lamps in the shaft that light up one below the other: the way down. `from`, `to`: heights. */
export function drawWayDown(ctx: Ctx, from: number, to: number, time: number, strength: number): void {
  const n = Math.max(2, Math.round((to - from) / 5));
  for (let i = 0; i < n; i++) {
    const wave = 0.5 + 0.5 * Math.cos((time * 1.5 - i / n) * Math.PI * 2);
    disc(ctx, SHAFT.x + SHAFT.w / 2, from + ((to - from) * i) / (n - 1), 0.55, 0.55, rgba([255, 120, 100], clamp01(strength * (0.2 + 0.7 * wave ** 3))));
  }
}
