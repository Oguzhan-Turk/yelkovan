import { CONFIG, type BaseConfig } from './config';
import type { NightPlan } from './night';
import { createRng, deriveSeed, pick } from './rng';
import { summarizeNight } from './run';
import { currentOffer, finishNight, newSeries, planSeriesNight, startNight, type Series } from './series';
import { distance, stationOf, temperOf, type Setting } from './setting';
import { ACTIONS, type Action, type Incident } from './types';
import { World } from './world';

/**
 * Who answers on a station's words alone, before there is a fact to see: nobody; whoever knows
 * the tempers, when a station says something else than it always does; or everybody every time.
 */
export type Trust = 'never' | 'known' | 'always';

/** A simulated player, used to tune the balance and to exercise full nights in tests. */
export interface BotSkill {
  /** Seconds from standing at the station to pressing a button, for an alarm of the usual length; Infinity never does. */
  readonly readSeconds: number;
  /** Share of answers that are wrong. */
  readonly errorRate: number;
  /** Share of the bluffs it falls for with all the time in the world; twice that at the last moment. */
  readonly gullible: number;
  readonly trust: Trust;
  /** Goes to rest when energy is below this. */
  readonly restBelow: number;
}

export const REFERENCE_BOT: BotSkill = { readSeconds: 1.2, errorRate: 0.08, gullible: 0.08, trust: 'known', restBelow: 0.3 };
export const SLOW_BOT: BotSkill = { ...REFERENCE_BOT, readSeconds: 2, gullible: 0.14, trust: 'never' };
export const IDLE_BOT: BotSkill = { ...REFERENCE_BOT, readSeconds: Infinity };
/** Never waits to see what is really the matter. */
export const TRUSTING_BOT: BotSkill = { ...REFERENCE_BOT, readSeconds: 0.6, trust: 'always' };

/**
 * Letters of an alarm as it used to be, a sentence and every other time a second one. What the
 * station says and what there is to see come to as much together.
 */
const USUAL_LETTERS = 66;
/** The part of `readSeconds` that is not reading: finding the text, and the key. */
const DECIDING = 0.4;

const readingOf = (readSeconds: number, text: string): number => (readSeconds * (1 - DECIDING) * text.length) / USUAL_LETTERS;

/**
 * Seconds in front of an alarm until the answer, for somebody who needs `readSeconds` for the
 * usual one. The fact cannot be read before it is there; until then there are the words to read.
 */
export function readingTime(readSeconds: number, say: string | null, fact: string, lookSeconds: number): number {
  const half = (readSeconds * DECIDING) / 2;
  const heard = say === null ? half : Math.max(lookSeconds, half + readingOf(readSeconds, say));
  return heard + readingOf(readSeconds, fact) + half;
}

/** The same for an answer to the words alone. */
export const hearingTime = (readSeconds: number, say: string): number => readSeconds * DECIDING + readingOf(readSeconds, say);

/** Whether somebody answers what a station says without waiting for more. */
export function trusts(trust: Trust, sounds: Action | null, temper: Action | null): boolean {
  if (sounds === null || trust === 'never') return false;
  return trust === 'always' || (temper !== null && sounds !== temper);
}

/** How likely somebody is to press what the station's words suggest. `hurry`: the share of its time that is gone. */
export const believes = (gullible: number, hurry: number): number => Math.min(1, gullible * (1 + hurry));

/** How often the bot looks at the world, in seconds. */
const REACTION = 0.05;

/** Plays a whole night: always walks to the most urgent incident and sees it through. `luck` varies its mistakes; `prepare` gets the world before it starts. */
export function playNight(setting: Setting, plan: NightPlan, skill: BotSkill, dt = REACTION, luck = 0, prepare: (world: World) => void = () => {}): World {
  const world = new World(setting, plan);
  prepare(world);
  const { game } = world;
  const rng = createRng(deriveSeed(plan.seed, 0x5bd1, plan.night, luck));
  const tempers = new Map(setting.room.stations.map(({ id }) => [id, temperOf(setting.voices[id]!)]));
  let job: Incident | null = null;
  let reading = 0;
  let restingNow = false;

  /** In the dark nobody sees how much time is left, only where a light blinks: take the closest. */
  const priority = (i: Incident): number =>
    plan.config.dark ? distance(world.position, stationOf(setting, i.station).front) : i.remaining;

  while (game.status === 'playing') {
    let rested = false;
    for (let left = REACTION; left > 1e-9; left -= dt) {
      for (const e of world.advance(Math.min(dt, left))) if (e.type === 'rest') rested = true;
    }
    if (rested) restingNow = false;
    if (restingNow || skill.readSeconds === Infinity) continue;
    if (job && !game.incidents.includes(job)) job = null;

    if (!job) {
      if (world.energy < skill.restBelow && world.canRest) {
        restingNow = true;
        world.walkToRest();
        continue;
      }
      job = game.incidents.reduce<Incident | null>(
        (best, i) => (best === null || priority(i) < priority(best) ? i : best),
        null,
      );
      reading = 0;
      if (job) world.walkToStation(job.station);
    }
    if (job && world.selected === job) {
      reading += REACTION;
      const { answer, speech } = job;
      // Where the cat sits, nobody takes the station's word for it
      const marked = world.catMark === job.station;
      const early = !marked && speech !== null && trusts(skill.trust, speech.sounds, tempers.get(job.station)!);
      const takes = early
        ? hearingTime(skill.readSeconds, speech.say)
        : readingTime(skill.readSeconds, speech?.say ?? null, job.alarm.text, world.lookTime(job.station));
      if (reading >= takes && (early || world.lookProgress(job) === 1)) {
        if (early && speech.bluff) {
          world.act(speech.sounds!);
          continue;
        }
        if (speech?.bluff && rng() < believes(skill.gullible, 1 - job.remaining / job.duration) && !marked) {
          world.act(speech.sounds!);
          continue;
        }
        const wrong = ACTIONS.filter((a) => a !== answer && game.isUnlocked(a));
        world.act(rng() < skill.errorRate ? pick(rng, wrong) : answer);
      }
    }
  }
  return world;
}

/** Plays a series to its end, picking perks at random. */
export function playSeries(
  setting: Setting,
  seed: number,
  skill: BotSkill,
  { config = CONFIG, maxNights = 60 }: { config?: BaseConfig; maxNights?: number } = {},
): Series {
  const rng = createRng(deriveSeed(seed, 0x91e1));
  let series = newSeries(seed, config);
  while (series.phase !== 'over' && series.nights.length < maxNights) {
    const offer = currentOffer(setting, series, config);
    series = startNight(series, offer.length > 0 ? pick(rng, offer) : null, config);
    series = finishNight(series, summarizeNight(playNight(setting, planSeriesNight(setting, series, config), skill)), config);
  }
  return series;
}
