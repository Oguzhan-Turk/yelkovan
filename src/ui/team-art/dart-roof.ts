import type { Point } from '../../engine';
import { drawPortrait } from '../scene/bust';
import { drawFlag } from '../scene/flag';
import { box, clamp01, disc, fade, shade, type Ctx } from '../scene/paint';
import { outfitOf, type Dress } from '../scene/wardrobe';
import { CLOCK_TOWER, drawBell, drawClockTower } from '../town';
import { stuckAt, type DartPlan } from './dart-plan';
import { layer } from './layer';
import { softGlow } from './light';
import { drawConfetti, drawOwnRing, drawPerson } from './people';
import { drawDawn } from './rooftop';
import { SANS, fit, write } from './text';

/**
 * The vote about the flag, on the roof before sunrise (docs/yonetmen.md, "Çatıda ok"): everybody has a dart with their own
 * face, and where it sticks says it all. Drawn from what the view knows; what it means is decided in the room (roof.ts).
 */
export interface DartGuest {
  readonly id: number;
  readonly name: string;
  readonly dress: Dress;
  /** 0: new here, nothing sticks to them. 1: can have the flag. 2: has it. */
  readonly is: 0 | 1 | 2;
  readonly here: boolean;
  readonly own: boolean;
}
export interface SeenDart {
  readonly by: number;
  readonly at: number;
  readonly slot: number;
  /** In the hand of whoever threw it, or where it stuck before. */
  readonly from: Point;
  /** Seconds since it was thrown. */
  readonly age: number;
}
export interface DartRoof {
  readonly plan: DartPlan;
  readonly guests: readonly DartGuest[];
  readonly darts: readonly SeenDart[];
  /** What we are about to throw at. */
  readonly aim: number | null;
  /** Where the mouse is, while our dart is still ours. */
  readonly pointer: Point | null;
  /** Bounced off somebody: whoever has the flag, or is new, or ourselves. */
  readonly bounce: { readonly by: number; readonly at: number; readonly age: number } | null;
  /** Between two: they, and whoever decides. */
  readonly tie: { readonly between: readonly number[]; readonly judge: number } | null;
  /** It has been decided, `age` seconds ago. */
  readonly won: { readonly id: number; readonly age: number } | null;
  /** The flag before, and after. */
  readonly before: Dress | null;
  readonly after: Dress | null;
  /** Whoever has it is not here. */
  readonly low: boolean;
  /** 1..0: what is left of the time. */
  readonly left: number;
  readonly calm: boolean;
}

export const FLIGHT_S = 0.62;
/** What happens once it is decided, in seconds: everything falls silent, the old flag comes down, the new one goes up, the bell. */
export const FINALE = { hush: 1, down: 2.3, up: 4.2, bell: 4.2, still: 7.6 } as const;

const INK = '#1b1630';
const smooth = (t: number): number => { const k = clamp01(t); return k * k * (3 - 2 * k); };
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** From the feet to where a raised hand is, in units of a figure. */
const HAND: Point = { x: 6.2, y: -15.6 };
export const handOf = (plan: DartPlan, spot: Point): Point => ({ x: spot.x + HAND.x * plan.size, y: spot.y + HAND.y * plan.size });
export function stuckPoint(plan: DartPlan, spot: Point, slot: number): Point {
  const { head } = stuckAt(slot);
  return { x: spot.x + head.x * plan.size, y: spot.y + head.y * plan.size };
}

