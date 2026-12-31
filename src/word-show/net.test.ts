import { describe, expect, it } from 'vitest';
import { PING, PONG, WORD_PROTOCOL, encodeServer, type ServerMessage } from '../word-game/protocol';
import { BACKOFF_MS, DEAF_MS, PING_MS, connect, type Status, type Wire } from './net';

class Fake implements Wire {
  readonly sent: string[] = [];
  closed = false;
  onopen: Wire['onopen'] = null;
  onmessage: Wire['onmessage'] = null;
  onclose: Wire['onclose'] = null;
  onerror: Wire['onerror'] = null;
  send(data: string): void {
    this.sent.push(data);
  }
  close(): void {
    this.closed = true;
  }
  say(message: ServerMessage): void {
    this.onmessage?.({ data: encodeServer(message) });
  }
}

/** `held`: a page nobody sees, whose timers come only at full minutes. The line itself is not held back. */
function setup(key: string | null = null, held = false) {
  let now = 0;
  let timers: { at: number; act: () => void }[] = [];
  const wires: Fake[] = [];
  const statuses: Status[] = [];
  const heard: [ServerMessage['t'], number][] = [];
  let kept = key;
  const line = connect({
    url: 'ws://there',
    hello: (k) => ({ t: 'hello', v: WORD_PROTOCOL, name: 'Naz', look: 'blue', key: k }),
    key: { get: () => kept, set: (k) => (kept = k) },
    hear: (m, at) => heard.push([m.t, at]),
    status: (s) => statuses.push(s),
    socket: () => {
      const wire = new Fake();
      wires.push(wire);
      return wire;
    },
    clock: () => now,
    later: (act, ms) => {
      const at = now + ms;
      const timer = { at: held ? Math.ceil(at / 60_000) * 60_000 : at, act };
      timers.push(timer);
      return () => (timers = timers.filter((t) => t !== timer));
    },
    random: () => 0.5,
    hidden: () => held,
  });
  const run = (ms: number): void => {
    const end = now + ms;
    for (;;) {
      const next = timers.sort((a, b) => a.at - b.at)[0];
      if (!next || next.at > end) break;
      timers.shift();
      now = next.at;
      next.act();
    }
    now = end;
  };
  const wire = (): Fake => wires.at(-1)!;
  /** Lets time pass with a room that answers every ping at once. */
  const answered = (ms: number): void => {
    const w = wire();
    const { send } = w;
    w.send = (data) => { send.call(w, data); if (data === PING) w.onmessage?.({ data: PONG }); };
    run(ms);
  };
  const welcome = (at = 50_000): void => {
    wire().onopen?.();
    wire().say({ t: 'welcome', v: WORD_PROTOCOL, now: at, id: 3, key: 'the-key-of-three', back: false });
  };
  return { line, wires, wire, answered, welcome, statuses, heard, run, kept: () => kept, now: () => now };
}

