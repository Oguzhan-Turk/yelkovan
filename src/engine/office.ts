import type { Point, Team } from './types';

/** The room is 100×100 units. All furniture hugs the walls, so the walkable floor is one rectangle. */
export const ROOM_SIZE = 100;

export interface Box {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export interface Station {
  readonly id: string;
  readonly team: Team;
  readonly name: string;
  readonly box: Box;
  /** Where the character stops; interaction range is measured from here. */
  readonly front: Point;
}

/** Where the character's feet can be. Convex, so walking in a straight line always works. */
export const FLOOR: Box = { x: 21, y: 31, w: 58, h: 54 };

export const START: Point = { x: 50, y: 56 };

export const STATIONS: readonly Station[] = [
  { id: 'backend-1', team: 'backend', name: 'Backend 1', box: { x: 27, y: 7, w: 15, h: 20 }, front: { x: 34.5, y: 32 } },
  { id: 'backend-2', team: 'backend', name: 'Backend 2', box: { x: 58, y: 7, w: 15, h: 20 }, front: { x: 65.5, y: 32 } },
  { id: 'frontend-1', team: 'frontend', name: 'Frontend 1', box: { x: 2, y: 35, w: 16, h: 17 }, front: { x: 22, y: 48 } },
  { id: 'frontend-2', team: 'frontend', name: 'Frontend 2', box: { x: 2, y: 63, w: 16, h: 17 }, front: { x: 22, y: 76 } },
  { id: 'mobile-1', team: 'mobile', name: 'Mobile 1', box: { x: 82, y: 35, w: 16, h: 17 }, front: { x: 78, y: 48 } },
  { id: 'mobile-2', team: 'mobile', name: 'Mobile 2', box: { x: 82, y: 63, w: 16, h: 17 }, front: { x: 78, y: 76 } },
];

export const COFFEE: { readonly box: Box; readonly front: Point } = {
  box: { x: 38, y: 86, w: 24, h: 13 },
  front: { x: 50, y: 84 },
};

export function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function clampToFloor({ x, y }: Point): Point {
  return {
    x: Math.min(FLOOR.x + FLOOR.w, Math.max(FLOOR.x, x)),
    y: Math.min(FLOOR.y + FLOOR.h, Math.max(FLOOR.y, y)),
  };
}
