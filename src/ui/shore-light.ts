import type { Door } from './panorama';
import { clamp01, mix, rgba, type Ctx, type Rgb } from './scene/paint';
import { CLOCK_TOWER, TOWN } from './town';

/**
 * The light of the lighthouse on the town: one band that goes along the waterfront as the lamp
 * turns, from the clock tower to the plaza and off the picture. Everything is in units of the
 * apartment, with the middle of its foot at the origin.
 *
 * The four decisions of docs/yonetmen.md:
 *  - motion: one place that moves as evenly as the lamp turns, a little behind on the upper floors;
 *  - light: walls hardly change, the glass answers. What burns by itself is brighter than all of
 *    it, and at a place that is pointed at the beam steps back;
 *  - camera: none;
 *  - sound: none, it comes round all night.
 */

export interface Glass { readonly x: number; readonly y: number; readonly w: number; readonly h: number }

/** Something on the quay that light can fall on. */
export interface Front {
  /** Its middle, half its width, and how high its wall is. */
  readonly x: number;
  readonly half: number;
  readonly tall: number;
  /** Its windows: the upper left corner of each, and its size. */
  readonly panes: readonly Glass[];
  /** The window that has a light of its own while somebody is at home. */
  readonly lamp?: Glass;
  /** Pointed at by this name. */
  readonly door?: Door;
}

export const BEAM: Rgb = [255, 228, 164];
const TURN_SECONDS = 11;
/** Where the beam points while nothing is to move. */
const RESTS = Math.PI * 0.94;
/** Where it points when the band is on the middle of the apartment. */
const AT_HOME = Math.PI * 0.86;
/** How far the band goes while the lamp turns by one radian: some 60 units a second. */
const PACE = 105;

/** Half as wide as the band is on a wall, and as what makes a window flash. */
export const REACH = 12;
export const FLASH = 6.5;
/** How far upper floors are behind, for each unit of height. */
const LEAN = 0.05;
/** How much of it there is at most: on a wall, on glass, and on the streak across that glass. */
export const WASH = 0.17;
const PANE = 0.13;
const STREAK = 0.38;
/** And on all walls at once, where nothing moves. */
export const STEADY = 0.06;
/** What is left of it at the far end of the town. */
const WEAKEST = 0.8;

/** Which way the lamp points: 0 is to the right, a quarter turn is towards us, half a turn is over the town. */
export const beamAngle = (time: number, calm: boolean, turn = 0): number => (calm ? RESTS : (time / TURN_SECONDS) * Math.PI * 2 + Math.PI * 0.8 + turn);

/** Where the middle of the band is while the lamp points there; most of the time that is far beyond the town. */
export function bandAt(angle: number): number {
  const whole = Math.PI * 2;
  const past = ((((angle - AT_HOME + Math.PI) % whole) + whole) % whole) - Math.PI;
  return -past * PACE;
}

/** How much of the light gets as far as `x`. */
export const reaching = (x: number): number => mix(WEAKEST, 1, clamp01((x - TOWN.left) / (CLOCK_TOWER.x - TOWN.left)));

/** How far a point is from the middle of the band. */
const off = (x: number, y: number, band: number): number => x + y * LEAN - band;

/** The part of a wall that the band is on, from left to right; null: it is somewhere else. */
export function litPart({ x, half, tall }: Front, band: number): { readonly left: number; readonly right: number } | null {
  const [left, right] = [Math.max(x - half, band - REACH), Math.min(x + half, band + REACH + tall * LEAN)];
  return right > left ? { left, right } : null;
}

/** How brightly a window answers, 0..1. */
export function flash({ x, y, w, h }: Glass, band: number): number {
  const k = clamp01(1 - Math.abs(off(x + w / 2, y + h / 2, band)) / FLASH);
  return k * k * (3 - 2 * k);
}

/** A door under the mouse is about half lit. By then the beam has stepped back. */
const MEANT = 0.5;
const LEFT_OVER = 0.15;
/** How much of the beam is left at a place, by how much light there is behind its door. */
export const stepsBack = (door: number): number => mix(1, LEFT_OVER, clamp01(door / MEANT));

/** The ray itself is softer over the town than over the water. */
const OVER_TOWN = 0.5;
/** Over how many units that changes. */
const EDGE = 12;

/** How much of the ray is seen at `x`, 0..1. `doors`: how much light there is behind each of them. */
export function rayOver(fronts: readonly Front[], x: number, doors: (door: Door) => number): number {
  let left = mix(1, OVER_TOWN, clamp01((CLOCK_TOWER.x + CLOCK_TOWER.half + EDGE - x) / EDGE));
  for (const front of fronts) {
    if (front.door) left *= mix(1, stepsBack(doors(front.door)), clamp01(1 - (Math.abs(x - front.x) - front.half) / EDGE));
  }
  return left;
}

/** Lays the light on the fronts. `power` 0..1; `isHome`: the lamp of the apartment burns, and is left alone. */
export function drawShoreLight(ctx: Ctx, fronts: readonly Front[], angle: number, power: number, calm: boolean, isHome: boolean, doors: (door: Door) => number): void {
  if (power <= 0) return;
  const band = bandAt(angle);
  // Nothing of the town is anywhere near
  if (!calm && (band < TOWN.left - REACH * 2 || band > TOWN.right)) return;
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  for (const front of fronts) {
    const here = front.door ? stepsBack(doors(front.door)) : 1;
    const part = calm ? { left: front.x - front.half, right: front.x + front.half } : litPart(front, band);
    if (!part) continue;
    ctx.fillStyle = calm ? rgba(BEAM, power * STEADY * reaching(front.x) * here) : wash(ctx, band, power * WASH * reaching(band) * here);
    ctx.beginPath();
    ctx.rect(part.left, -front.tall, part.right - part.left, front.tall);
    const { lamp } = front;
    // A hole where it is lit from inside
    if (isHome && lamp) {
      const [left, right] = [Math.max(part.left, lamp.x), Math.min(part.right, lamp.x + lamp.w)];
      if (right > left) ctx.rect(left, lamp.y, right - left, lamp.h);
    }
    ctx.fill('evenodd');
  }
  if (!calm) for (const front of fronts) {
    const here = power * (front.door ? stepsBack(doors(front.door)) : 1);
    for (const pane of front.panes) glint(ctx, pane, flash(pane, band) * here * reaching(pane.x));
    if (front.lamp && !isHome) glint(ctx, front.lamp, flash(front.lamp, band) * here);
  }
  ctx.restore();
}

/** The band, leaning a little. */
function wash(ctx: Ctx, band: number, alpha: number): CanvasGradient {
  const k = REACH / (1 + LEAN ** 2);
  const light = ctx.createLinearGradient(band - k, -k * LEAN, band + k, k * LEAN);
  for (const [at, much] of [[0, 0], [0.25, 0.5], [0.5, 1], [0.75, 0.5], [1, 0]] as const) light.addColorStop(at, rgba(BEAM, alpha * much));
  return light;
}

/** The pane gets a little lighter, and the reflection that is always in it lights up. */
function glint(ctx: Ctx, { x, y, w, h }: Glass, amount: number): void {
  if (amount < 0.02) return;
  ctx.fillStyle = rgba(BEAM, PANE * amount);
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = rgba(BEAM, STREAK * amount);
  ctx.beginPath();
  ctx.moveTo(x, y + h * 0.62);
  ctx.lineTo(x + w * 0.64, y);
  ctx.lineTo(x + w * 0.9, y);
  ctx.lineTo(x, y + h * 0.87);
  ctx.fill();
}
