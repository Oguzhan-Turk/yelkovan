import type { Point } from '../engine';
import { HOME_SECRETS } from '../content/home-secrets';
import { secretId, type HomeObjectId } from '../meta/home-secrets';
import type { EarnedBadge } from '../meta/badges';
import { showBadgeNote } from './badge-case';
import {
  DARK_PANES, FISH_DROPS, LIT_PANE, PANE_MIDDLE, PANE_REACH, bowOf, drawBlind, drawBubble, drawCatInWindow, drawCloud, drawConstellation, drawDigger, drawFishAtFeet, drawFlyingMug, drawFullHouse, drawGull, drawHum,
  drawIslandCat, drawLeap, drawLodger, drawOfficeCat, drawOwnStar, drawRay, drawSailor, drawShootingStar, drawSignal, drawSleeper, drawWatchingCat, ease, keeperPose, paneAt, type Lodger, type Pane,
} from './home-art';
import { Chatter, Decks, Leaps, type Dice, type Speaker } from './home-decks';
import {
  BOAT_SECONDS, CAT_AT, HOUSE, KEEPER_AT, PERSON, PUSULA_AT, boatAt, drawMoon, isSky, isSea, lensOf, lotOf, onTheWay, panorama, rideAt, wayAt, type BoatPlace, type Changes, type Composition, type Guest, type Panorama,
} from './panorama';
import { nearest, type Zone } from './places';
import { heldBy } from './scene/character';
import { mix, type Ctx, type Rgb } from './scene/paint';
import { itemAlone } from './kit/alone';
import type { Dress } from './scene/wardrobe';
import { LEAP, RING_MS, drawCaught, drawLeaper, drawRing, drawSplash, flipRock, leapFrom, leapsAboard, onTheWater, swimmerAt, toRowboat, type Leap } from './sea-life';
import type { Sound, SoundName } from './sound';
import { rowboatAt } from './town';

/**
 * The secrets of the home screen (docs/game-design-faz-9.md §9): who is poked, what comes of
 * it, and for how long. Which answer it is comes from home-decks.ts, how it looks from
 * home-art.ts. Nothing on the page says that any of this is here.
 */

/** What the app does for it. */
export interface SecretActions {
  /** Ids of everything found so far, see HOME_SECRET_IDS. */
  readonly found: () => readonly string[];
  /** Writes one down and gives the badges that brings. */
  readonly onFound: (id: string) => readonly EarnedBadge[];
  readonly play: Sound['play'];
}

/** Something that goes on for a while and then either ends or becomes something else. */
interface Act {
  readonly ms: number;
  /** Where in it the picture stands without motion, 0..1. */
  readonly pose: number;
  /** For how long every frame is needed; all of it, if left out. */
  readonly lively?: number;
  readonly next?: string;
  /** Goes on to its end, whoever pokes meanwhile. */
  readonly firm?: true;
}

const ACTS: Readonly<Record<string, Act>> = {
  'officeCat.meow': { ms: 1600, pose: 0.35 },
  'officeCat.stretch': { ms: 2100, pose: 0.5 },
  'officeCat.tail': { ms: 2800, pose: 0.1 },
  'officeCat.aerial': { ms: 2600, pose: 0.5 },
  'officeCat.paw': { ms: 3400, pose: 0.4, firm: true },
  'officeCat.sleep': { ms: 14_000, pose: 0.5, lively: 600 },
  'officeCat.wake': { ms: 1500, pose: 0.1 },
  'officeCat.fish': { ms: 6200, pose: 0.7, firm: true },
  // Had enough: over the roof, down the stairs, and up to the one window with a light in it
  'officeCat.leave': { ms: 2400, pose: 0.3, next: 'officeCat.stairs', firm: true },
  'officeCat.stairs': { ms: 1100, pose: 0, lively: 0, next: 'officeCat.window', firm: true },
  'officeCat.window': { ms: 26_000, pose: 0.5, lively: 700, next: 'officeCat.back', firm: true },
  'officeCat.back': { ms: 2000, pose: 0.6, firm: true },

  'islandCat.lick': { ms: 2600, pose: 0.5 },
  'islandCat.moon': { ms: 2800, pose: 0.5 },
  'islandCat.boat': { ms: 3000, pose: 0.5 },
  'islandCat.step': { ms: 6400, pose: 0.3, firm: true },
  'islandCat.chase': { ms: 4000, pose: 0.4, firm: true },
  // The boat comes for her; they go over to the town and back, and she jumps off again
  'islandCat.aboard': { ms: 3000, pose: 0.9, next: 'islandCat.embark', firm: true },
  'islandCat.embark': { ms: 800, pose: 0.5, next: 'islandCat.sail', firm: true },
  'islandCat.sail': { ms: BOAT_SECONDS * 960, pose: 0.5, lively: 0, next: 'islandCat.land', firm: true },
  'islandCat.land': { ms: 800, pose: 0.9, firm: true },
  // Somebody has found her in the rowing boat
  'islandCat.asleep': { ms: 14_000, pose: 0.5, lively: 0, next: 'islandCat.climb', firm: true },
  'islandCat.leave': { ms: 1500, pose: 0.3, next: 'islandCat.away', firm: true },
  'islandCat.away': { ms: 22_000, pose: 0.5, lively: 0, next: 'islandCat.climb', firm: true },
  'islandCat.climb': { ms: 900, pose: 1, firm: true },

  'keeper.wave': { ms: 1900, pose: 0.4 },
  'keeper.sip': { ms: 2600, pose: 0.5 },
  'keeper.yawn': { ms: 2600, pose: 0.5 },
  'keeper.hop': { ms: 900, pose: 0.25 },
  'keeper.salute': { ms: 2800, pose: 0.4 },
  // He may not leave his post. He may turn his back.
  'keeper.turned': { ms: 20_000, pose: 0.5, lively: 500, firm: true },

  'beam.blink': { ms: 1500, pose: 0.1 },
  'beam.answer': { ms: 1500, pose: 0.3 },
  'beam.spin': { ms: 2600, pose: 0.5 },
  'beam.roof': { ms: 4200, pose: 0.5, firm: true },
  'beam.letter': { ms: 4400, pose: 0.3, firm: true },
  'beam.fog': { ms: 22_000, pose: 0.5, lively: 0, firm: true },

  'moon.phase': { ms: 450, pose: 1 },
  'moon.cloud': { ms: 24_000, pose: 0.5, lively: 0, firm: true },
  'star.falls': { ms: 1100, pose: 0.45 },

  'boat.horn': { ms: 2000, pose: 0.2 },
  'boat.dark': { ms: 12_000, pose: 0.5, lively: 0, firm: true },

  'rowboat.rock': { ms: 2600, pose: 0.1 },
  'rowboat.sleeper': { ms: 14_000, pose: 0.5, lively: 3000, firm: true },
  // To the end of its rope
  'rowboat.drift': { ms: 16_000, pose: 0.5, lively: 1800, firm: true },

  // Something has fallen into the water next to it
  'swell.small': { ms: 1900, pose: 1 },

  'sea.fish': { ms: LEAP.wait + LEAP.up, pose: 0 },
  // It jumps, but not back into the water
  'sea.catch': { ms: LEAP.wait + LEAP.over + LEAP.aboard + LEAP.out, pose: 0, firm: true },
  // What the cat on the roof makes of it, a moment longer than there is something to see
  'gaze.fish': { ms: LEAP.wait + LEAP.up + 650, pose: 0.5 },
  'gaze.catch': { ms: LEAP.wait + LEAP.over + LEAP.aboard + LEAP.out + 650, pose: 0.5 },

  'lot.idea': { ms: 2600, pose: 0.4 },
  'lot.rest': { ms: 16_000, pose: 0.5, lively: 0, firm: true },

  'sky.constellation': { ms: 4200, pose: 0.6 },

  'aerial.land': { ms: 1300, pose: 1, next: 'aerial.sit' },
  'aerial.sit': { ms: 40_000, pose: 0.5, lively: 0, next: 'aerial.fly' },
  'aerial.fly': { ms: 1300, pose: 0.25 },
  'aerial.hum': { ms: 700, pose: 0.9 },

  'windows.building': { ms: 2600, pose: 0.5 },
};

