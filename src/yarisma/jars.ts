import type { Who } from '../ornek-salon/data';
import { INK } from '../ornek-salon/hall';
import { box, disc, type Ctx } from '../ui/scene/paint';
import { softGlow } from '../ui/team-art/light';
import { BRASS, face } from './art';
import { BALLOONS, FILLS, balloon, kernel, snowman, type Fill } from './fills';

/**
 * The shelf of docs/kelime-oyunu.md §16: five jars of one set, in front of the tower whose booth gets one of them. A dart at a
 * jar is a wish; the jar with the most is lifted out of the row and its lid comes loose. What a booth had the last time is
 * gone, and its jar stands there empty. Only the team that waits sees it. (0, 0) is the middle of the foot of a jar.
 */
export const JAR = { w: 46, h: 60, step: 58 } as const;
export interface JarLook {
  /** Used up: this one cannot be wished for. */
  readonly empty?: boolean;
  /** 0..1: it has the most darts, and is out of the row. */
  readonly up?: number;
  /** 0..1 under the pointer. */
  readonly near?: number;
  readonly time?: number;
}

function glass(ctx: Ctx, g = 0): void {
  ctx.beginPath();
  ctx.moveTo(-16 - g, -50 - g);
  ctx.bezierCurveTo(-16 - g, -45, -22 - g, -45, -22 - g, -38);
  ctx.lineTo(-22 - g, -7);
  ctx.quadraticCurveTo(-22 - g, g, -14, g);
  ctx.lineTo(14, g);
  ctx.quadraticCurveTo(22 + g, g, 22 + g, -7);
  ctx.lineTo(22 + g, -38);
  ctx.bezierCurveTo(22 + g, -45, 16 + g, -45, 16 + g, -50 - g);
  ctx.closePath();
}
const curve = (ctx: Ctx, ink: string, width: number, path: () => void): void => { ctx.strokeStyle = ink; ctx.lineWidth = width; ctx.lineCap = 'round'; ctx.beginPath(); path(); ctx.stroke(); };

