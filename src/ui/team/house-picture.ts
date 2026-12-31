import { fade, type Ctx, type Rgb } from '../scene/paint';
import type { Dress } from '../scene/wardrobe';
import type { Plumage } from '../team-art';
import {
  CALL_RED, drawBaseRow, drawCabin, drawFar, drawFloorRow, drawHouseTop, drawLamps, drawLobbyRow, drawStars, drawWallsAround, drawWayDown, shineFloorRow, type BaseLook, type FloorLook,
} from '../team-art/house';
import { DOWN, rowsOf, sillOf, windowsOf, type HousePlan } from '../team-art/house-plan';
import { softGlow } from '../team-art/light';
import { LightMap } from '../team-art/light-map';
import { drawStreetDoor } from '../team-art/lobby-door';
import { drawTown, shineTown } from '../team-art/town';

/** Everything about the building at one moment. `level`: -1 the basement, 0 the ground floor, 1 the first floor. */
export interface HouseMoment {
  readonly plan: HousePlan;
  /** Where the building will stand when the camera has come to rest: the city stays where it is meanwhile. */
  readonly rest: HousePlan;
  readonly name: string;
  readonly watching: readonly Plumage[];
  /** 0 midnight .. 1 the sun is up. */
  readonly night: number;
  readonly floors: readonly FloorLook[];
  readonly base: BaseLook;
  readonly power: (level: number) => number;
  /** Light on everything outside, and on each level. Above that nothing gets brighter. */
  readonly outside: Rgb;
  readonly light: (level: number) => Rgb;
  /** How loud a floor calls for help, 0..1, and how red just now. */
  readonly call: (floor: number) => number;
  readonly beat: number;
  /** How much the windows give away of their light. */
  readonly glow: number;
  /** The fuse is out: 0..1 of the lamps on the way down. */
  readonly wayDown: number;
  readonly cabin: { readonly level: number; readonly riders: readonly { readonly id: string; readonly dress: Dress }[]; /** 0..1: we are in it, and it is the brightest place there is. */ readonly glows?: number } | null;
  /** The waiting room folds up under the house: its last picture, and how much of that is still there. */
  readonly folding?: { readonly room: CanvasImageSource; readonly shown: number };
  /** The waiting room is the open one: its door stands open to the street. */
  readonly door?: boolean;
  /** The house is on the move: the city goes with it, and is painted anew only afterwards. */
  readonly moving?: boolean;
  /** Meanwhile: how large it would be painted now, on its way from one size to the other. */
  readonly townUnit?: number;
  readonly time: number;
  readonly calm: boolean;
}

/** A picture of a whole window has many pixels; more than this nobody can see, and slow machines can not draw. */
const MOST_PIXELS = 6_500_000;
/** The sky changes in steps: the city is a large picture, and is painted anew for each. */
const DAWN_STEPS = 14;
const stepOf = (night: number): number => Math.round(night * DAWN_STEPS) / DAWN_STEPS;
/** The sky and the street need no more pictures a second than this, however much is going on in the building. */
const SKY_MS = 80;
/** Units to either side of the middle that belong to the building: its lamps, and the light out of its windows. */
const COLUMN = 78;
/** Pixels of the window for one of the light. */
const COARSE = 5;

