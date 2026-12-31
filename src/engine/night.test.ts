import { describe, expect, it } from 'vitest';
import { LIGHTHOUSE } from '../settings/lighthouse';
import { OFFICE } from '../settings/office';
import { createBag, createRng } from './rng';
import { createScript } from './script';
import {
  ACTIONS, CONFIG, Game, PERK_IDS, World, aloneConfig, countOf, nightConfig, offerPerks, planNight, seriesConfig, surpriseFor,
  type Action, type Alarm, type ConditionKind, type Perk, type PerkId, type NightFactors,
} from './index';
import { endless, plan } from './testing';

const SEEDS = Array.from({ length: 200 }, (_, i) => i * 7919);
const KINDS = OFFICE.surprises.map((s) => s.kind);
const perk = (id: PerkId, ...stations: string[]): Perk => ({ id, stations });
const config = (factors: Partial<NightFactors> = {}) => nightConfig(CONFIG, { tier: 8, ...factors });

describe('night script', () => {
  const script = (seed: number, night: number, over = {}) => planNight(OFFICE, { seed, night, tier: night, ...over }).script;

  it('is the same for the same seed and night, and different otherwise', () => {
    expect(script(5, 4)).toEqual(script(5, 4));
    expect(script(5, 4)).not.toEqual(script(6, 4));
    expect(script(5, 4)).not.toEqual(script(5, 5));
  });

  it('does not change with any perk', () => {
    for (const id of PERK_IDS) {
      expect(script(5, 9, { perks: [perk(id, 'odeme', 'arama'), perk(id)] }), id).toEqual(script(5, 9));
    }
  });

  it('is what idle, clumsy and perfect players all get', () => {
    const styles: ((w: World) => void)[] = [
      () => {},
      ({ game }) => { for (const i of [...game.incidents]) game.act(i.id, i.answer); },
      ({ game }) => { for (const i of [...game.incidents]) if (i.id % 3 === 0) game.act(i.id, i.answer === 'scale' ? 'ignore' : 'scale'); },
    ];
    for (const seed of SEEDS.slice(0, 8)) {
      for (const style of styles) {
        const p = plan({ seed });
        const world = new World(OFFICE, { ...p, config: { ...p.config, ...endless(p.config) } });
        let cursor = -1;
        let chains = 0;
        let waited = 0;
        while (world.game.status === 'playing') {
          for (const e of world.advance(1 / 30)) {
            if (e.type === 'chain' && e.phase === 'open') {
              chains += 1;
              // At worst it waits for one incident to run out.
              expect(world.game.elapsed - p.script.chain!.at).toBeLessThan(p.config.hours[0]!.incidentDuration + 0.1);
            }
            if (e.type !== 'spawn' || e.incident.chain) continue;
            // While the chain waits for a station, nothing else may take one.
            if (chains === 0 && world.game.elapsed > p.script.chain!.at + 0.05) waited += 1;
            const index = p.script.entries.findIndex((s, i) => i > cursor && s.alarm === e.incident.alarm && Math.abs(s.at - world.game.elapsed) < 0.05);
            expect(index).toBeGreaterThan(cursor);
            cursor = index;
          }
          style(world);
        }
        expect(chains).toBe(1);
        expect(waited).toBe(0);
      }
    }
  });

  it('spreads incidents evenly over the stations and never hits one twice in a row', () => {
    const counts = new Map<string, number>();
    for (const seed of SEEDS.slice(0, 40)) {
      const { entries } = script(seed, 1);
      entries.forEach((e, i) => {
        counts.set(e.station, (counts.get(e.station) ?? 0) + 1);
        if (i > 0) expect(e.station).not.toBe(entries[i - 1]!.station);
      });
    }
    const total = [...counts.values()].reduce((a, b) => a + b, 0);
    expect(counts.size).toBe(6);
    for (const n of counts.values()) expect(n / total).toBeCloseTo(1 / 6, 1);
  });

  it('has no station come up with the same line twice in a row, whoever plays', () => {
    const styles: readonly ((game: Game) => void)[] = [
      (game) => { for (const i of [...game.incidents]) game.act(i.id, i.answer); },
      // Late, and not every one
      (game) => { for (const i of [...game.incidents]) if (i.remaining < 2 && i.id % 3 > 0) game.act(i.id, i.answer); },
      () => {},
    ];
    let swapped = 0;
    for (const setting of [OFFICE, LIGHTHOUSE]) for (const seed of SEEDS.slice(0, 40)) for (const night of [1, 3, 9]) {
      const p = planNight(setting, { seed, night, tier: night });
      for (const style of styles) {
        const game = new Game({ ...p, config: { ...p.config, ...endless(p.config) } });
        const last = new Map<string, Alarm>();
        while (game.status === 'playing') {
          for (const e of game.tick(0.25)) {
            if (e.type !== 'spawn' || e.incident.speech === null) continue;
            const { station, alarm, answer, speech } = e.incident;
            expect(alarm, `${setting.id} ${seed}/${night} ${station}`).not.toBe(last.get(station));
            last.set(station, alarm);
            // Another line, but never for another answer or with another intent
            expect(setting.voices[station]!.lines[answer].map((l) => l.alarm)).toContain(alarm);
            expect(speech.bluff).toBe(speech.sounds !== null && speech.sounds !== answer);
            const entry = [...p.script.entries].reverse().find((s) => s.station === station && s.at <= game.elapsed)!;
            if (entry.alarm !== alarm) swapped += 1;
          }
          style(game);
        }
      }
    }
    expect(swapped).toBeGreaterThan(0);
  });

  it('is written without a station repeating itself word for word from one alarm to the next', () => {
    for (const setting of [OFFICE, LIGHTHOUSE]) {
      for (const seed of SEEDS.slice(0, 20)) {
        for (const night of [1, 3, 9]) {
          const last = new Map<string, string>();
          for (const { station, alarm } of planNight(setting, { seed, night, tier: night }).script.entries) {
            expect(alarm.text).not.toBe(last.get(station));
            last.set(station, alarm.text);
          }
        }
      }
    }
  });

  it('opens the actions one after the other in the first two nights', () => {
    const answers = (night: number, from: number, to: number) => new Set(
      SEEDS.slice(0, 30).flatMap((s) => script(s, night).entries.filter((e) => e.at >= from && e.at < to).map((e) => e.answer)));
    expect([...answers(1, 0, 60)].sort()).toEqual(['ignore', 'restart']);
    expect([...answers(1, 60, 120)].sort()).toEqual(['ignore', 'restart', 'scale']);
    expect([...answers(2, 0, 20)].sort()).toEqual([...ACTIONS].sort());
  });

  it('keeps a quiet window around the chain', () => {
    const { quietBefore, quietAfter } = CONFIG.chain;
    for (const seed of SEEDS.slice(0, 60)) {
      const { chain, entries } = script(seed, 9);
      expect(entries.filter((e) => e.at > chain!.at - quietBefore && e.at < chain!.at + quietAfter)).toEqual([]);
      // Without the chain there would have been some, so the window is the reason.
      const { config: c } = planNight(OFFICE, { seed, night: 9, tier: 9 });
      const all = createScript(OFFICE, seed, 9, { ...c, chain: null }).entries;
      expect(all.length).toBeGreaterThan(entries.length);
    }
  });

  it('has one chain from the third night on', () => {
    for (const seed of SEEDS.slice(0, 20)) {
      for (const night of [1, 2]) expect(script(seed, night).chain).toBeNull();
      const { chain } = script(seed, 3);
      expect(chain!.at).toBeGreaterThanOrEqual(CONFIG.chain.fromHour * 20);
      expect(chain!.at).toBeLessThan(CONFIG.chain.toHour * 20);
    }
  });
});

