import { BEGIN_MS, Choice, READY_MS } from './choice';
import { h, setText } from './dom';
import { STILL, type Attention, type Composition, type Door, type Look } from './panorama';
import { sillOf, type PlaceId, type Places, type Sill } from './places';
import { mix, type Ctx } from './scene/paint';
import { ROOF_SIGN_HALF, TEAM_HOUSE } from './town';

/**
 * The signboards of the home (docs/game-design-faz-12.md §10): one press brings a place forward
 * and its board swings down from the door, with one line and at most two things to do; only those
 * buttons go in. Which place it is and how far that has come is up to choice.ts. In here is what
 * comes of it: how the picture is held, what goes dark, and where the boards hang.
 */

export interface Deed {
  readonly label: string;
  readonly act: () => void;
  /** Opens a window over the home instead of leaving it. */
  readonly isWindow?: true;
}

export interface Board {
  readonly id: PlaceId;
  readonly heading: string;
  readonly line: string;
  /** Null where there is nothing to do right now. */
  readonly main: Deed | null;
  readonly second?: Deed | null;
}

interface Hung {
  readonly board: Board;
  readonly el: HTMLElement;
  /** The real button that stands for the place itself. */
  readonly door: HTMLButtonElement;
  readonly main: HTMLButtonElement | null;
  readonly second: HTMLButtonElement | null;
}

/** How dark everything else gets around a chosen place, and around one that is being started. */
const GLOOM = 0.66;
/** What is left of the hint while the sky is light: darkness laid over that is only dirt. */
const EVENING = 0.25;
const BLACKOUT = 0.94;
/** Where the player was last is a little forward by itself. */
const FORWARD = 0.24;
/** How much closer the picture is held; a phone shows less of it, and needs the room below the island. */
const CLOSER = { wide: 1.075, tall: 1.09 } as const;
const GLOWING = ['team', 'office', 'bottle'] as const;
/** How warm a place gets under the mouse. */
const GLOW = 0.6;
/** And how much light there is behind its door then. */
const AJAR = 0.55;
/** After that long a night that was to begin has not. */
const STAYS_MS = 700;
/** Room between a board and the edge of the page. */
const EDGE = 10;
const APART = 6;

/** What light can fall on: the places, and the lighthouse, where the player may have been last. */
type Lit = PlaceId | 'lighthouse';

/** From the page being there until the first door asks: by then all of the town is lit. */
const ASK_AFTER_MS = 2800;
/** One door warms up and cools down again in this time; then it is the turn of the next. */
const ASK_MS = 2200;
/** Exported for the test. `turn`: which of `doors` doors. */
export function invitation(ms: number, turn: number, doors: number): number {
  const t = (ms - ASK_AFTER_MS) / ASK_MS - turn;
  if (t < 0) return 0;
  const k = t % Math.max(doors, 2);
  return k < 1 ? Math.sin(Math.PI * k) ** 2 : 0;
}

export class Signboards implements Attention {
  readonly choice = new Choice();
  private readonly hung: readonly Hung[];
  private readonly shades = new Shades();
  private seen: { readonly c: Composition; readonly look: Look; readonly still: boolean; readonly id: PlaceId | null } | null = null;
  private isBeginning = false;
  /** Those that ask somebody in, in turn, and since when. */
  private readonly doors: readonly PlaceId[];
  private readonly since = performance.now();
  /** What moves along with the picture, and what goes dark with it. */
  page: HTMLElement | null = null;
  layer: HTMLElement | null = null;

  /**
   * `calm`: nothing moves, everything is simply there. `onChange` hears which place is chosen;
   * `wake` asks for the picture to be painted. `last` is where the player was last.
   */
  constructor(
    boards: readonly Board[],
    private readonly places: () => Places,
    private readonly o: {
      readonly calm: () => boolean;
      readonly last: Lit;
      /** Somebody who has never played: the two doors ask them in. */
      readonly invites?: boolean;
      readonly onChange?: (id: PlaceId | null) => void;
      readonly wake: () => void;
    },
  ) {
    this.hung = boards.map((board) => this.hang(board));
    this.doors = !o.invites ? [] : this.doorOf('team') ? ['office', 'team'] : ['office'];
  }

