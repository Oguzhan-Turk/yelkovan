import type { Setting } from '../engine';
import { TEAM } from './config';
import { Gate } from './gate';
import { decodeClient, encodeServer, PROTOCOL, type ServerMessage } from './protocol';
import type { BuildingRecord } from './record';
import type { Studio } from './lift';
import { Room, type SavedPerson, type SavedRoom } from './room';
import type { Farewell } from './words';

/** Reads the factor; whatever makes no sense is no factor. */
export function slowness(value: unknown): number {
  const n = Number(value);
  return n >= 0.01 && n < 1 ? n : 1;
}

/** The server's end of one connection, whatever carries it. */
export interface Connection {
  send(text: string): void;
  close(code: number, reason: string): void;
  /** Time of the last sign of life that did not come through `message`, like a ping. */
  lastSign?(): number;
  /** Characters sent that the other side has not taken yet, where that can be known. */
  backlog?(): number;
}

/** Close code for everything the room decides; `reason` is a key of `FAREWELLS`. */
export const CLOSE_CODE = 4000;
/** Close code for a line that is given up, not a person: they may come back with their key right away. */
export const RETRY_CODE = 4001;

export interface HostOptions {
  readonly seed: number;
  /** A fresh secret for a new person. Has to be impossible to guess, so it comes from outside. */
  readonly newKey: () => string;
  readonly setting?: Setting;
  /** Number of the day (src/meta/daily.ts), for the date of the gazette. */
  readonly today?: () => number;
  /** What the building remembers; without it, it is a new one. */
  readonly record?: BuildingRecord;
  /**
   * For trying things out: the room's clock runs this much slower than the one on the wall (0.15: a second takes
   * almost seven). Limits against floods and dead lines keep to the wall, for clients still send as fast as ever.
   */
  readonly slow?: number;
}

/** Everything needed to pick up one connection after a sleep. */
export interface SavedSeat {
  readonly v: number;
  readonly room: SavedRoom;
  readonly person: SavedPerson;
}

interface Seat {
  readonly gate: Gate;
  /** null until the hello. */
  person: number | null;
  /** By the host's clock. */
  readonly openedAt: number;
  /** Last message, by the clock on the wall. */
  heardAt: number;
}

/**
 * A room with its connections: reads and limits what comes in, sends out what the room has
 * to say, and knows when time has to go on. Whoever runs it calls in with the time of day:
 *
 *   open, message, close   when something happens on a connection
 *   tick                   when `wait` milliseconds are over; null means there is nothing to wait for
 */
export class RoomHost<C extends Connection = Connection> {
  private room: Room;
  private readonly seats = new Map<C, Seat>();
  /** The time of day at the last call, and all the time that has passed; the first may jump, the second does not. */
  private last: number;
  private readonly slow: number;
  private clock = 0;
  /** Room time that has not been a whole millisecond yet. */
  private owed = 0;
  private checkedAt = 0;
  /** End of the last long stall, by the clock on the wall. What was silent in it may have been us. */
  private stalledUntil = -Infinity;
  /** Since when a game runs, by the clock on the wall; null while none does. Before it a page may have been silent for longer. */
  private runningSince: number | null = null;
  /** Lines that did not take what they were sent. */
  private readonly clogged = new Set<C>();
  /** When an empty room is given up; null while somebody is there. */
  private emptyUntil: number | null = null;
  private emptySince = 0;
  /** Up to when the clock of an empty room has been set. */
  private stoodSince = 0;

  constructor(
    private readonly options: HostOptions,
    now: number,
  ) {
    this.slow = slowness(options.slow);
    this.room = new Room(options.seed, now, options.setting, options.record);
    this.supply(this.room);
    this.last = now;
  }

  /** What a room needs from outside and cannot be given in a seed. */
  private supply(room: Room): void {
    room.today = this.options.today ?? null;
    room.wall = () => this.last;
    room.newKey = this.options.newKey;
    room.slow = this.slow;
  }

