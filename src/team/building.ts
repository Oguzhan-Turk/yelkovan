import type { Box, Point } from '../engine';

/** Where somebody is: a floor by its index from 0, or one of these. */
export type Place = number;
export const LOBBY: Place = -1;
export const BASEMENT: Place = -2;
/** Between floors, in the elevator. */
export const RIDING: Place = -3;

/** Rooms are 100×100 units, like everywhere in the game. Offices take their layout from the setting. */
export interface Hall {
  readonly floor: Box;
  readonly start: Point;
}

/** The elevator door of every office: in the middle of the back wall, between the two cabinets. */
export const OFFICE_ELEVATOR: Point = { x: 50, y: 33 };

/** The socket on the back wall of every office, with a lamp in it, and where to stand to get at it. */
export const SOCKET = { x: 77.4, y: 15.2, lamp: { x: 82.4, y: 28 }, front: { x: 77, y: 33 } } as const;

export const LOBBY_ROOM: Hall = {
  floor: { x: 8, y: 32, w: 84, h: 56 },
  start: { x: 50, y: 64 },
};

/** The lifts of the waiting room: how wide a door is, and how far from one to the next. They all fit under the lintel. */
export const doorSize = (count: number): { readonly w: number; readonly h: number; readonly step: number } => {
  const [w, step] = count > 3 ? [7.4, 10.4] : count > 2 ? [9.8, 13.7] : [10.4, 15.6];
  return { w, h: 13.6, step };
};
/** Middle of the sill of every one of them, for walking there and for taps. */
export const lobbyDoors = (count: number): readonly Point[] => Array.from({ length: count }, (_, i) => ({ x: 54.9 + (i - (count - 1) / 2) * doorSize(count).step, y: 27 }));

/** Where the crew of a door stands after a round, in rows: far enough out that the racks over the doors can be seen. */
const ROWS = [[-0.24, 43], [0.24, 43], [0, 48.5], [-0.5, 48.5], [-0.24, 54], [0.24, 54]] as const;
export function outside(door: number, doors: number, index: number): Point {
  const [aside, y] = ROWS[index % ROWS.length]!;
  return { x: lobbyDoors(doors)[door]!.x + aside * doorSize(doors).step, y };
}
/** Whoever is sent to a door gets the spot next to it that nobody stands on; `rank`: how many are sent there at once and choose before us. */
export function besideDoor(door: number, doors: number, rank: number, others: readonly Point[]): Point {
  const spots = ROWS.map((_, i) => outside(door, doors, i));
  const free = spots.filter((spot) => others.every((o) => Math.hypot(o.x - spot.x, (o.y - spot.y) * 1.4) > 4));
  return free[rank] ?? spots[rank % spots.length]!;
}

/**
 * The door to the town: co-workers come in by it and go home by it. Never by the lifts, whose doors
 * open for one thing only: when it is time to get in.
 */
export const LOBBY_DOOR: Point = { x: 8.8, y: 87 };

/** One switch per floor, and the elevator they all came with. */
export const BASEMENT_ROOM: Hall & { readonly switches: readonly Point[]; readonly elevator: Point } = {
  floor: { x: 8, y: 32, w: 84, h: 56 },
  start: { x: 50, y: 84 },
  switches: [{ x: 20, y: 36 }, { x: 40, y: 36 }, { x: 60, y: 36 }, { x: 80, y: 36 }],
  elevator: { x: 50, y: 84 },
};

/** The crew of a floor as the night begins: next to each other around the middle, the outer ones a step further in front, so that everybody sees who is with them. Between the boxes, never behind them. */
export function lineUp({ x, y }: Point, index: number, count: number): Point {
  const step = Math.min(8, 30 / Math.max(1, count - 1));
  const from = index - (count - 1) / 2;
  return { x: x + from * step, y: y - 5 + Math.abs(from) * 1.5 };
}

/** A spot around a point, so people who arrive together do not stand inside each other. */
export function spotAround({ x, y }: Point, index: number, spread = 7): Point {
  if (index === 0) return { x, y };
  // The golden angle fills a disc evenly for any number of people.
  const angle = index * 2.399963;
  const radius = spread * Math.sqrt(index / 3);
  return { x: x + Math.cos(angle) * radius, y: y + Math.sin(angle) * radius * 0.7 };
}