/** A face on a stick with a red cup. `turn`: where the stick points, in radians; the origin is the middle of the face. */
function drawDart(ctx: Ctx, dress: Dress, { x, y }: Point, turn: number, r: number, { golden = false, own = false, short = 1 }: { readonly golden?: boolean; readonly own?: boolean; readonly short?: number } = {}): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.save();
  ctx.rotate(turn);
  const long = r * 2.5 * short;
  box(ctx, 0, -r * 0.2, long, r * 0.4, r * 0.1, INK);
  box(ctx, 0, -r * 0.11, long, r * 0.22, r * 0.05, golden ? '#ffdf85' : '#e9d6ae');
  for (const [grow, ink] of [[1.28, INK], [1, golden ? '#ffb92e' : '#e2453a']] as const) {
    ctx.fillStyle = ink;
    ctx.beginPath();
    ctx.moveTo(long - r * 0.35, -r * 0.16 * grow);
    ctx.quadraticCurveTo(long + r * 0.05, -r * 0.3 * grow, long + r * 0.36, -r * 0.62 * grow);
    ctx.lineTo(long + r * 0.36, r * 0.62 * grow);
    ctx.quadraticCurveTo(long + r * 0.05, r * 0.3 * grow, long - r * 0.35, r * 0.16 * grow);
    ctx.fill();
  }
  ctx.restore();
  if (own || golden) disc(ctx, 0, 0, r * 1.26, r * 1.26, golden ? '#ffc53d' : '#ffffff');
  disc(ctx, 0, 0, r * 1.12, r * 1.12, INK);
  disc(ctx, 0, 0, r, r, shade(dress.hoodie, 0.28));
  drawPortrait(ctx, dress, r);
  ctx.restore();
}

/** Of the way from one point to another: back a little first, then over in an arc, and on until it sticks. */
function onTheWay(from: Point, to: Point, t: number): Point {
  const s = t < 0.2 ? -0.05 * Math.sin((t / 0.2) * Math.PI) : smooth((t - 0.2) / 0.8) * 0.4 + ((t - 0.2) / 0.8) * 0.6;
  const high = Math.min(130, 30 + Math.hypot(to.x - from.x, to.y - from.y) * 0.22);
  return { x: lerp(from.x, to.x, s), y: lerp(from.y, to.y, s) - Math.sin(clamp01(s) * Math.PI) * high };
}

