import { describe, expect, it } from 'vitest';
import { OFFICE } from '../settings/office';
import {
  CONFIG, Game, parseAlarm, tallyOf, type Action, type GameEvent, type Incident, type NightPlan, type ScriptedCall,
} from './index';
import { endless, plan } from './testing';

type Of<T extends GameEvent['type']> = Extract<GameEvent, { type: T }>;
const only = <T extends GameEvent['type']>(events: GameEvent[], type: T) => events.filter((e): e is Of<T> => e.type === type);
const wrongFor = (incident: Incident): Action => (incident.answer === 'restart' ? 'scale' : 'restart');
const solveAll = (g: Game) => { for (const c of [...g.incidents]) g.act(c.id, c.answer); };

/** Ticks until an incident matching `match` is open, answering everything else correctly. */
function waitFor(game: Game, match: (c: Incident) => boolean): Incident {
  for (let i = 0; i < 5000; i++) {
    game.tick(0.05);
    const found = game.incidents.find(match);
    if (found) return found;
    solveAll(game);
  }
  throw new Error('incident never came');
}

function run(game: Game, play: (g: Game) => void, dt = 0.05) {
  const events: (GameEvent & { at: number })[] = [];
  while (game.status === 'playing') {
    for (const e of game.tick(dt)) events.push({ ...e, at: game.elapsed });
    play(game);
  }
  return events;
}

/** Without the chain, which has tests of its own. */
const plain = (options = {}, change = {}) => { const p = plan(options, change); return { ...p, script: { ...p.script, chain: null } }; };
const everlasting = (p: NightPlan): NightPlan => ({
  ...p, config: { ...p.config, hours: p.config.hours.map((h) => ({ ...h, incidentDuration: 1000 })) },
});

describe('a night', () => {
  it('lasts 120 seconds and six hours', () => {
    const game = new Game(plan());
    expect(game.nightSeconds).toBe(120);
    const hours = only(run(game, solveAll), 'hour');
    expect(hours.map((h) => h.hour)).toEqual([1, 2, 3, 4, 5]);
    expect(game.status).toBe('won');
    expect(game.clockMinutes).toBe(360);
  });

  it('spawns every entry of the script on time for a perfect player', () => {
    const p = plain();
    const spawns = only(run(new Game(p), solveAll, 0.01), 'spawn') as (Of<'spawn'> & { at: number })[];
    expect(spawns.map((s) => [s.incident.station, s.incident.alarm])).toEqual(p.script.entries.map((e) => [e.station, e.alarm]));
    spawns.forEach((s, i) => expect(s.at).toBeCloseTo(p.script.entries[i]!.at, 1));
    for (const s of spawns) expect(s.incident.duration).toBe(p.config.hours[s.incident.hour]!.incidentDuration);
  });

  it('skips an incident when its station is busy, without touching the later ones', () => {
    const p = everlasting(plain());
    const game = new Game(p);
    game.tick(60);
    expect(game.incidents).toHaveLength(6);
    const freed = game.incidents[0]!;
    game.act(freed.id, freed.answer);
    const next = p.script.entries.find((e) => e.at > 60 && e.station === freed.station)!;
    expect(only(game.tick(next.at - 60 + 0.001), 'spawn').map((e) => e.incident.alarm)).toEqual([next.alarm]);
  });
});

describe('locked actions', () => {
  it('open at 03:00 in the first night, and do nothing before', () => {
    const game = new Game(plan({ tier: 1 }));
    expect(['restart', 'rollback', 'scale', 'ignore'].map((a) => game.isUnlocked(a as Action))).toEqual([true, false, false, true]);
    const incident = waitFor(game, () => true);
    expect(game.act(incident.id, 'scale')).toEqual([]);
    expect(game.incidents).toContain(incident);
    expect(game.meter).toBe(100_000);
    const hours = only(run(game, solveAll), 'hour');
    expect(hours.find((h) => h.hour === 3)!.unlocked).toEqual(['scale']);
    expect(game.isUnlocked('scale')).toBe(true);
    expect(game.isUnlocked('rollback')).toBe(false);
  });
});

