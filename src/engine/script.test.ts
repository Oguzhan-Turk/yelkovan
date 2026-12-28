import { describe, expect, it } from 'vitest';
import { playBot, REFERENCE_BOT } from './bot';
import { CHAINS, CONFIG, STATIONS, TEAMS, World, type GameConfig, type Incident } from './index';
import { createScript } from './script';

const SEEDS = Array.from({ length: 200 }, (_, i) => i * 7919);
/** Nobody gets fired, so every style of play sees the whole night. */
const endless: GameConfig = { ...CONFIG, uptime: { ...CONFIG.uptime, sla: -1e9 } };

type Style = (world: World) => void;
const idle: Style = () => {};
const perfect: Style = ({ game }) => { for (const i of [...game.incidents]) game.act(i.id, i.answer); };
const clumsy: Style = ({ game }) => {
  for (const i of [...game.incidents]) if (i.id % 3 === 0) game.act(i.id, i.answer === 'scale' ? 'ignore' : 'scale');
};

function playNight(seed: number, style: Style) {
  const world = new World(seed, 'backend', endless);
  const seen: { at: number; incident: Incident }[] = [];
  while (world.game.status === 'playing') {
    for (const e of world.advance(1 / 30)) if (e.type === 'spawn') seen.push({ at: world.game.elapsed, incident: e.incident });
    style(world);
  }
  return { script: world.game.script, seen };
}

describe('night script', () => {
  it('is the same for an idle, a clumsy and a perfect player, before and after playing', () => {
    for (const seed of SEEDS.slice(0, 10)) {
      const fresh = createScript(seed, STATIONS, endless);
      for (const style of [idle, clumsy, perfect]) expect(playNight(seed, style).script).toEqual(fresh);
    }
  });

  it('is what players actually get: every regular incident is a script entry, on time and in order', () => {
    for (const seed of SEEDS.slice(0, 10)) {
      for (const style of [idle, clumsy, perfect]) {
        const { script, seen } = playNight(seed, style);
        let cursor = -1;
        for (const { at, incident } of seen.filter((s) => !s.incident.chain)) {
          const index = script.entries.findIndex(
            (e, i) => i > cursor && e.alarm === incident.alarm && Math.abs(e.at - at) < 0.05,
          );
          expect(index).toBeGreaterThan(cursor);
          expect(script.entries[index]).toMatchObject({ team: incident.team, answer: incident.answer, detail: incident.detail });
          cursor = index;
        }
      }
    }
  });

  it('gives a perfect player every single entry, at the station it names', () => {
    const { script, seen } = playNight(5, perfect);
    const regular = seen.filter((s) => !s.incident.chain).map((s) => [s.incident.alarm, s.incident.station]);
    expect(regular).toEqual(script.entries.map((e) => [e.alarm, e.station]));
  });

  it('differs between seeds', () => {
    const texts = (seed: number) => createScript(seed, STATIONS, CONFIG).entries.map((e) => e.alarm.text);
    expect(texts(1)).not.toEqual(texts(2));
  });
});

describe('chain failure', () => {
  it('has well-formed stories: one part per team, in team order', () => {
    expect(CHAINS.length).toBeGreaterThanOrEqual(6);
    for (const { parts, title } of CHAINS) {
      expect(parts.map((p) => p.team)).toEqual(TEAMS);
      expect(title.length).toBeLessThanOrEqual(26);
      for (const { alarm } of parts) expect(alarm.text.length, alarm.text).toBeLessThanOrEqual(66);
    }
  });

  it('is planned between 03:00 and 06:00, spread over the window', () => {
    const hours = SEEDS.map((s) => createScript(s, STATIONS, CONFIG).chain.at / CONFIG.secondsPerHour);
    expect(Math.min(...hours)).toBeGreaterThanOrEqual(3);
    expect(Math.max(...hours)).toBeLessThan(6);
    for (const h of [3, 4, 5]) expect(hours.some((x) => x >= h && x < h + 1)).toBe(true);
  });

  it('opens exactly once per night, one incident per team at the same moment, whatever the play', () => {
    for (const seed of SEEDS.slice(0, 30)) {
      for (const style of [idle, clumsy, perfect]) {
        const { script, seen } = playNight(seed, style);
        const chain = seen.filter((s) => s.incident.chain);
        expect(chain.map((s) => s.incident.team)).toEqual(TEAMS);
        expect(chain.map((s) => s.incident.alarm)).toEqual(script.chain.story.parts.map((p) => p.alarm));
        expect(new Set(chain.map((s) => s.at)).size).toBe(1);
        // At worst it waits for one incident to run out.
        expect(chain[0]!.at - script.chain.at).toBeLessThan(CONFIG.hours[3]!.incidentDuration + 0.1);
        expect(chain[0]!.at).toBeGreaterThanOrEqual(script.chain.at - 0.01);
      }
    }
  });

  const openChain = () => {
    const { game } = new World(3, 'backend', endless);
    while (!game.incidents.some((i) => i.chain)) {
      game.tick(0.1);
      for (const i of [...game.incidents]) if (!i.chain) game.act(i.id, i.answer);
    }
    return { game, chain: [...game.incidents] };
  };

  it('pays 1000 once all three are solved', () => {
    const { game, chain } = openChain();
    const before = game.score;
    const events = chain.flatMap((i) => game.act(i.id, i.answer));
    const paid = events.reduce((sum, e) => sum + (e.type === 'resolve' ? e.points : 0), 0);
    expect(events.at(-1)).toMatchObject({ type: 'chain', phase: 'solved', points: 1000 });
    expect(game.score - before).toBe(paid + 1000);
    expect(game.chainOutcome).toBe('solved');
  });

  it('fails on the first mistake, at the normal price and only once', () => {
    const { game, chain } = openChain();
    const { uptime } = game;
    const wrong = chain[0]!.answer === 'restart' ? 'scale' : 'restart';
    const events = [...game.act(chain[0]!.id, wrong), ...chain.slice(1).flatMap((i) => game.act(i.id, i.answer))];
    expect(events.filter((e) => e.type === 'chain')).toEqual([
      expect.objectContaining({ phase: 'failed', points: 0 }),
    ]);
    expect(uptime - game.uptime).toBe(chain[0]!.answer === 'ignore' ? 50 : 80);
    expect(game.chainOutcome).toBe('failed');
  });
});

describe('hourly scores', () => {
  it('are cumulative, eight long, and end on the final score', () => {
    for (const seed of [1, 2, 3]) {
      const { game } = playBot(seed, REFERENCE_BOT);
      const hourly = game.hourlyScores;
      expect(hourly).toHaveLength(8);
      expect(hourly.at(-1)).toBe(game.score);
      for (let i = 1; i < 8; i++) expect(hourly[i]).toBeGreaterThanOrEqual(hourly[i - 1]!);
    }
  });
});
