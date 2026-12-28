import { describe, expect, it } from 'vitest';
import { CONFIG, Game, type Action, type Card, type GameConfig, type GameEvent } from './index';

type Of<T extends GameEvent['type']> = Extract<GameEvent, { type: T }>;
const only = <T extends GameEvent['type']>(events: GameEvent[], type: T) =>
  events.filter((e): e is Of<T> => e.type === type);

const wrongFor = (card: Card): Action => (card.answer === 'restart' ? 'scale' : 'restart');

/** Ticks until a card matching `match` is open, answering everything else correctly. */
function waitFor(game: Game, match: (c: Card) => boolean): Card {
  for (let i = 0; i < 5000; i++) {
    game.tick(0.05);
    const found = game.cards.find(match);
    if (found) return found;
    for (const c of [...game.cards]) game.act(c.id, c.answer);
  }
  throw new Error('card never came');
}

/** Plays a whole shift, `play` runs after every tick. */
function run(game: Game, play: (g: Game) => void, dt = 0.05) {
  const events: (GameEvent & { at: number })[] = [];
  while (game.status === 'playing') {
    for (const e of game.tick(dt)) events.push({ ...e, at: game.elapsed });
    play(game);
  }
  return events;
}
const solveAll = (g: Game) => {
  for (const c of [...g.cards]) g.act(c.id, c.answer);
};

/** Cards that never expire, so the board can fill up. */
const slowCards: GameConfig = {
  ...CONFIG,
  hours: CONFIG.hours.map((h) => ({ ...h, cardDuration: 1000 })),
};

describe('config', () => {
  it('matches the difficulty table in the design', () => {
    expect(CONFIG.hours.map((h) => [h.spawnInterval, h.cardDuration])).toEqual([
      [3.2, 9], [2.8, 8.5], [2.5, 8], [2.2, 7.5], [2, 7], [1.9, 6.5], [1.8, 6], [1.65, 5.5],
    ]);
    expect(new Game(1).shiftSeconds).toBe(240);
  });
});

describe('spawning', () => {
  it('spawns the first card after the initial delay, then at the hourly interval', () => {
    const game = new Game(1);
    expect(game.tick(0.99)).toEqual([]);
    expect(only(game.tick(0.01), 'spawn')).toHaveLength(1);
    expect(only(game.tick(3.19), 'spawn')).toHaveLength(0);
    expect(only(game.tick(0.01), 'spawn')).toHaveLength(1);
  });

  it.each(CONFIG.hours.map((h, hour) => ({ hour, ...h })))(
    'hour $hour: every $spawnInterval s, cards live $cardDuration s',
    ({ hour, spawnInterval, cardDuration }) => {
      const game = new Game(7);
      const spawns = only(run(game, solveAll, 0.01), 'spawn') as (Of<'spawn'> & { at: number })[];
      const inHour = spawns.filter((s) => s.at > hour * 30 && s.at < (hour + 1) * 30);
      expect(inHour.length).toBeGreaterThan(5);
      for (const s of inHour) expect(s.card.duration).toBe(cardDuration);
      for (let i = 1; i < inHour.length; i++) {
        expect(inHour[i]!.at - inHour[i - 1]!.at).toBeCloseTo(spawnInterval, 1);
      }
    },
  );

  it('never shows more than 6 cards and does not pile up waiting spawns', () => {
    const game = new Game(3, slowCards);
    game.tick(60);
    expect(game.cards).toHaveLength(6);

    game.act(game.cards[0]!.id, game.cards[0]!.answer);
    expect(only(game.tick(0.01), 'spawn')).toHaveLength(1);
    expect(game.cards).toHaveLength(6);

    // Leave a spawn waiting, then free two slots at once: only one card comes in
    // right away, the next one has to wait for the normal interval.
    game.tick(10);
    game.act(game.cards[0]!.id, game.cards[0]!.answer);
    game.act(game.cards[0]!.id, game.cards[0]!.answer);
    expect(only(game.tick(1), 'spawn')).toHaveLength(1);
    expect(game.cards).toHaveLength(5);
  });
});