export function drawDartRoof(ctx: Ctx, state: DartRoof, time: number): void {
  const { plan, guests, darts, won, tie, calm } = state;
  const { k, left, w, h, horizon, far, spots, size } = plan;
  const age = won?.age ?? -1;
  const t = calm ? 0 : time;
  const spotOf = new Map(guests.map((g, i) => [g.id, spots[i]!]));
  const dawn = won ? smooth((age - FINALE.down) / 3) : 0;
  // Everything but one falls into the dark, and stays there until the flag is up
  const hush = won ? smooth(age / 0.5) * (1 - smooth((age - FINALE.up) / 1.6)) : 0;

  ctx.save();
  ctx.scale(k, k);
  if (won && !calm) {
    // To the tower and back again: that is where it happens
    const near = smooth((age - FINALE.hush) / 1.1) * (1 - smooth((age - FINALE.bell - 1.1) / 1.6));
    const zoom = 1 + 0.42 * near;
    const flag = { x: plan.tower.x - left, y: plan.tower.y - 60 * plan.tower.size };
    ctx.translate((w / 2 - flag.x) * near * 0.6 + flag.x, flag.y * (1 - near) + Math.min(h * 0.3, flag.y * zoom) * near);
    ctx.scale(zoom, zoom);
    ctx.translate(-flag.x, -flag.y);
  }
  ctx.translate(-left, 0);
  layer(ctx, `darts:${far}:${horizon}:${Math.round(h)}:${Math.round(left)}`, left, 0, w, h, (c) => {
    // The roof of the photo, seen from nearer
    drawDawn(c, far, h, horizon);
  });
  // Before sunrise: the blue hour, and the sun when it is decided
  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  fade(ctx, 1 - dawn);
  const dusk = ctx.createLinearGradient(0, 0, 0, h);
  for (const [at, color] of [[0, '#28305f'], [0.45, '#565a96'], [1, '#4a4a7c']] as const) dusk.addColorStop(at, color);
  ctx.fillStyle = dusk;
  ctx.fillRect(left, -h, w, h * 3);
  ctx.restore();
  if (hush > 0) {
    ctx.save();
    fade(ctx, hush * 0.5);
    ctx.fillStyle = '#10122e';
    ctx.fillRect(left - 20, -h, w + 40, h * 3);
    ctx.restore();
  }

  drawTower(ctx, state, age, t);
  drawBulbs(ctx, plan, t, (1 - dawn * 0.75) * (1 - hush * 0.8));

  const order = guests.map((_, i) => i).sort((a, b) => spots[a]!.y - spots[b]!.y);
  const thrown = new Map(darts.map((d) => [d.by, d]));
  for (const i of order) {
    const guest = guests[i]!;
    const spot = spots[i]!;
    const isWinner = won?.id === guest.id;
    // One brightest place: those between whom it is, the one we aim at, whoever has won
    const lit = won ? (isWinner ? 1 : 1 - hush) : tie ? (tie.between.includes(guest.id) || tie.judge === guest.id ? 1 : 0.25) : guest.is === 1 ? (state.aim === null || state.aim === guest.id ? 1 : 0.62) : 0.55;
    drawPool(ctx, spot, size, lit * (guest.is === 1 || won || tie ? 1 : 0.4), state.aim === guest.id || (isWinner && age < FINALE.up));
    drawGuest(ctx, state, guest, spot, thrown.has(guest.id), t);
    // Whoever is out of the light
    if (lit < 1) shadeOver(ctx, spot, size, (1 - lit) * 0.5);
    drawTag(ctx, guest, spot, plan, lit);
  }

  const r = Math.max(size * 1.5, 9.5);
  const on = (d: SeenDart): boolean => d.age >= FLIGHT_S || calm;
  for (const d of darts) {
    const spot = spotOf.get(d.at);
    const who = guests.find((g) => g.id === d.by);
    if (!spot || !who || !on(d)) continue;
    const { cup } = stuckAt(d.slot);
    const head = stuckPoint(plan, spot, d.slot);
    const end = { x: spot.x + cup.x * size, y: spot.y + cup.y * size };
    // It has only just landed; and when it is decided, those on the winner cannot keep still
    const landed = d.age - FLIGHT_S;
    const sway = calm ? 0 : Math.sin(landed * 34) * 0.3 * Math.exp(-landed * 6) + (won?.id === d.at && age > 0.25 && age < FINALE.hush + 0.3 ? Math.sin(time * 46 + d.slot) * 0.12 : 0);
    const dim = won ? (won.id === d.at ? 1 : 1 - hush * 0.7) : tie && !tie.between.includes(d.at) ? 0.35 : 1;
    const turn = Math.atan2(end.y - head.y, end.x - head.x);
    const long = Math.hypot(end.x - head.x, end.y - head.y);
    ctx.save();
    fade(ctx, dim);
    // Around the cup, which holds
    ctx.translate(end.x, end.y);
    ctx.rotate(sway);
    ctx.translate(-end.x, -end.y);
    drawDart(ctx, who.dress, head, turn, r, { own: who.own, golden: tie !== null && d.by === tie.judge, short: Math.max(0.5, (long - r * 0.36) / (r * 2.5)) });
    ctx.restore();
  }
  // In the air, over everybody
  for (const d of darts) {
    const spot = spotOf.get(d.at);
    const who = guests.find((g) => g.id === d.by);
    if (spot && who && !on(d)) drawFlight(ctx, who, d.from, stuckPoint(plan, spot, d.slot), d.age / FLIGHT_S, r, false);
  }
  const { bounce } = state;
  if (bounce && !calm) {
    const [spot, from] = [spotOf.get(bounce.at), spotOf.get(bounce.by)];
    const who = guests.find((g) => g.id === bounce.by);
    if (spot && from && who) {
      const hit = { x: spot.x, y: spot.y - 11 * size };
      if (bounce.age < FLIGHT_S) drawFlight(ctx, who, handOf(plan, from), hit, bounce.age / FLIGHT_S, r, false);
      else {
        const fall = bounce.age - FLIGHT_S;
        ctx.save();
        fade(ctx, clamp01(3 - fall * 3.4));
        drawDart(ctx, who.dress, { x: hit.x + (spot.x > left + w / 2 ? -1 : 1) * fall * 170, y: hit.y - Math.sin(Math.min(1, fall / 0.45) * Math.PI) * 60 + fall * fall * 330 }, 1.2 + fall * 9, r, { own: who.own });
        ctx.restore();
      }
    }
  }

  // Ours, at the end of the mouse
  const me = guests.find((g) => g.own);
  if (state.pointer && me) {
    const target = state.aim === null ? undefined : spotOf.get(state.aim);
    const turn = target ? Math.atan2(target.y - 10 * size - state.pointer.y, target.x - state.pointer.x) : -0.9;
    const pull = target && !calm ? Math.sin(time * 9) * 2 : 0;
    drawDart(ctx, me.dress, { x: state.pointer.x + r * 1.6 - Math.cos(turn) * pull, y: state.pointer.y + r * 1.9 - Math.sin(turn) * pull }, target ? turn : -2.2, r * 1.15, { own: true, golden: tie?.judge === me.id });
  }
  if (won && age > FINALE.bell && !calm) {
    ctx.save();
    ctx.translate(left, 0);
    fade(ctx, smooth((age - FINALE.bell) / 0.5));
    drawConfetti(ctx, w, h, 70, 13, time);
    ctx.restore();
  }
  ctx.restore();
}

