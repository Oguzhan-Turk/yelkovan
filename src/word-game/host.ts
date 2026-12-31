import { Bucket, Gate } from '../team/gate';
import { TEAM } from '../team/config';
import { CLOSE_CODE, RETRY_CODE, type Connection } from '../team/host';
import type { Answer, Errand, Visitor } from '../team/studio';
import { WORD_ROOM } from './config';
import { RETRY_MS } from './courier';
import { PING, PONG, WORD_PROTOCOL, decodeClient, encodeServer, type ClientMessage, type Farewell, type ServerMessage } from './protocol';
import { WordRoom, type Dice } from './room';
import type { Id } from './rules';
import { view, type View } from './view';

export { CLOSE_CODE, RETRY_CODE, type Connection };

export interface WordHostOptions extends Dice {
  /** Every word there is (content/word-list.ts). */
  readonly list: readonly string[];
  /** A fresh secret for a new person, impossible to guess. */
  readonly newKey: () => string;
  /** The building this studio belongs to: takes what there is for it, and answers in `hear` when it can. Left out: a room of its own. */
  readonly building?: (errand: Errand) => void;
  /** On one's own machine: a script may say that it is one. */
  readonly local?: boolean;
}
/** What is never answered with a "no". */
const QUIET: ReadonlySet<ClientMessage['t']> = new Set(['hold', 'unhold', 'stroke', 'drawn']);
interface Seat {
  readonly gate: Gate;
  /** For signs of life, which are answered whatever else is refused. */
  readonly pings: Bucket;
  /** Null until the hello. */
  person: Id | null;
  heardAt: number;
  readonly openedAt: number;
  /** What this line has been told, as text: the room, and field by field its own view of the game. */
  room: string;
  game: unknown;
  fields: Map<string, { readonly value: unknown; readonly text: string }>;
  /** The list of names, as text; empty when they have never had one. */
  names: string;
}

/**
 * The room of the word game with its connections: reads and limits what comes in, and tells every line what its own person may
 * know, whenever that has changed. Whoever runs it calls in with the time of day, and calls `tick` when `wait`
 * milliseconds are over. Everything that leaves goes through `write`, and of a game nothing but `view` ever does.
 */
export class WordHost<C extends Connection = Connection> {
  private readonly room: WordRoom;
  private readonly seats = new Map<C, Seat>();
  /** The time of day may jump; the clock that everything here is counted by never goes back. */
  private last: number;
  private clock = 0;
  /** Somebody has done something. */
  private busyAt = 0;
  private emptySince: number | null = 0;
  /** What the building has said last, and who it knew of then. */
  private known: Answer | null = null;
  private asked = '';
  /** The building has not answered: when it is asked again, and how often it has been already. */
  private askAgain: number | null = null;
  private unanswered = 0;
  /** Whoever waits for an answer about a name. */
  private readonly picking = new Set<string>();
  /** What everybody may still ask about names. */
  private readonly picks = new Map<Id, Bucket>();
  /** Games on their way to the building, by the id they were given. */
  private readonly games = new Map<string, number>();

  constructor(
    private readonly options: WordHostOptions,
    now: number,
  ) {
    this.room = new WordRoom(options.list, options);
    this.last = now;
  }

  /** Nobody is here and nobody has come back: it can be thrown away. */
  get closed(): boolean {
    return this.seats.size === 0 && this.emptySince !== null && this.clock >= this.emptySince + TEAM.emptyGraceMs;
  }

  /** Milliseconds until `tick` has something to do. */
  get wait(): number {
    const { due } = this.room;
    const moments = [...this.seats.values()].map((s) => (s.person === null ? s.openedAt + TEAM.limits.helloMs : s.heardAt + WORD_ROOM.silentMs));
    if (due !== null) moments.push(due);
    if (this.askAgain !== null) moments.push(this.askAgain);
    if (this.emptySince === null) moments.push(this.busyAt + WORD_ROOM.idleMs);
    else if (this.seats.size === 0) moments.push(this.emptySince + TEAM.emptyGraceMs);
    return Math.max(0, Math.min(...moments) - this.clock);
  }

  open(connection: C, now: number): void {
    this.pass(now);
    // Lines that say nothing must not take the places of people who do
    const strangers = [...this.seats].filter(([, s]) => s.person === null);
    for (const [oldest] of strangers.slice(0, Math.max(0, strangers.length - TEAM.limits.strangers + 1))) this.end(oldest, RETRY_CODE, 'crowd');
    this.seats.set(connection, { gate: new Gate(this.clock), pings: new Bucket(1, 10, this.clock), person: null, heardAt: this.clock, openedAt: this.clock, room: '', game: null, fields: new Map(), names: '' });
    this.flush();
  }

