import { describe, expect, it } from 'vitest';
import { SHOW } from '../yarisma/config';
import { PACES, WORD_GAME, type Pace } from './config';
import { act, advance, due, guessers, join, leave, left, narrator, other, type Action, type Game, type Id } from './rules';
import { card, open, table } from './testing';
import { timedGames } from './timed-games';
import { view } from './view';

const { timer: T, walk: WALK, jab: JAB } = WORD_GAME;
const { opening: OPENING, turn: TURN, rung: RUNG, card: CARD } = T.stands;
const N = T.paces.normal;
const timed = (pace: Pace = 'normal', guess = 3): Game => table(guess, { pace, now: 0 });
/** What is left in the glass. */
const rest = (g: Game, now: number): number => Math.max(0, g.clock!.ends - Math.max(now, g.clock!.still));
const at = (g: Game, id: Id, now: number, action: Action): Game => act(g, id, action, now);
const clue = (g: Game, now: number, number = 3): Game => at(g, narrator(g, g.turn)!, now, { type: 'clue', word: 'ZZZ', number });
const dart = (g: Game, on: number | 'bell', now: number): Game => guessers(g, g.turn).reduce((x, id) => at(x, id, now, { type: 'dart', on }), g);
/** A game whose clue came with the sand running, and the moment it did. */
const guessing = (pace: Pace = 'normal', number = 3): { g: Game; zero: number; who: readonly Id[] } => {
  const g = clue(timed(pace), OPENING, number);
  return { g, zero: g.clock!.ends, who: guessers(g, g.turn) };
};

describe('without a glass', () => {
  it('there is no clock at all, and a hold is nothing', () => {
    const g = dart(clue(table(), 0), 0, 0);
    expect([g.pace, g.clock, due(g)]).toEqual([null, null, null]);
    expect(at(g, guessers(g, g.turn)[0]!, 0, { type: 'hold', on: 0 })).toBe(g);
    expect(advance(g, 1e9)).toBe(g);
    expect(view(g, 30)).toMatchObject({ pace: null, clock: null, rung: 0 });
  });
});

describe('how long there is', () => {
  it('as the table of the three paces says, with more for the very first clue', () => {
    expect(PACES.map((pace) => {
      const first = timed(pace);
      const said = clue(first, OPENING);
      const second = advance(first, due(first)!);
      return [first.clock!.full, said.clock!.full, second.clock!.full].map((ms) => ms / 1000);
    })).toEqual([[90, 60, 60], [180, 90, 120], [240, 150, 180]]);
  });
  it('the sand starts when the page has shown the opening, the change of turn, and a card that ended the turn', () => {
    const first = timed();
    expect(rest(first, 0)).toBe(N.clue + N.first);
    expect(rest(first, OPENING)).toBe(N.clue + N.first);
    expect(rest(first, OPENING + 1000)).toBe(N.clue + N.first - 1000);
    // By the bell
    const { g, who } = guessing();
    const rang = at(dart(open(g, card(g, g.turn), 10_000), 'bell', 12_000), who[0]!, 13_000, { type: 'pass' });
    expect([rang.turn, rang.clock!.still, rest(rang, 0)]).toEqual([other(g.turn), 13_000 + TURN, N.clue]);
    // By a wrong card
    const wrong = open(g, card(g, 'none'), 10_000);
    expect([wrong.turn, wrong.clock!.still, rest(wrong, 0)]).toEqual([other(g.turn), 10_000 + CARD + TURN, N.clue]);
  });
  it('longer when it was the sand that ended the turn, for the page says so: with a clue, without one, and after the last card', () => {
    expect(RUNG).toBeGreaterThanOrEqual(1600 + 100);
    const silent = timed();
    const none = advance(silent, silent.clock!.ends + T.graceMs);
    expect([none.rung, none.clock!.still, rest(none, 0)]).toEqual([1, silent.clock!.ends + T.graceMs + RUNG, N.clue]);
    const { g, zero, who } = guessing();
    const out = advance(g, zero + T.graceMs);
    expect([out.rung, out.clock!.still, rest(out, 0)]).toEqual([1, zero + T.graceMs + RUNG, N.clue]);
    const walks = at(g, who[0]!, zero - 10, { type: 'walk', card: card(g, g.turn) });
    const last = advance(walks, walks.walk!.arrives);
    expect([last.rung, last.clock!.still]).toEqual([1, walks.walk!.arrives + CARD + RUNG]);
  });
  it('the page is not slower than that', () => {
    expect(CARD).toBeGreaterThanOrEqual(Math.round((SHOW.hush + SHOW.flip) * 1000));
    expect(OPENING).toBeGreaterThanOrEqual(SHOW.arrive.end * 1000);
    expect(T.holdMs).toBe(SHOW.hold * 1000);
  });
  it('the clue stops the one glass and turns it over for the guessers; what was left is gone', () => {
    const { g, zero } = guessing();
    expect([g.clock!.part, zero]).toEqual(['guess', OPENING + N.guess]);
    const next = advance(g, due(g)!);
    expect(next.clock).toMatchObject({ part: 'clue', full: N.clue });
  });
  it('it stands still while a card turns, and a right word puts sand in, up to a full glass', () => {
    const { g } = guessing();
    const t = OPENING + 50_000;
    const one = open(g, card(g, g.turn), t);
    expect([rest(one, t), rest(one, t + CARD), rest(one, t + CARD + 1000)]).toEqual([55_000, 55_000, 54_000]);
    const early = open(g, card(g, g.turn), OPENING + 5000);
    expect(rest(early, 0)).toBe(N.guess);
    // Two at once stand still no longer than the second of them
    const two = open(one, card(one, g.turn), t + 100);
    expect([two.clock!.still, rest(two, 0)]).toEqual([t + 100 + CARD, 70_000]);
  });
  it('a line that breaks stops nothing, and whoever is back finds what is left', () => {
    const { g, zero, who } = guessing();
    const back = join(leave(g, who[0]!, 10_000), who[0]!, 20_000);
    expect(view(back, who[0]!).clock).toEqual({ part: 'guess', ends: zero, still: OPENING, full: N.guess });
  });
});