  /** Nobody is left and nobody will come back; the host can be thrown away. */
  get closed(): boolean {
    return this.room.phase === 'closed';
  }
  get phase(): Room['phase'] {
    return this.room.phase;
  }
  get record(): BuildingRecord {
    return this.room.record;
  }
  /** The studio of the word game has written into the record: the room goes on with that one. */
  adopt(record: BuildingRecord, now: number): void {
    this.pass(now);
    this.room.adopt(record);
    this.flush();
  }
  /** Secret ids of everybody who is connected, for the server alone. */
  get whoIsHere(): readonly string[] {
    return this.room.whoIsHere;
  }
  /** What can be seen from the street: without whoever has not been heard of for so long that the room would let them go. Changes nothing. */
  onShow(now: number): ReturnType<Room['onShow']> {
    const silent = [...this.seats].filter(([connection, seat]) => this.isSilent(connection, seat, now, TEAM.limits.silentIdleMs)).map(([, { person }]) => person);
    return this.room.onShow((id) => !silent.includes(id));
  }
  /** Whether a vote about the flag is due, by the evening of this room. */
  get isVoteDue(): boolean {
    return this.room.isVoteDue;
  }
  /** And of those in the studio, who are just as much in the building. */
  set upstairs(ids: readonly string[]) {
    this.room.upstairs = ids;
  }
  /** The profile of whoever called the lift up to the studio last. For the studio, never for a client. */
  get caller(): string | null {
    return this.room.caller;
  }
  /** The studio says who is there now, and whether they are playing. */
  seeStudio(studio: Studio, now: number): void {
    this.pass(now);
    this.room.seeStudio(studio);
    // They are on their way down: from now on they have as long as anybody
    if (this.emptyUntil !== null && !this.room.hasStudioGuests) this.emptyUntil = this.clock + TEAM.emptyGraceMs;
    this.flush();
  }
  /** Writes the record down, if it has changed; whatever `write` throws, it is written again the next time. */
  persist(write: (record: BuildingRecord) => void): void {
    this.room.persist(write);
  }
  /**
   * Whether hearing this takes knowing who is in the studio upstairs: a claim or the guest book, by what it reads as,
   * from somebody who is still listened to. Call `message` with the same `now` when not.
   */
  needsUpstairs(connection: C, data: unknown, now: number): boolean {
    const person = this.seats.get(connection)?.person ?? null;
    const decoded = decodeClient(data);
    if (person === null || !decoded.ok || (decoded.message.t !== 'claim' && decoded.message.t !== 'book')) return false;
    this.pass(now);
    this.flush();
    return this.room.listens(person, decoded.message.t);
  }
  /** The building has been deleted, with everything in it. */
  get razed(): boolean {
    return this.room.razed;
  }
  get connections(): readonly C[] {
    return [...this.seats.keys()];
  }

  /**
   * Milliseconds until `tick` wants to be called; null when only a message can change
   * anything. Then no timer may run: an idle room has to cost nothing.
   */
  get wait(): number | null {
    if (this.closed) return null;
    const waits: number[] = [];
    // The room counts in its own time
    const inRoom = (ms: number): void => void waits.push(this.slow === 1 ? ms : Math.ceil(ms / this.slow));
    const stranger = this.strangers()[0];
    if (stranger) waits.push(stranger[1].openedAt + TEAM.limits.helloMs - this.clock);
    if (this.emptyUntil !== null) waits.push(this.emptyUntil - this.clock);
    else {
      const expiry = this.room.untilExpiry;
      if (expiry !== null) inRoom(expiry);
      if (this.room.running) inRoom(this.room.untilStep);
      else {
        if (this.room.pending) inRoom(TEAM.stepMs);
        const { untilStir } = this.room;
        if (untilStir !== null) inRoom(untilStir);
      }
      const fun = this.room.untilFun;
      if (fun !== null) inRoom(fun);
    }
    return waits.length === 0 ? null : Math.max(0, Math.min(...waits));
  }

  open(connection: C, now: number): void {
    this.pass(now);
    // Lines that say nothing must not take the places of people who do.
    const strangers = this.strangers();
    for (const [oldest] of strangers.slice(0, Math.max(0, strangers.length - TEAM.limits.strangers + 1))) this.cut(oldest, 'crowd');
    this.seats.set(connection, { gate: new Gate(this.clock), person: null, openedAt: this.clock, heardAt: now });
    this.flush();
  }

  /** Lines without a hello, oldest first. */
  private strangers(): [C, Seat][] {
    return [...this.seats].filter(([, seat]) => seat.person === null);
  }

