import { CONFIG } from '../../engine';
import type { FloorBrief, PersonInfo } from '../../team/protocol';
import { clamp01, noise } from '../scene/paint';
import type { Dress } from '../scene/wardrobe';
import { floorColor, floorHealth, floorStatus, glance, plumageOf } from '../team-art';
import { BEHIND, PANES, type FloorLook, type Mood, type PaneLook, type Resident } from '../team-art/house';
import { hash } from '../team-art/people';
import { dressOf } from './dress';
import type { TeamModel } from './model';

/**
 * What the picture shows of the floors one is not on. The room sends a summary of each: its meter, how
 * many are there, whether it calls for help, and a few times a second roughly where everybody is and what
 * rings (`Live`). In the morning, when nobody is told, everybody is given a window and changes it now and then.
 */

/** One floor in short, as soon as the room sends it. Places are those of the room, 0..100 across. */
export interface Live {
  readonly people: readonly { readonly id: number; readonly x: number; readonly working: boolean }[];
  /** Stations that ring, and how urgent, 0..1. */
  readonly ringing: ReadonlyMap<string, number>;
}
/** Where it comes from. Before the first word about a floor there is nobody on it yet. */
export type LiveOf = (model: TeamModel, floor: number) => Live | null;
export const NOTHING_LIVE: LiveOf = () => null;
export const FROM_ROOM: LiveOf = (model, floor) => {
  if (!model.brief[floor]) return null;
  const { people, ringing } = model.floorSeen(floor);
  return { people, ringing: new Map(ringing.map((r) => [r.station, r.urgency])) };
};

/** Somebody stays at a window for this long, and takes this long to the next. */
const STAY_S = 11;
const WALK_S = 1.9;
/** In a mood like this so many of the six windows are still lit. */
const litWindows = (health: number): number => 1 + Math.round(clamp01(health / 0.55) * 4);

export const moodOf = (f: FloorBrief): Mood => {
  const status = floorStatus(f.meter, !f.alive);
  return status === 'fallen' ? 'fallen' : status === 'healthy' ? 'well' : 'trouble';
};
/** "99.4": enough to compare two floors by. */
/** Places come a few times a second and in steps; in between everybody walks. */
export class Strolls {
  private readonly all = new Map<string, { x: number; stride: number; gait: number; at: number; dir: number }>();

  /** `who`: anything that tells them apart, floor and all. */
  follow(who: string, x: number, now: number): Pick<Resident, 'x' | 'gait' | 'stride' | 'facing'> {
    const known = this.all.get(who);
    // Whoever has just come, or has not been looked at for a while, is where they are
    const state = known && now >= known.at && now - known.at < 1_500 ? known : { x, stride: 0, gait: 0, at: now, dir: x < 50 ? 1 : -1 };
    this.all.set(who, state);
    const seconds = (now - state.at) / 1000;
    const step = (x - state.x) * (1 - Math.exp(-seconds * 4.5));
    const going = Math.abs(x - state.x) > 0.8;
    if (going) state.dir = Math.sign(x - state.x);
    state.x += step;
    state.stride += Math.abs(step) * 1.1;
    state.gait += ((going ? 1 : 0) - state.gait) * (1 - Math.exp(-seconds * 9));
    state.at = now;
    return { x: state.x, gait: state.gait, stride: state.stride, facing: { x: state.dir * (going ? 1 : 0.7), y: 0.2 } };
  }
}

export const percentOf = (meter: number): string => (meter >= CONFIG.meter.max ? '100' : (Math.floor(meter / 100) / 10).toFixed(1));

/** The windows of a floor: all of them warm and steady, or fewer and fewer. */
export function panesOf(f: FloorBrief, floor: number, now: number, live: Live | null = null): readonly PaneLook[] {
  const mood = moodOf(f);
  const calls = f.alive && f.help > now;
  const lit = mood === 'well' ? PANES.length : mood === 'fallen' ? 0 : litWindows(floorHealth(f.meter));
  // Which ones go first is the same on every screen, and stays so
  const order = PANES.map((_, i) => i).sort((a, b) => noise(a, floor + 3) - noise(b, floor + 3));
  return PANES.map((_, i): PaneLook => {
    const place = order.indexOf(i);
    const on = place < lit;
    const alarm = live?.ringing.get(BEHIND[i]!.id) ?? null;
    return { light: mood === 'well' ? 1 : on ? 0.8 - place * 0.06 : mood === 'fallen' ? 0 : 0.1, flickers: mood === 'trouble' && on, alarm, calls: calls && (alarm !== null || (live === null || live.ringing.size === 0) && place < 3) };
  });
}

