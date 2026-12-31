import type { Point } from '../engine';
import { GLANCE } from '../team/config';
import type { Glance } from '../team/glance';
import type { Glass } from './shore-light';
import { drawFlag } from './scene/flag';
import type { Dress } from './scene/wardrobe';
import { box, clamp01, disc, fade, glow, mix, noise, rgba, type Ctx, type Rgb } from './scene/paint';

/**
 * What stands in the town besides the office: the other places of the menu, with what they tell
 * about the player by themselves (docs/game-design-faz-12.md §10), and a few things that only
 * live there. Everything is in units of the office building, with the
 * middle of its foot, on the edge of the quay, at the origin.
 */

/** From one end of the town to the other, and up to its highest sign: what has to fit on a screen. */
export const TOWN = { left: -94.6, right: 84, high: 123 } as const;
/** Where each of them stands: its middle, half its width, and its height with everything on top. */
export const TEAM_HOUSE = { x: -65.6, half: 27, wall: 107.3, top: 123 } as const;
export const CLOCK_TOWER = { x: 43, half: 5.6, wall: 42, top: 66, face: -35 } as const;
/** Two narrow houses where everybody is asleep, one window on each floor. */
export const NEIGHBOURS = [
  { x: -29.6, half: 7.2, floors: 4, wall: 50 },
  { x: 29.6, half: 7.2, floors: 3, wall: 38.5 },
] as const;
/** The end of the quay. */
export const QUAY_END = 53;
/** The lot is out there on the shore; its size and height come with the shore. */
export const LOT = { x: 74, half: 8.5, top: 10 } as const;

const WARM: Rgb = [255, 190, 96];
export const FONT = "ui-rounded, 'SF Pro Rounded', 'Arial Rounded MT Bold', 'Nunito', system-ui, sans-serif";

export function shine(ctx: Ctx, x: number, y: number, r: number, color: Rgb, alpha: number): void {
  if (alpha <= 0) return;
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  glow(ctx, x, y, r, color, alpha);
  ctx.restore();
}

/** Light that falls out of an open door onto the ground before it. */
export function spill(ctx: Ctx, x: number, from: number, half: number, reach: number, amount: number): void {
  const light = ctx.createLinearGradient(0, from, 0, from + reach);
  light.addColorStop(0, rgba(WARM, 0.5 * amount));
  light.addColorStop(1, rgba(WARM, 0));
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.fillStyle = light;
  ctx.beginPath();
  ctx.moveTo(x - half, from);
  ctx.lineTo(x + half, from);
  ctx.lineTo(x + half * 2, from + reach);
  ctx.lineTo(x - half * 2, from + reach);
  ctx.fill();
  ctx.restore();
}

/** What the watchkeeper has put down beside him: here is where he was last. The origin is the middle of its foot. */
export function drawLantern(ctx: Ctx, time: number, calm: boolean): void {
  const breath = calm ? 1 : 1 + 0.06 * Math.sin(time * 2.3) + 0.03 * Math.sin(time * 5.1);
  shine(ctx, 0, -2, 15 * breath, WARM, 0.62);
  box(ctx, -1.5, -0.7, 3, 0.8, 0.2, '#2c2233');
  box(ctx, -1.2, -3.8, 2.4, 3.2, 0.4, '#ffe9b0');
  disc(ctx, 0, -2, 0.6, 0.9, '#fffbe8');
  for (const d of [-1.3, 1]) box(ctx, d, -3.8, 0.35, 3.2, 0, '#2c2233');
  box(ctx, -1.5, -4.5, 3, 0.9, 0.4, '#2c2233');
  ctx.strokeStyle = '#2c2233';
  ctx.lineWidth = 0.4;
  ctx.beginPath();
  ctx.arc(0, -4.4, 1.2, Math.PI, 0);
  ctx.stroke();
}

/** Which way the light falls: all walls get a little darker to the right and towards the street. */
export function wallOf(ctx: Ctx, x: number, half: number, tall: number, light: string, dark: string): void {
  const face = ctx.createLinearGradient(x - half, 0, x + half, 0);
  face.addColorStop(0, light);
  face.addColorStop(1, dark);
  ctx.fillStyle = face;
  ctx.fillRect(x - half, -tall, half * 2, tall + 0.5);
  const shade = ctx.createLinearGradient(0, -tall, 0, 0);
  shade.addColorStop(0, 'rgba(8, 12, 32, 0)');
  shade.addColorStop(1, 'rgba(8, 12, 32, 0.5)');
  ctx.fillStyle = shade;
  ctx.fillRect(x - half, -tall, half * 2, tall + 0.5);
}

// --- The neighbours ----------------------------------------------------------------------

/** The middle of the upper edge of one of their windows, which are as large as those of the office. */
export const neighbourPane = (house: 0 | 1, floor: number): Point => ({ x: NEIGHBOURS[house].x, y: -NEIGHBOURS[house].wall + 3.6 + floor * 11.4 });

