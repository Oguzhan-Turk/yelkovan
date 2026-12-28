import { CONFIG, type GameConfig, type HourConfig } from './config';
import type { Station } from './office';
import { createScript, type NightScript, type ScriptEntry } from './script';
import {
  ACTIONS,
  TEAMS,
  type Action,
  type GameEvent,
  type Incident,
  type Outcome,
  type Result,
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
  /** The whole night, fixed before the first second. */
  readonly script: NightScript;
  private readonly open: Incident[] = [];
  private readonly missCounts: Record<Action, number> = { restart: 0, rollback: 0, scale: 0, ignore: 0 };
  private readonly teamMissCounts: Record<Team, number> = { backend: 0, frontend: 0, mobile: 0 };
  private readonly history: Result[] = [];
  private readonly scoreByHour: number[] = [];
  private nextId = 1;
  /** Index of the next regular script entry. */
  private cursor = 0;
  private chain: 'ahead' | 'open' | 'solved' | 'failed' = 'ahead';
  private chainLeft = 0;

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
    this.script = createScript(seed, stations, config);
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
  /** Every closed incident, in order. */
  get results(): readonly Result[] {
    return this.history;
  }
  /** Whether the chain failure was solved, lost, or never got decided. */
  get chainOutcome(): 'solved' | 'failed' | 'none' {
    return this.chain === 'solved' || this.chain === 'failed' ? this.chain : 'none';
  }
  /** Score at the end of each hour; hours that were not played repeat the final score. */
  get hourlyScores(): number[] {
    return this.config.hours.map((_, hour) => this.scoreByHour[hour] ?? this._score);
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
    this.resolve(incident, outcome, action, events);
    return events;
  }

  private get hourConfig(): HourConfig {
    return this.config.hours[this._hour]!;
  }

  /** The wanted station, else the team's other one, else none. */
  private freeStation(team: Team, wanted?: string): string | null {
    const free = this.stations.filter((s) => s.team === team && !this.open.some((i) => i.station === s.id));
    return (free.find((s) => s.id === wanted) ?? free[0])?.id ?? null;
  }

  private get chainDue(): boolean {
    return this.chain === 'ahead' && this._elapsed >= this.script.chain.at - EPSILON;
  }

  private get chainFits(): boolean {
    return TEAMS.every((team) => this.freeStation(team) !== null);
  }

  private timeToNextEvent(): number {
    let next = (this._hour + 1) * this.config.secondsPerHour - this._elapsed;
    const entry = this.script.entries[this.cursor];
    if (entry) next = Math.min(next, entry.at - this._elapsed);
    if (this.chainDue) {
      if (this.chainFits) return 0;
    } else if (this.chain === 'ahead') {
      next = Math.min(next, this.script.chain.at - this._elapsed);
    }
    for (const incident of this.open) next = Math.min(next, incident.remaining);
    return Math.max(0, next);
  }

  /** Applies everything that is due right now: timeouts, hour change, spawn. */
  private settle(events: GameEvent[]): void {
    for (const incident of this.open.filter((i) => i.remaining <= EPSILON)) {
      this.resolve(incident, 'timeout', null, events);
      if (this._status !== 'playing') return;
    }

    const boundary = (this._hour + 1) * this.config.secondsPerHour;
    if (this._elapsed >= boundary - EPSILON) {
      this._elapsed = boundary;
      this.scoreByHour.push(this._score);
      if (this._hour + 1 >= this.config.hours.length) {
        this.end('won', events);
        return;
      }
      this._hour += 1;
      events.push({ type: 'hour', hour: this._hour, unlocked: this.hourConfig.unlocks });
    }

    // The chain opens as soon as every team has a free station. Until then regular
    // incidents stay away, so the wait is at most one incident's lifetime.
    if (this.chainDue && this.chainFits) this.openChain(events);

    for (let entry; (entry = this.script.entries[this.cursor]) && entry.at <= this._elapsed + EPSILON; this.cursor++) {
      // No free station in the team: the incident is skipped, never postponed, so a
      // player who falls behind does not change what comes later.
      const station = this.chainDue ? null : this.freeStation(entry.team, entry.station);
      if (station) this.spawn(entry, station, this.hourConfig.incidentDuration, false, events);
    }
  }

  private openChain(events: GameEvent[]): void {
    const { story } = this.script.chain;
    this.chain = 'open';
    this.chainLeft = story.parts.length;
    events.push({ type: 'chain', phase: 'open', title: story.title, points: 0 });
    for (const part of story.parts) {
      const station = this.freeStation(part.team)!;
      this.spawn({ ...part, detail: null }, station, this.config.chain.duration, true, events);
    }
  }

  private spawn(
    { team, answer, alarm, detail }: Pick<ScriptEntry, 'team' | 'answer' | 'alarm' | 'detail'>,
    station: string,
    duration: number,
    chain: boolean,
    events: GameEvent[],
  ): void {
    const id = this.nextId++;
    const incident = { id, team, station, alarm, detail, answer, chain, hour: this._hour, duration, remaining: duration };
    this.open.push(incident);
    events.push({ type: 'spawn', incident });
  }

  private resolve(incident: Incident, outcome: Outcome, action: Action | null, events: GameEvent[]): void {
    this.open.splice(this.open.indexOf(incident), 1);
    const good = outcome === 'correct';
    let points = 0;
    let cost = 0;
    if (good) {
      const { base, maxCombo, speedBonus } = this.config.score;
      // EPSILON settles exact halves, which float noise would otherwise round either way.
      const bonus = Math.round((incident.remaining / incident.duration) * speedBonus + EPSILON);
      points = base * this._combo + bonus;
      this._score += points;
      this._resolved += 1;
      this._combo = Math.min(maxCombo, this._combo + 1);
    } else {
      cost = this.config.uptime.cost[outcome];
      this._uptime -= cost;
      this._combo = 1;
      this.missCounts[incident.answer] += 1;
      this.teamMissCounts[incident.team] += 1;
    }
    this.history.push({ incident, outcome, action, points, left: incident.remaining, at: this._elapsed });
    events.push({ type: 'resolve', incident, outcome, points, cost });
    if (incident.chain) this.updateChain(good, events);
    if (this._uptime < this.config.uptime.sla) this.end('lost', events);
  }

  private updateChain(good: boolean, events: GameEvent[]): void {
    if (this.chain !== 'open') return;
    this.chainLeft -= 1;
    if (good && this.chainLeft > 0) return;
    this.chain = good ? 'solved' : 'failed';
    const points = good ? this.config.chain.bonus : 0;
    this._score += points;
    events.push({ type: 'chain', phase: this.chain, title: this.script.chain.story.title, points });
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