interface Neighbour {
  readonly id: string;
  readonly dress: Dress;
  readonly home: string | null;
}

/** Where somebody is who has not told us: at one window, then at another. */
export function strollOf(id: string, nth: number, time: number): Pick<Resident, 'x' | 'gait' | 'stride' | 'facing' | 'working'> {
  const seed = hash(id);
  const at = time / STAY_S + (seed % 100) / 100;
  const turn = Math.floor(at);
  const paneAt = (n: number): number => PANES[(Math.floor(noise(n, seed % 977) * PANES.length) + nth) % PANES.length]!.x + (nth % 2 ? 2.6 : 8.4);
  const [from, to] = [paneAt(turn - 1), paneAt(turn)];
  const share = clamp01(((at - turn) * STAY_S) / WALK_S);
  const eased = share * share * (3 - 2 * share);
  const x = from + (to - from) * eased;
  const walking = from !== to && share < 1;
  return walking
    ? { x, gait: Math.sin(share * Math.PI), stride: Math.abs(x - from) * 1.1, facing: { x: Math.sign(to - from), y: 0.2 }, working: false }
    : { x, gait: 0, stride: 0, facing: { x: nth % 2 ? 0.8 : -0.8, y: seed % 3 === 0 ? 1 : -0.2 }, working: seed % 3 !== 0 };
}

const neighbour = (p: PersonInfo, floor: number): Neighbour => ({ id: p.name, dress: dressOf(p), home: p.home !== null && p.home !== floor ? floorColor(p.home) : null });

/** Who is on a floor we are not on, as well as anybody can tell from the numbers. */
function presentOn(model: TeamModel, f: FloorBrief, floor: number): readonly Neighbour[] {
  const crew = model.crewOf(floor).filter((p) => p.here).slice(0, Math.max(0, f.heads - f.guests));
  const strangers = model.players.filter((p) => p.home !== floor && p.here && !model.figures.has(p.id)).slice(0, f.guests);
  return [...crew, ...strangers].map((p) => neighbour(p, floor));
}

/** Two stations stand one above the other in the room, and next to each other in the windows: whoever works is at one that rings. */
function windowOf(x: number, { ringing }: Live): number {
  const near = BEHIND.map((s, i) => ({ i, away: ringing.has(s.id) ? Math.abs(s.front.x - x) : Infinity })).sort((a, b) => a.away - b.away)[0]!;
  return near.away < 14 ? PANES[near.i]!.x + (x < 50 ? 8.2 : 2.8) : x;
}
/** The shaft of the lift is in front of the middle of every floor: whoever stands there is seen beside it. */
const inSight = (x: number): number => (x > 42 && x < 58 ? (x < 50 ? 40 : 60) : x);
const sillOf = (x: number): number => PANES.map((p) => p.x + p.w / 2).sort((a, b) => Math.abs(a - x) - Math.abs(b - x))[0]!;

export function lookOfFloor(model: TeamModel, floor: number, now: number, time: number, liveOf: LiveOf = NOTHING_LIVE, strolls = new Strolls()): FloorLook {
  const f = model.brief[floor]!;
  const live = liveOf(model, floor);
  const calls = f.alive && f.help > now;
  const people: Resident[] = live
    ? live.people.flatMap((spot) => {
        const p = model.people.get(spot.id);
        // A room is as wide as the building, so where they are is where they are seen
        return p && !p.watch ? [{ ...neighbour(p, floor), ...strolls.follow(`${floor} ${spot.id}`, spot.working ? windowOf(spot.x, live) : inSight(spot.x), now), working: spot.working, waving: false }] : [];
      })
    : presentOn(model, f, floor).map((p, i) => ({ ...p, ...strollOf(p.id, i, time), waving: calls && i === 0 }));
  // Whoever waves for help does it where the light is red
  const panes = panesOf(f, floor, now, live);
  const red = panes.findIndex((p) => p.calls);
  return {
    index: floor, owls: (live?.people ?? []).flatMap(({ id, x }) => (model.people.get(id)?.watch ? [{ x: sillOf(x), plumage: plumageOf(id), turn: glance(id * 7 + 3, time, false).turn }] : [])), mood: moodOf(f), percent: percentOf(f.meter), panes,
    // Whoever is drawn last stands in front: there we find ourselves
    people: [...people].sort((a, b) => Number(a.id === model.me?.name) - Number(b.id === model.me?.name)).map((p) => (p.waving && red >= 0 ? { ...p, x: PANES[red]!.x + 5.5, gait: 0, working: false, facing: { x: 0, y: 1 } } : p)),
  };
}