export function drawNeighbours(ctx: Ctx, darkPane: (ctx: Ctx, x: number, y: number) => void): void {
  NEIGHBOURS.forEach(({ x, half, floors, wall }, i) => {
    const [light, dark, roof, edge] = i === 0 ? ['#3a3a6c', '#262a54', '#2c2748', '#4c4a80'] : ['#2a4468', '#1d2f52', '#1d2a48', '#3d5c84'];
    wallOf(ctx, x, half, wall, light!, dark!);
    ctx.fillStyle = roof!;
    ctx.beginPath();
    ctx.moveTo(x - half - 0.9, -wall + 0.2);
    ctx.lineTo(x - half + 3.2, -wall - 6.6);
    ctx.lineTo(x + half - 3.2, -wall - 6.6);
    ctx.lineTo(x + half + 0.9, -wall + 0.2);
    ctx.fill();
    ctx.fillRect(x + (i ? -4 : 2.4), -wall - 9.6, 2, 5);
    box(ctx, x - half - 0.9, -wall - 0.3, half * 2 + 1.8, 1, 0.3, edge!);
    for (let floor = 0; floor < floors; floor++) {
      const { y } = neighbourPane(i as 0 | 1, floor);
      darkPane(ctx, x, y);
    }
  });
}

// --- The plaza ------------------------------------------------------------------------------
// Where the team meets: a waiting room behind glass, the lift in the middle, its name on the roof.

const STOREY = 11.6;
const GROUND = 14.5;
const TEAM_FLOORS = 8;
const COLUMNS = [-22.4, -15.6, -8.8, 8.8, 15.6, 22.4] as const;
/** How many of the windows of each floor are lit once the week has been busy, from the top. */
const BUSY_SHARE = [0.2, 0.42, 0.3, 0.94, 0.5, 0.94, 0.45, 0.8] as const;
/** Without anybody having played there this week, few of them are. */
const QUIET = 0.35;
const teamFloor = (floor: number): number => -TEAM_HOUSE.wall + 3.4 + floor * STOREY;
const teamPane = (floor: number, column: number): Glass => ({ x: COLUMNS[column]! - 2.5, y: teamFloor(floor), w: 5, h: 6.8 });
/** The two panes of the waiting room: where each begins. */
const WAITING = [{ from: -TEAM_HOUSE.half + 2.6 }, { from: TEAM_HOUSE.half - 19.2 }] as const;
const PANE_WIDE = 16.6;
/** All glass of the plaza, in the units of the town. What burns is painted over it. */
export const TEAM_PANES: readonly Glass[] = [
  ...Array.from({ length: TEAM_FLOORS }, (_, floor) => COLUMNS.map((_, column) => teamPane(floor, column))).flat(),
  ...WAITING.flatMap(({ from }) => [0, 1, 2].map((i) => ({ x: from + (i * PANE_WIDE) / 3, y: -10.4, w: PANE_WIDE / 3, h: 8.4 }))),
].map((pane) => ({ ...pane, x: pane.x + TEAM_HOUSE.x }));

// --- Who is really there ---------------------------------------------------------

/**
 * In the waiting room everybody stands for somebody (glance.ts): first in the pane that no plant hides at home. Behind these
 * there is room for a crowd, which nobody counts.
 */
const STANDS = [17, 12.2, 21.2, -11, -15.8, -21.4] as const;
const BEHIND = [14.6, 9.6, 19.3, 23.4, -13.4, -18.6, -9.2] as const;
/** The studio is under the roof. The nights are played below it, from the second floor up. */
const STUDIO_FLOOR = 0;
const NIGHT_FLOORS = [6, 5, 4, 3, 2, 1] as const;
/** In which windows of a floor people come to stand, the first ones first. */
const FILLED = [3, 2, 4, 1, 5, 0] as const;

/** Where in the waiting room somebody stands, and who only makes the crowd. Exported for the test. */
export function waitingIn(glance: Glance | null): { readonly front: readonly number[]; readonly behind: readonly number[] } {
  const n = glance && glance.floors === 0 ? glance.down.n : 0;
  return { front: STANDS.slice(0, Math.min(n, GLANCE.figures)), behind: n > GLANCE.figures ? BEHIND : [] };
}
/** Which floors are lit from end to end, and how many people are on each. */
export function playedFloors(glance: Glance | null): readonly { readonly floor: number; readonly people: number; readonly isStudio: boolean }[] {
  if (!glance) return [];
  const { floors, down, up } = glance;
  const nights = NIGHT_FLOORS.slice(0, floors);
  return [
    ...(up.n > 0 ? [{ floor: STUDIO_FLOOR, people: up.n, isStudio: true }] : []),
    ...nights.map((floor, i) => ({ floor, people: Math.ceil((down.n - i) / nights.length), isStudio: false })),
  ];
}

