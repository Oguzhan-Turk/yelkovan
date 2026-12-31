import type { Action, Incident, Point, Station } from '../../engine';
import { bubbleAt, type Moment } from './art';
import { FEEL_SECONDS, backAt, drawFeelBehind, drawFeelOver, drawFeelStill, litAt, type FeelArt } from './feel';
import { drawTell, TELL_HALF, type Tell } from './tells';
import { FONT, box, clamp01, disc, fade, glow, halo, hexToRgb, label, mixRgb, noise, rgba, roundedPath, wrap, type Ctx, type Rgb } from './paint';

/** What is drawn over a room in every mode: bubbles, beacons, effects, banners. */

const AMBER: Rgb = [245, 184, 61];
export const RED: Rgb = [255, 84, 76];
/** Bubbles turn red once less than this share of the time is left. */
const URGENT = 0.35;
const ROOM = 100;

/** The moment, for everything that moves on its own. */
export interface Motion {
  readonly time: number;
  /** Idle motion is off. */
  readonly calm: boolean;
}

/** A strip of text across the room. */
export interface Banner {
  readonly heading: string;
  readonly line: string;
  readonly tone: 'good' | 'bad' | 'info';
  readonly seconds?: number;
  /** Instructions for before the first alarm: it leaves when one comes, so nothing hides that. */
  readonly untilAlarm?: boolean;
  /** Height of its middle in the room, for when people stand where it usually is. */
  readonly middle?: number;
  /** The same for its upper edge, however many lines it has. */
  readonly top?: number;
}

const BANNER_SECONDS = 2.6;
const FADE_OUT = 0.3;
const TONES: Readonly<Record<Banner['tone'], string>> = { good: '#5cf0b1', bad: '#ff8a83', info: '#ffc95c' };

/** Banners wait for each other; the first one is on screen. */
export class Banners {
  private waiting: Banner[] = [];
  private age = 0;

  add(banner: Banner): void {
    this.waiting.push(banner);
  }

  /** What is happening now matters more than what is still waiting to be said. */
  interrupt(banner: Banner): void {
    this.waiting = [banner];
    this.age = 0;
  }

  /** Whatever was said, or was about to be, is over. */
  clear(): void {
    this.waiting = [];
    this.age = 0;
  }

  /** An alarm has come up. */
  alarm(): void {
    const [first, ...rest] = this.waiting;
    if (!first) return;
    const later = rest.filter((b) => !b.untilAlarm);
    // Fades instead of vanishing; one that is not up yet does not come up at all
    this.waiting = !first.untilAlarm ? [first, ...later] : this.age > 0 ? [{ ...first, seconds: Math.min(first.seconds ?? BANNER_SECONDS, this.age + FADE_OUT) }, ...later] : later;
  }

  /** Time goes by, drawn or not: whatever was over in the meantime is gone, however many there were. */
  pass(seconds: number): void {
    this.age += seconds;
    for (let first = this.waiting[0]; first && this.age >= (first.seconds ?? BANNER_SECONDS); first = this.waiting[0]) {
      this.age -= first.seconds ?? BANNER_SECONDS;
      this.waiting.shift();
    }
    if (this.waiting.length === 0) this.age = 0;
  }

  draw(ctx: Ctx, dt: number): void {
    this.pass(dt);
    const banner = this.waiting[0];
    if (!banner) return;
    const seconds = banner.seconds ?? BANNER_SECONDS;
    const color = TONES[banner.tone];
    ctx.save();
    fade(ctx, Math.min(this.age / 0.18, (seconds - this.age) / FADE_OUT));
    ctx.font = `600 4px ${FONT}`;
    const lines = wrap(ctx, banner.line, 90);
    const height = 13 + lines.length * 5;
    const top = banner.top ?? (banner.middle ?? 59) - height / 2;
    ctx.fillStyle = 'rgba(10, 14, 24, 0.9)';
    ctx.fillRect(0, top, ROOM, height);
    ctx.fillStyle = color;
    ctx.fillRect(0, top, ROOM, 0.7);
    ctx.fillRect(0, top + height - 0.7, ROOM, 0.7);
    // Long names shrink instead of running off the edge
    ctx.font = `800 6px ${FONT}`;
    const size = Math.min(6, (6 * 94) / ctx.measureText(banner.heading).width);
    label(ctx, banner.heading, 50, top + 6.6, size, color, { weight: 800 });
    lines.forEach((line, i) => label(ctx, line, 50, top + 13.2 + i * 5, 4, '#ffffff', { weight: 600 }));
    ctx.restore();
  }
}

