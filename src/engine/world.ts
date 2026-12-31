import { Game } from './game';
import type { NightConfig, NightPlan } from './night';
import { createRng, deriveSeed } from './rng';
import { clampToBox, distance, stationOf, type Setting } from './setting';
import type { Action, GameEvent, Incident, Point } from './types';

/**
 * The world runs in fixed steps, so a night plays out the same at any frame rate:
 * walking and energy feed into each other and would drift with a variable step.
 */
const STEP = 1 / 120;

export type WorldEvent = GameEvent | { readonly type: 'rest' }
  /** Came to rest while that does not work; once per visit. */
  | { readonly type: 'restDenied' };

const STILL: Point = { x: 0, y: 0 };

/** The cat's own dice: nothing else of a night may move with them. */
const CAT_SALT = 0x0ca7;

/**
 * The place at night: the character, energy and rest, and the rule that you have to stand
 * at a station to act on its incident. Pure and deterministic like `Game`.
 */
export class World {
  readonly game: Game;
  private time = 0;
  private steps = 0;

  readonly config: NightConfig;
  private _position: Point;
  private previous: Point;
  private _facing: Point = { x: 0, y: 1 };
  private _moving = false;
  private _walked = 0;
  private _energy = 1;
  private resting = 0;
  private _rests = 0;
  private turnedAway = false;
  private direction: Point = STILL;
  private _target: Point | null = null;
  /** The alarm in front of the watchkeeper, for how long it has been, and all whose facts have come to light. */
  private watched: number | null = null;
  private looked = 0;
  private readonly seen = new Set<number>();
  /** With the cat's pact: where it sits, and otherwise where it is heading and for how long already. */
  private catSeat: string | null = null;
  private catAim: string | null = null;
  private catWalked = 0;
  /** Asked for in every step. */
  private readonly fronts: ReadonlyMap<string, Point>;

  constructor(
    readonly setting: Setting,
    readonly plan: NightPlan,
  ) {
    this.config = plan.config;
    this.fronts = new Map(setting.room.stations.map(({ id, front }) => [id, front]));
    this.game = new Game(plan);
    this._position = setting.room.start;
    this.previous = setting.room.start;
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
  /** Progress of the current rest, 0..1. */
  get restProgress(): number {
    const { restSeconds } = this.config.energy;
    return restSeconds > 0 ? this.resting / restSeconds : 0;
  }
  /** Finished rests tonight. */
  get rests(): number {
    return this._rests;
  }
  /** Whether resting works at this hour. */
  get canRest(): boolean {
    return this.game.hour >= this.config.energy.brokenUntil;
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
      const d = distance(this._position, this.fronts.get(incident.station)!);
      if (d <= bestDistance) {
        best = incident;
        bestDistance = d;
      }
    }
    return best;
  }

  /**
   * With the cat's pact: the station the cat is heading for or sits at. It goes to a ringing alarm
   * whose words are a bluff, the nearest of them to the watchkeeper, and stays where it is while
   * there is none. null before it has ever had a reason to move.
   */
  get catTarget(): string | null {
    return this.catAim ?? this.catSeat;
  }

  /** The station the cat is showing: it sits there, and what rings there is bluffing. */
  get catMark(): string | null {
    return this.catSeat !== null && this.game.incidents.some((i) => i.station === this.catSeat && this.catSmells(i)) ? this.catSeat : null;
  }

  private catSmells({ id, speech }: Incident): boolean {
    return speech !== null && speech.bluff && createRng(deriveSeed(this.plan.seed, CAT_SALT, this.plan.night, id))() < this.config.catRight;
  }

