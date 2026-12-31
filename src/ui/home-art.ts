import type { Point } from '../engine';
import { CAT_AT, COAT, FLOORS, FLOOR_H, HOUSE, KEEPER_AT, SEA_COAT, burningWindow, type BoatPlace, type Composition } from './panorama';
import type { CharacterPose } from './scene/character';
import { nappingCat, sittingCat, walkingCat } from './scene/cat';
import { catFromBehind, crossCat, drawCall, drawFish, seatedCat, stretchingCat } from './scene/cat-poses';
import { FONT, box, clamp01, disc, glow, label, mix, type Ctx } from './scene/paint';
import { gull } from './scene/wardrobe';
import { NEIGHBOURS, neighbourPane } from './town';

/**
 * How the answers of the picture behind the menu look. `t` goes from 0 to 1 through each of
 * them; without motion it stands still at one telling moment. Words are only drawn solid.
 */


/** 0..1 between two moments, soft at both ends. */
export const ease = (t: number, from = 0, to = 1): number => {
  const k = clamp01((t - from) / (to - from));
  return k * k * (3 - 2 * k);
};
const within = (t: number, from: number, to: number): boolean => t >= from && t < to;
/** Up and down again, once. */
const bump = (t: number): number => Math.sin(clamp01(t) * Math.PI);

// --- The cat on the roof -----------------------------------------------------------

/** From the cat's place to the door on the roof, in its units; there it goes out of sight. */
const DOOR = (13.95 - CAT_AT.x) / CAT_AT.s;
const BEYOND = DOOR + 4.8;
/** The tricks with the watchkeeper were drawn for a cat 12.8 of its units from him; this is what it sits further off. */
const FURTHER = (CAT_AT.x - KEEPER_AT.x) / CAT_AT.s - 12.8;
/** Where the hand with the mug is, and where the fish ends up. */
const MUG: Point = { x: -7.7 - FURTHER, y: -4.6 };
const FISH: Point = { x: -6.6 - FURTHER, y: -0.1 };
/** When it lets go of the fish. */
export const FISH_DROPS = 0.6;

function walking(ctx: Ctx, coat: typeof COAT, x: number, y: number, dir: 1 | -1, time: number, extra?: (ctx: Ctx) => void): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(dir, 1);
  walkingCat(ctx, coat, time * 13);
  extra?.(ctx);
  ctx.restore();
}

/** Only what is left of the door frame can be seen. */
function besideDoor(ctx: Ctx, paint: () => void): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(-80, -60, 80 + DOOR, 80);
  ctx.clip();
  paint();
  ctx.restore();
}

function facingLeft(ctx: Ctx, x: number, paint: () => void): void {
  ctx.save();
  ctx.translate(x, 0);
  ctx.scale(-1, 1);
  paint();
  ctx.restore();
}

export function drawOfficeCat(ctx: Ctx, act: string | null, t: number, time: number, calm: boolean): void {
  const idle = calm ? 0 : Math.sin(time * 2.4);
  switch (act) {
    case 'meow': {
      const open = within(t, 0.08, 0.62) ? bump((t - 0.08) / 0.54) ** 0.5 : 0;
      seatedCat(ctx, COAT, { tail: idle, mouth: open, look: { x: 0.35 * open, y: -0.4 * open }, lean: 0.14 * open, awake: open < 0.3 });
      if (open > 0) drawCall(ctx, 1.4, -5.8, 1, (t - 0.08) / 0.4);
      return;
    }
    case 'stretch':
      return stretchingCat(ctx, COAT, bump(t) ** 0.6);
    case 'tail':
      return catFromBehind(ctx, COAT, calm ? 0.8 : Math.sin(t * Math.PI * 6));
    case 'aerial': {
      const k = ease(t, 0, 0.15) - ease(t, 0.85, 1);
      return seatedCat(ctx, COAT, { tail: calm ? 0 : Math.sin(time * 9) * 0.9, look: { x: -0.75 * k, y: -0.7 * k }, lean: -0.32 * k });
    }
    case 'paw': {
      const near = -2.9 - FURTHER;
      if (t < 0.16) return walking(ctx, COAT, mix(0, near, t / 0.16), 0, -1, time);
      if (t > 0.88) return walking(ctx, COAT, mix(near, 0, (t - 0.88) / 0.12), 0, 1, time);
      // One pat, and then it was somebody else
      const pat = bump((t - 0.2) / 0.16);
      if (t < 0.36) return facingLeft(ctx, near, () => seatedCat(ctx, COAT, { look: { x: 0.4, y: -0.1 }, paw: { x: 2.4 + pat * 1.9, y: -2.6 - pat * 2 }, tail: 1 }));
      return seatedAt(ctx, near, { look: { x: 0.6, y: -0.45 }, tail: calm ? 0 : Math.sin(time * 5) });
    }
    case 'sleep':
      nappingCat(ctx, COAT, time, calm);
      return drawSnores(ctx, time, calm);
    case 'wake':
      return crossCat(ctx, COAT, calm ? 0 : Math.sin(time * 40) * (1 - ease(t, 0.3, 0.6)));
    case 'fish': {
      const mouthful = (c: Ctx): void => drawFish(c, 4.3, -3.15, 0.1);
      if (t < 0.13) return besideDoor(ctx, () => walking(ctx, COAT, mix(0, BEYOND, t / 0.13), 0, 1, time));
      if (t < 0.24) return;
      const there = FISH.x + 4;
      if (t < FISH_DROPS) return besideDoor(ctx, () => walking(ctx, COAT, mix(BEYOND, there, (t - 0.24) / (FISH_DROPS - 0.24)), 0, -1, time, mouthful));
      if (t < 0.88) return facingLeft(ctx, there, () => seatedCat(ctx, COAT, { look: { x: 0.45, y: -0.5 }, lean: 0.12, tail: calm ? 1 : Math.sin(time * 7) }));
      return walking(ctx, COAT, mix(there, 0, (t - 0.88) / 0.12), 0, 1, time);
    }
    case 'leave':
      return besideDoor(ctx, () => walking(ctx, COAT, mix(0, BEYOND, ease(t, 0.1, 1)), 0, 1, time));
    case 'window':
      return;
    case 'back':
      return besideDoor(ctx, () => walking(ctx, COAT, mix(BEYOND, 0, t), 0, -1, time));
    default:
      sittingCat(ctx, COAT, time, calm);
  }
}

