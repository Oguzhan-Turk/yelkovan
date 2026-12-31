import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { dayNumber } from '../meta/daily';
import { FLAG, GLANCE, TEAM } from './config';
import type { Glance } from './glance';
import { NEW_LIFT } from './lift';
import { encodeClient, PROTOCOL } from './protocol';
import { newRecord, writeRecord } from './record';
import { testId } from './testing';

/** The question from the street as the server answers it (server/src): the worker and the building, without Cloudflare under them. */
vi.mock('cloudflare:workers', () => ({ DurableObject: class { constructor(readonly ctx: unknown, readonly env: unknown) {} } }));
vi.stubGlobal('WebSocketRequestResponsePair', class {});
vi.stubGlobal('WebSocketPair', class { 0 = new Socket(); 1 = new Socket(); });

/** A line that is held while the object sleeps, with what has been written on it. */
class Socket {
  readyState = 1;
  bufferedAmount = 0;
  note: unknown = null;
  sent = 0;
  /** When its last ping was answered. */
  pinged = 0;
  send(): void { this.sent++; }
  close(): void { this.readyState = 3; }
  serializeAttachment(note: unknown): void { this.note = structuredClone(note); }
  deserializeAttachment(): unknown { return this.note; }
}

interface Studio { n: number; live: boolean }
interface Building {
  create(owner: string | null): Promise<boolean>;
  glance(): Promise<Glance | null>;
  studio(question: object): Promise<unknown>;
  fetch(request: Request): Promise<unknown>;
  alarm(): Promise<void>;
  webSocketMessage(socket: Socket, data: string): Promise<void>;
  webSocketClose(socket: Socket): Promise<void>;
}
const MINUTE = 60_000;
const HOME = 'https://oyun.example';
const [ID, UNKNOWN, FOREIGN] = ['a', 'b', 'c'].map((c) => c.repeat(64)) as [string, string, string];
// Not a literal: the server has types of its own, which the game does not know
const load = async (file: string): Promise<Record<string, any>> => import(/* @vite-ignore */ `../../server/src/${file}.ts`);

let guests = { people: [] as { who: string; former?: string[] }[], live: false };
let studioAsked = 0;
let isStudioDown = false;
const WORDS = {
  idFromName: (name: string) => name,
  get: () => ({
    guests: async () => {
      studioAsked++;
      if (isStudioDown) throw new Error('down');
      return guests;
    },
    presence: async (): Promise<Studio> => ({ n: guests.people.length, live: guests.live }),
    whoIsHere: async () => [],
  }),
};
/** An object that may fall asleep: what it has written down is all that is left. */
async function building(kept = new Map<string, unknown>(), sockets: Socket[] = []): Promise<Building> {
  const { RoomObject } = await load('room-object');
  const kv = { get: (k: string) => kept.get(k), put: (k: string, v: unknown) => void kept.set(k, v), delete: (k: string) => kept.delete(k) };
  const ctx = { id: { toString: () => ID }, storage: { kv, setAlarm: async () => {}, deleteAlarm: async () => {}, deleteAll: async () => kept.clear() }, getWebSockets: () => sockets, acceptWebSocket: (s: Socket) => void sockets.push(s), getWebSocketAutoResponseTimestamp: (s: Socket) => new Date(s.pinged), setWebSocketAutoResponse: () => {}, waitUntil: () => {} };
  return new RoomObject(ctx, { WORDS });
}
const upstairs = (...ids: number[]): object => ({ errand: { t: 'look' }, people: ids.map((n) => ({ who: testId(n), former: [] })), evening: null, live: true });

beforeEach(() => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
  [guests, studioAsked, isStudioDown] = [{ people: [], live: false }, 0, false];
});

