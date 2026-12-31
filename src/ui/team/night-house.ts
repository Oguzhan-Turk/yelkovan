import { BASEMENT, LOBBY, RIDING, type Place } from '../../team/building';
import { mix, mixRgb, type Rgb } from '../scene/paint';
import { DOWN, PEOPLED, type HousePlan } from '../team-art/house-plan';
import { dressOf } from './dress';
import { sleepiness, staysLit } from './drowsy';
import { CabinTrip } from './fuse';
import type { HouseMoment } from './house-picture';
import type { TeamModel } from './model';
import { FROM_ROOM, NOTHING_LIVE, Strolls, lookOfFloor, type LiveOf } from './neighbours';
import type { RideView } from './ride';
import type { RoomScene } from './room-scene';
import { callFrom, callStrength } from './spotlight';

/** So long one looks into a floor that calls. */
const LOOK_MS = 4_000;

/** The sky outside for the share of the night that is over: dark for long, and then quickly not. */
export const skyAt = (progress: number): number => (progress < 0.72 ? progress * 0.3 : 0.216 + ((progress - 0.72) / 0.28) * 0.55);

/** The room in the picture: the one that is left while the lift is on its way, and our own floor until we are anywhere. */
export function pictured({ here, home }: TeamModel): Place {
  const at = here.at === RIDING ? here.from : here.at;
  return at === LOBBY ? (home ?? 0) : at;
}
/** The same as the plan of the building counts it. */
export const openAt = (at: Place): number => (at === BASEMENT ? DOWN : at);

const OUTSIDE: Rgb = [112, 118, 156];
const DARK_OUTSIDE: Rgb = [70, 80, 128];

/** Puts the building of a night together: what the room knows of it, and what the scene in the middle does to the light. */
export class NightHouse {
  private readonly trip = new CabinTrip();
  private readonly strolls = new Strolls();
  private downstairs = 0;

  constructor(
    private readonly model: TeamModel,
    private readonly scene: RoomScene,
    private readonly calm: boolean,
    private readonly live: LiveOf = FROM_ROOM,
  ) {}

  private into: { readonly level: number; readonly since: number } | null = null;
  private opened = 0;
  /**
   * The floor one looks into just now, and how far it has opened: the one that has begun to call for help, for a
   * few seconds, and the basement for as long as the fuse is out. Everything else stays a strip where height is short.
   */
  lookedInto(now: number, dt: number): { readonly level: number; readonly share: number } | null {
    const { model } = this;
    const at = pictured(model);
    const caller = at < 0 ? null : callFrom(model.brief, now, at);
    const level = at < 0 || model.stage?.t !== 'night' ? null : model.blackout ? DOWN : caller;
    // One closes before the next one opens
    if (level !== null && level !== this.into?.level && (this.into === null || this.opened === 0)) this.into = { level, since: now };
    if (!this.into) return null;
    const wants = level === this.into.level && (level === DOWN || now - this.into.since < LOOK_MS);
    this.opened = this.calm ? Number(wants) : Math.min(1, Math.max(0, this.opened + (wants ? dt / 0.4 : -dt / 0.6)));
    const { opened } = this;
    // Until the call is over the same floor does not open again
    if (opened === 0 && level === null) this.into = null;
    return opened === 0 || !this.into ? null : { level: this.into.level, share: opened * opened * (3 - 2 * opened) };
  }

  /** Something moves that must not stutter. */
  lively(now: number): boolean {
    const { model, scene, trip } = this;
    return !this.calm && ((this.opened > 0 && this.opened < 1) || scene.fuse.moving(now) || model.here.at === RIDING || trip.level(now) !== null || scene.dawn.hush(now) > 0);
  }