/** Sits as ever, but its eyes are on something out there. `to`: the way to it; `k` 0..1: how far it has turned. */
export function drawWatchingCat(ctx: Ctx, to: Point, k: number, time: number, calm: boolean): void {
  const long = Math.hypot(to.x, to.y) || 1;
  const [x, y] = [(to.x / long) * k, (to.y / long) * k];
  seatedCat(ctx, COAT, { tail: calm ? 0 : Math.sin(time * 2.4), awake: calm || k > 0.5 || time % 5.3 > 0.16, look: { x: x * 0.8, y: y * 0.6 }, lean: x * 0.3 });
}

function seatedAt(ctx: Ctx, x: number, seat: Parameters<typeof seatedCat>[2]): void {
  ctx.save();
  ctx.translate(x, 0);
  seatedCat(ctx, COAT, seat);
  ctx.restore();
}

/** Three letters on their way up. They grow and are gone; they are never see-through. */
function drawSnores(ctx: Ctx, time: number, calm: boolean): void {
  for (let i = 0; i < 2; i++) {
    const k = calm ? 0.35 + i * 0.4 : (time * 0.45 + i * 0.5) % 1;
    label(ctx, 'z', 3.6 + k * 2.4, -4.6 - k * 5, 1.8 + k * 1.6, '#e6ecff', { outline: '#141c3a' });
  }
}

export const drawFishAtFeet = (ctx: Ctx): void => drawFish(ctx, FISH.x, FISH.y - 0.7, 0.05);

/** Where the mug is while nobody holds it: up in the air, turning. Null as long as it is in the hand. */
function mugInTheAir(t: number): { readonly k: number } | null {
  return within(t, 0.29, 0.52) ? { k: (t - 0.29) / 0.23 } : null;
}

/** Whatever the player carries goes up in the air, in units of the cat. */
export function drawFlyingMug(ctx: Ctx, t: number, item: (ctx: Ctx) => void): void {
  const flight = mugInTheAir(t);
  if (!flight) return;
  const { k } = flight;
  ctx.save();
  ctx.translate(MUG.x + Math.sin(k * Math.PI) * 1.2, MUG.y - Math.sin(k * Math.PI) * 9 - k * 3);
  ctx.rotate(k * Math.PI * 2);
  item(ctx);
  ctx.restore();
}

// --- The watchkeeper -----------------------------------------------------------------

const RIGHT: Point = { x: 0.9, y: 0.45 };
/** What fits in a mouth. The rest stays in its hand, and a white mug comes with the other. */
const DRINKS: readonly string[] = ['mug', 'flask', 'tea'];

