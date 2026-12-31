import { distance, type Point, type Setting } from '../engine';
import { TEAM } from './config';
import type { Person } from './person';
import type { Goods as GoodsInfo, RoomEvent } from './protocol';
import {
  CLOCK_HOOK, LOOT_SPOTS, STANDING, isLoot, isSupply, isTool, LOOT, NEEDS, PORTABLE, SHELVES, SLOWED, spotOf, SUPPLIES, TOOL_SPOTS, type Loose, type Loot, type Supply, type Thing, type Tool,
} from './things';

/** A tool of the floor, and where it is. */
interface Kept {
  readonly tool: Tool;
  /** Belongs to another floor, whose thief lives here: gone again in the morning. */
  readonly borrowed: boolean;
  /** `away`: a guest has carried it off. */
  at: 'home' | 'carried' | 'away';
  /** Of the thermos. */
  cups: number;
  /** Of the spare fuse. */
  used: boolean;
}

/** What somebody who is away from home, or a cat, has made off with, and when everybody notices. */
interface Gone {
  readonly thing: Loot | Tool;
  readonly noticed: number;
  readonly back: number;
}

/** What the floor knows and this class does not. */
export interface Scene {
  readonly now: number;
  /** Players on the floor who are connected. */
  readonly present: readonly Person[];
}

/**
 * Everything on one floor that can be taken, carried, passed and put somewhere (docs/game-design-faz-12.md
 * §4, §8, §9). There is no message for any of it: whoever stands still in the right place, long enough and
 * with the right thing in their hands, has done it. Only the room knows where that is.
 */
export class Goods {
  private tools: Kept[] = [];
  private loose: (Loose & { readonly since: number })[] = [];
  /** For one person's eyes only, until the room has passed them on. */
  readonly whispers: { readonly to: number; readonly event: RoomEvent }[] = [];
  /** Whom the floor has told already that a tool is not for them, since when they stand there. */
  private readonly told = new Map<number, number>();
  /** Set by the floor: whoever may use its tools, and whoever is about to pocket one instead. */
  isOwn: (person: Person) => boolean = (p) => p.home === this.floor;
  isLooting: (person: Person) => boolean = () => false;
  private gone: Gone[] = [];
  private nextId = 1;
  locked: Loot | Tool | null = null;
  /** Until when the heavy clock runs. */
  hungUntil = 0;

  constructor(
    readonly floor: number,
    private readonly setting: Setting,
  ) {}

  /** Another night: everything stands in its place again. */
  begin(): void {
    this.tools = this.tools.filter((t) => !t.borrowed).map((t) => ({ ...t, at: 'home', cups: TEAM.tools.thermos.cups, used: false }));
    this.loose = [];
    this.told.clear();
    this.coming.clear();
    this.gone = [];
    this.locked = null;
    this.hungUntil = 0;
  }

  get owned(): readonly Tool[] {
    return this.tools.filter((t) => !t.borrowed).map((t) => t.tool);
  }
  keep(tool: Tool, borrowed = false): void {
    if (this.tools.some((t) => t.tool === tool)) return;
    this.tools.push({ tool, borrowed, at: 'home', cups: TEAM.tools.thermos.cups, used: false });
  }
  /** In its place, for whoever wants to use it. */
  has(tool: Tool): boolean {
    return this.kept(tool)?.at === 'home';
  }
  private kept(tool: Tool): Kept | undefined {
    return this.tools.find((t) => t.tool === tool);
  }

  // --- Missing things -------------------------------------------------------------------

  isMissing(thing: Loot | Tool, now: number): boolean {
    return this.gone.some((g) => g.thing === thing && now < g.back);
  }
  /** As everybody can see by now. */
  private isNoticed({ noticed, back }: Gone, now: number): boolean {
    return now >= noticed && now < back;
  }
  /** Until when there is no coffee; 0 when there is. */
  dryUntil(now: number): number {
    return this.gone.find((g) => g.thing === 'cup' && this.isNoticed(g, now))?.back ?? 0;
  }
  /** Nobody waters anything: everybody here tires faster. */
  isGloomy(now: number): boolean {
    return this.gone.some((g) => g.thing === 'flower' && this.isNoticed(g, now));
  }
  /** How much of its time an alarm of this station gets, for everything that lies in this class's hands. */
  patienceOf(station: string, now: number): number {
    const slow = this.gone.some((g) => isLoot(g.thing) && SLOWED[g.thing] === station && this.isNoticed(g, now));
    return (slow ? TEAM.guest.slowed : 1) * (now < this.hungUntil ? TEAM.tools.clock.patience : 1);
  }

