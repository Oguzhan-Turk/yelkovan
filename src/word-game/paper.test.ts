import { describe, expect, it } from 'vitest';
import { WORD_GAME, type Pace } from './config';
import { WORD_PROTOCOL, decodeClient, encodeClient } from './protocol';
import { abandon, act, advance, due, guessers, inkOf, join, leave, narrator, other, tear, watching, type Action, type Game, type Id, type Stroke } from './rules';
import { follow, newNotes, tallyOf } from './tally';
import { card, clue, randomGame, table } from './testing';
import { view } from './view';

const { ms: MS, graceMs: GRACE, strokes: MOST, points: POINTS, ink: INK } = WORD_GAME.paper;
const LINE: Stroke = [[10, 10], [50, 40], [100, 76]];
const DOT: Stroke = [[0, 0]];
const at = (g: Game, id: Id, now: number, action: Action): Game => act(g, id, action, now);
/** The first guesser of the team whose turn it is walks to a wrong word, and arrives at `arrived`. */
function wrong(from: Game, now = 1000, owner: 'none' | 'cat' = 'none') {
  const g = clue(from, 2, now);
  const walker = guessers(g, g.turn)[0]!;
  const walk = at(g, walker, now, { type: 'walk', card: card(g, owner) });
  const arrived = walk.walk!.arrives;
  const next = advance(walk, arrived);
  return { g: next, arrived, walker, desks: guessers(next, other(g.turn)), teller: narrator(next, other(g.turn))!, ours: guessers(next, g.turn), team: other(g.turn) };
}
/** Somebody has the pen from `t` on. */
function drawing(pace: Pace | null = null) {
  const w = wrong(table(3, { pace }), pace ? WORD_GAME.timer.stands.opening : 1000);
  const t = w.arrived + 2000;
  const by = w.desks[1]!;
  return { ...w, t, by, g: at(w.g, by, t, { type: 'pencil' }) };
}

describe('the pad', () => {
  it('lies open for the other team as soon as somebody has walked to a wrong word, and nobody has the pen yet', () => {
    const { g, team, walker } = wrong(table());
    expect([g.pad, g.papers, g.turn, g.phase]).toEqual([{ opening: 0, team, by: null, ends: null, strokes: [] }, [], team, 'clue']);
    expect(g.opens[g.pad!.opening]!.by).toBe(walker);
    expect(due(g)).toBeNull();
  });
  it('not for a right word, one opened from the desks, or a card that ends the game', () => {
    const g = clue(table());
    const walk = (owner: Parameters<typeof card>[1]): Game => { const w = at(g, guessers(g, g.turn)[0]!, 0, { type: 'walk', card: card(g, owner) }); return advance(w, w.walk!.arrives); };
    expect([walk(g.turn).pad, walk(g.turn).papers]).toEqual([null, []]);
    expect([walk('cat').pad, walk('cat').papers, walk('cat').over?.why]).toEqual([null, [], 'cat']);
    const on = card(g, 'none');
    const desk = guessers(g, g.turn).reduce((x, id) => at(x, id, 0, { type: 'dart', on }), g);
    const opened = at(desk, guessers(g, g.turn)[0]!, 0, { type: 'open', card: on });
    expect([opened.turn, opened.pad, opened.papers]).toEqual([other(g.turn), null, []]);
    // The last word of the others ends the game as well
    let last = g;
    const theirs = g.key.flatMap((o, i) => (o === other(g.turn) ? [i] : []));
    last = { ...last, opens: theirs.slice(1).map((c) => ({ card: c, team: other(g.turn), by: 12, alone: false })) };
    const end = at(last, guessers(g, g.turn)[0]!, 0, { type: 'walk', card: theirs[0]! });
    const over = advance(end, end.walk!.arrives);
    expect([over.over?.why, over.pad, over.papers]).toEqual(['words', null, []]);
  });
  it('against the imaginary rival there is none: the ready paper is there at once', () => {
    const g = clue(table(2, { teams: { blue: { narrator: 1, guessers: [2, 3] } } }));
    const w = at(g, 2, 0, { type: 'walk', card: card(g, 'none') });
    const next = advance(w, w.walk!.arrives);
    expect([next.phase, next.pad, next.papers]).toEqual(['rival', null, [{ opening: 0, by: null, strokes: null }]]);
    expect(at(next, 3, 9000, { type: 'pencil' })).toBe(next);
  });
  it('the first at a desk of that team has the pen, and nobody else gets it', () => {
    const { g, desks, teller, ours } = wrong(table());
    for (const id of [teller, ...ours, narrator(g, other(g.turn))!, 30, 999]) expect(at(g, id, 5000, { type: 'pencil' })).toBe(g);
    const taken = at(g, desks[1]!, 5000, { type: 'pencil' });
    expect(taken.pad).toMatchObject({ by: desks[1], ends: 5000 + MS, strokes: [] });
    for (const id of desks) expect(at(taken, id, 5001, { type: 'pencil' })).toBe(taken);
    for (const id of [desks[0]!, teller, ours[0]!]) for (const action of [{ type: 'stroke', points: LINE }, { type: 'drawn' }] as const) expect(at(taken, id, 5002, action)).toBe(taken);
    // Without the pen there are no lines
    expect(at(g, desks[0]!, 5000, { type: 'stroke', points: LINE })).toBe(g);
  });
});

