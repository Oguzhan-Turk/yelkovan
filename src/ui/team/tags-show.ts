import type { Point } from '../../engine';
import { hooksOf, moveTo, shortDoor, type Seated } from '../../team/doors';
import { racksOf, type Rack } from '../team-art/racks';

/**
 * Where every tag of the waiting room is right now: on its hook, on the way there, or in the middle of the lever's
 * show. Pure: who hangs where and the time go in, places come out;
 * `racks.ts` draws them.
 */

/** Seconds of the lever's show, `TEAM.mix.showMs` in all. */
const SHOW = {
  arm: { up: 0.1, down: 0.3, back: 0.95 },
  leaves: 0.2, leavesFor: 0.2, flight: 0.4,
  deals: 1.2, dealsFor: 0.85, home: 0.36,
  own: { goes: 2.15, home: 0.6 },
  end: 3,
} as const;
/** The middle of the lintel's display, where they are shuffled. */
const SHUFFLE: Point = { x: 60.8, y: 9 };
const FLIES = 0.5;
const FALLS = 0.7;
/** Before those who follow it our tag waits over our head, and then goes ahead of us to its door. Units of the room, seen from where it is worn. */
const LEADS = { up: -13, ahead: 4.5, k: 1.35, nod: 1.1, ease: 9 } as const;
/** How long the short door calls after somebody could not go where they wanted. */
const CALLS = 2;
/** A tag that is not let in: over to the door, against what hangs there, and back. */
const TRIP = { takes: 0.95, bumps: 0.38, reach: 0.72 } as const;
const RATTLES = 0.45;
/** Our own tag has only been touched: half off its hook towards the neighbours, and back. */
const NUDGE = { takes: 0.7, aside: 2.2, down: 1.6 } as const;
/** Our own click is shown at once; by then the room has said the same, or has not agreed. */
const ANSWER = 2;

export interface Pose extends Point {
  /** How large. */
  readonly k: number;
}
export interface Shown extends Pose {
  readonly id: number;
  /** Whose colours it has; null: grey, as before and in the middle of the deal. */
  readonly seat: number | null;
  readonly tilt: number;
  /** 0..1: turned over. */
  readonly back: number;
  /** Off the wall, and before everybody. */
  readonly flies: boolean;
  /** 0..1. */
  readonly seen: number;
}
export interface FreeHook {
  readonly at: Point;
  readonly door: number;
  /** 0..1: it wants to be taken. */
  readonly calls: number;
}
export interface Sight {
  readonly people: readonly Seated[];
  readonly doors: number;
  readonly me: number;
  /** The last pull of the lever, and seconds since; null: none on these doors. */
  readonly mix: { readonly n: number; readonly age: number } | null;
  /** The lift has been called. */
  readonly called: boolean;
  /** The door under the pointer. */
  readonly over: number | null;
  readonly isStale: boolean;
  /** Where somebody's own tag hangs on them. */
  readonly on: (id: number) => Point | null;
  /** Nothing flies. */
  readonly still: boolean;
  /** The lever has sent us to another door: our tag fetches us (`waits`), and goes ahead (`goes`). */
  readonly leads?: 'waits' | 'goes' | null;
  /** Our own tag is in our hand, there. */
  readonly carried?: Point | null;
}
/** What is to be heard of it, once each. */
export type TagSound = 'pulled' | 'shuffled' | 'hung' | 'hungOwn' | 'fell';

interface Flight { readonly from: Pose; readonly at: number }
interface Pulled {
  readonly n: number;
  /** On our own clock. */
  readonly at: number;
  readonly from: ReadonlyMap<number, Pose>;
  /** Everybody but us, door by door. */
  readonly order: readonly number[];
}

const smooth = (t: number): number => { const c = Math.min(1, Math.max(0, t)); return c * c * (3 - 2 * c); };
/** From one place to another over a bow. */
const bow = (a: Pose, b: Pose, s: number, high: number): Pose => ({ x: a.x + (b.x - a.x) * s, y: a.y + (b.y - a.y) * s - Math.sin(Math.PI * s) * high, k: a.k + (b.k - a.k) * s });
/** Turning once, half way through. */
const turned = (s: number): number => Math.min(1, Math.max(0, s));

export class TagsShow {
  racks: readonly Rack[] = [];
  tags: readonly Shown[] = [];
  free: readonly FreeHook[] = [];
  /** 0 up .. 1 down, of itself. */
  arm = 0;
  /** Seconds since our own tag has come to hang where it does; Infinity: long ago. */
  ownAge = Infinity;