describe('outcomes', () => {
  it('correct: no cost, incident closes', () => {
    const game = new Game(plain());
    const incident = waitFor(game, () => true);
    const [event] = only(game.act(incident.id, incident.answer), 'resolve');
    expect(event).toMatchObject({ outcome: 'correct', cost: 0 });
    expect(game.meter).toBe(100_000);
    expect(game.incidents).toHaveLength(0);
    expect(game.act(incident.id, incident.answer)).toEqual([]);
  });

  it('wrong costs 0.050, needless 0.035, unanswered 0.075', () => {
    const wrong = new Game(plain());
    const real = waitFor(wrong, (c) => c.answer !== 'ignore');
    expect(only(wrong.act(real.id, 'ignore'), 'resolve')[0]).toMatchObject({ outcome: 'wrong', cost: 50, points: 0 });
    expect(wrong.meter).toBe(99_950);

    const needless = new Game(plain());
    const noise = waitFor(needless, (c) => c.answer === 'ignore');
    expect(only(needless.act(noise.id, 'scale'), 'resolve')[0]).toMatchObject({ outcome: 'needless', cost: 35 });

    const late = new Game(plain());
    late.tick(1.5);
    const { duration, id } = late.incidents[0]!;
    expect(only(late.tick(duration - 0.01), 'resolve')).toHaveLength(0);
    expect(only(late.tick(0.02), 'resolve')[0]).toMatchObject({ outcome: 'timeout', cost: 75, incident: { id } });
  });

  it('starts from the meter it is given', () => {
    expect(new Game(plan({ meter: 99_400 })).meter).toBe(99_400);
    expect(new Game(plan({ meter: 99_400 })).meterRatio).toBeCloseTo(0.4);
  });

  it('forgives as many mistakes as the perk allows, but no timeouts', () => {
    const game = new Game({ ...plain({ perks: [{ id: 'cool-head', stations: [] }] }) });
    const late = waitFor(game, () => true);
    expect(only(game.tick(late.duration + 0.01), 'resolve').find((e) => e.incident === late)).toMatchObject({ cost: 75, forgiven: false });
    for (let i = 0; i < CONFIG.perks['cool-head'].forgives!; i++) {
      const wrong = waitFor(game, () => true);
      const before = game.meter;
      expect(only(game.act(wrong.id, wrongFor(wrong)), 'resolve')[0]).toMatchObject({ cost: 0, forgiven: true });
      expect(game.meter).toBe(before);
    }
    const next = waitFor(game, () => true);
    expect(only(game.act(next.id, wrongFor(next)), 'resolve')[0]!.cost).toBeGreaterThan(0);
  });
});

