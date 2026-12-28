import { CONFIG, type GameConfig } from './config';
import { createRng, pick } from './rng';
import { ACTIONS, type Incident, type Team } from './types';
import { World } from './world';

/** A simulated player, used to tune the balance and to exercise full shifts in tests. */
export interface BotSkill {
  /** Seconds from standing at the station to pressing a button. */
  readonly readSeconds: number;
  /** Share of answers that are wrong. */
  readonly errorRate: number;
  /** Goes for coffee when energy is below this. */
  readonly coffeeBelow: number;
}

export const REFERENCE_BOT: BotSkill = { readSeconds: 1.2, errorRate: 0.08, coffeeBelow: 0.3 };
export const SLOW_BOT: BotSkill = { ...REFERENCE_BOT, readSeconds: 2 };

/** How often the bot looks at the world, in seconds. */
const REACTION = 0.05;

/** Plays a whole shift: always walks to the most urgent incident and sees it through. */
export function playBot(
  seed: number,
  skill: BotSkill,
  { role = 'backend', config = CONFIG, dt = REACTION }: { role?: Team; config?: GameConfig; dt?: number } = {},
): World {
  const world = new World(seed, role, config);
  const rng = createRng(seed ^ 0x5bd1e995);
  let job: Incident | null = null;
  let reading = 0;
  let fetchingCoffee = false;

  while (world.game.status === 'playing') {
    let coffeeDone = false;
    for (let left = REACTION; left > 1e-9; left -= dt) {
      for (const e of world.advance(Math.min(dt, left))) if (e.type === 'coffee') coffeeDone = true;
    }
    if (coffeeDone) fetchingCoffee = false;
    if (fetchingCoffee) continue;
    if (job && !world.game.incidents.includes(job)) job = null;

    if (!job) {
      if (world.energy < skill.coffeeBelow) {
        fetchingCoffee = true;
        world.walkToCoffee();
        continue;
      }
      job = world.game.incidents.reduce<Incident | null>(
        (most, i) => (most === null || i.remaining < most.remaining ? i : most),
        null,
      );
      reading = 0;
      if (job) world.walkToStation(job.station);
    }
    if (job && world.selected === job) {
      reading += REACTION;
      if (reading >= skill.readSeconds) {
        const { answer } = job;
        world.act(rng() < skill.errorRate ? pick(rng, ACTIONS.filter((a) => a !== answer)) : answer);
      }
    }
  }
  return world;
}