/** Pokes that come sooner than this after the last answer are the same poke, or impatience: nobody would see anything. */
const NOT_BEFORE_MS = 450;
/** How long the one lit window goes out for a press. */
const BLINK_MS = 130;
const DOT_MS = 1100;
/** The dot that has had enough lets the other one shine. */
const DOT_AWAY_MS = 15_000;
const LAMP_MS = 6000;
const MAX_LAMPS = 3;
const BLIND_MS = 25_000;
const GULL_AWAY_MS = 30_000;
const FISH_MS = 26_000;
const BORN_MS = 650;
const STARS_PER_SIGN = 5;
const MAX_OWN_STARS = 25;
/** As many rings are on the water at once. */
const MAX_RINGS = 6;
/** From the rowing boat, in units of the building: where it feels a fish fall, and from where a fish can jump into it. */
const FELT = 26;
const IN_REACH = 70;
/** How far from the dot of the sign a press still means it, in pixels. */
const DOT_REACH = 22;
/** The lot has one thing to say, and says it with every so many answers. */
const IDEA_EVERY = 4;
/** Full, crescent, half, and again. */
const PHASES = [1, -0.55, 0] as const;

const SOUNDS: Readonly<Record<string, readonly [SoundName, number]>> = {
  'officeCat.meow': ['meow', 60], 'officeCat.wake': ['meow', 0], 'officeCat.sleep': ['purr', 250], 'officeCat.stretch': ['purr', 200],
  'islandCat.lick': ['purr', 100], 'boat.horn': ['toot', 0], 'islandCat.aboard': ['toot', 300],
  'beam.blink': ['lamp', 0], 'beam.letter': ['lamp', 0],
  // Not when it jumps, but when it is back
  'sea.fish': ['plop', LEAP.wait + LEAP.up], 'sea.catch': ['plop', LEAP.wait + LEAP.over + LEAP.aboard + LEAP.out],
};
/** Nothing can be said over these: there is nobody there, or it has its mouth full. */
/** What the cat of the island does without leaving her spot. */
const SMALL_TRICKS: readonly string[] = ['lick', 'moon', 'boat'];
const MUTE: readonly string[] = ['officeCat.sleep', 'officeCat.fish', 'officeCat.paw', 'islandCat.chase', 'islandCat.aboard', 'islandCat.step', 'keeper.sip', 'keeper.yawn'];

interface Run { readonly act: string; readonly began: number }
/** Something that answers, and where it is. */
export interface Secret extends Zone {
  readonly id: Exclude<HomeObjectId, 'sky' | 'sea' | 'dot'>;
  readonly pane?: Pane;
}
type Who = Speaker | 'lot';
/** On the water, in pixels. `falls`: something has just gone in there. */
interface Ring extends Point { readonly born: number; readonly falls: boolean }
interface Lamp { readonly pane: Pane; readonly kind: Lodger; readonly began: number }

const samePane = (a: Pane, b: Pane): boolean => a.floor === b.floor && a.house === b.house;
const paneName = ({ house, floor }: Pane): string => `${house}/${floor}`;

export class HomeLife implements Guest {
  private actions: SecretActions = { found: () => [], onFound: () => [], play: () => {} };
  private readonly decks: Decks;
  private readonly chatter: Chatter;
  private readonly leaps: Leaps;
  private readonly runs = new Map<string, Run>();
  private lamps: Lamp[] = [];
  private readonly blinds = new Map<string, { readonly pane: Pane; readonly began: number }>();
  private phase = 0;
  private darkUntil = -Infinity;
  private fishFrom = Infinity;
  private gullsFrom = -Infinity;
  /** What the player has put in the sky, as shares of the picture. */
  private stars: { readonly x: number; readonly y: number; readonly born: number }[] = [];
  private rings: Ring[] = [];
  /** The way of the last fish; when it goes into the boat, also the one out of it. */
  private leap: { readonly into: Leap; readonly out: Leap | null } | null = null;
  private twinkled = { i: -1, at: -Infinity };
  private seen: { readonly c: Composition; readonly count: number; readonly stars: readonly (Point & { readonly i: number; readonly born: number })[] } | null = null;
  private said: { readonly who: Who; readonly text: string; readonly at: number; readonly ms: number } | null = null;
  private boatAhead = 0;
  /** Where the boat was when it was sent for the cat. */
  private boatFrom = 0;
  private ideas = 0;
  private dress: Dress = { hoodie: '#6fb7ff' };
  private page: HTMLElement | null = null;
  private sign: HTMLElement | null = null;
  private dotOffUntil = -Infinity;
  private dotAwayUntil = -Infinity;