describe('unlocks', () => {
  const answersByHour = () => {
    const seen = CONFIG.hours.map(() => new Set<Action>());
    for (let seed = 0; seed < 20; seed++) {
      const game = new Game(seed);
      while (game.status === 'playing') {
        for (const e of only(game.tick(0.1), 'spawn')) seen[game.hour]!.add(e.card.answer);
        solveAll(game);
      }
    }
    return seen.map((s) => [...s].sort());
  };

  it('opens restart+ignore at 00, scale at 01, rollback at 02', () => {
    const [h0, h1, h2, ...rest] = answersByHour();
    expect(h0).toEqual(['ignore', 'restart']);
    expect(h1).toEqual(['ignore', 'restart', 'scale']);
    for (const later of [h2, ...rest]) expect(later).toEqual(['ignore', 'restart', 'rollback', 'scale']);
  });

  it('announces each hour with what it unlocks', () => {
    const hours = only(run(new Game(1), solveAll), 'hour');
    expect(hours.map((h) => h.hour)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(hours[0]!.unlocked).toEqual(['scale']);
    expect(hours[1]!.unlocked).toEqual(['rollback']);
  });

  it('adds misleading details only from 03:00 on', () => {
    let early = 0;
    let late = 0;
    for (let seed = 0; seed < 10; seed++) {
      const game = new Game(seed);
      while (game.status === 'playing') {
        for (const { card } of only(game.tick(0.1), 'spawn')) {
          if (card.detail !== null) game.hour < 3 ? early++ : late++;
        }
        solveAll(game);
      }
    }
    expect(early).toBe(0);
    expect(late).toBeGreaterThan(100);
  });
});

describe('outcomes', () => {
  it('correct: no budget cost, card closes', () => {
    const game = new Game(1);
    const card = waitFor(game, () => true);
    const [event] = only(game.act(card.id, card.answer), 'resolve');
    expect(event).toMatchObject({ outcome: 'correct', cost: 0 });
    expect(game.uptime).toBe(100_000);
    expect(game.resolved).toBe(1);
    expect(game.cards).toHaveLength(0);
  });

  it('wrong: costs 0.080', () => {
    const game = new Game(1);
    const card = waitFor(game, (c) => c.answer !== 'ignore');
    const [event] = only(game.act(card.id, wrongFor(card)), 'resolve');
    expect(event).toMatchObject({ outcome: 'wrong', cost: 80, points: 0 });
    expect(game.uptime).toBe(99_920);
    expect(game.misses[card.answer]).toBe(1);
    expect(game.cards).toHaveLength(0);
  });

  it('ignoring a real incident is a wrong action', () => {
    const game = new Game(1);
    const card = waitFor(game, (c) => c.answer !== 'ignore');
    game.act(card.id, 'ignore');
    expect(game.uptime).toBe(99_920);
  });

  it.each(['restart', 'rollback', 'scale'] as const)('needless %s on noise: costs 0.050', (action) => {
    const game = new Game(1);
    const card = waitFor(game, (c) => c.answer === 'ignore');
    const [event] = only(game.act(card.id, action), 'resolve');
    expect(event).toMatchObject({ outcome: 'needless', cost: 50 });
    expect(game.uptime).toBe(99_950);
    expect(game.misses.ignore).toBe(1);
  });

  it('timeout: costs 0.120 exactly when the card runs out', () => {
    const game = new Game(1);
    game.tick(1);
    const card = game.cards[0]!;
    expect(only(game.tick(8.99), 'resolve')).toHaveLength(0);
    const [event] = only(game.tick(0.02), 'resolve');
    expect(event).toMatchObject({ outcome: 'timeout', cost: 120, card: { id: card.id } });
    expect(game.uptime).toBe(99_880);
  });

  it('acting on a card that is gone does nothing', () => {
    const game = new Game(1);
    const card = waitFor(game, () => true);
    game.act(card.id, card.answer);
    const { score } = game;
    expect(game.act(card.id, card.answer)).toEqual([]);
    expect(game.score).toBe(score);
  });
});

describe('score and combo', () => {
  it('grows the multiplier by one per correct answer up to x5', () => {
    const game = new Game(5);
    const points: number[] = [];
    for (let i = 0; i < 7; i++) {
      const card = waitFor(game, () => true);
      const bonus = Math.round((card.remaining / card.duration) * 50);
      points.push(only(game.act(card.id, card.answer), 'resolve')[0]!.points - bonus);
    }
    expect(points).toEqual([100, 200, 300, 400, 500, 500, 500]);
    expect(game.combo).toBe(5);
  });

  it('gives a speed bonus proportional to the time left', () => {
    const game = new Game(5);
    game.tick(1);
    const card = game.cards[0]!;
    game.tick(4.5); // half of 9 s
    expect(only(game.act(card.id, card.answer), 'resolve')[0]!.points).toBe(125);
    expect(game.score).toBe(125);
  });

  it('resets the combo on a wrong answer and on a timeout', () => {
    const game = new Game(5);
    const build = () => {
      for (let i = 0; i < 2; i++) {
        const c = waitFor(game, () => true);
        game.act(c.id, c.answer);
      }
      expect(game.combo).toBe(3);
    };
    build();
    const card = waitFor(game, () => true);
    game.act(card.id, wrongFor(card));
    expect(game.combo).toBe(1);
    build();
    const next = waitFor(game, () => true);
    game.tick(next.duration + 0.01);
    expect(game.combo).toBe(1);
  });
});

describe('ending', () => {
  it('survives at exactly 99.000 and loses below it', () => {
    const game = new Game(2);
    // 20 needless interventions at 0.050 land exactly on the SLA line.
    for (let i = 0; i < 20; i++) {
      const card = waitFor(game, (c) => c.answer === 'ignore');
      game.act(card.id, 'restart');
    }
    expect(game.uptime).toBe(99_000);
    expect(game.status).toBe('playing');

    const card = waitFor(game, () => true);
    const events = game.act(card.id, wrongFor(card));
    expect(events.at(-1)).toEqual({ type: 'end', status: 'lost' });
    expect(game.status).toBe('lost');
    const at = game.elapsed;
    expect(game.tick(5)).toEqual([]);
    expect(game.elapsed).toBe(at);
  });

  it('an idle player loses after nine timeouts', () => {
    const game = new Game(2);
    const events = run(game, () => {});
    expect(only(events, 'resolve')).toHaveLength(9);
    expect(game.status).toBe('lost');
    expect(game.uptime).toBe(98_920);
  });

  it('wins at 08:00, leaving open cards unpunished', () => {
    const game = new Game(2);
    // Stop answering for the last 3 s, too late for those cards to expire.
    run(game, (g) => { if (g.elapsed < 237) solveAll(g); });
    expect(game.status).toBe('won');
    expect(game.clockMinutes).toBe(480);
    expect(game.cards.length).toBeGreaterThan(0);
    expect(game.uptime).toBe(100_000);
    expect(game.worstCategory).toBeNull();
  });

  it('reports the category with the most misses', () => {
    const game = new Game(2);
    for (const answer of ['ignore', 'restart', 'restart'] as const) {
      const card = waitFor(game, (c) => c.answer === answer);
      game.act(card.id, wrongFor(card));
    }
    expect(game.worstCategory).toEqual({ action: 'restart', count: 2 });
  });
});

describe('determinism', () => {
  /** Makes a mistake on every 15th card so all code paths are part of the log. */
  const play = (seed: number, dt: number) => {
    const game = new Game(seed);
    const log = run(game, (g) => {
      for (const c of [...g.cards]) {
        if (c.duration - c.remaining >= 2 - 1e-6) g.act(c.id, c.id % 15 === 0 ? wrongFor(c) : c.answer);
      }
    }, dt);
    return { log: log.map((e) => JSON.stringify(e)), score: game.score, uptime: game.uptime };
  };

  it('same seed, same run', () => {
    expect(play(42, 0.05)).toEqual(play(42, 0.05));
  });

  it('different seed, different run', () => {
    expect(play(42, 0.05).log).not.toEqual(play(43, 0.05).log);
  });

  it('does not depend on the frame rate', () => {
    // Plays a full shift, deciding every 0.5 s of game time whatever the step size:
    // cards older than 1 s are answered, every 15th wrongly, every 40th never.
    const fullShift = (dt: number) => {
      const game = new Game(9);
      const spawns: string[] = [];
      for (let decision = 1; game.status === 'playing'; decision++) {
        const until = decision * 0.5;
        while (game.status === 'playing' && until - game.elapsed > 1e-9) {
          for (const { card } of only(game.tick(Math.min(dt, until - game.elapsed)), 'spawn')) {
            const at = game.elapsed - (card.duration - card.remaining);
            spawns.push(`${at.toFixed(6)} ${card.id} ${card.duration} ${card.text} ${card.detail}`);
          }
        }
        for (const c of [...game.cards]) {
          if (c.duration - c.remaining < 1 - 1e-6 || c.id % 40 === 0) continue;
          game.act(c.id, c.id % 15 === 0 ? wrongFor(c) : c.answer);
        }
      }
      const { status, hour, clockMinutes, uptime, score, combo, resolved, misses, cards } = game;
      const open = cards.map((c) => `${c.id} ${c.remaining.toFixed(6)}`);
      return { spawns, final: { status, hour, clockMinutes, uptime, score, combo, resolved, misses, open } };
    };

    const reference = fullShift(1 / 60);
    expect(reference.final).toMatchObject({ status: 'won', hour: 7, clockMinutes: 480 });
    expect(reference.final.uptime).toBeLessThan(100_000);
    expect(reference.spawns.length).toBeGreaterThan(100);
    for (const dt of [1 / 144, 1 / 24, 0.25, 0.5]) expect(fullShift(dt)).toEqual(reference);
  });
});
