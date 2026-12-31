import { DurableObject } from 'cloudflare:workers';
import { dayNumber } from '../../src/meta/daily';
import { TEAM } from '../../src/team/config';
import { CLOSE_CODE, RoomHost, slowness, type Connection, type HostOptions, type SavedSeat } from '../../src/team/host';
import { encodeServer, PING, PONG } from '../../src/team/protocol';
import { isForsaken, isHolderAmong, nameOfReader, newRecord, readRecord, writeRecord, type BuildingRecord } from '../../src/team/record';
import { isDue, signOf } from '../../src/team/flag';
import { glanceOf, type Outlook } from '../../src/team/glance';
import type { Studio } from '../../src/team/lift';
import { answer, type Answer, type Question, type Visitor } from '../../src/team/studio';
import type { WordEnv } from './word-room';

export interface Env {
  readonly ROOMS: DurableObjectNamespace<RoomObject>;
  /** Separated by commas. */
  readonly ALLOWED_ORIGINS: string;
  /** Only for trying things out on one's own machine: how many days ahead of the calendar the server lives. */
  readonly DAYS_AHEAD?: string;
  /** The same, for playing slowly: 0.15 makes a second of every room take almost seven. Ignored for anybody who does not come by a local address. */
  readonly SLOW?: string;
}

/** Who is in the studio, as only the building may know it. */
export interface Guests {
  readonly people: readonly Visitor[];
  readonly live: boolean;
}
/** After a record that could not be written: twice as long every time, up to the longest. With nobody there it is given up after so many. */
const WRITE_AGAIN = { firstMs: 5_000, longestMs: 10 * 60_000, alone: 10 } as const;
const NO_GUESTS: Guests = { people: [], live: false };

/** What a socket carries through a sleep: the seat, and when it had last given a sign of life. */
interface Attachment {
  readonly seat: SavedSeat;
  readonly at: number;
  /** It came by a local address; see `slow`. */
  readonly local?: true;
}

class Line implements Connection {
  saved = '';
  constructor(
    readonly socket: WebSocket,
    private readonly ctx: DurableObjectState,
    private knownAt = 0,
  ) {}
  /** Pings are answered without this object; the runtime only notes when. */
  lastSign(): number {
    return Math.max(this.knownAt, this.ctx.getWebSocketAutoResponseTimestamp(this.socket)?.getTime() ?? 0);
  }
  /** It has said something. */
  heard(now: number): void {
    this.knownAt = now;
  }
  /** Not in Cloudflare's documentation, but in its types, and it does grow for a client that stops reading. */
  backlog(): number {
    return this.socket.bufferedAmount;
  }
  send(text: string): void {
    this.socket.send(text);
  }
  close(code: number, reason: string): void {
    // If the other side never answers, a later wake-up must not take it for somebody who is here.
    this.socket.serializeAttachment(null);
    this.socket.close(code, reason);
  }
}

export const LOCAL: ReadonlySet<string> = new Set(['localhost', '127.0.0.1', '[::1]']);
const DAY_MS = 24 * 60 * 60_000;
const RECORD = 'record';
/** There while somebody was in the studio when it spoke last. */
const STUDIO = 'studio';
/** What could not be read, for whoever wants to look into it. The first one stays. */
const UNREADABLE = 'unreadable';
const randomNumber = (): number => crypto.getRandomValues(new Uint32Array(1))[0]!;

/**
 * One building. This class only connects Cloudflare's sockets, timers and storage to a
 * `RoomHost`; the rules of the game, the limits and the question whether time has to run are
 * answered there.
 *
 * The timer is a plain setTimeout, and only set while the host asks for one: eight steps a
 * second are too many for alarms, each of which is a billed request and a written row.
 * Without a timer the object hibernates after ten seconds. That costs nothing, the sockets
 * stay open, and memory is lost; so in the lobby and on the roof every socket carries its
 * share of the room as an attachment. During a game the object never sleeps.
 *
 * An evening is over when the last one leaves. What stays is the building's record
 * (src/team/record.ts): one value in storage, read once when the object wakes up and written
 * only when a round has ended or its owner has changed something. An alarm looks every few
 * months whether anybody still plays here, and deletes everything if not.
 */
