import { describe, expect, it } from 'vitest';
import { OFFICE } from '../settings/office';
import { REFERENCE_BOT, playNight } from './bot';
import {
  CONFIG, World, distance, parseAlarm, stationOf, summarizeNight, tallyOf,
  type Incident, type NightConfig, type NightOptions, type Result, type ScriptedCall, type WorldEvent,
} from './index';
import { Game } from './game';
import { plan } from './testing';

const { floor, start, stations } = OFFICE.room;
/** No incidents, for looking at walking and energy alone. */
const quiet = (options: Partial<NightOptions> = {}): World => {
  const p = plan(options);
  return new World(OFFICE, { ...p, script: { entries: [], chain: null, calls: [] } });
};
/** Incidents never expire, so all six stations fill up. */
const patient = (change: Partial<NightConfig> = {}): World => {
  const p = plan({ seed: 3 }, change);
  return new World(OFFICE, {
    ...p, script: { ...p.script, chain: null },
    config: { ...p.config, hours: p.config.hours.map((h) => ({ ...h, incidentDuration: 1000 })) },
  });
};
const front = (id: string) => stationOf(OFFICE, id).front;
const arrive = (world: World) => { while (world.target) world.advance(1 / 60); };

describe('a kettle that is always hot', () => {
  it('fills the energy the moment one stops at it', () => {
    const world = quiet({ perks: [{ id: 'quick-brew', stations: [] }] });
    world.advance(30);
    world.walkToRest();
    const events: WorldEvent[] = [];
    while (world.target) events.push(...world.advance(1 / 60));
    events.push(...world.advance(1 / 60));
    expect(events.filter((e) => e.type === 'rest')).toHaveLength(1);
    expect(world.energy).toBeGreaterThan(0.99);
    expect(world.restProgress).toBe(0);
  });
});

describe('walking', () => {
  it('covers about 38 units in a second, and no more diagonally', () => {
    for (const direction of [{ x: 1, y: 0 }, { x: 1, y: 1 }]) {
      const world = quiet();
      world.steer(direction);
      world.advance(0.5);
      expect(distance(start, world.position)).toBeCloseTo(19, 0);
      expect(world.moving).toBe(true);
      world.steer({ x: 0, y: 0 });
      const at = world.position;
      world.advance(0.5);
      expect(world.position).toEqual(at);
    }
  });

  it('walks to a station in a straight line and stops there', () => {
    const world = quiet();
    world.walkToStation('bildirim');
    world.advance(3);
    expect(world.position).toEqual(front('bildirim'));
    expect(world.target).toBeNull();
  });

  it('stays on the floor, whatever the input', () => {
    const world = quiet();
    world.walkTo({ x: -50, y: 500 });
    world.advance(5);
    expect(world.position).toEqual({ x: floor.x, y: floor.y + floor.h });
  });

  it('steering takes over from a walk target and forgets taps made meanwhile', () => {
    const world = quiet();
    world.walkToStation('uygulama');
    world.steer({ x: -1, y: 0 });
    world.walkToStation('uygulama');
    world.advance(0.5);
    expect(world.target).toBeNull();
    expect(world.position.x).toBeLessThan(start.x);
  });
});

