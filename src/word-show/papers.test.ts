import { describe, expect, it } from 'vitest';
import { encodeClient, type ClientMessage } from '../word-game/protocol';
import { WORD_GAME } from '../word-game/config';
import { isStroke, type Paper, type Stroke, type Team } from '../word-game/rules';
import { H, W } from '../yarisma/art';
import { PAPER, fit, smooth } from '../yarisma/pen';
import { SPEAKER, type Rect } from '../yarisma/pieces';
import { AGAIN } from './stage';
import { STAGE, TOWER, seatAt } from '../yarisma/seats';
import { PLATE } from './late';
import { LIFT } from './lift';
import type { Client } from './model';
import { DESK, PAD, createPapers, cut, largeAt, onSheet, padRect, stickAt } from './papers';

const at = (team: Team, x: number, y: number) => ({ x: PAD.x[team] + (x - PAPER.w / 2) * PAD.k, y: PAD.y - 1 + (y - PAPER.h / 2) * PAD.k });
const NAMES = ['Ali', 'Mert', 'Naz', 'Su'];
/** Seat 1 sits red and draws; seat 2, of blue, has opened the wrong card; 3 is red as well. */
const TEAM: Record<number, Team> = { 1: 'red', 2: 'blue', 3: 'red', 4: 'blue' };

function screen(me = 1, host = 1, calm = false) {
  const sent: ClientMessage[] = [];
  const played: string[] = [];
  const floor = new Map<number, number>();
  let shelfGone = true;
  let cleared = false;
  const papers = createPapers({
    stage: {
      seatOf: (_: Client, id: number) => ({ seat: seatAt(TOWER.x[TEAM[id] === 'blue' ? 'up' : 'down'], 2, 0, 2), side: TEAM[id] === 'blue' ? 'up' as const : 'down' as const }),
      places: () => floor,
      get shelfGone() { return shelfGone; },
      clearFloor: (on: boolean) => { cleared = on; },
    },
    play: (name) => played.push(name),
    send: (m) => sent.push(m),
  }, calm);
  const view = {
    words: ['a', 'b'], over: null as null | object, you: { id: me, team: TEAM[me]!, role: 'guesser' },
    people: Object.fromEntries(Object.entries(TEAM).map(([id, team]) => [id, { team, role: 'guesser' }])),
    opens: [] as { by: number; team: Team }[], papers: [] as Paper[],
    pad: null as null | { opening: number; by: number | null; ends: number | null; strokes: readonly Stroke[] | null },
  };
  const client = { me, room: { host, people: NAMES.map((name, i) => ({ id: i + 1, name, look: 'blue' })) }, view } as unknown as Client;
  let now = 0;
  let online = true;
  const run = (seconds = 0.05): void => { for (let t = 0; t < seconds - 1e-9; t += 0.05) { now += 50; papers.tick(0.05, client, now, online); } };
  run();
  return {
    papers, view, client, sent, played, floor, run,
    now: () => now,
    set line(up: boolean) { online = up; },
    set shelf(gone: boolean) { shelfGone = gone; },
    get cleared() { return cleared; },
    /** Seat 2 has walked to a wrong word, and our pad lies open for them. */
    wrong(by = 2): void {
      view.opens.push({ by, team: TEAM[by]! });
      view.pad = { opening: view.opens.length - 1, by: null, ends: null, strokes: null };
      run(0.5);
    },
    drag(points: readonly (readonly [number, number])[]): void {
      papers.down(at(TEAM[me]!, ...points[0]!), 0);
      for (const p of points.slice(1)) papers.move(at(TEAM[me]!, ...p));
      papers.up();
      run();
    },
  };
}
const strokes = (sent: readonly ClientMessage[]): Stroke[] => sent.flatMap((m) => (m.t === 'stroke' ? [m.points] : []));
const circle = (n: number, r = 25): [number, number][] => Array.from({ length: n }, (_, i) => [50 + Math.cos((i / n) * 6.2) * r + (i % 2) * 1.4, 38 + Math.sin((i / n) * 6.2) * r]);