function duck(ctx: Ctx, x: number, y: number, turn: number): void {
  ctx.save(); ctx.translate(x, y); ctx.rotate(turn);
  disc(ctx, 0, 0, 9.4, 6.6, '#a8740c'); disc(ctx, 0, 0, 8, 5.4, '#ffd24a');
  disc(ctx, 5, -7, 6, 5.8, '#a8740c'); disc(ctx, 5, -7, 4.8, 4.6, '#ffdc68');
  box(ctx, 8.4, -7.6, 5.4, 3, 1.5, '#ff8a2e'); disc(ctx, 6, -8.4, 1, 1.2, INK); disc(ctx, -2, -0.6, 3.6, 2.2, '#eab22c');
  ctx.restore();
}
/** Cats are a liquid. */
function pouredCat(ctx: Ctx, time: number): void {
  const [fur, dark, pale] = ['#e8954a', '#c06f2c', '#fff0dc'];
  const breath = Math.sin(time * 1.6) * 0.8;
  ctx.fillStyle = fur; ctx.fillRect(-24, -33 - breath, 48, 40);
  for (const d of [-1, 1]) {
    ctx.fillStyle = dark; ctx.beginPath(); ctx.moveTo(d * 4, -32 - breath); ctx.lineTo(d * 13.5, -45 - breath); ctx.lineTo(d * 18, -30 - breath); ctx.fill();
    ctx.fillStyle = '#ffb9a0'; ctx.beginPath(); ctx.moveTo(d * 8, -33 - breath); ctx.lineTo(d * 13, -41 - breath); ctx.lineTo(d * 15, -32 - breath); ctx.fill();
  }
  disc(ctx, 0, -32 - breath, 21, 6, fur);
  for (const x of [-5, 0, 5]) box(ctx, x - 1.2, -37 - breath, 2.4, 7, 1.2, dark);
  for (const [x, y] of [[-22, -14], [22, -11], [-22, -5]] as const) box(ctx, x - 6, y, 12, 3, 1.5, dark);
  // The face, flat against the glass
  disc(ctx, 0, -20 - breath, 10, 6.6, pale);
  for (const d of [-1, 1]) {
    curve(ctx, INK, 2, () => ctx.arc(d * 10, -27 - breath, 3.4, 0.15, Math.PI - 0.15));
    curve(ctx, 'rgba(34, 28, 48, 0.55)', 1, () => { ctx.moveTo(d * 9, -20); ctx.lineTo(d * 19, -22); ctx.moveTo(d * 9, -18); ctx.lineTo(d * 19, -17); });
    curve(ctx, INK, 1.5, () => ctx.arc(d * 2.4, -20 - breath, 2.4, 0.1, Math.PI - 0.1));
  }
  disc(ctx, 0, -22.4 - breath, 2.2, 1.6, '#e0605a');
  // And one paw
  disc(ctx, 9, -7, 7.4, 6, pale); disc(ctx, 9, -5.4, 3, 2.3, '#ff9d92'); for (const x of [-4.4, 0, 4.4]) disc(ctx, 9 + x, -9.6 - (x ? 0 : 0.9), 1.4, 1.3, '#ff9d92');
}
function inside(ctx: Ctx, what: Fill, time: number): void {
  if (what === 'water') {
    const y = -34 + Math.sin(time * 2) * 0.6;
    const g = ctx.createLinearGradient(0, y, 0, 0); g.addColorStop(0, '#6fc6ff'); g.addColorStop(1, '#2f69b8');
    ctx.fillStyle = g; ctx.fillRect(-24, y, 48, 40);
    duck(ctx, -1, y - 2, Math.sin(time * 1.4) * 0.1);
    ctx.fillStyle = 'rgba(111, 198, 255, 0.72)'; ctx.fillRect(-24, y + 1, 48, 6); disc(ctx, 0, y + 1, 23, 1.6, '#c9ecff');
    for (const [x, d, r] of [[-12, 9, 2], [10, 16, 1.6], [13, 5, 1.2]] as const) disc(ctx, x, y + 32 - ((time * 6 + d * 3) % 26), r, r, 'rgba(230, 247, 255, 0.8)');
  } else if (what === 'popcorn') {
    ctx.fillStyle = '#d8a64e'; ctx.fillRect(-24, -34, 48, 40);
    for (let q = 0; q < 26; q++) { const row = Math.floor(q / 5); kernel(ctx, -20 + (q % 5) * 10 + (row % 2) * 4, -2 - row * 8, 6.6, q); }
  } else if (what === 'balloons') {
    for (const [x, y, r, c] of [[-10, -11, 12.5, 0], [12, -12, 12, 2], [1, -33, 12.5, 1], [-17, -31, 7, 3], [19, -31, 7, 5]] as const) balloon(ctx, x, y + Math.sin(time * 1.3 + c) * 0.8, r, BALLOONS[c]);
  } else if (what === 'snow') {
    ctx.fillStyle = '#31456e'; ctx.fillRect(-24, -52, 48, 56);
    snowman(ctx, 1, -5, 0.62);
    disc(ctx, 0, 1, 26, 9, '#8fa8cc'); disc(ctx, 0, 2.4, 26, 9, '#ffffff');
    for (let q = 0; q < 9; q++) disc(ctx, -18 + ((q * 13) % 37), -46 + ((time * (5 + (q % 3) * 2) + q * 11) % 42), 1.5, 1.5, '#ffffff');
  } else pouredCat(ctx, time);
}
/** What is left when it has all been used: large and pale enough to be told from one another at the size of the game. */
function rest(ctx: Ctx, what: Fill): void {
  // The glass is dimmed, what is left in it is not
  ctx.save();
  ctx.globalAlpha = Math.min(1, ctx.globalAlpha / 0.72);
  if (what === 'water') {
    disc(ctx, -1, -4, 18, 6, '#4f9fe0'); disc(ctx, -5, -5.5, 9, 2.4, '#c9ecff');
    for (const [x, y, r] of [[-11, -20, 3.4], [10, -30, 3], [13, -15, 2.4]] as const) { disc(ctx, x, y, r, r * 1.35, '#8fd0ff'); disc(ctx, x - r * 0.35, y - r * 0.5, r * 0.3, r * 0.4, '#ffffff'); }
  } else if (what === 'popcorn') {
    kernel(ctx, -8, -8, 9, 1); kernel(ctx, 10, -6, 6.6, 3);
    for (const [x, y] of [[2, -2], [17, -2]] as const) disc(ctx, x, y, 3, 2.3, '#f0b445');
  } else if (what === 'balloons') {
    curve(ctx, '#ffffff', 1.8, () => { ctx.moveTo(4, -5); ctx.bezierCurveTo(16, -2, 2, -20, 15, -26); });
    ctx.save(); ctx.translate(-4, -8); ctx.rotate(0.4);
    disc(ctx, 0, 0, 14, 6.4, BALLOONS[0]); disc(ctx, -4, -2, 6, 1.8, 'rgba(255, 255, 255, 0.6)'); box(ctx, 11, -2, 9, 4, 2, BALLOONS[0]);
    ctx.restore();
  } else if (what === 'snow') {
    disc(ctx, 0, -3, 20, 4.6, '#dcebff'); disc(ctx, -6, -4, 8, 2, '#ffffff');
    ctx.fillStyle = '#ff8a2e'; ctx.beginPath(); ctx.moveTo(-14, -15); ctx.lineTo(12, -7); ctx.lineTo(-13, -5); ctx.fill();
    for (const [x, y] of [[9, -16], [14, -22]] as const) { disc(ctx, x, y, 3.6, 3.6, '#e8f0ff'); disc(ctx, x, y, 2.4, 2.4, INK); }
  } else {
    for (const [x, y, a] of [[-9, -9, 0.4], [7, -7, -0.6], [10, -21, 1.3]] as const)
      for (const d of [0, 1, 2]) curve(ctx, '#ffd9ae', 2.2, () => ctx.arc(x + d * 2.6 - 2.6, y + d * 1.2, 6, a, a + 2));
  }
  ctx.restore();
}
function lid(ctx: Ctx): void {
  box(ctx, -20, -8, 40, 11, 3.5, INK);
  box(ctx, -18, -6.4, 36, 8, 2.5, BRASS); box(ctx, -18, -6.4, 36, 2.6, 1.3, '#f3dcae');
  for (let x = -15; x <= 15; x += 5) box(ctx, x - 0.6, -3.4, 1.2, 4.4, 0.6, 'rgba(60, 36, 12, 0.4)');
}
export function jar(ctx: Ctx, what: Fill, x: number, y: number, { empty = false, up = 0, near = 0, time = 0 }: JarLook = {}): void {
  ctx.save();
  disc(ctx, x, y + 0.5, 23, 3, 'rgba(6, 3, 14, 0.45)');
  if (up > 0) softGlow(ctx, x, y - 34, 52, [255, 226, 170], 0.85 * up);
  ctx.translate(x, y - up * 7 - near * 2);
  if (empty) ctx.globalAlpha = 0.72;
  glass(ctx, 2.6); ctx.fillStyle = INK; ctx.fill();
  ctx.save(); glass(ctx); ctx.clip();
  ctx.fillStyle = empty ? '#352f50' : '#453d66'; ctx.fillRect(-24, -54, 48, 58);
  if (empty) rest(ctx, what); else inside(ctx, what, time);
  // Thick at the foot, and lit from above like everything on this stage
  ctx.fillStyle = 'rgba(214, 236, 255, 0.28)'; ctx.fillRect(-24, -3, 48, 4);
  const g = ctx.createLinearGradient(-22, 0, 22, 0); g.addColorStop(0, 'rgba(20, 14, 40, 0.28)'); g.addColorStop(0.25, 'rgba(20, 14, 40, 0)'); g.addColorStop(0.75, 'rgba(20, 14, 40, 0)'); g.addColorStop(1, 'rgba(20, 14, 40, 0.34)');
  ctx.fillStyle = g; ctx.fillRect(-24, -54, 48, 58);
  ctx.restore();
  box(ctx, -17.5, -38, 3.6, 22, 1.8, 'rgba(255, 255, 255, 0.72)'); box(ctx, -17.5, -13, 3.6, 4, 1.8, 'rgba(255, 255, 255, 0.55)');
  ctx.save(); ctx.translate(up * 3, -50 - up * 6); ctx.rotate(up * 0.2 + (up > 0.9 ? Math.sin(time * 9) * 0.03 : 0)); lid(ctx); ctx.restore();
  ctx.restore();
}

