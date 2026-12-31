/**
 * The covers on the big screen: a game's own place, as the game paints it, and whoever lives
 * here standing in it - a corner of the office, or the island from the water. Nothing of a night is in them - no alarm, no clock running down, no
 * bubble, no name on anything - so that the name of the game and its buttons, which lie over
 * the lower part, are the clearest things there.
 */
import { ROOM_SIZE, type ConditionKind, type Point } from '../../engine';
import { settingById, type SettingId } from '../../settings';
import { SCENE_ART } from '../scene';
import type { Stage } from '../scene/art';
import { sittingCat } from '../scene/cat';
import { gloom, halo } from '../scene/paint';
import type { Dress } from '../scene/wardrobe';

export interface Cover {
  readonly place: SettingId;
  /** What the night brings, so that the picture shows it. */
  readonly conditions: readonly ConditionKind[];
  /** Where whoever lives here stands, in units of the room, at their feet. */
  readonly hero: Point;
  /** Where that is to be on the screen, as shares of it. */
  readonly at: Point;
  /** How many units of the room the screen is wide, where its shape lets it. */
  readonly span: number;
  /** Where the cat sits; beside whoever lives here unless said otherwise. */
  readonly cat?: Point;
}

/** Whoever stands on a cover is a shade nearer than in the game; on the island, the tower needs the room. */
const HERO = 1.05;
const KEEPER = 0.78;

/**
 * Where the room lies on a screen of `w` by `h`: pixels to a unit, and where its corner is. The
 * screen never shows past a side or the back wall; under the room it may, where the words lie.
 */
export function framing({ place, hero, at, span }: Cover, w: number, h: number): { readonly k: number; readonly x: number; readonly y: number } {
  const k = Math.max(w / span, w / ROOM_SIZE);
  // The island is seen whole from side to side, and set so that its rocks come where they are wanted
  if (place === 'lighthouse') return { k: w / ROOM_SIZE, x: 0, y: at.y * h - hero.y * (w / ROOM_SIZE) };
  return {
    k,
    x: Math.min(0, Math.max(w - ROOM_SIZE * k, at.x * w - hero.x * k)),
    y: Math.min(0, at.y * h - hero.y * k),
  };
}

/** Somebody with a mug, turned to whoever looks, and a cat for company. */
function company(ctx: CanvasRenderingContext2D, place: SettingId, dress: Dress, hero: Point, cat: Point, scale: number): void {
  const art = SCENE_ART[place];
  ctx.save();
  ctx.translate(cat.x, cat.y);
  ctx.scale(scale, scale);
  sittingCat(ctx, art.cat.coat, 1, true);
  ctx.restore();
  ctx.save();
  ctx.translate(hero.x, hero.y);
  ctx.scale(scale, scale);
  art.drawCharacter(ctx, {
    at: { x: 0, y: 0 }, facing: { x: -0.25, y: 1 }, stride: 0, gait: 0, ...dress, energy: 1,
    time: 1, hop: 0, mug: true, working: false, dismay: 0, calm: true,
  });
  ctx.restore();
}

/** The island as the game shows it from the water, with whoever keeps it on the rocks. */
function paintIsland(ctx: CanvasRenderingContext2D, cover: Cover, dress: Dress, w: number, h: number): void {
  const { k, y } = framing(cover, w, h);
  const feet = y / k + cover.hero.y;
  ctx.save();
  ctx.fillStyle = '#0b1730';
  ctx.fillRect(0, 0, w, h);
  ctx.scale(k, k);
  // Its rocks stand at four fifths of its height
  SCENE_ART.lighthouse.drawVignette(ctx, (feet - 1.6) / 0.8, 0.12, null);
  company(ctx, 'lighthouse', dress, { x: cover.hero.x, y: feet }, { x: cover.hero.x + 9, y: feet + 0.4 }, KEEPER);
  ctx.restore();
}