  private seats: ReadonlyMap<number, number | null> | null = null;
  private doors = 0;
  /** Who hangs on which hook, in the order in which they came. */
  private order: number[][] = [];
  private readonly places = new Map<number, Pose>();
  private readonly flights = new Map<number, Flight>();
  private readonly falls = new Map<number, Flight & { readonly seat: number }>();
  private show: Pulled | null = null;
  private seenMix = 0;
  private wish: { readonly to: number; readonly at: number } | null = null;
  private refused: { readonly at: number; readonly to: number } | null = null;
  private nudged = -Infinity;
  private dipped = -Infinity;
  private wasCalled = false;
  private hungOwn = -Infinity;
  private heard: TagSound[] = [];
  private wasCarried = false;
  private leading = false;
  /** Where we were a moment ago while it leads us. */
  private led: Point | null = null;
  private rolled = 0;
  private dealt = 0;

  /** The lever is at work. */
  get isMixing(): boolean {
    return this.show !== null;
  }
  /** The floor somebody may already be shown with: while the lever deals, nobody knows before their tag has turned. */
  seatOf(id: number, seat: number | null): number | null {
    if (!this.show) return seat;
    const tag = this.tags.find((t) => t.id === id);
    return tag?.seat ?? null;
  }
  /** Whoever has seen enough: everything hangs where it will. */
  skip(): void {
    if (!this.show) return;
    this.show = null;
    this.flights.clear();
    if (this.leading) return;
    this.places.clear();
    this.hungOwn = this.time;
    this.heard.push('hungOwn');
  }
  /** What there is to hear since the last time. */
  sounds(): readonly TagSound[] {
    const { heard } = this;
    this.heard = [];
    return heard;
  }
  /** We want to be on that floor. Whether the room will have it; if not, our tag shakes its head and the short door calls. */
  choose(to: number, { people, doors, me }: Pick<Sight, 'people' | 'doors' | 'me'>): boolean {
    const mine = people.find((p) => p.id === me);
    if (!mine || (this.wish?.to ?? mine.seat) === to) return false;
    if (moveTo(people, doors, me, to)) {
      this.wish = { to, at: this.time };
      return true;
    }
    this.refused = { at: this.time, to };
    return false;
  }
  nudge(): void {
    this.nudged = this.time;
  }
  get hasRefused(): boolean {
    return this.refused?.at === this.time;
  }

  private time = 0;
  private since = 0;
  follow(time: number, sight: Sight): void {
    this.since = Math.max(0, time - this.time);
    this.time = time;
    const { doors, me, mix, still } = sight;
    const own = sight.people.find((p) => p.id === me);
    if (this.wish && (time - this.wish.at > ANSWER || own?.seat === this.wish.to || !own)) this.wish = null;
    const people = this.wish ? sight.people.map((p) => (p.id === me ? { ...p, seat: this.wish!.to } : p)) : sight.people;
    const isFirst = this.seats === null;
    if (doors !== this.doors) this.order = [];
    const before = this.seats ?? new Map(people.map((p) => [p.id, p.seat]));
    const seats = new Map(people.map((p) => [p.id, p.seat]));

    // The lever, unless we come in long after it, or in the middle of it
    const pulled = mix !== null && mix.n !== this.seenMix;
    if (pulled && !isFirst && !still && mix.age < SHOW.leaves + 0.4) {
      const all = people.filter((p) => p.seat !== null);
      this.show = {
        n: mix.n, at: time - mix.age, from: new Map(all.map(({ id }) => [id, this.places.get(id) ?? this.worn(id, sight)])),
        order: all.filter((p) => p.id !== me).sort((a, b) => a.seat! - b.seat!).map((p) => p.id),
      };
      this.flights.clear();
      this.rolled = this.dealt = 0;
      this.heard.push('pulled');
    } else if (pulled && still && !isFirst) {
      this.hungOwn = time;
      this.heard.push('hungOwn');
    }
    this.seenMix = mix?.n ?? 0;
    if (!still && sight.leads && this.show) this.leading = true;
    if (!sight.leads && !this.show) this.leading &&= this.letGo(me);
    if (!sight.leads && this.show && time - this.show.at < SHOW.own.goes) this.leading = false;
    if (this.show && (time - this.show.at >= SHOW.end || mix === null)) this.show = null;

    // Called with somebody still grey: the lever sees to them by itself
    const wasLoose = [...before.values()].includes(null);
    if (sight.called && !this.wasCalled && wasLoose && doors > 1 && !still) {
      this.dipped = time;
      this.heard.push('pulled');
    }
    this.wasCalled = sight.called;

    if (!isFirst && !this.show) for (const [id, seat] of both(before, seats)) this.move(id, seat, sight, before.get(id) ?? null, !seats.has(id));
    this.seats = seats;
    this.doors = doors;

    this.sort(people, doors);
    this.hang(people, sight);
    this.place(sight, seats);
    this.arm = this.armNow(sight);
    // All the way there our door is lit
    this.ownAge = this.leading ? 0 : time - this.hungOwn;
  }