export function keeperPose(act: string | null, t: number, time: number, calm: boolean, held: string): Partial<CharacterPose> | null {
  switch (act) {
    case 'wave': {
      const up = ease(t, 0, 0.15) - ease(t, 0.85, 1);
      return { reach: { side: -1, turn: up * (2.55 + (calm ? 0 : Math.sin(t * Math.PI * 9) * 0.32)), long: 5.4 }, hop: calm ? 0 : bump((t - 0.1) / 0.2) * 0.8 };
    }
    case 'sip': {
      const up = ease(t, 0.05, 0.3) - ease(t, 0.72, 0.95);
      const isDrink = DRINKS.includes(held);
      const side = isDrink ? 1 : -1;
      return { facing: { x: 0.1, y: 1 }, reach: { side, turn: -1.9 * up, long: mix(4.4, 4, up), ...(isDrink ? {} : { holds: 'mug' as const }) }, yawn: 0, energy: 1, time: up > 0.9 ? 0.05 : time, calm: up > 0.9 ? false : calm };
    }
    case 'yawn': {
      const wide = ease(t, 0.05, 0.35) - ease(t, 0.65, 0.95);
      return { yawn: wide, facing: { x: 0.15, y: 1 }, reach: { side: -1, turn: wide * 2.95, long: 5.2 } };
    }
    case 'hop':
      return { hop: Math.abs(Math.sin(t * Math.PI * 2)) * (t < 0.5 ? 5 : 2.6) };
    case 'salute': {
      const up = ease(t, 0, 0.15) - ease(t, 0.85, 1);
      return { facing: RIGHT, reach: { side: 1, turn: 2.75 * up, long: mix(4.4, 5, up), holds: null } };
    }
    case 'shield': {
      return { facing: RIGHT, reach: { side: 1, turn: -2.72 * t, long: mix(4.4, 5.4, t), holds: null } };
    }
    case 'turned':
      return { facing: { x: mix(0.42, -0.1, ease(t, 0, 0.02) - ease(t, 0.98, 1)), y: mix(0.9, -1, ease(t, 0, 0.02) - ease(t, 0.98, 1)) } };
    case 'juggle': {
      // Nobody expects a paw
      const caught = ease(t, 0.34, 0.5) - ease(t, 0.6, 0.76);
      const reach = t < 0.29 || t > 0.76 ? null : { side: 1, turn: 2.2 * caught, long: 4.6, ...(t < 0.52 ? { holds: null } : {}) } as const;
      return { dismay: within(t, 0.26, 0.6) ? 1 : 0, reach };
    }
    case 'gift':
      return { dismay: within(t, FISH_DROPS, FISH_DROPS + 0.12) ? 1 : 0, hop: Math.abs(Math.sin(clamp01((t - FISH_DROPS - 0.12) / 0.14) * Math.PI)) * 3.4 };
    default:
      return null;
  }
}

// --- The cat of the island --------------------------------------------------------------

/** The ledge at the foot of the tower, and the far side of the rocks, from where it sits, in its units. */
const LEDGE: Point = { x: -13.4, y: -3.6 };
const ROCKS = { left: 4.6, right: 13, top: 1.2 } as const;

/** `to`: direction to whatever it looks at. */
export function drawIslandCat(ctx: Ctx, act: string | null, t: number, time: number, calm: boolean, to: Point): void {
  const idle = calm ? 0 : Math.sin((time + 2) * 2.4);
  switch (act) {
    case 'lick': {
      const lap = calm ? 0.5 : 0.5 + 0.5 * Math.sin(t * Math.PI * 12);
      return seatedCat(ctx, SEA_COAT, { awake: false, tail: idle, lean: 0.16, look: { x: 0.15, y: 0.25 - lap * 0.2 }, mouth: 0.35, paw: { x: 1.75, y: -4.1 - lap * 0.8 } });
    }
    case 'moon':
    case 'boat': {
      const k = ease(t, 0, 0.12) - ease(t, 0.88, 1);
      const long = Math.hypot(to.x, to.y) || 1;
      return seatedCat(ctx, SEA_COAT, { tail: calm ? 0 : Math.sin(time * 6), look: { x: (to.x / long) * 0.65 * k, y: (to.y / long) * 0.65 * k }, lean: (to.x / long) * 0.24 * k });
    }
    case 'step': {
      const [out, home] = [ease(t, 0, 0.2), ease(t, 0.8, 1)];
      const k = out - home;
      const hop = (k > 0.6 && k < 1 ? bump((k - 0.6) / 0.4) * 2.4 : 0);
      const [x, y] = [LEDGE.x * k, LEDGE.y * ease(k, 0.6, 1) - hop];
      if (k > 0 && k < 1) return walking(ctx, SEA_COAT, x, y, home > 0 ? 1 : -1, time);
      ctx.save();
      ctx.translate(x, y);
      seatedCat(ctx, SEA_COAT, { tail: idle, awake: !within(t, 0.42, 0.66), lean: within(t, 0.42, 0.66) ? 0.1 : 0 });
      ctx.restore();
      return;
    }
    case 'chase': {
      if (t < 0.14) return seatedCat(ctx, SEA_COAT, { look: { x: 0.6, y: 0.3 }, lean: 0.1, tail: Math.sin(time * 16) });
      if (t < 0.24) return leap(ctx, 0, ROCKS.left + 1, (t - 0.14) / 0.1, time, 1);
      if (t > 0.9) return leap(ctx, 0, ROCKS.left + 1, 1 - (t - 0.9) / 0.1, time, -1);
      const back = t > 0.55;
      const x = back ? mix(ROCKS.right, ROCKS.left + 1, ease(t, 0.55, 0.78)) : mix(ROCKS.left + 1, ROCKS.right, ease(t, 0.24, 0.52));
      return behindRocks(ctx, () => {
        // Back again without it, whatever it was
        if (t > 0.78) return peek(ctx, x, ease(t, 0.78, 0.83));
        tailOnly(ctx, x, calm ? 0.5 : Math.sin(time * 15));
      });
    }
    case 'leave':
      return behindRocks(ctx, () => walking(ctx, SEA_COAT, mix(0, 9, ease(t, 0, 0.8)), mix(0, 9, ease(t, 0.35, 1)), 1, time));
    case 'climb':
      return behindRocks(ctx, () => leapPath(ctx, 6, 7, 0, 0, t, time, -1));
    case 'aboard':
    case 'gone':
    case 'away':
      return;
    default:
      sittingCat(ctx, SEA_COAT, time + 2, calm);
  }
}

