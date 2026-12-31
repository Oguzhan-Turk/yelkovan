import { OFFICE } from '../settings/office';
import { CONFIG, planNight, type BaseConfig, type NightConfig, type NightOptions, type NightPlan } from './index';

/** Test helper: a plan for an office night, with any number of its config replaced. */
export function plan(options: Partial<NightOptions> = {}, change: Partial<NightConfig> = {}, base: BaseConfig = CONFIG): NightPlan {
  const made = planNight(OFFICE, { seed: 1, night: 1, tier: 7, ...options }, base);
  return { ...made, config: { ...made.config, ...change } };
}

/** Nobody falls, so every style of play sees the whole night. */
export const endless = (config: NightConfig): Pick<NightConfig, 'meter'> => ({ meter: { ...config.meter, floor: -1e9 } });
