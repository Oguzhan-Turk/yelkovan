import type { Point } from '../../engine';
import type { Tool } from '../../team/things';
import { box, clamp01, disc, fade, mix, roundedPath, type Ctx } from '../scene/paint';
import { softGlow } from './light';
import { along, ease } from './light-map';
import { padlock, star, steam } from './things-art';

/**
 * What each tool does, played by the tool itself on a stage as large as a hand, without a word
 * (docs/game-design-faz-12.md §8): in the morning above its stand, and once when somebody first has it.
 * `t` goes from 0 to 1 through the little play, which begins and ends as a quiet picture.
 */

export const LOOP_S = 2.6;
/** Half the width of the stage, and its height above the point it stands on. */
export const STAGE = { half: 9, h: 11.5 } as const;

const INK = '#0c111c';
const RED = '#ff5f57';
const GREEN = '#45d69a';

/** A station, no more than a screen on a foot: 0 it calls .. 1 it is well. */
function station(ctx: Ctx, x: number, y: number, well: number, beat: number): void {
  box(ctx, x - 0.4, y - 1.4, 0.8, 1.4, 0, '#93a2c6');
  box(ctx, x - 2.2, y - 5, 4.4, 3.8, 0.6, INK);
  box(ctx, x - 1.8, y - 4.6, 3.6, 3, 0.4, well > 0.5 ? GREEN : RED);
  if (well > 0.5) {
    ctx.strokeStyle = INK;
    ctx.lineWidth = 0.55;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x - 0.9, y - 3.1);
    ctx.lineTo(x - 0.2, y - 2.4);
    ctx.lineTo(x + 1, y - 3.9);
    ctx.stroke();
  } else {
    box(ctx, x - 0.25, y - 4.2, 0.5, 1.4, 0.2, '#ffffff');
    disc(ctx, x, y - 2.2, 0.3, 0.3, '#ffffff');
    ctx.strokeStyle = `rgba(255, 95, 87, ${0.7 * beat})`;
    ctx.lineWidth = 0.35;
    ctx.beginPath();
    ctx.arc(x, y - 3.2, 3 + beat, -0.9, 0.9);
    ctx.stroke();
  }
}

/** Somebody, no larger than a pawn. */
function pawn(ctx: Ctx, x: number, y: number, color: string, energy = 1, lean = 0): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(lean);
  box(ctx, -1.3, -3.4, 2.6, 3.4, 1, color);
  disc(ctx, 0, -4.6 + (1 - energy) * 0.7, 1.5, 1.5, '#f0c39b');
  for (const d of [-0.5, 0.5]) {
    if (energy > 0.5) disc(ctx, d, -4.6, 0.22, 0.3, INK);
    else box(ctx, d - 0.3, -4 + (1 - energy) * 0.3, 0.6, 0.2, 0, INK);
  }
  ctx.restore();
}

type Play = (ctx: Ctx, t: number, time: number) => void;