describe.each([['office', OFFICE], ['lighthouse', LIGHTHOUSE]] as const)('what the stations say (%s)', (_, setting) => {
  const entriesOf = (night: number, over: Partial<NightFactors> = {}) =>
    SEEDS.slice(0, 60).flatMap((seed) => planNight(setting, { seed, night, tier: night, ...over }).script.entries);
  /** Whether a station has something to bluff with, for this answer. */
  const canBluff = (station: string, answer: Action) => setting.voices[station]!.lines[answer].some((l) => l.sounds !== null && l.sounds !== answer);

  it('comes from the lines for this station and answer, whole', () => {
    for (const { station, answer, alarm, speech } of entriesOf(8)) {
      const line = setting.voices[station]!.lines[answer].find((l) => l.alarm === alarm)!;
      expect(speech).toMatchObject({ say: line.say, sounds: line.sounds, after: line.after, bluff: line.sounds !== null && line.sounds !== answer });
      expect(setting.voices[station]!.wrong).toContain(speech.wrong);
      expect(setting.voices[station]!.late).toContain(speech.late);
    }
  });

  it('is the truth for two nights, and then as often as the table says', () => {
    for (const night of [1, 2]) expect(entriesOf(night).filter((e) => e.speech.bluff)).toEqual([]);
    for (const [night, share] of [[3, 1 / 3], [4, 1 / 2], [5, 1 / 2], [6, 2 / 3], [12, 2 / 3], [30, 2 / 3]] as const) {
      const able = entriesOf(night).filter((e) => canBluff(e.station, e.answer));
      expect(able.filter((e) => e.speech.bluff).length / able.length, `night ${night}`).toBeCloseTo(share, 1);
    }
  });

  it('can be told how often to bluff, never where there is nothing to bluff with', () => {
    expect(entriesOf(8, { bluff: 0 }).filter((e) => e.speech.bluff)).toEqual([]);
    for (const e of entriesOf(1, { bluff: 1 })) expect(e.speech.bluff).toBe(canBluff(e.station, e.answer));
  });

  it('is no part of a chain, and uses every line there is sooner or later', () => {
    const said = new Set([1, 2, 3, 4, 5, 6, 7, 8].flatMap((night) => entriesOf(night)).map((e) => e.alarm));
    expect(said.size).toBe(Object.values(setting.voices).flatMap((v) => Object.values(v.lines).flat()).length);
    const p = planNight(setting, { seed: 3, night: 5, tier: 5 });
    const game = new Game({ ...p, config: { ...p.config, ...endless(p.config) } });
    const spawned = [];
    while (game.status === 'playing') for (const e of game.tick(0.1)) if (e.type === 'spawn') spawned.push(e.incident);
    expect(spawned.filter((i) => i.chain)).toHaveLength(3);
    for (const i of spawned) expect(i.speech === null).toBe(i.chain);
  });
});