  /** Somebody has another seat than a moment ago, or is no longer here. */
  private move(id: number, seat: number | null, sight: Sight, was: number | null, isGone: boolean): void {
    if (was === seat && !isGone) return;
    const from = this.places.get(id);
    if (seat === null) {
      this.flights.delete(id);
      this.places.delete(id);
      // It drops off its hook: they have gone, or the doors have changed
      if (from && was !== null && !sight.still) {
        this.falls.set(id, { from, at: this.time, seat: was });
        if (id === sight.me) this.heard.push('fell');
      }
      return;
    }
    if (id === sight.me) this.hungOwn = this.time + (sight.still ? 0 : FLIES);
    if (sight.still) return void this.heard.push(id === sight.me ? 'hungOwn' : 'hung');
    this.flights.set(id, { from: from ?? this.worn(id, sight), at: this.time });
  }
  private worn(id: number, { on }: Sight): Pose {
    const at = on(id) ?? { x: 55, y: 34 };
    return { ...at, k: 0.55 };
  }

  private sort(people: readonly Seated[], doors: number): void {
    this.order = Array.from({ length: doors }, (_, door) => {
      const here = people.filter((p) => p.seat === door).map((p) => p.id);
      const old = (this.order[door] ?? []).filter((id) => here.includes(id));
      return [...old, ...here.filter((id) => !old.includes(id))];
    });
  }

  private hang(people: readonly Seated[], { me, over, called }: Sight): void {
    const { time, refused } = this;
    const doors = this.order.length;
    const own = people.find((p) => p.id === me);
    const hooks = hooksOf(people, doors);
    const short = shortDoor(people, doors);
    const asks = refused !== null && time - refused.at < CALLS;
    if (!called) {
      if (short !== null) hooks[short]! += 1;
      // What a click there would do
      if (over !== null && over !== short && own && own.seat !== over && hooks[over] === this.order[over]?.length && moveTo(people, doors, me, over)) hooks[over]! += 1;
      // Where there is room for us, whether we point there or not; a door without a free hook is full
      if (own && own.seat !== null) for (let door = 0; door < doors; door++) if (hooks[door] === this.order[door]!.length && moveTo(people, doors, me, door)?.gives === null) hooks[door]! += 1;
    }
    this.racks = racksOf(hooks);
    const beat = 0.5 + 0.5 * Math.sin(time * 4.2);
    this.free = this.show ? [] : this.racks.flatMap(({ door, hooks: at }) => at.slice(this.order[door]!.length).map((point) => ({
      at: point, door,
      calls: called ? 0 : asks && door === (short ?? emptiest(this.order)) ? 0.6 + 0.4 * beat : door === short ? 0.35 + 0.4 * beat : own?.seat === null ? 0.35 + 0.35 * beat : door === over ? 0.6 : 0,
    })));
  }