  constructor(private readonly picture: Pick<Panorama, 'wake' | 'composition' | 'canvas'>, private readonly dice: Dice = () => Math.random(), private readonly now: () => number = () => performance.now()) {
    const found = (): readonly string[] => this.actions.found();
    this.decks = new Decks(dice, found);
    this.leaps = new Leaps(dice);
    this.chatter = new Chatter(dice, found);
  }

  /** A new page shows the picture. */
  attach(page: HTMLElement, sign: HTMLElement, dress: Dress, actions: SecretActions): void {
    Object.assign(this, { page, sign, dress, actions });
    // Not on the sign itself: a finger that lands next to something with a listener is moved onto it
    page.addEventListener('mousedown', (e) => { if (this.isDot(e)) e.preventDefault(); });
    page.addEventListener('click', (e) => { if (this.isDot(e)) this.pokeDot(); });
    this.showSign();
  }

  setDress(dress: Dress): void {
    this.dress = dress;
  }

  // --- What is where ---------------------------------------------------------------------

  /** What is going on with something right now; follows it from one act to the next. */
  private running(what: string, at: number): Run | null {
    let run = this.runs.get(what) ?? null;
    while (run) {
      const { ms, next }: Act = ACTS[run.act]!;
      if (at < run.began + ms) return run;
      run = next ? { act: next, began: run.began + ms } : null;
      if (run) this.runs.set(what, run);
      else this.runs.delete(what);
    }
    return null;
  }

  /** The act without the name of whoever does it, and how far it is. */
  private progress(what: string, at: number, calm: boolean): { readonly act: string | null; readonly t: number } {
    const run = this.running(what, at);
    if (!run) return { act: null, t: 0 };
    const { ms, pose } = ACTS[run.act]!;
    return { act: run.act.split('.')[1]!, t: calm ? pose : Math.max(0, (at - run.began) / ms) };
  }

  /** Everything that would answer right now, and where it is drawn; how generously it is met is up to `nearest`. */
  secrets(at = this.now()): Secret[] {
    const c = this.picture.composition;
    if (!c) return [];
    const { house: { x, y, u }, tower, moon } = c;
    const cat = this.progress('officeCat', at, false).act;
    const pusula = this.progress('islandCat', at, false).act;
    const isOut = (act: string | null): boolean => act !== null && ['leave', 'stairs', 'window', 'back', 'aboard', 'embark', 'sail', 'land', 'asleep', 'away', 'climb'].includes(act);
    const pane = (p: Point): Zone => ({ x: x + p.x * u, y: y + (p.y + PANE_MIDDLE) * u, w: PANE_REACH * u, h: PANE_REACH * u });
    const boat = pusula === 'aboard' ? null : boatAt(c, at / 1000 + this.boatAhead, false);
    const row = rowboatAt(c.quay / u);
    const lot = lotOf(c);
    const lens = tower && lensOf(tower);
    // The two on the roof reach down to its edge, and no further: below it is the office
    const onRoof = (at: Point, half: number, tall: number): Zone => {
      const foot = -HOUSE.wall - at.y;
      return { x: x + at.x * u, y: y + (at.y + (foot - tall) / 2) * u, w: half * u, h: ((tall + foot) / 2) * u };
    };
    return [
      ...(isOut(cat) ? [] : [{ id: 'officeCat', ...onRoof(CAT_AT, 3.2 * PERSON, 7.8 * PERSON) } as const]),
      ...(tower && !isOut(pusula) ? [{ id: 'islandCat', x: tower.x + PUSULA_AT.x * tower.u, y: tower.y + (PUSULA_AT.y - 2) * tower.u, w: 1.8 * tower.u, h: 2.3 * tower.u } as const] : []),
      { id: 'keeper', ...onRoof(KEEPER_AT, 5 * PERSON, 18.5 * PERSON) },
      { id: 'aerial', x: x - 18.85 * u, y: y - (HOUSE.wall + 11) * u, w: 2.9 * u, h: 8 * u },
      { id: 'litWindow', ...pane(LIT_PANE) },
      ...DARK_PANES.map((p) => ({ id: 'darkWindows', pane: p, ...pane(paneAt(p)) }) as const),
      { id: 'rowboat', x: x + row.x * u, y: y + (row.y - 1) * u, w: 6.4 * u, h: 2.6 * u },
      { id: 'lot', x: lot.x, y: lot.y - 5.5 * lot.size, w: lot.half, h: 7 * lot.size },
      // Behind the tower it is out of reach
      ...(boat && tower && Math.abs(boat.x - tower.x) > 7 * tower.u ? [{ id: 'boat', x: boat.x, y: boat.y - boat.size, w: 3 * boat.size, h: 2.6 * boat.size } as const] : []),
      ...(lens ? [{ id: 'beam', x: lens.x, y: lens.y - tower.u * 1.4, w: 3.8 * tower.u, h: 4.2 * tower.u } as const] : []),
      // Whoever knocks below is answered above
      ...(tower ? [{ id: 'beam', x: tower.x, y: tower.y - 10 * tower.u, w: 5.6 * tower.u, h: 11 * tower.u } as const] : []),
      ...(moon.r > 0 ? [{ id: 'moon', x: moon.x, y: moon.y, w: moon.r, h: moon.r } as const] : []),
    ];
  }

  /** How much of the moon is lit, as in `Changes`: it stays as the player has left it. */
  get moon(): number {
    return PHASES[this.phase]!;
  }

  // --- Poking ------------------------------------------------------------------------------

