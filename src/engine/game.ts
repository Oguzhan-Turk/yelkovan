import type { NightConfig, NightPlan } from './night';
import type { NightScript } from './script';
import type { Action, Alarm, GameEvent, Incident, Outcome, Result, ScriptedCall, Status } from './types';

/** Anything closer than this counts as "now"; absorbs float error from summing frames. */
const EPSILON = 1e-9;

/**
 * The rules of one night: incidents, meter, score. Pure and deterministic: the only
 * inputs are the plan, the time passed to `tick` and the calls to `act`. Whether the
 * character is close enough to act is the world's business, not this class's.
 */
export class Game {
  readonly config: NightConfig;
  /** The whole night, fixed before the first second. */
  readonly script: NightScript;
  private readonly open: Incident[] = [];
  private readonly history: Result[] = [];
  private readonly scoreByHour: number[] = [];
  private readonly unlockedActions: Set<Action>;
  /** The last line of its own that each station has come up with. */
  private readonly lastLine = new Map<string, Alarm>();
  private nextId = 1;
  /** Index of the next regular script entry, and of the next scripted call. */
  private cursor = 0;
  private callCursor = 0;
  private chain: 'none' | 'ahead' | 'open' | 'solved' | 'failed';
  private chainLeft = 0;
  private forgivesLeft: number;
  private keepsLeft: number;

  private _status: Status = 'playing';
  private _elapsed = 0;
  private _hour = 0;
  private _meter: number;
  private _score = 0;
  private _bonus = 0;
  private _combo: number;

  constructor(readonly plan: NightPlan) {
    this.config = plan.config;
    this.script = plan.script;
    this.chain = plan.script.chain ? 'ahead' : 'none';
    this.forgivesLeft = plan.config.forgives;
    this.keepsLeft = plan.config.keepsCombo;
    this.unlockedActions = new Set(plan.config.hours[0]!.unlocks);
    this._meter = plan.startMeter;
    this._combo = plan.config.startCombo;
  }

  get status(): Status {
    return this._status;
  }
  /** Real seconds played. */
  get elapsed(): number {
    return this._elapsed;
  }
  get nightSeconds(): number {
    return this.config.hours.length * this.config.secondsPerHour;
  }
  /** Current in-game hour; stays on the last one when the night is over. */
  get hour(): number {
    return this._hour;
  }
  /** Minutes since 00:00 on the in-game clock. */
  get clockMinutes(): number {
    return Math.floor((this._elapsed / this.config.secondsPerHour) * 60 + EPSILON);
  }
  /** Thousandths of a percent: 99184 means %99.184. */
  get meter(): number {
    return this._meter;
  }
  /** Share of the meter left above the floor, 0..1; above full counts as full. */
  get meterRatio(): number {
    const { max, floor } = this.config.meter;
    return Math.min(1, Math.max(0, (this._meter - floor) / (max - floor)));
  }
  /** Tonight's points, the surprise bonus included. */
  get score(): number {
    return this._score + this._bonus;
  }
  /** Points for making it through a surprise night; 0 until then. */
  get bonus(): number {
    return this._bonus;
  }
  /** Multiplier the next correct answer will get. */
  get combo(): number {
    return this._combo;
  }
  /** Open incidents, oldest first. */
  get incidents(): readonly Incident[] {
    return this.open;
  }
  /** Every closed incident, in order. */
  get results(): readonly Result[] {
    return this.history;
  }
  /** How the chain failure went; 'none' if there was none or it never got decided. */
  get chainOutcome(): 'solved' | 'failed' | 'none' {
    return this.chain === 'solved' || this.chain === 'failed' ? this.chain : 'none';
  }
  /** Points at the end of each hour, without the bonus; hours not played repeat the last value. */
  get hourlyScores(): number[] {
    return this.config.hours.map((_, hour) => this.scoreByHour[hour] ?? this._score);
  }

