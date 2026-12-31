import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { WORDS } from '../content/word-list';
import type { Ctx } from '../ui/scene/paint';
import type { RoomInfo } from '../word-game/protocol';
import { act, advance, leave, newGame, type Game, type Id } from '../word-game/rules';
import { view, type View } from '../word-game/view';
import { createBooth } from './booth';
import { poseTile } from './booth-art';
import { say, BLANK } from './draft';
import type { FieldOptions } from './field';
import { EMPTY, asked, receive, type Client } from './model';
import { createStage } from './stage';
import { room } from './testing';
import { createWaiting } from './waiting';

/** What a screen says when something happens: read off the letters it writes. `drawn`: every call, while somebody compares. */
let written: string[] = [];
let drawn: string[] | null = null;
function recorder(): Ctx {
  const state: Record<string, unknown> = { canvas: { width: 1173, height: 781 }, globalAlpha: 1 };
  const gradient = { addColorStop: () => {} };
  return new Proxy(state, {
    get: (t, k: string) => k in t ? t[k] : (...a: unknown[]) => {
      if (k === 'fillText') written.push(String(a[0]));
      drawn?.push(`${k} ${a.map((x) => (typeof x === 'number' ? x.toFixed(2) : String(x))).join()}`);
      if (k === 'measureText') return { width: String(a[0]).length * 8 };
      if (k === 'getTransform') return { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
      return k.startsWith('create') ? gradient : undefined;
    },
    set: (t, k: string, x) => { t[k] = x; drawn?.push(`${k}=${String(x)}`); return true; },
  }) as unknown as Ctx;
}
beforeAll(() => {
  vi.stubGlobal('Path2D', class { moveTo() {} lineTo() {} arc() {} arcTo() {} rect() {} closePath() {} bezierCurveTo() {} quadraticCurveTo() {} ellipse() {} addPath() {} roundRect() {} });
  vi.stubGlobal('document', { createElement: () => ({ width: 1, height: 1, style: {}, getContext: () => recorder() }) });
});
afterAll(() => vi.unstubAllGlobals());

const roomOf = (g: Game): RoomInfo => ({
  phase: g.over ? 'end' : 'game',
  people: Object.entries(g.people).map(([id, p]) => ({ id: Number(id), name: `N${id}`, look: 'blue' as const, seat: p.role === 'owl' ? null : p.team, here: p.here, told: false })),
  mics: { blue: null, red: null }, ready: false, host: 1, open: false, mix: null, played: [], streaks: {}, came: null, pace: g.pace, clap: null,
});
const start = (guessers: number, pace: 'normal' | null = null): Game =>
  newGame({ words: WORDS.slice(0, 25), seeds: { words: 1, key: [1, 2, 3, 4] }, teams: { blue: { narrator: 1, guessers: [10, 11].slice(0, guessers) }, red: { narrator: 2, guessers: [20, 21].slice(0, guessers) } }, owls: [30], pace, now: 0 })!;

function screen(me: Id) {
  let client: Client = { ...EMPTY, me };
  let now = 0;
  let last: View | null = null;
  const sounds: string[] = [];
  const stage = createStage((name) => sounds.push(name));
  const feed = (message: Parameters<typeof receive>[1]): void => {
    const [next, happened] = receive(client, message, now);
    client = next;
    stage.hear(client, happened, now);
  };
  const field = { text: '', options: null as unknown as Omit<FieldOptions, 'window'> };
  const booth = createBooth(
    { client: () => client, stage, now: () => now, play: (name) => sounds.push(name), again: () => {}, send: (m) => { const [next, happened] = asked(client, m, now); client = next; stage.hear(client, happened, now); } },
    (options) => { field.options = options; return { place: () => {}, write: (t) => { field.text = t; }, focus: () => {} }; },
  );
  const ctx = recorder();
  const run = (seconds: number): void => { for (let i = 0; i < seconds * 20; i++) { now += 50; booth.watch(true); booth.tick(0.05); stage.tick(0.05, client, now); } };
  return {
    booth, field, sounds, run, stage,
    /** A press on one of the four ways to stand. */
    face(i: number): void {
      const { x, y, w, h } = poseTile(stage.boothAt(client, client.view!.you.team!), i);
      booth.move({ x: x + w / 2, y: y + h / 2 });
      booth.down({ x: x + w / 2, y: y + h / 2 }, 0);
      booth.up({ x: x + w / 2, y: y + h / 2 });
    },
    see(g: Game): void {
      feed({ t: 'room', ...roomOf(g) });
      const v = view(g, me);
      if (!last) feed({ t: 'game', now, view: v });
      else feed({ t: 'g', now, set: Object.fromEntries(Object.entries(v).filter(([k, x]) => JSON.stringify(x) !== JSON.stringify(last![k as keyof View]))) });
      last = v;
    },
    said(): string {
      written = [];
      stage.draw(ctx, client, now, booth.marks());
      booth.draw(ctx);
      return written.join('\n');
    },
    type(text: string): void { if (field.options.key()) { const raw = field.text + text; field.text = field.options.keeps(raw); field.options.changed(field.text, raw); } },
    enter(): void { if (field.options.key()) field.options.enter(); },
  };
}
/** The screen of the narrator whose turn it is, after the towers have risen. */
function telling(g: Game) {
  const [narrator, guesser] = g.turn === 'blue' ? [1, 10] : [2, 20];
  const s = screen(narrator);
  s.see(g);
  s.run(6);
  return { s, narrator, guesser };
}

describe('the sand that has ended a turn', () => {
  it('is said on the board before whoever is next is said to think, for anybody, with one gong', () => {
    for (const viewer of [1, 10, 20, 30]) {
      let g = start(1, 'normal');
      const s = screen(viewer);
      s.see(g);
      s.run(6);
      s.sounds.length = 0;
      g = advance(g, g.clock!.ends + 5000);
      s.see(g);
      s.run(0.1);
      expect(s.said()).toContain('Süre doldu.');
      expect(s.said()).not.toContain('düşünüyor');
      s.run(2);
      expect(s.said()).not.toContain('Süre doldu.');
      expect(s.sounds.filter((name) => name === 'timeout')).toHaveLength(1);
    }
  });
});

describe('a side whose only guesser has left', () => {
  it('is told of on the board, to its narrator as well, and not as their turn', () => {
    const g = start(1);
    const { s, guesser } = telling(g);
    expect(s.said()).toContain('Sıra sende');
    s.see(leave(g, guesser, 5000));
    s.run(2);
    const said = s.said();
    expect(said).not.toContain('Sıra sende');
    expect(said).toContain('Tahmin edecek kimse yok,');
    expect(said).toContain(`N${guesser} bekleniyor.`);
  });
});

describe('a word that is not taken', () => {
  it('because it lies on the board says so for a moment, also for half of a card of two words', () => {
    const g = start(2);
    const { s, narrator } = telling(g);
    const v = view(g, narrator);
    s.type(v.words[3]!.split(' ')[0]!);
    s.enter();
    expect(s.said()).toContain('Bu kelime tahtada.');
    s.run(2.2);
    expect(s.said()).not.toContain('Bu kelime tahtada.');
    const two = { ...v, words: v.words.map((w, i) => (i === 3 ? 'İKİZ KULE' : w)) };
    expect(say({ ...BLANK, word: 'KULE', stepped: 2 }, two)).toEqual({ why: 'board', card: 3 });
  });
  it('because it is a second word says so', () => {
    const { s } = telling(start(2));
    s.type('iki');
    expect(s.said()).not.toContain('Tek kelime.');
    s.type(' ');
    expect(s.said()).toContain('Tek kelime.');
    s.run(2.2);
    expect(s.said()).not.toContain('Tek kelime.');
  });
});

describe('the faces of a narrator', () => {
  it('are said to be seen when a card opens, until they have been chosen twice', () => {
    let g = start(2);
    const { s, narrator } = telling(g);
    expect(s.said()).not.toContain('seni görürler.');
    g = act(g, narrator, { type: 'clue', word: 'DENEMELIK', number: 2 }, 10_000);
    s.see(g);
    s.run(4);
    expect(s.said()).toContain('seni görürler.');
    s.face(1);
    expect(s.said()).toContain('seni görürler.');
    s.face(2);
    expect(s.said()).not.toContain('seni görürler.');
  });
});

describe('the sand along the lane of a narrator', () => {
  it('runs down with their clock and with nobody else\'s', () => {
    const g = start(2, 'normal');
    const { s } = telling(g);
    const ours = g.turn;
    const first = s.stage.sandFor(ours)!;
    s.run(10);
    expect(first).toBeGreaterThan(0.5);
    expect(s.stage.sandFor(ours)!).toBeLessThan(first);
    expect(s.stage.sandFor(ours === 'blue' ? 'red' : 'blue')).toBeNull();
  });
});

/** The waiting room of so many, the first one's screen; `seated`: two in each tower, the first of each with its microphone. */
function lobby(people: number, seated: boolean, calm = false) {
  const r = room(people);
  if (seated) r.seats.forEach((s, i) => r.say(s, { t: 'seat', to: i % 2 ? 'red' : 'blue' }));
  if (seated) r.seats.slice(0, 2).forEach((s, i) => r.say(s, { t: 'mic', team: i % 2 ? 'red' : 'blue' }));
  const me = r.seats[0]!;
  const waiting = createWaiting({ client: () => me.client, send: () => {}, stage: createStage(() => {}, calm), play: () => {}, copy: async () => true, calm });
  const ctx = recorder();
  const run = (seconds: number): void => { for (let i = 0; i < seconds * 20; i++) waiting.tick(0.05); };
  return { r, me, waiting, run, frame: (): string => { drawn = []; written = []; waiting.draw(ctx); const out = drawn.join('\n'); drawn = null; return out; }, said: (): string => { written = []; waiting.draw(ctx); return written.join('\n'); } };
}

describe('"again" with something missing', () => {
  it('says what is missing at once, also when the room has changed since we last looked at it', () => {
    const { r, me, waiting, run, said } = lobby(2, false);
    run(1);
    expect(said()).not.toContain('Rakip');
    // A game goes by, and the room is not the same after it
    r.say(me, { t: 'seat', to: 'blue' });
    waiting.enter();
    waiting.begin();
    run(0.3);
    expect(said()).toContain('Rakip');
  });
});

describe('the waiting room with less motion', () => {
  it('stands still where it would loop', () => {
    for (const [calm, same] of [[true, true], [false, false]] as const) {
      const { run, frame } = lobby(4, true, calm);
      run(20);
      // The first frame makes the pictures that are kept for later
      frame();
      const first = frame();
      run(0.35);
      expect(frame() === first).toBe(same);
    }
  });
});
