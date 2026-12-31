import { SEATS, type Sitting } from '../kit/body';
import type { Mood } from '../kit/face';
import { PER_UNIT, drawFigure, type Figure, type Gesture } from '../kit/figure';
import type { Point } from '../../engine';
import { box, clamp01, disc, fade, noise, roundedPath, shade, type Ctx } from '../scene/paint';
import { accentOf, dressedAs, extraOf, hash, type Worn } from '../scene/extras';
import { drawRobot, isTall, type Dress } from '../scene/wardrobe';
import type { Thing } from '../../team/things';
import { heart } from './cats';
import { drawHoot, drawOwlTag, drawSpectatorOwl, owlWish, type SpectatorOwl, type Tag } from './owl';
import { drawThing } from './things-art';
import { softGlow } from './light';
import { drawRinging, drawSpeech, speechSize } from './lobby-fun-art';
import type { Speech } from './lobby-life';
import { flagOnStick } from '../scene/flag';
import { TagMemory, layoutTags, leaderOf, letterSize, overlaps, type Box, type Wish } from './tags';
import { fit, SANS, write } from './text';

export { drawBust } from '../scene/bust';
export { ACCENTS, accessoryOf, dressedAs, hash, picked } from '../scene/extras';

export const EMOTES = ['like', 'help', 'coffee', 'laugh'] as const;
export type EmoteKind = (typeof EMOTES)[number];

/** Which arm is up. */
export type Cheer = 'left' | 'right' | 'both';

/** What the vacuum cleaner does with its eyes. `look` -1..1: to the side; `away` 0..1: turned from whoever wants it; `load` 0..1: somebody sits on it. */
export interface RobotLook {
  readonly look: number;
  readonly shut: number;
  readonly away: number;
  readonly load: number;
}
/** Whoever sits on it is so much higher than on the floor. */
export const ON_ROBOT = 1.5;
export const paintRobot = (ctx: Ctx, { x, y }: Point, { look, shut, away, load }: RobotLook): void => drawRobot(ctx, x, y, look * 0.25, shut, { away, load });

export interface TeamPerson extends Dress {
  /** Stable for the whole round; picks the accessory. */
  readonly id: string;
  readonly name: string;
  /** Tells two people of the same name apart. */
  readonly key?: number;
  /** A co-worker: a gear stands behind the name, or over the head alone. */
  readonly bot?: true;
  /** Name or only the gear; `first`: the name, before those of others. Left out: a name for real people only. */
  readonly tag?: 'name' | 'badge' | 'first';
  /** Feet. */
  readonly at: Point;
  readonly facing?: Point;
  /** Walk cycle angle, and 0 standing .. 1 walking. */
  readonly stride?: number;
  readonly gait?: number;
  readonly energy?: number;
  readonly hop?: number;
  readonly mug?: boolean;
  readonly working?: boolean;
  readonly dismay?: number;
  readonly cheer?: Cheer;
  /** 0..1 through waving something off, and the arm that does it. */
  readonly wave?: number;
  readonly waveArm?: 1 | -1;
  /** The hand that holds things; left out, the one in front that is free. */
  readonly holds?: 1 | -1;
  /** What the face says, how wide the mouth is open, and what both hands do. */
  readonly mood?: Mood;
  readonly talk?: number;
  readonly gesture?: Gesture;
  /** Worn over the hoodie. */
  readonly bib?: Figure['bib'];
  /** The viewer's own character. */
  readonly own?: boolean;
  /** Colour of the home floor; none while everybody is still in the lobby. */
  readonly home?: string;
  /** Visiting another floor. */
  readonly guest?: boolean;
  /** Connection lost: on a coffee break until it is back. */
  readonly away?: boolean;
  /** On a sofa: seen from the front, or only from behind over its back. Or where no seat is: see `Figure.sitting`. */
  readonly sitting?: Sitting;
  /** Colour of the can from the machine in the lobby, while it lasts. */
  readonly snack?: string | undefined;
  /** A slice of the lobby's pizza in the hand, being eaten. */
  readonly slice?: boolean;
  /** How much more room the name needs above the head. */
  readonly lift?: number;
  /** Has the phone of the waiting room: seconds of the clock it rings by. */
  readonly pager?: { readonly time: number; readonly late: boolean };
  readonly says?: Speech | undefined;
  /** The flag of the clock tower is theirs: a small one, on a stick over the shoulder. `over`: over their own head, where others stand close by. */
  readonly flag?: boolean | 'over';
  /** In both hands, in front of them; `size` around 1 while it has just got there. */
  readonly carry?: { readonly thing: Thing; readonly size: number; /** Pushed that far out of its place: it leans towards somebody, or shakes its head. */ readonly off?: Point };
  /** Holds out a hand, 0..1: for something that we have. */
  readonly reach?: { readonly side: 1 | -1; readonly out: number };
  /** Steps back in the picture, so that somebody next to them can be seen. */
  readonly faded?: boolean;
  /** Sits on the office chair and rolls. */
  readonly chair?: boolean;
  /** Sits on the vacuum cleaner of the waiting room, which looks like this (scene/wardrobe.ts, `drawRobot`). */
  readonly rides?: RobotLook;
  /** 1..0: has been handed something and runs on the swing of it. */
  readonly swing?: number;
  /** Hood of their own hoodie, up: 0 not at all .. 1; below 0 it is pulled off again. */
  readonly hood?: number;
  /** `age` in seconds since it was sent. */
  readonly emote?: { readonly kind: EmoteKind; readonly age: number };
}


