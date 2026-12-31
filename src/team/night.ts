import { CONFIG, createRng, planNight, shuffled, surpriseFor, type BaseConfig, type ConditionKind, type NightPlan, type Perk, type Setting } from '../engine';
import { deriveSeed } from '../engine/rng';
import { crewScale, TEAM } from './config';
import { TOOLS, type Tool } from './things';

const EVENT_SALT = 0x3e19;

/** The building goes dark once a game on its own account, so it is no surprise on top of that. */
const withoutDark = (setting: Setting): Setting => ({ ...setting, surprises: setting.surprises.filter((s) => s.kind !== 'dark') });

/** The engine's balance, bent to the number of people who share the floor. */
export function crewConfig(people: number): BaseConfig {
  const { pace, cost, base, speedBonus } = crewScale(people);
  const { difficulty, meter, score, chain } = CONFIG;
  const { first, plateau } = difficulty.spawnInterval;
  const { wrong, needless, timeout } = meter.cost;
  return {
    ...CONFIG,
    difficulty: { ...difficulty, spawnInterval: { first: first / pace, plateau: plateau / pace } },
    meter: { ...meter, cost: { wrong: wrong * cost * TEAM.mistake, needless: needless * cost * TEAM.mistake, timeout: timeout * cost } },
    // The floor's lamps take the place of the engine's combo (floor.ts)
    score: { ...score, base, speedBonus, maxCombo: 1 },
    chain: { ...chain, ...TEAM.chain },
    walk: { ...CONFIG.walk, tiredFactor: TEAM.energy.tiredFactor },
    energy: { ...CONFIG.energy, drainSeconds: TEAM.energy.idleSeconds, restSeconds: TEAM.energy.brewMs / 1000 },
    // Team nights carry one surprise for the whole building; the engine's paired
    // surprises are kept as they are and never reached within a team game's few nights.
    surprises: { ...CONFIG.surprises, ...TEAM.surprises },
  };
}

/** `of`: how many nights the round has. */
export function nightCost(night: number, of: number = TEAM.nights.usual): number {
  const byNight = TEAM.cost[Math.min(TEAM.nights.max, Math.max(TEAM.nights.min, of))]!;
  return byNight[night - 1] ?? byNight.at(-1)!;
}

/**
 * How dear mistakes are in the coming night, from what the floors lost in the nights before:
 * one list per night, one number per floor that played it, and the `mercy` it was played at.
 * `floors` in the building make a difference too, see `floorsCost`. `of`: nights in the round.
 */
export function mercyAfter(nights: readonly { readonly night: number; readonly losses: readonly number[]; readonly mercy: number }[], floors: number, of: number = TEAM.nights.usual): number {
  const { usualLoss, strength, min, max } = TEAM.mercy;
  const ratios = nights.filter((n) => n.losses.length > 0).map(({ night, losses, mercy }) => {
    const mean = losses.reduce((a, b) => a + b, 0) / losses.length;
    // As it would have been at cost 1. A flawless night still counts as something.
    return Math.log(usualLoss / Math.max(1, mean / (nightCost(night, of) * mercy)));
  });
  const mean = ratios.length === 0 ? 0 : ratios.reduce((a, b) => a + b, 0) / ratios.length;
  const next = Math.max(0, ...nights.map((n) => n.night)) + 1;
  return Math.min(max, TEAM.dearest / nightCost(next, of), Math.max(min, Math.exp(mean * strength) * TEAM.floorsCost[floors - 1]!));
}

/** Tonight's surprise, the same for the whole building. `twist`: the one this week brings to every night. */
export function teamSurprise(setting: Setting, seed: number, night: number, twist: ConditionKind | null = null): ConditionKind | null {
  return twist ?? surpriseFor(withoutDark(setting), seed, night, crewConfig(1));
}

/**
 * Plans the night of one floor. Every floor gets the same dice: the same alarms in the same
 * order, the chain at the same moment. Only how close together they come depends on how many
 * people are there to answer them.
 */
export function planTeamNight(
  setting: Setting,
  { seed, night, of, people, meter, perks, mercy = 1, twist = null }: {
    seed: number; night: number;
    /** Nights in the round; the usual number when left out. */
    of?: number;
    people: number; meter: number; perks: readonly Perk[];
    /** From `mercyAfter`; the same on every floor. */
    mercy?: number;
    twist?: ConditionKind | null;
  },
): NightPlan {
  const surprise = teamSurprise(setting, seed, night, twist);
  const plan = planNight(
    setting,
    {
      seed, night, meter, perks,
      tier: TEAM.tiers[night - 1] ?? TEAM.tiers.at(-1)!,
      conditions: surprise ? [surprise] : [],
      bluff: TEAM.bluff[night - 1] ?? TEAM.bluff.at(-1)!,
      patience: TEAM.patience[night - 1] ?? TEAM.patience.at(-1)!,
      cost: nightCost(night, of) * mercy,
      highlightHours: TEAM.highlightHours[night - 1] ?? 0,
    },
    crewConfig(people),
  );
  const { chain } = plan.script;
  if (!chain || people >= chain.story.parts.length) return plan;
  // Nobody can stand at two stations at once: a small crew gets a shorter chain.
  const story = { ...chain.story, parts: chain.story.parts.slice(0, Math.max(1, people)) };
  return { ...plan, script: { ...plan.script, chain: { ...chain, story } } };
}

/** The night in which the fuse blows: the second or third, rather one without a surprise. */
export function blackoutNight(setting: Setting, seed: number, nights: number): number {
  if (nights < 3) return 2;
  const calm = [2, 3].filter((night) => teamSurprise(setting, seed, night) === null);
  return calm.length === 1 ? calm[0]! : 2 + (deriveSeed(seed, EVENT_SALT) % 2);
}

/** Milliseconds into that night. Keeps the blackout and the chain apart: each needs everybody. */
export function blackoutMoment(seed: number, plan: NightPlan): number {
  const { limitMs, earliestMs, marginMs } = TEAM.blackout;
  const nightMs = plan.config.hours.length * plan.config.secondsPerHour * 1000;
  const last = nightMs - limitMs - marginMs;
  const chainAt = plan.script.chain ? plan.script.chain.at * 1000 : Infinity;
  const before = Math.min(last, chainAt - limitMs);
  // An early chain leaves no room before it; by the latest moment it is long over.
  if (before < earliestMs) return Math.floor(last / TEAM.stepMs) * TEAM.stepMs;
  const share = (deriveSeed(seed, EVENT_SALT, 1) % 1000) / 1000;
  return Math.floor((earliestMs + share * (before - earliestMs)) / TEAM.stepMs) * TEAM.stepMs;
}

/** Three tools for the morning, none that the floor has. */
export function offerTools(seed: number, night: number, owned: readonly Tool[]): Tool[] {
  return shuffled(createRng(deriveSeed(seed, EVENT_SALT, 3, night)), TOOLS).filter((t) => !owned.includes(t)).slice(0, TEAM.tools.offered);
}

/** The option with the most votes; among equals, and when nobody voted, the seed decides. */
export function tallyVotes(counts: readonly number[], seed: number, night: number, floor: number): number {
  const most = Math.max(...counts);
  const best = counts.flatMap((n, i) => (n === most ? [i] : []));
  return best[deriveSeed(seed, EVENT_SALT, 2, night, floor) % best.length]!;
}