/** Somebody who is really there: larger than those who only live there, and never still. */
function figureOf(ctx: Ctx, x: number, sill: number, i: number, size: number): void {
  const color = ['#b8477f', '#2f7fb5', '#c25a2a', '#3f8a55', '#6f55c0', '#a8842a'][i % 6]!;
  box(ctx, x - 1.75 * size, sill - 3.4 * size, 3.5 * size, 3.4 * size, 1.4 * size, color);
  disc(ctx, x, sill - 4.7 * size, 1.4 * size, 1.5 * size, '#4a2a20');
}
const swayOf = (time: number, calm: boolean, i: number): number => (calm ? 0 : Math.sin(time * (0.9 + noise(i, 611) * 0.8) + i * 2.1) * 0.5);

export function drawPlayedFloor(ctx: Ctx, { floor, people, isStudio }: ReturnType<typeof playedFloors>[number], live: boolean, time: number, calm: boolean): void {
  const top = teamFloor(floor);
  // The station that rings goes from window to window
  const ringing = isStudio ? -1 : Math.floor(calm ? floor : time / 2.6 + noise(floor, 640) * 6) % COLUMNS.length;
  COLUMNS.forEach((at, i) => {
    const pane = teamPane(floor, i);
    // Two teams, one on each side
    const color = isStudio ? (i < 3 ? '#a6d0ff' : '#ffb3a4') : i === ringing ? '#ff8168' : '#ffe39c';
    box(ctx, pane.x, pane.y, pane.w, pane.h, 0.2, color);
    box(ctx, at - 3.4, top + 6.9, 6.8, 0.9, 0.2, '#fff0c4');
  });
  for (let i = 0; i < Math.min(people, COLUMNS.length * 2); i++) {
    const column = COLUMNS[FILLED[i % COLUMNS.length]!]!;
    const beside = people > COLUMNS.length ? (i < COLUMNS.length ? -1 : 1) : 0;
    figureOf(ctx, column + beside + swayOf(time, calm, floor * 13 + i), top + 6.8, floor + i, beside === 0 ? 0.86 : 0.72);
  }
  for (const at of COLUMNS) box(ctx, at - 0.2, top, 0.4, 6.8, 0, 'rgba(60, 36, 20, 0.45)');
  for (const [at, color] of [[-15.6, isStudio ? [150, 200, 255] : WARM], [15.6, isStudio ? [255, 160, 140] : WARM]] as const) shine(ctx, at, top + 3.4, 15, color as Rgb, 0.5);
  if (!isStudio || !live) return;
  // On the air
  const beat = calm ? 1 : 0.75 + 0.25 * Math.sin(time * 2.4);
  box(ctx, -2.7, top + 1.2, 5.4, 3, 0.8, '#ff5448');
  shine(ctx, 0, top + 2.7, 10, [255, 84, 72], 0.75 * beat);
}

export function drawWaiting(ctx: Ctx, glance: Glance | null, time: number, calm: boolean): void {
  const { front, behind } = waitingIn(glance);
  behind.forEach((x, i) => figureOf(ctx, x + swayOf(time, calm, i + 40), -2.9, i + 3, 1));
  front.forEach((x, i) => figureOf(ctx, x + swayOf(time, calm, i), -2, i, 1.06));
}

/** The way into the plaza. */
function teamDoors(ctx: Ctx, color: string): void {
  for (const d of [-1, 1]) box(ctx, d * 2.5 - 2.25, -10.4, 4.5, 10.4, 0.2, color);
  for (const d of [-1, 1]) box(ctx, d * 0.8 - 0.2, -5.6, 0.4, 2, 0.2, '#8a5a2c');
}

