import { CONFIG, type GameConfig } from './config';
import { Game } from './game';
import { COFFEE, START, STATIONS, clampToFloor, distance } from './office';
import type { Action, GameEvent, Incident, Point, Team } from './types';

/**
 * The world runs in fixed steps, so a shift plays out the same at any frame rate:
 * walking and energy feed into each other and would drift with a variable step.
 */
const STEP = 1 / 120;

export type WorldEvent = GameEvent | { readonly type: 'coffee' };

const STILL: Point = { x: 0, y: 0 };

/**
 * The office: the character, energy and coffee, and the rule that you have to stand
 * at a station to act on its incident. Pure and deterministic like `Game`.
 */
export class World {
  readonly game: Game;
  private time = 0;
  private steps = 0;

  private _position: Point = START;
  private previous: Point = START;
  private _facing: Point = { x: 0, y: 1 };
  private _moving = false;
  private _walked = 0;
  private _energy = 1;
  private _brewed = 0;
  private _coffees = 0;
  private direction: Point = STILL;
  private _target: Point | null = null;

  constructor(
    readonly seed: number,
    readonly role: Team,
    readonly config: GameConfig = CONFIG,
  ) {
    this.game = new Game(seed, STATIONS, config);
  }

  /** Where the character's feet are. */
  get position(): Point {
    return this._position;
  }
  /** Position blended between the last two steps, for smooth drawing. */
  get drawPosition(): Point {
    const t = this.game.status === 'playing' ? Math.min(1, Math.max(0, this.time / STEP - this.steps)) : 1;
    const { x, y } = this.previous;
    return { x: x + (this._position.x - x) * t, y: y + (this._position.y - y) * t };
  }
  /** Unit vector of the last walking direction. */
  get facing(): Point {
    return this._facing;
  }
  get moving(): boolean {
    return this._moving;
  }
  /** Total distance walked; drives the walk animation. */
  get walked(): number {
    return this._walked;
  }
  /** 0..1 */
  get energy(): number {
    return this._energy;
  }
  /** Progress of the coffee being made, 0..1. */
  get coffeeProgress(): number {
    return this._brewed / this.config.energy.coffeeSeconds;
  }
  /** Coffees had tonight. */
  get coffees(): number {
    return this._coffees;
  }
  /** Where the character is walking to on its own, if anywhere. */
  get target(): Point | null {
    return this._target;
  }
  get speed(): number {
    const { speed, tiredFactor } = this.config.walk;
    return speed * (tiredFactor + (1 - tiredFactor) * this._energy);
  }

  /** The open incident at the nearest station in reach. */
  get selected(): Incident | null {
    let best: Incident | null = null;
    let bestDistance = this.config.walk.reach;
    for (const incident of this.game.incidents) {
      const station = STATIONS.find((s) => s.id === incident.station)!;
      const d = distance(this._position, station.front);
      if (d <= bestDistance) {
        best = incident;
        bestDistance = d;
      }
    }
    return best;
  }

  /** Your own team's clues always stand out; in the learning hours everyone's do. */
  isClueVisible(incident: Incident): boolean {
    return incident.team === this.role || incident.hour < this.config.learningHours;
  }

  /** Walks along a direction until told otherwise. Any length; (0, 0) stops. */
  steer(direction: Point): void {
    const length = Math.hypot(direction.x, direction.y);
    if (length === 0) {
      this.direction = STILL;
      return;
    }
    this.direction = { x: direction.x / length, y: direction.y / length };
    this._target = null;
  }

  /** Walks in a straight line to the closest reachable point. Steering wins: ignored while it lasts. */
  walkTo(point: Point): void {
    if (this.direction !== STILL) return;
    this._target = clampToFloor(point);
  }

  walkToStation(id: string): void {
    const station = STATIONS.find((s) => s.id === id);
    if (station) this.walkTo(station.front);
  }

  walkToCoffee(): void {
    this.walkTo(COFFEE.front);
  }

  /** Acts on the selected incident. Out of reach returns null: nothing happens, nothing is paid. */
  act(action: Action): GameEvent[] | null {
    const incident = this.selected;
    return incident ? this.game.act(incident.id, action) : null;
  }

  advance(dtSeconds: number): WorldEvent[] {
    const events: WorldEvent[] = [];
    this.time += Math.max(0, dtSeconds);
    // The small bias keeps a sum of frames that should equal N steps from landing on N - 1.
    const due = Math.floor(this.time / STEP + 1e-6);
    while (this.steps < due && this.game.status === 'playing') {
      this.steps += 1;
      this.move();
      this.updateEnergy(events);
      events.push(...this.game.tick(STEP));
    }
    return events;
  }

  private move(): void {
    const from = this._position;
    const reach = this.speed * STEP;
    let to = from;
    let heading: Point | null = null;

    if (this.direction !== STILL) {
      heading = this.direction;
      to = clampToFloor({ x: from.x + heading.x * reach, y: from.y + heading.y * reach });
    } else if (this._target) {
      const left = distance(from, this._target);
      if (left <= reach) {
        to = this._target;
        this._target = null;
      } else {
        heading = { x: (this._target.x - from.x) / left, y: (this._target.y - from.y) / left };
        to = { x: from.x + heading.x * reach, y: from.y + heading.y * reach };
      }
    }

    const covered = distance(from, to);
    if (heading) this._facing = heading;
    this._moving = covered > 1e-9;
    this._walked += covered;
    this.previous = from;
    this._position = to;
  }

  private updateEnergy(events: WorldEvent[]): void {
    const { drainSeconds, coffeeSeconds, coffeeReach, refillBelow } = this.config.energy;
    this._energy = Math.max(0, this._energy - STEP / drainSeconds);
    const atMachine = !this._moving && distance(this._position, COFFEE.front) <= coffeeReach;
    if (!atMachine || (this._brewed === 0 && this._energy >= refillBelow)) {
      this._brewed = 0;
      return;
    }
    this._brewed += STEP;
    if (this._brewed >= coffeeSeconds - 1e-9) {
      this._brewed = 0;
      this._energy = 1;
      this._coffees += 1;
      events.push({ type: 'coffee' });
    }
  }
}
