import { CONFIG, PERK_IDS, byAction, countOf, highestMeter, type NightRecord, type Perk, type Series, type Tally } from '../engine';
import { settingById, type SettingId } from '../settings';

export const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
export const toCount = (value: unknown): number => (Number.isSafeInteger(value) && Number(value) > 0 ? Number(value) : 0);
export const toList = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

const MAX_NIGHTS = 400;

function toPerks(value: unknown, stations: readonly string[], limit: number): Perk[] | null {
  const perks: Perk[] = [];
  // One is picked per morning. Checked before looking at them: a damaged list can be endless.
  if (toList(value).length > limit) return null;
  for (const item of toList(value)) {
    const id = isObject(item) ? PERK_IDS.find((p) => p === item.id) : undefined;
    if (!id || countOf(perks, id) >= CONFIG.perks[id].max) return null;
    perks.push({ id, stations: stations.filter((s) => toList((item as Record<string, unknown>).stations).includes(s)) });
  }
  return perks;
}

function toNights(value: unknown): NightRecord[] | null {
  const nights = toList(value);
  if (!nights.every(isObject)) return null;
  return nights.map((n) => ({
    score: toCount(n.score), meter: toCount(n.meter), solved: toCount(n.solved), missed: toCount(n.missed),
    clockMinutes: toCount(n.clockMinutes), abandoned: n.abandoned === true,
  }));
}

function toTally(value: unknown, stations: readonly string[]): Tally {
  const data = isObject(value) ? value : {};
  const counts = (list: unknown) => byAction((action) => (isObject(list) ? toCount(list[action]) : 0));
  const at = (list: unknown) =>
    Object.fromEntries(stations.map((s) => [s, isObject(list) ? toCount(list[s]) : 0] as const).filter(([, n]) => n > 0));
  return {
    solved: counts(data.solved),
    missed: counts(data.missed),
    misused: counts(data.misused),
    unanswered: toCount(data.unanswered),
    lastMoment: toCount(data.lastMoment),
    quick: toCount(data.quick),
    // Not there in a series that was begun before it was counted
    blind: toCount(data.blind),
    missedAt: at(data.missedAt),
    // Not there in a series that was begun before stations bluffed
    fooledAt: at(data.fooledAt),
  };
}

/**
 * Reads a stored series. What the next night depends on has to be sound, or the whole
 * series is dropped; statistics are repaired. A series that is over is never stored.
 */
export function parseSeries(data: unknown, setting: SettingId): Series | null {
  if (!isObject(data)) return null;
  const { seed, phase, night, meter } = data;
  const stations = settingById(setting).room.stations.map((s) => s.id);
  const { floor } = CONFIG.meter;
  if (!Number.isInteger(seed) || Number(seed) < 0 || Number(seed) > 0xffffffff) return null;
  if (phase !== 'morning' && phase !== 'night') return null;
  if (!Number.isInteger(night) || Number(night) < 1 || Number(night) > MAX_NIGHTS) return null;
  // In the middle of a night the meter may just have gone below the floor.
  if (!Number.isInteger(meter) || Number(meter) < (phase === 'night' ? 0 : floor) || Number(meter) > highestMeter()) return null;
  if (toList(data.nights).length !== Number(night) - 1) return null;
  const perks = toPerks(data.perks, stations, Number(night) - 1);
  const nights = toNights(data.nights);
  if (!perks || !nights) return null;
  return {
    seed: Number(seed), phase, night: Number(night), meter: Number(meter), perks, nights,
    score: toCount(data.score),
    tally: toTally(data.tally, stations),
    rests: toCount(data.rests),
    bestStreak: toCount(data.bestStreak),
    chainsSolved: toCount(data.chainsSolved),
    chainsFailed: toCount(data.chainsFailed),
  };
}