describe('score and combo', () => {
  it('grows the multiplier up to x5', () => {
    const game = new Game(plain({ bluff: 0 }));
    const points: number[] = [];
    for (let i = 0; i < 7; i++) {
      const c = waitFor(game, () => true);
      points.push(only(game.act(c.id, c.answer), 'resolve')[0]!.points - Math.round((c.remaining / c.duration) * CONFIG.score.speedBonus));
    }
    expect(points).toEqual([100, 200, 300, 400, 500, 500, 500]);
  });

  it('pays for speed only where the numbers ask for it, as those of the team nights do', () => {
    const p = plain({ bluff: 0 });
    const pointsOf = (speedBonus: number) => {
      const game = new Game({ ...p, config: { ...p.config, score: { ...p.config.score, speedBonus } } });
      const c = waitFor(game, () => true);
      return only(game.act(c.id, c.answer), 'resolve')[0]!.points;
    };
    expect(pointsOf(CONFIG.score.speedBonus)).toBe(100);
    expect(pointsOf(50)).toBeGreaterThan(140);
  });

  it('starts higher after a warm-up', () => {
    const game = new Game(plain({ perks: [{ id: 'warm-up', stations: [] }] }));
    const c = waitFor(game, () => true);
    expect(only(game.act(c.id, c.answer), 'resolve')[0]!.points).toBeGreaterThanOrEqual(300);
  });

  it('gives some of the meter back at the top of the combo, never above where the night began', () => {
    const p = plain({ bluff: 0, meter: 99_900 });
    const game = new Game({ ...p, config: { ...p.config, meter: { ...p.config.meter, heal: 30 } } });
    const answer = (right: boolean) => {
      const c = waitFor(game, () => true);
      return only(game.act(c.id, right ? c.answer : wrongFor(c)), 'resolve')[0]!;
    };
    const { cost } = answer(false);
    // Four right ones get to the top; what they are worth there comes from the fifth on
    expect([1, 2, 3, 4].map(() => answer(true).healed)).toEqual([0, 0, 0, 0]);
    expect(game.meter).toBe(99_900 - cost);
    expect(answer(true).healed).toBe(Math.min(30, cost));
    for (let i = 0; i < 4; i++) answer(true);
    expect(game.meter).toBe(99_900);
    expect(answer(true).healed).toBe(0);
  });

  it('heals nothing for who does not keep watch alone, or has no combo to climb', () => {
    for (const change of [{ heal: 0, maxCombo: 5 }, { heal: 30, maxCombo: 1 }]) {
      const p = plain({ bluff: 0 });
      const game = new Game({ ...p, config: { ...p.config, meter: { ...p.config.meter, heal: change.heal }, score: { ...p.config.score, maxCombo: change.maxCombo } } });
      const first = waitFor(game, () => true);
      game.act(first.id, wrongFor(first));
      for (let i = 0; i < 8; i++) {
        const c = waitFor(game, () => true);
        expect(only(game.act(c.id, c.answer), 'resolve')[0]!.healed).toBe(0);
      }
    }
  });

  it('after a warm-up starts at the top, and the first mistake of the night leaves it there', () => {
    const p = plain({ bluff: 0, perks: [{ id: 'warm-up', stations: [] }] });
    const game = new Game({ ...p, config: { ...p.config, meter: { ...p.config.meter, heal: 10 } } });
    const answer = (right: boolean) => {
      const c = waitFor(game, () => true);
      return only(game.act(c.id, right ? c.answer : wrongFor(c)), 'resolve')[0]!;
    };
    expect(game.combo).toBe(5);
    expect(answer(false).cost).toBeGreaterThan(0);
    expect(game.combo).toBe(5);
    // And so the very next right answer already gives some of it back
    expect(answer(true).healed).toBe(10);
    answer(false);
    expect(game.combo).toBe(1);
  });

  it('resets the combo on a mistake', () => {
    const game = new Game(plain());
    for (let i = 0; i < 2; i++) { const c = waitFor(game, () => true); game.act(c.id, c.answer); }
    expect(game.combo).toBe(3);
    const c = waitFor(game, () => true);
    game.act(c.id, wrongFor(c));
    expect(game.combo).toBe(1);
  });

  it('pays a quarter on top for a surprise night, only when it is survived', () => {
    const p = plan({ conditions: ['mix-scale'] });
    const won = new Game(p);
    const [end] = only(run(won, solveAll), 'end');
    const earned = won.hourlyScores.at(-1)!;
    expect(end!.bonus).toBe(Math.round(earned * 0.25));
    expect(won.score).toBe(earned + end!.bonus);
    const lost = new Game(p);
    let answered = 0;
    run(lost, (g) => { if (answered < 5 && g.incidents[0]) { g.act(g.incidents[0].id, g.incidents[0].answer); answered++; } });
    expect(lost.status).toBe('lost');
    expect(lost.bonus).toBe(0);
    expect(lost.score).toBe(lost.hourlyScores.at(-1));
    const ordinary = new Game(plan());
    run(ordinary, solveAll);
    expect(ordinary.bonus).toBe(0);
  });
});

