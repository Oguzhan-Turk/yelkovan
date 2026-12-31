import { CAT_AT, COAT, FLOOR_H, HOUSE, KEEPER_AT, SEA_COAT, burningWindow, drawHouse, drawRoof } from '../panorama';
import { sittingCat } from '../scene/cat';
import { drawCharacter } from '../scene/character';
import { LENS, rock, tower } from '../scene/lighthouse';
import { box, disc, drawIcon, noise, type Ctx, type Rgb } from '../scene/paint';
import type { Dress } from '../scene/wardrobe';
import { SANS } from '../team-art/text';
import { CLOCK_TOWER, drawClock, drawClockTower } from '../town';
import { at, light } from './light';

/**
 * Every game as a small model on the unit, and none of them only for show: the building keeps a
 * window lit for each night of the run, the tower flies today's flag and tells the date and the
 * time, and what is not finished is still being printed.
 */
export const CASE = { w: 110, h: 158 } as const;
const MID = CASE.w / 2;
const GROUND = CASE.h - 12;
const WARM: Rgb = [255, 196, 110];
/** A stopped moment for the little figures; they do not move on the shelf. */
const STILL = 7.3;

/** Today's shift: open, played, or walked out of. */
export interface Day {
  /** An icon for what tonight brings. */
  readonly sign: readonly string[];
  /** Spent from the moment it is started, whether it was seen through or not. */
  readonly state: 'open' | 'played' | 'abandoned';
}

/** What of the player and of the day the models show. */
export interface Facts {
  /** Windows of the building that were left on, from the street up: floor and column. */
  readonly windows: readonly { readonly floor: number; readonly column: number }[];
  readonly dress: Dress;
  readonly day: Day;
  /** The day of the month on the calendar, and the time of the clock. */
  readonly date: number;
  readonly now: Date;
}

export function officeModel(ctx: Ctx, { windows, dress }: Facts): void {
  box(ctx, 6, GROUND - 6, CASE.w - 12, 7, 2, '#39466f');
  box(ctx, 6, GROUND - 6, CASE.w - 12, 2, 1, '#5a69a4');
  at(ctx, MID, GROUND - 5, 1.62, () => {
    drawRoof(ctx);
    drawHouse(ctx, 1);
    for (const { floor, column } of windows) {
      const [x, y] = [column * 12.6, -HOUSE.wall + 5 + floor * FLOOR_H];
      burningWindow(ctx, x, y);
      box(ctx, x - 5.4, y + 8.5, 10.8, 1.2, 0.3, '#ffe6ac');
      light(ctx, x, y + 4.2, 10, WARM, 0.5);
    }
    for (const r of [22, 11]) light(ctx, 0, -HOUSE.wall + 20.6, r, WARM, 0.55);
    at(ctx, KEEPER_AT.x + 1, KEEPER_AT.y, 0.86, () => drawCharacter(ctx, { at: { x: 0, y: 0 }, facing: { x: 0.42, y: 0.9 }, stride: 0, gait: 0, ...dress, energy: 1, time: STILL, hop: 0, mug: true, working: false, dismay: 0, calm: true }));
    at(ctx, CAT_AT.x + 1, CAT_AT.y, 0.76, () => sittingCat(ctx, COAT, STILL, true));
  });
}

/**
 * The day's flag, in the tower's own measure and far larger than a flag on that tower would be:
 * it has to be read off a shelf. Up as long as the shift is open, hanging once it has been
 * started; a light is on at the top and in the windows once it was seen through.
 */
