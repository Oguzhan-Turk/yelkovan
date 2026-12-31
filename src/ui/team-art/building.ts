import { FONT, box, clamp01, disc, fade, mixRgb, noise, ramp, rgba, type Ctx, type Rgb } from '../scene/paint';
import { SITTING, drawOwl, glance, type Plumage } from './owl';
import { softGlow } from './light';
import { outfitOf, type Dress } from '../scene/wardrobe';
import { drawPerson } from './people';
import { STATUS_LOOK, type FloorStatus } from './status';
import { SANS, fit, write } from './text';

export interface BuildingPerson extends Dress {
  readonly id: string;
}

export interface RoofState {
  /** On the sign. */
  readonly name: string;
  /** Coats of the spectators, who sit on the railing. */
  readonly owls: readonly Plumage[];
  /** 0 midnight .. 1 sunrise. */
  readonly night: number;
  readonly calm?: boolean;
}

/** The buildings here are 100 units wide around x = 0; the pavement is y = 0 and up is negative. */
const LEFT = -50;
/** Where the edge of the roof is for whoever draws one. */
export const ROOF_LINE = -24.6;

const SKY_TOP: readonly Rgb[] = [[7, 10, 26], [11, 15, 40], [44, 40, 92], [96, 108, 176]];
const SKY_LOW: readonly Rgb[] = [[22, 32, 72], [34, 40, 92], [150, 82, 116], [255, 186, 122]];

/** The street at night, and the city behind it: `side` units to either side, `top` above the pavement. */
export function drawCity(ctx: Ctx, side: number, top: number, night: number): void {
  const sky = ctx.createLinearGradient(0, -top, 0, 0);
  sky.addColorStop(0, rgba(ramp(SKY_TOP, night)));
  sky.addColorStop(1, rgba(ramp(SKY_LOW, night)));
  ctx.fillStyle = sky;
  ctx.fillRect(-side, -top, side * 2, top);
  // Moon on its way down, or the first light
  if (night < 0.75) {
    const x = Math.min(side - 9, 64);
    const y = -top + 13 + night * top * 0.3;
    softGlow(ctx, x, y, 24, [190, 205, 255], 0.2);
    disc(ctx, x, y, 5, 5, '#f4efd8');
    disc(ctx, x + 2.3, y - 1.1, 4.5, 4.5, rgba(ramp(SKY_TOP, night)));
  } else {
    softGlow(ctx, -side * 0.55, -12, 70, [255, 214, 140], 0.75);
  }
  const rows: readonly { readonly step: number; readonly low: number; readonly high: number; readonly from: Rgb; readonly to: Rgb }[] = [
    { step: 11, low: 0.28, high: 0.42, from: [17, 24, 48], to: [122, 92, 128] },
    { step: 14, low: 0.16, high: 0.34, from: [13, 19, 37], to: [84, 66, 102] },
    { step: 17, low: 0.08, high: 0.22, from: [18, 26, 48], to: [54, 48, 82] },
  ];
  rows.forEach(({ step, low, high, from, to }, row) => {
    const wall = rgba(mixRgb(from, to, clamp01(night * 1.2 - 0.2)));
    const pane = rgba(mixRgb(from, [255, 255, 255], 0.06));
    for (let i = Math.floor(-side / step) - 1; i * step < side; i++) {
      const x = i * step + row * 4;
      const w = step * (0.82 + noise(i, 80 + row) * 0.12);
      const h = Math.min(top * 0.78, 150) * (low + noise(i, 70 + row) * high);
      ctx.fillStyle = wall;
      ctx.fillRect(x, -h, w, h);
      if (noise(i, 90 + row) > 0.6) ctx.fillRect(x + w * 0.3, -h - 2.6, w * 0.28, 2.7);
      if (noise(i, 95 + row) > 0.75) ctx.fillRect(x + w * 0.7, -h - 5, 0.5, 5);
      for (let y = -h + 2.4; y < -3; y += 4.4) {
        for (let k = 0; k < 3; k++) {
          // Nearly everybody sleeps
          const awake = noise(i * 13 + k, y + row * 7) > 0.965;
          ctx.fillStyle = awake ? 'rgba(255, 206, 122, 0.75)' : pane;
          ctx.fillRect(x + w * (0.16 + k * 0.27), y, w * 0.14, 2.1);
        }
      }
    }
  });
  const haze = ctx.createLinearGradient(0, -34, 0, 0);
  haze.addColorStop(0, rgba(ramp(SKY_LOW, night), 0));
  haze.addColorStop(1, rgba(ramp(SKY_LOW, night), 0.55));
  ctx.fillStyle = haze;
  ctx.fillRect(-side, -34, side * 2, 34);
  // Ground, with the things every city has under it
  ctx.fillStyle = '#1a1a26';
  ctx.fillRect(-side, 0, side * 2, 40);
  for (let i = 0; i < 90; i++) disc(ctx, (noise(i, 31) - 0.5) * side * 2, 4 + noise(i, 32) * 20, 0.4 + noise(i, 33) * 1.1, 0.3 + noise(i, 34) * 0.6, i % 3 ? '#242433' : '#12121b');
  for (const [y, c, w] of [[9, '#2f3a4e', 2.2], [16.5, '#3a2f33', 1.6]] as const) {
    ctx.fillStyle = c;
    ctx.fillRect(-side, y, side * 2, w);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.07)';
    ctx.fillRect(-side, y + 0.2, side * 2, 0.4);
  }
  ctx.fillStyle = '#39435f';
  ctx.fillRect(-side, 0, side * 2, 1.7);
  ctx.fillStyle = '#55618a';
  ctx.fillRect(-side, 0, side * 2, 0.5);
}