  message(connection: C, data: unknown, now: number): void {
    const seat = this.seats.get(connection);
    if (!seat) return;
    this.pass(now);
    // What was due is told first: whoever was too late has to see it like everybody else
    this.flush();
    if (this.seats.get(connection) !== seat) return;
    seat.heardAt = this.clock;
    if (data === PING) {
      if (seat.pings.take(this.clock)) this.write(connection, PONG);
      else seat.gate.reject();
    } else this.read(connection, seat, data);
    if (seat.gate.exhausted) this.dismiss(connection, 'too-much');
    this.flush();
  }

  close(connection: C, now: number): void {
    if (!this.seats.has(connection)) return;
    this.pass(now);
    this.forget(connection);
    this.flush();
  }

  tick(now: number): void {
    this.pass(now);
    for (const [connection, s] of [...this.seats]) {
      if (s.person === null ? this.clock >= s.openedAt + TEAM.limits.helloMs : this.clock >= s.heardAt + WORD_ROOM.silentMs) this.end(connection, RETRY_CODE, 'silent');
    }
    if (this.clock >= this.busyAt + WORD_ROOM.idleMs) for (const connection of [...this.seats.keys()]) this.dismiss(connection, 'idle');
    this.flush();
  }

  /** Everybody with a profile who is here: for the building, never for a client. */
  get visitors(): readonly Visitor[] {
    return this.room.visitors().map(({ id: _, ...visitor }) => visitor);
  }
  /** The day on which this evening began, by the building's count. */
  get evening(): number | null {
    return this.known?.evening ?? null;
  }
  /** Whether a game runs: for the lamp by the lift. */
  get isPlaying(): boolean {
    return this.room.running;
  }
  /** The building's answer. Null: it cannot be reached, or is gone; the game goes on without it. */
  hear(errand: Errand, answer: Answer | null, now: number): void {
    this.pass(now);
    if (!answer && errand.t === 'look') this.askAgain = this.clock + (RETRY_MS[this.unanswered++] ?? RETRY_MS.at(-1)!);
    if (answer) {
      this.askAgain = null;
      this.unanswered = 0;
      this.known = { ...answer, evening: this.known?.evening ?? answer.evening };
      for (const { id, who } of this.room.visitors()) {
        const mine = answer.known.find((k) => k.who === who);
        this.room.setStreak(id, mine?.streak ?? 0);
        if (mine?.face !== undefined) this.room.setFace(id, mine.face);
      }
      if (answer.draw) this.room.setDraw(answer.draw);
      this.room.setPace(answer.pace);
      if (answer.caller) this.room.setCaller(answer.caller);
    }
    if (errand.t === 'claim' || errand.t === 'unclaim') {
      this.picking.delete(errand.by.who);
      const did = errand.t === 'claim' ? answer?.name : answer?.undone;
      for (const { id, who } of this.room.visitors()) {
        if (who !== errand.by.who) continue;
        if (did) this.room.call(id, errand.t === 'claim' ? answer!.name! : null);
        else for (const [connection, s] of this.seats) if (s.person === id) this.tell(connection, { t: 'no' });
      }
    }
    if (errand.t === 'game') {
      const count = this.games.get(errand.game.id);
      this.games.delete(errand.game.id);
      if (count !== undefined && answer?.line) this.room.sign(count, answer.line);
    }
    this.flush();
  }
  /** What the building has to hear: games that are over, who is here by now, and whether they play. */
  private report(): void {
    const finished = this.room.takeFinished();
    const drawn = this.room.takeDrawn();
    const { building } = this.options;
    if (!building) return;
    if (drawn) building({ t: 'drawn', ...drawn });
    for (const { count, tally, people } of finished) {
      const id = this.options.newKey();
      this.games.set(id, count);
      building({ t: 'game', game: { id, tally, people }, at: this.clock });
    }
    const here = JSON.stringify([this.visitors, this.isPlaying]);
    const again = this.askAgain !== null && this.clock >= this.askAgain;
    if (here === this.asked && !again) return;
    this.asked = here;
    this.askAgain = null;
    // Also right behind a game, which says the same but may have to wait for longer than this
    building({ t: 'look' });
  }
  /** Somebody says who they are, or takes it back. False when there is nobody to ask. */
  private pick(id: Id, message: Extract<ClientMessage, { t: 'claim' | 'unclaim' }>): boolean {
    const by = this.room.visitors().find((v) => v.id === id);
    if (!by || !this.options.building || this.picking.has(by.who)) return false;
    const { perSecond, burst } = TEAM.limits.picks;
    const left = this.picks.get(id) ?? new Bucket(perSecond, burst, this.clock);
    this.picks.set(id, left);
    if (!left.take(this.clock)) return false;
    this.picking.add(by.who);
    const visitor: Visitor = { who: by.who, former: by.former };
    this.options.building(message.t === 'claim' ? { t: 'claim', by: visitor, n: message.n } : { t: 'unclaim', by: visitor });
    return true;
  }