describe('energy and rest', () => {
  it('runs from full to empty in 75 s and slows walking down to 60%', () => {
    const world = quiet();
    world.advance(37.5);
    expect(world.energy).toBeCloseTo(0.5, 3);
    world.advance(60);
    expect(world.speed).toBeCloseTo(38 * 0.6, 6);
  });

  it('refills after standing still for 1.2 s, and starts over when you walk off', () => {
    const world = quiet();
    world.advance(40);
    world.walkToRest();
    arrive(world);
    world.advance(0.8);
    world.steer({ x: 1, y: 0 });
    world.advance(0.05);
    expect(world.restProgress).toBe(0);
    world.steer({ x: 0, y: 0 });
    const events: WorldEvent[] = [...world.advance(1.1)];
    expect(events).toEqual([]);
    events.push(...world.advance(0.2));
    expect(events).toEqual([{ type: 'rest' }]);
    expect(world.energy).toBeGreaterThan(0.99);
  });

  it('does nothing for someone who is wide awake', () => {
    const world = quiet();
    world.walkToRest();
    world.advance(2);
    expect(world.restProgress).toBe(0);
  });

  it('does not work before 03:00 on a night when the machine is broken', () => {
    const world = quiet({ conditions: ['rest-broken'] });
    world.walkToRest();
    const denied = () => world.advance(1 / 60).filter((e) => e.type === 'restDenied').length;
    let times = 0;
    while (world.game.elapsed < 20) times += denied();
    // Told once per visit, not in every frame
    expect(times).toBe(1);
    world.walkToStation('odeme');
    while (world.game.elapsed < 25) times += denied();
    world.walkToRest();
    while (world.game.elapsed < 59) times += denied();
    expect(times).toBe(2);
    expect(world.canRest).toBe(false);
    expect(world.rests).toBe(0);
    expect(world.advance(3).filter((e) => e.type === 'restDenied')).toEqual([]);
    expect(world.canRest).toBe(true);
    expect(world.rests).toBe(1);
  });
});

describe('reach', () => {
  it('acting away from every station does nothing and costs nothing', () => {
    const world = patient();
    world.advance(60);
    expect(world.game.incidents.length).toBe(6);
    expect(world.selected).toBeNull();
    expect(world.act('restart')).toBeNull();
    expect(world.game.meter).toBe(100_000);
  });

  it.each([[[], 12], [[{ id: 'long-arm', stations: [] }], 15.6]] as const)('opens an incident at the right distance with %j', (perks, reach) => {
    const p = plan({ seed: 3, perks });
    const world = new World(OFFICE, p);
    world.advance(1.6);
    const incident = world.game.incidents[0]!;
    const goal = front(incident.station);
    world.walkToStation(incident.station);
    while (!world.selected) {
      expect(distance(world.position, goal)).toBeGreaterThan(reach);
      world.advance(1 / 120);
    }
    expect(distance(world.position, goal)).toBeLessThanOrEqual(reach + 1e-9);
    expect(world.act(incident.answer)![0]).toMatchObject({ type: 'resolve', outcome: 'correct' });
  });

  it('selects the nearest active station when several are in reach', () => {
    const world = patient({ walk: { speed: 38, tiredFactor: 0.6, reach: 60 } });
    world.advance(60);
    for (const { id } of stations) {
      world.walkToStation(id);
      world.advance(3);
      expect(world.selected!.station).toBe(id);
    }
  });
});