export function drawTwinkle(ctx: Ctx, side: number, top: number, night: number, time: number, calm: boolean): void {
  const strength = clamp01(1 - night * 1.4);
  if (strength === 0) return;
  for (let i = 0; i < 46; i++) {
    const r = 0.18 + noise(i, 63) * 0.3;
    const light = 0.35 + noise(i, 64) * 0.6 * (0.7 + 0.3 * Math.sin(time * (0.6 + noise(i, 65)) + i));
    disc(ctx, (noise(i, 61) - 0.5) * side * 2, -top + noise(i, 62) * top * 0.42, r, r, `rgba(222, 230, 255, ${light * strength})`);
  }
  if (calm) return;
  // A shooting star every now and then, for whoever is looking
  const cycle = time % 17;
  if (cycle < 0.7) {
    const p = cycle / 0.7;
    const x = -side * 0.7 + (Math.floor(time / 17) % 3) * side * 0.4 + p * 26;
    const y = -top + 8 + p * 9;
    ctx.strokeStyle = `rgba(255, 255, 255, ${Math.sin(p * Math.PI) * strength})`;
    ctx.lineWidth = 0.4;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x - 7, y - 2.4);
    ctx.stroke();
  }
}

export function drawRoof(ctx: Ctx, { owls, night, name, calm = false }: RoofState, time: number): void {
  const y = ROOF_LINE;
  // Water tank on legs
  for (const x of [-38, -28.6]) box(ctx, x, y - 6, 1, 6, 0, '#3c4a75');
  box(ctx, -39.6, y - 14.6, 13.6, 9, 1.4, '#51618f');
  for (const dy of [2, 4.4, 6.8]) box(ctx, -39.6, y - 14.6 + dy, 13.6, 0.4, 0, 'rgba(8, 12, 26, 0.35)');
  ctx.fillStyle = '#6b7cae';
  ctx.beginPath();
  ctx.moveTo(-41, y - 14.4);
  ctx.lineTo(-32.8, y - 18);
  ctx.lineTo(-24.6, y - 14.4);
  ctx.fill();
  // Lift house with the antenna
  box(ctx, 34, y - 8, 16, 8, 0.6, '#3c4a75');
  box(ctx, 33.2, y - 8.8, 17.6, 1.5, 0.5, '#6f81b5');
  box(ctx, 44.6, y - 18.6, 0.6, 10, 0, '#6f81b5');
  for (const [dy, w] of [[-16.5, 5], [-14.2, 3.4]] as const) box(ctx, 44.9 - w / 2, y + dy, w, 0.45, 0.2, '#6f81b5');
  const blink = calm ? 0.8 : clamp01(Math.sin(time * 1.8) * 1.6);
  softGlow(ctx, 44.9, y - 18.8, 4.5, [255, 90, 80], 0.7 * blink);
  disc(ctx, 44.9, y - 18.8, 0.7, 0.7, blink > 0.3 ? '#ff8a83' : '#7a2f33');

  // Sign letters on a frame, lit from below
  for (const x of [-15, 0, 15, 27]) box(ctx, x, y - 13, 0.6, 13, 0, '#3c4a75');
  box(ctx, -20, y - 12.4, 51, 0.8, 0.3, '#4a5a8a');
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  softGlow(ctx, 5.4, y - 16, 34, [255, 188, 92], 0.2 * (1 - night * 0.6));
  ctx.restore();
  // Long names get smaller letters before they lose any
  const wide = fit(ctx, name, `800 6.6px ${SANS}`, 200).width;
  write(ctx, name, 5.4, y - 16.2, { size: Math.max(4.2, Math.min(6.6, (6.6 * 52) / wide)), fill: '#ffd98a', align: 'center', weight: 800, maxWidth: 53, outline: '#3a2a16' });

  // Railing, and those who own it
  for (let x = LEFT + 1; x <= 50; x += 7) box(ctx, x, y - 3.4, 0.45, 3.4, 0, '#7f91c4');
  box(ctx, LEFT + 0.5, y - 3.8, 99, 0.6, 0.3, '#93a4d6');
  const seats = [-18, -8, 28, 12, -46, 20, 3, -23.5];
  owls.slice(0, seats.length).forEach((plumage, i) => {
    ctx.save();
    ctx.translate(seats[i]!, y - 3.6);
    ctx.scale(0.82, 0.82);
    drawOwl(ctx, plumage, { ...SITTING, ...glance(i * 3, time, calm) });
    ctx.restore();
  });
  if (owls.length > seats.length) {
    box(ctx, 27, y + 3.6, 13, 4.6, 2.3, '#0d1428');
    write(ctx, `+${owls.length - seats.length}`, 33.5, y + 6, { size: 3.4, fill: '#fbe6c8', align: 'center', weight: 800, family: FONT });
  }
}