  /** Somebody has touched the picture at (x, y), where nothing else is that can be pressed. */
  poke(x: number, y: number): void {
    const c = this.picture.composition;
    if (!c) return;
    const at = this.now();
    const secret = nearest(this.secrets(at), x, y);
    if (!secret) {
      if (isSky(c, x, y)) this.pokeSky(c, x, y, at);
      else if (isSea(c, x, y)) this.pokeSea(c, { x, y }, at);
    } else {
      switch (secret.id) {
        case 'officeCat': this.pokeOfficeCat(at); break;
        case 'litWindow': this.pokeLitWindow(at); break;
        case 'darkWindows': this.pokeWindow(secret.pane!, at); break;
        case 'aerial': this.pokeAerial(at); break;
        case 'moon': this.pokeMoon(at); break;
        case 'rowboat': this.pokeRowboat(at); break;
        case 'lot': this.pokeLot(); break;
        default: this.pokeLiving(secret.id, at);
      }
    }
    this.picture.wake();
  }

  /** Whether something is in the middle of an act that may not be cut short, or has only just begun one. */
  private isHeld(what: string, at: number): boolean {
    const run = this.running(what, at);
    return run !== null && (ACTS[run.act]!.firm === true || at - run.began < Math.min(NOT_BEFORE_MS, ACTS[run.act]!.ms));
  }

  private begin(what: string, act: string, at: number): void {
    this.runs.set(what, { act, began: at });
    const sound = SOUNDS[act];
    // Whoever has gone indoors meanwhile does not hear it
    if (sound) this.later(sound[1], () => this.page?.isConnected && this.actions.play(sound[0]));
    this.wakeAfter(act);
  }

  /** Without motion nobody asks for the next picture, so every change has to. */
  private wakeAfter(act: string): void {
    let wait = 0;
    for (let next: string | undefined = act; next; next = ACTS[next]!.next) this.later((wait += ACTS[next]!.ms), () => {});
  }

  private later(ms: number, act: () => void): void {
    setTimeout(() => {
      act();
      this.picture.wake();
    }, ms);
  }

  private find(object: HomeObjectId, reaction: string): void {
    const earned = this.actions.onFound(secretId(object, reaction));
    if (this.page) showBadgeNote(this.page, earned);
  }

  private speak(who: Speaker, act: string, at: number): void {
    this.say(who, this.chatter.line(who, MUTE.includes(act)), at);
  }

  private say(who: Who, text: string | null, at: number): void {
    if (text === null) {
      if (this.said?.who === who) this.said = null;
      return;
    }
    this.said = { who, text, at, ms: 1500 + text.length * 55 };
    this.later(this.said.ms, () => {});
  }

  /** The cat of the island, the watchkeeper, the lamp and the boat: one answer after the other. */
  private pokeLiving(id: 'islandCat' | 'keeper' | 'beam' | 'boat', at: number): void {
    if (this.isHeld(id, at) || (id === 'keeper' && this.isWithCat(at))) return;
    const answer = this.decks.poke(id, at);
    if (answer.kind === 'bored') {
      this.begin(id, { islandCat: 'islandCat.leave', keeper: 'keeper.turned', beam: 'beam.fog', boat: 'boat.dark' }[id], at);
      return;
    }
    const act = secretId(id, answer.id);
    this.begin(id, act, at);
    if (act === 'islandCat.aboard') this.sendBoat(at);
    if (id === 'islandCat' || id === 'keeper') this.speak(id, act, at);
    if (act === 'keeper.salute') this.answerWithLight(900);
    if (act === 'boat.horn') this.answerWithLight(1100);
    this.find(id, answer.id);
  }

  /** The boat hurries to the island, and has just arrived there when she jumps. */
  private sendBoat(at: number): void {
    this.boatFrom = wayAt(rideAt(at / 1000 + this.boatAhead)).way;
    const then = at / 1000 + ACTS['islandCat.aboard']!.ms / 1000;
    this.boatAhead = (0.5 - rideAt(then)) * BOAT_SECONDS;
  }

  private pokeRowboat(at: number): void {
    if (this.isHeld('rowboat', at) || this.isInTheAir('sea.catch', at)) return;
    const answer = this.decks.poke('rowboat', at, { can: () => this.running('islandCat', at) === null });
    if (answer.kind === 'bored') return this.begin('rowboat', 'rowboat.drift', at);
    this.begin('rowboat', secretId('rowboat', answer.id), at);
    // So that is where she is
    if (answer.id === 'sleeper') this.begin('islandCat', 'islandCat.asleep', at);
    this.find('rowboat', answer.id);
  }

  /** Also from its sign, which is a button. Gives what is said, for those who do not see it. */
  pokeLot(): string | null {
    const at = this.now();
    if (this.isHeld('lot', at)) return null;
    if (this.decks.poke('lot', at).kind === 'bored') {
      this.begin('lot', 'lot.rest', at);
      return null;
    }
    this.begin('lot', 'lot.idea', at);
    const line = this.ideas++ % IDEA_EVERY === 0 ? HOME_SECRETS.lot : null;
    this.say('lot', line, at);
    this.find('lot', 'idea');
    this.picture.wake();
    return line;
  }

  private answerWithLight(ms: number): void {
    this.later(ms, () => {
      if (!this.running('beam', this.now())) this.begin('beam', 'beam.answer', this.now());
    });
  }

  /** The cat has its paw in whatever the watchkeeper is doing. */
  private isWithCat(at: number): boolean {
    const { act } = this.progress('officeCat', at, false);
    return act === 'paw' || act === 'fish';
  }

  private pokeOfficeCat(at: number): void {
    if (this.isHeld('officeCat', at)) return;
    if (this.progress('officeCat', at, false).act === 'sleep') {
      this.decks.push('officeCat ', at);
      this.begin('officeCat', 'officeCat.wake', at);
      return;
    }
    const alone = this.runs.has('keeper') && this.progress('keeper', at, false).act === 'turned';
    const answer = this.decks.poke('officeCat', at, { can: (id) => (id !== 'paw' && id !== 'fish') || !alone });
    if (answer.kind === 'bored') {
      this.said = null;
      this.begin('officeCat', 'officeCat.leave', at);
      return;
    }
    const act = secretId('officeCat', answer.id);
    this.begin('officeCat', act, at);
    if (answer.id === 'paw' || answer.id === 'fish') this.runs.delete('keeper');
    if (answer.id === 'fish') this.fishFrom = at + FISH_DROPS * ACTS[act]!.ms;
    this.speak('officeCat', act, at);
    this.find('officeCat', answer.id);
  }

