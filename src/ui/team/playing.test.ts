import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeCloset } from '../testing-closet';
import { CAT_GAME } from '../../content/cat-game';
import { TEAM_BOTS } from '../../content/team-bots';
import { NEW_PROFILE } from '../../meta/profile';
import type { TeamGame } from '../../meta/team-record';
import { ACTIONS, CONFIG, distance, stationOf } from '../../engine';
import { OFFICE } from '../../settings/office';
import { TEAM } from '../../team/config';
import { NEW_LIFT, type LiftNow } from '../../team/lift';
import { LOBBY_OBJECTS } from '../../team/lobby-objects';
import { LOBBY_ROOM, OFFICE_ELEVATOR, lobbyDoors, outside } from '../../team/building';
import { THINGS, type Thing } from '../../team/things';
import { DOT, HANDS_SHIFT, type AlarmInfo, type ClientMessage, type FloorBrief, type House, type NightRules, type PersonInfo, type Robot, type RoomEvent, type ServerMessage } from '../../team/protocol';
import { robotAt } from '../../team/robot';
import { Party } from '../../team/testing';
import type { Transport } from '../../team/transport';
import { Banners } from '../scene/overlays';
import { fakePage, type FakeElement, type FakePage } from '../testing-dom';
import { LEVER } from '../team-art/racks';
import { liftParts } from '../team-art/lift-art';
import { mountTeam, type TeamOptions } from './index';
import { RoomScene } from './room-scene';

vi.mock('./team.css', () => ({}));
// There is no canvas here to print on.
vi.mock('../team-art', async (original) => ({ ...(await original<object>()), renderRooftopPhoto: () => {}, renderGazette: () => {}, drawGazettePicture: () => {} }));

/** The server, played by the test: every word of it is chosen, and everything sent to it is kept. */
class Line implements Transport {
  sent: ClientMessage[] = [];
  onMessage: Transport['onMessage'] = () => {};
  onClose: Transport['onClose'] = () => {};
  send(m: ClientMessage): void { this.sent.push(m); }
  close(): void {}
  of<T extends ClientMessage['t']>(t: T): Extract<ClientMessage, { t: T }>[] {
    return this.sent.filter((m): m is Extract<ClientMessage, { t: T }> => m.t === t);
  }
}

