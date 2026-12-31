import { drawCatFigure, type CatCoatId } from '../ui/team-art/cats';
import { box, disc, noise, shade, type Ctx } from '../ui/scene/paint';
import { INK } from '../ornek-salon/hall';

/** What the other team may have the booth filled with. It ends nothing and hides nothing that counts. */
export const FILLS = ['water', 'popcorn', 'balloons', 'snow', 'cats'] as const;
export type Fill = (typeof FILLS)[number];
const BALLOONS = ['#ff6f91', '#ffd24a', '#5fd3a8', '#a78bff', '#ff9a4a', '#5cc8ff'] as const;
/** Not the black and white one: that one is on the forbidden card. */
const COATS: readonly CatCoatId[] = ['alaca', 'karamel', 'tekir'];

const stroke = (ctx: Ctx, ink: string, width: number, path: () => void): void => { ctx.strokeStyle = ink; ctx.lineWidth = width; ctx.lineCap = 'round'; ctx.beginPath(); path(); ctx.stroke(); };
export function kernel(ctx: Ctx, x: number, y: number, r: number, n: number): void {
  const a = noise(n, 3) * 6;
  const puffs = [0, 1, 2, 3].map((q) => ({ x: x + Math.cos(a + q * 1.6) * r * 0.55, y: y + Math.sin(a + q * 1.6) * r * 0.5 }));
  for (const p of puffs) disc(ctx, p.x, p.y, r * 0.68, r * 0.64, '#b98a3a');
  for (const p of puffs) disc(ctx, p.x, p.y, r * 0.56, r * 0.52, n % 3 ? '#fff4d2' : '#ffe6a3');
  disc(ctx, x, y, r * 0.24, r * 0.2, '#e0a848');
}
export function balloon(ctx: Ctx, x: number, y: number, r: number, color: string): void {
  ctx.fillStyle = shade(color, -0.35); ctx.beginPath(); ctx.moveTo(x, y + r * 0.95); ctx.lineTo(x - r * 0.2, y + r * 1.3); ctx.lineTo(x + r * 0.2, y + r * 1.3); ctx.fill();
  disc(ctx, x, y, r + 1.4, r * 1.12 + 1.4, shade(color, -0.5));
  disc(ctx, x, y, r, r * 1.12, color);
  ctx.save(); ctx.translate(x - r * 0.36, y - r * 0.45); ctx.rotate(-0.6); disc(ctx, 0, 0, r * 0.15, r * 0.3, 'rgba(255, 255, 255, 0.75)'); ctx.restore();
}
export function snowman(ctx: Ctx, x: number, y: number, k: number): void {
  for (const [dy, r] of [[-13, 15], [-37, 11]] as const) { disc(ctx, x, y + dy * k, (r + 1.6) * k, (r + 1.6) * k, '#7f95b8'); disc(ctx, x, y + dy * k, r * k, r * k, '#ffffff'); }
  for (const d of [-1, 1]) disc(ctx, x + d * 4 * k, y - 39 * k, 1.7 * k, 2 * k, INK);
  ctx.fillStyle = '#ff8a2e'; ctx.beginPath(); ctx.moveTo(x, y - 37 * k); ctx.lineTo(x + 11 * k, y - 34 * k); ctx.lineTo(x, y - 33.5 * k); ctx.fill();
  box(ctx, x - 11 * k, y - 29 * k, 22 * k, 5 * k, 2.5 * k, '#ff5a45'); box(ctx, x + 4 * k, y - 28 * k, 5 * k, 13 * k, 2 * k, '#ff5a45');
  box(ctx, x - 9 * k, y - 50 * k, 18 * k, 4 * k, 1.5 * k, INK); box(ctx, x - 6 * k, y - 60 * k, 12 * k, 11 * k, 2 * k, INK);
}
export function kitty(ctx: Ctx, coat: CatCoatId, x: number, y: number, k: number, time: number, pose: 'sit' | 'loaf' = 'sit', flip = 1): void {
  ctx.save(); ctx.translate(x, y); ctx.scale(k * flip, k); drawCatFigure(ctx, coat, pose, time, { calm: true }); ctx.restore();
}
export { COATS, BALLOONS };

