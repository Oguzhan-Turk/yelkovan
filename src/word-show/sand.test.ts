import { describe, expect, it } from 'vitest';
import type { ClientMessage } from '../word-game/protocol';
import type { View } from '../word-game/view';
import { cardAt } from '../yarisma/art';
import { createDesk } from './desk';
import type { Studio } from './hands';
import { asked, receive } from './model';
import { TICK_MS, flows, newSand, sandLeft, turnSand } from './sand';
import { createStage } from './stage';
import { room, type Seat } from './testing';
import { createWaiting } from './waiting';

const at = (part: 'clue' | 'guess', ends: number, still = 0, turn: 'blue' | 'red' = 'blue', rung = 0): View =>
  ({ clock: { part, ends, still, full: part === 'clue' ? 60_000 : 45_000 }, turn, rung } as View);

describe('the sand in the glass', () => {
  it('does not run while the clock stands still, and is never more than the glass holds', () => {
    const [sand] = turnSand(newSand(null), at('clue', 100_000, 50_000), false, 30_000);
    expect(sandLeft(sand, 30_000)).toBe(50_000);
    expect(flows(sand, 30_000)).toBe(false);
    expect(sandLeft(sand, 60_000)).toBe(40_000);
    expect(flows(sand, 60_000)).toBe(true);
    expect(sandLeft(turnSand(newSand(null), at('clue', 100_000), false, 0)[0], 0)).toBe(60_000);
  });

  it('keeps the clock from before while this screen has not shown what moved it', () => {
    let [sand] = turnSand(newSand(null), at('guess', 100_000), false, 70_000);
    // A right word: the room has given time for it already, its card has not turned here
    [sand] = turnSand(sand, at('guess', 115_000), true, 75_000);
    expect(sandLeft(sand, 75_000)).toBe(25_000);
    expect(sandLeft(sand, 77_000)).toBe(25_000);
    [sand] = turnSand(sand, at('guess', 115_000), false, 78_000);
    expect(sandLeft(sand, 78_000)).toBe(37_000);
  });

  it('turns over for the guessing, and is another one for the other team', () => {
    let [sand] = turnSand(newSand(null), at('clue', 60_000), false, 0);
    let events;
    [sand, events] = turnSand(sand, at('guess', 90_000), false, 10_000);
    expect(events).toEqual(['turns']);
    [sand, events] = turnSand(sand, at('clue', 120_000, 0, 'red'), false, 20_000);
    expect(events).toEqual(['other']);
  });

  it('ticks each of the last three seconds once, and sounds the gong once when time ends a turn', () => {
    let sand = newSand(at('clue', 60_000));
    const heard: string[] = [];
    for (let now = 0; now <= 60_000; now += 100) {
      const [next, events] = turnSand(sand, at('clue', 60_000), false, now);
      sand = next;
      for (const event of events) heard.push(`${event} ${Math.ceil((sandLeft(sand, now) ?? 0) / 1000)}`);
    }
    expect(heard).toEqual(['tick 3', 'tick 2', 'tick 1']);
    const [after, events] = turnSand(sand, at('clue', 125_000, 62_000, 'red', 1), false, 60_100);
    expect(events).toEqual(['other', 'gong']);
    expect(turnSand(after, at('clue', 125_000, 62_000, 'red', 1), false, 60_200)[1]).toEqual([]);
  });

  it('says nothing of time that was up before this screen came', () => {
    expect(turnSand(newSand(at('clue', 60_000, 0, 'blue', 4)), at('clue', 60_000, 0, 'blue', 4), false, 0)[1]).toEqual([]);
  });
});

/** Three a side in a timed game; blue is told by the first, red by the fourth. */
function timed(pace: 'fast' | null = 'fast') {
  const r = room(6);
  const [a, b, c, d, e, f] = r.seats as Seat[];
  for (const s of [a, b, c]) r.say(s!, { t: 'seat', to: 'blue' });
  for (const s of [d, e, f]) r.say(s!, { t: 'seat', to: 'red' });
  r.say(a!, { t: 'mic', team: 'blue' });
  r.say(d!, { t: 'mic', team: 'red' });
  r.say(a!, { t: 'pace', pace });
  r.say(a!, { t: 'start' });
  const turn = a!.client.view!.turn;
  const [teller, desk, mate] = turn === 'blue' ? [a!, b!, c!] : [d!, e!, f!];
  return { ...r, teller, desk, mate };
}
function screen(g: ReturnType<typeof timed>, seat: Seat) {
  const sent: ClientMessage[] = [];
  const sounds: string[] = [];
  const stage = createStage((name) => sounds.push(name));
  const studio: Studio = {
    client: () => seat.client, stage, now: g.now, play: (name) => sounds.push(name), again: () => {},
    send: (m) => { sent.push(m); const [client, happened] = asked(seat.client, m, g.now()); seat.client = client; stage.hear(client, happened, g.now()); g.say(seat, m, 0); },
  };
  const desk = createDesk(studio);
  const run = (seconds: number): void => {
    for (let k = 0; k < Math.round(seconds * 20); k++) {
      g.wait(50);
      const happened = seat.take();
      stage.hear(seat.client, happened, g.now());
      desk.tick(0.05);
      stage.tick(0.05, seat.client, g.now());
    }
  };
  stage.hear(seat.client, seat.take(), g.now());
  return { stage, desk, sent, sounds, run };
}

