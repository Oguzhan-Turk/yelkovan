import type { Point } from '../engine';
import { wear } from '../ornek-salon/crest';
import { TINT, setPair, type Side, type Who } from '../ornek-salon/data';
import { INK, type Figure } from '../ornek-salon/hall';
import { box, disc, type Ctx } from '../ui/scene/paint';
import type { SoundName } from '../ui/sound';
import type { Play } from './voice';
import { softGlow } from '../ui/team-art/light';
import { drawConfetti, hash } from '../ui/team-art/people';
import { SANS, write } from '../ui/team-art/text';
import { CARD, GOLD, H, W, applause, booth, cardAt, clueBoard, dart, drawCard, frame, headline, onTile, pin, pinAt, toCard, verdict, way, type Arc, type CardLook, type Mood, type State, type Way } from '../yarisma/art';
import { SHOW } from '../yarisma/config';
import { FILLS, type Fill } from '../yarisma/fills';
import { jar, jarShelf } from '../yarisma/jars';
import { LINES } from '../yarisma/lines';
import { PERCHED, drawOwlNow } from '../yarisma/owl-poses';
import { GLASS, STANDS, bracket, hourglass, seconds } from '../yarisma/hourglass';
import {
  TELLS, beams, bellRing, bellStand, catCard, catScreen, clueFlight, deskPose, easeOut, hushVeil, liveSet, owlShelf, place, plate, reelLength, reelLift, reelTape,
  smooth, tellLift, walker as drawAlone, type Rect, type Reel,
} from '../yarisma/pieces';
import { BLINDS, RISE_ENDS, RISE_STARTS, WORDS_UP, blindsUp, rising, shafts, sunk, turned } from '../yarisma/rise';
import { soak } from '../yarisma/rules';
import { LANDS } from '../yarisma/tile';
import { BOOTH, FLOOR, LEDGE_Y, STAGE, TOWER, handOf, lowered, placeOf, plateOf, seatAt, seating, type Seat } from '../yarisma/seats';
import { ledge, stand, type Sitter } from '../yarisma/stand';
import { WORD_GAME } from '../word-game/config';
import type { Id, Owner, Target, Team } from '../word-game/rules';
import type { View } from '../word-game/view';
import type { RoomInfo } from '../word-game/protocol';
import { RIVAL_NAME, figure, sideOf, teamOf } from './cast';
import { maySit } from './teams';
import { LOW_MS, flows, newSand, sandLeft, turnSand } from './sand';
import { OWLS, clapped, cuesOf, newOwls, owlsAt, owlsSee, type Cue, type OwlNow } from './owls';
import { aloneLines, dartsOn, mayTake, mayWish, desk, nameOf, person, quiver, streakOf, teller, verdictOn, watchers, wishedBooth, wishes, type Client, type Happened } from './model';
import { HOP, LEAVE, POURS, QUIET, SHELF, SWAP, bellDrop, hopOf, jarPoint, jarUnder, shelfX, slotOf } from './shelf';
import { streakAtBooth, streakAtDesk } from './streak-art';

/**
 * The studio while a game is on, as everybody sees it: the towers with their booths, the board, the sign, the owls, the
 * darts in the air, somebody on their way to the board, a card that says what it is, and the replay of it. It draws
 * what the model has and plays out in time what has just happened. No hand is here: that is `desk.ts`.
 */
wear('none');
setPair('kirmizi');

export const LANE = STAGE.lane;
export const BELL: Point = STAGE.bell;
/** The brass around the board. */
export const WOOD = '#b07a2c';
/** Right under the sign, on the upper edge of the frame: over no card. */
export const AGAIN: Rect = { x: W / 2 - 110, y: 115, w: 220, h: 40 };
/** How the narrator of a team stood, by the number they chose; `booth.ts` picks from these. */
export const POSE_MOODS: readonly Mood[] = ['calm', 'prays', 'hides', 'bangs'];

const SIDES: readonly Side[] = ['up', 'down'];
/** A wrong word is read about for so long, unless something new happens. */
const CAPTION = 3.1;
/** Seconds the glass takes to turn over, a grain to fly into it, and between two grains of a handful: under 0.9 all told. */
const OVER = 0.5, FLIGHT = 0.62, APART = 0.035, HANDFUL = 7, SWEEP = 0.7;
/** Between the towers and the board, where the grains go up: over no word. */
const BESIDE = 207;
const stateOf = (owner: Owner): State => (owner === 'blue' ? 'up' : owner === 'red' ? 'down' : owner === 'none' ? 'dull' : 'cat');

/** What a hand is doing, which changes how cards and darts are drawn. */
export interface Marks {
  /** The card or the bell under the pointer. */
  readonly over: Target | null;
  /** Held, 0..1 of the ring; `ready` if it will open and not walk. */
  readonly held: { readonly on: Target; readonly fill: number; readonly ready: boolean } | null;
  /** The pointer may throw here. */
  readonly may: boolean;
  /** The hanging microphone under the pointer. */
  readonly mic?: Team | null;
  /** The free chair under the pointer. */
  readonly chair?: Team | null;
  /** The jar under the pointer. */
  readonly jar?: Fill | null;
  /** Painted on the board before its cards: over it no word would be greyed. */
  readonly under?: (ctx: Ctx) => void;
  /** Draws a card nobody has opened, where this screen knows more of it than its word: the narrator's (booth.ts). */
  readonly face?: (ctx: Ctx, card: number, word: string, at: Point, look: CardLook) => void;
  /** Our own booth, open to ourselves alone: how far, and how we stand. */
  readonly stands?: { readonly team: Team; readonly lift: number; readonly pose: number };
}
export const NO_MARKS: Marks = { over: null, held: null, may: false };

export type { Play } from './voice';

interface Flying { by: Id; who: Who | null; tint?: string; path: Arc | Way; t: number; lasts: number; on?: Target; aims?: true; fades?: true; wish?: Id; land?: () => void }
interface Opened { card: number; team: Team; by: Id; alone: boolean; owner: Owner; pose: number; darts: readonly Id[] }
type Act = { t: 'clue'; team: Team; word: string; number: number } | { t: 'open'; open: Opened } | { t: 'pass'; team: Team } | { t: 'rung'; team: Team };
/** So long after the last word the result stands alone; then the bars of the towers lift. */
const FREE = 2.8;
/** What the building says about a game stands on the sign for so long, once the result has been read. */
const SAY = { after: 1.6, lasts: 2.5 } as const;
/** Seconds our seat glows after we were not let go from it. */
const KEPT = 1.2;
/** Seconds a turned card takes to sink into its bay. */
const PRESS = 0.22;
/** Seconds the card of the imaginary rival is reached for, on every screen but the one that gave it. */
const REACH = 0.75;
/**
 * The cat's card, shown once a tab to those who do not see the key, so that nobody learns of it by losing alone. The towers
 * wait for it before the words turn. Movement: it pops in, blinks, hops and slips down behind the board; light: the board
 * is dark and it glows; camera: still; sound: one small meow.
 */
const CAT = { at: BLINDS + SHOW.arrive.blinds, in: 0.18, hold: 0.8, out: 0.34, blink: 0.55, shut: 0.14 } as const;
export const CAT_LASTS = CAT.in + CAT.hold + CAT.out;
/** Somebody who walked, after the server has finished with their walk. */
interface Ghost {
  id: Id; team: Team; card: number; x: number; goal: number; stage: 'waits' | 'dizzy' | 'home'; t: number; stride: number;
  right: boolean | null; slapAt: number; hits: readonly Id[];
}

/** Desks of a team from the back row to the front, our own seat in the middle of the front one. */
export function rowsOf(ids: readonly Id[], me: Id): readonly (readonly Id[])[] {
  if (!ids.length) return [];
  const others = ids.filter((id) => id !== me);
  if (others.length === ids.length) return seating(ids.slice(0, 9));
  const rows = seating(Array.from({ length: Math.min(9, ids.length) }, (_, i) => i));
  const front = rows.at(-1)!;
  const at = front[Math.floor((front.length - 1) / 2)]!;
  const order = [...others.slice(0, at), me, ...others.slice(at)];
  return seating(order.slice(0, 9));
}