  private pokeMoon(at: number): void {
    if (this.isHeld('moon', at)) return;
    const answer = this.decks.poke('moon', at);
    if (answer.kind === 'bored') return this.begin('moon', 'moon.cloud', at);
    if (answer.id === 'shootingStar') this.begin('star', 'star.falls', at);
    else {
      this.phase = (this.phase + 1) % PHASES.length;
      this.begin('moon', 'moon.phase', at);
    }
    this.find('moon', answer.id);
  }

  private pokeAerial(at: number): void {
    const { act } = this.progress('aerial', at, false);
    if (act === 'land' || act === 'fly' || act === 'hum') return;
    if (act === 'sit') {
      this.decks.push('aerial ', at);
      return this.begin('aerial', 'aerial.fly', at);
    }
    // Word gets around among gulls
    if (at < this.gullsFrom) return this.begin('aerial', 'aerial.hum', at);
    if (this.decks.poke('aerial', at).kind === 'bored') {
      this.gullsFrom = at + GULL_AWAY_MS;
      return this.begin('aerial', 'aerial.hum', at);
    }
    this.begin('aerial', 'aerial.land', at);
    this.find('aerial', 'gull');
  }

  /** It also lets one in (start.ts), so it does not stay dark: somebody up there has a hand on the switch. */
  private pokeLitWindow(at: number): void {
    this.darkUntil = at + BLINK_MS;
    this.later(BLINK_MS + 1, () => {});
    this.find('litWindow', 'off');
  }

  private pokeWindow(pane: Pane, at: number): void {
    const name = paneName(pane);
    if (this.runs.has('windows') && this.running('windows', at)) return;
    if (this.blindAt(name, at)) return;
    const lamp = this.lampsAt(at).find((l) => samePane(l.pane, pane));
    if (lamp && at - lamp.began < NOT_BEFORE_MS) return;
    this.actions.play('lamp');
    if (lamp) {
      this.lamps = this.lamps.filter((l) => l !== lamp);
      return;
    }
    const answer = this.decks.poke('darkWindows', at, { part: name });
    if (answer.kind === 'bored') {
      this.blinds.set(name, { pane, began: at });
      return this.later(BLIND_MS, () => {});
    }
    if (answer.id === 'building') this.begin('windows', 'windows.building', at);
    else {
      this.lamps = [...this.lampsAt(at), { pane, kind: answer.id as Lodger, began: at }].slice(-MAX_LAMPS);
      this.later(LAMP_MS, () => {});
    }
    this.find('darkWindows', answer.id);
  }

  private lampsAt(at: number): Lamp[] {
    return (this.lamps = this.lamps.filter((l) => at - l.began < LAMP_MS));
  }

  private blindAt(name: string, at: number): boolean {
    const blind = this.blinds.get(name);
    if (blind && at - blind.began >= BLIND_MS) this.blinds.delete(name);
    return this.blinds.has(name);
  }

  private pokeSky(c: Composition, x: number, y: number, at: number): void {
    const own = this.starsIn(c);
    const near = own.map((s) => ({ i: s.i, d: Math.hypot(s.x - x, s.y - y) })).sort((a, b) => a.d - b.d)[0];
    // One that is there already twinkles; so does the nearest once the sky is full
    if (near && (near.d < 14 || this.stars.length >= MAX_OWN_STARS)) {
      this.twinkled = { i: near.i, at };
      return this.later(BORN_MS, () => {});
    }
    if (this.stars.length >= MAX_OWN_STARS) return;
    this.decks.poke('sky', at);
    this.stars.push({ x: x / c.w, y: y / c.h, born: at });
    this.later(BORN_MS, () => {});
    if (this.stars.length % STARS_PER_SIGN === 0) this.begin('sky', 'sky.constellation', at + BORN_MS);
    this.find('sky', 'star');
    if (this.stars.length % STARS_PER_SIGN === 0) this.find('sky', 'constellation');
  }

  /** Rings every time. Now and then a fish, and once in a long while one that does not look where it jumps. */
  private pokeSea(c: Composition, from: Point, at: number): void {
    this.ring(from, at, false);
    // One at a time; whoever goes on pressing meanwhile only makes rings
    const answer = this.running('sea', at) ? null : this.decks.poke('sea', at, { can: (id) => id !== 'catch' || this.isBoatFree(c, from, at) });
    this.find('sea', 'ring');
    if (answer === null) return;
    if (answer.kind === 'reaction' && answer.id === 'catch') {
      this.leaps.seen();
      this.leap = leapsAboard(c, from);
      this.jump(c, 'catch', at);
    } else if (this.leaps.next()) {
      this.leap = { into: leapFrom(c, from, this.dice() < 0.5 ? -1 : 1), out: null };
      this.jump(c, 'fish', at);
    }
  }

  /** Whether a fish can get there, and there is nobody in it. */
  private isBoatFree(c: Composition, from: Point, at: number): boolean {
    const { act } = this.progress('rowboat', at, false);
    return toRowboat(c, from) < IN_REACH && act !== 'drift' && act !== 'sleeper';
  }

  private jump(c: Composition, how: 'fish' | 'catch', at: number): void {
    const { into, out } = this.leap!;
    const { to } = out ?? into;
    this.begin('sea', `sea.${how}`, at);
    this.begin('gaze', `gaze.${how}`, at);
    this.later(ACTS[`sea.${how}`]!.ms, () => {
      const now = this.now();
      this.ring(to, now, true);
      if (toRowboat(c, to) < FELT) this.begin('swell', 'swell.small', now);
    });
    this.find('sea', how);
  }

  private ring(where: Point, born: number, falls: boolean): void {
    this.rings = [...this.rings.filter((r) => born - r.born < RING_MS), { ...where, born, falls }].slice(-MAX_RINGS);
    this.later(RING_MS, () => {});
  }

  private isInTheAir(act: string, at: number): boolean {
    return this.running('sea', at)?.act === act;
  }