const PLAYS: Readonly<Record<Tool, Play>> = {
  // From here to over there: a call goes across, and what was red is green
  megaphone(ctx, t, time) {
    station(ctx, 6, -0.4, t > 0.62 ? 1 : 0, 0.5 + 0.5 * Math.sin(time * 9));
    pawn(ctx, -7.2, -0.4, '#6fb7ff');
    ctx.fillStyle = '#e8483f';
    ctx.beginPath();
    for (const [x, y] of [[-5.4, -3.6], [-2.6, -5], [-2.6, -1.6], [-5.4, -3]] as const) ctx.lineTo(x, y);
    ctx.fill();
    ctx.lineCap = 'round';
    for (let i = 0; i < 3; i++) {
      const p = clamp01((t - 0.12 - i * 0.1) / 0.42);
      if (p <= 0 || p >= 1) continue;
      ctx.strokeStyle = `rgba(255, 241, 214, ${Math.sin(p * Math.PI)})`;
      ctx.lineWidth = 0.6;
      ctx.beginPath();
      ctx.arc(-4 + p * 5.5, -3.3, 1.4 + p * 1.6, -0.75, 0.75);
      ctx.stroke();
    }
    if (t > 0.62) star(ctx, 8.6, -6, 1.4 * Math.sin(clamp01((t - 0.62) / 0.25) * Math.PI), '#ffffff');
  },
  // A dark window, the fuse goes in, and there is light
  fuse(ctx, t) {
    const lit = t > 0.5 ? 1 : 0;
    const push = ease(t, 0.18, 0.48);
    if (lit) {
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      softGlow(ctx, 3.4, -4.6, 8, [255, 206, 120], 0.8 * (1 - 0.3 * Math.sin(clamp01((t - 0.5) / 0.2) * Math.PI * 3)));
      ctx.restore();
    }
    box(ctx, -0.6, -8.4, 8.2, 7.4, 0.7, INK);
    for (const [x, y] of [[0, -7.8], [3.8, -7.8], [0, -4.4], [3.8, -4.4]] as const) box(ctx, x, y, 3.2, 2.8, 0.3, lit ? '#ffd98a' : '#222b4a');
    box(ctx, -6.4, -7.2, 4, 6.2, 0.7, '#a63a35');
    box(ctx, -5.7, -6.5, 2.6, 4.8, 0.4, '#2a1418');
    const x = mix(-9, -4.4, push);
    box(ctx, x - 0.8, -6, 1.6, 3.8, 0.5, '#fff6dc');
    box(ctx, x - 0.8, -6, 1.6, 0.9, 0.4, '#c59a72');
    box(ctx, x - 0.8, -3.1, 1.6, 0.9, 0.4, '#c59a72');
  },
  // Two who can hardly stand, two cups, two who can
  thermos(ctx, t, time) {
    const first = ease(t, 0.24, 0.34);
    const second = ease(t, 0.56, 0.66);
    pawn(ctx, -6, -0.4, '#7ed0a0', first);
    pawn(ctx, 6, -0.4, '#ff9fc6', second);
    const side = along([[0.02, 0], [0.18, -1], [0.38, -1], [0.52, 1], [0.72, 1], [0.92, 0]], t);
    ctx.save();
    ctx.translate(side * 2.4, -5.8);
    ctx.rotate(side * 0.9);
    box(ctx, -1.2, -2.6, 2.4, 4.6, 0.7, INK);
    box(ctx, -0.95, -1.4, 1.9, 3.1, 0.5, '#2e8a6a');
    box(ctx, -0.9, -2.4, 1.8, 1.1, 0.4, '#e9eef6');
    ctx.restore();
    for (const [d, full] of [[-1, first], [1, second]] as const) {
      const x = d * 3.6;
      box(ctx, x - 1, -2.4, 2, 1.9, 0.4, '#f8f4ea');
      if (full > 0) {
        box(ctx, x - 0.75, -2.2, 1.5, 0.5, 0.2, '#6d4327');
        steam(ctx, -2.6, time, full);
      }
      const pours = d < 0 ? t > 0.2 && t < 0.36 : t > 0.54 && t < 0.7;
      if (pours) box(ctx, x - 0.18, -5, 0.36, 2.8, 0.1, '#8a5a34');
    }
  },
  // It closes over the shelf, and a hand that wants the thing gets nothing but a knock
  lock(ctx, t) {
    box(ctx, -5, -1.4, 10, 1.3, 0.3, '#8a5f49');
    box(ctx, -1.7, -5.2, 3.4, 3.8, 0.6, '#6fb7ff');
    ctx.strokeStyle = '#6fb7ff';
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    ctx.arc(2, -3.4, 0.9, -1.4, 1.4);
    ctx.stroke();
    const down = ease(t, 0.05, 0.28);
    ctx.save();
    ctx.translate(0, mix(-8.4, -1, down) - Math.sin(clamp01((t - 0.28) / 0.1) * Math.PI) * 0.6);
    padlock(ctx, 0.62);
    ctx.restore();
    // Twice it tries
    const reach = along([[0.3, 0], [0.46, 1], [0.54, 0.35], [0.66, 1], [0.76, 0.2], [0.92, 0]], t);
    if (reach > 0.02) {
      const x = mix(10.5, 3.4, reach);
      box(ctx, x, -4.2, 8, 1.9, 0.9, '#5d4a80');
      disc(ctx, x, -3.2, 1.3, 1.2, '#f0c39b');
      const knock = Math.max(0, 1 - Math.min(Math.abs(t - 0.47), Math.abs(t - 0.67)) / 0.05);
      if (knock > 0) star(ctx, 2.6, -4.8, 1.8 * knock, '#ffd98a');
    }
  },
  // Off it goes, much faster than on foot, and the wall is where it was
  chair(ctx, t) {
    box(ctx, 8, -9, 1.3, 9, 0.2, '#5b6a96');
    const x = along([[0.02, -7], [0.14, -7.8], [0.44, 5.2], [0.52, 3.2], [0.9, 2.6]], t);
    const fast = t > 0.16 && t < 0.44;
    if (fast) for (let i = 0; i < 3; i++) box(ctx, x - 5.4 - i * 0.7, -5 + i * 1.6, 2.6, 0.4, 0.2, 'rgba(255, 236, 190, 0.75)');
    ctx.save();
    ctx.translate(x, -0.4);
    ctx.rotate(t > 0.44 ? Math.sin((t - 0.44) * 40) * 0.2 * Math.max(0, 1 - (t - 0.44) / 0.25) : fast ? 0.12 : 0);
    for (const d of [-1.6, 0, 1.6]) disc(ctx, d, 0, 0.5, 0.5, '#d3ddf0');
    box(ctx, -0.3, -1.7, 0.6, 1.5, 0, '#93a2c6');
    box(ctx, -2.2, -5.4, 1.5, 4, 0.6, '#4a62c8');
    box(ctx, -2.2, -2.6, 4.2, 1.3, 0.6, '#6f86e6');
    ctx.translate(0.2, -2.2);
    pawn(ctx, 0, 0, '#6fb7ff', 1, 0);
    ctx.restore();
    if (t > 0.44 && t < 0.75) for (let i = 0; i < 3; i++) star(ctx, x + Math.cos(t * 26 + i * 2.1) * 2.6, -9 + Math.sin(t * 26 + i * 2.1) * 0.7, 0.9 * (1 - (t - 0.44) / 0.31), '#ffd98a');
  },
  // Up on the wall, and the hand of the station's clock has all the time in the world
  clock(ctx, t) {
    const up = ease(t, 0.06, 0.3);
    const hung = up >= 1;
    // One quick turn before, a small step after
    const turn = t < 0.3 ? (t / 0.3) * Math.PI * 3 : Math.PI * 3 + (t - 0.3) * 0.7;
    disc(ctx, 4.6, -4.4, 3.4, 3.4, INK);
    disc(ctx, 4.6, -4.4, 2.9, 2.9, hung ? '#ffe9b8' : '#ffb1aa');
    ctx.save();
    ctx.translate(4.6, -4.4);
    ctx.rotate(turn);
    box(ctx, -0.25, -2.4, 0.5, 2.6, 0.2, INK);
    ctx.restore();
    const y = mix(-0.4, -5, up);
    for (const d of [-1, 1]) disc(ctx, -4.6 + d * 1.5, y - 4.6, 1, 0.8, '#f5b83d');
    disc(ctx, -4.6, y - 2.4, 2.5, 2.5, INK);
    disc(ctx, -4.6, y - 2.4, 2.1, 2.1, '#c98f45');
    disc(ctx, -4.6, y - 2.4, 1.5, 1.5, '#fffaf0');
    box(ctx, -4.75, y - 3.6, 0.3, 1.3, 0.1, INK);
    if (hung) {
      ctx.strokeStyle = 'rgba(255, 217, 138, 0.8)';
      ctx.lineWidth = 0.5;
      ctx.beginPath();
      ctx.arc(-4.6, y - 2.4, 3.1, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (1 - (t - 0.3) / 0.7));
      ctx.stroke();
    }
  },
};
/** The picture that says the most, for those who want nothing to move. */
const STILL: Readonly<Record<Tool, number>> = { megaphone: 0.4, fuse: 0.75, thermos: 0.6, lock: 0.47, chair: 0.36, clock: 0.6 };

