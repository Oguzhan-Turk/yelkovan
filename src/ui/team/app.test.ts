import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeCloset } from '../testing-closet';
import { NEW_PROFILE } from '../../meta/profile';
import type { TeamGame } from '../../meta/team-record';
import type { ServerMessage } from '../../team/protocol';
import { Party } from '../../team/testing';
import type { Transport } from '../../team/transport';
import { fakePage, type FakeElement, type FakePage } from '../testing-dom';
import { mountTeam, type TeamOptions } from './index';

vi.mock('./team.css', () => ({}));

const ROOM = 'ab'.repeat(32);
const STEP = 125;
let page: FakePage;
let party: Party;
let frames: Map<number, FrameRequestCallback>;
let observers: { stopped: boolean; target: unknown; tell: () => void }[];
let lines: Transport[];
let stop: (() => void) | null;
const text = () => page.root.textContent;
/** Everything on the page that still wears the flat button of the first screens. */
const flat = () => [...page.root.all(), ...page.body.all()].filter((e) => e.classes.some((c) => /^btn(--|$)/.test(c))).map((e) => e.textContent);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance', 'Date'] });
  page = fakePage();
  frames = new Map();
  observers = [];
  lines = [];
  stop = null;
  let id = 0;
  vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => {
    frames.set(++id, f);
    return id;
  });
  vi.stubGlobal('cancelAnimationFrame', (n: number) => frames.delete(n));
  vi.stubGlobal('ResizeObserver', class {
    stopped = false;
    target: unknown = null;
    constructor(readonly tell: () => void) { observers.push(this); }
    observe(target: unknown) { this.target = target; }
    disconnect() { this.stopped = true; }
  });
});
afterEach(() => {
  stop?.();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** The room, the browser and the bots live through some time together. */
function pass(seconds: number, each: () => void = () => {}): void {
  for (let ms = 0; ms < seconds * 1000; ms += STEP) {
    each();
    for (const bot of party.bots) bot.think(STEP / 1000);
    party.network.advance(STEP);
    vi.advanceTimersByTime(STEP);
    const due = [...frames.values()];
    frames.clear();
    for (const f of due) f(performance.now());
  }
  expect(flat()).toEqual([]);
}
function until(done: () => boolean, each?: () => void): void {
  for (let i = 0; i < 1000; i++) {
    if (done()) return;
    pass(1, each);
  }
  throw new Error(`Still waiting: ${text().slice(0, 200)}`);
}

function open(over: Partial<TeamOptions> = {}, memory = new Map<string, string>()) {
  const games: TeamGame[] = [];
  const left = vi.fn();
  stop = mountTeam(page.root as unknown as HTMLElement, {
    room: ROOM, server: { http: 'http://x', ws: 'ws://x' }, name: 'Can', closet: fakeCloset(), profile: () => ({ ...NEW_PROFILE, playerId: 'f'.repeat(32) }), onBuilding: () => {}, onForget: () => null, postcard: false,
    sound: { play: () => {}, setMuted: () => {}, setMode: () => {}, setVolume: () => {}, setAmbience: () => {}, setRecord: () => {}, hearRecord: () => {}, record: () => null }, soundMode: () => 'on', onSoundMode: () => {}, onName: () => {},
    onRoom: (room) => `https://x/#oda.${room}`, onLeave: left, today: () => 2,
    onGame: (game) => {
      games.push(game);
      return [{ id: 'ekip-ilk', name: 'Ekip Gecesi' }];
    },
    connect: () => {
      const line = party.network.connect();
      lines.push(line);
      return line;
    },
    storage: { getItem: (k) => memory.get(k) ?? null, setItem: (k, v) => void memory.set(k, v) },
    ...over,
  });
  return { games, left, memory };
}
const enter = (): void => page.root.byTag('form')[0]!.requestSubmit();

describe('a whole game, from the door to the roof', () => {
  it('leads through every stage, and home again', () => {
    party = new Party(5, 0);
    const { games, left } = open();
    expect(text()).toContain('davetlisin');
    expect(flat()).toEqual([]);
    enter();
    // First in, so the lever is ours; the others come later
    for (let i = 0; i < 5; i++) party.add();
    pass(1);
    expect(text()).toContain('6 oyuncu');
    page.root.byClass('lift-tab')[0]!.click();
    page.press('+');
    page.press('−');
    page.root.byTag('button').find((b) => b.textContent.startsWith('Asansörleri çağır'))!.click();
    pass(4);
    pass(7);
    expect(text()).toContain('1/3. gece');
    expect(page.root.byClass('chip')).toHaveLength(6);

    until(() => text().includes('Kedi kimdi?'));
    // First of all: who was the cat? It is asked in the room, and answered on foot
    pass(1);
    expect(page.root.byClass('dawn-panel')[0]!.textContent).toContain('Kedi kimdi?');
    until(() => !page.root.byClass('verdict')[0]!.hidden);
    expect(page.root.byClass('verdict__line')[0]!.textContent.length).toBeGreaterThan(10);

    const titles = new Set<string>();
    until(() => page.root.byClass('roof').length > 0, () => titles.add(page.root.byClass('task')[0]?.byTag('strong')[0]?.textContent ?? ''));
    expect([...titles].some((t) => t.startsWith('Sigorta attı!'))).toBe(true);
    expect([...titles].some((t) => t.startsWith('Zincir:'))).toBe(true);
    pass(2);
    expect(text()).toContain('Bu gecenin unvanı');
    expect(games).toHaveLength(1);
    expect(games[0]).toMatchObject({ played: true, day: 2 });
    expect(page.root.byClass('new-badges')).toHaveLength(1);

    page.press('Asansörle in');
    pass(1);
    expect(text()).toContain('oyuncu');
    // Out of the door downstairs, which is where the button used to be
    page.press('KASABA');
    expect(left).toHaveBeenCalledOnce();
  });
});

describe('when the line breaks', () => {
  function inTheNight() {
    party = new Party(6, 5);
    const opened = open();
    enter();
    pass(1);
    party.bots[0]!.start(3);
    pass(12);
    expect(text()).toContain('1/3. gece');
    return opened;
  }
  const cover = () => page.root.byClass('cover')[0]!;

  it('says so calmly, and brings the player back to the same place', () => {
    inTheNight();
    const floor = page.root.byClass('hud__sla')[0]!.textContent;
    const line = lines[0]!;
    line.close();
    line.onClose(null);
    expect(cover().hidden).toBe(false);
    expect(cover().textContent).toContain('kahve molasında');
    pass(2);
    expect(lines).toHaveLength(2);
    expect(cover().hidden).toBe(true);
    expect(page.root.byClass('hud__sla')[0]!.textContent.slice(0, 6)).toBe(floor.slice(0, 6));
    expect(text()).not.toContain('yeniden kuruldu');
  });

  it('goes straight back in after a reload of the tab', () => {
    const { memory } = inTheNight();
    stop!();
    pass(1);
    open({}, memory);
    pass(1);
    expect(text()).toContain('1/3. gece');
    expect(party.bots[0]!.people).toHaveLength(6);
  });

  it('lands everybody in a fresh lobby when the server has forgotten the room, and says why', () => {
    inTheNight();
    const line = lines[0]!;
    party = new Party(8, 2);
    line.onClose(null);
    pass(2);
    expect(text()).toContain('Oda yeniden kuruldu');
    expect(text()).toContain('3 oyuncu');
  });

  it('asks for a reload when the game is of another version, and does not try again', () => {
    inTheNight();
    lines[0]!.onClose('version');
    expect(cover().textContent).toContain('Sayfayı yenile');
    pass(20);
    expect(lines).toHaveLength(1);
  });

  it('leaves nothing running behind', () => {
    inTheNight();
    stop!();
    stop = null;
    vi.advanceTimersByTime(20_000);
    expect(frames.size).toBe(0);
    expect(observers.length).toBeGreaterThan(0);
    // The browser tells whoever watches a picture that it is gone
    for (const { target, tell } of observers) {
      if (!['join__night', 'lift-panel__picture'].some((c) => (target as FakeElement).classes.includes(c))) continue;
      Object.assign(target as FakeElement, { isConnected: false });
      tell();
    }
    expect(observers.every((o) => o.stopped)).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
    pass(1);
    expect(party.bots[0]!.people.find((p) => p.name === 'Can')?.here).toBe(false);
  });
});

describe('strangers on the line', () => {
  it('shows names as text and nothing else, and shrugs off nonsense', () => {
    party = new Party(9, 1);
    open();
    enter();
    pass(1);
    const evil = '<img src=x onerror=alert(1)>';
    const send = (m: unknown) => lines[0]!.onMessage(m as ServerMessage);
    send({ t: 'lobby', now: 1, building: evil });
    send({ t: 'people', host: 77, people: [{ id: 77, name: evil, look: 'blue', watch: false, home: null, here: true }] });
    for (const m of [{ t: 's', now: 1, at: 0, p: 'x', ev: [{ e: 'open' }, 5], b: [null] }, { t: 'morning' }, { t: 'end', floors: 'x' }, { t: 'place', at: -7 }, null, 'x', { t: 'note', k: 'constructor' }]) send(m);
    pass(1);
    expect(page.root.byTag('img')).toEqual([]);
    expect(page.root.all().every((e) => e.innerHTML === '' || e.innerHTML.startsWith('<path'))).toBe(true);
    expect(text()).toContain('<img src=x');
  });
});

describe('the windows over the lobby', () => {
  const dialogs = () => page.body.byTag('dialog');

  it('are in the same dress, and the elevators close the one with the rules', () => {
    party = new Party(5, 0);
    open();
    enter();
    party.add();
    pass(1);
    page.root.byClass('invite__count')[0]!.click();
    expect(dialogs()[0]!.textContent).toContain('Çıkar');
    pass(1);
    dialogs()[0]!.close();
    // In the corner over the picture, where it is in sight at every size
    const help = page.root.byClass('lobby-corner')[0]!.byTag('button').find((b) => b.getAttribute('aria-label') === 'Nasıl oynanır?')!;
    expect(help.isHidden).toBe(false);
    help.click();
    const shown = (): number => page.root.byClass('room-help').length;
    expect(shown()).toBe(1);
    pass(1);
    page.root.byTag('button').find((b) => b.textContent.startsWith('Asansörleri çağır'))!.click();
    pass(4);
    expect(shown()).toBe(0);
    expect(dialogs()).toEqual([]);
  });
});

it('no source of the team screens asks for the old button', () => {
  const sources = import.meta.glob<string>(['./*.ts', '!./*.test.ts'], { query: '?raw', import: 'default', eager: true });
  expect(Object.keys(sources).length).toBeGreaterThan(15);
  expect(Object.entries(sources).filter(([, code]) => /['"` ]btn(?:--\w+)?['"` ]/.test(code)).map(([file]) => file)).toEqual([]);
});

describe('cats', () => {
  it('get floors to visit, a purr and a camera, but no buttons to answer with', () => {
    party = new Party(12, 5);
    open();
    page.root.byClass('switch__box')[0]!.checked = true;
    enter();
    pass(1);
    party.bots[0]!.start(3);
    pass(12);
    const shown = (name: string) => page.root.byClass(name).some((e) => !e.isHidden);
    expect(shown('actions')).toBe(false);
    expect(shown('cat')).toBe(true);
    page.key('2', 'Digit2');
    pass(1);
    expect(page.root.byClass('cat__floor').find((b) => b.getAttribute('aria-pressed') === 'true')!.textContent).toContain('2. kat');
    page.key('r', 'KeyR');
    pass(1);
    expect(shown('caption-bar')).toBe(true);
    page.key('Escape');
    pass(1);
    expect(shown('caption-bar')).toBe(false);
  });
});