/** Something on the head that a name above it has to make room for. */
export const isHatted = (person: Worn): boolean => ['party', 'sprout'].includes(extraOf(person)) || isTall(person.wear?.head);

/** How much higher a body is where it sits than standing there. */
const seatLift = (sitting: Sitting | undefined): number => (sitting ? -SEATS[sitting] / PER_UNIT : 0);

/** The character with its accessory, at scale 1 in the current coordinates. */
export function drawPerson(ctx: Ctx, person: TeamPerson, time: number, calm = false): void {
  if (person.chair && !person.away) {
    const { chair: _, ...rider } = person;
    const away = (person.facing?.y ?? 1) < -0.45;
    const chair = (): void => drawThing(ctx, 'chair', { x: person.at.x, y: person.at.y - (person.hop ?? 0) }, 1.3, time);
    if (!away) chair();
    drawPerson(ctx, { ...rider, sitting: 'front' }, time, calm);
    // Seen from behind, its back is all there is below the shoulders
    if (away) chair();
    return;
  }
  const behind = (person.facing?.y ?? 1) < -0.45;
  if (person.swing && (person.gait ?? 0) > 0.2) swish(ctx, person, time);
  if (person.flag && !behind) shoulder(ctx, person, time, calm);
  drawFigure(ctx, figureOf(person, time, calm));
  if (person.flag && behind) shoulder(ctx, person, time, calm);
}

/** The stick goes with the walk. The cloth is out to the side that trails behind: over the head it would hide behind head and name. */
function shoulder(ctx: Ctx, person: TeamPerson, time: number, calm: boolean): void {
  const { at, facing = { x: 0, y: 1 }, stride = 0, gait = 0, hop = 0 } = person;
  ctx.save();
  const over = person.flag === 'over';
  ctx.translate(at.x, at.y);
  if (!over && facing.x > -0.3) ctx.scale(-1, 1);
  ctx.translate(over ? -3.4 : 3.6, -6.4 - hop - Math.abs(Math.cos(stride)) * 0.7 * gait);
  ctx.rotate((over ? -0.32 : 0.24) + Math.sin(stride) * 0.05 * gait);
  flagOnStick(ctx, dressedAs(person.id, person), 13.6, calm ? 0 : time + gait);
  ctx.restore();
}

/** How the kit is told about somebody: for drawing them, and for having their pictures ready before they are seen. */
export function figureOf(person: TeamPerson, time: number, calm: boolean): Figure {
  const { at, hoodie, wear: worn, features, facing = { x: 0, y: 1 }, stride = 0, gait = 0, energy = 1, hop = 0, reach, carry } = person;
  return {
    at, hoodie, facing, stride, gait, energy, hop, calm, ...(worn && { wear: worn }), ...(features && { features }),
    // Nobody breathes or blinks in step
    time: time + (hash(person.id) % 100) * 0.37,
    extra: { kind: extraOf(person), color: accentOf(person) },
    mug: person.mug ?? false, working: person.working ?? false, dismay: person.dismay ?? 0, wave: person.wave ?? 0, waveArm: person.waveArm ?? 1,
    ...(person.holds && { holds: person.holds }), ...(person.cheer && { cheer: person.cheer }), ...(person.sitting && { sitting: person.sitting }),
    ...(person.mood && { mood: person.mood }), ...(person.talk && { talk: person.talk }), ...(person.gesture && { gesture: person.gesture }), ...(person.bib && { bib: person.bib }),
    ...(person.away && { nap: { plaid: accentOf(person) } }), ...(person.hood && { hood: person.hood }), ...(person.snack && { snack: person.snack }), ...(person.slice && { slice: true }),
    ...(reach && { reach: { side: reach.side, turn: 0.35 + 1.3 * reach.out, long: 4.4 + 1.8 * reach.out, holds: null } }),
    ...(carry && { carry: { paint: (c: Ctx) => drawThing(c, carry.thing, { x: 0, y: 0 }, 1.02 * carry.size, time), ...(carry.off && { off: carry.off }) } }),
  };
}

/** The air behind somebody who is quicker than usual. */
function swish(ctx: Ctx, { at, facing = { x: 0, y: 1 }, swing = 0 }: TeamPerson, time: number): void {
  ctx.lineCap = 'round';
  for (let i = 0; i < 4; i++) {
    const far = 5 + ((time * 26 + i * 4.3) % 9);
    const side = (i - 1.5) * 2.6;
    const [x, y] = [at.x - facing.x * far - facing.y * side, at.y - 6 - facing.y * far * 0.7 + facing.x * side * 1.6];
    ctx.strokeStyle = `rgba(255, 236, 190, ${Math.min(1, swing * 2) * (1 - far / 15)})`;
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x - facing.x * 4.5, y - facing.y * 3.4);
    ctx.stroke();
  }
}

export const SNACK_COLORS = ['#e2655a', '#f5b83d', '#5fd3e6', '#c3dc6a', '#b9a2ff', '#ff9fc6'] as const;

