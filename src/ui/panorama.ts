import { HOME_SIGNS } from '../content/home-signs';
import type { FlagSign } from '../team/flag';
import type { Glance } from '../team/glance';
import { h } from './dom';
import { WALK, stepOf, type Step } from './roof-walk';
import { dressOfSign } from './looks';
import { drawCharacter, type CharacterPose } from './scene/character';
import type { Dress } from './scene/wardrobe';
import { sittingCat } from './scene/cat';
import { SCENE_ART } from './scene';
import { LENS, boat, rock, tower } from './scene/lighthouse';
import { BEAM, beamAngle, drawShoreLight, rayOver, type Front, type Glass } from './shore-light';
import {
  CLOCK_TOWER, drawBell, LOT, NEIGHBOURS, QUAY_END, TEAM_HOUSE, TEAM_PANES, TOWN, drawBottle, drawClock, drawClockTower, drawIslandDoor, drawJetty, drawLantern, drawLot, drawNeighbours, drawPennant, drawTowerFlag, drawRoofSign, drawRowboat,
  drawStreak, drawTeamDoor, drawTeamHouse, drawTeamLights, drawTeamPlant, jettyOf, neighbourPane, rowboatAt, spill,
} from './town';
import { NIGHT, STOPS, WATER, mixRgb, skyAt, skyStep, type Sky } from './daylight';
import type { Light } from './waking';
import { Backcloth, box, clamp01, disc, fade, glow, mix, noise, rgba, type Ctx, type Rgb, type Seen } from './scene/paint';

/**
 * The night behind the menu: one bay (docs/game-design-faz-9.md §10). A town on its quay, a
 * shore that bends away from it to the hills, the open water, and an island with the
 * lighthouse. The page says where its two places stand; everything else follows from those
 * two, the shore from the town and the rocks from the tower, and between them there is only
 * water. So nothing has to be joined, at whatever size, side by side or on a phone one above
 * the other. The opening looks at the same picture from close by.
 */

export interface Spot { readonly x: number; readonly y: number; readonly w: number; readonly h: number }

/** Where things stand, in CSS pixels of the canvas. */
export interface Composition {
  readonly w: number;
  readonly h: number;
  /** The office building: middle of its foot, which is the edge of the quay, and pixels per unit. */
  readonly house: { readonly x: number; readonly y: number; readonly u: number };
  /** The lighthouse the same way; null when only the city is looked at. */
  readonly tower: { readonly x: number; readonly y: number; readonly u: number } | null;
  /** How high the wall of the quay is. */
  readonly quay: number;
  /** Where the sea ends and the sky begins, all the way across. */
  readonly horizon: number;
  readonly moon: { readonly x: number; readonly y: number; readonly r: number };
}

/** The building with everything on its roof, and the rocks with the tower, in their own units. */
export const HOUSE = { w: 62, h: 82, wall: 56, half: 21 } as const;
export const ISLAND = { w: 38, h: 33, foot: 30.4 } as const;
/**
 * The shore, in units of the building: how high the quay is at least, how much water is seen
 * before it, where the shore that goes on from its end has reached the horizon, and how high
 * that is above the quay.
 */
const BAY = { quay: 5, water: 7, far: 116, rise: 21 } as const;

/**
 * The lighthouse stands far out. Beside the town it is measured in the town's units: how large one
 * of its own is, how far up the water its foot stands, and where the moon stands over them.
 * Below the town it has at least this many pixels per unit, and is this much larger than the town's.
 */
const FAR = { size: 0.98, up: 5.6, moonX: 0.742, moonY: 0.315, below: 1.3, least: 2.2 } as const;

export function compose(w: number, height: number, office: Spot, light: Spot | null): Composition {
  // The opening looks at the one building, the menu at the whole town
  const [wide, high] = light ? [TOWN.right - TOWN.left, TOWN.high] : [HOUSE.w, HOUSE.h];
  const u = Math.max(0.6, Math.min(office.h / (high + BAY.quay + BAY.water), office.w / wide));
  const quay = BAY.quay * u;
  // Beside the island the town keeps to the left; whatever room is left becomes water
  const isStacked = light !== null && light.y >= office.y + office.h;
  const house = {
    x: light ? office.x + (office.w - wide * u) * (isStacked ? 0.5 : 0.15) - TOWN.left * u : office.x + office.w / 2,
    y: office.y + office.h - quay - BAY.water * u,
    u,
  };
  const horizon = house.y - BAY.rise * u;
  if (!light) return { w, h: height, house, tower: null, quay, horizon, moon: { x: w * 0.8, y: height * 0.2, r: 0 } };
  // Beside the town it is small and far out; below it, as large as the room there allows
  const k = isStacked ? Math.max(FAR.least, Math.min(u * FAR.below, light.h / ISLAND.h, light.w / ISLAND.w)) : Math.max(1.4, u * FAR.size);
  const tower = isStacked
    ? { x: light.x + light.w * 0.8, y: Math.min(light.y + light.h - 3 * k, Math.max(light.y + 30 * k, house.y + 21 * u + height * 0.07)), u: k }
    : { x: light.x + light.w / 2, y: house.y - FAR.up * u, u: k };
  // Over the open water; where the tower stands below the town, over the end of the shore
  const moon = isStacked
    ? { x: w * 0.88, y: office.y + 20, r: Math.min(14, w * 0.036) }
    : { x: w * FAR.moonX, y: Math.min(height * FAR.moonY, horizon - 16 * u - 20), r: Math.max(9, Math.min(20, w * 0.014)) };
  return { w, h: height, house, tower, quay, horizon, moon };
}

/** Where the land meets the water, whatever is above that is land: the foot of the quay, and then a bend that goes away from us to the hills. */
export const shoreAt = ({ house: { x, y, u }, quay, horizon }: Composition, at: number): number => {
  const k = clamp01(((at - x) / u - QUAY_END) / (BAY.far - QUAY_END));
  // Slowly at first, then further and further back, until it lies along the horizon
  return mix(y + quay, horizon, 1 - Math.cos((k * Math.PI) / 2) ** 1.5 * (1 - 0.25 * k));
};
/** How large things look at that height on the land, next to the office. */
export const sizeAt = (c: Composition, y: number): number => mix(0.3, 1, clamp01((y - c.horizon) / (c.house.y - c.horizon)));

/** Where the empty lot is, in pixels: the middle of its foot, half its width, and pixels per unit there. */
export function lotOf(c: Composition): { readonly x: number; readonly y: number; readonly half: number; readonly size: number } {
  const x = c.house.x + LOT.x * c.house.u;
  const y = Math.min(c.house.y + 1.5 * c.house.u, shoreAt(c, x + LOT.half * c.house.u) - 2.5 * c.house.u);
  const size = c.house.u * sizeAt(c, y);
  return { x, y, half: LOT.half * size, size };
}

/** The part of the picture that is painted. */
export interface View { readonly left: number; readonly top: number; readonly right: number; readonly bottom: number }

/** What there is to see in the town besides itself. */
export interface Town {
  /** The team has a building here; otherwise somebody else owns it. */
  readonly team: boolean;
  /** One that the player knows, with a plant by its door. */
  readonly plant?: boolean;
  /** Its name, on its roof. */
  readonly name?: string;
  /** They have played there this week. */
  readonly busy?: boolean;
  /** Who is in there right now. */
  readonly glance?: Glance | null;
  /** Whose flag flies on the clock tower; null: a pennant, as for anybody. */
  readonly flag?: FlagSign | null;
  /** While they come on one after the other: how brightly each of them is lit, 0..1, at a time of performance.now(). */
  readonly waking?: (light: Light, at: number) => number;
  /** Where a letter floats that waits to be opened, in pixels. */
  readonly bottle: { readonly x: number; readonly y: number } | null;
}
/** The name on the roof before anybody has lit it: to be read, and no more. */
const UNLIT_SIGN = 0.5;
/** And the one of a building that belongs to nobody. */
const NOBODYS_SIGN = 0.35;
const ASLEEP: Town = { team: false, bottle: null };

/** What has come on. The opening starts at zero, the menu has everything. */
export interface Mood {
  /** The one window: 0 is off, 1 burns, a little over 1 while it blooms. */
  readonly lit: number;
  readonly stars: number;
  /** Darkness over everything, 0..1. */
  readonly dark: number;
}
const AWAKE: Mood = { lit: 1, stars: 1, dark: 0 };

type Paint = (ctx: Ctx) => void;

/** What a guest changes in one drawing of the picture. Everything is in CSS pixels, unless it says otherwise. */
export interface Changes {
  /** How much of the moon is lit, from -1 (new) over 0 (half) to 1 (full); null: the guest draws it. */
  readonly moon: number | null;
  /** The one window, 0 or 1. */
  readonly lit: number;
  /** How brightly the lamp of the lighthouse burns, how much of its beam is seen, and how much further it has turned, in radians. */
  readonly lamp: number;
  readonly beam: number;
  readonly turn: number;
  /** Seconds the boat is ahead of its timetable, or where it is instead. */
  readonly boatAhead: number;
  readonly boat: BoatPlace | null;
  readonly boatLamp: number;
  readonly rowboat: { readonly rock: number; readonly drift: number; readonly inside: Paint | null };
  readonly keeper: Partial<CharacterPose> | null;
  /** In front of the sky, but behind everything that stands; `unlit` is the side of the moon without light. */
  readonly sky: (ctx: Ctx, unlit: string | undefined) => void;
  /** On the water, behind the island and whatever floats at the jetty; `glint` is what shines on the water by this sky. */
  readonly sea: (ctx: Ctx, glint: Rgb) => void;
  /** On the fronts of the town, in units of the building; the light of the lamps comes over it. */
  readonly town: Paint;
  /** In place of the cats, in their own units. */
  readonly officeCat: Paint;
  readonly islandCat: Paint;
  /** In front of everything. */
  readonly front: Paint;
}

