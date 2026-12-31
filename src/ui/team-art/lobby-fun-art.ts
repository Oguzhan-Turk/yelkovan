import type { Point } from '../../engine';
import { LOBBY_FUN } from '../../content/lobby-fun';
import { TEAM } from '../../team/config';
import { LOBBY_OBJECTS, onEmblem, within } from '../../team/lobby-objects';
import { box, clamp01, disc, fade, mix, noise, shade, type Ctx } from '../scene/paint';
import { layer, drawVeil } from './layer';
import type { LobbyLife, Speech } from './lobby-life';
import { softGlow } from './light';
import { can, drawConfetti, drawEmote, SNACK_COLORS, type EmoteKind, type Prop } from './people';
import { SANS, fit, write } from './text';

/** How the things in the lobby look while somebody uses them. What they do is decided in lobby-life.ts. */

const WAVES = Math.PI * 2;

// --- What moves on its own, from frame to frame --------------------------------------------

interface Print extends Point {
  readonly at: number;
  readonly turn: number;
}
/** Steps that stay wet after the puddle, and how long a print can be seen. */
const WET_STEPS = 5;
const DRY_SECONDS = 5;

/** Follows what the lobby does at a walking pace: fish swim there, lights go down, steps dry. */
export class LobbyMotion {
  readonly fish: { x: number; y: number; dir: 1 | -1 }[] = [{ x: 0.3, y: 0.4, dir: 1 }, { x: 0.6, y: 0.6, dir: -1 }, { x: 0.45, y: 0.75, dir: 1 }];
  /** 0..1, how far the lights are down for the dance, and how bright the emblem is. */
  party = 0;
  lit = 0;
  /** How far the ball over the dance floor has turned. */
  spin = 0.4;
  prints: Print[] = [];
  private readonly wet = new Map<number, { steps: number; last: Point; side: 1 | -1 }>();
  private time = 0;

  follow(dt: number, life: LobbyLife, walkers: readonly { readonly id: number; readonly at: Point }[], calm: boolean): void {
    this.time += dt;
    const ease = (speed: number): number => (calm ? 1 : 1 - Math.exp(-dt * speed));
    this.party = mix(this.party, life.emblem.party === null ? 0 : 1, ease(3));
    this.lit = mix(this.lit, life.emblem.count > 0 ? 1 : 0, ease(6));
    if (!calm) this.spin += dt * (0.32 + 0.9 * this.lit + 1.6 * this.party);
    const { mood, at, fed } = life.fish;
    this.fish.forEach((fish, i) => {
      const t = calm ? 0 : this.time;
      const goal = mood === 'free' ? { x: 0.5 + Math.sin(t * [0.5, 0.34, 0.42][i]! + i * 2.1) * 0.4, y: [0.28, 0.55, 0.78][i]! + Math.sin(t * 1.3 + i) * 0.05 }
        : mood === 'hide' ? { x: 0.72 + (i - 1) * 0.05, y: 0.6 + (i - 1) * 0.13 }
        : mood === 'full' ? { x: clamp(at[i]! + (i - 1) * 0.16), y: 0.78 + Math.sin(t * 0.8 + i) * 0.03 }
        : fed !== null ? { x: clamp(at[i]! + (i - 1) * 0.07 + Math.sin(t * 7 + i * 2) * 0.03), y: 0.24 + i * 0.14 + Math.sin(t * 9 + i * 3) * 0.07 }
        : { x: clamp(at[i]! + (mood === 'shuttle' ? 0 : (i - 1) * 0.11 + Math.sin(t * 1.7 + i * 2) * 0.03)), y: [0.32, 0.52, 0.7][i]! + Math.sin(t * 2.1 + i) * 0.04 };
      const k = ease(mood === 'shuttle' ? 12 : mood === 'hide' ? 7 : mood === 'free' ? 1.6 : 3.2 - i * 0.5);
      const step = (goal.x - fish.x) * k;
      if (Math.abs(step) > 0.0012) fish.dir = step > 0 ? 1 : -1;
      // Arrived, it looks at whoever it has come for
      else if (mood === 'follow' && at[i] !== undefined && Math.abs(at[i]! - fish.x) > 0.02) fish.dir = at[i]! > fish.x ? 1 : -1;
      fish.x += step;
      fish.y = mix(fish.y, goal.y, k);
    });

    this.prints = this.prints.filter((p) => this.time - p.at < DRY_SECONDS);
    const here = new Set<number>();
    for (const { id, at: spot } of walkers) {
      here.add(id);
      const known = this.wet.get(id);
      if (within(spot, LOBBY_OBJECTS.puddle.zone)) {
        this.wet.set(id, { steps: WET_STEPS, last: known?.last ?? spot, side: known?.side ?? 1 });
        continue;
      }
      if (!known) continue;
      const [dx, dy] = [spot.x - known.last.x, spot.y - known.last.y];
      const far = Math.hypot(dx, dy);
      if (far < 2.6) continue;
      const side = known.side === 1 ? -1 : 1;
      // Not on the emblem: there they would look like part of it
      if (far < 12 && !onEmblem(spot, 1.2)) this.prints.push({ x: spot.x - (dy / far) * side * 0.8, y: spot.y + (dx / far) * side * 0.5, at: this.time, turn: Math.atan2(dy, dx) });
      if (known.steps <= 1) this.wet.delete(id);
      else this.wet.set(id, { steps: known.steps - 1, last: spot, side });
    }
    for (const id of this.wet.keys()) if (!here.has(id)) this.wet.delete(id);
  }

