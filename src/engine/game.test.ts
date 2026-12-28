import { describe, expect, it } from 'vitest';
import { CONFIG, Game as BaseGame, STATIONS, type Action, type GameConfig, type GameEvent, type Incident } from './index';

class Game extends BaseGame {
  constructor(seed: number, config: GameConfig = CONFIG) {
    super(seed, STATIONS, config);
  }
}

type Of<T extends GameEvent['type']> = Extract<GameEvent, { type: T }>;
const only = <T extends GameEvent['type']>(events: GameEvent[], type: T) =>
  events.filter((e): e is Of<T> => e.type === type);

const wrongFor = (incident: Incident): Action => (incident.answer === 'restart' ? 'scale' : 'restart');

/** Ticks until an incident matching `match` is open, answering everything else correctly. */
function waitFor(game: Game, match: (c: Incident) => boolean): Incident {
  for (let i = 0; i < 5000; i++) {
    game.tick(0.05);
    const found = game.incidents.find(match);
    if (found) return found;
    for (const c of [...game.incidents]) game.act(c.id, c.answer);
  }
  throw new Error('incident never came');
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
  for (const c of [...g.incidents]) g.act(c.id, c.answer);
};

/** Cards that never expire, so the board can fill up. */
/** Regular incidents only: the chain is moved past the end of the shift. */
const noChain: GameConfig = { ...CONFIG, chain: { ...CONFIG.chain, fromHour: 100, toHour: 100 } };

const slowIncidents: GameConfig = {
  ...noChain,
  hours: CONFIG.hours.map((h) => ({ ...h, incidentDuration: 1000 })),
};

describe('config', () => {
  it('matches the difficulty table in the design', () => {
    expect(CONFIG.hours.map((h) => [h.spawnInterval, h.incidentDuration])).toEqual([
      [4, 14], [3.4, 13.5], [2.9, 13], [2.4, 11.5], [2.1, 10.5], [1.9, 9.5], [1.8, 9], [1.7, 8.5],
    ]);
    expect(new Game(1).shiftSeconds).toBe(240);
  });
});

describe('spawning', () => {
  it('spawns the first incident after the initial delay, then at the hourly interval', () => {
    const game = new Game(1);
    expect(game.tick(1.49)).toEqual([]);
    expect(only(game.tick(0.01), 'spawn')).toHaveLength(1);
    expect(only(game.tick(3.99), 'spawn')).toHaveLength(0);
    expect(only(game.tick(0.01), 'spawn')).toHaveLength(1);
  });

  it.each(CONFIG.hours.map((h, hour) => ({ hour, ...h })))(
    'hour $hour: every $spawnInterval s, incidents live $incidentDuration s',
    ({ hour, spawnInterval, incidentDuration }) => {
      const game = new Game(7, noChain);
      const spawns = only(run(game, solveAll, 0.01), 'spawn') as (Of<'spawn'> & { at: number })[];
      const inHour = spawns.filter((s) => s.at > hour * 30 && s.at < (hour + 1) * 30);
      expect(inHour.length).toBeGreaterThan(5);
      for (const s of inHour) expect(s.incident.duration).toBe(incidentDuration);
      for (let i = 1; i < inHour.length; i++) {
        expect(inHour[i]!.at - inHour[i - 1]!.at).toBeCloseTo(spawnInterval, 1);
      }
    },
  );

  it('skips an incident when its team has no free station, without touching the later ones', () => {
    const game = new Game(3, slowIncidents);
    const spawned = only(game.tick(100), 'spawn').map((e) => e.incident);
    expect(spawned).toHaveLength(6);
    expect(game.incidents).toHaveLength(6);
    const freed = spawned[0]!;
    game.act(freed.id, freed.answer);
    const next = game.script.entries.find((e) => e.at > 100 && e.team === freed.team)!;
    const late = only(game.tick(next.at - 100 + 0.001), 'spawn');
    expect(late.map((e) => e.incident.alarm)).toEqual([next.alarm]);
  });
});