/** `calm`: nothing rolls and nothing flies, for whoever has asked for less motion; only the states are shown. */
export function createStage(play: Play, calm = false) {
  let time = 0;
  let real = 0;
  /** Seconds since the towers started to rise; null when they stand. */
  let rise: number | null = null;
  /** Whether this rise stops for the cat, and whether one has already. */
  let cat = false;
  let met = false;
  /** Cards that have turned on this screen, and when. */
  const turnedAt = new Map<number, number>();
  const openings = new Map<number, Opened>();
  let queue: Act[] = [];
  /** The client as it was heard before each message that opened a card. */
  const unshown = new WeakMap<Opened, Client>();
  let act: (Act & { age: number; said?: boolean }) | null = null;
  let sign: { team: Team; word: string; number: number; used: number } | null = null;
  let caption: { side: Side; who: Who | null; text: string; t: number } | null = null;
  const reels: Record<Side, (Reel & { age: number }) | null> = { up: null, down: null };
  const wet: Record<Side, { now: number; to: number }> = { up: { now: 0, to: 0 }, down: { now: 0, to: 0 } };
  let flying: Flying[] = [];
  /** When a dart of `by` landed on `on`; not there yet while it flies. */
  const landed = new Map<string, number>();
  const shakes: Record<string, number> = {};
  /** Cards that are pointed out for a moment. */
  const lit: Record<number, number> = {};
  const poked: Record<string, number> = {};
  let nudged = 0;
  /** Everybody who is still out on the floor of the stage after a walk. */
  const ghosts = new Map<Id, Ghost>();
  /** Who has come to a desk while the game was on, and when. */
  const arrivals = new Map<Id, number>();
  /** Seated, and not yet up: a card that is being turned has the eyes first. */
  const expected = new Set<Id>();
  const sinceCame = (id: Id): number => real - (arrivals.get(id) ?? -Infinity);
  /** Whoever is walking, where they were last seen on their way: null until they have come out from behind their desk. */
  let lastWalk: { id: Id; x: number; hits: readonly Id[] } | null = null;
  /** Where and when the walk that is on set off, if whoever it is was out on the floor already. */
  let setOff: { id: Id; since: number; x: number; heard: number } | null = null;
  /** Seconds our walker reels, after a dart. */
  let reel = 0;
  let stride = 0;
  let overFor = 0;
  let ended = false;
  /** Seconds the building's line has been on the sign, and whether there is one. */
  let saidFor = 0;
  let lineSeen = false;
  /** Words on the board, for telling two games apart. */
  let dealt = '';
  /** 0: the bell stands. 1: it is in the floor and the shelf of jars stands where it is used. */
  let swap = 0;
  /** Whose shelf it is, and whether it should be out. */
  let waiter: Team = 'red';
  let wanted = false;
  /** Seconds the shelf still stays for, with its chosen jar gone. */
  let lingers = 0;
  /** The booths that this screen has seen get their filling. */
  const full: Record<Team, boolean> = { blue: false, red: false };
  /** When the wish of somebody landed; not there yet while it flies. */
  const wishLanded = new Map<Id, number>();
  let leaving: { fill: Fill; booth: Team; t: number } | null = null;
  /** Seconds the shelf has stood with no wish of anybody, and how far the hop that says it can be pressed is. */
  let idle = 0;
  /** When a filling starts to come into a booth, and when its newest cat set off. */
  const pourAt: Record<Side, number> = { up: 0, down: 0 };
  const catAt: Record<Side, number> = { up: -10, down: -10 };
  /** How many cats a booth of them holds at this level, as `booth` draws it. */
  const catsIn = (level: number): number => (level > 0.004 ? Math.min(3, Math.ceil(level / 0.21)) : 0);
  let called: ReturnType<typeof moveOf> = { on: 'blue', job: null };
  /** 0..1: how far the bell has gone into the floor for the pad, and whether it is to. */
  let cleared = 0;
  let clearing = false;
  /** What is put on the desks of a tower by somebody else than the stage: the papers. */
  let dressed: ((ctx: Ctx, team: Team) => void) | null = null;
  /** Sounds that are due later. */
  let later: { at: number; name: SoundName; others: boolean }[] = [];
  /** What the six owls have seen, and how each of them looks in this frame. */
  let owls = newOwls(calm);
  let owlsNow: readonly OwlNow[] = Array.from({ length: OWLS }, () => ({ ...PERCHED, moves: !calm }));
  /** What they see only when it is shown here: a card as it turns, the end after the last card. */
  const cardCues = new Map<number, Cue>();
  let overCue: Cue | null = null;
  /** Since when whoever tells has been thinking. */
  let thinksFrom: number | null = null;
  /** The team of the last card: whoever walked to it came from their side. */
  let cameFrom: Team = 'blue';
  let seenView: View | null = null;
  let seenRoom: RoomInfo | null = null;
  /** The room as it was when that view was heard: of one change the room tells first, so the latest one is ahead of the view. */
  let viewRoom: RoomInfo | null = null;
  const see = (cue: Cue): void => { owls = owlsSee(owls, cue, time * 1000); };
  /** The hourglass of a timed game: the clock it goes by, how full it is drawn (-1: not looked at yet), and when it was turned over. */
  let sand = newSand(null);
  let level = -1;
  let turnedOver = -10;
  /** Handfuls on their way into it, and the light that goes over when time ends a turn. */
  let grains: { from: Point; at: number }[] = [];
  let sweep: { from: number; to: number; t: number } | null = null;

  const since = (key: string, lasts: number): number => { const s = (real - (poked[key] ?? -Infinity)) / lasts; return s >= 0 && s < 1 ? s : -1; };
  const spot = (card: number): Point => cardAt(card);
  const key = (on: Target, by: Id): string => `${on}:${by}`;
  const whoIs = (c: Client, id: Id): Who => figure(person(c, id), id, c.view?.people[id]?.team ?? person(c, id)?.seat as Team | null);

  function reset(c: Client): void {
    const v = c.view!;
    dealt = v.words.join();
    [rise, act, caption, lastWalk, setOff, reel, overFor, saidFor, lineSeen, ended, queue] = [null, null, null, null, null, 0, 0, 0, false, false, []];
    ghosts.clear();
    arrivals.clear();
    expected.clear();
    turnedAt.clear();
    openings.clear();
    landed.clear();
    flying = [];
    for (const side of SIDES) { reels[side] = null; wet[side] = { now: 0, to: 0 }; pourAt[side] = 0; catAt[side] = -10; }
    [swap, wanted, lingers, leaving, idle, later] = [0, false, 0, null, 0, []];
    [cleared, clearing] = [0, false];
    [owls, overCue, thinksFrom] = [newOwls(calm), null, null];
    [sand, level, turnedOver, grains, sweep] = [newSand(v), -1, -10, [], null];
    cardCues.clear();
    wishLanded.clear();
    for (const team of ['blue', 'red'] as const) full[team] = v.shelf[team].fill !== null;
    for (const o of v.opens) {
      turnedAt.set(o.card, -10);
      openings.set(o.card, { ...o, owner: v.cards[o.card] ?? 'none', pose: 0, darts: [] });
      // The booth is as full as their words so far have made it
      if (v.rival === o.team) continue;
      const w = wet[sideOf(o.team)];
      w.to = w.now = soak(w.to, v.cards[o.card] === o.team);
    }
    sign = v.clue ? { team: v.turn, word: v.clue.word, number: v.clue.number, used: v.used } : null;
    called = moveOf(v);
  }

  /** A new game: the towers come out of the floor again. */
  function begin(c: Client): void {
    reset(c);
    rise = 0;
    cat = !met && c.view!.you.role !== 'narrator';
    met ||= cat;
    // Movement: the towers; light: theirs; camera: still; sound: the doors, in a meeting one short note
    play('doors', 'colour');
    play('hour', 'meeting:start');
    // Whoever tells first has not been asked yet: that is heard when the towers stand
    called = { ...called, job: null };
  }

  /** Whose move it is, and what whoever tells has to do, as far as this screen has shown it. */
  const moveOf = (v: View): { on: Team | 'rival'; job: 'clue' | 'rival' | null } => ({
    on: v.phase === 'rival' ? 'rival' : v.turn,
    job: v.you.role === 'narrator' && (v.phase === 'rival' || (v.phase === 'clue' && v.turn === v.you.team)) ? v.phase : null,
  });
  /** In a meeting this is how one knows that the move has come to them. */
  function hail(v: View): void {
    const is = moveOf(v);
    if (is.on !== called.on && v.you.role === 'guesser' && v.you.team === is.on) play('hour', 'meeting:turn');
    if (is.job && is.job !== called.job) play('chain', 'meeting:tell');
    called = is;
  }
  /** Who sits at a tower, and not on the shelf, hears what concerns their team. */
  const ours = (v: View, team: Team | undefined): boolean => v.you.role !== 'owl' && v.you.team === team;

  // --- Where people are

  /** 0 stands for a free chair: only whoever may take it sees one. */
  const rowsFor = (c: Client, team: Team): readonly (readonly Id[])[] => {
    c = shown(c);
    if (!c.view) return [];
    const ids = desk(c.view, team);
    return rowsOf(maySit(c, team) && ids.length < 9 ? [...ids, 0] : ids, c.me);
  };
  function seatOf(c: Client, id: Id): { seat: Seat; side: Side } | null {
    const team = c.view?.people[id]?.team;
    if (!team) return null;
    const side = sideOf(team);
    const seat = placeOf(TOWER.x[side], rowsFor(c, team), id);
    return seat ? { seat, side } : null;
  }
  const floors = (c: Client): Record<Side, number> => ({ up: Math.max(1, rowsFor(c, 'blue').length), down: Math.max(1, rowsFor(c, 'red').length) });
  const boothY = (c: Client, side: Side): number => BOOTH.y + lowered(floors(c)[side]);

  // --- Somebody on the way to the board

  /** Where whoever walks is, `elapsed` seconds after they got up; `total`: when they are due. */
  function route(card: number, team: Team, laps: number, start: number | null = null): { points: readonly number[]; cone: number | null; mirror: boolean } {
    const mirror = team === 'red';
    const m = mirror ? -1 : 1;
    const goal = spot(card).x + 16 * m;
    const far = laps ? Math.max(60, Math.min(W - 60, goal + SHOW.walk.farther * laps * m)) : null;
    const from = start ?? (mirror ? W + 34 : -34);
    return { points: far === null ? [from, goal] : [from, far, goal], cone: far === null ? null : far + 30 * m, mirror };
  }
  function along(points: readonly number[], frac: number): { x: number; dir: 1 | -1 } {
    const legs = points.slice(1).map((x, i) => Math.abs(x - points[i]!));
    let far = Math.max(0, Math.min(1, frac)) * legs.reduce((a, b) => a + b, 0);
    let i = 0;
    while (i < legs.length - 1 && far > legs[i]!) far -= legs[i++]!;
    const dir = points[i + 1]! >= points[i]! ? 1 : -1;
    return { x: points[i]! + dir * Math.min(far, legs[i]!), dir };
  }
  /** The live walk of the server, played out by the room's clock. */
  function walkNow(c: Client, now: number): { id: Id; team: Team; card: number; x: number; dir: 1 | -1; stage: 'duck' | 'walk' | 'pole'; t: number; sink: number; low: number; cone: number | null; mirror: boolean; hits: readonly Id[] } | null {
    const v = c.view;
    const w = v?.walk;
    if (!v || !w) return null;
    const elapsed = Math.max(0, (now - w.since) / 1000);
    const total = (w.arrives - w.since) / 1000;
    // Whoever was out already does not duck behind a desk: they walk on from where they stand, from when this screen heard
    const on = setOff && setOff.id === w.by && setOff.since === w.since ? setOff : null;
    const { points, cone, mirror } = route(w.card, v.turn, w.laps, on?.x);
    const goal = points.at(-1)!;
    const duck = on ? 0 : SHOW.walk.duck;
    const gone = on ? Math.max(0, (now - on.heard) / 1000) : elapsed - duck;
    const walks = total - SHOW.walk.pole - (on ? (on.heard - w.since) / 1000 : duck);
    const stage = elapsed < duck ? 'duck' : elapsed < total - SHOW.walk.pole ? 'walk' : 'pole';
    const at = stage === 'walk' ? along(points, gone / Math.max(0.4, walks)) : { x: stage === 'duck' ? points[0]! : goal, dir: mirror ? -1 as const : 1 as const };
    const left = Math.max(0, (w.lowUntil - now) / 1000);
    const long = WORD_GAME.duck.ms / 1000;
    const low = left > 0 ? Math.sin(Math.min(1, left / 0.12) * Math.PI / 2) * Math.min(1, (long - left) / 0.07) : 0;
    return { id: w.by, team: v.turn, card: w.card, x: at.x, dir: at.dir, stage, t: stage === 'pole' ? elapsed - (total - SHOW.walk.pole) : elapsed, sink: stage === 'duck' ? smooth(elapsed / SHOW.walk.duck) : 0, low, cone: stage === 'walk' ? cone : null, mirror, hits: w.hits };
  }
  /** Where on the stage somebody can be thrown at, or null. */
  function walkerAt(c: Client, now: number): Point | null {
    const w = walkNow(c, now);
    return w && w.stage !== 'duck' ? { x: w.x, y: LANE - 66 } : null;
  }

  // --- What has happened

  /** Past the side of the board and then along the floor of the stage, under every word. */
  const underWords = (from: Point, to: Point): Point[] => [from, { x: from.x < W / 2 ? Math.min(215, Math.max(from.x, to.x)) : Math.max(W - 215, Math.min(from.x, to.x)), y: to.y }, to];
  const low = (from: Point, to: Point): Way => way(underWords(from, to), 40);
  const bellPin = (k: number, n: number): Point => ({ x: BELL.x + (k - (n - 1) / 2) * Math.min(20, 66 / n), y: BELL.y - 21 });
  function pinOf(c: Client, on: Target, by: Id): Point {
    const names = dartsOn(c, on);
    const k = Math.max(0, names.indexOf(by));
    return on === 'bell' ? bellPin(k, Math.max(1, names.length)) : pinAt(spot(on), k, Math.max(1, names.length));
  }
  function throwDart(c: Client, by: Id, on: Target, back: boolean): void {
    const from = seatOf(c, by);
    if (!from) return;
    const hand = handOf(from.side, from.seat);
    // Where the bell was is the floor now: nothing is thrown at it, whoever looks on only hears it
    if (on === 'bell' && swap > SWAP.bell) { if (back) landed.delete(key(on, by)); else landed.set(key(on, by), time); play(back ? 'taken' : 'passed', 'colour', by !== c.me); return; }
    const to = pinOf(c, on, by);
    const path: Way = on === 'bell' ? way([hand, { x: (hand.x + to.x) / 2, y: Math.min(hand.y, to.y) - 70 }, to], 40) : way(toCard(hand, spot(on), to));
    const mine = by === c.me;
    flying = flying.filter((f) => !(f.by === by && f.on === on));
    if (back) {
      landed.delete(key(on, by));
      play('taken', 'colour', !mine);
      flying.push({ by, who: whoIs(c, by), path: way([...(on === 'bell' ? [hand, { x: (hand.x + to.x) / 2, y: Math.min(hand.y, to.y) - 70 }, to] : toCard(hand, spot(on), to))].reverse()), t: 0, lasts: SHOW.dart, on });
      return;
    }
    landed.set(key(on, by), Infinity);
    play('passed', 'colour', !mine);
    flying.push({ by, who: whoIs(c, by), path, t: -0.12, lasts: SHOW.dart, on, land: () => { landed.set(key(on, by), time); play('fitted', 'colour', !mine); } });
  }
  /** A dart with one's face, along the floor under the board, to the jar or back from it. */
  function throwWish(c: Client, by: Id, fill: Fill, back: boolean): void {
    const from = seatOf(c, by);
    // A shelf that is not there yet has it on it when it comes in
    if (!from || !wanted || swap < 1) { wishLanded.delete(by); return; }
    const hand = handOf(from.side, from.seat);
    const slot = slotOf(waiter, fill);
    const to = { x: slot.x, y: slot.y + 14 };
    const mine = by === c.me;
    flying = flying.filter((f) => f.wish !== by);
    play(back ? 'taken' : 'passed', 'colour', !mine);
    if (calm) { wishLanded.delete(by); return; }
    if (!back) wishLanded.set(by, Infinity);
    const path = back ? way(underWords(hand, to).reverse(), 40) : low(hand, to);
    flying.push({ by, wish: by, who: whoIs(c, by), path, t: back ? 0 : -0.12, lasts: SHOW.dart * 1.5, ...(back ? {} : { land: () => { wishLanded.set(by, time); play('fitted', 'colour', !mine); } }) });
  }
  function jabAt(c: Client, by: Id, now: number): void {
    const w = walkNow(c, now);
    const from = seatOf(c, by);
    const jab = c.view?.jabs.find((j) => j.by === by);
    if (!w || !from || !jab) return;
    const lasts = Math.max(0.2, (jab.lands - now) / 1000);
    const goes = w.stage === 'walk' ? w.dir * 190 * lasts : 0;
    const to = { x: w.x + goes, y: LANE - 66 };
    play('passed', 'colour', by !== c.me);
    flying.push({
      by, who: whoIs(c, by), path: low(handOf(from.side, from.seat), to), t: 0, lasts, aims: true,
      // It misses whoever has their head down
      land: () => { if ((c.view?.walk?.lowUntil ?? 0) >= jab.lands) flying.push({ by, who: whoIs(c, by), path: [to, { x: to.x + 60 * w.dir, y: to.y + 10 }, { x: to.x + 120 * w.dir, y: LANE + 40 }], t: 0, lasts: 0.4, fades: true }); },
    });
  }

  /** `c` is the client after it; `now` the time of the room. */
  function hear(c: Client, happened: readonly Happened[], now: number): void {
    // Somebody who watches has pressed the sign: the same for everybody, game or no game
    if (clapped(seenRoom, c.room)) {
      see({ t: 'clap' });
      poked['clap'] = real;
      play('streak', 'colour', c.room!.clap!.by !== c.me);
    }
    seenRoom = c.room;
    const v = c.view;
    if (!v) return;
    const before = seenView;
    const roomThen = viewRoom;
    seenView = v;
    if (v !== before) viewRoom = c.room;
    const game = happened.find((h) => h.t === 'game');
    if (game) {
      if (game.fresh) begin(c); else reset(c);
      cuesOf(happened, before, v).forEach(see);
      return;
    }
    // Somebody who was not at a desk a moment ago, seated by the rules or by their own wish
    if (before && !v.over) {
      for (const [key, p] of Object.entries(v.people)) {
        const id = Number(key);
        const was = before.people[id];
        if (p.role !== 'guesser' || !p.here || (was && was.role !== 'owl')) continue;
        expected.add(id);
      }
    }
    // Time has ended a turn: of the team whose it was
    const ran = !!before && !v.over && v.rung > before.rung ? before.turn : null;
    const opens = happened.flatMap((h) => (h.t === 'open' ? [h.card] : []));
    if (before && opens.length) {
      const was = { ...c, view: before, room: roomThen };
      for (const h of happened) if (h.t === 'open') unshown.set(h, was);
    }
    for (const cue of cuesOf(happened, before, v)) {
      if (cue.t === 'card') cardCues.set(opens.shift()!, cue);
      else if (cue.t === 'over') overCue = cue;
      else if (cue.t !== 'clue') see(cue);
    }
    for (const h of happened) {
      if (h.t === 'dart') throwDart(c, h.by, h.on, false);
      else if (h.t === 'undart') throwDart(c, h.by, h.on, true);
      // With a card the wishes change sides: that is the turn, which the card tells
      else if (opens.length && (h.t === 'wish' || h.t === 'unwish')) continue;
      else if (h.t === 'wish') throwWish(c, h.by, h.fill, false);
      // One that moves is only thrown again, not fetched back first
      else if (h.t === 'unwish') { if (!happened.some((o) => o.t === 'wish' && o.by === h.by)) throwWish(c, h.by, h.fill, true); }
      else if (h.t === 'clue') queue.push({ t: 'clue', team: h.team, word: h.word, number: h.number });
      else if (h.t === 'open') { if (h.alone) stay(h); queue.push({ t: 'open', open: h }); }
      else if (h.t === 'pass') queue.push({ t: 'pass', team: h.team });
      else if (h.t === 'walk') {
        // Whoever is out already walks on from there; anybody else who is out goes on their own way
        const out = ghosts.get(h.by);
        ghosts.delete(h.by);
        setOff = out && v.walk ? { id: h.by, since: v.walk.since, x: out.x, heard: now } : null;
        lastWalk = out ? { id: h.by, x: out.x, hits: [] } : null;
        if (out) stride = out.stride;
        reel = 0;
        play('doors', 'colour', h.by !== c.me);
      } else if (h.t === 'home') {
        const team = v.people[h.by]?.team ?? v.turn;
        // Whoever never came out from behind their desk is still there
        if (lastWalk?.id === h.by) {
          const hits = h.stopped ? [...lastWalk.hits, ...v.jabs.map((j) => j.by)].slice(0, 2) : lastWalk.hits;
          ghosts.set(h.by, { id: h.by, team, card: h.card, x: lastWalk.x, goal: lastWalk.x, stage: h.stopped ? 'dizzy' : 'home', t: 0, stride, right: null, slapAt: 0, hits });
          lastWalk = null;
        }
        if (h.stopped) play('streakOut', 'colour', h.by !== c.me);
      } else if (h.t === 'hit') { reel = 0.25; play('bump', 'colour', v.walk?.by !== c.me && h.by !== c.me); }
      else if (h.t === 'jab') jabAt(c, h.by, now);
    }
    if (ran) queue.push({ t: 'rung', team: ran });
  }
  /** Something else waits to be shown, so this one is hurried. Not the end of the sand: only a right card can be followed by it. */
  const more = (): boolean => queue.some((a) => a.t !== 'rung');
  /** How far the arrival is: it stands still while the cat is on. */
  const risen = (): number => (cat && rise! > CAT.at ? CAT.at + Math.max(0, rise! - CAT.at - CAT_LASTS) : rise!);
  function catOnBoard(ctx: Ctx): void {
    const t = rise! - CAT.at;
    if (!cat || t < 0 || t > CAT_LASTS) return;
    const came = Math.min(1, t / CAT.in);
    const gone = Math.max(0, (t - CAT.in - CAT.hold) / CAT.out);
    ctx.save();
    // It goes down behind the lower edge of the board
    ctx.beginPath(); ctx.rect(W / 2 - 360, 138, 720, 502); ctx.clip();
    ctx.globalAlpha = came;
    // A little up before it drops
    const down = gone < 0.3 ? -12 * Math.sin((Math.PI / 2) * (gone / 0.3)) : -12 + 420 * ((gone - 0.3) / 0.7) ** 2;
    const shut = t > CAT.in + CAT.blink && t < CAT.in + CAT.blink + CAT.shut;
    catCard(ctx, W / 2, cardAt(12).y + CARD.h / 2 + down, 1.6 * (0.6 + 0.4 * came + 0.12 * Math.sin(Math.PI * came)), shut);
    ctx.restore();
  }

  // --- The acts, one after the other

  const hushOf = (o: Opened, c: Client): number => (o.team === c.view?.rival ? (o.by === c.me ? 0 : REACH) : more() ? 0.35 : SHOW.hush);
  /** A dart from one of the rival's empty chairs, to the card it is about to open. */
  function reach(o: Opened): void {
    const side = sideOf(o.team);
    const hand = handOf(side, seatAt(TOWER.x[side], 2, o.card % 3, 3));
    play('passed', 'colour', true);
    flying.push({ by: 0, who: null, tint: TINT[side], path: way(toCard(hand, spot(o.card), pinAt(spot(o.card), 0, 1))), t: 0, lasts: REACH, land: () => play('fitted', 'colour', true) });
  }
  /**
   * Whoever walked to a card stands at it until it says. They are left there once, as the room opens it: whoever sets off
   * again is not fetched back, for nothing would ever send them home from a card that has already said.
   */
  function stay(o: Opened): void {
    if (lastWalk?.id !== o.by) return;
    ghosts.set(o.by, { id: o.by, team: o.team, card: o.card, x: lastWalk.x, goal: route(o.card, o.team, 0).points.at(-1)!, stage: 'waits', t: 0, stride, right: null, slapAt: 0, hits: lastWalk.hits });
    lastWalk = null;
  }
  function start(c: Client, a: Act): void {
    if (a.t === 'open' && a.open.team === c.view!.rival && a.open.by !== c.me) reach(a.open);
    // The wait for its word is counted from the start of the card's turn
    const out = a.t === 'open' ? ghosts.get(a.open.by) : undefined;
    if (out && out.stage === 'waits') out.t = 0;
    if (a.t === 'clue') {
      sign = { team: a.team, word: a.word, number: a.number, used: 0 };
      caption = null;
      reels[sideOf(a.team)] = null;
      play('radio', c.view!.you.role === 'guesser' && ours(c.view!, a.team) ? 'clue' : 'colour', true);
    } else if (a.t === 'rung') {
      // Movement: the line stands on the board; light: it goes over to the other tower; camera: still; sound: the gong
      sand = { ...sand, rung: c.view!.rung };
      play('timeout', ours(c.view!, a.team) ? 'gong' : 'colour');
      if (!calm) sweep = { from: TOWER.x[sideOf(a.team)], to: TOWER.x[sideOf(c.view!.turn)], t: 0 };
    } else if (a.t === 'pass') {
      if (sign) sign.used = sign.number + 1;
      play('hour', 'colour');
    } else if (!sign || sign.team !== a.open.team) {
      const clue = [...c.view!.clues].reverse().find((x) => x.team === a.open.team);
      if (clue) sign = { team: a.open.team, word: clue.word, number: clue.number, used: 0 };
    }
  }
  /** A card has opened in the room and not yet turned here: nothing on this screen may tell how it turns. */
  const unsaid = (): boolean => (act?.t === 'open' && !act.said) || queue.some((a) => a.t === 'open');
  /** What this screen still shows: until a card has turned, everything is as it was before the card was opened. */
  function shown(c: Client): Client {
    if (!unsaid()) return c;
    const first = act?.t === 'open' && !act.said ? act : queue.find((a) => a.t === 'open');
    return (first?.t === 'open' && unshown.get(first.open)) || c;
  }
  /** The words of this turn that have been seen to open. */
  const used = (c: Client): number => shown(c).view?.used ?? 0;
  /** The card turns. */
  function reveal(c: Client, o: Opened): void {
    const v = c.view!;
    turnedAt.set(o.card, time);
    openings.set(o.card, o);
    const cue = cardCues.get(o.card);
    if (cue) {
      cardCues.delete(o.card);
      cameFrom = o.team;
      see(cue);
      // An owl of theirs throws a handful in with this word
      const thrower = owls.reactions.find((r) => r.sand);
      if (thrower && !calm) grains.push({ from: { x: W / 2 + STAGE.owls.at[thrower.owl]!, y: STAGE.owls.y - 30 }, at: thrower.from / 1000 + 0.2 });
    }
    const right = o.owner === o.team;
    const side = sideOf(o.team);
    const theirs = o.team === v.rival;
    const out = ghosts.get(o.by);
    if (out && out.card === o.card) { out.right = right; if (!right) out.slapAt = time + 0.75; }
    if (sign && sign.team === o.team) sign.used = right ? sign.used + 1 : sign.number + 1;
    if (o.owner === 'cat') { play('meow', 'colour'); return; }
    play(right ? (theirs || v.you.team !== o.team ? 'timeout' : 'correct') : 'wrong', 'colour', v.you.team !== o.team);
    if (theirs) return;
    const tape = Array.from({ length: 3 }, () => POSE_MOODS[o.pose] ?? 'calm');
    reels[side] = { age: reels[side] ? 0.6 : 0, tape, live: right ? 'happy' : 'bangs' };
    wet[side].to = soak(wet[side].to, right);
    if (right) return;
    pour(c, o.team);
    const { lines, team } = verdictOn(o, v.you);
    const bag = lines === 'owls' ? [LINES.owls] : lines === 'alone' ? aloneLines({ guessers: desk(v, o.team).length, mine: o.by === c.me }) : LINES[lines];
    caption = { side: sideOf(team), who: lines === 'alone' ? whoIs(c, o.by) : null, text: bag[hash(`${dealt}:${o.card}`) % bag.length]!, t: 0 };
  }

  /** A wrong word: what is in the booth comes in, the first time with its jar leaving the shelf before it. */
  function pour(c: Client, team: Team): void {
    const v = c.view!;
    const fill = fillOf(v, team);
    const side = sideOf(team);
    const first = !full[team];
    full[team] = true;
    const wait = first && !calm ? QUIET : 0;
    pourAt[side] = time + wait;
    for (const [at, name] of POURS[fill]) later.push({ at: time + wait + at, name, others: v.you.team !== team });
    if (first && wishedBooth(v) === team && swap > 0) {
      [leaving, lingers] = calm ? [null, 0] : [{ fill, booth: team, t: 0 }, LEAVE];
    }
  }

  /** The bell goes into the floor and the shelf rolls in while the other team has the turn, and the other way round. */
  function exchange(dt: number, c: Client): void {
    const v = c.view!;
    for (const team of ['blue', 'red'] as const) if (v.shelf[team].fill !== null && !unturned(team)) full[team] = true;
    const booth = wishedBooth(shown(c).view!);
    // Not while a card is still to turn or a clue is on its way out: whose turn it is may not be told ahead of them
    if (!act && !queue.length) wanted = mayWish(v);
    if (!booth || full[booth]) wanted = false;
    if (wanted) waiter = v.you.team!;
    lingers = Math.max(0, lingers - dt);
    if (leaving && (leaving.t += dt) >= LEAVE) leaving = null;
    cleared = calm ? Number(clearing) : Math.max(0, Math.min(1, cleared + (clearing ? dt : -dt) / (SWAP.in * SWAP.bell)));
    const was = swap;
    const target = wanted || lingers > 0 ? 1 : 0;
    swap = calm ? target : target > swap ? Math.min(1, swap + dt / SWAP.in) : target < swap ? Math.max(0, swap - dt / SWAP.out) : swap;
    if (!calm && was < SWAP.bell && swap >= SWAP.bell && target) play('taken', 'colour', true);
    else if (!calm && was === 1 && swap < 1) play('taken', 'colour', true);
    if (swap === 1 && wanted && !Object.keys(wishes(c)).length) idle += dt;
    else idle = 0;
  }
  /** A card of theirs that has opened in the room and not yet turned here. */
  const unturned = (team: Team): boolean => [...(act && !(act.t === 'open' && act.said) ? [act] : []), ...queue].some((a) => a.t === 'open' && a.open.team === team);

  /** The clock goes on; what has happened and is not yet shown keeps the glass from telling it. */
  function glassTick(v: View, dt: number, now: number): void {
    const hold = unsaid() || queue.some((a) => a.t === 'clue' || a.t === 'rung') || (act?.t === 'clue' && !act.said) || act?.t === 'rung';
    const was = sand.shown;
    // Not yet counting down
    const quiet = sand.said === 0;
    const [next, events] = turnSand(sand, v, hold, now);
    sand = next;
    for (const event of events) {
      if (event === 'tick') {
        play('tick', 'colour');
        // The last seconds are said once, to those whose clock it is. A meeting hears the short chime that passes its measure
        const s = sand.shown!;
        if (quiet && ours(v, s.team) && v.you.role === (s.part === 'clue' ? 'narrator' : 'guesser')) play('arrived', 'meeting:hurry');
      } else if (event === 'turns') turnedOver = time;
      else if (event === 'gong') {
        play('timeout', ours(v, was?.team) ? 'gong' : 'colour');
        if (!calm) sweep = { from: TOWER.x[sideOf(was?.team ?? v.turn)], to: TOWER.x[sideOf(v.turn)], t: 0 };
      }
    }
    const is = sand.shown ? sandLeft(sand, now)! / sand.shown.full : 1;
    level = calm || level < 0 || events.includes('turns') || events.includes('other') ? is : level + (is - level) * Math.min(1, dt * 4);
  }
  /** The last seconds of the glass, on the screen or about to be. */
  const running = (c: Client, now: number): number | null => {
    const left = sandLeft(sand, now);
    return c.view!.pace && !c.view!.over && act?.t !== 'rung' && left !== null && left <= LOW_MS ? left : null;
  };
  function glass(ctx: Ctx, c: Client, now: number): void {
    const v = c.view!;
    if (!v.pace) return;
    const last = running(c, now);
    bracket(ctx, STANDS.x, STANDS.y, GLASS[v.pace].w + 26);
    hourglass(ctx, STANDS.x, STANDS.y, v.pace, {
      left: act?.t === 'rung' ? 0 : level < 0 ? 1 : level, tint: TINT[sideOf(sand.shown?.team ?? v.turn)], flowing: !calm && flows(sand, now),
      glow: last === null ? 0 : calm ? 0.8 : 0.6 + 0.4 * Math.sin(time * 6), turned: calm ? 1 : Math.min(1, (time - turnedOver) / OVER), time,
    });
    if (last !== null) seconds(ctx, STANDS.x, STANDS.y + 7, Math.ceil(last / 1000));
  }
  /** Whoever tells is looking at their typing: the light of their own booth tells them, inside its frame. */
  function hurries(ctx: Ctx, c: Client, now: number): void {
    const v = c.view!;
    if (running(c, now) === null || v.you.role !== 'narrator' || v.you.team !== sand.shown?.team) return;
    const side = sideOf(v.you.team);
    const [x, y] = [TOWER.x[side] - BOOTH.w / 2, boothY(c, side)];
    const beat = calm ? 0.8 : 0.55 + 0.45 * Math.sin(time * 7);
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(x, y, BOOTH.w, BOOTH.h, 5);
    ctx.clip();
    softGlow(ctx, x + BOOTH.w / 2, y + BOOTH.h / 2, BOOTH.w * 0.8, [255, 190, 80], 0.75 * beat);
    ctx.globalAlpha = beat;
    ctx.lineWidth = 24;
    ctx.strokeStyle = GOLD;
    ctx.strokeRect(x, y, BOOTH.w, BOOTH.h);
    ctx.restore();
  }
  /** A handful from an owl to the glass: along the floor and up beside the board, over no word. */
  function handfuls(ctx: Ctx, c: Client): void {
    const v = c.view!;
    if (!v.pace || !grains.length) return;
    const top = STANDS.y - GLASS[v.pace].h + 8;
    for (const g of grains) {
      const path = way([g.from, { x: g.from.x, y: LANE - 112 }, { x: BESIDE, y: LANE - 112 }, { x: BESIDE, y: 128 }, { x: STANDS.x - 24, y: 40 }, { x: STANDS.x, y: top }], 26);
      for (let q = 0; q < HANDFUL; q++) {
        const t = (time - g.at - q * APART) / FLIGHT;
        if (t <= 0 || t >= 1) continue;
        const at = path(t);
        const [dx, dy] = [((q * 7) % 5) - 2, ((q * 3) % 5) - 2];
        // Gold on the edge: the team's colour alone is lost against the curtain
        disc(ctx, at.x + dx, at.y + dy, 5.6, 5.6, INK);
        disc(ctx, at.x + dx, at.y + dy, 4.4, 4.4, GOLD);
        disc(ctx, at.x + dx, at.y + dy, 2.8, 2.8, TINT[sideOf(sand.shown?.team ?? v.turn)]);
      }
    }
  }

  function tick(dt: number, c: Client, now: number): void {
    real += dt;
    time += dt;
    nudged = Math.max(0, nudged - dt * 1.6);
    reel = Math.max(0, reel - dt);
    for (const k of Object.keys(shakes)) if ((shakes[k]! -= dt * 2.6) <= 0) delete shakes[k];
    for (const k of Object.keys(lit)) if ((lit[+k]! -= dt * 0.8) <= 0) delete lit[+k];
    const v = c.view;
    if (!v) return;
    const due = !v.over && v.phase === 'clue' && !act && !queue.length && teller(v, v.turn) !== null;
    thinksFrom = due ? thinksFrom ?? time : null;
    if (v.pace) glassTick(v, dt, now);
    [owls, owlsNow] = owlsAt(owls, { thinks: thinksFrom === null ? null : (time - thinksFrom) * 1000, left: flows(sand, now) ? sandLeft(sand, now) : null }, time * 1000);
    if (sweep && (sweep.t += dt / SWEEP) >= 1) sweep = null;
    grains = grains.filter((g) => time < g.at + FLIGHT + HANDFUL * APART);
    if (rise !== null) {
      const [before, was] = [rise, risen()];
      rise += dt;
      if (cat && before < CAT.at && rise >= CAT.at) play('meow', 'colour', true);
      const passed = (at: number): boolean => was < at && risen() >= at;
      for (const side of SIDES) {
        if (passed(RISE_STARTS[side])) play('rideUp', 'colour', side === 'down');
        if (passed(RISE_ENDS[side])) play('fitted', 'colour', side === 'down');
      }
      if (passed(WORDS_UP)) play('lightOn', 'colour');
      if (risen() >= SHOW.arrive.end) rise = null;
      return;
    }
    const w = walkNow(c, now);
    if (w) {
      if (w.stage !== 'duck') lastWalk = { id: w.id, x: w.x, hits: w.hits };
      if (w.stage === 'walk' && reel <= 0) stride += dt * 13 * 0.73;
    }
    for (const f of flying) f.t += dt / f.lasts;
    const down = flying.filter((f) => f.t >= 1);
    flying = flying.filter((f) => f.t < 1);
    for (const f of down) f.land?.();
    // A turned card lands in its bay
    for (const [card, at] of turnedAt) {
      const lands = at + SHOW.flip + PRESS * LANDS;
      const o = openings.get(card);
      if (o && o.owner !== 'cat' && time >= lands && time - dt < lands) play('fitted', 'colour', v.you.team !== o.team);
    }

    if (!act && queue.length) {
      const next = queue.shift()!;
      act = { ...next, age: 0 };
      start(c, next);
    }
    if (act) {
      act.age += dt;
      if (act.t === 'clue') {
        if (!act.said && act.age >= TELLS.lands) { act.said = true; play('lightOn', 'colour'); see({ t: 'clue' }); }
        if (act.age >= (queue.length ? TELLS.turned : SHOW.clue)) act = null;
      } else if (act.t === 'pass') {
        if (act.age >= 0.5) act = null;
      } else if (act.t === 'rung') {
        if (act.age >= SHOW.rung) act = null;
      } else {
        const hush = hushOf(act.open, c);
        const o = act.open;
        if (!act.said && act.age >= hush) { act.said = true; reveal(c, o); }
        if (act.said && act.age >= hush + (more() ? 0.45 : o.owner === 'cat' ? 1.2 : 0.8)) act = null;
      }
    }
    if (expected.size && !act && !queue.length) {
      for (const id of expected) arrivals.set(id, real);
      play('lamp', 'colour', !expected.has(c.me));
      expected.clear();
    }
    // Only when everything is shown: what one hears hangs on nothing that is still to turn
    if (!act && !queue.length && !v.over) hail(v);
    if (caption && (caption.t += dt) > CAPTION) caption = null;
    exchange(dt, c);
    for (const s of later.filter((s) => s.at <= time)) play(s.name, 'colour', s.others);
    later = later.filter((s) => s.at > time);
    for (const side of SIDES) {
      const r = reels[side];
      if (r && (r.age += dt) > reelLength(r)) reels[side] = null;
      const water = wet[side];
      const cats = catsIn(water.now);
      if (time >= pourAt[side]) water.now += calm ? water.to - water.now : Math.sign(water.to - water.now) * Math.min(Math.abs(water.to - water.now), dt * 0.14);
      // A cat that is new walks in from the side
      if (!calm && catsIn(water.now) > cats) catAt[side] = time;
    }
    for (const g of ghosts.values()) {
      g.t += dt;
      if (g.stage === 'waits') {
        // A screen that was behind the room has them a few paces short of the card
        const short = g.goal - g.x;
        if (short) {
          g.x += Math.sign(short) * Math.min(Math.abs(short), SHOW.walk.back * dt);
          g.stride += dt * 13 * (SHOW.walk.back / 260);
        }
        if (g.right === null) continue;
        if (g.slapAt && time >= g.slapAt && time - dt < g.slapAt) play('thrownOut', 'colour');
        if (g.t > (g.right ? 1.25 : 2.4) + SHOW.hush) [g.stage, g.t] = ['home', 0];
      } else if (g.stage === 'dizzy') {
        if (g.t > 0.9) [g.stage, g.t] = ['home', 0];
      } else {
        const home = g.team === 'red' ? W + 44 : -44;
        g.x += Math.sign(home - g.x) * Math.min(Math.abs(home - g.x), SHOW.walk.back * dt);
        g.stride += dt * 13 * (SHOW.walk.back / 260);
        if (Math.abs(home - g.x) < 0.5) ghosts.delete(g.id);
      }
    }
    if (v.over && !act && !queue.length && !flying.length) {
      if (overCue) { see(overCue); overCue = null; }
      const was = overFor;
      overFor += dt;
      if (was < 0.8 && overFor >= 0.8 && !ended) {
        ended = true;
        const won = v.over.winner !== null && (v.you.team === null || v.you.team === v.over.winner);
        const owl = v.you.role === 'owl';
        play(won ? 'win' : 'lose', owl ? 'colour' : 'over');
        // From the shelf nobody has won: in a meeting it is one plain note
        if (owl) play('hour', 'meeting:over');
      }
      linger(dt, c);
    }
  }

  // --- What it looks like

  /** The line the sign says now instead of the result, if it does. */
  const saying = (v: View): string | null => (v.over?.line && overFor >= SAY.after && saidFor < SAY.lasts ? v.over.line : null);
  /** Also between two games, where the board of the last one stays and nothing else of it ticks. */
  function linger(dt: number, c: Client): void {
    lineSeen ||= !!c.view?.over?.line;
    if (c.view && saying(c.view)) saidFor += dt;
  }

  const state = (i: number): State => { const o = openings.get(i); return o ? stateOf(o.owner) : undefined; };
  const showsEnd = (): boolean => overFor >= 0.8;

  function poseOf(c: Client, id: Id, side: Side): NonNullable<Figure['pose']> {
    const v = c.view!;
    const team = teamOf(side);
    const last = act?.t === 'open' && act.said ? act.open : null;
    const ends = showsEnd() && v.over!.why !== 'cat' && v.over!.winner !== null;
    const glad = !!((last && last.owner === team) || (ends && v.over!.winner === team));
    const sad = !!((last && last.team === team && last.owner !== team) || (ends && v.over!.winner !== team));
    return deskPose(side, {
      k: hash(`${id}`) % 100, time, real, wave: since(`seat:${id}`, SHOW.answer.wave) >= 0, glad, sad, alone: !!last?.alone && last.by === id,
      hush: act?.t === 'open' && !act.said, walking: v.walk !== null && v.turn === team, throws: flying.some((f) => f.by === id && f.t < 0.25 && !f.fades),
    });
  }
  function sitter(c: Client, id: Id, side: Side, walking: ReturnType<typeof walkNow>): Sitter {
    const v = c.view!;
    if (!id) return { name: figure(null, 0, teamOf(side)), empty: true };
    const own = id === c.me;
    const w = walking?.id === id ? walking : null;
    const out = (!!w && w.stage !== 'duck') || ghosts.has(id);
    const right = [...openings.values()].some((o) => o.by === id && o.alone && o.owner === o.team);
    // Movement: their chair comes up with them in it; light: their plate blinks twice; camera: still; sound: a lamp, and an owl looks
    const age = sinceCame(id);
    const coming = !calm && age < SHOW.arrival.up ? 1 - easeOut(age / SHOW.arrival.up) : 0;
    return {
      name: whoIs(c, id), own, pose: poseOf(c, id, side), shades: right, gone: out, away: !out && !v.people[id]?.here,
      chair: age < SHOW.arrival.looks, lit: calm ? age < SHOW.arrival.blinks.at(-1)![1] : SHOW.arrival.blinks.some(([from, to]) => age >= from && age < to),
      sink: w?.stage === 'duck' ? w.sink : expected.has(id) ? 1 : coming,
      ...(own && { darts: quiver(c), sway: shakes['quiver'] ? Math.sin(time * 46) * 5 * shakes['quiver']! : 0 }),
    };
  }
  const found = (team: Team): number => [...openings.values()].filter((o) => o.owner === team).length;
  const inAll = (v: View, team: Team): number => (v.first === team ? WORD_GAME.board.first : WORD_GAME.board.second);

  function tower(ctx: Ctx, c: Client, side: Side, walking: ReturnType<typeof walkNow>, chair = false): void {
    const v = c.view!;
    const team = teamOf(side);
    const rival = v.rival === team;
    const rows = rival ? [[0, 1, 2]] : rowsFor(c, team);
    const sitters: Sitter[][] = rows.length
      ? rows.map((row) => row.map((id) => (rival ? { name: figure(null, id, team), empty: true } : sitter(c, id, side, walking))))
      : [[{ name: figure(null, 0, team), empty: true }]];
    stand(ctx, side, TOWER.x[side], sitters, found(team), inAll(v, team));
    ledge(ctx, side, TOWER.x[side], LEDGE_Y + lowered(sitters.length));
    const free = rise === null ? placeOf(TOWER.x[side], rows, 0) : null;
    if (free && !rival && maySit(c, team)) freeChair(ctx, free, time, chair);
    if (!rival && rise === null) for (const id of rows.flat()) {
      const seat = id && !ghosts.has(id) && v.walk?.by !== id ? placeOf(TOWER.x[side], rows, id) : null;
      if (seat) streakAtDesk(ctx, streakOf(c, id), seat, time);
    }
    if (rise === null) dressed?.(ctx, team);
    if (rival) {
      const p = plateOf(2, seatAt(TOWER.x[side], 2, 1, 3), 3);
      box(ctx, p.x + p.w / 2 - 74, p.y - 1.5, 148, p.h + 3, 5, 'rgba(0, 0, 0, 0.55)');
      box(ctx, p.x + p.w / 2 - 72, p.y, 144, p.h, 4, '#120f1c');
      write(ctx, RIVAL_NAME, p.x + p.w / 2, p.y + 10.8, { size: 14.6, fill: TINT[side], align: 'center', weight: 700, family: SANS, maxWidth: 136 });
    }
  }

  function boothOf(ctx: Ctx, c: Client, side: Side, marks: Marks = NO_MARKS): void {
    const v = c.view!;
    const team = teamOf(side);
    const y = boothY(c, side);
    const x = TOWER.x[side];
    const rival = v.rival === team;
    const id = teller(v, team);
    const who = rival || id === null ? null : whoIs(c, id);
    const of = { side, name: rival ? RIVAL_NAME : '' };
    if (rise !== null) { booth(ctx, who, x, y, BOOTH.w, BOOTH.h, 'happy', { lift: blindsUp(risen()), time: risen(), of, calm }); return; }
    const fill = fillOf(v, team);
    const water = wet[side];
    const look = { calm, level: water.now, pours: time >= pourAt[side] && water.to > water.now + 0.002, fill, of, arrived: Math.max(0, Math.min(1, (time - catAt[side]) / 0.7)) };
    if (who === null) {
      // Nobody in it: no blind, and if the microphone hangs, there it is
      booth(ctx, null, x, y, BOOTH.w, BOOTH.h, 'calm', { ...look, lift: 1, time });
      if (!rival) microphone(ctx, x, y, time, marks.mic === team, !v.over && mayTake(c, team));
      return;
    }
    const ends = showsEnd() && v.over!.why !== 'cat' && v.over!.winner !== null;
    const r: (Reel & { age: number }) | null = ends ? { age: 9, tape: [], live: v.over!.winner === team ? 'happy' : 'hides' } : reels[side];
    const says = !ends && act?.t === 'clue' && act.team === team;
    const own = marks.stands?.team === team ? marks.stands : null;
    if (!r && !says) { booth(ctx, who, x, y, BOOTH.w, BOOTH.h, own ? POSE_MOODS[own.pose] ?? 'calm' : 'calm', { ...look, time, lift: own?.lift ?? 0 }); return; }
    const t = act?.age ?? 0;
    // At the end they come down once more, for whoever told goes to the desks behind them
    const opens = ends ? 1 - smooth((overFor - FREE + 0.3) / 0.3) : says ? tellLift(t) : reelLift(r!.age, reelLength(r!));
    const lift = own && (!says || t > TELLS.turned) ? Math.max(opens, own.lift) : opens;
    const past = says || !r || ends ? null : reelTape(r, r.age);
    const tape = past !== null;
    if (lift > 0.1) softGlow(ctx, x, y + 68, 170, [255, 226, 170], 0.5 * lift);
    booth(ctx, who, x, y, BOOTH.w, BOOTH.h, says ? 'says' : past ?? r!.live, { ...look, lift, tape, time: tape ? time * 1.5 : time });
  }
  function boothAndStreak(ctx: Ctx, c: Client, side: Side, marks: Marks): void {
    boothOf(ctx, c, side, marks);
    const id = c.view!.rival === teamOf(side) ? null : teller(c.view!, teamOf(side));
    if (id !== null) streakAtBooth(ctx, streakOf(c, id), side, TOWER.x[side], boothY(c, side), time);
  }
  /** What the booth of a team fills with: settled by the server with its first wrong word. */
  const fillOf = (v: View, team: Team): Fill => (FILLS.find((f) => f === v.shelf[team].fill) ?? 'water');

  function board(ctx: Ctx, c: Client, marks: Marks): void {
    const v = c.view!;
    const last = act?.t === 'open' && act.said ? act.open : null;
    const lucky = (last && last.owner === last.team) || (showsEnd() && v.over!.winner !== null && v.over!.winner === v.you.team);
    frame(ctx, lucky ? time : 0, WOOD);
    marks.under?.(ctx);
    const need = v.need;
    const waiting = new Map<number, Opened>();
    for (const a of [act, ...queue]) if (a?.t === 'open' && !(a === act && act.said)) waiting.set(a.open.card, a.open);
    const named = (i: number): readonly Id[] => waiting.get(i)?.darts ?? dartsOn(c, i);
    const looks: CardLook[] = [];
    v.words.forEach((word, i) => {
      const { x, y } = cardAt(i);
      const at = turnedAt.get(i);
      const turn = at === undefined ? 1 : (time - at) / SHOW.flip;
      const known = state(i);
      const left = !known && showsEnd() && v.cards[i] ? stateOf(v.cards[i]!) : undefined;
      const seen = turn < 0.5 ? undefined : known;
      const held = marks.held?.on === i ? marks.held : null;
      const hush = act?.t === 'open' && !act.said && act.open.card === i ? act.age : 0;
      const ready = v.phase === 'guess' && !known && !v.over && dartsOn(c, i).length >= need && named(i).filter((n) => (landed.get(key(i, n)) ?? 0) <= time).length >= need;
      const look: CardLook = {
        held: held?.fill ?? 0, ring: held && !held.ready ? '#ff7a5c' : GOLD,
        up: marks.may && marks.over === i && !held && !known ? 1 : 0,
        open: turn < 1 ? Math.max(0.04, Math.abs(Math.cos(Math.PI * smooth(turn)))) : 1,
        press: at === undefined ? 1 : Math.max(0, Math.min(1, (time - at - SHOW.flip) / PRESS)),
        ready: ready ? 0.5 + 0.5 * Math.sin(time * 3.4) || 0.01 : 0,
        call: lit[i] ? Math.min(1, lit[i]! * 3) : 0,
        shake: shakes[`${i}`] ? Math.sin(time * 46) * 5 * shakes[`${i}`]! : hush ? Math.sin(time * 38) * 1.3 * hush : 0,
      };
      looks[i] = look;
      // At the end what is left stays out of the wall, and says whose it was
      if (left) drawCard(ctx, word, x, y, undefined, { ...look, key: left, shown: Math.min(1, (overFor - 0.8) / 0.4) });
      else if (seen === undefined && marks.face) marks.face(ctx, i, word, { x, y }, look);
      else drawCard(ctx, word, x, y, seen, look);
    });
    v.words.forEach((_, i) => {
      if (turnedAt.has(i) || showsEnd()) return;
      const { x, y } = cardAt(i);
      onTile(ctx, x, y, looks[i]!, () => pinsOn(ctx, c, i, named(i), marks));
    });
  }
  function pinsOn(ctx: Ctx, c: Client, on: Target, names: readonly Id[], marks: Marks): void {
    const at = (k: number, n: number): Point => (on === 'bell' ? bellPin(k, n) : pinAt(spot(on), k, n));
    // Our own is drawn last, over its neighbours
    for (const id of [...names].sort((a, b) => Number(a === c.me) - Number(b === c.me))) {
      const age = time - (landed.get(key(on, id)) ?? 0);
      if (age < 0) continue;
      pin(ctx, whoIs(c, id), at(names.indexOf(id), names.length), age < 0.7 ? Math.sin(age * 34) * 0.55 * (1 - age / 0.7) ** 2 : 0, 1, id === c.me);
    }
    // Where our own would be
    if (marks.may && marks.over === on && !marks.held && !names.includes(c.me) && quiver(c) > 0 && (on !== 'bell' || used(c) > 0)) pin(ctx, whoIs(c, c.me), at(names.length, names.length + 1), 0, 0.45, true);
  }

  function signboard(ctx: Ctx, c: Client): void {
    const v = c.view!;
    if (rise !== null) { if (risen() >= WORDS_UP) clueBoard(ctx, sideOf(v.turn), '', 0, 0, { turn: 0 }); return; }
    if (showsEnd() && v.over!.why !== 'cat') { result(ctx, v, easeOut((overFor - 0.8) / 0.35)); return; }
    if (act?.t === 'rung') { headline(ctx, sideOf(act.team), 'Süre doldu.', 1); return; }
    if (caption) { verdict(ctx, caption.side, caption.who, caption.text, easeOut(caption.t / 0.35)); return; }
    // The turn of the imaginary rival looks like no turn of ours
    const reaching = act?.t === 'open' && act.open.team === v.rival;
    if (reaching) { headline(ctx, sideOf(v.rival!), 'Hayali Rakip oynuyor', 1); return; }
    const telling = act?.t === 'clue' ? act : null;
    // Nobody is left who could guess for the side whose turn it is
    const theirs = desk(v, v.turn);
    if (!telling && !act && !queue.length && !v.over && v.phase !== 'rival' && theirs.length && theirs.every((id) => !v.people[id]!.here)) {
      headline(ctx, sideOf(v.turn), 'Tahmin edecek kimse yok,', 1, `${nameOf(c, theirs[0]!)} bekleniyor.`);
      return;
    }
    const thinks = !telling && !act && !queue.length && !v.over && (v.phase === 'clue' || v.phase === 'rival');
    if (thinks) {
      const id = teller(v, v.turn);
      if (id === null) headline(ctx, sideOf(v.turn), 'Mikrofon boşta', 1);
      else if (v.phase === 'rival') headline(ctx, sideOf(v.rival!), v.you.role === 'narrator' ? 'Rakibe bir kart ver' : 'Hayali Rakip oynuyor', 1);
      else headline(ctx, sideOf(v.turn), id === c.me ? 'Sıra sende' : `${nameOf(c, id)} düşünüyor`, 1);
      return;
    }
    if (!sign) { clueBoard(ctx, sideOf(v.turn), '', 0, 0, { turn: 0 }); return; }
    const extra = !telling && sign.used === sign.number && v.phase === 'guess' ? 0.5 + 0.5 * Math.sin(time * 5) : 0;
    clueBoard(ctx, sideOf(sign.team), sign.word, sign.number, sign.used, { turn: telling ? (telling.age - TELLS.lands) / (TELLS.turned - TELLS.lands) : 1, extra });
  }

  /** The result on the sign, and for a moment what the building has to say. */
  function result(ctx: Ctx, v: View, s: number): void {
    const line = saying(v);
    headline(ctx, sideOf(v.over!.winner ?? v.turn), line ?? resultText(v), line ? easeOut(saidFor / 0.3) : s);
  }

  /** `at`: where they look when nothing else takes their eyes. `wide`: a card is being opened. */
  function audience(ctx: Ctx, at: number, wide: boolean): void {
    const clamp = (v: number): number => Math.max(-0.85, Math.min(0.85, v));
    owlsNow.forEach((now, i) => {
      const x = W / 2 + STAGE.owls.at[i]!;
      const there = clamp((at - x) / 260);
      // Slowly to the side the walker did not come from
      let turn = now.look === 'away' ? there + ((cameFrom === 'blue' ? 0.85 : -0.85) - there) * Math.min(1, now.age / 700) : there;
      // The outermost owl on their side looks up at whoever has just come
      const came = i === 0 ? 'blue' : i === OWLS - 1 ? 'red' : null;
      if (came && now.look === 'free' && [...arrivals.keys()].some((id) => sinceCame(id) < SHOW.arrival.looks && seenView?.people[id]?.team === came)) turn = came === 'blue' ? -0.85 : 0.85;
      drawOwlNow(ctx, i, x, STAGE.owls.y, STAGE.owls.k, now, { turn, wide });
    });
    applause(ctx, W / 2, STAGE.applause, 1, since('clap', SHOW.answer.clap) >= 0 || (owlsNow.some((o) => o.pose === 'clap') && (time * 4) % 1 < 0.75));
  }
  const shelfNames = (ctx: Ctx, c: Client): void => { if (c.room) perches(ctx, watchers(c.room, c.view!), c.me); };
  /** Every face that has landed on a jar, and the jar that rattles or hops. */
  function shelfAt(ctx: Ctx, c: Client, marks: Marks): void {
    const v = c.view!;
    const booth = wishedBooth(v);
    if (!booth || swap <= SWAP.bell) return;
    const votes = Object.fromEntries(FILLS.map((f) => [f, [] as Who[]])) as Record<Fill, Who[]>;
    for (const [id, fill] of Object.entries(wishes(c))) if ((wishLanded.get(Number(id)) ?? 0) <= time) votes[fill].push(whoIs(c, Number(id)));
    const barred = v.shelf[booth].barred;
    const free = ([2, 1, 3, 0, 4] as const).map((i) => FILLS[i]!).find((f) => !barred.includes(f))!;
    const rattled = FILLS.find((f) => shakes[`jar:${f}`]);
    // Nobody has wished for a while: one of them hops once, and with less motion it just stands raised
    const hop = idle > HOP.after && wanted ? (calm ? 5 : idle - HOP.after < HOP.lasts ? hopOf(idle - HOP.after) : 0) : 0;
    const move = rattled ? { of: rattled, turn: Math.sin(time * 38) * 0.17 * shakes[`jar:${rattled}`]! } : hop ? { of: free, lift: hop } : null;
    ctx.save();
    ctx.translate(shelfX(waiter, swap), SHELF.y);
    ctx.scale(SHELF.k, SHELF.k);
    jarShelf(ctx, 0, 0, { votes, barred, over: marks.jar ?? null, time: calm ? 0 : time, gone: leaving?.fill ?? (full[booth] ? fillOf(v, booth) : null), move });
    ctx.restore();
  }
  /** The chosen jar on its way up to the booth it was wished for: it dips, goes, and is small when it gets there. */
  function jarLeaves(ctx: Ctx, c: Client): void {
    if (!leaving) return;
    const t = leaving.t / LEAVE;
    const u = t * t * (2.4 * t - 1.4);
    const side = sideOf(leaving.booth);
    const from = jarPoint(waiter, leaving.fill);
    const to = { x: TOWER.x[side], y: boothY(c, side) + BOOTH.h * 0.6 };
    ctx.save();
    ctx.globalAlpha = Math.min(1, (1 - t) * 4);
    ctx.translate(from.x + (to.x - from.x) * Math.max(0, u), from.y + 2 + (to.y - from.y) * u);
    ctx.scale(SHELF.k * (1 - 0.35 * t), SHELF.k * (1 - 0.35 * t));
    jar(ctx, leaving.fill, 0, 0, { up: 1, time });
    ctx.restore();
  }
  function bellAt(ctx: Ctx, c: Client, marks: Marks): void {
    const v = c.view!;
    const down = Math.max(bellDrop(swap), cleared * SWAP.deep);
    if (down >= SWAP.deep) return;
    // Dull until a guess has been seen to open
    const usable = v.phase === 'guess' && !v.over && used(c) > 0;
    const ready = usable && !v.walk;
    const done = ready && dartsOn(c, 'bell').length >= v.need;
    const pulse = 0.5 + 0.5 * Math.sin(time * 4);
    if (ready && !swap) softGlow(ctx, BELL.x, BELL.y - 8, done ? 52 : 34, [255, 214, 130], done ? 0.5 + 0.5 * pulse : marks.over === 'bell' ? 0.8 : 0.35);
    ctx.save();
    ctx.translate(0, down);
    if (shakes['bell']) ctx.translate(Math.sin(time * 46) * 4 * shakes['bell']!, 0);
    bellStand(ctx, BELL.x, BELL.y, !usable);
    ctx.restore();
    if (swap || cleared) return;
    if (marks.held?.on === 'bell' && marks.held.fill > 0) bellRing(ctx, BELL.x, BELL.y, marks.held.fill, 1);
    pinsOn(ctx, c, 'bell', dartsOn(c, 'bell'), marks);
  }

  function alone(ctx: Ctx, c: Client, walking: ReturnType<typeof walkNow>): void {
    const v = c.view!;
    const wrongsOf = (id: Id): number => [...openings.values()].filter((o) => o.by === id && o.alone && o.owner !== o.team).length;
    const shadesOf = (id: Id): boolean => [...openings.values()].some((o) => o.by === id && o.alone && o.owner === o.team);
    const hits = (ids: readonly Id[]) => ids.map((by) => ({ who: whoIs(c, by), own: by === c.me }));
    // Those who are still out first, and whoever is on the way over them
    for (const g of ghosts.values()) {
      if (v.walk?.by === g.id) continue;
      const mirror = g.team === 'red';
      const slapping = g.stage === 'waits' && !!g.slapAt && time >= g.slapAt;
      drawAlone(ctx, {
        who: whoIs(c, g.id), x: g.x, lane: LANE, stage: g.stage, dir: g.stage === 'home' ? (mirror ? 1 : -1) : mirror ? -1 : 1, mirror, stride: g.stride, t: g.t, time, low: 0,
        card: spot(g.card), hushed: act?.t === 'open' && !act.said, right: g.stage === 'waits' ? g.right : null,
        // The newest paper is not on their back before it has been slapped there
        wrongs: wrongsOf(g.id) - (g.stage === 'waits' && g.slapAt && !slapping ? 1 : 0), slap: slapping ? 1 + 1.6 * (1 - easeOut((time - g.slapAt) / 0.18)) : 0,
        shades: shadesOf(g.id), hits: hits(g.hits),
      });
    }
    if (walking && walking.stage !== 'duck') {
      drawAlone(ctx, {
        who: whoIs(c, walking.id), x: walking.x, lane: LANE, stage: walking.stage, dir: walking.dir, mirror: walking.mirror, stride, t: walking.t, time, reel, low: walking.low,
        cone: walking.cone, card: spot(walking.card), hushed: false, right: null, wrongs: wrongsOf(walking.id), slap: 0, shades: shadesOf(walking.id), hits: hits(walking.hits),
      });
    }
  }

  function resultText(v: View): string {
    const o = v.over!;
    if (o.why === 'broken' || o.winner === null) return 'YAYIN YARIDA KALDI';
    if (v.you.team === null) return `KAZANAN: ${o.winner === 'blue' ? 'MAVİ' : 'KIRMIZI'}`;
    return o.winner === v.you.team ? LINES.won : LINES.lost;
  }

  function arrival(ctx: Ctx, c: Client, marks: Marks, now: number): void {
    const v = c.view!;
    const t = risen();
    signboard(ctx, c);
    glass(ctx, c, now);
    frame(ctx, 0, WOOD);
    marks.under?.(ctx);
    v.words.forEach((word, i) => {
      const s = turned(t, i % 5, Math.floor(i / 5));
      const open = Math.max(0.04, Math.abs(Math.cos(Math.PI * s)));
      if (s < 0.5) place(ctx, i, open);
      else { const { x, y } = cardAt(i); drawCard(ctx, word, x, y, undefined, { open }); }
    });
    catOnBoard(ctx);
    for (const side of SIDES) {
      const x = TOWER.x[side];
      // The whole tower is under the floor at first, up to the roof of its booth
      const depth = FLOOR - (boothY(c, side) - 7) + 6;
      softGlow(ctx, x, FLOOR, 170, [255, 207, 107], 0.5 * shafts(t));
      rising(ctx, x, FLOOR, TINT[side], sunk(side, t, depth), () => { tower(ctx, c, side, null); boothOf(ctx, c, side); }, shafts(t));
    }
    audience(ctx, TOWER.x[t < RISE_ENDS.up ? 'up' : t < BLINDS ? 'down' : 'up'], true);
    bellStand(ctx, BELL.x, BELL.y);
  }

  function draw(ctx: Ctx, c: Client, now: number, marks: Marks = NO_MARKS): void {
    if (rise !== null) { arrival(ctx, c, marks, now); return; }
    const walking = walkNow(c, now);
    // Whoever is on their way goes by what the room says; all the rest by what has been seen
    const live = c;
    c = shown(c);
    const v = c.view!;
    const playing = (v.phase === 'rival' && !unsaid()) || (act?.t === 'open' && act.open.team === v.rival) ? v.rival : v.turn;
    const bright = (side: Side): number => (teamOf(side) === playing ? 0.42 + 0.4 * nudged * Math.abs(Math.sin(time * 12)) : 0.12);
    beams(ctx, floors(c), { up: bright('up'), down: bright('down') });
    signboard(ctx, c);
    glass(ctx, c, now);
    // The light that goes to the other tower runs along the floor, behind the board: no word is washed out
    if (sweep) softGlow(ctx, sweep.from + (sweep.to - sweep.from) * smooth(sweep.t), FLOOR + 14, 260, [255, 226, 170], Math.sin(Math.PI * sweep.t));
    board(ctx, c, marks);
    for (const side of SIDES) tower(ctx, c, side, walking, marks.chair === teamOf(side));
    const hushing = act?.t === 'open' && !act.said && act.open.team !== v.rival ? act : null;
    const beside = walking?.x ?? [...ghosts.values()].find((g) => g.stage === 'waits')?.x ?? null;
    // Not let go to the owls: the shelf shakes its head, and our own seat lights up once
    const kept = since('kept', KEPT);
    const mine = kept >= 0 ? seatOf(c, c.me) : null;
    // A wide light and a bright one inside it: one alone is lost against a lit tower
    if (mine) for (const r of [120, 70]) softGlow(ctx, mine.seat.x, mine.seat.y - 40 * mine.seat.k, r * mine.seat.k, [255, 236, 180], 0.65 * Math.sin(Math.PI * kept));
    ctx.save();
    if (shakes['shelf']) { ctx.translate(Math.sin(time * 46) * 6 * shakes['shelf']!, 0); owlShelf(ctx); }
    audience(ctx, hushing ? spot(hushing.open.card).x : beside ?? W / 2, !!hushing);
    shelfNames(ctx, c);
    ctx.restore();
    bellAt(ctx, c, marks);
    shelfAt(ctx, c, marks);
    // Full dark for the first card of a turn and for whoever walks alone; the others in the same turn get a third of it
    if (hushing) hushVeil(ctx, spot(hushing.open.card), smooth(hushing.age / 0.3) * (used(c) === 0 || hushing.open.alone ? 1 : 1 / 3), beside === null ? null : { x: beside, y: LANE });
    alone(ctx, live, walking);
    boothAndStreak(ctx, c, 'down', marks);
    boothAndStreak(ctx, c, 'up', marks);
    hurries(ctx, c, now);
    if (act?.t === 'clue') clueFlight(ctx, sideOf(act.team), act.word, act.number, boothY(c, sideOf(act.team)), act.age);
    jarLeaves(ctx, c);
    for (const f of flying) if (f.t >= 0) { ctx.save(); if (f.fades) ctx.globalAlpha = 1 - f.t; dart(ctx, f.who, f.path, f.t, f.by === c.me, f.tint); ctx.restore(); }
    handfuls(ctx, c);
    const last = act?.t === 'open' && act.said ? act.open : null;
    if (last && last.owner === last.team) drawConfetti(ctx, W, H, 46, 8, 3 + act!.age);
  }
  /** What stays when everybody has got their seat back: how it ended, and every word as it was. */
  function last(ctx: Ctx, c: Client): void {
    const v = c.view!;
    // Whoever has only come in now has not seen it end
    [overFor, ended] = [Math.max(overFor, FREE + 1), true];
    result(ctx, v, 1);
    board(ctx, c, NO_MARKS);
  }
  /** Over everything else, once it is over. */
  function ending(ctx: Ctx, c: Client): void {
    const v = c.view;
    if (!v?.over || !showsEnd()) return;
    if (v.over.why === 'cat') {
      catScreen(ctx, time, LINES.cat);
      plate(ctx, saying(v) ?? resultText(v), 600, 34);
    } else if (v.over.winner !== null && (v.you.team === null || v.over.winner === v.you.team)) drawConfetti(ctx, W, H, 90, 9, 3 + overFor);
  }

  /** The team whose booth stands empty under this point. */
  function micAt(c: Client, at: Point): Team | null {
    const v = shown(c).view;
    if (!v || rise !== null) return null;
    for (const side of SIDES) {
      const team = teamOf(side);
      const y = boothY(c, side);
      if (v.rival !== team && teller(v, team) === null && Math.abs(at.x - TOWER.x[side]) < BOOTH.w / 2 && at.y > y && at.y < y + BOOTH.h) return team;
    }
    return null;
  }

  /** The team whose free chair is under this point, if we may take it. */
  function chairAt(c: Client, at: Point): Team | null {
    if (rise !== null) return null;
    for (const side of SIDES) {
      const free = maySit(c, teamOf(side)) ? placeOf(TOWER.x[side], rowsFor(c, teamOf(side)), 0) : null;
      if (free && Math.abs(at.x - free.x) < 34 && at.y > free.y - 82 * free.k && at.y < free.desk + 44) return teamOf(side);
    }
    return null;
  }

  return {
    hear, tick, draw, ending, last, seatOf, walkerAt, spot, micAt,
    /** A game we come into or back to. */
    show: reset,
    /** The towers come up for a new one; also when we were not looking. */
    begin,
    get rising(): boolean { return rise !== null; },
    /** Who the stage still has in front of the board after their walk, whatever the room says. */
    get away(): Id | null { return ghosts.keys().next().value ?? null; },
    /** Who is down on the floor of the stage this frame, and where along it. */
    places(c: Client, now: number): ReadonlyMap<Id, number> {
      const out = new Map<Id, number>();
      const w = walkNow(c, now);
      for (const g of ghosts.values()) out.set(g.id, g.x);
      if (w && w.stage !== 'duck') out.set(w.id, w.x);
      return out;
    },
    /** Something of the game is still being played out: what comes next has to wait for its light. */
    get busy(): boolean { return act !== null || queue.length > 0; },
    /** The upper edge of a team's booth, in its middle. */
    boothAt: (c: Client, team: Team): Point => ({ x: TOWER.x[sideOf(team)], y: boothY(c, sideOf(team)) }),
    skip(): void { rise = null; },
    get endable(): boolean { return overFor > 1.7; },
    /** The towers let everybody go. */
    get free(): boolean { return overFor > FREE && !(lineSeen && saidFor < SAY.lasts); },
    linger,
    chairAt,
    /** The jar that a press would be for: the shelf is there, and our team still has a wish. */
    jarAt: (c: Client, at: Point): Fill | null => { const { view } = shown(c); return swap === 1 && view && mayWish(view) ? jarUnder(waiter, at) : null; },
    /** The bell has left its place, or is on its way: nothing there can be pressed. */
    get bellDown(): boolean { return swap > 0 || cleared > 0; },
    /** The jars are not where a pad would come up. */
    get shelfGone(): boolean { return swap <= SWAP.bell; },
    /** The bell makes room, or comes back. */
    clearFloor(on: boolean): void { clearing = on; },
    dress(fn: (ctx: Ctx, team: Team) => void): void { dressed = fn; },
    /** The same on the desks of a tower that somebody else draws: the waiting room's. */
    dressing(ctx: Ctx, team: Team): void { dressed?.(ctx, team); },
    shake(what: Target | 'quiver' | `jar:${Fill}`): void { shakes[`${what}`] = 1; },
    /** Our team cannot do without us: we stay where we sit. */
    stayPut(): void { shakes['shelf'] = 1; poked['kept'] = real; },
    light(cards: readonly number[]): void { for (const i of cards) lit[i] = 1; },
    used,
    get unsaid(): boolean { return unsaid(); },
    /** 0..1 of the glass while it runs for this team's word; null otherwise. */
    sandFor: (team: Team): number | null => (sand.shown?.team === team && sand.shown.part === 'clue' && level >= 0 ? (act?.t === 'rung' ? 0 : level) : null),
    shown,
    nudge(): void { nudged = 1; },
    /** How the owls look in this frame. */
    get owls(): readonly OwlNow[] { return owlsNow; },
    poke(what: string): void {
      poked[what] = real;
      // On this screen alone: an owl turns to us, or they clap for us
      if (what.startsWith('owl:')) see({ t: 'poke', owl: Number(what.slice(4)) });
      else if (what === 'clap') see({ t: 'clap' });
    },
    pinOf,
    /** True while the walker has a dart coming their way. */
    aimedAt: (): boolean => flying.some((f) => f.aims),
    get time(): number { return time; },
    get real(): number { return real; },
  };
}
export type Stage = ReturnType<typeof createStage>;