  private place(sight: Sight, seats: ReadonlyMap<number, number | null>): void {
    const { time, show } = this;
    const shown: Shown[] = [];
    for (const { door, hooks } of this.racks) this.order[door]!.forEach((id, i) => {
      const hook: Pose = { ...hooks[i]!, k: 1 };
      const still = { id, seat: door, tilt: 0, back: 0, flies: false, seen: 1 };
      if (show) return void shown.push(this.inShow(id, door, id === sight.me && this.leading ? this.ahead(sight, hook) : hook, show, sight.me));
      if (id === sight.me && this.leading) {
        const goal = this.ahead(sight, hook);
        const body = sight.on(id) ?? goal;
        // Seen from us, or it would fall behind as soon as we run
        const { x: bx, y: by } = this.led ?? body;
        const old = this.places.get(id) ?? goal;
        const was = { x: old.x + body.x - bx, y: old.y + body.y - by, k: old.k };
        this.led = body;
        const part = 1 - Math.exp(-this.since * LEADS.ease);
        const at: Pose = { x: was.x + (goal.x - was.x) * part, y: was.y + (goal.y - was.y) * part, k: was.k + (goal.k - was.k) * part };
        this.places.set(id, at);
        return void shown.push({ ...still, ...at, tilt: (goal.x - at.x) * 0.05, flies: true });
      }
      if (id === sight.me && sight.carried) {
        const held: Pose = { ...sight.carried, k: 1.35 };
        this.flights.delete(id);
        this.places.set(id, held);
        this.wasCarried = true;
        return void shown.push({ ...still, ...held, flies: true });
      }
      if (id === sight.me && this.wasCarried) {
        // Let go: from the hand to the hook it hangs on now
        this.wasCarried = false;
        if (!sight.still && !this.flights.has(id)) this.flights.set(id, { from: this.places.get(id)!, at: time });
      }
      const flight = this.flights.get(id);
      if (flight) {
        const s = (time - flight.at) / FLIES;
        if (s < 1) {
          const at = bow(flight.from, hook, smooth(s), 5);
          this.places.set(id, at);
          return void shown.push({ ...still, ...at, k: at.k + Math.sin(Math.PI * s) * 0.35, tilt: Math.sin(s * 9) * 0.18 * (1 - s), flies: true });
        }
        this.flights.delete(id);
        this.places.set(id, hook);
        this.heard.push(id === sight.me ? 'hungOwn' : 'hung');
      }
      // The others move up when somebody goes
      const was = this.places.get(id);
      const part = 1 - Math.exp(-this.since * 14);
      const near = was && !sight.still ? { x: was.x + (hook.x - was.x) * part, y: was.y + (hook.y - was.y) * part, k: 1 } : hook;
      this.places.set(id, near);
      const no = this.refused && !sight.still ? (time - this.refused.at) / TRIP.takes : 1;
      if (no < 1 && id === sight.me) {
        const { bar } = this.racks[this.refused!.to]!;
        const goal: Pose = { x: bar.x + bar.w / 2, y: hook.y + 2.5, k: 1.35 };
        const far = no < TRIP.bumps ? smooth(no / TRIP.bumps) : 1 - smooth((no - TRIP.bumps) / (1 - TRIP.bumps));
        return void shown.push({ ...still, ...bow(near, goal, far * TRIP.reach, 2), tilt: no < TRIP.bumps ? 0 : Math.sin((no - TRIP.bumps) * 26) * 0.3 * (1 - no), flies: true });
      }
      const swing = id === sight.me && !sight.still ? (time - this.nudged) / NUDGE.takes : 1;
      if (swing >= 0 && swing < 1) {
        const off = Math.sin(swing * Math.PI) * (1 - swing * 0.4);
        const aside = Math.sin(swing * Math.PI * 3) * NUDGE.aside * (1 - swing);
        return void shown.push({ ...still, x: near.x + aside, y: near.y + NUDGE.down * off, k: 1 + 0.35 * off, tilt: aside * 0.1, flies: true });
      }
      const rattle = this.refused?.to === door ? this.rattle : 0;
      shown.push({ ...still, ...near, x: near.x + rattle });
    });
    for (const [id, { from, at, seat }] of this.falls) {
      const s = (time - at) / FALLS;
      if (s >= 1) this.falls.delete(id);
      else {
        const to = seats.has(id) ? sight.on(id) : null;
        const pose = to ? bow(from, { ...to, k: 0.55 }, smooth(s), 1.5) : { x: from.x, y: from.y + s * s * 16, k: from.k };
        shown.push({ id, seat: to ? null : seat, ...pose, tilt: s * 0.9, back: 0, flies: true, seen: 1 - Math.max(0, s - 0.6) / 0.4 });
      }
    }
    this.tags = shown;
    if (show) this.hear(show);
  }

  /** Over our head and, once we go, before us on the way to its door. */
  private ahead({ on, me, leads }: Sight, hook: Point): Pose {
    const { x, y } = on(me) ?? { x: 55, y: 40 };
    const far = Math.max(1, Math.hypot(hook.x - x, hook.y - y - LEADS.up));
    // Until then it nods towards the door
    const way = leads === 'goes' ? LEADS.ahead : LEADS.nod * Math.max(0, Math.sin(this.time * 9));
    return { x: x + ((hook.x - x) / far) * way, y: y + LEADS.up + ((hook.y - y - LEADS.up) / far) * way, k: LEADS.k };
  }
  /** We are there, or have gone somewhere else: it flies to its hook. */
  private letGo(me: number): false {
    const from = this.places.get(me);
    this.led = null;
    if (from) this.flights.set(me, { from, at: this.time });
    this.hungOwn = this.time + FLIES;
    return false;
  }

