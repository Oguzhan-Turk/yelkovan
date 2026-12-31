import type { Sound } from '../sound';

/**
 * Moments of the picture that want to be heard. Where the game has a sound that fits, it is played; where
 * it has none yet, the moment is here under its name, with what it should be (docs/yonetmen.md §4,
 * docs/game-design-faz-12.md §7). `null`: silent until somebody has made it.
 */
const CUES = {
  /** A dull clunk as the relays let go, twice, then nothing: also the hum of the floor has to stop here, for a quarter of a second. */
  fuseGoes: 'timeout',
  /** Missing: silence. The bed fades to nothing and comes back with the lamp. */
  fuseSilence: null,
  /** Missing: the little motor of the lamp over the lift, once. */
  fuseLamp: null,
  /** The doors of the lift open by themselves. */
  fuseDoors: 'rest',
  /** Every floor on the way up is a note higher than the one below. */
  floorLit: 'lamp',
  /** The whole building at once has its light back. */
  allLit: 'win',
  /** Missing: silence. Nothing at all for half a second, before the hood comes down. */
  beforeVerdict: null,
  /** Another floor calls. */
  callForHelp: 'tick',
  /** Missing: a soft, wide breath while the camera comes down at the beginning of a round. */
  descent: null,
  /** Lifted off a shelf, or off the floor. */
  taken: 'taken',
  /** From hand to hand: the bright note falls when it lands. */
  passed: 'passed',
  /** The streak: a step higher for each lamp, and all of them gone. */
  lampOn: 'streak',
  lampsOut: 'streakOut',
  /** What was missing is in its place: now it can be answered. */
  fitted: 'fitted',
  /** Points are gone: the tag drops on its string. */
  lost: 'lost',
  /** Somebody comes to stand at a station that rings, and it opens. */
  stationOpens: 'lamp',
  /** The night begins, or we are somewhere else all of a sudden. */
  hour: 'hour',
  /** The lift: its doors, the way up or down, and there. */
  liftDoors: 'doors',
  liftUp: 'rideUp',
  liftDown: 'rideDown',
  liftArrives: 'arrived',
  /** The lift of the waiting room: one of its keys, its button, and every second until it leaves. */
  liftKey: 'lamp',
  liftCalled: 'arrived',
  liftCounts: 'tick',
  /** Somebody else has pressed it: in three seconds everybody goes. */
  liftLeaves: 'arrived',
  /** Three stations at once: it takes the whole floor. */
  chain: 'chain',
  /** The support line: it rings on the wall or in the ear, and somebody has picked up. */
  lineRings: 'phone',
  called: 'radio',
  /** The bell on the reception, and the cat that takes it away. */
  deskBell: 'ding',
  catGrumbles: 'grumble',
  /** The vacuum cleaner: somebody sits on it, and it wants nobody else. */
  robotTaken: 'plop',
  robotRefuses: 'beep',
  /** An owl has turned its head. */
  foretold: 'owl',
  /** The chair, and the wall. */
  bumped: 'bump',
  /** The stamp, a moment after it began to fall, and the way to the lift. */
  thrownOut: 'thrownOut',
  /** Asked with empty hands: the holder shakes its head. */
  refused: 'hurry',
  /** The roof: a dart leaves a hand, and its cup takes hold. */
  dartThrown: 'taken',
  dartSticks: 'plop',
  /** Two are level, and one dart is left. */
  roofTie: 'hour',
  /** After a second of nothing: the old flag comes down, the new one goes up, and the tower tells the town. */
  flagDown: 'rideDown',
  flagUp: 'rideUp',
  towerBell: 'bell',
  /** The hood comes down. */
  unmasked: 'lightOn',
  /** The floor has made up its mind which of the three it keeps. */
  chosen: 'chainSolved',
} as const;
export type Cue = keyof typeof CUES;

/**
 * The moments one has to hear to play in time, also in a meeting; all the others are colour, whatever sound they
 * borrow. Alarms have a rule of their own (duty.ts). What somebody else does is never one of them.
 */
const SIGNALS: ReadonlySet<Cue> = new Set(['fuseGoes', 'hour', 'fitted', 'liftLeaves', 'chain']);
export const isSignalCue = (cue: Cue): boolean => SIGNALS.has(cue);

export function playCue(sound: Sound, cue: Cue, nth = 1, own = true): void {
  const name = CUES[cue];
  if (name) sound.play(name, nth, own ? { signal: isSignalCue(cue) } : { whose: 'others' });
}