const ROOM = 'cd'.repeat(32);
const ME = 1;
const STEP = 25;
const RULES: NightRules = { speed: 38, tiredFactor: 0.6, reach: 12, drainSeconds: 60, restSeconds: 3, restBrokenUntil: 0, guide: false };
const FLOOR: FloorBrief = { meter: 100_000, score: 0, alive: true, heads: 2, guests: 0, help: 0, chain: 0, danger: false, rings: [], lamps: 0, who: [] };
let page: FakePage;
let lines: Line[];
let frames: Map<number, FrameRequestCallback>;
let stop: (() => void) | null;
let games: TeamGame[];
let memory: Map<string, string>;
let left: ReturnType<typeof vi.fn<() => void>>;
let played: string[];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance', 'Date'] });
  page = fakePage();
  [lines, frames, stop, games, memory, played] = [[], new Map(), null, [], new Map(), []];
  left = vi.fn();
  let id = 0;
  vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => {
    frames.set(++id, f);
    return id;
  });
  vi.stubGlobal('cancelAnimationFrame', (n: number) => frames.delete(n));
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
});
afterEach(() => {
  stop?.();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function pass(seconds: number, each: () => void = () => {}): void {
  for (let ms = 0; ms < seconds * 1000; ms += STEP) {
    each();
    vi.advanceTimersByTime(STEP);
    const due = [...frames.values()];
    frames.clear();
    for (const f of due) f(performance.now());
  }
}
const line = (): Line => lines.at(-1)!;
/** The room's clock runs an hour ahead of the page. */
const now = (): number => performance.now() + 3_600_000;
const tell = (...all: ServerMessage[]): void => { for (const m of all) line().onMessage(m); };
const one = (name: string) => page.root.byClass(name)[0]!;
const shown = (name: string): boolean => page.root.byClass(name).some((e) => !e.isHidden);
const log = (): string => one('log').textContent;
const task = (): string => one('task').textContent;
const person = (id: number, over: Partial<PersonInfo> = {}): PersonInfo => ({ id, name: `Oyuncu ${id}`, look: 'blue', watch: false, home: 0, here: true, ...over });
const alarm = (id: number, over: Partial<AlarmInfo> = {}): AlarmInfo => ({
  id, station: 'odeme', say: 'Battık!', sounds: 'restart', text: `Alarm ${id}`, clue: null, chain: false, ends: now() + 60_000, lasts: 60_000, ...over,
});

function open(over: Partial<TeamOptions> = {}): void {
  stop = mountTeam(page.root as unknown as HTMLElement, {
    room: ROOM, server: { http: 'http://x', ws: 'ws://x' }, name: 'Can', closet: fakeCloset(), profile: () => ({ ...NEW_PROFILE, playerId: 'f'.repeat(32) }), onBuilding: () => {}, onForget: () => null, postcard: false,
    sound: { play: (name) => void played.push(name), setMuted: () => {}, setMode: () => {}, setVolume: () => {}, setAmbience: () => {}, setRecord: () => {}, hearRecord: () => {}, record: () => null }, soundMode: () => 'on', onSoundMode: () => {}, onName: () => {},
    onRoom: (room) => `https://x/#oda.${room}`, onLeave: left, today: () => 2,
    onGame: (game) => {
      games.push(game);
      return [];
    },
    connect: () => {
      const next = new Line();
      lines.push(next);
      return next;
    },
    storage: { getItem: (k) => memory.get(k) ?? null, setItem: (k, v) => void memory.set(k, v) },
    ...over,
  });
}
function knock({ watch = false, ...over }: { watch?: boolean } & Partial<TeamOptions> = {}): void {
  open(over);
  if (watch) page.root.byClass('switch__box')[0]!.checked = true;
  // Whoever has been in this tab before is let in without a question
  page.root.byTag('form')[0]?.requestSubmit();
}
const welcome = (back = false): void => tell({ t: 'welcome', v: 1, now: now(), id: ME, key: 'secret-key-1', back });
const people = (...all: PersonInfo[]): void => tell({ t: 'people', host: ME, people: all });
const place = (at: number, spot: { x: number; y: number }, alarms: readonly AlarmInfo[] = [], rules: NightRules | null = RULES): void =>
  tell({ t: 'place', now: now(), at, ...spot, to: null, opens: 0, rules, alarms, goods: null, perks: [], traces: [] });
const beat = (at: number, over: Partial<Extract<ServerMessage, { t: 's' }>> = {}): void => tell({ t: 's', now: now(), at, ...over });
const events = (...ev: RoomEvent[]): void => beat(0, { ev });
const nightBegins = (night = 1): void =>
  tell({ t: 'night', now: now(), night, of: 3, floors: 2, starts: now(), ends: now() + 90_000, hourMs: 15_000, surprise: null, cats: false });
const lobby = (): void => {
  place(-1, LOBBY_ROOM.start, [], null);
  tell({ t: 'lobby', now: now(), building: 'Sis Han', cats: true, lift: { game: 'night', nights: 3 }, doors: 1 });
};
/** The picture is 100 by 100 pixels here, so these are places in the room. */
const pressAt = (x: number, y: number, pointerType = 'mouse'): void => {
  const at = { clientX: x, clientY: y, pointerType, button: 0, isPrimary: true, pointerId: 1 };
  one('room__canvas').dispatchEvent(Object.assign(new Event('pointerdown', { cancelable: true }), at));
  one('room__canvas').dispatchEvent(Object.assign(new Event('click'), at));
};
/** What is behind the cog in the corner. */
const settings = (): FakeElement => {
  one('lobby-corner').byTag('button').find((b) => b.getAttribute('aria-label') === 'Ayarlar')!.click();
  return page.body.byClass('lobby-settings').at(-1)!;
};
const pressIn = (where: FakeElement, label: string): void => where.byTag('button').find((b) => b.textContent === label && !b.isHidden)!.click();
/** Upstairs, in front of the payment desk unless told otherwise. */
function upstairs(alarms: readonly AlarmInfo[] = [], { spot = { x: 34.5, y: 34 }, watch = false, rules = RULES, night = 1, b = [FLOOR, FLOOR], options = {} as Partial<TeamOptions> } = {}): void {
  knock({ watch, ...options });
  welcome();
  people(person(ME, watch ? { watch, home: null } : {}), person(2));
  nightBegins(night);
  place(0, spot, alarms, rules);
  beat(0, { p: [[ME, spot.x, spot.y, 100, 0], [2, 60, 70, 100, 0]], b });
  pass(0.1);
}
const closed = (id: number, how: 'correct' | 'wrong' | 'timeout', by: number | null = null): RoomEvent =>
  ({ e: 'close', id, station: 'odeme', how, points: how === 'correct' ? 90 : 0, cost: how === 'correct' ? 0 : 60, by });

/** So long a station has been open before a key is meant for it. */
const READS = 0.3;

describe('what a player hears about their own press', () => {
  const MISTAKE = 'Bu düğme değildi';
  const LATE = 'Geç kaldın, biri senden önce yetişti.';
  const ringing = (): void => upstairs([alarm(1), alarm(2, { station: 'giris' })]);

  it('is only what the server says to them', () => {
    ringing();
    pass(READS);
    page.key('1');
    expect(line().of('act')).toEqual([{ t: 'act', id: 1, a: 'restart', early: true }]);
    events(closed(1, 'wrong'));
    pass(2);
    expect(log()).not.toContain(MISTAKE);
    tell({ t: 'answer', id: 1, r: 'wrong', cost: 60 });
    expect(log()).toContain(MISTAKE);
    expect(log()).toContain('0.060');
    expect(played.filter((s) => s === 'wrong')).toHaveLength(1);
  });

  it('is a neutral word for whoever was second, whatever the first one did', () => {
    ringing();
    pass(READS);
    page.key('1');
    // Somebody else has pressed the wrong button a moment before
    events(closed(1, 'wrong'));
    tell({ t: 'answer', id: 1, r: 'late' }, { t: 'note', k: 'late' });
    expect(log()).toBe(LATE);
    expect(one('log').dataset.tone).toBe('info');
    pass(3);
    expect(log()).toBe(LATE);
    expect(played).not.toContain('wrong');
  });

  it('is praise at once, and the points when they come', () => {
    ringing();
    pass(READS);
    page.key('1');
    tell({ t: 'answer', id: 1, r: 'right' });
    expect(log()).toBe('Doğru!');
    events(closed(1, 'correct', ME));
    expect(log()).toBe('Ödeme tamam, +90');
    // Key 1 is Kapat-aç: its own sound, once, and not the plain one on top
    expect(played.filter((s) => s === 'didRestart')).toHaveLength(1);
    expect(played).not.toContain('correct');
  });

  it('is no loss when a perk has forgiven it', () => {
    ringing();
    page.key('1');
    tell({ t: 'answer', id: 1, r: 'wrong', cost: 0 });
    expect(log()).toBe('Bu düğme değildi ama bu sefer affedildi.');
  });

  it('is the right answer as well, for whoever believed the station', () => {
    ringing();
    page.key('1');
    tell({ t: 'answer', id: 1, r: 'wrong', cost: 23, answer: 'rollback', bluff: true });
    events(closed(1, 'wrong'));
    expect(one('device__stamp').textContent).toBe('LAFA KANDIN');
    expect(log()).toBe('Lafa kandın. Doğrusu Düne dön, −0.023.');
    pass(1);
    page.root.byClass('chip')[OFFICE.room.stations.findIndex((s) => s.id === 'giris')]!.click();
    pass(3);
    page.key('1');
    tell({ t: 'answer', id: 2, r: 'wrong', cost: 0, answer: 'scale', bluff: true });
    expect(log()).toBe('Lafa kandın ama bu sefer affedildi. Doğrusu Kasa aç.');
  });

  it('is nothing at all for whoever has not pressed', () => {
    upstairs([alarm(1)]);
    events(closed(1, 'wrong'));
    pass(3);
    expect(log()).not.toContain(MISTAKE);
    expect(played).not.toContain('wrong');
  });

  it('comes from the real room, for two who press in the same step', () => {
    const party = new Party(5, 1);
    open({ connect: () => party.network.connect() });
    page.root.byTag('form')[0]!.requestSubmit();
    const run = (seconds: number, each = () => {}): void => pass(seconds, () => {
      each();
      party.network.advance(STEP);
    });
    run(1);
    party.bots[0]!.start(2);
    run(10);
    expect(page.root.textContent).toContain('1/2. gece');
    const heard: ServerMessage[] = [];
    const other = party.transports[0]!;
    other.onMessage = (m) => void heard.push(m);
    const room = (party.host as unknown as { room: { floors: { game: { incidents: { id: number; station: string; answer: string }[] } }[] } }).room;
    const first = () => room.floors[0]!.game.incidents[0];
    run(20, () => {});
    const { id, station, answer } = first()!;
    // Time enough for both to get there
    Object.assign(first()!, { remaining: 60, duration: 60 });
    const { front } = stationOf(OFFICE, station);
    const chip = OFFICE.room.stations.findIndex((s) => s.id === station);
    page.root.byClass('chip')[chip]!.click();
    for (let i = 0; i < 10; i++) {
      other.send({ t: 'move', ...front, w: true });
      run(0.25);
    }
    const wrong = ACTIONS.find((a) => a !== answer)!;
    // The other one is a moment earlier
    other.send({ t: 'act', id, a: wrong });
    page.key(String(ACTIONS.indexOf(wrong) + 1));
    run(1);
    expect(heard.flatMap((m) => (m.t === 'answer' ? [[m.id, m.r]] : []))).toEqual([[id, 'wrong']]);
    expect(log()).toBe(LATE);
  });
});

describe('looking at an alarm', () => {
  const { lookSeconds } = CONFIG.bluff;
  const text = (): string => one('alarm__text').textContent;

  it('shows what the station says at once, and what there is to see a moment later', () => {
    upstairs([alarm(1, { clue: [0, 5] })]);
    expect(one('alarm__say').textContent).toBe('«Battık!»');
    expect(shown('alarm__looking')).toBe(true);
    expect(page.root.textContent).not.toContain('Alarm 1');
    pass(lookSeconds);
    expect(text()).toBe('Alarm 1');
    expect(page.root.byTag('mark')[0]!.textContent).toBe('Alarm');
    expect(shown('alarm__looking')).toBe(false);
  });

  it('can be cut short: the answer goes out all the same', () => {
    upstairs([alarm(1)]);
    pass(READS);
    page.key('1');
    expect(line().of('act')).toEqual([{ t: 'act', id: 1, a: 'restart', early: true }]);
    expect(page.root.textContent).not.toContain('Alarm 1');
  });

  it('earns the stamp for it, by the word of the server; once the fact is there nobody says so', () => {
    upstairs([alarm(1)]);
    page.key('1');
    tell({ t: 'answer', id: 1, r: 'right', points: 186, bluff: true, blind: true });
    expect(one('device__stamp').textContent).toBe('GÖZÜ KAPALI +186');
    upstairs([alarm(1)]);
    pass(lookSeconds);
    page.key('1');
    expect(line().of('act')).toEqual([{ t: 'act', id: 1, a: 'restart' }]);
    tell({ t: 'answer', id: 1, r: 'right', points: 143 });
    expect(one('device__stamp').textContent).toBe('TUTTU +143');
  });

  it('is done once per alarm, but on another floor the same number is another alarm', () => {
    upstairs([alarm(1)]);
    pass(lookSeconds);
    page.root.byClass('chip')[0]!.click();
    const away = OFFICE.room.stations.find((s) => s.id === 'bildirim')!;
    page.root.byClass('chip')[OFFICE.room.stations.indexOf(away)]!.click();
    pass(2);
    expect(one('panel').classes).not.toContain('has-alarm');
    page.root.byClass('chip')[OFFICE.room.stations.findIndex((s) => s.id === 'odeme')]!.click();
    while (!one('panel').classes.includes('has-alarm')) pass(STEP / 1000);
    expect(text()).toBe('Alarm 1');
    place(1, { x: 34.5, y: 34 }, [alarm(1, { text: 'Üst kat 1' })]);
    pass(0.1);
    expect(shown('alarm__looking')).toBe(true);
    expect(page.root.textContent).not.toContain('Üst kat 1');
  });

  it('is nothing to wait for in a chain, where the station says nothing', () => {
    upstairs([alarm(1, { chain: true, say: null, sounds: null })]);
    expect(text()).toBe('Alarm 1');
    pass(READS);
    page.key('1');
    expect(line().of('act')).toEqual([{ t: 'act', id: 1, a: 'restart' }]);
  });

  it('is never said of a part of a chain, not for a frame, when it comes up and when we walk up to it', () => {
    upstairs();
    const parts = [alarm(1, { chain: true, say: null, sounds: null }), alarm(2, { chain: true, say: null, sounds: null, station: 'giris' })];
    let looked = false;
    const watch = (): void => { looked ||= shown('alarm__looking'); };
    events({ e: 'chain', is: 'open', title: 'Kablo', points: 0 }, ...parts.map((a): RoomEvent => ({ e: 'open', alarm: a })));
    watch();
    pass(1, watch);
    expect(text()).toBe('Alarm 1');
    page.root.byClass('chip')[OFFICE.room.stations.findIndex((s) => s.id === 'giris')]!.click();
    pass(4, watch);
    watch();
    expect(text()).toBe('Alarm 2');
    expect(looked).toBe(false);
  });
});

describe('a chain', () => {
  const parts = (): AlarmInfo[] => [alarm(1, { chain: true }), alarm(2, { chain: true, station: 'giris' }), alarm(3, { chain: true, station: 'arama' })];
  const inChain = (): void => {
    upstairs(parts(), { night: 2, b: [{ ...FLOOR, chain: now() + 60_000 }, FLOOR] });
    beat(0, { p: [[ME, 34.5, 34, 100, 8]], ev: [{ e: 'chain', is: 'open', title: 'Kablo', points: 0 }] });
    pass(0.1);
  };

  it('says what to do while it is open', () => {
    inChain();
    expect(task()).toContain('Yerinde kal');
    expect(shown('alarm__chain')).toBe(true);
    pass(READS);
    page.key('1');
    expect(line().of('act')).toEqual([]);
    expect(log()).toContain('Tutuyorsun');
  });

  it('leaves nothing behind once it has failed: no colour, no task, and the rest can be answered', () => {
    inChain();
    beat(0, { ev: [closed(3, 'timeout'), { e: 'chain', is: 'failed', title: 'Kablo', points: 0 }] });
    pass(0.1);
    expect(one('task').classes).not.toContain('is-shown');
    expect(shown('alarm__chain')).toBe(false);
    expect(one('alarm').classes).not.toContain('is-held');
    // The server may still call us a holder for a while.
    page.key('1');
    expect(line().of('act')).toHaveLength(1);
    expect(log()).not.toContain('Tutuyorsun');
  });

  it('that ends by our own mistake tells us about the mistake, and everybody else about the chain', () => {
    const failed: RoomEvent = { e: 'chain', is: 'failed', title: 'Kablo', points: 0 };
    upstairs(parts(), { night: 2, b: [{ ...FLOOR, chain: now() + 60_000 }, FLOOR] });
    page.key('1');
    tell({ t: 'answer', id: 1, r: 'wrong', cost: 60 });
    events(closed(1, 'wrong'), failed);
    expect(log()).toContain('Bu düğme değildi');
    pass(2);
    events(failed);
    expect(log()).toContain('Zincir elden kaçtı');
  });
});

describe('back in the middle of a night', () => {
  it('nobody is told to stand together for a chain that is over', () => {
    upstairs([alarm(1, { chain: true }), alarm(2, { chain: true, station: 'giris' })], { night: 2 });
    expect(one('task').classes).not.toContain('is-shown');
    expect(one('panel').classes).toContain('has-alarm');
    expect(shown('alarm__chain')).toBe(false);
    pass(READS);
    page.key('1');
    expect(line().of('act')).toHaveLength(1);
  });
});

describe('the camera', () => {
  it('asks for a floor once, and at most once a second after that', () => {
    upstairs([], { watch: true });
    page.key('r', 'KeyR');
    beat(0, { b: [FLOOR, { ...FLOOR, chain: now() + 30_000 }] });
    pass(3.5);
    page.key('r', 'KeyR');
    const asked = line().of('ride');
    expect(asked.length).toBeGreaterThan(0);
    expect(asked.length).toBeLessThanOrEqual(4);
    expect(asked[0]).toEqual({ t: 'ride', to: 1 });
  });

  it('nothing is sent over and over while the server is silent', () => {
    upstairs([alarm(1)]);
    const before = line().sent.length;
    pass(READS);
    page.key('1');
    page.key('1');
    page.key('1');
    pass(5);
    expect(line().of('act')).toHaveLength(1);
    expect(line().sent.length - before).toBeLessThanOrEqual(2);
  });
});

describe('cats', () => {
  it('ride at once', () => {
    upstairs([], { watch: true });
    page.key('2');
    expect(line().of('ride')).toEqual([{ t: 'ride', to: 1 }]);
  });

  const lateFor = (stage: () => void, over: Partial<PersonInfo> = { watch: true, home: null }): void => {
    knock();
    welcome();
    people(person(ME, over), person(2));
    place(0, { x: 50, y: 40 });
    stage();
    pass(0.1);
  };
  it('hear why they are one when they came too late', () => {
    lateFor(nightBegins);
    expect(one('toasts').textContent).toBe('Oyun başlamış. Bu turu baykuş olarak izle, sıradakinde oynarsın.');
  });
  it('hear only that it is full when it is, and are not told to become what they are', () => {
    lateFor(nightBegins);
    tell({ t: 'note', k: 'game-full' });
    pass(0.1);
    expect(one('toasts').textContent).toBe('Oyuncu yerleri dolu. Şimdilik baykuş olarak izliyorsun.');
    expect(page.root.textContent).not.toContain('İstersen baykuş olarak katıl');
  });
  it('who wanted to be one are told nothing', () => {
    knock({ watch: true });
    welcome();
    people(person(ME, { watch: true, home: null }));
    nightBegins();
    expect(one('toasts').textContent).toBe('');
  });
});

describe('the floors in the waiting room', () => {
  const DOORS = 3;
  const inLobby = (over: Partial<Extract<ServerMessage, { t: 'lobby' }>> = {}, seats: readonly (number | undefined)[] = []): void => {
    knock();
    welcome();
    people(...[ME, 2, 3, 4, 5, 6, 7, 8, 9].map((id, i) => ({ ...person(id, { home: null }), ...(seats[i] === undefined ? {} : { seat: seats[i] }) })));
    place(-1, LOBBY_ROOM.start, [], null);
    tell({ t: 'lobby', now: now(), building: 'Sis Han', cats: true, lift: NEW_LIFT, doors: DOORS, ...over });
    beat(-1, { p: [[ME, 50, 64, 100, 0]] });
    pass(0.2);
  };
  const lever = [LEVER.x + 1.5, LEVER.y + 2] as const;
  const hold = (seconds: number): void => {
    pressAt(...lever);
    pass(seconds);
    page.send(new Event('pointerup'));
    pass(0.1);
  };

  it('are chosen by the door, by its rack or by its number, and we walk there', () => {
    inLobby();
    const [, , third] = lobbyDoors(DOORS);
    pressAt(third!.x, 18);
    expect(line().of('seat')).toEqual([{ t: 'seat', to: 2 }]);
    pass(2.5);
    expect(line().of('move').at(-1)).toMatchObject({ x: third!.x, y: 34 });
    page.key('1');
    expect(line().of('seat').at(-1)).toEqual({ t: 'seat', to: 0 });
    // There already
    page.key('1');
    expect(line().of('seat')).toHaveLength(2);
    expect(line().of('call')).toEqual([]);
  });
  it('are not changed for one that would leave another two short, and it is shown where there is room', () => {
    inLobby({}, [0, 0, 0, 1, 1, 1, 1, 2, 2]);
    page.key('2');
    expect(line().of('seat')).toEqual([]);
    expect(played).toContain('hurry');
    page.key('3');
    expect(line().of('seat')).toEqual([{ t: 'seat', to: 2 }]);
  });
  it('are mixed by holding the lever, and not by a press', () => {
    inLobby({}, [0, 1, 2, 0, 1, 2, 0, 1, 2]);
    hold(0.1);
    expect(line().of('mix')).toEqual([]);
    hold(0.8);
    expect(line().of('mix')).toEqual([{ t: 'mix' }]);
    page.key('k', 'KeyK');
    pass(0.8);
    page.release('k', 'KeyK');
    expect(line().of('mix')).toHaveLength(2);
  });
  it('are mixed by a quick pull downwards, too', () => {
    inLobby({}, [0, 1, 2, 0, 1, 2, 0, 1, 2]);
    pressAt(...lever);
    page.send(Object.assign(new Event('pointermove'), { pointerId: 1, clientX: lever[0], clientY: lever[1] + 40 }));
    page.send(Object.assign(new Event('pointerup'), { pointerId: 1 }));
    pass(0.1);
    expect(line().of('mix')).toEqual([{ t: 'mix' }]);
  });
  it('take us along when we stand before a door that is no longer ours', () => {
    inLobby({}, [0, 1, 2, 0, 1, 2, 0, 1, 2]);
    page.key('1');
    pass(2.5);
    beat(-1, { p: [[ME, lobbyDoors(DOORS)[0]!.x, 34, 100, 0]] });
    const sent = line().of('move').length;
    people(...[2, 1, 0, 0, 1, 2, 0, 1, 2].map((seat, i) => person(i + 1, { home: null, seat })));
    tell({ t: 'lobby', now: now(), building: 'Sis Han', cats: true, lift: NEW_LIFT, doors: DOORS, mix: { n: 1, at: now(), by: ME } });
    pass(4.5);
    expect(line().of('move').length).toBeGreaterThan(sent);
    const [last, spot] = [line().of('move').at(-1)!, outside(2, DOORS, 0)];
    expect(Math.hypot(last.x - spot.x, last.y - spot.y)).toBeLessThan(0.1);
  });
  it('take whoever stands on the carpet along, wherever on it, and nobody from further back', () => {
    for (const [y, goes] of [[48, true], [62, false]] as const) {
      inLobby({}, [0, 1, 2, 0, 1, 2, 0, 1, 2]);
      const from = { x: lobbyDoors(DOORS)[0]!.x + 5, y };
      beat(-1, { p: [[ME, from.x, from.y, 100, 0]] });
      place(-1, from);
      const sent = line().of('move').length;
      people(...[2, 1, 0, 0, 1, 2, 0, 1, 2].map((seat, i) => person(i + 1, { home: null, seat })));
      tell({ t: 'lobby', now: now(), building: 'Sis Han', cats: true, lift: NEW_LIFT, doors: DOORS, mix: { n: 1, at: now(), by: ME } });
      pass(5);
      expect(line().of('move').length > sent, `${y}`).toBe(goes);
      stop?.();
    }
  });
  it('take us to the nearest free spot, and on from there after the next pull', () => {
    inLobby({}, [0, 1, 2, 0, 1, 2, 0, 1, 2]);
    page.key('1');
    pass(2.5);
    const others = [2, 3].map((id) => { const { x, y } = outside(1, DOORS, id - 2); return [id, x, y, 100, 0] as const; });
    beat(-1, { p: [[ME, lobbyDoors(DOORS)[0]!.x, 34, 100, 0], ...others] });
    const mix = (n: number, own: number): void => {
      people(...[own, 1, 1, 0, 2, 2, 0, 2, 0].map((seat, i) => person(i + 1, { home: null, seat })));
      tell({ t: 'lobby', now: now(), building: 'Sis Han', cats: true, lift: NEW_LIFT, doors: DOORS, mix: { n, at: now(), by: ME } });
      pass(5.5);
    };
    const isAt = (spot: { x: number; y: number }): void => { const last = line().of('move').at(-1)!; expect(Math.hypot(last.x - spot.x, last.y - spot.y)).toBeLessThan(0.1); };
    mix(1, 1);
    // Both in front are taken
    isAt(outside(1, DOORS, 2));
    mix(2, 2);
    isAt(outside(2, DOORS, 0));
  });
  it('are not mixed once the lift is called, nor by whoever may not call it', () => {
    inLobby({ lift: { ...NEW_LIFT, leaves: now() + 3000 } });
    hold(0.8);
    people(person(ME, { home: null }), person(2, { home: null }));
    tell({ t: 'people', host: 2, people: [1, 2, 3, 4, 5, 6, 7, 8, 9].map((id) => person(id, { home: null })) });
    tell({ t: 'lobby', now: now(), building: 'Sis Han', cats: true, lift: NEW_LIFT, doors: DOORS });
    hold(0.8);
    expect(line().of('mix')).toEqual([]);
  });
  it('have a row each in the drawer, with whoever hangs there, and a key that has to be held', () => {
    inLobby({}, [0, 1, 1]);
    one('lift-tab').click();
    const rows = one('lift-doors').byClass('lift-doors__row');
    expect(rows).toHaveLength(DOORS);
    expect(rows.map((r) => r.byClass('lift-doors__face').length)).toEqual([1, 2, 0]);
    expect(rows.map((r) => r.byClass('lift-doors__free').length)).toEqual([2, 1, 3]);
    rows[1]!.click();
    expect(line().of('seat')).toEqual([{ t: 'seat', to: 1 }]);
  });
  it('let us out again after a round, and we step aside so that the racks can be seen', () => {
    inLobby({}, [0, 1, 2, 0, 1, 2, 0, 1, 2]);
    expect(line().of('move')).toEqual([]);
    nightBegins();
    place(0, { x: 50, y: 60 });
    tell({ t: 'lobby', now: now(), building: 'Sis Han', cats: true, lift: NEW_LIFT, doors: DOORS });
    place(-1, { x: lobbyDoors(DOORS)[0]!.x, y: 37 }, [], null);
    pass(2);
    const [last, spot] = [line().of('move').at(-1)!, outside(0, DOORS, 0)];
    expect(Math.hypot(last.x - spot.x, last.y - spot.y)).toBeLessThan(0.1);
  });
  it('are no matter while another game is chosen: a door is only a door', () => {
    inLobby({ lift: { ...NEW_LIFT, game: 'words' } });
    page.key('2');
    hold(0.8);
    expect([line().of('seat'), line().of('mix')]).toEqual([[], []]);
  });
});

describe('next to the elevator', () => {
  const ringing = [alarm(1), alarm(2, { station: 'giris' })];
  const both = (): boolean => shown('panel') && one('panel').classes.includes('has-alarm');

  for (const [name, rules] of [['usual', RULES], ['long', { ...RULES, reach: 15.6 }]] as const) {
    it(`the numbers answer an alarm in reach (${name} arm), and choose floors once the elevator is asked`, () => {
      upstairs(ringing, { spot: { x: 44, y: 33 }, rules });
      // Moving a little is what makes the elevator offer its floors.
      page.key('d', 'KeyD');
      pass(0.05);
      page.release('d', 'KeyD');
      pass(0.6);
      expect(both()).toBe(true);
      expect(shown('lift-call')).toBe(true);
      page.key('2');
      expect(line().of('act')).toHaveLength(1);
      expect(line().of('ride')).toEqual([]);

      page.key('c', 'KeyC');
      pass(0.5);
      expect(both()).toBe(false);
      page.key('2');
      expect(line().of('act')).toHaveLength(1);
      expect(line().of('ride')).toEqual([{ t: 'ride', to: 1 }]);
    });
  }

  it('goes back to the alarm with a step, or with the same key', () => {
    upstairs(ringing, { spot: OFFICE_ELEVATOR, rules: { ...RULES, reach: 17 } });
    page.key('c', 'KeyC');
    pass(0.1);
    expect(both()).toBe(false);
    page.key('c', 'KeyC');
    pass(0.1);
    expect(both()).toBe(true);
  });

  it('swallows a press meant for what the numbers stood for a moment ago', () => {
    upstairs([alarm(1)], { spot: { x: 44, y: 33 } });
    page.key('d', 'KeyD');
    pass(0.05);
    page.release('d', 'KeyD');
    pass(0.5);
    // Somebody else answers it while our finger is on its way
    events(closed(1, 'correct', 2));
    pass(0.05);
    page.key('2');
    expect(line().of('ride')).toEqual([]);
    pass(0.5);
    page.key('2');
    expect(line().of('ride')).toEqual([{ t: 'ride', to: 1 }]);
  });
});

describe('own feet and hands', () => {
  it('press only after the server knows where they are', () => {
    upstairs([alarm(1)], { spot: { x: 34.5, y: 50 } });
    page.key('w', 'KeyW');
    pass(0.35);
    page.release('w', 'KeyW');
    pass(READS);
    page.key('1');
    const { sent } = line();
    const [first, second] = [line().of('move').at(-1), sent.at(-1)];
    expect(first).toMatchObject({ t: 'move' });
    expect(second).toMatchObject({ t: 'act', id: 1 });
    expect((first as { y: number }).y).toBeLessThan(44);
  });

  it('open nothing on the way past a station, and answer nothing there', () => {
    // From below Ana Sayfa up to Ödeme, past an alarm on either side
    upstairs([alarm(1, { station: 'ana-sayfa' }), alarm(2)], { spot: { x: 26, y: 60 } });
    page.key('w', 'KeyW');
    let passed = false;
    pass(0.6, () => {
      passed ||= Math.abs(line().of('move').at(-1)?.y as number - 45) < 3;
      expect(one('panel').classes).not.toContain('has-alarm');
      page.key('2');
    });
    expect(passed).toBe(true);
    expect(line().of('act')).toEqual([]);
    page.release('w', 'KeyW');
  });

  it('answer nothing in the moment in which a station opens or has just closed', () => {
    upstairs([]);
    events({ e: 'open', alarm: alarm(1) } as RoomEvent);
    pass(0.1);
    expect(one('panel').classes).toContain('has-alarm');
    page.key('1');
    expect(line().of('act')).toEqual([]);
    pass(READS);
    events(closed(1, 'correct', 2));
    pass(0.1);
    page.key('1');
    // Nor is there a word about it: nobody has done anything wrong
    expect(line().of('act')).toEqual([]);
    expect(log()).not.toContain('Önce alarm veren');
  });

  it('give in when the server has them somewhere else', () => {
    upstairs([alarm(1)], { spot: { x: 34.5, y: 34 } });
    expect(one('panel').classes).toContain('has-alarm');
    beat(0, { p: [[ME, 70, 80, 100, 0]] });
    pass(2);
    expect(one('panel').classes).not.toContain('has-alarm');
  });

  it('do not answer the next alarm with a press meant for the last one', () => {
    upstairs([alarm(1)]);
    events(closed(1, 'timeout'), { e: 'open', alarm: alarm(5) });
    pass(0.05);
    page.key('1');
    expect(line().of('act')).toEqual([]);
    pass(0.4);
    page.key('1');
    expect(line().of('act')).toHaveLength(1);
  });

  it('do not wave while a name is being typed', () => {
    knock();
    welcome();
    people(person(ME, { home: null }), person(2, { home: null }));
    lobby();
    page.activeElement = settings().byTag('input').find((i) => i.getAttribute('id') === 'building-name')!;
    page.key('q', 'KeyQ');
    page.key('w', 'KeyW');
    expect(line().of('emote')).toEqual([]);
    page.activeElement = null;
    page.key('q', 'KeyQ');
    expect(line().of('emote')).toEqual([{ t: 'emote', k: 'ok' }]);
    expect(played.filter((s) => s === 'press')).toHaveLength(1);
  });
});

describe('getting in', () => {
  const cover = () => one('cover');
  const label = 'Şimdi dene';
  it('says from the first failure on that it is still trying, with both ways out', () => {
    knock();
    line().onClose(null);
    expect(cover().textContent).toContain('Binaya henüz ulaşamadık, deniyoruz.');
    expect(cover().textContent).not.toContain('kahve molasında');
    const button = page.root.byTag('button').find((b) => b.textContent === label)!;
    page.press(label);
    expect(lines).toHaveLength(2);
    line().onClose(null);
    // The same button, or it would lose the focus
    expect(page.root.byTag('button').find((b) => b.textContent === label)).toBe(button);
    expect(cover().textContent).not.toContain('VPN');
    pass(15.5);
    expect(cover().textContent).toContain('VPN açıksa kapatmayı ya da başka bir ağı dene.');
    page.press('Kasabaya çık');
    expect(left).toHaveBeenCalledOnce();
  });

  it('dials again at once when the tab is looked at', () => {
    knock();
    welcome();
    for (let i = 0; i < 5; i++) {
      line().onClose(null);
      if (i < 4) pass(12);
    }
    const before = lines.length;
    page.setVisible(false);
    page.setVisible(true);
    expect(lines).toHaveLength(before + 1);
  });

  it('gives up a line that has gone quiet in the middle of a night', () => {
    upstairs();
    pass(6);
    expect(lines).toHaveLength(1);
    pass(3);
    expect(lines.length).toBeGreaterThan(1);
  });

  it('opens one building, however often the button is pressed', () => {
    const fetching = vi.fn(() => new Promise(() => {}));
    vi.stubGlobal('fetch', fetching);
    open({ room: null });
    const form = page.root.byTag('form')[0]!;
    form.requestSubmit();
    form.requestSubmit();
    expect(fetching).toHaveBeenCalledOnce();
  });
});

describe('the list of guests', () => {
  it('sends somebody out after a yes, and only then', () => {
    knock();
    welcome();
    people(person(ME, { home: null }), person(2, { home: null }));
    lobby();
    one('invite__count').click();
    const button = (text: string) => page.body.byTag('button').filter((b) => b.textContent === text).at(-1)!;
    button('Çıkar').click();
    expect(page.body.textContent).toContain('Bu sekmeden geri dönemez.');
    expect(line().of('kick')).toEqual([]);
    button('Çıkar').click();
    expect(line().of('kick')).toEqual([{ t: 'kick', id: 2 }]);
  });
});

describe('co-workers', () => {
  const mate = (id: number, name: string, over: Partial<PersonInfo> = {}): PersonInfo => person(id, { name, home: null, bot: true, ...over });
  const inLobby = (...all: PersonInfo[]): void => {
    knock();
    welcome();
    people(person(ME, { home: null }), ...all);
    lobby();
    pass(0.1);
  };
  const helpers = () => (page.body.byClass('helpers')[0] ?? settings().byClass('helpers')[0]!);
  const option = (label: string) => helpers().byClass('seg__opt').find((b) => b.textContent === label)!;
  const start = () => one('lobby-panel').byTag('button').find((b) => b.textContent.startsWith('Asansörleri çağır'))!;
  const pressed = (): string[] => helpers().byClass('seg__opt').filter((b) => b.attrs.get('aria-pressed') === 'true').map((b) => b.textContent);

  it('are offered to somebody who is alone, and make a round possible', () => {
    inLobby();
    expect(helpers().textContent).toContain(TEAM_BOTS.lobby.alone);
    expect(helpers().byClass('seg__opt').map((b) => b.textContent)).toEqual(['Çağırma', '4', '8', '12', '16']);
    expect(start().attrs.get('aria-disabled')).toBe('true');
    option('4').click();
    expect(line().of('crew')).toEqual([{ t: 'crew', n: 4 }]);
    expect(pressed()).toEqual(['4']);
    people(person(ME, { home: null }), mate(2, 'Gececi'), mate(3, 'Stajyer'), mate(4, 'Vardiya'));
    tell({ t: 'lobby', now: now(), building: 'Sis Han', cats: true, crew: 4, lift: { game: 'night', nights: 3 }, doors: 1 });
    pass(0.1);
    expect(page.root.textContent).toContain('3 mesai arkadaşı geldi.');
    expect(helpers().textContent).toContain(TEAM_BOTS.lobby.hint);
    expect(start().attrs.get('aria-disabled')).toBe('false');
  });

  it('go back to what the room says when it does not agree', () => {
    inLobby();
    option('8').click();
    pass(1);
    expect(pressed()).toEqual(['8']);
    pass(4);
    expect(pressed()).toEqual(['Çağırma']);
  });

  it('are announced when their shift is over, and count no more', () => {
    inLobby(mate(2, 'Gececi'), mate(3, 'Stajyer'));
    expect(page.root.textContent).not.toContain('mesai arkadaşı geldi');
    people(person(ME, { home: null }), mate(2, 'Gececi'), mate(3, 'Stajyer', { leaving: true }), person(5, { home: null }));
    pass(0.1);
    expect(page.root.textContent).toContain('Stajyer mesaisini bitirdi.');
    expect(one('invite__count').textContent).toBe('3 oyuncu burada');
  });

  it('are told under the season table to count for nothing in it, while nobody else is there', () => {
    inLobby(mate(2, 'Gececi'));
    page.press('Tablo');
    tell({ t: 'season', n: 1, rows: [], me: null, past: [] });
    expect(page.body.byTag('dialog').at(-1)!.textContent).toContain(TEAM_BOTS.noSeason);
    people(person(ME, { home: null }), mate(2, 'Gececi'), person(3, { home: null }));
    tell({ t: 'season', n: 1, rows: [], me: null, past: [] });
    expect(page.body.byTag('dialog').at(-1)!.textContent).not.toContain(TEAM_BOTS.noSeason);
  });

  it('are marked in the list of guests, and cannot be sent out one by one', () => {
    inLobby(mate(2, 'Gececi'), person(3, { home: null }));
    one('invite__count').click();
    const rows = page.body.byClass('guests')[0]!.byTag('li');
    expect(rows.map((r) => r.byClass('gear').map((g) => g.attrs.get('aria-label')))).toEqual([[], ['mesai arkadaşı'], []]);
    expect(rows.map((r) => r.byClass('guests__out').length)).toEqual([0, 0, 1]);
  });

  it('are marked on the roof, where a round alone says that it is not for the table', () => {
    const end = (over: object): ServerMessage => ({
      t: 'end', building: 'Sis Han', full: true, asleep: false, bonus: 0, floors: [{ rank: 1, nights: 2, slept: 0, score: 5, meter: 99_900, alive: true }],
      people: [{ id: ME, name: 'Can', look: 'blue', home: 0, title: 'hero' }, { id: 2, name: 'Gececi', look: 'green', home: 0, title: 'light', bot: true }], ...over,
    });
    upstairs();
    tell(end({ solo: true }));
    pass(0.1);
    expect(page.root.textContent).toContain(TEAM_BOTS.noSeason);
    expect(one('standing').byClass('gear')).toHaveLength(1);
    expect(one('roof__canvas').attrs.get('aria-label')).toContain('Gececi, mesai arkadaşı');
    expect(games.at(-1)).toMatchObject({ solo: true, full: true, played: true });
    tell(end({ bonus: 1 }));
    pass(0.1);
    expect(page.root.textContent).not.toContain(TEAM_BOTS.noSeason);
    expect(games.at(-1)).not.toHaveProperty('solo');
  });
});

describe('the waiting room, with nothing beside it but the town', () => {
  const HOUSE: House = { mine: false, season: 2, top: [], rounds: 9, full: 5, weeks: 4, plaques: [], photos: [], twist: 'plain' };
  const enter = ({ host = ME, mine = false, others = [person(2, { home: null, name: 'Ada' })], watch = false, ...over }: { host?: number; mine?: boolean; others?: PersonInfo[]; watch?: boolean } & Partial<TeamOptions> = {}): void => {
    knock(over);
    tell({ t: 'welcome', v: 1, now: now(), id: ME, key: 'secret-key-1', back: false, building: 'Sis Han', house: { ...HOUSE, mine } });
    tell({ t: 'people', host, people: [person(ME, { home: null, watch }), ...others] });
    lobby();
    pass(0.1);
  };
  const press = pressAt;
  const isOpen = (): boolean => shown('lift-panel');
  const visible = (where: FakeElement): string[] => where.all().filter((e) => ['button', 'input'].includes(e.tag) && !e.isHidden)
    .map((e) => e.getAttribute('aria-label') || (e.tag === 'input' ? (e.getAttribute('id') ?? e.parent!.byTag('strong')[0]!.textContent) : e.textContent));
  const start = () => one('lift-panel').byTag('button').find((b) => b.textContent.startsWith('Asansörleri çağır'))!;
  const door = { x: 8, y: 94 };

  /** What the lift is set to now, as the room says it. */
  const liftIs = (lift: Partial<LiftNow> = {}): void => {
    tell({ t: 'lobby', now: now(), building: 'Sis Han', cats: true, lift: { ...NEW_LIFT, ...lift }, doors: 1 });
    pass(0.1);
  };
  const CALL = [71.9, 8.9] as const;
  /** Of the lintel, between its keys. */
  const LINTEL = [50, 11.8] as const;

  it('has the keys of the lift in its drawer, and what the host can set behind the cog', () => {
    enter();
    one('lift-tab').click();
    expect(visible(one('lift-panel'))).toEqual(['Bir gece az', 'Bir gece fazla', expect.stringContaining('Asansörleri çağır')]);
    expect(visible(settings())).toEqual(['Çağırma', '4', '8', '12', '16', 'Kedi kim?', expect.any(String), expect.any(String), 'Kedi olmak istemiyorum', expect.any(String)]);
  });

  it('has the roof among its games only while a vote is due, for whoever may choose', () => {
    enter();
    one('lift-tab').click();
    liftIs({ roof: { games: 2, due: false } });
    expect(visible(one('lift-panel'))).not.toContain('Bayrak kime?');
    liftIs({ roof: { games: 3, due: true } });
    expect(visible(one('lift-panel'))).toContain('Bayrak kime?');
    pressIn(one('lift-panel'), 'Bayrak kime?');
    expect(line().of('dial').at(-1)).toMatchObject({ t: 'dial', game: 'roof' });
  });

  it('answers anybody who presses the roof too early, and turns nothing', () => {
    const { x, y, w, h } = liftParts(false, 'night').roof!;
    for (const host of [ME, 2]) {
      enter({ host });
      liftIs({ roof: { games: 1, due: false } });
      const [before, dials] = [vi.spyOn(RoomScene.prototype, 'answerLift'), line().of('dial').length];
      press(x + w / 2, y + h / 2);
      pass(0.1);
      expect(before).toHaveBeenCalledWith('roof');
      expect(line().of('dial')).toHaveLength(dials);
      before.mockRestore();
      stop!();
    }
  });

  it('asks after a long sitting whether they go on: the whole display and the button say yes', () => {
    const { x, y, w, h } = liftParts(false, 'night').less!;
    enter();
    one('lift-tab').click();
    liftIs({ rest: true });
    expect(one('lift-panel').textContent).toContain('Epey oynadınız');
    press(x + w / 2, y + h / 2);
    expect(line().of('call')).toEqual([{ t: 'call', on: true }]);
    expect(line().of('dial')).toEqual([]);
    liftIs();
    expect(one('lift-panel').textContent).not.toContain('Epey oynadınız');
  });

  it('sends what is set there as it always did', () => {
    enter({ mine: true });
    const inside = settings();
    const flip = (name: string): void => {
      const input = inside.byClass('switch').find((e) => e.textContent.startsWith(name))!.byClass('switch__box')[0]!;
      input.checked = !input.checked;
      input.dispatchEvent(new Event('change'));
      pass(1.2);
    };
    pressIn(inside, '4');
    pass(1.2);
    flip('Kedi kim?');
    flip('Kedi olmak istemiyorum');
    const manners = inside.byClass('seg__opt').filter((b) => !['Çağırma', '4', '8', '12', '16'].includes(b.textContent));
    expect(manners).toHaveLength(2);
    manners.find((b) => b.attrs.get('aria-pressed') !== 'true')!.click();
    pass(1.2);
    const name = inside.byTag('input').find((i) => i.getAttribute('id') === 'building-name')!;
    name.value = 'Martı Han';
    inside.byTag('form')[0]!.requestSubmit();
    pass(1.2);
    inside.byTag('button').at(-1)!.click();
    pass(1.2);
    expect(line().of('crew')).toEqual([{ t: 'crew', n: 4 }]);
    expect(line().of('cats')).toEqual([{ t: 'cats', on: false }]);
    expect(line().of('shy')).toEqual([{ t: 'shy', on: true }]);
    expect(line().of('loot')).toHaveLength(1);
    expect(line().of('building')).toEqual([{ t: 'building', name: 'Martı Han' }]);
    expect(line().of('role')).toEqual([{ t: 'role', watch: true }]);
    one('lift-tab').click();
    one('lift-panel').byTag('button').find((b) => b.getAttribute('aria-label') === 'Bir gece fazla')!.click();
    start().click();
    expect(line().of('dial').at(-1)).toEqual({ t: 'dial', game: 'night', nights: 4 });
    expect(line().of('call')).toHaveLength(1);
  });

  it('gives the owner the name of the building, whoever has the lever', () => {
    enter({ host: 2, mine: true });
    expect(visible(settings())).toEqual(['building-name', 'As', 'Bina sahibi', 'Kedi olmak istemiyorum', expect.any(String)]);
  });

  it('tells a guest whom they wait for, and has nothing in their drawer to press', () => {
    enter({ host: 2 });
    one('lift-tab').click();
    expect(visible(one('lift-panel'))).toEqual([]);
    expect(one('lift-panel').textContent).toContain('Ada herkes gelince çağıracak');
    expect(visible(settings())).toEqual(['Kedi olmak istemiyorum', expect.any(String)]);
  });

  it('keeps the drawer shut until somebody wants it, and puts its handle away once the lift itself has been pressed', () => {
    enter();
    expect([isOpen(), shown('lift-tab')]).toEqual([false, true]);
    const moves = line().of('move').length;
    one('lift-tab').click();
    pass(2);
    expect([isOpen(), shown('lift-tab')]).toEqual([true, false]);
    expect(line().of('move')).toHaveLength(moves);
    press(50, 70);
    expect([isOpen(), shown('lift-tab')]).toEqual([false, true]);
    expect(one('lift-tab').classList.contains('is-spare')).toBe(false);
    press(...CALL);
    pass(0.1);
    expect(one('lift-tab').classList.contains('is-spare')).toBe(true);
  });

  it('starts by one press on the lift, wherever one stands, and walks there while it counts', () => {
    enter();
    press(...LINTEL);
    expect(line().of('call')).toHaveLength(1);
    liftIs({ leaves: now() + 3000 });
    // Beside the button is no second thought; the button is
    press(...LINTEL);
    expect(line().of('call')).toHaveLength(1);
    pass(2.6);
    // Into the place in front of the lift
    expect(line().of('move').at(-1)!.y).toBeLessThan(LOBBY_OBJECTS.lift.zone.y + LOBBY_OBJECTS.lift.zone.h);
    press(...CALL);
    expect(line().of('call').map((m) => m.on)).toEqual([true, false]);
  });

  it('is set by its own keys, by whoever may', () => {
    enter();
    press(66.7, 8.9);
    expect(line().of('dial')).toEqual([{ t: 'dial', game: 'night', nights: 4 }]);
    liftIs({ nights: 4 });
    liftIs({ nights: TEAM.nights.max });
    press(66.7, 8.9);
    expect(line().of('dial')).toHaveLength(1);
  });

  it('answers whoever may not, or is alone, without a word to the room', () => {
    enter({ host: 2 });
    press(...CALL);
    press(66.7, 8.9);
    expect([line().of('call'), line().of('dial')]).toEqual([[], []]);
    // Kept waiting long enough: now it is for whoever stands there
    press(50, 40);
    pass(3);
    liftIs({ open: true });
    press(...CALL);
    expect(line().of('call')).toHaveLength(1);
    enter({ others: [] });
    const before = line().of('call').length;
    press(...CALL);
    expect(line().of('call')).toHaveLength(before);
    expect(played).toContain('hurry');
  });

  describe('with the studio upstairs', () => {
    const assign = vi.fn();
    const studio = (room: string): string => `studio#${room}`;
    const WORDS = [46, 8.9] as const;
    const NIGHT = [40, 8.9] as const;
    beforeEach(() => {
      assign.mockClear();
      vi.stubGlobal('location', { assign });
    });

    it('takes whoever comes later up after the others, by the button and by the key of the game', () => {
      for (const [x, y] of [CALL, WORDS]) {
        assign.mockClear();
        enter({ host: 2, studio });
        liftIs({ game: 'words', studio: { n: 3, live: true } });
        press(x, y);
        expect(line().of('up')).toHaveLength(1);
        tell({ t: 'up' });
        expect(assign).not.toHaveBeenCalled();
        pass(2);
        expect(assign).toHaveBeenCalledExactlyOnceWith(`studio#${ROOM}`);
      }
    });

    it('and still does when a night has begun down here in the meantime', () => {
      enter({ host: 2, studio });
      liftIs({ game: 'words', studio: { n: 3, live: true } });
      press(...CALL);
      tell({ t: 'up' });
      pass(0.2);
      nightBegins();
      pass(2);
      expect(assign).toHaveBeenCalledOnce();
    });

    it('takes everybody by one press when there are enough, though somebody is up already', () => {
      enter({ studio });
      liftIs({ game: 'words', studio: { n: 1, live: false } });
      press(...CALL);
      expect([line().of('call').length, line().of('up').length]).toEqual([1, 0]);
    });

    it('takes one who is alone up to people who only sit there, too', () => {
      enter({ others: [], studio });
      liftIs({ studio: { n: 1, live: false } });
      press(...WORDS);
      expect([line().of('up').length, line().of('dial').length]).toEqual([1, 0]);
    });

    it('shows whoever is missing for the word game at the link, whatever colleagues are here, and not at the phone', () => {
      enter({ others: [2, 3, 4].map((id) => person(id, { home: null, bot: true })), studio });
      const wants = (): boolean => !one('invite__missing').isHidden;
      expect(wants()).toBe(false);
      liftIs({ game: 'words' });
      expect(wants()).toBe(true);
      press(...CALL);
      expect([line().of('call').length, one('invite').classes.includes('is-wanted')]).toEqual([0, true]);
      liftIs({ game: 'words', studio: { n: 1, live: false } });
      expect(wants()).toBe(false);
    });

    it('goes by what has just been chosen, before the room has said so', () => {
      enter({ others: [], studio });
      liftIs({ game: 'words', studio: { n: 2, live: true } });
      press(...NIGHT);
      press(...CALL);
      expect(line().of('dial').at(-1)!.game).toBe('night');
      expect(line().of('up')).toEqual([]);
    });
  });

  it('lets whoever has called it for the others stop it again', () => {
    enter({ host: 2 });
    liftIs({ leaves: now() + 3000, by: ME });
    press(...CALL);
    expect(line().of('call')).toEqual([{ t: 'call', on: false }]);
  });

  it('leads to the town by the door, once we are there, and not when we turn round', () => {
    enter();
    press(door.x, door.y);
    expect(left).not.toHaveBeenCalled();
    pass(0.3);
    press(60, 60);
    pass(4);
    expect(left).not.toHaveBeenCalled();
    press(door.x, door.y);
    pass(5);
    expect(left).toHaveBeenCalledOnce();
  });

  it('leads there by the keys as well, for whoever walks against the door, and not for whoever stands at it', () => {
    enter();
    press(12, 85);
    pass(4);
    // Next to the door by now, or on its mat: that is the way out only for whoever has pressed the mat
    left.mockClear();
    pass(1);
    expect(left).not.toHaveBeenCalled();
    page.key('ArrowLeft', 'ArrowLeft');
    page.key('ArrowDown', 'ArrowDown');
    pass(3);
    page.release('ArrowDown', 'ArrowDown');
    pass(1);
    expect(left).toHaveBeenCalledOnce();
    page.release('ArrowLeft', 'ArrowLeft');
  });

  it('has a button for every thing in the picture, for whoever cannot press a picture', () => {
    enter();
    const things = one('lobby-things');
    expect(visible(things)).toEqual(['Asansör', 'Tablo', 'Ziyaretçi defteri', 'KASABA']);
    // The board on the wall has asked for its numbers on the way in
    const asked = line().of('season').length;
    pressIn(things, 'Tablo');
    pressIn(things, 'Ziyaretçi defteri');
    expect(line().of('season')).toHaveLength(asked + 1);
    expect(line().of('book')).toHaveLength(1);
    page.key('Escape');
    pressIn(things, 'Asansör');
    expect(isOpen()).toBe(true);
    // And back where we came from
    page.key('Escape');
    expect(page.activeElement!.textContent).toBe('Asansör');
    pressIn(things, 'KASABA');
    expect(left).toHaveBeenCalledOnce();
  });

  it('opens a photo from its place on the wall, and by the keys', () => {
    enter();
    const photo: House['photos'][number] = {
      round: 7, day: 2, building: 'Sis Han', full: true, asleep: false, bonus: 0, floors: [{ rank: 1, nights: 3, slept: 0, score: 5, meter: 99_900, alive: true }],
      people: [{ id: 1, name: 'Can', look: 'blue', home: 0, title: 'hero' }],
    };
    tell({ t: 'house', house: { ...HOUSE, photos: [photo] } });
    pass(0.1);
    press(88, 9);
    pass(5);
    expect(page.body.byTag('dialog').at(-1)!.textContent).toContain('7. tur');
    page.body.byTag('dialog').at(-1)!.close();
    pressIn(one('lobby-things'), '7. tur');
    expect(page.body.byTag('dialog').at(-1)!.textContent).toContain('7. tur');
  });

  it('explains the game whose key is lit, and takes the help away when the lift comes', async () => {
    const said = (): string[] => page.body.byTag('dialog').map((d) => d.textContent);
    const ask = (): void => one('lobby-corner').byTag('button').find((b) => b.getAttribute('aria-label') === 'Nasıl oynanır?')!.click();
    const fetched = async (): Promise<void> => {
      await import('../../word-show/help');
      for (let i = 0; i < 5; i++) await Promise.resolve();
    };
    enter({ host: ME, studio: () => 'studio' });
    const shown = (): string[] => one('room').byClass('room-help').map((d) => d.textContent);
    ask();
    expect(shown()).toEqual([expect.stringContaining('Ekibini seç')]);
    expect(shown()[0]).toContain('Çalana koş.');
    expect(said()).toEqual([]);
    // Its key puts it away as well
    ask();
    expect(shown()).toEqual([]);
    ask();
    liftIs({ game: 'words' });
    ask();
    await fetched();
    expect(said()).toEqual([expect.stringContaining('Anlatan tek kelime')]);
    expect(shown()).toEqual([]);
    // Asked twice in a row it is there once
    ask();
    ask();
    await fetched();
    expect(said()).toHaveLength(1);
    nightBegins();
    pass(0.1);
    expect(said()).toEqual([]);
    // What comes too late does not come at all
    lobby();
    liftIs({ game: 'words' });
    ask();
    nightBegins();
    pass(0.1);
    await fetched();
    expect(said()).toEqual([]);
  });
  it('puts the help away with the first press or key, wherever', () => {
    enter({ host: ME });
    for (const type of ['pointerdown', 'keydown']) {
      one('lobby-corner').byTag('button').find((b) => b.getAttribute('aria-label') === 'Nasıl oynanır?')!.click();
      expect(shown('room-help')).toBe(true);
      window.dispatchEvent(Object.assign(new Event(type), { key: 'Escape', code: 'Escape' }));
      expect(shown('room-help')).toBe(false);
    }
  });
  it('keeps the help, the wardrobe, the sound and the list of people in sight, for owls too', () => {
    enter({ host: 2, watch: true });
    expect(visible(one('lobby-corner'))).toEqual(['Nasıl oynanır?', 'Ayarlar', 'Dolap', expect.stringMatching(/ses/i)]);
    expect(one('invite__count').getAttribute('title')).toBe('Kişiler');
    expect(one('hud').isHidden).toBe(true);
    // Upstairs the sound is back where it is all night
    nightBegins();
    pass(0.1);
    expect(one('hud').isHidden).toBe(false);
    expect(one('mute').isHidden).toBe(false);
    expect(one('lobby-panel').isHidden).toBe(true);
  });

  it('copies the link, and hands it over to be copied when the browser does not let us', async () => {
    enter({ host: 2 });
    const wrote = vi.fn((_: string) => Promise.resolve());
    vi.stubGlobal('navigator', { clipboard: { writeText: wrote } });
    page.press('Linki kopyala');
    await vi.advanceTimersByTimeAsync(10);
    expect(wrote).toHaveBeenCalledWith(`https://x/#oda.${ROOM}`);
    expect(one('invite__status').textContent).toBe('Kopyalandı. Toplantı sohbetine yapıştır.');
    expect(one('invite__link').isHidden).toBe(true);
    wrote.mockImplementation(() => Promise.reject(new Error('no')));
    page.press('Linki kopyala');
    await vi.advanceTimersByTimeAsync(10);
    expect(one('invite__status').textContent).toBe('Kopyalanamadı, linki elle seç.');
    expect(one('invite__link').isHidden).toBe(false);
    expect(one('invite__link').value).toBe(`https://x/#oda.${ROOM}`);
  });

  it('gives a finger the board although it is smaller than one', () => {
    enter();
    const { x, y, h } = LOBBY_OBJECTS.board.tap;
    const asked = line().of('season').length;
    press(x - 3, y + h / 2);
    pass(5);
    expect(line().of('season')).toHaveLength(asked);
    press(x - 3, y + h / 2, 'touch');
    pass(5);
    expect(line().of('season')).toHaveLength(asked + 1);
  });
});

describe('the building that lasts', () => {
  const HOUSE: House = { mine: false, season: 2, top: [['Ada', 12]], rounds: 9, full: 5, weeks: 4, plaques: [{ n: 1, names: ['Ada'] }], photos: [], twist: 'blackout' };
  const season = (rows = ROWS): ServerMessage => ({ t: 'season', n: 2, rows, me: 1, past: [{ n: 1, rows: ROWS }] });
  const ROWS: Extract<ServerMessage, { t: 'season' }>['rows'] = [[1, 'Ada', 4, 1, 30, 2, 9, 1, 0, 2, 0, 0, 0, 0], [2, 'Can', 4, 1, 55, 9, 0, 0, 1, 1, 1, 0, 0, 0]];
  const inside = (house: Partial<House> = {}): void => {
    knock();
    tell({ t: 'welcome', v: 1, now: now(), id: ME, key: 'secret-key-1', back: false, building: 'Sis Han', house: { ...HOUSE, ...house } });
    people(person(ME, { home: null }), person(2, { home: null, name: 'Can' }));
    lobby();
    pass(0.2);
  };
  const dialog = () => page.body.byTag('dialog').at(-1)!;
  const press = (label: string): void => {
    const all = page.body.byTag('button').filter((b) => b.textContent === label);
    all.at(-1)!.click();
  };
  const names = (): string[] => dialog().byTag('tbody')[0]!.byTag('tr').map((tr) => tr.children.map((c) => (c as FakeElement).textContent)[0]!);

  it('has the table, sorted by whatever column is pressed, and keeps it so when numbers change', () => {
    inside();
    const asked = line().of('season').length;
    page.press('Tablo');
    expect(line().of('season').slice(asked)).toEqual([{ t: 'season' }]);
    tell(season());
    expect(dialog().textContent).toContain('Sezon 2');
    expect(dialog().textContent).toContain('Puan: tur 1, Tam Bina 2');
    expect(dialog().textContent).toContain('kediyi bilmek 1. İki gecelik turda Tam Bina 1.');
    // What the score is made of is counted, but has no column of its own
    expect(dialog().byTag('tbody')[0]!.byTag('tr')[0]!.children).toHaveLength(13);
    expect(names()).toEqual(['Ada', 'Can']);
    press('Çözülen');
    // The first table is the running season; the button pressed last was of the one before it
    dialog().byTag('table')[0]!.byTag('button').find((b) => b.textContent === 'Çözülen')!.click();
    expect(names()).toEqual(['Can', 'Ada']);
    tell({ t: 'house', house: HOUSE });
    expect(line().of('season')).toHaveLength(asked + 2);
    tell(season([[1, 'Ada', 5, 1, 90, 2, 9, 1, 0, 2, 0, 0, 0, 0], ROWS[1]!]));
    expect(names()).toEqual(['Ada', 'Can']);
    dialog().byTag('table')[0]!.byTag('button').find((b) => b.textContent === 'Ad')!.click();
    expect(names()).toEqual(['Ada', 'Can']);
  });

  it('lets whoever the building does not know press their name in the guest book, and take it back', () => {
    inside({ stranger: true });
    page.press('Ziyaretçi defteri');
    tell({ t: 'book', rows: [[1, 'Ada', 3], [3, 'Ece', 1]], names: [[1, 'Ada', 9], [3, 'Ece', 4]] });
    expect(dialog().textContent).toContain('Sen kimsin?');
    const say = () => dialog().byClass('guest-say')[0]!;
    expect(say().isHidden).toBe(true);
    press('Ece');
    expect(say().textContent).toBe('Ben Ece');
    expect(line().of('claim')).toEqual([]);
    say().click();
    expect(line().of('claim')).toEqual([{ t: 'claim', n: 3 }]);
    tell({ t: 'house', house: HOUSE }, { t: 'book', rows: [[1, 'Ada', 3], [3, 'Ece', 2]], claimed: 3 });
    expect(dialog().textContent).not.toContain('Sen kimsin?');
    expect(dialog().byClass('is-me')[0]!.textContent).toContain('Ece');
    press('Ben o değilim');
    expect(line().of('unclaim')).toEqual([{ t: 'unclaim' }]);
  });

  it('shows who is in the building with a lamp, not to be pressed, and shakes at a name that cannot be had', () => {
    inside({ stranger: true });
    page.press('Ziyaretçi defteri');
    const rows: [number, string, number][] = [[1, 'Ada', 3], [3, 'Ece', 1]];
    tell({ t: 'book', rows, names: [[1, 'Ada', 9], [3, 'Ece', 4]] });
    press('Ece');
    expect(dialog().byClass('guest-name__lamp')).toHaveLength(0);
    // She has come in meanwhile
    tell({ t: 'book', rows, names: [[1, 'Ada', 9], [3, 'Ece', 4, true]], refused: true });
    const ece = () => dialog().byClass('guest-name')[1]!;
    expect([ece().getAttribute('aria-disabled'), ece().getAttribute('aria-label'), dialog().byClass('guest-name__lamp').length]).toEqual(['true', 'Ece şu an burada', 1]);
    const say = () => dialog().byClass('guest-say')[0]!;
    expect([say().textContent, say().classList.contains('is-refused'), say().disabled]).toEqual(['Ben Ece', true, true]);
    // Pressing whoever is here does nothing but light their lamp up
    const lamp = () => dialog().byClass('guest-name__lamp')[0]!;
    expect(lamp().classList.contains('is-flare')).toBe(false);
    ece().click();
    expect([lamp().classList.contains('is-flare'), line().of('claim')]).toEqual([true, []]);
  });

  it('tells the room that somebody has found their name', () => {
    inside();
    const roster = [person(ME, { home: null }), person(2, { home: null, name: 'Ece' })];
    tell({ t: 'people', host: ME, people: roster, came: { name: 'Ece', count: 1 } });
    expect(one('toasts').textContent).toContain('Ece yeni bir pencereden geldi.');
  });

  it('leaves the night points and how they are counted off a wall that has had no night this season', () => {
    inside();
    page.press('Tablo');
    const wall: Extract<ServerMessage, { t: 'season' }> = { t: 'season', n: 2, rows: [], me: 1, past: [], games: 1, table: [[1, 'Ada', 1, 0, 1, '1', 0]], titles: [] };
    tell(wall);
    expect([dialog().textContent.includes('Nöbet puanı'), dialog().textContent.includes('Puan: tur'), dialog().byTag('td').length]).toEqual([false, false, 4]);
    tell({ ...wall, rows: ROWS });
    expect([dialog().textContent.includes('Nöbet puanı'), dialog().textContent.includes('Puan: tur'), dialog().byTag('td').length]).toEqual([true, true, 5]);
  });

  it('shows of a closed season its first three and the titles it ended with', () => {
    inside();
    page.press('Tablo');
    tell({ t: 'season', n: 2, rows: [], me: null, past: [{ n: 1, rows: [], words: { top: [['Ada', 5, 2], ['Can', 4, 0]], titles: [['golden', ['Ada', 'Can']]] } }] });
    expect(dialog().textContent).toContain('Ada · 5 galibiyet');
    expect(dialog().textContent).toContain('Altın İkili Ada ile Can');
  });

  it('shows only the owner what only the owner may do', () => {
    inside();
    const mine = settings();
    expect(mine.byClass('letters')[0]!.isHidden).toBe(true);
    expect(mine.byTag('button').find((b) => b.textContent === 'Bina sahibi')!.isHidden).toBe(true);
    page.press('Tablo');
    tell(season());
    expect(dialog().textContent).not.toContain('Sezonu kapat');
    // Not before enough has been played
    tell({ t: 'house', house: { ...HOUSE, mine: true } }, season([ROWS[0]!]));
    expect(dialog().textContent).not.toContain('Sezonu kapat');
    tell({ t: 'house', house: { ...HOUSE, mine: true, ripe: true } });
    expect(dialog().textContent).toContain('Sezonu kapat');
    press('Sezonu kapat');
    expect(dialog().textContent).toContain('Sezon 2 kapansın mı?');
    expect(line().of('close')).toEqual([]);
    press('Kapat');
    expect(line().of('close')).toEqual([{ t: 'close', n: 2 }]);
  });

  it('is handed on, merged and deleted after a yes', () => {
    inside({ mine: true });
    expect(settings().byClass('letters')[0]!.isHidden).toBe(false);
    pressIn(settings(), 'Bina sahibi');
    press('Sahipliği devret');
    press('Can');
    expect(dialog().textContent).toContain('Bina Can adlı oyuncuya devredilsin mi?');
    press('Devret');
    expect(line().of('pass')).toEqual([{ t: 'pass', id: 2 }]);

    pressIn(settings(), 'Bina sahibi');
    press('İki kaydı birleştir');
    tell({ t: 'book', rows: [[4, 'Ada', 7], [6, 'Ada 2', 1]] });
    expect(dialog().byTag('option').map((o) => o.textContent)).toEqual(['Ada · 7 kez', 'Ada 2 · 1 kez', 'Ada · 7 kez', 'Ada 2 · 1 kez']);
    press('Birleştir');
    expect(dialog().textContent).toContain('Ada ve Ada 2 aynı kişi mi?');
    press('Birleştir');
    expect(line().of('merge')).toEqual([{ t: 'merge', a: 4, b: 6 }]);

    pressIn(settings(), 'Bina sahibi');
    press('Binayı sil');
    expect(line().of('raze')).toEqual([]);
    press('Sil');
    expect(line().of('raze')).toEqual([{ t: 'raze' }]);
  });

  it('takes the tools out of the hands of whoever is no longer the owner', () => {
    inside({ mine: true });
    pressIn(settings(), 'Bina sahibi');
    expect(page.body.byTag('dialog')).toHaveLength(1);
    tell({ t: 'house', house: HOUSE });
    expect(page.body.byTag('dialog')).toHaveLength(0);
  });

  it('that is gone says so, and offers to cross it off', () => {
    const forgotten: string[] = [];
    open({ known: true, onForget: (id) => () => void forgotten.push(id) });
    // No questions at the door of a building one knows
    expect(line().of('hello')[0]).toMatchObject({ name: 'Can', who: 'f'.repeat(32) });
    line().onClose('gone');
    expect(one('cover').textContent).toContain('Bu bina artık yok.');
    page.press('Listeden çıkar');
    expect(forgotten).toEqual([ROOM]);
    expect(left).toHaveBeenCalledOnce();
    stop!();
    open({ known: true });
    line().onClose('gone');
    expect(() => page.press('Listeden çıkar')).toThrow();
  });

  it('is remembered with its name, and with the day a round ended there', () => {
    const known: unknown[] = [];
    open({ known: true, onBuilding: (b) => void known.push(b) });
    tell({ t: 'welcome', v: 1, now: now(), id: ME, key: 'secret-key-1', back: false, building: 'Sis Han', house: HOUSE });
    tell({ t: 'lobby', now: now(), building: 'Yeni Han', cats: true, lift: { game: 'night', nights: 3 }, doors: 1 });
    tell({ t: 'end', building: 'Yeni Han', day: 12, full: false, asleep: false, bonus: 0, floors: [{ rank: 1, nights: 1, slept: 0, score: 1, meter: 1, alive: false }], people: [] });
    expect(known).toEqual([{ id: ROOM, name: 'Sis Han' }, { id: ROOM, name: 'Yeni Han' }, { id: ROOM, name: 'Yeni Han', day: 12 }]);
  });
});

describe('mornings and the roof', () => {
  let until = 0;
  beforeEach(() => (until = now() + 15_000));
  const morning = (over: object = {}): ServerMessage => ({
    t: 'morning', now: now(), night: 1, of: 3, floors: [{ meter: 99_900, next: 100_000, score: 10, alive: true }, { meter: 99_900, next: 100_000, score: 10, alive: true }],
    offer: [], tools: ['megaphone', 'thermos', 'chair'], visits: [], voteEnds: until, next: until + 5_000, surprise: null, ...over,
  });
  it('that stations bluff from now on, before the night and once per room', () => {
    const news = (): boolean => page.root.textContent.includes('LAFA GÜVENME');
    upstairs();
    expect(news()).toBe(false);
    tell(morning());
    expect(news()).toBe(true);
    // The same morning, after a lost connection
    tell(morning());
    expect(news()).toBe(true);
    nightBegins(2);
    pass(0.1);
    expect(news()).toBe(false);
    tell(morning({ night: 2, voteEnds: until + 90_000 }));
    expect(news()).toBe(false);
    // Another round of the same people
    nightBegins(1);
    tell(morning({ voteEnds: until + 400_000 }));
    expect(news()).toBe(false);
  });

  it('a choice is made with the feet, and nothing is sent but where they are', () => {
    upstairs();
    tell(morning());
    place(0, { x: 50, y: 74 }, [], null);
    beat(0, { p: [[ME, 50, 74, 100, 0], [2, 40, 74, 100, 0]] });
    pass(1);
    const before = line().sent.length;
    page.key('ArrowUp', 'ArrowUp');
    pass(0.3);
    page.release('ArrowUp', 'ArrowUp');
    pass(0.2);
    expect(line().sent.slice(before).every((m) => m.t === 'move')).toBe(true);
    expect(line().sent.length).toBeGreaterThan(before);
    tell({ t: 'votes', counts: [0, 1, 0], won: 1 });
    pass(0.1);
    expect(one('dawn-panel').textContent).toContain('Termos');
  });

  it('has nothing to choose for a floor that is dark: it looks at the whole building, where arrows scroll', () => {
    upstairs();
    expect(page.key('ArrowDown', 'ArrowDown')).toBe(true);
    page.release('ArrowDown', 'ArrowDown');
    tell(morning({ tools: [] }));
    expect(one('dawn').textContent).toContain('1. gece bitti');
    expect(page.key('ArrowDown', 'ArrowDown')).toBe(false);
  });

  it('counts the guests of our own floor, and those of ours who were guests', () => {
    upstairs();
    people(person(ME), person(2), person(3, { home: 1 }), person(4, { home: 1 }));
    tell(morning({ visits: [{ who: 3, to: 0, helped: 2 }, { who: 2, to: 1, helped: 0, loot: 'cup' }, { who: 4, to: 0, helped: 0, loot: 'thermos', out: 'caught', by: 2 }, { who: 4, to: 1, helped: 9 }] }));
    pass(0.1);
    expect(one('visits').byTag('li').map((e) => e.textContent).sort()).toEqual(['Oyuncu 2 bir şey kaptı: Fincan', 'Oyuncu 3 yardım etti: 2 alarm', 'Oyuncu 4 yakalandı'].sort());
  });

  it('moves up when everybody has made up their mind', () => {
    upstairs();
    tell(morning());
    pass(0.1);
    expect(one('countdown__number').textContent).toBe('15');
    tell({ t: 'clock', now: now(), voteEnds: now(), next: now() + 3_000 }, { t: 'votes', counts: [0, 0, 0], won: null });
    pass(0.1);
    expect(one('countdown').textContent).toContain('2. gece başlıyor');
    expect(one('countdown__number').textContent).toBe('3');
  });

  const end = (score: number): ServerMessage => ({
    t: 'end', building: 'Sis Han', full: false, asleep: false, bonus: 0,
    floors: [{ rank: 1, nights: 2, slept: 0, score, meter: 99_900, alive: true }, { rank: 2, nights: 1, slept: 0, score: 5, meter: 98_000, alive: false }],
    people: [{ id: ME, name: 'Can', look: 'blue', home: 0, title: 'hero' }, { id: 2, name: 'Ece', look: 'green', home: 1, title: 'light' }],
  });
  const own: ServerMessage = { t: 'own', numbers: { solved: 17, wrong: 0, asGuest: 0, rides: 0, coffees: 0, chains: 0 } };

  it('show the result once, and a new one when another game has ended meanwhile', () => {
    upstairs();
    tell(end(1234), own);
    pass(0.1);
    expect(one('own').textContent).toContain('17');
    tell(end(1234));
    expect(games).toHaveLength(1);
    tell(end(4321));
    pass(0.1);
    expect(games).toHaveLength(2);
    expect(one('standing').textContent).toMatch(/4\D?321/);
    expect(one('own').textContent).not.toContain('17');
  });

  describe('the way down from the roof', () => {
    const down = (label = 'Asansörle in') => page.root.byClass('roof__cta')[0]!.byTag('button').find((b) => b.textContent === label && !b.hidden);
    const asked = () => line().of('again').length;
    const said = () => page.root.byClass('roof__cta')[0]!.byClass('slip').filter((p) => !p.hidden).map((p) => p.textContent);
    const hosted = (host: number): ServerMessage => ({ t: 'people', host, people: [{ id: ME, name: 'Can', look: 'blue', watch: false, home: 0, here: true }, { id: 2, name: 'Ece', look: 'green', watch: false, home: 1, here: true }] });
    const onRoof = (host: number, over: object = {}): void => {
      upstairs();
      tell(hosted(host), { ...end(1234), opens: now() + 20_000, ...over } as ServerMessage, own);
      pass(1);
    };

    it('is there at once for whoever has the lift, and leads to the waiting room', () => {
      onRoof(ME);
      expect(said()).toEqual([]);
      down()!.click();
      expect(asked()).toBe(1);
    });

    it('says who is being waited for, and is anybody\'s after a while', () => {
      onRoof(2);
      expect(down()).toBeUndefined();
      expect(said()).toEqual(['Ece bekleniyor: asansörü o çağıracak.']);
      pass(20);
      expect(said()).toEqual(['Ece dalmış, asansör sende.']);
      down()!.click();
      expect(asked()).toBe(1);
    });
  });

  it('count the answers before there was a fact to see, when there were any', () => {
    upstairs();
    tell(end(1234), own);
    pass(0.1);
    expect(one('own').textContent).not.toContain('Gözü kapalı');
    tell({ ...own, numbers: { ...own.numbers, blind: 4 } } as ServerMessage);
    pass(0.1);
    expect(one('own__blind').textContent).toBe('Gözü kapalı: 4 doğru');
  });

  it('what the last night had still to say is not said in the lobby of the next round', () => {
    upstairs();
    const hushed = vi.spyOn(Banners.prototype, 'clear');
    events({ e: 'fell', floor: 0 });
    tell(end(1234), own);
    pass(0.1);
    expect(hushed).not.toHaveBeenCalled();
    tell({ t: 'lobby', now: now(), building: 'Sis Han', cats: true, lift: { game: 'night', nights: 3 }, doors: 1 });
    expect(hushed).toHaveBeenCalledOnce();
    hushed.mockRestore();
  });

  describe('the gazette', () => {
    const NUMBERS = { solved: 9, wrong: 5, asGuest: 0, rides: 0, coffees: 0, chains: 0, basement: 0, lastMoment: 0, emotes: 0, walked: 100, paws: 0, caught: 0, detective: 0, slandered: 0, loots: 0, grabs: 0, shamed: 0, brought: 0, bumps: 0 };
    /** A result as the server sends it now. */
    const printed = (score = 1234): ServerMessage => {
      const m = end(score) as Extract<ServerMessage, { t: 'end' }>;
      return { ...m, round: 2, people: m.people.map((p) => ({ ...p, numbers: p.id === ME ? NUMBERS : { ...NUMBERS, wrong: 0 } })) };
    };
    const paper = () => page.body.byClass('gazette')[0];
    const press = (label: string) => page.body.byTag('button').find((b) => b.textContent === label)!.click();
    function roof(): void {
      upstairs();
      tell(printed());
      pass(1);
      page.press('Gazeteyi aç');
    }

    it('is not on offer when the server has sent no numbers', () => {
      upstairs();
      tell(end(1234), own);
      pass(1);
      expect(page.root.textContent).not.toContain('Gazeteyi aç');
      expect(page.root.textContent).toContain('Fotoğrafı indir');
    });

    it('opens on the roof, once, with the story and the table', () => {
      roof();
      page.press('Gazeteyi aç');
      expect(page.body.byClass('gazette')).toHaveLength(1);
      expect(paper()!.textContent).toContain('Sis Han · Sayı 2');
      expect(paper()!.byClass('gazette__stories')[0]!.textContent).toMatch(/Can.*5/);
      expect(paper()!.byTag('tr').map((r) => r.children.length)).toEqual([8, 8, 8]);
      page.body.byTag('dialog')[0]!.close();
      expect(paper()).toBeUndefined();
      page.press('Gazeteyi aç');
      expect(paper()).toBeDefined();
    });

    it('bears the day on which the server says the round ended, or else that of this device', () => {
      const lineOf = (over: object): string => {
        stop?.();
        page.body.replaceChildren();
        upstairs();
        tell({ ...printed(), ...over } as ServerMessage);
        pass(1);
        page.press('Gazeteyi aç');
        return paper()!.byClass('gazette__line')[0]!.textContent;
      };
      // Here it is day 2 already
      expect(lineOf({ day: 1 })).toContain('28 Aralık 2026');
      expect(lineOf({})).toContain('29 Aralık 2026');
    });

    it('may be read to its end in the lobby, until the elevators come', () => {
      roof();
      // The same result again, after a break of the line
      tell(printed());
      expect(paper()).toBeDefined();
      tell({ t: 'lobby', now: 0, building: 'Sis Han', cats: true, lift: { game: 'night', nights: 3 }, doors: 1 });
      pass(1);
      expect(paper()).toBeDefined();
      tell({ t: 'draw', now: 0, ends: 4500, floors: 1 });
      expect(paper()).toBeUndefined();
    });

    it('makes room for the next result, and goes with the screen', () => {
      roof();
      tell(printed(99));
      expect(paper()).toBeUndefined();
      pass(1);
      page.press('Gazeteyi aç');
      expect(paper()).toBeDefined();
    });

    it('puts the table on the clipboard, or in a box to copy from when that is refused', async () => {
      roof();
      const kept: string[] = [];
      const writeText = vi.fn((text: string) => { kept.push(text); return Promise.resolve(); });
      vi.stubGlobal('navigator', { clipboard: { writeText } });
      const box = () => page.body.byClass('gazette__text')[0]!;
      press('Tabloyu kopyala');
      await vi.waitFor(() => expect(page.body.textContent).toContain('Tablo kopyalandı. Bir hücreye yapıştır.'));
      expect(kept[0]!.split('\n')[1]).toBe('Can\t1\t9\t5\t0\t0\t0\tKat Kahramanı');
      expect(kept[0]!.split('\n').at(-1)).toMatch(/^Sis Han\t.+\tGecenin katı: 1\. kat$/);
      expect(box().hidden).toBe(true);
      writeText.mockRejectedValue(new Error('no'));
      press('Tabloyu kopyala');
      await vi.waitFor(() => expect(box().hidden).toBe(false));
      expect(box().value).toBe(kept[0]);
      expect(page.body.textContent).not.toContain('Tablo kopyalandı');
    });
  });

  it('the photo ends up as a file', async () => {
    upstairs();
    tell(end(1234), own);
    pass(1);
    const blob = new Blob(['x']);
    const clicked: string[] = [];
    const create = document.createElement.bind(document);
    Object.assign(document, { createElement: (tag: string) => {
      const el = create(tag);
      if (tag === 'canvas') Object.assign(el, { toBlob: (done: (b: Blob) => void) => done(blob) });
      if (tag === 'a') el.addEventListener('click', () => clicked.push(`${(el as HTMLAnchorElement).download} ${(el as HTMLAnchorElement).href}`));
      return el;
    } });
    const made = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:photo');
    page.press('Fotoğrafı indir');
    await Promise.resolve();
    await Promise.resolve();
    expect(made).toHaveBeenCalledWith(blob);
    expect(clicked).toEqual(['ekip-gecesi.png blob:photo']);
    made.mockRestore();
  });
});

describe('what the others see of somebody', () => {
  const dialog = () => page.body.byTag('dialog').at(-1);

  it('is told at the door, and again when it changes in the lobby', () => {
    open({ closet: fakeCloset(), profile: () => ({ ...NEW_PROFILE, look: 'green', wear: { ...NEW_PROFILE.wear, head: 'bare' }, badges: ['domino'] }) });
    page.root.byTag('form')[0]!.requestSubmit();
    const seen = { look: 'green', wear: '20000', card: { games: 0, full: 0, badges: 1 } };
    expect(line().of('hello')).toEqual([expect.objectContaining(seen)]);
    welcome();
    people(person(ME, { home: null }));
    lobby();
    pass(0.1);
    page.press('Dolap');
    pressIn(dialog()!, 'Renk');
    dialog()!.byTag('input').find((i) => i.value === 'violet')!.dispatchEvent(new Event('change'));
    pass(0.1);
    expect(line().of('look')).toEqual([{ t: 'look', ...seen }]);
    // The elevators do not wait for somebody in front of their wardrobe
    tell({ t: 'draw', now: now(), ends: now() + 4500, floors: 1 });
    pass(0.1);
    expect(dialog()).toBeUndefined();
  });

  it('keeps the face that the building holds, and does not touch the one that was chosen at home since', () => {
    const mine = { ...NEW_PROFILE, wear: { ...NEW_PROFILE.wear, hair: 'curls' as const } };
    const closet = fakeCloset(mine);
    open({ closet, profile: () => closet.profile });
    page.root.byTag('form')[0]!.requestSubmit();
    welcome();
    people(person(ME, { home: null, held: true, wear: '000006043' }));
    lobby();
    pass(0.1);
    page.press('Dolap');
    const tab = dialog()!.byClass('seg__opt')[0]!;
    tab.click();
    const chosen = (): string[] => dialog()!.byTag('input').filter((i) => i.checked).map((i) => i.value);
    expect(dialog()!.byClass('wardrobe__held')).toHaveLength(1);
    expect(chosen()).toEqual(['brown', 'bun', 'chestnut', 'full']);
    pressIn(dialog()!, 'Baş');
    dialog()!.byTag('input').find((i) => i.value === 'headband')!.dispatchEvent(new Event('change'));
    expect(closet.profile.wear).toEqual({ ...mine.wear, head: 'headband' });
  });

  it('stands on a card behind their name, as far as anything is known', () => {
    knock();
    welcome();
    people(person(ME, { home: null }), person(2, { home: null, name: 'Ece', card: { games: 7, full: 2, badges: 12 }, title: 'hero', wear: '70000' }), person(3, { home: null, name: 'Umut' }));
    lobby();
    pass(0.1);
    const cardOf = (name: string): string => {
      one('invite__count').click();
      dialog()!.byClass('guests__name').find((b) => b.textContent.startsWith(name))!.click();
      const text = dialog()!.textContent;
      dialog()!.byTag('button').find((b) => b.textContent === 'Kapat')!.click();
      return text;
    };
    expect(cardOf('Ece')).toBe('EceSon unvanı: Kat KahramanıEkip Gecesi7Tam Bina2Rozet12Kapat');
    expect(cardOf('Umut')).toBe('UmutKapat');
    expect(dialog()).toBeUndefined();
  });
});

describe('the first night of a week with a twist', () => {
  /** What is written over the picture, which should be nothing, and what stands at its edge. */
  function opening(twist: House['twist'], over: Partial<Extract<ServerMessage, { t: 'night' }>> = {}): { over: string[]; edge: () => string; restore: () => void } {
    const written: string[] = [];
    const spies = (['interrupt', 'add'] as const).map((how) => vi.spyOn(Banners.prototype, how).mockImplementation(({ heading }) => void written.push(heading)));
    knock();
    const house: House = { mine: false, season: 1, top: [], rounds: 0, full: 0, weeks: 0, plaques: [], photos: [], twist };
    tell({ t: 'welcome', v: 1, now: now(), id: ME, key: 'secret-key-1', back: false, building: 'Sis Han', house });
    people(person(ME), person(2), person(3));
    tell({ t: 'night', now: now(), night: 1, of: 3, floors: 1, starts: now(), ends: now() + 120_000, hourMs: 20_000, surprise: null, cats: true, ...over });
    place(0, { x: 50, y: 56 });
    beat(0, { p: [[ME, 50, 56, 100, 0]], b: [FLOOR] });
    pass(0.2);
    return { over: written, edge: () => one('log').textContent, restore: () => spies.forEach((s) => s.mockRestore()) };
  }

  it('writes nothing over the picture: that there may be a cat stands at its edge', () => {
    const { over, edge, restore } = opening('crowd', { surprise: 'mix-scale' });
    expect(over).toEqual([]);
    expect(edge()).toBe(CAT_GAME.warning.head);
    restore();
  });
  it('has nothing to say on an ordinary night, nor again on the second', () => {
    for (const night of [{ cats: false }, { night: 2 }]) {
      const { over, edge, restore } = opening('plain', night);
      expect([over, edge()]).toEqual([[], '']);
      restore();
      stop?.();
    }
  });
  it('tells the cat what it is, instead of that there may be one', () => {
    const { edge, restore } = opening('cat', { pranks: [] });
    expect(edge()).toBe(CAT_GAME.role.head);
    restore();
  });
  it('keeps its sign in sight, and tells nobody what to do', () => {
    opening('crowd', { surprise: 'mix-scale' }).restore();
    expect(one('hud__extras').byClass('surprise-chip').map((e) => e.textContent)).toEqual(['Kampanya gecesi']);
    expect(page.root.textContent).not.toContain('Alarm çalan istasyona koş!');
    expect(one('task').classes).not.toContain('is-shown');
  });
  it('begins with the whole building, once in a round, and for nobody who is in a hurry', () => {
    const arriving = (): boolean => one('team').classes.includes('is-arriving');
    opening('plain').restore();
    // Not for those who want everything still
    expect(arriving()).toBe(false);
    stop?.();
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => {} }));
    opening('plain').restore();
    expect(arriving()).toBe(true);
    page.key('m', 'KeyM');
    expect(arriving()).toBe(false);
    stop?.();
    opening('plain', { night: 2 }).restore();
    expect(arriving()).toBe(false);
  });
});