describe('a line as it goes to the room', () => {
  it('is evened out, in whole numbers, and in no more points than the room takes', () => {
    const wobbly: [number, number][] = Array.from({ length: 600 }, (_, i) => [2 + (i % 100) * 0.96, 5 + Math.floor(i / 100) * 11 + (i % 2) * 3]);
    for (const raw of [wobbly, circle(90), [[40, 40], [41, 40]] as [number, number][], [[0, 0], [100, 76]] as [number, number][], [[50, 38]] as [number, number][]]) {
      const line = fit(raw, WORD_GAME.paper.points);
      expect(isStroke(line)).toBe(true);
    }
    // Both ends stay where they were
    expect([fit(wobbly, 40)[0], fit(wobbly, 40).at(-1)]).toEqual([[2, 5], [97, 63]]);
  });
  it('goes through `smooth`, and what is sent is what is shown', () => {
    const s = screen();
    s.wrong();
    // Short enough to need no thinning for the room
    const raw = circle(40, 18);
    s.drag(raw);
    const [line] = strokes(s.sent);
    const given = raw.map((p) => onSheet('red', at('red', ...p)));
    expect(line).toEqual(fit(given, WORD_GAME.paper.points));
    expect(line).not.toEqual(fit(given.filter((_, i) => i % 9 === 0), 40));
    const even = smooth(given);
    for (const [x, y] of line!) expect(even.some(([a, b]) => Math.hypot(a - x, b - y) <= 1)).toBe(true);
    // The room echoes it back: the same, not twice
    expect(() => encodeClient({ t: 'stroke', points: line! })).not.toThrow();
  });
  it('that leaves the sheet ends at its edge', () => {
    expect(cut([50, 38], [150, 38])).toEqual([100, 38]);
    expect(cut([90, 70], [110, 90])).toEqual([96, 76]);
    const s = screen();
    s.wrong();
    s.papers.down(at('red', 50, 38), 0);
    s.papers.move(at('red', 70, 38));
    s.papers.move(at('red', 160, 38));
    expect(s.papers.drawing).toBe(false);
    s.papers.move(at('red', 50, 10));
    s.papers.up();
    expect(strokes(s.sent)).toHaveLength(1);
    expect(strokes(s.sent)[0]!.at(-1)).toEqual([100, 38]);
  });
});

