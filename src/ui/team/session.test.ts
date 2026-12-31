import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TEAM } from '../../team/config';
import { PROTOCOL, type ClientMessage, type ServerMessage } from '../../team/protocol';
import type { Transport } from '../../team/transport';
import { Session, type Link } from './session';
import { DEAF_MS, PING_MS, WAKE_MS, createRoom, openSocket } from './socket';

class Line implements Transport {
  sent: ClientMessage[] = [];
  closed = false;
  onMessage: Transport['onMessage'] = () => {};
  onClose: Transport['onClose'] = () => {};
  send(m: ClientMessage): void { this.sent.push(m); }
  wake: () => boolean = () => true;
  close(): void { this.closed = true; }
}

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

function setup(hidden = () => false) {
  const lines: Line[] = [];
  const links: Link[] = [];
  const heard: ServerMessage[] = [];
  let key: string | null = null;
  let time = 1000;
  const session = new Session({
    connect: () => {
      const line = new Line();
      lines.push(line);
      return line;
    },
    hello: { name: 'Can', look: 'blue', watch: false }, clock: () => time, random: () => 0.5, hidden,
    loadKey: () => key, saveKey: (k) => (key = k), onLink: (l) => links.push(l), onMessage: (m) => heard.push(m),
  });
  const welcome = (line: Line, back = false): void => line.onMessage({ t: 'welcome', v: 1, now: 5000, id: 3, key: 'secret-key-1', back });
  return { session, lines, links, heard, welcome, pass: (ms: number) => { time += ms; } };
}