  moment(plan: HousePlan, rest: HousePlan, now: number, time: number, townUnit = rest.unit): HouseMoment {
    const { model, scene, calm } = this;
    const { fuse, spot } = scene;
    const { stage, brief, blackout } = model;
    const ride = scene.ride(now);
    const at = ride?.at ?? pictured(model);
    const riding = ride ? 1 - ride.open : 0;
    const dawn = stage?.t === 'morning';
    const hush = scene.dawn.hush(now);
    const night = stage?.t === 'night' ? Math.min(1, Math.max(0, (now - stage.starts) / (stage.ends - stage.starts))) : 0;
    const sky = dawn ? 0.93 : skyAt(night);
    const beat = calm ? 0.8 : 0.5 + 0.5 * Math.sin(time * 5);
    const power = (level: number): number => (level > 0 && brief[level - 1]?.alive === false ? 0 : fuse.power(level, now, calm));
    const callOf = (floor: number): number => (floor === at && plan.room > 0 ? 0 : callStrength(brief[floor]?.help ?? 0, now) * (0.45 + 0.55 * spot.call(floor)));
    const loudest = Math.max(0, ...brief.map((_, i) => spot.call(i)));
    /** What the place the light is on takes away from all others. */
    const aside = (1 - 0.1 * spot.stations - 0.2 * loudest) * (1 - 0.3 * riding);
    const lamp = fuse.lamp(now);
    const sleepy = sleepiness(model.asleepAt, now);
    const awake = 1 - 0.45 * sleepy;
    return {
      plan, rest, moving: ride !== null, townUnit, name: model.building ?? '', watching: [], night: sky, time, calm,
      floors: brief.map((_, i) => {
        const seen = lookOfFloor(model, i, now, time, dawn ? NOTHING_LIVE : this.live, this.strolls);
        const look = sleepy === 0 ? seen : { ...seen, panes: seen.panes.map((p, k) => (staysLit(i, k, seen.panes.length, brief.length, sleepy) ? p : { ...p, light: Math.min(p.light, 0.06), flickers: false })) };
        // They stay behind their windows until that wall has come down, and are seen in the room from then on
        return plan.open === i && plan.room > 0 && plan.floors[i]! < PEOPLED ? { ...look, people: [] } : look;
      }),
      base: { power: Math.max(0, power(-1)) * 0.5, alarm: fuse.beat(now, calm), held: brief.map((_, i) => (blackout ? blackout.held[i] === true : true)), people: this.atTheSwitches(now) },
      power, beat, glow: 0.8 * aside * (1 - hush),
      outside: dawn ? scaled([206, 188, 196], 1 - 0.45 * hush) : scaled(mixRgb(DARK_OUTSIDE, OUTSIDE, power(0)), aside),
      light: (level) => dawn ? scaled(dawnOn(level < 1 || brief[level - 1]?.alive === true), 1 - 0.68 * hush) : scaled(this.lightOn(level, at, power(level), aside, spot.call(level - 1), night, lamp), awake),
      call: callOf,
      wayDown: at === BASEMENT ? 0 : lamp,
      cabin: this.cabin(now, at, ride),
    };
  }

  private lightOn(level: number, at: Place, power: number, aside: number, called: number, night: number, lamp: number): Rgb {
    const day = Math.max(0, (night - 0.8) / 0.2) * 24;
    if (level === -1) return mixRgb([110, 92, 104], [118, 114, 132], lamp > 0 ? 0 : power);
    const own = level === openAt(at) + 1;
    const lit: Rgb = own ? [204 + day, 202 + day, 218] : [152 + day, 148 + day, 164];
    const seen = mixRgb(scaled(lit, aside), [214, 186, 190], called);
    // What the cat has done to our lamp must not make everybody else shine
    return mixRgb([54, 64, 110], own ? seen : scaled(seen, 1 - 0.3 * this.scene.dimness), power);
  }

  /** Who has gone down into the dark, and whose switch they keep up. */
  private atTheSwitches(now: number): HouseMoment['base']['people'] {
    const { model } = this;
    if (model.here.at === BASEMENT) return [];
    return model.basementSeen.flatMap(({ id, x, holds }) => {
      const p = model.people.get(id);
      if (!p || p.watch) return [];
      const { x: at, gait, stride } = this.strolls.follow(`down ${id}`, x, now);
      return [{ id: p.name, dress: dressOf(p), x: at, gait, stride, holds }];
    });
  }

  private cabin(now: number, at: Place, ride: RideView | null): HouseMoment['cabin'] {
    const { model, trip } = this;
    if (ride) {
      const levelOf = (place: Place): number => (place === BASEMENT ? -1 : place + 1);
      return { level: mix(levelOf(ride.from), levelOf(ride.to), ride.way), riders: model.me ? [{ id: model.me.name, dress: dressOf(model.me) }] : [], glows: 1 - ride.open };
    }
    // Somebody has gone down to the switches: they are missing upstairs
    const missing = model.basementSeen.filter(({ id }) => model.people.get(id)?.watch === false).length;
    if (missing > this.downstairs && at !== BASEMENT) trip.send(at + 1, -1, now);
    this.downstairs = missing;
    const level = trip.level(now);
    if (level !== null) return { level, riders: [{ id: 'rider', dress: { hoodie: '#7f8db0' } }] };
    return model.blackout && missing > 0 ? { level: -1, riders: [] } : null;
  }
}

const scaled = ([r, g, b]: Rgb, k: number): Rgb => [r * k, g * k, b * k];

/** The sun is on the building, and passes by the floors that have not made it. */
const dawnOn = (alive: boolean): Rgb => (alive ? [222, 208, 190] : [92, 90, 132]);
