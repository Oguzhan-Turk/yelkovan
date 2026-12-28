import { ALARMS, MISLEADING_DETAILS } from './alarms';
import { CONFIG, type GameConfig, type HourConfig } from './config';
import { createBag, createRng, pick, type Rng } from './rng';
import type { Station } from './office';
import {
  ACTIONS,
  TEAMS,
  type Action,
  type Alarm,
  type GameEvent,
  type Incident,
  type Outcome,
  type Status,
  type Team,
} from './types';

/** Anything closer than this counts as "now"; absorbs float error from summing frames. */
const EPSILON = 1e-9;

/**
 * The rules of one shift: incidents, budget, score. Pure and deterministic: the only
 * inputs are the seed, the time passed to `tick` and the calls to `act`. Whether the
 * character is close enough to act is the world's business, not this class's.
 */
export class Game {
  private readonly rng: Rng;
  private readonly draw: Record<Team, Record<Action, () => Alarm>>;
  private readonly open: Incident[] = [];
  private readonly missCounts: Record<Action, number> = { restart: 0, rollback: 0, scale: 0, ignore: 0 };
  private readonly teamMissCounts: Record<Team, number> = { backend: 0, frontend: 0, mobile: 0 };
  private nextId = 1;
  private spawnIn: number;

  private _status: Status = 'playing';
  private _elapsed = 0;
  private _hour = 0;
  private _uptime: number;
  private _score = 0;
  private _combo = 1;
  private _resolved = 0;

  constructor(
    seed: number,
    private readonly stations: readonly Pick<Station, 'id' | 'team'>[],
    readonly config: GameConfig = CONFIG,
  ) {
    this.rng = createRng(seed);
    const bags = (team: Team) => ({
      restart: createBag(this.rng, ALARMS[team].restart),
      rollback: createBag(this.rng, ALARMS[team].rollback),
      scale: createBag(this.rng, ALARMS[team].scale),
      ignore: createBag(this.rng, ALARMS[team].ignore),
    });
    this.draw = { backend: bags('backend'), frontend: bags('frontend'), mobile: bags('mobile') };
    this.spawnIn = config.firstSpawnDelay;
    this._uptime = config.uptime.start;
  }

  get status(): Status {
    return this._status;
  }
  /** Real seconds played. */
  get elapsed(): number {
    return this._elapsed;
  }
  get shiftSeconds(): number {
    return this.config.hours.length * this.config.secondsPerHour;
  }
  /** Current in-game hour; stays on the last one when the shift is over. */
  get hour(): number {
    return this._hour;
  }
  /** Minutes since 00:00 on the in-game clock. */
  get clockMinutes(): number {
    return Math.floor((this._elapsed / this.config.secondsPerHour) * 60 + EPSILON);
  }
  /** Thousandths of a percent: 99184 means %99.184. */
  get uptime(): number {
    return this._uptime;
  }
  /** Share of the error budget left, 0..1. */
  get budgetRatio(): number {
    const { start, sla } = this.config.uptime;
    return Math.max(0, (this._uptime - sla) / (start - sla));
  }
  get score(): number {
    return this._score;
  }
  /** Multiplier the next correct answer will get. */
  get combo(): number {
    return this._combo;
  }
  /** Correctly handled incidents. */
  get resolved(): number {
    return this._resolved;
  }
  /** Open incidents, oldest first. */
  get incidents(): readonly Incident[] {
    return this.open;
  }
  /** Mistakes and timeouts per category (the category is the correct action). */
  get misses(): Readonly<Record<Action, number>> {
    return this.missCounts;
  }
  get unlocked(): Action[] {
    const open = new Set(this.config.hours.slice(0, this._hour + 1).flatMap((h) => h.unlocks));
    return ACTIONS.filter((a) => open.has(a));
  }
  get teamMisses(): Readonly<Record<Team, number>> {
    return this.teamMissCounts;
  }
  /** Category with the most misses, or null after a flawless shift. */
  get worstCategory(): { action: Action; count: number } | null {
    const action = mostMissed(ACTIONS, this.missCounts);
    return action && { action, count: this.missCounts[action] };
  }
  /** Team with the most misses, or null after a flawless shift. */
  get worstTeam(): { team: Team; count: number } | null {
    const team = mostMissed(TEAMS, this.teamMissCounts);
    return team && { team, count: this.teamMissCounts[team] };
  }

  /**
   * Advances time. Jumps from event to event inside `dt`, so the run does not
   * depend on the frame rate.
   */
  tick(dtSeconds: number): GameEvent[] {
    const events: GameEvent[] = [];
    let left = dtSeconds;
    while (left > 0 && this._status === 'playing') {
      const step = Math.min(left, this.timeToNextEvent());
      left -= step;
      this._elapsed += step;
      this.spawnIn = Math.max(0, this.spawnIn - step);
      for (const i of this.open) i.remaining = Math.max(0, i.remaining - step);
      this.settle(events);
    }
    return events;
  }