describe('a page in the background', () => {
  it('finds nothing still said that was over long ago', () => {
    knock();
    welcome();
    people(person(ME, { home: null }));
    lobby();
    people(person(ME, { home: null }), person(2, { home: null, bot: true, name: 'Gececi' }));
    pass(1);
    const toasts = () => page.root.byClass('toast').length;
    expect(toasts()).toBe(1);
    page.setVisible(false);
    // Its timers do not run: only the clock does
    vi.setSystemTime(Date.now() + 12_000);
    const later = performance.now() + 12_000;
    const clock = vi.spyOn(performance, 'now').mockReturnValue(later);
    page.setVisible(true);
    expect(toasts()).toBe(0);
    clock.mockRestore();
  });
});

describe('the hidden cat', () => {
  const PRANKS = 'pranks';
  /** Our own night, on a floor with `cats`; `mine`: we are the one. */
  function prowling(mine: readonly ('cup' | 'fur' | 'light')[] | undefined, spot = { x: 77, y: 33 }): void {
    knock();
    welcome();
    people(person(ME), person(2), person(3));
    tell({ t: 'night', now: now(), night: 1, of: 3, floors: 1, starts: now(), ends: now() + 120_000, hourMs: 20_000, surprise: null, cats: true, ...(mine ? { pranks: mine } : {}) });
    place(0, spot);
    beat(0, { p: [[ME, spot.x, spot.y, 100, 0], [2, 60, 70, 100, 0]], b: [FLOOR] });
    pass(0.1);
  }
  const box = () => one(PRANKS);

  it('stands still for two seconds, asks once and again until the room says yes, and gets its tick', () => {
    prowling([]);
    expect(shown(PRANKS)).toBe(true);
    expect(box().textContent).toContain('Kıpırdama…');
    pass(1.7);
    expect(line().of('prank')).toEqual([]);
    pass(0.4);
    expect(line().of('prank')).toEqual([{ t: 'prank', k: 'light', station: null }]);
    pass(0.6);
    expect(line().of('prank')).toHaveLength(2);
    tell({ t: 'pranks', done: ['light'] });
    expect(log()).toBe('Oldu.');
    pass(2);
    expect(line().of('prank')).toHaveLength(2);
    expect(page.root.byClass('is-done').map((e) => e.textContent)).toEqual(['Işığı kıs']);
  });

  it('starts over when it moves, and does nothing at a station that rings', () => {
    prowling([]);
    pass(1.5);
    page.key('a', 'KeyA');
    pass(0.2);
    window.dispatchEvent(Object.assign(new Event('keyup'), { code: 'KeyA', key: 'a' }));
    pass(1.5);
    expect(line().of('prank')).toEqual([]);
    stop?.();
    stop = null;
    prowling(['cup', 'light'], { x: 22, y: 76 });
    events({ e: 'open', alarm: alarm(9, { station: 'arama' }) });
    pass(4);
    expect(line().of('prank')).toEqual([]);
    events({ e: 'close', id: 9, station: 'arama', how: 'timeout', points: 0, cost: 90, by: null });
    // Longer than the others, or it would happen to whoever lingers
    pass(2.6);
    expect(line().of('prank')).toEqual([]);
    pass(0.4);
    expect(line().of('prank')).toEqual([{ t: 'prank', k: 'fur', station: 'arama' }]);
  });

  it('is nothing to see for anybody else, wherever they stand', () => {
    prowling(undefined);
    pass(5);
    expect(shown(PRANKS)).toBe(false);
    expect(line().of('prank')).toEqual([]);
    expect(page.root.textContent).not.toContain('Kıpırdama…');
  });

  it('has what it did still ticked after the page was loaded again', () => {
    prowling(['cup', 'fur']);
    expect(page.root.byClass('is-done')).toHaveLength(2);
  });

  it('cannot start what the night is too short for', () => {
    knock();
    welcome();
    people(person(ME), person(2), person(3));
    tell({ t: 'night', now: now(), night: 1, of: 3, floors: 1, starts: now() - 118_000, ends: now() + 2_000, hourMs: 20_000, surprise: null, cats: true, pranks: [] });
    place(0, { x: 77, y: 33 });
    beat(0, { p: [[ME, 77, 33, 100, 0]], b: [FLOOR] });
    pass(1.9);
    expect(line().of('prank')).toEqual([]);
    expect(box().textContent).not.toContain('Kıpırdama…');
  });

  const dawn = (over: object = {}): number => {
    const t0 = now();
    tell({ t: 'morning', now: t0, night: 1, of: 3, floors: [{ meter: 99_700, next: 99_900, score: 5, alive: true }], offer: [], tools: ['thermos', 'fuse', 'lock'], visits: [], voteEnds: t0 + 34_000, next: t0 + 37_000, surprise: null, trial: { ends: t0 + 15_000, shows: t0 + 22_000 }, ...over });
    place(0, { x: 45, y: 74 }, [], null);
    beat(0, { p: [[ME, 45, 74, 100, 0], [2, 55, 74, 100, 0]] });
    tell({ t: 'ballot', suspects: [ME, 2, 3], stands: [], cast: 0, mine: null });
    return t0;
  };

  it('is asked about in the room, found out in silence, and only then put into words', () => {
    prowling(undefined);
    const t0 = dawn();
    pass(1);
    expect(one('dawn-panel').textContent).toContain('Kedi kimdi?');
    expect(shown('verdict')).toBe(false);
    for (let i = 0; i < 3; i++) {
      pass(4.6);
      beat(0);
    }
    pass((t0 + 15_000 - now()) / 1000);
    tell({ t: 'verdict', k: 'wrong', accused: { id: 2, name: 'Oyuncu 2', look: 'blue' }, cat: { id: 3, name: 'Oyuncu 3', look: 'pink' }, counts: [[2, 1]], worth: -50, points: 0, resident: null });
    pass(1.2);
    // The hood is still up: no word may be quicker
    expect(shown('verdict')).toBe(false);
    pass(1.5);
    expect(shown('verdict')).toBe(true);
    expect(one('verdict__line').textContent).toBe('Oyuncu 2 kedi değildi. Özür borcunuz var.');
    expect(one('verdict__then').classes).not.toContain('is-said');
    expect(one('verdict__worth').textContent).toBe('−0.050');
    expect(one('dawn-panel').textContent).toContain('%99.850');
    beat(0);
    pass(1.6);
    expect(one('verdict__then').classes).toContain('is-said');
    expect(one('verdict__then').textContent).toBe('Asıl kedi: Oyuncu 3.');
    beat(0);
    pass(3.4);
    expect(shown('verdict')).toBe(false);
    expect(one('dawn-panel').textContent).toContain('Oylama sürüyor');
    // Neither a card nor a message for any of it
    expect(line().sent.filter((m) => m.t === 'accuse' || m.t === 'vote')).toEqual([]);
  });

  it('is found after the last night as well, without tools or another night to look forward to', () => {
    prowling(undefined);
    const t0 = dawn({ night: 3, tools: [], voteEnds: now() + 22_000, next: now() + 22_000, last: true });
    pass(0.5);
    expect(page.root.textContent).not.toContain('4. gece');
    for (let i = 0; i < 3; i++) {
      pass(4.7);
      beat(0);
    }
    pass((t0 + 15_000 - now()) / 1000);
    tell({ t: 'verdict', k: 'noCatUndecided', accused: null, cat: null, counts: [[0, 1], [2, 1]], worth: 0, points: 0, resident: 'cup' });
    pass(2.4);
    expect(one('verdict').textContent).toContain('Karar çıkmadı.');
    expect(one('verdict__worth').hidden).toBe(true);
    expect(one('verdict__resident').hidden).toBe(false);
    expect(one('countdown').textContent).toContain('Çatıya çıkıyoruz');
  });

  it('can hide what a guest could have taken, while one is here', () => {
    prowling([], { x: 66, y: 84 });
    pass(3);
    expect(line().of('hide')).toEqual([]);
    people(person(ME), person(2), person(3, { home: 1 }));
    beat(0, { p: [[ME, 66, 84, 100, 0], [3, 50, 50, 100, 0]], b: [FLOOR, FLOOR] });
    pass(1.8);
    expect(line().of('hide')).toEqual([]);
    pass(0.4);
    expect(line().of('hide')).toEqual([{ t: 'hide', thing: 'cup' }]);
  });

  it('has a switch for the host and one for everybody, which survives a reload of the tab', () => {
    knock();
    welcome();
    lobby();
    people(person(ME, { home: null }), person(2, { home: null }));
    pass(0.1);
    const inside = settings();
    const boxes = () => inside.byClass('switch').map((e) => [e.byTag('strong')[0]!.textContent, e.byClass('switch__box')[0]!] as const);
    const flip = (name: string): void => {
      const input = boxes().find(([n]) => n === name)![1];
      input.checked = !input.checked;
      input.dispatchEvent(new Event('change'));
    };
    flip('Kedi kim?');
    expect(line().of('cats')).toEqual([{ t: 'cats', on: false }]);
    flip('Kedi olmak istemiyorum');
    expect(line().of('shy')).toEqual([{ t: 'shy', on: true }]);
    const offered = (): boolean => !inside.byClass('stay-out')[0]!.isHidden;
    expect(offered()).toBe(true);
    tell({ t: 'lobby', now: now(), building: 'Sis Han', cats: false, lift: { game: 'night', nights: 3 }, doors: 1 });
    pass(0.1);
    // Nothing to stay out of
    expect(offered()).toBe(false);
    stop?.();
    open();
    expect(line().of('hello')[0]).toMatchObject({ shy: true });
  });
});

