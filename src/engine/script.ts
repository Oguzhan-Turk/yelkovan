import { ALARMS, MISLEADING_DETAILS } from './alarms';
import { CHAINS, type ChainStory } from './chains';
import type { GameConfig } from './config';
import type { Station } from './office';
import { createBag, createRng, pick } from './rng';
import { ACTIONS, TEAMS, type Action, type Alarm, type Team } from './types';

export interface ScriptEntry {
  /** Seconds into the shift. */
  readonly at: number;
  readonly team: Team;
  /** Station it wants; the team's other one is the fallback. */
  readonly station: string;
  readonly answer: Action;
  readonly alarm: Alarm;
  readonly detail: string | null;
}

export interface NightScript {
  readonly entries: readonly ScriptEntry[];
  readonly chain: { readonly at: number; readonly story: ChainStory };
}

/** Keeps the chain's dice apart from the rest of the night. */
const CHAIN_SALT = 0x2f6b1c9d;

/**
 * Writes the whole night before it starts. Two players with the same seed get the same
 * incidents at the same moments, however they play: nothing in here looks at the game.
 */
export function createScript(
  seed: number,
  stations: readonly Pick<Station, 'id' | 'team'>[],
  config: GameConfig,
): NightScript {
  const rng = createRng(seed);
  const bags = (team: Team) => ({
    restart: createBag(rng, ALARMS[team].restart),
    rollback: createBag(rng, ALARMS[team].rollback),
    scale: createBag(rng, ALARMS[team].scale),
    ignore: createBag(rng, ALARMS[team].ignore),
  });
  const draw = { backend: bags('backend'), frontend: bags('frontend'), mobile: bags('mobile') };
  const { secondsPerHour, hours, misleading } = config;
  const end = hours.length * secondsPerHour;

  const chainRng = createRng(seed ^ CHAIN_SALT);
  const { fromHour, toHour, quietBefore, quietAfter } = config.chain;
  const chainAt = (fromHour + chainRng() * (toHour - fromHour)) * secondsPerHour;
  const chain = { at: chainAt, story: pick(chainRng, CHAINS) };

  const entries: ScriptEntry[] = [];
  const unlocked: Action[] = [];
  let opened = 0;
  for (let at = config.firstSpawnDelay; at < end - 1e-6; ) {
    const hour = Math.floor(at / secondsPerHour + 1e-9);
    for (; opened <= hour; opened++) unlocked.push(...hours[opened]!.unlocks);

    const team = pick(rng, TEAMS);
    const station = pick(rng, stations.filter((s) => s.team === team)).id;
    const answer = pick(rng, ACTIONS.filter((a) => unlocked.includes(a)));
    const alarm = draw[team][answer]();
    let detail: string | null = null;
    if (hour >= misleading.fromHour && rng() < misleading.chance) {
      const hint = pick(rng, ACTIONS.filter((a) => a !== answer));
      detail = pick(rng, MISLEADING_DETAILS[hint]);
    }
    // The chain replaces the regular incidents around it.
    if (at < chainAt - quietBefore || at > chainAt + quietAfter) {
      entries.push({ at, team, station, answer, alarm, detail });
    }
    at += hours[hour]!.spawnInterval;
  }
  return { entries, chain };
}