/** Only what is above the rocks can be seen. */
function behindRocks(ctx: Ctx, paint: () => void): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(-60, -60, 120, 60 + ROCKS.top);
  ctx.clip();
  paint();
  ctx.restore();
}

function leapPath(ctx: Ctx, fromX: number, fromY: number, toX: number, toY: number, k: number, time: number, dir: 1 | -1): void {
  walking(ctx, SEA_COAT, mix(fromX, toX, k), mix(fromY, toY, k) - bump(k) * 5, dir, time);
}

const leap = (ctx: Ctx, from: number, to: number, k: number, time: number, dir: 1 | -1): void => behindRocks(ctx, () => leapPath(ctx, from, 0, to, 9, k, time, dir));

function tailOnly(ctx: Ctx, x: number, sway: number): void {
  ctx.strokeStyle = SEA_COAT.stripe;
  ctx.lineWidth = 1.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x, 4);
  ctx.bezierCurveTo(x - sway, 0, x - sway * 1.6, -3.2, x + sway * 1.2, -4.6);
  ctx.quadraticCurveTo(x + sway * 2.6, -5.3, x + sway * 2.4, -6.4);
  ctx.stroke();
}

function peek(ctx: Ctx, x: number, k: number): void {
  ctx.save();
  ctx.translate(x, mix(9, 4.2, k));
  seatedCat(ctx, SEA_COAT, { look: { x: -0.2, y: 0 } });
  ctx.restore();
}

// --- The cat goes to sea -----------------------------------------------------------------

type Stand = Point & { /** Pixels per unit of the cat. */ readonly s: number };

/** On the bow, in pixels: where its paws are, and how large it is there. */
export const bowOf = ({ x, y, size, dir }: BoatPlace): Stand => ({ x: x + dir * size * 1.95, y: y - size * 0.75, s: size * 0.36 });

export function drawSailor(ctx: Ctx, boat: BoatPlace, time: number, calm: boolean): void {
  const at = bowOf(boat);
  ctx.save();
  ctx.translate(at.x, at.y + (calm ? 0 : Math.sin(time * 1.3 + 3) * 0.25 * boat.size));
  ctx.scale(boat.dir * at.s, at.s);
  seatedCat(ctx, SEA_COAT, { tail: calm ? 1 : Math.sin(time * 4), look: { x: 0.4, y: -0.2 } });
  ctx.restore();
}

/** From one to the other in one leap. */
export function drawLeap(ctx: Ctx, from: Stand, to: Stand, k: number, time: number): void {
  const s = mix(from.s, to.s, k);
  ctx.save();
  ctx.translate(mix(from.x, to.x, k), mix(from.y, to.y, k) - bump(k) * Math.max(from.s, to.s) * 6);
  ctx.scale(to.x < from.x ? -s : s, s);
  walkingCat(ctx, SEA_COAT, time * 13);
  ctx.restore();
}

/** Found in the rowing boat, in its units: asleep, and it lifts its head once to see who that was. */
export function drawSleeper(ctx: Ctx, t: number, time: number, calm: boolean): void {
  ctx.save();
  ctx.translate(-0.4, -1.2);
  ctx.scale(0.62, 0.62);
  if (within(t, 0.02, 0.2) && !calm) {
    ctx.translate(0, 1);
    seatedCat(ctx, SEA_COAT, { look: { x: 0, y: 0.1 }, tail: 0.5 });
  } else {
    nappingCat(ctx, SEA_COAT, time, calm);
    drawSnores(ctx, time, calm);
  }
  ctx.restore();
}

// --- The lot -------------------------------------------------------------------------------

/** Somebody with a hard hat is at work behind the fence already. In units of the lot. */
export function drawDigger(ctx: Ctx, t: number): void {
  const up = ease(t, 0, 0.12) - ease(t, 0.86, 1);
  const dig = Math.sin(t * Math.PI * 8);
  ctx.save();
  ctx.beginPath();
  ctx.rect(-20, -40, 40, 36.4);
  ctx.clip();
  // Sand, over the shoulder
  for (let i = 0; i < 9; i++) {
    const k = (t * 4 + i * 0.045) % 1;
    if (t < 0.12 || t > 0.88) break;
    disc(ctx, 0.6 - k * (5 + (i % 3)), -4 - Math.sin(k * Math.PI) * (4.5 + (i % 4)), 0.42, 0.42, i % 2 ? '#c9b18a' : '#a58d6d');
  }
  ctx.translate(2.6 + dig * 0.4, mix(6, 0.2, up) + Math.abs(dig) * 0.9);
  disc(ctx, 0, -5.2, 2, 2, '#f0c39b');
  ctx.fillStyle = '#ffc94d';
  ctx.beginPath();
  ctx.ellipse(0, -6, 2.5, 2.3, 0, Math.PI, 0);
  ctx.fill();
  box(ctx, -3.1, -6.3, 6.2, 0.8, 0.4, '#e2a52c');
  box(ctx, -0.4, -8.4, 0.8, 2, 0.4, '#e2a52c');
  for (const d of [-0.7, 0.7]) disc(ctx, d, -4.9, 0.28, 0.4, '#221a24');
  ctx.restore();
}