function flag(ctx: Ctx, { sign, state }: Day): void {
  const { x, wall } = CLOCK_TOWER;
  const top = -wall - 31;
  box(ctx, x - 0.55, top, 1.1, 20, 0.4, '#e0c88a');
  if (state === 'open') {
    const [long, high] = [27, 18];
    const steps = [0, 0.2, 0.4, 0.6, 0.8, 1];
    const wave = (k: number): number => Math.sin(k * 3) * 1.6 * k;
    ctx.fillStyle = '#ff7a5c';
    ctx.beginPath();
    for (const k of steps) ctx.lineTo(x + 0.4 + k * long, top + 1 + wave(k));
    for (const k of [...steps].reverse()) ctx.lineTo(x + 0.4 + k * long, top + 1 + high + wave(k));
    ctx.fill();
    drawIcon(ctx, sign, x + 0.4 + long / 2, top + 1 + high / 2 + wave(0.5), 15, '#fff6e6', 2.6);
  } else {
    // Nobody hauls it up any more tonight: it hangs at the foot of the pole
    ctx.fillStyle = '#c25f47';
    ctx.beginPath();
    ctx.moveTo(x + 0.3, top + 10);
    ctx.quadraticCurveTo(x + 8, top + 11.6, x + 6.6, top + 17);
    ctx.quadraticCurveTo(x + 9, top + 23, x + 5.6, top + 27);
    ctx.quadraticCurveTo(x + 3.6, top + 23, x + 2.6, top + 25);
    ctx.quadraticCurveTo(x + 0.6, top + 21, x + 0.3, top + 17);
    ctx.fill();
  }
  const isSeen = state === 'played';
  disc(ctx, x, top, 2.2, 2.2, isSeen ? '#fff1c4' : state === 'open' ? '#e0c88a' : '#6d6788');
  if (!isSeen) return;
  light(ctx, x, top, 14, WARM, 1);
  for (const y of [-23, -15]) {
    box(ctx, x - 1.4, y - 0.3, 2.8, 5, 1.2, '#ffe6ac');
    light(ctx, x, y + 2.2, 9, WARM, 0.8);
  }
}

export function dailyModel(ctx: Ctx, { day, date, now }: Facts): void {
  for (const [x, w, tall] of [[8, 20, 34], [74, 18, 44], [90, 15, 30]] as const) {
    box(ctx, x, GROUND - tall, w, tall, 1, '#2c2459');
    for (let i = 0; i < 6; i++) if (noise(x, i) < 0.6) box(ctx, x + 3 + (i % 2) * 7, GROUND - tall + 5 + Math.floor(i / 2) * 9, 4, 5, 0.5, '#ffcf7a');
  }
  box(ctx, 6, GROUND - 6, CASE.w - 12, 7, 2, '#4a3a78');
  box(ctx, 6, GROUND - 6, CASE.w - 12, 2, 1, '#7a62b4');
  at(ctx, 43 - CLOCK_TOWER.x * 1.72, GROUND - 5, 1.72, () => {
    drawClockTower(ctx);
    drawClock(ctx, now, 1);
    flag(ctx, day);
  });
  // The day itself, to be torn off when it is over
  at(ctx, 81, GROUND - 24, 1, () => {
    ctx.rotate(0.05);
    box(ctx, -15, -16, 32, 36, 3, 'rgba(8, 5, 24, 0.5)');
    box(ctx, -16, -18, 32, 36, 3, '#fdf6e0');
    box(ctx, -16, -18, 32, 9, 3, '#e2655a');
    ctx.fillStyle = '#2b1a5c';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `900 21px ${SANS}`;
    ctx.fillText(String(date), 0, 5.5);
  });
}

