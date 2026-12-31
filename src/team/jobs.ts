import { createRng } from '../engine';
import { deriveSeed } from '../engine/rng';
import { TEAM } from './config';
import { needOf } from './goods';
import type { Supply } from './things';

const SALT = 0x10b5;
const at = <T>(list: readonly T[], place: number): T => list[Math.min(list.length, Math.max(1, place)) - 1]!;

/**
 * What pulls people off their posts: some
 * alarms cannot be fixed with empty hands. The thing an alarm needs, or null. Drawn from the round's own dice
 * and the moment it rings, so that floors with the same alarms have the same to fetch.
 */
export function needAt({ seed, night, people, share, station, moment }: {
  readonly seed: number; readonly night: number; readonly people: number;
  /** 0..1 of the night that is over. */
  readonly share: number;
  readonly station: string;
  /** Seconds into the night. */
  readonly moment: number;
}): Supply | null {
  const { fetch } = TEAM.jobs;
  const rng = createRng(deriveSeed(seed, SALT, night, Math.round(moment * 10), ...[...station].map((c) => c.charCodeAt(0))));
  const [from, to] = at(fetch.share, night);
  return rng() < (from + (to - from) * share) * at(fetch.byCrew, people) ? needOf(station) : null;
}