  /** Mugs that stand about, besides the counter: the blue one, and whatever somebody has put down. */
  mugs(now: number): Point[] {
    return [...(this.isMissing('cup', now) ? [] : [LOOT_SPOTS.cup]), ...this.loose.filter((l) => l.thing === 'coffee')];
  }
  /** What stands here for somebody at this point to make off with. */
  lootAt(at: Point, now: number): Loot | Tool | null {
    const there = [...LOOT.filter((l) => !this.isMissing(l, now)), ...this.tools.filter((t) => t.at === 'home' && !t.used).map((t) => t.tool)];
    return there.find((thing) => thing !== this.locked && distance(at, spotOf(thing)) <= TEAM.guest.reach) ?? null;
  }
  /** It is gone. Everybody can see that a moment later. */
  take(thing: Loot | Tool, now: number): void {
    const kept = isTool(thing) ? this.kept(thing) : undefined;
    if (kept) kept.at = 'away';
    const back = isLoot(thing) ? now + TEAM.guest.goneMs[thing] : Infinity;
    this.gone.push({ thing, noticed: now + TEAM.guest.delayMs, back });
  }
  /** And here it is again. */
  giveBack(thing: Loot | Tool): void {
    this.gone = this.gone.filter((g) => g.thing !== thing);
    const kept = isTool(thing) ? this.kept(thing) : undefined;
    if (kept) kept.at = 'home';
  }

  // --- Hands ----------------------------------------------------------------------------

  /** Takes whatever somebody holds out of their hands: they leave, or have to let go of it. */
  drop(person: Person, now: number): void {
    const { hands } = person;
    if (person.rides) {
      person.rides = false;
      this.home('chair');
    }
    if (hands === null || isLoot(hands)) return;
    this.empty(person, now);
    if (isSupply(hands)) this.lay(hands, person, now);
    if (isTool(hands)) this.home(hands);
  }
  private lay(thing: Thing, { x, y }: Point, now: number): void {
    this.loose.push({ id: this.nextId++, thing, x: tenth(x), y: tenth(y), since: now, ...(thing === 'coffee' ? { cold: now + TEAM.things.warmMs } : {}) });
  }
  /** They let go of it on purpose, right where they are. What belongs to somebody else stays with whoever took it. */
  putDown(person: Person, now: number): boolean {
    const { hands } = person;
    if (person.rides) {
      person.rides = false;
      this.lay('chair', person, now);
    } else if (hands !== null && !isLoot(hands) && person.loot === null) {
      this.empty(person, now);
      this.lay(hands, person, now);
    } else return false;
    return true;
  }
  private home(tool: Tool): void {
    const kept = this.kept(tool);
    if (kept?.at === 'carried') kept.at = 'home';
  }
  empty(person: Person, now: number): void {
    person.hands = null;
    person.gotFrom = null;
    person.handsSince = now;
  }
  give(person: Person, thing: Thing, now: number, from: number | null = null): void {
    person.hands = thing;
    person.handsSince = now;
    person.gotFrom = from;
  }

  /** A borrowed tool goes back to where it came from, out of whose hands it may be. */
  returnTool(tool: Tool, present: readonly Person[], now: number): void {
    const kept = this.kept(tool);
    if (!kept?.borrowed) return;
    this.tools = this.tools.filter((t) => t !== kept);
    this.loose = this.loose.filter((l) => l.thing !== tool);
    for (const p of present) if (p.hands === tool) this.empty(p, now);
  }

  step({ now, present }: Scene, events: RoomEvent[]): void {
    for (const g of this.gone) if (g.noticed <= now && g.noticed > now - TEAM.stepMs) events.push({ e: 'gone', thing: g.thing });
    this.gone = this.gone.filter((g) => now < g.back);
    this.loose = this.loose.filter((l) => l.cold === undefined || now < l.cold);
    for (const person of present) {
      const still = this.stillFor(person, now);
      if (still >= TEAM.things.takeMs) this.pick(person, now, events);
      if (still >= TEAM.tools.useMs) this.use(person, now);
    }
    for (const person of present) this.pass(person, present, now, events);
    this.tellComing(present, now, events);
    this.pour(present, now, events);
  }

  /** Since they stand here, and since their hands are as they are. */
  private stillFor(person: Person, now: number): number {
    return person.walking || person.fresh ? 0 : now - Math.max(person.stillSince, person.handsSince);
  }

  private pick(person: Person, now: number, events: RoomEvent[]): void {
    const { reach, cupReach } = TEAM.things;
    if (person.hands === null) {
      // Whoever was there already when it was put down has not come for it
      const found = this.loose.find((l) => person.stillSince > l.since && distance(l, person) <= (isSupply(l.thing) ? reach : cupReach) && !(isTool(l.thing) && (person.rides || !this.isOwn(person))));
      if (found) {
        this.loose = this.loose.filter((l) => l !== found);
        if (found.thing === 'chair') return this.sit(person, now);
        if (found.thing !== 'coffee' || person.energy >= TEAM.energy.welcomeBelow) return this.give(person, found.thing, now);
        person.energy = 1;
        person.stats.coffees += 1;
        return void events.push({ e: 'rested', by: person.id });
      }
    }
    if (person.hands !== null && !isSupply(person.hands)) return;
    const kind = SUPPLIES.find((s) => s !== person.hands && distance(SHELVES[s], person) <= reach);
    if (kind) this.give(person, kind, now);
  }

