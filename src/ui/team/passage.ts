import { mix, mixRgb } from '../scene/paint';
import type { Dress } from '../scene/wardrobe';
import type { HousePlan } from '../team-art/house-plan';
import { ease } from '../team-art/light-map';
import type { HouseMoment } from './house-picture';

/**
 * From the closed doors of the lifts to our floor, in one movement: the picture steps back into the street while the
 * waiting room folds up under the house, the lit cabin goes up its shaft, the windows light up where everybody gets
 * out, and our floor opens. Seconds since the night has begun; nothing of it with less motion.
 */
export const PASSAGE = { folds: 0.75, rides: [0.55, 1.2], lit: [1, 1.35], opens: 1.25, ends: 2.65 } as const;

/** The waiting room is the ground floor: from as large as it has been (`lobbyPlan`) to its row in the whole house. */
export function foldLobby(lobby: HousePlan, closed: HousePlan, t: number): HousePlan {
  return {
    unit: mix(lobby.unit, closed.unit, t), middle: mix(lobby.middle, closed.middle, t), street: mix(lobby.street, closed.street, t),
    roof: mix(lobby.roof, closed.roof, t), floors: closed.floors.map((h, i) => mix(lobby.floors[i + 1] ?? h, h, t)),
    lobby: mix(lobby.room, closed.lobby, t), base: mix(lobby.base, closed.base, t), open: null, room: 0,
  };
}

/** What is different in the picture of the house on the way. `floor`: ours, where we get out. `room`: the last picture of the waiting room. */
export function onTheWay(m: HouseMoment, age: number, { floor, riders, from, room }: {
  readonly floor: number;
  readonly riders: readonly { readonly id: string; readonly dress: Dress }[];
  readonly from: HousePlan;
  readonly room: CanvasImageSource;
}): HouseMoment {
  const folded = ease(age, 0, PASSAGE.folds);
  const lit = ease(age, ...PASSAGE.lit);
  const way = ease(age, ...PASSAGE.rides);
  const moving = age < PASSAGE.folds;
  const isUp = age >= PASSAGE.rides[1];
  const out = new Set(age < PASSAGE.opens + 0.1 ? riders.map(({ id }) => id) : []);
  return {
    ...m,
    // The street goes along
    ...(moving ? { moving: true, townUnit: mix(from.unit, m.rest.unit, folded) } : {}),
    outside: mixRgb([138, 140, 178], m.outside, folded),
    light: (level) => (level > 0 ? mixRgb([150, 150, 185], m.light(level), lit) : m.light(level)),
    // Nobody is up there before the lifts are, nor both in the cabin and beside it
    floors: m.floors.map((f) => ({ ...f, people: isUp ? f.people.filter(({ id }) => !out.has(id)) : [], panes: f.panes.map((p) => (lit === 1 ? p : { ...p, light: mix(0.14, p.light, lit), alarm: null })) })),
    ...(folded < 1 ? { folding: { room, shown: 1 - ease(folded, 0.7, 1) } } : {}),
    cabin: age >= PASSAGE.rides[0] && age < PASSAGE.opens + 0.1 ? { level: mix(0, floor + 1, way), riders, glows: ease(age, PASSAGE.rides[0], PASSAGE.rides[0] + 0.15) * (1 - ease(age, PASSAGE.rides[1], PASSAGE.opens + 0.1)) } : m.cabin,
  };
}