  /** The player's stars that are in the sky of this picture: in a narrower one a house may stand there. */
  private starsIn(c: Composition): readonly (Point & { readonly i: number; readonly born: number })[] {
    if (this.seen?.c !== c || this.seen.count !== this.stars.length) {
      const stars = this.stars.map((s, i) => ({ x: s.x * c.w, y: s.y * c.h, born: s.born, i })).filter(({ x, y }) => isSky(c, x, y));
      this.seen = { c, count: this.stars.length, stars };
    }
    return this.seen!.stars;
  }

  // --- On the sign ---------------------------------------------------------------------------

  private dot(): HTMLElement | null {
    return this.sign?.querySelector<HTMLElement>('.is-lit') ?? null;
  }

  private isDot({ clientX, clientY, target }: MouseEvent): boolean {
    if (!(target instanceof Element) || !target.closest('header')) return false;
    const r = this.dot()?.getBoundingClientRect();
    return r !== undefined && Math.hypot(clientX - r.left - r.width / 2, clientY - r.top - r.height / 2) <= DOT_REACH;
  }

  pokeDot(): void {
    const at = this.now();
    if (at < this.dotOffUntil || at < this.dotAwayUntil) return;
    this.actions.play('lamp');
    if (this.decks.poke('dot', at).kind === 'bored') {
      this.dotAwayUntil = at + DOT_AWAY_MS;
      this.later(DOT_AWAY_MS + 1, () => this.showSign());
      return this.showSign();
    }
    this.dotOffUntil = at + DOT_MS;
    this.later(DOT_MS + 1, () => {
      this.actions.play('lamp');
      this.showSign();
    });
    this.showSign();
    this.find('dot', 'off');
  }

  /** The sign as it has to be now; it is drawn anew with the page. */
  private showSign(): void {
    const { sign } = this;
    if (!sign) return;
    const at = this.now();
    const name = sign.querySelector('.wordmark');
    name?.classList.toggle('is-dark', at < this.dotOffUntil);
    name?.classList.toggle('is-swapped', at < this.dotAwayUntil);
  }

  // --- The picture -----------------------------------------------------------------------------

  isBusy(at: number): boolean {
    for (const what of [...this.runs.keys()]) {
      const run = this.running(what, at);
      if (!run) continue;
      const { ms, lively = ms }: Act = ACTS[run.act]!;
      if (at - run.began < lively) return true;
    }
    return (this.said !== null && at - this.said.at < 250) || at - this.twinkled.at < BORN_MS || this.stars.some((s) => at - s.born < BORN_MS) || this.rings.some((r) => at - r.born < RING_MS);
  }