  private hang(board: Board): Hung {
    const { id, heading, line } = board;
    const button = (className: string, deed: Deed | null | undefined, act: (deed: Deed) => void): HTMLButtonElement | null => {
      if (!deed) return null;
      const el = h('button', { type: 'button', class: `gbtn ${className}`, ...(deed.isWindow ? { 'aria-haspopup': 'dialog' } : {}) }, deed.label);
      // The second of two quick presses was meant for the place
      el.addEventListener('click', () => { if (this.choice.id !== id || this.choice.since(id, performance.now()) >= READY_MS) act(deed); });
      return el;
    };
    const main = button('gbtn--primary signboard__main', board.main, (deed) => this.begin(deed));
    const second = button('gbtn--quiet signboard__second', board.second, (deed) => deed.act());
    const el = h(
      'section',
      { class: `signboard signboard--${id}`, 'data-place': id, 'aria-label': heading },
      h('h2', { class: 'signboard__name' }, heading),
      h('p', { class: 'signboard__line' }, line),
      ...(main || second ? [h('div', { class: 'signboard__cta' }, ...(main ? [main] : []), ...(second ? [second] : []))] : []),
    );
    el.inert = true;
    const door = h('button', { type: 'button', class: 'visually-hidden', 'aria-expanded': 'false', 'data-door': id }, `${heading}. ${line}`);
    door.addEventListener('click', () => {
      this.choose(id);
      (main ?? second)?.focus();
    });
    el.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      this.choose(null);
      door.focus();
    });
    return { board, el, door, main, second };
  }

  /** A board says something else from now on; whoever is reading it keeps their place. */
  tell(id: PlaceId, heading: string, line: string): void {
    const it = this.hung.find((b) => b.board.id === id);
    if (!it) return;
    it.el.setAttribute('aria-label', heading);
    setText(it.el.querySelector('.signboard__name')!, heading);
    setText(it.el.querySelector('.signboard__line')!, line);
    setText(it.door, `${heading}. ${line}`);
    // It may be of another size now, and hangs by its middle
    this.seen = null;
    this.o.wake();
  }

  /** The boards with their doors before them, in the order they were given: that of the Tab key. */
  get elements(): HTMLElement[] {
    return this.hung.flatMap(({ door, el }) => [door, el]);
  }

  doorOf(id: PlaceId): HTMLButtonElement | null {
    return this.hung.find((b) => b.board.id === id)?.door ?? null;
  }

  /** The small button of a board, or its door while that board is away. */
  secondOf(id: PlaceId): HTMLElement | null {
    const it = this.hung.find((b) => b.board.id === id);
    return it ? ((this.choice.id === id ? it.second : null) ?? it.door) : null;
  }

  /** Brings a place forward, or lets go. `settled`: it has been so before this page was drawn. */
  choose(id: PlaceId | null, settled = false): void {
    if (this.isBeginning || id === this.choice.id || (id && !this.doorOf(id))) return;
    this.choice.set(id, performance.now(), settled || this.o.calm(), settled);
    for (const { board, el, door } of this.hung) {
      const isIt = board.id === id;
      el.inert = !isIt;
      el.classList.toggle('is-chosen', isIt);
      door.setAttribute('aria-expanded', String(isIt));
    }
    this.o.onChange?.(id);
    this.o.wake();
  }

  /** The mouse is over a place, or no longer: it glows, and that is all. */
  hover(id: PlaceId | null): void {
    if (id === this.choice.under) return;
    this.choice.hover(id, performance.now());
    this.o.wake();
  }

  /** The lights go out before a night, and only then does it begin. */
  begin(deed: Deed): void {
    if (this.isBeginning) return;
    if (deed.isWindow || this.o.calm()) return deed.act();
    this.isBeginning = true;
    this.choice.begin(performance.now());
    this.o.wake();
    setTimeout(() => {
      // Something else has taken the page away meanwhile
      if (this.page?.isConnected === false) return;
      deed.act();
      // Most nights begin a moment later. Still here after that: it asks something first, or could not begin
      setTimeout(() => {
        this.isBeginning = false;
        this.choice.begin(null);
        this.o.wake();
      }, STAYS_MS);
    }, BEGIN_MS);
  }

  // --- For the picture ----------------------------------------------------------------------

  isMoving(at: number): boolean {
    return this.choice.isMoving(at) || (this.doors.length > 0 && this.choice.id === null);
  }

  /** How warmly a door asks, 0..1: one after the other, until something has been chosen. Without motion both do, and stay so. */
  private asks(id: PlaceId, at: number): number {
    const turn = this.doors.indexOf(id);
    if (turn < 0 || this.choice.id !== null) return 0;
    return this.o.calm() ? 0.7 : invitation(at - this.since, turn, this.doors.length);
  }

  light(door: Door, at: number): number {
    return Math.max(this.choice.light(door, at), AJAR * Math.max(this.choice.glow(door, at), this.asks(door, at)));
  }

  look(c: Composition, at: number): Look {
    let [x, y, s] = [0, 0, 1];
    for (const { board: { id } } of this.hung) {
      const k = this.choice.lean(id, at);
      if (k === 0) continue;
      const to = this.lookAt(id, c);
      x += to.x * k;
      y += to.y * k;
      s += (to.s - 1) * k;
    }
    return s === 1 ? STILL : { x, y, s };
  }

  /** A little nearer, and a little towards the middle, but never past the edge of the picture. */
  private lookAt(id: PlaceId, c: Composition): Look {
    const zone = this.places().middleOf(id);
    if (!zone) return STILL;
    const s = isTall(c) ? CLOSER.tall : CLOSER.wide;
    const towards = (at: number, whole: number, wish: number): number => Math.max(whole * (1 - s), Math.min(0, mix(at, wish, 0.3) - at * s));
    // Nor past the left end of the name on the team's roof, which would be left as half its letters
    const sign = this.hung.some(({ board }) => board.id === 'team') ? c.house.x + (TEAM_HOUSE.x - ROOF_SIGN_HALF) * c.house.u : -1;
    const x = towards(zone.x, c.w, c.w / 2);
    return { x: sign >= 0 ? Math.max(x, -sign * s) : x, y: towards(zone.y, c.h, c.h * 0.42), s };
  }

  shade(ctx: Ctx, c: Composition, at: number, here: number, day = 0): void {
    const most = this.most(at);
    const beginning = this.choice.beginning(at);
    this.shades.over(ctx, c, this.o.last, FORWARD * mix(1, EVENING, Math.min(1, day * 2)) * (1 - most) * here, null);
    for (const { board: { id } } of this.hung) this.shades.over(ctx, c, id, mix(GLOOM, BLACKOUT, beginning) * this.choice.light(id, at) * here, this.places().bottle);
    for (const id of GLOWING) this.shades.warm(ctx, c, id, GLOW * Math.max(this.choice.glow(id, at), this.asks(id, at)) * (1 - this.choice.light(id, at)) * here, this.places().bottle);
  }

  /** Where the small row of windows is, in pixels of the page. */
  private dock(): Patch | null {
    const el = this.page?.querySelector<HTMLElement>('.dock');
    return el ? [el.offsetLeft, el.offsetTop, el.offsetWidth, el.offsetHeight] : null;
  }

  private most(at: number): number {
    return Math.max(0, ...this.hung.map(({ board }) => this.choice.light(board.id, at)));
  }

  follow(c: Composition, look: Look, at: number): void {
    // Everything has been where it is since the frame before
    const still = !this.isMoving(at);
    const { seen } = this;
    // Two places can be held alike: without motion only the choice tells that another board is meant
    if (still && seen?.still && seen.id === this.choice.id && seen.c === c && seen.look.x === look.x && seen.look.y === look.y && seen.look.s === look.s) return;
    this.seen = { c, look, still, id: this.choice.id };
    if (this.layer) this.layer.style.transform = look.s === 1 ? '' : `translate(${look.x}px, ${look.y}px) scale(${look.s})`;
    this.page?.style.setProperty('--gloom', this.most(at).toFixed(3));
    for (const place of this.places().lit(() => true)) place.style.setProperty('--own', this.choice.light(place.dataset.place as PlaceId, at).toFixed(3));
    for (const { board: { id }, el } of this.hung) {
      const angle = this.choice.board(id, at);
      el.classList.toggle('is-seen', angle !== null);
      if (angle === null) continue;
      const sill = sillOf(id, c, this.places().bottle);
      const hook = { x: look.x + sill.x * look.s, y: look.y + sill.y * look.s, ...(sill.above === undefined ? {} : { above: look.y + sill.above * look.s }) };
      const { left, top } = hangAt(hook, { w: el.offsetWidth, h: el.offsetHeight }, c, this.dock());
      el.style.transform = `translate(${left.toFixed(1)}px, ${top.toFixed(1)}px) perspective(900px) rotateX(${(-angle).toFixed(2)}deg)`;
      el.style.setProperty('--hook', `${(hook.x - left).toFixed(1)}px`);
    }
  }
}