describe('the pad', () => {
  it('waits for the jars to be gone, and takes the bell of the left side down with it', () => {
    const s = screen();
    s.shelf = false;
    s.wrong();
    expect(s.papers.down(at('red', 50, 38), 0)).toBe(false);
    expect(s.cleared).toBe(false);
    s.shelf = true;
    s.run(0.5);
    expect(s.cleared).toBe(true);
    s.view.pad = null;
    s.run();
    expect(s.cleared).toBe(false);
  });
  it('the first press takes the pencil and draws at once; a mere click leaves no dot', () => {
    const s = screen();
    s.wrong();
    s.papers.down(at('red', 50, 38), 0);
    s.papers.up();
    expect(s.sent).toEqual([{ t: 'pencil' }]);
    s.view.pad = { ...s.view.pad!, by: 1, ends: s.now() + 12_000, strokes: [] };
    s.run();
    // With the pencil in hand a click is an eye
    s.drag([[30, 30]]);
    expect(s.sent.at(-1)).toEqual({ t: 'stroke', points: [[30, 30]] });
    expect(s.played).toEqual(['press']);
    const second = screen();
    second.wrong();
    second.drag([[10, 10], [30, 20], [50, 20]]);
    expect(second.sent.map((m) => m.t)).toEqual(['pencil', 'stroke']);
  });
  it('takes no more lines than there are, and the button finishes early', () => {
    const s = screen();
    s.wrong();
    s.drag([[10, 10], [30, 10]]);
    s.view.pad = { ...s.view.pad!, by: 1, ends: s.now() + 12_000, strokes: [] };
    for (let i = 1; i < WORD_GAME.paper.strokes + 3; i++) s.drag([[10 + i, 5 + (i % 22) * 3], [40 + i, 5 + (i % 22) * 3]]);
    expect(strokes(s.sent)).toHaveLength(WORD_GAME.paper.strokes);
    const t = screen();
    t.wrong();
    const stick = stickAt('red');
    const press = { x: stick.x + stick.w / 2, y: stick.y + stick.h / 2 };
    // Nothing to stick on yet
    t.papers.down(press, 0);
    expect(t.sent.map((m) => m.t)).toEqual(['pencil']);
    t.view.pad = { ...t.view.pad!, by: 1, ends: t.now() + 12_000, strokes: [] };
    t.drag([[10, 10], [30, 10]]);
    t.papers.down(press, 0);
    t.run(0.5);
    expect(t.sent.at(-1)).toEqual({ t: 'drawn' });
    expect(t.papers.down(at('red', 50, 38), 0)).toBe(false);
  });
  it('has one ink for all its lines: where it ends, the line does', () => {
    const s = screen();
    s.wrong();
    s.view.pad = { ...s.view.pad!, by: 1, ends: s.now() + 12_000, strokes: [] };
    for (let i = 0; i < 15; i++) s.drag(circle(200));
    const sent = strokes(s.sent);
    expect(sent.reduce((n, line) => n + line.length, 0)).toBe(WORD_GAME.paper.ink);
    expect(sent.at(-1)!.length).toBeLessThan(sent[0]!.length);
    const before = s.sent.length;
    s.drag([[10, 10], [30, 10]]);
    expect(s.sent).toHaveLength(before);
  });
  it('asks for the pencil once, and the second line does not wait for the answer', () => {
    const s = screen();
    s.wrong();
    s.drag([[10, 10], [30, 10]]);
    s.drag([[10, 30], [30, 30]]);
    expect(s.sent.map((m) => m.t)).toEqual(['pencil', 'stroke', 'stroke']);
    // A no that finds the pad ours takes nothing away
    s.view.pad = { ...s.view.pad!, by: 1, ends: s.now() + 12_000, strokes: [] };
    s.papers.refused({ t: 'pencil' });
    s.drag([[10, 50], [30, 50]]);
    s.papers.down(at('red', 60, 60), 0);
    s.papers.up();
    s.run();
    expect(strokes(s.sent)).toHaveLength(4);
    // The next opening asks anew
    s.view.pad = null;
    s.run(0.5);
    s.wrong(4);
    s.drag([[10, 10], [30, 10]]);
    expect(s.sent.filter((m) => m.t === 'pencil')).toHaveLength(2);
  });
  it('does not stick while the line is down, and afterwards shows what the room has', () => {
    const s = screen();
    s.wrong();
    s.drag([[10, 10], [30, 10]]);
    s.view.pad = { ...s.view.pad!, by: 1, ends: s.now() + 300, strokes: [[[10, 10], [30, 10]]] };
    s.run();
    s.line = false;
    s.run(1);
    expect(s.sent.map((m) => m.t)).toEqual(['pencil', 'stroke']);
    expect(s.papers.drawing).toBe(false);
    // Back, with the pad still ours and two lines of ours that never arrived
    s.line = true;
    s.view.pad = { ...s.view.pad!, by: 1, ends: s.now() + 8000, strokes: [] };
    s.run();
    s.drag([[10, 30], [30, 30]]);
    s.line = false;
    s.drag([[10, 50], [30, 50]]);
    s.line = true;
    s.run();
    // Nothing on the pad that the room has not: there is nothing to stick on
    const stick = stickAt('red');
    s.papers.down({ x: stick.x + stick.w / 2, y: stick.y + stick.h / 2 }, 0);
    s.papers.up();
    expect(s.sent.map((m) => m.t)).not.toContain('drawn');
  });
  it('shows whoever lost the race who has it, also when they have finished already', () => {
    for (const gone of [false, true]) {
      const s = screen();
      s.wrong();
      s.papers.down(at('red', 10, 10), 0);
      s.papers.up();
      if (gone) { s.view.pad = null; s.view.papers = [{ opening: 0, by: 3, strokes: [[[10, 10], [20, 20]]] }]; }
      else s.view.pad = { ...s.view.pad!, by: 3, ends: s.now() + 12_000 };
      s.run();
      s.papers.refused({ t: 'pencil' });
      s.run(PAD.face - 0.3);
      expect(s.papers.shows).toBe(3);
      s.run(1);
      expect(s.papers.shows).toBe(null);
    }
  });
  it('at zero the half line goes, and then that it is done', () => {
    const s = screen();
    s.wrong();
    s.papers.down(at('red', 10, 10), 0);
    s.view.pad = { ...s.view.pad!, by: 1, ends: s.now() + 200, strokes: [] };
    s.papers.move(at('red', 40, 40));
    s.run(0.5);
    expect(s.sent.map((m) => m.t)).toEqual(['pencil', 'stroke', 'drawn']);
  });
  it('closes by itself when the clue comes', () => {
    const s = screen();
    s.wrong();
    s.papers.down(at('red', 10, 10), 0);
    s.view.pad = null;
    s.run(0.5);
    expect(s.papers.drawing).toBe(false);
    expect(s.papers.down(at('red', 50, 38), 0)).toBe(false);
  });
  it('shows the others who has it, and goes', () => {
    const s = screen(3);
    s.wrong();
    s.view.pad = { ...s.view.pad!, by: 1, ends: s.now() + 12_000 };
    s.run(PAD.face - 0.4);
    // A press on it is nobody's business
    expect(s.papers.down(at('red', 50, 38), 0)).toBe(true);
    s.run(1);
    expect(s.papers.down(at('red', 50, 38), 0)).toBe(false);
    expect(s.sent).toEqual([]);
  });
  it('gives up what was drawn when another was quicker', () => {
    const s = screen();
    s.wrong();
    s.drag([[10, 10], [30, 20]]);
    s.papers.refused({ t: 'pencil' });
    s.view.pad = { ...s.view.pad!, by: 3, ends: s.now() + 12_000 };
    s.run();
    const before = s.sent.length;
    s.drag([[10, 40], [30, 40]]);
    expect(s.sent).toHaveLength(before);
  });
  it('covers nothing that can be pressed', () => {
    const apart = (a: Rect, b: Rect): boolean => a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y;
    const owls: Rect = { x: W / 2 - STAGE.shelf.half - 6, y: STAGE.owls.y - 58, w: STAGE.shelf.half * 2 + 12, h: 90 };
    const speaker: Rect = { x: SPEAKER.x - 20, y: SPEAKER.y - 20, w: 40, h: 40 };
    for (const team of ['blue', 'red'] as const) {
      const pad = padRect(team);
      for (const other of [owls, speaker, LIFT, PLATE]) expect(apart(pad, other), team).toBe(true);
      expect([pad.x >= 0, pad.x + pad.w <= W, pad.y + pad.h <= H]).toEqual([true, true, true]);
    }
  });
});