// --- The windows of the building -----------------------------------------------------------

export type Lodger = 'plant' | 'reader' | 'ears' | 'dancer' | 'screen';
export const LODGERS: readonly Lodger[] = ['plant', 'reader', 'ears', 'dancer', 'screen'];

/** A dark window of the two houses next door: which house, and its floor from the top. */
export interface Pane { readonly house: 0 | 1; readonly floor: number }

/** They belong to those who live there; the windows of the office belong to the office. */
export const DARK_PANES: readonly Pane[] = ([0, 1] as const).flatMap((house) => Array.from({ length: NEIGHBOURS[house].floors }, (_, floor) => ({ house, floor })));
/** The middle of its upper edge, in units of the building. */
export const paneAt = ({ house, floor }: Pane): Point => neighbourPane(house, floor);

const officePane = (floor: number, column: number): Point => ({ x: column * 12.6, y: -HOUSE.wall + 5 + floor * FLOOR_H });
/** The one window that burns. */
export const LIT_PANE = officePane(1, 0);
/** Half the side of the zone around a pane, in units of the house. */
export const PANE_REACH = 5.4;
/** Its middle, below the point the pane is drawn from. */
export const PANE_MIDDLE = 4.3;

/** Whether a press at `x`, `y` is on the one lit window. */
export const isLitWindow = ({ house }: Pick<Composition, 'house'>, x: number, y: number): boolean =>
  Math.abs(x - house.x - LIT_PANE.x * house.u) <= PANE_REACH * house.u && Math.abs(y - house.y - (LIT_PANE.y + PANE_MIDDLE) * house.u) <= PANE_REACH * house.u;
/** All the others of the office; where the door is, there is none. */
const OFFICE_PANES = Array.from({ length: FLOORS * 3 }, (_, i) => ({ floor: Math.floor(i / 3), column: (i % 3) - 1 }))
  .filter(({ floor, column }) => column !== 0 || (floor !== 1 && floor !== FLOORS - 1))
  .map(({ floor, column }) => ({ floor, at: officePane(floor, column) }));

const SHADE = '#6b3d10';
const DEEP = '#16233f';

/** Somebody is still up after all. */
export function drawLodger(ctx: Ctx, { x, y }: Point, kind: Lodger, time: number, calm: boolean): void {
  const isScreen = kind === 'screen';
  // A film: never the same twice, and never faster than twice a second
  const scene = calm ? 0 : Math.floor(time * 2) % 5;
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  glow(ctx, x, y + 4, 11, isScreen ? [110, 160, 255] : [255, 190, 96], 0.4);
  ctx.restore();
  ctx.save();
  ctx.beginPath();
  ctx.rect(x - 4, y, 8, 8.2);
  ctx.clip();
  const light = ctx.createLinearGradient(0, y, 0, y + 8.2);
  light.addColorStop(0, isScreen ? ['#9fc6ff', '#7fa8f0', '#b7d4ff', '#8bb8ff', '#c4e4f4'][scene]! : '#ffeeb8');
  light.addColorStop(1, isScreen ? ['#4c74c8', '#5f7fd8', '#4a86c0', '#6a6fd0', '#4c9ab8'][scene]! : '#ffb43a');
  ctx.fillStyle = light;
  ctx.fillRect(x - 4, y, 8, 8.2);
  ctx.translate(x, y + 8.2);
  ({ plant: drawPlant, reader: drawReader, ears: drawEars, dancer: drawDancer, screen: drawViewer })[kind](ctx, calm ? 0.9 : time);
  ctx.restore();
  box(ctx, x - 5.4, y + 8.5, 10.8, 1.2, 0.3, isScreen ? '#b9d0ff' : '#ffe6ac');
}

/** A pot that has nobody to talk to, and leaves that move all the same. */
function drawPlant(ctx: Ctx, time: number): void {
  const sway = Math.sin(time * 1.6) * 0.35;
  ctx.strokeStyle = SHADE;
  ctx.lineWidth = 0.5;
  for (const [turn, long] of [[-0.75, 3.6], [-0.3, 4.6], [0.2, 4.9], [0.7, 3.7]] as const) {
    ctx.save();
    ctx.translate(0, -2.2);
    ctx.rotate(turn + sway * 0.25);
    ctx.fillStyle = SHADE;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(-1.1, -long * 0.6, 0, -long);
    ctx.quadraticCurveTo(1.1, -long * 0.6, 0, 0);
    ctx.fill();
    ctx.restore();
  }
  ctx.fillStyle = SHADE;
  ctx.beginPath();
  ctx.moveTo(-1.7, -2.5);
  ctx.lineTo(1.7, -2.5);
  ctx.lineTo(1.2, 0);
  ctx.lineTo(-1.2, 0);
  ctx.fill();
}

