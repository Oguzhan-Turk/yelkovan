import { FONT, box, disc, fade, noise, roundedPath, shade, type Ctx } from '../scene/paint';
import type { Point } from '../../engine';
import { drawCatFigure } from './cats';
import type { SpectatorOwl } from './owl';
import { SAYS_S, drawCount, drawDoorGlow, drawLintel, drawMissing, flagSign, nightSign, wordSign, type LiftLook } from './lift-art';
import { doorPlate, elevator, floorLight, plant, speckle, umbrella } from './decor';
import { layer } from './layer';
import { LOBBY_FUN } from '../../content/lobby-fun';
import { LobbyMotion, diceProp, drawBell, drawChorus, drawEmblemLight, drawParty, drawSpeech, drawSpill, drawStuck, drawUmbrellaOver, mirrorBall, phoneAtHome, pizzaProp, speechSize, tankProp, tavlaTable } from './lobby-fun-art';
import { drawWayOut } from './lobby-door';
import { BELL_SHOWS, BUY, lobbyLife, type LobbyLife, type Speech } from './lobby-life';
import { doorSize, lobbyDoors } from '../../team/building';
import { GREY, drawFreeHook, drawLever, drawRack, drawTag, rackBox, signBox, LEVER, type Rack, type TagLook } from './racks';
import { NO_PAST, PLANT_SPOT, drawGlint, SEAL, shine, drawGrowing, drawPast, type LobbyPast } from './lobby-past';
import type { Twist } from '../../team/week';
import { softGlow } from './light';
import { BUILDING } from '../../content/building';
import { FLAG_WORDS } from '../../content/flag';
import { type Dress } from '../scene/wardrobe';
import { SNACK_COLORS, can, owlProps, drawBodies, drawBust, drawTags, paintRobot, type EmoteKind, type Prop, type RobotLook, type TagView, type TeamPerson } from './people';
import { LOBBY_OBJECTS, within, type LobbyObject } from '../../team/lobby-objects';
import type { Box } from './tags';
import { SANS, cleanText, fit, write } from './text';

/** People are smaller here than in the office, or twenty of them would not fit. */
export const LOBBY_SCALE = 0.62;
/** Where feet may go, in the 100×100 room. */
export const LOBBY_FLOOR = { x: 5, y: 31, w: 90, h: 63 } as const;

export interface LobbyElevator {
  readonly name: string;
  readonly color: string;
  /** 0 shut .. 1 wide open. */
  readonly open: number;
  readonly state: 'waiting' | 'open' | 'closing' | 'closed';
  /** Who has boarded, by what they wear. */
  readonly inside: readonly Dress[];
}

export interface SeatWall {
  /** 0 behind the lintel .. 1 down: they are there for the night shift only. */
  readonly out: number;
  readonly racks: readonly Rack[];
  readonly tags: readonly { readonly look: TagLook; readonly at: Point; readonly k: number; readonly tilt: number; readonly back: number; readonly flies: boolean; readonly seen: number }[];
  readonly free: readonly { readonly at: Point; readonly calls: number }[];
  /** Whoever looks plays, and can take a hook. */
  readonly plays: boolean;
  /** Our own door, and how bright it is, 0..1. */
  readonly own: { readonly door: number; readonly glow: number } | null;
  /** The door that had no room for us a moment ago. */
  readonly full: { readonly door: number; readonly glow: number } | null;
  /** null: with one door there is nothing to mix. */
  readonly lever: { readonly down: number; readonly usable: boolean; readonly calls: number; readonly held: number } | null;
}

export interface LobbyState {
  /** Name of the building, over the lifts and on the directory board. */
  readonly name: string;
  /** Lowest floor first, 1 to 4. */
  readonly elevators: readonly LobbyElevator[];
  /**
   * The support line. `calling` 0..1: it is the way out of being alone. `bell`: seconds since it last began to ring, on its
   * hook or, `isHeld`, in the ear of whoever has it; `rung`: since somebody picked up.
   */
  readonly intercom?: { readonly calling: number; readonly bell: number; readonly isHeld: boolean; readonly rung: number; readonly unit: number };
  /** What hangs over the doors while nobody goes up; without it, the plate of each door. */
  readonly lift?: LiftLook;
  /** Who plays on which floor: the racks over the doors, and the lever that mixes. Without it only the doors. */
  readonly wall?: SeatWall;
  /** What is on tonight. `age`: seconds since somebody has pressed it. */
  readonly poster?: { readonly game: LiftLook['game']; readonly twist: Twist; readonly age: number };
  readonly people: readonly TeamPerson[];
  readonly owls: readonly SpectatorOwl[];
  /** What is going on with the furniture, and how far it has got. Without it nobody uses any. */
  readonly life?: LobbyLife;
  readonly motion?: LobbyMotion;
  /** The vacuum cleaner on its own; under somebody it is theirs (`TeamPerson.rides`). */
  readonly robot?: { readonly at: Point } & RobotLook;
  /** Umbrellas over those who hold one: the hand, for how many, and since when. */
  readonly umbrellas?: readonly { readonly at: Point; readonly wide: boolean; readonly age: number }[];
  /** The phone of the watch is at the reception. */
  readonly phone?: boolean;
  /** Half of the room says this. */
  readonly chorus?: { readonly kind: EmoteKind; readonly age: number } | null;
  /** The room's clock, for what has to be in step on every screen. */
  readonly now?: number;
  /** What the building remembers; without it, a new one. */
  readonly past?: LobbyPast;
  /** Seconds since a new title was first seen on the wall. */
  readonly glint?: number;
  /** Seconds since the seal of a ripe season was first seen. */
  readonly sealGlint?: number;
  /** The building does not know who is looking: the guest book lies open and asks. */
  readonly stranger?: boolean;
  /** How the names are drawn; without it, as if for the first time. */
  readonly tags?: TagView;
  readonly calm?: boolean;
}

const WALL = 27;
export { lobbyDoors } from '../../team/building';
/** Which of them is meant at that place along the wall; -1 for none. */
export function lobbyDoorAt(count: number, x: number): number {
  const reach = Math.min(7.5, doorSize(count).step / 2);
  return lobbyDoors(count).findIndex((door) => Math.abs(x - door.x) <= reach);
}

