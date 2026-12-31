import { describe, expect, it } from 'vitest';
import { TEAM } from './config';
import { RETRY_CODE, RoomHost, slowness, type Connection } from './host';
import { encodeClient, PROTOCOL, type ClientMessage } from './protocol';
import { Party } from './testing';
import { MemoryNetwork } from './transport';
import { COUNT_MS, calling } from './testing';

class Line implements Connection {
  readonly got: Record<string, unknown>[] = [];
  closed: string | null = null;
  code = 0;
  /** Set for lines that tell about their pings, or about what they have not sent yet. */
  lastSign?: () => number;
  backlog?: () => number;
  send(text: string): void {
    this.got.push(JSON.parse(text) as Record<string, unknown>);
  }
  close(code: number, reason: string): void {
    this.closed = reason;
    this.code = code;
  }
  count(t: string): number {
    return this.got.filter((m) => m['t'] === t).length;
  }
}

const hello = (extra: Partial<Extract<ClientMessage, { t: 'hello' }>> = {}): string =>
  encodeClient({ t: 'hello', v: PROTOCOL, name: 'Ada', look: 'blue', watch: false, key: null, ...extra });

function setUp(players: number): { host: RoomHost<Line>; lines: Line[] } {
  let keys = 0;
  const host = new RoomHost<Line>({ seed: 1, newKey: () => `test-key-${++keys}` }, 0);
  const lines = Array.from({ length: players }, () => new Line());
  for (const line of lines) {
    host.open(line, 0);
    host.message(line, hello(), 0);
  }
  return { host, lines };
}
/** Calls `tick` as often as the host asks for it, up to a moment. Returns how often that was. */
function run(host: RoomHost<Line>, from: number, to: number): number {
  let now = from;
  let ticks = 0;
  for (let wait; (wait = host.wait) !== null && now + wait <= to; ticks++) {
    if (ticks > 200_000) throw new Error('The host keeps asking for ticks that change nothing');
    now += wait;
    host.tick(now);
  }
  return ticks;
}

/** Calls the lift, and lets it count. */
function begin(host: RoomHost<Line>, line: Line, nights: number, now: number): void {
  for (const m of calling(nights)) host.message(line, encodeClient(m), now);
  host.tick(now + COUNT_MS);
}

describe('limits', () => {
  it('refuses the 21st player and says why', () => {
    const { host, lines } = setUp(TEAM.maxPlayers);
    expect(lines.every((l) => l.count('welcome') === 1)).toBe(true);
    const late = new Line();
    host.open(late, 0);
    host.message(late, hello(), 0);
    expect(late.got).toEqual([{ t: 'bye', why: 'full' }]);
    expect(late.closed).toBe('full');
  });

  it('tells another version of the game to reload', () => {
    const { host } = setUp(1);
    const old = new Line();
    host.open(old, 0);
    host.message(old, JSON.stringify({ t: 'hello', v: PROTOCOL + 1 }), 0);
    expect(old.got).toEqual([{ t: 'bye', why: 'version' }]);
    expect(old.closed).toBe('version');
  });

  it('listens to nobody who has not said hello', () => {
    const { host } = setUp(1);
    const rude = new Line();
    host.open(rude, 0);
    begin(host, rude, 3, 0);
    expect(rude.got).toEqual([]);
    expect(host.phase).toBe('lobby');
  });

  it('drops messages that are too large, too many or not text', () => {
    const { host, lines } = setUp(2);
    const [line] = lines as [Line];
    const before = host.phase;
    host.message(line, `{"t":"start","nights":3,"choose":false,"pad":"${'x'.repeat(TEAM.limits.messageLength)}"}`, 0);
    host.message(line, new ArrayBuffer(16), 0);
    expect(host.phase).toBe(before);

    // A burst goes through, what comes on top does not: the start is never read.
    for (let i = 0; i < TEAM.limits.messages.burst + 5; i++) host.message(line, encodeClient({ t: 'look', look: 'blue' }), 0);
    begin(host, line, 3, 0);
    expect(host.phase).toBe('lobby');
    // A moment later the same line is heard again.
    begin(host, line, 3, 1000);
    expect(host.phase).toBe('draw');
  });

  it('cuts the line of a flood, and the others play on', () => {
    const { host, lines } = setUp(3);
    const [line, other] = lines as [Line, Line];
    for (let i = 0; i < 400; i++) host.message(line, 'x'.repeat(i), 0);
    expect(line.closed).toBe('too-much');
    expect(other.closed).toBeNull();
    expect(host.connections).toHaveLength(2);
  });

  it('takes fewer moves than other messages', () => {
    const { host, lines } = setUp(2);
    run(host, 0, 1000);
    // Tiny steps, so only the number of messages can hold them back.
    for (let i = 1; i <= TEAM.limits.moves.burst + 8; i++) host.message(lines[0]!, encodeClient({ t: 'move', x: 50 + i / 10, y: 60, w: true }), 1000);
    run(host, 1000, 2000);
    const dots = (lines[1]!.got.filter((m) => m['t'] === 's' && 'p' in m).at(-1) as { p: number[][] }).p;
    expect(dots.find((d) => d[0] === 1)![1]).toBeCloseTo(50 + TEAM.limits.moves.burst / 10, 5);
  });

  it('never cuts an honest client that walks all the time', () => {
    const { host, lines } = setUp(1);
    for (let now = 0; now < 120_000; now += 125) {
      host.message(lines[0]!, encodeClient({ t: 'move', x: 40 + (now % 20), y: 60, w: true }), now);
    }
    expect(lines[0]!.closed).toBeNull();
  });
});