describe('stations', () => {
  it('puts an incident on a free station of its own team, one per station', () => {
    for (let seed = 0; seed < 10; seed++) {
      const game = new Game(seed, slowIncidents);
      const teams = new Set<string>();
      while (game.status === 'playing' && game.elapsed < 200) {
        for (const { incident } of only(game.tick(0.1), 'spawn')) {
          expect(STATIONS.find((s) => s.id === incident.station)!.team).toBe(incident.team);
          teams.add(incident.team);
        }
        const used = game.incidents.map((i) => i.station);
        expect(new Set(used).size).toBe(used.length);
        // Free stations in an irregular order, so the board is rarely empty or static.
        const busy = game.incidents[Math.floor(game.elapsed * 7) % 6];
        if (busy && game.incidents.length > 4) game.act(busy.id, busy.answer);
      }
      expect(teams.size).toBe(3);
    }
  });

  it('spreads incidents evenly over the teams', () => {
    const counts = { backend: 0, frontend: 0, mobile: 0 };
    for (let seed = 0; seed < 20; seed++) {
      for (const { incident } of only(run(new Game(seed), solveAll, 0.1), 'spawn')) counts[incident.team] += 1;
    }
    const total = counts.backend + counts.frontend + counts.mobile;
    for (const count of Object.values(counts)) expect(count / total).toBeCloseTo(1 / 3, 1);
  });
});

describe('unlocks', () => {
  const answersByHour = () => {
    const seen = CONFIG.hours.map(() => new Set<Action>());
    for (let seed = 0; seed < 20; seed++) {
      const game = new Game(seed);
      while (game.status === 'playing') {
        for (const e of only(game.tick(0.1), 'spawn')) seen[game.hour]!.add(e.incident.answer);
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
        for (const { incident } of only(game.tick(0.1), 'spawn')) {
          if (incident.detail !== null) game.hour < 3 ? early++ : late++;
        }
        solveAll(game);
      }
    }
    expect(early).toBe(0);
    expect(late).toBeGreaterThan(100);
  });
});

describe('outcomes', () => {
  it('correct: no budget cost, incident closes', () => {
    const game = new Game(1);
    const incident = waitFor(game, () => true);
    const [event] = only(game.act(incident.id, incident.answer), 'resolve');
    expect(event).toMatchObject({ outcome: 'correct', cost: 0 });
    expect(game.uptime).toBe(100_000);
    expect(game.resolved).toBe(1);
    expect(game.incidents).toHaveLength(0);
  });

  it('wrong: costs 0.080', () => {
    const game = new Game(1);
    const incident = waitFor(game, (c) => c.answer !== 'ignore');
    const [event] = only(game.act(incident.id, wrongFor(incident)), 'resolve');
    expect(event).toMatchObject({ outcome: 'wrong', cost: 80, points: 0 });
    expect(game.uptime).toBe(99_920);
    expect(game.misses[incident.answer]).toBe(1);
    expect(game.incidents).toHaveLength(0);
  });

  it('ignoring a real incident is a wrong action', () => {
    const game = new Game(1);
    const incident = waitFor(game, (c) => c.answer !== 'ignore');
    game.act(incident.id, 'ignore');
    expect(game.uptime).toBe(99_920);
  });

  it.each(['restart', 'rollback', 'scale'] as const)('needless %s on noise: costs 0.050', (action) => {
    const game = new Game(1);
    const incident = waitFor(game, (c) => c.answer === 'ignore');
    const [event] = only(game.act(incident.id, action), 'resolve');
    expect(event).toMatchObject({ outcome: 'needless', cost: 50 });
    expect(game.uptime).toBe(99_950);
    expect(game.misses.ignore).toBe(1);
  });

  it('timeout: costs 0.120 exactly when the incident runs out', () => {
    const game = new Game(1);
    game.tick(1.5);
    const incident = game.incidents[0]!;
    expect(only(game.tick(13.99), 'resolve')).toHaveLength(0);
    const [event] = only(game.tick(0.02), 'resolve');
    expect(event).toMatchObject({ outcome: 'timeout', cost: 120, incident: { id: incident.id } });
    expect(game.uptime).toBe(99_880);
  });

  it('acting on an incident that is gone does nothing', () => {
    const game = new Game(1);
    const incident = waitFor(game, () => true);
    game.act(incident.id, incident.answer);
    const { score } = game;
    expect(game.act(incident.id, incident.answer)).toEqual([]);
    expect(game.score).toBe(score);
  });
});