/** A can, standing upright around the origin. */
export function can(ctx: Ctx, color: string): void {
  box(ctx, -1.35, -2.1, 2.7, 4.2, 0.6, shade(color, -0.35));
  box(ctx, -1.35, -1.6, 2.7, 3.2, 0.3, color);
  box(ctx, -0.95, -1.6, 0.6, 3.2, 0.2, 'rgba(255, 255, 255, 0.5)');
  box(ctx, -1.05, -2.2, 2.1, 0.7, 0.3, '#e4eaf5');
}

/** Ring under the feet of the viewer's own character. */
export function drawOwnRing(ctx: Ctx, at: Point, time: number, scale = 1, calm = false): void {
  const pulse = calm ? 0.35 : (time * 0.8) % 1;
  ctx.save();
  ctx.translate(at.x, at.y);
  ctx.scale(scale, scale);
  softGlow(ctx, 0, 0, 9, [255, 255, 255], 0.16);
  ctx.strokeStyle = '#0c111c';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.ellipse(0, 0, 6.4, 2.5, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 0.8;
  ctx.stroke();
  ctx.strokeStyle = `rgba(255, 255, 255, ${(1 - pulse) * 0.6})`;
  ctx.lineWidth = 0.45;
  ctx.beginPath();
  ctx.ellipse(0, 0, 6.4 + pulse * 3.4, 2.5 + pulse * 1.4, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

/**
 * Moves what people say up where it would cover something else. Boxes come sorted from the front of
 * the room to the back; the nearer one stays. The shift grows with the overlap, so nothing jumps when
 * two people pass each other.
 */
export function spreadTags(boxes: readonly Tag[]): readonly Tag[] {
  const placed: Tag[] = [];
  for (const tag of boxes) {
    let { y } = tag;
    // Each step only moves up, past one of the finitely many tags already placed.
    for (let moved = true; moved; ) {
      moved = false;
      for (const other of placed) {
        const across = Math.min(tag.x + tag.w, other.x + other.w) - Math.max(tag.x, other.x);
        const down = Math.min(y + tag.h, other.y + other.h) - Math.max(y, other.y);
        if (across <= 0 || down <= 0.001) continue;
        const ease = Math.min(1, across / (tag.h * 0.2));
        const target = mixUp(y, other.y - tag.h, ease);
        if (y - target < 0.001) continue;
        y = target;
        moved = ease === 1;
      }
    }
    placed.push({ ...tag, y });
  }
  return placed;
}

const mixUp = (from: number, to: number, t: number): number => from + (to - from) * t;

const TAG_LETTERS = 7.4;
/** From the feet to where a name may begin, and how much more a tall hat takes. */
const OVERHEAD = { stands: 20.2, away: 15.4, hat: 3.2, flat: 1.9 } as const;
/** Nothing stands up from there, and nothing is worn that does. */
const isFlat = (person: TeamPerson): boolean => ['buzz', 'bald', 'long'].includes(person.features?.hair ?? '') && extraOf(person) !== 'beanie';
/** Between the head and the name, for the phone. */
const PAGER_ROOM = 7.4;
/** Half a gear badge, in heights of a letter. */
const BADGE = 0.74;

/** How the tags of a room are drawn: what they remember, and how large the room is on the page. */
export interface TagView {
  readonly memory: TagMemory;
  /** Pixels of the page in one unit of the room. */
  readonly unit: number;
}

export interface TagOptions {
  readonly scale?: number;
  readonly calm?: boolean;
  readonly view?: TagView | undefined;
  /** What no name may cover, whosever it is. */
  readonly blocked?: readonly Box[];
  /** What somebody who stands there is busy with; their own name keeps off it. */
  readonly usingAt?: (at: Point) => Box | undefined;
}

const showsName = ({ bot, tag }: TeamPerson): boolean => (tag ?? (bot ? 'badge' : 'name')) !== 'badge';

function wishOf(ctx: Ctx, person: TeamPerson, letters: number, scale: number): Wish {
  const { at, own, bot, away, guest, lift = 0, pager, sitting } = person;
  const size = letters * (own ? 1.12 : 1);
  const { width } = fit(ctx, person.name, `${own ? 800 : 700} ${size}px ${SANS}`, size * TAG_LETTERS);
  const seat = seatLift(sitting);
  const top = away ? OVERHEAD.away : OVERHEAD.stands;
  const over = at.y - (top + (isHatted(person) ? OVERHEAD.hat : isFlat(person) && !pager ? -OVERHEAD.flat : 0) + seat + lift + (pager ? PAGER_ROOM : 0)) * scale;
  // A gear belongs to the head it sits on: who hides it makes a real person of them
  const badge = bot && !showsName(person) ? letters * BADGE * 2 : 0;
  return {
    id: String(person.key ?? person.id), y: at.y, first: own ? 2 : person.tag === 'first' ? 1 : 0, over,
    w: width + size * (guest || away ? 2.3 : 0.9) + (bot ? size * 1.15 : 0), h: size * 1.4,
    head: { x: at.x - 4.6 * scale, y: at.y - (top - 1 + seat) * scale - badge, w: 9.2 * scale, h: 9.6 * scale + badge },
  };
}

function drawTag(ctx: Ctx, person: TeamPerson, { x, y, w, h }: Tag): void {
  const size = h / 1.4;
  const { own, guest, away, home } = person;
  // Guests wear the colour of the floor they came from; at home it is a thin line.
  const back = guest && home ? shade(home, -0.62) : own ? '#ffffff' : 'rgba(12, 17, 28, 0.7)';
  fade(ctx, away ? 0.85 : 1);
  box(ctx, x, y, w, h, h / 2, back);
  if (guest && home) {
    ctx.strokeStyle = home;
    ctx.lineWidth = size * 0.17;
    roundedPath(ctx, x, y, w, h, h / 2);
    ctx.stroke();
    suitcase(ctx, x + size * 0.95, y + h / 2, size * 0.8, home);
  } else if (away) {
    cup(ctx, x + size * 0.95, y + h / 2, size * 0.8, '#ffd9a6');
  }
  if (!guest && home) box(ctx, x + h * 0.4, y + h - size * 0.24, w - h * 0.8, size * 0.24, size * 0.12, home);
  const left = x + size * (guest || away ? 1.75 : 0.45);
  write(ctx, person.name, left, y + h * 0.5, {
    size, weight: own ? 800 : 700, maxWidth: size * TAG_LETTERS,
    fill: guest && home ? '#ffffff' : own ? '#0c111c' : away ? '#c3cddd' : '#f2f5fb',
  });
  if (person.bot) gear(ctx, x + w - size * 0.87, y + h / 2, size * 0.46, own ? '#4a5876' : '#b9c7e0');
  ctx.globalAlpha = 1;
}

/** All there is over the head of a co-worker most of the time: small, and enough to tell them from a real person. */
function drawBadge(ctx: Ctx, x: number, y: number, r: number): void {
  disc(ctx, x, y, r, r, '#0c111c');
  gear(ctx, x, y, r * 0.66, '#d3ddf0');
}

/** From a name that had to move to the head it belongs to. */
function drawLeader(ctx: Ctx, from: Point, to: Point): void {
  ctx.lineCap = 'round';
  for (const [width, color] of [[0.5, '#0c111c'], [0.18, '#b9c7e0']] as const) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(to.x, to.y);
    ctx.stroke();
  }
}

/** Beside the head a name could be the next one's as well: a small point says whose it is. */
function drawTail(ctx: Ctx, box: Box, head: Box, own: boolean): void {
  const [bx, by] = [box.x + box.w / 2, box.y + box.h / 2];
  const [hx, hy] = [head.x + head.w / 2, head.y + head.h / 2];
  const r = box.h * 0.3;
  const reach = box.h * 0.42;
  ctx.fillStyle = own ? '#ffffff' : 'rgba(12, 17, 28, 0.85)';
  ctx.beginPath();
  const isAside = Math.min(box.y + box.h, head.y + head.h) - Math.max(box.y, head.y) > 0 || Math.abs(hx - bx) > (box.w + head.w) / 2;
  if (isAside) {
    const way = Math.sign(hx - bx) || 1;
    const edge = bx + way * box.w / 2;
    const y = Math.min(box.y + box.h - r, Math.max(box.y + r, hy));
    ctx.moveTo(edge - way * r * 0.4, by - r);
    ctx.lineTo(edge + way * reach, y);
    ctx.lineTo(edge - way * r * 0.4, by + r);
  } else {
    const way = Math.sign(hy - by) || 1;
    const edge = by + way * box.h / 2;
    const x = Math.min(box.x + box.w - box.h * 0.6, Math.max(box.x + box.h * 0.6, hx));
    ctx.moveTo(x - r, edge - way * 0.05);
    ctx.lineTo(x, edge + way * reach);
    ctx.lineTo(x + r, edge - way * 0.05);
  }
  ctx.fill();
}

/** Who has one behind the name is nobody real. */
export function gear(ctx: Ctx, x: number, y: number, r: number, color: string): void {
  ctx.strokeStyle = color;
  ctx.lineCap = 'butt';
  ctx.lineWidth = r * 0.5;
  ctx.beginPath();
  ctx.arc(x, y, r * 0.56, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = r * 0.44;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const [dx, dy] = [Math.cos((i * Math.PI) / 4), Math.sin((i * Math.PI) / 4)];
    ctx.moveTo(x + dx * r * 0.7, y + dy * r * 0.7);
    ctx.lineTo(x + dx * r * 1.12, y + dy * r * 1.12);
  }
  ctx.stroke();
}

function suitcase(ctx: Ctx, x: number, y: number, s: number, color: string): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = s * 0.2;
  roundedPath(ctx, x - s * 0.26, y - s * 0.62, s * 0.52, s * 0.4, s * 0.12);
  ctx.stroke();
  box(ctx, x - s * 0.62, y - s * 0.32, s * 1.24, s * 0.86, s * 0.16, color);
  box(ctx, x - s * 0.62, y - s * 0.02, s * 1.24, s * 0.16, 0, 'rgba(12, 17, 28, 0.5)');
}

export function cup(ctx: Ctx, x: number, y: number, s: number, color: string): void {
  box(ctx, x - s * 0.55, y - s * 0.3, s * 0.85, s * 0.8, s * 0.2, color);
  ctx.strokeStyle = color;
  ctx.lineWidth = s * 0.17;
  ctx.beginPath();
  ctx.arc(x + s * 0.34, y + s * 0.05, s * 0.23, -Math.PI / 2, Math.PI / 2);
  ctx.stroke();
  for (const d of [-0.32, 0.06]) box(ctx, x + s * d - s * 0.03, y - s * 0.74, s * 0.14, s * 0.32, s * 0.07, color);
}

const EMOTE_SECONDS = 2.4;

/** A bubble above somebody's head. `at` is the tip of its tail. */
export function drawEmote(ctx: Ctx, kind: EmoteKind, at: Point, age: number, scale = 1, calm = false): void {
  if (age < 0 || age > EMOTE_SECONDS) return;
  const pop = calm ? 1 : Math.min(1, age / 0.13) * (1 + 0.2 * Math.max(0, 1 - Math.abs(age - 0.17) / 0.12));
  const wide = kind === 'help' || kind === 'coffee';
  const w = wide ? 21 : 11;
  const h = 9;
  ctx.save();
  fade(ctx, (EMOTE_SECONDS - age) / 0.3);
  ctx.translate(at.x, at.y);
  ctx.scale(scale * pop, scale * pop);
  if (kind === 'help' && !calm) ctx.rotate(Math.sin(age * 16) * 0.05 * Math.max(0, 1 - age));
  const [fill, rim] = ({ like: ['#fff6e6', '#f5b83d'], help: ['#e8483f', '#ffd0cb'], coffee: ['#fff4e2', '#c59a72'], laugh: ['#fff6e6', '#e39a4f'] } as const)[kind];
  // Outline first, so the tail and the bubble read as one shape
  for (const [grow, color] of [[0.7, rim], [0, fill]] as const) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(-1.9 - grow, -3);
    ctx.lineTo(0, grow * 1.2);
    ctx.lineTo(1.9 + grow, -3);
    ctx.fill();
    box(ctx, -w / 2 - grow, -2.6 - h - grow, w + grow * 2, h + grow * 2, 3.6 + grow, color);
  }
  const y = -2.6 - h / 2;
  if (kind === 'like') thumb(ctx, 0, y);
  if (kind === 'laugh') laughingCat(ctx, 0, y, calm ? 0.2 : age);
  if (kind === 'help') {
    write(ctx, 'Yardım!', 0, y + 0.1, { size: 4.6, fill: '#ffffff', align: 'center', weight: 800 });
  }
  if (kind === 'coffee') {
    cup(ctx, -7.3, y + 0.5, 3.6, '#8a5434');
    write(ctx, 'Kahve?', 2.6, y + 0.1, { size: 4, fill: '#6b3f24', align: 'center', weight: 800 });
  }
  ctx.restore();
}