describe('difficulty', () => {
  it('gets harder every night, most of it before night 15, and never stops', () => {
    const at = (tier: number) => config({ tier }).hours[0]!;
    for (let tier = 1; tier < 40; tier++) {
      expect(at(tier + 1).spawnInterval).toBeLessThan(at(tier).spawnInterval);
      expect(at(tier + 1).incidentDuration).toBeLessThan(at(tier).incidentDuration);
    }
    expect(at(14).spawnInterval - at(15).spawnInterval).toBeGreaterThan(at(15).spawnInterval - at(16).spawnInterval);
  });

  it('picks up a little inside the night', () => {
    const intervals = config().hours.map((h) => h.spawnInterval);
    expect([...intervals].sort((a, b) => b - a)).toEqual(intervals);
  });

  it('highlights every clue in night one, two hours in night two, then none', () => {
    expect([1, 2, 3, 9].map((tier) => config({ tier }).highlight.hours)).toEqual([6, 2, 0, 0]);
    expect(config({ tier: 1, highlightHours: 0 }).highlight.hours).toBe(0);
  });
});

describe('perks', () => {
  const base = config();
  it.each<[PerkId, (c: typeof base) => number, number]>([
    ['shoes', (c) => c.walk.speed, 1.12],
    ['thermos', (c) => c.energy.drainSeconds, 1 / 0.6],
    ['quick-brew', (c) => c.energy.restSeconds, 0],
    ['patience', (c) => c.hours[3]!.incidentDuration, 1.1],
    ['long-arm', (c) => c.walk.reach, 1.3],
  ])('%s changes one number, and stacks', (id, read, factor) => {
    expect(read(config({ perks: [perk(id)] })) / read(base)).toBeCloseTo(factor, 2);
    if (CONFIG.perks[id].max > 1) expect(read(config({ perks: [perk(id), perk(id)] })) / read(base)).toBeCloseTo(factor ** 2, 2);
  });

  it('soft landing takes a quarter off unanswered alarms, to whole thousandths, and leaves mistakes at full price', () => {
    const cost = (...perks: Perk[]) => config({ perks }).meter.cost;
    const { wrong, timeout, needless } = CONFIG.meter.cost;
    expect(cost(perk('soft-landing'))).toEqual({ wrong, needless, timeout: Math.round(timeout * 0.75) });
    expect(cost(perk('soft-landing'), perk('soft-landing'))).toEqual({ wrong, needless, timeout: Math.round(timeout * 0.75 ** 2) });
  });

  it('glasses, a cool head and the cat do their thing', () => {
    expect(config({ perks: [perk('glasses', 'arama', 'giris')] }).highlight).toEqual({ hours: 0, stations: ['arama', 'giris'] });
    expect(config({ perks: [perk('cool-head')] }).forgives).toBe(3);
    expect(config({ perks: [perk('cat-pact')] }).guide).toBe(true);
    expect([base.forgives, base.guide]).toEqual([0, false]);
  });

  it('a warm-up lifts the combo of one night only', () => {
    expect(base.startCombo).toBe(1);
    expect(config({ perks: [perk('shoes'), perk('warm-up')] }).startCombo).toBe(5);
    expect(config({ perks: [perk('warm-up'), perk('shoes')] }).startCombo).toBe(1);
  });

  it('are offered by seed and night: three different ones, the same for everybody', () => {
    for (const seed of SEEDS.slice(0, 50)) {
      const offer = offerPerks(OFFICE, seed, 2, []);
      expect(offer).toEqual(offerPerks(OFFICE, seed, 2, []));
      expect(new Set(offer.map((p) => p.id)).size).toBe(3);
      // Another choice before changes nothing unless a limit is reached
      expect(offerPerks(OFFICE, seed, 2, [perk('fuse'), perk('patience')]).map((p) => p.id)).toEqual(offer.map((p) => p.id));
    }
    expect(new Set(SEEDS.flatMap((s) => offerPerks(OFFICE, s, 2, []).map((p) => p.id))).size).toBe(PERK_IDS.length);
  });

  it('are never offered beyond their limit, and there are always three', () => {
    const owned: Perk[] = [];
    for (let night = 2; night < 40; night++) {
      const offer = offerPerks(OFFICE, 11, night, owned);
      expect(new Set(offer.map((p) => p.id)).size).toBe(3);
      for (const p of offer) expect(countOf(owned, p.id)).toBeLessThan(CONFIG.perks[p.id].max);
      // The greediest way to run out: always take what is limited
      owned.push(offer.find((p) => CONFIG.perks[p.id].max < Infinity) ?? offer[0]!);
    }
    const glasses = owned.filter((p) => p.id === 'glasses');
    expect(glasses).toHaveLength(3);
    expect(new Set(glasses.flatMap((p) => p.stations)).size).toBe(6);
  });
});

