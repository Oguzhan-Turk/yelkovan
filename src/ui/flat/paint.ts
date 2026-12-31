import type { FlagSign } from '../../team/flag';
import type { Glance } from '../../team/glance';
/** The layers of the picture, put together: the room, the warm light of the lamp, and what moves. */
import { skyAt } from '../daylight';
import { box, type Ctx, type Rgb } from '../scene/paint';
import type { Game, GameId } from './games';
import { BADGE_BOARD, DUCK, FLOOR, GLASS, PAGE, RAIL, SCREEN, SOFA, UNIT, frameOfWide, type Box, type Layout } from './layout';
import { CASE, drawModel, type Facts } from './models';
import { cat, ceiling, desk, deskLamp, doorFrame, duck, dusk, floorBoards, glassDoor, lampLight, neon, pegboard, plant, player, rail, robot, screenFrame, shelf, sofa, turntable, unit, wall, type CatPose, type PlayerPose } from './room';

export interface Shown {
  readonly layout: Layout;
  readonly games: readonly Game[];
  /** The game on the big screen; null: the screen is off. */
  readonly picked: Game | null;
  readonly facts: Facts;
  /** What the plaza across the street is called, as in the town; null: there is no room server, and it is dark. */
  readonly plaza: string | null;
  /** Who is in there right now. */
  readonly glance: Glance | null;
  /** Whose flag flies on the clock tower. */
  readonly flag: FlagSign | null;
  /** How much of the moon is lit, as the player has left it over the town. */
  readonly moon: number;
}

export interface Motion {
  readonly cat: CatPose;
  readonly robot: { readonly dx: number; readonly look: number; readonly shut: number };
  readonly duck: { readonly hop: number; readonly squash: number; readonly tilt: number };
}

/** What a screen throws into the room that is off: black adds nothing to anything. */
const NO_GLOW: Rgb = [0, 0, 0];

/** The record that lies on the player, and how it stands. */
export interface OnThePlayer {
  readonly pose: PlayerPose;
  readonly label: string;
}

export const AT_REST: Motion = { cat: { sway: 0.4, crouch: 0, facing: null, lift: 0 }, robot: { dx: 0, look: -0.2, shut: 0 }, duck: { hop: 0, squash: 0, tilt: 0 } };

/** Whatever answers a pointer: the pieces of the room, and the game whose model it is. */
export type Thing = 'door' | 'lamp' | 'badges' | 'wardrobe' | 'duck' | 'cat' | 'robot' | 'player' | GameId;

/** Draws a piece of the wide picture, whose box there is `from`, where the layout has put it. */
function put(ctx: Ctx, from: Box, to: Box, paint: () => void): void {
  ctx.save();
  ctx.translate(to.x, to.y);
  ctx.scale(to.w / from.w, to.w / from.w);
  ctx.translate(-from.x, -from.y);
  paint();
  ctx.restore();
}

function models(ctx: Ctx, { layout, games, picked, facts }: Shown): void {
  games.forEach((game, i) => {
    const box = layout.models[i]!;
    ctx.save();
    ctx.translate(box.x, box.y);
    ctx.scale(box.w / CASE.w, box.w / CASE.w);
    drawModel(ctx, game.model, facts, game.glow, game === picked);
    ctx.restore();
  });
}

/** Everything that stands still. The context is in pixels of the window. */
export function paintRoom(ctx: Ctx, shown: Shown): void {
  const { layout, picked, facts } = shown;
  const { w, h } = layout;
  const glow = picked?.glow ?? NO_GLOW;
  const sky = skyAt(facts.now);
  if (layout.kind === 'wide') {
    const { s, ox, oy } = frameOfWide(w, h);
    const [left, right, bottom] = [-ox / s, (w - ox) / s, (h - oy) / s];
    ctx.save();
    ctx.translate(ox, oy);
    ctx.scale(s, s);
    wall(ctx, left, right, FLOOR);
    ceiling(ctx, left, right, FLOOR);
    glassDoor(ctx, GLASS, shown, FLOOR, sky);
    floorBoards(ctx, left, right, FLOOR, bottom);
    pegboard(ctx);
    neon(ctx);
    screenFrame(ctx, SCREEN, glow);
    unit(ctx, UNIT, glow);
    ctx.restore();
    models(ctx, shown);
    ctx.save();
    ctx.translate(ox, oy);
    ctx.scale(s, s);
    desk(ctx);
    rail(ctx);
    ctx.save();
    ctx.translate(12, 100);
    ctx.scale(0.82, 0.82);
    plant(ctx);
    ctx.restore();
    dusk(ctx, left, right, Math.max(bottom, PAGE.h), glow, FLOOR, PAGE.w / 2);
    sofa(ctx, facts.dress, glow, bottom);
    ctx.restore();
    return;
  }
  // The same pieces, where a high screen has room for them
  const { floor, door, unit: top } = layout;
  const brick = 0.75;
  ctx.save();
  ctx.scale(brick, brick);
  wall(ctx, 0, w / brick, floor / brick);
  ctx.restore();
  box(ctx, 0, floor - 8, w, 8, 0, '#161c2f');
  glassDoor(ctx, door, shown, floor, sky);
  floorBoards(ctx, 0, w, floor, h);
  put(ctx, BADGE_BOARD, layout.badges, () => pegboard(ctx));
  put(ctx, RAIL, layout.rail, () => rail(ctx));
  screenFrame(ctx, layout.screen, glow);
  shelf(ctx, top, glow);
  models(ctx, shown);
  dusk(ctx, 0, w, h, glow, floor, w / 2);
  put(ctx, SOFA, layout.sofa, () => sofa(ctx, facts.dress, glow, SOFA.y + ((h - layout.sofa.y) * SOFA.w) / layout.sofa.w + 40));
}