describe('when the time is up', () => {
  it('the turn passes and nothing else happens, with or without a clue', () => {
    const quiet = timed();
    const end = quiet.clock!.ends + T.graceMs;
    expect(due(quiet)).toBe(end);
    expect(advance(quiet, end - 1)).toBe(quiet);
    const passed = advance(quiet, end);
    expect(passed).toMatchObject({ turn: other(quiet.turn), phase: 'clue', opens: [], clues: [], rung: 1, over: null, wrongs: {} });
    expect(passed.clock!.still).toBe(end + RUNG);

    const { g, zero } = guessing();
    const found = dart(open(g, card(g, g.turn), 10_000), card(g, 'none'), 12_000);
    const over = advance(found, 1e6);
    expect([over.opens, over.booths, over.turn, over.darts, over.rung]).toEqual([found.opens, found.booths, other(g.turn), [], 1]);
    // However late anybody looks: one turn, and the next one has its whole time
    expect(rest(over, 1e6)).toBe(N.clue);
    expect(zero).toBeLessThan(1e6);
  });
  it('a clue has a second for the way, and no more', () => {
    const g = timed();
    const zero = g.clock!.ends;
    expect(clue(g, zero + T.graceMs - 1).phase).toBe('guess');
    const late = clue(g, zero + T.graceMs);
    expect([late.phase, late.turn, late.clues]).toEqual(['clue', other(g.turn), []]);
  });
  it('a walk that has begun arrives, and its card is the last one, right or wrong', () => {
    const { g, zero, who } = guessing();
    const walk = (owner: 'none' | Game['turn']): Game => at(g, who[0]!, zero - 100, { type: 'walk', card: card(g, owner) });
    const right = walk(g.turn);
    expect(due(right)).toBe(zero - 100 + WALK.ms);
    expect(advance(right, zero + T.graceMs + 500)).toBe(right);
    const there = advance(right, zero - 100 + WALK.ms);
    expect([there.opens.length, there.turn, there.rung, rest(there, 0)]).toEqual([1, other(g.turn), 1, N.clue]);
    expect(there.clock!.still).toBe(zero - 100 + WALK.ms + CARD + RUNG);
    // A wrong one would have ended it anyway
    const wrong = advance(walk('none'), zero - 100 + WALK.ms);
    expect([wrong.opens.length, wrong.turn, wrong.rung]).toEqual([1, other(g.turn), 0]);
    // Who arrives before zero was in time, however late the room looks
    const early = advance(at(g, who[0]!, zero - 5000, { type: 'walk', card: card(g, g.turn) }), zero + 500);
    expect([early.turn, rest(early, 0)]).toEqual([g.turn, 5000 - WALK.ms + T.rightMs]);
    // Sent in time and heard a moment later
    expect(at(g, who[0]!, zero + T.graceMs - 1, { type: 'walk', card: 0 }).walk).not.toBeNull();
    expect(at(g, who[0]!, zero + T.graceMs, { type: 'walk', card: 0 }).walk).toBeNull();
  });
  it('a room that looks late takes nothing from anybody: the glass after a walk starts when it is seen', () => {
    const { g, zero, who } = guessing();
    const walk = (owner: 'none' | Game['turn'], now: number): Game => at(g, who[0]!, now, { type: 'walk', card: card(g, owner) });
    for (const late of [58_000, 64_000, 600_000]) {
      // Before zero and wrong, after zero and right: the others have all of their time
      for (const [game, rung] of [[walk('none', zero - 20_000), 0], [walk(g.turn, zero - 10), 1]] as const) {
        const now = game.walk!.arrives + late;
        const next = advance(game, now);
        expect([next.turn, next.rung, next.clock!.still, rest(next, now)]).toEqual([other(g.turn), rung, now + CARD + (rung ? RUNG : TURN), N.clue]);
      }
      // Before zero and right: they go on with what was left when the walker arrived
      const right = walk(g.turn, zero - 20_000);
      const now = right.walk!.arrives + late;
      const next = advance(right, now);
      expect([next.turn, next.clock!.still, rest(next, now)]).toEqual([g.turn, now + CARD, 20_000 - WALK.ms + T.rightMs]);
    }
  });
  it('whoever turns back or is stopped after zero takes the turn along', () => {
    const { g, zero, who: [a, b, c] } = guessing() as unknown as { g: Game; zero: number; who: [Id, Id, Id] };
    const going = at(g, a, zero - 10, { type: 'walk', card: card(g, g.turn) });
    expect(at(going, a, zero + 2000, { type: 'recall' }).walk).toBeNull();
    expect(advance(at(going, a, zero + 2000, { type: 'recall' }), zero + 2000)).toMatchObject({ turn: other(g.turn), opens: [], rung: 1 });
    // Both of the darts fly after zero
    const jabbed = [b, c].reduce((x, id) => at(x, id, zero + 1500, { type: 'jab' }), going);
    const hit = advance(jabbed, zero + 1500 + JAB.flyMs);
    expect(hit).toMatchObject({ turn: other(g.turn), opens: [], rung: 1, walk: null });
    expect(hit.stops).toHaveLength(1);
  });
  it('a hold that has begun is finished: the card counts, without more sand', () => {
    const { g, zero, who: [a, b] } = guessing() as unknown as { g: Game; zero: number; who: [Id, Id] };
    const on = card(g, g.turn);
    const ready = at(at(g, a, 10_000, { type: 'dart', on }), b, 10_000, { type: 'dart', on });
    const end = zero - 10 + T.holdMs + T.graceMs;
    const held = at(ready, a, zero - 10, { type: 'hold', on });
    expect(due(held)).toBe(end);
    const opened = at(held, a, end - 1, { type: 'open', card: on });
    expect(opened).toMatchObject({ turn: other(g.turn), rung: 1, opens: [{ card: on }] });
    expect(advance(held, end)).toMatchObject({ turn: other(g.turn), rung: 1, opens: [] });
    // Not somebody else's, not another card, and not without one
    expect(at(held, b, zero + 100, { type: 'open', card: on })).toBe(held);
    expect(at(ready, a, zero + 100, { type: 'open', card: on })).toBe(ready);
    const both = [a, b].reduce((x, id) => at(x, id, 11_000, { type: 'dart', on: on + 1 }), held);
    expect(at(both, a, zero + 100, { type: 'open', card: on + 1 }).opens).toHaveLength(0);
    // Let go: nothing is waited for any more
    expect(due(at(held, a, zero - 5, { type: 'unhold' }))).toBe(zero + T.graceMs);
    expect(due(leave(held, a, zero - 5))).toBe(zero + T.graceMs);
  });
  it('the last word of the game wins it after zero as well', () => {
    let { g } = guessing('normal', 9);
    let now = OPENING;
    while (left(g, g.turn) > 1) g = open(g, card(g, g.turn), (now += 100));
    const on = card(g, g.turn);
    const zero = g.clock!.ends;
    const [a] = guessers(g, g.turn) as [Id];
    const held = at(dart(g, on, now), a, zero - 1, { type: 'hold', on });
    expect(at(held, a, zero + 600, { type: 'open', card: on })).toMatchObject({ over: { winner: g.turn, why: 'words' }, clock: null, rung: 0 });
  });
  it('the bell can be held as well, once there was a guess', () => {
    const { g, who: [a] } = guessing() as unknown as { g: Game; who: [Id] };
    const some = open(g, card(g, g.turn), 10_000);
    const zero = some.clock!.ends;
    const ready = dart(some, 'bell', 12_000);
    const held = at(ready, a, zero - 1, { type: 'hold', on: 'bell' });
    // They have ended it themselves
    expect(at(held, a, zero + 700, { type: 'pass' })).toMatchObject({ turn: other(g.turn), rung: 0 });
    expect(at(ready, a, zero + 700, { type: 'pass' })).toBe(ready);
    // Before the first guess it may be held, and does not ring
    const early = at(dart(g, 'bell', 9000), a, 10_000, { type: 'hold', on: 'bell' });
    expect(at(early, a, 10_700, { type: 'pass' })).toBe(early);
  });
  it('a hold is remembered while somebody walks or a dart is missing, and counts once those are settled', () => {
    const { g, zero, who: [a, b, c] } = guessing() as unknown as { g: Game; zero: number; who: [Id, Id, Id] };
    const on = card(g, g.turn);
    const elsewhere = card(g, g.turn, 1);
    // The second dart lands a moment after the first of them has begun to hold
    const one = at(at(g, a, zero - 60, { type: 'dart', on }), a, zero - 50, { type: 'hold', on });
    const both = at(one, b, zero - 20, { type: 'dart', on });
    expect(at(both, a, zero + 600, { type: 'open', card: on })).toMatchObject({ turn: other(g.turn), rung: 1, opens: [{ card: on }] });
    // A walker who turns back meanwhile
    const ready = [a, b].reduce((x, id) => at(x, id, zero - 3000, { type: 'dart', on }), g);
    const going = at(at(ready, c, zero - 100, { type: 'walk', card: elsewhere }), a, zero - 50, { type: 'hold', on });
    const home = at(going, c, zero + 100, { type: 'recall' });
    expect(due(home)).toBe(zero - 50 + T.holdMs + T.graceMs);
    expect(at(home, a, zero + 600, { type: 'open', card: on }).opens).toMatchObject([{ card: on }]);
    // What is missing is missing: a hold opens nothing by itself
    expect(at(one, a, zero + 600, { type: 'open', card: on }).opens).toEqual([]);
    expect(at(going, a, zero + 600, { type: 'open', card: on }).opens).toEqual([]);
  });
  it('no hold begins after zero, and none where nothing could ever open', () => {
    const { g, zero, who: [a, b, c] } = guessing() as unknown as { g: Game; zero: number; who: [Id, Id, Id] };
    const on = card(g, g.turn);
    const opened = open(g, on, 9000);
    expect(at(opened, a, 10_000, { type: 'hold', on })).toBe(opened);
    const ready = [a, b].reduce((x, id) => at(x, id, 10_000, { type: 'dart', on }), g);
    for (const now of [zero, zero + 500]) expect(at(ready, a, now, { type: 'hold', on })).toBe(ready);
    expect(at(ready, narrator(g, g.turn)!, 10_000, { type: 'hold', on })).toBe(ready);
    expect(at(ready, c, 10_000, { type: 'hold', on: 99 as never })).toBe(ready);
    // Everybody holds and lets go as often as they like: the turn is not a moment longer than one hold
    let g2 = ready;
    for (let now = zero - 2000; now < zero + 3000 && g2.turn === g.turn; now += 25) for (const id of [a, b, c]) g2 = at(at(g2, id, now, { type: 'unhold' }), id, now, { type: 'hold', on });
    expect(g2.clock!.still - RUNG).toBeLessThanOrEqual(zero + T.holdMs + T.graceMs + 25);
  });
  it('holds that nobody follows up, one after another, end the turn no later than one hold and the grace after zero', () => {
    const { g, zero, who } = guessing() as unknown as { g: Game; zero: number; who: readonly Id[] };
    const on = card(g, g.turn);
    const ready = who.reduce((x, id) => at(x, id, 10_000, { type: 'dart', on }), g);
    const latest = zero + T.holdMs + T.graceMs;
    // Each begins when the one before would have been done, the last of them with the last grain
    const relay = [...who].reverse().reduce((x, id, i) => at(x, id, zero - 1 - (who.length - 1 - i) * T.holdMs, { type: 'hold', on }), ready);
    expect(Object.keys(relay.holds)).toHaveLength(who.length);
    expect(due(relay)).toBe(latest - 1);
    // Whoever goes on trying after zero changes nothing, whether they had held before or not
    let late = relay;
    for (let now = zero; now < latest - 1; now += 50) for (const id of who) { late = at(late, id, now, { type: 'hold', on }); expect(due(late)).toBe(latest - 1); }
    expect(advance(late, latest - 2)).toBe(late);
    expect(advance(late, latest - 1)).toMatchObject({ turn: other(g.turn), rung: 1, opens: [], holds: {} });
  });
  it('no dart is thrown or taken back after zero', () => {
    const { g, zero, who: [a] } = guessing() as unknown as { g: Game; zero: number; who: [Id] };
    expect(at(g, a, zero, { type: 'dart', on: 0 })).toBe(g);
    expect(at(g, a, zero - 1, { type: 'dart', on: 0 }).darts).toHaveLength(1);
  });
});

