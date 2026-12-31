import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Ctx } from '../ui/scene/paint';
import type { ClientMessage } from '../word-game/protocol';
import { booth } from '../yarisma/art';
import { FILLS, type Fill } from '../yarisma/fills';
import { JAR, jarShelf } from '../yarisma/jars';
import { BOOTH, STAGE, TOWER, plateOf, placeOf } from '../yarisma/seats';
import { SPEAKER } from '../yarisma/pieces';
import { createDesk } from './desk';
import type { Studio } from './hands';
import { asked, wishes } from './model';
import { PRESS_JAR, SHELF, SWAP, bellDrop, hopOf, jarPoint, jarUnder, shelfX } from './shelf';
import { BELL, createStage, rowsOf } from './stage';
import { game, type Seat } from './testing';

type Game = ReturnType<typeof game>;
const WRONG = 'GİZLİSÖZ';

/** The screen of one guesser: their stage and the hands at their desk. */
function screen(g: Game, seat: Seat, calm = false) {
  const sent: ClientMessage[] = [];
  const sounds: string[] = [];
  const stage = createStage((name) => sounds.push(name), calm);
  const now = (): number => g.now() - 1000;
  const studio: Studio = {
    client: () => seat.client, stage, now, play: (name) => sounds.push(name), again: () => {},
    send: (m) => { sent.push(m); const [c, happened] = asked(seat.client, m, g.now()); seat.client = c; stage.hear(c, happened, now()); g.say(seat, m, 50); },
  };
  const desk = createDesk(studio);
  const hear = (): void => {
    const happened = seat.take();
    stage.hear(seat.client, happened, now());
    for (const h of happened) if (h.t === 'refused') desk.refused(h.message);
  };
  const run = (seconds: number): void => { for (let k = 0; k < seconds * 20; k++) { hear(); desk.tick(0.05); stage.tick(0.05, seat.client, now()); } };
  const viewer = () => seat.client.view!.you.team!;
  const at = (fill: Fill) => { const p = jarPoint(viewer(), fill); return { x: p.x, y: p.y - 20 }; };
  return {
    seat, stage, desk, sent, sounds, run, hear, at,
    jar: (fill: Fill) => stage.jarAt(seat.client, at(fill)),
    press(fill: Fill) { const p = at(fill); desk.move(p); desk.down(p, 0); desk.up(p); },
    mine: () => wishes(seat.client)[seat.client.me],
  };
}

/** A game with its towers up: blue's or red's turn, the others waiting. */
function play(calm = false) {
  const g = game();
  const open = (teller: Seat, desks: Seat[], card: number): void => {
    g.say(teller, { t: 'clue', word: WRONG, number: 2 });
    for (const s of desks) g.say(s, { t: 'dart', on: card });
    g.say(desks[0]!, { t: 'open', card }, 2000);
    g.wait(3000);
  };
  const screens = new Map<Seat, ReturnType<typeof screen>>();
  const of = (seat: Seat): ReturnType<typeof screen> => {
    let s = screens.get(seat);
    if (!s) { s = screen(g, seat, calm); screens.set(seat, s); s.hear(); s.run(10); }
    return s;
  };
  return { ...g, of, open };
}

describe('who sees the shelf', () => {
  it('is only a guesser of the team that waits, and the bell is in the floor for them', () => {
    const g = play();
    const waits = g.of(g.off.desks[0]!);
    expect(waits.jar('popcorn')).toBe('popcorn');
    expect(waits.stage.bellDown).toBe(true);
    for (const seat of [g.on.desks[0]!, g.on.teller, g.off.teller, g.owl]) {
      const s = g.of(seat);
      expect(s.stage.bellDown).toBe(false);
      expect(seat.client.view!.you.team === null ? null : s.jar('popcorn')).toBeNull();
    }
  });
  it('rolls out when their turn begins, and the bell comes back', () => {
    const g = play();
    const [waits, played] = [g.of(g.off.desks[0]!), g.of(g.on.desks[0]!)];
    const right = g.card(g.on.teller.client.view!.turn);
    g.open(g.on.teller, g.on.desks, right);
    for (const s of g.on.desks) g.say(s, { t: 'dart', on: 'bell' });
    g.say(g.on.desks[0]!, { t: 'pass' });
    for (const s of [waits, played]) s.run(8);
    expect(waits.stage.bellDown).toBe(false);
    expect(waits.jar('popcorn')).toBeNull();
    // And now it is the others who wait, for the booth of the team that has just been playing
    expect(played.jar('popcorn')).toBe('popcorn');
    expect(played.stage.bellDown).toBe(true);
  });
  it('stays until the wrong card has turned, then the jar leaves and the shelf after it, for good', () => {
    const g = play();
    const waits = g.of(g.off.desks[0]!);
    waits.press('snow');
    g.open(g.on.teller, g.on.desks, g.card('none'));
    waits.hear();
    waits.run(0.3);
    // The room has said it already; this screen has not turned the card yet
    expect(waits.stage.bellDown).toBe(true);
    expect(waits.sounds).not.toContain('showsNothing');
    waits.run(6);
    expect(waits.stage.bellDown).toBe(false);
    expect(waits.sounds).toContain('showsNothing');
    expect(waits.seat.client.view!.shelf[g.on.teller.client.view!.you.team!].fill).toBe('snow');
    // Their turn, and ours again: the booth has its filling, so there is nothing to roll in any more
    g.open(g.off.teller, g.off.desks, g.card('none', 1));
    waits.run(8);
    expect(waits.jar('popcorn')).toBeNull();
    expect(waits.stage.bellDown).toBe(false);
  });
});