describe('the papers on the desks', () => {
  const drawn: Stroke = [[10, 10], [40, 40]];

  it('stay inside the window and clear of the darts, on every seat of a full tower', () => {
    for (const tier of [0, 1, 2]) for (const n of [1, 2, 3]) for (let q = 0; q < n; q++) for (const side of ['up', 'down'] as const) {
      const seat = seatAt(TOWER.x[side], tier, q, n);
      for (const out of DESK.spots) {
        const x = seat.x + (side === 'up' ? -1 : 1) * out;
        const half = (PAPER.w * DESK.k) / 2;
        expect([x - half > 0, x + half < W]).toEqual([true, true]);
        // The darts of our own seat stand at 25 to the inside, ten to either side
        expect((x - seat.x) * (side === 'up' ? 1 : -1) + half).toBeLessThanOrEqual(24);
      }
    }
  });
  it('lie at most three to a desk, the newest last', () => {
    const s = screen();
    for (let i = 0; i < 5; i++) s.view.opens.push({ by: 2, team: 'blue' });
    s.view.papers = [0, 1, 2, 3, 4].map((opening) => ({ opening, by: 1, strokes: [drawn] }));
    s.run();
    expect(s.papers.lying.map((p) => p.opening)).toEqual([2, 3, 4]);
  });
  it('one that comes after its card flies there and lands with a sound; one that comes with it is simply there', () => {
    const s = screen(3);
    s.wrong();
    s.view.pad = null;
    s.view.papers = [{ opening: 0, by: 1, strokes: [drawn] }];
    s.run(0.1);
    expect(s.played).toEqual([]);
    s.run(1);
    expect(s.played).toEqual(['fitted']);
    const t = screen(3);
    t.view.opens.push({ by: 2, team: 'blue' });
    t.view.papers = [{ opening: 0, by: null, strokes: null }];
    t.run(1);
    expect(t.played).toEqual([]);
    expect(t.papers.lying).toHaveLength(1);
  });
  it('with less motion nothing flies', () => {
    const s = screen(3, 1, true);
    s.wrong();
    s.view.pad = null;
    s.view.papers = [{ opening: 0, by: 1, strokes: [drawn] }];
    s.run(1);
    expect(s.played).toEqual([]);
    expect(s.papers.lying).toHaveLength(1);
  });
  it('the ready one waits until whoever it is for is back at the desk', () => {
    const s = screen();
    s.floor.set(2, 500);
    s.view.opens.push({ by: 2, team: 'blue' });
    s.view.papers = [{ opening: 0, by: null, strokes: null }];
    s.run();
    expect(s.papers.lying).toEqual([]);
    s.floor.clear();
    s.run();
    expect(s.papers.lying).toHaveLength(1);
  });
  const lyingOne = (host = 1, host_may: Stroke[] | null = [drawn]) => {
    const s = screen(1, host);
    s.view.opens.push({ by: 2, team: 'blue' });
    s.view.papers = [{ opening: 0, by: host_may ? 3 : null, strokes: host_may }];
    s.run();
    const p = s.papers.lying[0]!;
    const big = largeAt('blue', p.y);
    return { s, note: { x: p.x, y: p.y }, inBig: { x: big.cx, y: big.cy }, tear: { x: big.cx + 50, y: big.y + big.h - 19 }, away: { x: 600, y: 300 } };
  };

  it('comes up large under a resting pointer, lets everything through, and goes as the pointer leaves', () => {
    const { s, note, inBig, tear, away } = lyingOne();
    s.papers.move(note);
    s.run(DESK.dwell + 0.1);
    expect(s.papers.large).toEqual({ opening: 0, kept: false });
    expect(s.papers.covers(inBig)).toBe(false);
    s.papers.move(tear);
    expect(s.papers.points).toBe(false);
    expect(s.papers.down(tear, 0)).toBe(false);
    expect(s.sent).toEqual([]);
    s.papers.move(away);
    s.run(0.15);
    expect(s.papers.large).toBe(null);
  });
  it('waits longer while our own team guesses, when the pointer may be on its way to a word', () => {
    const { s, note } = lyingOne();
    Object.assign(s.view, { phase: 'guess', turn: 'red' });
    s.papers.move(note);
    s.run(DESK.busy - 0.15);
    expect(s.papers.large).toBe(null);
    s.run(0.25);
    expect(s.papers.large).not.toBe(null);
  });
  it('is kept up by a press, until a press elsewhere, Escape, or the dark of a turning card', () => {
    const { s, note, inBig, away } = lyingOne();
    expect(s.papers.down(note, 0)).toBe(true);
    s.papers.move(away);
    s.run(1);
    expect(s.papers.large).toEqual({ opening: 0, kept: true });
    expect(s.papers.covers(inBig)).toBe(true);
    expect(s.papers.down(inBig, 0)).toBe(true);
    // The press that puts it away is for whatever it is on
    expect(s.papers.down(away, 0)).toBe(false);
    expect(s.papers.large).toBe(null);
    s.papers.down(note, 0);
    s.papers.close();
    expect(s.papers.large).toBe(null);
    s.papers.down(note, 0);
    s.papers.hush(true);
    expect(s.papers.large).toBe(null);
  });
  it('can be taken down from the kept one by whoever keeps the room, by nobody else; the ready one not at all', () => {
    for (const [host, strokesOf, may] of [[1, [drawn], true], [3, [drawn], false], [1, null, false]] as const) {
      const { s, note, tear } = lyingOne(host, strokesOf as Stroke[] | null);
      s.papers.down(note, 0);
      s.papers.move(tear);
      s.papers.down(tear, 0);
      expect(s.sent).toEqual(may ? [{ t: 'tear', opening: 0 }] : []);
    }
  });
  it('lies on the desks of the waiting room between two games, to be looked at and taken down there', () => {
    const { s } = lyingOne();
    s.view.over = { why: 'done' };
    const seat = seatAt(TOWER.x.up, 0, 0, 2);
    s.papers.tick(0.05, s.client, 1000, true, (id, team) => (id === 2 && team === 'blue' ? { seat, side: 'up' } : null));
    expect(s.papers.lying.map((p) => [p.opening, p.y])).toEqual([[0, seat.desk + 2]]);
    const p = s.papers.lying[0]!;
    expect(s.papers.down({ x: p.x, y: p.y }, 0)).toBe(true);
    const big = largeAt('blue', p.y);
    s.papers.down({ x: big.cx + 50, y: big.y + big.h - 19 }, 0);
    expect(s.sent).toEqual([{ t: 'tear', opening: 0 }]);
    // Whoever no longer sits there takes it along
    s.papers.tick(0.05, s.client, 1100, true, () => null);
    expect(s.papers.lying).toEqual([]);
  });
  it('comes up inside the window from every floor of both towers', () => {
    for (const team of ['blue', 'red'] as const) for (const tier of [0, 1, 2]) {
      const big = largeAt(team, seatAt(TOWER.x[team === 'blue' ? 'up' : 'down'], tier, 0, 3).desk);
      expect([big.x >= 0, big.y >= 0, big.x + big.w <= W, big.y + big.h <= H]).toEqual([true, true, true, true]);
      // Nor over the button that starts the next game
      expect(big.x + big.w <= AGAIN.x || big.x >= AGAIN.x + AGAIN.w).toBe(true);
    }
  });
});