function thumb(ctx: Ctx, x: number, y: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = '#f5b83d';
  ctx.strokeStyle = '#a86a14';
  ctx.lineWidth = 0.45;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(-1, -0.2);
  ctx.lineTo(0.5, -3.2);
  ctx.quadraticCurveTo(2.1, -3.5, 1.7, -1.7);
  ctx.lineTo(1.4, -0.7);
  ctx.lineTo(3.1, -0.7);
  ctx.quadraticCurveTo(4, -0.5, 3.8, 0.4);
  ctx.lineTo(3.1, 2.6);
  ctx.quadraticCurveTo(2.8, 3.2, 2, 3.2);
  ctx.lineTo(-0.2, 3.1);
  ctx.lineTo(-1, 2.6);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  for (const [ly, lx] of [[0.55, 3.6], [1.75, 3.2]] as const) {
    ctx.moveTo(1.7, ly);
    ctx.lineTo(lx, ly);
  }
  ctx.stroke();
  box(ctx, -3.7, -0.7, 2.3, 4.2, 0.6, '#6fb7ff');
  ctx.restore();
}

function laughingCat(ctx: Ctx, x: number, y: number, age: number): void {
  ctx.save();
  ctx.translate(x, y + 0.5 + Math.abs(Math.sin(age * 9)) * -0.35);
  for (const d of [-1, 1]) {
    ctx.fillStyle = '#b96f30';
    ctx.beginPath();
    ctx.moveTo(d * 3.1, -0.6);
    ctx.lineTo(d * 2.8, -4.1);
    ctx.lineTo(d * 0.6, -2.5);
    ctx.fill();
  }
  disc(ctx, 0, 0, 3.4, 3, '#e39a4f');
  for (const d of [-0.8, 0, 0.8]) box(ctx, d - 0.2, -2.9, 0.4, 1.1, 0.2, '#b96f30');
  ctx.strokeStyle = '#221a24';
  ctx.lineWidth = 0.5;
  ctx.lineCap = 'round';
  for (const d of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(d * 1.4, -0.3, 0.72, Math.PI * 1.1, Math.PI * 1.9);
    ctx.stroke();
  }
  // Wide open mouth
  ctx.fillStyle = '#5a1f28';
  ctx.beginPath();
  ctx.moveTo(-1.7, 0.6);
  ctx.quadraticCurveTo(0, 0.2, 1.7, 0.6);
  ctx.quadraticCurveTo(1.3, 2.6, 0, 2.6);
  ctx.quadraticCurveTo(-1.3, 2.6, -1.7, 0.6);
  ctx.fill();
  disc(ctx, 0, 2, 0.8, 0.5, '#e8707c');
  for (const d of [-1, 1]) {
    const run = (age * 1.4 + (d > 0 ? 0.5 : 0)) % 1;
    ctx.fillStyle = '#6fc4ff';
    ctx.beginPath();
    const tx = d * (2.4 + run * 0.9);
    const ty = 0.3 + run * 1.5;
    ctx.moveTo(tx, ty - 1);
    ctx.quadraticCurveTo(tx + 0.85, ty + 0.4, tx, ty + 0.5);
    ctx.quadraticCurveTo(tx - 0.85, ty + 0.4, tx, ty - 1);
    ctx.fill();
  }
  ctx.restore();
}

