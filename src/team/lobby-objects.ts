import type { Box, Point } from '../engine';

/**
 * What there is in the lobby and where. The picture draws it there, everybody's feet go around it, and
 * the room asks it who is standing at what.
 */

/** Something in the lobby, as people meet it. Everything about one of them is in its line of the table below. */
export interface LobbyObject {
  /** The floor it stands on, where nobody walks: furniture is seen from above, so it also takes the floor just above its picture. */
  readonly footprint?: Box;
  /** Where a finger means it. The first in the table that is hit is the one. */
  readonly tap?: Box;
  /** Where to walk for whoever taps there. Has to be free floor that can be reached. */
  readonly front?: (tap: Point) => Point;
  /** Standing still in there uses it (see `lobbyLife` in ui/team-art/lobby-life.ts, and lobby-fun.ts for what the room counts). */
  readonly zone?: Box;
}

const at = (x: number, y: number) => (): Point => ({ x, y });
/** Right below the wall, as near to the tap as there is floor. */
const alongWall = (from: number, to: number) => ({ x }: Point): Point => ({ x: Math.min(to, Math.max(from, x)), y: 33.4 });

export const LOBBY_OBJECTS = {
  // The lifts, and what hangs beside them. The floor before them is free: that is where everybody gathers
  /**
   * The lintel over the doors, as wide as it is with one door and with four: a key for every game, the display and the
   * button, over everybody's head (ui/team-art/lift-art.ts). `zone`: the runner, where people wait for it to leave.
   */
  lift: { tap: { x: 34.4, y: 5.8, w: 41, h: 6.2 }, front: at(52, 38), zone: { x: 34, y: 32, w: 39, h: 18.5 } },
  /**
   * The support line, on the wall between the last door and the photos, however many doors there are. Calls co-workers
   * (room.ts, `buzz`). One stands beside it, not before it: it has to be seen while it rings.
   */
  intercom: { tap: { x: 79, y: 9.6, w: 6, h: 17 }, front: at(76.8, 33.4), zone: { x: 74, y: 32, w: 5.4, h: 3.4 } },
  /** What is on tonight, in a frame that hangs from the lintel, under the key of the night. */
  poster: { tap: { x: 26.8, y: 12.2, w: 7.8, h: 13.4 }, front: at(30, 33.4) },

  // On the wall, from left to right. The floor below all of it is free, and deep enough for a whole team to stand before the season's wall.
  directory: { tap: { x: 1.8, y: 6.9, w: 12.4, h: 18 }, front: alongWall(9, 13), zone: { x: 8, y: 32, w: 7.6, h: 4.4 } },
  /** The season's wall. Whoever reads it stands below, and their name keeps clear of it. */
  board: { tap: { x: 14.4, y: 3.6, w: 12.3, h: 12.5 }, front: alongWall(17, 25), zone: { x: 16.5, y: 32, w: 9, h: 3.6 } },
  shelf: { tap: { x: 15, y: 16.1, w: 12, h: 9.8 }, front: alongWall(17, 25) },
  photos: { tap: { x: 85, y: 6.4, w: 8.2, h: 15.6 }, front: alongWall(83.6, 85) },
  window: { tap: { x: 93.4, y: 6.4, w: 6.6, h: 19 }, front: alongWall(83.6, 85) },
  windowPlant: { footprint: { x: 88, y: 27, w: 12, h: 13 }, tap: { x: 87, y: 27, w: 13, h: 12 }, front: at(86.9, 33.6), zone: { x: 85.8, y: 32, w: 2.2, h: 3.4 } },

  // On the reception, with air between them: the book at one end, the bell in the middle, the phone at the other end
  /** Open on a stand for whoever the building does not know, with a card behind it: the box takes all of that. */
  book: { tap: { x: 7, y: 40.8, w: 6.4, h: 13.2 }, front: at(14.6, 65.4) },
  /** With the cat beside it, and the card about the cat under that. */
  bell: { tap: { x: 13.4, y: 45.4, w: 11, h: 14 }, front: at(21.6, 65), zone: { x: 17.4, y: 63.9, w: 8.6, h: 3.8 } },
  /** The phone of the watch. The room counts who has it (lobby-fun.ts). */
  pager: { tap: { x: 25.6, y: 44.6, w: 6.6, h: 8 }, front: at(34.6, 57.6), zone: { x: 32.6, y: 52, w: 5, h: 9.4 } },
  reception: { footprint: { x: 0, y: 56.3, w: 32.5, h: 7.7 } },
  /** Where feet would seem to stand on it. The strip in between is for whoever plays receptionist. */
  receptionTop: { footprint: { x: 0, y: 46.5, w: 32.5, h: 6 } },

  sofa: { footprint: { x: 66, y: 35.5, w: 34, h: 14.5 }, tap: { x: 68, y: 38.6, w: 26, h: 11.4 }, front: ({ x }) => ({ x, y: 51.6 }), zone: { x: 69, y: 50, w: 24, h: 4.6 } },
  /** With a pizza on it, which is what a finger there means: the floor behind the table belongs to the sofa. */
  table: { footprint: { x: 72.5, y: 54.4, w: 27.5, h: 6.1 }, tap: { x: 75, y: 51.2, w: 7.6, h: 5.6 }, front: at(69.8, 57.6), zone: { x: 66, y: 54.9, w: 6.5, h: 5.2 } },
  secondSofa: { footprint: { x: 68.4, y: 65, w: 31.6, h: 8.2 }, tap: { x: 70, y: 63.6, w: 23, h: 9 }, front: ({ x }) => ({ x, y: 63 }), zone: { x: 69, y: 60.4, w: 24, h: 4.8 } },
  vending: { footprint: { x: 0, y: 63.5, w: 13.4, h: 19.5 }, tap: { x: 2, y: 64.6, w: 10, h: 18.2 }, front: at(10.5, 84.6), zone: { x: 7, y: 82.9, w: 10.5, h: 3.6 } },
  /** The door to the town, in the side wall, with the light on the pavement before it, and its mat. Whoever stands there buys nothing. */
  wayOut: { tap: { x: -9, y: 83, w: 29.5, h: 17 }, front: at(8.8, 87.6) },
  /** One stands at its side, shoulder to handle, or right behind it: nobody gets an umbrella from across the floor. */
  umbrellas: { footprint: { x: 23, y: 86, w: 6, h: 14 }, tap: { x: 22.4, y: 79, w: 8.4, h: 13 }, front: at(31.4, 87.4), zone: { x: 29.2, y: 84, w: 5.4, h: 4 } },
  umbrellasBehind: { zone: { x: 21.4, y: 82.6, w: 7.6, h: 3.3 } },
  /** With its back to the wall we look through, and the players before it. */
  bench: { footprint: { x: 39.2, y: 88.4, w: 18.4, h: 11.6 }, tap: { x: 39.2, y: 87.4, w: 18.4, h: 11 }, front: ({ x }) => ({ x: Math.min(56, Math.max(41, x)), y: 86.6 }), zone: { x: 39.6, y: 84.6, w: 17.6, h: 3.4 } },
  /** Two poufs with a game between them, before the bench. One gets on them from the outer side. */
  poufLeft: { footprint: { x: 38.6, y: 78.8, w: 5.6, h: 3.8 }, tap: { x: 38.2, y: 77, w: 6.4, h: 6.4 }, front: at(36.4, 81), zone: { x: 34.8, y: 78.6, w: 3.6, h: 4.2 } },
  tavla: { footprint: { x: 44.2, y: 78.8, w: 8.6, h: 3.8 } },
  poufRight: { footprint: { x: 52.8, y: 78.8, w: 5.6, h: 3.8 }, tap: { x: 52.4, y: 77, w: 6.4, h: 6.4 }, front: at(60.6, 81), zone: { x: 58.6, y: 78.6, w: 3.6, h: 4.2 } },
  /** Grows; the finger is asked again by its size. */
  plant: { footprint: { x: 62.9, y: 87.2, w: 7.8, h: 12.8 }, front: at(61, 87.4), zone: { x: 58.4, y: 84, w: 4.5, h: 4 } },
  /** An island: one can look into it from above, and from either end. Its zone is the long side. */
  tank: { footprint: { x: 75, y: 82.2, w: 13.8, h: 17.8 }, tap: { x: 75, y: 82.2, w: 13.8, h: 13 }, front: ({ x }) => ({ x: Math.min(87, Math.max(77, x)), y: 80.2 }), zone: { x: 74, y: 76, w: 16, h: 6.2 } },
  tankLeft: { zone: { x: 70.8, y: 82.2, w: 4.2, h: 5.8 } },
  tankRight: { zone: { x: 88.8, y: 82.2, w: 3.2, h: 5.8 } },
  /** The emblem in the floor: an ellipse, of which this is the box. */
  emblem: { zone: { x: 36.6, y: 56.4, w: 24.8, h: 17.2 } },
  /** What has dripped from the umbrellas. */
  puddle: { zone: { x: 22, y: 84.6, w: 13, h: 3.4 } },
} as const satisfies Readonly<Record<string, LobbyObject>>;

const ALL: readonly LobbyObject[] = Object.values(LOBBY_OBJECTS);

export const LOBBY_OBSTACLES: readonly Box[] = ALL.flatMap(({ footprint }) => footprint ?? []);

export const within = ({ x, y }: Point, b: Box): boolean => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;

/** Where to walk for whoever taps on something: in front of it, not to its nearest side. */
export function frontOf(tap: Point): Point {
  const object = ALL.find((o) => o.tap && within(tap, o.tap));
  return object?.front ? object.front(tap) : tap;
}

/** On the emblem, which is round. `size`: 1.2 takes in its rim. */
export function onEmblem({ x, y }: Point, size = 1): boolean {
  const { x: left, y: top, w, h } = LOBBY_OBJECTS.emblem.zone;
  return ((x - left) / w - 0.5) ** 2 + ((y - top) / h - 0.5) ** 2 <= 0.25 * size * size;
}
