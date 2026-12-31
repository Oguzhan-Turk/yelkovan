import { HOME_SIGNS } from '../../content/home-signs';
import type { Glance } from '../../team/glance';
import { box, fade, noise, type Ctx, type Rgb } from '../scene/paint';
import { FONT, NEON, drawPlayedFloor, drawWaiting, playedFloors, shine, spill, waitingIn, wallOf } from '../town';

/**
 * The plaza of the team, as it stands across the street: seen through the glass of the balcony.
 * In units of the quay, from the middle of the apartment building; `called`: the name on its roof, null without it, the house
 * stands dark (there is no room server).
 */
const WARM: Rgb = [255, 190, 96];
const STOREY = 11.6;
export const PLAZA = { x: -65.6, half: 27, floors: 8, ground: 14.5 } as const;
const COLUMNS = [-22.4, -15.6, -8.8, 8.8, 15.6, 22.4] as const;

/** `glance`: who is really in there. Nobody else is ever seen at its windows. The picture stands still, so they do as well. */
export function drawPlaza(ctx: Ctx, called: string | null, glance: Glance | null = null): void {
  const lit = called !== null;
  const { x, half, floors, ground } = PLAZA;
  const wall = ground + floors * STOREY;
  ctx.save();
  ctx.translate(x, 0);
  wallOf(ctx, 0, half, wall, '#2c4a78', '#182a52');
  // Pilasters give it its height
  for (const at of [-half, -5.6, 3.8, half - 1.8]) box(ctx, at, -wall, 1.8, wall - ground, 0, 'rgba(120, 156, 214, 0.13)');
  box(ctx, -3.4, -wall + 3, 6.8, wall - ground - 3, 0.5, '#101b3a');
  for (let y = -wall + 6; y < -ground - 1; y += 3.9) box(ctx, -2.8, y, 5.6, 0.3, 0, 'rgba(120, 156, 214, 0.16)');
  for (let floor = 0; floor < floors; floor++) {
    const top = -wall + 3.4 + floor * STOREY;
    box(ctx, -half, top + STOREY - 2.2, half * 2, 0.6, 0, 'rgba(8, 12, 32, 0.32)');
    COLUMNS.forEach((at, i) => {
      box(ctx, at - 2.9, top - 0.4, 5.8, 7.6, 0.4, '#101b3a');
      const on = lit && noise(floor * 7 + i, 212) < [0.2, 0.42, 0.3, 0.94, 0.5, 0.94, 0.45, 0.8][floor]! * (glance ? 0.35 : 1);
      const cold = noise(floor, i + 230) < 0.2;
      box(ctx, at - 2.5, top, 5, 6.8, 0.2, on ? (cold ? '#a9d2ff' : '#ffd98a') : '#1a2a55');
      if (!on) {
        ctx.fillStyle = 'rgba(190, 206, 255, 0.08)';
        ctx.beginPath();
        ctx.moveTo(at - 2.5, top + 4.4);
        ctx.lineTo(at + 1, top);
        ctx.lineTo(at + 2.2, top);
        ctx.lineTo(at - 2.5, top + 6);
        ctx.fill();
      }
      box(ctx, at - 0.2, top, 0.4, 6.8, 0, on ? 'rgba(92, 56, 24, 0.5)' : '#101b3a');
      box(ctx, at - 3.4, top + 6.9, 6.8, 0.9, 0.2, on ? '#ffe3a6' : '#3d5f92');
    });
  }
  if (lit) {
    const cabin = -wall + 3.4 + 5 * STOREY - 1;
    shine(ctx, 0, cabin + 4, 11, WARM, 0.45);
    box(ctx, -2.5, cabin, 5, 8.6, 0.4, '#ffe9b0');
    box(ctx, -0.15, cabin, 0.3, 8.6, 0, '#b98d3a');
  }
  box(ctx, -half - 1.2, -wall - 2.4, half * 2 + 2.4, 3.4, 0.6, '#3d5f92');
  box(ctx, -half - 1.2, -wall - 2.4, half * 2 + 2.4, 0.9, 0.4, '#5f86bd');
  if (glance) for (const played of playedFloors(glance)) drawPlayedFloor(ctx, played, glance.live, 0, true);
  lobby(ctx, lit, glance);
  roofSign(ctx, wall, called);
  ctx.restore();
}

function lobby(ctx: Ctx, lit: boolean, glance: Glance | null): void {
  const { half, ground } = PLAZA;
  const isAnybodyIn = lit && waitingIn(glance).front.length > 0;
  const panes = [[-half + 2.6, 16.6], [half - 19.2, 16.6]] as const;
  box(ctx, -half - 0.7, -ground - 0.6, half * 2 + 1.4, 1.6, 0.3, '#3d5f92');
  for (const [from, w] of panes) {
    box(ctx, from - 0.6, -11, w + 1.2, 9.6, 0.4, '#101b3a');
    const pane = ctx.createLinearGradient(0, -10.4, 0, -2);
    pane.addColorStop(0, isAnybodyIn ? '#fff3c8' : lit ? '#ffe2a0' : '#1a2a55');
    pane.addColorStop(1, isAnybodyIn ? '#ffcb78' : lit ? '#f0ab55' : '#15234a');
    ctx.fillStyle = pane;
    ctx.fillRect(from, -10.4, w, 8.4);
  }
  if (lit) drawWaiting(ctx, glance, 0, true);
  for (const [from, w] of panes) {
    for (const at of [from + w / 3, from + (w * 2) / 3]) box(ctx, at - 0.2, -10.4, 0.4, 8.4, 0, lit ? 'rgba(92, 56, 24, 0.55)' : '#101b3a');
    box(ctx, from - 1, -1.8, w + 2, 1, 0.2, lit ? '#ffe3a6' : '#3d5f92');
  }
  box(ctx, -5.8, -11.4, 11.6, 11.4, 0.5, '#101b3a');
  for (const d of [-1, 1]) box(ctx, d * 2.5 - 2.25, -10.4, 4.5, 10.4, 0.2, lit ? '#ffdf9a' : '#22376a');
  for (const d of [-1, 1]) box(ctx, d * 0.8 - 0.2, -5.6, 0.4, 2, 0.2, '#8a5a2c');
  if (!lit) return;
  shine(ctx, 0, -5, 22, WARM, 0.5);
  for (const at of [-16, 16]) shine(ctx, at, -6, 15, WARM, isAnybodyIn ? 0.55 : 0.3);
  spill(ctx, 0, 0, 5, 5, 0.9);
}

function roofSign(ctx: Ctx, wall: number, called: string | null): void {
  const lit = called !== null;
  const name = (called ?? HOME_SIGNS.names.plaza).toLocaleUpperCase('tr');
  const foot = -wall - 2.4;
  const half = PLAZA.half - 0.6;
  for (const at of [-19, -6.5, 6.5, 19]) box(ctx, at - 0.35, foot - 3.4, 0.7, 3.6, 0, '#1a2a50');
  box(ctx, -half, foot - 13, half * 2, 10, 1, '#101b3a');
  if (lit) for (const at of [-14, 14]) shine(ctx, at, foot - 8, 24, NEON, 0.2);
  ctx.save();
  if (!lit) fade(ctx, 0.35);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `800 7px ${FONT}`;
  ctx.font = `800 ${Math.min(7.2, (7 * (half * 2 - 4)) / ctx.measureText(name).width)}px ${FONT}`;
  ctx.fillStyle = lit ? '#c4f0ff' : '#6f7fa8';
  ctx.fillText(name, 0, foot - 7.7);
  ctx.restore();
}