describe('a drawing', () => {
  const paper = (g: Game) => g.papers.at(-1);
  it('has at most so many lines, and is finished with the last', () => {
    let { g, by, t } = drawing();
    for (let n = 1; n < MOST; n++) g = at(g, by, t + n, { type: 'stroke', points: n % 2 ? LINE : DOT });
    expect([g.pad!.strokes.length, g.papers]).toEqual([MOST - 1, []]);
    g = at(g, by, t + MOST, { type: 'stroke', points: LINE });
    expect([g.pad, paper(g)!.strokes!.length, paper(g)!.by, paper(g)!.opening]).toEqual([null, MOST, by, 0]);
    expect(at(g, by, t + 50, { type: 'stroke', points: LINE })).toBe(g);
  });
  it('has so much ink: the line that needs more ends where it does, and with it the paper', () => {
    const line = (points: number): Stroke => Array.from({ length: points }, (_, i) => [i, i] as const);
    const draw = (lengths: readonly number[]) => {
      const { g, by, t } = drawing();
      return lengths.reduce((x, n, i) => at(x, by, t + i, { type: 'stroke', points: line(n) }), g);
    };
    const full = Array.from({ length: INK / POINTS - 1 }, () => POINTS);
    const almost = draw([...full, POINTS - 1]);
    expect([almost.papers, inkOf(almost.pad!.strokes)]).toEqual([[], INK - 1]);
    // One point is left, and so it is a dot
    for (const [last, kept] of [[[1], 1], [[POINTS], 1]] as const) {
      const g = draw([...full, POINTS - 1, ...last]);
      expect([g.pad, inkOf(paper(g)!.strokes!), paper(g)!.strokes!.at(-1)]).toEqual([null, INK, line(kept)]);
    }
    // Exactly used up, and cut in the middle
    expect([draw([...full, POINTS])].map((g) => [g.pad, inkOf(paper(g)!.strokes!)])).toEqual([[null, INK]]);
    expect(paper(draw([...full, 25, 30]))!.strokes!.slice(-2)).toEqual([line(25), line(POINTS - 25)]);
    // What is no line is not cut into one
    expect(draw([...full, POINTS - 1, POINTS + 1]).pad).toEqual(almost.pad);
  });
  it('is finished when the time is up, with a second for what was on its way', () => {
    const { g, by, t } = drawing();
    const one = at(g, by, t + 100, { type: 'stroke', points: LINE });
    expect(due(one)).toBe(t + MS + GRACE);
    expect(advance(one, t + MS + GRACE - 1)).toBe(one);
    expect(at(one, by, t + MS + GRACE - 1, { type: 'stroke', points: DOT }).pad!.strokes).toEqual([LINE, DOT]);
    const over = advance(one, t + MS + GRACE);
    expect([over.pad, over.papers, over.turn, over.phase]).toEqual([null, [{ opening: 0, by, strokes: [LINE] }], one.turn, 'clue']);
    expect(at(one, by, t + MS + GRACE, { type: 'stroke', points: DOT }).papers).toEqual(over.papers);
  });
  it('is finished with the clue, when the drawer says so, goes to the owls or takes the microphone, and when the game is broken off', () => {
    const { g, by, t, teller } = drawing();
    const one = at(g, by, t + 100, { type: 'stroke', points: LINE });
    const mine = [{ opening: 0, by, strokes: [LINE] }];
    const now = t + 200;
    const said = clue(one, 1, now);
    expect([said.phase, said.pad, said.papers]).toEqual(['guess', null, mine]);
    expect([at(one, by, now, { type: 'drawn' }), at(one, by, now, { type: 'sit', to: 'owl' }), watching(one, by, true), at(leave(one, teller, now), by, now, { type: 'mic', team: one.turn }), abandon(one)].map((x) => [x.pad, x.papers])).toEqual(Array.from({ length: 5 }, () => [null, mine]));
    // Somebody else who comes and goes changes nothing
    expect([leave(one, teller, now), at(one, guessers(one, one.turn).find((id) => id !== by)!, now, { type: 'sit', to: 'owl' })].map((x) => x.pad)).toEqual([one.pad, one.pad]);
  });
  it('with nothing on it is the ready one, and nobody hears who had the pen', () => {
    const { g, by, t } = drawing();
    for (const x of [at(g, by, t + 1, { type: 'drawn' }), advance(g, t + MS + GRACE), clue(g, 1, t + 1), clue(wrong(table()).g, 1, 9000)]) expect([x.pad, x.papers]).toEqual([null, [{ opening: 0, by: null, strokes: null }]]);
  });
  it('goes on when the line of the drawer breaks: theirs again when they are back, and finished in time if they are not', () => {
    const { g, by, t } = drawing();
    const one = at(g, by, t + 100, { type: 'stroke', points: LINE });
    const gone = leave(one, by, t + 200);
    expect(gone.pad).toEqual(one.pad);
    const others = guessers(gone, gone.turn);
    for (const id of others) expect(at(gone, id, t + 300, { type: 'pencil' })).toBe(gone);
    expect(advance(gone, t + MS + GRACE).papers).toEqual([{ opening: 0, by, strokes: [LINE] }]);
    const back = join(gone, by, t + 3000);
    expect(view(back, by).pad).toEqual({ opening: 0, by, ends: t + MS, strokes: [LINE] });
    expect(at(back, by, t + 3100, { type: 'stroke', points: DOT }).pad!.strokes).toEqual([LINE, DOT]);
  });
  it('whoever finds their chair taken has no pen either', () => {
    const eight = drawing();
    const people = { ...eight.g.people };
    for (let id = 50; Object.values(people).filter((p) => p.role === 'guesser' && p.team === eight.team).length <= WORD_GAME.team.most; id++) people[id] = { role: 'guesser', team: eight.team, here: true };
    const gone = leave({ ...at(eight.g, eight.by, eight.t + 1, { type: 'stroke', points: LINE }), people }, eight.by, eight.t + 2);
    const back = join(gone, eight.by, eight.t + 3);
    expect([back.people[eight.by]!.role, back.pad, back.papers.length]).toEqual(['owl', null, 1]);
  });
  it('the next wrong word has a paper of its own', () => {
    const { g, by, t } = drawing();
    const first = at(at(g, by, t + 1, { type: 'stroke', points: LINE }), by, t + 2, { type: 'drawn' });
    const second = wrong(first, t + 100);
    expect([second.g.pad!.opening, second.g.papers.length]).toEqual([1, 1]);
    expect(clue(second.g, 1, t + 9000).papers.map((p) => p.opening)).toEqual([0, 1]);
  });
  it('is not the business of the clock, whatever the pace', () => {
    for (const pace of [null, 'fast', 'normal', 'slow'] as const) {
      const { g, by, t, arrived } = drawing(pace);
      const quiet = wrong(table(3, { pace }), pace ? WORD_GAME.timer.stands.opening : 1000).g;
      expect(arrived).toBeLessThan(t);
      for (const x of [g, at(g, by, t + 1, { type: 'stroke', points: LINE }), at(g, by, t + 1, { type: 'drawn' }), advance(g, t + MS + GRACE)]) expect([x.clock, x.rung]).toEqual([quiet.clock, quiet.rung]);
    }
    // The sand may end the turn while somebody draws
    const { g, by } = drawing('fast');
    const zero = g.clock!.ends;
    const late = { ...g, pad: { ...g.pad!, ends: zero + 5000, strokes: [LINE] } };
    expect(due(late)).toBe(zero + WORD_GAME.timer.graceMs);
    const rang = advance(late, zero + WORD_GAME.timer.graceMs);
    expect([rang.rung, rang.turn, rang.pad, rang.papers]).toEqual([1, other(g.turn), null, [{ opening: 0, by, strokes: [LINE] }]]);
    // However late the room looks: the paper, and one turn
    expect(advance(g, zero + 1e6)).toMatchObject({ rung: 1, turn: other(g.turn), pad: null });
  });
});

