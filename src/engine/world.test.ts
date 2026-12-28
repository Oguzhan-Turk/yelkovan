import { describe, expect, it } from 'vitest';
import { playBot, REFERENCE_BOT, SLOW_BOT } from './bot';
import {
  COFFEE, CONFIG, FLOOR, START, STATIONS, World, distance,
  type GameConfig, type Incident, type Team, type WorldEvent,
} from './index';

/** No incidents, for looking at walking and energy alone. */
const quiet: GameConfig = { ...CONFIG, firstSpawnDelay: 1000 };
/** Incidents never expire, so all six stations fill up. */
const patient: GameConfig = {
  ...CONFIG,
  hours: CONFIG.hours.map((h) => ({ ...h, incidentDuration: 1000 })),
};
const front = (incident: Incident) => STATIONS.find((s) => s.id === incident.station)!.front;

describe('office layout', () => {
  it('has two stations per team, all reachable from the floor', () => {
    for (const team of ['backend', 'frontend', 'mobile']) {
      expect(STATIONS.filter((s) => s.team === team)).toHaveLength(2);
    }
    for (const { front: f } of [...STATIONS, COFFEE]) {
      expect(f.x).toBeGreaterThanOrEqual(FLOOR.x);
      expect(f.x).toBeLessThanOrEqual(FLOOR.x + FLOOR.w);
      expect(f.y).toBeGreaterThanOrEqual(FLOOR.y);
      expect(f.y).toBeLessThanOrEqual(FLOOR.y + FLOOR.h);
    }
  });
});

describe('walking', () => {
  it('covers about 38 units in a second at full energy', () => {
    const world = new World(1, 'backend', quiet);
    world.steer({ x: 1, y: 0 });
    world.advance(0.5);
    expect(world.position.x - START.x).toBeCloseTo(19, 0);
    expect(world.position.y).toBe(START.y);
    expect(world.moving).toBe(true);
    expect(world.facing).toEqual({ x: 1, y: 0 });
  });

  it('is not faster diagonally, and stops when released', () => {
    const world = new World(1, 'backend', quiet);
    world.steer({ x: 1, y: 1 });
    world.advance(0.5);
    const at = world.position;
    expect(distance(START, at)).toBeCloseTo(19, 0);
    world.steer({ x: 0, y: 0 });
    world.advance(0.5);
    expect(world.position).toEqual(at);
    expect(world.moving).toBe(false);
  });

  it('walks to a target in a straight line and stops there', () => {
    const world = new World(1, 'backend', quiet);
    world.walkToStation('mobile-2');
    world.advance(0.3);
    const { front: goal } = STATIONS.find((s) => s.id === 'mobile-2')!;
    const slope = (goal.y - START.y) / (goal.x - START.x);
    expect((world.position.y - START.y) / (world.position.x - START.x)).toBeCloseTo(slope, 6);
    world.advance(3);
    expect(world.position).toEqual(goal);
    expect(world.target).toBeNull();
    expect(world.moving).toBe(false);
  });

  it('stays on the floor, whatever the input', () => {
    const world = new World(1, 'backend', quiet);
    world.walkTo({ x: -50, y: 500 });
    world.advance(5);
    expect(world.position).toEqual({ x: FLOOR.x, y: FLOOR.y + FLOOR.h });
    world.steer({ x: -1, y: 0 });
    world.advance(1);
    expect(world.position.x).toBe(FLOOR.x);
    expect(world.moving).toBe(false);
  });

  it('steering takes over from a walk target', () => {
    const world = new World(1, 'backend', quiet);
    world.walkToStation('mobile-1');
    world.steer({ x: -1, y: 0 });
    world.advance(0.5);
    expect(world.target).toBeNull();
    expect(world.position.x).toBeLessThan(START.x);
  });
});

describe('steering against tapping', () => {
  it('forgets a tap made while steering', () => {
    const world = new World(1, 'backend', quiet);
    world.steer({ x: -1, y: 0 });
    world.walkToStation('mobile-1');
    world.advance(0.2);
    world.steer({ x: 0, y: 0 });
    const at = world.position;
    world.advance(1);
    expect(world.target).toBeNull();
    expect(world.position).toEqual(at);
  });
});

describe('energy and coffee', () => {
  it('runs from full to empty in 75 s and slows walking down to 60%', () => {
    const world = new World(1, 'backend', quiet);
    expect(world.speed).toBe(38);
    world.advance(37.5);
    expect(world.energy).toBeCloseTo(0.5, 3);
    expect(world.speed).toBeCloseTo(38 * 0.8, 1);
    world.advance(60);
    expect(world.energy).toBe(0);
    expect(world.speed).toBeCloseTo(38 * 0.6, 6);
  });

  it('refills after standing at the machine for 1.2 s', () => {
    const world = new World(1, 'backend', quiet);
    world.advance(40);
    world.walkToCoffee();
    while (world.target) world.advance(1 / 60);
    const events: WorldEvent[] = [];
    events.push(...world.advance(1));
    expect(events).toEqual([]);
    expect(world.coffeeProgress).toBeGreaterThan(0.7);
    events.push(...world.advance(0.3));
    expect(events).toEqual([{ type: 'coffee' }]);
    expect(world.energy).toBeGreaterThan(0.99);
    expect(world.coffeeProgress).toBe(0);
  });

  it('starts over when you walk off before it is ready', () => {
    const world = new World(1, 'backend', quiet);
    world.advance(40);
    world.walkToCoffee();
    while (world.target) world.advance(1 / 60);
    world.advance(0.8);
    world.steer({ x: 1, y: 0 });
    world.advance(0.05);
    expect(world.coffeeProgress).toBe(0);
    expect(world.energy).toBeLessThan(0.5);
  });

  it('does not brew for someone who is wide awake', () => {
    const world = new World(1, 'backend', quiet);
    world.walkToCoffee();
    world.advance(2);
    expect(world.coffeeProgress).toBe(0);
  });
});

