import { CONFIG, distance, Game, stationOf, type GameEvent, type Incident, type NightConfig, type NightPlan, type Point, type Setting } from '../engine';
import type { Action } from '../engine';
import { inPrankReach, prankSpot, verdictWorth, type CatNight, type PrankKind, type VerdictKind } from './cat';
import { TEAM } from './config';
import { Goods } from './goods';
import { needAt } from './jobs';
import type { Person } from './person';
import type { AlarmInfo, NightRules, RoomEvent, Verdict } from './protocol';
import type { Supply, Tool } from './things';

const STEP = TEAM.stepMs / 1000;

/**
 * One floor of the building: a `Game` that several people play together. Who is where is
 * up to the room; it hands in the people who are on the floor right now.
 */
export class Floor {
  meter: number = CONFIG.meter.max;
  score = 0;
  alive = true;
  /** Nights seen through to the morning, and nights nobody was there for. */
  nights = 0;
  slept = 0;
  /** What lies about on it, its tools among them. */
  readonly goods: Goods;
  helpUntil = 0;
  game: Game | null = null;
  /** Meter lost in the latest night, as if it had been played to its end; null when it was not played. */
  loss: number | null = null;
  /** Tonight's hidden cat, or the open question whether there is one; null where nobody asks. Stays until the morning has settled it. */
  cats: CatNight | null = null;
  private nightStart = 0;
  /** Costs the engine knows nothing about, like the fuse. */
  private debt = 0;
  /** Who holds which part of the open chain, by incident. */
  private readonly holds = new Map<number, number>();
  /** People at the coffee machine, first come first served. */
  private queue: number[] = [];
  private brewedMs = 0;
  /** Stations with fur on them whose next alarm is still to come. */
  private readonly furry = new Set<string>();
  /** When the last alarm of a station was over, on the room's clock. */
  private readonly quietSince = new Map<string, number>();
  /** Who closed which alarm tonight, so that a double press is not told it came too late. */
  private readonly closedBy = new Map<number, number>();

  /** What open alarms cannot be fixed without; nothing for those that are not in here. */
  private readonly needs = new Map<number, Supply>();
  /** Right answers in a row. */
  private streak = 0;
  /** Points the streak has brought tonight, on top of the engine's. */
  private extra = 0;
  /** People this night was made for, and how many of them were guests' mistakes that their own floors have to pay. */
  private people = 1;
  readonly bills: { readonly who: Person; readonly cost: number }[] = [];
  /** Right answers of guests, for the neighbourly share of their own floors. */
  readonly thanks: { readonly who: Person; readonly points: number }[] = [];
  /** Stations an owl has turned its head to already, and for which moment. */
  private readonly foretold = new Map<string, number>();

  constructor(
    readonly index: number,
    private readonly setting: Setting,
  ) {
    this.goods = new Goods(index, setting);
    // Whoever has lost their own floor is at home here
    this.goods.isOwn = (p) => p.home === index || this.isAdopted(p);
  }

  get config(): NightConfig | null {
    return this.game?.config ?? null;
  }

  begin(plan: NightPlan, now: number, people: number): void {
    this.people = people;
    this.needs.clear();
    this.fitted.clear();
    this.propped.clear();
    this.won.clear();
    this.foretold.clear();
    this.streak = this.extra = 0;
    this.goods.begin();
    this.game = new Game(plan);
    this.nightStart = now;
    this.debt = 0;
    this.closedBy.clear();
    this.holds.clear();
    this.queue = [];
    this.brewedMs = 0;
    this.furry.clear();
    this.quietSince.clear();
    this.cats = null;
  }

  /** The meter as it stands, during a night or between two. */
  get currentMeter(): number {
    return this.game ? this.game.meter - this.debt : this.meter;
  }
  get currentScore(): number {
    return this.score + (this.game?.score ?? 0) + this.extra;
  }

  get playing(): boolean {
    return this.alive && this.game?.status === 'playing';
  }

  /** When the open chain runs out; 0 without one. */
  get chainEnds(): number {
    const parts = this.openChain();
    return parts.length === 0 ? 0 : this.endOf(parts[0]!);
  }

