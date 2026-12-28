import { ALARMS, MISLEADING_DETAILS } from './alarms';
import { CONFIG, type GameConfig, type HourConfig } from './config';
import { createBag, createRng, pick, type Rng } from './rng';
import {
  ACTIONS,
  type Action,
  type AlarmTemplate,
  type Card,
  type GameEvent,
  type Outcome,
  type Status,
} from './types';

/** Anything closer than this counts as "now"; absorbs float error from summing frames. */
const EPSILON = 1e-9;

/**
 * One shift. Pure and deterministic: the only inputs are the seed, the elapsed
 * time passed to `tick` and the calls to `act`.
 */
export class Game {
  private readonly rng: Rng;
  private readonly draw: Record<Action, () => AlarmTemplate>;
  private readonly openCards: Card[] = [];
  private readonly missCounts: Record<Action, number> = { restart: 0, rollback: 0, scale: 0, ignore: 0 };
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
    readonly config: GameConfig = CONFIG,
  ) {
    this.rng = createRng(seed);
    this.draw = {
      restart: createBag(this.rng, ALARMS.restart),
      rollback: createBag(this.rng, ALARMS.rollback),
      scale: createBag(this.rng, ALARMS.scale),
      ignore: createBag(this.rng, ALARMS.ignore),
    };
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
  /** Correctly handled alarms. */
  get resolved(): number {
    return this._resolved;
  }
  /** Open cards, oldest first. */
  get cards(): readonly Card[] {
    return this.openCards;
  }
  /** Mistakes and timeouts per category (the category is the correct action). */
  get misses(): Readonly<Record<Action, number>> {
    return this.missCounts;
  }
  get unlocked(): Action[] {
    const open = new Set(this.config.hours.slice(0, this._hour + 1).flatMap((h) => h.unlocks));
    return ACTIONS.filter((a) => open.has(a));
  }
  /** Category with the most misses, or null after a flawless shift. */
  get worstCategory(): { action: Action; count: number } | null {
    let worst: { action: Action; count: number } | null = null;
    for (const action of ACTIONS) {
      const count = this.missCounts[action];
      if (count > (worst?.count ?? 0)) worst = { action, count };
    }
    return worst;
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
      for (const card of this.openCards) card.remaining = Math.max(0, card.remaining - step);
      this.settle(events);
    }
    return events;
  }

  /** Routes a card to an action. Returns no events if the card is already gone. */
  act(cardId: number, action: Action): GameEvent[] {
    if (this._status !== 'playing') return [];
    const card = this.openCards.find((c) => c.id === cardId);
    if (!card) return [];
    const events: GameEvent[] = [];
    const outcome: Outcome =
      action === card.answer ? 'correct' : card.answer === 'ignore' ? 'needless' : 'wrong';
    this.resolve(card, outcome, events);
    return events;
  }

  private get hourConfig(): HourConfig {
    return this.config.hours[this._hour]!;
  }

  private get hasRoom(): boolean {
    return this.openCards.length < this.config.maxCards;
  }

  private timeToNextEvent(): number {
    let next = (this._hour + 1) * this.config.secondsPerHour - this._elapsed;
    if (this.hasRoom) next = Math.min(next, this.spawnIn);
    for (const card of this.openCards) next = Math.min(next, card.remaining);
    return Math.max(0, next);
  }

  /** Applies everything that is due right now: timeouts, hour change, spawn. */
  private settle(events: GameEvent[]): void {
    for (const card of this.openCards.filter((c) => c.remaining <= EPSILON)) {
      this.resolve(card, 'timeout', events);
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

    // With a full board the timer rests at zero, so a waiting spawn never piles up.
    if (this.spawnIn <= EPSILON && this.hasRoom) {
      const card = this.createCard();
      this.openCards.push(card);
      this.spawnIn = this.hourConfig.spawnInterval;
      events.push({ type: 'spawn', card });
    }
  }

  private createCard(): Card {
    const answer = pick(this.rng, this.unlocked);
    const { service, text } = this.draw[answer]();
    const { fromHour, chance } = this.config.misleading;
    let detail: string | null = null;
    if (this._hour >= fromHour && this.rng() < chance) {
      const hint = pick(this.rng, ACTIONS.filter((a) => a !== answer));
      detail = pick(this.rng, MISLEADING_DETAILS[hint]);
    }
    const duration = this.hourConfig.cardDuration;
    return { id: this.nextId++, service, text, detail, answer, duration, remaining: duration };
  }

  private resolve(card: Card, outcome: Outcome, events: GameEvent[]): void {
    this.openCards.splice(this.openCards.indexOf(card), 1);
    if (outcome === 'correct') {
      const { base, maxCombo, speedBonus } = this.config.score;
      const points = base * this._combo + Math.round((card.remaining / card.duration) * speedBonus);
      this._score += points;
      this._resolved += 1;
      this._combo = Math.min(maxCombo, this._combo + 1);
      events.push({ type: 'resolve', card, outcome, points, cost: 0 });
      return;
    }
    const cost = this.config.uptime.cost[outcome];
    this._uptime -= cost;
    this._combo = 1;
    this.missCounts[card.answer] += 1;
    events.push({ type: 'resolve', card, outcome, points: 0, cost });
    if (this._uptime < this.config.uptime.sla) this.end('lost', events);
  }

  private end(status: 'won' | 'lost', events: GameEvent[]): void {
    this._status = status;
    events.push({ type: 'end', status });
  }
}