describe('a bluff', () => {
  /** The first alarm of a night at which the station says something else than the truth. */
  const bluffing = (change = {}) => {
    const game = new Game(plain({ bluff: 1, ...change }));
    return { game, alarm: waitFor(game, (i) => i.speech!.bluff) };
  };

  it('is worth a quarter more to whoever sees through it', () => {
    const { game, alarm } = bluffing();
    const { combo } = game;
    const usual = 100 * combo + Math.round((alarm.remaining / alarm.duration) * CONFIG.score.speedBonus);
    const [event] = only(game.act(alarm.id, alarm.answer), 'resolve');
    expect(event).toMatchObject({ outcome: 'correct', points: Math.round(usual * 1.25), fooled: false });
    expect(game.score).toBeGreaterThanOrEqual(event!.points);
    expect(tallyOf(game.results).fooledAt).toEqual({});
  });

  it('has fooled whoever did what it said, and nobody else', () => {
    const fooled = bluffing();
    expect(only(fooled.game.act(fooled.alarm.id, fooled.alarm.speech!.sounds!), 'resolve')[0]).toMatchObject({ points: 0, fooled: true, cost: expect.any(Number) });
    expect(tallyOf(fooled.game.results).fooledAt).toEqual({ [fooled.alarm.station]: 1 });

    const other = bluffing();
    const third = (['restart', 'rollback', 'scale', 'ignore'] as const).find((a) => a !== other.alarm.answer && a !== other.alarm.speech!.sounds)!;
    expect(only(other.game.act(other.alarm.id, third), 'resolve')[0]!.fooled).toBe(false);

    const nobody = bluffing();
    expect(only(nobody.game.tick(nobody.alarm.duration + 0.1), 'resolve').find((e) => e.incident === nobody.alarm)).toMatchObject({ outcome: 'timeout', fooled: false });
    // An honest station has fooled nobody, whatever they press
    const honest = new Game(plain({ bluff: 0 }));
    const alarm = waitFor(honest, () => true);
    expect(only(honest.act(alarm.id, wrongFor(alarm)), 'resolve')[0]!.fooled).toBe(false);
  });

  it('costs what any mistake costs, and is forgiven like one', () => {
    const { game, alarm } = bluffing();
    const { wrong, needless } = CONFIG.meter.cost;
    expect(only(game.act(alarm.id, alarm.speech!.sounds!), 'resolve')[0]!.cost).toBe(alarm.answer === 'ignore' ? needless : wrong);
    const cool = bluffing({ perks: [{ id: 'cool-head', stations: [] }] });
    expect(only(cool.game.act(cool.alarm.id, cool.alarm.speech!.sounds!), 'resolve')[0]).toMatchObject({ fooled: true, forgiven: true, cost: 0 });
  });
});

describe('an answer before there was a fact to see', () => {
  const { bonus, blindBonus } = CONFIG.bluff;
  const first = (bluff: number, change = {}) => {
    const game = new Game(plain({ bluff, ...change }));
    return { game, alarm: waitFor(game, (i) => i.speech!.bluff === bluff > 0) };
  };
  const usual = ({ game, alarm }: ReturnType<typeof first>) => 100 * game.combo + Math.round((alarm.remaining / alarm.duration) * CONFIG.score.speedBonus);

  it('is worth more when it is right, and more still against a bluff', () => {
    for (const [bluff, extra] of [[0, blindBonus], [1, bonus + blindBonus]] as const) {
      const it = first(bluff);
      const points = Math.round(usual(it) * (1 + extra) + 1e-9);
      expect(only(it.game.act(it.alarm.id, it.alarm.answer, true), 'resolve')[0]).toMatchObject({ outcome: 'correct', blind: true, points });
      expect(it.game.results.at(-1)).toMatchObject({ blind: true, points });
      expect(tallyOf(it.game.results).blind).toBe(1);
    }
  });

  it('costs what any other costs when it is wrong, and is none of these', () => {
    const [early, late] = [first(1), first(1)];
    const [a, b] = [only(early.game.act(early.alarm.id, wrongFor(early.alarm), true), 'resolve')[0]!, only(late.game.act(late.alarm.id, wrongFor(late.alarm)), 'resolve')[0]!];
    expect(a).toEqual(b);
    expect(a.blind).toBe(false);
    expect([early.game.meter, early.game.score, early.game.combo]).toEqual([late.game.meter, late.game.score, late.game.combo]);
    expect(tallyOf(early.game.results).blind).toBe(0);
  });

  it('is an answer like any other where a station says nothing', () => {
    const game = new Game(plan({ tier: 7, seed: 3 }));
    const part = waitFor(game, (i) => i.chain);
    expect(only(game.act(part.id, part.answer, true), 'resolve')[0]!.blind).toBe(false);
  });
});