/** An ordinary tall building as long as nobody meets there. */
export function drawTeamHouse(ctx: Ctx): void {
  const { x, half, wall } = TEAM_HOUSE;
  ctx.save();
  ctx.translate(x, 0);
  wallOf(ctx, 0, half, wall, '#2c4a78', '#182a52');
  // Pilasters give it its height
  for (const at of [-half, -5.6, 3.8, half - 1.8]) box(ctx, at, -wall, 1.8, wall - GROUND, 0, 'rgba(120, 156, 214, 0.13)');
  // The shaft of the elevator runs up the middle
  box(ctx, -3.4, -wall + 3, 6.8, wall - GROUND - 3, 0.5, '#101b3a');
  for (let y = -wall + 6; y < -GROUND - 1; y += 3.9) box(ctx, -2.8, y, 5.6, 0.3, 0, 'rgba(120, 156, 214, 0.16)');
  for (let floor = 0; floor < TEAM_FLOORS; floor++) {
    const top = teamFloor(floor);
    box(ctx, -half, top + STOREY - 2.2, half * 2, 0.6, 0, 'rgba(8, 12, 32, 0.32)');
    for (const [column, at] of COLUMNS.entries()) {
      box(ctx, at - 2.9, top - 0.4, 5.8, 7.6, 0.4, '#101b3a');
      const { x: left, y, w, h } = teamPane(floor, column);
      box(ctx, left, y, w, h, 0.2, '#1a2a55');
      ctx.fillStyle = 'rgba(190, 206, 255, 0.08)';
      ctx.beginPath();
      ctx.moveTo(at - 2.5, top + 4.4);
      ctx.lineTo(at + 1, top);
      ctx.lineTo(at + 2.2, top);
      ctx.lineTo(at - 2.5, top + 6);
      ctx.fill();
      box(ctx, at - 0.2, top, 0.4, 6.8, 0, '#101b3a');
      box(ctx, at - 3.4, top + 6.9, 6.8, 0.9, 0.2, '#3d5f92');
    }
  }
  box(ctx, -half - 1.2, -wall - 2.4, half * 2 + 2.4, 3.4, 0.6, '#3d5f92');
  box(ctx, -half - 1.2, -wall - 2.4, half * 2 + 2.4, 0.9, 0.4, '#5f86bd');
  box(ctx, -half - 0.7, -GROUND - 0.6, half * 2 + 1.4, 1.6, 0.3, '#3d5f92');
  for (const { from } of WAITING) {
    box(ctx, from - 0.6, -11, PANE_WIDE + 1.2, 9.6, 0.4, '#101b3a');
    box(ctx, from, -10.4, PANE_WIDE, 8.4, 0, '#15234a');
    for (const at of [from + PANE_WIDE / 3, from + (PANE_WIDE * 2) / 3]) box(ctx, at - 0.2, -10.4, 0.4, 8.4, 0, '#101b3a');
    box(ctx, from - 1, -1.8, PANE_WIDE + 2, 1, 0.2, '#3d5f92');
  }
  box(ctx, -5.8, -11.4, 11.6, 11.4, 0.5, '#101b3a');
  teamDoors(ctx, '#22376a');
  ctx.restore();
}

/**
 * Light on the floors, and the elevator between them. `awake` 0..1. `isBusy`: the team was there this week, and more of it is
 * on. `glance`: who is there. Whoever is seen at a window is really there: nobody is drawn for decoration.
 */
export function drawTeamLights(ctx: Ctx, time: number, calm: boolean, awake: number, isBusy: boolean, glance: Glance | null = null): void {
  if (awake <= 0) return;
  const { x, wall } = TEAM_HOUSE;
  const played = playedFloors(glance);
  ctx.save();
  ctx.translate(x, 0);
  for (let floor = 0; floor < TEAM_FLOORS; floor++) {
    if (played.some((p) => p.floor === floor)) continue;
    const top = teamFloor(floor);
    COLUMNS.forEach((at, i) => {
      // Somebody comes in, somebody goes: each window makes up its mind anew every few seconds
      const turn = calm ? 0 : Math.floor(time / 9 + noise(floor, i + 200));
      if (noise(floor * 7 + i, 212 + (turn % 97)) >= BUSY_SHARE[floor]! * (isBusy && glance === null ? 1 : QUIET) * awake) return;
      const pane = teamPane(floor, i);
      box(ctx, pane.x, pane.y, pane.w, pane.h, 0.2, noise(floor, i + 230) < 0.2 ? '#a9d2ff' : '#ffd98a');
      box(ctx, at - 0.2, top, 0.4, 6.8, 0, 'rgba(92, 56, 24, 0.5)');
      box(ctx, at - 3.4, top + 6.9, 6.8, 0.9, 0.2, '#ffe3a6');
    });
  }
  const ride = calm ? 0.35 : 0.5 + 0.5 * Math.sin(time * 0.33) * Math.sin(time * 0.21 + 1);
  const cabin = mix(-wall + 4, -GROUND - 9, ride);
  shine(ctx, 0, cabin + 4, 11, WARM, 0.45 * awake);
  box(ctx, -2.5, cabin, 5, 8.6, 0.4, '#ffe9b0');
  box(ctx, -0.15, cabin, 0.3, 8.6, 0, '#b98d3a');
  ctx.save();
  fade(ctx, ctx.globalAlpha * awake);
  const isAnybodyIn = waitingIn(glance).front.length > 0;
  for (const { from } of WAITING) {
    const pane = ctx.createLinearGradient(0, -10.4, 0, -2);
    pane.addColorStop(0, isAnybodyIn ? '#fff3c8' : '#ffe2a0');
    pane.addColorStop(1, isAnybodyIn ? '#ffcb78' : '#f0ab55');
    ctx.fillStyle = pane;
    ctx.fillRect(from, -10.4, PANE_WIDE, 8.4);
  }
  drawWaiting(ctx, glance, time, calm);
  for (const { from } of WAITING) {
    for (const at of [from + PANE_WIDE / 3, from + (PANE_WIDE * 2) / 3]) box(ctx, at - 0.2, -10.4, 0.4, 8.4, 0, 'rgba(92, 56, 24, 0.55)');
    box(ctx, from - 1, -1.8, PANE_WIDE + 2, 1, 0.2, '#ffe3a6');
  }
  teamDoors(ctx, '#ffdf9a');
  for (const floor of played) drawPlayedFloor(ctx, floor, glance!.live, time, calm);
  ctx.restore();
  shine(ctx, 0, -5, 22, WARM, 0.5 * awake);
  for (const at of [-16, 16]) shine(ctx, at, -6, 15, WARM, (isAnybodyIn ? 0.55 : 0.3) * awake);
  spill(ctx, 0, 0, 5, 5, 0.9 * awake);
  ctx.restore();
}

