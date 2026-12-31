import { COAT, drawHills, drawMoon, drawQuay, drawRipples, drawSea, drawSky, drawStars, unlitMoon, type Composition } from '../panorama';
import { mixRgb, type Sky } from '../daylight';
import { catFromBehind, seatedCat } from '../scene/cat-poses';
import { FONT as MONO, box, disc, drawIcon, fade, noise, roundedPath, shade, type Ctx, type Rgb } from '../scene/paint';
import { drawRobot, type Dress } from '../scene/wardrobe';
import { drawPerson } from '../team-art/people';
import { LOOK_INFO, dressOfSign } from '../looks';
import type { Look } from '../../meta/look';
import { MUTED } from '../icons';
import { DESK, FLOOR, PEGS, PLAYER, UNIT, type Box } from './layout';
import { at, light, within } from './light';
import { drawPlaza } from './plaza';
import type { FlagSign } from '../../team/flag';
import type { Glance } from '../../team/glance';
import { CLOCK_TOWER, drawClock, drawClockTower, drawPennant, drawTowerFlag } from '../town';

/**
 * The flat, from behind the sofa: whoever lives here keeps systems awake for a living. Every
 * piece is drawn where it stands in the wide picture (layout.ts, a page of 1173 by 781); a
 * narrow screen moves and shrinks the pieces it has room for.
 */
const DARK = 'rgba(3, 5, 12, 0.55)';
/** A stopped moment for the water outside. */
const STILL = 7.3;

export function wall(ctx: Ctx, left: number, right: number, floor: number): void {
  const g = ctx.createLinearGradient(0, 0, 0, floor);
  g.addColorStop(0, '#2a3452');
  g.addColorStop(1, '#3a4567');
  ctx.fillStyle = g;
  ctx.fillRect(left, 0, right - left, floor);
  // Bare brick, painted over long ago
  for (let row = 0; row * 17 < floor; row++) for (let i = Math.floor(left / 46) - 1; i * 46 < right; i++) {
    const n = noise(row, i + 300);
    box(ctx, i * 46 + (row % 2) * 23 + 1, row * 17 + 1, 44, 15, 1.5, n < 0.5 ? `rgba(8, 12, 28, ${0.05 + n * 0.16})` : `rgba(170, 190, 240, ${(n - 0.5) * 0.09})`);
  }
}

/** The ceiling, and the pipe every old building has. */
export function ceiling(ctx: Ctx, left: number, right: number, floor: number): void {
  box(ctx, left, -200, right - left, 213, 0, '#141a2c');
  box(ctx, left, 22, right - left, 9, 4, '#171e33');
  box(ctx, left, 22, right - left, 2.5, 1, '#3d4a6c');
  for (const x of [250, 846]) box(ctx, x, 19, 10, 15, 2, '#2a3450');
  box(ctx, left, floor - 12, right - left, 12, 0, '#161c2f');
}

export function floorBoards(ctx: Ctx, left: number, right: number, floor: number, bottom: number): void {
  ctx.fillStyle = '#3a3140';
  ctx.fillRect(left, floor, right - left, bottom - floor);
  let y = floor;
  for (let row = 0; y < bottom; row++) {
    const high = 13 + row * 5;
    const wide = 420 + row * 70;
    for (let k = Math.floor(left / wide) - 2; k * wide < right + wide; k++) box(ctx, k * wide + noise(row, 11) * wide + 1, y + 1, wide - 2, high - 1.5, 1, shade('#4f4452', (noise(row, k + 20) - 0.5) * 0.2));
    y += high;
  }
  ctx.fillStyle = 'rgba(3, 5, 12, 0.4)';
  ctx.fillRect(left, floor, right - left, 7);
}

const TOWER_SIZE = 1.7;
/** What is seen of the town from up here. */
export interface Outside {
  /** The name on the roof of the plaza; null: no server runs the team. */
  readonly plaza: string | null;
  readonly glance: Glance | null;
  readonly flag: FlagSign | null;
  readonly moon: number;
  readonly facts: { readonly now: Date };
}

