import type { Rgb } from '../scene/paint';
import type { FloorLook } from '../team-art/house';
import type { HousePlan } from '../team-art/house-plan';
import type { HouseMoment } from './house-picture';

/** Early in the evening, and it stays that. */
const NIGHT = 0.12;
const OUTSIDE: Rgb = [138, 140, 178];
/** The offices wait in the dark: the room underneath is what one looks at. */
const OFFICES: Rgb = [150, 150, 185];
const ROOM: Rgb = [214, 212, 228];

/** An office before the night: one lamp somebody has left on, and dark windows. */
const waiting = (index: number): FloorLook => ({
  index, mood: 'well', percent: '', people: [],
  panes: [0, 1, 2, 3, 4, 5].map((i) => ({ light: (i * 7 + index * 3) % 5 === 0 ? 0.55 : 0.12, flickers: false, alarm: null, calls: false })),
});

/** The building around the waiting room, in its street (`lobbyPlan`). */
export function lobbyMoment(plan: HousePlan, name: string, time: number, calm: boolean): HouseMoment {
  return {
    plan, rest: plan, name, watching: [], night: NIGHT, time, calm, door: true,
    // The first of the rows is the room itself
    floors: plan.floors.map((_, i) => waiting(Math.max(0, i - 1))),
    base: { power: 0, alarm: 0, held: [], people: [] },
    power: () => 1, outside: OUTSIDE, light: (level) => (level === 1 ? ROOM : OFFICES),
    call: () => 0, beat: 0, glow: 0.7, wayDown: 0, cabin: null,
  };
}