export function drawLobby(ctx: Ctx, state: LobbyState, time: number): void {
  const { elevators, people, owls, past = NO_PAST, calm = false } = state;
  const t = calm ? 1 : time;
  layer(ctx, `lobby:${state.name}:${elevators.map((e) => e.name + e.color).join()}`, 0, 0, 100, 100, (c) => drawStatic(c, state));
  drawPast(ctx, past);
  if (!calm && state.glint !== undefined) drawGlint(ctx, past, state.glint);
  if (!calm && past.board.seal && state.sealGlint !== undefined) shine(ctx, SEAL, state.sealGlint);
  drawNight(ctx, t, calm, state.name);

  const doors = lobbyDoors(elevators.length);
  const DOOR = doorSize(elevators.length);
  const { lift: over } = state;
  const isGoing = over !== undefined && over.left !== null;
  elevators.forEach((lift, i) => {
    const at = doors[i]!;
    if (lift.open > 0) floorLight(ctx, at.x, at.y + 4, 14, 0.5 * lift.open);
    elevator(ctx, at.x, at.y, DOOR.w, DOOR.h, {
      label: over ? '' : String(i + 1),
      color: lift.color,
      open: lift.open,
      motion: lift.state === 'closed' ? 'up' : lift.state === 'closing' ? 'closing' : undefined,
      inside: (c) => drawBoarded(c, lift.inside),
    });
    if (over && lift.open < 0.05) drawDoorGlow(ctx, at, DOOR, isGoing ? 1 : over.ready, isGoing || over.mine, t, calm);
  });
  if (over) {
    drawLintel(ctx, over, t, calm);
  }
  if (state.wall) drawSeats(ctx, state.wall, elevators, doors);
  const posterX = POSTER_X;
  if (state.poster) drawPoster(ctx, state.poster, posterX);
  drawIntercom(ctx, state.intercom ?? { calling: 0, bell: Infinity, isHeld: false, rung: Infinity, unit: 7 }, t, calm);
  const { life = NO_LIFE, motion = NO_MOTION, umbrellas = [], phone = true, now = 0, chorus } = state;
  if (life.board) drawLetters(ctx, life.board, calm);
  motion.drawPrints(ctx);
  drawEmblemLight(ctx, motion, now, calm, life.emblem.count);
  drawVending(ctx, t, calm, life.vending);
  const { rung, stolen, gone } = life.bell;
  const props: Prop[] = [
    ...(state.stranger ? [askingBook(t, calm)] : []),
    ...stills(life.plants, calm), pizzaProp(life.slices), phoneAtHome(phone), ...(gone ? [] : [BELL]), diceProp(life.tavla, now, calm), mirrorBall(motion, now, calm), growing(past.plant, life.plants.door, calm), tankProp(life.fish, motion, t, calm),
    ...(state.robot ? [robot(state.robot)] : []), sleeper(rung, stolen, gone, t, calm), ...owlProps(owls, LOBBY_SCALE),
    ...umbrellas.map(({ at, wide, age }): Prop => ({ y: at.y + 0.02, alive: true, covers: { x: at.x - 6.6, y: at.y - 21, w: 13.2, h: 21 }, draw: (c) => drawUmbrellaOver(c, at.x, at.y - 4.2, wide, age, calm) })),
  ];
  if (over?.left != null) drawCount(ctx, over.left, calm);
  drawBodies(ctx, people, props, t, LOBBY_SCALE, calm);
  if (over && over.short < SAYS_S) missingPlaces(over.least - over.heads.length, people).forEach((at) => drawMissing(ctx, at, over.short, calm));
  if (life.vending.spill !== null) drawSpill(ctx, life.vending.spill, calm);
  drawLight(ctx, t, calm);
  drawParty(ctx, life.emblem, motion, now, calm);
  if (chorus) drawChorus(ctx, chorus.kind, chorus.age, calm);
  // What the room itself says. Names keep clear of it, and of the counters over the lifts
  const { party, everyone } = life.emblem;
  const said: readonly Said[] = [
    ...(stolen < 4 ? [{ says: { text: LOBBY_FUN.bell.gone, age: stolen }, at: { x: SLEEPER.x, y: 44 }, seconds: 4 }] : []),
    ...(life.fish.says ? [{ says: life.fish.says, at: { x: 82, y: 84.4 } }] : []),
    ...life.creaks.map(({ at, age }) => ({ says: { text: LOBBY_FUN.sofa.creak, age }, at, size: 2.1, seconds: 1.8 })),
    ...(everyone && party !== null ? [{ says: { text: LOBBY_FUN.floor.everyone, age: party - 0.4 }, at: { x: 49, y: 40 }, size: 3.4, seconds: 4 }] : []),
    ...(over?.handed && !isGoing ? [{ says: { text: BUILDING.lift.handed.replace('{ad}', over.handed.name), age: over.handed.age }, at: { x: 52, y: 26 }, size: 2.2, seconds: SAYS_S + 2 }] : []),
    ...(state.poster && state.poster.age < SAYS_S + 1 ? [{ says: { text: state.poster.game === 'words' ? BUILDING.tonight.wordsLine : state.poster.game === 'roof' ? FLAG_WORDS.poster : BUILDING.tonight.kinds[state.poster.twist].line, age: state.poster.age }, at: { x: posterX, y: 27.4 }, size: 2.3, seconds: SAYS_S + 1 }] : []),
  ];
  const plates = over ? [LOBBY_OBJECTS.lift.tap, ...(state.wall && state.wall.out > 0.5 ? [...state.wall.racks.flatMap((rack) => [rackBox(rack), signBox(rack)]), ...(state.wall.lever ? [LEVER] : [])] : [])] : doors.map(({ x, y }) => doorPlate(x, y, DOOR.w, DOOR.h));
  drawTags(ctx, people, owls, { scale: LOBBY_SCALE, calm, view: state.tags, usingAt, blocked: [...plates, ...sleeperClear(rung, stolen, calm), ...(state.poster ? [{ x: posterX - 3.5, y: 13.2, w: 7, h: 11.4 }] : []), ...said.filter(isHeard).map((s) => paperOf(ctx, s))] });
  drawRing(ctx, rung, calm);
  if (life.vending.stuck !== null) drawStuck(ctx, life.vending.stuck, calm);
  for (const { says, at, ...how } of said) drawSpeech(ctx, says, at.x, at.y, calm, how);
  // On their way they are before everything
  for (const tag of state.wall?.tags ?? []) if (tag.flies) hangTag(ctx, tag);
}

function hangTag(ctx: Ctx, { look, at, k, tilt, back, flies, seen }: SeatWall['tags'][number]): void {
  ctx.save();
  if (seen < 1) fade(ctx, seen);
  drawTag(ctx, look, at, { k, tilt, back, string: !flies });
  ctx.restore();
}

/** They come down from behind the lintel, and go back there while another game is chosen. */
function drawSeats(ctx: Ctx, { out, racks, tags, free, plays, own, full, lever }: SeatWall, lifts: readonly LobbyElevator[], doors: readonly Point[]): void {
  if (out <= 0.01) return;
  const at = own && doors[own.door];
  if (at && own.glow > 0) {
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    softGlow(ctx, at.x, at.y + 3, 11, [255, 240, 200], 0.55 * own.glow * out);
    ctx.restore();
    const { w, h } = doorSize(doors.length);
    ctx.save();
    fade(ctx, own.glow * out);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 0.5;
    roundedPath(ctx, at.x - w / 2 - 1.6, at.y - h - 1.4, w + 3.2, h + 1.6, 1);
    ctx.stroke();
    ctx.restore();
  }
  ctx.save();
  ctx.beginPath();
  ctx.rect(20, 11.9, 70, 30);
  ctx.clip();
  ctx.translate(0, (out - 1) * 11);
  racks.forEach((rack) => drawRack(ctx, rack, lifts[rack.door]?.color ?? GREY, lifts[rack.door]?.open));
  for (const { at: hook, calls } of free) drawFreeHook(ctx, hook, { calls, mine: plays });
  // Our own last: nothing hangs over its frame
  for (const own of [false, true]) for (const tag of tags) if (!tag.flies && tag.look.own === own) hangTag(ctx, tag);
  ctx.restore();
  const shut = full && racks[full.door];
  if (shut) {
    // Red around all of them: there hangs as many as go in
    const { x, y, w, h } = rackBox(shut);
    ctx.save();
    fade(ctx, Math.min(1, full.glow * 1.6) * out);
    softGlow(ctx, x + w / 2, y + h / 2, w * 0.75, [255, 90, 70], 0.5);
    ctx.strokeStyle = '#ff6a55';
    ctx.lineWidth = 0.6;
    roundedPath(ctx, x - 0.4, y - 0.4, w + 0.8, h + 1, 0.9);
    ctx.stroke();
    ctx.restore();
  }
  if (!lever) return;
  ctx.save();
  fade(ctx, out);
  drawLever(ctx, lever);
  ctx.restore();
}

/** Free places on the runner for those who are missing: not where somebody stands. */
function missingPlaces(n: number, people: readonly { readonly at: Point }[]): readonly Point[] {
  return [55, 45, 50].map((x) => ({ x, y: 40 })).filter(({ x, y }) => people.every(({ at }) => Math.abs(at.x - x) > 4 || Math.abs(at.y - y) > 9)).slice(0, Math.max(0, n));
}

/** Middle of the box on the wall. */
export const INTERCOM: Point = { x: 81.9, y: 15.4 };

/** Both trills of the bell are over after this. */
const RINGS = 1.05;