describe('a timed game on the screen', () => {
  it('is quiet until the last three seconds, and sounds the gong when the turn ends by time', () => {
    const g = timed();
    // Guessing: when that runs out the turn is over, while a teller's time first only hands the microphone on
    g.say(g.teller, { t: 'clue', word: 'GİZLİSÖZ', number: 2 });
    const seen = screen(g, g.desk);
    const clock = g.desk.client.view!.clock!;
    seen.run((clock.ends - TICK_MS - 500 - g.now()) / 1000);
    expect(seen.sounds.filter((s) => s === 'tick' || s === 'timeout')).toEqual([]);
    seen.run(7);
    expect(seen.sounds.filter((s) => s === 'tick' || s === 'timeout')).toEqual(['tick', 'tick', 'tick', 'timeout']);
  });

  it('tells the room of a hand on a card that is ready, and when it comes off too soon', () => {
    const g = timed();
    g.say(g.teller, { t: 'clue', word: 'GİZLİSÖZ', number: 2 });
    for (const s of [g.desk, g.mate]) g.say(s, { t: 'dart', on: 0 });
    const seen = screen(g, g.desk);
    seen.run(8);
    const spot = cardAt(0);
    seen.desk.down(spot, 0);
    seen.run(0.4);
    expect(seen.sent).toEqual([{ t: 'hold', on: 0 }]);
    seen.desk.up(spot);
    expect(seen.sent.slice(0, 2)).toEqual([{ t: 'hold', on: 0 }, { t: 'unhold' }]);
    // Nothing waits for an answer that never comes
    expect(g.desk.client.sent.filter((s) => s.message.t === 'hold' || s.message.t === 'unhold')).toEqual([]);
  });

  it('takes a no for the card that was opened, not for the hand that held it, which is never answered', () => {
    const g = timed();
    let client = g.desk.client;
    for (const message of [{ t: 'hold', on: 0 }, { t: 'open', card: 0 }] as const) client = asked(client, message, g.now())[0];
    const [after, happened] = receive(client, { t: 'no' }, g.now());
    expect(happened.filter((h) => h.t === 'refused')).toEqual([{ t: 'refused', message: { t: 'open', card: 0 } }]);
    expect(after.sent).toEqual([]);
  });

  it('says nothing of hands in a game without a glass', () => {
    const g = timed(null);
    g.say(g.teller, { t: 'clue', word: 'GİZLİSÖZ', number: 2 });
    for (const s of [g.desk, g.mate]) g.say(s, { t: 'dart', on: 0 });
    const seen = screen(g, g.desk);
    seen.run(8);
    const spot = cardAt(0);
    seen.desk.down(spot, 0);
    seen.run(0.4);
    seen.desk.up(spot);
    expect(seen.sent.filter((m) => m.t === 'hold' || m.t === 'unhold')).toEqual([]);
  });
});

describe('the glasses before a game', () => {
  const lobby = () => {
    const r = room(2);
    const [host, guest] = r.seats as Seat[];
    const sent: ClientMessage[] = [];
    const of = (seat: Seat) => {
      const waiting = createWaiting({ client: () => seat.client, send: (m) => { sent.push(m); r.say(seat, m, 0); }, stage: createStage(() => {}), play: () => {}, copy: async () => true });
      return (x: number, y: number): void => { waiting.tick(0.05); waiting.down({ x, y }, 0); waiting.up({ x, y }); };
    };
    return { r, host: of(host!), guest: of(guest!), sent, pace: () => host!.client.room!.pace };
  };

  it('are pressed by whoever may start: one is put by the board, and the same press there takes it off again', () => {
    const { host, guest, sent, pace } = lobby();
    guest(896, 60);
    expect(sent).toEqual([]);
    host(896, 60);
    expect(pace()).toBe('normal');
    guest(300, 70);
    expect(pace()).toBe('normal');
    host(300, 70);
    expect(pace()).toBeNull();
    expect(sent).toEqual([{ t: 'pace', pace: 'normal' }, { t: 'pace', pace: null }]);
  });
});