describe('the building', () => {
  it('says nothing where there is none', async () => {
    expect(await (await building()).glance()).toBeNull();
  });

  it('does not ask the studio when nobody was up there', async () => {
    const it = await building();
    await it.create(null);
    expect(await it.glance()).toEqual({ down: { n: 0, names: [] }, floors: 0, up: { n: 0, names: [] }, live: false });
    expect(studioAsked).toBe(0);
  });

  it('knows from the studio who is up there; it asks once after a sleep, and only if somebody was', async () => {
    const kept = new Map<string, unknown>();
    const before = await building(kept);
    await before.create(null);
    await before.studio(upstairs(1, 2));
    expect((await before.glance())!).toMatchObject({ up: { n: 2, names: [] }, live: true });
    expect(studioAsked).toBe(0);

    guests = { people: [{ who: testId(1) }], live: false };
    const awake = await building(kept);
    const text = JSON.stringify([await awake.glance(), await awake.glance()]);
    expect(JSON.parse(text)[1]).toMatchObject({ up: { n: 1 }, live: false });
    expect(text).not.toContain(testId(1));
    expect(studioAsked).toBe(1);

    await awake.studio(upstairs());
    await (await building(kept)).glance();
    expect(studioAsked).toBe(1);
  });

  it('forgets a studio that has emptied unheard, and does without one that does not answer', async () => {
    const kept = new Map<string, unknown>();
    const before = await building(kept);
    await before.create(null);
    await before.studio(upstairs(1));
    isStudioDown = true;
    expect((await (await building(kept)).glance())!.up.n).toBe(0);
    isStudioDown = false;
    expect((await (await building(kept)).glance())!.up.n).toBe(0);
    expect(studioAsked).toBe(2);
    await (await building(kept)).glance();
    expect(studioAsked).toBe(2);
  });
});

describe('while the darts fly', () => {
  beforeEach(() => void vi.useFakeTimers({ now: Date.UTC(2026, 11, 31, 9) }));
  afterEach(() => void vi.useRealTimers());

  it('nobody picks another name in the studio either', async () => {
    const day = dayNumber(Date.now());
    const counts = { rounds: 0, full: 0, solved: 0, wrong: 0, coffees: 0, paws: 0, caught: 0, detective: 0, slandered: 0, short: 0, loots: 0, grabs: 0 };
    const people = [1, 2, 3, 4].map((n) => ({ n, ids: [testId(n)], name: `Kişi ${n}`, visits: 1, evening: day, counts }));
    const kept = new Map<string, unknown>([['record', writeRecord({ ...newRecord({ dice: 1, owner: testId(1), day }), entered: true, next: 5, people, flag: { games: FLAG.games, carriers: [] } })]]);
    const sockets: Socket[] = [];
    const it = await building(kept, sockets);
    for (const n of [1, 2, 3]) {
      await it.fetch(new Request(`https://rooms.example/rooms/${ID}`)).catch(() => {});
      await it.webSocketMessage(sockets.at(-1)!, encodeClient({ t: 'hello', v: PROTOCOL, name: `Kişi ${n}`, look: 'blue', watch: false, key: null, who: testId(n) }));
    }
    const pick = { errand: { t: 'claim', by: { who: testId(9), former: [] }, n: 4 }, people: [{ who: testId(9), former: [] }], evening: null, live: false };
    for (const message of [{ t: 'dial', ...NEW_LIFT, game: 'roof' }, { t: 'call', on: true }] as const) await it.webSocketMessage(sockets[0]!, encodeClient(message));
    await vi.advanceTimersByTimeAsync(TEAM.lift.countMs + 500);
    expect(await it.studio(pick)).not.toHaveProperty('name', 'Kişi 4');
    await vi.advanceTimersByTimeAsync(FLAG.throwMs + 1000);
    expect(await it.studio(pick)).toHaveProperty('name', 'Kişi 4');
  });
});