  /** Applies an action to an incident. Returns no events if it is already closed. */
  act(incidentId: number, action: Action): GameEvent[] {
    if (this._status !== 'playing') return [];
    const incident = this.open.find((i) => i.id === incidentId);
    if (!incident) return [];
    const events: GameEvent[] = [];
    const outcome: Outcome =
      action === incident.answer ? 'correct' : incident.answer === 'ignore' ? 'needless' : 'wrong';
    this.resolve(incident, outcome, events);
    return events;
  }

  private get hourConfig(): HourConfig {
    return this.config.hours[this._hour]!;
  }

  private freeStations(): Pick<Station, 'id' | 'team'>[] {
    return this.stations.filter((s) => !this.open.some((i) => i.station === s.id));
  }

  private get hasRoom(): boolean {
    return this.open.length < this.stations.length;
  }

  private timeToNextEvent(): number {
    let next = (this._hour + 1) * this.config.secondsPerHour - this._elapsed;
    if (this.hasRoom) next = Math.min(next, this.spawnIn);
    for (const incident of this.open) next = Math.min(next, incident.remaining);
    return Math.max(0, next);
  }

  /** Applies everything that is due right now: timeouts, hour change, spawn. */
  private settle(events: GameEvent[]): void {
    for (const incident of this.open.filter((i) => i.remaining <= EPSILON)) {
      this.resolve(incident, 'timeout', events);
      if (this._status !== 'playing') return;
    }

    const boundary = (this._hour + 1) * this.config.secondsPerHour;
    if (this._elapsed >= boundary - EPSILON) {
      this._elapsed = boundary;
      if (this._hour + 1 >= this.config.hours.length) {
        this.end('won', events);
        return;
      }
      this._hour += 1;
      events.push({ type: 'hour', hour: this._hour, unlocked: this.hourConfig.unlocks });
    }

    // With every station taken the timer rests at zero, so a waiting spawn never piles up.
    if (this.spawnIn <= EPSILON && this.hasRoom) {
      const incident = this.createIncident();
      this.open.push(incident);
      this.spawnIn = this.hourConfig.spawnInterval;
      events.push({ type: 'spawn', incident });
    }
  }

  private createIncident(): Incident {
    const free = this.freeStations();
    // Pick the team first, so a team with one busy station is not picked less often.
    const team = pick(this.rng, TEAMS.filter((t) => free.some((s) => s.team === t)));
    const station = pick(this.rng, free.filter((s) => s.team === team)).id;
    const answer = pick(this.rng, this.unlocked);
    const alarm = this.draw[team][answer]();
    const { fromHour, chance } = this.config.misleading;
    let detail: string | null = null;
    if (this._hour >= fromHour && this.rng() < chance) {
      const hint = pick(this.rng, ACTIONS.filter((a) => a !== answer));
      detail = pick(this.rng, MISLEADING_DETAILS[hint]);
    }
    const duration = this.hourConfig.incidentDuration;
    const id = this.nextId++;
    return { id, team, station, alarm, detail, answer, hour: this._hour, duration, remaining: duration };
  }

  private resolve(incident: Incident, outcome: Outcome, events: GameEvent[]): void {
    this.open.splice(this.open.indexOf(incident), 1);
    if (outcome === 'correct') {
      const { base, maxCombo, speedBonus } = this.config.score;
      // EPSILON settles exact halves, which float noise would otherwise round either way.
      const bonus = Math.round((incident.remaining / incident.duration) * speedBonus + EPSILON);
      const points = base * this._combo + bonus;
      this._score += points;
      this._resolved += 1;
      this._combo = Math.min(maxCombo, this._combo + 1);
      events.push({ type: 'resolve', incident, outcome, points, cost: 0 });
      return;
    }
    const cost = this.config.uptime.cost[outcome];
    this._uptime -= cost;
    this._combo = 1;
    this.missCounts[incident.answer] += 1;
    this.teamMissCounts[incident.team] += 1;
    events.push({ type: 'resolve', incident, outcome, points: 0, cost });
    if (this._uptime < this.config.uptime.sla) this.end('lost', events);
  }

  private end(status: 'won' | 'lost', events: GameEvent[]): void {
    this._status = status;
    events.push({ type: 'end', status });
  }
}

function mostMissed<K extends string>(keys: readonly K[], counts: Readonly<Record<K, number>>): K | null {
  let worst: K | null = null;
  for (const key of keys) {
    if (counts[key] > (worst === null ? 0 : counts[worst])) worst = key;
  }
  return worst;
}