/** Owls take the perches from the middle out. */
const PERCHES = [2, 3, 1, 4, 0, 5] as const;
const perchX = (i: number): number => W / 2 + STAGE.owls.at[PERCHES[i]!]!;
/** Where the owl of the `i`th of `n` watchers sits; past the last perch they share it. */
export const perchOf = (i: number): number => perchX(Math.min(i, PERCHES.length - 1));
/** On the edge of the owls' shelf. */
export function shelfPlate(ctx: Ctx, x: number, name: string, bright: boolean): void {
  box(ctx, x - 29, STAGE.shelf.y + 7, 58, 17, 4, bright ? '#fff8e6' : '#120f1c');
  write(ctx, name, x, STAGE.shelf.y + 16.4, { size: 13.5, fill: bright ? INK : '#efe6d0', align: 'center', weight: 700, family: SANS, maxWidth: 54 });
}
/** The names under the owls: who sits out and watches. */
export function perches(ctx: Ctx, people: readonly { readonly id: Id; readonly name: string }[], me: Id): void {
  const more = people.length > PERCHES.length ? people.length - (PERCHES.length - 1) : 0;
  people.slice(0, more ? PERCHES.length - 1 : PERCHES.length).forEach((p, i) => shelfPlate(ctx, perchX(i), p.name, p.id === me));
  if (more) shelfPlate(ctx, perchX(PERCHES.length - 1), `+${more}`, false);
}