/** Somebody who may change the picture while the menu is up, never during the opening. */
export interface Guest {
  /** Something moves that needs every frame. */
  isBusy(at: number): boolean;
  changes(c: Composition, at: number, calm: boolean): Changes;
}

/** How the whole picture is held: moved by (x, y) after it has been made `s` as large. */
export interface Look { readonly x: number; readonly y: number; readonly s: number }
export const STILL: Look = { x: 0, y: 0, s: 1 };

/** The places with a door of their own. */
export type Door = 'team' | 'office';

/** Somebody who knows which place is meant: how close the picture is held, what is lit for it, and what goes dark. */
export interface Attention {
  isMoving(at: number): boolean;
  look(c: Composition, at: number): Look;
  /** How far the light behind a door has come on, 0..1. */
  light(door: Door, at: number): number;
  /** Lays the dark over everything that is not meant. `here` 0..1: how far the picture has come up; `day` 0..1: how light the sky still is. */
  shade(ctx: Ctx, c: Composition, at: number, here: number, day: number): void;
  /** Whatever hangs in front of the picture has to move along. */
  follow(c: Composition, look: Look, at: number): void;
}

const WARM: Rgb = [255, 190, 96];
export const BOAT_SECONDS = 72;
export const COAT = SCENE_ART.office.cat.coat;
export const SEA_COAT = SCENE_ART.lighthouse.cat.coat;

// --- Things that do not move -----------------------------------------------------

/** Stops of a gradient, each at its place. */
function stops(gradient: CanvasGradient, at: readonly number[], colors: readonly Rgb[]): CanvasGradient {
  at.forEach((k, i) => gradient.addColorStop(k, rgba(colors[i]!)));
  return gradient;
}

/** The colour of the air so far down, 0..1; the side of the moon without light is no darker than the sky around it. */
function airAt(sky: Sky, down: number): Rgb {
  const next = Math.max(1, STOPS.findIndex((k) => k >= down));
  const k = (down - STOPS[next - 1]!) / (STOPS[next]! - STOPS[next - 1]!);
  return mixRgb(sky.air[next - 1]!, sky.air[next]!, k);
}

/** At night it is a little lighter than the sky, as it always was. */
export const unlitMoon = (sky: Sky, c: Composition): string | undefined => (sky === NIGHT ? undefined : rgba(airAt(sky, c.moon.y / c.horizon)));

/** Where the sun went down, as a share of the way across: over the water. */
const SUNSET = 0.72;

export function drawSky(ctx: Ctx, c: Composition, v: View, sky: Sky = NIGHT): void {
  ctx.fillStyle = stops(ctx.createLinearGradient(0, Math.min(v.top, 0), 0, c.horizon), STOPS, sky.air);
  ctx.fillRect(v.left, v.top, v.right - v.left, c.horizon - v.top + 2);
  if (sky.afterglow > 0) {
    // Flat and wide, as light is that comes from behind the hills
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.translate(c.w * SUNSET, c.horizon - 2 * c.house.u);
    ctx.scale(1, 0.3);
    for (const [r, alpha] of [[1.05, 0.34], [0.5, 0.42]] as const) glow(ctx, 0, 0, Math.max(c.w, 90 * c.house.u) * r * 0.62, sky.ember, alpha * sky.afterglow);
    ctx.restore();
  }
  if (sky.clouds > 0) drawClouds(ctx, c, v, sky);
}

/** How many clouds, and the outline of one: bulges above, nearly straight below. */
const CLOUDS = 11;
const PUFFS = 7;

/** Long and low, and lit from below: the light has gone down before they have. */
function drawClouds(ctx: Ctx, c: Composition, v: View, sky: Sky): void {
  const { u } = c.house;
  const high = c.horizon - Math.min(v.top, 0);
  for (let i = 0; i < CLOUDS; i++) {
    // The lower, the longer, the thinner and the closer to the light
    const k = i / (CLOUDS - 1);
    const y = c.horizon - high * mix(0.62, 0.1, k) + (noise(i, 131) - 0.5) * high * 0.06;
    const x = c.w * (((i * 0.382 + noise(i, 132) * 0.2) % 1) * 1.2 - 0.1);
    const long = mix(20, 46, noise(i, 133)) * u;
    const thick = mix(6.5, 2, k) * u * mix(0.8, 1.2, noise(i, 135));
    const near = 1 - Math.min(1, Math.abs(x / c.w - SUNSET) * 1.3);
    const body = ctx.createLinearGradient(0, y - thick, 0, y + thick * 0.3);
    body.addColorStop(0, rgba(sky.cloud, 0));
    body.addColorStop(0.45, rgba(sky.cloud, 0.55 * sky.clouds));
    body.addColorStop(1, rgba(sky.lining, mix(0.35, 0.95, near) * sky.clouds));
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.moveTo(x - long, y);
    // Heaped up on one side, and drawn out to the other
    const lean = mix(0.55, 1.9, noise(i, 136));
    const heap = (n: number): number => Math.sin((n / PUFFS) ** lean * Math.PI) * thick;
    let from = x - long;
    for (let n = 0; n < PUFFS; n++) {
      const to = n === PUFFS - 1 ? x + long : x - long + ((n + 1 + (noise(i * PUFFS + n, 137) - 0.5) * 0.7) / PUFFS) * long * 2;
      ctx.quadraticCurveTo((from + to) / 2, y - heap(n + 0.5) * (0.9 + noise(i * PUFFS + n, 134) * 1.1), to, y - heap(n + 1) * 0.6);
      from = to;
    }
    ctx.bezierCurveTo(x + long * 0.4, y + thick * 0.3, x - long * 0.2, y + thick * 0.5, x - long, y);
    ctx.fill();
  }
}

const STARS = 130;

const starAt = (c: Composition, i: number): { readonly x: number; readonly y: number } => {
  const low = (c.horizon - 6 * c.house.u) * 0.96;
  return { x: noise(i, 40) * c.w, y: noise(i, 41) ** 1.25 * low };
};

/** Some stars twinkle: they are painted anew in every frame, over the picture, so nothing may stand in front of them. */
function twinkles(c: Composition, i: number): boolean {
  if (i % 7 !== 0) return false;
  const { x, y } = starAt(c, i);
  const { house, tower: at, moon } = c;
  const overTown = y < c.horizon - 14 * house.u && (x > house.x + (QUAY_END + 3) * house.u || y < house.y - (TOWN.high + 1) * house.u);
  const besideTower = !at || Math.abs(x - at.x) > 7 * at.u || y < at.y - 32 * at.u;
  return overTown && besideTower && Math.hypot(x - moon.x, y - moon.y) > moon.r * 1.3;
}

/** The quiet stars, or with a `time` the restless ones. */
export function drawStars(ctx: Ctx, c: Composition, amount: number, time: number | null): void {
  if (amount <= 0) return;
  for (let i = 0; i < STARS; i++) {
    if (twinkles(c, i) !== (time !== null)) continue;
    // They come out one after the other
    const here = clamp01(amount * 2.2 - noise(i, 45) * 1.2);
    if (here === 0) continue;
    const bright = 0.3 + noise(i, 42) * 0.6;
    const shine = time === null ? bright : bright * (0.62 + 0.38 * Math.sin(time * (0.8 + noise(i, 43)) + i));
    const r = 0.55 + noise(i, 44) ** 4 * 1.5;
    const { x, y } = starAt(c, i);
    disc(ctx, x, y, r, r, `rgba(226, 234, 255, ${shine * here})`);
  }
}

/** `phase` as in Changes. */
export function drawMoon(ctx: Ctx, { moon: { x, y, r } }: Composition, amount: number, phase = 1, unlit = '#1d2849'): void {
  if (r === 0 || amount <= 0) return;
  if (phase < 1) return drawPartOfMoon(ctx, x, y, r, phase, unlit);
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  glow(ctx, x, y, r * 6, [150, 172, 236], 0.34 * amount);
  ctx.restore();
  disc(ctx, x, y, r, r, `rgba(244, 239, 216, ${amount})`);
  disc(ctx, x - r * 0.3, y - r * 0.15, r * 0.24, r * 0.2, `rgba(206, 200, 184, ${amount * 0.6})`);
  disc(ctx, x + r * 0.32, y + r * 0.3, r * 0.17, r * 0.15, `rgba(206, 200, 184, ${amount * 0.6})`);
  disc(ctx, x + r * 0.2, y - r * 0.45, r * 0.12, r * 0.1, `rgba(206, 200, 184, ${amount * 0.6})`);
}

function drawPartOfMoon(ctx: Ctx, x: number, y: number, r: number, phase: number, unlit: string): void {
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  glow(ctx, x, y, r * 6, [150, 172, 236], 0.12 + 0.11 * (phase + 1));
  ctx.restore();
  disc(ctx, x, y, r, r, unlit);
  ctx.save();
  ctx.beginPath();
  // Lit from the right; the edge of the shadow is half an ellipse
  ctx.arc(x, y, r, -Math.PI / 2, Math.PI / 2);
  ctx.ellipse(x, y, Math.abs(phase) * r, r, 0, Math.PI / 2, -Math.PI / 2, phase < 0);
  ctx.fillStyle = '#f4efd8';
  ctx.fill();
  ctx.clip();
  disc(ctx, x - r * 0.3, y - r * 0.15, r * 0.24, r * 0.2, '#d8d3c1');
  disc(ctx, x + r * 0.32, y + r * 0.3, r * 0.17, r * 0.15, '#d8d3c1');
  disc(ctx, x + r * 0.2, y - r * 0.45, r * 0.12, r * 0.1, '#d8d3c1');
  ctx.restore();
}

