import { RIDING, type Place } from '../../team/building';
import { TEAM } from '../../team/config';
import { ease } from '../team-art/light-map';
import type { Here } from './model';

/**
 * A ride between two floors as the picture tells it, inside of the time the room takes for it (`TEAM.ride.ms`):
 * we walk in and the doors close; the front wall comes back up while the camera goes back; the cabin travels past
 * the others; the wall of the other floor comes down. Seconds since the doors were called. Pure.
 */
type Span = readonly [number, number];
type Plan = Readonly<Record<'in' | 'shut' | 'back' | 'travels' | 'opens', Span>>;
const USUAL: Plan = { in: [0, 0.4], shut: [0.38, 0.62], back: [0.55, 1.15], travels: [1, 2.2], opens: [2.15, 2.85] };
/** Something is still to be seen in the room we leave: what the lift does not take along, a stamp, a price. */
const LATER: Plan = { in: [0, 0.4], shut: [1.05, 1.25], back: [1.2, 1.6], travels: [1.5, 2.35], opens: [2.3, 2.88] };

export interface RideView {
  readonly from: Place;
  readonly to: Place;
  /** The room in the picture, as far as there is one. */
  readonly at: Place;
  /** 1: the room is open as always; 0: the whole house has its walls. */
  readonly open: number;
  /** 0..1 of the way, slow at both ends. */
  readonly way: number;
  /** How far we have walked in, and how far the doors have closed. */
  readonly inside: number;
  readonly shut: number;
  /** Seconds since it began. */
  readonly age: number;
}

/** Null while nobody rides. */
export function rideAt({ at, from, to, opens }: Here, now: number, later: boolean): RideView | null {
  if (at !== RIDING) return null;
  const age = Math.max(0, (now - (opens - TEAM.ride.ms)) / 1000);
  const goal = to ?? from;
  const plan = later ? LATER : USUAL;
  const way = ease(age, ...plan.travels);
  const there = way >= 0.5;
  return { from, to: goal, at: there ? goal : from, open: there ? ease(age, ...plan.opens) : 1 - ease(age, ...plan.back), way, inside: ease(age, ...plan.in), shut: ease(age, ...plan.shut), age };
}

/** For whoever wants no camera: the room stays, the number over the door counts, and one picture goes over into the other. */
export const CALM_AT = 1.4;
