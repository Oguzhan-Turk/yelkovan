import { ACTIONS, type Box, type Point } from '../../engine';
import { OFFICE } from '../../settings/office';
import { GUIDE } from '../../content/team-guide';
import { doorSize, lobbyDoors } from '../../team/building';
import { LOBBY_OBJECTS } from '../../team/lobby-objects';
import { h } from '../dom';
import { actionPaths, icon } from '../icons';
import { drawCharacter } from '../scene/character';
import { OFFICE_ART } from '../scene/office';
import { drawBubble } from '../scene/overlays';
import { box, roundedPath, type Ctx } from '../scene/paint';
import type { Dress } from '../scene/wardrobe';
import { keepSharp } from '../sharp-canvas';
import { drawFar, drawFloorRow, drawHouseTop } from '../team-art/house';
import { rowsOf, type HousePlan } from '../team-art/house-plan';
import { liftParts } from '../team-art/lift-art';
import { softGlow } from '../team-art/light';
import { LEVER } from '../team-art/racks';
import './lobby-help.css';

/**
 * The help of the waiting room is the room: it goes dark, what there is to press stays lit with its name beside it,
 * and on the floor lie three pictures of what happens upstairs. A press ends it, and one on something lit does
 * what it always does.
 */
type Thing = keyof typeof GUIDE.help.things;

interface Sign {
  /** What stays lit. */
  readonly lit: Box;
  /** The middle of the name, and where its line ends at the thing. Units of the room. */
  readonly at: Point;
  readonly to: Point;
}

/** Where the names stand: clear of each other and of everything lit, also in a room no wider than a phone. */
export function helpSigns(doors: number, hasStudio: boolean): Readonly<Record<Thing, Sign>> {
  const parts = liftParts(hasStudio, 'night');
  const { w } = doorSize(doors);
  const row = lobbyDoors(doors);
  const [left, right] = [row[0]!.x - w / 2 - 0.8, row.at(-1)!.x + w / 2 + 0.8];
  const keys = [parts.night, parts.words, parts.roof].flatMap((b) => b ?? []);
  const games = { x: keys[0]!.x - 0.4, y: keys[0]!.y - 0.4, w: keys.at(-1)!.x + keys.at(-1)!.w - keys[0]!.x + 0.8, h: keys[0]!.h + 0.8 };
  const call = parts.call!;
  const phone = LOBBY_OBJECTS.intercom.tap;
  return {
    game: { lit: games, at: { x: 21, y: games.y + games.h / 2 }, to: { x: games.x, y: games.y + games.h / 2 } },
    start: { lit: call, at: { x: call.x + call.w / 2 - 5, y: -1.6 }, to: { x: call.x + call.w / 2, y: call.y } },
    team: { lit: { x: left, y: 12.3, w: right - left, h: 15.6 }, at: { x: 47, y: 34.5 }, to: { x: 47, y: 27.9 } },
    mix: { lit: { ...LEVER, w: 3 }, at: { x: 90.5, y: 2 }, to: { x: LEVER.x + 3, y: 6.4 } },
    call: { lit: { ...phone, x: phone.x + 0.2 }, at: { x: 81.4, y: 34.5 }, to: { x: 81.4, y: phone.y + phone.h } },
  };
}

/** Whether a press there is meant for something lit. */
export const isLit = ({ x, y }: Point, doors: number, hasStudio: boolean): boolean =>
  Object.values(helpSigns(doors, hasStudio)).some(({ lit }) => x >= lit.x && x <= lit.x + lit.w && y >= lit.y && y <= lit.y + lit.h);

const DARK = 'rgba(6, 9, 20, 0.74)';
/** Above the room there is a name as well. */
const OVER = 8;