/** A corner of a room, on a screen of `w` by `h` with `d` device pixels to one of them. */
function paintCorner(ctx: CanvasRenderingContext2D, cover: Cover, dress: Dress, w: number, h: number, d: number): void {
  const { place, conditions, hero } = cover;
  const art = SCENE_ART[place];
  const { k, x, y } = framing(cover, w, h);
  const stage: Stage = {
    progress: 0.3, time: 0, calm: true, conditions, restWorks: !conditions.includes('rest-broken'), resting: false,
    minutes: 150, level: 1, alarms: new Set(), at: hero, boat: 'absent',
  };
  const inRoom = (c: CanvasRenderingContext2D): void => c.setTransform(d * k, 0, 0, d * k, d * x, d * y);
  ctx.save();
  ctx.fillStyle = '#141a2c';
  ctx.fillRect(0, 0, w, h);
  inRoom(ctx);
  art.drawBeneath?.(ctx, stage);
  // On a layer of its own, as in the game: it may leave holes for what moves beneath
  const still = document.createElement('canvas');
  still.width = ctx.canvas.width;
  still.height = ctx.canvas.height;
  const under = still.getContext('2d');
  if (under) {
    inRoom(under);
    art.drawStatic(under, conditions, { postcard: false, plain: true });
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(still, 0, 0);
    inRoom(ctx);
  }
  art.drawBackdrop(ctx, stage);
  for (const station of settingById(place).room.stations) art.drawStation(ctx, station, null, stage);
  art.drawRest(ctx, stage);

  const isDark = conditions.includes('dark');
  if (isDark) {
    gloom(ctx, ROOM_SIZE, hero.x, hero.y - 10, 34, art.veil, [[0, 0], [0.29, 0], [0.61, 0.35], [0.86, 0.84], [1, 0.94]]);
    ctx.globalCompositeOperation = 'screen';
    halo(ctx, hero.x, hero.y - 10, 26, [255, 206, 140], 0.24);
    ctx.globalCompositeOperation = 'source-over';
    art.drawThroughVeil(ctx, stage);
  }
  // Over the light and the weather of the place: nothing washes out whoever lives here
  art.drawOver?.(ctx, stage);
  company(ctx, place, dress, hero, cover.cat ?? { x: hero.x + 9.5, y: hero.y - 0.4 }, HERO);
  ctx.restore();
}

/** Paints the cover onto a screen of `w` by `h`, with `d` device pixels to one of them. */
export function paintCover(ctx: CanvasRenderingContext2D, cover: Cover, dress: Dress, w: number, h: number, d: number): void {
  if (cover.place === 'lighthouse') paintIsland(ctx, cover, dress, w, h);
  else paintCorner(ctx, cover, dress, w, h, d);
  dim(ctx, w, h);
}

/** The dark under the words, and the glass of the set. */
function dim(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const under = ctx.createLinearGradient(0, h * 0.44, 0, h);
  under.addColorStop(0, 'rgba(5, 8, 20, 0)');
  under.addColorStop(0.3, 'rgba(5, 8, 20, 0.8)');
  under.addColorStop(1, 'rgba(5, 8, 20, 0.95)');
  ctx.fillStyle = under;
  ctx.fillRect(0, 0, w, h);
  const glass = ctx.createLinearGradient(w, 0, w * 0.55, h);
  glass.addColorStop(0, 'rgba(255, 255, 255, 0.07)');
  glass.addColorStop(0.4, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = glass;
  ctx.fillRect(0, 0, w, h);
}

/** The screen while it is off: dark glass, with a little of the room in it. */
export function paintGlass(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const glass = ctx.createLinearGradient(0, 0, w, h);
  glass.addColorStop(0, '#141b31');
  glass.addColorStop(0.45, '#0b101f');
  glass.addColorStop(1, '#0e1426');
  ctx.fillStyle = glass;
  ctx.fillRect(0, 0, w, h);
  // Whoever sits before it is in it, dim: the back of a room, a sofa, and a head with its headphones
  const u = Math.min(w / 600, h / 340) * 1.15;
  const [mid, foot] = [w / 2, h];
  const room = ctx.createRadialGradient(mid, foot, 0, mid, foot, h * 0.95);
  room.addColorStop(0, 'rgba(120, 140, 200, 0.15)');
  room.addColorStop(1, 'rgba(120, 140, 200, 0)');
  ctx.fillStyle = room;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#19223d';
  ctx.beginPath();
  ctx.roundRect(mid - 150 * u, foot - 52 * u, 300 * u, 80 * u, 18 * u);
  ctx.fill();
  ctx.fillStyle = '#232c4a';
  ctx.beginPath();
  ctx.roundRect(mid - 34 * u, foot - 48 * u, 68 * u, 60 * u, 20 * u);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(mid, foot - 76 * u, 33 * u, 32 * u, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#33456f';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.roundRect(mid + side * 34 * u - 6 * u, foot - 88 * u, 12 * u, 24 * u, 6 * u);
    ctx.fill();
  }
  // And light lies across it
  for (const [from, wide, color] of [[0.1, 0.13, 'rgba(150, 180, 240, 0.055)'], [0.26, 0.04, 'rgba(150, 180, 240, 0.04)']] as const) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(w * from, 0);
    ctx.lineTo(w * (from + wide), 0);
    ctx.lineTo(w * (from + wide) - h * 0.42, h);
    ctx.lineTo(w * from - h * 0.42, h);
    ctx.fill();
  }
}