describe('what is a line', () => {
  const bad: unknown[] = [undefined, null, 'x', {}, [], [[1]], [[1, 2, 3]], [[1.5, 2]], [['1', 2]], [[-1, 0]], [[101, 0]], [[0, 77]], [[NaN, 0]], [[1, 2], null], Array.from({ length: POINTS + 1 }, () => [1, 1]), { length: 1, 0: [1, 1] }];
  it('nothing malformed or too long gets in, from a message or past it, and not a part of it either', () => {
    const { g, by, t } = drawing();
    for (const points of bad) {
      expect(at(g, by, t + 1, { type: 'stroke', points: points as Stroke }), JSON.stringify(points)).toBe(g);
      expect(decodeClient(JSON.stringify({ t: 'stroke', points })).ok, JSON.stringify(points)).toBe(false);
    }
    for (const points of [DOT, LINE, Array.from({ length: POINTS }, () => [100, 76] as const)]) expect(decodeClient(JSON.stringify({ t: 'stroke', points, by: 9 }))).toEqual({ ok: true, message: { t: 'stroke', points } });
    expect([{ t: 'pencil', by: 3 }, { t: 'drawn' }, { t: 'tear', opening: 3 }, { t: 'tear', opening: 25 }, { t: 'tear' }].map((m) => { const d = decodeClient(JSON.stringify(m)); return d.ok && d.message; })).toEqual([{ t: 'pencil' }, { t: 'drawn' }, { t: 'tear', opening: 3 }, false, false]);
  });
  it('the largest drawing is some three thousand characters, and as many papers as a game can have go into one message', () => {
    const longest = Array.from({ length: POINTS }, () => [100, 76] as const);
    expect(encodeClient({ t: 'stroke', points: longest }).length).toBeLessThan(500);
    // As many lines as there may be, for each has its brackets, and all the ink in the widest points
    const strokes = Array.from({ length: MOST }, (_, i) => longest.slice(0, Math.floor(INK / MOST) + (i < INK % MOST ? 1 : 0)));
    expect(inkOf(strokes)).toBe(INK);
    const g = clue(table());
    const { first, second, none } = WORD_GAME.board;
    // Every word but the last one of each team is opened by the others, alone
    const most = first - 1 + second - 1 + none;
    const one = JSON.stringify({ opening: 24, by: 999, strokes }).length;
    const text = JSON.stringify(view({ ...g, papers: Array.from({ length: most }, (_, opening) => ({ opening, by: 999, strokes })) }, 30)).length;
    expect(one).toBe(2955);
    expect([most, text]).toEqual([22, expect.any(Number)]);
    expect(text).toBeLessThan(72 * 1024);
  });
  it('raises the protocol', () => expect(WORD_PROTOCOL).toBe(4));
});