  private prowl(): void {
    if (!this.config.guide) return;
    let aim: string | null = null;
    let nearest = Infinity;
    for (const incident of this.game.incidents) {
      if (!this.catSmells(incident)) continue;
      const d = distance(this._position, this.fronts.get(incident.station)!);
      if (d < nearest) {
        aim = incident.station;
        nearest = d;
      }
    }
    // Nothing to go to, or back to where it sits: it stays
    if (aim === null) aim = this.catAim;
    if (aim === null || aim === this.catSeat) {
      this.catAim = null;
      return;
    }
    if (aim !== this.catAim) this.catWalked = 0;
    this.catAim = aim;
    this.catSeat = null;
    this.catWalked += STEP;
    if (this.catWalked >= this.config.catSeconds - 1e-9) {
      this.catSeat = aim;
      this.catAim = null;
    }
  }

  /** Seconds in front of an alarm until there is a fact to see, as tired as the watchkeeper is now. */
  get lookSeconds(): number {
    const { below, factor } = this.config.energy.tiredLook;
    const tiredness = Math.max(0, 1 - this._energy / below);
    return this.config.bluff.lookSeconds * (1 + (factor - 1) * tiredness);
  }

  /** Seconds of looking that an alarm at this station asks for: none where the fact is there at once. */
  lookTime(station: string): number {
    return this.config.factAtOnce.includes(station) ? 0 : this.lookSeconds;
  }

  /**
   * How far the watchkeeper has got with looking at an alarm, 0..1; at 1 there is the fact to see
   * and not only what the station says. Counts from the moment the alarm is the one in front, in
   * the time of the night: a break adds nothing, a night that goes on without us does. What has
   * been seen once stays seen; turning away before that starts it over.
   */
  lookProgress({ id, station, speech }: Incident): number {
    if (speech === null || this.seen.has(id) || this.lookTime(station) === 0) return 1;
    return this.watched === id ? Math.min(1, this.looked / this.lookSeconds) : 0;
  }

  /** Whether the clue is highlighted: early on everywhere, later only at stations a perk covers. */
  isClueVisible({ hour, station }: Incident): boolean {
    const { hours, stations } = this.config.highlight;
    return hour < hours || stations.includes(station);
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
    this._target = clampToBox(point, this.setting.room.floor);
  }

  walkToStation(id: string): void {
    this.walkTo(stationOf(this.setting, id).front);
  }

  walkToRest(): void {
    this.walkTo(this.setting.room.rest.front);
  }

  /** Acts on the selected incident. Out of reach returns null: nothing happens, nothing is paid. */
  act(action: Action): GameEvent[] | null {
    const incident = this.selected;
    return incident ? this.game.act(incident.id, action, this.lookProgress(incident) < 1) : null;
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
      this.look();
      this.prowl();
    }
    return events;
  }

  private look(): void {
    const id = this.selected?.id ?? null;
    this.looked = id === this.watched ? this.looked + STEP : 0;
    this.watched = id;
    if (id !== null && this.looked >= this.lookSeconds - 1e-9) this.seen.add(id);
  }

  private move(): void {
    const from = this._position;
    const reach = this.speed * STEP;
    let to = from;
    let heading: Point | null = null;

    if (this.direction !== STILL) {
      heading = this.direction;
      to = clampToBox({ x: from.x + heading.x * reach, y: from.y + heading.y * reach }, this.setting.room.floor);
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
    const { drainSeconds, restSeconds, restReach, refillBelow } = this.config.energy;
    this._energy = Math.max(0, this._energy - STEP / drainSeconds);
    const there = !this._moving && distance(this._position, this.setting.room.rest.front) <= restReach;
    if (there && !this.canRest && !this.turnedAway) events.push({ type: 'restDenied' });
    this.turnedAway = there && !this.canRest;
    if (!there || !this.canRest || (this.resting === 0 && this._energy >= refillBelow)) {
      this.resting = 0;
      return;
    }
    this.resting += STEP;
    if (this.resting >= restSeconds - 1e-9) {
      this.resting = 0;
      this._energy = 1;
      this._rests += 1;
      events.push({ type: 'rest' });
    }
  }
}
