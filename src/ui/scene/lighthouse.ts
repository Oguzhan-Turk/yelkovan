import type { ConditionKind, Point, Station } from '../../engine';
import { LIGHTHOUSE } from '../../settings/lighthouse';
import { STATION_ICONS } from '../icons';
import { alarmBeat, widePlate, type Keepsakes, type SceneArt, type Stage } from './art';
import { byTheStove } from './break-art';
import { sittingCat, type Coat, type Perch } from './cat';
import type { FeelArt, Light, Part } from './feel';
import { drawKeeper } from './keeper';
import { Backcloth, box, clamp01, disc, drawIcon, fade, glow, halo, hexToRgb, label, mix, noise, ramp, rgba, shade, type Ctx, type Rgb } from './paint';
import { gull, withHeadroom, type Dress } from './wardrobe';

const { stations: STATIONS } = LIGHTHOUSE.room;
const RED: Rgb = [255, 84, 76];
const LAMP: Rgb = [255, 214, 130];
/** Where the light sits, and where the sea meets the sky. */
export const LENS: Point = { x: 29.5, y: 8.9 };
const HORIZON = 8;
/** Seconds the beam takes for one turn. */
const TURN = 6;
const TAU = Math.PI * 2;

/** The colours of a night, from midnight to sunrise. */
const SKY_TOP: readonly Rgb[] = [[7, 10, 24], [9, 13, 32], [22, 28, 56], [74, 84, 128], [126, 132, 178]];
const SKY_LOW: readonly Rgb[] = [[34, 50, 94], [40, 56, 102], [58, 62, 96], [206, 128, 132], [255, 194, 150]];
const SEA_FAR: readonly Rgb[] = [[24, 48, 82], [28, 54, 90], [44, 66, 88], [148, 122, 138], [226, 164, 156]];
const SEA_NEAR: readonly Rgb[] = [[12, 34, 62], [15, 40, 70], [32, 58, 80], [66, 84, 108], [122, 122, 146]];
const CREST: readonly Rgb[] = [[128, 178, 214], [134, 184, 218], [128, 156, 178], [226, 184, 184], [255, 226, 210]];

const has = (stage: Pick<Stage, 'conditions'>, kind: ConditionKind): boolean => stage.conditions.includes(kind);
/** Nothing much changes before three; then the morning comes slowly, and all at once. */
export const dawnOf = (progress: number): number => clamp01((progress - 0.42) / 0.58) ** 1.5;

// --- The island ----------------------------------------------------------------

const SHORE: readonly (readonly [number, number])[] = [
  [16, 26], [24, 21], [40, 20], [51, 23], [60, 18.5], [78, 19], [86, 26], [94, 30], [97.5, 41], [96, 53], [88, 58], [83, 63],
  [82.5, 76], [85, 85], [79, 92], [67, 98.5], [50, 100.5], [33, 98.5], [20, 95], [12, 91], [3, 85], [0.8, 74], [5, 63], [9.5, 58],
  [4, 52], [1, 43], [4, 33], [10, 28.5],
];

/** A smooth closed line through the middle of every edge. */
function trace(ctx: Ctx, points: readonly (readonly [number, number])[], grow = 0, dy = 0): void {
  const at = (i: number): readonly [number, number] => {
    const [x, y] = points[(i + points.length) % points.length]!;
    const dx = x - 50;
    const ddy = y - 60;
    const length = Math.hypot(dx, ddy) || 1;
    return [x + (dx / length) * grow, y + (ddy / length) * grow + dy];
  };
  ctx.beginPath();
  points.forEach((_, i) => {
    const [x, y] = at(i);
    const [nx, ny] = at(i + 1);
    if (i === 0) {
      const [px, py] = at(-1);
      ctx.moveTo((px + x) / 2, (py + y) / 2);
    }
    ctx.quadraticCurveTo(x, y, (x + nx) / 2, (y + ny) / 2);
  });
  ctx.closePath();
}

export function rock(ctx: Ctx, x: number, y: number, r: number, seed: number): void {
  const corners = 7;
  const at = (i: number, k: number): [number, number] => {
    const a = (i / corners) * TAU + noise(seed, 1);
    const d = r * k * (0.78 + noise(seed, i + 2) * 0.36);
    return [x + Math.cos(a) * d, y + Math.sin(a) * d * 0.72];
  };
  const tone = noise(seed, 9);
  for (const [k, dy, color] of [[1, 0.35 * r, '#232b38'], [1, 0, tone > 0.5 ? '#56616f' : '#4c5665'], [0.62, -0.22 * r, tone > 0.5 ? '#77838f' : '#697583']] as const) {
    ctx.fillStyle = color;
    ctx.beginPath();
    for (let i = 0; i < corners; i++) {
      const [px, py] = at(i, k);
      ctx.lineTo(px - (k < 1 ? r * 0.12 : 0), py + dy);
    }
    ctx.closePath();
    ctx.fill();
  }
}

function moss(ctx: Ctx, x: number, y: number, r: number, seed: number): void {
  for (let i = 0; i < 9; i++) {
    const a = noise(seed, i) * TAU;
    const d = noise(seed, i + 20) * r;
    const s = r * (0.22 + noise(seed, i + 40) * 0.3);
    disc(ctx, x + Math.cos(a) * d, y + Math.sin(a) * d * 0.6, s, s * 0.58, i % 3 ? 'rgba(84, 138, 88, 0.62)' : 'rgba(134, 176, 96, 0.55)');
  }
  // Blades of grass, and now and then a flower
  ctx.strokeStyle = '#86a86c';
  ctx.lineWidth = 0.22;
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const px = x + (noise(seed, i + 60) - 0.5) * r * 1.6;
    const py = y + (noise(seed, i + 70) - 0.5) * r;
    for (const lean of [-0.4, 0, 0.4]) {
      ctx.moveTo(px, py);
      ctx.lineTo(px + lean, py - 0.9);
    }
  }
  ctx.stroke();
  if (noise(seed, 80) > 0.45) disc(ctx, x + r * 0.3, y - r * 0.2, 0.3, 0.3, '#ffe9b0');
}

function drawStatic(ctx: Ctx, conditions: readonly ConditionKind[], keepsakes: Keepsakes): void {
  // The rock the island stands on
  trace(ctx, SHORE, 0.4, 2.6);
  ctx.fillStyle = '#161d2a';
  ctx.fill();
  trace(ctx, SHORE, 0.2, 1.3);
  ctx.fillStyle = '#2c3543';
  ctx.fill();
  trace(ctx, SHORE);
  const ground = ctx.createRadialGradient(50, 55, 6, 50, 58, 58);
  ground.addColorStop(0, '#a7a99f');
  ground.addColorStop(0.5, '#8a9492');
  ground.addColorStop(1, '#566877');
  ctx.fillStyle = ground;
  ctx.fill();

  ctx.save();
  ctx.clip();
  // Flat stones, laid by somebody with a lot of time
  for (let row = 0; row < 17; row++) {
    for (let col = 0; col < 15; col++) {
      const x = col * 7.2 + (row % 2) * 3.6 - 3 + (noise(row, col) - 0.5) * 1.6;
      const y = 19 + row * 5 + (noise(col, row + 5) - 0.5) * 1.2;
      const light = noise(row * 3, col + 9);
      box(ctx, x, y, 5.6 + noise(col, row) * 1.3, 3.9 + noise(row, col + 3) * 0.7, 1.5, light > 0.5 ? `rgba(255, 255, 255, ${0.02 + light * 0.05})` : `rgba(12, 18, 32, ${0.05 + light * 0.12})`);
    }
  }
  // Paths worn by thirty-one years of steps
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const [width, color] of [[8.5, 'rgba(206, 202, 186, 0.1)'], [5.5, 'rgba(214, 208, 188, 0.13)']] as const) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    for (const { front } of STATIONS) {
      ctx.beginPath();
      ctx.moveTo(50, 84);
      ctx.quadraticCurveTo(50, 62, front.x, front.y + 1);
      ctx.stroke();
    }
  }
  for (const [x, y, r] of [
    [13, 57, 5], [44, 27, 5], [54, 30, 4], [85, 57, 4], [25, 91, 6], [74, 89, 5.5], [32, 45, 3.4], [69, 66, 3.6], [36, 73, 3], [63, 44, 2.6],
    [20, 31, 3.4], [81, 30, 4], [6, 60, 3.4], [58, 77, 2.6], [43, 38, 2.4], [26, 60, 3], [73, 57, 2.8],
  ] as const) moss(ctx, x, y, r, x * 3 + y);
  // Damp edge
  trace(ctx, SHORE);
  ctx.strokeStyle = 'rgba(16, 24, 38, 0.5)';
  ctx.lineWidth = 3.4;
  ctx.stroke();
  ctx.restore();

  compass(ctx);
  SHORE.forEach(([x, y], i) => {
    if (x > 78 && y > 60 && y < 86) return; // the pier
    if (y > 98) return;
    rock(ctx, x + (noise(i, 1) - 0.5) * 3, y + 0.8 + noise(i, 2), 2 + noise(i, 3) * 2.1, i + 1);
    if (noise(i, 4) > 0.35) rock(ctx, x + (noise(i, 5) - 0.5) * 7, y + 2 + noise(i, 6) * 1.5, 1 + noise(i, 7) * 1.1, i + 50);
  });

  pier(ctx);
  tower(ctx);
  hornHouse(ctx);
  engineShed(ctx);
  well(ctx);
  radioPost(ctx);
  hut(ctx);
  for (const station of STATIONS) sign(ctx, station, keepsakes.smallScreen);
  if (conditions.includes('mix-rollback')) repairs(ctx);
  if (conditions.includes('mix-ignore')) for (const [x, y, s] of [[41, 86.3, 1], [58.5, 85.6, 1.1], [63, 18.4, 0.9], [96, 63.6, 1], [16, 33.6, 0.9], [84, 40.8, 0.9]] as const) gull(ctx, x, y, s, x < 50 ? 1 : -1);
}