/** Something that stands in the room and can hide who is behind it. */
export interface Prop {
  /** Lower edge on the floor. */
  readonly y: number;
  draw(ctx: Ctx): void;
  /** Where it is in the picture; when missing it may hide anybody behind it. */
  readonly covers?: Box;
  /** People and owls: in a crowd the viewer is drawn over them, but never over furniture. */
  readonly alive?: boolean;
  /** The viewer: colour of the outline that shows where they are behind something. */
  readonly own?: string;
  /** What the outline is taken from, when that is not all of it; null for none. `ring` shows either way. */
  outline?: ((ctx: Ctx) => void) | null;
  ring?(ctx: Ctx): void;
}

/** Bodies from the back of the room to the front, between the furniture. */
export function drawBodies(ctx: Ctx, people: readonly TeamPerson[], props: readonly Prop[], time: number, scale = 1, calm = false): void {
  const all = [...people.map((person) => bodyOf(person, time, scale, calm)), ...props].sort((a, b) => a.y - b.y);
  const self = all.find((item) => item.own !== undefined);
  if (!self) {
    for (const item of all) item.draw(ctx);
    return;
  }
  const others = all.filter((item) => item !== self);
  const near = ({ covers }: Prop): boolean => !covers || !self.covers || touches(covers, self.covers);
  // In a crowd nobody must lose sight of themselves: the viewer comes over everybody up to the
  // first piece of furniture that hides a part of them.
  const next = others.findIndex((item) => !item.alive && item.y > self.y && near(item));
  const [before, after] = next < 0 ? [others, []] : [others.slice(0, next), others.slice(next)];
  for (const item of [...before, self]) item.draw(ctx);
  after.forEach((item, i) => {
    item.draw(ctx);
    if (i === 0 && self.outline === null) self.ring?.(ctx);
  });
  if (self.outline === null) return;
  const hiding = after.filter(near);
  if (hiding.length > 0) drawThrough(ctx, self, hiding);
}