/** Two rows of low hills all around the bay, a function of the place alone: more window only shows more of them. */
const HILLS = [
  { high: 13, seed: 0 },
  { high: 7.5, seed: 9 },
] as const;
const hillAt = (at: number, row: number): number => {
  const { high, seed } = HILLS[row]!;
  return high * (0.5 + 0.27 * Math.sin(at * 0.041 + seed) + 0.15 * Math.sin(at * 0.093 + seed * 2.1) + 0.08 * Math.sin(at * 0.21 + seed));
};

export function drawHills(ctx: Ctx, c: Composition, v: View, sky: Sky = NIGHT): void {
  const { x, u } = c.house;
  const [from, to] = [Math.floor((v.left - x) / u / 2) * 2 - 2, (v.right - x) / u + 4];
  HILLS.forEach((_, row) => {
    ctx.fillStyle = rgba(sky.hills[row]!);
    ctx.beginPath();
    ctx.moveTo(x + from * u, c.horizon + 2);
    for (let at = from; at < to; at += 2) ctx.lineTo(x + at * u, c.horizon - hillAt(at, row) * u);
    ctx.lineTo(x + to * u, c.horizon + 2);
    ctx.fill();
  });
  // The lights of the town, fewer and fewer the further it is
  for (let i = Math.floor(from / 2.1); i * 2.1 < to; i++) {
    const at = i * 2.1 + noise(i, 90) * 2;
    if (noise(i, 91) > 0.8 - Math.max(0, at - 40) / 230) continue;
    const y = c.horizon - 0.8 * u - noise(i, 92) ** 1.6 * hillAt(at, 1) * 0.75 * u;
    const r = Math.max(0.6, u * (0.16 + noise(i, 93) * 0.14));
    disc(ctx, x + at * u, y, r, r, noise(i, 94) > 0.3 ? 'rgba(255, 206, 128, 0.75)' : 'rgba(190, 210, 255, 0.6)');
  }
}

/** One water, from the horizon down to the edge of the page, and the mist that lies on the end of it. */
export function drawSea(ctx: Ctx, c: Composition, v: View, sky: Sky = NIGHT): void {
  const top = c.horizon;
  ctx.fillStyle = stops(ctx.createLinearGradient(0, top, 0, Math.max(c.h, top + 1)), WATER, sky.sea);
  ctx.fillRect(v.left, top, v.right - v.left, v.bottom - top);
  if (sky.afterglow > 0) {
    // What is left of the sun lies on the water as well
    ctx.save();
    ctx.beginPath();
    ctx.rect(v.left, top, v.right - v.left, v.bottom - top);
    ctx.clip();
    ctx.globalCompositeOperation = 'screen';
    ctx.translate(c.w * SUNSET, top);
    ctx.scale(1, 0.3);
    glow(ctx, 0, 0, Math.max(c.w * 0.46, 60 * c.house.u), sky.blaze, 0.62 * sky.afterglow);
    ctx.restore();
  }
  const reach = 9 * c.house.u;
  const mist = ctx.createLinearGradient(0, top - reach, 0, top + reach);
  mist.addColorStop(0, rgba(sky.mist, 0));
  mist.addColorStop(0.5, rgba(sky.mist, sky.haze));
  mist.addColorStop(1, rgba(sky.mist, 0));
  ctx.fillStyle = mist;
  ctx.fillRect(v.left, top - reach, v.right - v.left, reach * 2);
}

export type Roof = 'flat' | 'gable' | 'tank' | 'mast' | 'dish';
export const ROOFS: readonly Roof[] = ['flat', 'gable', 'tank', 'mast', 'gable', 'dish', 'flat'];
/** Rows of houses, the farthest first: how wide, and how high at least and at most. */
export const ROWS = [
  { step: 15, w: 14.2, low: 30, high: 58, drop: 0 },
  { step: 18.5, w: 17, low: 22, high: 46, drop: 0 },
  { step: 23, w: 20.5, low: 15, high: 34, drop: 1 },
] as const;

export function drawCity(ctx: Ctx, c: Composition, v: View, sky: Sky = NIGHT): void {
  eachHouse(c, v, (row, i, x, y, size, tall) => {
    const { w } = ROWS[row]!;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(size, size);
    house(ctx, 0, tall, w, rgba(sky.walls[row]!), rgba(sky.panes[row]!), ROOFS[Math.floor(noise(i, 80 + row) * ROOFS.length)]!, i * 10 + row);
    ctx.restore();
  });
}

/** Goes through the houses behind the quay and on the shore, the farthest first: where the left end of its foot is, pixels per unit there, and how high it is. */
export function eachHouse(c: Composition, v: View, visit: (row: number, i: number, x: number, y: number, size: number, tall: number) => void): void {
  const { x, y, u } = c.house;
  const lot = lotOf(c);
  // Out on the shore they get smaller and stand further apart
  const shoreHouses: { readonly i: number; readonly at: number; readonly foot: number; readonly size: number }[] = [];
  for (let i = 0; i < 34; i++) {
    const k = i / 34;
    const at = x + mix(BAY.far - 8, QUAY_END - 4, k ** 0.9) * u + noise(i, 61) * 3 * u;
    const shore = shoreAt(c, at) - 2 * u;
    const foot = mix(c.horizon + 0.8 * u, Math.min(shore, y - 2 * u), noise(i, 62) ** 1.4);
    const size = u * sizeAt(c, foot) * 0.62;
    const w = ROWS[0].w * size;
    if (foot > shore || shoreAt(c, at + w) - u < foot || (at + w > lot.x - lot.half * 1.1 && at < lot.x + lot.half * 1.1 && foot > lot.y - 12 * u)) continue;
    shoreHouses.push({ i, at, foot, size });
  }
  for (const { i, at, foot, size } of shoreHouses.sort((a, b) => a.foot - b.foot)) visit(0, i + 900, at, foot, size, 16 + noise(i, 63) * 22);
  ROWS.forEach(({ step, w, low, high }, row) => {
    const first = Math.floor((v.left - x) / u / step) - 1;
    for (let i = first; ; i++) {
      const left = i * step + (row - 1) * 5 - w / 2;
      // The front of the quay belongs to those that are something
      if (left + w > (row === 2 ? TOWN.left : QUAY_END - 6)) break;
      visit(row, i, x + left * u, y, u, low + noise(i, 70 + row) * (high - low));
    }
  });
}

export function house(ctx: Ctx, x: number, tall: number, w: number, wall: string, pane: string, roof: Roof, seed: number): void {
  ctx.fillStyle = wall;
  ctx.fillRect(x, -tall, w, tall + 1);
  if (roof === 'gable') {
    ctx.beginPath();
    ctx.moveTo(x - 0.8, -tall + 0.1);
    ctx.lineTo(x + w / 2, -tall - w * 0.34);
    ctx.lineTo(x + w + 0.8, -tall + 0.1);
    ctx.fill();
    ctx.fillRect(x + w * 0.7, -tall - w * 0.32, 1.7, w * 0.32);
  } else {
    ctx.fillRect(x - 0.5, -tall - 1.1, w + 1, 1.6);
  }
  if (roof === 'tank') {
    ctx.fillRect(x + 2.4, -tall - 6.4, 5, 4);
    for (const leg of [2.8, 6.4]) ctx.fillRect(x + leg, -tall - 3, 0.6, 2.4);
    ctx.fillRect(x + 2, -tall - 6.9, 5.8, 0.8);
  }
  if (roof === 'mast') {
    ctx.fillRect(x + w * 0.62, -tall - 9, 0.5, 8.4);
    for (const [k, half] of [[8.2, 1.6], [6.8, 2.2], [5.4, 1.6]] as const) ctx.fillRect(x + w * 0.62 + 0.25 - half, -tall - k, half * 2, 0.4);
  }
  if (roof === 'dish') {
    ctx.beginPath();
    ctx.arc(x + w * 0.3, -tall - 3, 2, 0.5, 0.5 + Math.PI);
    ctx.fill();
    ctx.fillRect(x + w * 0.3 - 0.3, -tall - 3, 0.6, 2.4);
  }
  // Everybody is asleep
  ctx.fillStyle = pane;
  const columns = w > 16 ? 3 : 2;
  const gap = w / columns;
  for (let floor = 0; floor * 6 + 3 < tall - 3; floor++) {
    for (let k = 0; k < columns; k++) {
      if (noise(seed, floor * 5 + k) < 0.08) continue;
      ctx.fillRect(x + gap * (k + 0.5) - 1.3, -tall + 3 + floor * 6, 2.6, 3.4);
    }
  }
}