/** A compass laid into the ground, worn down where people cross it. */
function compass(ctx: Ctx): void {
  ctx.save();
  ctx.translate(50, 58);
  ctx.scale(1, 0.66);
  disc(ctx, 0, 0, 14, 14, 'rgba(38, 48, 66, 0.4)');
  ctx.strokeStyle = 'rgba(224, 214, 184, 0.32)';
  ctx.lineWidth = 0.6;
  for (const r of [13.2, 11.6, 4]) {
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TAU);
    ctx.stroke();
  }
  for (let i = 0; i < 8; i++) {
    ctx.save();
    ctx.rotate((i * TAU) / 8);
    const long = i % 2 ? 7.4 : 11.2;
    for (const [dir, color] of [[-1, 'rgba(236, 226, 196, 0.36)'], [1, 'rgba(150, 160, 178, 0.26)']] as const) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(0, -long);
      ctx.lineTo(dir * 1.8, -2.6);
      ctx.lineTo(0, 0);
      ctx.fill();
    }
    ctx.restore();
  }
  ctx.restore();
}

function shadow(ctx: Ctx, x: number, y: number, rx: number, ry = 1.7): void {
  disc(ctx, x, y, rx, ry, 'rgba(6, 10, 22, 0.42)');
}

function sign(ctx: Ctx, station: Station, smallScreen = false): void {
  const { id, name, box: b, color } = station;
  const text = name.toLocaleUpperCase('tr');
  const wide = smallScreen ? widePlate(station, text) : null;
  const y = wide?.y ?? b.y + b.h - 3.9;
  const x = wide?.x ?? b.x - 0.2;
  const w = wide?.w ?? b.w + 0.4;
  const tall = wide?.h ?? 4.2;
  box(ctx, x + 0.3, y + 0.7, w, tall, 0.7, 'rgba(6, 10, 22, 0.5)');
  box(ctx, x, y, w, tall, 0.7, '#4a3426');
  box(ctx, x + 0.3, y + 0.3, w - 0.6, tall - 0.6, 0.5, '#6d4d37');
  ctx.fillStyle = 'rgba(30, 18, 10, 0.35)';
  for (const dy of [1.3, 2.5]) ctx.fillRect(x + 0.4, y + dy, w - 0.8, 0.16);
  for (const dx of [0.8, w - 0.8]) disc(ctx, x + dx, y + 0.8, 0.22, 0.22, '#2b1c12');
  drawIcon(ctx, STATION_ICONS[id] ?? [], x + (wide ? 2.4 : 2.7), y + tall / 2, wide ? 3.3 : 3.1, shade(color, 0.25), 2.6);
  const size = wide?.size ?? Math.min(2.5, (w - 6.2) / (text.length * 0.61));
  label(ctx, text, x + (wide ? 4.4 : 4.6) + (w - (wide ? 5.2 : 5.4)) / 2, y + tall / 2 + 0.1, size, '#fff3d9', { weight: 800 });
}

export function tower(ctx: Ctx): void {
  const x = LENS.x;
  shadow(ctx, x + 1, 30.3, 9, 2.4);
  // Steps up to the door
  box(ctx, x - 7, 28, 14, 3, 1, '#565f6d');
  box(ctx, x - 6, 27, 12, 2.4, 0.9, '#7d8692');
  const half = (y: number): number => mix(3.7, 5.9, (y - 12) / 16.5);
  const band = (from: number, to: number, fill: string): void => {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.moveTo(x - half(from), from);
    ctx.lineTo(x + half(from), from);
    ctx.lineTo(x + half(to), to);
    ctx.quadraticCurveTo(x, to + 1, x - half(to), to);
    ctx.fill();
  };
  band(12, 28.4, '#efe6d4');
  for (const y of [14.6, 21.4]) band(y, y + 3.6, '#c4473d');
  // Rounded by light from the left
  const round = ctx.createLinearGradient(x - 6, 0, x + 6, 0);
  round.addColorStop(0, 'rgba(255, 255, 255, 0.2)');
  round.addColorStop(0.35, 'rgba(255, 255, 255, 0)');
  round.addColorStop(1, 'rgba(18, 22, 48, 0.55)');
  ctx.fillStyle = round;
  ctx.beginPath();
  ctx.moveTo(x - 3.7, 12);
  ctx.lineTo(x + 3.7, 12);
  ctx.lineTo(x + 5.9, 28.4);
  ctx.quadraticCurveTo(x, 29.4, x - 5.9, 28.4);
  ctx.fill();
  for (const y of [18.4, 13.6]) {
    box(ctx, x - 0.75, y, 1.5, 2, 0.7, '#2a2433');
    box(ctx, x - 0.45, y + 0.35, 0.9, 1.4, 0.45, '#ffcf7d');
  }
  // Gallery
  box(ctx, x - 5.4, 11.3, 10.8, 1.4, 0.5, '#2f3648');
  ctx.strokeStyle = '#8b95ab';
  ctx.lineWidth = 0.3;
  ctx.beginPath();
  for (let i = 0; i <= 8; i++) {
    const px = x - 5 + i * 1.25;
    ctx.moveTo(px, 11.4);
    ctx.lineTo(px, 9.7);
  }
  ctx.moveTo(x - 5.1, 9.7);
  ctx.lineTo(x + 5.1, 9.7);
  ctx.stroke();
  // Lantern room and its cap
  box(ctx, x - 3.1, 6.4, 6.2, 5, 0.5, '#3a3140');
  box(ctx, x - 2.7, 6.7, 5.4, 4.5, 0.4, '#ffdf9a');
  ctx.fillStyle = '#c4473d';
  ctx.beginPath();
  ctx.moveTo(x - 3.9, 6.8);
  ctx.quadraticCurveTo(x - 3.2, 3.5, x, 2.7);
  ctx.quadraticCurveTo(x + 3.2, 3.5, x + 3.9, 6.8);
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
  ctx.beginPath();
  ctx.moveTo(x - 3, 6.2);
  ctx.quadraticCurveTo(x - 2.3, 4, x - 0.5, 3.4);
  ctx.quadraticCurveTo(x - 1.5, 4.6, x - 1.6, 6.2);
  ctx.fill();
  box(ctx, x - 0.25, 0.8, 0.5, 2.2, 0.2, '#8b95ab');
  disc(ctx, x, 2.6, 0.7, 0.6, '#e2655a');
}

function hornHouse(ctx: Ctx): void {
  shadow(ctx, 68.5, 30, 10.4, 2);
  // Air tank
  box(ctx, 72.8, 19.6, 4.6, 9.6, 2.2, '#3f7d86');
  box(ctx, 73.5, 20.2, 1, 8, 0.5, 'rgba(255, 255, 255, 0.3)');
  for (const y of [22, 26]) box(ctx, 72.6, y, 5, 0.7, 0.2, '#28555d');
  // House
  box(ctx, 59.6, 20.6, 13.6, 9, 0.6, '#cfd4d6');
  box(ctx, 59.6, 25.4, 13.6, 4.2, 0.6, '#aeb6bd');
  ctx.fillStyle = '#47506a';
  ctx.beginPath();
  ctx.moveTo(58.6, 21.4);
  ctx.lineTo(60.6, 18.2);
  ctx.lineTo(72.2, 18.2);
  ctx.lineTo(74.2, 21.4);
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
  ctx.fillRect(60.4, 18.7, 12, 0.5);
  horn(ctx);
}

/** Brass, as large as a door. */
function horn(ctx: Ctx): void {
  ctx.strokeStyle = '#8d6a2c';
  ctx.lineWidth = 2.6;
  ctx.lineCap = 'butt';
  ctx.beginPath();
  ctx.moveTo(62.4, 19);
  ctx.quadraticCurveTo(62.2, 14.8, 66, 15.4);
  ctx.stroke();
  ctx.strokeStyle = '#d9a94c';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = '#b98635';
  ctx.beginPath();
  ctx.moveTo(65, 14.4);
  ctx.lineTo(68.6, 11.6);
  ctx.lineTo(68.6, 21);
  ctx.lineTo(65, 17);
  ctx.fill();
  disc(ctx, 69.4, 16.3, 4.6, 5, '#f1c766');
  disc(ctx, 69.6, 16.4, 3.7, 4.1, '#7d5620');
  disc(ctx, 70, 16.7, 2.5, 2.9, '#2a1b10');
  ctx.strokeStyle = 'rgba(255, 248, 214, 0.8)';
  ctx.lineWidth = 0.45;
  ctx.beginPath();
  ctx.ellipse(69.4, 16.3, 4.1, 4.5, 0, Math.PI * 1.05, Math.PI * 1.55);
  ctx.stroke();
}