/** The way out: the town itself, behind the glass of the balcony. Dark where no server runs the team. */
export function glassDoor(ctx: Ctx, { x, y, w, h }: Box, { plaza, glance, flag, moon, facts }: Outside, floor: number, sky: Sky): void {
  const k = w / 206;
  box(ctx, x - 9 * k, y - 9 * k, w + 18 * k, h + 18 * k, 2, '#0c1020');
  within(ctx, x, y, w, h, 0, () => {
    ctx.translate(x, y);
    // In a low window the plaza is cut off rather than made small, and the rail is lower: below, for its name is above; but above
    // while there is somebody to be seen on the lower floors
    const foot = glance && glance.down.n > 0 ? h - 14 * k : Math.max(h - 14 * k, h * 0.17 + 351 * k);
    const c: Composition = { w, h, house: { x: 60 * k, y: Math.min(foot, h + 26 * k), u: 3 * k }, tower: null, quay: 17 * k, horizon: h - 80 * k, moon: { x: 178 * k, y: 40 * k, r: 13 * k } };
    const all = { left: -1, top: -1, right: w + 1, bottom: h + 1 };
    drawSky(ctx, c, all, sky);
    drawStars(ctx, c, 0.6 * sky.stars, null);
    drawMoon(ctx, c, sky.moon, moon, unlitMoon(sky, c));
    drawHills(ctx, c, all, sky);
    drawSea(ctx, c, all, sky);
    drawRipples(ctx, c, STILL, sky);
    drawQuay(ctx, c, all);
    // Further off, between the plaza and the frame: the tower, and whatever flies there
    // In a low window its flag at least is above the rail
    at(ctx, 186 * k - CLOCK_TOWER.x * TOWER_SIZE * k, Math.min(foot, h + 6 * k), TOWER_SIZE * k, () => {
      drawClockTower(ctx);
      drawClock(ctx, facts.now, 1);
      if (flag) drawTowerFlag(ctx, dressOfSign(flag), flag.low === true, 1, true, 1);
      else drawPennant(ctx, 1, true, 1);
    });
    at(ctx, 276 * k, foot, 2.86 * k, () => drawPlaza(ctx, plaza, glance));
    const rail = Math.min(104 * k, h * 0.23);
    box(ctx, 0, h - rail, w, 5 * k, 1, '#0c1020');
    for (let i = 0; i < 15; i++) box(ctx, (5 + i * 14.4) * k, h - rail, 2.4 * k, rail + 2 * k, 0, '#0c1020');
  });
  doorFrame(ctx, { x, y, w, h });
  // What falls in through it
  light(ctx, x + w / 2, floor + 40 * k, 170 * k, mixRgb([120, 160, 240], sky.ember, 0.8 * sky.afterglow), 0.3, 0.3 + 0.12 * sky.afterglow);
}

/** The steel of the balcony door, round the view and across it; one wing stands a little open. */
export function doorFrame(ctx: Ctx, { x, y, w, h }: Box): void {
  const k = w / 206;
  for (const [bx, by, bw, bh] of [[x - 9 * k, y - 9 * k, w + 18 * k, 9 * k], [x - 9 * k, y + h, w + 18 * k, 9 * k], [x - 9 * k, y, 9 * k, h], [x + w, y, 9 * k, h]] as const) box(ctx, bx, by, bw, bh, 0, '#0c1020');
  box(ctx, x + w / 2 - 4 * k, y, 8 * k, h, 0, '#0c1020');
  for (const share of [0.34, 0.68]) box(ctx, x, y + h * share, w, 4 * k, 0, '#0c1020');
  box(ctx, x + w / 2 - 2 * k, y + h * 0.53, 4 * k, 34 * k, 2, '#d9b05a');
  box(ctx, x - 14 * k, y + h + 7 * k, w + 28 * k, 7 * k, 1, '#0c1020');
}