  /** Whether alarms with this answer can appear yet. */
  isUnlocked(action: Action): boolean {
    return this.unlockedActions.has(action);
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

  /**
   * Applies an action to an incident. Does nothing if it is already closed or the action still
   * locked. `early`: whoever answers has not seen the fact yet, only heard the station; what is
   * and is not seen is not this class's business. Means nothing where a station says nothing.
   * `elsewhere`: somebody else pays for a mistake; what it would have cost is in the event.
   */
  act(incidentId: number, action: Action, early = false, elsewhere = false): GameEvent[] {
    if (this._status !== 'playing' || !this.isUnlocked(action)) return [];
    const incident = this.open.find((i) => i.id === incidentId);
    if (!incident) return [];
    const events: GameEvent[] = [];
    const outcome: Outcome =
      action === incident.answer ? 'correct' : incident.answer === 'ignore' ? 'needless' : 'wrong';
    this.resolve(incident, outcome, action, events, early, elsewhere);
    return events;
  }

  /** Seconds into the night at which a station is to ring next, if it is free by then; null when it will not. */
  nextAt(station: string): number | null {
    for (let i = this.cursor; i < this.script.entries.length; i++) if (this.script.entries[i]!.station === station) return this.script.entries[i]!.at;
    return null;
  }

  private isFree(station: string): boolean {
    return !this.open.some((i) => i.station === station);
  }

  private get chainDue(): boolean {
    return this.chain === 'ahead' && this._elapsed >= this.script.chain!.at - EPSILON;
  }

  private get chainFits(): boolean {
    return this.script.chain!.story.parts.every((p) => this.isFree(p.station));
  }

  private get dueCall(): ScriptedCall | null {
    const next = this.script.calls[this.callCursor];
    return next && this._elapsed >= next.at - EPSILON ? next.call : null;
  }

  private timeToNextEvent(): number {
    let next = (this._hour + 1) * this.config.secondsPerHour - this._elapsed;
    const entry = this.script.entries[this.cursor];
    if (entry) next = Math.min(next, entry.at - this._elapsed);
    const due = this.dueCall;
    const call = this.script.calls[this.callCursor];
    if (due) {
      if (this.isFree(due.station)) return 0;
    } else if (call) {
      next = Math.min(next, call.at - this._elapsed);
    }
    if (this.chainDue) {
      if (this.chainFits) return 0;
    } else if (this.chain === 'ahead') {
      next = Math.min(next, this.script.chain!.at - this._elapsed);
    }
    for (const incident of this.open) next = Math.min(next, incident.remaining);
    return Math.max(0, next);
  }

  /** Applies everything that is due right now: timeouts, hour change, spawns. */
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
        this._bonus = Math.round(this._score * this.config.score.surpriseBonus);
        this.end('won', events);
        return;
      }
      this._hour += 1;
      const { unlocks } = this.config.hours[this._hour]!;
      for (const action of unlocks) this.unlockedActions.add(action);
      events.push({ type: 'hour', hour: this._hour, unlocked: unlocks });
    }

    for (let call; (call = this.dueCall) && this.isFree(call.station); this.callCursor++) {
      this.spawn({ ...call, speech: null }, this.config.hours[this._hour]!.incidentDuration, events, { call });
    }

    // The chain opens as soon as its three stations are free. Until then regular
    // incidents stay away, so the wait is at most one incident's lifetime.
    if (this.chainDue && this.chainFits) this.openChain(events);

    for (let entry; (entry = this.script.entries[this.cursor]) && entry.at <= this._elapsed + EPSILON; this.cursor++) {
      // Station busy: the incident is skipped, never postponed, so a player who falls
      // behind does not change what comes later.
      if (this.chainDue || !this.isFree(entry.station)) continue;
      const { station, answer, spare } = entry;
      const { alarm, speech } = spare && this.lastLine.get(station) === entry.alarm ? spare : entry;
      this.lastLine.set(station, alarm);
      this.spawn({ station, answer, alarm, speech }, this.config.hours[this._hour]!.incidentDuration, events);
    }
  }

  private openChain(events: GameEvent[]): void {
    const { story } = this.script.chain!;
    this.chain = 'open';
    this.chainLeft = story.parts.length;
    events.push({ type: 'chain', phase: 'open', title: story.title, points: 0 });
    for (const part of story.parts) {
      this.spawn({ ...part, speech: null }, this.config.chain!.duration, events, { chain: true });
    }
  }

  private spawn(
    { station, answer, alarm, speech }: Pick<Incident, 'station' | 'answer' | 'alarm' | 'speech'>,
    duration: number,
    events: GameEvent[],
    { chain = false, call = null }: { chain?: boolean; call?: ScriptedCall | null } = {},
  ): void {
    const id = this.nextId++;
    const incident = { id, station, alarm, speech, answer, chain, call, hour: this._hour, duration, remaining: duration };
    this.open.push(incident);
    events.push({ type: 'spawn', incident });
  }

  private resolve(incident: Incident, outcome: Outcome, action: Action | null, events: GameEvent[], early = false, elsewhere = false): void {
    this.open.splice(this.open.indexOf(incident), 1);
    const good = outcome === 'correct';
    const { speech } = incident;
    const fooled = speech !== null && speech.bluff && action === speech.sounds;
    const blind = good && early && speech !== null;
    let points = 0;
    let cost = 0;
    let forgiven = false;
    let healed = 0;
    if (good) {
      const { base, maxCombo, speedBonus } = this.config.score;
      // EPSILON settles exact halves, which float noise would otherwise round either way.
      const bonus = Math.round((incident.remaining / incident.duration) * speedBonus + EPSILON);
      points = base * this._combo + bonus;
      const extra = (speech?.bluff ? this.config.bluff.bonus : 0) + (blind ? this.config.bluff.blindBonus : 0);
      if (extra > 0) points = Math.round(points * (1 + extra) + EPSILON);
      this._score += points;
      // A combo of one rung is none: nothing has to be held up there, so nothing comes of it.
      if (maxCombo > 1 && this._combo >= maxCombo) {
        healed = Math.max(0, Math.min(this.config.meter.heal, this.plan.startMeter - this._meter));
        this._meter += healed;
      }
      this._combo = Math.min(maxCombo, this._combo + 1);
    } else if (elsewhere) {
      cost = this.config.meter.cost[outcome];
    } else if (!incident.call?.free) {
      if (this.keepsLeft > 0) this.keepsLeft -= 1;
      else this._combo = 1;
      if (action !== null && this.forgivesLeft > 0) {
        this.forgivesLeft -= 1;
        forgiven = true;
      } else {
        cost = this.config.meter.cost[outcome];
        this._meter -= cost;
      }
    }
    this.history.push({ incident, outcome, action, points, fooled, blind, left: incident.remaining, at: this._elapsed });
    events.push({ type: 'resolve', incident, outcome, points, cost, healed, forgiven, fooled, blind });
    if (incident.chain) this.updateChain(good, events);
    if (this._meter < this.config.meter.floor) this.end('lost', events);
  }

  private updateChain(good: boolean, events: GameEvent[]): void {
    if (this.chain !== 'open') return;
    this.chainLeft -= 1;
    if (good && this.chainLeft > 0) return;
    this.chain = good ? 'solved' : 'failed';
    const points = good ? this.config.chain!.bonus : 0;
    this._score += points;
    events.push({ type: 'chain', phase: this.chain, title: this.script.chain!.story.title, points });
  }

  private end(status: 'won' | 'lost', events: GameEvent[]): void {
    this._status = status;
    events.push({ type: 'end', status, bonus: this._bonus });
  }
}