/** Its plate begins this far below its middle: under the lowest photo, so that it may be wider than the box. */
const PLATE_DOWN = 6.9;

/** A handset on its hook, a key with a lamp, and what it is for. It shakes when it rings; while somebody holds it, it hangs off the hook on its cord. */
function drawIntercom(ctx: Ctx, { calling, bell, isHeld, rung, unit }: NonNullable<LobbyState['intercom']>, time: number, calm: boolean): void {
  const { x, y } = INTERCOM;
  const rings = bell < RINGS;
  // Not between the two trills
  const shakes = rings && !isHeld && !calm && (bell < 0.42 || bell > 0.5);
  ctx.save();
  ctx.translate(x + (shakes ? Math.sin(time * 70) * 0.22 : 0), y);
  box(ctx, -1.8, -4.5, 4.2, 9.4, 0.8, 'rgba(5, 8, 18, 0.4)');
  box(ctx, -2.1, -4.9, 4.2, 9.4, 0.8, '#0c111c');
  box(ctx, -1.8, -4.6, 3.6, 8.8, 0.6, '#d9c7a4');
  box(ctx, -1.8, -4.6, 3.6, 0.8, 0.5, '#f1e4c8');
  // Holes to speak into, the key, and the lamp that says somebody is on their way
  for (let i = 0; i < 6; i++) disc(ctx, 0.35 + (i % 3) * 0.5, -3 + Math.floor(i / 3) * 0.55, 0.16, 0.16, '#7a6a50');
  const lamp = rung < 3 ? '#45d69a' : isHeld ? (calm || rings ? '#ffcf6b' : '#7a6a50') : calling > 0.5 && (calm || Math.sin(time * 2.1) > -0.2) ? '#ffcf6b' : '#7a6a50';
  disc(ctx, 0.85, 0.2, 0.75, 0.75, '#0c111c');
  disc(ctx, 0.85, 0.2, 0.5, 0.5, lamp);
  box(ctx, 0.05, 1.7, 1.6, 1.5, 0.4, '#8a4f3a');
  box(ctx, 0.05, 1.5, 1.6, 1.3, 0.4, isHeld ? '#8a4f3a' : '#e2655a');
  const off = isHeld ? 3.2 : calling * (0.75 + (calm ? 0 : 0.25 * Math.sin(time * 2.1)));
  ctx.strokeStyle = '#3a3040';
  ctx.lineWidth = 0.35;
  ctx.beginPath();
  ctx.moveTo(-0.9, 3.4);
  ctx.bezierCurveTo(-1.6, 6.2, -3.4 - off, 5.6, -1.3 - off * 0.9, 2.2 + off * 0.4);
  ctx.stroke();
  ctx.translate(-1 - off * 0.7, -0.6 + off * 0.5);
  ctx.rotate(off * 0.3);
  box(ctx, -0.75, -3.2, 1.5, 6, 0.7, '#0c111c');
  box(ctx, -0.5, -2.9, 1, 5.4, 0.5, '#4a4258');
  for (const d of [-3, 1.5]) box(ctx, -0.95, d, 1.9, 1.7, 0.7, '#5d5470');
  ctx.restore();
  if (rings) drawWaves(ctx, isHeld ? { x: x - 4.2, y: y - 0.4 } : { x, y: y - 1 }, isHeld ? 0.7 : 1, calm ? 0.35 : bell / RINGS);
  // Two lines, on a plate below it; on a small picture as large as can be read
  const size = Math.min(1.85, Math.max(1.35, 8.6 / unit));
  const w = size * 4.8;
  const left = x + 0.6 - w / 2;
  box(ctx, left, y + PLATE_DOWN, w, size * 2.5, 0.4, '#0c111c');
  box(ctx, left + 0.25, y + PLATE_DOWN + 0.25, w - 0.5, size * 2.5 - 0.5, 0.3, '#ffe27a');
  ['DESTEK', 'HATTI'].forEach((word, i) => write(ctx, word, left + w / 2, y + PLATE_DOWN + size * (0.78 + i), { size, fill: '#3a2a16', align: 'center', weight: 800 }));
}