  drawPrints(ctx: Ctx): void {
    for (const { x, y, at, turn } of this.prints) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(turn);
      disc(ctx, 0, 0, 0.95, 0.55, `rgba(170, 200, 255, ${0.5 * (1 - (this.time - at) / DRY_SECONDS)})`);
      disc(ctx, 0.95, 0, 0.5, 0.45, `rgba(170, 200, 255, ${0.42 * (1 - (this.time - at) / DRY_SECONDS)})`);
      ctx.restore();
    }
  }
}
const clamp = (share: number): number => Math.min(0.95, Math.max(0.05, share));

// --- The aquarium ------------------------------------------------------------------------

const TANK = { x: 75.8, y: 82.2, w: 12.2, h: 8.8 } as const;
const FISH = [['#ff9f3e', '#ffd9a0', 1.32], ['#ffe27a', '#fff6cc', 1.16], ['#ff8fb3', '#ffd6e2', 0.98]] as const;

function drawTank(ctx: Ctx): void {
  const { x, y, w, h } = TANK;
  disc(ctx, x + w / 2, y + h + 3.3, w * 0.62, 1.2, 'rgba(5, 8, 18, 0.45)');
  box(ctx, x - 0.9, y + h, w + 1.8, 3.4, 0.5, '#5d4434');
  box(ctx, x - 0.9, y + h, w + 1.8, 0.7, 0.3, '#8a6a4b');
  for (const dx of [0.8, w / 2 + 0.5]) box(ctx, x + dx, y + h + 1.1, w / 2 - 1.2, 1.7, 0.2, '#4a3428');
  box(ctx, x - 0.45, y - 0.5, w + 0.9, h + 0.9, 0.6, '#c8d2ea');
  const water = ctx.createLinearGradient(0, y, 0, y + h);
  water.addColorStop(0, '#86e2f4');
  water.addColorStop(1, '#2b6fa8');
  ctx.fillStyle = water;
  ctx.fillRect(x, y, w, h);
  box(ctx, x, y + h - 1, w, 1, 0, '#e0c08a');
  for (let i = 0; i < 9; i++) disc(ctx, x + 0.6 + i * 1.2, y + h - 0.55, 0.22, 0.16, i % 2 ? '#c9a066' : '#f0d8a6');
  for (let i = 0; i < 4; i++) box(ctx, x + 1 + i * 0.75, y + 2.4 + (i % 2) * 1.1, 0.42, h - 3.3 - (i % 2) * 1.1, 0.2, i % 2 ? '#2f6f58' : '#3f8a68');
}

/** It stands before the fish: whoever hides behind it can still be seen a little. */
function drawRock(ctx: Ctx): void {
  const [x, y] = [TANK.x + TANK.w * 0.72, TANK.y + TANK.h - 0.8];
  disc(ctx, x - 1.3, y - 1.2, 1.8, 1.8, '#6d7690');
  disc(ctx, x + 1.2, y - 1.1, 1.9, 1.6, '#59627c');
  disc(ctx, x, y - 2.3, 1.8, 1.9, '#7d87a3');
  disc(ctx, x - 0.5, y - 3.2, 0.8, 0.45, '#98a2bd');
}