  changes(c: Composition, at: number, calm: boolean): Changes {
    const time = calm ? 1 : at / 1000;
    const { house: { u }, tower } = c;
    const cat = this.progress('officeCat', at, calm);
    const pusula = this.progress('islandCat', at, calm);
    const keeper = this.progress('keeper', at, calm);
    const beam = this.progress('beam', at, calm);
    const moon = this.progress('moon', at, calm);
    const falls = this.progress('star', at, calm);
    const boat = this.progress('boat', at, calm);
    const gull = this.progress('aerial', at, calm);
    const building = this.progress('windows', at, calm);
    const row = this.progress('rowboat', at, calm);
    const lot = this.progress('lot', at, calm);
    const lit = at < this.darkUntil ? 0 : 1;
    const fish = this.fishNow(at, calm);
    const swell = this.progress('swell', at, calm);
    const crossing = this.crossing(c, pusula, at, calm);

    const signal = signalOf(beam.act, beam.t);
    const toRoof = beam.act === 'roof' ? ease(beam.t, 0, 0.16) - ease(beam.t, 0.84, 1) : 0;
    const phase = moon.act === 'phase' ? mix(PHASES[(this.phase + PHASES.length - 1) % PHASES.length]!, PHASES[this.phase]!, ease(moon.t)) : PHASES[this.phase]!;
    const isMoonLive = moon.act !== null;

    const pose =
      toRoof > 0.5 ? keeperPose('shield', ease(toRoof, 0.5, 1), time, calm, 'mug')
      : cat.act === 'paw' ? keeperPose('juggle', cat.t, time, calm, 'mug')
      : cat.act === 'fish' ? keeperPose('gift', cat.t, time, calm, 'mug')
      : keeperPose(keeper.act, keeper.t, time, calm, heldBy({ ...this.dress, mug: true }) ?? 'mug');

    return {
      moon: isMoonLive ? null : phase,
      lit,
      lamp: signal.power,
      beam: signal.power * (1 - toRoof),
      turn: beam.act === 'spin' ? ease(beam.t) * Math.PI * 2 : 0,
      boatAhead: this.boatAhead,
      boat: crossing?.boat ?? null,
      boatLamp: boat.act === 'dark' ? 0 : boat.act === 'horn' && Math.floor(boat.t * 6) % 2 === 0 && boat.t < 0.84 ? 0 : 1,
      rowboat: {
        rock: (row.act === 'rock' || row.act === 'sleeper' ? rocking(row.act === 'rock' ? row.t : row.t * 5) : swell.act ? rocking(swell.t) / 2 : 0) + (fish?.part === 'aboard' && !calm ? flipRock(fish.t) : 0),
        drift: row.act === 'drift' ? 7 * (ease(row.t, 0, 0.1) - ease(row.t, 0.9, 1)) : 0,
        inside: row.act === 'sleeper' ? (ctx) => drawSleeper(ctx, row.t, time, calm) : fish?.part === 'aboard' ? (ctx) => drawCaught(ctx, c, this.leap!.into, fish.t, time, calm) : null,
      },
      keeper: pose,
      sky: (ctx, unlit) => {
        for (const s of this.starsIn(c)) {
          const [born, again] = [calm ? 1 : (at - s.born) / BORN_MS, this.twinkled.i === s.i ? (at - this.twinkled.at) / BORN_MS : 1];
          drawOwnStar(ctx, s.x, s.y, born, again < 1 ? (calm ? 0.8 : Math.sin(again * Math.PI)) : 0);
        }
        const sign = this.runs.get('sky');
        if (sign && at >= sign.began && this.running('sky', at)) {
          const last = this.stars.length - (this.stars.length % STARS_PER_SIGN);
          drawConstellation(ctx, this.starsIn(c).filter(({ i }) => i >= last - STARS_PER_SIGN && i < last), this.progress('sky', at, calm).t);
        }
        if (falls.act) drawShootingStar(ctx, c.moon.x + c.w * 0.1, Math.max(24, c.moon.y - c.h * 0.09), Math.min(300, c.w * 0.44), falls.t);
        if (isMoonLive) drawMoon(ctx, c, 1, phase, unlit);
        if (moon.act === 'cloud') drawCloud(ctx, c.moon.x, c.moon.y, c.moon.r, moon.t, 0.07);
      },
      sea: (ctx, glint) => {
        this.drawWater(ctx, c, glint, at, calm);
        // A few drops come up with it
        if (!calm && (fish?.part === 'up' || fish?.part === 'into')) drawSplash(ctx, c, this.leap!.into.from, (fish.t * LEAP.up) / RING_MS, glint, 3);
        if (fish?.part === 'up') drawLeaper(ctx, this.leap!.into, fish.t, { out: true, in: true }, time, calm);
        if (crossing?.aboard) drawSailor(ctx, crossing.boat ?? boatAt(c, time + this.boatAhead, calm)!, time, calm);
      },
      town: (ctx) => {
        for (const lamp of this.lampsAt(at)) drawLodger(ctx, paneAt(lamp.pane), lamp.kind, time, calm);
        for (const [name, { pane, began }] of [...this.blinds]) if (this.blindAt(name, at)) drawBlind(ctx, paneAt(pane), calm ? 1 : ease((at - began) / 420));
        if (building.act) drawFullHouse(ctx, building.t, time, calm);
        // Over the side of the boat, which has been drawn by now
        if (fish?.part === 'into' || fish?.part === 'out') {
          ctx.save();
          ctx.scale(1 / u, 1 / u);
          ctx.translate(-c.house.x, -c.house.y);
          drawLeaper(ctx, fish.part === 'into' ? this.leap!.into : this.leap!.out!, fish.t, { out: fish.part === 'into', in: fish.part === 'out' }, time, calm);
          ctx.restore();
        }
      },
      officeCat: (ctx) => {
        if (at >= this.fishFrom && at < this.fishFrom + FISH_MS) drawFishAtFeet(ctx);
        const gaze = cat.act === null ? this.gazeNow(c, at, calm) : null;
        if (gaze) drawWatchingCat(ctx, gaze.to, gaze.k, time, calm);
        else drawOfficeCat(ctx, cat.act, cat.t, time, calm);
        if (cat.act === 'paw') drawFlyingMug(ctx, cat.t, (to) => itemAlone(to, heldBy({ ...this.dress, mug: true }) ?? 'mug', 0, 0));
      },
      islandCat: (ctx) => {
        if (crossing && pusula.act !== 'aboard') return;
        // Far out, a tongue or a turned head is a dot or two: she comes up larger for as long as it takes
        if (pusula.act !== null && SMALL_TRICKS.includes(pusula.act)) {
          const near = 1 + 0.5 * (ease(pusula.t, 0, 0.1) - ease(pusula.t, 0.9, 1));
          ctx.scale(near, near);
        }
        // She sees it coming
        drawIslandCat(ctx, pusula.act === 'aboard' ? 'boat' : pusula.act, pusula.act === 'aboard' ? 0.5 : pusula.t, time, calm, this.pusulaLooksAt(c, pusula.act, crossing?.boat ?? null, at, calm));
      },
      front: (ctx) => {
        ctx.save();
        ctx.translate(c.house.x, c.house.y);
        ctx.scale(u, u);
        // Over the light of the window, or it would be lost in there
        if (cat.act === 'window') drawCatInWindow(ctx, calm ? 1 : ease(cat.t, 0, 0.025) - ease(cat.t, 0.975, 1), time, calm, lit);
        ctx.translate(-18.85, -HOUSE.wall - 17);
        // There is something up there
        if (cat.act === 'aerial' && cat.t > 0.2 && cat.t < 0.85) drawHum(ctx, calm ? 0.9 : ((cat.t - 0.2) * 4) % 1.3);
        if (gull.act === 'hum') drawHum(ctx, gull.t);
        else if (gull.act) drawGull(ctx, gull.act as 'land' | 'sit' | 'fly', gull.t, time, calm);
        ctx.restore();
        if (tower) {
          const lens = lensOf(tower);
          if (toRoof > 0) drawRay(ctx, lens, { x: c.house.x + (KEEPER_AT.x - 20 * PERSON) * u, y: c.house.y + (KEEPER_AT.y - 13 * PERSON) * u }, 17 * PERSON * u, toRoof);
          if (signal.flare) drawSignal(ctx, lens, Math.max(c.w * 0.5, 300), tower.u);
          if (beam.act === 'fog') drawCloud(ctx, lens.x, lens.y, tower.u * 3.3, beam.t, 0.07);
          if (crossing?.leap) drawLeap(ctx, crossing.leap.from, crossing.leap.to, crossing.leap.k, time);
        }
        if (lot.act === 'idea') {
          const at = lotOf(c);
          ctx.save();
          ctx.translate(at.x, at.y);
          ctx.scale(at.size, at.size);
          drawDigger(ctx, lot.t);
          ctx.restore();
        }
        this.drawSpeech(ctx, c, at, calm);
      },
    };
  }

  /** Which part of its way the fish is on, and how far it is there. Without motion it is at the top of its arc, or in the boat. */
  private fishNow(at: number, calm: boolean): { readonly part: 'up' | 'into' | 'aboard' | 'out'; readonly t: number } | null {
    const run = this.running('sea', at);
    if (!run || !this.leap) return null;
    const isCatch = run.act === 'sea.catch';
    if (calm) return isCatch ? { part: 'aboard', t: 0 } : { part: 'up', t: 0.5 };
    let ms = at - run.began - LEAP.wait;
    if (ms < 0) return null;
    if (!isCatch) return { part: 'up', t: ms / LEAP.up };
    if (ms < LEAP.over) return { part: 'into', t: ms / LEAP.over };
    if ((ms -= LEAP.over) < LEAP.aboard) return { part: 'aboard', t: ms / LEAP.aboard };
    return { part: 'out', t: (ms - LEAP.aboard) / LEAP.out };
  }