describe('a wish', () => {
  it('is a press on a jar, moves with the next press, and a press on one’s own takes it back', () => {
    const g = play();
    const s = g.of(g.off.desks[0]!);
    s.press('popcorn');
    expect(s.mine()).toBe('popcorn');
    expect(s.sent.at(-1)).toEqual({ t: 'wish', fill: 'popcorn' });
    s.run(2);
    s.press('cats');
    expect(s.mine()).toBe('cats');
    s.run(2);
    s.press('cats');
    expect(s.mine()).toBeUndefined();
    expect(s.sent.at(-1)).toEqual({ t: 'unwish' });
    s.run(2);
    expect(s.mine()).toBeUndefined();
    expect(s.sounds.filter((x) => x === 'passed').length).toBe(2);
    expect(s.sounds).toContain('fitted');
  });
  it('of a colleague is seen too, and nothing of it by the other team', () => {
    const g = play();
    const [a, b, c] = [g.of(g.off.desks[0]!), g.of(g.off.desks[1]!), g.of(g.on.desks[0]!)];
    a.press('water');
    b.run(2);
    c.run(2);
    expect(wishes(b.seat.client)[a.seat.client.me]).toBe('water');
    expect(Object.keys(wishes(c.seat.client))).toEqual([]);
    expect(b.sounds).toContain('passed');
  });
  it('that the server refuses is taken back, and the jar says no', () => {
    const g = play();
    const s = g.of(g.off.desks[0]!);
    s.seat.holding = true;
    s.press('water');
    expect(s.mine()).toBe('water');
    s.seat.hear('{"t":"no"}');
    s.hear();
    expect(s.mine()).toBeUndefined();
    expect(s.sounds).toContain('bump');
  });
  it('cannot be made for a jar that is empty: it rattles and nothing is sent', () => {
    const g = play();
    const [first, second] = [g.of(g.off.desks[0]!), g.of(g.on.desks[0]!)];
    first.press('water');
    // Water goes into the booth of the team that plays, which then waits: its own water is off its shelf
    g.open(g.on.teller, g.on.desks, g.card('none'));
    second.run(8);
    expect(second.jar('water')).toBe('water');
    second.press('water');
    expect(second.sent).toEqual([]);
    expect(second.mine()).toBeUndefined();
    expect(second.sounds).toContain('bump');
  });
});

describe('where one can press', () => {
  const owls = STAGE.owls.at.map((d) => ({ l: 1173 / 2 + d - 27, r: 1173 / 2 + d + 27 }));
  it('is a slot of at least 40 pixels a jar, clear of the owls, their shelf, the loudspeaker and each other', () => {
    expect(Math.min(PRESS_JAR.w, PRESS_JAR.up + PRESS_JAR.down)).toBeGreaterThanOrEqual(40);
    for (const viewer of ['blue', 'red'] as const) {
      const slots = FILLS.map((f) => { const p = jarPoint(viewer, f); return { l: p.x - PRESS_JAR.w / 2, r: p.x + PRESS_JAR.w / 2, t: p.y - PRESS_JAR.up, b: p.y + PRESS_JAR.down }; });
      slots.forEach((a, i) => {
        if (i) expect(a.l).toBeCloseTo(slots[i - 1]!.r);
        expect(a.l).toBeGreaterThan(0);
        expect(a.b).toBeLessThanOrEqual(781);
        for (const o of owls) expect(a.r <= o.l || a.l >= o.r).toBe(true);
        expect(a.r <= 1173 / 2 - STAGE.shelf.half || a.l >= 1173 / 2 + STAGE.shelf.half).toBe(true);
        expect(a.r <= SPEAKER.x - 22).toBe(true);
      });
    }
  });
  it('is under every name and every seat of the towers, in every size of team', () => {
    for (let n = 1; n <= 9; n++) {
      const rows = rowsOf(Array.from({ length: n }, (_, i) => i + 1), 1);
      for (const x of [TOWER.x.up, TOWER.x.down]) rows.forEach((row, i) => row.forEach((id) => {
        const seat = placeOf(x, rows, id)!;
        const p = plateOf(3 - rows.length + i, seat, row.length);
        expect(p.y + p.h).toBeLessThanOrEqual(SHELF.y - PRESS_JAR.up);
        expect(seat.desk + 4).toBeLessThanOrEqual(SHELF.y - PRESS_JAR.up);
      }));
    }
  });
  it('never touches, as wood, the shelf of the owls or the loudspeaker', () => {
    // The plank with its outline, as `jarShelf` paints it
    const half = ((FILLS.length * JAR.step) / 2 + 4 + 2.5) * SHELF.k;
    const top = SHELF.y - 3 * SHELF.k;
    expect(top).toBeGreaterThan(STAGE.shelf.y + 26);
    expect(SHELF.x.red - half).toBeGreaterThan(0);
    expect(SHELF.x.red + half).toBeLessThan(1173 / 2 - STAGE.shelf.half);
    expect(SHELF.x.blue + half).toBeLessThan(SPEAKER.x - 12);
  });
  it('is never on the screen together with the bell, at any point of the way from one to the other', () => {
    for (let swap = 0; swap <= 1; swap += 0.005) {
      const bell = bellDrop(swap) < SWAP.deep - 0.01;
      const shelf = swap > SWAP.bell + 1e-9;
      expect(bell && shelf, `at ${swap}`).toBe(false);
    }
  });
  it('takes the jar it looks like', () => {
    expect(jarUnder('red', jarPoint('red', 'water'))).toBe('water');
    expect(jarUnder('blue', jarPoint('blue', 'cats'))).toBe('cats');
    expect(jarUnder('red', BELL)).toBe('water');
    expect(jarUnder('blue', BELL)).toBeNull();
  });
});