function drawOneFish(ctx: Ctx, index: number, x: number, y: number, dir: 1 | -1, time: number, belly: number, shy: boolean): void {
  const [color, light, size] = FISH[index]!;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(dir * size, size);
  const flick = Math.sin(time * 11 + index * 2) * 0.35;
  ctx.fillStyle = shade(color, -0.12);
  ctx.beginPath();
  ctx.moveTo(-0.9, 0);
  ctx.lineTo(-2.05, -0.75 + flick);
  ctx.lineTo(-1.75, flick * 0.6);
  ctx.lineTo(-2.05, 0.75 + flick);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-0.5, -0.5);
  ctx.quadraticCurveTo(0, -1.35, 0.55, -0.5);
  ctx.fill();
  disc(ctx, 0, 0, 1.2, 0.74 * belly, color);
  disc(ctx, 0.1, 0.25 * belly, 0.8, 0.4 * belly, light);
  disc(ctx, 0.62, -0.18, shy ? 0.32 : 0.25, shy ? 0.36 : 0.27, '#ffffff');
  disc(ctx, 0.7, -0.16, 0.14, 0.17, '#221a24');
  ctx.restore();
}

export function tankProp(life: LobbyLife['fish'], motion: LobbyMotion, time: number, calm: boolean): Prop {
  const { x, y, w, h } = TANK;
  return {
    y: y + h + 3, covers: { x: x - 1, y: y - 1, w: w + 2, h: h + 5 }, alive: false,
    draw(ctx) {
      layer(ctx, 'lobby-tank', x - 2, y - 1, w + 4, h + 6.4, drawTank);
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y, w, h);
      ctx.clip();
      for (let i = 0; i < 3; i++) {
        const p = calm ? 0.3 * (i + 1) : (time * 0.35 + i / 3) % 1;
        disc(ctx, x + 1.6 + Math.sin(time * 2 + i) * 0.2, y + h - 1 - p * (h - 1.4), 0.2, 0.2, 'rgba(255, 255, 255, 0.7)');
      }
      const { mood, fed, at } = life;
      if (fed !== null) {
        const from = x + (at[0] ?? 0.5) * w;
        for (let i = 0; i < 10; i++) {
          const p = calm ? noise(i, 301) * 0.5 : Math.max(0, (fed - noise(i, 302) * 3.6) * 0.32);
          // They do not get far
          if (p > 0 && p < 0.55) box(ctx, from + (noise(i, 303) - 0.5) * 3 + Math.sin(time * 3 + i) * 0.15, y + p * h, 0.46, 0.36, 0.1, i % 2 ? '#8a2f24' : '#ffd23e');
        }
      }
      motion.fish.forEach((f, i) => drawOneFish(ctx, i, x + f.x * w, y + f.y * h, f.dir, calm ? 0 : time, mood === 'full' ? 1.4 : 1, mood === 'hide'));
      drawRock(ctx);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
      ctx.beginPath();
      ctx.moveTo(x + 1, y + h);
      ctx.lineTo(x + 3.4, y);
      ctx.lineTo(x + 4.6, y);
      ctx.lineTo(x + 2.2, y + h);
      ctx.fill();
      ctx.restore();
    },
  };
}

// --- The floor to dance on ------------------------------------------------------------------

const EMBLEM = { x: 49, y: 65, squash: 0.72 } as const;
const PARTY = ['#ff6fa8', '#ffc861', '#6fe0b0', '#6fb7ff', '#b98cff'] as const;
/** Two beats a second, by the room's clock: everybody dances to the same one, on every screen. */
export const beatOf = (now: number): number => (now / 1000) * 2;

/** The windows of the emblem, over the stone and under everybody's feet, and what the ball above throws on it. */
export function drawEmblemLight(ctx: Ctx, motion: LobbyMotion, now: number, calm: boolean, count = 0): void {
  const { lit, party } = motion;
  drawSpecks(ctx, motion);
  if (lit < 0.02) return;
  const beat = calm ? 0 : Math.floor(beatOf(now));
  ctx.save();
  ctx.translate(EMBLEM.x, EMBLEM.y);
  ctx.scale(1, EMBLEM.squash);
  // Its rim has three parts, one for each who has to be there: a dark one is a missing dancer
  for (let i = 0; i < 24; i++) {
    const isOurs = i < count * 8;
    if (!isOurs && party < 0.02) continue;
    const a = ((i + 0.5) / 24) * WAVES - WAVES / 4;
    fade(ctx, isOurs ? lit : party);
    disc(ctx, Math.cos(a) * 13.4, Math.sin(a) * 13.4, 0.55, 0.55, party < 0.02 ? '#ffe08a' : (i + beat) % 2 ? '#fff1c4' : PARTY[(i + beat) % PARTY.length]!);
  }
  for (let i = 0; i < 9; i++) {
    const [x, y] = [-6.6 + (i % 3) * 4.8, -7.6 + Math.floor(i / 3) * 5.4];
    const color = PARTY[(i * 2 + beat + Math.floor(i / 3)) % PARTY.length]!;
    // One person has the middle one burn brighter, and the others glimmer
    fade(ctx, party > 0.02 ? Math.max(party, lit * 0.4) : lit * (i === 4 ? 1 : 0.32));
    box(ctx, x, y, 3.6, 4.3, 0.3, party > 0.02 ? color : '#ffd98a');
  }
  ctx.globalAlpha = 1;
  softGlow(ctx, 0, 0, party > 0.02 ? 22 : 13, [255, 205, 130], 0.55 * lit);
  ctx.restore();
}