function drawReader(ctx: Ctx, time: number): void {
  // Turns a page now and then
  const page = clamp01((time % 2.6) / 0.5);
  disc(ctx, -1.5, 0.6, 2.4, 3.4, SHADE);
  disc(ctx, -1.2, -4.2 + Math.sin(time * 1.2) * 0.1, 1.45, 1.5, SHADE);
  ctx.save();
  ctx.translate(1.5, -1.7);
  ctx.rotate(-0.12);
  ctx.fillStyle = SHADE;
  ctx.fillRect(-1.5, -1.7, 3.6, 2.5);
  ctx.fillStyle = '#fff6da';
  ctx.fillRect(-1.2, -1.4, 1.35, 1.9);
  ctx.fillRect(0.45, -1.4, 1.35, 1.9);
  if (page < 1) {
    ctx.fillStyle = '#fffdf2';
    const w = Math.cos(page * Math.PI) * 1.35;
    ctx.beginPath();
    ctx.moveTo(0.3, -1.4);
    ctx.lineTo(0.3 + w, -2 + page * 0.2);
    ctx.lineTo(0.3 + w, 0.1);
    ctx.lineTo(0.3, 0.5);
    ctx.fill();
  }
  ctx.restore();
}

/** Something with ears comes up behind the sill, looks out and goes down again. */
function drawEars(ctx: Ctx, time: number): void {
  const up = clamp01(Math.sin(time * 1.5) * 1.6 + 0.9);
  ctx.save();
  ctx.translate(0, mix(3.2, 0, up));
  for (const d of [-1, 1]) {
    ctx.fillStyle = SHADE;
    ctx.beginPath();
    ctx.moveTo(d * 2.4, -2.2);
    ctx.lineTo(d * 2.1, -5.6);
    ctx.lineTo(d * 0.4, -3.6);
    ctx.fill();
  }
  disc(ctx, 0, -1.4, 2.6, 2.5, SHADE);
  const shut = time % 3.1 < 0.16;
  for (const d of [-1, 1]) disc(ctx, d * 1.05, -1.8, 0.5, shut ? 0.1 : 0.62, '#fff3c0');
  ctx.restore();
}

function drawDancer(ctx: Ctx, time: number): void {
  const beat = time * 5.2;
  const side = Math.sin(beat);
  ctx.save();
  ctx.translate(side * 1.1, -Math.abs(Math.cos(beat)) * 0.5);
  ctx.rotate(side * 0.16);
  ctx.strokeStyle = SHADE;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 0.95;
  ctx.beginPath();
  // One arm up, one out, and then the other way round
  ctx.moveTo(-0.7, -3.9);
  ctx.lineTo(-2, side > 0 ? -5.2 : -3.6);
  ctx.lineTo(-2.4, side > 0 ? -6.7 : -2.4);
  ctx.moveTo(0.7, -3.9);
  ctx.lineTo(2, side > 0 ? -3.6 : -5.2);
  ctx.lineTo(2.4, side > 0 ? -2.4 : -6.7);
  ctx.moveTo(-0.5, -1.8);
  ctx.lineTo(-1.2 - side * 0.4, 0.4);
  ctx.moveTo(0.5, -1.8);
  ctx.lineTo(1.2 - side * 0.4, 0.4);
  ctx.stroke();
  box(ctx, -1.1, -4.5, 2.2, 3.2, 0.9, SHADE);
  disc(ctx, 0, -5.8, 1.15, 1.2, SHADE);
  ctx.restore();
}

/** The back of a head in front of a film. */
function drawViewer(ctx: Ctx): void {
  box(ctx, -2.7, -6.6, 5.4, 3.7, 0.3, DEEP);
  box(ctx, -2.3, -6.2, 4.6, 2.9, 0.2, '#e8f4ff');
  disc(ctx, 0.2, -2.3, 1.35, 1.45, DEEP);
  box(ctx, -3.4, -1.5, 6.8, 2.4, 0.8, DEEP);
}

/** Enough now. `k` 0..1 on its way down. */
export function drawBlind(ctx: Ctx, { x, y }: Point, k: number): void {
  const low = 8.2 * k;
  box(ctx, x - 4, y, 8, low, 0, '#8391c0');
  for (let at = 1.1; at < low; at += 1.35) box(ctx, x - 4, y + at, 8, 0.35, 0, '#5a6899');
  box(ctx, x - 4.1, y + low - 0.5, 8.2, 0.6, 0.2, '#a9b6de');
  box(ctx, x - 0.15, y + low, 0.3, 1, 0, '#a9b6de');
}