/** A free chair that asks to be taken. */
export function freeChair(ctx: Ctx, { x, y, k }: Seat, time: number, over: boolean, hop = 0): void {
  const at = y - 34 * k - hop * 12;
  softGlow(ctx, x, at, 40 + hop * 14, [255, 232, 170], over ? 0.9 : Math.max(hop, 0.35 + 0.15 * Math.sin(time * 3)));
  for (const [ink, more] of [[INK, 3], ['#fff8e6', 0]] as const) for (const [w, h] of [[20, 5], [5, 20]] as const) box(ctx, x - (w + more) / 2, at - (h + more) / 2, w + more, h + more, more ? 3 : 2, ink);
}

/** A microphone that hangs in an empty booth. `calls`: it may be taken by whoever looks, and swings for them. */
export function microphone(ctx: Ctx, x: number, y: number, time: number, over = false, calls = false): void {
  const sway = calls ? Math.sin(time * 2.6) * 9 : Math.sin(time * 1.3) * (over ? 5 : 2);
  ctx.save();
  ctx.translate(x, y + 2);
  ctx.rotate(sway * 0.012);
  if (over || calls) softGlow(ctx, 0, 62, over ? 44 : 52, [255, 224, 150], over ? 0.9 : 0.45 + 0.35 * Math.sin(time * 4));
  ctx.strokeStyle = INK; ctx.lineWidth = 3.4; ctx.beginPath(); ctx.moveTo(0, -4); ctx.bezierCurveTo(8, 14, -8, 28, 0, 44); ctx.stroke();
  mike(ctx, 0, 62, 1);
  ctx.restore();
}
export function mike(ctx: Ctx, x: number, y: number, k: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(k, k);
  box(ctx, -5, -2, 10, 22, 4, INK);
  box(ctx, -3, 0, 6, 18, 2, '#5c5478');
  disc(ctx, 0, -10, 14, 14, INK);
  disc(ctx, 0, -10, 12, 12, '#c9c4da');
  for (let i = -2; i <= 2; i++) { box(ctx, -11, -10 + i * 4.4 - 0.6, 22, 1.2, 0.6, 'rgba(40, 34, 60, 0.55)'); box(ctx, i * 4.4 - 0.6, -21, 1.2, 22, 0.6, 'rgba(40, 34, 60, 0.55)'); }
  disc(ctx, -4, -15, 3, 2.4, 'rgba(255, 255, 255, 0.7)');
  box(ctx, -7, 2, 14, 3, 1.5, GOLD);
  ctx.restore();
}