export const NEON: Rgb = [140, 226, 255];

/** In two lines as long as each other, as far as the words allow. */
function linesOf(name: string): string[] {
  const words = name.toLocaleUpperCase('tr').trim().split(' ');
  if (words.length < 2) return words;
  const halves = words.slice(1).map((_, i) => [words.slice(0, i + 1).join(' '), words.slice(i + 1).join(' ')]);
  const longest = (lines: readonly string[]): number => Math.max(...lines.map((l) => l.length));
  return halves.reduce((best, now) => (longest(now) < longest(best) ? now : best));
}

/** How far the board behind that name reaches to the left of the middle of the house. */
export const ROOF_SIGN_HALF = TEAM_HOUSE.half - 0.6;
/** Below this size one line cannot be read on a small screen: the name is broken in two. */
const SMALLEST_NAME = 4.6;

/** Its name on its roof. `lit` 0..1; `isLive` false: nobody owns the building, so the letters are dull and nothing glows. */
export function drawRoofSign(ctx: Ctx, name: string, lit: number, isLive = true): void {
  if (lit <= 0) return;
  const { x, wall } = TEAM_HOUSE;
  const foot = -wall - 2.4;
  const half = ROOF_SIGN_HALF;
  for (const at of [-19, -6.5, 6.5, 19]) box(ctx, x + at - 0.35, foot - 3.4, 0.7, 3.6, 0, '#1a2a50');
  ctx.save();
  fade(ctx, ctx.globalAlpha * lit);
  box(ctx, x - half, foot - 13, half * 2, 10, 1, '#101b3a');
  if (isLive) for (const at of [-14, 14]) shine(ctx, x + at, foot - 8, 24, NEON, 0.2 * lit);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `800 7px ${FONT}`;
  const fit = (line: string, most: number): number => Math.min(most, (7 * (half * 2 - 4)) / ctx.measureText(line).width);
  let lines = [name.toLocaleUpperCase('tr').trim()];
  let size = fit(lines[0]!, 7.2);
  const halves = linesOf(name);
  if (size < SMALLEST_NAME && halves.length > 1) {
    lines = halves;
    size = Math.min(...halves.map((line) => fit(line, SMALLEST_NAME)));
  }
  ctx.font = `800 ${size}px ${FONT}`;
  ctx.fillStyle = isLive ? '#c4f0ff' : '#6f7fa8';
  lines.forEach((line, i) => ctx.fillText(line, x, foot - 7.7 + (i - (lines.length - 1) / 2) * (size + 0.2)));
  ctx.restore();
}

/** Its door, when only that is lit. `amount` 0..1. */
export function drawTeamDoor(ctx: Ctx, amount: number): void {
  if (amount <= 0) return;
  const { x } = TEAM_HOUSE;
  ctx.save();
  ctx.translate(x, 0);
  ctx.save();
  fade(ctx, ctx.globalAlpha * amount);
  teamDoors(ctx, '#ffdf9a');
  ctx.restore();
  shine(ctx, 0, -5, 17, WARM, 0.55 * amount);
  spill(ctx, 0, 0, 5, 6, amount);
  ctx.restore();
}

/** By the door of a building that is somebody's: the plant from its waiting room. `awake` 0..1. */
export function drawTeamPlant(ctx: Ctx, awake: number): void {
  if (awake <= 0) return;
  const x = TEAM_HOUSE.x + 8.6;
  ctx.save();
  fade(ctx, ctx.globalAlpha * awake);
  for (let i = 0; i < 5; i++) {
    ctx.save();
    ctx.translate(x, -2.2);
    ctx.rotate(-Math.PI / 2 + (i - 2) * 0.45);
    disc(ctx, 2.4, 0, 2.3, 0.75, ['#3f8a68', '#2f6f58', '#4b9c74'][i % 3]!);
    ctx.restore();
  }
  box(ctx, x - 1.5, -2.5, 3, 2.7, 0.5, '#4a6a9a');
  box(ctx, x - 1.8, -2.8, 3.6, 0.9, 0.3, '#5f83b8');
  ctx.restore();
}

// --- The clock tower ---------------------------------------------------------------------------