describe('looking at an alarm', () => {
  const { lookSeconds } = CONFIG.bluff;
  /** In front of the only alarm of the night. */
  const inFront = (): { world: World; incident: Incident } => {
    const p = plan({ seed: 3 });
    const world = new World(OFFICE, { ...p, script: { entries: p.script.entries.slice(0, 1), chain: null, calls: [] }, config: { ...p.config, hours: p.config.hours.map((h) => ({ ...h, incidentDuration: 100 })) } });
    world.advance(1.6);
    const [incident] = world.game.incidents;
    world.walkToStation(incident!.station);
    while (!world.selected) {
      expect(world.lookProgress(incident!)).toBe(0);
      world.advance(1 / 120);
    }
    return { world, incident: incident! };
  };
  const turnAway = (world: World): void => {
    world.walkToRest();
    while (world.selected) world.advance(1 / 60);
  };

  it('takes its moment from when it is in front, and then the fact is there', () => {
    const { world, incident } = inFront();
    world.advance(lookSeconds / 2);
    expect(world.lookProgress(incident)).toBeCloseTo(0.5, 1);
    world.advance(lookSeconds / 2 - 0.02);
    expect(world.lookProgress(incident)).toBeLessThan(1);
    world.advance(0.03);
    expect(world.lookProgress(incident)).toBe(1);
  });

  it('starts over after turning away too soon, and never again once the fact has been seen', () => {
    const { world, incident } = inFront();
    world.advance(lookSeconds / 2);
    turnAway(world);
    expect(world.lookProgress(incident)).toBe(0);
    world.walkToStation(incident.station);
    while (!world.selected) world.advance(1 / 120);
    expect(world.lookProgress(incident)).toBeLessThan(0.1);
    world.advance(lookSeconds + 0.01);
    turnAway(world);
    expect(world.lookProgress(incident)).toBe(1);
  });

  it('can be cut short by an answer, which counts, is quick and pays for the courage', () => {
    const { world, incident } = inFront();
    expect(world.lookProgress(incident)).toBeLessThan(1);
    const { points, blind } = world.act(incident.answer)!.find((e) => e.type === 'resolve')!;
    expect(blind).toBe(true);
    expect(points).toBeGreaterThanOrEqual((CONFIG.score.base + CONFIG.score.speedBonus * 0.9) * (1 + CONFIG.bluff.blindBonus));
  });

  it('pays nothing extra from the moment the fact is there, however often one turns away', () => {
    for (const away of [false, true]) {
      const { world, incident } = inFront();
      world.advance(lookSeconds + 0.01);
      if (away) {
        turnAway(world);
        world.walkToStation(incident.station);
        while (!world.selected) world.advance(1 / 120);
      }
      expect(world.act(incident.answer)!.find((e) => e.type === 'resolve')).toMatchObject({ outcome: 'correct', blind: false });
    }
  });

  it('takes longer the more tired one is, up to double; never on the first night', () => {
    const waitWhenSpent = (tier: number) => {
      const world = quiet({ tier });
      expect(world.lookSeconds).toBe(lookSeconds);
      // Long enough for any night to use the whole of the energy up
      world.advance(world.config.energy.drainSeconds + 1);
      expect(world.energy).toBe(0);
      return world.lookSeconds;
    };
    expect(waitWhenSpent(1)).toBe(lookSeconds);
    expect(waitWhenSpent(2)).toBeCloseTo(2 * lookSeconds);
    const world = quiet({ tier: 7 });
    const { drainSeconds, tiredLook: { below } } = world.config.energy;
    world.advance(drainSeconds * (1 - below) - 0.1);
    expect(world.lookSeconds).toBe(lookSeconds);
    world.advance(drainSeconds * (below / 2) + 0.1);
    expect(world.lookSeconds).toBeCloseTo(1.5 * lookSeconds, 1);
  });

  it('is no wait at all at the stations the glasses are on', () => {
    const first = plan({ seed: 3 }).script.entries[0]!.station;
    const p = plan({ seed: 3, perks: [{ id: 'glasses', stations: [first] }] });
    const world = new World(OFFICE, { ...p, script: { entries: p.script.entries.slice(0, 1), chain: null, calls: [] } });
    world.advance(1.6);
    const [incident] = world.game.incidents;
    expect(world.lookTime(first)).toBe(0);
    expect(world.lookProgress(incident!)).toBe(1);
    expect(world.lookTime(first === 'arama' ? 'odeme' : 'arama')).toBe(lookSeconds);
    world.walkToStation(first);
    while (!world.selected) world.advance(1 / 120);
    // What is there to see takes no courage to answer
    expect(world.act(incident!.answer)!.find((e) => e.type === 'resolve')).toMatchObject({ outcome: 'correct', blind: false });
  });

  it('is nothing to wait for where the station says nothing: chains and calls', () => {
    const p = plan({ seed: 3, calls: [{ clockMinutes: 6, station: 'arama', answer: 'ignore', free: true, alarm: parseAlarm('Arama | Hat [sessiz kaldı].') }] });
    const world = new World(OFFICE, { ...p, script: { ...p.script, entries: [] } });
    const spawned: Incident[] = [];
    while (world.game.elapsed < 95) for (const e of world.advance(0.05)) if (e.type === 'spawn') spawned.push(e.incident);
    expect(spawned.map((i) => [i.chain, i.call !== null])).toEqual([[false, true], [true, false], [true, false], [true, false]]);
    for (const i of spawned) expect(world.lookProgress(i)).toBe(1);
  });
});