describe('what the room says about guests and rounds', () => {
  const ender = (id: number): void => tell({ t: 'people', host: ME, ender: id, people: [person(ME), person(2), person(3, { home: 1 })] });
  const button = () => page.root.byClass('team-finish')[0]!;

  it('shows the end of the round to whoever may end it, host or not', () => {
    upstairs();
    ender(2);
    pass(0.2);
    expect(button().hidden).toBe(true);
    tell({ t: 'people', host: 2, ender: ME, people: [person(ME), person(2)] });
    pass(0.2);
    expect(button().hidden).toBe(false);
  });

  it('says to those who do not see our hands what we hold, and nobody is told to run to an alarm', () => {
    upstairs([alarm(1)]);
    const line = (hands: Thing | null, more = 0): string => {
      beat(0, { p: [[ME, 50, 60, 100, (Math.max(0, THINGS.indexOf(hands)) << HANDS_SHIFT) | more]] });
      pass(0.2);
      return page.root.textContent;
    };
    expect(line(null)).not.toContain('Alarm çalan istasyona koş!');
    for (const [thing, name] of [['thermos', 'Termos'], ['lock', 'Kilit'], ['clock', 'Ağır saat'], ['cup', 'Fincan'], ['spare', 'Yedek parça'], ['toner', 'Toner'], ['cable', 'Doğru kablo'], ['coffee', 'Kahve']] as const) {
      expect(line(thing)).toContain(`${name} sende.`);
    }
    expect(line(null, DOT.riding)).toContain('Tekerlekli sandalye sende.');
  });

  it('forgets what a station lacked once it is in', () => {
    upstairs([alarm(1, { needs: 'spare' })]);
    page.key('1');
    beat(0, { ev: [{ e: 'fit', id: 1, station: 'odeme', thing: 'spare', by: 2 }] });
    pass(0.2);
    page.key('1');
    expect(line().of('act').length).toBeGreaterThan(0);
  });
});