describe('a place in the room', () => {
  it('says hello at once and becomes the same person again after a break', () => {
    const { session, lines, links, welcome } = setup();
    session.start();
    expect(lines[0]!.sent).toEqual([{ t: 'hello', v: PROTOCOL, name: 'Can', look: 'blue', watch: false, key: null }]);
    welcome(lines[0]!);
    expect(links.at(-1)).toEqual({ state: 'open' });
    lines[0]!.onClose(null);
    expect(links.at(-1)).toEqual({ state: 'lost', tries: 1 });
    vi.advanceTimersByTime(600);
    expect(lines).toHaveLength(2);
    expect(lines[1]!.sent[0]).toMatchObject({ t: 'hello', key: 'secret-key-1' });
    welcome(lines[1]!, true);
    expect(session.link.state).toBe('open');
  });

  it('keeps the pace of a room whose clock runs slowly', () => {
    const { session, lines, pass } = setup();
    session.start();
    lines[0]!.onMessage({ t: 'welcome', v: 1, now: 5000, id: 3, key: 'secret-key-1', back: false, slow: 0.15 });
    pass(10_000);
    expect(session.now).toBeCloseTo(6500, 6);
  });

  it('waits longer and longer, but not when the network says it is back', () => {
    const { session, lines } = setup();
    session.start();
    const waits: number[] = [];
    for (let i = 0; i < 7; i++) {
      const before = lines.length;
      lines.at(-1)!.onClose(null);
      let ms = 0;
      while (lines.length === before) {
        vi.advanceTimersByTime(100);
        ms += 100;
      }
      waits.push(ms);
    }
    expect(waits).toEqual([500, 1000, 2000, 4000, 8000, 8000, 8000]);
    lines.at(-1)!.onClose(null);
    const before = lines.length;
    session.hurry();
    expect(lines).toHaveLength(before + 1);
    // Not twice for the same attempt
    session.hurry();
    expect(lines).toHaveLength(before + 1);
  });

  it('does not come back on its own after a goodbye', () => {
    const { session, lines, links } = setup();
    session.start();
    lines[0]!.onClose('version');
    expect(links.at(-1)).toEqual({ state: 'gone', why: 'version' });
    vi.advanceTimersByTime(60_000);
    session.hurry();
    expect(lines).toHaveLength(1);
    session.again({ watch: true });
    expect(lines[1]!.sent[0]).toMatchObject({ t: 'hello', watch: true });
  });

  it('remembers a new colour and role for the next hello, and sends nothing into a dead line', () => {
    const { session, lines, welcome } = setup();
    session.start();
    session.send({ t: 'emote', k: 'ok' });
    expect(lines[0]!.sent).toHaveLength(1);
    welcome(lines[0]!);
    session.send({ t: 'look', look: 'green' });
    session.send({ t: 'role', watch: true });
    lines[0]!.onClose(null);
    vi.advanceTimersByTime(600);
    expect(lines[1]!.sent[0]).toMatchObject({ look: 'green', watch: true });
  });

  it('follows the clock of the room: at once when it is ahead, slowly when it lags', () => {
    const { session, lines, pass } = setup();
    session.start();
    lines[0]!.onMessage({ t: 'lobby', now: 5000, building: 'Han', cats: true, lift: { game: 'night', nights: 3 }, doors: 1 });
    expect(session.now).toBe(5000);
    pass(1000);
    lines[0]!.onMessage({ t: 'lobby', now: 6100, building: 'Han', cats: true, lift: { game: 'night', nights: 3 }, doors: 1 });
    expect(session.now).toBe(6100);
    pass(1000);
    lines[0]!.onMessage({ t: 'lobby', now: 6900, building: 'Han', cats: true, lift: { game: 'night', nights: 3 }, doors: 1 });
    expect(session.now).toBeGreaterThan(7050);
    expect(session.now).toBeLessThan(7100);
  });

  it('starts over with the clock at every welcome, and settles quickly after it', () => {
    const { session, lines, welcome, pass } = setup();
    session.start();
    welcome(lines[0]!);
    pass(60_000);
    expect(session.now).toBe(65_000);
    // The room stood still while nobody was there
    lines[0]!.onClose(null);
    vi.advanceTimersByTime(600);
    welcome(lines[1]!, true);
    expect(session.now).toBe(5000);
    // That welcome was quick; the ones after it are half a second late, then the truth
    for (let i = 1; i <= 8; i++) {
      pass(125);
      lines[1]!.onMessage({ t: 'lobby', now: 5000 + i * 125 - 500, building: 'Han', cats: true, lift: { game: 'night', nights: 3 }, doors: 1 });
    }
    expect(Math.abs(session.now - 5500)).toBeLessThan(30);
  });

  it('gives up a line that has gone quiet in the middle of a game', () => {
    const { session, lines, links, welcome, pass } = setup();
    session.start();
    session.checkPulse(7000);
    expect(lines).toHaveLength(1);
    welcome(lines[0]!);
    pass(6000);
    session.checkPulse(7000);
    expect(links.at(-1)!.state).toBe('open');
    pass(1500);
    session.checkPulse(7000);
    expect(lines[0]!.closed).toBe(true);
    expect(links.at(-1)).toEqual({ state: 'lost', tries: 1 });
    vi.advanceTimersByTime(600);
    expect(lines).toHaveLength(2);
  });

  it('does not take our own absence for the silence of the room, and asks the line at once', () => {
    const { session, lines, links, welcome, pass } = setup();
    const woken = vi.fn(() => true);
    session.start();
    lines[0]!.wake = woken;
    welcome(lines[0]!);
    pass(3600_000);
    session.hurry();
    session.checkPulse(7000);
    expect([links.at(-1)!.state, woken.mock.calls.length]).toEqual(['open', 1]);
    pass(7000);
    session.checkPulse(7000);
    expect(links.at(-1)!.state).toBe('lost');
  });

  it('waits all the same when the room lets it in and cuts it again', () => {
    const { session, lines, welcome, pass } = setup(() => true);
    session.start();
    for (let i = 0; i < 5; i++) {
      welcome(lines.at(-1)!);
      pass(100);
      lines.at(-1)!.onClose(null);
    }
    expect(lines).toHaveLength(1);
  });

  it('comes back at once when nobody sees the page, whose timers would take a minute, and only once so', () => {
    const { session, lines, welcome, pass } = setup(() => true);
    session.start();
    welcome(lines[0]!);
    pass(60_000);
    lines[0]!.onClose(null);
    expect(lines).toHaveLength(2);
    lines[1]!.onClose(null);
    expect(lines).toHaveLength(2);
    vi.advanceTimersByTime(60_000);
    expect(lines).toHaveLength(3);
    session.close();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('is over when it is closed: no line, no timer', () => {
    const { session, lines } = setup();
    session.start();
    lines[0]!.onClose(null);
    session.close();
    vi.advanceTimersByTime(60_000);
    expect(lines).toHaveLength(1);
    expect(vi.getTimerCount()).toBe(0);
    session.again();
    expect(lines).toHaveLength(1);
  });

  it('ignores what a line says after it was given up, and what makes no sense', () => {
    const { session, lines, heard, welcome } = setup();
    session.start();
    welcome(lines[0]!);
    const old = lines[0]!.onMessage;
    lines[0]!.onClose(null);
    vi.advanceTimersByTime(600);
    old({ t: 'lobby', now: 1, building: 'Han', cats: true, lift: { game: 'night', nights: 3 }, doors: 1 });
    lines[1]!.onMessage({ t: 'night', night: 'x' } as unknown as ServerMessage);
    expect(heard.map((m) => m.t)).toEqual(['welcome']);
  });
});

class FakeSocket {
  static last: FakeSocket;
  readyState = 0;
  sent: string[] = [];
  closed = false;
  onopen: (() => void) | null = null;
  onmessage: ((e: { data: unknown }) => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor() { FakeSocket.last = this; }
  send(text: string): void { this.sent.push(text); }
  close(): void { this.closed = true; }
}
const open = () => {
  const transport = openSocket('ws://x', { create: () => new FakeSocket() as unknown as WebSocket });
  return { transport, socket: FakeSocket.last };
};

describe('the socket', () => {
  it('keeps the hello until the line is open, then pings', () => {
    const { transport, socket } = open();
    transport.send({ t: 'again' });
    expect(socket.sent).toEqual([]);
    socket.readyState = 1;
    socket.onopen!();
    expect(socket.sent).toEqual(['{"t":"again"}']);
    socket.onmessage!({ data: 'q' });
    vi.advanceTimersByTime(10_000);
    expect(socket.sent.at(-1)).toBe('p');
  });

  it('gives up a line that has gone silent, and one that never opens', () => {
    const silent = open();
    const lost = vi.fn();
    silent.transport.onClose = lost;
    silent.socket.readyState = 1;
    silent.socket.onopen!();
    vi.advanceTimersByTime(40_000);
    expect(lost).toHaveBeenCalledExactlyOnceWith(null);
    const stuck = open();
    const never = vi.fn();
    stuck.transport.onClose = never;
    vi.advanceTimersByTime(10_000);
    expect(never).toHaveBeenCalledExactlyOnceWith(null);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('passes on why the server hung up', () => {
    const { transport, socket } = open();
    const gone = vi.fn();
    transport.onClose = gone;
    for (const data of ['{"t":"bye","why":"full"}', 'rubbish', new ArrayBuffer(4)]) socket.onmessage!({ data });
    socket.onclose!();
    expect(gone).toHaveBeenCalledExactlyOnceWith('full');
  });

  it('leaves nothing behind when it is closed from here', () => {
    const { transport, socket } = open();
    transport.onClose = () => { throw new Error('not for us'); };
    transport.close();
    expect(socket.closed).toBe(true);
    expect(socket.onclose).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('a page nobody sees, whose timers come once a minute', () => {
  /** The line itself is never held back. `answers`: the room says something to every ping. */
  const covered = (answers = true, held = true) => {
    const world = { now: 0, answers, held };
    let timers: { at: number; act: () => void }[] = [];
    const socket = new FakeSocket();
    const lost = vi.fn();
    const later = (act: () => void, ms: number) => {
      const at = world.now + ms;
      const timer = { at: world.held ? Math.ceil(at / 60_000) * 60_000 : at, act };
      timers.push(timer);
      return () => void (timers = timers.filter((t) => t !== timer));
    };
    const transport = openSocket('ws://x', { create: () => socket as unknown as WebSocket, clock: () => world.now, later });
    transport.onClose = lost;
    const heardByRoom: number[] = [];
    socket.send = (text) => {
      if (text !== 'p') return;
      heardByRoom.push(world.now);
      if (world.answers) socket.onmessage?.({ data: 'q' });
    };
    socket.readyState = 1;
    socket.onopen!();
    const run = (ms: number): void => {
      const end = world.now + ms;
      for (;;) {
        const next = timers.sort((a, b) => a.at - b.at)[0];
        if (!next || next.at > end) break;
        timers.shift();
        world.now = next.at;
        next.act();
      }
      world.now = end;
    };
    /** The longest the room has heard nothing. */
    const silence = (): number => Math.max(...[...heardByRoom, world.now].map((at, i) => at - (heardByRoom[i - 1] ?? 0)));
    return { world, transport, socket, lost, run, silence, pings: heardByRoom };
  };

  it('keeps its line in the waiting room, and the room hears of it in time', () => {
    const page = covered();
    page.run(30 * 60_000);
    expect(page.lost).not.toHaveBeenCalled();
    expect(page.silence()).toBeLessThan(TEAM.limits.silentIdleMs);
  });

  it('keeps the beat in a game with what the room says', () => {
    const page = covered();
    for (let i = 0; i < 600; i++) {
      page.run(1000);
      page.socket.onmessage!({ data: '{"t":"up"}' });
    }
    expect(page.lost).not.toHaveBeenCalled();
    expect(page.silence()).toBeLessThan(PING_MS + 2000);
    expect(PING_MS + 2000).toBeLessThan(TEAM.limits.silentMs / 2);
  });

  it('gives a dead one up all the same, after it has asked once more', () => {
    const page = covered(false);
    page.run(2 * 60_000);
    expect(page.lost).not.toHaveBeenCalled();
    page.run(60_000);
    expect(page.lost).toHaveBeenCalledOnce();
    expect(page.socket.closed).toBe(true);
  });

  it('asks at once when it is seen again, and knows soon', () => {
    const page = covered();
    page.run(5 * 60_000);
    page.world.held = false;
    const before = page.pings.length;
    page.transport.wake!();
    expect(page.pings).toHaveLength(before + 1);
    page.run(2 * DEAF_MS);
    expect(page.lost).not.toHaveBeenCalled();
    page.world.answers = false;
    page.transport.wake!();
    page.run(WAKE_MS);
    expect(page.lost).toHaveBeenCalledOnce();
    page.transport.wake!();
    expect(page.lost).toHaveBeenCalledOnce();
  });

  it('lets a dead one end, however often somebody looks', () => {
    const page = covered(false, false);
    for (let i = 0; i < 8; i++) {
      page.transport.wake!();
      page.run(1200);
    }
    expect(page.lost).toHaveBeenCalledOnce();
  });

  it('asks a computer that has slept once more before it believes the silence', () => {
    const page = covered(false, false);
    page.run(PING_MS);
    // Its next beat comes two hours late
    page.world.now += 2 * 3600_000;
    page.world.answers = true;
    page.run(0);
    expect(page.lost).not.toHaveBeenCalled();
    page.run(10 * PING_MS);
    expect(page.lost).not.toHaveBeenCalled();
  });
});

describe('opening a room', () => {
  afterEach(() => vi.unstubAllGlobals());
  const answer = (body: unknown, ok = true) => vi.stubGlobal('fetch', async () => ({ ok, status: ok ? 200 : 403, json: async () => body }));
  it('takes an id of the right shape only', async () => {
    vi.useRealTimers();
    const { signal } = new AbortController();
    answer({ room: 'a'.repeat(64) });
    await expect(createRoom('http://x', 'f'.repeat(32), signal)).resolves.toBe('a'.repeat(64));
    for (const room of ['x', '../secret', 5, undefined, 'A'.repeat(64)]) {
      answer({ room });
      await expect(createRoom('http://x', 'f'.repeat(32), signal)).rejects.toThrow();
    }
    answer({ room: 'a'.repeat(64) }, false);
    await expect(createRoom('http://x', 'f'.repeat(32), signal)).rejects.toThrow('403');
  });

  it('works in browsers that cannot combine signals, and gives up on time or when told to', async () => {
    vi.stubGlobal('AbortSignal', undefined);
    const room = 'a'.repeat(64);
    answer({ room });
    await expect(createRoom('http://x', 'f'.repeat(32), new AbortController().signal)).resolves.toBe(room);
    expect(vi.getTimerCount()).toBe(0);

    vi.stubGlobal('fetch', (_: string, { signal }: RequestInit) => new Promise((_done, fail) => {
      if (signal!.aborted) fail(new Error('aborted'));
      signal!.addEventListener('abort', () => fail(new Error('aborted')));
    }));
    const slow = expect(createRoom('http://x', 'f'.repeat(32), new AbortController().signal)).rejects.toThrow('aborted');
    await vi.advanceTimersByTimeAsync(10_000);
    await slow;
    const leaving = new AbortController();
    const left = expect(createRoom('http://x', 'f'.repeat(32), leaving.signal)).rejects.toThrow('aborted');
    leaving.abort();
    await left;
    await expect(createRoom('http://x', 'f'.repeat(32), leaving.signal)).rejects.toThrow('aborted');
    expect(vi.getTimerCount()).toBe(0);
  });
});