function drawFlight(ctx: Ctx, who: DartGuest, from: Point, to: Point, t: number, r: number, golden: boolean): void {
  for (let i = 1; i <= 9; i++) {
    const s = t - i * 0.03;
    if (s <= 0.2) break;
    const p = onTheWay(from, to, s);
    disc(ctx, p.x, p.y, r * 0.5 * (1 - i / 10), r * 0.5 * (1 - i / 10), `rgba(255, 246, 220, ${0.4 * (1 - i / 10)})`);
  }
  const [p, q] = [onTheWay(from, to, t), onTheWay(from, to, Math.min(1, t + 0.03))];
  const turn = t < 0.2 ? Math.atan2(to.y - from.y, to.x - from.x) - 0.5 : Math.atan2(q.y - p.y, q.x - p.x);
  drawDart(ctx, who.dress, p, turn, r * (1 + 0.25 * Math.sin(clamp01(t) * Math.PI)), { own: who.own, golden });
}

function drawPool(ctx: Ctx, { x, y }: Point, size: number, lit: number, isAimed: boolean): void {
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.translate(x, y);
  ctx.scale(1, 0.32);
  softGlow(ctx, 0, 0, size * 10.5, [255, 196, 112], (isAimed ? 0.85 : 0.42) * lit);
  ctx.restore();
  if (!isAimed) return;
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  softGlow(ctx, x, y - size * 10, size * 15, [255, 206, 130], 0.5);
  ctx.restore();
}
function shadeOver(ctx: Ctx, { x, y }: Point, size: number, dark: number): void {
  ctx.save();
  ctx.translate(x, y - size * 9);
  ctx.scale(0.72, 1);
  softGlow(ctx, 0, 0, size * 17, [20, 22, 54], dark);
  ctx.restore();
}

function drawGuest(ctx: Ctx, state: DartRoof, guest: DartGuest, spot: Point, hasThrown: boolean, time: number): void {
  const { plan: { size }, won, tie, calm, aim, darts, bounce } = state;
  const isWinner = won?.id === guest.id;
  const decides = tie?.judge === guest.id && !won;
  const holdsDart = won || tie ? decides : !hasThrown && guest.here && !(guest.own && state.pointer);
  // A push from every dart that lands
  const hit = darts.filter((d) => d.at === guest.id).map((d) => d.age - FLIGHT_S).filter((a) => a > 0 && a < 0.35).map((a) => Math.sin((a / 0.35) * Math.PI))[0] ?? 0;
  const refuses = bounce?.at === guest.id && bounce.age > FLIGHT_S && bounce.age < FLIGHT_S + 0.7 ? Math.sin((bounce.age - FLIGHT_S) * 26) * 0.5 : 0;
  const hop = isWinner && won.age > FINALE.bell && !calm ? Math.abs(Math.sin(time * 6.5)) * 2.2 : 0;
  ctx.save();
  ctx.translate(spot.x + (refuses + (calm ? 0 : hit * 0.3)) * size, spot.y);
  ctx.scale(size * (1 + hit * 0.03), size * (1 - hit * 0.05));
  if (guest.own) drawOwnRing(ctx, { x: 0, y: 0 }, time, 1, calm);
  disc(ctx, 0, 0.2, 5, 1.3, 'rgba(12, 10, 32, 0.45)');
  drawPerson(ctx, {
    id: guest.name, name: '', ...outfitOf(guest.dress), at: { x: 0, y: 0 }, facing: { x: 0, y: 1 }, hop, away: !guest.here,
    ...(isWinner && won.age > FINALE.bell ? { cheer: 'both' as const } : holdsDart ? { cheer: 'right' as const } : {}),
    ...((guest.is === 2 && (!won || won.age < FINALE.hush)) || (isWinner && won.age > FINALE.up) ? { flag: 'over' as const } : {}),
  }, time, calm);
  if (holdsDart) {
    // Our own wants to go; the golden one is what everybody waits for
    const eager = (guest.own || decides) && !calm ? Math.max(0, Math.sin(time * 5)) * 0.6 : 0;
    if (decides) softGlow(ctx, HAND.x + 0.4, HAND.y - 1.4, 8, [255, 200, 80], 0.8);
    drawDart(ctx, guest.dress, { x: HAND.x + 0.4, y: HAND.y - 1.2 - eager }, -0.7 + (aim !== null && guest.own ? 0.25 : 0), decides ? 1.8 : 1.5, { own: guest.own, golden: decides });
  }
  ctx.restore();
}