  /** Lamps of the streak that are lit. */
  get lamps(): number {
    return this.game ? Math.min(TEAM.streak.lamps, Math.floor(this.streak / TEAM.streak.every)) : 0;
  }
  /** A mistake or two from the end. */
  get inDanger(): boolean {
    return this.playing && this.currentMeter < TEAM.guest.safeAbove;
  }
  /** Stations that ring, and how many quarters of their time are gone. */
  get rings(): (readonly [station: number, quarters: number])[] {
    if (!this.playing) return [];
    return this.game!.incidents.map((i) => [this.setting.room.stations.findIndex((s) => s.id === i.station), Math.max(0, Math.min(4, Math.round(4 * (1 - i.remaining / i.duration))))] as const);
  }

  brewer(): number | null {
    return this.queue[0] ?? null;
  }
  isWaiting(id: number): boolean {
    return this.queue.indexOf(id) > 0;
  }
  isHolding(id: number): boolean {
    return [...this.holds.values()].includes(id);
  }

  /** One step of the night, up to `now` on the room's clock. `members`: people of this floor who can be counted on, wherever they are. */
  step(present: readonly Person[], members: number, now: number, events: RoomEvent[], owls: readonly Person[] = []): void {
    if (!this.playing) return;
    this.now = now;
    this.foretell(owls, now, events);
    this.goods.step({ now, present: present.filter((p) => p.here) }, events);
    this.fit(present, events);
    this.tempt(present, now);
    this.prowl(now, events);
    if (!this.playing) return;
    this.brew(present, now, events);
    this.prop(present, now, events);
    this.report(this.game!.tick(STEP), null, events);
    this.settleChain(present, members, events);
    this.checkFloor(events);
  }

  /**
   * Somebody presses a button for an alarm. Who is first counts; being late costs nothing.
   * Returns what to tell them, or null for a press that nobody notices. `early`: they say that
   * the fact was not on their screen yet. All it can do is add points to a right answer.
   */
  act(person: Person, id: number, action: Action, present: readonly Person[], members: number, events: RoomEvent[], early = false): Verdict | null {
    if (!this.playing) return null;
    const game = this.game!;
    const incident = game.incidents.find((i) => i.id === id);
    if (!incident) {
      const closed = game.results.find((r) => r.incident.id === id)?.incident;
      return closed && this.isAt(person, closed) && this.closedBy.get(id) !== person.id ? { r: 'late' } : null;
    }
    if (!game.isUnlocked(action)) return null;
    const needs = this.needs.get(incident.id) ?? null;
    const near = this.isAt(person, incident);
    const speaks = !near && !incident.chain && needs === null && this.goods.speaker(present) === person;
    if (!near && !speaks) return null;
    // Whoever holds a part has decided it, whatever comes after.
    const holder = this.holds.get(id);
    if (holder !== undefined && holder !== person.id) return { r: 'late' };
    if (incident.chain && game.chainOutcome === 'none' && action === incident.answer) {
      // One person, one station.
      for (const [part, who] of this.holds) if (who === person.id) this.holds.delete(part);
      this.holds.set(id, person.id);
      const solved = this.settleChain(present, members, events).get(id);
      this.checkFloor(events);
      return solved ?? { r: 'hold' };
    }
    if (needs !== null) return { r: 'needs' };
    const verdict = this.answer(incident, action, person, events, early);
    person.energy = Math.max(0, person.energy - TEAM.energy.answer * (speaks ? TEAM.tools.megaphone.answer : 1));
    this.checkFloor(events);
    return verdict;
  }

  /** Whoever stops at a station with what it lacks has put it in: nobody has to press anything for that. Unless it is for somebody. */
  private fit(present: readonly Person[], events: RoomEvent[]): void {
    for (const incident of this.game!.incidents) {
      const thing = this.needs.get(incident.id);
      const person = thing && present.find((p) => p.here && p.hands === thing && !p.walking && !p.fresh && this.isAt(p, incident) && !this.goods.isBringing(p, present, this.now));
      if (!person) continue;
      this.needs.delete(incident.id);
      this.goods.empty(person, this.now);
      events.push({ e: 'fit', id: incident.id, station: incident.station, thing, by: person.id });
      this.fitted.add(incident.id);
    }
  }