describe('lines that say nothing', () => {
  it('get ten seconds for a hello', () => {
    const { host } = setUp(1);
    run(host, 0, 1000);
    const mute = new Line();
    host.open(mute, 1000);
    run(host, 1000, 1000 + TEAM.limits.helloMs - 1);
    expect(mute.closed).toBeNull();
    run(host, 1000, 1000 + TEAM.limits.helloMs);
    expect(mute.code).toBe(RETRY_CODE);
    expect(host.wait).toBeNull();
  });

  it('cannot keep people out, however many there are', () => {
    const { host } = setUp(1);
    const mutes = Array.from({ length: 60 }, () => new Line());
    for (const line of mutes) host.open(line, 0);
    expect(mutes.filter((l) => l.closed === null)).toEqual(mutes.slice(-TEAM.limits.strangers));
    const honest = new Line();
    host.open(honest, 0);
    host.message(honest, hello(), 0);
    expect(honest.count('welcome')).toBe(1);
    expect(host.connections).toHaveLength(1 + 1 + TEAM.limits.strangers - 1);
  });
});

describe('dead lines', () => {
  it('do not keep a lobby or a roof waiting for its host', () => {
    const { host, lines } = setUp(4);
    const [dead, ...others] = lines as [Line, Line, Line, Line];
    // The host's phone stops pinging, the others go on.
    dead.lastSign = () => 5000;
    let now = 0;
    for (const line of others) line.lastSign = () => now;
    run(host, 0, 60_000);
    now = 60_000;
    begin(host, others[0]!, 2, now);
    expect(host.phase).toBe('lobby');
    run(host, 60_000, 5000 + TEAM.limits.silentIdleMs);
    now = 5000 + TEAM.limits.silentIdleMs;
    begin(host, others[0]!, 2, now);
    expect(dead.code).toBe(RETRY_CODE);
    expect(host.phase).toBe('draw');
    const people = others[0]!.got.filter((m) => m['t'] === 'people').at(-1) as { host: number; people: { id: number; home: number | null }[] };
    expect(people.host).toBe(2);
    expect(people.people.find((p) => p.id === 1)?.home ?? null).toBeNull();
  });

  it('are given up during a game, too', () => {
    const { host, lines } = setUp(3);
    begin(host, lines[0]!, 2, 0);
    lines[1]!.lastSign = () => 0;
    let now = 0;
    for (const line of [lines[0]!, lines[2]!]) line.lastSign = () => now;
    for (; now < TEAM.lift.countMs + TEAM.limits.silentMs + TEAM.limits.silentCheckMs + 500; now += 100) host.tick(now);
    expect(lines.map((l) => l.closed)).toEqual([null, 'silent', null]);
  });

  it('keep a page nobody sees, which pings once a minute, in the waiting room and into a game', () => {
    const { host, lines } = setUp(3);
    let pinged = 0;
    lines[1]!.lastSign = () => pinged;
    let now = 0;
    for (; now < 10 * 60_000; now += 1000) {
      if (now % 60_000 === 0) pinged = now;
      host.message(lines[0]!, encodeClient({ t: 'emote', k: 'ok' }), now);
    }
    expect(lines[1]!.closed).toBeNull();
    // The lift is called just before the next ping: what counts in a game counts from its beginning
    pinged = now - 55_000;
    begin(host, lines[0]!, 2, now);
    const began = now;
    for (; now < began + 15_000; now += 125) host.tick(now);
    expect(lines[1]!.closed).toBeNull();
    for (; now < began + TEAM.lift.countMs + TEAM.limits.silentMs + TEAM.limits.silentCheckMs + 1000; now += 125) host.tick(now);
    expect(lines[1]!.closed).toBe('silent');
  });

  it('are cut when they do not take what they are sent', () => {
    const { host, lines } = setUp(3);
    lines[1]!.backlog = () => TEAM.limits.backlog + 1;
    lines[2]!.backlog = () => TEAM.limits.backlog - 1;
    host.message(lines[0]!, encodeClient({ t: 'emote', k: 'ok' }), 1000);
    run(host, 1000, 2000);
    expect(lines.map((l) => l.closed)).toEqual([null, 'too slow', null]);
  });
});