describe('the line to the room', () => {
  it('says hello, keeps the key, and counts in the time of the room', () => {
    const t = setup();
    expect(t.line.send({ t: 'start' })).toBe(false);
    t.welcome(50_000);
    expect(JSON.parse(t.wire().sent[0]!)).toEqual({ t: 'hello', v: WORD_PROTOCOL, name: 'Naz', look: 'blue', key: null });
    expect(t.kept()).toBe('the-key-of-three');
    expect(t.statuses).toEqual(['connecting', 'on']);
    t.run(2000);
    expect(t.line.now()).toBe(52_000);
    // A message that was long on its way does not set the clock back
    t.wire().say({ t: 'g', now: 51_000, set: {} });
    expect(t.line.now()).toBe(52_000);
    expect(t.heard.at(-1)).toEqual(['g', 52_000]);
    expect(t.line.send({ t: 'start' })).toBe(true);
  });

  it('shows a sign of life every ten seconds', () => {
    const t = setup();
    t.welcome();
    for (let i = 0; i < 3; i++) {
      t.run(PING_MS);
      t.wire().onmessage?.({ data: PONG });
    }
    expect(t.wire().sent.filter((s) => s === PING)).toHaveLength(3);
    expect(t.statuses.at(-1)).toBe('on');
  });

  it('comes back with its key, waiting longer each time', () => {
    const t = setup();
    t.welcome();
    t.wire().onclose?.();
    expect(t.statuses.at(-1)).toBe('lost');
    for (const wait of [...BACKOFF_MS, BACKOFF_MS.at(-1)!]) {
      const before = t.wires.length;
      t.run(wait - 1);
      expect(t.wires).toHaveLength(before);
      t.run(1);
      expect(t.wires).toHaveLength(before + 1);
      t.wire().onerror?.();
    }
    t.run(8000);
    t.wire().onopen?.();
    expect(JSON.parse(t.wire().sent[0]!).key).toBe('the-key-of-three');
    t.welcome();
    t.wire().onclose?.();
    t.run(1000);
    // Once it was welcomed it starts again with the short wait
    expect(t.wire().onopen).not.toBeNull();
    expect(t.wires.length).toBeGreaterThan(7);
  });

  it('gives up a line that says nothing', () => {
    const t = setup();
    t.welcome();
    const first = t.wire();
    // The first question goes out after ten seconds, and has so long to be answered
    t.run(DEAF_MS + 2 * PING_MS);
    expect(first.closed).toBe(true);
    expect(t.statuses).toContain('lost');
  });

  it('keeps the line of a page nobody sees, whose timers come once a minute', () => {
    const t = setup(null, true);
    t.welcome();
    t.answered(20 * 60_000);
    expect(t.wires).toHaveLength(1);
    expect(t.statuses).toEqual(['connecting', 'on']);
    // The room cuts whoever is silent for 75 seconds
    expect(t.wire().sent.filter((s) => s === PING).length).toBeGreaterThanOrEqual(19);
  });
  it('and gives it up all the same when it is dead: asked once more, and again no answer', () => {
    const t = setup(null, true);
    t.welcome();
    t.run(2 * 60_000);
    expect(t.wires).toHaveLength(1);
    t.run(60_000);
    expect(t.wires[0]!.closed).toBe(true);
    // The next one does not wait for a timer
    expect(t.wires).toHaveLength(2);
    t.wire().onerror?.();
    expect(t.wires).toHaveLength(2);
    t.run(60_000);
    expect(t.wires).toHaveLength(3);
  });
  it('keeps the beat with what the room says while the timers are held back', () => {
    const t = setup(null, true);
    t.welcome();
    const pings = (): number => t.wire().sent.filter((s) => s === PING).length;
    const before = pings();
    for (let i = 0; i < 5; i++) { t.run(PING_MS); t.wire().say({ t: 'no' }); }
    expect(pings()).toBe(before + 5);
  });
  it('asks at once when the page is seen again, and does not wait to come back', () => {
    const t = setup(null, true);
    t.welcome();
    const pings = t.wire().sent.length;
    t.run(5000);
    t.line.wake();
    expect(t.wire().sent.slice(pings)).toEqual([PING]);
    t.wire().onclose?.();
    t.wire().onerror?.();
    expect(t.wires).toHaveLength(2);
    t.line.wake();
    expect(t.wires).toHaveLength(3);
    t.welcome();
    t.wire().say({ t: 'bye', why: 'idle' });
    t.line.wake();
    expect(t.wires).toHaveLength(3);
  });

  it('keeps the time of the room while it comes back, until the room tells it anew', () => {
    const t = setup();
    t.welcome(50_000);
    t.run(2000);
    t.wire().onclose?.();
    expect(t.line.now()).toBe(52_000);
    // The new socket is there and has not said anything yet
    t.run(1000);
    expect(t.wires).toHaveLength(2);
    expect(t.line.now()).toBe(53_000);
    // What it tells is taken as it is, also where it is less than before
    t.welcome(40_000);
    expect(t.line.now()).toBe(40_000);
  });

  it('stays away after a goodbye until somebody asks', () => {
    const t = setup();
    t.welcome();
    t.wire().say({ t: 'bye', why: 'idle' });
    expect(t.statuses.at(-1)).toBe('idle');
    t.run(60_000);
    expect(t.wires).toHaveLength(1);
    expect(t.heard.map((h) => h[0])).not.toContain('bye');
    t.line.retry();
    expect(t.wires).toHaveLength(2);
    t.welcome();
    expect(t.statuses.at(-1)).toBe('on');
  });

  it('does not try again when the page is too old', () => {
    const t = setup();
    t.wire().onopen?.();
    t.wire().say({ t: 'bye', why: 'version' });
    t.line.retry();
    t.run(60_000);
    expect(t.wires).toHaveLength(1);
  });
});