/** Down from the roof, and in the one warm room. `lit` 0 leaves nothing of it but two eyes. */
export function drawCatInWindow(ctx: Ctx, k: number, time: number, calm: boolean, lit: number): void {
  const { x, y } = LIT_PANE;
  ctx.save();
  ctx.beginPath();
  ctx.rect(x - 4, y, 8, 8.4);
  ctx.clip();
  ctx.translate(x - 0.2, y + 8.4 + (1 - k) * 8);
  ctx.scale(0.8, 0.8);
  if (lit > 0) seatedCat(ctx, COAT, { tail: calm ? 0 : Math.sin(time * 1.8), awake: calm || time % 5.3 > 0.16 });
  else for (const d of [-0.75, 0.95]) disc(ctx, 0.3 + d, -5.6, 0.5, 0.65, '#d9f59a');
  ctx.restore();
}

/** Everybody at once, floor by floor. */
export function drawFullHouse(ctx: Ctx, t: number, time: number, calm: boolean): void {
  const panes = [...OFFICE_PANES, ...DARK_PANES.map((pane) => ({ floor: pane.floor, at: paneAt(pane) }))];
  for (const [i, { floor, at }] of panes.entries()) {
    const wait = (FLOORS - 1 - floor) * 0.05;
    if (t < wait || t > 1 - wait * 0.6) continue;
    if (i % 2) drawLodger(ctx, at, LODGERS[i % LODGERS.length]!, time, calm);
    else {
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      glow(ctx, at.x, at.y + 4, 11, [255, 190, 96], 0.4);
      ctx.restore();
      burningWindow(ctx, at.x, at.y);
    }
  }
}

// --- Sky, light and birds --------------------------------------------------------------------

export function drawOwnStar(ctx: Ctx, x: number, y: number, born: number, twinkle: number): void {
  // It opens wide once, and stays a little larger than those that were there before
  const flash = bump(born) + twinkle;
  disc(ctx, x, y, 1.7 + flash, 1.7 + flash, '#fff4d2');
  const long = 4.2 + flash * 9;
  ctx.strokeStyle = '#ffe9b0';
  ctx.lineWidth = 0.9 + flash * 0.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x - long, y);
  ctx.lineTo(x + long, y);
  ctx.moveTo(x, y - long);
  ctx.lineTo(x, y + long);
  ctx.stroke();
}

/** Joins the points with the shortest lines that hold them all together: that is what makes it look like a sign. */
export function linesBetween(points: readonly Point[]): (readonly [Point, Point])[] {
  const lines: (readonly [Point, Point])[] = [];
  const joined = points.slice(0, 1);
  const rest = points.slice(1);
  while (rest.length > 0) {
    let best: { from: Point; i: number; d: number } | null = null;
    for (const from of joined) for (const [i, to] of rest.entries()) {
      const d = Math.hypot(from.x - to.x, from.y - to.y);
      if (!best || d < best.d) best = { from, i, d };
    }
    const [to] = rest.splice(best!.i, 1);
    lines.push([best!.from, to!]);
    joined.push(to!);
  }
  return lines;
}

export function drawConstellation(ctx: Ctx, points: readonly Point[], t: number): void {
  const lines = linesBetween(points);
  ctx.strokeStyle = `rgba(190, 212, 255, ${0.85 * (1 - ease(t, 0.72, 1))})`;
  ctx.lineWidth = 1.6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  lines.forEach(([a, b], i) => {
    const k = ease(t, i * 0.08, i * 0.08 + 0.12);
    if (k === 0) return;
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(mix(a.x, b.x, k), mix(a.y, b.y, k));
  });
  ctx.stroke();
}

/** Down to the left, from (x, y). */
export function drawShootingStar(ctx: Ctx, x: number, y: number, long: number, t: number): void {
  const [head, end] = [ease(t, 0, 0.8), ease(t, 0.25, 1)];
  const at = (k: number): Point => ({ x: x - long * k, y: y + long * 0.42 * k });
  const [a, b] = [at(end), at(head)];
  const trail = ctx.createLinearGradient(a.x, a.y, b.x, b.y);
  trail.addColorStop(0, 'rgba(190, 214, 255, 0)');
  trail.addColorStop(1, '#ffffff');
  ctx.strokeStyle = trail;
  ctx.lineWidth = 2.6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.stroke();
  if (t < 0.85) disc(ctx, b.x, b.y, 2.6, 2.6, '#ffffff');
}

/** Comes from the right, stays, and leaves to the left. `s`: the radius of what it hides. */
export function drawCloud(ctx: Ctx, x: number, y: number, s: number, t: number, moves: number): void {
  const [here, gone] = [ease(t, 0, moves), ease(t, 1 - moves, 1)];
  const k = here - gone;
  if (k <= 0) return;
  const cx = x + s * 5 * (1 - here) - s * 5 * gone;
  const puffs = [[-1.35, 0.35, 0.7], [-0.55, -0.15, 1], [0.45, -0.3, 1.1], [1.35, 0.25, 0.75], [0, 0.5, 1]] as const;
  for (const [dy, color] of [[-0.14, '#5a6a9c'], [0, '#3d4a78']] as const) {
    for (const [px, py, r] of puffs) disc(ctx, cx + px * s * k, y + (py + dy) * s * k, r * s * k, r * s * 0.82 * k, color);
  }
}