/** The land behind the quay, and the shore that bends away from it to the hills. */
export function drawShore(ctx: Ctx, c: Composition, v: View, sky: Sky = NIGHT): void {
  const { x, y, u } = c.house;
  const [near, far] = [x + (QUAY_END - 6) * u, x + BAY.far * u];
  const along = (line: (at: number, k: number) => number): void => {
    for (let k = 0; k <= 60; k++) ctx.lineTo(mix(near, far, k / 60), line(mix(near, far, k / 60), k / 60));
  };
  // What it throws on the water
  ctx.fillStyle = 'rgba(7, 14, 34, 0.4)';
  ctx.beginPath();
  ctx.moveTo(near, c.horizon);
  along((at, k) => shoreAt(c, at) + 6 * u * Math.sin(k * Math.PI) * (1 - k * 0.7));
  ctx.fill();
  ctx.fillStyle = stops(ctx.createLinearGradient(0, c.horizon, 0, y + c.quay), [0, 1], sky.land);
  ctx.beginPath();
  ctx.moveTo(v.left, y + 2 * u);
  ctx.lineTo(v.left, c.horizon - 1);
  ctx.lineTo(far, c.horizon - 1);
  for (let k = 60; k >= 0; k--) ctx.lineTo(mix(near, far, k / 60), shoreAt(c, mix(near, far, k / 60)));
  ctx.fill();
  for (let i = 0; i < 46; i++) {
    const at = mix(far, near + 9 * u, ((i + noise(i, 100) * 0.7) / 46) ** 0.9);
    const foot = shoreAt(c, at);
    const size = u * sizeAt(c, foot);
    shoreRock(ctx, at, foot + 0.2 * size, (1.2 + noise(i, 101) * 1.5) * size, i + 500);
  }
}

/** A stone of the shore, in the colours of the night over there. */
function shoreRock(ctx: Ctx, x: number, y: number, r: number, seed: number): void {
  for (const [k, dy, color] of [[1, 0.2, '#101833'], [0.92, -0.05, '#2a3560'], [0.55, -0.32, '#3d4a7c']] as const) {
    ctx.fillStyle = color;
    ctx.beginPath();
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2 + noise(seed, 1);
      const d = r * k * (0.8 + noise(seed, i + 2) * 0.36);
      ctx.lineTo(x + Math.cos(a) * d, y + dy * r + Math.sin(a) * d * 0.62);
    }
    ctx.fill();
  }
}

/** How far the steps at the end of the quay come forward, in units. */
const STEPS_REACH = 9;

/** The quay in front of it all, with steps down into the water. */
export function drawQuay(ctx: Ctx, c: Composition, v: View): void {
  const { house: { x, y, u }, quay } = c;
  const top = x + (QUAY_END - 3) * u;
  const low = y + quay;
  // What it throws on the water
  const gloom = ctx.createLinearGradient(0, low, 0, low + 13 * u);
  gloom.addColorStop(0, 'rgba(6, 11, 28, 0.62)');
  gloom.addColorStop(1, 'rgba(6, 11, 28, 0)');
  ctx.fillStyle = gloom;
  ctx.beginPath();
  ctx.moveTo(v.left, low - 1);
  ctx.lineTo(top + 7 * u, low - 1);
  ctx.quadraticCurveTo(top + 7 * u, low + 9 * u, top - 13 * u, low + 13 * u);
  ctx.lineTo(v.left, low + 13 * u);
  ctx.fill();

  const steps = Math.max(4, Math.round(quay / (1.5 * u)));
  const [deep, down] = [(STEPS_REACH * u) / steps, quay / steps];
  const wall = ctx.createLinearGradient(0, y, 0, low);
  wall.addColorStop(0, '#26315a');
  wall.addColorStop(1, '#121a37');
  ctx.fillStyle = wall;
  ctx.beginPath();
  ctx.moveTo(v.left, y);
  ctx.lineTo(top, y);
  for (let i = 1; i <= steps; i++) {
    ctx.lineTo(top + (i - 1) * deep, y + i * down);
    ctx.lineTo(top + i * deep, y + i * down);
  }
  ctx.lineTo(top + STEPS_REACH * u, low + 0.8 * u);
  ctx.lineTo(v.left, low + 0.8 * u);
  ctx.fill();
  // Joints between the stones
  ctx.fillStyle = 'rgba(6, 9, 24, 0.45)';
  const courses = Math.max(2, Math.round(quay / (3.4 * u)));
  const course = quay / courses;
  for (let row = 0; row < courses; row++) {
    const right = top + (Math.floor((row * course) / down) - 0.4) * deep;
    if (row > 0) ctx.fillRect(v.left, y + row * course, right - v.left, 0.3 * u);
    for (let i = Math.floor((v.left - x) / u / 7) - 1; i * 7 < QUAY_END; i++) {
      const at = x + (i * 7 + (row % 2) * 3.5) * u;
      if (at < right) ctx.fillRect(at, y + row * course, 0.3 * u, course);
    }
  }
  // The edges catch what light there is
  ctx.fillStyle = '#39456f';
  for (let i = 1; i < steps; i++) ctx.fillRect(top + (i - 1) * deep, y + i * down, deep + 0.3 * u, 0.5 * u);
  ctx.fillStyle = '#46548a';
  ctx.fillRect(v.left, y - 0.6 * u, top + 0.5 * u - v.left, 1.5 * u);
  // Stones at its foot, larger ones where it ends
  for (let i = 0; i < 9; i++) shoreRock(ctx, top + (8.2 + i * 1.3 - (i % 2) * 0.8) * u, low + (0.5 - i * 0.4 + noise(i, 111)) * u, (2 - i * 0.1 + noise(i, 112) * 0.7) * u, i + 540);
}

export const FLOORS = 4;
export const FLOOR_H = 11.6;
/** Middle of the lit window, as in the emblem: the middle one of the second floor from the top. */
const LAMP = { x: 0, y: -HOUSE.wall + 5 + FLOOR_H + 4.1 } as const;
/** The middle of the upper edge of one of its windows, and what is one: the door is where the last would be. */
const homePane = (floor: number, column: number): { readonly x: number; readonly y: number } => ({ x: column * 12.6, y: -HOUSE.wall + 5 + floor * FLOOR_H });
const isLamp = (floor: number, column: number): boolean => floor === 1 && column === 0;
const isDoor = (floor: number, column: number): boolean => floor === FLOORS - 1 && column === 0;
const GLASS = { w: 8, h: 8.2 } as const;
const glassAt = ({ x, y }: { readonly x: number; readonly y: number }): Glass => ({ x: x - GLASS.w / 2, y, ...GLASS });

/** What the light of the lighthouse falls on. */
export const FRONTS: readonly Front[] = [
  { x: CLOCK_TOWER.x, half: CLOCK_TOWER.half, tall: CLOCK_TOWER.wall, panes: [] },
  {
    x: 0, half: HOUSE.half, tall: HOUSE.wall + 2.4, door: 'office', lamp: glassAt(homePane(1, 0)),
    panes: Array.from({ length: FLOORS }, (_, floor) => [-1, 0, 1].filter((column) => !isLamp(floor, column) && !isDoor(floor, column)).map((column) => glassAt(homePane(floor, column)))).flat(),
  },
  ...NEIGHBOURS.map(({ x, half, wall, floors }, i) => ({ x, half, tall: wall, panes: Array.from({ length: floors }, (_, floor) => glassAt(neighbourPane(i as 0 | 1, floor))) })),
  { x: TEAM_HOUSE.x, half: TEAM_HOUSE.half, tall: TEAM_HOUSE.wall + 2.4, door: 'team', panes: TEAM_PANES },
];

/** The emblem of the game, grown into a building. In its own units, foot at the origin. */
export function drawHouse(ctx: Ctx, lit: number): void {
  const { half, wall } = HOUSE;
  const face = ctx.createLinearGradient(-half, 0, half, 0);
  face.addColorStop(0, '#2f3f73');
  face.addColorStop(0.55, '#27345f');
  face.addColorStop(1, '#1b2548');
  ctx.fillStyle = face;
  ctx.fillRect(-half, -wall, half * 2, wall);
  // Shade towards the street
  const shade = ctx.createLinearGradient(0, -wall, 0, 0);
  shade.addColorStop(0, 'rgba(8, 12, 32, 0)');
  shade.addColorStop(1, 'rgba(8, 12, 32, 0.55)');
  ctx.fillStyle = shade;
  ctx.fillRect(-half, -wall, half * 2, wall);
  // Parapet
  box(ctx, -half - 1.2, -wall - 2.4, half * 2 + 2.4, 3.6, 0.6, '#3a4a80');
  box(ctx, -half - 1.2, -wall - 2.4, half * 2 + 2.4, 0.9, 0.4, '#5568a4');
  for (let floor = 1; floor < FLOORS; floor++) box(ctx, -half, -wall + 3.4 + floor * FLOOR_H, half * 2, 0.7, 0, 'rgba(8, 12, 32, 0.35)');

  for (let floor = 0; floor < FLOORS; floor++) {
    for (const column of [-1, 0, 1]) {
      const { x, y } = homePane(floor, column);
      if (isDoor(floor, column)) {
        door(ctx, x, y);
        continue;
      }
      const awake = isLamp(floor, column) && lit > 0;
      box(ctx, x - 4.7, y - 0.7, 9.4, 9.6, 0.7, '#141c3a');
      if (awake) burningWindow(ctx, x, y);
      else glass(ctx, x, y);
      box(ctx, x - 5.4, y + 8.5, 10.8, 1.2, 0.3, awake ? '#ffe6ac' : '#4a5c94');
    }
  }
}

/** The way in, lit from behind. */
function drawOfficeDoor(ctx: Ctx, amount: number): void {
  if (amount <= 0) return;
  const y = -HOUSE.wall + 5 + (FLOORS - 1) * FLOOR_H;
  for (const side of [-1, 1]) box(ctx, side * 2.3 - 2, y + 2.2, 4, 9, 0.4, rgba([255, 223, 154], amount));
  for (const side of [-1, 1]) box(ctx, side * 0.7 - 0.2, y + 6, 0.4, 1.8, 0.2, '#8a5a2c');
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  glow(ctx, 0, y + 7, 15, WARM, 0.55 * amount);
  ctx.restore();
  spill(ctx, 0, -5, 5, 11, amount);
}

