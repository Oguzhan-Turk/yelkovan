import { describe, expect, it } from 'vitest';
import { createRng } from '../engine/rng';
import type { Client } from './model';
import { createStage } from './stage';
import { W } from '../yarisma/art';
import { game } from './testing';

describe('the end of a game', () => {
  const over = (line?: string): Client => {
    const c = game().on.teller.client;
    return { ...c, view: { ...c.view!, phase: 'over', over: { winner: 'blue', why: 'words', ...(line && { line }) } } };
  };
  const seconds = (c: Client, until: (s: ReturnType<typeof createStage>) => boolean): number => {
    const stage = createStage(() => {});
    stage.show(c);
    let t = 0;
    while (!until(stage) && t < 20) { stage.tick(0.05, c, 0); t += 0.05; }
    return t;
  };

  it('lets the towers go a while after the result', () => {
    expect(seconds(over(), (s) => s.free)).toBeCloseTo(2.85, 1);
  });

  it('keeps them until what the building says has been up for two and a half seconds', () => {
    const t = seconds(over("Ece'nin serisi bitti: 5."), (s) => s.free);
    expect(t).toBeGreaterThan(4);
    expect(t).toBeLessThan(4.4);
  });
});

/** Further than this in a twentieth of a second is no step: the fastest walk makes about half of it. */
const STEP = 45;

/** A turn of the side that is on, seen by the one who walks, with a stage that hears and ticks as the screen does. */
function walking() {
  const g = game();
  const [first, second] = g.on.desks;
  const stage = createStage(() => {});
  first!.take();
  stage.show(first!.client);
  const team = first!.client.view!.turn;
  /** The room keeps its own time, from nothing, and tells the screen of it with every message. */
  const now = (): number => g.now() - 1000;
  /** Every time somebody moved further in a frame than legs go, or came or went anywhere but past the sides. */
  const jumps: string[] = [];
  let places: ReadonlyMap<number, number> = new Map();
  let frame = 0;
  const offside = (x: number): boolean => x < -34 + STEP || x > W + 34 - STEP;
  const watch = (): void => {
    const seen = stage.places(first!.client, now());
    for (const id of new Set([...places.keys(), ...seen.keys()])) {
      const [a, b] = [places.get(id), seen.get(id)];
      if (a !== undefined && b !== undefined ? Math.abs(a - b) > STEP : !offside((a ?? b)!)) jumps.push(`frame ${frame}: ${id} ${a?.toFixed(0) ?? 'desk'} -> ${b?.toFixed(0) ?? 'desk'}`);
    }
    places = seen;
    frame++;
  };
  const run = (seconds: number): void => {
    for (let i = 0; i < Math.round(seconds * 20); i++) {
      g.wait(50);
      stage.hear(first!.client, first!.take(), now());
      stage.tick(0.05, first!.client, now());
      watch();
    }
  };
  g.say(g.on.teller, { t: 'clue', word: 'DENEME', number: 4 });
  run(5);
  const walk = (who = first!): void => g.say(who, { t: 'walk', card: g.card(team) }, 0);
  const arrive = (): void => {
    const before = first!.client.view!.opens.length;
    for (let i = 0; i < 200 && first!.client.view!.opens.length === before; i++) run(0.05);
  };
  const where = (): number | undefined => stage.places(first!.client, now()).get(first!.client.me);
  return { g, stage, first: first!, second: second!, run, walk, arrive, jumps, where };
}

describe('after a walk', () => {
  /** Seconds after the card has opened in the room at which the next walk starts. */
  const AFTER = [0.05, 0.5, 1.1, 1.3, 1.6, 1.8, 2.5, 4, 6];

  it.each(AFTER)('nobody is left in front of the board when the next one starts %s s after a card', (after) => {
    const { stage, run, walk, arrive } = walking();
    walk();
    arrive();
    run(after);
    walk();
    arrive();
    run(12);
    expect(stage.away).toBeNull();
  });

  it.each(AFTER)('nor when the second walk is called off, or somebody else takes it, %s s after', (after) => {
    for (const other of [false, true]) {
      const { g, stage, first, second, run, walk, arrive, jumps } = walking();
      walk();
      arrive();
      run(after);
      walk(other ? second : first);
      run(1);
      g.say(other ? second : first, { t: 'recall' }, 0);
      run(12);
      expect([stage.away, jumps]).toEqual([null, []]);
    }
  });

  it('nor when both cards open before the screen has heard of either', () => {
    const { stage, first, run, walk } = walking();
    first.holding = true;
    walk();
    run(4);
    first.release();
    run(0.1);
    first.holding = true;
    walk();
    run(4);
    first.release();
    run(12);
    expect(stage.away).toBeNull();
  });

  it.each(AFTER)('whoever sets off again %s s after a card walks on from where they are', (after) => {
    const { run, walk, arrive, jumps, where } = walking();
    walk();
    arrive();
    run(after);
    const at = where();
    walk();
    run(0.05);
    const then = where();
    if (at !== undefined) expect(Math.abs(then! - at)).toBeLessThan(STEP);
    arrive();
    run(12);
    expect(jumps).toEqual([]);
  });

  it('and whoever walks still stands at the card until it has said', () => {
    const { stage, first, run, walk, arrive } = walking();
    walk();
    arrive();
    run(0.5);
    expect(stage.away).toBe(first.client.me);
  });

  it('nor after any mix of walks, calls back and waits', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const roll = createRng(seed);
      const { g, stage, first, second, run, walk, jumps } = walking();
      for (let step = 0; step < 14; step++) {
        const who = roll() < 0.5 ? first : second;
        const what = roll();
        if (what < 0.55) walk(who);
        else if (what < 0.65) g.say(who, { t: 'recall' }, 0);
        run(roll() * 4);
      }
      run(20);
      expect([seed, first.client.view!.walk, stage.away, jumps]).toEqual([seed, null, null, []]);
    }
  });
});

describe('somebody who comes to a desk in the middle of a game', () => {
  it('is seen to come, once', () => {
    const g = game();
    const [first] = g.on.desks;
    const sounds: string[] = [];
    const stage = createStage((name) => sounds.push(name));
    const hear = (): void => { stage.hear(first!.client, first!.take(), g.now()); for (let k = 0; k < 120; k++) stage.tick(0.05, first!.client, g.now()); };
    hear();
    g.say(g.owl, { t: 'sit', to: 'blue' }, 0);
    hear();
    g.wait(100);
    hear();
    expect(first!.client.view!.people[g.owl.client.me]?.role).toBe('guesser');
    expect(sounds.filter((s) => s === 'lamp')).toHaveLength(1);
  });
});