describe('hands', () => {
  const lacking = alarm(1, { needs: 'spare' } as Partial<AlarmInfo>);
  const SPARE = 1 << 10;
  const ready = (): boolean => page.root.byClass('is-ready').length > 0;

  it('a part that clicks in makes the keys light up, for whoever stands in front of it and for nobody else', () => {
    upstairs([lacking]);
    events({ e: 'fit', id: 1, station: 'odeme', thing: 'spare', by: ME });
    expect(ready()).toBe(false);
    pass(0.6);
    expect(ready()).toBe(true);
    stop!();
    upstairs([lacking], { spot: { x: 50, y: 70 } });
    events({ e: 'fit', id: 1, station: 'odeme', thing: 'spare', by: 2 });
    pass(0.6);
    expect(ready()).toBe(false);
  });

  it('have two keys while there is something in them: to the nearest one, and down', () => {
    upstairs();
    const shownKeys = (): string[] => one('hand-keys').byTag('button').filter((b) => !b.hidden).map((b) => b.attrs.get('aria-label')!);
    expect(shownKeys()).toEqual([]);
    page.key('g', 'KeyG');
    page.key('x', 'KeyX');
    expect(line().of('put')).toEqual([]);
    beat(0, { p: [[ME, 34.5, 34, 100, SPARE], [2, 50, 44, 100, 0]] });
    pass(0.2);
    expect(shownKeys()).toEqual(['Ver', 'Bırak']);
    page.key('g', 'KeyG');
    expect(line().of('meet').at(-1)).toEqual({ t: 'meet', id: 2 });
    page.key('x', 'KeyX');
    expect(line().of('put')).toHaveLength(1);
  });

  it('a press that nothing can come of is answered by the keys, with and without an alarm in front of us', () => {
    const refused = (): number => page.root.byClass('action').filter((e) => e.classes.includes('is-refused')).length;
    upstairs([lacking]);
    page.key('1');
    expect(refused()).toBe(0);
    tell({ t: 'answer', id: 1, r: 'needs' });
    expect(refused()).toBe(4);
    stop!();
    upstairs([lacking], { spot: { x: 50, y: 70 } });
    page.key('1');
    expect(refused()).toBe(4);
    expect(line().of('act')).toEqual([]);
  });

  it('any key wakes a building that is falling asleep, and none is needed while it is awake', () => {
    upstairs();
    const before = line().sent.length;
    page.key('z', 'KeyZ');
    expect(line().sent).toHaveLength(before);
    events({ e: 'drowsy', ends: now() + 20_000 });
    pass(0.1);
    page.key('z', 'KeyZ');
    expect(line().of('meet')).toEqual([{ t: 'meet', id: 0 }]);
  });
});