function engineShed(ctx: Ctx): void {
  shadow(ctx, 11.6, 52.6, 9.6, 2);
  box(ctx, 3.6, 39, 16, 13, 0.5, '#5b4131');
  box(ctx, 4.6, 41, 14, 10.6, 0.4, '#1d1a22');
  // Planks of the back wall
  ctx.fillStyle = 'rgba(255, 255, 255, 0.03)';
  for (let i = 0; i < 7; i++) ctx.fillRect(4.8 + i * 2, 41, 1, 10);
  // Corrugated roof
  ctx.fillStyle = '#93503c';
  ctx.beginPath();
  ctx.moveTo(2, 41.2);
  ctx.lineTo(4.2, 35.6);
  ctx.lineTo(19, 35.6);
  ctx.lineTo(21, 41.2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(40, 14, 10, 0.4)';
  ctx.lineWidth = 0.4;
  ctx.beginPath();
  for (let i = 0; i < 9; i++) {
    ctx.moveTo(5.2 + i * 1.65, 35.8);
    ctx.lineTo(3.4 + i * 2.05, 41);
  }
  ctx.stroke();
  ctx.fillStyle = 'rgba(255, 220, 190, 0.2)';
  ctx.fillRect(4.2, 35.6, 14.8, 0.6);
  // Exhaust
  box(ctx, 16.2, 30.8, 1.5, 6, 0.4, '#59606f');
  box(ctx, 15.7, 30.2, 2.5, 1, 0.4, '#7b8496');
  engine(ctx);
}

/** Green as they come. */
function engine(ctx: Ctx): void {
  box(ctx, 6, 47.6, 11.4, 1.8, 0.3, '#3a3f4c');
  box(ctx, 6.6, 43.4, 6.2, 4.6, 0.8, '#3f8a63');
  box(ctx, 7.1, 43.8, 5.2, 0.8, 0.4, '#6fbb8d');
  for (let i = 0; i < 4; i++) box(ctx, 7.2 + i * 1.3, 45.2, 0.7, 2.2, 0.2, '#28604a');
  box(ctx, 8.4, 42, 1.6, 1.6, 0.3, '#c9a24c');
}

function well(ctx: Ctx): void {
  shadow(ctx, 11.4, 80, 9.6, 2.1);
  // Round cistern of rough stone
  disc(ctx, 9.6, 75.4, 6.8, 3.5, '#4a5464');
  box(ctx, 2.8, 69.6, 13.6, 6, 0.2, '#6f7a88');
  disc(ctx, 9.6, 75.4, 6.8, 3.3, '#6f7a88');
  for (let row = 0; row < 3; row++) {
    for (let i = 0; i < 5; i++) box(ctx, 3.4 + i * 2.6 + (row % 2) * 1.2, 71 + row * 2.1, 2.2, 1.6, 0.6, noise(i, row + 30) > 0.5 ? '#838e9b' : '#5e6977');
  }
  disc(ctx, 9.6, 69.6, 6.8, 3.2, '#8f99a5');
  disc(ctx, 9.6, 69.6, 5.4, 2.4, '#14202f');
  disc(ctx, 9.4, 70.1, 4.6, 1.7, '#1f3d55');
  // Cast-iron pump
  box(ctx, 14.2, 66, 2.6, 11.4, 0.6, '#b0503f');
  box(ctx, 13.7, 76.4, 3.6, 1.4, 0.4, '#823628');
  box(ctx, 13.7, 65, 3.6, 1.8, 0.8, '#d46a55');
  box(ctx, 14.6, 67, 0.6, 9, 0.3, 'rgba(255, 220, 200, 0.4)');
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#d46a55';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(16.4, 70.4);
  ctx.quadraticCurveTo(19.6, 70, 19.4, 73);
  ctx.stroke();
  // Bucket
  ctx.fillStyle = '#8b6848';
  ctx.beginPath();
  ctx.moveTo(17.2, 75.6);
  ctx.lineTo(21.2, 75.6);
  ctx.lineTo(20.6, 79);
  ctx.lineTo(17.8, 79);
  ctx.fill();
  box(ctx, 17.2, 76.5, 4, 0.5, 0.2, '#4a3426');
  disc(ctx, 19.2, 75.6, 2, 0.7, '#3d6f8f');
}

function radioPost(ctx: Ctx): void {
  shadow(ctx, 88, 52.4, 10, 2);
  // Lattice mast with its wires
  ctx.strokeStyle = '#7f8aa2';
  ctx.lineWidth = 0.35;
  ctx.beginPath();
  ctx.moveTo(93.6, 23.6);
  ctx.lineTo(98.6, 44);
  ctx.moveTo(93.6, 23.6);
  ctx.lineTo(84, 38);
  ctx.stroke();
  ctx.strokeStyle = '#a3aec4';
  ctx.lineWidth = 0.6;
  ctx.beginPath();
  ctx.moveTo(91.6, 51);
  ctx.lineTo(93.3, 23.6);
  ctx.moveTo(95.6, 51);
  ctx.lineTo(93.9, 23.6);
  for (let i = 0; i < 9; i++) {
    const y = 49 - i * 2.8;
    const half = mix(1.9, 0.5, i / 9);
    ctx.moveTo(93.6 - half, y);
    ctx.lineTo(93.6 + half * 0.85, y - 2.8);
  }
  ctx.stroke();
  // Shelter: posts, bench, set, canvas roof
  box(ctx, 80.8, 40, 1, 12, 0.2, '#5b4131');
  box(ctx, 90.4, 40, 1, 12, 0.2, '#5b4131');
  radioSet(ctx);
  ctx.fillStyle = '#4f6fa0';
  ctx.beginPath();
  ctx.moveTo(79.4, 41.6);
  ctx.quadraticCurveTo(86, 36.4, 92.8, 41.6);
  ctx.quadraticCurveTo(86, 40, 79.4, 41.6);
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.18)';
  ctx.beginPath();
  ctx.moveTo(80.6, 40.9);
  ctx.quadraticCurveTo(86, 37, 91, 40.6);
  ctx.quadraticCurveTo(86, 38.2, 80.6, 40.9);
  ctx.fill();
}

/** On its bench, with the microphone. */
function radioSet(ctx: Ctx): void {
  box(ctx, 80.4, 47.6, 11.4, 1.6, 0.4, '#8b6848');
  box(ctx, 80.4, 49, 11.4, 1, 0.2, '#5b4131');
  box(ctx, 81.8, 42.6, 6.4, 5.2, 0.6, '#465a52');
  box(ctx, 82.3, 43.1, 5.4, 4.2, 0.4, '#2a3833');
  for (let i = 0; i < 3; i++) box(ctx, 82.7, 45 + i * 0.7, 2.2, 0.35, 0.15, '#6d857a');
  for (const x of [85.9, 87.1]) disc(ctx, x, 46.4, 0.5, 0.5, '#d8c38a');
  // Microphone on its cord
  box(ctx, 89, 45.2, 0.9, 1.7, 0.4, '#1c2233');
  box(ctx, 89.2, 46.7, 0.4, 1.2, 0.1, '#4a5779');
}

