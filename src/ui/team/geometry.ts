import type { Box, Point } from '../../engine';
import { OFFICE } from '../../settings/office';
import { BASEMENT, BASEMENT_ROOM, LOBBY, LOBBY_ROOM, type Place } from '../../team/building';
import type { Area } from '../../team/route';
import { BASEMENT_LIFT, BASEMENT_OBSTACLES, basementMarks } from '../team-art/basement';
import { LOBBY_OBSTACLES } from '../../team/lobby-objects';

export { crosses, isInside, outside, routeTo } from '../../team/route';

/**
 * A room as the server knows it, and how to draw it. Walking always happens in the server's
 * units; only the picture of the basement is arranged differently.
 */
export interface Ground extends Area {
  toView(point: Point): Point;
  toRoom(point: Point): Point;
}

const same = (p: Point): Point => p;
const OFFICE_GROUND: Ground = { box: OFFICE.room.floor, obstacles: [], toView: same, toRoom: same };
const LOBBY_GROUND: Ground = { box: LOBBY_ROOM.floor, obstacles: LOBBY_OBSTACLES, toView: same, toRoom: same };

/**
 * In the picture the switches are centred for any number of floors, and the room is seen at a
 * flatter angle. The lift and all switches fall exactly on their marks.
 */
export function basementGround(floors: number): Ground {
  const known = basements.get(floors);
  if (known) return known;
  const { elevator, switches, floor } = BASEMENT_ROOM;
  const marks = basementMarks(floors);
  const [first, mark] = [switches[0]!, marks[0]!];
  const squash = (BASEMENT_LIFT.y - mark.y) / (elevator.y - first.y);
  /** How far the row of switches is moved to the side; nothing at the lift. */
  const shift = (y: number): number => ((mark.x - first.x) * (elevator.y - y)) / (elevator.y - first.y);
  const depthOf = (y: number): number => first.y + (y - mark.y) / squash;
  // Upright boxes in the picture lean in the room, so each is cut into slices.
  const obstacles = BASEMENT_OBSTACLES.flatMap(({ x, y, w, h }): Box[] => {
    const [top, bottom] = [depthOf(y), depthOf(y + h)];
    const count = shift(top) === shift(bottom) ? 1 : Math.ceil((bottom - top) / SLICE);
    const deep = (bottom - top) / count;
    return Array.from({ length: count }, (_, i) => {
      // They overlap a little: nobody slips in between two slices.
      const [from, to] = [top + i * deep, top + (i + 1) * deep + 0.05];
      const left = x - Math.max(shift(from), shift(to));
      return { x: left, y: from, w: x + w - Math.min(shift(from), shift(to)) - left, h: to - from };
    });
  });
  const ground: Ground = {
    box: floor,
    obstacles,
    toView: ({ x, y }) => ({ x: Math.min(95, x + shift(y)), y: mark.y + (y - first.y) * squash }),
    toRoom: ({ x, y }) => {
      const depth = depthOf(y);
      return { x: x - shift(depth), y: depth };
    },
  };
  basements.set(floors, ground);
  return ground;
}
const SLICE = 9;
const basements = new Map<number, Ground>();

export function groundOf(at: Place, floors: number): Ground {
  if (at === LOBBY) return LOBBY_GROUND;
  return at === BASEMENT ? basementGround(Math.max(1, floors)) : OFFICE_GROUND;
}