export function drawClockTower(ctx: Ctx): void {
  const { x, half, wall, face } = CLOCK_TOWER;
  wallOf(ctx, x, half, wall, '#5d5f8c', '#363a63');
  // Corner stones
  for (let i = 0; i < 8; i++) for (const d of [-1, 1]) if (i !== 5 && i !== 6) box(ctx, x + d * (half - 0.9) - 0.9, -4.6 - i * 5, 1.8, 2, 0.2, i % 2 ? '#6d70a0' : '#565987');
  box(ctx, x - half - 0.8, face + 7, half * 2 + 1.6, 1.2, 0.3, '#767aad');
  box(ctx, x - half - 1.2, -wall - 0.9, half * 2 + 2.4, 1.9, 0.4, '#767aad');
  ctx.fillStyle = '#8a4350';
  ctx.beginPath();
  ctx.moveTo(x - half - 0.4, -wall - 0.7);
  ctx.quadraticCurveTo(x - 2, -wall - 5, x, -wall - 12);
  ctx.quadraticCurveTo(x + 2, -wall - 5, x + half + 0.4, -wall - 0.7);
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 220, 220, 0.16)';
  ctx.beginPath();
  ctx.moveTo(x - half + 0.6, -wall - 1);
  ctx.quadraticCurveTo(x - 1.8, -wall - 5, x - 0.2, -wall - 11);
  ctx.quadraticCurveTo(x - 0.8, -wall - 5, x - 2.4, -wall - 1);
  ctx.fill();
  box(ctx, x - 0.25, -wall - 15.6, 0.5, 4.4, 0.2, '#c9b070');
  disc(ctx, x, face, 4.9, 4.9, '#2a2c50');
  box(ctx, x - 2, -7.2, 4, 7.2, 1.8, '#20233f');
  box(ctx, x - 1.1, -15, 2.2, 4.4, 1, '#22264a');
  drawBell(ctx, 0);
}

/** In its opening under the clock. `swing`: how far it is out of the plumb line, in radians. */
export function drawBell(ctx: Ctx, swing: number): void {
  const { x } = CLOCK_TOWER;
  const y = -26.6;
  box(ctx, x - 2.1, y - 0.6, 4.2, 6, 2, '#191c38');
  ctx.save();
  ctx.translate(x, y + 0.4);
  ctx.rotate(swing);
  disc(ctx, 0, 3.5, 0.45, 0.45, '#8a6a34');
  ctx.fillStyle = '#d9a941';
  ctx.beginPath();
  ctx.moveTo(-0.5, 0);
  ctx.quadraticCurveTo(-1, 2, -1.6, 3.2);
  ctx.lineTo(1.6, 3.2);
  ctx.quadraticCurveTo(1, 2, 0.5, 0);
  ctx.fill();
  box(ctx, -1.7, 2.9, 3.4, 0.5, 0.2, '#f3cf74');
  ctx.restore();
}

/** The face with the time it really is. `around`: how far the long hand is on a round of its own, 0..1. */
export function drawClock(ctx: Ctx, now: Date, awake: number, around = 0): void {
  const { x, face } = CLOCK_TOWER;
  if (awake > 0) {
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    glow(ctx, x, face, 13, WARM, 0.42 * awake);
    ctx.restore();
  }
  disc(ctx, x, face, 4.2, 4.2, awake > 0.5 ? '#ffefc4' : '#7f86ac');
  ctx.strokeStyle = '#4a3a4a';
  ctx.lineCap = 'round';
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    disc(ctx, x + Math.sin(a) * 3.4, face - Math.cos(a) * 3.4, i % 3 ? 0.18 : 0.36, i % 3 ? 0.18 : 0.36, '#4a3a4a');
  }
  const minutes = now.getMinutes() + now.getSeconds() / 60;
  for (const [turn, long, wide] of [[((now.getHours() % 12) + minutes / 60) / 12, 2, 0.8], [minutes / 60 + around, 3.1, 0.5]] as const) {
    ctx.lineWidth = wide;
    ctx.beginPath();
    ctx.moveTo(x, face);
    ctx.lineTo(x + Math.sin(turn * Math.PI * 2) * long, face - Math.cos(turn * Math.PI * 2) * long);
    ctx.stroke();
  }
}

/** The pole on the tower while the team's flag flies there: higher than that of the pennant, for the flag is larger. */
const POLE = 27;
/** The flag of the team, with the face of whoever has it. `low`: at half mast. `lit` 0..1. */
export function drawTowerFlag(ctx: Ctx, dress: Dress, low: boolean, time: number, calm: boolean, lit: number): void {
  if (lit <= 0) return;
  const { x, wall } = CLOCK_TOWER;
  const top = -wall - POLE;
  ctx.save();
  fade(ctx, lit);
  box(ctx, x - 0.4, top, 0.8, 16, 0.2, '#c9b070');
  disc(ctx, x, top, 0.9, 0.9, '#ffe3a0');
  ctx.translate(x + 0.4, top + (low ? 6.4 : 0.8));
  drawFlag(ctx, dress, { long: 13.5, high: 8.6, time, calm, slack: low ? 0.7 : 0 });
  ctx.restore();
}

