import { crest, marked } from '../ornek-salon/crest';
import { TINT, playerOf, type Side, type Who } from '../ornek-salon/data';
import { INK, type Figure } from '../ornek-salon/hall';
import { BODY } from '../ornek-salon/plan';
import { box, disc, hexToRgb, shade, type Ctx } from '../ui/scene/paint';
import { softGlow } from '../ui/team-art/light';
import { SANS, write } from '../ui/team-art/text';
import { BRASS, cup, line, person, sunglasses, type Fame } from './art';
import { DESK_FRONT, DESK_TOP, FLOOR, TIERS, lowered, near, noteAt, plateOf, rackAt, seatAt, tierOf, type Seat } from './seats';

/**
 * Where a team sits, as one piece of the set: a tower with the booth on top, three curved rows that grow towards us, and
 * the score in its foot, standing on the floor of the stage. It has as many floors as the team needs: nobody sees an
 * empty chair, and a small team has a low tower.
 */
export interface Sitter extends Fame {
  readonly name: Who;
  /** Nobody, only their chair: a free place, or one that an imaginary team does not fill. */
  readonly empty?: boolean;
  readonly pose?: Figure['pose'];
  /** Darts they still have. Only our own are shown: sixteen little racks would be noise. */
  readonly darts?: number;
  readonly own?: boolean;
  /** 0..1: on the way under the desk. */
  readonly sink?: number;
  /** Not at their desk: on the stage. */
  readonly gone?: boolean;
  /** Not there at all, having left: their chair stands empty and their plate is dim. */
  readonly away?: boolean;
  /** Pixels the rack of darts is shaking to the side. */
  readonly sway?: number;
  /** Has just arrived: their chair is still seen around them, and their plate lights up. */
  readonly chair?: boolean;
  readonly lit?: boolean;
}
export { lowered };

function curve(ctx: Ctx, x: number, half: number, y: number, to: 1 | -1 = 1, first = true): void {
  for (let i = 0; i <= 16; i++) { const u = to * (i / 8 - 1); const [px, py] = [x + u * half, y + near(u)]; if (!i && first) ctx.moveTo(px, py); else ctx.lineTo(px, py); }
}
function band(ctx: Ctx, x: number, half: number, y: number, h: number, fill: string | CanvasGradient, below = half): void {
  ctx.beginPath();
  curve(ctx, x, half, y);
  curve(ctx, x, below, y + h, -1, false);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}