describe('an empty lobby whose people are up in the studio', () => {
  const empty = (guests: number) => {
    const { host, lines } = setUp(2);
    host.message(lines[0]!, encodeClient({ t: 'cats', on: false }), 0);
    host.seeStudio({ n: guests, live: guests > 0 }, 0);
    for (const line of lines) host.close(line, 1000);
    return host;
  };
  it('waits for them, but not for ever', () => {
    expect(run(empty(0), 1000, 10 * 60_000)).toBeGreaterThan(0);
    const [gone, kept] = [empty(0), empty(2)];
    run(gone, 1000, 10 * 60_000);
    run(kept, 1000, 3600_000);
    expect([gone.closed, kept.closed]).toEqual([true, false]);
    // They come home, and nobody comes down
    kept.seeStudio({ n: 0, live: false }, 3600_000);
    run(kept, 3600_000, 3600_000 + 2 * TEAM.emptyGraceMs);
    expect(kept.closed).toBe(true);
    const forgotten = empty(2);
    run(forgotten, 1000, TEAM.lift.studioMs + 10 * 60_000);
    expect(forgotten.closed).toBe(true);
  });
  it('gives them the whole minute for the way down, whenever they leave', () => {
    for (let at = 3600_000; at < 3660_000; at += 5000) {
      const host = empty(2);
      run(host, 1000, at);
      host.seeStudio({ n: 0, live: false }, at);
      run(host, at, at + TEAM.emptyGraceMs - 1000);
      expect(host.closed).toBe(false);
    }
  });
  it('is no older for it, also when it falls asleep afterwards', () => {
    const host = empty(2);
    const back = 1000 + TEAM.sitting.maxAgeMs + 60_000;
    run(host, 1000, back);
    const line = new Line();
    host.open(line, back);
    host.message(line, hello(), back);
    const later = back + 10 * 60_000;
    const woken = RoomHost.restore<Line>({ seed: 1, newKey: () => 'test-key-9' }, host.save()!, later);
    woken.message(line, encodeClient({ t: 'emote', k: 'coffee' }), later);
    expect([woken.closed, line.closed]).toEqual([false, null]);
  });
  it('does not wait in a night that everybody has given up', () => {
    const { host, lines } = setUp(2);
    for (const m of calling(2)) host.message(lines[0]!, encodeClient(m), 0);
    run(host, 0, COUNT_MS + 60_000);
    expect(host.phase).not.toBe('lobby');
    const at = COUNT_MS + 60_000;
    host.seeStudio({ n: 1, live: false }, at);
    for (const line of lines) host.close(line, at);
    run(host, at, at + 3 * TEAM.emptyGraceMs);
    expect(host.closed).toBe(true);
  });
});

describe('sending somebody out', () => {
  it('closes their line and tells them', () => {
    const { host, lines } = setUp(3);
    host.message(lines[0]!, encodeClient({ t: 'kick', id: 2 }), 0);
    expect(lines[1]!.got.at(-1)).toEqual({ t: 'bye', why: 'kicked' });
    expect(lines[1]!.closed).toBe('kicked');
    const again = new Line();
    host.open(again, 0);
    host.message(again, hello({ key: 'test-key-2' }), 0);
    expect(again.closed).toBe('kicked');
  });
});