/** A plain pennant on the tower's pole, where no team has a flag. It says nothing. `lit` 0..1. */
export function drawPennant(ctx: Ctx, time: number, calm: boolean, lit: number): void {
  if (lit <= 0) return;
  const { x, wall } = CLOCK_TOWER;
  const top = -wall - 24;
  const [long, high] = [8.5, 3.6];
  ctx.save();
  fade(ctx, lit);
  box(ctx, x - 0.3, top, 0.6, 13, 0.2, '#c9b070');
  disc(ctx, x, top, 0.7, 0.7, '#ffe3a0');
  const wave = (k: number): number => Math.sin(calm ? k * 3 : time * 2.4 - k * 3.2) * 0.6 * k;
  const steps = [0, 0.25, 0.5, 0.75, 1];
  ctx.fillStyle = '#b98493';
  ctx.beginPath();
  for (const k of steps) ctx.lineTo(x + 0.3 + k * long, top + 0.8 + (k * high) / 2 + wave(k));
  for (const k of [...steps].reverse()) ctx.lineTo(x + 0.3 + k * long, top + 0.8 + high - (k * high) / 2 + wave(k));
  ctx.fill();
  ctx.restore();
}

// --- The lot ------------------------------------------------------------------------------------

/** Nothing yet, behind a fence. The origin is the middle of its foot. */
export function drawLot(ctx: Ctx): void {
  const { half } = LOT;
  disc(ctx, 0, -0.2, half + 1, 1.7, '#2f3155');
  // Somebody has begun: a heap of sand, planks, a shovel
  ctx.fillStyle = '#6d6260';
  ctx.beginPath();
  ctx.moveTo(-6, -0.6);
  ctx.quadraticCurveTo(-3, -6.4, 0.6, -0.6);
  ctx.fill();
  for (let i = 0; i < 3; i++) box(ctx, 1.4 + i * 0.5, -1.6 - i * 0.9, 5.4, 0.7, 0.2, i % 2 ? '#8a6a55' : '#a07c60');
  ctx.strokeStyle = '#a07c60';
  ctx.lineWidth = 0.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-2.7, -3.4);
  ctx.lineTo(-0.7, -8.6);
  ctx.stroke();
  for (let i = 0; i <= 8; i++) box(ctx, -half + (i * half) / 4 - 0.45, -4.2 + noise(i, 260) * 0.5, 0.95, 5, 0.25, '#7d6a78');
  for (const y of [-3.2, -1]) box(ctx, -half - 0.4, y, half * 2 + 0.8, 0.7, 0.2, '#94808c');
}

// --- At the water ----------------------------------------------------------------------------------

/** `quay`: how high the wall is, in units; the jetty lies just above the water. */
export const jettyOf = (quay: number) => ({ from: QUAY_END - 3, to: QUAY_END + 14, deck: quay - 1.7, lamp: { x: QUAY_END + 12.4, y: quay - 9.5 } }) as const;

/** The left edges of its posts, and how wide they are and how far they reach down into the water, from the deck. */
export const POSTS = { at: [0, 1, 2].map((i) => QUAY_END + 1.55 + i * 4.6), w: 0.95, tall: 5.2 } as const;

export function drawJetty(ctx: Ctx, quay: number): void {
  const { from, to, deck, lamp } = jettyOf(quay);
  for (const at of POSTS.at) {
    box(ctx, at, deck, POSTS.w, POSTS.tall, 0.2, '#2c2233');
    box(ctx, at, deck + 4.9, POSTS.w, 2.2, 0.2, 'rgba(30, 24, 44, 0.45)');
  }
  box(ctx, from, deck + 0.6, to - from, 1.1, 0.2, '#3a2a38');
  box(ctx, from, deck - 0.4, to - from, 1.3, 0.3, '#7a5a4c');
  ctx.fillStyle = 'rgba(40, 26, 34, 0.55)';
  for (let at = from + 1.6; at < to - 0.5; at += 1.7) ctx.fillRect(at, deck - 0.4, 0.22, 1.3);
  box(ctx, lamp.x - 0.35, lamp.y, 0.7, deck - lamp.y, 0.2, '#3a2a38');
  box(ctx, lamp.x - 0.3, lamp.y - 0.3, 2.2, 0.5, 0.2, '#3a2a38');
  box(ctx, lamp.x + 0.75, lamp.y + 0.1, 1.9, 2.5, 0.5, '#2c2233');
  box(ctx, lamp.x + 1.05, lamp.y + 0.5, 1.3, 1.7, 0.35, '#ffe2a0');
}

/** Where the middle of the boat floats that is tied to the jetty. */
export const rowboatAt = (quay: number): Point => ({ x: QUAY_END + 5.4, y: quay + 4.4 });