export class RoomObject extends DurableObject<WordEnv> {
  private host: RoomHost<Line> | null = null;
  /** null: there is no building here, not yet or not any more. */
  private record: BuildingRecord | null = null;
  /** The same while it is not in storage yet; how often that has failed, and when it is tried again. */
  private unwritten: BuildingRecord | null = null;
  private failures = 0;
  private writeAfter = 0;
  private readonly lines = new Map<WebSocket, Line>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  /** When the timer goes off. */
  private due = 0;
  private ticking = false;
  /** The question to the studio that is on its way. */
  private asking: Promise<readonly string[]> | null = null;
  /** Who is in the studio, as it has said last; null: it has not been asked since this object woke up. */
  private upstairs: Studio | null = null;
  /** The same with who they are, for `glance`. */
  private guests: Guests | null = null;
  /** This is `wrangler dev`: on Cloudflare no request ever has such an address. */
  private local = false;

  constructor(ctx: DurableObjectState, env: WordEnv) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(PING, PONG));
    this.record = this.load();
    this.wake();
  }

  /** Opens a building with this id. False when there is one already. */
  async create(owner: string | null): Promise<boolean> {
    if (this.record) return false;
    const record = newRecord({ dice: randomNumber(), owner, day: this.day() });
    this.keep(record);
    this.record = record;
    await this.ctx.storage.setAlarm(Date.now() + TEAM.building.unusedDays * DAY_MS);
    return true;
  }

  exists(): boolean {
    return this.record !== null;
  }

  /** From the studio of this building (word-room.ts), and from no client. Null: there is no building any more. */
  async studio(question: Question): Promise<Answer | null> {
    if (!this.record) return null;
    this.upstairs = { n: question.people.length, live: question.live === true && question.people.length > 0 };
    this.keepGuests({ people: question.people, live: this.upstairs.live });
    // First, for time passes in it, and a round may end
    this.host?.seeStudio(this.upstairs, Date.now());
    // What the room holds is the latest there is, also while it could not be written
    const before = this.host?.record ?? this.record;
    // While darts fly nobody becomes somebody else down there either (Room.mayBeSomebodyElse)
    const isLate = this.host?.phase === 'roof' && (question.errand.t === 'claim' || question.errand.t === 'unclaim');
    const { record, answer: said } = answer(before, isLate ? { ...question, errand: { t: 'look' } } : question, this.day(), this.host?.whoIsHere ?? [], Date.now(), this.host?.caller ?? null);
    if (this.host) {
      if (record !== before) this.host.adopt(record, Date.now());
      // Also when nothing is new: a writing that failed is made up for
      await this.settle();
    } else if (record !== this.record) {
      this.keep(record);
      this.record = record;
      this.unwritten = null;
    }
    return said;
  }

  /**
   * Who is here, for somebody in the town (src/team/glance.ts). Null: there is no building. It only reads: no `settle`, which
   * would start the clock of a room that sleeps, set its co-workers walking, and take a line that has died for one that lives.
   * The studio is woken only if somebody was in there when it spoke last, and this object has slept since.
   */
  async glance(): Promise<Outlook | null> {
    if (!this.record) return null;
    const { people, live } = await this.lookUpstairs();
    if (!this.record) return null;
    const { names, floors, ids } = this.host?.onShow(Date.now()) ?? { names: [], floors: 0, ids: [] };
    // On the way from one to the other somebody is in both for a moment
    const here = new Set(ids);
    const above = people.filter(({ who, former = [] }) => ![who, ...former].some((id) => here.has(id)));
    const record = this.host?.record ?? this.record;
    const everybody = [...ids, ...above.flatMap(({ who, former = [] }) => [who, ...former])];
    const flag = signOf(record.flag, everybody.length > 0 && (this.host ? this.host.isVoteDue : isDue(record.flag, this.day())) && !isHolderAmong(record, everybody));
    return { ...glanceOf(names, floors, above.map((visitor) => nameOfReader(record, visitor)), live), ...(flag ? { flag } : {}) };
  }
  private async lookUpstairs(): Promise<Guests> {
    if (this.guests) return this.guests;
    if (this.ctx.storage.kv.get(STUDIO) === undefined) return NO_GUESTS;
    try {
      const there = await this.env.WORDS.get(this.env.WORDS.idFromName(this.ctx.id.toString())).guests() as Guests;
      // It has spoken up itself in the meantime: that is newer
      if (!this.guests && this.record) this.keepGuests(there);
      return this.guests ?? there;
    } catch {
      return NO_GUESTS;
    }
  }
  /** Through a sleep only that somebody was there: who it was, the studio is asked again. */
  private keepGuests(guests: Guests): void {
    this.guests = guests;
    const { kv } = this.ctx.storage;
    const was = kv.get(STUDIO) !== undefined;
    if (guests.people.length > 0 && !was) kv.put(STUDIO, true);
    else if (guests.people.length === 0 && was) kv.delete(STUDIO);
  }

  /** Every now and then: whether anybody still needs this. */
  override async alarm(): Promise<void> {
    if (!this.record) {
      // Its time ran out while it slept: `load` has not taken it up any more, but it is still there
      if (this.ctx.storage.kv.get(RECORD) !== undefined) await this.erase();
      return;
    }
    if (this.host) return this.ctx.storage.setAlarm(Date.now() + DAY_MS);
    if (isForsaken(this.record, this.day())) return this.erase();
    const { entered, playedOn } = this.record;
    const days = (entered ? TEAM.building.emptyDays : TEAM.building.unusedDays) - (this.day() - playedOn);
    await this.ctx.storage.setAlarm(Date.now() + Math.max(1, days) * DAY_MS);
  }

  private day(): number {
    return dayNumber(Date.now()) + (Number(this.env.DAYS_AHEAD) || 0);
  }

  /** The record as it is stored; null when there is none, or when its time is over and the alarm has not come yet. */
  private load(): BuildingRecord | null {
    const { kv } = this.ctx.storage;
    const stored = kv.get(RECORD);
    if (stored === undefined) return null;
    const { record, damaged } = readRecord(stored, { dice: randomNumber(), day: this.day() });
    if (damaged) {
      console.error('the record of a building could not be read whole; the original is kept');
      if (kv.get(UNREADABLE) === undefined) kv.put(UNREADABLE, stored);
      this.keep(record);
    }
    return isForsaken(record, this.day()) ? null : record;
  }

  private keep(record: BuildingRecord): void {
    this.ctx.storage.kv.put(RECORD, writeRecord(record));
  }

  /** What has changed goes into storage; false when that has failed, or has only just failed. What the memory holds is the latest either way. */
  private write(): boolean {
    this.host?.persist((record) => (this.record = this.unwritten = record));
    if (!this.unwritten) return true;
    if (Date.now() < this.writeAfter) return false;
    try {
      this.keep(this.unwritten);
      this.unwritten = null;
      this.failures = 0;
      return true;
    } catch (error) {
      this.writeAfter = Date.now() + Math.min(WRITE_AGAIN.longestMs, WRITE_AGAIN.firstMs * 2 ** this.failures++);
      console.error(`could not write the record, ${this.failures} times now`, error);
      return false;
    }
  }

  private async erase(): Promise<void> {
    this.record = this.unwritten = null;
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
    console.log('building deleted');
  }

  override async fetch(request: Request): Promise<Response> {
    this.local ||= LOCAL.has(new URL(request.url).hostname);
    const { 0: client, 1: server } = new WebSocketPair();
    if (!this.record) {
      // Said over the line, for a page cannot see why a connection was refused
      server.accept();
      server.send(encodeServer({ t: 'bye', why: 'gone' }));
      server.close(CLOSE_CODE, 'gone');
      return new Response(null, { status: 101, webSocket: client });
    }
    this.ctx.acceptWebSocket(server);
    const line = this.lineOf(server);
    this.host ??= new RoomHost<Line>(this.options(), Date.now());
    // The host keeps the number of connections in bounds.
    this.host.open(line, Date.now());
    if (this.upstairs) this.host.seeStudio(this.upstairs, Date.now());
    else this.ctx.waitUntil(this.lookUp());
    await this.settle();
    return new Response(null, { status: 101, webSocket: client });
  }

  override async webSocketMessage(socket: WebSocket, data: string | ArrayBuffer): Promise<void> {
    const line = this.lines.get(socket);
    if (!line) return;
    // Nobody may pick the name of somebody who is upstairs in the studio, and the guest book says who is
    let now = Date.now();
    line.heard(now);
    if (this.host?.needsUpstairs(line, data, now)) {
      // One question at a time, however many wait for the answer
      this.asking ??= this.inStudio().finally(() => (this.asking = null));
      const upstairs = await this.asking;
      if (this.host) this.host.upstairs = upstairs;
      now = Date.now();
    }
    this.host?.message(line, data, now);
    if (this.host) this.host.upstairs = [];
    await this.settle();
  }

  /** The studio speaks up whenever somebody comes or goes there; only after a sleep has it to be asked. */
  private async lookUp(): Promise<void> {
    try {
      const there = await this.env.WORDS.get(this.env.WORDS.idFromName(this.ctx.id.toString())).presence();
      // It has spoken up itself in the meantime: that is newer
      this.upstairs ??= there;
    } catch {
      return;
    }
    this.host?.seeStudio(this.upstairs, Date.now());
    await this.settle();
  }
  private async inStudio(): Promise<readonly string[]> {
    try {
      return await this.env.WORDS.get(this.env.WORDS.idFromName(this.ctx.id.toString())).whoIsHere();
    } catch {
      return [];
    }
  }

  override async webSocketClose(socket: WebSocket): Promise<void> {
    socket.close();
    await this.forget(socket);
  }

  override async webSocketError(socket: WebSocket): Promise<void> {
    await this.forget(socket);
  }

  private options(): HostOptions {
    return { seed: randomNumber(), newKey: () => crypto.randomUUID(), today: () => this.day(), ...(this.local ? { slow: slowness(this.env.SLOW) } : {}), ...(this.record ? { record: this.record } : {}) };
  }

  private lineOf(socket: WebSocket, knownAt = Date.now()): Line {
    const line = new Line(socket, this.ctx, knownAt);
    this.lines.set(socket, line);
    return line;
  }

  /**
   * Memory is empty when the object has slept; whoever is still connected knows the rest.
   * A socket that has just closed is still in the list and gets its seat too: its close
   * event comes next, and then the person is away like anybody else.
   */
  private wake(): void {
    const seats = new Map<Line, SavedSeat>();
    const strangers: Line[] = [];
    for (const socket of this.ctx.getWebSockets()) {
      if (socket.readyState !== WebSocket.OPEN) continue;
      const saved = socket.deserializeAttachment() as Attachment | null;
      const line = this.lineOf(socket, saved?.at);
      if (saved?.local) this.local = true;
      if (saved?.seat) seats.set(line, saved.seat);
      else strangers.push(line);
    }
    if (this.lines.size === 0) return;
    if (!this.record) {
      // From before buildings lasted, or its time has run out while they slept in it
      for (const line of this.lines.values()) {
        line.send(encodeServer({ t: 'bye', why: 'gone' }));
        line.close(CLOSE_CODE, 'gone');
      }
      return this.lines.clear();
    }
    this.host = RoomHost.restore(this.options(), seats, Date.now());
    for (const line of strangers) this.host.open(line, Date.now());
    console.log(`room woke up with ${this.lines.size} connections`);
  }

  private async forget(socket: WebSocket): Promise<void> {
    const line = this.lines.get(socket);
    this.lines.delete(socket);
    if (line) this.host?.close(line, Date.now());
    await this.settle();
  }

  /** After everything that happens: remember what has to survive, and see whether time has to run. */
  private async settle(): Promise<void> {
    if (!this.host && !this.unwritten) return;
    if (this.host) this.remember(this.host);
    // The clock of the room goes on whatever the disk does
    const isWritten = this.write();
    const { wait, razed } = this.host ?? { wait: null, razed: false };
    if (this.host?.closed) {
      this.host = null;
      this.lines.clear();
    }
    // Trying keeps the object awake, which is paid for: not for ever when nobody is there
    const isTried = !isWritten && (this.host !== null || this.failures < WRITE_AGAIN.alone);
    this.setTimer(isTried ? Math.min(wait ?? Infinity, Math.max(0, this.writeAfter - Date.now())) : wait);
    // Moving about in the lobby sets single timers; only a running game is worth a line.
    const ticking = this.host !== null && !['lobby', 'end', 'closed'].includes(this.host.phase);
    if (ticking !== this.ticking) console.log(ticking ? 'clock started' : `clock stopped, timer ${this.timer === null ? 'off' : 'on'}`);
    this.ticking = ticking;
    if (razed) await this.erase();
  }

  /** One timer at a time, and always for the earliest moment anybody waits for. */
  private setTimer(wait: number | null): void {
    const due = wait === null ? Infinity : Date.now() + wait;
    if (this.timer !== null) {
      if (wait !== null && this.due <= due) return;
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (wait === null) return;
    this.due = due;
    this.timer = setTimeout(() => void this.tick(), wait);
  }

  private async tick(): Promise<void> {
    this.timer = null;
    this.host?.tick(Date.now());
    await this.settle();
  }

  private remember(host: RoomHost<Line>): void {
    for (const [line, seat] of host.save() ?? []) {
      const text = JSON.stringify(seat);
      if (text === line.saved) continue;
      line.saved = text;
      line.socket.serializeAttachment({ seat, at: line.lastSign(), ...(this.local ? { local: true as const } : {}) } satisfies Attachment);
    }
  }
}