/** Where the upper left corner of a board comes to lie that hangs from `sill`: never past an edge, and never on the `dock`. */
export function hangAt(sill: Sill, size: { readonly w: number; readonly h: number }, page: { readonly w: number; readonly h: number }, dock: Patch | null = null): { readonly left: number; readonly top: number } {
  const within = (at: number, long: number, whole: number): number => Math.max(EDGE, Math.min(whole - EDGE - long, at));
  const isBelow = sill.above === undefined || sill.y + size.h <= page.h - EDGE;
  const left = within(sill.x - size.w / 2, size.w, page.w);
  const top = !isBelow ? Math.max(EDGE, sill.above! - size.h) : within(sill.y, size.h, page.h);
  if (!dock) return { left, top };
  const [x, y, w, tall] = dock;
  const isOnIt = left < x + w + APART && left + size.w > x - APART && top < y + tall + APART && top + size.h > y - APART;
  if (!isOnIt) return { left, top };
  // Beside it, where there is room
  if (x + w + APART + size.w <= page.w - EDGE && y > page.h / 2) return { left: x + w + APART, top };
  // The row lies along the lower edge on a phone, and in the upper corner elsewhere
  return { left, top: y > page.h / 2 ? y - APART - size.h : y + tall + APART };
}

/** The island below the town, as on a phone. */
const isTall = ({ house, tower }: Composition): boolean => tower !== null && tower.y > house.y + 40 * house.u;