describe('conditions', () => {
  const share = (kind: ConditionKind, action: string) => {
    const entries = SEEDS.slice(0, 40).flatMap((seed) => planNight(OFFICE, { seed, night: 8, tier: 8, conditions: [kind] }).script.entries);
    return entries.filter((e) => e.answer === action).length / entries.length;
  };

  it('tilt the mix of answers', () => {
    expect(share('mix-scale', 'scale')).toBeGreaterThan(0.5);
    expect(share('mix-ignore', 'ignore')).toBeGreaterThan(0.45);
    expect(share('mix-rollback', 'rollback')).toBeGreaterThan(0.45);
    expect(share('dark', 'scale')).toBeCloseTo(0.25, 1);
  });

  it('change tempo, costs, rest and sight', () => {
    const plain = config();
    const interval = (c: typeof plain) => c.hours[0]!.spawnInterval;
    expect(interval(plain) / interval(config({ conditions: ['mix-scale'] }))).toBeCloseTo(1.1);
    const quiet = config({ conditions: ['sparse-costly'] });
    expect(interval(quiet) / interval(plain)).toBeCloseTo(2);
    expect(quiet.meter.cost).toEqual({ wrong: 100, timeout: 150, needless: 70 });
    expect(config({ conditions: ['rest-broken'] }).energy.brokenUntil).toBe(3);
    expect(config({ conditions: ['dark'] }).dark).toBe(true);
  });

  it('are dearer to whoever keeps watch alone, and dearest in a series', () => {
    const of = (base: typeof CONFIG) => {
      const made = (conditions: ConditionKind[]) => nightConfig(base, { tier: 8, conditions });
      return [made(['rest-broken']).energy.brokenUntil, made(['sparse-costly']).meter.cost.wrong, made([]).meter.heal];
    };
    // The team nights plan from the shared numbers
    expect(of(CONFIG)).toEqual([3, 100, 0]);
    expect(of(aloneConfig())).toEqual([4, 100, 12]);
    expect(of(seriesConfig())).toEqual([4, 225, 8]);
  });

  it('add up when a night has more than one', () => {
    const both = config({ conditions: ['dark', 'mix-scale', 'sparse-costly'] });
    expect(both.dark).toBe(true);
    expect(both.weights.scale).toBe(4);
    expect(both.hours[0]!.spawnInterval).toBeCloseTo(config().hours[0]!.spawnInterval / (1.1 * 0.5));
  });

  it('come from night 4 on, once in every three nights, never the same twice in a row', () => {
    for (const seed of SEEDS) {
      const nights = Array.from({ length: 45 }, (_, i) => surpriseFor(OFFICE, seed, i + 1));
      expect(nights.slice(0, 3)).toEqual([null, null, null]);
      for (let i = 3; i < 45; i += 3) expect(nights.slice(i, i + 3).filter(Boolean)).toHaveLength(1);
      const kinds = nights.filter((k) => k !== null);
      for (let i = 1; i < kinds.length; i++) expect(kinds[i]).not.toBe(kinds[i - 1]);
      expect(new Set(kinds.slice(0, 6)).size).toBe(KINDS.length);
    }
  });
});

describe('bag', () => {
  it('uses every item before repeating and never repeats back to back', () => {
    const draw = createBag(createRng(4), [1, 2, 3, 4]);
    const drawn = Array.from({ length: 400 }, draw);
    for (let i = 0; i < 400; i += 4) expect(new Set(drawn.slice(i, i + 4)).size).toBe(4);
    for (let i = 1; i < 400; i++) expect(drawn[i]).not.toBe(drawn[i - 1]);
  });
});