/** The stage and what is on it; `at` is the middle of its lower edge. `alive` 0..1: how much of the light it has. */
export function drawToolLoop(ctx: Ctx, tool: Tool, at: Point, scale: number, t: number, { alive, time, calm }: { readonly alive: number; readonly time: number; readonly calm: boolean }): void {
  if (alive <= 0.02) return;
  ctx.save();
  ctx.translate(at.x, at.y);
  ctx.scale(scale, scale);
  fade(ctx, Math.min(1, ctx.globalAlpha * alive));
  ctx.fillStyle = INK;
  ctx.beginPath();
  ctx.moveTo(-1.3, -0.4);
  ctx.lineTo(0, 1.6);
  ctx.lineTo(1.3, -0.4);
  ctx.fill();
  box(ctx, -STAGE.half - 0.5, -STAGE.h - 0.5, STAGE.half * 2 + 1, STAGE.h + 1, 1.8, INK);
  box(ctx, -STAGE.half, -STAGE.h, STAGE.half * 2, STAGE.h, 1.4, '#232d4e');
  roundedPath(ctx, -STAGE.half, -STAGE.h, STAGE.half * 2, STAGE.h, 1.4);
  ctx.clip();
  box(ctx, -STAGE.half, -1, STAGE.half * 2, 1, 0, '#354170');
  ctx.translate(0, -0.7);
  PLAYS[tool](ctx, calm ? STILL[tool] : clamp01(t), calm ? 0.4 : time);
  ctx.restore();
}