function pier(ctx: Ctx): void {
  // Piles going down into the water
  for (const x of [85, 91, 97]) {
    box(ctx, x, 74.6, 1.4, 6.6, 0.4, '#2f2219');
    box(ctx, x, 80, 1.4, 1.2, 0.4, '#4a5a6a');
  }
  box(ctx, 79, 68.4, 23, 7.2, 0.4, '#5d4434');
  for (let i = 0; i < 12; i++) {
    const tone = noise(i, 90);
    box(ctx, 79.2 + i * 1.95, 67.6 + (tone - 0.5) * 0.3, 1.75, 6.9, 0.25, tone > 0.6 ? '#a57a58' : tone > 0.3 ? '#94694a' : '#83593e');
  }
  ctx.fillStyle = 'rgba(255, 236, 206, 0.2)';
  ctx.fillRect(79.2, 67.6, 22, 0.4);
  // Bollards, and a rope coiled by the book
  for (const x of [83.4, 95.6]) {
    box(ctx, x, 65.8, 1.9, 3.2, 0.7, '#3a3f4c');
    box(ctx, x - 0.4, 65.3, 2.7, 1.2, 0.5, '#5a6274');
  }
  ctx.strokeStyle = '#dcc494';
  ctx.lineWidth = 0.55;
  for (const r of [2.1, 1.4, 0.7]) {
    ctx.beginPath();
    ctx.ellipse(90, 71.6, r, r * 0.55, 0, 0, TAU);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(84.3, 66.8);
  ctx.quadraticCurveTo(87.4, 70.6, 88, 71.4);
  ctx.stroke();
  // Lantern post
  box(ctx, 80.6, 58.8, 0.9, 10, 0.2, '#3a3f4c');
  box(ctx, 80.6, 58.8, 3.4, 0.7, 0.2, '#3a3f4c');
}

function hut(ctx: Ctx): void {
  shadow(ctx, 50, 98.6, 16, 1.6);
  // Chimney first: the roof covers its foot
  box(ctx, 57.4, 80.6, 3.4, 6.4, 0.4, '#7d5a4c');
  box(ctx, 56.9, 80, 4.4, 1.3, 0.4, '#9c7361');
  box(ctx, 37.4, 90.4, 25.2, 8.4, 0.5, '#d8cfbd');
  for (let i = 0; i < 22; i++) box(ctx, 38 + noise(i, 100) * 22, 91 + noise(i, 101) * 6.6, 1.8 + noise(i, 102) * 1.4, 1, 0.4, noise(i, 103) > 0.5 ? '#c3b8a4' : '#e7e0d0');
  // Roof of old slate
  ctx.fillStyle = '#3f4a63';
  ctx.beginPath();
  ctx.moveTo(35.4, 91.4);
  ctx.lineTo(39.4, 85.2);
  ctx.lineTo(60.6, 85.2);
  ctx.lineTo(64.6, 91.4);
  ctx.fill();
  for (let row = 0; row < 3; row++) {
    for (let i = 0; i < 13; i++) {
      const y = 85.8 + row * 1.9;
      const inset = 3.4 - row * 1.25;
      box(ctx, 35.6 + inset + i * ((28.4 - inset * 2) / 13) + (row % 2) * 0.5, y, 1.7, 1.6, 0.5, noise(i, row + 110) > 0.5 ? '#4d5a77' : '#465270');
    }
  }
  disc(ctx, 43, 86.4, 2.6, 0.8, 'rgba(110, 146, 98, 0.7)');
  disc(ctx, 56, 89.4, 2.2, 0.7, 'rgba(110, 146, 98, 0.55)');
  // Two warm windows, and an open door with the stove behind it
  for (const x of [39.6, 56.8]) {
    box(ctx, x - 0.4, 92.4, 4.4, 4, 0.5, '#6d4d37');
    box(ctx, x, 92.8, 3.6, 3.2, 0.3, '#ffcf7d');
    box(ctx, x + 1.6, 92.8, 0.4, 3.2, 0, '#6d4d37');
    box(ctx, x, 94.2, 3.6, 0.35, 0, '#6d4d37');
    box(ctx, x - 0.6, 96.2, 4.8, 0.8, 0.3, '#8b6848');
  }
  box(ctx, 45.6, 91, 8.8, 8, 0.8, '#4a3426');
  box(ctx, 46.2, 91.6, 7.6, 7.4, 0.6, '#3a2230');
  // Stove with its pot of tea
  box(ctx, 48, 94.6, 4, 3.4, 0.5, '#1f222d');
  box(ctx, 48.8, 95.6, 2.4, 1.6, 0.3, '#ff8a3c');
  box(ctx, 49.3, 95.9, 1.4, 1, 0.3, '#ffd27a');
  box(ctx, 47.7, 94.1, 4.6, 0.7, 0.2, '#333848');
  box(ctx, 51, 91.6, 0.8, 2.6, 0.1, '#333848');
  disc(ctx, 49.4, 93.4, 1, 0.8, '#b9463c');
  box(ctx, 48.9, 92.3, 1, 0.5, 0.2, '#8d3229');
}

/** What a day of repairs leaves lying about. */
function repairs(ctx: Ctx): void {
  // Ladder against the tower
  ctx.strokeStyle = '#c9a06b';
  ctx.lineWidth = 0.6;
  ctx.beginPath();
  ctx.moveTo(36.4, 30.6);
  ctx.lineTo(33.4, 14);
  ctx.moveTo(38.4, 30.4);
  ctx.lineTo(35, 14);
  for (let i = 0; i < 8; i++) {
    const t = i / 8;
    ctx.moveTo(mix(36.4, 33.4, t), mix(30, 14.6, t));
    ctx.lineTo(mix(38.4, 35, t), mix(29.8, 14.6, t));
  }
  ctx.stroke();
  // Toolbox
  shadow(ctx, 61.4, 74.6, 3.8, 1);
  box(ctx, 58.4, 71, 6, 3.4, 0.5, '#c4473d');
  box(ctx, 58.4, 70.4, 6, 1.2, 0.4, '#e2655a');
  box(ctx, 60.2, 69.2, 2.4, 1.4, 0.6, '#8d3229');
  box(ctx, 60.6, 69.7, 1.6, 0.9, 0.4, '#3a4352');
  // New rope, still white
  ctx.strokeStyle = '#f7efd9';
  ctx.lineWidth = 0.7;
  for (const r of [2.4, 1.6, 0.8]) {
    ctx.beginPath();
    ctx.ellipse(39.4, 66.4, r, r * 0.55, 0, 0, TAU);
    ctx.stroke();
  }
  box(ctx, 66, 73, 1, 2, 0.3, '#8fa4b8');
  box(ctx, 65.4, 72.4, 2.2, 0.8, 0.3, '#dfe8f0');
}

// --- Sea and sky -------------------------------------------------------------------

/** The plain colours of sky and sea change slowly: this many steps from midnight to sunrise. */
const DAWN_STEPS = 80;
const OPEN_WATER = new Backcloth();

function drawOpenWater(ctx: Ctx, dawn: number, storm: boolean): void {
  const sky = ctx.createLinearGradient(0, 0, 0, HORIZON + 1);
  sky.addColorStop(0, rgba(ramp(SKY_TOP, dawn * (storm ? 0.7 : 1))));
  sky.addColorStop(1, rgba(ramp(SKY_LOW, dawn * (storm ? 0.7 : 1))));
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 100, HORIZON + 1);
  // Sunrise, right where Poyraz comes from
  if (dawn > 0.45) {
    const up = (dawn - 0.45) / 0.55;
    glow(ctx, 82, HORIZON + 1.5 - up * 3, 26, [255, 196, 140], 0.75 * up * (storm ? 0.4 : 1));
    if (!storm) disc(ctx, 82, HORIZON + 2.4 - up * 4, 2.4, 2.4, `rgba(255, 238, 204, ${up})`);
  }

  const sea = ctx.createLinearGradient(0, HORIZON, 0, 62);
  sea.addColorStop(0, rgba(ramp(SEA_FAR, dawn)));
  sea.addColorStop(1, rgba(ramp(SEA_NEAR, dawn)));
  ctx.fillStyle = sea;
  ctx.fillRect(0, HORIZON, 100, 100 - HORIZON);
  // The white line where the sea never leaves the rock
  foamLine(ctx, dawn, storm, 0.5, 2.4, 0.5);
}

export function foamLine(ctx: Ctx, dawn: number, storm: boolean, grow: number, width: number, alpha: number): void {
  trace(ctx, SHORE, grow * (storm ? 1.5 : 1), 2.2);
  ctx.lineJoin = 'round';
  ctx.strokeStyle = rgba(mixUp(ramp(CREST, dawn), 0.35), Math.min(1, alpha * (storm ? 1.3 : 1)));
  ctx.lineWidth = width;
  ctx.stroke();
}

function drawBeneath(ctx: Ctx, stage: Stage): void {
  const { progress, time, calm } = stage;
  const dawn = dawnOf(progress);
  const storm = has(stage, 'storm');
  const still = has(stage, 'sparse-costly');

  const step = Math.round(dawn * DAWN_STEPS);
  OPEN_WATER.paint(ctx, `${step} ${storm}`, (c) => drawOpenWater(c, step / DAWN_STEPS, storm));
  const stars = clamp01(1 - dawn * 1.8) * (storm || has(stage, 'dark') ? 0.12 : 1);
  if (stars > 0) {
    for (let i = 0; i < 46; i++) {
      const twinkle = 0.55 + 0.45 * Math.sin(time * (0.8 + noise(i)) + i);
      const r = 0.1 + noise(i, 3) * 0.14;
      disc(ctx, noise(i, 1) * 100, noise(i, 2) * 6.8, r, r, `rgba(235, 241, 255, ${stars * twinkle})`);
    }
  }
  if (storm) {
    // Low clouds hurrying
    for (let i = 0; i < 9; i++) {
      const x = ((i * 14 + time * (3 + noise(i, 8))) % 126) - 13;
      disc(ctx, x, 1.4 + noise(i, 9) * 3.4, 11, 2.1, `rgba(${46 + dawn * 60}, ${54 + dawn * 46}, ${76 + dawn * 44}, 0.55)`);
    }
  }
  const moon = moonOf(stage);
  if (moon) {
    glow(ctx, moon.x, moon.y, moon.r * 5, [214, 226, 255], 0.35 * moon.light);
    ctx.fillStyle = `rgba(246, 241, 218, ${moon.light})`;
    ctx.beginPath();
    if (still) ctx.arc(moon.x, moon.y, moon.r, 0, TAU);
    else {
      // A crescent as one shape, so it can fade without leaving a shadow
      ctx.arc(moon.x, moon.y, moon.r, 0.9, 0.9 + Math.PI * 1.35);
      ctx.quadraticCurveTo(moon.x - moon.r * 0.55, moon.y - moon.r * 0.1, moon.x + Math.cos(0.9) * moon.r, moon.y + Math.sin(0.9) * moon.r);
    }
    ctx.fill();
    if (still) {
      for (const [dx, dy, r] of [[-0.9, -0.5, 0.6], [0.8, 0.4, 0.75], [0.1, 1.2, 0.4]] as const) disc(ctx, moon.x + dx, moon.y + dy, r, r, `rgba(214, 206, 178, ${0.6 * moon.light})`);
    }
  }

  drawWaves(ctx, stage, dawn, storm ? 3.1 : still ? 0.35 : 1);
  if (moon) glitter(ctx, moon, time, still ? 1 : 0.35);
  if (dawn > 0.5) glitter(ctx, { x: 82, y: 6, r: 2.4, light: (dawn - 0.5) * 1.6 }, time, 0.8, [255, 224, 190]);

  // Foam breathing along the shore
  const swell = calm ? 0.5 : 0.5 + 0.5 * Math.sin(time * 1.3);
  foamLine(ctx, dawn, storm, 1.4 + swell * 0.7, 1.5, 0.3);
  ctx.setLineDash([7, 2.4, 3, 1.8]);
  ctx.lineDashOffset = -time * 1.2;
  foamLine(ctx, dawn, storm, 2.6 + swell * 1.6, 0.5, 0.22 + swell * 0.12);
  ctx.setLineDash([]);
}

const mixUp = ([r, g, b]: Rgb, t: number): Rgb => [mix(r, 255, t), mix(g, 255, t), mix(b, 255, t)];

export function moonOf(stage: Stage): { x: number; y: number; r: number; light: number } | null {
  if (has(stage, 'storm') || has(stage, 'dark')) return null;
  const light = clamp01(1 - dawnOf(stage.progress) * 1.3);
  if (light <= 0) return null;
  return has(stage, 'sparse-costly') ? { x: 61, y: 4.6, r: 3, light } : { x: 58, y: 3.2 + stage.progress * 2.4, r: 1.7, light: light * 0.9 };
}

/** Rows of short crests, larger and slower towards the viewer. */
function drawWaves(ctx: Ctx, { time, calm }: Stage, dawn: number, height: number): void {
  const crest = ramp(CREST, dawn);
  ctx.lineCap = 'round';
  let row = 0;
  for (let y = HORIZON + 0.9; y < 101; row++) {
    const depth = clamp01((y - HORIZON) / 50);
    const length = 1.6 + depth * 4.4;
    const spacing = length * 2.1 + 1;
    const lift = (0.14 + depth * 0.8) * height;
    const drift = calm ? 0 : time * (0.8 + depth * 1.6) * (row % 2 ? 1 : 0.7);
    const heave = calm ? 0 : Math.sin(time * 0.9 + row * 1.7) * 0.35 * depth * height;
    ctx.strokeStyle = rgba(crest, 0.26 + depth * 0.26 + (height > 1.5 ? 0.24 : 0));
    ctx.lineWidth = 0.18 + depth * 0.34;
    ctx.beginPath();
    for (let i = -1; i * spacing < 104; i++) {
      const wobble = noise(row, i + 200);
      const x = i * spacing + ((drift + wobble * spacing) % spacing);
      // The island hides the middle; no need to draw there
      if (y > 27 && x > 12 && x < 80) continue;
      const swell = calm ? 0.7 : 0.55 + 0.45 * Math.sin(time * 1.1 + wobble * 9);
      ctx.moveTo(x, y + heave);
      ctx.quadraticCurveTo(x + length / 2, y + heave - lift * 2 * swell, x + length, y + heave);
    }
    ctx.stroke();
    y += 1.1 + depth * 3.3;
  }
}