/** The warm light of the desk lamp, a layer of its own so that the switch can fade it. */
export function paintLamp(ctx: Ctx, { layout }: Shown): void {
  if (!layout.lamp) return;
  const { s, ox, oy } = frameOfWide(layout.w, layout.h);
  ctx.save();
  ctx.translate(ox, oy);
  ctx.scale(s, s);
  lampLight(ctx);
  ctx.restore();
}

/** Draws in the places of the wide picture. */
function onWide(ctx: Ctx, { w, h }: Layout, paint: () => void): void {
  const { s, ox, oy } = frameOfWide(w, h);
  ctx.save();
  ctx.translate(ox, oy);
  ctx.scale(s, s);
  paint();
  ctx.restore();
}

const theDuck = (ctx: Ctx, layout: Layout, { hop, squash, tilt }: Motion['duck']): void => put(ctx, DUCK, layout.duck, () => duck(ctx, hop, squash, tilt));
const theCat = (ctx: Ctx, layout: Layout, pose: CatPose): void => put(ctx, SOFA, layout.sofa, () => cat(ctx, pose));
function theRobot(ctx: Ctx, layout: Layout, { dx, look, shut }: Motion['robot']): void {
  if (layout.robot) onWide(ctx, layout, () => robot(ctx, dx, look, shut));
}

/** What answers a press, where it stands now. */
export function paintLive(ctx: Ctx, { layout }: Shown, motion: Motion, { pose, label }: OnThePlayer): void {
  if (layout.player) onWide(ctx, layout, () => player(ctx, pose, label));
  theDuck(ctx, layout, motion.duck);
  theCat(ctx, layout, motion.cat);
  theRobot(ctx, layout, motion.robot);
}

/** The plant and the sofa stand before the balcony door, and light does not go through them. */
function behindTheFurniture(ctx: Ctx, { layout, facts, picked }: Shown): void {
  ctx.globalCompositeOperation = 'destination-out';
  if (layout.kind === 'wide') {
    onWide(ctx, layout, () => {
      ctx.save();
      ctx.translate(12, 100);
      ctx.scale(0.82, 0.82);
      plant(ctx);
      ctx.restore();
    });
  }
  put(ctx, SOFA, layout.sofa, () => sofa(ctx, facts.dress, picked?.glow ?? NO_GLOW, SOFA.y + 200));
}

/**
 * One thing by itself, filled with warm light: laid faintly over the room, it makes that thing
 * a little brighter within its own outline. The context is in pixels of the window and empty.
 * The badges are on the page itself and need nothing here.
 */
export function paintGlow(ctx: Ctx, shown: Shown, thing: Thing): void {
  const { layout, games, facts } = shown;
  ctx.save();
  switch (thing) {
    case 'door':
      if (layout.kind === 'wide') onWide(ctx, layout, () => doorFrame(ctx, GLASS));
      else doorFrame(ctx, layout.door);
      behindTheFurniture(ctx, shown);
      break;
    case 'lamp':
      if (layout.lamp) onWide(ctx, layout, () => deskLamp(ctx));
      break;
    case 'wardrobe':
      put(ctx, RAIL, layout.rail, () => rail(ctx));
      break;
    case 'duck':
      theDuck(ctx, layout, AT_REST.duck);
      break;
    case 'cat':
      theCat(ctx, layout, AT_REST.cat);
      break;
    case 'robot':
      theRobot(ctx, layout, AT_REST.robot);
      break;
    case 'player':
      if (layout.player) onWide(ctx, layout, () => {
        turntable(ctx);
        player(ctx, { turned: 0, arm: 0, light: 'ready', sign: 0 }, '#e2655a');
      });
      break;
    case 'badges':
      break;
    default: {
      const at = games.findIndex((g) => g.id === thing);
      const game = games[at];
      const box = layout.models[at];
      if (!game || !box) break;
      ctx.translate(box.x, box.y);
      ctx.scale(box.w / CASE.w, box.w / CASE.w);
      drawModel(ctx, game.model, facts, game.glow, false);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
    }
  }
  ctx.restore();
  ctx.save();
  ctx.globalCompositeOperation = 'source-atop';
  ctx.fillStyle = '#ffe6bb';
  ctx.fillRect(0, 0, layout.w, layout.h);
  ctx.restore();
}