/** A window with nobody behind it. */
export function glass(ctx: Ctx, x: number, y: number): void {
  const pane = ctx.createLinearGradient(0, y, 0, y + 8.2);
  pane.addColorStop(0, '#3c4d80');
  pane.addColorStop(1, '#2a3868');
  ctx.fillStyle = pane;
  ctx.fillRect(x - 4, y, 8, 8.2);
  ctx.fillStyle = 'rgba(190, 206, 255, 0.1)';
  ctx.beginPath();
  ctx.moveTo(x - 4, y + 5);
  ctx.lineTo(x + 1, y);
  ctx.lineTo(x + 3, y);
  ctx.lineTo(x - 4, y + 7);
  ctx.fill();
  ctx.fillStyle = '#141c3a';
  ctx.fillRect(x - 0.3, y, 0.6, 8.2);
}

/** The same with its frame and sill, for the houses next door. */
export function darkPane(ctx: Ctx, x: number, y: number): void {
  box(ctx, x - 4.7, y - 0.7, 9.4, 9.6, 0.7, '#141c3a');
  glass(ctx, x, y);
  box(ctx, x - 5.4, y + 8.5, 10.8, 1.2, 0.3, '#4a5c94');
}

export function burningWindow(ctx: Ctx, x: number, y: number): void {
  const light = ctx.createLinearGradient(0, y, 0, y + 8.2);
  light.addColorStop(0, '#ffeeb8');
  light.addColorStop(1, '#ffb43a');
  ctx.fillStyle = light;
  ctx.fillRect(x - 4, y, 8, 8.2);
  // What a night needs: a lamp, a screen, something hot
  ctx.fillStyle = 'rgba(107, 61, 16, 0.72)';
  ctx.fillRect(x - 4, y + 7, 8, 1.2);
  ctx.fillRect(x - 0.2, y + 3.7, 3.4, 2.4);
  ctx.fillRect(x + 1.2, y + 6, 0.6, 1.1);
  ctx.fillRect(x - 3, y + 6.7, 1.7, 0.4);
  ctx.fillRect(x - 2.4, y + 3.9, 0.45, 3);
  ctx.beginPath();
  ctx.moveTo(x - 3.4, y + 4.2);
  ctx.lineTo(x - 2.7, y + 2.5);
  ctx.lineTo(x - 1.6, y + 2.5);
  ctx.lineTo(x - 0.9, y + 4.2);
  ctx.fill();
}

function door(ctx: Ctx, x: number, y: number): void {
  box(ctx, x - 5.4, y + 0.4, 10.8, 11, 0.6, '#141c3a');
  for (const side of [-1, 1]) box(ctx, x + side * 2.3 - 2, y + 2.2, 4, 9, 0.4, '#33426f');
  for (const side of [-1, 1]) box(ctx, x + side * 0.7 - 0.2, y + 6, 0.4, 1.8, 0.2, '#b98d3a');
  box(ctx, x - 6.6, y - 0.5, 13.2, 2.1, 0.5, '#6f4350');
  for (let i = 0; i < 3; i++) box(ctx, x - 4.4 + i * 4.4 - 1.1, y - 0.5, 2.2, 2.1, 0.3, '#a8939c');
}

/** The door on the roof, in units of the building, up from the edge of the roof. */
const ROOF_DOOR = { x: 14, half: 3.4, high: 13 } as const;

/** It stands open, and the light of the stairs falls out. */
function drawRoofDoor(ctx: Ctx, open: number): void {
  if (open <= 0) return;
  const { x, half, high } = ROOF_DOOR;
  const y = -HOUSE.wall - 2;
  box(ctx, x - half, y - high, half * 2 * open, high, 0.2, '#ffdf9a');
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  glow(ctx, x, y - high / 2, 13, WARM, 0.6 * open);
  ctx.restore();
}

/** Everything on the roof but the two who live there at night. */
export function drawRoof(ctx: Ctx): void {
  ctx.save();
  ctx.translate(0, -HOUSE.wall - 2);
  // The way up, high enough for whoever lives here
  box(ctx, 8, -15.2, 12.2, 15.4, 0.4, '#222e57');
  box(ctx, 7.4, -16.2, 13.4, 1.6, 0.4, '#3a4a80');
  box(ctx, ROOF_DOOR.x - ROOF_DOOR.half - 0.5, -ROOF_DOOR.high - 0.5, ROOF_DOOR.half * 2 + 1, ROOF_DOOR.high + 0.5, 0.4, '#17204a');
  box(ctx, ROOF_DOOR.x - ROOF_DOOR.half, -ROOF_DOOR.high, ROOF_DOOR.half * 2, ROOF_DOOR.high, 0.2, '#33426f');
  box(ctx, ROOF_DOOR.x - ROOF_DOOR.half + 0.9, -6.6, 0.5, 1.7, 0.2, '#b98d3a');
  // Aerial and water tank
  ctx.fillStyle = '#2c3967';
  ctx.fillRect(-19.2, -15, 0.7, 15);
  for (const [y, w] of [[-14.2, 4.4], [-12.2, 5.6], [-10.2, 4.4]] as const) ctx.fillRect(-18.85 - w / 2, y, w, 0.5);
  ctx.restore();
}

export function drawIsland(ctx: Ctx, { tower: at }: Composition): void {
  if (!at) return;
  ctx.save();
  ctx.translate(at.x, at.y);
  ctx.scale(at.u, at.u);
  ctx.translate(-LENS.x, -ISLAND.foot);
  // Water breaks around the foot of the rocks
  disc(ctx, LENS.x, 33.4, 19.5, 2, 'rgba(190, 216, 244, 0.13)');
  for (let i = 0; i < 15; i++) {
    const side = (i / 14 - 0.5) * 2;
    rock(ctx, LENS.x + side * 15.4, 31 + noise(i, 22) * 2.2 + side ** 2 * 1, 2.5 + noise(i, 23) * 1.7 - side ** 2 * 0.5, i + 300);
  }
  tower(ctx);
  for (let i = 0; i < 5; i++) rock(ctx, LENS.x + 7 + i * 2.6, 32.4 + noise(i, 27), 1.7 + noise(i, 28), i + 340);
  ctx.translate(LENS.x, ISLAND.foot);
  drawIslandDoor(ctx);
  ctx.restore();
}

/** Paints in units of the building, from the middle of its foot. */
function inTown(ctx: Ctx, { house: { x, y, u } }: Composition, paint: () => void): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(u, u);
  paint();
  ctx.restore();
}

interface Pane { readonly x: number; readonly y: number; readonly size: number }
/** What stands on the quay, with how much it hides of the houses behind. */
const FRONT = [
  { x: 0, half: HOUSE.half, high: HOUSE.h },
  { x: TEAM_HOUSE.x, half: TEAM_HOUSE.half, high: TEAM_HOUSE.top },
  { x: CLOCK_TOWER.x, half: CLOCK_TOWER.half, high: CLOCK_TOWER.top },
  ...NEIGHBOURS.map(({ x, half, wall }) => ({ x, half, high: wall + 9 })),
];

/** The upper edge of some windows of the houses on the shore and in the middle row, where a light may come on. */
function sleeplessPanes(c: Composition): Pane[] {
  const panes: Pane[] = [];
  const { x: hx, y: hy, u } = c.house;
  eachHouse(c, { left: 0, top: 0, right: c.w, bottom: c.h }, (row, i, x, y, size, tall) => {
    if (row !== 1 && i < 900) return;
    const { w } = ROWS[row]!;
    const gap = w / (w > 16 ? 3 : 2);
    for (let floor = 0; floor * 6 + 3 < tall - 3; floor++) {
      if (noise(i * 10 + row, floor * 5) < 0.08 || noise(i, floor + 310) > 0.4) continue;
      const pane = { x: x + gap * 0.5 * size, y: y + (-tall + 3 + floor * 6) * size, size };
      const [at, up] = [(pane.x - hx) / u, (hy - pane.y) / u];
      // Only where no other house stands in front of it
      if (at > TOWN.left - 1 && !FRONT.some((f) => Math.abs(at - f.x) < f.half + 2.5 && up < f.high + 4)) panes.push(pane);
    }
  });
  return panes;
}

/** Whether there is nothing but sky at (x, y): above the hills and the roofs with whatever stands on them, and beside the tower. */
export function isSky(c: Composition, x: number, y: number): boolean {
  const { house: { x: hx, y: hy, u }, tower: at } = c;
  const [across, up] = [(x - hx) / u, (hy - y) / u];
  if (y > c.horizon - (Math.max(hillAt(across, 0), hillAt(across, 1)) + 1.5) * u) return false;
  if (FRONT.some((f) => Math.abs(across - f.x) < f.half + 2 && up < f.high + 1)) return false;
  if (at && Math.abs(x - at.x) < 8 * at.u && y > at.y - ISLAND.h * at.u) return false;
  let free = true;
  eachHouse(c, { left: 0, top: 0, right: c.w, bottom: c.h }, (row, _, left, foot, size, tall) => {
    if (x > left - size && x < left + (ROWS[row]!.w + 1) * size && y > foot - (tall + 8) * size) free = false;
  });
  return free;
}