/** What can be heard of a bell, on both sides of it. `t` 0..1. */
function drawWaves(ctx: Ctx, { x, y }: Point, size: number, t: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size, size);
  ctx.lineCap = 'round';
  ctx.lineWidth = 0.55;
  for (const side of [0, Math.PI]) {
    for (const i of [0, 1, 2]) {
      const seen = Math.min(1, Math.max(0, t * 5 - i * 0.7)) * Math.min(1, (1 - t) * 4);
      ctx.strokeStyle = `rgba(255, 217, 138, ${(seen * (1 - i * 0.22)).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(0, 0, 4 + i * 1.5, side - 0.5, side + 0.5);
      ctx.stroke();
    }
  }
  ctx.restore();
}

interface Said {
  readonly says: Speech;
  /** Where the tail of the bubble ends. */
  readonly at: Point;
  readonly size?: number;
  readonly seconds?: number;
}
const isHeard = ({ says: { age }, seconds = 3 }: Said): boolean => age >= 0 && age < seconds;
function paperOf(ctx: Ctx, { says, at, size }: Said): Box {
  const { w, h, tail } = speechSize(ctx, says.text, size);
  return { x: Math.min(99 - w, Math.max(1, at.x - w / 2)), y: at.y - tail - h, w, h: h + tail };
}

/** Of everything one can stand at, what the name of whoever does would cover: the part that is looked at. */
const LOOKED_AT = [
  [['vending'], { x: 2.6, y: 64.6, w: 9, h: 18 }], [['bell'], { x: 12.6, y: 43, w: 12.4, h: 16.3 }], [['pager'], { x: 25, y: 44.6, w: 7.4, h: 8 }],
  [['table'], { x: 74.6, y: 51.2, w: 13.8, h: 6 }], [['tank', 'tankLeft', 'tankRight'], { x: 75, y: 82.2, w: 13.8, h: 13 }],
  [['bench', 'poufLeft', 'poufRight'], { x: 44.6, y: 75.8, w: 7.8, h: 5.6 }], [['directory'], { x: 1.8, y: 6.9, w: 12.4, h: 18 }], [['board'], { x: 14.4, y: 3.6, w: 12.3, h: 12.5 }],
] as const satisfies readonly (readonly [readonly (keyof typeof LOBBY_OBJECTS)[], Box])[];

/** Whoever sits is drawn on the seat, which is where the thing itself stands. */
const isAt = (at: Point, { zone, footprint }: LobbyObject): boolean => (zone !== undefined && within(at, zone)) || (footprint !== undefined && within(at, footprint));
export const usingAt = (at: Point): Box | undefined => LOOKED_AT.find(([things]) => things.some((thing) => isAt(at, LOBBY_OBJECTS[thing])))?.[1];

const NO_LIFE: LobbyLife = lobbyLife([], { fun: null, present: 0, now: 0 });
const NO_MOTION = new LobbyMotion();

/** Heads and shoulders of those who are already in; the first of them stand in front. */
function drawBoarded(ctx: Ctx, riders: readonly Dress[]): void {
  const five = riders.slice(0, 5);
  const behind = five.length > 3 ? 2 : 0;
  const shown = [...five.slice(five.length - behind), ...five.slice(0, five.length - behind)];
  shown.forEach((dress, i) => {
    const back = i < behind;
    const x = back ? (i - 0.5) * 4 : (i - behind - (shown.length - behind - 1) / 2) * 3.2;
    const y = back ? -6.6 : -4.6;
    drawBust(ctx, dress, x, y, 1.85, back);
  });
}

function drawStatic(ctx: Ctx, { name, elevators }: LobbyState): void {
  // Polished stone in warm and cold squares
  ctx.fillStyle = '#5d5475';
  ctx.fillRect(0, 0, 100, 100);
  for (let ty = 0; ty < 8; ty++) {
    for (let tx = 0; tx < 10; tx++) {
      const warm = (tx + ty) % 2 === 0;
      const v = noise(tx, ty + 200) * 0.05;
      box(ctx, tx * 10 + 0.12, WALL + ty * 10 + 0.12, 9.76, 9.76, 0.2, warm ? shade('#8a7484', v) : shade('#6d6285', v));
    }
  }
  // The runner before the lifts
  box(ctx, 41.2, WALL + 1.2, 27.4, 12.6, 0.6, '#5c1f2c');
  box(ctx, 41.8, WALL + 1.2, 26.2, 12, 0.4, '#a8434c');
  ctx.strokeStyle = '#e6b877';
  ctx.lineWidth = 0.35;
  ctx.strokeRect(42.7, WALL + 1.6, 24.4, 10.7);
  speckle(ctx, 0, WALL, 100, 73, 420, ['rgba(255, 230, 200, 0.13)', 'rgba(20, 14, 34, 0.25)', 'rgba(255, 196, 120, 0.12)']);
  // Inlay in the middle: the emblem of the house, eight dark windows and a lit one
  ctx.save();
  ctx.translate(49, 65);
  ctx.scale(1, 0.72);
  disc(ctx, 0, 0, 15, 15, '#c59a72');
  disc(ctx, 0, 0, 14.2, 14.2, '#2a2946');
  disc(ctx, 0, 0, 12.6, 12.6, '#343457');
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    disc(ctx, Math.cos(a) * 13.4, Math.sin(a) * 13.4, 0.32, 0.32, '#c59a72');
  }
  for (let i = 0; i < 9; i++) box(ctx, -6.6 + (i % 3) * 4.8, -7.6 + Math.floor(i / 3) * 5.4, 3.6, 4.3, 0.3, i === 4 ? '#ffc861' : '#4a4d78');
  softGlow(ctx, 0, -0.1, 9, [255, 196, 100], 0.5);
  ctx.restore();

  // Back wall: wood panels under plaster
  ctx.fillStyle = '#54466b';
  ctx.fillRect(0, 0, 100, WALL);
  for (let i = 0; i < 20; i++) box(ctx, i * 5 + 0.2, 6.6, 4.6, WALL - 8, 0.3, i % 2 ? '#7a5644' : '#835d49');
  box(ctx, 0, 5.6, 100, 1.1, 0, '#c59a72');
  box(ctx, 0, WALL - 1.7, 100, 1.7, 0, '#4a3440');
  ctx.fillStyle = 'rgba(5, 8, 18, 0.35)';
  ctx.fillRect(0, WALL, 100, 1.4);
  // Garland somebody forgot to take down, and nobody minds
  ctx.strokeStyle = '#2c2440';
  ctx.lineWidth = 0.3;
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    if (isBehindName(i, name)) continue;
    ctx.moveTo(i * 17, 1.2);
    ctx.quadraticCurveTo(i * 17 + 8.5, 6.2, i * 17 + 17, 1.2);
  }
  ctx.stroke();
  drawName(ctx, name);

  drawBoard(ctx, name, elevators);
  drawWindowFrame(ctx);

  ctx.fillStyle = '#231d36';
  ctx.fillRect(0, 98.4, 100, 1.6);
  ctx.fillRect(0, WALL, 1.1, 80);
  ctx.fillRect(98.9, WALL, 1.1, 80);
  drawWayOut(ctx);

  // Rug under the sitting corner
  box(ctx, 65, 45.5, 31, 29, 2.4, '#7a4a52');
  box(ctx, 66.4, 46.9, 28.2, 26.2, 1.6, '#5f3a4a');
  ctx.strokeStyle = '#c98a6a';
  ctx.lineWidth = 0.4;
  ctx.setLineDash([1.4, 1]);
  roundedPath(ctx, 67.6, 48.1, 25.8, 23.8, 1);
  ctx.stroke();
  ctx.setLineDash([]);
}

/** The band over the panels says where one is. The garland hangs to both sides of it: a long name needs more of the band. */
const isBehindName = (stretch: number, name: string): boolean => name !== '' && Math.abs(stretch - 2.5) < (name.length > 13 ? 2 : 1);

function drawName(ctx: Ctx, name: string): void {
  const text = name.toLocaleUpperCase('tr');
  const how = { size: 3.7, align: 'center', weight: 800, family: FONT, maxWidth: name.length > 13 ? 66 : 33 } as const;
  write(ctx, text, 51.3, 3.25, { ...how, fill: '#2a1d2c' });
  write(ctx, text, 51, 2.95, { ...how, fill: '#ffd98a' });
}

const BOARD_ROOM = 10.2;
/** A name that is too long for the board breaks where its halves are most alike. */
function linesOf(ctx: Ctx, name: string): readonly string[] {
  if (fit(ctx, name, `800 1.9px ${SANS}`, Infinity).width <= BOARD_ROOM) return [name];
  const breaks = [...name.matchAll(/ /g)].map((m) => m.index).sort((a, b) => Math.abs(a - name.length / 2) - Math.abs(b - name.length / 2));
  return breaks.length === 0 ? [name] : [name.slice(0, breaks[0]), name.slice(breaks[0]! + 1)];
}

/** The letters turn over, one after the other, and say something else for a while. */
function drawLetters(ctx: Ctx, { text, age }: Speech, calm: boolean): void {
  box(ctx, 2.6, 7.7, 10.8, 16.4, 0.4, '#1a1e33');
  const lines = text.split(' ').reduce<string[]>((all, word) => {
    const last = all.at(-1);
    if (last !== undefined && `${last} ${word}`.length <= 9) return [...all.slice(0, -1), `${last} ${word}`];
    return [...all, word];
  }, []).slice(0, 4);
  lines.forEach((line, row) => {
    const letters = [...cleanText(line)].slice(0, 12);
    const step = Math.min(1.5, 10 / letters.length);
    letters.forEach((letter, i) => {
      const turn = calm ? 1 : Math.min(1, Math.max(0, (age - row * 0.12 - i * 0.035) / 0.16));
      const x = 8 + (i - (letters.length - 1) / 2) * step;
      const y = 9.3 + row * 2.4;
      box(ctx, x - step * 0.46, y - 1.05, step * 0.92, 2.1, 0.12, '#262c4a');
      box(ctx, x - step * 0.46, y - 0.05, step * 0.92, 0.1, 0, 'rgba(10, 12, 26, 0.7)');
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(1, Math.max(0.05, turn));
      write(ctx, turn < 0.5 ? '–' : letter, 0, 0.05, { size: step * 1.18, fill: '#ffd98a', align: 'center', weight: 800, family: FONT });
      ctx.restore();
    });
  });
}

/** Letters on felt: which floor belongs to whom. */
function drawBoard(ctx: Ctx, name: string, elevators: readonly LobbyElevator[]): void {
  box(ctx, 2.2, 7.5, 12.4, 18, 0.8, 'rgba(5, 8, 18, 0.4)');
  box(ctx, 1.8, 6.9, 12.4, 18, 0.8, '#c59a72');
  box(ctx, 2.6, 7.7, 10.8, 16.4, 0.4, '#1a1e33');
  const lines = linesOf(ctx, name);
  lines.forEach((line, i) => write(ctx, line, 8, 9.9 + (i - (lines.length - 1) / 2) * 1.9, { size: lines.length > 1 ? 1.6 : 1.9, fill: '#ffd98a', align: 'center', weight: 800, maxWidth: BOARD_ROOM }));
  box(ctx, 3.6, 12, 8.8, 0.2, 0, '#8a6a4b');
  const step = Math.min(2.7, 10.8 / (elevators.length + 1));
  [...elevators].reverse().forEach((lift, i) => {
    const y = 13.9 + i * step;
    box(ctx, 3.6, y - 0.95, 2.1, 1.9, 0.35, lift.color);
    write(ctx, String(elevators.length - i), 4.65, y + 0.08, { size: 1.6, fill: '#10152a', align: 'center', weight: 800, family: FONT });
    write(ctx, lift.name, 6.4, y + 0.05, { size: 1.7, fill: '#eef2fa', weight: 700, maxWidth: 6.8 });
  });
  const y = 13.9 + elevators.length * step;
  box(ctx, 3.6, y - 0.95, 2.1, 1.9, 0.35, '#55618a');
  write(ctx, 'B', 4.65, y + 0.08, { size: 1.6, fill: '#10152a', align: 'center', weight: 800, family: FONT });
  write(ctx, 'Bodrum', 6.4, y + 0.05, { size: 1.6, fill: '#9dabc2', weight: 700 });
}

const PANE = { x: 94.9, y: 8.4, w: 3.6, h: 14 } as const;

function drawWindowFrame(ctx: Ctx): void {
  box(ctx, PANE.x - 1, PANE.y - 1, PANE.w + 2, PANE.h + 2, 0.7, '#c59a72');
  box(ctx, PANE.x - 1.3, PANE.y + PANE.h + 0.6, PANE.w + 2.6, 1.1, 0.4, '#e0b88c');
}

function drawSky(ctx: Ctx): void {
  const { x, y, w, h } = PANE;
  const sky = ctx.createLinearGradient(0, y, 0, y + h);
  sky.addColorStop(0, '#0b1030');
  sky.addColorStop(1, '#2a2f66');
  ctx.fillStyle = sky;
  ctx.fillRect(x, y, w, h);
  for (let i = 0; i < 5; i++) {
    const tall = 3.4 + noise(i, 151) * 6;
    ctx.fillStyle = '#10152c';
    ctx.fillRect(x + i * 2.7 - 0.4, y + h - tall, 2.5, tall);
  }
  ctx.fillStyle = '#ffd98a';
  ctx.fillRect(x + 1.2, y + 9.4, 0.7, 0.8);
  softGlow(ctx, x + 1.5, y + 9.8, 4, [255, 200, 110], 0.5);
}

/** Rain on the street window. */
function drawNight(ctx: Ctx, time: number, calm: boolean, name: string): void {
  const { x, y, w, h } = PANE;
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  layer(ctx, 'lobby-sky', x, y, w, h, drawSky);
  ctx.strokeStyle = 'rgba(190, 210, 255, 0.4)';
  ctx.lineWidth = 0.16;
  ctx.beginPath();
  for (let i = 0; i < 9; i++) {
    const fall = calm ? noise(i, 152) : (noise(i, 152) + time * (0.9 + noise(i, 153) * 0.5)) % 1;
    const rx = x + noise(i, 154) * (w + 3);
    ctx.moveTo(rx, y + fall * (h + 2) - 1.6);
    ctx.lineTo(rx - 0.4, y + fall * (h + 2));
  }
  ctx.stroke();
  ctx.restore();
  box(ctx, x, y + h * 0.42, w, 0.5, 0, '#c59a72');
  // Bulbs of the garland take turns
  for (let i = 0; i < 24; i++) {
    if (isBehindName(Math.floor(i / 4), name)) continue;
    const p = (i % 4) / 4 + 0.125;
    const bx = Math.floor(i / 4) * 17 + p * 17;
    const by = 1.2 + 10 * p * (1 - p) + 0.5;
    const on = calm || Math.sin(time * 1.6 + i * 1.9) > -0.3;
    const color = ['#ffc861', '#ff9fc6', '#6fb7ff', '#c3dc6a'][i % 4]!;
    disc(ctx, bx, by, 0.55, 0.7, on ? color : shade(color, -0.6));
  }
}

const seats = (ctx: Ctx, x: number, y: number, w: number, back: boolean): void => {
  disc(ctx, x + w / 2, y, w * 0.54, 1.6, 'rgba(5, 8, 18, 0.45)');
  if (back) {
    box(ctx, x, y - 10.4, w, 8, 1.8, '#4a6a9a');
    box(ctx, x + 0.6, y - 9.9, w - 1.2, 1, 0.5, 'rgba(255, 255, 255, 0.14)');
  }
  box(ctx, x + 1.4, y - 5.4, w - 2.8, 4.6, 1, '#5f83b8');
  for (let i = 1; i < 3; i++) box(ctx, x + 1.4 + ((w - 2.8) / 3) * i - 0.15, y - 5.2, 0.3, 3, 0.1, '#46659a');
  for (const ax of [x - 0.6, x + w - 2.4]) box(ctx, ax, y - 7.4, 3, 6.8, 1.3, '#55779f');
};

/** The card about the cat, on the front of the desk right under it, in one row with the plate of the phone: it says, and covers nothing. */
export const BELL_CARD: Box = { x: 13.9, y: 55.2, w: 5.8, h: 4.1 };

function bellCard(ctx: Ctx): void {
  const { x, y, w, h } = BELL_CARD;
  box(ctx, x + 0.25, y + 0.3, w, h, 0.3, 'rgba(20, 10, 6, 0.4)');
  box(ctx, x, y, w, h, 0.3, '#fff4da');
  for (const dx of [0.5, w - 1.7]) box(ctx, x + dx, y - 0.45, 1.2, 0.9, 0.1, '#e8b95c');
  for (const [word, line] of [['kedi', 1.35], ['uyuyor', 2.85]] as const) write(ctx, word, x + w / 2, y + line, { size: 1.4, fill: '#4a2f22', align: 'center', weight: 800 });
}

/** The desk stands so far below where it is drawn: whoever reads the season's wall needs the floor before it. */
const DESK_DOWN = 10;

/** Whatever is tall enough to stand in front of somebody. */
const FURNITURE: readonly Prop[] = [
  {
    // Reception: lamp and guest book at one end, the bell in the middle, and what is said about the cat before it
    y: 62.5,
    draw(ctx) {
      ctx.save();
      ctx.translate(0, DESK_DOWN);
      disc(ctx, 17.5, 52.6, 14, 1.9, 'rgba(5, 8, 18, 0.45)');
      box(ctx, 5, 43, 25, 9.6, 1.2, '#6b4634');
      for (let i = 0; i < 6; i++) box(ctx, 6.4 + i * 4, 45.6, 3, 5.6, 0.4, '#7d5440');
      box(ctx, 4.2, 40.6, 26.6, 3.4, 1, '#d2a87e');
      box(ctx, 4.2, 40.6, 26.6, 0.8, 0.4, '#ecc79c');
      // Lamp
      box(ctx, 5.9, 35.6, 0.7, 5.6, 0.2, '#f5b83d');
      disc(ctx, 6.2, 41.3, 1.6, 0.6, '#f5b83d');
      ctx.fillStyle = '#3f8a68';
      ctx.beginPath();
      ctx.moveTo(3.4, 36.6);
      ctx.quadraticCurveTo(6.2, 31.6, 9, 36.6);
      ctx.fill();
      // Guest book
      box(ctx, 8.4, 41, 4.8, 1.9, 0.2, '#fdf6e0');
      box(ctx, 10.7, 41, 0.2, 1.9, 0, '#c9b48a');
      for (const [x, y] of [[8.8, 41.5], [8.8, 42.1], [11.3, 41.5]] as const) box(ctx, x, y, 1.5, 0.2, 0, '#8d9cc0');
      ctx.restore();
      bellCard(ctx);
    },
  },
  { y: 49, draw: (ctx) => { seats(ctx, 69, 49, 24, true); cushion(ctx, 74, 42.6, '#f5b83d', 0.2); cushion(ctx, 88, 42.8, '#ff9fc6', -0.25); } },
  {
    // Coffee table with a pizza and a game nobody finished
    y: 60,
    draw(ctx) {
      disc(ctx, 81.5, 60, 7.8, 1.6, 'rgba(5, 8, 18, 0.45)');
      for (const x of [76, 86]) box(ctx, x, 56, 1, 4, 0.2, '#5d4434');
      box(ctx, 74.6, 51.4, 13.8, 5.8, 1.4, '#a57a58');
      box(ctx, 74.6, 51.4, 13.8, 5, 1.4, '#c0946c');
      box(ctx, 84.2, 52.4, 2.8, 2.6, 0.2, '#eef2fa');
      for (let i = 0; i < 4; i++) box(ctx, 84.2 + (i % 2) * 1.4 + (i > 1 ? 1.4 : 0) - (i === 3 ? 2.8 : 0), 52.4 + Math.floor(i / 2) * 1.3, 1.4, 1.3, 0, '#39435f');
    },
  },
  {
    // Seen from behind
    y: 72,
    draw(ctx) {
      disc(ctx, 81.5, 72, 11.6, 1.6, 'rgba(5, 8, 18, 0.45)');
      box(ctx, 71, 63.6, 21, 8.2, 1.8, '#46659a');
      box(ctx, 71, 63.6, 21, 2.2, 1.1, '#5f83b8');
      // A scarf that has been here since last winter
      box(ctx, 75, 63, 2.6, 6.4, 0.6, '#c9563f');
      box(ctx, 75, 67.4, 2.6, 0.7, 0, '#fff1d6');
    },
  },
  { y: 38, draw: (ctx) => plant(ctx, 94.4, 38, 0.95) },
  {
    // A bench for four along the wall we look through, seen from behind
    y: 97.4,
    draw(ctx) {
      ctx.save();
      ctx.translate(0, 5.4);
      const { x, w } = LOBBY_OBJECTS.bench.footprint;
      disc(ctx, x + w / 2, 92, w * 0.54, 1.5, 'rgba(5, 8, 18, 0.45)');
      for (const at of [x + 1.2, x + w - 2.4]) box(ctx, at, 85, 1.2, 6.8, 0.3, '#4a3426');
      for (const [y, h] of [[84.4, 2], [87, 2]] as const) {
        box(ctx, x, y, w, h, 0.5, '#8a5a3c');
        box(ctx, x, y, w, 0.5, 0.25, '#b98256');
      }
      // Somebody's cardigan
      box(ctx, x + 12.6, 83.8, 3.4, 5, 0.8, '#5f9a7a');
      box(ctx, x + 12.6, 88, 3.4, 0.7, 0.2, '#4b7d62');
      ctx.restore();
    },
  },
  { y: 82.4, draw: (ctx) => pouf(ctx, 41.4, 82.4, '#d08a4c') },
  { y: 82.4, draw: (ctx) => pouf(ctx, 55.6, 82.4, '#6f8fc9') },
  {
    // Umbrella stand: three have gone home, one has been forgotten
    y: 90.4,
    draw(ctx) {
      ctx.save();
      ctx.translate(-2, -5.2);
      disc(ctx, 28, 95.6, 3.4, 1.1, 'rgba(5, 8, 18, 0.45)');
      umbrella(ctx, 28.4, 94.6, 0.86, 0.16, '#e2655a');
      box(ctx, 25.6, 89.4, 4.8, 6, 0.8, '#55618a');
      for (const dy of [1, 3, 5]) box(ctx, 25.6, 89.4 + dy, 4.8, 0.4, 0, '#7f91c4');
      ctx.save();
      // A luggage tag on its string, turned by whoever has last looked for a name on it
      ctx.translate(30.6, 86.6);
      ctx.strokeStyle = '#e8dcc0';
      ctx.lineWidth = 0.18;
      ctx.beginPath();
      ctx.moveTo(-1, -1.4);
      ctx.quadraticCurveTo(0.6, -1, 0.9, 0.6);
      ctx.stroke();
      ctx.rotate(0.3);
      box(ctx, 0.2, 0.3, 1.9, 2.9, 0.35, '#d9b27a');
      disc(ctx, 1.15, 0.95, 0.26, 0.26, '#5d4434');
      for (const dy of [1.7, 2.3]) box(ctx, 0.6, dy, 1.1, 0.16, 0, '#9a7748');
      ctx.restore();
      ctx.restore();
    },
  },
  { y: 82.3, draw: tavlaTable },
];

/** Where the picture of each piece ends, in the order above: left, top, width, height. */
const EXTENTS = [[1, 40, 34, 26], [64, 37, 34, 14], [72, 49, 19, 14], [68, 61, 27, 14], [86, 20, 14, 21], [37, 87, 23, 13], [36.4, 74, 10, 11], [50.6, 74, 10, 11], [20, 60, 19, 34], [43, 74, 11, 10]] as const;
/** The one under the street window rustles when somebody stands at it. */
const WINDOW_PLANT = 4;
/** None of it ever changes, so it is painted once. */
function stills(plants: LobbyLife['plants'], calm: boolean): readonly Prop[] {
  return FURNITURE.map(({ y, draw }, i) => {
    const [left, top, w, h] = EXTENTS[i]!;
    const paint = (ctx: Ctx): void => layer(ctx, `lobby-piece:${i}`, left, top, w, h, draw);
    return { y, covers: { x: left, y: top, w, h }, draw: i === WINDOW_PLANT ? (ctx) => rustled(ctx, 94.4, 38, plants.window, calm, paint) : paint };
  });
}
/** The guest book, open on a stand under the lamp, for whoever the building does not know (docs/kelime-oyunu.md §11.4). */
function askingBook(time: number, calm: boolean): Prop {
  return {
    y: 62.58, alive: true, covers: { x: 7.1, y: 40.6, w: 8.2, h: 13 },
    draw(ctx) {
      ctx.save();
      ctx.translate(-2.3, DESK_DOWN);
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      softGlow(ctx, 12.8, 38, 9, [255, 214, 140], 0.5 + (calm ? 0 : Math.sin(time * 1.6) * 0.1));
      ctx.restore();
      // The stand, which takes the place of the closed book on the desk
      box(ctx, 9.6, 40.6, 7.6, 2.8, 0.4, '#6e4630');
      box(ctx, 9.5, 40.4, 7.8, 0.9, 0.3, '#8a5a3c');
      // Two leaves with their lines, and a ribbon
      for (const [x, lean] of [[9.6, -0.35], [13.05, 0.35]] as const) {
        ctx.save();
        ctx.translate(x + 1.65, 38.2);
        ctx.transform(1, lean * 0.2, 0, 1, 0, 0);
        box(ctx, -1.65, -2.2, 3.3, 4.4, 0.25, '#fdf6e0');
        for (let i = 0; i < 4; i++) box(ctx, -1.15, -1.4 + i * 0.95, i % 2 === 0 ? 2.3 : 1.7, 0.22, 0, '#8d9cc0');
        ctx.restore();
      }
      box(ctx, 12.85, 36, 0.45, 5.6, 0.1, '#c9563f');
      // The card stood behind it, beside the lamp and not over it
      box(ctx, 10.1, 30.8, 7.4, 4.6, 0.4, '#fff6c9');
      BUILDING.wall.who.split(' ').forEach((word, i) => write(ctx, word, 13.8, 32.3 + i * 1.75, { size: 1.45, fill: '#3b2a10', align: 'center', weight: 800, maxWidth: 7.2 }));
      ctx.restore();
    },
  };
}
const BELL: Prop = { y: 62.55, covers: { x: 19.4, y: 48.2, w: 4, h: 3.6 }, draw: (ctx) => drawBell(ctx) };

/** Leaves over a pot at (x, y) that somebody has just brushed against. */
function rustled(ctx: Ctx, x: number, y: number, age: number | null, calm: boolean, draw: (ctx: Ctx) => void): void {
  if (age === null || age > 1.5 || calm) return draw(ctx);
  ctx.save();
  ctx.translate(x, y);
  ctx.transform(1, 0, Math.sin(age * 24) * 0.09 * (1 - age / 1.5), 1, 0, 0);
  ctx.translate(-x, -y);
  draw(ctx);
  ctx.restore();
}

/** The highest of all sizes, with its leaves. */
const PLANT_EXTENT = { x: PLANT_SPOT.x - 9, y: PLANT_SPOT.y - 24, w: 18, h: 26 } as const;
function growing(size: number, rustle: number | null, calm: boolean): Prop {
  const { x, y, w, h } = PLANT_EXTENT;
  const tall = 8 + size * 2.4;
  return {
    y: PLANT_SPOT.y, covers: { x: PLANT_SPOT.x - 4, y: PLANT_SPOT.y - tall, w: 8, h: tall + 1 },
    draw: (ctx) => rustled(ctx, PLANT_SPOT.x, PLANT_SPOT.y, rustle, calm, (to) => layer(to, `lobby-growing:${size}`, x, y, w, h, (c) => drawGrowing(c, size))),
  };
}

function pouf(ctx: Ctx, x: number, y: number, color: string): void {
  disc(ctx, x, y, 3.2, 0.9, 'rgba(5, 8, 18, 0.45)');
  box(ctx, x - 2.8, y - 3.4, 5.6, 3.6, 1.3, shade(color, -0.22));
  disc(ctx, x, y - 3.2, 2.8, 1.25, color);
  disc(ctx, x, y - 3.3, 0.35, 0.2, shade(color, -0.4));
}

const SHEETS: Readonly<Record<Twist | 'words' | 'roof', readonly [sheet: string, ink: string]>> = {
  plain: ['#f3e6c4', '#3b2a10'], cat: ['#f0a44e', '#2a1a10'], blackout: ['#1f2342', '#ffd98a'], crowd: ['#e2655a', '#fff4e0'], quiet: ['#9fc4d8', '#17303f'], words: ['#2c2f5e', '#ffd9b0'], roof: ['#ffe9c0', '#6a2a2c'],
};
/** On the wall to the left of the lifts, however many there are. */
const POSTER_X = 30.2;
/** What is on tonight, in a frame on two chains: the sheet belongs to the game that is chosen. */
function drawPoster(to: Ctx, { game, twist }: NonNullable<LobbyState['poster']>, middle: number): void {
  const kind = game === 'night' ? twist : game;
  const [w, top] = [7, 13.6];
  const x = middle - w / 2;
  layer(to, `lobby-poster:${kind}:${middle}`, x - 1, 11.8, w + 2, 14.4, (ctx) => {
    for (const side of [-1, 1]) for (let i = 0; i < 3; i++) disc(ctx, middle + side * 2.2, 12.45 + i * 0.45, 0.2, 0.26, '#d8b464');
    const [sheet, ink] = SHEETS[kind];
    box(ctx, x - 0.1, top + 0.1, w + 0.8, 11.8, 0.4, 'rgba(5, 8, 18, 0.45)');
    box(ctx, x - 0.4, top - 0.4, w + 0.8, 11.8, 0.4, '#6d5a3c');
    box(ctx, x - 0.4, top - 0.4, w + 0.8, 0.4, 0.2, '#d8b464');
    box(ctx, x, top, w, 11, 0.15, sheet);
    const line = (text: string, y: number, size: number): unknown => write(ctx, text, middle, y, { size, fill: ink, align: 'center', weight: 800, maxWidth: w - 0.3 });
    line(BUILDING.tonight.label, top + 1.3, 1.3);
    ctx.save();
    ctx.translate(middle, top + 4.7);
    ctx.scale(0.94, 0.94);
    posterPicture(ctx, kind, ink);
    ctx.restore();
    const words = (kind === 'words' ? BUILDING.tonight.words : kind === 'roof' ? FLAG_WORDS.roof : BUILDING.tonight.kinds[kind].name).split(' ');
    words.forEach((word, i) => line(word.toLocaleUpperCase('tr'), top + 8.25 + i * 1.6, Math.min(1.5, 9 / word.length)));
  });
}
/** Around the middle of the sheet, 6 wide and 4.6 high. */
function posterPicture(ctx: Ctx, kind: Twist | 'words' | 'roof', ink: string): void {
  if (kind === 'roof') {
    ctx.scale(1.15, 1.15);
    return flagSign(ctx, null);
  }
  if (kind === 'words') {
    ctx.scale(1.15, 1.15);
    return wordSign(ctx);
  }
  if (kind === 'cat') {
    disc(ctx, 0, 0.5, 1.9, 1.6, ink);
    for (const side of [-1, 1]) {
      ctx.beginPath();
      for (const [px, py] of [[side * 1.8, 0], [side * 1.6, -2.1], [side * 0.4, -0.9]] as const) ctx.lineTo(px, py);
      ctx.fill();
      disc(ctx, side * 0.75, 0.3, 0.42, 0.5, '#ffe27a');
      disc(ctx, side * 0.75, 0.3, 0.13, 0.42, ink);
    }
    return;
  }
  if (kind === 'blackout') {
    ctx.fillStyle = ink;
    ctx.beginPath();
    for (const [px, py] of [[0.6, -2.3], [-1.4, 0.4], [-0.1, 0.4], [-0.7, 2.3], [1.4, -0.5], [0.1, -0.5]] as const) ctx.lineTo(px, py);
    ctx.fill();
    return;
  }
  if (kind === 'crowd') {
    // The heads stand under the first line of the sheet and the feet over the name
    ctx.translate(0, -1.35);
    for (const [px, py] of [[-1.9, 0.5], [1.9, 0.5], [0, 0.5], [-1, 1.4], [1, 1.4]] as const) {
      // Each with an edge of the paper around it, or five of them are one cloud
      for (const [edge, color] of [[0.2, SHEETS.crowd[0]], [0, ink]] as const) {
        disc(ctx, px, py + 1, 0.95 + edge, 1.1 + edge, color);
        disc(ctx, px, py - 0.7, 0.66 + edge, 0.66 + edge, color);
      }
    }
    return;
  }
  if (kind === 'quiet') {
    for (const [px, py, size] of [[-1.4, 1.3, 1.7], [0.2, 0, 2.3], [1.9, -1.5, 3]] as const) void write(ctx, 'z', px, py, { size, fill: ink, align: 'center', weight: 800 });
    return;
  }
  ctx.scale(1.05, 1.05);
  box(ctx, -2.7, -2.2, 5.6, 4.4, 0.4, '#26305a');
  nightSign(ctx);
}

function cushion(ctx: Ctx, x: number, y: number, color: string, turn: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(turn);
  box(ctx, -2, -2, 4, 4, 1, color);
  box(ctx, -1.3, -1.3, 2.6, 2.6, 0.6, shade(color, 0.22));
  ctx.restore();
}

const MACHINE = { x: 2.6, y: 61, w: 10, h: 21 } as const;
/** It stood as high as two people: now it is a machine beside a door. */
const MACHINE_SIZE = 0.85;

function drawMachine(ctx: Ctx): void {
  const { x, y, w, h } = MACHINE;
  disc(ctx, x + w / 2, y + h, 6.2, 1.5, 'rgba(5, 8, 18, 0.5)');
  box(ctx, x, y, w, h, 0.9, '#a83f48');
  box(ctx, x, y, w, 2.6, 0.9, '#d05a5c');
  write(ctx, 'ATIŞTIRMALIK', x + w / 2, y + 1.45, { size: 1.25, fill: '#fff1d6', align: 'center', weight: 800 });
  box(ctx, x + 0.9, y + 3.2, 6.3, 12.6, 0.3, '#1c2a44');
  box(ctx, x + 1.1, y + 3.4, 5.9, 12.2, 0.2, '#dff0ff');
  for (let row = 0; row < 4; row++) {
    box(ctx, x + 1.1, y + 6.1 + row * 3, 5.9, 0.3, 0, '#7f91b4');
    for (let i = 0; i < 4; i++) {
      if (noise(i, row + 170) < 0.14) continue;
      box(ctx, x + 1.35 + i * 1.42, y + 4.2 + row * 3, 1.05, 1.8, 0.2, SNACK_COLORS[(i * 2 + row) % SNACK_COLORS.length]!);
    }
  }
}

/** Has a packet stuck in the spiral, as they all do. `buying`: how long each of those in front has waited. */
function drawVending(ctx: Ctx, time: number, calm: boolean, { cans, stuck, spill }: LobbyLife['vending']): void {
  ctx.save();
  ctx.translate(MACHINE.x, MACHINE.y + MACHINE.h);
  ctx.scale(MACHINE_SIZE, MACHINE_SIZE);
  ctx.translate(-MACHINE.x, -MACHINE.y - MACHINE.h);
  const { x, y, w, h } = MACHINE;
  // Two at once, or all of it at once: it shakes
  const shaken = stuck !== null && stuck < 2 ? 0.28 : spill !== null && spill < 1.2 ? 0.45 : 0;
  ctx.save();
  if (shaken > 0 && !calm) ctx.translate(Math.sin(time * 47) * shaken, 0);
  layer(ctx, 'lobby-vending', x - 2, y - 1, w + 4, h + 4, drawMachine);
  const hum = calm ? 1 : 0.93 + 0.07 * Math.sin(time * 7);
  if (!calm) box(ctx, x + 1.1, y + 3.4, 5.9, 12.2, 0.2, `rgba(28, 42, 68, ${1 - hum})`);
  // The one that never falls
  ctx.save();
  ctx.translate(x + 4.4, y + 13.6);
  ctx.rotate(0.6 + (calm ? 0 : Math.sin(time * 1.4) * 0.09));
  box(ctx, -0.5, -0.9, 1.05, 1.8, 0.2, '#f5b83d');
  ctx.restore();
  for (let i = 0; i < 6; i++) box(ctx, x + 7.8 + (i % 2) * 0.85, y + 5 + Math.floor(i / 2) * 0.95, 0.6, 0.65, 0.1, '#ffd9d0');
  box(ctx, x + 7.9, y + 9, 1.2, 0.3, 0, '#2a1418');
  box(ctx, x + 1.3, y + 17, 5.5, 2.2, 0.4, '#2a1418');
  for (const { age, color } of cans) {
    if (age < BUY.falls) continue;
    // Down behind the glass, then it lies in the tray
    const p = calm ? 1 : Math.min(1, (age - BUY.falls) / (BUY.lands - BUY.falls));
    ctx.save();
    ctx.translate(x + 2.6, y + 5 + p * p * 13);
    ctx.rotate(p * 1.57);
    ctx.scale(0.6, 0.6);
    can(ctx, color);
    ctx.restore();
  }
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  softGlow(ctx, x + w + 1, y + 12, 15, [150, 205, 255], 0.3 * hum);
  ctx.restore();
  ctx.restore();
  ctx.restore();
}

/** The vacuum does its rounds. Somebody has given it eyes. */
const robot = ({ at, ...look }: NonNullable<LobbyState['robot']>): Prop => ({ y: at.y + 0.6, covers: robotBox(at), alive: true, draw: (ctx) => paintRobot(ctx, at, look) });
/** What it takes of the picture. */
export const robotBox = ({ x, y }: Point): Box => ({ x: x - 3, y: y - 2.6, w: 6, h: 5 });

/** 0 asleep on the reception .. 1 sitting up, `age` seconds after somebody stopped at the bell. */
function awake(age: number, calm: boolean): number {
  if (age < BELL_SHOWS.peeks || age > BELL_SHOWS.over) return 0;
  return calm ? 1 : Math.min(1, (age - BELL_SHOWS.peeks) / 0.25, (BELL_SHOWS.over - age) / 0.3);
}

/** Where it lies on the desk, before the bell; everything of it is over its card. */
export const SLEEPER: Point = { x: 16.5, y: 53.1 };
/** What it takes of the picture, asleep and sitting up. */
export const SLEEPER_BOX: Box = { x: 12.6, y: 45.6, w: 7.6, h: 7.7 };

/** What no name may cover: the cat as it is just now, and what it says. */
export function sleeperClear(rung: number, stolen: number, calm: boolean): readonly Box[] {
  const { x, y, w, h } = SLEEPER_BOX;
  if (awake(rung, calm) > 0) return [SLEEPER_BOX, { x: SLEEPER.x - 10.5, y: 38.6, w: 21, h: 6.8 }];
  return [stolen < 3.4 ? SLEEPER_BOX : { x, y: y + h * 0.42, w, h: h * 0.58 }];
}

/** The cat from the note. It never leaves the desk: asleep, up for whoever rings, and asleep again on what it has taken. */
function sleeper(age: number, stolen: number, gone: boolean, time: number, calm: boolean): Prop {
  // Up for the bell, a look around, and down again with it
  const thief = stolen > 3.4 ? 0 : calm ? 1 : Math.min(1, stolen / 0.25, (3.4 - stolen) / 0.4);
  const up = Math.max(thief, awake(age, calm));
  return {
    y: 62.56, covers: SLEEPER_BOX, alive: true,
    draw(ctx) {
      ctx.save();
      ctx.translate(SLEEPER.x, SLEEPER.y);
      if (up > 0.4) {
        // It rises out of its own roundness
        const tall = 0.55 + 0.45 * Math.min(1, (up - 0.4) / 0.6);
        ctx.scale(0.86 * (1.18 - 0.18 * tall), 0.86 * tall);
        // Woken for the third time tonight
        drawCatFigure(ctx, 'alaca', 'sit', 1, { calm: true, cross: true });
      } else {
        ctx.scale(0.86, 0.86 * (1 + up * 0.5));
        drawCatFigure(ctx, 'alaca', 'nap', time, { calm });
      }
      ctx.restore();
      if (gone) drawBell(ctx, { x: SLEEPER.x + 0.4, y: SLEEPER.y - 0.3 }, 0.62);
    },
  };
}

/** The bell, and what the cat has to say about it. Over everybody, like all bubbles. */
function drawRing(ctx: Ctx, age: number, calm: boolean): void {
  if (age > BELL_SHOWS.dings && age < BELL_SHOWS.dings + 0.9) write(ctx, 'çın!', 28.6, 45.4, { size: 2.9, fill: '#ffd98a', align: 'center', weight: 800, outline: '#0c111c' });
  if (awake(age, calm) < 1) return;
  const [y, w] = [43, 21];
  ctx.fillStyle = '#fff6e6';
  ctx.beginPath();
  ctx.moveTo(SLEEPER.x - 1.2, y);
  ctx.lineTo(SLEEPER.x, y + 2.4);
  ctx.lineTo(SLEEPER.x + 1.2, y);
  ctx.fill();
  box(ctx, SLEEPER.x - w / 2, y - 4.4, w, 4.8, 1.8, '#fff6e6');
  write(ctx, 'Yazıyordu ama.', SLEEPER.x, y - 1.9, { size: 2.4, fill: '#5b4520', align: 'center', weight: 800 });
}

/** Warm lamps over everything, darkness in the corners. */
function drawLight(ctx: Ctx, time: number, calm: boolean): void {
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  const flicker = calm ? 0 : Math.sin(time * 1.3) * 0.015;
  softGlow(ctx, 6.2, 48, 20, [255, 206, 130], 0.42 + flicker);
  softGlow(ctx, 49, 58, 52, [255, 200, 130], 0.2);
  softGlow(ctx, 81, 52, 28, [255, 176, 110], 0.18);
  ctx.restore();
  layer(ctx, 'lobby-edge', 0, 0, 100, 100, (c) => {
    const edge = c.createRadialGradient(50, 56, 40, 50, 56, 78);
    edge.addColorStop(0, 'rgba(10, 10, 30, 0)');
    edge.addColorStop(1, 'rgba(10, 10, 30, 0.26)');
    c.fillStyle = edge;
    c.fillRect(0, 0, 100, 100);
  });
}