  /** Where the cat on the roof looks while there is a fish about, from its place, and how far it has turned that way. */
  private gazeNow(c: Composition, at: number, calm: boolean): { readonly to: Point; readonly k: number } | null {
    const run = this.running('gaze', at);
    if (!run || !this.leap) return null;
    const { into, out } = this.leap;
    const fish = this.fishNow(at, calm);
    const it = fish?.part === 'aboard' ? into.to
      : fish ? swimmerAt(fish.part === 'out' ? out! : into, fish.t)
      : at - run.began < LEAP.wait ? into.from : (out ?? into).to;
    const [ms, all] = [at - run.began, ACTS[run.act]!.ms];
    return {
      to: { x: it.x - c.house.x - CAT_AT.x * c.house.u, y: it.y - c.house.y - (CAT_AT.y - 5 * CAT_AT.s) * c.house.u },
      k: calm ? 1 : ease(ms, LEAP.wait - 60, LEAP.wait + 180) - ease(ms, all - 320, all),
    };
  }

  private drawWater(ctx: Ctx, c: Composition, glint: Rgb, at: number, calm: boolean): void {
    this.rings = this.rings.filter((r) => at - r.born < RING_MS);
    // Without motion nothing has fallen in: the fish was there, and is gone
    const rings = calm ? this.rings.filter((r) => !r.falls) : this.rings;
    if (rings.length === 0) return;
    onTheWater(ctx, c, () => {
      for (const r of rings) drawRing(ctx, c, r, (at - r.born) / RING_MS, glint, calm);
    });
    for (const r of rings) if (r.falls) drawSplash(ctx, c, r, (at - r.born) / RING_MS, glint, 7);
  }

  private pusulaLooksAt(c: Composition, act: string | null, coming: BoatPlace | null, at: number, calm: boolean): Point {
    const me = c.tower && pusulaIn(c.tower);
    const it = act === 'boat' || act === 'aboard' ? (coming ?? boatAt(c, calm ? 1 : at / 1000 + this.boatAhead, calm)) : c.moon;
    return me && it ? { x: it.x - me.x, y: it.y - me.y + me.s * 5 } : { x: 0, y: -1 };
  }

  /**
   * Pusula goes over to the town with the boat. `boat`: where it is, as long as that is not in
   * its timetable. `leap`: she is in the air, from the rocks to the bow or back.
   */
  private crossing(c: Composition, { act, t }: { readonly act: string | null; readonly t: number }, at: number, calm: boolean): { boat: BoatPlace | null; aboard: boolean; leap: { from: Stand; to: Stand; k: number } | null } | null {
    if (!c.tower || act === null || !['aboard', 'embark', 'sail', 'land'].includes(act)) return null;
    const rocks = pusulaIn(c.tower);
    // Without motion it simply waits there with her on it
    if (calm) return { boat: onTheWay(c, 1, 1), aboard: true, leap: null };
    if (act === 'aboard') return { boat: onTheWay(c, mix(this.boatFrom, 1, ease(t)), 1), aboard: false, leap: null };
    if (act === 'sail') return { boat: null, aboard: true, leap: null };
    const bow = bowOf(boatAt(c, at / 1000 + this.boatAhead, false)!);
    return { boat: null, aboard: false, leap: act === 'embark' ? { from: rocks, to: bow, k: t } : { from: bow, to: rocks, k: t } };
  }

  private drawSpeech(ctx: Ctx, c: Composition, at: number, calm: boolean): void {
    const { said } = this;
    if (!said) return;
    if (at - said.at >= said.ms) {
      this.said = null;
      return;
    }
    const { house: { x, y, u }, tower } = c;
    const mouth = {
      officeCat: { x: x + (CAT_AT.x + PERSON) * u, y: y + (CAT_AT.y - 8.2 * PERSON) * u },
      keeper: { x: x + KEEPER_AT.x * u, y: y + (KEEPER_AT.y - 20.6 * PERSON) * u },
      lot: { x: lotOf(c).x, y: lotOf(c).y - 14 * lotOf(c).size },
      islandCat: tower ? { x: tower.x + PUSULA_AT.x * tower.u, y: tower.y + (PUSULA_AT.y - 6.2) * tower.u } : null,
    }[said.who];
    if (!mouth) return;
    const size = u > 3.4 ? 16 : 14;
    // Not beyond the edge of the picture, however high he stands
    drawBubble(ctx, said.text, mouth.x, Math.max(mouth.y, size * 2.9), size, c.w, said.who === 'officeCat' ? 1 : 0, (at - said.at) / said.ms, calm);
  }
}

type Stand = Point & { readonly s: number };
const pusulaIn = (at: NonNullable<Composition['tower']>): Stand => ({ x: at.x + PUSULA_AT.x * at.u, y: at.y + PUSULA_AT.y * at.u, s: PUSULA_AT.s * at.u });

/** How far a boat leans that somebody has pushed; it calms down by itself. */
const rocking = (t: number): number => (t >= 1 ? 0 : Math.cos(t * Math.PI * 7) * 0.24 * (1 - t) ** 1.4);

/** What the lamp of the tower does: how much light it gives, and whether it signals. Long and short is the letter N. */
export function signalOf(act: string | null, t: number): { readonly power: number; readonly flare: boolean } {
  const on = { power: 1, flare: true };
  const off = { power: 0, flare: false };
  if (act === 'blink' || act === 'answer') return t < 0.2 || (t >= 0.44 && t < 0.64) ? off : t < 0.88 ? on : { power: 1, flare: false };
  if (act === 'letter') return (t >= 0.12 && t < 0.46) || (t >= 0.62 && t < 0.73) ? on : t < 0.88 ? off : { power: 1, flare: false };
  return { power: 1, flare: false };
}

let shared: HomeLife | null = null;
/** One for as long as the page is open: what has been poked stays poked. */
export const homeLife = (): HomeLife => (shared ??= new HomeLife(panorama()));