/** Whether there is nothing but open water at (x, y): off the shore and its stones, off the quay with the jetty and the rowing boat, and clear of the island. */
export function isSea(c: Composition, x: number, y: number): boolean {
  const { house: { x: hx, y: hy, u }, tower: at, quay } = c;
  if (x < 0 || x > c.w || y > c.h || y < c.horizon + 0.8 * u) return false;
  const [across, down] = [(x - hx) / u, (y - hy - quay) / u];
  const shore = shoreAt(c, x);
  // Along the shore lie stones, along the wall of the quay there are none
  if (y < shore + (across < QUAY_END - 6 ? 1.1 : 2.6 * sizeAt(c, shore)) * u) return false;
  const boat = rowboatAt(0);
  if (across > QUAY_END - 3 && across < QUAY_END + 15 && down < 4) return false;
  if (Math.abs(across - boat.x) < 6.8 && Math.abs(down - boat.y) < 2.6) return false;
  if (!at) return true;
  const [aside, below] = [(x - at.x) / at.u, (y - at.y) / at.u];
  return !(Math.abs(aside) < 6.4 && below < 2 && below > -ISLAND.h) && (aside / 19) ** 2 + ((below - 1.4) / 4.6) ** 2 > 1;
}

// --- Things that do ----------------------------------------------------------------

/** The curtain of light is drawn aside, and somebody comes to stand in it. */
function drawSomebodyHome(ctx: Ctx, c: Composition, alive: number): void {
  inTown(ctx, c, () => {
    const [x, y] = [LAMP.x, LAMP.y - 4.1];
    ctx.beginPath();
    ctx.rect(x - 4, y, 8, 8.2);
    ctx.clip();
    ctx.fillStyle = `rgba(255, 246, 214, ${0.55 * alive})`;
    ctx.fillRect(x - 4, y, 8, 8.2);
    const at = x + 5.5 - 4.6 * alive;
    disc(ctx, at, y + 4.1, 1.7, 1.8, '#7a4716');
    disc(ctx, at, y + 8.6, 2.7, 3, '#7a4716');
  });
}

function drawWindowLight(ctx: Ctx, c: Composition, lit: number, time: number, far: number): void {
  if (lit <= 0) return;
  const { x, y, u } = c.house;
  const breath = 1 + 0.05 * Math.sin(time * 1.1);
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  for (const [r, alpha] of [[34, 0.3], [17, 0.42], [9, 0.4]] as const) glow(ctx, x + LAMP.x * u, y + LAMP.y * u, r * u * (0.4 + 0.6 * lit) * breath, WARM, Math.min(1, alpha * lit) * far);
  ctx.restore();
}

/** The one window, the two other places and the lantern of the jetty, on the water in front of the town. */
export function drawReflections(ctx: Ctx, c: Composition, lit: number, team: number, clock: number, time: number): void {
  const quay = c.quay / c.house.u;
  const top = quay + 1.3;
  inTown(ctx, c, () => {
    if (lit > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      ctx.translate(0, top);
      ctx.scale(1, 0.62);
      glow(ctx, 0, 0, 15 * lit, WARM, 0.3 * Math.min(1, lit));
      ctx.restore();
      drawStreak(ctx, 0, top, 8.6, 11, [255, 205, 120], 0.72 * Math.min(1, lit), time);
    }
    if (team > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      ctx.translate(TEAM_HOUSE.x, top);
      ctx.scale(1, 0.42);
      glow(ctx, 0, 0, 30, WARM, 0.3 * team);
      ctx.restore();
    }
    drawStreak(ctx, TEAM_HOUSE.x, top, 12, 11, [255, 205, 120], 0.6 * team, time + 3);
    for (const d of [-16, 16]) drawStreak(ctx, TEAM_HOUSE.x + d, top, 8, 8, [255, 205, 120], 0.36 * team, time + d);
    drawStreak(ctx, CLOCK_TOWER.x, top, 5, 6, [255, 230, 180], 0.34 * clock, time + 5);
    const { lamp } = jettyOf(quay);
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    glow(ctx, lamp.x + 1.7, lamp.y + 1.3, 10, WARM, 0.5);
    ctx.restore();
    drawStreak(ctx, lamp.x + 1.7, top + 1, 2.6, 6, [255, 205, 120], 0.55, time);
  });
}

/** Now and then somebody in the town cannot sleep either. */
function drawSleepless(ctx: Ctx, panes: readonly Pane[], time: number, calm: boolean): void {
  for (const [i, { x, y, size }] of panes.entries()) {
    if (noise(i, 300 + (calm ? 0 : Math.floor(time / 14 + noise(i, 301)) % 89)) > 0.3) continue;
    ctx.fillStyle = noise(i, 302) > 0.25 ? '#e8b765' : '#8fb2e6';
    ctx.fillRect(x - 1.3 * size, y, 2.6 * size, 3.4 * size);
  }
}

/** How large the watchkeeper is in the town: about one storey and a quarter, in the town's units for each of his own. */
export const PERSON = (11.6 * 1.25) / 19.4;
/** Where the two on the roof stand, in units of the building, and how large the cat is. */
export const KEEPER_AT = { x: -8.4, y: -HOUSE.wall - 1.6 } as const;
export const CAT_AT = { x: 1, y: -HOUSE.wall - 1.5, s: 0.86 * PERSON } as const;
/** The cat of the island, measured from the foot of the tower in its units. */
export const PUSULA_AT = { x: 11.2, y: 0.7, s: 0.5 } as const;
/** A small lamp far out: how much of its beam is seen. */
const FAR_BEAM = 0.62;

function drawRooftop(ctx: Ctx, c: Composition, dress: Dress, time: number, calm: boolean, change: Changes | null, step: Step | null): void {
  inTown(ctx, c, () => {
    if (step) drawRoofDoor(ctx, step.open);
    ctx.save();
    ctx.translate(KEEPER_AT.x, KEEPER_AT.y);
    ctx.scale(PERSON, PERSON);
    // It stays where it is while he is away
    ctx.save();
    ctx.translate(-6.2, -0.6);
    drawLantern(ctx, time, calm);
    ctx.restore();
    if (step) {
      ctx.translate(step.x / PERSON, 0);
      ctx.scale(step.size, step.size);
      fade(ctx, step.shown);
    }
    if (!step || step.shown > 0) drawCharacter(ctx, {
      at: { x: 0, y: 0 }, facing: { x: 0.42, y: 0.9 }, stride: 0, gait: 0, ...dress, energy: 1, time, hop: 0, mug: true, working: false, dismay: 0, calm,
      ...(step ? { facing: step.facing, stride: step.stride, gait: step.gait } : change?.keeper),
    });
    ctx.restore();
    ctx.translate(CAT_AT.x, CAT_AT.y);
    ctx.scale(CAT_AT.s, CAT_AT.s);
    if (change) change.officeCat(ctx);
    else sittingCat(ctx, COAT, time, calm);
  });
}

function drawIslandCat(ctx: Ctx, { tower: at }: Composition, time: number, calm: boolean, change: Changes | null): void {
  if (!at) return;
  ctx.save();
  ctx.translate(at.x + PUSULA_AT.x * at.u, at.y + PUSULA_AT.y * at.u);
  ctx.scale(at.u * PUSULA_AT.s, at.u * PUSULA_AT.s);
  if (change) change.islandCat(ctx);
  else sittingCat(ctx, SEA_COAT, time + 2, calm);
  ctx.restore();
}

/** Where the light of the tower burns. */
export const lensOf = (at: NonNullable<Composition['tower']>): { readonly x: number; readonly y: number } => ({ x: at.x, y: at.y + (LENS.y - ISLAND.foot) * at.u });

/** How finely the ray changes along its way. */
const RAY_STOPS = 24;

/** The beam goes round: across the picture, towards us, and away behind the tower. `doors`: how much light there is behind each of them, where the beam steps back. */
export function drawBeam(ctx: Ctx, c: Composition, time: number, calm: boolean, lamp = 1, power = 1, turn = 0, doors: (door: Door) => number = () => 0): void {
  const { tower: at } = c;
  if (!at) return;
  const { x, y } = lensOf(at);
  const angle = beamAngle(time, calm, turn);
  const across = Math.cos(angle);
  const near = Math.sin(angle);
  const reach = Math.max(c.w, 620) * 0.92;
  const strength = power * (0.5 + 0.14 * near) * clamp01((Math.abs(across) - 0.08) / 0.35);
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  if (strength > 0.01) {
    const tx = x + across * reach;
    const ty = y + near * reach * 0.09 - reach * 0.03;
    const ray = ctx.createLinearGradient(x, y, tx, ty);
    // Below the town it only crosses the water
    const isOver = across < 0 && y < c.house.y;
    for (let i = 0; i <= RAY_STOPS; i++) {
      const k = i / RAY_STOPS;
      const much = k < 0.35 ? mix(1, 0.42, k / 0.35) : mix(0.42, 0, (k - 0.35) / 0.65);
      ray.addColorStop(k, rgba(BEAM, strength * much * (isOver ? rayOver(FRONTS, (mix(x, tx, k) - c.house.x) / c.house.u, doors) : 1)));
    }
    ctx.fillStyle = ray;
    for (const spread of [0.07, 0.035]) {
      const half = reach * spread * Math.abs(across) * (1 + near * 0.25);
      ctx.beginPath();
      ctx.moveTo(x, y - at.u * 0.7);
      ctx.lineTo(tx, ty - half);
      ctx.lineTo(tx, ty + half);
      ctx.lineTo(x, y + at.u * 0.7);
      ctx.fill();
    }
  }
  glow(ctx, x, y, at.u * (6.5 + 2.5 * Math.max(0, near)), BEAM, 0.75 * lamp);
  ctx.restore();
  if (lamp < 1) box(ctx, x - 2.95 * at.u, y - 2.35 * at.u, 5.9 * at.u, 4.85 * at.u, 0.4 * at.u, `rgba(52, 46, 72, ${0.88 * (1 - lamp)})`);
  disc(ctx, x, y, at.u * 0.95, at.u * 0.95, lamp > 0.5 ? '#fffbe8' : '#8d7f86');
}

const RIPPLES = 64;