describe('in a meeting', () => {
  /** What was played with what was said about it. */
  const heard: [name: string, signal: boolean | undefined][] = [];
  const sound = {
    play: (name: string, _combo?: number, about?: { signal?: boolean }) => void heard.push([name, about?.signal]),
    setMuted() {}, setMode() {}, setVolume() {}, setAmbience() {}, setRecord() {}, hearRecord() {}, record: () => null,
  };
  /** The station next to the other one of us. */
  const theirs = OFFICE.room.stations.reduce((a, b) => (distance(b.front, { x: 60, y: 70 }) < distance(a.front, { x: 60, y: 70 }) ? b : a)).id;
  const rings = (alarms: readonly AlarmInfo[]): number => {
    heard.length = 0;
    events(...alarms.map((a): RoomEvent => ({ e: 'open', alarm: a })));
    return heard.filter(([name, signal]) => name === 'alarm' && signal).length;
  };

  it('an alarm rings at the one with the shortest way, and at nobody else', () => {
    upstairs([], { options: { sound, soundMode: () => 'meeting' } });
    expect(rings([alarm(1)])).toBe(1);
    expect(rings([alarm(2, { station: theirs })])).toBe(0);
    expect(heard.filter(([name]) => name === 'alarm')).toEqual([]);
  });

  it('is not lost among those of the others that begin at the same moment', () => {
    upstairs([], { options: { sound, soundMode: () => 'meeting' } });
    expect(rings([alarm(2, { station: theirs }), alarm(1)])).toBe(1);
  });
});