describe('a disk that fails', () => {
  beforeEach(() => void vi.useFakeTimers({ now: Date.UTC(2026, 11, 31, 9) }));
  afterEach(() => void vi.useRealTimers());

  it('does not stop the clock of the room, and what it has not taken is written the next time', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const kept = new Map<string, unknown>();
    const sockets: Socket[] = [];
    const awake = await building(kept, sockets);
    await awake.create(testId(1));
    await awake.fetch(new Request(`https://rooms.example/rooms/${ID}`)).catch(() => {});
    await awake.webSocketMessage(sockets[0]!, encodeClient({ t: 'hello', v: PROTOCOL, name: 'Ada', look: 'blue', watch: false, key: null, who: testId(1) }));
    const put = vi.spyOn(kept, 'set').mockImplementation(() => { throw new Error('full'); });
    await awake.webSocketMessage(sockets[0]!, encodeClient({ t: 'building', name: 'Martı Han' }));
    expect(JSON.stringify([...kept.values()])).not.toContain('Martı Han');
    // Whatever goes on in there meanwhile is no reason to try more often
    const tries = put.mock.calls.length;
    for (let i = 0; i < 20; i++) await awake.webSocketMessage(sockets[0]!, encodeClient({ t: 'move', x: 40 + i, y: 60, w: true }));
    expect(put.mock.calls.length).toBe(tries);
    put.mockRestore();
    await vi.advanceTimersByTimeAsync(6000);
    expect(JSON.stringify([...kept.values()])).toContain('Martı Han');
  });
  it('is left alone after a while when everybody has gone, and whoever comes finds the building as it was left', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const kept = new Map<string, unknown>();
    const sockets: Socket[] = [];
    const awake = await building(kept, sockets);
    await awake.create(testId(1));
    const enter = async (): Promise<Socket> => {
      await awake.fetch(new Request(`https://rooms.example/rooms/${ID}`)).catch(() => {});
      await awake.webSocketMessage(sockets.at(-1)!, encodeClient({ t: 'hello', v: PROTOCOL, name: 'Ada', look: 'blue', watch: false, key: null, who: testId(1) }));
      return sockets.at(-1)!;
    };
    const line = await enter();
    const put = vi.spyOn(kept, 'set').mockImplementation(() => { throw new Error('full'); });
    await awake.webSocketMessage(line, encodeClient({ t: 'building', name: 'Martı Han' }));
    line.readyState = 3;
    await awake.webSocketClose(line);
    await vi.advanceTimersByTimeAsync(24 * 60 * MINUTE);
    expect(put.mock.calls.length).toBeLessThanOrEqual(10);
    expect(vi.getTimerCount()).toBe(0);
    put.mockRestore();
    const back = await enter();
    expect(back.readyState).toBe(1);
    await awake.webSocketMessage(back, encodeClient({ t: 'cats', on: false }));
    expect(JSON.stringify([...kept.values()])).toContain('Martı Han');
  });
});

describe('a room that sleeps', () => {
  beforeEach(() => void vi.useFakeTimers({ now: Date.UTC(2026, 11, 31, 9) }));
  afterEach(() => void vi.useRealTimers());

  /** Somebody waits in there with co-workers, and nothing has happened for so long that the object is put to sleep. */
  async function waiting(): Promise<{ readonly kept: Map<string, unknown>; readonly line: Socket }> {
    const kept = new Map<string, unknown>();
    const sockets: Socket[] = [];
    const awake = await building(kept, sockets);
    await awake.create(null);
    // Node knows no answer that is a socket
    await awake.fetch(new Request(`https://rooms.example/rooms/${ID}`)).catch(() => {});
    const line = sockets[0]!;
    for (const message of [{ t: 'hello', v: PROTOCOL, name: 'Ada', look: 'blue', watch: false, key: null, who: testId(1) }, { t: 'crew', n: 8 }] as const) await awake.webSocketMessage(line, encodeClient(message));
    expect((await awake.glance())!.down).toEqual({ n: 1, names: ['Ada'] });
    await vi.advanceTimersByTimeAsync(2 * MINUTE);
    vi.clearAllTimers();
    return { kept, line };
  }

  it('is not stirred by being looked at, however often', async () => {
    const { kept, line } = await waiting();
    const before = JSON.stringify([line.note, line.sent, [...kept]]);
    for (let i = 0; i < 90; i++) {
      line.pinged = Date.now();
      expect((await (await building(kept, [line])).glance())!.down).toEqual({ n: 1, names: ['Ada'] });
      expect(vi.getTimerCount()).toBe(0);
      vi.setSystemTime(Date.now() + MINUTE);
    }
    expect(JSON.stringify([line.note, line.sent, [...kept]])).toBe(before);
  });

  it('does not show somebody whose line has died without a word, and does not keep it alive', async () => {
    const { kept, line } = await waiting();
    line.pinged = Date.now();
    vi.setSystemTime(Date.now() + MINUTE);
    expect((await (await building(kept, [line])).glance())!.down.n).toBe(1);
    vi.setSystemTime(Date.now() + MINUTE);
    for (let i = 0; i < 3; i++) expect((await (await building(kept, [line])).glance())!.down.n).toBe(0);

    // Nor does the studio, by calling: and whoever is up there is seen there, though their dead line is still down here
    const awake = await building(kept, [line]);
    await awake.studio(upstairs(1));
    expect(await awake.glance()).toMatchObject({ down: { n: 0 }, up: { n: 1 } });
    expect((await (await building(kept, [line])).glance())!.down.n).toBe(0);
  });

  it('its co-workers wait for a word from somebody real, and do not count the time as theirs', async () => {
    const { kept, line } = await waiting();
    const awake = await building(kept, [line]);
    for (let i = 0; i < 200; i++) {
      line.pinged = Date.now();
      await awake.glance();
      vi.setSystemTime(Date.now() + 9_000);
    }
    const alone = (): number => (line.note as { seat: { room: { alone?: number; crew?: number } } }).seat.room.alone ?? 0;
    const before = alone();
    line.pinged = Date.now();
    await awake.webSocketMessage(line, encodeClient({ t: 'move', x: 50, y: 60, w: false }));
    expect(alone() - before).toBeLessThan(MINUTE);
    vi.clearAllTimers();
  });
});