export function drawRipples(ctx: Ctx, c: Composition, time: number, sky: Sky = NIGHT): void {
  const { house: { x: hx, y: hy, u }, moon } = c;
  ctx.lineCap = 'round';
  for (let i = 0; i < RIPPLES; i++) {
    const t = noise(i, 11) ** 1.4;
    const y = c.horizon + 4 + t * (c.h - c.horizon - 4);
    const long = 5 + t * 18;
    const x = (noise(i, 12) * c.w + time * (2 + t * 5)) % c.w;
    // Not on land
    if (y < shoreAt(c, x) + 2 * u || (x < hx + (QUAY_END + 8) * u && y < hy + c.quay + 1.5 * u)) continue;
    ctx.strokeStyle = rgba(sky.glint, 0.13 + 0.17 * (0.5 + 0.5 * Math.sin(time * 0.9 + i)));
    ctx.lineWidth = 1 + t * 1.3;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + long / 2, y - 2 - t * 2, x + long, y);
    ctx.stroke();
  }
  if (moon.r === 0) return;
  // The moon on the water, from where the water begins below it
  const top = Math.max(c.horizon, shoreAt(c, moon.x) + 2 * u) + 4;
  for (let i = 0; i < 11; i++) {
    const w = moon.r * (0.7 + i * 0.16) * (0.75 + 0.25 * Math.sin(time * 1.3 + i * 1.7));
    box(ctx, moon.x - w / 2 + Math.sin(time * 0.8 + i) * 3, top + i * (4 + i * 0.7), w, 1.8, 0.9, `rgba(232, 232, 220, ${(0.42 - i * 0.034) * sky.moon})`);
  }
}

export interface BoatPlace {
  readonly x: number;
  readonly y: number;
  /** Pixels per unit of the boat. */
  readonly size: number;
  /** 1 sails to the right, to the island; -1 comes back. */
  readonly dir: 1 | -1;
}

/** Where the boat is on its way from the jetty, 0, to the landing on the far side of the island, 1. */
export function onTheWay(c: Composition, way: number, dir: 1 | -1): BoatPlace | null {
  const { house: { x, y, u }, tower: at } = c;
  if (!at) return null;
  const size = Math.max(3.4, Math.min(8, at.u * 0.9));
  const from = { x: Math.min(x + (jettyOf(0).to + 1) * u + size * 3, c.w - size * 3), y: y + c.quay + 1.5 * u };
  const to = { x: Math.min(at.x + 20.5 * at.u, c.w - size * 4), y: at.y + 1.2 * at.u };
  // Out into the bay in a wide bend, and behind the tower
  const bend = { x: mix(from.x, to.x, 0.5), y: to.y - from.y > 60 * u ? mix(from.y, to.y, 0.5) : c.horizon - 8 * u };
  const [a, b, d] = [(1 - way) ** 2, 2 * way * (1 - way), way ** 2];
  const py = Math.max(c.horizon + 0.8 * size, a * from.y + b * bend.y + d * to.y);
  // The nearer to us, the larger
  const near = clamp01((py - c.horizon) / Math.max(1, from.y - c.horizon));
  return { x: a * from.x + b * bend.x + d * to.x, y: py, size: size * (0.72 + 0.38 * near), dir };
}

const soft = (t: number): number => {
  const k = clamp01(t);
  return k * k * (3 - 2 * k);
};

/** Its timetable: how far over and back it is, 0..1. */
export const rideAt = (time: number): number => (((time / BOAT_SECONDS + 0.14) % 1) + 1) % 1;
/** It goes over and comes back, and waits a while at both ends. */
export const wayAt = (ride: number): { readonly way: number; readonly dir: 1 | -1 } => (ride < 0.52 ? { way: soft((ride - 0.06) / 0.38), dir: 1 } : { way: 1 - soft((ride - 0.56) / 0.38), dir: -1 });

export function boatAt(c: Composition, time: number, calm: boolean): BoatPlace | null {
  const { way, dir } = calm ? ({ way: 0.3, dir: 1 } as const) : wayAt(rideAt(time));
  return onTheWay(c, way, dir);
}

/** Between the town and the island, all night long. */
export function drawBoat(ctx: Ctx, c: Composition, time: number, calm: boolean, change: Changes | null): void {
  const place = change?.boat ?? boatAt(c, time + (change?.boatAhead ?? 0), calm);
  if (!place) return;
  ctx.save();
  ctx.translate(place.x, place.y);
  ctx.scale(place.size * place.dir, place.size);
  boat(ctx, { time, calm }, 0, 0, 1, 3, change?.boatLamp);
  ctx.restore();
}

// --- All of it ---------------------------------------------------------------------

/** So long the bell of the clock tower swings after a press. */
const TOLL_MS = 1_800;

interface ShowOptions {
  readonly town?: Town;
  readonly attention?: Attention | null;
  readonly onCompose?: (c: Composition) => Partial<Town> | void;
}

export class Panorama {
  readonly canvas: HTMLCanvasElement = h('canvas', { class: 'panorama', 'aria-hidden': 'true' });
  private readonly behind = new Backcloth();
  private readonly island = new Backcloth();
  private readonly motion = matchMedia('(prefers-reduced-motion: reduce)');
  private spots: { readonly office: HTMLElement; readonly light: HTMLElement | null } | null = null;
  private watch: ResizeObserver | null = null;
  private now: Composition | null = null;
  private guest: Guest | null = null;
  private frame = 0;
  private drawnAt = -Infinity;
  private dress: Dress = { hoodie: '#6fb7ff' };
  private town: Town = ASLEEP;
  private attention: Attention | null = null;
  /** How it was held in the frame before: what stands still is worth painting sharp. */
  private held: Look = STILL;
  private onCompose: (c: Composition) => Partial<Town> | void = () => {};
  private panes: { readonly c: Composition; readonly list: readonly Pane[] } | null = null;
  private mood: (at: number) => Mood | null = () => null;
  /** Pixels of the screen per pixel of the page that the canvas was made for. */
  private density = 0;
  /** Ends the wait for another density. */
  private densityWatch: AbortController | null = null;

  constructor(private readonly clock: () => Date = () => new Date()) {
    // Without motion there are no frames, but the clock on its tower goes on
    if (this.motion.matches) window.setInterval(() => this.wake(), 30_000);
    // A window over the picture has gone. The event does not bubble, but it can be caught on its way down.
    document.addEventListener('close', () => this.wake(), true);
  }

  /**
   * Shows the picture in `page`, composed around the two empty elements where the places
   * stand. `onCompose` hears where everything has come to stand whenever that changes, and may
   * add to what is known about the town.
   */
  show(page: HTMLElement, spots: { readonly office: HTMLElement; readonly light: HTMLElement | null }, { town = ASLEEP, attention = null, onCompose = () => {} }: ShowOptions = {}): void {
    this.spots = spots;
    Object.assign(this, { town, attention, onCompose });
    this.now = null;
    this.mood = () => null;
    this.guest = null;
    page.prepend(this.canvas);
    if (typeof ResizeObserver === 'undefined') return;
    this.watch?.disconnect();
    this.watch = new ResizeObserver(() => this.fit());
    for (const el of [this.canvas, spots.office, ...(spots.light ? [spots.light] : [])]) this.watch.observe(el);
    this.watchDensity();
    this.fit();
  }