interface Effect {
  readonly station: Station;
  readonly good: boolean;
  readonly lines: readonly string[];
  readonly duration: number;
  /** What was done, if it was right: it shows on the station. */
  readonly action: Action | null;
  age: number;
}

/** How long the light stands a touch brighter after some of the meter has come back. */
const GLINT_SECONDS = 1.2;

/** What an answer came to, floating up from its station. */
export class Effects implements Moment {
  private all: Effect[] = [];

  /** Seconds since some of the meter came back. */
  private healed = Infinity;

  /** Without `art` every right answer looks the same. */
  constructor(private readonly art: FeelArt | null = null) {}

  /** `action`: what solved it. */
  add(station: Station, good: boolean, lines: readonly string[], action: Action | null = null): void {
    this.all = this.all.filter((e) => e.station !== station);
    this.all.push({ station, good, lines, action: good && this.art ? action : null, duration: good ? 1.2 : 2.2, age: 0 });
  }

  /** Seconds since `action` last solved something, while that still shows; null otherwise. */
  since(action: Action): number | null {
    let latest: number | null = null;
    for (const e of this.all) if (e.action === action && e.age < FEEL_SECONDS[action] && (latest === null || e.age < latest)) latest = e.age;
    return latest;
  }

  lit(station: string): number {
    for (const e of this.all) if (e.action === 'restart' && e.station.id === station) return litAt(e.age);
    return 1;
  }

  /** A little of the meter has come back. */
  mend(): void {
    this.healed = 0;
  }

  get glint(): number {
    return Math.max(0, 1 - this.healed / GLINT_SECONDS);
  }

  get back(): number {
    const age = this.since('rollback');
    return age === null ? 0 : backAt(age);
  }

  /** What an action does around its station: over the people, under the bubbles. */
  drawFeel(ctx: Ctx, { calm }: Motion): void {
    for (const { action, station, age } of this.all) {
      if (!action || !this.art || age >= FEEL_SECONDS[action]) continue;
      if (calm) drawFeelStill(ctx, action, station, age);
      else drawFeelOver(ctx, this.art, action, station, age);
    }
  }

  /** Belongs behind the people. */
  drawSmoke(ctx: Ctx, { calm }: Motion): void {
    if (calm) return;
    for (const { station, age, duration, good, action } of this.all) {
      if (action && this.art && age < FEEL_SECONDS[action]) drawFeelBehind(ctx, this.art, action, station, age);
      if (good) continue;
      const { x, y, w } = station.box;
      for (let i = 0; i < 5; i++) {
        const t = (age * 0.8 + i / 5) % 1;
        const r = 1.2 + t * 2.4;
        const alpha = (1 - t) * 0.5 * clamp01((duration - age) * 2);
        disc(ctx, x + w * (0.25 + noise(i) * 0.5) + Math.sin(age * 3 + i) * 0.8, y + 4 - t * 9, r, r, `rgba(150, 156, 175, ${alpha})`);
      }
    }
  }

  /** Time goes by, drawn or not. */
  pass(seconds: number): void {
    this.healed += seconds;
    for (const e of this.all) e.age += seconds;
    this.all = this.all.filter((e) => e.age < e.duration);
  }

  /** `scale`: of what is written. */
  draw(ctx: Ctx, dt: number, { calm }: Motion, scale = 1): void {
    this.pass(dt);
    for (const e of this.all) drawEffect(ctx, e, calm, scale);
  }
}

function drawEffect(ctx: Ctx, { good, lines, duration, station, age, action }: Effect, calm: boolean, scale: number): void {
  const t = clamp01(age / duration);
  const at = bubbleAt(station);
  // Text needs room: keep it inside the canvas next to the walls.
  const x = Math.min(84, Math.max(16, at.x));
  const y = Math.max(good ? 8 : 6, at.y - (calm ? 0 : (1 - (1 - t) ** 3) * 5));

  if (good && !action && !calm) {
    const b = station.box;
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + noise(i);
      const d = (1 - (1 - t) ** 3) * (9 + noise(i, 3) * 6);
      const r = (1 - t) * 1.1;
      disc(ctx, b.x + b.w / 2 + Math.cos(a) * d, b.y + b.h / 2 + Math.sin(a) * d, r, r, i % 3 ? station.color : '#ffffff');
    }
  }

  fade(ctx, (1 - t) * 4);
  const outline = '#0c111c';
  if (good) {
    label(ctx, lines[0]!, x, y, 6.4 * scale, '#5cf0b1', { weight: 800, outline });
  } else if (lines[0]) {
    label(ctx, lines[0], x, y, 5.4 * scale, '#ff8a83', { weight: 800, outline });
    if (lines[1]) label(ctx, `→ ${lines[1]}`, x, y + 6 * scale, 4 * scale, '#ffffff', { weight: 700, outline });
  }
  ctx.globalAlpha = 1;
}