/** Where the ball hangs: over their heads, on a cord from a ceiling we do not see. */
const BALL = { x: 49, y: 46.4, r: 2.7 } as const;
const SPECKS = 15;

/** Moving specks of light: the ball throws them on the floor to dance on, and nowhere else: on the stone around it they would be stains. */
function drawSpecks(ctx: Ctx, { spin, lit, party }: LobbyMotion): void {
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.translate(EMBLEM.x, EMBLEM.y);
  ctx.scale(1, EMBLEM.squash);
  for (let i = 0; i < SPECKS; i++) {
    const far = 2.6 + 9.2 * Math.sqrt(noise(i, 331));
    const a = noise(i, 332) * WAVES + spin * 0.5;
    ctx.save();
    ctx.rotate(a);
    ctx.translate(far, 0);
    fade(ctx, (0.6 + 0.2 * lit + 0.2 * party) * (0.7 + 0.3 * Math.sin(spin * 2.3 + i * 2)));
    // Square mirrors, drawn out by the way they move
    softGlow(ctx, 0, 0, 1.9, [255, 240, 210], 0.5);
    box(ctx, -0.42, -0.65, 0.84, 1.3, 0.2, party > 0.4 ? PARTY[i % PARTY.length]! : i % 3 === 0 ? '#ffd9a0' : '#fff4dc');
    ctx.restore();
  }
  ctx.restore();
}

/** Says what the floor below is for. Idle it turns slowly; under somebody's steps faster, and with the dance it shines in all colours. */
function drawMirrorBall(ctx: Ctx, { spin, lit, party }: LobbyMotion, now: number, calm: boolean): void {
  const { x, y, r } = BALL;
  const cord = ctx.createLinearGradient(0, y - 15, 0, y - r);
  cord.addColorStop(0, 'rgba(216, 222, 240, 0)');
  cord.addColorStop(0.5, 'rgba(216, 222, 240, 0.7)');
  cord.addColorStop(1, 'rgba(216, 222, 240, 0.9)');
  ctx.fillStyle = cord;
  ctx.fillRect(x - 0.12, y - 15, 0.24, 15 - r);
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  softGlow(ctx, x, y, 6 + 4 * party, [214, 222, 255], 0.3 + 0.25 * lit + 0.2 * party);
  ctx.restore();
  box(ctx, x - 0.55, y - r - 0.7, 1.1, 0.9, 0.25, '#8a90a8');
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(x, y, r, r, 0, 0, WAVES);
  ctx.clip();
  ctx.fillStyle = '#5a6388';
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
  const beat = calm ? 0 : Math.floor(beatOf(now));
  for (let row = 0; row < 6; row++) {
    const lat = ((row + 0.5) / 6 - 0.5) * Math.PI;
    const wide = Math.cos(lat) * r;
    const top = y + Math.sin(lat - Math.PI / 12) * r;
    const high = y + Math.sin(lat + Math.PI / 12) * r - top;
    for (let i = 0; i < 14; i++) {
      const a = ((i + (row % 2) * 0.5) / 14) * WAVES + spin;
      const [from, to] = [Math.sin(a - 0.2), Math.sin(a + 0.2)];
      if (Math.cos(a) <= 0 || to <= from) continue;
      // Lit from the upper left; one mirror in a few catches a lamp
      const shine = clamp01(0.42 - from * 0.3 - Math.sin(lat) * 0.3);
      const flash = noise(i, row + 340) > 0.72 && Math.cos(a + 0.6) > 0.55;
      ctx.fillStyle = flash ? (party > 0.4 ? PARTY[(i + row + beat) % PARTY.length]! : '#ffffff') : shade('#8f9cc8', shine - 0.35);
      ctx.fillRect(x + from * wide, top + 0.06, (to - from) * wide - 0.08, high - 0.12);
    }
  }
  ctx.restore();
}

/** Behind everybody who stands below where it is drawn, or it would hang before somebody's face. */
export const mirrorBall = (motion: LobbyMotion, now: number, calm: boolean): Prop => ({
  y: 40, alive: true, covers: { x: BALL.x - BALL.r, y: BALL.y - BALL.r, w: BALL.r * 2, h: BALL.r * 2 },
  draw: (ctx) => drawMirrorBall(ctx, motion, now, calm),
});