const touches = (a: Box, b: Box): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

function bodyOf(person: TeamPerson, time: number, scale: number, calm: boolean): Prop {
  const { x, y } = person.at;
  // On the wheels: they are before or behind something as those are
  const feet = { x, y: y + (person.rides ? ON_ROBOT : 0) };
  // Room for a pal on either side of the feet, and for a light in the hand
  const [left, right] = person.wear ? [10, 13] : [7.5, 7.5];
  const figure = (ctx: Ctx): void => {
    ctx.save();
    if (person.faded) fade(ctx, 0.45);
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    drawPerson(ctx, { ...person, at: { x: 0, y: 0 } }, time, calm);
    ctx.restore();
  };
  return {
    y: feet.y, alive: true, covers: { x: x - left * scale, y: y - 24 * scale, w: (left + right) * scale, h: 27.5 * scale },
    draw(ctx) {
      if (person.own) drawOwnRing(ctx, feet, time, scale, calm);
      if (person.rides) paintRobot(ctx, feet, person.rides);
      figure(ctx);
    },
    ...(person.own && {
      own: person.hoodie,
      // On a sofa only the lap is hidden: nothing worth an outline.
      outline: person.sitting === 'back' ? null : figure,
      ring(ctx: Ctx) {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 0.8 * scale;
        ctx.setLineDash([2 * scale, 1.4 * scale]);
        ctx.beginPath();
        ctx.ellipse(x, y, 6.4 * scale, 2.5 * scale, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      },
    }),
  };
}

/**
 * How awake we are: our own mug, beside our own feet. It empties, and what fills it stands in the corner of the room.
 * Low, it turns red and trembles.
 */
export function drawEnergy(ctx: Ctx, at: Point, share: number, unit: number, time: number, calm: boolean): void {
  const low = share <= 0.35;
  const size = Math.max(3.1, 13 / unit) * (low && !calm ? 1.1 + 0.1 * Math.sin(time * 7) : 1);
  const [w, h] = [size * 0.86, size];
  ctx.save();
  ctx.translate(at.x + (low && !calm ? Math.sin(time * 31) * 0.16 : 0), at.y);
  ctx.strokeStyle = '#0c111c';
  ctx.lineWidth = size * 0.4;
  ctx.beginPath();
  ctx.arc(w * 0.55, -h * 0.5, h * 0.26, -Math.PI / 2, Math.PI / 2);
  ctx.stroke();
  ctx.strokeStyle = '#cfd6ea';
  ctx.lineWidth = size * 0.16;
  ctx.stroke();
  box(ctx, -w / 2 - 0.4, -h - 0.4, w + 0.8, h + 0.8, 0.9, '#0c111c');
  box(ctx, -w / 2, -h, w, h, 0.6, '#cfd6ea');
  const [iw, ih] = [w * 0.72, h * 0.76];
  box(ctx, -iw / 2, -h * 0.88, iw, ih, 0.35, '#1b2440');
  const full = Math.max(0.08, clamp01(share)) * ih;
  box(ctx, -iw / 2, -h * 0.88 + ih - full, iw, full, 0.3, low ? '#ff6a4d' : '#c98a3c');
  ctx.restore();
}

/** Small canvases that are used again in every frame: the shape, its outline, and what hides it. */
const scratch: HTMLCanvasElement[] = [];

function scratchPad(index: number, w: number, h: number): { readonly canvas: HTMLCanvasElement; readonly pad: Ctx } {
  const canvas = (scratch[index] ??= document.createElement('canvas'));
  const pad = canvas.getContext('2d')!;
  // A new size is expensive and rare: it only follows the size of the room.
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  pad.setTransform(1, 0, 0, 1, 0, 0);
  pad.globalCompositeOperation = 'source-over';
  pad.globalAlpha = 1;
  pad.clearRect(0, 0, w, h);
  return { canvas, pad };
}

/** Shows the viewer through whatever stands in front of them, as an outline in their colour, and only there. */
function drawThrough(ctx: Ctx, self: Prop, hiding: readonly Prop[]): void {
  const { a: zoom, e, f } = ctx.getTransform();
  const { x, y, w: wide, h: high } = self.covers!;
  const [left, top] = [Math.floor(x * zoom + e), Math.floor(y * zoom + f)];
  const [w, h] = [Math.ceil(wide * zoom) + 1, Math.ceil(high * zoom) + 1];
  const [shape, line, mask] = [scratchPad(0, w, h), scratchPad(1, w, h), scratchPad(2, w, h)];
  const place = (pad: Ctx): void => pad.setTransform(zoom, 0, 0, zoom, e - left, f - top);
  for (const { pad } of [shape, mask]) place(pad);

  (self.outline ?? self.draw).call(self, shape.pad);
  shape.pad.setTransform(1, 0, 0, 1, 0, 0);
  shape.pad.globalCompositeOperation = 'source-in';
  shape.pad.fillStyle = shade(self.own!, 0.45);
  shape.pad.fillRect(0, 0, w, h);

  const thick = Math.max(1, zoom * 0.24);
  for (let i = 0; i < 8; i++) line.pad.drawImage(shape.canvas, Math.cos((i * Math.PI) / 4) * thick, Math.sin((i * Math.PI) / 4) * thick);
  line.pad.globalCompositeOperation = 'destination-out';
  line.pad.drawImage(shape.canvas, 0, 0);
  line.pad.globalCompositeOperation = 'source-over';
  fade(line.pad, 0.34);
  line.pad.drawImage(shape.canvas, 0, 0);

  fade(line.pad, 0.9);
  place(line.pad);
  self.ring?.(line.pad);
  line.pad.setTransform(1, 0, 0, 1, 0, 0);

  for (const item of hiding) item.draw(mask.pad);
  line.pad.globalAlpha = 1;
  line.pad.globalCompositeOperation = 'destination-in';
  line.pad.drawImage(mask.canvas, 0, 0);

  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(line.canvas, left, top);
  ctx.restore();
}

/** Owls sit between the people and the furniture like everybody else. */
export const owlProps = (owls: readonly SpectatorOwl[], scale = 1): readonly Prop[] =>
  owls.map((owl) => ({
    y: owl.at.y, alive: true, covers: { x: owl.at.x - 7 * scale, y: owl.at.y - (12 + (owl.lift ?? 0)) * scale, w: 14 * scale, h: (15 + (owl.lift ?? 0)) * scale },
    draw: (ctx) => drawSpectatorOwl(ctx, owl, scale),
    ...(owl.own && { own: owl.plumage.feather }),
  }));

/** Tags and bubbles belong above everybody, so they are drawn after all bodies. */
export function drawTags(ctx: Ctx, people: readonly TeamPerson[], owls: readonly SpectatorOwl[], { scale = 1, calm = false, view = { memory: new TagMemory(), unit: 7 }, blocked = [], usingAt }: TagOptions = {}): void {
  const { memory, unit } = view;
  const letters = letterSize({ scale, heads: people.length + owls.length, unit });
  const items = [
    ...people.map((person) => {
      const using = usingAt?.(person.at);
      return { person, owl: null, named: showsName(person), wish: { ...wishOf(ctx, person, letters, scale), ...(using && { using }) } };
    }),
    ...owls.map((owl) => ({ person: null, owl, named: true, wish: owlWish(ctx, owl, letters, scale) })),
  ].sort((a, b) => b.wish.first - a.wish.first || b.wish.y - a.wish.y);

  // What is said comes first: the names go around it. Each bubble has its place over the head, name or not
  const speakers = items.filter(({ person }) => person?.says);
  const papers = spreadTags(speakers.map(({ person, wish, named }) => {
    const { w, h, tail } = speechSize(ctx, person!.says!.text);
    const x = person!.at.x;
    return { x: Math.min(99 - w, Math.max(1, x - w / 2)), y: wish.over - (named ? wish.h : letters * BADGE * 2) - 0.4 - tail - h, w, h: h + tail };
  }));

  const wishes = items.filter(({ named }) => named).map(({ wish }) => wish);
  const placed = layoutTags(wishes, [...blocked, ...papers], memory.slots, items.map(({ wish }) => wish.head), memory.spots);
  memory.keep(placed, wishes);

  for (const { pager, at, hop = 0, lift = 0, sitting } of people) {
    if (!pager) continue;
    ctx.save();
    ctx.translate(at.x, at.y - (17.6 + hop + lift + seatLift(sitting)) * scale);
    ctx.scale(Math.max(scale, 0.72) * 1.35, Math.max(scale, 0.72) * 1.35);
    drawRinging(ctx, pager.time, pager.late, calm);
    ctx.restore();
  }
  // Gears first, then the names, the nearest one last
  const boxes = items.map(({ person, owl, wish }) => {
    const place = placed.get(wish.id);
    const x = (person ?? owl).at.x;
    if (place) {
      const home = x - wish.w / 2;
      const shift = memory.glide(wish.id, place.box.x - home, place.box.y - (wish.over - wish.h));
      return { ...place.box, x: home + shift.x, y: wish.over - wish.h + shift.y };
    }
    if (person?.bot) {
      const r = letters * BADGE;
      const over = { x: x - r, y: wish.over - r * 2, w: r * 2, h: r * 2 };
      // Next to the head where it would sit on what they are busy with
      if (wish.using && overlaps(over, wish.using)) drawBadge(ctx, wish.head.x + wish.head.w + (wish.using.x > x ? -wish.head.w - r : r), wish.head.y + wish.head.h / 2, r);
      else drawBadge(ctx, x, wish.over - r, r);
    }
    return null;
  });
  const shown = new Map<string, Box>(items.flatMap(({ wish }, i) => (boxes[i] ? [[wish.id, boxes[i]!] as const] : [])));
  memory.part(shown, placed);
  memory.boxes = shown;
  items.forEach(({ wish }, i) => { if (boxes[i]) boxes[i] = shown.get(wish.id)!; });
  for (let i = items.length - 1; i >= 0; i--) {
    const box = boxes[i];
    const { person, owl, wish } = items[i]!;
    if (!box) continue;
    const x = (person ?? owl).at.x;
    const { slot } = placed.get(wish.id)!;
    if (slot === 'free') {
      const [from, to] = leaderOf(box, wish.head);
      if (Math.hypot(to.x - from.x, to.y - from.y) > 1.1) drawLeader(ctx, from, to);
      else drawTail(ctx, box, wish.head, person?.own === true);
    } else if (slot === 'left' || slot === 'right' || (slot === 'over' && items.some(({ wish: { head } }) => head !== wish.head && overlaps(box, { ...head, h: head.h * 2.4 })))) drawTail(ctx, box, wish.head, person?.own === true);
    else if (slot.startsWith('up')) {
      const down = Math.min(box.x + box.w - 0.6, Math.max(box.x + 0.6, x));
      if (wish.over - box.y - box.h >= 0.3) drawLeader(ctx, { x: down, y: box.y + box.h }, { x: down, y: wish.over });
    }
    if (person) drawTag(ctx, person, box);
    else drawOwlTag(ctx, owl, box);
  }
  items.forEach(({ person, owl, wish }, i) => {
    const top = Math.min(wish.over - (wish.h - 0.2), boxes[i]?.y ?? Infinity);
    if (person?.emote) drawEmote(ctx, person.emote.kind, { x: person.at.x, y: top - 0.8 }, person.emote.age, Math.max(scale, 0.8), calm);
    if (owl) drawHoot(ctx, owl, top - 0.6, scale);
  });
  // What they say goes over all the names
  papers.forEach((paper, i) => drawSpeech(ctx, speakers[i]!.person!.says!, speakers[i]!.person!.at.x, paper.y + paper.h, calm));
}

/** Everybody on a floor of the office: rings, bodies, tags and bubbles. */
export function drawTeam(ctx: Ctx, people: readonly TeamPerson[], owls: readonly SpectatorOwl[], time: number, scale = 1, calm = false): void {
  drawBodies(ctx, people, owlProps(owls, scale), time, scale, calm);
  drawTags(ctx, people, owls, { scale, calm });
}

/** Coloured paper in the air, falling slowly. Area of the current coordinates. */
export function drawConfetti(ctx: Ctx, w: number, h: number, count: number, size: number, time: number): void {
  const colors = ['#f5b83d', '#6fb7ff', '#b9a2ff', '#c3dc6a', '#ff9fc6', '#ffffff'];
  for (let i = 0; i < count; i++) {
    const fall = (noise(i, 51) + time * (0.05 + noise(i, 52) * 0.05)) % 1;
    ctx.save();
    ctx.translate(noise(i, 53) * w + Math.sin(time * 1.3 + i) * size * 1.5, fall * h);
    ctx.rotate(time * (noise(i, 54) - 0.5) * 3 + i);
    fade(ctx, ctx.globalAlpha * 0.85 * Math.min(1, (1 - fall) * 5));
    if (i % 9 === 0) heart(ctx, 0, 0, size * 0.6, colors[i % colors.length]!);
    else box(ctx, -size / 2, -size / 4, size, size / 2, size * 0.1, colors[i % colors.length]!);
    ctx.restore();
  }
}