describe('a microphone that changes hands', () => {
  it('leaves at least half a minute, once a turn, and nothing to whoever had it before', () => {
    const g = timed();
    const teller = narrator(g, g.turn)!;
    const [a, b] = guessers(g, g.turn) as [Id, Id];
    const zero = g.clock!.ends;
    const mic: Action = { type: 'mic', team: g.turn };
    // Plenty left: nothing is added
    expect(rest(at(leave(g, teller, 10_000), a, 11_000, mic), 11_000)).toBe(zero - 11_000);
    const gone = leave(g, teller, zero - 5000);
    // The same person again
    expect(rest(at(join(gone, teller, zero - 4000), teller, zero - 4000, mic), zero - 4000)).toBe(4000);
    const taken = at(gone, a, zero - 4000, mic);
    expect(rest(taken, zero - 4000)).toBe(T.micMs);
    // And on to the next: not again
    const soon = zero - 4000 + T.micMs - 3000;
    expect(rest(at(leave(taken, a, soon), b, soon, mic), soon)).toBe(3000);
    // In the next turn, once more
    const next = advance(gone, 1e6);
    const theirs = narrator(next, next.turn)!;
    const late = next.clock!.ends - 1000;
    expect(rest(at(leave(next, theirs, late), guessers(next, next.turn)[0]!, late, { type: 'mic', team: next.turn }), late)).toBe(T.micMs);
  });
  it('however often it goes round in one turn, it is topped up once', () => {
    const start = timed('fast');
    const team = start.turn;
    let g = start;
    let now = start.clock!.ends - 1000;
    const full = now + T.micMs;
    // Four people, one after the other, each a moment before the end if anything had been added
    const others = [...guessers(g, team)];
    others.slice(0, -1).forEach((id, i) => {
      g = at(leave(g, narrator(g, team)!, now), id, now, { type: 'mic', team });
      expect([narrator(g, team), g.clock!.ends]).toEqual([id, full]);
      now = full - 2000 + i * 500;
    });
    // The first one comes back and takes it once more
    const teller = narrator(start, team)!;
    g = at(join(leave(g, narrator(g, team)!, now), teller, now), teller, now, { type: 'mic', team });
    expect([narrator(g, team), g.clock!.ends, g.turn]).toEqual([teller, full, team]);
    expect(advance(g, full + T.graceMs).turn).toBe(other(team));
  });
  it('adds nothing for the team that waits, while the others guess, or after zero', () => {
    const g = timed();
    const them = other(g.turn);
    const late = g.clock!.ends - 1000;
    const swap = (x: Game, team: Game['turn'], now: number): Game => at(leave(x, narrator(x, team)!, now), guessers(x, team)[0]!, now, { type: 'mic', team });
    expect(rest(swap(g, them, late), late)).toBe(1000);
    const { g: said, zero } = guessing();
    expect(rest(swap(said, said.turn, zero - 1000), zero - 1000)).toBe(1000);
    expect(swap(g, g.turn, g.clock!.ends + 10).clock!.ends).toBe(g.clock!.ends);
  });
});

describe('against the imaginary rival', () => {
  it('its part has no clock, and ours begins anew after it', () => {
    const g = table(2, { pace: 'fast', now: 0, teams: { blue: { narrator: 1, guessers: [2, 3] } }, owls: [] });
    const theirs = advance(g, due(g)!);
    expect([theirs.phase, theirs.clock, due(theirs)]).toEqual(['rival', null, null]);
    const ours = at(theirs, 1, 200_000, { type: 'rival', card: card(theirs, 'red') });
    expect([ours.phase, ours.clock!.still, rest(ours, 0)]).toEqual(['clue', 200_000 + CARD + TURN, T.paces.fast.clue]);
  });
});

describe('timed games of dice', () => {
  // Every pace with every speed, and a few of them looked at by everybody; a few hundred more are in timed-games.test.ts
  it('no turn is longer than its clock allows, the game goes on, and nobody learns anything', () => {
    const { turns, ...rest } = timedGames(1, 30);
    expect(turns).toBeGreaterThan(250);
    for (const [what, n] of Object.entries(rest)) expect(n, what).toBeGreaterThan(0);
  });
});