/** One straight ray from the lamp to a place it never lights. */
export function drawRay(ctx: Ctx, from: Point, to: Point, wide: number, strength: number): void {
  if (strength <= 0) return;
  const [dx, dy] = [to.x - from.x, to.y - from.y];
  const long = Math.hypot(dx, dy) || 1;
  const [nx, ny] = [-dy / long, dx / long];
  const ray = ctx.createLinearGradient(from.x, from.y, to.x, to.y);
  ray.addColorStop(0, `rgba(255, 228, 164, ${0.8 * strength})`);
  ray.addColorStop(0.75, `rgba(255, 228, 164, ${0.34 * strength})`);
  ray.addColorStop(1, 'rgba(255, 228, 164, 0)');
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.fillStyle = ray;
  for (const k of [1, 0.5]) {
    ctx.beginPath();
    ctx.moveTo(from.x + nx * 5, from.y + ny * 5);
    ctx.lineTo(to.x + nx * wide * k, to.y + ny * wide * k);
    ctx.lineTo(to.x - nx * wide * k, to.y - ny * wide * k);
    ctx.lineTo(from.x - nx * 5, from.y - ny * 5);
    ctx.fill();
  }
  ctx.restore();
}

/** The lamp looks both ways at once: a sign for whoever is watching. */
export function drawSignal(ctx: Ctx, at: Point, long: number, u: number): void {
  for (const d of [-1, 1]) drawRay(ctx, at, { x: at.x + d * long, y: at.y }, long * 0.08, 0.85);
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  glow(ctx, at.x, at.y, u * 13, [255, 236, 184], 0.85);
  ctx.restore();
}

/** In units of the building, with the aerial's tip at the origin. */
export function drawGull(ctx: Ctx, act: 'land' | 'sit' | 'fly', t: number, time: number, calm: boolean): void {
  if (act === 'sit') {
    ctx.save();
    ctx.scale(1.15, 1.15);
    gull(ctx, 0, 0, 1, !calm && Math.sin(time * 0.7) > 0.3 ? -1 : 1);
    ctx.restore();
    return;
  }
  const far = act === 'land' ? 1 - ease(t) : t * t;
  const flap = calm ? 0.6 : Math.sin(time * 17) * (act === 'land' ? 0.3 + far : 1);
  ctx.save();
  ctx.translate(-34 * far, -1.6 - 17 * far ** 0.8);
  ctx.scale(act === 'land' ? 1.15 : -1.15, 1.15);
  ctx.strokeStyle = '#e9eef6';
  ctx.lineWidth = 0.95;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(-3.6, -1 - flap * 2.6);
  ctx.quadraticCurveTo(-1.8, -1.9 - flap, 0, 0);
  ctx.quadraticCurveTo(1.6, -2.4 - flap, 3, -1.6 - flap * 2.9);
  ctx.stroke();
  disc(ctx, 0, 0.1, 1.8, 0.8, '#ffffff');
  disc(ctx, 1.7, -0.3, 0.75, 0.65, '#ffffff');
  box(ctx, 2.3, -0.5, 1.1, 0.4, 0.15, '#f0a43c');
  ctx.restore();
}

/** The aerial after it has been shaken once too often, in the same units. */
export function drawHum(ctx: Ctx, t: number): void {
  drawCall(ctx, 1.6, 0.8, 1, t, '#9fb2e8');
  drawCall(ctx, -1.6, 0.8, -1, t, '#9fb2e8');
}

// --- What is said ---------------------------------------------------------------------------

const PAPER = '#fff6e2';
const EDGE = '#141c3a';

/** A bubble over (x, y), in pixels, kept inside `width`; `aside` 1 puts all of it to the right, 0 in the middle. It grows out of whoever speaks and shrinks again; it never fades. */
export function drawBubble(ctx: Ctx, text: string, x: number, y: number, size: number, width: number, aside: number, t: number, calm: boolean): void {
  const k = calm ? 1 : ease(t, 0, 0.09) - ease(t, 0.94, 1);
  if (k <= 0.05) return;
  ctx.save();
  ctx.font = `700 ${size}px ${FONT}`;
  const w = ctx.measureText(text).width + size * 1.5;
  const h = size * 2;
  const left = Math.min(Math.max(x - w / 2 + aside * (w / 2 - size * 1.2), 6), Math.max(6, width - w - 6)) - x;
  ctx.translate(x, y);
  ctx.scale(k, k);
  for (const [grow, color] of [[2, EDGE], [0, PAPER]] as const) {
    box(ctx, left - grow, -h - size * 0.55 - grow, w + grow * 2, h + grow * 2, size * 0.75 + grow, color);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(-size * 0.42 - grow, -size * 0.6);
    ctx.lineTo(0, grow * 1.5);
    ctx.lineTo(size * 0.42 + grow, -size * 0.6);
    ctx.fill();
  }
  label(ctx, text, left + w / 2, -h / 2 - size * 0.52, size, '#221a24');
  ctx.restore();
}
