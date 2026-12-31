import { distance, type Point } from '../engine';
import { LOBBY_ROOM } from './building';
import { TEAM } from './config';
import { LOBBY_OBSTACLES } from './lobby-objects';
import type { Robot } from './protocol';
import { outside, routeTo } from './route';

/**
 * The vacuum cleaner of the waiting room. It does its rounds by the clock of the room, so it is at the same
 * place on every screen without anybody being told. Whoever sits on it drives it: then it is where they are.
 * Left somewhere, it finds its own way back to its rounds. Pure: where it is follows from what the room says and the time.
 */

const GROUND = { box: LOBBY_ROOM.floor, obstacles: LOBBY_OBSTACLES };

/** Between the players and the bench, and round the plant. */
export function roundsAt(now: number): Point {
  const angle = ((now / TEAM.lobby.robot.lapMs) % 1) * Math.PI * 2;
  return { x: 49 + Math.cos(angle) * 14, y: 86.4 + Math.sin(angle) * 1.6 };
}

interface WayBack {
  readonly path: readonly Point[];
  /** When it sets out, and when it is back on its rounds. */
  readonly leaves: number;
  readonly joins: number;
}
const ways = new WeakMap<Robot, WayBack>();

/** It cuts in where it would be by then if nobody had ever taken it away. */
function wayBack(robot: Robot): WayBack {
  const known = ways.get(robot);
  if (known) return known;
  const { restMs, homeSpeed } = TEAM.lobby.robot;
  const leaves = robot.since + restMs;
  const from = outside(robot.from, GROUND.obstacles, GROUND.box);
  let path: readonly Point[] = [from];
  let joins = leaves;
  // It goes faster than on its rounds, so every try comes several times closer than the one before
  for (let i = 0; i < 10; i++) {
    path = [from, ...routeTo(from, roundsAt(joins), GROUND)];
    joins = leaves + (path.slice(1).reduce((sum, p, n) => sum + distance(path[n]!, p), 0) / homeSpeed) * 1000;
  }
  const way = { path, leaves, joins };
  ways.set(robot, way);
  return way;
}

/** Where it is while nobody sits on it; under somebody it is where they are. */
export function robotAt(robot: Robot | null, now: number): Point {
  if (!robot) return roundsAt(now);
  if (robot.by !== null) return robot.from;
  const { path, leaves, joins } = wayBack(robot);
  if (now >= joins) return roundsAt(now);
  let left = Math.max(0, ((now - leaves) / 1000) * TEAM.lobby.robot.homeSpeed);
  for (let i = 1; i < path.length; i++) {
    const [a, b] = [path[i - 1]!, path[i]!];
    const length = distance(a, b);
    if (left < length) return { x: a.x + ((b.x - a.x) * left) / length, y: a.y + ((b.y - a.y) * left) / length };
    left -= length;
  }
  return path.at(-1)!;
}