describe('taken down', () => {
  it('a finished paper becomes the ready one, once, also when the game is over', () => {
    const { g, by, t } = drawing();
    const drawn = at(at(g, by, t + 1, { type: 'stroke', points: LINE }), by, t + 2, { type: 'drawn' });
    expect([tear(g, 0), tear(drawn, 1)]).toEqual([g, drawn]);
    const down = tear(drawn, 0);
    expect(down.papers).toEqual([{ opening: 0, by: null, strokes: null }]);
    expect([tear(down, 0) === down, tear(abandon(drawn), 0).papers]).toEqual([true, down.papers]);
  });
});

describe('who sees what', () => {
  it('the desks see the pad, the drawer the lines, and nobody else anything before it is finished', () => {
    const { g, by, t, desks, teller, ours } = drawing();
    const one = at(g, by, t + 1, { type: 'stroke', points: LINE });
    for (const id of desks) expect(view(one, id).pad).toEqual({ opening: 0, by, ends: t + MS, strokes: id === by ? [LINE] : null });
    for (const id of [teller, ...ours, narrator(one, other(one.turn))!, 30, 999]) expect([view(one, id).pad, view(one, id).papers]).toEqual([null, []]);
    const done = at(one, by, t + 2, { type: 'drawn' });
    for (const id of [...desks, teller, ...ours, 30, 999]) expect([view(done, id).pad, view(done, id).papers]).toEqual([null, [{ opening: 0, by, strokes: [LINE] }]]);
  });
});