export function lighthouseModel(ctx: Ctx): void {
  const lens = { x: 60, y: 45 };
  for (const [up, down, alpha] of [[-26, 14, 0.34], [-15, 4, 0.6]] as const) {
    const g = ctx.createLinearGradient(lens.x, 0, 0, 0);
    g.addColorStop(0, `rgba(255, 236, 180, ${alpha * 1.5})`);
    g.addColorStop(1, 'rgba(255, 236, 180, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(lens.x, lens.y - 2);
    ctx.lineTo(0, lens.y + up);
    ctx.lineTo(0, lens.y + down);
    ctx.lineTo(lens.x, lens.y + 2);
    ctx.fill();
  }
  ctx.fillStyle = '#2b6a80';
  ctx.fillRect(6, GROUND - 26, CASE.w - 12, 27);
  at(ctx, lens.x, lens.y, 3.05, () => {
    ctx.translate(-LENS.x, -LENS.y);
    for (let i = 0; i < 9; i++) rock(ctx, LENS.x - 13 + i * 3.3, 31.4 + noise(i, 3), 3, i + 40);
    tower(ctx);
  });
  at(ctx, 94, GROUND - 25, 1.4, () => sittingCat(ctx, SEA_COAT, 2, true));
  light(ctx, lens.x, lens.y, 40, [255, 228, 164], 1);
  // The sea is resin, cut where the glass begins
  const sea = ctx.createLinearGradient(0, GROUND - 20, 0, GROUND);
  sea.addColorStop(0, 'rgba(70, 160, 178, 0.92)');
  sea.addColorStop(1, 'rgba(18, 62, 92, 0.98)');
  ctx.fillStyle = sea;
  ctx.beginPath();
  ctx.moveTo(6, GROUND + 1);
  for (let x = 6; x <= CASE.w - 6; x += 2) ctx.lineTo(x, GROUND - 17 - Math.abs(Math.sin(x / 9)) * 4);
  ctx.lineTo(CASE.w - 6, GROUND + 1);
  ctx.fill();
  ctx.strokeStyle = 'rgba(232, 248, 250, 0.75)';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  for (let x = 6; x <= CASE.w - 6; x += 2) ctx.lineTo(x, GROUND - 17 - Math.abs(Math.sin(x / 9)) * 4);
  ctx.stroke();
}

/** A printer at work: an island, as far as it has got. */
export function trialModel(ctx: Ctx): void {
  box(ctx, 14, GROUND - 5, CASE.w - 28, 6, 2, '#1a2034');
  for (const x of [18, CASE.w - 24]) box(ctx, x, 26, 6, GROUND - 30, 1, '#39435f');
  box(ctx, 14, 22, CASE.w - 28, 8, 2, '#46537a');
  box(ctx, 26, GROUND - 13, CASE.w - 52, 6, 1.5, '#0a0e1b');
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, GROUND - 58, CASE.w, 46);
  ctx.clip();
  disc(ctx, MID, GROUND - 12, 29, 17, '#6fd0a8');
  disc(ctx, MID - 2, GROUND - 26, 19, 9, '#8fe6c0');
  box(ctx, MID + 2, GROUND - 74, 11, 46, 1, '#a6f2d2');
  for (let y = GROUND - 58; y < GROUND - 12; y += 3) box(ctx, y < GROUND - 35 ? MID + 2 : MID - 25, y, y < GROUND - 35 ? 11 : 50, 1, 0, 'rgba(10, 60, 48, 0.4)');
  ctx.restore();
  // What it is going to be
  ctx.strokeStyle = 'rgba(166, 242, 210, 0.6)';
  ctx.lineWidth = 1.2;
  ctx.setLineDash([3, 3]);
  ctx.beginPath();
  ctx.moveTo(MID + 2, GROUND - 59);
  ctx.lineTo(MID + 2, GROUND - 76);
  ctx.lineTo(MID + 7.5, GROUND - 86);
  ctx.lineTo(MID + 13, GROUND - 76);
  ctx.lineTo(MID + 13, GROUND - 59);
  ctx.stroke();
  ctx.setLineDash([]);
  box(ctx, 22, GROUND - 81, CASE.w - 44, 4, 1, '#5d6883');
  box(ctx, MID - 1, GROUND - 88, 17, 17, 2, '#e2655a');
  ctx.fillStyle = '#d9b05a';
  ctx.beginPath();
  ctx.moveTo(MID + 3, GROUND - 71);
  ctx.lineTo(MID + 12, GROUND - 71);
  ctx.lineTo(MID + 7.5, GROUND - 60);
  ctx.fill();
  light(ctx, MID + 7, GROUND - 59, 18, [140, 255, 200], 1);
}

/** One model, upper left corner at the origin, on its foot; the picked one is lit. */
export function drawModel(ctx: Ctx, paint: (ctx: Ctx, facts: Facts) => void, facts: Facts, glow: Rgb, isPicked: boolean): void {
  const { w, h } = CASE;
  if (isPicked) light(ctx, MID, h * 0.5, 125, glow, 0.75);
  box(ctx, -4, h - 3, w + 8, 6, 3, 'rgba(3, 5, 12, 0.6)');
  paint(ctx, facts);
  if (isPicked) light(ctx, MID, GROUND, 74, glow, 0.5, 0.4);
  box(ctx, 0, GROUND, w, 12, 3, '#5a4038');
  box(ctx, 0, GROUND, w, 3, 1.5, '#96705a');
  // A strip of light in the foot, for the one that is in
  box(ctx, 22, GROUND + 5.5, w - 44, 3, 1.5, isPicked ? '#fff3d9' : '#33262a');
  if (isPicked) light(ctx, MID, GROUND + 7, 40, glow, 0.9, 0.4);
}