describe('one person, two lines', () => {
  it('goes on with the newer one', () => {
    const { host, lines } = setUp(2);
    const second = new Line();
    host.open(second, 10);
    host.message(second, hello({ key: 'test-key-1' }), 10);
    expect(lines[0]!.closed).toBe('replaced');
    expect(second.got[0]).toMatchObject({ t: 'welcome', id: 1, back: true });
    // The old line ending does not send the person away.
    host.close(lines[0]!, 20);
    const people = lines[1]!.got.filter((m) => m['t'] === 'people').at(-1) as { people: { here: boolean }[] };
    expect(people.people.map((p) => p.here)).toEqual([true, true]);
  });
});

describe('the clock', () => {
  it('does not run in a lobby where nothing happens', () => {
    const { host, lines } = setUp(3);
    run(host, 0, 5000);
    expect(host.wait).toBeNull();
    const before = lines[1]!.got.length;
    host.message(lines[0]!, encodeClient({ t: 'move', x: 45, y: 60, w: false }), 6000);
    expect(host.wait).toBe(TEAM.stepMs);
    expect(run(host, 6000, 60_000)).toBeLessThanOrEqual(2);
    expect(host.wait).toBeNull();
    expect(lines[1]!.got.length).toBe(before + 1);
  });

  it('stops when everybody has left, and forgets the room after a grace period', () => {
    const { host, lines } = setUp(3);
    begin(host, lines[0]!, 3, 0);
    run(host, 0, 20_000);
    expect(host.phase).toBe('night');
    for (const line of lines) host.close(line, 20_000);
    expect(host.closed).toBe(false);
    expect(host.wait).toBe(TEAM.emptyGraceMs);
    // One single call for all that time, then never again.
    expect(run(host, 20_000, 24 * 3600_000)).toBe(1);
    expect(host.closed).toBe(true);
    expect(host.wait).toBeNull();
  });

  it('stands still while nobody is there and goes on when the first is back', () => {
    const { host, lines } = setUp(2);
    begin(host, lines[0]!, 3, 0);
    run(host, 0, 18_500);
    for (const line of lines) host.close(line, 18_500);
    const back = new Line();
    host.open(back, 40_000);
    host.message(back, hello({ key: 'test-key-2' }), 40_000);
    const night = back.got.find((m) => m['t'] === 'night') as { now: number; starts: number };
    expect(night.now - night.starts).toBeLessThan(15_000);
    expect(host.wait).toBe(TEAM.stepMs);
  });

  it('gives an empty lobby a minute, in which the last one can come back', () => {
    const { host, lines } = setUp(2);
    run(host, 0, 1000);
    for (const line of lines) host.close(line, 1000);
    expect(run(host, 1000, 40_000)).toBe(0);
    const back = new Line();
    host.open(back, 40_000);
    host.message(back, hello({ key: 'test-key-1' }), 40_000);
    expect(back.got[0]).toMatchObject({ t: 'welcome', id: 1, back: true });
    host.close(back, 50_000);
    run(host, 50_000, 24 * 3600_000);
    expect(host.closed).toBe(true);
    expect(host.wait).toBeNull();
  });

  it('gives the first to come back a living game within one step', () => {
    // In a memory network, whose timer was set for the end of the grace period.
    const party = new Party(2, 3);
    party.bots[0]!.start(3);
    party.until(() => party.host.phase === 'night');
    for (const bot of party.bots) bot.disconnect();
    party.network.advance(1000);
    const transport = party.network.connect();
    const at: number[] = [];
    party.bots[0]!.connect(transport);
    const listen = transport.onMessage;
    transport.onMessage = (m) => {
      listen(m);
      if (m.t === 's') at.push(party.network.now);
    };
    const back = party.network.now;
    party.network.advance(2000);
    expect(at[0]! - back).toBeLessThanOrEqual(TEAM.stepMs);
    expect(at.length).toBeGreaterThan(1);
    // And the clock of the room keeps up from there.
    expect(party.host.wait).toBeLessThanOrEqual(TEAM.stepMs);
  });

  it('does not care when the clock on the wall is set back', () => {
    const { host, lines } = setUp(2);
    begin(host, lines[0]!, 3, 1_000_000);
    run(host, 1_000_000, 1_010_000);
    const before = lines[0]!.count('s');
    run(host, 10_000, 15_000);
    expect(lines[0]!.count('s') - before).toBeGreaterThan(3);
    expect(lines[0]!.closed).toBeNull();
  });

  it('does not make up for a long stall', () => {
    const { host, lines } = setUp(2);
    begin(host, lines[0]!, 3, 0);
    run(host, COUNT_MS, 10_000);
    const now = (): number => (lines[0]!.got.filter((m) => m['t'] === 's').at(-1) as { now: number }).now;
    const before = now();
    const heard = lines[0]!.got.length;
    host.tick(70_000);
    expect(now() - before).toBeLessThanOrEqual(TEAM.maxCatchUpMs + 1000);
    // Two steps, so at most two snapshots, however long it was.
    expect(lines[0]!.got.length - heard).toBeLessThanOrEqual(2);
    run(host, 70_000, 71_000);
    expect(now()).toBeGreaterThan(before);
    expect(now() - before).toBeLessThanOrEqual(TEAM.maxCatchUpMs + 1000);
  });

  it('does not take what piled up in a stall for a flood', () => {
    const { host, lines } = setUp(3);
    begin(host, lines[0]!, 3, 0);
    run(host, 0, 20_000);
    const walk = (now: number): void => host.message(lines[1]!, encodeClient({ t: 'move', x: 50, y: 60, w: true }), now);
    // Half a minute of walking arrives at once.
    for (let i = 0; i < 260; i++) walk(50_000);
    expect(lines[1]!.closed).toBeNull();
    // Without a stall the same is a flood.
    run(host, 50_000, 60_000);
    for (let i = 0; i < 260; i++) walk(60_000);
    expect(lines[1]!.closed).toBe('too-much');
  });

  it('does not take its own stall for the silence of the others', () => {
    const { host, lines } = setUp(3);
    begin(host, lines[0]!, 3, 0);
    run(host, 0, 20_000);
    // Everybody pinged a few seconds before the server got stuck; their next pings are still waiting outside.
    for (const line of lines) line.lastSign = () => 14_000;
    host.tick(50_000);
    host.tick(50_125);
    expect(lines.map((l) => l.closed)).toEqual([null, null, null]);
    // Whoever stays silent from then on is given up as usual.
    for (let now = 50_250; now < 50_000 + TEAM.limits.silentMs + TEAM.limits.silentCheckMs + 500; now += 125) host.tick(now);
    expect(lines.every((l) => l.closed === 'silent')).toBe(true);
  });

  it('stops by itself after a game nobody touches', () => {
    const { host, lines } = setUp(4);
    begin(host, lines[0]!, 5, 0);
    const ticks = run(host, 0, 24 * 3600_000);
    expect(host.phase).toBe('end');
    expect(host.wait).toBeNull();
    // The longest game there can be: five nights, four mornings, choosing and draw.
    expect((ticks * TEAM.stepMs) / 60_000).toBeLessThan(13);
  });

  it('gives up a game that only cats watch', () => {
    const party = new Party(2, 4, 1);
    party.bots[0]!.start(5);
    party.until(() => party.host.phase === 'night');
    for (const bot of party.bots.slice(0, 4)) bot.disconnect();
    party.network.advance(24 * 3600_000);
    expect(party.host.wait).toBeNull();
    expect(party.network.traffic.ticks * TEAM.stepMs).toBeLessThan(TEAM.lonelyMs + 60_000);
  });
});