type Patch = readonly [left: number, top: number, w: number, h: number];

/** Darkness with a soft hole where a place is, painted once and in a quarter of the size. */
class Shades {
  private readonly made = new Map<Lit, HTMLCanvasElement>();
  private of: Composition | null = null;

  private readonly pools = new Map<PlaceId, HTMLCanvasElement>();

  /** Warm light on a place, in the same shape. */
  warm(ctx: Ctx, c: Composition, id: PlaceId, alpha: number, bottle: Places['bottle']): void {
    if (alpha <= 0) return;
    this.renew(c);
    let pool = this.pools.get(id);
    if (!pool) this.pools.set(id, (pool = paintShade(c, id, bottle, WARMTH)));
    ctx.save();
    // What catches light gets lighter, and the dark sky around it does not
    ctx.globalCompositeOperation = 'color-dodge';
    ctx.globalAlpha = Math.min(1, alpha);
    ctx.drawImage(pool, 0, 0, c.w, c.h);
    ctx.restore();
  }

  private renew(c: Composition): void {
    if (this.of === c) return;
    this.made.clear();
    this.pools.clear();
    this.of = c;
  }

  over(ctx: Ctx, c: Composition, id: Lit, alpha: number, bottle: Places['bottle']): void {
    if (alpha <= 0) return;
    this.renew(c);
    let shade = this.made.get(id);
    if (!shade) this.made.set(id, (shade = paintShade(c, id, bottle)));
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.drawImage(shade, 0, 0, c.w, c.h);
    ctx.restore();
  }
}

const SMALLER = 0.25;
const DARK = '#04081a';
/** Dodged with this, a colour gets about half as light again, and a little warmer. */
const WARMTH = '#5e5648';

/** With a `pool` colour it is the other way round: only the place, in that colour. */
function paintShade(c: Composition, id: Lit, bottle: Places['bottle'], pool: string | null = null): HTMLCanvasElement {
  const shade = document.createElement('canvas');
  [shade.width, shade.height] = [Math.ceil(c.w * SMALLER), Math.ceil(c.h * SMALLER)];
  const ctx = shade.getContext('2d');
  if (!ctx) return shade;
  if (!pool) {
    ctx.fillStyle = DARK;
    ctx.fillRect(0, 0, shade.width, shade.height);
    ctx.globalCompositeOperation = 'destination-out';
  }
  const { x, y, unit, patches } = lightOf(c, id, bottle);
  // Only the shadow of the shape is painted: every browser can blur that
  const away = shade.width * 3;
  ctx.shadowColor = pool ?? '#000';
  ctx.fillStyle = '#000';
  ctx.shadowBlur = 5.5 * unit * SMALLER;
  ctx.shadowOffsetX = away;
  for (const [left, top, w, tall] of patches) ctx.fillRect((x + left * unit) * SMALLER - away, (y + top * unit) * SMALLER, w * unit * SMALLER, tall * unit * SMALLER);
  return shade;
}

/** What stays light around a place, from the ground to whatever is on top of it, and the light on the water before it. */
function lightOf({ house, tower, quay }: Composition, id: Lit, bottle: Places['bottle']): { readonly x: number; readonly y: number; readonly unit: number; readonly patches: readonly Patch[] } {
  const low = quay / house.u;
  const inTown = (...patches: Patch[]) => ({ x: house.x, y: house.y, unit: house.u, patches });
  switch (id) {
    case 'lighthouse': if (tower) return { x: tower.x, y: tower.y, unit: tower.u, patches: [[-9, -9, 18, 13], [-5.5, -31, 11, 32]] }; break;
    case 'bottle': if (bottle) return { x: bottle.x, y: bottle.y, unit: 6, patches: [[-6, -4, 12, 11]] }; break;
    case 'team': return inTown([TEAM_HOUSE.x - 31, -126, 62, 126 + low + 8]);
  }
  return inTown([-24, -60, 48, 60 + low + 9], [-18, -80, 30, 22]);
}