  message(connection: C, data: unknown, now: number): void {
    const seat = this.seats.get(connection);
    if (!seat) return;
    this.pass(now);
    seat.heardAt = now;
    // Nobody else looks after the lines while no game is running, least of all before a start.
    if (!this.room.running) this.dropSilent(now);
    this.read(connection, seat, data);
    // Everything that was sent while the server was stuck comes in one go. That is no flood.
    if (now - this.stalledUntil < TEAM.limits.stallMs) seat.gate.forgive();
    if (seat.gate.exhausted) this.dismiss(connection, 'too-much');
    this.flush();
    this.sweep();
  }

  close(connection: C, now: number): void {
    const seat = this.seats.get(connection);
    if (!seat) return;
    this.pass(now);
    this.seats.delete(connection);
    if (seat.person !== null) this.room.drop(seat.person);
    this.checkEmpty();
    this.flush();
    this.sweep();
  }

  tick(now: number): void {
    this.pass(now);
    if (this.emptyUntil !== null && this.clock >= this.emptyUntil) {
      // They are only upstairs in the studio, and will be back this evening
      if (this.phase === 'lobby' && this.room.hasStudioGuests && this.clock - this.emptySince < TEAM.lift.studioMs) this.emptyUntil = this.clock + TEAM.emptyGraceMs;
      else this.room.close();
    }
    for (const [connection, { openedAt }] of this.strangers()) {
      if (this.clock - openedAt >= TEAM.limits.helloMs) this.cut(connection, 'no hello');
    }
    if (this.room.running && this.clock - this.checkedAt >= TEAM.limits.silentCheckMs) this.dropSilent(now);
    this.flush();
    this.sweep();
  }

  /** Lines that never said hello are cut together with the room. */
  private sweep(): void {
    if (this.closed) for (const connection of this.connections) this.dismiss(connection, this.room.farewell);
  }

  /** What every connection has to remember so that `restore` can bring this host back; null during a game. */
  save(): Map<C, SavedSeat> | null {
    const saved = this.room.save();
    if (!saved) return null;
    const seats = new Map<C, SavedSeat>();
    for (const [connection, { person }] of this.seats) {
      const info = person === null ? undefined : saved.people.get(person);
      if (info) seats.set(connection, { v: PROTOCOL, room: saved.room, person: info });
    }
    return seats;
  }

  static restore<C extends Connection>(options: HostOptions, seats: ReadonlyMap<C, SavedSeat>, now: number): RoomHost<C> {
    const host = new RoomHost<C>(options, now);
    // A room can sleep through a new version of the game. Its old clients have to reload.
    const current = [...seats].filter(([, { v }]) => v === PROTOCOL);
    const first = current[0]?.[1];
    if (first) host.room = Room.restore(first.room, current.map(([, s]) => s.person), now, options.setting, options.record);
    host.supply(host.room);
    for (const [connection, { v, person }] of seats) {
      host.seats.set(connection, { gate: new Gate(0), person: v === PROTOCOL ? person.id : null, openedAt: 0, heardAt: -Infinity });
      if (v !== PROTOCOL) host.dismiss(connection, 'version');
    }
    return host;
  }

  /**
   * While nobody is there the game stands still; after a stall it goes on from where it was,
   * and when the clock on the wall is set back it simply goes on.
   */
  private pass(now: number): void {
    this.live(now);
    this.runningSince = this.room.running ? (this.runningSince ?? now) : null;
  }
  private live(now: number): void {
    const ms = Math.max(0, now - this.last);
    const { wait } = this;
    if (wait !== null && ms - wait >= TEAM.limits.stallMs) this.stalledUntil = now;
    this.last = now;
    this.clock += ms;
    if (this.emptyUntil !== null) return;
    // In the room's own time, in which one step of a slow room takes longer than any stall
    const lived = this.room.running ? Math.min(ms * this.slow, TEAM.maxCatchUpMs) : ms * this.slow;
    if (this.slow === 1) return this.room.advance(lived);
    this.owed += lived;
    // A hair's breadth more, or sums of fractions would stay short of the millisecond they mean
    const whole = Math.floor(this.owed + 1e-6);
    this.owed -= whole;
    this.room.advance(whole);
  }