  private pass(now: number): void {
    const ms = Math.max(0, now - this.last);
    // Stuck ourselves, or put to sleep: whatever was silent then may have been us
    if (ms - this.wait >= TEAM.limits.stallMs) for (const s of this.seats.values()) s.heardAt = this.clock + ms;
    this.last = now;
    this.clock += ms;
    this.room.advance(this.clock);
  }

  private read(connection: C, seat: Seat, data: unknown): void {
    if (!seat.gate.admit(this.clock)) return;
    const decoded = decodeClient(data);
    if (!decoded.ok) {
      if (decoded.why === 'version') this.dismiss(connection, 'version');
      else seat.gate.reject();
      return;
    }
    const { message } = decoded;
    if (seat.person !== null) {
      // Somebody of this line, whatever the message says; a second hello is nothing
      const done = message.t === 'claim' || message.t === 'unclaim' ? this.pick(seat.person, message) : message.t !== 'hello' && this.room.handle(seat.person, message, this.clock);
      if (done) {
        seat.gate.accept();
        this.busyAt = this.clock;
        // Whoever holds a card hears what comes of it when they open it, and nothing before; a line may cross the end of its paper
      } else if (!QUIET.has(message.t)) this.tell(connection, { t: 'no' });
      return;
    }
    if (message.t !== 'hello') return void seat.gate.reject();
    const { bot, ...hello } = message;
    const joined = this.room.join(bot && this.options.local ? message : hello, this.options.newKey(), this.clock);
    if (!joined) return this.dismiss(connection, 'full');
    // On another line until now: they go on here, and have never been away
    for (const [older, s] of [...this.seats]) if (s.person === joined.id) { s.person = null; this.dismiss(older, 'replaced'); }
    seat.person = joined.id;
    this.busyAt = this.clock;
    this.emptySince = null;
    this.tell(connection, { t: 'welcome', v: WORD_PROTOCOL, now: this.clock, ...joined });
  }

  /** Tells every line what is new for its person. A line that breaks meanwhile is news for the others, so it goes round. */
  private flush(): void {
    for (let before = -1; before !== this.seats.size;) {
      before = this.seats.size;
      this.tellAll();
    }
    this.report();
  }
  private tellAll(): void {
    const room = encodeServer({ t: 'room', ...this.room.info() });
    const { game } = this.room;
    for (const [connection, seat] of [...this.seats]) {
      if (seat.person === null) continue;
      if (seat.room !== room) { seat.room = room; this.write(connection, room); }
      this.tellNames(connection, seat);
      if (!game || !this.seats.has(connection)) continue;
      const own = view(game, seat.person);
      const isNew = seat.game !== game.words;
      if (isNew) { seat.game = game.words; seat.fields = new Map(); }
      const set: Partial<Record<keyof View, unknown>> = {};
      for (const [field, value] of Object.entries(own) as [keyof View, unknown][]) {
        const told = seat.fields.get(field);
        // The rules never change anything in place: the very same object says the very same, and a game full of papers is long
        if (told && told.value === value) continue;
        const text = JSON.stringify(value);
        seat.fields.set(field, { value, text });
        if (told?.text === text) continue;
        set[field] = value;
      }
      if (isNew) this.tell(connection, { t: 'game', now: this.clock, view: own });
      else if (Object.keys(set).length) this.tell(connection, { t: 'g', now: this.clock, set: set as Partial<View> });
    }
  }
  private tellNames(connection: C, seat: Seat): void {
    const who = this.known && this.room.visitors().find((v) => v.id === seat.person)?.who;
    const mine = who && this.known!.known.find((k) => k.who === who);
    // Whoever has never had a list hears nothing of there being one
    if (!mine || (!mine.isStranger && mine.claimed === null && seat.names === '')) return;
    const text = encodeServer({ t: 'names', rows: mine.isStranger ? this.known!.names : [], ...(mine.claimed === null ? {} : { claimed: mine.claimed }) });
    if (text === seat.names) return;
    seat.names = text;
    this.write(connection, text);
  }
  private tell(connection: C, message: ServerMessage): void {
    this.write(connection, encodeServer(message));
  }

  private dismiss(connection: C, why: Farewell): void {
    if (!this.seats.has(connection)) return;
    this.tell(connection, { t: 'bye', why });
    this.end(connection, CLOSE_CODE, why);
  }
  private end(connection: C, code: number, reason: string): void {
    this.forget(connection);
    connection.close(code, reason);
  }
  private forget(connection: C): void {
    const person = this.seats.get(connection)?.person ?? null;
    this.seats.delete(connection);
    if (person !== null) this.room.drop(person, this.clock);
    if (this.room.connected === 0) this.emptySince ??= this.clock;
  }

  /** A line that breaks while it is written to reports its end on its own; one that does not read is given up. */
  private write(connection: C, text: string): void {
    try {
      connection.send(text);
    } catch {
      return;
    }
    if (this.seats.has(connection) && (connection.backlog?.() ?? 0) > TEAM.limits.backlog) this.end(connection, RETRY_CODE, 'too slow');
  }
}