  private sit(person: Person, now: number): void {
    person.rides = true;
    person.roll = { ...STANDING, bumps: person.roll.bumps };
    person.handsSince = now;
  }
  /** Who is on the way to whom, and with what: told when it begins and when it is over, whichever way. */
  private readonly coming = new Map<number, { readonly to: number; readonly thing: Thing; readonly since: number }>();
  private tellComing(present: readonly Person[], now: number, events: RoomEvent[]): void {
    for (const [by, { to, thing }] of this.coming) {
      const p = present.find((q) => q.id === by);
      if (p && this.brings(p, present, now) === thing && p.meets!.id === to) continue;
      this.coming.delete(by);
      events.push({ e: 'coming', by, to: null, thing });
    }
    for (const p of present) {
      const thing = this.brings(p, present, now);
      // Pressed once more: said once more
      if (thing === null || this.coming.get(p.id)?.since === p.meets!.since) continue;
      this.coming.set(p.id, { to: p.meets!.id, thing, since: p.meets!.since });
      events.push({ e: 'coming', by: p.id, to: p.meets!.id, thing });
    }
  }
  /** What somebody has for whomever they are on the way to. What a guest has pocketed is nobody's business. */
  private brings(p: Person, present: readonly Person[], now: number): Thing | null {
    const thing = p.rides ? 'chair' : p.hands;
    return thing === null || isLoot(thing) || p.loot !== null || !p.meets || now - p.meets.since >= TEAM.things.meetMs || !present.some((q) => q.id === p.meets!.id) ? null : thing;
  }
  /** On the way to somebody here who has their hands free: what they hold is for them, wherever that is. */
  isBringing({ meets }: Person, present: readonly Person[], now: number): boolean {
    return meets !== null && now - meets.since < TEAM.things.meetMs && present.some((p) => p.id === meets.id && p.hands === null);
  }
  /** Tools that are carried are the floor's own. A guest hears so, once for every time they stop there. */
  private refuse(person: Person): void {
    const tool = this.tools.find((t) => t.at === 'home' && t.tool !== 'megaphone' && t.tool !== 'fuse' && distance(TOOL_SPOTS[t.tool], person) <= TEAM.things.reach)?.tool;
    if (!tool || this.isLooting(person) || this.told.get(person.id) === person.stillSince) return;
    this.told.set(person.id, person.stillSince);
    this.whispers.push({ to: person.id, event: { e: 'shut', thing: tool, why: 'guest' } });
  }
  /** Takes a tool, brings it back, or puts it where it does its work. Only the floor's own people. */
  private use(person: Person, now: number): void {
    const { reach } = TEAM.things;
    const { hands } = person;
    if (!this.isOwn(person)) return this.refuse(person);
    const chair = this.kept('chair');
    if (chair && distance(TOOL_SPOTS.chair, person) <= reach && (chair.at === 'home') !== person.rides) {
      if (!person.rides) {
        chair.at = 'carried';
        return this.sit(person, now);
      }
      person.rides = false;
      person.handsSince = now;
      chair.at = 'home';
      return;
    }
    // It hangs there already and has nearly run down
    if (this.hungUntil > 0 && distance(CLOCK_HOOK, person) <= reach) return void (this.hungUntil = now + TEAM.tools.clock.runsMs);
    if (hands === null) {
      const kept = this.tools.find((t) => t.at === 'home' && PORTABLE.includes(t.tool) && distance(TOOL_SPOTS[t.tool], person) <= reach && !(t.tool === 'clock' && this.hungUntil > 0) && !(t.tool === 'lock' && this.locked));
      if (!kept) return;
      kept.at = 'carried';
      return this.give(person, kept.tool, now);
    }
    if (hands === 'clock' && distance(CLOCK_HOOK, person) <= reach) {
      this.hungUntil = now + TEAM.tools.clock.runsMs;
      this.home('clock');
      return this.empty(person, now);
    }
    if (hands === 'lock') {
      const thing = this.lootAt(person, now);
      if (thing !== null && thing !== 'lock') {
        this.locked = thing;
        this.home('lock');
        return this.empty(person, now);
      }
    }
    if (isTool(hands) && distance(TOOL_SPOTS[hands], person) <= reach) {
      this.home(hands);
      this.empty(person, now);
    }
  }

