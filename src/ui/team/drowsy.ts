import { TEAM } from '../../team/config';
import { clamp01, noise } from '../scene/paint';

/** Nobody has done anything for a long time, and the building falls asleep over the last of it: 0 awake .. 1 out. */
export const sleepiness = (asleepAt: number | null, now: number): number => (asleepAt === null ? 0 : clamp01(1 - (asleepAt - now) / TEAM.drowsyMs));

/** Windows go out one by one, all over the house, always in the same order. The last one is ours to wake up by. */
export function staysLit(floor: number, pane: number, panes: number, floors: number, sleepy: number): boolean {
  if (sleepy <= 0) return true;
  const key = (f: number, i: number): number => noise(f * panes + i, 77);
  const own = key(floor, pane);
  let before = 0;
  for (let f = 0; f < floors; f++) for (let i = 0; i < panes; i++) if (key(f, i) < own || (key(f, i) === own && f * panes + i < floor * panes + pane)) before++;
  return before >= sleepy * floors * panes;
}