/** Broken light on the water under something bright. */
export function glitter(ctx: Ctx, { x, light }: { x: number; y: number; r: number; light: number }, time: number, amount: number, color: Rgb = [222, 232, 255]): void {
  for (let i = 0; i < 34; i++) {
    const t = i / 34;
    const y = HORIZON + 0.4 + t * 15;
    const spread = 1.2 + t * 6;
    const on = 0.5 + 0.5 * Math.sin(time * (2 + noise(i, 120) * 3) + i * 2.1);
    const px = x + (noise(i, 121) - 0.5) * spread * 2;
    box(ctx, px - 0.9 - t, y, 1.8 + t * 2.2, 0.24 + t * 0.2, 0.15, rgba(color, on * light * amount * 0.75));
  }
}

// --- What moves on the island ----------------------------------------------------------

function drawBackdrop(ctx: Ctx, stage: Stage): void {
  if (has(stage, 'mix-scale')) {
    // Everybody is out tonight
    for (let i = 0; i < 9; i++) boat(ctx, stage, 6 + i * 11.5 + Math.sin(stage.time * 0.12 + i * 2) * 3, HORIZON + 1.4 + noise(i, 130) * 5, 0.55 + noise(i, 131) * 0.3, i);
  }
  if (has(stage, 'storm') && !stage.calm) spray(ctx, stage.time);
  if (has(stage, 'mix-ignore') && !stage.calm) {
    for (let i = 0; i < 4; i++) {
      const t = (stage.time * (0.05 + i * 0.013) + i * 0.27) % 1;
      disc(ctx, -8 + t * 116, 46 + i * 11 + Math.sin(t * 9) * 5, 1.6, 0.6, 'rgba(6, 10, 22, 0.25)');
    }
  }
}

export function boat(ctx: Ctx, { time, calm }: Pick<Stage, 'time' | 'calm'>, x: number, y: number, s: number, seed: number, lamp = 1): void {
  const rock = calm ? 0 : Math.sin(time * 1.6 + seed * 2) * 0.12;
  ctx.save();
  ctx.translate(x, y + (calm ? 0 : Math.sin(time * 1.3 + seed) * 0.25));
  ctx.rotate(rock);
  ctx.scale(s, s);
  ctx.fillStyle = '#0c1220';
  ctx.beginPath();
  ctx.moveTo(-2.6, -0.8);
  ctx.lineTo(2.9, -0.8);
  ctx.quadraticCurveTo(2.2, 0.5, 1.4, 0.6);
  ctx.lineTo(-2, 0.6);
  ctx.fill();
  box(ctx, -1.2, -2, 1.7, 1.3, 0.2, '#161e30');
  box(ctx, 0.9, -3.2, 0.25, 2.6, 0, '#161e30');
  ctx.restore();
  if (lamp <= 0) return;
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  glow(ctx, x + 1 * s, y - 3.2 * s, 4.2 * s, LAMP, 0.75 * lamp);
  ctx.restore();
  disc(ctx, x + 1 * s, y - 3.2 * s, 0.42 * s, 0.42 * s, '#fff3cf');
  for (let i = 0; i < 3; i++) box(ctx, x + (0.3 + Math.sin(time * 4 + i * 2 + seed) * 0.5) * s, y + (1 + i * 0.7) * s, (1.4 - i * 0.3) * s, 0.22 * s, 0.1, rgba(LAMP, 0.5 - i * 0.13));
}

/** Seas breaking on the rocks. */
function spray(ctx: Ctx, time: number): void {
  for (const [i, [x, y]] of ([[4, 33], [1, 44], [2, 74], [5, 87], [97, 42], [95, 54], [84, 87], [21, 96], [78, 20], [50, 22]] as const).entries()) {
    const t = (time * 0.42 + noise(i, 140)) % 1;
    if (t > 0.6) continue;
    const k = t / 0.6;
    for (let d = 0; d < 9; d++) {
      const a = -Math.PI / 2 + (d - 4) * 0.27;
      const reach = k * (5 + noise(i, d + 150) * 4);
      const r = (1 - k) * (0.7 + noise(d, i) * 0.6);
      disc(ctx, x + Math.cos(a) * reach, y + Math.sin(a) * reach + k * k * 5, r, r, `rgba(226, 238, 250, ${(1 - k) * 0.75})`);
    }
  }
}

function drawStation(ctx: Ctx, station: Station, alarm: number | null, stage: Stage): void {
  const { time, calm } = stage;
  const { x, y, w, h } = station.box;
  const own = hexToRgb(station.color);
  const beat = alarmBeat(stage);
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  if (alarm === null) halo(ctx, x + w / 2, y + h * 0.7, 13, own, 0.1);
  else halo(ctx, x + w / 2, y + h * 0.62, 20, RED, 0.2 + 0.26 * beat);
  ctx.restore();
  const red = rgba(RED, 0.4 + 0.6 * beat);

  switch (station.look) {
    case 'tower': {
      if (alarm === null) return;
      // The glass itself goes red, and a warning runs down the tower
      box(ctx, LENS.x - 2.7, 6.7, 5.4, 4.5, 0.4, rgba(RED, 0.25 + 0.5 * beat));
      for (const wy of [18.4, 13.6]) box(ctx, LENS.x - 0.45, wy + 0.35, 0.9, 1.4, 0.45, red);
      return;
    }
    case 'horn': {
      if (alarm === null) {
        disc(ctx, 61.6, 23.4, 0.6, 0.6, '#7fe3bb');
        return;
      }
      disc(ctx, 61.6, 23.4, 0.8, 0.8, red);
      // Air escapes where it should not
      ctx.strokeStyle = rgba(RED, 0.75);
      ctx.lineCap = 'round';
      for (let i = 0; i < 3; i++) {
        const t = calm ? 0.5 : (time * 0.9 + i / 3) % 1;
        fade(ctx, 1 - t);
        ctx.lineWidth = 0.6;
        ctx.beginPath();
        ctx.ellipse(69.6, 16.4, 4.8 + t * 4, 5.2 + t * 4, 0, -0.7, 0.7);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      if (!calm) for (let i = 0; i < 4; i++) {
        const t = (time * 0.8 + i / 4) % 1;
        disc(ctx, 74.6 + Math.sin(i * 3 + time) * 0.8, 19.5 - t * 6, 0.6 + t * 1.4, 0.6 + t * 1.4, `rgba(230, 236, 246, ${(1 - t) * 0.5})`);
      }
      return;
    }
    case 'engine': {
      // Flywheel: turning is the sign that all is well
      const turn = calm ? 0.4 : alarm === null ? time * 7 : Math.sin(time * 9) * 0.12;
      ctx.save();
      ctx.translate(15.2, 45.8);
      disc(ctx, 0, 0, 2.9, 2.9, '#c4473d');
      disc(ctx, 0, 0, 2.2, 2.2, '#2a2a34');
      ctx.rotate(turn);
      ctx.strokeStyle = '#d9dfec';
      ctx.lineWidth = 0.5;
      ctx.beginPath();
      for (let i = 0; i < 3; i++) {
        const a = (i * Math.PI) / 3;
        ctx.moveTo(Math.cos(a) * -2.2, Math.sin(a) * -2.2);
        ctx.lineTo(Math.cos(a) * 2.2, Math.sin(a) * 2.2);
      }
      ctx.stroke();
      ctx.restore();
      disc(ctx, 9.2, 41.7, 0.9, 0.9, '#f3efe2');
      disc(ctx, 9.2, 41.7, 0.55, 0.55, alarm === null ? '#45a878' : red);
      if (calm) return;
      const puffs = alarm === null ? 3 : 6;
      for (let i = 0; i < puffs; i++) {
        const t = (time * (alarm === null ? 0.55 : 0.8) + i / puffs) % 1;
        const r = 0.6 + t * (alarm === null ? 1.4 : 2.8);
        const tone = alarm === null ? '196, 206, 222' : '34, 32, 42';
        disc(ctx, 17 + t * 2.6 + Math.sin(time * 2 + i) * 0.5, 29.6 - t * 7, r, r, `rgba(${tone}, ${(1 - t) * (alarm === null ? 0.3 : 0.75)})`);
      }
      return;
    }
    case 'pump': {
      const drip = calm ? 0.3 : (time * 0.7) % 1;
      if (alarm === null) {
        disc(ctx, 19.4, 73.4 + drip * drip * 2.2, 0.35, 0.5, '#9fd8f0');
        return;
      }
      // Water everywhere but in the bucket
      disc(ctx, 14, 80.2, 6.4 + beat * 0.6, 1.8, 'rgba(120, 190, 226, 0.5)');
      ctx.strokeStyle = 'rgba(176, 226, 246, 0.9)';
      ctx.lineWidth = 0.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const spread = (i - 2.5) * 1.6;
        const jump = calm ? 4 : 3.4 + Math.sin(time * 13 + i * 2) * 0.9;
        ctx.moveTo(15.5, 69);
        ctx.quadraticCurveTo(15.5 + spread * 0.6, 69 - jump, 15.5 + spread, 70.6 + Math.abs(spread) * 0.6);
      }
      ctx.stroke();
      disc(ctx, 15.5, 65.9, 0.8, 0.6, red);
      return;
    }
    case 'radio': {
      const dial = alarm === null ? 'rgba(255, 214, 130, 0.95)' : red;
      box(ctx, 85.4, 43.7, 2, 1.5, 0.3, dial);
      const needle = calm ? 0.5 : 0.5 + 0.4 * Math.sin(time * (alarm === null ? 0.7 : 9));
      box(ctx, 85.5 + needle * 1.6, 43.8, 0.22, 1.3, 0, '#2a1c1e');
      const blink = alarm === null ? (calm || time % 2.4 < 0.5 ? 1 : 0.2) : beat;
      disc(ctx, 93.6, 23.2, 0.8, 0.8, alarm === null ? `rgba(190, 226, 255, ${0.3 + blink * 0.7})` : red);
      if (alarm === null) return;
      ctx.strokeStyle = rgba(RED, 0.9);
      ctx.lineWidth = 0.55;
      ctx.lineCap = 'round';
      for (let i = 0; i < 3; i++) {
        const t = calm ? (i + 1) / 4 : (time * 0.8 + i / 3) % 1;
        fade(ctx, 1 - t);
        for (const side of [0, Math.PI]) {
          ctx.beginPath();
          ctx.arc(93.6, 23.2, 1.6 + t * 5, side - 0.6, side + 0.6);
          ctx.stroke();
        }
      }
      ctx.globalAlpha = 1;
      return;
    }
    case 'pier': {
      const sway = calm ? 0 : Math.sin(time * (alarm === null ? 1.4 : 7)) * (alarm === null ? 0.1 : 0.4);
      ctx.save();
      ctx.translate(83.4, 59.4);
      ctx.rotate(sway);
      box(ctx, -0.12, 0, 0.24, 1.2, 0, '#3a3f4c');
      box(ctx, -1.1, 1.1, 2.2, 2.6, 0.6, '#3a3f4c');
      box(ctx, -0.75, 1.4, 1.5, 2, 0.4, alarm === null ? '#ffd98a' : red);
      ctx.restore();
      if (alarm === null) return;
      // A line has come loose and beats about
      ctx.strokeStyle = '#f0dcae';
      ctx.lineWidth = 0.6;
      ctx.beginPath();
      ctx.moveTo(96.6, 66.4);
      const whip = calm ? 1 : Math.sin(time * 6) * 2.4;
      ctx.bezierCurveTo(93, 62 + whip, 90, 66 - whip, 87, 62.4 + whip * 0.6);
      ctx.stroke();
      return;
    }
  }
}