  /**
   * Dragged to another screen, the page keeps its size and only the pixels change. While the
   * picture moves, every frame looks for that; without motion there are none, only this event.
   */
  private watchDensity(): void {
    this.densityWatch?.abort();
    this.densityWatch = new AbortController();
    matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`).addEventListener('change', () => {
      this.watchDensity();
      this.fit();
    }, { signal: this.densityWatch.signal });
  }

  /** What has come on so far, asked for in every frame with the time of performance.now(). null: everything. */
  setMood(mood: (at: number) => Mood | null): void {
    this.mood = mood;
    this.wake();
  }

  /** Lets somebody change the picture, until another page shows it. */
  invite(guest: Guest): void {
    this.guest = guest;
    this.wake();
  }

  /** What is where in it right now; null while it is not there at all. */
  get composition(): Composition | null {
    return this.now;
  }

  /** He goes home over the roof, or comes out again; null: he stands where he always does. Nobody walks for whoever wants nothing to move. */
  walk(way: 'in' | 'out' | null, began = performance.now()): void {
    this.walking = way && !this.motion.matches ? { way, began } : null;
    this.wake();
  }
  private walking: { readonly way: 'in' | 'out'; readonly began: number } | null = null;
  /** Once he is in he stays there; once he is out it is over. */
  private stepAt(at: number): Step | null {
    const { walking } = this;
    if (!walking || (walking.way === 'out' && at - walking.began >= WALK.outMs)) return (this.walking = null);
    return stepOf(walking.way, Math.max(0, at - walking.began));
  }

  /** Where in the picture something is that is seen at (x, y) of the canvas. */
  under(x: number, y: number): { readonly x: number; readonly y: number } {
    return { x: (x - this.held.x) / this.held.s, y: (y - this.held.y) / this.held.s };
  }

  /** The other way round: where on the canvas something of the picture is seen. */
  over(x: number, y: number): { readonly x: number; readonly y: number } {
    return { x: this.held.x + x * this.held.s, y: this.held.y + y * this.held.s };
  }

  /** Somebody has come to the plaza, or gone; or the flag has. */
  setGlance(glance: Glance | null, flag: FlagSign | null): void {
    this.town = { ...this.town, glance, flag };
    this.wake();
  }

  setDress(dress: Dress): void {
    this.dress = dress;
    this.wake();
  }

  private fit(): void {
    const { canvas, spots } = this;
    if (!spots || !canvas.isConnected) {
      this.watch?.disconnect();
      this.densityWatch?.abort();
      return;
    }
    // Not as large as it looks at the moment: it may still be drawing back out of the opening
    const whole = { width: canvas.offsetWidth, height: canvas.offsetHeight };
    if (!whole.width || !whole.height) return;
    // More than two dots per pixel costs a lot and cannot be told apart
    this.density = window.devicePixelRatio;
    const scale = Math.min(2, this.density || 1);
    const [w, tall] = [Math.round(whole.width * scale), Math.round(whole.height * scale)];
    if (canvas.width !== w || canvas.height !== tall) {
      canvas.width = w;
      canvas.height = tall;
    }
    // Not as it looks at the moment: the page may still be on its way up out of the opening
    const page = canvas.parentElement;
    const spotOf = (el: HTMLElement): Spot => {
      let [x, y] = [0, 0];
      for (let at: HTMLElement | null = el; at && at !== page; at = at.offsetParent as HTMLElement | null) {
        x += at.offsetLeft;
        y += at.offsetTop;
      }
      return { x, y, w: el.offsetWidth, h: el.offsetHeight };
    };
    this.now = compose(whole.width, whole.height, spotOf(spots.office), spots.light && spotOf(spots.light));
    this.town = { ...this.town, ...this.onCompose(this.now) };
    this.wake();
  }

  /** Paints at once and keeps going for as long as there is something to see. Under a window it stands still. */
  /** The bell of the clock tower swings, and the long hand goes once around. False while it still does. */
  ringTower(): boolean {
    const now = performance.now();
    if (now - this.rungAt < TOLL_MS) return false;
    this.rungAt = now;
    this.wake();
    // Without motion nobody asks for the next picture
    if (this.motion.matches) window.setTimeout(() => this.wake(), TOLL_MS);
    return true;
  }
  private rungAt = -Infinity;

  wake(): void {
    if (!this.now) return;
    this.drawnAt = -Infinity;
    cancelAnimationFrame(this.frame);
    this.tick(performance.now());
  }

  private readonly tick = (at: number): void => {
    if (!this.canvas.isConnected || !this.now) return;
    if (window.devicePixelRatio !== this.density) return this.fit();
    const mood = this.mood(at);
    const busy = mood !== null || this.walking !== null || ((this.guest?.isBusy(at) === true || this.attention?.isMoving(at) === true) && !this.motion.matches);
    // 24 pictures a second do for a quiet night; the browser stops asking when the page is hidden
    if (busy || at - this.drawnAt > 1000 / 24 - 4) {
      this.drawnAt = at;
      const look = mood || !this.attention ? STILL : this.attention.look(this.now, at);
      this.paint(this.now, at, mood, look);
      this.attention?.follow(this.now, look, at);
      this.held = look;
    }
    if ((busy || !this.motion.matches) && !document.querySelector('dialog[open]')) this.frame = requestAnimationFrame(this.tick);
  };

  private sleepless(c: Composition): readonly Pane[] {
    if (this.panes?.c !== c) this.panes = { c, list: sleeplessPanes(c) };
    return this.panes.list;
  }

  private sky: { readonly step: number; readonly it: Sky } | null = null;
  /** What the sky is like by the clock. */
  private skyNow(): Sky {
    const date = this.clock();
    const step = skyStep(date);
    if (this.sky?.step !== step) this.sky = { step, it: skyAt(date) };
    return this.sky!.it;
  }

  private paint(c: Composition, at: number, mood: Mood | null, look: Look): void {
    const ctx = this.canvas.getContext('2d');
    if (!ctx) return;
    const scale = this.canvas.width / c.w;
    const calm = this.motion.matches;
    const time = calm ? 1 : at / 1000;
    const { lit, stars, dark } = mood ?? AWAKE;
    const { team, plant, name, busy = false, glance = null, flag = null, bottle, waking } = this.town;
    // The opening has nothing on but the one window
    const opened = mood ? 0 : 1;
    const lightOf = (light: Light): number => (waking ? waking(light, at) : opened);
    const [ofTeam, ofClock, ofTower] = [team ? lightOf('team') : 0, lightOf('daily'), lightOf('lighthouse')];
    const { attention } = this;
    const door = (id: Door): number => (mood ? 0 : (attention?.light(id, at) ?? 0));
    ctx.setTransform(scale * look.s, 0, 0, scale * look.s, scale * look.x, scale * look.y);
    // A little further than the edge: the size of the page is seldom a whole number of dots
    const view: View = { left: -1, top: -1, right: c.w + 1, bottom: c.h + 1 };

    const change = mood ? null : (this.guest?.changes(c, at, calm) ?? null);
    const [phase, burns] = [change ? change.moon : 1, change ? change.lit : lit];

    const sky = this.skyNow();
    const unlit = unlitMoon(sky, c);
    const still = (to: Ctx): void => {
      drawSky(to, c, view, sky);
      drawStars(to, c, stars * sky.stars, null);
      if (phase !== null) drawMoon(to, c, stars * sky.moon, phase, unlit);
      drawHills(to, c, view, sky);
      drawSea(to, c, view, sky);
      drawShore(to, c, view, sky);
      drawCity(to, c, view, sky);
      const lot = lotOf(c);
      to.save();
      to.translate(lot.x, lot.y);
      to.scale(lot.size, lot.size);
      drawLot(to);
      to.restore();
      drawQuay(to, c, view);
      inTown(to, c, () => {
        drawTeamHouse(to);
        drawClockTower(to);
        drawNeighbours(to, darkPane);
        drawJetty(to, c.quay / c.house.u);
      });
      to.save();
      to.translate(c.house.x, c.house.y);
      to.scale(c.house.u, c.house.u);
      drawRoof(to);
      drawHouse(to, burns);
      to.restore();
    };
    const island = (to: Ctx): void => drawIsland(to, c);
    // While something changes everything is painted anew; afterwards most of it is only copied.
    const settled = !mood;
    // On its way closer it is the same painting, only laid down larger; where it comes to rest it is painted sharp
    const rests = look.x === this.held.x && look.y === this.held.y && look.s === this.held.s;
    const from: Seen | undefined = rests ? undefined : { a: scale, e: 0, f: 0 };
    const key = `${JSON.stringify(c)} ${JSON.stringify(rests ? look : STILL)}`;
    if (settled) this.behind.paint(ctx, `${key} ${phase} ${burns} ${this.sky!.step}`, still, from);
    else still(ctx);
    drawStars(ctx, c, stars * sky.stars, time);
    change?.sky(ctx, unlit);
    drawRipples(ctx, c, time, sky);
    drawBoat(ctx, c, time, calm, change);
    drawReflections(ctx, c, burns, ofTeam, ofClock, time);
    change?.sea(ctx, sky.glint);
    drawSleepless(ctx, this.sleepless(c), time, calm);
    const beam = (change?.beam ?? 1) * ofTower * sky.beam;
    inTown(ctx, c, () => {
      // Before whatever burns by itself, which is brighter
      if (c.tower) drawShoreLight(ctx, FRONTS, beamAngle(time, calm, change?.turn), beam, calm, burns > 0, door);
      if (team) drawTeamLights(ctx, time, calm, ofTeam, busy, glance);
      if (team && name) drawRoofSign(ctx, name, Math.max(ofTeam, UNLIT_SIGN, door('team')));
      // Nobody's building: it stands dark, and says only what it is. Not in the opening, which does not know yet
      if (!team && !mood) drawRoofSign(ctx, HOME_SIGNS.names.plaza, NOBODYS_SIGN, false);
      if (team && plant) drawTeamPlant(ctx, ofTeam);
      drawTeamDoor(ctx, door('team'));
      const toll = (at - this.rungAt) / TOLL_MS;
      const rings = toll >= 0 && toll < 1;
      drawClock(ctx, this.clock(), ofClock, rings && !calm ? toll * toll * (3 - 2 * toll) : 0);
      if (rings) drawBell(ctx, calm ? 0.4 : Math.sin(toll * Math.PI * 6) * 0.7 * (1 - toll));
      if (team && flag) drawTowerFlag(ctx, dressOfSign(flag), flag.low === true, time, calm, ofClock);
      else drawPennant(ctx, time, calm, ofClock);
      drawOfficeDoor(ctx, door('office'));
      drawRowboat(ctx, c.quay / c.house.u, time, calm, change?.rowboat);
      change?.town(ctx);
    });
    if (bottle && lightOf('bottle') > 0) drawBottle(ctx, bottle.x, bottle.y, 15, time, calm);
    if (settled) this.island.paint(ctx, key, island, from);
    else island(ctx);
    drawIslandCat(ctx, c, time, calm, change);
    drawBeam(ctx, c, time, calm, (change?.lamp ?? 1) * ofTower, beam * FAR_BEAM, change?.turn, door);
    const step = mood ? null : this.stepAt(at);
    drawRooftop(ctx, c, this.dress, time, calm, change, step);
    if (dark > 0) {
      ctx.fillStyle = `rgba(4, 6, 16, ${dark})`;
      ctx.fillRect(view.left, view.top, view.right - view.left, view.bottom - view.top);
    }
    if (step && step.alive > 0) drawSomebodyHome(ctx, c, step.alive);
    drawWindowLight(ctx, c, burns * (1 + 0.8 * (step?.alive ?? 0)), time, sky.lamps);
    if (!mood) attention?.shade(ctx, c, at, opened, sky.afterglow);
    change?.front(ctx);
  }
}

let shared: Panorama | null = null;
/** One for the whole page: the opening hands it over to the menu, and the menu to its next drawing. */
export const panorama = (): Panorama => (shared ??= new Panorama());