/** A different shape for every status: lamp, warning, alarm, moon. */
export function statusSign(ctx: Ctx, x: number, y: number, r: number, status: FloorStatus, alpha = 1): void {
  const { ink } = STATUS_LOOK[status];
  ctx.save();
  fade(ctx, ctx.globalAlpha * alpha);
  if (status === 'healthy') {
    disc(ctx, x, y - r * 0.2, r * 0.62, r * 0.62, ink);
    box(ctx, x - r * 0.3, y + r * 0.45, r * 0.6, r * 0.35, r * 0.1, ink);
  } else if (status === 'fallen') {
    ctx.fillStyle = ink;
    ctx.beginPath();
    ctx.arc(x, y, r * 0.8, 0.35, Math.PI * 1.5 + 0.1);
    ctx.quadraticCurveTo(x - r * 0.35, y + r * 0.2, x + r * 0.75, y + r * 0.27);
    ctx.fill();
  } else {
    ctx.fillStyle = ink;
    ctx.beginPath();
    if (status === 'troubled') {
      ctx.moveTo(x, y - r);
      ctx.lineTo(x + r * 1.05, y + r * 0.8);
      ctx.lineTo(x - r * 1.05, y + r * 0.8);
    } else {
      for (let i = 0; i < 8; i++) {
        const a = Math.PI / 8 + (i * Math.PI) / 4;
        ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
      }
    }
    ctx.fill();
    box(ctx, x - r * 0.13, y - r * 0.5, r * 0.26, r * 0.68, r * 0.1, '#0d1428');
    box(ctx, x - r * 0.13, y + r * 0.34, r * 0.26, r * 0.26, r * 0.1, '#0d1428');
  }
  ctx.restore();
}

/** What lies on the floor cannot be seen from outside. */
const behindGlass = (person: BuildingPerson): Dress => ({ ...outfitOf(person), ...(person.wear && { wear: { ...person.wear, pal: null } }) });

export function drawStreet(ctx: Ctx, blackout: boolean, time: number, calm: boolean): void {
  // Street lamp that has its own power and its own moths
  box(ctx, -54.6, -21, 0.8, 21, 0, '#4a587f');
  box(ctx, -55.6, -21.8, 5, 1.1, 0.5, '#6f81b5');
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  softGlow(ctx, -52, -19.6, blackout ? 13 : 10, [255, 224, 160], 0.55);
  const cone = ctx.createLinearGradient(0, -20, 0, 0);
  cone.addColorStop(0, 'rgba(255, 224, 160, 0.26)');
  cone.addColorStop(1, 'rgba(255, 224, 160, 0)');
  ctx.fillStyle = cone;
  ctx.beginPath();
  ctx.moveTo(-53, -20);
  ctx.lineTo(-51, -20);
  ctx.lineTo(-46, 0);
  ctx.lineTo(-58, 0);
  ctx.fill();
  ctx.restore();
  disc(ctx, -52, -20.4, 1.3, 0.7, '#fff1c4');
  if (calm) return;
  for (let i = 0; i < 2; i++) disc(ctx, -52 + Math.sin(time * 3.1 + i * 3) * 2.6, -18.6 + Math.cos(time * 4.3 + i) * 1.6, 0.3, 0.3, '#fff6e6');
}

export function bolt(ctx: Ctx, x: number, y: number, r: number, color: string): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  for (const [dx, dy] of [[0.25, -1], [-0.6, 0.15], [-0.05, 0.15], [-0.25, 1], [0.6, -0.2], [0.05, -0.2]] as const) ctx.lineTo(x + dx * r, y + dy * r);
  ctx.fill();
}

/** Upper half of somebody at a window, waving with both or one arm. Clips at `sill`. */
export function drawWaving(ctx: Ctx, person: BuildingPerson, x: number, sill: number, scale: number, time: number, calm: boolean, side: 1 | -1): void {
  ctx.save();
  ctx.translate(x, sill);
  ctx.scale(scale, scale);
  ctx.beginPath();
  ctx.rect(-12, -30, 24, 30);
  ctx.clip();
  ctx.translate(0, 7.4);
  drawPerson(ctx, { id: person.id, name: '', ...behindGlass(person), holds: side === 1 ? -1 : 1, cheer: side === 1 ? 'right' : 'left', at: { x: 0, y: 0 }, facing: { x: side * 0.15, y: 1 } }, time, calm);
  ctx.restore();
}
