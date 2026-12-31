import { PING, PONG, decodeServer, encodeClient, type ClientMessage, type Farewell, type Hello, type ServerMessage } from '../word-game/protocol';

/**
 * The line to a room of the word game: says hello, shows a sign of life, comes back after a break as the same person,
 * and knows what time it is in the room. It understands nothing of the game. docs/word-protocol.md.
 */
export type Status = 'connecting' | 'on' | 'lost' | Farewell;

export interface Wire {
  send(data: string): void;
  close(): void;
  onopen: (() => void) | null;
  onmessage: ((event: { data: unknown }) => void) | null;
  onclose: (() => void) | null;
  onerror: (() => void) | null;
}
export interface LineOptions {
  readonly url: string;
  /** What is said first, with the key of the last time or without one. */
  readonly hello: (key: string | null) => Hello;
  /** Where the key of this tab is kept. */
  readonly key: { get(): string | null; set(key: string): void };
  readonly hear: (message: ServerMessage, now: number) => void;
  readonly status: (status: Status) => void;
  readonly socket?: (url: string) => Wire;
  /** Milliseconds that never go back. */
  readonly clock?: () => number;
  /** Returns how to call it off. */
  readonly later?: (act: () => void, ms: number) => () => void;
  readonly random?: () => number;
  /** Whether nobody sees the page: its timers may then come a minute late, while what the line brings is still on time. */
  readonly hidden?: () => boolean;
}
export interface Line {
  /** False while there is nobody to hear it. */
  send(message: ClientMessage): boolean;
  /** The room's clock, as well as it is known here. */
  now(): number;
  /** The page is seen again: whatever waited for a timer happens now. */
  wake(): void;
  /** Tries again after the server has said goodbye. */
  retry(): void;
  close(): void;
}

export const PING_MS = 10_000;
/** So long without an answer, and the line is dead whatever it says of itself. */
export const DEAF_MS = 25_000;
/** A timer that comes later than this was held back, and what it finds proves nothing. */
const LATE_MS = 2_000;
/** How long to wait before the next try; the last one again and again. */
export const BACKOFF_MS = [1000, 2000, 4000, 8000] as const;

export function connect(options: LineOptions): Line {
  const socket = options.socket ?? ((url: string): Wire => new WebSocket(url) as unknown as Wire);
  const clock = options.clock ?? ((): number => performance.now());
  const later = options.later ?? ((act: () => void, ms: number) => { const t = setTimeout(act, ms); return () => clearTimeout(t); });
  const random = options.random ?? Math.random;
  const hidden = options.hidden ?? ((): boolean => false);

  let wire: Wire | null = null;
  let welcomed = false;
  /** The server has had its say: nothing is tried again by itself. */
  let over: Farewell | null = null;
  let tries = 0;
  /** When the question was asked that nothing has answered yet; null when none is open. */
  let asked: number | null = null;
  /** It has been asked once more because the timer was late. */
  let again = false;
  let pinged = 0;
  /** When the next beat should come. */
  let due = 0;
  /** The room's clock minus ours; only a lower bound, the latest message being the best one. */
  let offset = -Infinity;
  /** A new socket has not told the time yet: the old reading serves until it does, and is then forgotten. */
  let stale = false;
  let calls: (() => void)[] = [];
  const call = (act: () => void, ms: number): void => { calls.push(later(act, ms)); };
  const hush = (): void => { for (const off of calls) off(); calls = []; };

  function drop(): void {
    const old = wire;
    wire = null;
    welcomed = false;
    hush();
    if (!old) return;
    old.onopen = old.onmessage = old.onclose = old.onerror = null;
    old.close();
  }
  function lost(): void {
    drop();
    if (over) return;
    options.status('lost');
    const wait = BACKOFF_MS[Math.min(tries, BACKOFF_MS.length - 1)]!;
    // Unseen, even a second may last a minute: the first try does not wait for a timer
    const atOnce = tries++ === 0 && hidden();
    if (atOnce) open();
    else call(open, wait * (0.75 + 0.5 * random()));
  }
  function ping(): void {
    if (!wire || !welcomed) return;
    pinged = clock();
    asked ??= pinged;
    wire.send(PING);
  }
  function next(): void {
    due = clock() + PING_MS;
    call(beat, PING_MS);
  }
  /**
   * The line is dead when a question stays without an answer, not when we have not looked for long: a page nobody sees gets
   * its timers once a minute, and one on a sleeping computer after hours. Such a beat asks anew and leaves it to the next one.
   */
  function beat(): void {
    if (!wire) return;
    if (asked !== null && clock() - asked >= DEAF_MS) {
      if (again || clock() - due <= LATE_MS) { lost(); return; }
      again = true;
      asked = clock();
    }
    ping();
    next();
  }
  function open(): void {
    drop();
    stale = true;
    const fresh = socket(options.url);
    wire = fresh;
    // The first question is the hello
    asked = clock();
    again = false;
    fresh.onopen = () => fresh.send(encodeClient(options.hello(options.key.get())));
    fresh.onclose = fresh.onerror = () => { if (wire === fresh) lost(); };
    fresh.onmessage = ({ data }) => {
      if (wire !== fresh) return;
      asked = null;
      again = false;
      if (data === PONG) return;
      // What the line brings is never held back, so in a game it keeps the beat also while the timers are
      if (clock() - pinged >= PING_MS) ping();
      const message = decodeServer(data);
      if (!message) return;
      if ('now' in message) {
        offset = stale ? message.now - clock() : Math.max(offset, message.now - clock());
        stale = false;
      }
      if (message.t === 'welcome') {
        welcomed = true;
        tries = 0;
        options.key.set(message.key);
        options.status('on');
      }
      if (message.t === 'bye') {
        over = message.why;
        drop();
        options.status(message.why);
        return;
      }
      options.hear(message, clock() + offset);
    };
    next();
  }

  options.status('connecting');
  open();
  return {
    send(message) {
      if (!wire || !welcomed) return false;
      wire.send(encodeClient(message));
      return true;
    },
    now: () => clock() + (Number.isFinite(offset) ? offset : 0),
    wake() {
      if (over) return;
      if (!wire) open();
      else ping();
    },
    retry() {
      if (!over || over === 'version') return;
      over = null;
      tries = 0;
      options.status('connecting');
      open();
    },
    close() {
      over = 'idle';
      drop();
    },
  };
}