it('hands the room the day from outside, also after a sleep', () => {
  const options = { seed: 1, newKey: () => 'test-key-1', today: () => 7 };
  const dayIn = (host: RoomHost<Line>): number | undefined => (host as unknown as { room: { today: (() => number) | null } }).room.today?.();
  const { host } = setUp(1);
  expect(dayIn(host)).toBeUndefined();
  expect(dayIn(new RoomHost<Line>(options, 0))).toBe(7);
  expect(dayIn(RoomHost.restore(options, host.save()!, 5))).toBe(7);
});

describe('sleeping', () => {
  it('brings a lobby back with everybody on the same line', () => {
    const { host, lines } = setUp(3);
    const seats = host.save()!;
    expect(JSON.stringify([...seats.values()][0]).length).toBeLessThan(2000);
    const woken = RoomHost.restore({ seed: 99, newKey: () => 'test-key-new' }, new Map(seats), 1e6);
    expect(woken.connections).toHaveLength(3);
    begin(woken, lines[0]!, 3, 1e6);
    expect(woken.phase).toBe('draw');
    expect(woken.save()).toBeNull();
    expect(lines[2]!.count('draw')).toBe(1);
  });

  it('tells old clients to reload when a room wakes up in a newer game', () => {
    const { host, lines } = setUp(3);
    const seats = new Map([...host.save()!].map(([line, seat], i) => [line, i === 1 ? seat : { ...seat, v: PROTOCOL - 1 }]));
    const woken = RoomHost.restore({ seed: 99, newKey: () => 'test-key-new', record: host.record }, seats, 1e6);
    expect(lines.map((l) => l.closed)).toEqual(['version', null, 'version']);
    expect(lines[0]!.got.at(-1)).toEqual({ t: 'bye', why: 'version' });
    expect(woken.connections).toEqual([lines[1]]);
    // The one who is left runs the place now.
    woken.message(lines[1]!, encodeClient({ t: 'cats', on: false }), 1e6);
    expect(lines[1]!.got.at(-1)).toMatchObject({ t: 'lobby', cats: false });
  });

  it('keeps the result of a full building small enough to be stored with a connection', () => {
    const party = new Party(4, TEAM.maxPlayers, TEAM.maxWatchers);
    party.play(2);
    const [seat] = [...party.host.save()!.values()];
    // Cloudflare allows 16,384 bytes per connection.
    expect(new TextEncoder().encode(JSON.stringify(seat)).length).toBeLessThan(8000);
  });
});