describe('reach', () => {
  it('acting away from every station does nothing and costs nothing', () => {
    const world = new World(3, 'backend', patient);
    world.advance(60);
    expect(world.game.incidents.length).toBeGreaterThan(3);
    expect(world.selected).toBeNull();
    for (const action of ['restart', 'rollback', 'scale', 'ignore'] as const) expect(world.act(action)).toBeNull();
    expect(world.game.uptime).toBe(100_000);
    expect(world.game.combo).toBe(1);
  });

  it('opens an incident at 12 units from its station, not before', () => {
    const world = new World(3, 'backend', patient);
    world.advance(1.6);
    const incident = world.game.incidents[0]!;
    world.walkToStation(incident.station);
    while (!world.selected) {
      expect(distance(world.position, front(incident))).toBeGreaterThan(12);
      world.advance(1 / 120);
    }
    expect(distance(world.position, front(incident))).toBeLessThanOrEqual(12);
    expect(world.selected).toBe(incident);
    const events = world.act(incident.answer)!;
    expect(events[0]).toMatchObject({ type: 'resolve', outcome: 'correct' });
    expect(world.selected).toBeNull();
  });

  it('selects the nearest active station when several are in reach', () => {
    const wide = { ...patient, walk: { ...CONFIG.walk, reach: 60 } };
    const world = new World(3, 'backend', wide);
    world.advance(80);
    expect(world.game.incidents).toHaveLength(6);
    for (const station of STATIONS) {
      world.walkToStation(station.id);
      world.advance(3);
      expect(world.selected!.station).toBe(station.id);
    }
  });
});

describe('clue highlighting', () => {
  const visibleByHour = (role: Team) => {
    const world = new World(5, role, CONFIG);
    const seen: { hour: number; own: boolean; visible: boolean }[] = [];
    while (world.game.status === 'playing') {
      for (const e of world.advance(0.1)) {
        if (e.type !== 'spawn') continue;
        seen.push({ hour: e.incident.hour, own: e.incident.team === role, visible: world.isClueVisible(e.incident) });
      }
      for (const i of [...world.game.incidents]) world.game.act(i.id, i.answer);
    }
    return seen;
  };

  it.each(['backend', 'frontend', 'mobile'] as const)('%s: everyone in the first hour, own team all night', (role) => {
    const seen = visibleByHour(role);
    expect(seen.length).toBeGreaterThan(80);
    for (const s of seen) expect(s.visible).toBe(s.own || s.hour === 0);
    expect(seen.some((s) => s.hour === 0 && !s.own)).toBe(true);
    expect(seen.some((s) => s.hour === 7 && s.own)).toBe(true);
  });
});

describe('full shifts', () => {
  const summary = (world: World) => {
    const { game, position, energy, walked } = world;
    const { status, elapsed, uptime, score, combo, resolved, misses, teamMisses } = game;
    const open = game.incidents.map((i) => [i.id, i.station, i.alarm.text, i.remaining]);
    return { position, energy, walked, status, elapsed, uptime, score, combo, resolved, misses, teamMisses, open };
  };
  const careful = { readSeconds: 0.8, errorRate: 0.05, coffeeBelow: 0.3 };

  it('plays out the same at any frame rate', () => {
    const reference = summary(playBot(11, careful));
    expect(reference.status).toBe('won');
    expect(reference.uptime).toBeLessThan(100_000);
    for (const dt of [1 / 144, 1 / 60, 1 / 24]) expect(summary(playBot(11, careful, { dt }))).toEqual(reference);
  });

  it('differs with the seed', () => {
    // Looks at the world alone: the bot has random mistakes of its own, which would hide a fixed seed.
    const incidents = (seed: number) => {
      const world = new World(seed, 'backend', patient);
      world.advance(80);
      return world.game.incidents.map((i) => `${i.station} ${i.alarm.text}`);
    };
    expect(incidents(11)).toHaveLength(6);
    expect(incidents(11)).toEqual(incidents(11));
    expect(incidents(12)).not.toEqual(incidents(11));
  });

  // Guards the targets in docs/game-design-faz-2.md against careless balance changes.
  it('keeps the balance: the reference bot wins about half, the slow one falls between 04:00 and 06:00', () => {
    const seeds = Array.from({ length: 150 }, (_, i) => i);
    const wins = seeds.filter((s) => playBot(s, REFERENCE_BOT).game.status === 'won').length / seeds.length;
    expect(wins).toBeGreaterThan(0.35);
    expect(wins).toBeLessThan(0.7);

    const ends = seeds.map((s) => playBot(s, SLOW_BOT).game.clockMinutes / 60);
    expect(ends.filter((h) => h >= 4 && h < 6).length / ends.length).toBeGreaterThan(0.75);
    expect(Math.min(...ends)).toBeGreaterThan(3);
  });
});