/** `rock`: how far it leans, in radians. `drift`: how far the rope lets it go, in units. `inside` is painted behind its near side. */
export function drawRowboat(
  ctx: Ctx, quay: number, time: number, calm: boolean, { rock, drift, inside }: { readonly rock: number; readonly drift: number; readonly inside: ((ctx: Ctx) => void) | null } = { rock: 0, drift: 0, inside: null },
): void {
  const at = rowboatAt(quay);
  const [x, y] = [at.x + drift, at.y];
  const { deck } = jettyOf(quay);
  const sway = calm ? 0 : Math.sin(time * 1.1);
  ctx.strokeStyle = '#8d7a6a';
  ctx.lineWidth = 0.28;
  ctx.beginPath();
  ctx.moveTo(QUAY_END + 13.4, deck + 0.8);
  ctx.quadraticCurveTo(QUAY_END + 14.4, y - 1.4 + sway * 0.4, x + 5.8, y - 1.7);
  ctx.stroke();
  ctx.save();
  ctx.translate(x, y + sway * 0.16);
  ctx.rotate(sway * 0.03 + rock);
  disc(ctx, 0.2, 0.9, 6, 0.9, 'rgba(6, 11, 28, 0.5)');
  disc(ctx, 0, -1.6, 5.7, 0.95, '#3b2733');
  box(ctx, -2.6, -2, 1.2, 0.8, 0.2, '#a9795a');
  box(ctx, 1.4, -2, 1.2, 0.8, 0.2, '#a9795a');
  inside?.(ctx);
  ctx.fillStyle = '#a34b41';
  ctx.beginPath();
  ctx.moveTo(-6, -2);
  ctx.quadraticCurveTo(0, -0.1, 6, -2.2);
  ctx.quadraticCurveTo(5.2, 0.7, 3.4, 0.9);
  ctx.lineTo(-3.8, 0.9);
  ctx.quadraticCurveTo(-5.4, 0.5, -6, -2);
  ctx.fill();
  ctx.lineCap = 'round';
  for (const [color, wide, x0, y0, x1, y1, bend] of [['#e8d5b8', 0.5, -6, -2, 6, -2.2, 2], ['#caa27c', 0.42, -3.4, -2.7, 2.6, 0.2, 0]] as const) {
    ctx.strokeStyle = color;
    ctx.lineWidth = wide;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.quadraticCurveTo((x0 + x1) / 2, (y0 + y1) / 2 + bend, x1, y1);
    ctx.stroke();
  }
  ctx.restore();
}

/** A letter somebody has thrown into the sea, in pixels: `s` is about half as long as it is. */
export function drawBottle(ctx: Ctx, x: number, y: number, s: number, time: number, calm: boolean): void {
  const bob = calm ? 0 : Math.sin(time * 1.7);
  ctx.save();
  ctx.translate(x, y + bob * s * 0.12);
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  glow(ctx, 0, 0, s * 3, WARM, 0.4);
  ctx.restore();
  ctx.scale(s / 10, s / 10);
  ctx.rotate(-0.42 + bob * 0.07);
  box(ctx, -9, -4, 13.5, 8, 3.2, '#6fc0a4');
  box(ctx, 3.4, -1.9, 6, 3.8, 0.8, '#6fc0a4');
  box(ctx, 8.6, -1.6, 2.8, 3.2, 0.7, '#b98358');
  box(ctx, -7, -2.3, 8.6, 4.6, 0.8, '#fff1cf');
  for (const at of [-5, -2.6, -0.2]) box(ctx, at, -1.2, 1.3, 0.7, 0.2, '#a5855c');
  box(ctx, -7.2, -3.3, 9.6, 1.1, 0.5, 'rgba(255, 255, 255, 0.55)');
  ctx.restore();
  // The water it lies in
  ctx.strokeStyle = 'rgba(170, 205, 236, 0.8)';
  ctx.lineWidth = 1.4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x - s * 1.2, y + s * 0.62);
  ctx.quadraticCurveTo(x, y + s * (0.4 + bob * 0.1), x + s * 1.2, y + s * 0.62);
  ctx.stroke();
}

/** A streak of light on the water below something that shines, in units; `top` is where the water begins. */
export function drawStreak(ctx: Ctx, x: number, top: number, wide: number, rows: number, color: Rgb, strength: number, time: number): void {
  for (let i = 0; i < rows; i++) {
    const w = wide * (0.75 + 0.3 * Math.sin(time * 1.2 + i * 1.9)) * (1 - i / (rows * 1.6));
    box(ctx, x - w / 2 + Math.sin(time * 0.9 + i * 1.3) * 0.7, top + i * 1.75, w, 0.75, 0.37, rgba(color, clamp01(strength * (1 - i / rows))));
  }
}

// --- At the foot of the lighthouse, in its units ---------------------------------------------------

/** The way into the lighthouse, in its units. */
export function drawIslandDoor(ctx: Ctx): void {
  box(ctx, -1.9, -7.1, 3.8, 5.7, 1.7, '#2a1c1c');
  box(ctx, -1.5, -6.7, 3, 5.3, 1.4, '#6d4430');
  disc(ctx, 0.9, -3.8, 0.26, 0.26, '#d9b05a');
}