/** Who has thrown a dart at it: up to eight, in two rows. */
function wishers(ctx: Ctx, names: readonly Who[], x: number, y: number): void {
  const n = names.length;
  const across = n <= 3 ? n : Math.ceil(n / 2);
  const r = n <= 3 ? 8 : 6.2;
  const pitch = Math.min(18, 50 / Math.max(1, across));
  names.forEach((name, k) => { const row = Math.floor(k / across); const here = Math.min(across, n - row * across); face(ctx, name, x + ((k % across) - (here - 1) / 2) * pitch, y + (n <= 3 ? 0 : row * 14 - 7), r); });
}
export interface ShelfLook {
  readonly votes: Readonly<Record<Fill, readonly Who[]>>;
  readonly barred: readonly Fill[];
  readonly over?: Fill | null;
  readonly time?: number;
  /** It has left for its booth: the place under it stays. */
  readonly gone?: Fill | null;
  /** One jar that rattles (`turn`, about its foot) or hops (`lift`, in pixels). */
  readonly move?: { readonly of: Fill; readonly turn?: number; readonly lift?: number } | null;
}
/** (x, y): the middle of the plank the jars stand on. */
export function jarShelf(ctx: Ctx, x: number, y: number, { votes, barred, over = null, time = 0, gone = null, move = null }: ShelfLook): void {
  const half = (FILLS.length * JAR.step) / 2 + 4;
  const most = Math.max(1, ...FILLS.map((f) => votes[f].length));
  disc(ctx, x, y + 42, half, 4, 'rgba(6, 3, 14, 0.5)');
  for (const d of [-1, 1]) { disc(ctx, x + d * (half - 26), y + 36, 7.5, 7.5, INK); disc(ctx, x + d * (half - 26), y + 36, 3.2, 3.2, BRASS); }
  box(ctx, x - half - 2.5, y - 3, half * 2 + 5, 39, 6, INK);
  box(ctx, x - half, y - 0.5, half * 2, 34, 5, '#6d4a30');
  box(ctx, x - half, y - 0.5, half * 2, 6, 3, '#b98455'); box(ctx, x - half + 2, y - 0.5, half * 2 - 4, 1.8, 0.9, '#f0c990');
  FILLS.forEach((what, i) => {
    const px = x + (i - (FILLS.length - 1) / 2) * JAR.step;
    box(ctx, px - 27, y + 8, 54, 23, 5, 'rgba(20, 10, 14, 0.42)');
    const empty = barred.includes(what);
    if (gone !== what) {
      ctx.save();
      if (move?.of === what) { ctx.translate(px, y + 2 - (move.lift ?? 0)); ctx.rotate(move.turn ?? 0); ctx.translate(-px, -y - 2); }
      jar(ctx, what, px, y + 2, { empty, up: !empty && votes[what].length === most ? 1 : 0, near: over === what && !empty ? 1 : 0, time: time + i });
      ctx.restore();
    }
    wishers(ctx, votes[what], px, y + 19.5);
  });
}