  /** Alarms that somebody props up, and when their clocks were put right last. */
  private readonly propped = new Map<number, number>();
  /** Got what they lacked: whoever stands there still props them up while they read. */
  private readonly fitted = new Set<number>();
  /** Seconds won for each of them so far. */
  private readonly won = new Map<number, number>();
  private prop(present: readonly Person[], now: number, events: RoomEvent[]): void {
    const { held, most, tellMs } = TEAM.jobs.fetch;
    for (const incident of this.game!.incidents) {
      if (!this.needs.has(incident.id) && !this.fitted.has(incident.id)) continue;
      const told = this.propped.get(incident.id);
      const gained = this.won.get(incident.id) ?? 0;
      const isHeld = gained < incident.duration * most && present.some((p) => p.here && !p.walking && !p.fresh && this.isAt(p, incident));
      if (isHeld) {
        incident.remaining += STEP * (1 - held);
        this.won.set(incident.id, gained + STEP * (1 - held));
      }
      if (isHeld ? told !== undefined && now - told < tellMs : told === undefined) continue;
      if (isHeld) this.propped.set(incident.id, now);
      else this.propped.delete(incident.id);
      events.push({ e: 'ease', id: incident.id, ends: this.endOf(incident), held: isHeld });
    }
  }

  /** An owl that has settled on a station feels it coming. Two at a time: more eyes see no more. */
  private foretell(owls: readonly Person[], now: number, events: RoomEvent[]): void {
    const { reach, settleMs, earlyMs, atOnce } = TEAM.owl;
    let watched = 0;
    for (const station of this.setting.room.stations) {
      const owl = owls.find((o) => o.here && !o.walking && !o.fresh && now - o.stillSince >= settleMs && distance(o, station.front) <= reach);
      if (!owl || (watched += 1) > atOnce) continue;
      const next = this.game!.nextAt(station.id);
      const rings = next === null ? 0 : Math.round(this.nightStart + next * 1000);
      if (next === null || rings - now > earlyMs || rings <= now || this.foretold.get(station.id) === rings || this.game!.incidents.some((i) => i.station === station.id)) continue;
      this.foretold.set(station.id, rings);
      events.push({ e: 'owl', by: owl.id, station: station.id, at: rings });
    }
  }

  /** Takes something off the meter that is not an alarm's doing. */
  charge(cost: number, events: RoomEvent[]): void {
    if (!this.playing) return;
    this.debt += cost;
    this.checkFloor(events);
  }

  /** The cat says it has finished a prank. True when it has, by everything the room knows about it. */
  prank(person: Person, k: PrankKind, station: string | null, now: number): boolean {
    const { cats } = this;
    if (cats?.cat?.id !== person.id || cats.done.includes(k) || !this.isPossible(person, k, station, now, TEAM.cat.holdSlackMs)) return false;
    cats.finish(k, station, now);
    return true;
  }

  /** Whether somebody of this floor could just have finished a prank: they stand close enough, and have not moved for long enough. */
  private isPossible(person: Person, k: PrankKind, station: string | null, now: number, slack = 0): boolean {
    if (!this.playing) return false;
    const { holdMs, delayMs } = TEAM.cat;
    const spots = k === 'cup' ? [prankSpot(this.setting, k, null)!, ...this.goods.mugs(now)] : [prankSpot(this.setting, k, station)];
    if (!spots.some((spot) => spot && inPrankReach(person, spot, TEAM.walk.slack))) return false;
    if (person.walking || now - person.stillSince < holdMs[k] - slack) return false;
    if (k === 'fur' && this.game!.incidents.some((i) => i.station === station)) return false;
    // Every prank leaves its trace, so there is none when the night is too short for one.
    return this.game!.nightSeconds * 1000 - (now - this.nightStart) > delayMs;
  }

  /** The office's own cat waits until somebody stands where they could be blamed for it. */
  private tempt(present: readonly Person[], now: number): void {
    const { cats } = this;
    if (!cats) return;
    const crew = present.filter((p) => p.here && p.home === this.index);
    for (const k of cats.tempted(now - this.nightStart)) {
      for (const station of k === 'cup' ? [null] : this.setting.room.stations.map((s) => s.id)) {
        // At the very moment a player's device would have been ready to: somebody who has been around for longer did not do it
        const quiet = this.quietSince.get(station ?? '') ?? 0;
        const isReady = (p: Person): boolean => {
          const extra = now - Math.max(p.stillSince, quiet) - TEAM.cat.holdMs[k];
          return extra >= 0 && extra < TEAM.cat.stray.windowMs && this.isPossible(p, k, station, now);
        };
        if (crew.some(isReady)) return cats.stray(k, station, now);
      }
    }
  }

