import type { NightConfig } from './night';
import { createBag, createRng, deriveSeed, pick, shuffled, type Rng } from './rng';
import type { ChainStory, Setting, Voice, VoicedLine } from './setting';
import { ACTIONS, byAction, type Action, type Alarm, type ScriptedCall, type Speech } from './types';

/** One of a station's lines, as an alarm carries it. */
export interface Told {
  readonly alarm: Alarm;
  readonly speech: Speech;
}

export interface ScriptEntry extends Told {
  /** Seconds into the night. */
  readonly at: number;
  readonly station: string;
  readonly answer: Action;
  /**
   * What the station says instead if this very line was its last one: which alarms come up, and
   * so what was said before, depends on how the night is played. null: there is no other line.
   */
  readonly spare: Told | null;
}

export interface NightScript {
  /** Regular incidents, in order. One whose station is still busy is skipped. */
  readonly entries: readonly ScriptEntry[];
  readonly chain: { readonly at: number; readonly story: ChainStory } | null;
  /** Scripted calls, in order. Nothing else is at their station when they come. */
  readonly calls: readonly { readonly at: number; readonly call: ScriptedCall }[];
}

const CHAIN_SALT = 0x2f6b;
const DECK_SALT = 0x44c1;
const BLUFF_SALT = 0x6c61;

/** Items in an order fixed for the whole run, over and over. Each night starts at another place. */
function createDeck<T>(seed: number, night: number, items: readonly T[]): () => T {
  const order = shuffled(createRng(seed), items);
  let next = night - 1;
  return () => order[next++ % order.length]!;
}

/**
 * What a station says, alarm by alarm. The decks are its own dice: nothing in here touches
 * those that decide when it rings and why.
 */
function createSpeaker(seed: number, night: number, { lines, wrong, late }: Voice): (answer: Action, tempted: boolean, last: VoicedLine | null) => { line: VoicedLine; told: Told; spare: Told | null } {
  const decks = byAction((action) => {
    const isBluff = ({ sounds }: VoicedLine): boolean => sounds !== null && sounds !== action;
    const deck = (kind: number, own: readonly VoicedLine[]) => ({ own, draw: createDeck(deriveSeed(seed, ACTIONS.indexOf(action), kind), night, own) });
    return { straight: deck(0, lines[action].filter((l) => !isBluff(l))), bluff: deck(1, lines[action].filter(isBluff)) };
  });
  const [nextWrong, nextLate] = [createDeck(deriveSeed(seed, 4), night, wrong), createDeck(deriveSeed(seed, 5), night, late)];
  return (answer, tempted, last) => {
    const { straight, bluff } = decks[answer];
    // Where its temper is right, or its words tell nothing, there is nothing to bluff with.
    const bluffs = tempted && bluff.own.length > 0;
    const deck = bluffs ? bluff : straight;
    let line = deck.draw();
    if (line === last && deck.own.length > 1) line = deck.draw();
    const [onWrong, onLate] = [nextWrong(), nextLate()];
    const tell = ({ alarm, say, sounds, after }: VoicedLine): Told => ({ alarm, speech: { say, sounds, bluff: bluffs, after, wrong: onWrong, late: onLate } });
    const other = deck.own[(deck.own.indexOf(line) + 1) % deck.own.length]!;
    return { line, told: tell(line), spare: other === line ? null : tell(other) };
  };
}

function pickWeighted(rng: Rng, actions: readonly Action[], weights: Readonly<Record<Action, number>>): Action {
  let left = rng() * actions.reduce((sum, a) => sum + weights[a], 0);
  for (const action of actions) {
    left -= weights[action];
    if (left < 0) return action;
  }
  return actions.at(-1)!;
}

/**
 * Writes the whole night before it starts. Two players with the same seed get the same
 * incidents at the same moments, however they play: nothing in here looks at the game,
 * and nothing in here may look at a number that perks change.
 */
export function createScript(
  setting: Setting,
  seed: number,
  night: number,
  config: NightConfig,
  scripted: readonly ScriptedCall[] = [],
): NightScript {
  const rng = createRng(deriveSeed(seed, night));
  const { secondsPerHour, hours, spentDice, weights, callClearance } = config;
  const stations = setting.room.stations.map((s) => s.id);
  const speakers = new Map(stations.map((id, s) => [id, createSpeaker(deriveSeed(seed, DECK_SALT, s), night, setting.voices[id]!)]));
  const temptation = createRng(deriveSeed(seed, BLUFF_SALT, night));
  // From a bag, so incidents wander over the room and seldom hit a station that is still busy.
  const nextStation = createBag(rng, stations);

  const calls = scripted
    .map((call) => ({ at: (call.clockMinutes / 60) * secondsPerHour, call }))
    .sort((a, b) => a.at - b.at);
  const nearCall = (station: string, from: number, to: number): boolean =>
    calls.some((c) => c.call.station === station && c.at >= from && c.at <= to);

  let chain: NightScript['chain'] = null;
  if (config.chain) {
    const chainRng = createRng(deriveSeed(seed, CHAIN_SALT, night));
    const { fromHour, toHour } = config.chain;
    const at = (fromHour + chainRng() * (toHour - fromHour)) * secondsPerHour;
    // It may have to wait for a station and then stays open for a while: leave room for the calls.
    const free = setting.chains.filter((story) =>
      story.parts.every((p) => !nearCall(p.station, at - callClearance, at + 2 * callClearance)),
    );
    if (free.length > 0) chain = { at, story: pick(chainRng, free) };
  }

  const entries: ScriptEntry[] = [];
  const lastLine = new Map<string, VoicedLine>();
  const end = hours.length * secondsPerHour;
  for (let at = config.firstSpawnDelay; at < end - 1e-6; ) {
    const hour = Math.floor(at / secondsPerHour + 1e-9);
    const unlocked = ACTIONS.filter((a) => hours.slice(0, hour + 1).some((h) => h.unlocks.includes(a)));
    const station = nextStation();
    const answer = pickWeighted(rng, unlocked, weights);
    const { line, told, spare } = speakers.get(station)!(answer, temptation() < config.bluff.rate, lastLine.get(station) ?? null);
    if (spentDice > 0 && rng() < spentDice) {
      rng();
      rng();
    }
    // The chain replaces the regular incidents around it, a call those at its station.
    const inChain =
      config.chain && chain && at >= chain.at - config.chain.quietBefore && at <= chain.at + config.chain.quietAfter;
    if (!inChain && !nearCall(station, at - callClearance, at + callClearance)) {
      entries.push({ at, station, answer, ...told, spare });
      lastLine.set(station, line);
    }
    at += hours[hour]!.spawnInterval;
  }
  return { entries, chain, calls };
}