describe('ending', () => {
  it('survives at exactly 99.000 and falls below it', () => {
    const game = new Game(plain({ meter: 99_050 }));
    const first = waitFor(game, (c) => c.answer !== 'ignore');
    game.act(first.id, 'ignore');
    expect(game.meter).toBe(99_000);
    expect(game.status).toBe('playing');
    const next = waitFor(game, () => true);
    expect(game.act(next.id, wrongFor(next)).at(-1)).toMatchObject({ type: 'end', status: 'lost' });
    expect(game.tick(5)).toEqual([]);
  });

  it('leaves incidents that are still open at 06:00 unpunished', () => {
    const game = new Game(plain());
    run(game, (g) => { if (g.elapsed < 117) solveAll(g); });
    expect(game.status).toBe('won');
    expect(game.incidents.length).toBeGreaterThan(0);
    expect(game.meter).toBe(100_000);
  });
});

describe('chain failure', () => {
  const openChain = () => {
    const p = plan();
    const game = new Game({ ...p, config: { ...p.config, ...endless(p.config) } });
    while (!game.incidents.some((i) => i.chain)) {
      game.tick(0.1);
      for (const i of [...game.incidents]) if (!i.chain) game.act(i.id, i.answer);
    }
    return { game, chain: game.incidents.filter((i) => i.chain) };
  };

  it('opens its three incidents at once and pays 1000 once all are solved', () => {
    const { game, chain } = openChain();
    expect(chain.map((i) => i.station)).toEqual(game.script.chain!.story.parts.map((p) => p.station));
    const before = game.score;
    const events = chain.flatMap((i) => game.act(i.id, i.answer));
    const paid = only(events, 'resolve').reduce((sum, e) => sum + e.points, 0);
    expect(events.at(-1)).toMatchObject({ type: 'chain', phase: 'solved', points: 1000 });
    expect(game.score - before).toBe(paid + 1000);
  });

  it('keeps regular incidents away for as long as it has to wait for its stations', () => {
    let longWaits = 0;
    for (let seed = 0; seed < 30; seed++) {
      // Nobody answers, and incidents stay open three times as long
      const p = plan({ seed, patience: 3 });
      const due = p.script.chain!.at;
      const events = run(new Game({ ...p, config: { ...p.config, ...endless(p.config) } }), () => {});
      const opened = only(events, 'chain').find((e) => e.phase === 'open') as (Of<'chain'> & { at: number }) | undefined;
      const until = opened?.at ?? 120;
      if (until - due > CONFIG.chain.quietAfter + 3) longWaits += 1;
      const between = (only(events, 'spawn') as (Of<'spawn'> & { at: number })[]).filter((e) => !e.incident.chain && e.at > due + 0.06 && e.at < until);
      expect(between, `seed ${seed}`).toEqual([]);
    }
    expect(longWaits).toBeGreaterThan(10);
  });

  it('fails on the first mistake, at the normal price and only once', () => {
    const { game, chain } = openChain();
    const events = [...game.act(chain[0]!.id, wrongFor(chain[0]!)), ...chain.slice(1).flatMap((i) => game.act(i.id, i.answer))];
    expect(only(events, 'chain').map((e) => e.phase)).toEqual(['failed']);
    expect(game.chainOutcome).toBe('failed');
  });
});