/** The one canvas: its size, the part that never moves, and where a pointer is in the picture. */
export function createPaper(into: HTMLElement) {
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;touch-action:none;background:#0d0a18';
  into.append(canvas);
  const ctx: Ctx = canvas.getContext('2d', { alpha: false })!;
  let [scale, ox, oy] = [1, 0, 0];
  let still: HTMLCanvasElement | null = null;
  function fit(): void {
    const d = devicePixelRatio || 1;
    [canvas.width, canvas.height] = [Math.round(innerWidth * d), Math.round(innerHeight * d)];
    scale = Math.min(innerWidth / W, innerHeight / H);
    [ox, oy] = [(innerWidth - W * scale) / 2, (innerHeight - H * scale) / 2];
    still = null;
  }
  fit();
  addEventListener('resize', fit);
  return {
    canvas, ctx,
    /** The curtain, the floor and what stands on it. */
    backdrop(): void {
      const d = devicePixelRatio || 1;
      if (!still) {
        still = document.createElement('canvas');
        [still.width, still.height] = [canvas.width, canvas.height];
        const own = still.getContext('2d')!;
        own.fillStyle = '#0d0a18';
        own.fillRect(0, 0, still.width, still.height);
        own.setTransform(scale * d, 0, 0, scale * d, ox * d, oy * d);
        // Who is on air changes: main.ts lights the sign
        liveSet(own, false);
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(still, 0, 0);
      ctx.setTransform(scale * d, 0, 0, scale * d, ox * d, oy * d);
    },
    point: (e: { clientX: number; clientY: number }): Point => ({ x: (e.clientX - ox) / scale, y: (e.clientY - oy) / scale }),
    /** Where a part of the picture is in the window, for what lies on it and is not painted. */
    window: ({ x, y, w, h }: Rect): Rect & { readonly scale: number } => ({ x: ox + x * scale, y: oy + y * scale, w: w * scale, h: h * scale, scale }),
  };
}
export type Paper = ReturnType<typeof createPaper>;

export const cardOf = (at: Point): number | null => {
  for (let i = 0; i < 25; i++) { const c = cardAt(i); if (Math.abs(at.x - c.x) < CARD.w / 2 + 4 && at.y > c.y - 34 && at.y < c.y + CARD.h + 6) return i; }
  return null;
};