  /**
   * From hand to hand, and only because one of the two wants it: whoever holds it was sent to the other, or the
   * other to them. Walking past somebody, or working next to them, means nothing.
   */
  private pass(giver: Person, present: readonly Person[], now: number, events: RoomEvent[]): void {
    const thing = giver.rides ? 'chair' : giver.hands;
    if (thing === null || isLoot(thing) || giver.loot !== null) return;
    const wants = (p: Person, whom: Person): boolean => p.meets?.id === whom.id && now - p.meets.since < TEAM.things.meetMs && this.stillFor(p, now) >= TEAM.things.passMs;
    const taker = present.find((p) => p !== giver && distance(p, giver) <= TEAM.things.passReach && (wants(giver, p) || (p.hands === null && wants(p, giver))));
    if (!taker) return;
    const wisher = wants(giver, taker) ? giver : taker;
    const done = (): void => void (giver.meets = taker.meets = null);
    if (thing === 'coffee') {
      done();
      if (taker.energy >= TEAM.energy.welcomeBelow) return void this.whispers.push({ to: wisher.id, event: { e: 'shut', thing, why: 'full' } });
      taker.energy = 1;
      giver.stats.brought += 1;
      this.empty(giver, now);
      return void events.push({ e: 'pass', by: giver.id, to: taker.id, thing });
    }
    if (isTool(thing) && !this.isOwn(taker)) {
      done();
      return void this.whispers.push({ to: wisher.id, event: { e: 'shut', thing, why: 'guest' } });
    }
    // Whoever brings the thermos to somebody tired has come to pour
    if (taker.hands !== null || (thing === 'chair' && taker.rides) || (thing === 'thermos' && wisher === giver && taker.energy < TEAM.tools.thermos.below)) return;
    done();
    if (thing === 'chair') {
      giver.rides = false;
      this.sit(taker, now);
    } else {
      this.empty(giver, now);
      this.give(taker, thing, now, giver.id);
    }
    events.push({ e: 'pass', by: giver.id, to: taker.id, thing });
  }

  /** Whoever carries the thermos fills up everybody they come by. */
  private pour(present: readonly Person[], now: number, events: RoomEvent[]): void {
    const kept = this.kept('thermos');
    const carrier = present.find((p) => p.hands === 'thermos');
    if (!kept || !carrier) return;
    const { cups, reach, fillMs } = TEAM.tools.thermos;
    if (kept.cups < cups && this.dryUntil(now) === 0 && this.stillFor(carrier, now) >= fillMs && distance(carrier, this.setting.room.rest.front) <= 10) kept.cups = cups;
    for (const p of present) {
      if (kept.cups === 0 || p === carrier || p.energy >= TEAM.tools.thermos.below || distance(p, carrier) > reach) continue;
      kept.cups -= 1;
      p.energy = 1;
      carrier.stats.brought += 1;
      events.push({ e: 'pass', by: carrier.id, to: p.id, thing: 'coffee' });
    }
  }

  /** Who speaks through the megaphone: the first who came to stand next to it. */
  speaker(present: readonly Person[]): Person | null {
    if (!this.has('megaphone')) return null;
    return present.filter((p) => !p.fresh && !p.walking && distance(p, TOOL_SPOTS.megaphone) <= TEAM.things.reach).sort((a, b) => a.stillSince - b.stillSince || a.id - b.id)[0] ?? null;
  }

  /** Somebody pulls the spare fuse: true once they have stood there for long enough, and never again tonight. */
  pullFuse(present: readonly Person[], now: number): boolean {
    const kept = this.kept('fuse');
    if (!kept || kept.at !== 'home' || kept.used) return false;
    if (!present.some((p) => !p.walking && !p.fresh && distance(p, TOOL_SPOTS.fuse) <= TEAM.things.reach && now - p.stillSince >= TEAM.tools.fuse.holdMs)) return false;
    return (kept.used = true);
  }

  info(present: readonly Person[], now: number): GoodsInfo {
    return {
      loose: this.loose.map(({ since: _, ...l }) => l),
      tools: this.tools.map(({ tool, at: really, cups, used }) => {
        // What has just been carried off still seems to be there
        const at = really === 'away' && !this.gone.some((g) => g.thing === tool && this.isNoticed(g, now)) ? 'home' : really;
        const by = at === 'carried' ? present.find((p) => p.hands === tool || (tool === 'chair' && p.rides))?.id : undefined;
        return { tool, at, ...(by === undefined ? {} : { by }), ...(tool === 'thermos' ? { cups } : {}), ...(used ? { used: true as const } : {}) };
      }),
      gone: this.gone.filter((g) => this.isNoticed(g, now)).map((g) => g.thing),
      locked: this.locked, hung: this.hungUntil, dry: this.dryUntil(now),
    };
  }
}

const tenth = (value: number): number => Math.round(value * 10) / 10;
export const needOf = (station: string): Supply | null => NEEDS[station] ?? null;