describe('score and combo', () => {
  it('grows the multiplier by one per correct answer up to x5', () => {
    const game = new Game(5);
    const points: number[] = [];
    for (let i = 0; i < 7; i++) {
      const incident = waitFor(game, () => true);
      const bonus = Math.round((incident.remaining / incident.duration) * 50);
      points.push(only(game.act(incident.id, incident.answer), 'resolve')[0]!.points - bonus);
    }
    expect(points).toEqual([100, 200, 300, 400, 500, 500, 500]);
    expect(game.combo).toBe(5);
  });

  it('gives a speed bonus proportional to the time left', () => {
    const game = new Game(5);
    game.tick(1.5);
    const incident = game.incidents[0]!;
    game.tick(7); // half of 14 s
    expect(only(game.act(incident.id, incident.answer), 'resolve')[0]!.points).toBe(125);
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
    const incident = waitFor(game, () => true);
    game.act(incident.id, wrongFor(incident));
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
      const incident = waitFor(game, (c) => c.answer === 'ignore');
      game.act(incident.id, 'restart');
    }
    expect(game.uptime).toBe(99_000);
    expect(game.status).toBe('playing');

    const incident = waitFor(game, () => true);
    const events = game.act(incident.id, wrongFor(incident));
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

  it('wins at 08:00, leaving open incidents unpunished', () => {
    const game = new Game(2);
    // Stop answering for the last 3 s, too late for those incidents to expire.
    run(game, (g) => { if (g.elapsed < 237) solveAll(g); });
    expect(game.status).toBe('won');
    expect(game.clockMinutes).toBe(480);
    expect(game.incidents.length).toBeGreaterThan(0);
    expect(game.uptime).toBe(100_000);
    expect(game.worstCategory).toBeNull();
  });

  it('reports the category with the most misses', () => {
    const game = new Game(2);
    for (const answer of ['ignore', 'restart', 'restart'] as const) {
      const incident = waitFor(game, (c) => c.answer === answer);
      game.act(incident.id, wrongFor(incident));
    }
    expect(game.worstCategory).toEqual({ action: 'restart', count: 2 });
  });

  it('reports the team with the most misses', () => {
    const game = new Game(2);
    expect(game.worstTeam).toBeNull();
    for (const team of ['backend', 'mobile', 'mobile'] as const) {
      const incident = waitFor(game, (i) => i.team === team);
      game.act(incident.id, wrongFor(incident));
    }
    expect(game.teamMisses).toEqual({ backend: 1, frontend: 0, mobile: 2 });
    expect(game.worstTeam).toEqual({ team: 'mobile', count: 2 });
  });
});

describe('determinism', () => {
  /** Makes a mistake on every 15th incident so all code paths are part of the log. */
  const play = (seed: number, dt: number) => {
    const game = new Game(seed);
    const log = run(game, (g) => {
      for (const c of [...g.incidents]) {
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
    // incidents older than 1 s are answered, every 15th wrongly, every 40th never.
    const fullShift = (dt: number) => {
      const game = new Game(9);
      const spawns: string[] = [];
      for (let decision = 1; game.status === 'playing'; decision++) {
        const until = decision * 0.5;
        while (game.status === 'playing' && until - game.elapsed > 1e-9) {
          for (const { incident } of only(game.tick(Math.min(dt, until - game.elapsed)), 'spawn')) {
            const at = game.elapsed - (incident.duration - incident.remaining);
            spawns.push(`${at.toFixed(6)} ${incident.id} ${incident.duration} ${incident.station} ${incident.alarm.text} ${incident.detail}`);
          }
        }
        for (const c of [...game.incidents]) {
          if (c.duration - c.remaining < 1 - 1e-6 || c.id % 40 === 0) continue;
          game.act(c.id, c.id % 15 === 0 ? wrongFor(c) : c.answer);
        }
      }
      const { status, hour, clockMinutes, uptime, score, combo, resolved, misses, teamMisses, incidents } = game;
      const open = incidents.map((c) => `${c.id} ${c.remaining.toFixed(6)}`);
      return { spawns, final: { status, hour, clockMinutes, uptime, score, combo, resolved, misses, teamMisses, open } };
    };

    const reference = fullShift(1 / 60);
    expect(reference.final).toMatchObject({ status: 'won', hour: 7, clockMinutes: 480 });
    expect(reference.final.uptime).toBeLessThan(100_000);
    expect(reference.spawns.length).toBeGreaterThan(80);
    for (const dt of [1 / 144, 1 / 24, 0.25, 0.5]) expect(fullShift(dt)).toEqual(reference);
  });
});