function drawRest(ctx: Ctx, { time, calm, restWorks, resting }: Stage): void {
  if (calm) return;
  if (restWorks) {
    for (let i = 0; i < 5; i++) {
      const t = (time * 0.24 + i / 5) % 1;
      const r = 0.8 + t * 2.3;
      disc(ctx, 59.1 + Math.sin(time * 0.7 + i * 1.9 + t * 3) * (0.4 + t * 1.6) + t * 2.4, 79.6 - t * 11, r, r * 0.85, `rgba(214, 222, 238, ${(1 - t) * 0.42 * (resting ? 1.5 : 1)})`);
    }
    return;
  }
  // The smoke that should go up the chimney comes out of the door instead
  for (let i = 0; i < 8; i++) {
    const t = (time * 0.3 + i / 8) % 1;
    const r = 1 + t * 2.8;
    disc(ctx, 50 + Math.sin(i * 2.3) * (1.5 + t * 7), 95 - t * 9, r, r * 0.8, `rgba(168, 166, 172, ${(1 - t) * 0.62})`);
  }
}

// --- Light and weather over everything -----------------------------------------------------

/** Seconds between two turns of an ailing lamp: at most two and a half changes a second. */
const FLUTTER_SECONDS = 0.4;

/** How bright an ailing lamp still is, 0..1: it swells and sinks unevenly, and never flashes. */
export function flutterAt(time: number): number {
  const step = Math.floor(time / FLUTTER_SECONDS);
  const t = time / FLUTTER_SECONDS - step;
  const level = (i: number): number => 0.5 + noise(i, 160) * 0.35;
  return mix(level(step), level(step + 1), t * t * (3 - 2 * t));
}

/** Brightness of the lamp: the meter, and an uneven burn while the Fener has an alarm. Without motion just a dim one. */
export function lampOf({ level, alarms, time, calm, moment }: Pick<Stage, 'level' | 'alarms' | 'time' | 'calm' | 'moment'>): number {
  const base = (0.4 + 0.6 * level) * (moment?.lit('fener') ?? 1) + 0.25 * (moment?.glint ?? 0);
  if (!alarms.has('fener')) return base;
  return base * (calm ? 0.5 : flutterAt(time));
}

/** Radians the beam jumps back when something is rolled back. It is the hand of this place's clock. */
const JUMP_BACK = 0.7;

/** Direction of the beam on the ground; flattened, because we look at the island from above and in front. */
export function beamOf({ time, calm, moment }: Stage): { angle: number; dx: number; dy: number } {
  const angle = calm ? 0.62 : (time / TURN) * TAU - (moment?.back ?? 0) * JUMP_BACK;
  return { angle, dx: Math.cos(angle), dy: Math.sin(angle) * 0.72 };
}

function cone(ctx: Ctx, angle: number, half: number, reach = 170): void {
  for (const a of [angle - half, angle + half]) ctx.lineTo(LENS.x + Math.cos(a) * reach, LENS.y + Math.sin(a) * 0.72 * reach);
}

/** One flash every few seconds, twice in quick succession, as storms do. 0..1 */
function lightningOf(stage: Stage): number {
  if (stage.calm || !has(stage, 'storm')) return 0;
  const slot = Math.floor(stage.time / 6.5);
  const t = stage.time - slot * 6.5 - (1 + noise(slot, 170) * 4);
  const pulse = (from: number, length: number): number => (t < from || t > from + length ? 0 : 1 - (t - from) / length);
  return Math.max(pulse(0, 0.12) * 0.7, pulse(0.16, 0.5));
}

function drawOver(ctx: Ctx, stage: Stage): void {
  const dawn = dawnOf(stage.progress);
  const storm = has(stage, 'storm');
  const fog = has(stage, 'dark');
  const lamp = lampOf(stage) * (1 - dawn * 0.55);
  const flash = lightningOf(stage);
  const { angle, dx, dy } = beamOf(stage);

  // Night over everything, with the beam cut out of it: what it passes is really lit
  const depth = Math.max(0, (fog ? 0.2 : storm ? 0.52 : has(stage, 'sparse-costly') ? 0.34 : 0.44) * (1 - dawn * 0.86) * (1 - flash * 0.9));
  if (depth > 0.01) {
    const layers = [0.25, 0.215, 0.18, 0.145, 0.11, 0.075];
    const alpha = 1 - (1 - depth) ** (1 / layers.length);
    for (const half of layers) {
      ctx.fillStyle = `rgba(8, 16, 48, ${alpha})`;
      ctx.beginPath();
      ctx.rect(0, 0, 100, 100);
      if (lamp > 0.2) {
        ctx.moveTo(LENS.x, LENS.y);
        cone(ctx, angle, half);
        ctx.closePath();
      }
      ctx.fill('evenodd');
    }
  }

  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  // Pools of warm light, fading with the morning
  const warm = 1 - dawn * 0.75;
  // The keeper's own lantern
  halo(ctx, stage.at.x, stage.at.y - 7, 17, [255, 206, 136], 0.4 * warm);
  halo(ctx, 50, 95, 15, [255, 160, 84], (stage.restWorks ? 0.5 : 0.18) * warm);
  for (const x of [41.4, 58.6]) halo(ctx, x, 94.4, 8, [255, 190, 110], 0.42 * warm);
  const lit = (station: string): number => stage.moment?.lit(station) ?? 1;
  if (!stage.alarms.has('iskele')) halo(ctx, 83.4, 62, 12, [255, 196, 112], 0.45 * warm * lit('iskele'));
  halo(ctx, 86.4, 44.5, 8, [255, 206, 124], 0.28 * warm * lit('telsiz'));
  halo(ctx, LENS.x, LENS.y, 17, LAMP, 0.75 * lamp);

  // The beam
  const strength = lamp * (fog ? 0.72 : 0.5) * (1 - dawn * 0.4);
  for (const [half, share] of [[0.25, 0.1], [0.215, 0.12], [0.18, 0.15], [0.14, 0.18], [0.1, 0.22], [0.06, 0.26], [0.03, 0.26]] as const) {
    const ray = ctx.createLinearGradient(LENS.x, LENS.y, LENS.x + dx * 112, LENS.y + dy * 112);
    ray.addColorStop(0, rgba([255, 240, 200], strength * share * 1.5));
    ray.addColorStop(0.3, rgba([255, 226, 160], strength * share * 0.85));
    ray.addColorStop(1, rgba([255, 214, 140], 0));
    ctx.fillStyle = ray;
    ctx.beginPath();
    ctx.moveTo(LENS.x, LENS.y);
    cone(ctx, angle, half);
    ctx.fill();
  }
  // Looking straight into it for a moment
  const facing = clamp01((Math.sin(angle) - 0.55) / 0.45);
  if (facing > 0) halo(ctx, LENS.x, LENS.y, 24, [255, 244, 214], facing * lamp * 0.85);
  ctx.restore();
  disc(ctx, LENS.x, LENS.y, 1.5, 1.5, rgba([255, 250, 230], 0.35 * lit('fener') + 0.65 * lamp));

  drawPoyraz(ctx, stage);
  if (has(stage, 'mix-ignore') && !stage.calm) flock(ctx, stage.time);
  if (storm) rain(ctx, stage);
  if (flash > 0) {
    if (flash > 0.35) bolt(ctx, Math.floor(stage.time / 6.5));
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.fillStyle = `rgba(196, 214, 255, ${flash * 0.5})`;
    ctx.fillRect(0, 0, 100, 100);
    ctx.restore();
  }
}

