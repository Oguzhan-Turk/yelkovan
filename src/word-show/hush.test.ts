import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { WORDS } from '../content/word-list';
import type { RoomInfo } from '../word-game/protocol';
import { act, advance, newGame, type Action, type Game, type Id, type Owner } from '../word-game/rules';
import { view, type View } from '../word-game/view';
import { sprites } from '../ui/kit/sprites';
import type { Ctx } from '../ui/scene/paint';
import { cardAt } from '../yarisma/art';
import { createDesk } from './desk';
import { EMPTY, asked, quiver, receive, type Client } from './model';
import { createStage } from './stage';

/**
 * Two games that differ only in whose one card is. Until it has turned on a screen, that screen draws the same, sounds
 * the same and points the same in both.
 */
let log: string[] = [];
/** Only the frames that are compared are written down: the rest would cost most of the time. */
let writing = false;
function recorder(): Ctx {
  const state: Record<string, unknown> = { canvas: { width: 1173, height: 781 }, globalAlpha: 1, lineWidth: 1, font: '' };
  const kept: Record<string, unknown>[] = [];
  const gradient = { addColorStop: (at: number, ink: string) => { if (writing) log.push(`stop ${at} ${ink}`); } };
  return new Proxy(state, {
    get: (t, k: string) => k in t ? t[k] : (...a: unknown[]) => {
      if (writing) log.push(`${k} ${a.map((x) => (typeof x === 'number' ? x.toFixed(2) : typeof x === 'string' ? x : '·')).join()}`);
      if (k === 'save') kept.push({ ...t });
      if (k === 'restore') Object.assign(t, kept.pop());
      if (k === 'measureText') return { width: String(a[0]).length * 8 };
      if (k === 'getTransform') return { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
      return k.startsWith('create') ? gradient : undefined;
    },
    set: (t, k: string, x) => { t[k] = x; if (writing) log.push(`${k}=${String(x)}`); return true; },
  }) as unknown as Ctx;
}
beforeAll(() => {
  // The second of two games would find the pictures of the first one
  sprites.on = false;
  vi.stubGlobal('Path2D', class { moveTo() {} lineTo() {} arc() {} arcTo() {} rect() {} closePath() {} bezierCurveTo() {} quadraticCurveTo() {} ellipse() {} addPath() {} roundRect() {} });
  vi.stubGlobal('document', { createElement: () => ({ width: 1, height: 1, style: {}, getContext: () => recorder() }) });
});
afterAll(() => {
  sprites.on = true;
  vi.unstubAllGlobals();
});

const BLUE = { narrator: 1, guessers: [10, 11, 12] };
const RED = { narrator: 2, guessers: [20, 21, 22] };
const roomOf = (g: Game): RoomInfo => ({
  phase: g.over ? 'end' : 'game',
  people: Object.entries(g.people).map(([id, p]) => ({ id: Number(id), name: `N${id}`, look: 'blue' as const, seat: p.role === 'owl' ? null : p.team, here: true, told: false })),
  mics: { blue: null, red: null }, ready: false, host: 1, open: false, mix: null, played: [], streaks: {}, came: null, pace: g.pace, clap: null,
});

function screen(me: Id, calm: boolean) {
  let client: Client = { ...EMPTY, me };
  let now = 0;
  let last: View | null = null;
  const sounds: string[] = [];
  const sent: string[] = [];
  const stage = createStage((name) => sounds.push(name), calm);
  const feed = (message: Parameters<typeof receive>[1]): void => {
    const [next, happened] = receive(client, message, now);
    client = next;
    stage.hear(client, happened, now);
  };
  const see = (g: Game): void => {
    feed({ t: 'room', ...roomOf(g) });
    const v = view(g, me);
    if (!last) feed({ t: 'game', now, view: v });
    else feed({ t: 'g', now, set: Object.fromEntries(Object.entries(v).filter(([k, x]) => JSON.stringify(x) !== JSON.stringify(last![k as keyof View]))) });
    last = v;
  };
  const desk = createDesk({
    client: () => client, stage, now: () => now, play: (name) => sounds.push(name), again: () => {},
    send: (m) => { sent.push(m.t); const [next, happened] = asked(client, m, now); client = next; stage.hear(client, happened, now); },
  });
  const ctx = recorder();
  const tick = (): void => { now += 50; desk.tick(0.05); stage.tick(0.05, client, now); };
  const frame = (): void => { tick(); stage.draw(ctx, client, now, desk.marks()); desk.draw(ctx); stage.ending(ctx, client); };
  // What the page itself goes by: its lamp, and whether it asks before it lets somebody go
  const page = (): string => {
    const c = stage.shown(client);
    return `${c.view!.over ? 'over' : 'on'} ${c.view!.you.role} ${c.room!.phase} ${c.view!.turn} bell:${stage.used(client)} darts:${quiver(c)} ${c.view!.opens.length}`;
  };
  return { stage, desk, sounds, sent, see, tick, frame, page };
}

interface Case {
  readonly viewer: Id;
  /** What the card is in the second game; in the first it is ours. */
  readonly other: Owner;
  readonly calm?: boolean;
  readonly pace?: 'normal';
  readonly pointer?: (card: number) => { x: number; y: number };
  /** Somebody of the other team has asked for a filling. */
  readonly wished?: boolean;
  /** The one who watches is given a chair when the turn changes, as the room does it. */
  readonly seated?: boolean;
  /** The card is opened by somebody who walks to it. */
  readonly walked?: boolean;
  /** A hand is on this before the card opens, and stays. */
  readonly holding?: { x: number; y: number };
  /** A press on this while the card is on its way, and with which button. */
  readonly pressing?: { x: number; y: number; button?: number };
  /** A hand that was put there before is taken off while the card is on its way. */
  readonly lets?: boolean;
  /** The sand runs out while the card is walked to: a right one is then followed by the end of the turn. */
  readonly over?: boolean;
}
/** Every frame of the wait, as drawn, with what has sounded and whether the pointer is a hand. */
function wait({ viewer, other, calm = false, pace, pointer, wished, seated, walked, holding, pressing, lets, over }: Case, ours: boolean) {
  const owls = [30, 31];
  let g = newGame({ words: WORDS.slice(0, 25), seeds: { words: 1, key: [1, 2, 3, 4] }, teams: { blue: BLUE, red: RED }, owls, pace: pace ?? null, now: 0 })!;
  const T = g.turn;
  const [on, off] = T === 'blue' ? [BLUE, RED] : [RED, BLUE];
  const key = [...g.key];
  const card = key.indexOf(T);
  // Another of ours, the same in both games: it is opened first, so that the bell is alive
  const first = key.indexOf(T, card + 1);
  if (!ours) {
    const swap = key.indexOf(other);
    [key[card], key[swap]] = [key[swap]!, key[card]!];
  }
  g = { ...g, key };
  const who = viewer === -1 ? on.guessers[0]! : viewer === -2 ? on.guessers[2]! : viewer === -3 ? off.guessers[0]! : viewer;
  const s = screen(who, calm);
  let t = 1000;
  // What comes before the card is only ticked: drawing it would cost most of the time
  const run = (frames: number): void => { for (let i = 0; i < frames; i++) s.tick(); };
  const step = (id: Id, action: Action, frames = 40): void => { t += 2000; g = act(g, id, action, t); s.see(g); run(frames); };
  s.see(g);
  run(160);
  step(on.narrator, { type: 'clue', word: 'DENEMELIK', number: 4 }, 80);
  for (const id of on.guessers.slice(0, 2)) step(id, { type: 'dart', on: first }, 20);
  step(on.guessers[0]!, { type: 'open', card: first }, 80);
  if (wished) step(off.guessers[1]!, { type: 'wish', fill: 'cats' }, 40);
  if (over) t = g.clock!.ends - 2600;
  if (walked) step(on.guessers[0]!, { type: 'walk', card }, 40);
  else for (const id of on.guessers.slice(0, 2)) step(id, { type: 'dart', on: card }, 20);
  if (holding) { s.desk.down(holding, 0); run(4); }
  const at = pointer?.(card);
  if (at) s.desk.move(at);
  s.sounds.length = 0;
  s.sent.length = 0;
  const before = s.page();
  s.frame();
  t = walked ? g.walk!.arrives + 1 : t + 2000;
  g = walked ? advance(g, t) : act(g, on.guessers[0]!, { type: 'open', card }, t);
  if (seated && g.turn !== T && !g.over) g = act(g, 30, { type: 'sit', to: T }, t);
  s.see(g);
  const frames: string[] = [];
  writing = true;
  for (let i = 0; i < 100; i++) {
    log = [];
    if (at) s.desk.move(at);
    if (pressing && i === 3) { s.desk.down(pressing, pressing.button ?? 0); s.desk.up(pressing); }
    if (holding && lets && i === 2) s.desk.up(holding);
    s.frame();
    if (!s.stage.unsaid) break;
    frames.push(`${log.join('\n')}\nsounds ${s.sounds.join()}\nhand ${s.desk.points}\npage ${s.page()}\nsent ${s.sent.join()}`);
  }
  writing = false;
  return { frames, before, game: g };
}
/** The lines of the first frame that differs, for whoever reads a failure. */
function differs(a: readonly string[], b: readonly string[]): string | null {
  if (a.length !== b.length) return `${a.length} frames against ${b.length}`;
  const i = a.findIndex((f, k) => f !== b[k]);
  if (i < 0) return null;
  const [x, y] = [a[i]!.split('\n'), b[i]!.split('\n')];
  const found = x.findIndex((line, k) => line !== y[k]);
  const n = found < 0 ? Math.min(x.length, y.length) : found;
  return `frame ${i} line ${n}: ${x.slice(n - 2, n + 3).join(' / ')} <> ${y.slice(n - 2, n + 3).join(' / ')}`;
}

describe('nothing on a screen tells how a card turns before it has turned', () => {
  const card = (i: number) => cardAt(i);
  const cases: readonly (readonly [string, Omit<Case, 'other'>])[] = [
    ['somebody who watches', { viewer: 31 }],
    ['our own desk, with a dart on it', { viewer: -1 }],
    ['our own desk, without one', { viewer: -2 }],
    ['our own desk in a timed game', { viewer: -1, pace: 'normal' }],
    ['the other team', { viewer: -3 }],
    ['the other team in a timed game', { viewer: -3, pace: 'normal' }],
    ['the other team over the jars on the right', { viewer: -3, pointer: () => ({ x: 979, y: 715 }) }],
    ['the other team over the jars on the left', { viewer: -3, pointer: () => ({ x: 160, y: 715 }) }],
    ['our own desk over another card', { viewer: -2, pointer: () => card(12) }],
    ['our own desk over the bell', { viewer: -2, pointer: () => ({ x: 62, y: 726 }) }],
    ['somebody who watches, with less motion', { viewer: 31, calm: true }],
    ['the team that has wished for a filling', { viewer: -3, wished: true }],
    ['the team that has wished, over the jars', { viewer: -3, wished: true, pointer: () => ({ x: 979, y: 715 }) }],
    ['somebody is given a chair', { viewer: 31, seated: true }],
    ['somebody is given a chair, with less motion', { viewer: 31, seated: true, calm: true }],
    ['the card is walked to, seen by a desk', { viewer: -2, walked: true }],
    ['the card is walked to, seen by the other team', { viewer: -3, walked: true }],
    ['a hand that stays on another card', { viewer: -2, holding: card(12) }],
    ['a press on another card meanwhile', { viewer: -2, pressing: card(12) }],
    ['a press on the bell meanwhile', { viewer: -2, pressing: { x: 62, y: 726 } }],
    ['a press on the shelf meanwhile', { viewer: -2, pressing: { x: 586, y: 706 } }],
    ['the other button on another card meanwhile', { viewer: -2, pressing: { ...card(12), button: 2 } }],
    ['a hand that leaves another card meanwhile', { viewer: -2, holding: card(12), lets: true }],
    ['the sand runs out on the way, seen by a desk', { viewer: -2, walked: true, pace: 'normal', over: true }],
    ['the sand runs out on the way, seen by the other team', { viewer: -3, walked: true, pace: 'normal', over: true }],
  ];
  for (const other of ['none', 'cat'] as const) {
    it.each(cases)(`${other}: %s`, (_, at) => {
      const right = wait({ ...at, other }, true);
      const wrong = wait({ ...at, other }, false);
      expect(right.frames.length).toBeGreaterThan(5);
      if (at.over) expect([right.game.rung, wrong.game.rung]).toEqual([1, 0]);
      expect(differs(right.frames, wrong.frames)).toBeNull();
    });
  }
  it.each(cases)('all through the wait it says what it said before: %s', (_, at) => {
    // A card that ends the game, or the turn: everything about it would have something to tell
    const { frames, before } = wait({ ...at, other: 'cat' }, false);
    for (const frame of frames) expect(frame.split('\n').find((line) => line.startsWith('page '))).toBe(`page ${before}`);
  });
});