function paintDark(ctx: Ctx, signs: readonly Sign[]): void {
  ctx.fillStyle = DARK;
  ctx.fillRect(0, 0, 100, 100);
  ctx.save();
  ctx.globalCompositeOperation = 'destination-out';
  for (const { lit } of signs) box(ctx, lit.x, lit.y, lit.w, lit.h, 1.2, '#000');
  ctx.restore();
  ctx.lineCap = 'round';
  for (const { lit, at, to } of signs) {
    ctx.strokeStyle = '#ffcf6b';
    ctx.lineWidth = 0.5;
    roundedPath(ctx, lit.x, lit.y, lit.w, lit.h, 1.2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(at.x, at.y);
    ctx.lineTo(to.x, to.y);
    ctx.stroke();
  }
}

/** The pictures on the floor are made for this size. */
const PICTURE = { w: 60, h: 48 } as const;

function paintRun(ctx: Ctx, dress: Dress): void {
  const station = OFFICE.room.stations.find(({ id }) => id === 'odeme')!;
  const { box: b } = station;
  box(ctx, 0, 0, PICTURE.w, PICTURE.h, 0, '#2a3358');
  box(ctx, 0, 27, PICTURE.w, PICTURE.h - 27, 0, '#46507e');
  softGlow(ctx, 44, 26, 26, [255, 92, 80], 0.55);
  ctx.save();
  ctx.translate(44 - (b.x + b.w / 2), 33 - (b.y + b.h));
  OFFICE_ART.feel.part(station)!.draw(ctx);
  drawBubble(ctx, station, { remaining: 9, duration: 14 }, { active: false }, { time: 0, calm: true });
  ctx.restore();
  ctx.save();
  ctx.translate(17, 43);
  ctx.scale(1.35, 1.35);
  drawCharacter(ctx, { at: { x: 0, y: 0 }, facing: { x: 0.95, y: -0.1 }, stride: 0.9, gait: 1, ...dress, energy: 1, time: 0, hop: 0, mug: false, working: false, dismay: 0, calm: true });
  ctx.restore();
}

/** First light over a house in which every floor is still lit. */
function paintMorning(ctx: Ctx, dress: Dress): void {
  const plan: HousePlan = { unit: 1, middle: 50, street: 0, roof: 14, floors: [17, 17, 17], lobby: 0, base: 0, open: null, room: 0 };
  const rows = rowsOf(plan);
  ctx.save();
  ctx.translate(30, 46);
  ctx.scale(0.5, 0.5);
  ctx.translate(-50, 0);
  ctx.save();
  ctx.translate(-50, 0);
  ctx.scale(2, 1);
  drawFar(ctx, 50, 100, 1);
  ctx.restore();
  softGlow(ctx, 84, -62, 50, [255, 222, 150], 0.9);
  drawHouseTop(ctx, plan, { name: '', watching: [], night: 1 }, 0, true);
  rows.floors.forEach((row, index) => drawFloorRow(ctx, {
    index, mood: 'well', percent: '99.9', panes: Array.from({ length: 6 }, () => ({ light: 1, flickers: false, alarm: null, calls: false })),
    people: [0, 1].map((i) => ({ id: `${index}${i}`, dress, x: 30 + ((index * 23 + i * 37) % 50), facing: { x: 0, y: 1 }, gait: 0, stride: 0, working: false, waving: true, home: null })),
  }, row, { power: 1, night: 1, time: 0, calm: true, unit: 6 }));
  box(ctx, -40, 0, 180, 10, 0, '#3a3550');
  ctx.restore();
}

function picture(paint: (ctx: Ctx) => void): HTMLElement {
  const canvas = h('canvas', { class: 'room-help__picture', 'aria-hidden': 'true' });
  keepSharp(canvas, (ctx, w, high) => {
    ctx.scale(w / PICTURE.w, high / PICTURE.h);
    paint(ctx);
  });
  return canvas;
}

/** What a station says, what is the matter, and the answer to that. */
function words(): HTMLElement {
  const { say, before, clue, after } = GUIDE.help.example;
  return h('div', { class: 'room-help__picture room-help__words' },
    h('p', { class: 'room-help__say' }, say), h('p', {}, before, h('mark', {}, clue), after),
    h('div', { class: 'room-help__keys', 'aria-hidden': 'true' }, ...ACTIONS.map((action) => h('span', { class: action === 'restart' ? 'is-right' : '' }, icon(actionPaths('office', action))))));
}

export interface HelpView {
  readonly doors: number;
  readonly hasStudio: boolean;
  readonly dress: Dress;
}

/**
 * Lies over the picture of the room and lets every press through. `tellsNight`: what happens upstairs is only told of the
 * night, the other games explain themselves where they are played.
 */
export function roomHelp({ doors, hasStudio, dress }: HelpView, tellsNight: boolean): HTMLElement {
  const signs = helpSigns(doors, hasStudio);
  const dark = h('canvas', { class: 'room-help__dark', 'aria-hidden': 'true' });
  keepSharp(dark, (ctx, w) => {
    ctx.scale(w / 100, w / 100);
    ctx.translate(0, OVER);
    paintDark(ctx, Object.values(signs));
  });
  const { things, how, night } = GUIDE.help;
  return h('div', { class: 'room-help', role: 'dialog', 'aria-label': GUIDE.help.title, tabindex: '-1' },
    dark,
    h('ul', {}, ...(Object.keys(things) as Thing[]).map((thing) => h('li', { class: 'room-help__sign', style: `left: ${signs[thing].at.x}%; top: ${signs[thing].at.y}%` }, things[thing], ...(thing === 'mix' ? [h('small', {}, how.mix)] : [])))),
    ...(tellsNight ? [h('ol', { class: 'room-help__night' }, ...([picture((ctx) => paintRun(ctx, dress)), words(), picture((ctx) => paintMorning(ctx, dress))].map((shown, i) => h('li', {}, shown, h('p', {}, night[i]!)))))] : []),
  );
}