/** The lamps go down, and coloured light comes from above. Names are written over it. */
export function drawParty(ctx: Ctx, life: LobbyLife['emblem'], motion: LobbyMotion, now: number, calm: boolean): void {
  const { party } = motion;
  if (party < 0.02) return;
  drawVeil(ctx, `rgba(12, 8, 34, ${0.62 * party})`, [{ x: 49, y: 58, r: 34, strength: 0.96 }, { x: 49, y: 99, r: 16, strength: 0.5 }]);
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  const t = calm ? 0.6 : now / 1000;
  for (let i = 0; i < 4; i++) {
    const swing = Math.sin(t * 1.1 + i * 1.7) * 13;
    const [fromX, toX] = [24 + i * 17, 49 + (i - 1.5) * 7 + swing];
    const color = PARTY[(i + (calm ? 0 : Math.floor(beatOf(now) / 4))) % PARTY.length]!;
    fade(ctx, 0.2 * party);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(fromX - 0.6, 0);
    ctx.lineTo(fromX + 0.6, 0);
    ctx.lineTo(toX + 7, 67);
    ctx.lineTo(toX - 7, 67);
    ctx.fill();
    ctx.globalAlpha = 1;
  }
  ctx.restore();
  if (life.everyone && life.party !== null && life.party < 6) {
    ctx.save();
    fade(ctx, Math.min(1, (6 - life.party) * 1.5));
    drawConfetti(ctx, 100, 92, 60, 1.7, calm ? 3 : now / 1000);
    ctx.restore();
  }
}

// --- The game between the poufs ----------------------------------------------------------------

const TAVLA = { x: 45.4, y: 76.4, w: 6.2, h: 4 } as const;
/** A low table with an open board on it, in the middle of a game. Under it, y 82.3. */
export function tavlaTable(ctx: Ctx): void {
  const { x, y, w, h } = TAVLA;
  const middle = x + w / 2;
  disc(ctx, middle, 82.3, 4, 0.9, 'rgba(5, 8, 18, 0.45)');
  for (const at of [x - 0.1, x + w - 0.6]) box(ctx, at, y + h, 0.7, 2, 0.2, '#4a3426');
  box(ctx, x - 0.6, y - 0.5, w + 1.2, h + 1.6, 0.6, '#7a4c30');
  box(ctx, x - 0.6, y - 0.5, w + 1.2, h + 0.9, 0.6, '#a0683f');
  box(ctx, x, y, w, h - 0.1, 0.2, '#4a2a1c');
  for (const side of [0, 1]) {
    const left = x + 0.3 + side * 2.95;
    box(ctx, left, y + 0.3, 2.65, h - 0.7, 0.05, '#ecd3a4');
    for (let i = 0; i < 4; i++) {
      const px = left + 0.33 + i * 0.66;
      for (const [from, to] of [[y + 0.3, y + 1.65], [y + h - 0.4, y + h - 1.75]] as const) {
        ctx.fillStyle = (i + Number(from > y + 1)) % 2 ? '#a83f48' : '#5a3a52';
        ctx.beginPath();
        ctx.moveTo(px - 0.3, from);
        ctx.lineTo(px + 0.3, from);
        ctx.lineTo(px, to);
        ctx.fill();
      }
    }
  }
  for (const [px, py, color] of [[0.63, 0.55, '#fff6e6'], [0.63, 1.05, '#fff6e6'], [2.6, 3.35, '#fff6e6'], [4.25, 0.55, '#fff6e6'], [1.3, 3.35, '#2c2430'], [3.6, 3.35, '#2c2430'], [3.6, 2.85, '#2c2430'], [5.55, 0.55, '#2c2430']] as const) {
    disc(ctx, x + px, y + py, 0.32, 0.27, color);
  }
}