it('a memory network delivers text only', () => {
  const network = new MemoryNetwork((now) => new RoomHost({ seed: 1, newKey: () => 'test-key-1' }, now));
  const transport = network.connect();
  const kinds: string[] = [];
  transport.onMessage = (m) => kinds.push(m.t);
  transport.sendRaw({ t: 'hello' });
  expect(kinds).toEqual([]);
  transport.sendRaw(hello());
  expect(kinds).toEqual(['welcome', 'people', 'lobby', 'place', 'fun']);
});

describe('a server for trying things out slowly', () => {
  /** One player among co-workers, for two nights, who waves now and then; and how long that took on the wall. */
  function evening(slow?: number): { said: string[]; took: number; welcome: Record<string, unknown> } {
    let keys = 0;
    let now = 0;
    let waved = 0;
    const host = new RoomHost<Line>({ seed: 4, newKey: () => `test-key-${++keys}`, ...(slow === undefined ? {} : { slow }) }, 0);
    const line = new Line();
    // The browser goes on answering pings, by the clock on the wall
    line.lastSign = () => now;
    host.open(line, 0);
    host.message(line, hello(), 0);
    host.message(line, encodeClient({ t: 'crew', n: TEAM.bots.sizes[0]! }), 0);
    for (const m of calling(2)) host.message(line, encodeClient(m), 0);
    while (host.phase !== 'end') {
      if (host.wait === null || now > 4e7) throw new Error(`Stuck in ${host.phase}`);
      now += Math.max(1, host.wait);
      host.tick(now);
      const room = Math.max(0, ...line.got.slice(-20).flatMap((m) => (typeof m['now'] === 'number' ? [m['now']] : [])));
      if (room - waved >= 10_000) {
        waved = room;
        host.message(line, encodeClient({ t: 'emote', k: 'ok' }), now);
      }
    }
    return { said: line.got.slice(1).map((m) => JSON.stringify(m)), took: now, welcome: line.got[0]! };
  }

  it('plays the same night, word for word, only later', () => {
    const usual = evening();
    const slow = evening(0.15);
    expect(usual.said.length).toBeGreaterThan(1000);
    // The lobby knows no steps, so there the slow clock may be a millisecond or two ahead; nothing else is different
    const numbers = (text: string): number[] => (text.match(/-?\d+(\.\d+)?/g) ?? []).map(Number);
    const words = (text: string): string => text.replace(/-?\d+(\.\d+)?/g, '#');
    expect(slow.said.map(words)).toEqual(usual.said.map(words));
    slow.said.forEach((text, i) => numbers(text).forEach((n, k) => expect(Math.abs(n - numbers(usual.said[i]!)[k]!)).toBeLessThanOrEqual(2)));
    expect(slow.took / usual.took).toBeCloseTo(1 / 0.15, 1);
    expect(slow.welcome).toMatchObject({ slow: 0.15 });
    expect(usual.welcome).not.toHaveProperty('slow');
  });

  it('knows only factors that slow down', () => {
    for (const odd of [undefined, '', 'x', '0', '-1', '1', '7', 'Infinity', 0.001]) expect(slowness(odd)).toBe(1);
    expect(slowness('0.15')).toBe(0.15);
  });
});