/** Nobody says anything about it. Whoever looks up at 03:17 sees it. */
function drawPoyraz(ctx: Ctx, stage: Stage): void {
  const { minutes, boat: how } = stage;
  if (how === 'absent') return;
  if (how === 'passes') {
    const t = (minutes - 182) / 32;
    if (t <= 0 || t >= 1) return;
    boat(ctx, stage, 106 - t * 114, HORIZON + 2.4 + Math.sin(t * Math.PI) * 1.4, 1, 40);
    return;
  }
  // Adrift from ten past one, and by ten past five at the pier
  if (minutes < 40) return;
  const legs = [[40, 104, 11], [70, 88, 12.5], [140, 74, 11], [197, 66, 13.5], [240, 80, 14], [275, 94, 20], [296, 101, 44], [310, 97.5, 62.5], [400, 97.5, 62.5]] as const;
  const next = Math.max(1, legs.findIndex(([m]) => m > minutes));
  const [m0, x0, y0] = legs[next - 1]!;
  const [m1, x1, y1] = legs[next]!;
  const t = clamp01((minutes - m0) / (m1 - m0));
  boat(ctx, stage, mix(x0, x1, t), mix(y0, y1, t), 1 + clamp01((mix(y0, y1, t) - 14) / 40) * 0.8, 40);
}

function flock(ctx: Ctx, time: number): void {
  ctx.strokeStyle = '#f2f5fa';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let i = 0; i < 6; i++) {
    const t = (time * (0.05 + i * 0.013) + i * 0.27) % 1;
    const x = (i % 2 ? 108 - t * 116 : -8 + t * 116);
    const y = 14 + i * 9 + Math.sin(t * 9 + i) * 5;
    const flap = Math.sin(time * 7 + i * 2) * 1.1;
    ctx.lineWidth = 0.6;
    ctx.beginPath();
    ctx.moveTo(x - 2.6, y - flap);
    ctx.quadraticCurveTo(x - 1, y - 0.9 - flap * 0.3, x, y);
    ctx.quadraticCurveTo(x + 1, y - 0.9 - flap * 0.3, x + 2.6, y - flap);
    ctx.stroke();
  }
}

function rain(ctx: Ctx, { time, calm }: Stage): void {
  ctx.lineCap = 'butt';
  for (const [count, length, speed, width, alpha] of [[70, 4.4, 120, 0.22, 0.3], [40, 7, 165, 0.34, 0.36]] as const) {
    ctx.strokeStyle = `rgba(196, 214, 240, ${alpha})`;
    ctx.lineWidth = width;
    ctx.beginPath();
    for (let i = 0; i < count; i++) {
      const fall = calm ? noise(i, count) : (time * speed * (0.85 + noise(i, 180) * 0.3) / 112 + noise(i, count)) % 1;
      const y = -6 + fall * 112;
      const x = ((noise(i, count + 1) * 140 - fall * 34 + 140) % 140) - 6;
      ctx.moveTo(x, y);
      ctx.lineTo(x - length * 0.32, y + length);
    }
    ctx.stroke();
  }
  if (calm) return;
  // Drops bursting on the stones
  ctx.strokeStyle = 'rgba(214, 228, 248, 0.45)';
  ctx.lineWidth = 0.22;
  ctx.beginPath();
  for (let i = 0; i < 26; i++) {
    const t = (time * 2.1 + noise(i, 190)) % 1;
    const beat = Math.floor(time * 2.1 + noise(i, 190));
    const x = 18 + noise(i, beat + 191) * 64;
    const y = 32 + noise(i, beat + 192) * 54;
    ctx.moveTo(x + 0.3 + t * 1.3, y);
    ctx.ellipse(x, y, 0.3 + t * 1.3, (0.3 + t * 1.3) * 0.5, 0, 0, TAU);
  }
  ctx.stroke();
}

function bolt(ctx: Ctx, seed: number): void {
  let x = 44 + noise(seed, 200) * 44;
  ctx.lineJoin = 'round';
  const points: [number, number][] = [[x, -1]];
  for (let y = 1.5; y < 13; y += 1.7) {
    x += (noise(seed, Math.round(y * 10)) - 0.5) * 4.6;
    points.push([x, y]);
  }
  for (const [width, color] of [[1.5, 'rgba(150, 180, 255, 0.45)'], [0.5, '#f7faff']] as const) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    for (const [px, py] of points) ctx.lineTo(px, py);
    ctx.stroke();
  }
}

/** Banks of fog drifting through, thinner around whoever is standing in it. */
function drawThroughVeil(ctx: Ctx, stage: Stage): void {
  const { time, at, progress } = stage;
  // In steps, so the banks can be painted ahead (see halo)
  const tone = 212 + Math.round(dawnOf(progress) * 4) * 7;
  for (let i = 0; i < 15; i++) {
    const speed = 1.6 + noise(i, 210) * 2.4;
    const x = ((noise(i, 211) * 150 + time * speed) % 150) - 25;
    const y = 12 + (i / 15) * 86 + Math.sin(time * 0.2 + i) * 3;
    const near = clamp01((Math.hypot(x - at.x, (y - at.y + 6) * 1.2) - 8) / 26);
    const rx = 17 + noise(i, 212) * 12;
    halo(ctx, x, y, rx, [tone, tone + 5, Math.min(255, tone + 12)], 0.62 * near, 0.27);
  }
}

// --- What the four actions do here ------------------------------------------------------

const GLASS = '#ffdf9a';
const LIGHTS: Readonly<Record<string, readonly Light[]>> = {
  // Up the stairs, and then the lamp itself
  tower: [
    { x: LENS.x - 0.75, y: 18.4, w: 1.5, h: 2, color: '#ffcf7d' },
    { x: LENS.x - 0.75, y: 13.6, w: 1.5, h: 2, color: '#ffcf7d' },
    { x: LENS.x - 2.7, y: 6.7, w: 5.4, h: 4.5, color: GLASS },
  ],
  horn: [
    { x: 60.8, y: 22.6, w: 1.6, h: 1.6, color: '#7fe3bb' },
    { x: 73.6, y: 23.4, w: 3, h: 1.6, color: '#ffcf7d' },
    { x: 66.6, y: 13.4, w: 5.6, h: 6.2, color: '#f1c766' },
  ],
  engine: [
    { x: 8.2, y: 40.7, w: 2, h: 2, color: '#7fe3bb' },
    { x: 7.1, y: 43.7, w: 5.2, h: 1.2, color: '#6fbb8d' },
    { x: 12.4, y: 43, w: 5.6, h: 5.6, color: '#ffcf7d' },
  ],
  pump: [
    { x: 14.2, y: 65, w: 2.6, h: 1.8, color: '#ffcf7d' },
    { x: 5.4, y: 68.8, w: 8, h: 2.2, color: '#9fd8f0' },
    { x: 17.4, y: 75, w: 3.6, h: 1.2, color: '#9fd8f0' },
  ],
  radio: [
    { x: 82.7, y: 44.9, w: 2.2, h: 2, color: '#7fe3bb' },
    { x: 85.2, y: 43.5, w: 2.4, h: 1.9, color: '#ffd682' },
    { x: 92.7, y: 22.3, w: 1.8, h: 1.8, color: '#bee2ff' },
  ],
  pier: [
    { x: 95.6, y: 65.3, w: 1.9, h: 1.2, color: '#ffcf7d' },
    { x: 88, y: 71, w: 4, h: 1.2, color: '#dcc494' },
    { x: 82.4, y: 60.6, w: 2, h: 2.6, color: '#ffd98a' },
  ],
};

function barrel(ctx: Ctx): void {
  disc(ctx, 9.4, 91, 5, 1.4, 'rgba(6, 10, 22, 0.42)');
  box(ctx, 5.2, 81.6, 8.4, 9.4, 2.4, '#4a3426');
  box(ctx, 5.6, 81.8, 7.6, 9, 2.1, '#a57a58');
  for (const x of [7.4, 9.3, 11.2]) box(ctx, x, 82.4, 0.3, 8, 0, 'rgba(48, 28, 16, 0.55)');
  for (const y of [83.6, 88]) box(ctx, 5.1, y, 8.6, 1.1, 0.4, '#5a6274');
  disc(ctx, 9.4, 82, 3.7, 1.4, '#4a3426');
  disc(ctx, 9.4, 82, 3.1, 1.05, '#5fb4dc');
}

/** A coil of rope as thick as an arm. */
function hawser(ctx: Ctx): void {
  disc(ctx, 90, 80.4, 6.8, 3.2, 'rgba(6, 10, 22, 0.5)');
  for (const [i, y] of [79.6, 77.9, 76.2].entries()) {
    disc(ctx, 90, y, 6, 2.9, '#7a5f38');
    disc(ctx, 90, y - 0.5, 5.6, 2.6, i % 2 ? '#dcc494' : '#efdcb2');
  }
  disc(ctx, 90, 75.6, 3.4, 1.5, '#7a5f38');
  disc(ctx, 90, 75.9, 2.6, 1.1, '#2f2219');
}

/** Standing still; the one in the shed turns. */
function flywheel(ctx: Ctx): void {
  disc(ctx, 15.2, 45.8, 2.9, 2.9, '#c4473d');
  disc(ctx, 15.2, 45.8, 2.2, 2.2, '#2a2a34');
  disc(ctx, 15.2, 45.8, 0.7, 0.7, '#d9dfec');
}