/** Between two throws. */
const THROW_MS = 2600;
/** They lie there until two sit down; then they are thrown, by the room's clock, so that every screen sees the same numbers. */
export const diceProp = (since: number | null, now: number, calm: boolean): Prop => ({
  y: 82.31, covers: { x: TAVLA.x, y: TAVLA.y, w: TAVLA.w, h: TAVLA.h }, alive: since !== null,
  draw(ctx) {
    const turn = since === null ? 0 : Math.floor(now / THROW_MS);
    const age = since === null || calm ? 1 : clamp01((now % THROW_MS) / 420);
    [0, 1].forEach((die) => {
      // One lies in each half, nearer to whoever has thrown
      const x = TAVLA.x + 1.75 + die * 2.7 + (noise(turn, 351 + die) - 0.5) * 0.9;
      const y = TAVLA.y + 1.95 - Math.sin(age * Math.PI) * 1.6;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate((1 - age) * 7 + (noise(turn, 353 + die) - 0.5) * 0.9);
      box(ctx, -0.48, -0.48, 0.96, 0.96, 0.2, '#fffaf0');
      const pips = 1 + Math.floor(noise(turn, 355 + die) * 6);
      for (const [px, py] of PIPS[pips]!) disc(ctx, px * 0.27, py * 0.27, 0.1, 0.1, '#2c2430');
      ctx.restore();
    });
  },
});
const PIPS: readonly (readonly (readonly [number, number])[])[] = [
  [], [[0, 0]], [[-1, -1], [1, 1]], [[-1, -1], [0, 0], [1, 1]], [[-1, -1], [1, -1], [-1, 1], [1, 1]], [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]], [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]],
];

// --- The pizza --------------------------------------------------------------------------------

/** On the table, with as many slices as are left. */
export const pizzaProp = (slices: number): Prop => ({
  y: 60.01, covers: { x: 75, y: 51, w: 8, h: 6 },
  draw: (ctx) => layer(ctx, `lobby-pizza:${slices}`, 73, 49.6, 11.6, 8.4, (c) => {
    c.save();
    c.translate(79, 53.9);
    c.rotate(-0.12);
    box(c, -3.3, -2.3, 6.6, 4.7, 0.4, 'rgba(5, 8, 18, 0.35)');
    box(c, -3.2, -2.5, 6.4, 4.7, 0.35, '#c9a67a');
    box(c, -2.9, -2.2, 5.8, 4.1, 0.25, '#e6caa1');
    c.scale(1, 0.74);
    const all = TEAM.lobby.slices;
    for (let i = 0; i < slices; i++) {
      const [from, to] = [(i / all) * WAVES + 0.05, ((i + 1) / all) * WAVES - 0.05];
      const middle = (from + to) / 2;
      wedge(c, 2.5, from, to, '#c98a3e');
      wedge(c, 2.12, from, to, '#ffc64d');
      disc(c, Math.cos(middle) * 1.4, Math.sin(middle) * 1.4, 0.36, 0.36, '#c94f3d');
    }
    // What a slice leaves behind
    if (slices < all) for (let i = slices; i < all; i++) disc(c, Math.cos(i * 0.785 + 0.3) * 1.3, Math.sin(i * 0.785 + 0.3) * 1.3, 0.17, 0.12, '#b98a52');
    c.restore();
  }),
});

function wedge(ctx: Ctx, r: number, from: number, to: number, color: string): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.arc(0, 0, r, from, to);
  ctx.fill();
}

// --- The machine -------------------------------------------------------------------------------

/** Everything it had comes out, and rolls. Over the feet of those who stand there, for a moment. */
export function drawSpill(ctx: Ctx, age: number, calm: boolean): void {
  if (age > 3.4) return;
  for (let i = 0; i < 11; i++) {
    const t = calm ? 1 : clamp01((age - 0.35 - i * 0.07) / 0.8);
    if (t === 0) continue;
    const far = 5 + noise(i, 311) * 17;
    const x = 5.8 + t * far;
    const y = 81 + t * (2 + noise(i, 312) * 9) - Math.sin(t * Math.PI) * 5 * (1 - t * 0.4);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(1.57 + (calm ? 0 : (1 - t) * 9));
    // They go smaller, not fainter, when it is over
    const s = 0.62 * Math.min(1, (3.4 - age) * 3);
    ctx.scale(s, s);
    can(ctx, SNACK_COLORS[i % SNACK_COLORS.length]!);
    ctx.restore();
  }
}

export function drawStuck(ctx: Ctx, age: number, calm: boolean): void {
  if (age > 4) return;
  const pop = calm ? 1 : Math.min(1, Math.max(0, age - 0.3) / 0.15);
  if (pop === 0) return;
  ctx.save();
  ctx.translate(7.6, 62.4 + (calm || age > 2 ? 0 : Math.sin(age * 40) * 0.25));
  ctx.rotate(-0.09);
  ctx.scale(pop, pop);
  box(ctx, -5.4, -1.8, 10.8, 3.6, 0.4, '#2a1418');
  box(ctx, -5.1, -1.5, 10.2, 3, 0.3, '#ffe27a');
  write(ctx, LOBBY_FUN.vending.stuck, 0, 0.1, { size: 2.1, fill: '#8a1f1f', align: 'center', weight: 800, maxWidth: 9.4 });
  ctx.restore();
}

