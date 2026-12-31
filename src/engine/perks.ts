import { CONFIG, type BaseConfig, type PerkId } from './config';
import { createRng, deriveSeed, shuffled } from './rng';
import type { Setting } from './setting';

/** A perk as it is offered and owned. */
export interface Perk {
  readonly id: PerkId;
  /** For perks that work on certain stations: which ones. */
  readonly stations: readonly string[];
}

export const PERK_IDS = Object.keys(CONFIG.perks) as readonly PerkId[];

const OFFER_SALT = 0x51ed;

export const countOf = (perks: readonly Perk[], id: PerkId): number => perks.filter((p) => p.id === id).length;

/**
 * What can be picked on the morning before `night`. The order comes from the seed and the
 * night alone, so two players on one seed see the same offers, except for perks one of
 * them has already used up.
 */
export function offerPerks(
  setting: Setting,
  seed: number,
  night: number,
  owned: readonly Perk[],
  config: BaseConfig = CONFIG,
): Perk[] {
  const rng = createRng(deriveSeed(seed, OFFER_SALT, night));
  const order = shuffled(rng, PERK_IDS);
  const stations = shuffled(rng, setting.room.stations.map((s) => s.id));
  const covered = new Set(owned.flatMap((p) => p.stations));
  return order
    .filter((id) => countOf(owned, id) < config.perks[id].max)
    .slice(0, config.perkChoices)
    .map((id) => ({
      id,
      stations: stations.filter((s) => !covered.has(s)).slice(0, config.perks[id].clueStations ?? 0),
    }));
}