/** A perforated board for the badges; the badges themselves are on the page, over it. */
export function pegboard(ctx: Ctx): void {
  const { x, y, w, h } = PEGS;
  box(ctx, x - 10, y - 8, w + 20, h + 18, 5, DARK);
  box(ctx, x - 12, y - 12, w + 24, h + 20, 5, '#121829');
  box(ctx, x - 9, y - 9, w + 18, h + 14, 3, '#3b4767');
  for (let r = 0; r < 9; r++) for (let i = 0; i < 12; i++) disc(ctx, x + 2 + i * 14, y + 1 + r * 14.6, 1.3, 1.3, '#1c2439');
}

/** The only address that matters. */
export function neon(ctx: Ctx): void {
  const { x, w } = PEGS;
  ctx.save();
  ctx.font = `700 27px ${MONO}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  light(ctx, x + w / 2, 268, 120, [255, 96, 130], 0.4, 0.5);
  ctx.shadowColor = '#ff5a8a';
  ctx.shadowBlur = 16;
  ctx.fillStyle = '#ffc4d4';
  ctx.fillText('127.0.0.1', x + w / 2, 266);
  ctx.restore();
}

/** The big screen on the wall, and the light it throws. The picture is a canvas of its own. */
export function screenFrame(ctx: Ctx, { x, y, w, h }: Box, glow: Rgb): void {
  light(ctx, x + w / 2, y + h / 2, Math.max(w, h) * 0.73, glow, 0.42, 0.66 * (w / h) * (332 / 590));
  box(ctx, x - 8, y - 6, w + 16, h + 18, 7, DARK);
  box(ctx, x - 7, y - 7, w + 14, h + 14, 6, '#05070f');
  box(ctx, x + w / 2 - 16, y + h + 9, 32, 3, 1, '#2a3450');
}

/** The unit under the screen, its console, its records and the turntable; the models stand on it. */
export function unit(ctx: Ctx, box_: Box, glow: Rgb): void {
  const { x, y, w } = box_;
  box(ctx, x + 6, FLOOR + 8, w - 12, 16, 8, DARK);
  box(ctx, x, y, w, 46, 3, '#1a2034');
  box(ctx, x, y, w, 9, 3, '#7a5a48');
  box(ctx, x, y, w, 2.5, 1, '#b98a6a');
  box(ctx, x + 14, y + 14, 176, 27, 2, '#0a0e1b');
  box(ctx, x + 388, y + 14, w - 402, 27, 2, '#232b44');
  // The console, and what it says about itself
  box(ctx, x + 28, y + 22, 112, 18, 3, '#2e3854');
  box(ctx, x + 28, y + 22, 112, 5, 2, '#46537a');
  box(ctx, x + 38, y + 30, 44, 3, 1, '#05070f');
  light(ctx, x + 126, y + 32, 26, glow, 1);
  disc(ctx, x + 126, y + 32, 3, 3, '#ffffff');
  box(ctx, x + 152, y + 17, 24, 23, 2, '#1c2439');
  for (let i = 0; i < 4; i++) disc(ctx, x + 158 + i * 4, y + 24, 1.1, 1.1, i === 2 ? '#ffcf6b' : '#7dffb4');
  records(ctx, x + 204, y + 15);
  turntable(ctx);
}

/** The records, by their spines, where the unit stands open. */
function records(ctx: Ctx, x: number, y: number): void {
  box(ctx, x, y, 170, 25, 1, '#0a0e1b');
  const colors = ['#e2655a', '#f5b83d', '#5fb0b8', '#8d7ac8', '#dfe5f2', '#3b7a61', '#c98a5a'];
  let from = x + 4;
  for (let i = 0; from < x + 128; i++) {
    const wide = 3 + noise(i, 61) * 3;
    box(ctx, from, y + 2 + noise(i, 62) * 2, wide, 23, 0.5, shade(colors[Math.floor(noise(i, 63) * 7)]!, -0.24));
    from += wide + 0.8;
  }
  ctx.save();
  ctx.translate(from + 6, y + 25);
  ctx.rotate(0.3);
  box(ctx, 0, -22, 4, 22, 0.5, '#c95a50');
  ctx.restore();
}

/** The record player without what moves on it. */
export function turntable(ctx: Ctx): void {
  const [x, y, w] = [PLAYER.x, UNIT.y, PLAYER.w];
  // Lid, open
  ctx.fillStyle = 'rgba(176, 204, 255, 0.13)';
  ctx.strokeStyle = 'rgba(200, 220, 255, 0.5)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(x + 5, y - 30);
  ctx.lineTo(x + 11, y - 82);
  ctx.lineTo(x + w - 11, y - 82);
  ctx.lineTo(x + w - 5, y - 30);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // Top, seen a little from above
  ctx.fillStyle = '#9b6e52';
  ctx.beginPath();
  ctx.moveTo(x + 5, y - 32);
  ctx.lineTo(x + w - 5, y - 32);
  ctx.lineTo(x + w, y - 13);
  ctx.lineTo(x, y - 13);
  ctx.fill();
  box(ctx, x, y - 14, w, 12, 2, '#6e4a3a');
  for (const from of [x + 8, x + w - 18]) box(ctx, from, y - 2.5, 10, 3, 1, '#0a0e1b');
  disc(ctx, x + 40, y - 22, 31, 8.4, '#c9cfdf');
}

export interface PlayerPose {
  /** How far the record has turned, in radians. */
  readonly turned: number;
  /** 0: the arm is on its rest, 1: the needle is on the record. */
  readonly arm: number;
  /** What its little light says: it plays, it waits, or there is no sound, whether a record is on or not. */
  readonly light: 'on' | 'ready' | 'mute';
  /** 0..1: the sign over it that the sound is off, for whoever has just pressed it. */
  readonly sign: number;
}
const PLAYER_LIGHT = { on: '#7dffb4', ready: '#8a6a3c', mute: '#e2655a' } as const;

/** The record, the arm and the light. `label`: the paper in the middle of the record. */
export function player(ctx: Ctx, { turned, arm, light: says, sign }: PlayerPose, label: string): void {
  const [x, y] = [PLAYER.x, UNIT.y];
  const [mid, top] = [x + 40, y - 23.5];
  /** A point of the record, seen as flat as it lies. */
  const on = (angle: number, r: number): [number, number] => [mid + Math.cos(angle) * 29.5 * r, top + Math.sin(angle) * 7.8 * r];
  disc(ctx, mid, top, 29.5, 7.8, '#10131f');
  ctx.strokeStyle = 'rgba(200, 214, 250, 0.26)';
  ctx.lineWidth = 0.8;
  for (const k of [0.84, 0.68, 0.52]) {
    ctx.beginPath();
    ctx.ellipse(mid, top, 29.5 * k, 7.8 * k, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  // Two scratches go round with it; without them nobody could see it turn
  ctx.strokeStyle = 'rgba(220, 230, 255, 0.55)';
  ctx.lineWidth = 1.1;
  for (const from of [turned, turned + Math.PI]) {
    ctx.beginPath();
    ctx.moveTo(...on(from, 0.46));
    ctx.lineTo(...on(from + 0.16, 0.94));
    ctx.stroke();
  }
  disc(ctx, mid, top, 10, 2.8, label);
  disc(ctx, ...on(turned + 0.7, 0.23), 1.5, 0.8, '#fff3d9');
  disc(ctx, mid, top - 0.5, 1.4, 0.8, '#fff3d9');
  // The arm swings in from the side, lifted while it is on its way
  disc(ctx, x + 82, y - 26, 5, 2.4, '#dfe5f2');
  const lift = Math.sin(Math.PI * arm) * 3;
  const [headX, headY] = [x + 77 - 18 * arm, y - 16.5 - 4.5 * arm - lift];
  ctx.strokeStyle = '#eef1f8';
  ctx.lineWidth = 2;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(x + 82, y - 29);
  ctx.lineTo(x + 82 - 4 * arm, y - 22 + 2 * arm - lift * 0.6);
  ctx.lineTo(headX, headY);
  ctx.stroke();
  box(ctx, headX - 4, headY - 2, 6, 4, 1, '#e2655a');
  disc(ctx, x + PLAYER.w - 9, y - 8, 1.8, 1.8, PLAYER_LIGHT[says]);
  if (says !== 'ready') light(ctx, x + PLAYER.w - 9, y - 8, 9, says === 'on' ? [125, 255, 180] : [226, 101, 90], 0.7);
  if (sign <= 0) return;
  ctx.save();
  fade(ctx, sign);
  disc(ctx, mid + 8, y - 60, 17, 17, '#1b2338');
  drawIcon(ctx, MUTED, mid + 8, y - 60, 20, '#ffcf6b', 2.4);
  ctx.restore();
}

/** A plain shelf for the narrow screen, its top edge at the top of the box. */
export function shelf(ctx: Ctx, { x, y, w, h }: Box, glow: Rgb): void {
  box(ctx, x + 4, y + h - 2, w - 8, 10, 5, DARK);
  box(ctx, x, y, w, h, 4, '#1a2034');
  box(ctx, x, y, w, Math.min(8, h / 3), 3, '#7a5a48');
  box(ctx, x, y, w, 2, 1, '#b98a6a');
  box(ctx, x + 10, y + h * 0.42, w - 20, h * 0.4, 2, '#0a0e1b');
  light(ctx, x + w - 22, y + h * 0.62, 16, glow, 1);
  disc(ctx, x + w - 22, y + h * 0.62, 2.4, 2.4, '#ffffff');
}

/** By the glass, where the light is. Its pot stands at (64, 628) before it is moved to its place. */
export function plant(ctx: Ctx): void {
  const [x, y] = [64, 628];
  disc(ctx, x, y, 42, 9, DARK);
  const leaves = [[-0.98, 96], [-0.62, 128], [0.7, 118], [1.02, 88], [-0.3, 156], [0.4, 150], [0.06, 172]] as const;
  leaves.forEach(([turn, long], i) => {
    const green = ['#22453d', '#2c5f4e', '#38745c'][i % 3]!;
    ctx.save();
    ctx.translate(x, y - 48);
    ctx.rotate(turn * 0.72);
    box(ctx, -1.6, -long + 40, 3.2, long - 38, 1.5, '#27493f');
    ctx.translate(0, -long + 26);
    ctx.fillStyle = green;
    ctx.beginPath();
    ctx.moveTo(0, 38);
    ctx.bezierCurveTo(-34, 24, -26, -20, 0, -34);
    ctx.bezierCurveTo(26, -20, 34, 24, 0, 38);
    ctx.fill();
    // The holes that make it what it is
    ctx.strokeStyle = shade(green, -0.36);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, 36);
    ctx.lineTo(0, -26);
    for (const side of [-1, 1]) for (const from of [-10, 4, 18]) {
      ctx.moveTo(side * 9, from + 3);
      ctx.lineTo(side * 22, from - 5);
    }
    ctx.stroke();
    ctx.restore();
  });
  box(ctx, x - 25, y - 52, 50, 52, 8, '#aeb6cc');
  box(ctx, x - 28, y - 55, 56, 11, 4, '#cdd4e4');
}

/** The desk with its screens, the rack under it, the lamp (unlit: see lampLight) and the chair. */
export function desk(ctx: Ctx): void {
  const { x, y, w } = DESK;
  box(ctx, x + 4, FLOOR + 22, w - 10, 14, 7, DARK);
  for (const from of [x + 10, x + w - 18]) box(ctx, from, y + 8, 7, 112, 1, '#10152a');
  // A rack of one's own, under the desk where it is warm
  box(ctx, x + 30, y + 24, 92, 96, 3, '#0a0e1b');
  for (let i = 0; i < 5; i++) {
    box(ctx, x + 35, y + 30 + i * 17.4, 82, 14, 1.5, '#252e49');
    for (let k = 0; k < 6; k++) box(ctx, x + 72 + k * 6.6, y + 34 + i * 17.4, 3.4, 6, 0.5, '#131a2c');
    for (let k = 0; k < 3; k++) disc(ctx, x + 42 + k * 7, y + 37 + i * 17.4, 1.8, 1.8, i === 3 && k === 1 ? '#ffb43a' : noise(i, k) < 0.75 ? '#7dffb4' : '#33405f');
  }
  light(ctx, x + 56, y + 74, 74, [90, 240, 170], 0.26);
  // Screens: one lies, one stands
  box(ctx, x + 76, y - 34, 12, 32, 1, '#0a0e1b');
  box(ctx, x + 50, y - 4, 64, 5, 2, '#0a0e1b');
  box(ctx, x + 14, y - 130, 146, 98, 4, '#05070f');
  box(ctx, x + 172, y - 150, 72, 132, 4, '#05070f');
  box(ctx, x + 202, y - 20, 12, 20, 1, '#0a0e1b');
  within(ctx, x + 18, y - 126, 138, 90, 2, () => {
    box(ctx, x + 18, y - 126, 138, 90, 0, '#0c1a2e');
    const rows = [[['#c792ea', 16], ['#8fd6ff', 34]], [['#7f8db0', 0], ['#ffcb6b', 26], ['#c3e88d', 40]], [['#7f8db0', 0], ['#8fd6ff', 44]], [['#7f8db0', 0], ['#f78c6c', 18], ['#c3e88d', 30], ['#8fd6ff', 14]], [['#c792ea', 22]], [], [['#5f6f92', 62]], [['#c792ea', 16], ['#ffcb6b', 40]], [['#7f8db0', 0], ['#c3e88d', 52]]] as const;
    rows.forEach((row, i) => {
      let from = x + 32;
      box(ctx, x + 22, y - 119 + i * 9, 4, 3, 1, '#33415f');
      for (const [color, long] of row) {
        if (long) box(ctx, from, y - 120 + i * 9, long, 4, 1.5, color);
        from += long ? long + 4 : 9;
      }
    });
    box(ctx, x + 41, y - 39 - 9, 5, 7, 0, '#ffffff');
  });
  within(ctx, x + 176, y - 146, 64, 124, 2, () => {
    box(ctx, x + 176, y - 146, 64, 124, 0, '#0e1326');
    [['#7dffb4', 0.4], ['#8fd6ff', 0.6], ['#ff8a6a', 0.9]].forEach(([color, wild], i) => {
      const base = y - 112 + i * 40;
      box(ctx, x + 180, base - 28, 56, 34, 2, '#171f38');
      ctx.strokeStyle = String(color);
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      for (let k = 0; k <= 14; k++) ctx.lineTo(x + 182 + k * 3.7, base - 4 - noise(k, i + 80) * 20 * Number(wild) - (i === 2 && k > 10 ? 6 : 0));
      ctx.stroke();
    });
  });
  light(ctx, x + 90, y - 80, 130, [110, 170, 255], 0.3);
  // Table top
  box(ctx, x, y, w, 10, 2, '#7a5a48');
  box(ctx, x, y, w, 3, 1, '#b98a6a');
  box(ctx, x + 20, y - 7, 86, 7, 2, '#dfe5f2');
  for (let k = 0; k < 13; k++) box(ctx, x + 23 + k * 6.2, y - 9, 4.8, 3.4, 1, k === 0 ? '#e2655a' : k === 12 ? '#ffcf6b' : '#8f9cbd');
  disc(ctx, x + 122, y - 3, 7, 4, '#dfe5f2');
  box(ctx, x + 140, y - 18, 15, 18, 3, '#c9cfdf');
  ctx.strokeStyle = '#c9cfdf';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(x + 156, y - 9, 5, -1.4, 1.4);
  ctx.stroke();
  deskLamp(ctx);
  // The chair, pushed away for tonight
  box(ctx, x + 158, y + 12, 58, 62, 12, '#161c30');
  box(ctx, x + 163, y + 17, 48, 50, 9, '#2b3551');
  box(ctx, x + 184, y + 72, 6, 30, 1, '#0a0e1b');
  box(ctx, x + 156, y + 100, 62, 6, 3, '#0a0e1b');
  for (const from of [160, 187, 214]) disc(ctx, x + from, y + 110, 5, 5, '#05070f');
}

/** A lamp with a long arm, unlit. */
export function deskLamp(ctx: Ctx): void {
  const { x, y } = DESK;
  box(ctx, x + 268, y - 5, 24, 5, 2, '#0a0e1b');
  ctx.strokeStyle = '#c9cfdf';
  ctx.lineWidth = 3;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(x + 281, y - 5);
  ctx.lineTo(x + 286, y - 52);
  ctx.lineTo(x + 262, y - 84);
  ctx.stroke();
  ctx.fillStyle = '#e2655a';
  ctx.beginPath();
  ctx.moveTo(x + 258, y - 92);
  ctx.lineTo(x + 270, y - 86);
  ctx.lineTo(x + 262, y - 60);
  ctx.lineTo(x + 238, y - 72);
  ctx.fill();
  disc(ctx, x + 250, y - 65, 8, 5, '#5d5a55');
}

/** The bulb and the warm light it lays on the wall and the table: the layer that the switch turns off. */
export function lampLight(ctx: Ctx): void {
  const { x, y } = DESK;
  disc(ctx, x + 250, y - 65, 8, 5, '#fff1c4');
  light(ctx, 1118, 412, 170, [255, 196, 120], 0.5);
  light(ctx, 1110, 470, 90, [255, 214, 150], 0.5, 0.24);
}

/** A clothes rail: everything one owns has a hood. */
export function rail(ctx: Ctx): void {
  const [x, y] = [1060, 100];
  for (const from of [x + 10, x + 98]) box(ctx, from, y - 70, 3, 72, 1, '#5d6883');
  box(ctx, x, y, 113, 5, 2, '#8b95ab');
  (['blue', 'violet', 'green', 'pink'] satisfies readonly Look[]).forEach((look, i) => hoodie(ctx, x + 17 + i * 27, y + 5, LOOK_INFO[look].color));
}

function hoodie(ctx: Ctx, x: number, y: number, color: string): void {
  ctx.strokeStyle = '#8b95ab';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(x, y + 1, 4, Math.PI, Math.PI * 2.4);
  ctx.stroke();
  box(ctx, x - 15, y + 17, 9, 74, 4, shade(color, -0.3));
  box(ctx, x + 6, y + 17, 9, 74, 4, shade(color, -0.3));
  box(ctx, x - 11, y + 12, 22, 82, 5, color);
  box(ctx, x - 11, y + 87, 22, 7, 2, shade(color, -0.26));
  box(ctx, x - 7, y + 58, 14, 18, 4, shade(color, -0.17));
  disc(ctx, x, y + 15, 11, 9, shade(color, -0.2));
  disc(ctx, x, y + 17, 6, 5.4, shade(color, -0.5));
  for (const d of [-3, 3]) box(ctx, x + d - 0.7, y + 22, 1.4, 13, 0.5, '#eef1f8');
}

/** The lights are out but for the screen, the lamp and the city: the corners go dark. */
export function dusk(ctx: Ctx, left: number, right: number, bottom: number, glow: Rgb, floor: number, middle: number): void {
  const g = ctx.createRadialGradient(middle, 330, 250, middle, 330, 800);
  g.addColorStop(0, 'rgba(5, 8, 20, 0)');
  g.addColorStop(1, 'rgba(5, 8, 20, 0.5)');
  ctx.fillStyle = g;
  ctx.fillRect(left, 0, right - left, bottom);
  light(ctx, middle - 36, floor + 70, 380, glow, 0.34, 0.3);
}

/** Whoever lives here, from behind, and the sofa in front of them. The sofa's top edge at y = 676. */
export function sofa(ctx: Ctx, dress: Dress, glow: Rgb, bottom: number): void {
  const [x, y, w] = [300, 676, 500];
  at(ctx, 470, 792, 10.4, () => drawPerson(ctx, { id: 'you', name: '', ...dress, at: { x: 0, y: 0 }, facing: { x: 0.12, y: -1 }, mug: false, extra: { kind: 'none', color: '#fff' } }, STILL, true));
  const high = Math.max(150, bottom - y);
  box(ctx, x - 34, y + 34, w + 68, high, 30, '#0d1222');
  const back = ctx.createLinearGradient(0, y, 0, y + 105);
  back.addColorStop(0, '#46547c');
  back.addColorStop(1, '#222b47');
  ctx.save();
  roundedPath(ctx, x, y, w, high + 10, 26);
  ctx.fillStyle = back;
  ctx.fill();
  ctx.restore();
  for (const side of [-1, 1]) box(ctx, side < 0 ? x - 32 : x + w - 22, y + 30, 54, high - 10, 22, '#333f62');
  box(ctx, x + w / 2 - 1.5, y + 14, 3, 120, 1, 'rgba(8, 11, 26, 0.5)');
  // The rim the screen paints on it
  box(ctx, x + 22, y + 1.5, w - 44, 3, 1.5, `rgba(${glow.join(', ')}, 0.6)`);
}

// --- What answers a press, drawn afresh while it moves -----------------------------

export interface CatPose {
  /** The tail, -1..1. */
  readonly sway: number;
  /** Lower than sitting, 0..1: the gathering before it moves. */
  readonly crouch: number;
  /** Turned round to look at you, the mouth open by this much. */
  readonly facing: number | null;
  /** The head up from its sitting, 0..1: it has noticed somebody. */
  readonly lift: number;
}

/** On the back of the sofa. */
export function cat(ctx: Ctx, { sway, crouch, facing, lift }: CatPose): void {
  ctx.save();
  ctx.translate(664, 683);
  ctx.scale(7.4 * (1 + crouch * 0.08), 7.4 * (1 - crouch * 0.18));
  if (facing === null) catFromBehind(ctx, COAT, sway, lift);
  else seatedCat(ctx, COAT, { tail: sway, mouth: facing });
  ctx.restore();
}

/** The one who tidies up here; `dx` how far it has driven, `look` where its eyes are, `shut` how far its lids are down. */
export function robot(ctx: Ctx, dx: number, look: number, shut: number): void {
  at(ctx, 926 + dx, 690, 9, () => drawRobot(ctx, 0, 0, look, shut));
}

/** It has heard every bug. `hop` in pixels off the screen, `squash` flattens it as it takes off and lands, `tilt` puts it on one side to listen. */
export function duck(ctx: Ctx, hop: number, squash: number, tilt: number): void {
  const [x, y] = [DESK.x + 134, DESK.y - 130];
  ctx.save();
  ctx.translate(x, y - hop);
  ctx.rotate(tilt);
  ctx.scale(1 + squash * 0.5, 1 - squash);
  disc(ctx, 0, -7, 11.5, 8, '#ffcf3f');
  disc(ctx, -9, -11, 4, 3.4, '#ffcf3f');
  disc(ctx, -1, -6, 5.6, 3.6, '#f2b52c');
  disc(ctx, 7, -18, 7.2, 7, '#ffcf3f');
  box(ctx, 12.6, -18.6, 8, 4, 1.8, '#ff8a3c');
  disc(ctx, 9.4, -20, 1.3, 1.5, '#1b1420');
  ctx.restore();
}