function drawTag(ctx: Ctx, guest: DartGuest, { x, y }: Point, { size, w }: DartPlan, lit: number): void {
  const letters = Math.max(15, Math.min(25, size * 2.1, w / 22));
  const room = size * 18;
  const wide = fit(ctx, guest.name, `800 ${letters}px ${SANS}`, room - 14).width + 18;
  ctx.save();
  fade(ctx, 0.55 + 0.45 * lit);
  box(ctx, x - wide / 2, y + size * 1.1, wide, letters * 1.45, letters * 0.4, 'rgba(18, 17, 42, 0.84)');
  if (guest.own) box(ctx, x - wide / 2 + letters * 0.4, y + size * 1.1 + letters * 1.45 - 3, wide - letters * 0.8, 3, 1.5, '#ffcf62');
  write(ctx, guest.name, x, y + size * 1.1 + letters * 0.74, { size: letters, fill: '#ffffff', align: 'center', weight: 800, maxWidth: room - 14 });
  ctx.restore();
}

/** The clock says how long there is left, the pole whose it is. */
function drawTower(ctx: Ctx, { plan: { tower, far, left, w }, before, after, low, left: share, won, calm }: DartRoof, age: number, time: number): void {
  const { x, face, wall } = CLOCK_TOWER;
  const rings = won && age > FINALE.bell && !calm ? Math.sin((age - FINALE.bell) * 7.4) * 0.75 * Math.exp(-(age - FINALE.bell) * 0.45) : 0;
  ctx.save();
  ctx.beginPath();
  ctx.rect(left - w, -2000, w * 3, 2000 + far - 2);
  ctx.clip();
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  softGlow(ctx, tower.x, tower.y - 52 * tower.size, 34 * tower.size, [255, 190, 110], won ? 0.6 : 0.32);
  ctx.restore();
  ctx.translate(tower.x, tower.y);
  ctx.scale(tower.size, tower.size);
  ctx.translate(-x, 0);
  drawClockTower(ctx);
  drawBell(ctx, rings);
  if (Math.abs(rings) > 0.05) for (const side of [-1, 1]) {
    ctx.strokeStyle = `rgba(255, 226, 150, ${Math.min(0.9, Math.abs(rings) * 1.4)})`;
    ctx.lineWidth = 0.6;
    ctx.lineCap = 'round';
    for (const r of [8, 11]) {
      ctx.beginPath();
      ctx.arc(x, -24, r + Math.abs(rings) * 2, side < 0 ? Math.PI - 0.5 : -0.5, side < 0 ? Math.PI + 0.5 : 0.5);
      ctx.stroke();
    }
  }
  disc(ctx, x, face, 4.2, 4.2, '#fff0cb');
  // Once the bell has rung it counts again: until the lift comes
  if ((!won || age > FINALE.still) && share > 0) {
    ctx.fillStyle = share < 0.2 ? '#e2453a' : '#f0a02e';
    ctx.beginPath();
    ctx.moveTo(x, face);
    ctx.arc(x, face, 3.7, -Math.PI / 2, -Math.PI / 2 + share * Math.PI * 2);
    ctx.fill();
  }
  for (let i = 0; i < 12; i++) disc(ctx, x + Math.sin((i * Math.PI) / 6) * 3.6, face - Math.cos((i * Math.PI) / 6) * 3.6, 0.3, 0.3, '#4a3a4a');
  if (!won) {
    ctx.strokeStyle = '#3a2a3e';
    ctx.lineWidth = 0.7;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x, face);
    ctx.lineTo(x + Math.sin(share * Math.PI * 2) * 3.3, face - Math.cos(share * Math.PI * 2) * 3.3);
    ctx.stroke();
  }

  // The pole, tall enough for a flag at half mast
  const top = -wall - 27;
  box(ctx, x - 0.55, top, 1.1, 17, 0.3, INK);
  box(ctx, x - 0.35, top, 0.7, 17, 0.2, '#e2c27c');
  disc(ctx, x, top, 1.05, 1.05, INK);
  disc(ctx, x, top, 0.8, 0.8, '#ffe3a0');
  const [up, half] = [top + 0.9, top + 7];
  const flag = (dress: Dress | null, y: number, slack: number): void => {
    ctx.save();
    ctx.translate(x + 0.4, y);
    if (dress) drawFlag(ctx, dress, { long: 13.6, high: 9.4, time, calm, slack });
    else {
      // Nobody's yet: the plain pennant that everybody knows
      ctx.fillStyle = '#b98493';
      ctx.beginPath();
      const wave = calm ? 0 : Math.sin(time * 2.4) * 0.5;
      for (const [px, py] of [[0, 0], [8.5, 1.8 + wave], [0, 3.6]] as const) ctx.lineTo(px, py);
      ctx.fill();
    }
    ctx.restore();
  };
  // Down behind the eaves goes the one, and from there comes the other
  ctx.save();
  ctx.beginPath();
  ctx.rect(x - 30, top - 10, 60, 10 + 18);
  ctx.clip();
  const rest = low ? half : up;
  const gone = won ? smooth((age - FINALE.hush) / (FINALE.down - FINALE.hush)) : 0;
  if (gone < 1) flag(before, lerp(rest, -wall - 7, gone), gone);
  const risen = won ? smooth((age - FINALE.down) / (FINALE.up - FINALE.down)) : 0;
  if (risen > 0 && after) flag(after, lerp(-wall - 7, up, risen), 1 - risen);
  ctx.restore();
  ctx.restore();
}