describe('a building whose time is up', () => {
  const DAY = 24 * 60 * 60_000;
  beforeEach(() => void vi.useFakeTimers({ now: Date.UTC(2026, 11, 31, 9) }));
  afterEach(() => void vi.useRealTimers());

  it('is erased by its alarm, also when that finds it asleep', async () => {
    const kept = new Map<string, unknown>();
    await (await building(kept)).create(null);
    vi.setSystemTime(Date.now() + (TEAM.building.unusedDays - 1) * DAY);
    await (await building(kept)).alarm();
    expect(kept.size).toBe(1);
    vi.setSystemTime(Date.now() + DAY);
    const asleep = await building(kept);
    expect(await asleep.glance()).toBeNull();
    await asleep.alarm();
    expect(kept.size).toBe(0);
    // And once more, with nothing there
    await asleep.alarm();
  });
});

describe('the worker', () => {
  const ADA: Glance = { down: { n: 1, names: ['Ada'] }, floors: 0, up: { n: 0, names: [] }, live: false };
  let asked: string[] = [];
  let answer: () => Promise<Glance | null> = async () => ADA;
  const env = {
    ALLOWED_ORIGINS: HOME,
    WORDS,
    ROOMS: {
      idFromString: (id: string) => {
        if (id === FOREIGN) throw new TypeError('not one of ours');
        return id;
      },
      get: (id: string) => ({ glance: () => {
        asked.push(id);
        return id === UNKNOWN ? Promise.resolve(null) : answer();
      } }),
    },
  };
  const ask = async (id: string, { origin = HOME as string | null, method = 'GET', from = '1.1.1.1' } = {}): Promise<Response> => {
    const worker = (await load('index')).default;
    return worker.fetch(new Request(`https://rooms.example/rooms/${id}/who`, { method, headers: { ...(origin ? { Origin: origin } : {}), 'CF-Connecting-IP': from } }), env);
  };
  beforeEach(() => {
    // Another copy of the worker, which has not answered anybody
    vi.resetModules();
    [asked, answer] = [[], async () => ADA];
  });

  it('tells whoever knows the link', async () => {
    const said = await ask(ID);
    expect(said.status).toBe(200);
    expect(await said.json()).toEqual(ADA);
    expect(said.headers.get('Access-Control-Allow-Origin')).toBe(HOME);
    expect(said.headers.get('Cache-Control')).toBe('no-store');
  });

  it('tells a stranger nothing: another page, no page, an id that is no building', async () => {
    for (const origin of ['https://elsewhere.example', null]) expect((await ask(ID, { origin })).status).toBe(403);
    expect(asked).toEqual([]);
    const [none, foreign] = [await ask(UNKNOWN), await ask(FOREIGN)];
    expect([none.status, foreign.status]).toEqual([404, 404]);
    expect(await none.text()).toBe(await foreign.text());
    expect((await ask('abc')).status).toBe(404);
    expect((await ask(ID, { method: 'POST' })).status).toBe(405);
    expect(asked).toEqual([UNKNOWN]);
  });

  it('wakes the building once for a team that looks up at about the same time', async () => {
    for (let i = 0; i < 20; i++) expect((await ask(ID)).status).toBe(200);
    expect(asked).toHaveLength(1);
  });

  it('a building that fails is not one that is gone, and is asked again', async () => {
    answer = async () => { throw new Error('busy'); };
    expect((await ask(ID)).status).toBe(503);
    answer = async () => ADA;
    expect((await ask(ID)).status).toBe(200);
  });

  it('listens to one address only so often', async () => {
    const many = await Promise.all(Array.from({ length: GLANCE.asks.burst + 5 }, () => ask(ID)));
    expect(many.filter((r) => r.status === 429).length).toBeGreaterThanOrEqual(4);
    expect((await ask(ID, { from: '2.2.2.2' })).status).toBe(200);
  });
});