  /** Pranks whose maker has had time to walk away. */
  private prowl(now: number, events: RoomEvent[]): void {
    const { cats } = this;
    // Its trace costs what every trace costs, or the meter would tell; the morning gives it back. So it must not be the last straw.
    const spare = this.currentMeter - TEAM.cat.share >= this.game!.config.meter.floor;
    const traces = cats?.due(now, cats.strayed === null || spare) ?? [];
    if (traces.length === 0) return;
    for (const trace of traces) {
      if (trace.station !== null) this.furry.add(trace.station);
      this.debt += TEAM.cat.share;
      events.push({ e: 'trace', trace });
      // Where the trace is, whoever has left it
      const { x, y } = prankSpot(this.setting, trace.k, trace.station)!;
      events.push({ e: 'loss', of: 'meter', n: TEAM.cat.share, why: 'prank', x, y, ...(trace.station === null ? {} : { station: trace.station }) });
    }
    this.checkFloor(events);
  }

  /**
   * What the morning's verdict does to the meter; `asked`: the floor has voted. It never puts out
   * the lights: that is mischief, not the end. What the cat has cost in the end counts as a hard
   * night, so a crew that never catches one gets a gentler one next. Catching it is not held against anybody.
   */
  settle(verdict: VerdictKind, asked: boolean): number {
    const { max, floor } = CONFIG.meter;
    const { taken = 0, cat = null } = this.cats ?? {};
    const worth = asked ? verdictWorth(verdict, taken) : cat ? 0 : taken;
    const before = this.meter;
    if (this.alive) this.meter = Math.min(max, Math.max(floor, before + worth));
    if (this.loss !== null && cat && verdict !== 'caught') this.loss += (taken - worth) * TEAM.cat.felt;
    if (asked && verdict === 'caught') this.score += TEAM.cat.catchScore;
    this.cats = null;
    return this.meter - before;
  }

  private bookLoss(): void {
    const { plan, elapsed, nightSeconds } = this.game!;
    // What the cat took counts later, when the morning has settled how much of it comes back: see `settle`
    const lost = plan.startMeter - this.currentMeter - (this.cats?.taken ?? 0);
    this.loss = (lost * nightSeconds) / Math.max(1, elapsed);
  }

  /** Books the night. A floor that fell has booked it already. `seen`: it lasted until the morning. */
  finish(seen = true): void {
    if (!this.alive || !this.game) return;
    this.bookLoss();
    this.meter = this.currentMeter;
    this.score += this.game.score + this.extra;
    this.extra = 0;
    if (seen) this.nights += 1;
    this.game = null;
  }

  /** What the morning brings back. */
  recover(): void {
    if (this.alive) this.meter = Math.min(CONFIG.meter.max, this.meter + CONFIG.meter.morning);
  }

  alarms(): AlarmInfo[] {
    return this.playing ? this.game!.incidents.map((i) => this.infoOf(i)) : [];
  }

  rules(): NightRules | null {
    if (!this.playing) return null;
    const { walk, energy, guide } = this.game!.config;
    return {
      speed: walk.speed, tiredFactor: walk.tiredFactor, reach: walk.reach, drainSeconds: energy.drainSeconds,
      restSeconds: energy.restSeconds, restBrokenUntil: energy.brokenUntil, guide,
    };
  }

  private endOf(incident: Incident): number {
    return Math.round(this.nightStart + (this.game!.elapsed + incident.remaining) * 1000);
  }

  private infoOf(incident: Incident): AlarmInfo {
    const { hours, stations } = this.game!.config.highlight;
    const { id, station, alarm, speech, chain, hour, duration } = incident;
    const needs = this.needs.get(id);
    const lit = hour < hours || stations.includes(station);
    return {
      id, station, say: speech?.say ?? null, sounds: speech?.sounds ?? null, text: alarm.text, clue: lit ? alarm.clue : null, chain, ...(needs ? { needs } : {}), ...(this.propped.has(id) ? { held: true as const } : {}), ends: this.endOf(incident), lasts: Math.round(duration * 1000),
    };
  }

  private isAt(person: Point, incident: Incident): boolean {
    return distance(person, stationOf(this.setting, incident.station).front) <= this.game!.config.walk.reach + TEAM.walk.slack;
  }