/** Emergency light: something is wrong here, and no more than that. */
export function drawBeacon(ctx: Ctx, station: Station, { time, calm }: Motion): void {
  const at = bubbleAt(station);
  // Stations blink out of step, which is easier to tell apart than one big flash.
  const beat = calm ? 1 : Math.max(0, Math.sin(time * 5 + station.box.x + station.box.y)) ** 0.6;
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  halo(ctx, at.x, at.y + 3, 17, RED, 0.18 + 0.5 * beat);
  ctx.restore();
  box(ctx, at.x - 3, at.y + 2.4, 6, 1.8, 0.6, '#39435c');
  ctx.fillStyle = rgba(mixRgb([92, 20, 22], RED, 0.25 + 0.75 * beat));
  ctx.beginPath();
  ctx.arc(at.x, at.y + 2.4, 2.3, Math.PI, 0);
  ctx.fill();
  disc(ctx, at.x - 0.7, at.y + 1.2, 0.5, 0.7, `rgba(255, 255, 255, ${0.25 + 0.6 * beat})`);
}

/** Live wires between the open incidents of a chain failure. */
export function drawChainLinks(ctx: Ctx, stations: readonly Station[], { time, calm }: Motion): void {
  const points = stations.map(bubbleAt);
  if (points.length < 2) return;
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.beginPath();
  for (const p of points) ctx.lineTo(p.x, p.y);
  if (points.length > 2) ctx.closePath();
  ctx.strokeStyle = 'rgba(255, 84, 76, 0.3)';
  ctx.lineWidth = 2.4;
  ctx.stroke();
  ctx.setLineDash([2.4, 2.4]);
  ctx.lineDashOffset = calm ? 0 : -time * 14;
  ctx.strokeStyle = '#ffc861';
  ctx.lineWidth = 0.9;
  ctx.stroke();
  ctx.restore();
}