// --- Umbrellas ------------------------------------------------------------------------------------

/** Open over a head; `wide` enough for two. (x, y) is the hand. */
export function drawUmbrellaOver(ctx: Ctx, x: number, y: number, wide: boolean, age: number, calm: boolean): void {
  const open = calm ? 1 : Math.min(1, Math.max(0, age - 0.3) / 0.22);
  const r = (wide ? 6.6 : 5.2) * (0.25 + 0.75 * open);
  const top = y - 10.4;
  ctx.save();
  ctx.strokeStyle = '#e9d6b4';
  ctx.lineWidth = 0.4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x, top - 0.6);
  ctx.stroke();
  // Eight ribs seen from the side make five panels
  for (let i = 0; i < 5; i++) {
    const [a, b] = [-1 + i * 0.4, -0.6 + i * 0.4];
    ctx.fillStyle = i % 2 ? '#e2655a' : '#fff1dc';
    ctx.beginPath();
    ctx.moveTo(x, top - r * 0.62);
    ctx.quadraticCurveTo(x + a * r * 0.9, top - r * 0.5, x + a * r, top + r * 0.08);
    ctx.quadraticCurveTo(x + ((a + b) / 2) * r, top - r * 0.1, x + b * r, top + r * 0.08);
    ctx.quadraticCurveTo(x + b * r * 0.9, top - r * 0.5, x, top - r * 0.62);
    ctx.fill();
  }
  box(ctx, x - 0.25, top - r * 0.62 - 0.8, 0.5, 1, 0.2, '#e9d6b4');
  ctx.restore();
}

/** How much higher a name has to be over one of them. */
export const UMBRELLA_LIFT = 6.6;

// --- The bell and its thief ---------------------------------------------------------------------------

const BELL_AT: Point = { x: 21.6, y: 51 };
/** A hotel desk bell: a dark foot, a brass dome with a lip and a shine, and the button on its pin. */
export function drawBell(ctx: Ctx, at: Point = BELL_AT, scale = 1): void {
  ctx.save();
  ctx.translate(at.x, at.y);
  ctx.scale(scale, scale);
  disc(ctx, 0.3, 0.5, 2.3, 0.55, 'rgba(20, 10, 6, 0.45)');
  disc(ctx, 0, 0.25, 2.1, 0.6, '#2c2430');
  ctx.fillStyle = '#e9a92f';
  ctx.beginPath();
  ctx.ellipse(0, -0.15, 1.85, 2, 0, Math.PI, 0);
  ctx.fill();
  disc(ctx, 0, -0.15, 1.95, 0.38, '#c4861f');
  disc(ctx, 0, -0.25, 1.85, 0.28, '#ffd165');
  ctx.strokeStyle = '#fff4cf';
  ctx.lineWidth = 0.32;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.ellipse(0, -0.2, 1.25, 1.45, 0, Math.PI * 1.1, Math.PI * 1.38);
  ctx.stroke();
  box(ctx, -0.22, -2.75, 0.44, 0.75, 0.15, '#a9b3c9');
  disc(ctx, 0, -2.8, 0.75, 0.36, '#e7edf8');
  ctx.restore();
}

// --- The phone of the watch -----------------------------------------------------------------------------

const DESK_SPOT: Point = { x: 28.6, y: 51.4 };

/** An old one, with a cord to nowhere. Around its foot; about 3 high. */
export function drawPhone(ctx: Ctx, ring: number, late: boolean): void {
  const color = late ? '#e8483f' : '#c9563f';
  box(ctx, -1.6, -1.4, 3.2, 1.5, 0.5, shade(color, -0.2));
  disc(ctx, 0, -1.15, 0.72, 0.5, '#fff1dc');
  disc(ctx, 0, -1.15, 0.26, 0.18, color);
  ctx.save();
  ctx.translate(0, -1.9 - Math.abs(ring) * 0.5);
  ctx.rotate(ring * 0.2);
  box(ctx, -2, -0.55, 4, 0.8, 0.4, color);
  for (const d of [-1, 1]) box(ctx, d * 1.55 - 0.55, -0.6, 1.1, 1.3, 0.4, shade(color, -0.1));
  ctx.restore();
}