  /** Whether a tool is needed right now, so that whoever stands at it has not come to take it away. */
  isInUse(tool: Tool, dark: boolean): boolean {
    return tool === 'fuse' ? dark : tool === 'megaphone' && this.playing && this.game!.incidents.some((i) => !i.chain && !this.needs.has(i.id));
  }
  /** A station within `reach` of somebody. */
  stationNear(at: Point, reach: number): boolean {
    return this.setting.room.stations.some((s) => distance(s.front, at) <= reach);
  }
  /** Something rings where somebody stands. */
  ringsNear(at: Point): boolean {
    return this.playing && this.game!.incidents.some((i) => this.isAt(at, i));
  }

  private openChain(): Incident[] {
    return this.game && this.game.chainOutcome === 'none' ? this.game.incidents.filter((i) => i.chain) : [];
  }

  /** Closes an alarm. Returns what to tell whoever did. */
  private answer(incident: Incident, action: Action, person: Person, events: RoomEvent[], early = false): Verdict {
    const { stats } = person;
    const right = action === incident.answer;
    // Whoever has a floor of their own pays there for what they do here
    const isGuest = person.home !== this.index && person.home !== null && !this.isAdopted(person);
    if (right) {
      const leftMs = incident.remaining * 1000;
      stats.solved += 1;
      stats.spareMs += leftMs;
      if (leftMs <= TEAM.lastMomentMs) stats.lastMoment += 1;
      if (person.home !== this.index) stats.asGuest += 1;
    } else {
      stats.wrong += 1;
    }
    this.closedBy.set(incident.id, person.id);
    const happened = this.game!.act(incident.id, action, early, isGuest);
    const { speech } = incident;
    const own = happened.find((e) => e.type === 'resolve');
    const extra = right ? Math.round((own?.points ?? 0) * this.lamps * TEAM.streak.points) : 0;
    this.extra += extra;
    this.report(happened, person.id, events, isGuest, extra);
    if (isGuest && !right && own) this.bills.push({ who: person, cost: own.cost });
    if (isGuest && right && own) this.thanks.push({ who: person, points: own.points + extra });
    // A guest cannot put out what is not theirs
    if (right || !isGuest) this.count(right, person, events);
    if (own?.blind) stats.blind += 1;
    return {
      ...(right ? { r: 'right', points: (own?.points ?? 0) + extra } : { r: 'wrong', cost: own?.cost ?? 0, answer: incident.answer }),
      ...(speech ? { says: right ? speech.after : speech.wrong } : {}),
      ...(speech?.bluff && (right || own?.fooled) ? { bluff: true } : {}),
      ...(own?.blind ? { blind: true } : {}),
    };
  }

  /**
   * The chain gives way when enough people hold a part of it at the same moment: one for
   * each part, or as many as the floor still has if some of them lost the connection.
   * Returns what became of the parts that were closed, by incident.
   */
  private settleChain(present: readonly Person[], members: number, events: RoomEvent[]): ReadonlyMap<number, Verdict> {
    const verdicts = new Map<number, Verdict>();
    const parts = this.openChain();
    const holders = new Map<Incident, Person>();
    for (const part of parts) {
      const person = present.find((p) => p.id === this.holds.get(part.id));
      if (person && person.here && this.isAt(person, part)) holders.set(part, person);
      else this.holds.delete(part.id);
    }
    if (holders.size === 0 || holders.size < Math.min(parts.length, Math.max(1, members))) return verdicts;
    for (const [part, person] of holders) {
      this.holds.delete(part.id);
      person.stats.chains += 1;
      verdicts.set(part.id, this.answer(part, part.answer, person, events));
    }
    return verdicts;
  }

  /** The streak goes on, or somebody has just ended it, and everybody sees who. */
  private count(right: boolean, person: Person, events: RoomEvent[]): void {
    const before = this.lamps;
    this.streak = right ? this.streak + 1 : 0;
    if (this.lamps !== before) events.push({ e: 'lamps', n: this.lamps, ...(right ? {} : { by: person.id }) });
  }

  /** Set by the room: this guest has no floor of their own any more, so this one is as good as theirs. */
  isAdopted: (person: Person) => boolean = () => false;