const PARTS: Readonly<Record<string, Part>> = {
  tower: { draw: tower, foot: { x: LENS.x, y: 30 }, to: { x: -14.5, y: -1 }, from: { x: -20, y: 0 }, scale: 0.86, width: 12 },
  horn: { draw: horn, foot: { x: 68, y: 21 }, to: { x: -16, y: 3 }, from: { x: -16, y: 0 }, scale: 1.1, width: 13 },
  engine: { draw: (ctx) => { engine(ctx); flywheel(ctx); }, foot: { x: 11.7, y: 49.4 }, to: { x: 0, y: 12.6 }, from: { x: -20, y: 0 }, scale: 1.2, width: 11.4 },
  pump: { draw: barrel, foot: { x: 9.4, y: 91 }, to: { x: 0, y: 1 }, from: { x: -16, y: 0 }, scale: 1, width: 8.4 },
  radio: { draw: radioSet, foot: { x: 86.1, y: 50 }, to: { x: 0, y: 12.4 }, from: { x: 20, y: 0 }, scale: 1.1, width: 11.4 },
  pier: { draw: hawser, foot: { x: 90, y: 80.4 }, to: { x: 0, y: 6 }, from: { x: 18, y: 0 }, scale: 1, width: 12 },
};

/** Where a gull would sit on each of them. */
const RIDGES: Readonly<Record<string, Point>> = {
  tower: { x: LENS.x, y: 9.4 }, horn: { x: 63, y: 17.6 }, engine: { x: 11, y: 36 }, pump: { x: 10, y: 67.4 }, radio: { x: 86, y: 38.6 }, pier: { x: 91, y: 66.4 },
};

/** It was a gull. It takes off towards the middle, where there is room for wings, and is gone. */
function flushGull(ctx: Ctx, { look, wall }: Station, t: number): void {
  const from = RIDGES[look];
  if (!from) return;
  const dir = wall === 'left' ? 1 : -1;
  const s = 2.1;
  if (t < 0.12) return gull(ctx, from.x, from.y, 1.7, dir);
  const k = (t - 0.12) / 0.88;
  // Low at first, so that the points floating up there do not hide it
  const x = from.x + dir * (k * 26 + k * k * 12);
  const y = from.y - 2 - k * 3 - k * k * (wall === 'top' ? 2 : 16);
  const flap = Math.sin(k * 26);
  ctx.save();
  // Two feathers stay behind
  for (const [i, drift] of [-1.6, 1.3].entries()) disc(ctx, from.x + drift + Math.sin(k * 7 + i) * 0.9, from.y - 2.4 + k * 5 + i, 0.8 * (1 - k), 0.32, '#ffffff');
  fade(ctx, (1 - k) * 5);
  ctx.translate(x, y);
  ctx.rotate(-dir * 0.22);
  ctx.scale(dir * s, s);
  const wing = (color: string, lean: number, lift: number): void => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0.9, -0.3);
    ctx.quadraticCurveTo(lean + 0.6, -lift * 2.6, lean - 1.2, -lift * 4.4);
    ctx.quadraticCurveTo(lean - 1.4, -lift * 1.6, -1.2, 0.1);
    ctx.fill();
  };
  wing('#93a0b4', 0.9, 0.3 + flap * 0.7);
  disc(ctx, 0, 0, 2.2, 0.85, '#f5f7fa');
  ctx.fillStyle = '#f5f7fa';
  ctx.beginPath();
  ctx.moveTo(-1.6, -0.4);
  ctx.lineTo(-3.3, -0.5);
  ctx.lineTo(-3, 0.5);
  ctx.lineTo(-1.4, 0.4);
  ctx.fill();
  disc(ctx, 2, -0.5, 0.78, 0.7, '#ffffff');
  disc(ctx, 2.25, -0.6, 0.15, 0.17, '#1c2233');
  ctx.fillStyle = '#f0a43c';
  ctx.beginPath();
  ctx.moveTo(2.6, -0.75);
  ctx.lineTo(3.8, -0.3);
  ctx.lineTo(2.6, -0.15);
  ctx.fill();
  wing('#c9d1de', -0.2, 0.25 + flap * 0.85);
  ctx.restore();
}

const FEEL: FeelArt = {
  lights: ({ look }) => LIGHTS[look] ?? [],
  part: ({ look }) => PARTS[look] ?? null,
  shoo: flushGull,
};

// --- The cat, and the picture for menus ---------------------------------------------------

const COAT: Coat = { fur: '#8f98a8', stripe: '#5d6678', cream: '#e8ebf0' };

function perchAt({ id, wall, box: b, front }: Station): Perch {
  if (wall === 'top') return { floor: { x: front.x + 9.5, y: 33 }, station: id };
  const left = wall === 'left';
  return { floor: { x: left ? 22.5 : 77.5, y: b.y + b.h + 2.4 }, station: id };
}

const PERCHES: readonly Perch[] = [
  // By the warm wall of the hut
  { floor: { x: 67, y: 84 }, seat: { x: 68, y: 91.5 }, nap: true },
  ...STATIONS.filter((s) => s.wall !== 'top').map(perchAt),
  // On the pier, waiting for fish
  { floor: { x: 82, y: 72 }, seat: { x: 93, y: 73.4 } },
  { floor: { x: 50, y: 60 } },
  { floor: { x: 36, y: 46 } },
  { floor: { x: 34, y: 82 } },
];

/** The island from the sea: tower, beam, the keeper and Pusula on the rocks. */
function drawVignette(ctx: Ctx, height: number, progress: number, dress: Dress | null): void {
  const dawn = progress ** 1.4;
  const horizon = height * 0.63;
  const sky = ctx.createLinearGradient(0, 0, 0, horizon);
  sky.addColorStop(0, rgba(ramp(SKY_TOP, dawn)));
  sky.addColorStop(1, rgba(ramp(SKY_LOW, dawn)));
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 100, horizon);
  for (let i = 0; i < 60; i++) {
    const r = 0.1 + noise(i, 3) * 0.17;
    disc(ctx, noise(i, 5) * 100, noise(i, 6) * horizon * 0.85, r, r, `rgba(235, 241, 255, ${clamp01(1 - dawn * 1.6) * (0.35 + noise(i, 7) * 0.65)})`);
  }
  if (dawn > 0.5) {
    glow(ctx, 46, horizon - 1, 34, [255, 200, 146], 0.9);
    disc(ctx, 46, horizon - 1.6, 3, 3, '#fff0d2');
  }
  const sea = ctx.createLinearGradient(0, horizon, 0, height);
  sea.addColorStop(0, rgba(ramp(SEA_FAR, dawn)));
  sea.addColorStop(1, rgba(ramp(SEA_NEAR, dawn)));
  ctx.fillStyle = sea;
  ctx.fillRect(0, horizon, 100, height - horizon);
  ctx.strokeStyle = rgba(ramp(CREST, dawn), 0.4);
  ctx.lineCap = 'round';
  for (let i = 0; i < 46; i++) {
    const t = noise(i, 11);
    const y = horizon + 0.6 + t * (height - horizon);
    const x = noise(i, 12) * 100;
    ctx.lineWidth = 0.14 + t * 0.22;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + 1.4 + t, y - 0.4 - t * 0.5, x + 2.8 + t * 2, y);
    ctx.stroke();
  }
  // A small boat far out, with its light on
  const still: Stage = { progress, time: 0, calm: true, conditions: [], restWorks: true, resting: false, minutes: 0, level: 1, alarms: new Set(), at: { x: 0, y: 0 }, boat: 'absent' };
  boat(ctx, still, 60, horizon + 1, 0.55, 3);

  // Rocks
  const land = height * 0.8;
  for (let i = 0; i < 15; i++) rock(ctx, 74 + (noise(i, 21) - 0.5) * 34, land + 1.5 + noise(i, 22) * 4, 3.4 + noise(i, 23) * 2.6, i + 300);
  for (let i = 0; i < 10; i++) rock(ctx, 18 + (noise(i, 24) - 0.5) * 30, height - 1.5 + noise(i, 25) * 2, 3.4 + noise(i, 26) * 2, i + 330);
  // The tower, scaled down from the scene
  ctx.save();
  const k = (height * 0.74) / 30;
  ctx.translate(78 - LENS.x * k, land + 2.2 - 30 * k);
  ctx.scale(k, k);
  tower(ctx);
  ctx.restore();
  const lens = { x: 78, y: land + 2.2 - 30 * k + LENS.y * k };
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  const power = 1 - dawn * 0.75;
  for (const [half, alpha] of [[4.2, 0.22], [2.4, 0.3], [1, 0.34]] as const) {
    const ray = ctx.createLinearGradient(lens.x, 0, -4, 0);
    ray.addColorStop(0, rgba([255, 236, 186], alpha * power * 1.4));
    ray.addColorStop(1, rgba([255, 214, 140], 0.02));
    ctx.fillStyle = ray;
    ctx.beginPath();
    ctx.moveTo(lens.x, lens.y);
    ctx.lineTo(-6, lens.y - 6 - half * 2);
    ctx.lineTo(-6, lens.y - 6 + half * 2);
    ctx.fill();
  }
  glow(ctx, lens.x, lens.y, 11, LAMP, 0.85 * power + 0.1);
  ctx.restore();
  disc(ctx, lens.x, lens.y, 1.1, 1.1, '#fffbe8');

  if (dress === null) return;
  const at = { x: 22, y: height - 3.2 };
  withHeadroom(ctx, at, dress, () => drawKeeper(ctx, {
    at, facing: { x: 0.45, y: 1 }, stride: 0, gait: 0, ...dress, energy: 1, time: 1, hop: 0,
    mug: progress > 0.5, working: false, dismay: 0, calm: true,
  }));
  ctx.save();
  ctx.translate(34, height - 2.4);
  sittingCat(ctx, COAT, 1, true);
  ctx.restore();
}

export const LIGHTHOUSE_ART: SceneArt = {
  drawStatic,
  drawBeneath,
  drawBackdrop,
  drawStation,
  drawRest,
  veil: [158, 171, 186],
  drawThroughVeil,
  feel: FEEL,
  culprit: 'gull',
  drawOver,
  drawCharacter: drawKeeper,
  cat: { coat: COAT, perches: PERCHES, perchAt },
  drawBreak: byTheStove,
  drawVignette,
};