/** At home on the reception, with a request nobody can say they did not see. */
export const phoneAtHome = (there: boolean): Prop => ({
  y: 62.6, covers: { x: 20.6, y: 45, w: 11, h: 15 },
  draw: (ctx) => layer(ctx, `lobby-phone:${there}`, 18, 44, 16, 18, (c) => {
    // Its brass plate is screwed to the front of the desk, where the house has it for good
    box(c, 20.6, 55.5, 9, 3.9, 0.4, '#6e5326');
    box(c, 20.6, 55.3, 9, 3.9, 0.4, '#d8b464');
    box(c, 20.6, 55.3, 9, 0.5, 0.2, '#f3dc9c');
    for (const dx of [21, 29.2]) disc(c, dx, 57.3, 0.2, 0.2, '#7a5c28');
    const [name, please] = LOBBY_FUN.pager.sign.split(' · ');
    write(c, name!, 25.1, 56.6, { size: 0.8, fill: '#4a3410', align: 'center', weight: 800, maxWidth: 8.6 });
    write(c, please ?? '', 25.1, 58.1, { size: 1.5, fill: '#7a1f1a', align: 'center', weight: 800, maxWidth: 9.8 });
    if (!there) return;
    c.save();
    c.translate(DESK_SPOT.x, DESK_SPOT.y);
    drawPhone(c, 0, false);
    c.restore();
  }),
});

/** It rings over the head of whoever has it, and more urgently once they have had it for long. Around the foot of the phone. */
export function drawRinging(ctx: Ctx, time: number, late: boolean, calm: boolean): void {
  const pace = late ? 1.9 : 1;
  const turn = (time * pace) % 1.4;
  // Two short rings and a pause
  const rings = !calm && (turn < 0.38 || (turn > 0.5 && turn < 0.88));
  const ring = rings ? Math.sin(time * 58) : 0;
  softGlow(ctx, 0, -1.4, late ? 6 : 4.6, late ? [255, 96, 80] : [255, 190, 110], 0.6);
  drawPhone(ctx, ring, late);
  if (!rings && !calm) return;
  ctx.strokeStyle = late ? '#ff8a7a' : '#ffd98a';
  ctx.lineWidth = 0.42;
  ctx.lineCap = 'round';
  for (const d of [-1, 1]) for (const r of late ? [1, 1.9, 2.8] : [1, 1.9]) {
    ctx.beginPath();
    ctx.arc(d * 2, -1.8, r, d > 0 ? -0.7 : Math.PI - 0.7, d > 0 ? 0.7 : Math.PI + 0.7);
    ctx.stroke();
  }
}

// --- Words -----------------------------------------------------------------------------------------------

/** Room that the paper of a bubble takes, its tail left out. */
export function speechSize(ctx: Ctx, text: string, size = 2.35): { readonly w: number; readonly h: number; readonly tail: number } {
  return { w: fit(ctx, text, `800 ${size}px ${SANS}`, 40).width + size * 1.3, h: size * 1.85, tail: size * 0.7 };
}

/** What somebody, or something, says: a bubble whose tail ends at (x, y). It comes and goes by size; letters are never faint. */
export function drawSpeech(ctx: Ctx, { text, age }: Speech, x: number, y: number, calm = false, { size = 2.35, tone = 'paper', seconds = 3 }: { readonly size?: number; readonly tone?: 'paper' | 'alarm'; readonly seconds?: number } = {}): void {
  const pop = calm ? 1 : Math.min(1, age / 0.14, Math.max(0, (seconds - age) / 0.12));
  if (pop <= 0.02) return;
  const [paper, ink] = tone === 'alarm' ? ['#e8483f', '#ffffff'] : ['#fff6e6', '#5b4520'];
  const { w, h } = speechSize(ctx, text, size);
  // At the edge of the room it moves in, and its tail stays
  const middle = Math.min(99 - w / 2, Math.max(1 + w / 2, x));
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(pop, pop);
  ctx.fillStyle = paper;
  ctx.beginPath();
  ctx.moveTo(-size * 0.42, -size * 0.75);
  ctx.lineTo(0, 0);
  ctx.lineTo(size * 0.42, -size * 0.75);
  ctx.fill();
  box(ctx, middle - x - w / 2, -size * 0.7 - h, w, h, size * 0.8, paper);
  write(ctx, text, middle - x, -size * 0.7 - h / 2 + 0.05, { size, fill: ink, align: 'center', weight: 800, maxWidth: 40 });
  ctx.restore();
}

/** What half of the room has said at once. Under the names: they are still people. */
export function drawChorus(ctx: Ctx, kind: EmoteKind, age: number, calm: boolean): void {
  if (age > 2.4) return;
  const grow = calm ? 1 : 0.6 + 0.4 * Math.min(1, age / 0.35);
  softGlow(ctx, 50, 54, 34, [255, 226, 160], 0.4 * clamp01((2.4 - age) * 2));
  drawEmote(ctx, kind, { x: 50, y: 71 }, age, 2.9 * grow, calm);
}