  /** One cup at a time. Somebody tired drinks it there; somebody who is not takes it along, for somebody else. */
  private brew(present: readonly Person[], now: number, events: RoomEvent[]): void {
    const { energy } = this.game!.config;
    const { front } = this.setting.room.rest;
    const works = this.game!.hour >= energy.brokenUntil && now >= (this.cats?.spilledUntil ?? 0) && now >= this.goods.dryUntil(now);
    const first = this.queue[0];
    const there = present.filter(
      (p) =>
        works && p.here && !p.walking && distance(p, front) <= energy.restReach + TEAM.walk.slack &&
        !p.fresh && (p.energy < energy.refillBelow || p.hands === null || (p.id === first && this.brewedMs > 0)),
    );
    const ids = there.map((p) => p.id);
    this.queue = [...this.queue.filter((id) => ids.includes(id)), ...ids.filter((id) => !this.queue.includes(id))];
    if (this.queue[0] !== first) this.brewedMs = 0;
    for (const p of there) if (p.id !== this.queue[0]) p.stats.queuedMs += TEAM.stepMs;

    const brewer = there.find((p) => p.id === this.queue[0]);
    if (!brewer) return;
    this.brewedMs += TEAM.stepMs;
    if (this.brewedMs < energy.restSeconds * 1000) return;
    this.brewedMs = 0;
    this.queue.shift();
    if (brewer.energy >= energy.refillBelow) {
      if (brewer.hands === null) this.goods.give(brewer, 'coffee', now);
      return;
    }
    brewer.energy = 1;
    brewer.stats.coffees += 1;
    events.push({ e: 'rested', by: brewer.id });
  }

  private checkFloor(events: RoomEvent[]): void {
    if (!this.alive || !this.game || this.currentMeter >= this.game.config.meter.floor) return;
    this.bookLoss();
    this.meter = this.currentMeter;
    this.score += this.game.score + this.extra;
    this.extra = 0;
    this.alive = false;
    this.game = null;
    this.holds.clear();
    this.queue = [];
    events.push({ e: 'fell', floor: this.index });
  }

  /** A new alarm: what it asks for, and how long it waits for that, by everything that is going on here. */
  private receive(incident: Incident): void {
    const { elapsed, nightSeconds, plan } = this.game!;
    const needs = incident.chain ? null : needAt({ seed: plan.seed, night: plan.night, people: this.people, share: elapsed / nightSeconds, station: incident.station, moment: elapsed });
    if (needs) this.needs.set(incident.id, needs);
    // `foretold` is of this very alarm, or it would have been overwritten: a station rings for one thing at a time
    const seen = !incident.chain && Math.abs((this.foretold.get(incident.station) ?? -Infinity) - this.now) <= 2 * TEAM.stepMs;
    incident.duration *= (seen ? TEAM.owl.patience : 1) * (incident.chain ? 1 : TEAM.wait) * (needs ? TEAM.jobs.fetch.patience : 1) * (1 + this.lamps * TEAM.streak.patience) * this.goods.patienceOf(incident.station, this.now);
    incident.remaining = incident.duration;
    // Fur on a station: its next alarm has burned down a part before anybody sees it. A chain is spared, it takes the time of three
    if (!incident.chain && this.furry.delete(incident.station)) incident.remaining -= incident.duration * TEAM.cat.furHaste;
  }
  private now = 0;

  /** `elsewhere`: the mistake is paid by another floor. */
  private report(happened: readonly GameEvent[], by: number | null, events: RoomEvent[], elsewhere = false, extra = 0): void {
    for (const event of happened) {
      switch (event.type) {
        case 'spawn':
          this.receive(event.incident);
          events.push({ e: 'open', alarm: this.infoOf(event.incident) });
          break;
        case 'resolve': {
          const { incident, outcome, points, cost } = event;
          this.quietSince.set(incident.station, this.nightStart + this.game!.elapsed * 1000);
          events.push({ e: 'close', id: incident.id, station: incident.station, how: outcome, points: points + extra, cost: elsewhere ? 0 : cost, by: outcome === 'correct' ? by : null, ...(outcome === 'timeout' && incident.speech ? { says: incident.speech.late } : {}) });
          break;
        }
        case 'chain':
          // Decided, one way or the other: nobody holds anything any more, and what is left
          // of a broken chain is an alarm like any other.
          if (event.phase !== 'open') this.holds.clear();
          events.push({ e: 'chain', is: event.phase, title: event.title, points: event.points });
          break;
        case 'hour':
          events.push({ e: 'hour', hour: event.hour });
          break;
        case 'end':
          break;
      }
    }
  }
}