/** One wrong word is a third of all a booth takes (`soak` in the rules of the show). */
const STEP = 0.21;
const clamp = (v: number): number => Math.min(1, Math.max(0, v));
/** How far whoever sits in there is carried up, in pixels of a booth `h` high: they swim, wade, are pushed down, or sit. */
export function carried(kind: Fill, level: number, h: number, time: number): number {
  if (kind === 'water') return Math.min(h * 0.3, Math.max(0, level * h - 14)) + (level > 0.1 ? Math.sin(time * 2.6) * 2 : 0);
  if (kind === 'popcorn') return h * 0.36 * level;
  if (kind === 'snow') return h * 0.34 * level;
  if (kind === 'balloons') return -h * 0.5 * clamp((level - STEP) / (2 * STEP)) * 0.62;
  return 0;
}
/** What they have on because of it. (x, eyes): the middle of their face, on `k` times the size of a figure. */
export function dressed(ctx: Ctx, kind: Fill, level: number, x: number, eyes: number, k: number, time: number): void {
  ctx.save(); ctx.translate(x, eyes); ctx.scale(k, k);
  if (kind === 'popcorn' && level > 0.3) {
    // The bucket it came in
    ctx.save(); ctx.translate(-5, -19); ctx.rotate(-0.2);
    ctx.fillStyle = INK; ctx.beginPath(); ctx.moveTo(-13, -23); ctx.lineTo(13, -23); ctx.lineTo(19, 3.4); ctx.lineTo(-19, 3.4); ctx.fill();
    for (let q = 0; q < 5; q++) { ctx.fillStyle = q % 2 ? '#ffffff' : '#ef4f43'; const [a, b] = [-11 + q * 4.4, -16.6 + q * 6.64]; ctx.beginPath(); ctx.moveTo(a, -21); ctx.lineTo(a + 4.6, -21); ctx.lineTo(b + 6.8, 1.4); ctx.lineTo(b, 1.4); ctx.fill(); }
    box(ctx, -19, -1.4, 38, 4.4, 2, INK); box(ctx, -17.6, -0.4, 35.2, 2.6, 1.3, '#ffe9c8');
    ctx.restore();
    kernel(ctx, 14, -17, 4.6, 5);
  } else if (kind === 'snow' && level > 0.3) {
    ctx.save(); ctx.translate(0, -3.5); ctx.rotate(0.04);
    ctx.fillStyle = INK; ctx.beginPath(); ctx.ellipse(0, -13, 22, 20.5, 0, Math.PI, 0); ctx.fill();
    ctx.fillStyle = '#ff5a45'; ctx.beginPath(); ctx.ellipse(0, -13, 20, 18.5, 0, Math.PI, 0); ctx.fill();
    for (const d of [-10, 0, 10]) stroke(ctx, 'rgba(120, 20, 20, 0.3)', 1.6, () => { ctx.moveTo(d, -15); ctx.quadraticCurveTo(d * 0.8, -26, d * 0.3, -30); });
    box(ctx, -23, -17.5, 46, 9, 4.5, INK); box(ctx, -21.4, -16, 42.8, 6, 3, '#fff3e6');
    disc(ctx, 0, -33.5, 6.6, 6.6, INK); disc(ctx, 0, -33.5, 5.2, 5.2, '#ffffff');
    ctx.restore();
    for (const d of [-1, 1]) disc(ctx, d * 12, 5.5, 3.4, 2, 'rgba(255, 90, 80, 0.5)');
    const a = (time * 0.45) % 1;
    disc(ctx, 10 + a * 16, 9 - a * 7, 2.5 + a * 4, 2 + a * 3, `rgba(255, 255, 255, ${0.6 * (1 - a)})`);
  }
  ctx.restore();
}
/** Everything but the water, in front of whoever sits there. (x, y) is the middle of the upper edge of the glass. */
export function heap(ctx: Ctx, kind: Exclude<Fill, 'water'>, x: number, y: number, w: number, h: number, full: number, time: number, pours = false): void {
  // Nothing to see through, so it stops under the eyes: the face is the joke
  const level = full * 0.7;
  const [l, foot] = [x - w / 2, y + h];
  const top = foot - h * level;
  if (kind === 'popcorn') {
    const r = 9.5;
    ctx.fillStyle = '#d8a64e'; ctx.fillRect(l, top + 10, w, foot - top);
    for (let row = 0; top + row * 11 < foot + r; row++) for (let c = 0; c * 15 < w + 16; c++) { const n = row * 31 + c; kernel(ctx, l + c * 15 + (row % 2) * 7 + (noise(n, 1) - 0.5) * 6, top + 6 + row * 11 + (noise(n, 2) - 0.5) * 6 - (row ? 0 : Math.sin(((c * 15) / w) * Math.PI) * 5), r, n); }
    // Now and then one that had not popped yet
    for (let q = 0; q < 3; q++) { const a = (time * 0.55 + q * 0.37) % 1; if (a < 0.5) kernel(ctx, l + [24, 150, 46][q]!, top - Math.sin(a * 2 * Math.PI) * (13 + q * 5), 7, q + 90); }
    if (pours) { for (let q = 0; q < 12; q++) { const a = (time * 1.5 + q / 12) % 1; kernel(ctx, l + w - 24 + (noise(q, 4) - 0.5) * 22 * a, y + 12 + a * (top - y - 6), 6.5, q + 40); } spout(ctx, l + w - 24, y); }
  } else if (kind === 'balloons') {
    // They are light: they come up from below and fill it from the ceiling
    for (let row = Math.ceil(full / STEP - 0.01) - 1; row >= 0; row--) {
      const come = clamp(full / STEP - row);
      for (let c = 0; c < 5; c++) {
        const n = row * 5 + c;
        const [px, py] = [l + 18 + c * 36 + (row % 2 ? 14 : 0) + Math.sin(time * 1.3 + n) * 1.6, y + 18 + row * 25 + (1 - come) * (h + 20) * (1 + noise(n, 3) * 0.4) + Math.cos(time * 1.7 + n) * 1.6];
        stroke(ctx, 'rgba(240, 236, 255, 0.7)', 1.2, () => { ctx.moveTo(px, py + 24); ctx.quadraticCurveTo(px + Math.sin(time * 1.5 + n) * 5, py + 34, px + Math.sin(time * 1.1 + n) * 4, py + 44 + (n % 3) * 4); });
        balloon(ctx, px, py, 19, BALLOONS[(n * 5 + row) % BALLOONS.length]!);
      }
    }
  } else if (kind === 'snow') {
    const bank = (px: number): number => top + 9 + Math.sin(px * 0.045 + 1) * 5 + Math.sin(px * 0.11) * 2 - Math.abs(px / w - 0.5) * 26 * Math.min(1, full / STEP);
    ctx.beginPath(); ctx.moveTo(l, foot); for (let px = 0; px <= w + 4; px += 5) ctx.lineTo(l + px, bank(px)); ctx.lineTo(l + w, foot); ctx.closePath();
    const g = ctx.createLinearGradient(0, top, 0, foot); g.addColorStop(0, '#ffffff'); g.addColorStop(1, '#b9cdea'); ctx.fillStyle = g; ctx.fill();
    ctx.strokeStyle = '#8fa8cc'; ctx.lineWidth = 1.6; ctx.stroke();
    if (full > 0.5) snowman(ctx, l + w - 27, bank(w - 27) + 12, 0.95);
    for (let q = 0; q < (pours ? 60 : 22); q++) { const a = (time * (0.12 + noise(q, 5) * 0.1) * (pours ? 3 : 1) + noise(q, 6)) % 1; disc(ctx, l + noise(q, 7) * w + Math.sin(time + q) * 5, y + a * (h - 6), 1.6 + noise(q, 8) * 1.8, 1.6 + noise(q, 8) * 1.8, 'rgba(255, 255, 255, 0.95)'); }
  }
}
/** Where it comes in. */
function spout(ctx: Ctx, x: number, y: number): void {
  box(ctx, x - 10, y + 6, 20, 9, 3, INK); box(ctx, x - 8, y + 6, 16, 7, 2, '#c79a4b');
}
/** The paper somebody of the other team has scribbled on with a mouse: as crooked as that is. */
export function scribble(ctx: Ctx, k: number): void {
  ctx.save(); ctx.scale(k, k); ctx.lineJoin = 'round';
  const pen = (...q: readonly (readonly [number, number])[]): void => stroke(ctx, '#23304d', 3.2, () => { q.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py))); });
  pen([-34, 6], [-30, -10], [-8, -13], [14, -12], [20, 2], [16, 12], [-10, 13], [-32, 10], [-35, 4]);
  pen([-28, 11], [-30, 30]); pen([-17, 13], [-16, 31]); pen([2, 13], [3, 29]); pen([13, 11], [16, 31]);
  pen([13, -11], [22, -29], [37, -28], [46, -17], [41, -9], [28, -10], [20, 0]);
  pen([23, -28], [17, -47], [25, -44], [28, -29]); pen([30, -29], [31, -49], [38, -44], [35, -28]);
  pen([-34, 0], [-45, -4], [-47, 9]);
  stroke(ctx, '#23304d', 4, () => { ctx.moveTo(32, -20); ctx.lineTo(32.5, -19.5); });
  pen([38, -13], [43, -14]);
  ctx.restore();
}