/** Round, so its middle has the light. */
function round(ctx: Ctx, x: number, half: number, color: string, dark: number, light: number): CanvasGradient {
  const g = ctx.createLinearGradient(x - half, 0, x + half, 0);
  g.addColorStop(0, shade(color, dark));
  g.addColorStop(0.5, shade(color, light));
  g.addColorStop(1, shade(color, dark));
  return g;
}
/** A tube of light along the edge. */
function tube(ctx: Ctx, x: number, half: number, y: number, color: string): void {
  ctx.save();
  ctx.shadowColor = color; ctx.shadowBlur = 14 * ctx.getTransform().a;
  ctx.beginPath(); curve(ctx, x, half, y); ctx.strokeStyle = color; ctx.lineWidth = 4; ctx.lineCap = 'round'; ctx.stroke();
  ctx.restore();
  ctx.beginPath(); curve(ctx, x, half, y); ctx.strokeStyle = shade(color, 0.65); ctx.lineWidth = 1.8; ctx.stroke();
}
function wall(ctx: Ctx, x: number, color: string, down: number): void {
  const [l, r, top, foot] = [x - 100, x + 100, 150 + down, FLOOR - 12];
  const g = ctx.createLinearGradient(l, 0, r, 0);
  for (const [at, s] of [[0, -0.84], [0.5, -0.6], [1, -0.84]] as const) g.addColorStop(at, shade(color, s));
  ctx.fillStyle = INK; ctx.fillRect(l - 4, top, r - l + 8, foot - top);
  ctx.fillStyle = g; ctx.fillRect(l, top, r - l, foot - top);
  for (let k = 1; k < 10; k++) { ctx.fillStyle = 'rgba(0, 0, 0, 0.22)'; ctx.fillRect(l + k * 20 - 1, top, 2, foot - top); ctx.fillStyle = 'rgba(255, 255, 255, 0.05)'; ctx.fillRect(l + k * 20 + 1, top, 1, foot - top); }
}
/** One small stand with what somebody has left to throw. */
function rack(ctx: Ctx, x: number, y: number, n: number): void {
  for (let i = 0; i < n; i++) { ctx.save(); ctx.translate(x + (i - (n - 1) / 2) * 5.4, y - 6); ctx.rotate((i - (n - 1) / 2) * 0.16); line(ctx, INK, 4.4, [0, 4], [0, -9]); line(ctx, '#e9d6ae', 2.4, [0, 4], [0, -9]); ctx.translate(0, -8); ctx.scale(1, -1); cup(ctx, 0.62); ctx.restore(); }
  box(ctx, x - 9.5, y - 7, 19, 11, 3, INK);
  box(ctx, x - 8, y - 5.6, 16, 8.4, 2, BRASS);
  box(ctx, x - 8, y - 5.6, 16, 2.4, 1, '#efcf90');
}
function note(ctx: Ctx, x: number, y: number, turn: number, k: number): void {
  ctx.save();
  ctx.translate(x, y); ctx.rotate(turn); ctx.scale(k, k);
  box(ctx, -18, -8, 38, 19, 1, 'rgba(0, 0, 0, 0.4)');
  box(ctx, -19, -9.5, 38, 19, 1, '#fff3c4');
  write(ctx, 'BEN', 0, -4, { size: 7.4, fill: INK, align: 'center', weight: 800, family: SANS });
  write(ctx, 'BASTIM', 0, 4.2, { size: 8.6, fill: '#c0322a', align: 'center', weight: 800, family: SANS });
  ctx.restore();
}
/** The back of a chair that nobody sits on. */
function chair(ctx: Ctx, x: number, y: number, k: number, color: string): void {
  box(ctx, x - 17 * k, y - 55 * k, 34 * k, 40 * k, 9 * k, INK);
  box(ctx, x - 14.5 * k, y - 52.5 * k, 29 * k, 36 * k, 7 * k, shade(color, -0.55));
  box(ctx, x - 9 * k, y - 46 * k, 18 * k, 3 * k, 1.5 * k, 'rgba(255, 255, 255, 0.14)');
}
function tier(ctx: Ctx, side: Side, x: number, i: number, sitters: readonly Sitter[]): void {
  const color = TINT[side];
  const { half, k, feet } = TIERS[i]!;
  const n = sitters.length;
  const seats: readonly Seat[] = sitters.map((_, q) => seatAt(x, i, q, n));
  const top = feet - DESK_TOP;
  // Light behind them, so that nobody sinks into the wall
  softGlow(ctx, x, feet - 52, half * 1.15, hexToRgb(color), 0.34);
  sitters.forEach((s, q) => {
    const { x: px, y, desk } = seats[q]!;
    if (s.empty) { chair(ctx, px, y, k, color); return; }
    if (s.away) { chair(ctx, px, y, k, color); return; }
    if (s.gone) return;
    const low = s.sink ?? 0;
    ctx.save();
    // On the way down only what is over the desk is seen
    if (low > 0) { ctx.beginPath(); ctx.rect(px - 70, 0, 140, desk + 2); ctx.clip(); }
    if (s.own) softGlow(ctx, px, y - 52 + low * 78, 62, [255, 232, 170], 0.85);
    if (s.chair) chair(ctx, px, y + low * 78, k * 1.15, color);
    person(ctx, s.name, px, y + low * 78, k, s.pose);
    if (s.shades) sunglasses(ctx, px, y + low * 78 - (s.pose?.hop ?? 0) * BODY * k, k, s.pose?.facing?.x ?? 0);
    ctx.restore();
  });
  // The front: a drum with seams, and dark where the heads of the next row are
  band(ctx, x, half + 5, top + 8, DESK_FRONT + 3, INK, half + 3);
  band(ctx, x, half + 2, top + 9, DESK_FRONT, round(ctx, x, half, color, -0.72, -0.26));
  for (let q = -4; q <= 4; q++) { const u = Math.sin((q / 5) * (Math.PI / 2)); const sx = x + u * half; line(ctx, 'rgba(0, 0, 0, 0.2)', 1.5, [sx, top + 12 + near(u)], [sx, top + 7 + DESK_FRONT + near(u)]); }
  const under = ctx.createLinearGradient(0, top + 22, 0, top + DESK_FRONT + 14);
  under.addColorStop(0, 'rgba(8, 5, 18, 0)'); under.addColorStop(1, 'rgba(8, 5, 18, 0.5)');
  band(ctx, x, half + 2, top + 22, DESK_FRONT - 13, under);
  // The top they lean on
  band(ctx, x, half + 7, top - 5, 16, INK, half + 8);
  band(ctx, x, half + 4, top - 3, 8, round(ctx, x, half, '#f3dcae', -0.3, 0.12), half + 5);
  band(ctx, x, half + 5, top + 4.4, 4.6, round(ctx, x, half, '#b98455', -0.45, 0.05));
  tube(ctx, x, half + 1, top + 12.5, color);
  sitters.forEach((s, q) => {
    const seat = seats[q]!;
    if (s.empty) return;
    if (s.own ? s.darts !== undefined : s.darts) { const at = rackAt(side, seat); rack(ctx, at.x + (s.sway ?? 0), at.y, s.darts!); }
    const plate = plateOf(i, seat, n);
    box(ctx, plate.x - 1.5, plate.y - 0.5, plate.w + 3, plate.h + 3, 5, 'rgba(0, 0, 0, 0.55)');
    if (s.lit) softGlow(ctx, seat.x, plate.y + plate.h / 2, plate.w * 0.8, [255, 222, 140], 0.95);
    box(ctx, plate.x, plate.y, plate.w, plate.h, 4, s.lit ? '#ffcf6b' : s.own ? '#fff8e6' : '#120f1c');
    ctx.save();
    if (s.away) ctx.globalAlpha *= 0.45;
    write(ctx, playerOf(s.name).name, seat.x, plate.y + 10.8, { size: 13.5 + i * 0.4, fill: s.own || s.lit ? INK : shade(color, 0.42), align: 'center', weight: 700, family: SANS, maxWidth: plate.w - 6 });
    ctx.restore();
    for (let z = 0; z < Math.min(3, s.notes ?? 0); z++) { const at = noteAt(side, seat, z); note(ctx, at.x, at.y, z % 2 ? 0.1 : -0.12, 0.8); }
  });
}
function foot(ctx: Ctx, side: Side, x: number, found: number, all: number): void {
  const color = TINT[side];
  const [half, top] = [TIERS[2].half, TIERS[2].feet + 28];
  band(ctx, x, half + 5, top, 112, INK);
  band(ctx, x, half + 2, top, 108, round(ctx, x, half, color, -0.86, -0.62));
  band(ctx, x, half + 6, top + 98, 13, round(ctx, x, half, '#b98455', -0.5, 0));
  band(ctx, x, half + 6, top + 98, 4, round(ctx, x, half, '#f3dcae', -0.35, 0.05));
  // Their animal as a lit sign, and a lamp for every word
  const [nx, ny] = [x - 62, top + 58];
  const alone = marked() === 'none';
  if (!alone) {
  softGlow(ctx, nx, ny, 56, hexToRgb(color), 0.75);
  disc(ctx, nx, ny, 33, 33, INK); disc(ctx, nx, ny, 30, 30, shade(color, 0.35)); disc(ctx, nx, ny, 26, 26, color);
  crest(ctx, side, nx, ny + 1, 17, INK, shade(color, 0.6));
  }
  for (let i = 0; i < all; i++) {
    const r = Math.floor(i / 5);
    // Nothing beside them: they are larger, and in the middle
    const n = r ? all - 5 : 5;
    const lx = alone ? x + ((i % 5) - (n - 1) / 2) * 35 : x - 11 + (i % 5) * 24 + (r ? 12 : 0);
    const k = alone ? 1.32 : 1;
    const ly = top + (alone ? 34 : 41) + r * (alone ? 34 : 27) + near((lx - x) / half) * 0.6;
    if (i < found) softGlow(ctx, lx, ly, 20 * k, hexToRgb(color), 1);
    disc(ctx, lx, ly, 10.4 * k, 10.4 * k, BRASS); disc(ctx, lx, ly, 8 * k, 8 * k, i < found ? shade(color, 0.3) : '#0d0b16');
    disc(ctx, lx - 2.5, ly - 3, 2.6, 2, i < found ? '#ffffff' : 'rgba(255, 255, 255, 0.22)');
  }
}
/** Rows from the back to the front. The booth is drawn over its top by whoever calls. */
export function stand(ctx: Ctx, side: Side, x: number, rows: readonly (readonly Sitter[])[], found: number, all: number): void {
  const color = TINT[side];
  softGlow(ctx, x, FLOOR + 14, 190, hexToRgb(color), 0.3);
  ctx.save(); ctx.translate(x, FLOOR); ctx.scale(1, 0.14); disc(ctx, 0, 0, 124, 124, 'rgba(6, 3, 14, 0.6)'); ctx.restore();
  wall(ctx, x, color, lowered(rows.length));
  const front = rows.length - 1;
  rows.forEach((sitters, i) => { if (i < front) tier(ctx, side, x, tierOf(rows.length, i), sitters); });
  foot(ctx, side, x, found, all);
  tier(ctx, side, x, 2, rows[front]!);
}
/** What carries the booth. */
export function ledge(ctx: Ctx, side: Side, x: number, y: number): void {
  box(ctx, x - 101, y, 202, 9, 3, INK);
  box(ctx, x - 99, y + 1.5, 198, 5.5, 2, '#f3dcae');
  for (let k = 0; k < 11; k++) { const lx = x - 90 + k * 18; softGlow(ctx, lx, y + 11, 9, [255, 220, 140], 0.8); disc(ctx, lx, y + 11, 3, 3, k % 2 ? '#fff0c0' : TINT[side]); }
}