  /** Off its hook, round and round before the display, and down to its door: ours last, and larger. */
  private inShow(id: number, seat: number, hook: Pose, { at, from, order }: Pulled, me: number): Shown {
    const t = this.time - at;
    const isOwn = id === me;
    const nth = isOwn ? order.length : order.indexOf(id);
    const share = nth / Math.max(1, order.length);
    const [leaves, goes, home] = [SHOW.leaves + share * SHOW.leavesFor, isOwn ? SHOW.own.goes : SHOW.deals + share * SHOW.dealsFor, isOwn ? SHOW.own.home : SHOW.home];
    const phase = nth * 2.4;
    const round: Pose = { x: SHUFFLE.x + Math.cos(t * 8 + phase) * 5.2, y: SHUFFLE.y + Math.sin(t * 8 + phase) * 1.1, k: 1 };
    const start = from.get(id) ?? round;
    const put = (pose: Pose, rest: { tilt?: number; back?: number; flies?: boolean } = {}): Shown => {
      this.places.set(id, pose);
      return { id, seat: t > goes && (rest.back ?? 0) < 0.5 ? seat : null, tilt: 0, back: 0, flies: true, seen: 1, ...rest, ...pose };
    };
    if (t < leaves) return put(start, { flies: false });
    const up = (t - leaves) / SHOW.flight;
    if (up < 1) return put(bow(start, round, smooth(up), 2), { back: turned(up * 1.4) });
    if (t < goes) return put(round, { back: 1, tilt: Math.sin(t * 8 + phase) * 0.12 });
    const down = (t - goes) / home;
    if (down >= 1) return put(hook, { flies: false });
    const pose = bow(round, hook, smooth(down), isOwn ? -3 : 0);
    return put({ ...pose, k: pose.k + (isOwn ? 1.5 : 0.25) * Math.sin(Math.PI * Math.min(1, down * 1.05)) }, { back: 1 - turned(down * 2.6) });
  }

  private hear({ at, order }: Pulled): void {
    const t = this.time - at;
    const rolls = Math.floor((Math.min(t, SHOW.deals) - 0.45) / 0.09);
    if (rolls > this.rolled) {
      this.rolled = rolls;
      this.heard.push('shuffled');
    }
    const landed = order.filter((_, i) => t >= SHOW.deals + (i / Math.max(1, order.length)) * SHOW.dealsFor + SHOW.home).length;
    if (landed > this.dealt) {
      this.dealt = landed;
      this.heard.push('hung');
    }
    if (!this.leading && t >= SHOW.own.goes + SHOW.own.home && this.hungOwn < at) {
      this.hungOwn = this.time;
      this.heard.push('hungOwn');
    }
  }

  /** The door that has just turned our tag away, and how much of that is still to be seen, 1..0. */
  get full(): { readonly door: number; readonly glow: number } | null {
    if (!this.refused) return null;
    const since = this.time - this.refused.at - (TRIP.takes * TRIP.bumps);
    return since >= 0 && since < 0.9 ? { door: this.refused.to, glow: 1 - since / 0.9 } : null;
  }
  /** The full rack holds against it. */
  private get rattle(): number {
    const since = this.refused ? this.time - this.refused.at - TRIP.takes * TRIP.bumps : Infinity;
    return since >= 0 && since < RATTLES ? Math.sin(since * 42) * 0.55 * (1 - since / RATTLES) : 0;
  }
  private armNow({ isStale, still, called }: Sight): number {
    const since = this.time - Math.max(this.show?.at ?? -Infinity, this.dipped);
    const { up, down, back } = SHOW.arm;
    if (since < up) return -0.12 * (since / up);
    if (since < down) return -0.12 + 1.12 * smooth((since - up) / (down - up));
    if (since < back) return 1 - smooth((since - down) / (back - down));
    // The same floors for the third time: it twitches
    const beat = this.time % 4;
    return isStale && !still && !called && beat < 0.5 ? 0.16 * Math.sin((beat / 0.5) * Math.PI * 2) * (1 - beat) : 0;
  }
}

const emptiest = (order: readonly (readonly number[])[]): number => order.reduce((least, here, i) => (here.length < order[least]!.length ? i : least), 0);
function both(a: ReadonlyMap<number, number | null>, b: ReadonlyMap<number, number | null>): [number, number | null][] {
  return [...new Set([...a.keys(), ...b.keys()])].map((id) => [id, b.get(id) ?? null]);
}
