import { PING, PONG, decodeServer, encodeClient } from '../../team/protocol';
import { FAREWELLS, type Farewell } from '../../team/words';
import type { Transport } from '../../team/transport';

export const PING_MS = 10_000;
/** So long without an answer, and the line is dead whatever it says of itself. */
export const DEAF_MS = 25_000;
/** The same for somebody who has just come back to the page: a computer that slept has lost its line, and they are looking at it. */
export const WAKE_MS = 5_000;
/** A timer that comes later than this was held back, and what it finds proves nothing. */
const LATE_MS = 2_000;
const OPEN_MS = 10_000;
/** Messages for a line that is not open yet: the hello, and hardly more. */
const MAX_WAITING = 20;

export interface SocketOptions {
  readonly create?: (url: string) => WebSocket;
  /** Milliseconds that never go back. */
  readonly clock?: () => number;
  /** Returns how to call it off. */
  readonly later?: (act: () => void, ms: number) => () => void;
}

/**
 * A `Transport` over a WebSocket. What is sent before it is open waits.
 *
 * The line is dead when a question stays without an answer, not when nobody has looked for long: a page nobody sees
 * gets its timers once a minute, and one on a sleeping computer after hours. A beat that comes late asks anew and
 * leaves the verdict to the next one. What the line brings is never held back, so in a game it keeps the beat.
 */
export function openSocket(url: string, options: SocketOptions = {}): Transport {
  const clock = options.clock ?? ((): number => performance.now());
  const later = options.later ?? ((act: () => void, ms: number) => { const t = setTimeout(act, ms); return () => clearTimeout(t); });
  const socket = (options.create ?? ((u: string) => new WebSocket(u)))(url);
  let waiting: string[] = [];
  let farewell: Farewell | null = null;
  let done = false;
  /** When the question went out that nothing has answered yet; null when none is open. */
  let asked: number | null = null;
  /** How long it may stay open. */
  let patience = DEAF_MS;
  /** It has been asked once more because the timer was late. */
  let again = false;
  let pinged = clock();
  let due = 0;
  let stopBeat = (): void => {};

  const transport: Transport = {
    onMessage: () => {},
    onClose: () => {},
    send(message) {
      const text = encodeClient(message);
      if (socket.readyState === 1) socket.send(text);
      else if (socket.readyState === 0 && waiting.length < MAX_WAITING) waiting.push(text);
    },
    wake() {
      if (done || socket.readyState !== 1) return false;
      // Asked already: to ask over and over would never let it end
      if (asked !== null && patience === WAKE_MS) return false;
      ask(WAKE_MS);
      next(WAKE_MS);
      return true;
    },
    close() {
      finish();
      socket.close();
    },
  };

  /** Stops listening and all timers. Returns false if that has happened already. */
  function finish(): boolean {
    if (done) return false;
    done = true;
    waiting = [];
    stopBeat();
    stopOpening();
    socket.onopen = socket.onmessage = socket.onclose = socket.onerror = null;
    return true;
  }
  function lost(): void {
    if (!finish()) return;
    socket.close();
    transport.onClose(farewell);
  }

  function ping(): void {
    pinged = clock();
    asked ??= pinged;
    socket.send(PING);
  }
  /** From now on, and with so much time for the answer. */
  function ask(ms: number): void {
    asked = null;
    patience = ms;
    again = false;
    ping();
  }
  function next(ms = PING_MS): void {
    stopBeat();
    due = clock() + ms;
    stopBeat = later(beat, ms);
  }
  function beat(): void {
    if (asked !== null && clock() - asked >= patience) {
      if (again || clock() - due <= LATE_MS) return lost();
      ask(DEAF_MS);
      again = true;
    } else ping();
    next();
  }

  const stopOpening = later(lost, OPEN_MS);

  socket.onopen = () => {
    stopOpening();
    for (const text of waiting) socket.send(text);
    waiting = [];
    next();
  };
  socket.onmessage = ({ data }: MessageEvent) => {
    asked = null;
    again = false;
    patience = DEAF_MS;
    if (data === PONG) return;
    if (clock() - pinged >= PING_MS) ping();
    const message = decodeServer(data);
    if (!message) return;
    // The word for it comes just before the line goes down.
    if (message.t === 'bye' && Object.hasOwn(FAREWELLS, message.why)) farewell = message.why;
    transport.onMessage(message);
  };
  socket.onclose = lost;
  socket.onerror = lost;
  return transport;
}

/** Asks the server for a new building that belongs to `who`. Throws when it cannot be reached. */
export async function createRoom(http: string, who: string, signal: AbortSignal): Promise<string> {
  // By hand: `AbortSignal.any` is missing in Safari before 17.4 and Firefox before 124.
  const either = new AbortController();
  const stop = (): void => either.abort();
  const timer = setTimeout(stop, OPEN_MS);
  signal.addEventListener('abort', stop);
  if (signal.aborted) stop();
  try {
    const answer = await fetch(`${http}/rooms`, { method: 'POST', body: JSON.stringify({ who }), signal: either.signal });
    if (!answer.ok) throw new Error(`The room server answered ${answer.status}`);
    const { room } = (await answer.json()) as { room?: unknown };
    if (typeof room !== 'string' || !/^[0-9a-f]{64}$/.test(room)) throw new Error('The room server sent no room');
    return room;
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', stop);
  }
}