describe('whole games of dice', () => {
  it('every wrong word somebody walked to has one paper in the end, and nothing of it is counted', () => {
    const seen = { drawn: 0, ready: 0, timeUp: 0, away: 0, clue: 0, left: 0 };
    for (let seed = 1; seed <= 150; seed++) {
      let before: Game | null = null;
      let notes: ReturnType<typeof newNotes> | null = null;
      const end = randomGame(seed, (g, now) => {
        if (!before) notes = newNotes(now, g);
        else {
          notes = follow(notes!, before, g, now);
          const { pad } = before;
          if (pad && !g.pad) {
            if (g.phase === 'guess') seen.clue++;
            else if (pad.ends !== null && now >= pad.ends + GRACE) seen.timeUp++;
            else if (pad.by !== null && g.people[pad.by]!.role !== 'guesser') seen.left++;
          }
          if (pad?.by != null && !g.people[pad.by]!.here) seen.away++;
        }
        before = g;
        const alone = g.opens.flatMap((o, i) => (o.alone && g.key[o.card] !== o.team && g.key[o.card] !== 'cat' ? [i] : []));
        const due = g.over?.why === 'words' && g.opens.at(-1)!.alone && alone.at(-1) === g.opens.length - 1 ? alone.slice(0, -1) : alone;
        expect([...g.papers.map((p) => p.opening), ...(g.pad ? [g.pad.opening] : [])], `seed ${seed}`).toEqual(due);
        if (!g.pad) return;
        if (g.phase !== 'clue' || g.pad.team !== g.turn || g.rival || g.pad.strokes.length >= MOST || inkOf(g.pad.strokes) >= INK || (g.pad.by === null) !== (g.pad.ends === null)) throw new Error(`seed ${seed}: a pad that does not belong there`);
        if (g.pad.by !== null && (g.people[g.pad.by]!.role !== 'guesser' || g.people[g.pad.by]!.team !== g.turn || now >= g.pad.ends! + GRACE + 500)) throw new Error(`seed ${seed}: the pen is with nobody`);
      }, 4, { pace: seed % 3 ? null : 'fast', slow: 1 + (seed % 4) * 3 });
      for (const p of end.papers) {
        if ((p.by === null) !== (p.strokes === null) || p.strokes?.length === 0 || inkOf(p.strokes ?? []) > INK || (p.strokes?.length ?? 0) > MOST) throw new Error(`seed ${seed}: half a paper`);
        seen[p.strokes ? 'drawn' : 'ready']++;
      }
      expect(JSON.stringify(tallyOf(notes!, end) ?? '')).not.toMatch(/stroke|pad|paper/);
    }
    for (const [what, n] of Object.entries(seen)) expect(n, what).toBeGreaterThan(5);
  });
});