describe('the pact with the cat', () => {
  const ringing = (perks: NightOptions['perks'], change: Partial<NightConfig> = {}): World => {
    const p = plan({ seed: 3, tier: 9, bluff: 0.5, perks }, change);
    const world = new World(OFFICE, {
      ...p, script: { ...p.script, chain: null },
      config: { ...p.config, hours: p.config.hours.map((h) => ({ ...h, incidentDuration: 1000 })) },
    });
    world.advance(40);
    return world;
  };
  const cat = [{ id: 'cat-pact', stations: [] }] as const;
  /** Walks there and gives the cat time to follow. */
  const settleAt = (world: World, station: string): void => {
    world.walkToStation(station);
    arrive(world);
    world.advance(world.config.catSeconds + 0.1);
  };

  it('marks the nearest station that is bluffing, and nothing without the pact', () => {
    expect(ringing([]).catMark).toBeNull();
    const world = ringing(cat);
    const bluffing = () => world.game.incidents.filter((i) => i.speech!.bluff);
    expect(bluffing().length).toBeGreaterThan(1);
    expect(bluffing().length).toBeLessThan(world.game.incidents.length);
    for (const target of bluffing()) {
      settleAt(world, target.station);
      expect(world.catMark).toBe(target.station);
    }
    const last = world.catMark;
    for (const i of bluffing()) world.game.act(i.id, i.answer);
    world.advance(5);
    // Nothing to show, and nowhere else to go
    expect(world.catMark).toBeNull();
    expect(world.catTarget).toBe(last);
  });

  it('takes its time to get to another station, so that its staying away proves nothing at once', () => {
    const world = ringing(cat);
    const [first, second] = world.game.incidents.filter((i) => i.speech!.bluff);
    settleAt(world, first!.station);
    world.walkToStation(second!.station);
    while (world.catTarget !== second!.station) world.advance(1 / 120);
    const { catSeconds } = world.config;
    expect(catSeconds).toBeGreaterThan(CONFIG.bluff.lookSeconds);
    world.advance(catSeconds - 0.05);
    expect(world.catMark).toBeNull();
    world.advance(0.1);
    expect(world.catMark).toBe(second!.station);
  });

  it('can miss a bluff where the numbers say so, and says the same every time', () => {
    const marks = (catRight: number) => {
      const world = ringing(cat, { catRight });
      return [...world.game.incidents].filter((i) => i.speech!.bluff).map((i) => {
        settleAt(world, i.station);
        return world.catMark === i.station;
      });
    };
    expect(marks(0)).not.toContain(true);
    expect(marks(0.5)).toEqual(marks(0.5));
  });
});

it('highlights clues by hour, and all night where the glasses look', () => {
  const p = plan({ tier: 2, perks: [{ id: 'glasses', stations: ['arama'] }] });
  const world = new World(OFFICE, p);
  const seen: { hour: number; station: string; visible: boolean }[] = [];
  while (world.game.status === 'playing') {
    for (const e of world.advance(0.1)) {
      if (e.type === 'spawn') seen.push({ hour: e.incident.hour, station: e.incident.station, visible: world.isClueVisible(e.incident) });
    }
    for (const i of [...world.game.incidents]) world.game.act(i.id, i.answer);
  }
  for (const s of seen) expect(s.visible).toBe(s.hour < 2 || s.station === 'arama');
  expect(seen.some((s) => s.hour >= 2 && s.visible)).toBe(true);
});