/** The mark on the floor where the character is walking to. */
export function drawTarget(ctx: Ctx, target: Point, { time, calm }: Motion): void {
  const pulse = calm ? 0.5 : (time * 1.6) % 1;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
  ctx.lineWidth = 0.5;
  ctx.beginPath();
  ctx.ellipse(target.x, target.y, 2.4, 1.2, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = `rgba(255, 255, 255, ${0.6 * (1 - pulse)})`;
  ctx.beginPath();
  ctx.ellipse(target.x, target.y, 2.4 + pulse * 3, 1.2 + pulse * 1.5, 0, 0, Math.PI * 2);
  ctx.stroke();
}

/** How much larger the bubble in front of us is, and where the badge is from the middle of the clock, towards the room. */
const ACTIVE = 1.14;
const BADGE = { x: 9.6, y: -2 };
const CLOCK_RADIUS = 6;
/** A finger or a mouse may be this far off. */
const NEAR = 0.8;
/** On the side of the room, where there is space in front of the walls. */
const sideOf = (x: number): 1 | -1 => (x < ROOM / 2 ? 1 : -1);

/** How far a point is from the clock over a station, or from the badge beside it; null when it is on neither. `tell`: there is a badge. */
export function onBubble({ x, y }: Point, station: Station, { active, tell }: { readonly active: boolean; readonly tell: boolean }): number | null {
  const at = bubbleAt(station);
  const grow = active ? ACTIVE : 1;
  const clock = Math.hypot(x - at.x, y - at.y);
  const badge = { x: x - at.x - sideOf(at.x) * BADGE.x * grow, y: y - at.y - BADGE.y * grow };
  const hits = [
    ...(clock <= CLOCK_RADIUS * grow + NEAR ? [clock] : []),
    ...(tell && Math.abs(badge.x) <= TELL_HALF.w * grow + NEAR && Math.abs(badge.y) <= TELL_HALF.h * grow + NEAR ? [Math.hypot(badge.x, badge.y)] : []),
  ];
  return hits.length === 0 ? null : Math.min(...hits);
}

/** The seconds an incident has left, floating over its station. `special`: ringed with lamplight. `tell`: what the station says, on a badge beside the number. */
export function drawBubble(
  ctx: Ctx, station: Station, { remaining, duration }: Pick<Incident, 'remaining' | 'duration'>,
  { active, special = false, tell = null }: { readonly active: boolean; readonly special?: boolean; readonly tell?: Tell | null }, { time, calm }: Motion,
): void {
  const left = remaining / duration;
  const urgent = left < URGENT;
  const color = urgent ? RED : hexToRgb(station.color);
  const at = bubbleAt(station);
  // Never quite nothing, or WebKit forgets the number inside (see fade)
  const appear = calm ? 1 : Math.max(0.05, clamp01((duration - remaining) / 0.22));
  const beat = urgent && !calm ? Math.sin(time * 11) * 0.05 : 0;
  const grow = (active ? ACTIVE : 1) + beat;

  ctx.save();
  ctx.translate(at.x, at.y);
  ctx.scale(appear * grow, appear * grow);
  ctx.fillStyle = '#0c111c';
  ctx.beginPath();
  ctx.moveTo(-2.2, 4.6);
  ctx.lineTo(0, 8);
  ctx.lineTo(2.2, 4.6);
  ctx.fill();
  if (special) {
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    glow(ctx, 0, 0, 13, [255, 214, 130], calm ? 0.5 : 0.45 + Math.sin(time * 3) * 0.15);
    ctx.restore();
    disc(ctx, 0, 0, 7.4, 7.4, '#ffd98a');
    disc(ctx, 0, 0, 6.6, 6.6, '#fff6dc');
  }
  disc(ctx, 0, 0, CLOCK_RADIUS, CLOCK_RADIUS, '#0c111c');
  disc(ctx, 0, 0, 4.4, 4.4, rgba(color));
  ctx.strokeStyle = rgba(mixRgb(RED, AMBER, clamp01(left * 1.4)));
  ctx.lineWidth = 1.1;
  ctx.lineCap = 'butt';
  ctx.beginPath();
  ctx.arc(0, 0, 5.2, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * left);
  ctx.stroke();
  label(ctx, String(Math.ceil(remaining)), 0, 0.2, 4.9, '#0c111c', { weight: 800 });
  const side = sideOf(at.x);
  if (tell) drawTell(ctx, tell, side * BADGE.x, BADGE.y, -side as 1 | -1);
  ctx.restore();
}

/** How far from the middle of a bubble the arrow ends, and how long it is. */
const POINTER = { off: 8.6, long: 9, wide: 4.6, bob: 2.6 } as const;
/** Whether the arrow coming down on `at` would lie on the plate of one of `others`. */
function hidesName(at: Point, others: readonly Station[]): boolean {
  const { off, long, wide, bob } = POINTER;
  return others.some(({ box: b }) => at.x + wide > b.x && at.x - wide < b.x + b.w && at.y - off > b.y + b.h - 3.9 && at.y - off - long - bob < b.y + b.h + 0.4);
}

/**
 * An arrow at the bubble of a station: from above; where there is no room for that, from the side
 * that the room is not on; where it would cover the name of one of `stations`, from the room, and
 * then it keeps clear of the badge (`tell`) that the bubble has on that side.
 */
export function drawPointer(ctx: Ctx, station: Station, stations: readonly Station[], tell: boolean, { time, calm }: Motion): void {
  const at = bubbleAt(station);
  const { long, wide } = POINTER;
  let off: number = POINTER.off;
  const bob = calm ? 0 : 1.3 * (1 - Math.cos(time * 5));
  ctx.save();
  ctx.translate(at.x, at.y);
  if (at.y < off + long + 3) ctx.rotate(at.x < ROOM / 2 ? -Math.PI / 2 : Math.PI / 2);
  else if (hidesName(at, stations.filter((s) => s.id !== station.id))) {
    ctx.rotate(at.x < ROOM / 2 ? Math.PI / 2 : -Math.PI / 2);
    if (tell) off = BADGE.x + TELL_HALF.w + 0.8;
  }
  ctx.translate(0, -off - bob);
  ctx.beginPath();
  for (const [x, y] of [[0, 0], [-wide, -wide], [-wide * 0.42, -wide], [-wide * 0.42, -long], [wide * 0.42, -long], [wide * 0.42, -wide], [wide, -wide]] as const) ctx.lineTo(x, y);
  ctx.closePath();
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#0c111c';
  ctx.lineWidth = 2.2;
  ctx.stroke();
  ctx.fillStyle = '#ffd98a';
  ctx.fill();
  ctx.restore();
}

export function outlineStation(ctx: Ctx, { box: b }: Station): void {
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 0.7;
  roundedPath(ctx, b.x - 1, b.y - 1, b.w + 2, b.h + 2, 1.8);
  ctx.stroke();
}