describe('the vacuum cleaner in the waiting room', () => {
  const inLobby = (robot?: Robot | null): void => {
    knock();
    welcome();
    lobby();
    people(person(ME, { home: null }), person(2, { home: null }));
    fun(robot);
    pass(0.2);
  };
  const fun = (robot?: Robot | null): void => tell({ t: 'fun', now: now(), pager: null, slices: 8, eating: [], bell: 0, ...(robot === undefined ? {} : { robot }) });
  const hops = () => line().of('hop').map((m) => m.on);
  const pressIt = (robot: Robot | null = null): void => {
    const { x, y } = robotAt(robot, now());
    pressAt(x, y);
  };
  /** Up to it, and the room says that it is ours. */
  const mount = (): { x: number; y: number } => {
    pressIt();
    pass(2.5);
    const { x, y } = line().of('move').at(-1)!;
    beat(-1, { p: [[ME, x, y, 100, 0]] });
    fun({ by: ME, since: now(), from: { x, y } });
    pass(0.1);
    return { x, y };
  };

  it('is boarded once we are next to it, wherever it has got to by then', () => {
    inLobby(null);
    pressIt();
    expect(hops()).toEqual([]);
    pass(2.5);
    expect(hops()).toEqual([true]);
    const { x, y } = line().of('move').at(-1)!;
    // It has gone on since
    expect(distance({ x, y }, robotAt(null, now()))).toBeLessThan(6);
  });

  it('drives to a bare spot at its own pace, and is left with a press on ourselves', () => {
    inLobby(null);
    const from = mount();
    pressAt(50, 64);
    pass(1);
    const at = line().of('move').at(-1)!;
    expect(hops()).toEqual([true]);
    expect(distance(from, at)).toBeGreaterThan(4);
    expect(distance(from, at)).toBeLessThanOrEqual(TEAM.lobby.speed * TEAM.lobby.robot.pace * 1.1 + 0.5);
    pressAt(at.x, at.y - 0.5);
    expect(hops()).toEqual([true, false]);
  });

  it('is left by whoever wants to use something', () => {
    inLobby(null);
    mount();
    const { x, y, w, h } = LOBBY_OBJECTS.sofa.tap;
    pressAt(x + w / 2, y + h / 2);
    expect(hops()).toEqual([true, false]);
  });

  it('refuses us with a sound of its own while somebody sits on it or the lift counts, and we stay where we are', () => {
    const taken: Robot = { by: 2, since: now(), from: { x: 30, y: 75 } };
    inLobby(taken);
    played = [];
    pressIt(taken);
    pass(1);
    expect(played).toContain('beep');
    expect(hops()).toEqual([]);
    expect(line().of('move')).toEqual([]);
    fun(null);
    tell({ t: 'lobby', now: now(), building: 'Sis Han', cats: true, lift: { game: 'night', nights: 3, leaves: now() + 3_000 }, doors: 1 });
    pressIt();
    pass(0.5);
    expect(hops()).toEqual([]);
  });

  it('is forgotten on the way by whoever chooses a door instead', () => {
    inLobby(null);
    tell({ t: 'lobby', now: now(), building: 'Sis Han', cats: true, lift: NEW_LIFT, doors: 3 });
    pressIt();
    pass(0.1);
    page.key('2');
    pass(3);
    expect(hops()).toEqual([]);
    expect(line().of('move').at(-1)).toMatchObject({ x: lobbyDoors(3)[1]!.x, y: 34 });
  });

  it('that somebody else takes on our way to it says so, and we ask for nothing', () => {
    inLobby(null);
    pressIt();
    pass(0.1);
    fun({ by: 2, since: now(), from: robotAt(null, now()) });
    played = [];
    pass(2);
    expect(played).toContain('beep');
    expect(hops()).toEqual([]);
  });

  it('is only a picture where the room does not know of rides: a message it cannot read would cost us the line', () => {
    inLobby();
    pressIt();
    pass(2.5);
    expect(hops()).toEqual([]);
    // The floor under it is as good as any
    expect(line().of('move').length).toBeGreaterThan(0);
  });
});