/** Two strings of bulbs over the roof: there was a party here. */
function drawBulbs(ctx: Ctx, { left, w, far, tower }: DartPlan, time: number, lit: number): void {
  const colors = ['#ffcf6b', '#ff9f7a', '#8fd0ff', '#c3dc6a'];
  // From the eaves of the tower, however large it is, to somewhere beyond the edge
  const [eaves, edge] = [tower.y - (CLOCK_TOWER.wall - 0.4) * tower.size, far * 0.42];
  for (const [from, to, low, high] of [[left - 10, tower.x - 6 * tower.size, edge, eaves], [tower.x + 6 * tower.size, left + w + 10, eaves, edge]] as const) {
    const n = Math.max(3, Math.round((to - from) / 74));
    const at = (s: number): Point => ({ x: lerp(from, to, s), y: lerp(low, high, s) + 4 * s * (1 - s) * far * 0.2 });
    ctx.strokeStyle = 'rgba(24, 18, 44, 0.85)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    for (let i = 0; i <= 24; i++) ctx.lineTo(at(i / 24).x, at(i / 24).y);
    ctx.stroke();
    for (let i = 0; i < n; i++) {
      const p = at((i + 0.5) / n);
      const color = colors[i % colors.length]!;
      box(ctx, p.x - 2.5, p.y - 1, 5, 6, 1.5, '#241c3c');
      disc(ctx, p.x, p.y + 10, 5.5, 6.5, color);
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      softGlow(ctx, p.x, p.y + 10, 30, [255, 206, 130], (0.5 + 0.08 * Math.sin(time * 2 + i)) * lit);
      ctx.restore();
    }
  }
}