describe('scripted calls', () => {
  const call = (over: Partial<ScriptedCall> = {}): ScriptedCall => ({
    clockMinutes: 197, station: 'arama', alarm: parseAlarm('Arama | Hat [sessiz kaldı].'), answer: 'ignore', free: true, ...over,
  });

  it('open at the written minute and station, whatever the player does', () => {
    for (let seed = 0; seed < 40; seed++) {
      for (const play of [solveAll, () => {}]) {
        const p = plan({ seed, tier: 1 + (seed % 12), calls: [call(), call({ clockMinutes: 70, station: 'odeme' })] });
        const spawns = only(run(new Game({ ...p, config: { ...p.config, ...endless(p.config) } }), play), 'spawn') as (Of<'spawn'> & { at: number })[];
        const calls = spawns.filter((s) => s.incident.call);
        expect(calls.map((s) => s.incident.station)).toEqual(['odeme', 'arama']);
        expect(calls[0]!.at).toBeCloseTo((70 / 60) * 20, 0);
        expect(calls[1]!.at).toBeCloseTo((197 / 60) * 20, 0);
        expect(Math.abs(calls[1]!.at - (197 / 60) * 20)).toBeLessThan(0.06);
      }
    }
  });

  it('cost nothing when they are free, and score when answered right', () => {
    const until = (free: boolean, answer: Action | null) => {
      const p = plain({ calls: [call({ free })] });
      const game = new Game(p);
      const events: GameEvent[] = [];
      while (game.elapsed < 110) {
        events.push(...game.tick(0.05));
        for (const i of [...game.incidents]) if (!i.call) game.act(i.id, i.answer); else if (answer) events.push(...game.act(i.id, answer));
      }
      return { game, event: only(events, 'resolve').find((e) => e.incident.call)! };
    };
    for (const answer of ['scale', null] as const) {
      const { game, event } = until(true, answer);
      expect(event).toMatchObject({ cost: 0, points: 0 });
      expect(game.combo).toBe(5);
    }
    expect(tallyOf(until(true, null).game.results).unanswered).toBe(0);
    expect(until(true, 'ignore').event.points).toBeGreaterThan(0);
    expect(until(false, 'scale').event.cost).toBe(CONFIG.meter.cost.needless);
    expect(until(false, null).event.cost).toBe(CONFIG.meter.cost.timeout);
  });
});

describe('determinism', () => {
  it('does not depend on the frame rate', () => {
    // Decides every 0.5 s of game time whatever the step size: every 15th answer wrong, every 40th missing.
    const fullNight = (dt: number) => {
      const game = new Game(plan({ seed: 9, tier: 5 }));
      const spawns: string[] = [];
      for (let decision = 1; game.status === 'playing'; decision++) {
        while (game.status === 'playing' && decision * 0.5 - game.elapsed > 1e-9) {
          for (const { incident: i } of only(game.tick(Math.min(dt, decision * 0.5 - game.elapsed)), 'spawn')) {
            spawns.push(`${(game.elapsed - (i.duration - i.remaining)).toFixed(6)} ${i.id} ${i.station} ${i.alarm.text} ${i.speech?.say}`);
          }
        }
        for (const c of [...game.incidents]) {
          if (c.duration - c.remaining < 1 - 1e-6 || c.id % 40 === 0) continue;
          game.act(c.id, c.id % 15 === 0 ? wrongFor(c) : c.answer);
        }
      }
      const { status, meter, score, combo, hourlyScores } = game;
      return { spawns, final: { status, meter, score, combo, hourlyScores } };
    };
    const reference = fullNight(1 / 60);
    expect(reference.final.status).toBe('won');
    expect(reference.final.meter).toBeLessThan(100_000);
    for (const dt of [1 / 144, 1 / 24, 0.25, 0.5]) expect(fullNight(dt)).toEqual(reference);
  });

  it('knows only the station ids it was planned with', () => {
    const stations = new Set<string>(OFFICE.room.stations.map((s) => s.id));
    for (const e of plan().script.entries) expect(stations.has(e.station)).toBe(true);
    expect(CONFIG.secondsPerHour * CONFIG.hoursPerNight).toBe(120);
  });
});