  private read(connection: C, seat: Seat, data: unknown): void {
    if (!seat.gate.admit(this.clock)) return;
    const decoded = decodeClient(data);
    if (!decoded.ok) {
      if (decoded.why === 'version') this.dismiss(connection, 'version');
      else if (decoded.why === 'broken') seat.gate.reject();
      return;
    }
    const { message } = decoded;
    if (message.t === 'move' && !seat.gate.admitMove(this.clock)) return;
    seat.gate.accept();
    if (seat.person !== null) return this.room.handle(seat.person, message);
    if (message.t !== 'hello') return;

    if (this.emptyUntil !== null) {
      this.room.skip((this.clock - this.stoodSince) * this.slow);
      this.stoodSince = this.clock;
    }
    // Somebody who is already here on another line continues on this one.
    const joined = this.room.join(message, this.options.newKey());
    if ('refused' in joined) return this.dismiss(connection, joined.refused);
    for (const [other, { person }] of this.seats) if (person === joined.id) this.dismiss(other, 'replaced', false);
    seat.person = joined.id;
    this.emptyUntil = null;
  }

  private dismiss(connection: C, why: Farewell, leaves = true): void {
    if (!this.seats.has(connection)) return;
    this.write(connection, encodeServer({ t: 'bye', why }));
    this.end(connection, CLOSE_CODE, why, leaves);
  }

  /** Gives up a line that does not work. Whoever is on it may try again. */
  private cut(connection: C, reason: string): void {
    this.end(connection, RETRY_CODE, reason, true);
  }

  private end(connection: C, code: number, reason: string, leaves: boolean): void {
    const person = this.seats.get(connection)?.person ?? null;
    this.seats.delete(connection);
    this.clogged.delete(connection);
    connection.close(code, reason);
    if (leaves && person !== null) this.room.drop(person);
    this.checkEmpty();
  }

  /** A phone that lost its network never says goodbye. */
  private dropSilent(now: number): void {
    this.checkedAt = this.clock;
    const limit = this.runningSince === null ? TEAM.limits.silentIdleMs : TEAM.limits.silentMs;
    for (const [connection, seat] of [...this.seats]) if (this.isSilent(connection, seat, now, limit)) this.cut(connection, 'silent');
  }
  private isSilent(connection: C, { person, heardAt }: Seat, now: number, limit: number): boolean {
    // What does not tell about its pings is trusted to report its own end.
    if (person === null || !connection.lastSign) return false;
    return now - Math.max(heardAt, connection.lastSign(), this.stalledUntil, this.runningSince ?? -Infinity) >= limit;
  }

  /** The first to leave an empty room behind may only have hit a hole in the network. */
  private checkEmpty(): void {
    if (this.closed || this.emptyUntil !== null || this.room.connected > 0) return;
    this.emptySince = this.stoodSince = this.clock;
    this.emptyUntil = this.clock + TEAM.emptyGraceMs;
  }

  /** Sends what the room has to say. Cutting a line can give it more to say, so it goes round. */
  private flush(): void {
    for (;;) {
      const lines = new Map<number, C>();
      for (const [connection, { person }] of this.seats) if (person !== null) lines.set(person, connection);
      for (const { id, why } of this.room.takeDismissed()) {
        const connection = lines.get(id);
        if (connection) this.dismiss(connection, why);
      }
      const waiting = this.room.takeOutbox();
      if (waiting.length === 0 && this.clogged.size === 0) return;
      for (const { to, message } of waiting) this.deliver(to, message, lines);
      for (const connection of [...this.clogged]) this.cut(connection, 'too slow');
    }
  }

  private deliver(to: readonly number[], message: ServerMessage, lines: ReadonlyMap<number, C>): void {
    // Written once, however many read it.
    const text = encodeServer(message);
    for (const id of to) {
      const connection = lines.get(id);
      if (connection) this.write(connection, text);
    }
  }

  /** A line that breaks while it is written to will report its end on its own. */
  private write(connection: C, text: string): void {
    try {
      connection.send(text);
      if ((connection.backlog?.() ?? 0) > TEAM.limits.backlog && this.seats.has(connection)) this.clogged.add(connection);
    } catch {
      // Nothing to do: `close` follows.
    }
  }
}