describe('the roll', () => {
  it('draws back before it goes, and goes past before it stops', () => {
    for (const [is, ought] of [[bellDrop(0), 0], [bellDrop(1), SWAP.deep], [shelfX('red', 0), SHELF.away.red], [shelfX('red', 1), SHELF.x.red]] as const) expect(is).toBeCloseTo(ought);
    expect(bellDrop(SWAP.bell * 0.25)).toBeLessThan(0);
    expect(shelfX('red', 0.85)).toBeGreaterThan(SHELF.x.red);
    expect(shelfX('blue', 0.85)).toBeLessThan(SHELF.x.blue);
    expect(hopOf(0.05)).toBeLessThan(0);
    expect(hopOf(0.3)).toBeGreaterThan(5);
    expect(hopOf(0.5)).toBeCloseTo(0);
  });
  it('is not there with less motion: the state is at once, and no dart flies', () => {
    const g = play(true);
    const s = g.of(g.off.desks[0]!);
    expect(s.stage.bellDown).toBe(true);
    s.press('balloons');
    expect(s.mine()).toBe('balloons');
    g.open(g.on.teller, g.on.desks, g.card('none'));
    s.run(4);
    expect(s.stage.bellDown).toBe(false);
  });
});

describe('the picture', () => {
  const calls: string[] = [];
  const made = (): Ctx => {
    const gradient = { addColorStop() {} };
    const own: Record<string | symbol, unknown> = {
      getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }), measureText: (t: string) => ({ width: t.length * 6 }),
      createLinearGradient: () => gradient, createRadialGradient: () => gradient, getLineDash: () => [],
    };
    return new Proxy(own, { get: (t, k) => (k in t ? t[k] : () => { calls.push(String(k)); }), set: (t, k, v) => { t[k] = v; return true; } }) as unknown as Ctx;
  };
  beforeAll(() => {
    vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: made }) });
  });
  afterAll(() => vi.unstubAllGlobals());
  const painted = (draw: (ctx: Ctx) => void): number => { const from = calls.length; draw(made()); return calls.length - from; };

  it.each(FILLS)('paints a booth with %s at every level, behind the blind, on the way and in the replay', (fill) => {
    const looks = [{ lift: 0 }, { lift: 0.5, pours: true, arrived: 0.3 }, { lift: 1, tape: true }];
    for (const look of looks) {
      const dry = painted((ctx) => booth(ctx, 'Can', 600, BOOTH.y, BOOTH.w, BOOTH.h, 'calm', { ...look, fill, level: 0, time: 1.3 }));
      for (const level of [0.2, 0.4, 0.6]) {
        expect(painted((ctx) => booth(ctx, 'Can', 600, BOOTH.y, BOOTH.w, BOOTH.h, 'bangs', { ...look, fill, level, time: 1.3 }))).toBeGreaterThan(dry);
      }
    }
  });
  it('paints the shelf, with eight faces on one jar, one gone and one rattling', () => {
    const votes = { water: [], popcorn: ['Can', 'Ada', 'Ece', 'Mert', 'Naz', 'Bora', 'Elif', 'Umut'], balloons: [], snow: ['Ozan'], cats: [] } as const;
    const all = painted((ctx) => jarShelf(ctx, 160, 734, { votes, barred: ['water'], over: 'snow', time: 2 }));
    expect(all).toBeGreaterThan(0);
    expect(painted((ctx) => jarShelf(ctx, 160, 734, { votes, barred: ['water'], gone: 'popcorn', move: { of: 'cats', turn: 0.1 }, time: 2 }))).toBeGreaterThan(0);
  });
});