/** The canvas behind the room: the building, from its roof to its basement, in its street. */
export class HousePicture {
  readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D | null;
  private readonly city = document.createElement('canvas');
  private cityKey = '';
  private readonly lights = new LightMap();
  private width = 0;
  private height = 0;
  private density = 1;
  private skyAt = -Infinity;
  private look = '';
  /** 0 where there is time for everything; up to 2: coarser light, and a sky that is painted less often. */
  thrift = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
  }

  resize(width: number, height: number): void {
    const density = Math.min(2, window.devicePixelRatio || 1, Math.sqrt(MOST_PIXELS / Math.max(1, width * height)));
    if (width === this.width && height === this.height && density === this.density) return;
    [this.width, this.height, this.density] = [width, height, density];
    this.canvas.width = Math.max(1, Math.round(width * density));
    this.canvas.height = Math.max(1, Math.round(height * density));
    this.cityKey = '';
    this.skyAt = -Infinity;
  }

  draw(m: HouseMoment): void {
    const { ctx, density, canvas } = this;
    if (!ctx || this.width === 0) return;
    const { plan, time, calm } = m;
    const rows = rowsOf(plan);
    const s = plan.unit * density;
    const [x0, y0] = [(plan.middle - 50 * plan.unit) * density, plan.street * density];
    const side = Math.max(plan.middle, this.width - plan.middle) / plan.unit + 1;
    const top = plan.street / plan.unit + 1;

    // Most of a wide window is sky, and it is in no hurry
    const now = time * 1000;
    // A part of it may only be painted anew while the rest still looks the same: a new sky, or another light on it, is for all of it
    const look = `${this.cityLook(m)} ${m.outside.map((v) => Math.round(v / 2)).join()} ${m.night.toFixed(2)}`;
    // While the house moves all of it moves: a part that is older would show its edge
    const whole = m.moving === true || look !== this.look || now - this.skyAt >= SKY_MS * (1 + 2 * this.thrift) || now < this.skyAt;
    this.look = look;
    if (whole) this.skyAt = now;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.beginPath();
    ctx.rect(whole ? 0 : Math.floor((plan.middle - COLUMN * plan.unit) * density), 0, whole ? canvas.width : Math.ceil(2 * COLUMN * plan.unit * density), canvas.height);
    ctx.clip();
    this.drawCity(ctx, m);
    ctx.setTransform(s, 0, 0, s, x0, y0);
    drawStars(ctx, side, top, m.night, time, calm);
    // The street does not move when a floor opens
    ctx.save();
    ctx.translate(0, (m.rest.street - plan.street) / plan.unit);
    drawLamps(ctx, side, m.power(0) < 0.5, time, calm);
    ctx.restore();
    drawHouseTop(ctx, plan, { name: m.name, watching: m.watching, night: m.night }, time, calm);
    m.floors.forEach((look, i) => rows.floors[i]!.h > 0 && drawFloorRow(ctx, look, rows.floors[i]!, { power: m.power(i + 1), night: m.night, time, calm, unit: plan.unit, isOpen: plan.open === i && rows.room.h > rows.floors[i]!.h, windows: windowsOf(plan, i), sill: sillOf(plan, i) }));
    drawLobbyRow(ctx, rows.lobby, m.power(0) * 0.75);
    drawBaseRow(ctx, rows.base, m.base, time, calm);
    drawWallsAround(ctx, rows.room);

    // Light, and then what shines by itself
    const { lights } = this;
    lights.begin(canvas.width, canvas.height, s, x0, y0, m.outside, COARSE * density * (1 + this.thrift));
    rows.floors.forEach((r, i) => lights.set(-3, r.y, 106, r.h, m.light(i + 1)));
    if (rows.lobby.h > 0) lights.set(-3, rows.lobby.y, 106, rows.lobby.h, m.light(0));
    if (rows.base.h > 0) lights.set(-3, rows.base.y, 106, rows.base.h, m.light(-1));
    if (rows.room.h > 0) lights.set(-3, rows.room.y, 106, rows.room.h, m.light((plan.open ?? 0) + 1));
    lights.fall(ctx);
    if (m.folding) foldedRoom(ctx, rows.lobby, m.folding);
    if (whole) shineTown(ctx, side, m.night, m.glow, time, calm);
    if (m.door) drawStreetDoor(ctx);
    // It has a lamp of its own
    if (m.cabin) this.cabin(ctx, m, rows);
    m.floors.forEach((look, i) => {
      if (rows.floors[i]!.h === 0) return;
      const call = m.call(i);
      shineFloorRow(ctx, look, rows.floors[i]!, { power: m.power(i + 1), call, beat: m.beat, glow: m.glow * windowsOf(plan, i), time, calm });
      if (call <= 0) return;
      // Out of the windows and onto the wall, the roof and the sky
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      softGlow(ctx, 63, rows.floors[i]!.y, 40, CALL_RED, 0.2 * call * (0.5 + 0.5 * m.beat));
      ctx.restore();
    });
    if (m.wayDown > 0) this.wayDown(ctx, m, rows);
    ctx.restore();
  }

  private wayDown(ctx: Ctx, m: HouseMoment, rows: ReturnType<typeof rowsOf>): void {
    const { plan, time } = m;
    if (rows.base.h > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      softGlow(ctx, 36, rows.base.h * 0.55, Math.max(12, rows.base.h * 1.6), CALL_RED, 0.6 * m.base.alarm);
      ctx.restore();
    }
    const from = plan.open !== null && plan.open >= 0 ? rows.floors[plan.open]!.y : rows.top;
    drawWayDown(ctx, from + 2.5, rows.base.h > 0 ? rows.base.h - 2 : rows.room.y - 1, time, m.wayDown);
  }

  private cabin(ctx: Ctx, { cabin, wayDown, time, calm }: HouseMoment, { floors, lobby, base, room }: ReturnType<typeof rowsOf>): void {
    const { level, riders, glows } = cabin!;
    if (glows !== undefined && room.h > 45) return;
    /** Lower edge and height of the cabin at a whole level. */
    const at = (l: number) => {
      // Whoever is down there has the basement before them, and the lift in it
      const r = l < 0 ? (base.h > 0 ? base : room) : l === 0 ? { y: lobby.y + Math.max(0, lobby.h - floors[0]!.h), h: Math.min(lobby.h, floors[0]!.h) } : (floors[l - 1] ?? floors.at(-1)!);
      return { floor: r.y + r.h - r.h * 0.08, h: Math.max(2.4, r.h * 0.78) };
    };
    const [low, high] = [at(Math.floor(level)), at(Math.ceil(level))];
    const share = level - Math.floor(level);
    const floor = low.floor + (high.floor - low.floor) * share;
    const h = low.h + (high.h - low.h) * share;
    // Behind our own room it goes unseen
    if (floor <= room.y + room.h && floor - h >= room.y && room.h > 0) return;
    if (glows) {
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      softGlow(ctx, 50, floor - h / 2, 26, [255, 214, 140], 0.85 * glows);
      ctx.restore();
    }
    drawCabin(ctx, floor, h, riders, glows === undefined ? wayDown : 0, time, calm);
  }

  private cityMiddle = 0;
  private cityStreet = 0;
  private cityUnit = 1;
  /** So much more sky than there is room for: whoever comes up from the basement will see it. */
  private citySky = 0;
  private cityLook({ rest, night, moving, folding }: Pick<HouseMoment, 'rest' | 'night' | 'moving' | 'folding'>): string {
    // From the waiting room it only gets smaller: painted for where we are going it is large enough all the way
    if (moving && !folding && this.cityKey !== '') return this.cityKey;
    return `${this.canvas.width}x${this.canvas.height} ${rest.unit.toFixed(3)} ${rest.middle.toFixed(1)} ${rest.street.toFixed(1)} ${stepOf(night)}`;
  }

  private drawCity(ctx: Ctx, { rest, night, moving = false, plan, townUnit, folding }: HouseMoment): void {
    const { city, canvas, density } = this;
    const step = stepOf(night);
    const key = this.cityLook({ rest, night, moving, ...(folding ? { folding } : {}) });
    if (key !== this.cityKey) {
      this.cityKey = key;
      this.cityMiddle = rest.middle;
      this.cityStreet = rest.street;
      this.cityUnit = rest.unit;
      this.citySky = rest.open === DOWN ? Math.round(canvas.height * 0.75) : 0;
      const tall = canvas.height + this.citySky;
      if (city.width !== canvas.width || city.height !== tall) [city.width, city.height] = [canvas.width, tall];
      const own = city.getContext('2d', { alpha: false });
      if (own) {
        const s = rest.unit * density;
        own.setTransform(s, 0, 0, s, (rest.middle - 50 * rest.unit) * density, rest.street * density + this.citySky);
        drawFar(own, Math.max(rest.middle, this.width - rest.middle) / rest.unit + 2, rest.street / rest.unit + this.citySky / s + 2, step);
        drawTown(own, Math.max(rest.middle, this.width - rest.middle) / rest.unit + 2, step);
      }
    }
    // Only while the house slides: the ground follows from below, the sky from above
    const slid = moving ? Math.round((plan.street - this.cityStreet) * density) : 0;
    ctx.drawImage(city, 0, slid - this.citySky);
    // The same house with another floor open may be a little larger or smaller: the town goes with it
    const grown = moving && townUnit !== undefined ? townUnit / this.cityUnit : 1;
    if (Math.abs(grown - 1) > 0.001) {
      const [x, y] = [plan.middle * density, plan.street * density];
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(grown, grown);
      ctx.drawImage(city, -this.cityMiddle * density, -this.cityStreet * density - this.citySky);
      ctx.restore();
    }
    if (slid > this.citySky) ctx.drawImage(city, 0, 0, city.width, 1, 0, 0, city.width, slid - this.citySky);
    else if (slid < 0) {
      ctx.fillStyle = '#1a1a26';
      ctx.fillRect(0, canvas.height + slid, city.width, -slid);
    }
  }
}

/** The upper part of the waiting room, as far as its floor is still open: the lifts stay in sight the longest. */
function foldedRoom(ctx: CanvasRenderingContext2D, { y, h }: { readonly y: number; readonly h: number }, { room, shown }: { readonly room: CanvasImageSource; readonly shown: number }): void {
  if (shown <= 0) return;
  ctx.save();
  fade(ctx, shown);
  drawWallsAround(ctx, { y, h });
  ctx.beginPath();
  ctx.rect(0, y, 100, h);
  ctx.clip();
  ctx.drawImage(room, 0, y, 100, 100);
  ctx.restore();
}