describe('full nights', () => {
  it('play out the same at any frame rate', () => {
    const skill = { readSeconds: 0.8, errorRate: 0.05, gullible: 0.1, trust: 'never', restBelow: 0.3 } as const;
    const end = (dt?: number) => {
      const world = playNight(OFFICE, plan({ seed: 11, tier: 6 }), skill, dt);
      return { ...summarizeNight(world), at: world.position, energy: world.energy };
    };
    const reference = end();
    expect(reference.won).toBe(true);
    for (const dt of [1 / 144, 1 / 60, 1 / 24]) expect(end(dt)).toEqual(reference);
  });

  it('sums up what happened', () => {
    const world = playNight(OFFICE, plan({ seed: 4, tier: 6 }), REFERENCE_BOT);
    const run = summarizeNight(world);
    const closed = Object.values(run.tally.solved).reduce((a, b) => a + b) + Object.values(run.tally.missed).reduce((a, b) => a + b);
    expect(closed).toBe(world.game.results.length);
    expect(Object.values(run.tally.missedAt).reduce((a, b) => a + b, 0)).toBe(Object.values(run.tally.missed).reduce((a, b) => a + b));
    expect(run.hourlyScores).toHaveLength(6);
    expect(run.hourlyScores.at(-1)).toBe(run.score);
  });
});

describe('the summary of a night', () => {
  /** A world whose game has the given results, one second apart from `from` on. */
  const withResults = (outcomes: readonly ('ok' | 'miss' | 'free-miss' | 'free-ok')[], { from = 21, left = 5 } = {}): World => {
    const world = quiet();
    const call: ScriptedCall = { clockMinutes: 60, station: 'arama', answer: 'ignore', free: true, alarm: parseAlarm('Arama | Hat [sessiz kaldı].') };
    const results = outcomes.map((outcome, i): Result => {
      const good = outcome.endsWith('ok');
      const incident: Incident = {
        id: i, station: 'arama', answer: 'ignore', alarm: call.alarm, speech: null, chain: false, hour: 1, duration: 10, remaining: left,
        call: outcome.startsWith('free') ? call : null,
      };
      return { incident, outcome: good ? 'correct' : 'needless', action: good ? 'ignore' : 'scale', points: 0, fooled: false, blind: false, left, at: from + i };
    });
    world.advance(50);
    expect(world.game).toBeInstanceOf(Game);
    Object.defineProperty(world.game, 'results', { value: results });
    return world;
  };
  const five = ['ok', 'ok', 'ok', 'ok', 'ok'] as const;

  it('needs five incidents for a clean hour, all of them right, and the hour over', () => {
    const clean = (...args: Parameters<typeof withResults>) => summarizeNight(withResults(...args)).cleanHour;
    expect(clean(five)).toBe(true);
    expect(clean(five.slice(1))).toBe(false);
    expect(clean([...five, 'miss'])).toBe(false);
    // The third hour has only just begun
    expect(clean(five, { from: 41 })).toBe(false);
  });

  it('does not hold a free call against a streak or a clean hour', () => {
    const run = summarizeNight(withResults(['ok', 'ok', 'ok', 'free-miss', 'ok', 'ok']));
    expect(run).toMatchObject({ bestStreak: 5, cleanHour: true });
    expect(summarizeNight(withResults(['ok', 'ok', 'ok', 'miss', 'ok', 'ok']))).toMatchObject({ bestStreak: 3, cleanHour: false });
    expect(summarizeNight(withResults(['ok', 'free-ok', 'ok'])).bestStreak).toBe(3);
  });

  it('counts what was saved in the last moment, and what was quick', () => {
    const tally = (left: number) => tallyOf(withResults(five, { left }).game.results);
    expect([2, 2.1, 6.9, 7].map((left) => tally(left).lastMoment)).toEqual([5, 0, 0, 0]);
    expect([2, 2.1, 6.9, 7].map((left) => tally(left).quick)).toEqual([0, 0, 0, 5]);
    expect(tallyOf(withResults(['miss'], { left: 1 }).game.results).lastMoment).toBe(0);
  });
});
