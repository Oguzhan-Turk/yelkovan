import { CONFIG, type Setting } from '../engine';
import { FENER_STORY } from '../content/fener-story';
import { HOME_SIGNS, WHERE } from '../content/home-signs';
import { totalScore, type Challenge } from '../meta/challenge';
import { currentStreak, dailyStatus, dailySurprise } from '../meta/daily';
import { challengeNews, isTooEarly, resumeOf } from '../meta/flow';
import type { EarnedBadge } from '../meta/badges';
import { isNewcomer, isOwnLink, type Profile } from '../meta/profile';
import { LAST_NIGHT, storyEntry, storyLabel } from '../meta/story';
import { titleById } from '../meta/titles';
import type { Outfit } from '../meta/wardrobe';
import { settingById, surprisesOf, type SettingId } from '../settings';
import { OFFICE } from '../settings/office';
import type { FlagSign } from '../team/flag';
import type { Glance } from '../team/glance';
import { h } from './dom';
import type { NightKind } from './night-lock';
import { clockDative, formatCost, formatScore, heldOut, rivalName } from './format';
import { icon, type IconPaths } from './icons';
import { wordmark } from './identity';
import type { GameId } from './flat/games';
import { homeLife, type SecretActions } from './home-secrets';
import { LOOK_INFO, dress } from './looks';
import { panorama, type Composition, type Town } from './panorama';
import { bigButton, conditionIcon, howToPlay, vista } from './parts';
import { Places, isPicture, nearest, type Place, type PlaceId } from './places';
import { SCENE_ART } from './scene';
import { WALK } from './roof-walk';
import { Signboards, type Board, type Deed } from './signboards';
import { isPlayedThisWeek, teamPane, teamPlate } from './team-home';
import { towerPane } from './tower-door';
import { createSoundButton, type SoundMode } from './volume';
import { wardrobeDoor, type Closet } from './wardrobe';
import { Waking, type Light } from './waking';
import { wherePane } from './where';
import { Windows, type Pane } from './window';
import './home.css';
import './end.css';

export interface StartActions {
  /**
   * Draws the page anew if the day or the profile has changed since it was drawn, and tells
   * whether it still held. It may stay open past midnight, and nothing says so by itself.
   */
  readonly isCurrent: () => boolean;
  /** Plays the shift of this day, the one on screen. */
  readonly onDaily: (day: number) => void;
  readonly onContinue: (place: SettingId) => void;
  readonly onNewSeries: (place: SettingId) => void;
  readonly closet: Closet;
  readonly onSound: (choice: SoundMode) => void;
  /** Opens the welcome screen of a friend's link again. */
  readonly onChallenge: (rival: Challenge) => void;
  readonly onStory: () => void;
  readonly onLogbook: () => void;
  readonly onHandover: () => void;
  /** The team nights; null where the game has no room server. `room` null opens a new one. */
  readonly onTeam: ((room: string | null) => void) | null;
  /** Takes a building of the team off the list; the page is drawn anew then. */
  readonly onForgetBuilding: (room: string) => void;
  /** The places are being lit for the first time: not to be told again. */
  readonly onPlacesLit: () => void;
  /** What can be found by poking the picture. */
  readonly secrets: SecretActions;
}

export interface StartInfo {
  readonly profile: Profile;
  readonly today: number;
  /** Explains why someone who followed a link landed here. */
  readonly notice: string;
  /** Places where a night is being played right now, in any tab. */
  readonly held: Readonly<Partial<Record<NightKind, boolean | null>>>;
  /** Whose words the instructions use. */
  readonly lastPlace: SettingId;
  /** Out of the balcony door just now: one comes out on the roof. */
  readonly fromHome?: boolean;
  /** Milliseconds the picture may take to draw back out of the opening; 0 without one. */
  readonly glideMs?: number;
  /** The lit window has been pressed already, in the opening: straight on through it. */
  readonly goesIn?: boolean;
  /** What was played last while the page has been open. */
  readonly played?: GameId | null;
  /** Who is in the plaza right now, as far as is known. */
  readonly glance?: Glance | null;
  /** Whose flag flies on the clock tower, as far as is known. */
  readonly flag?: FlagSign | null;
  /** The big screen at home is on: somebody comes back from a game. */
  readonly isScreenOn?: boolean;
}

/** The place that is chosen, for a page that is drawn again meanwhile. */
let chosen: PlaceId | null = null;

type WindowName = 'team' | 'tower' | 'how';
const windows = new Windows<WindowName>(() => null, (name) => openers.get(name)?.focus());
/** What on the page opens each window, to give the focus back to; a board may have been folded away by then. */
const openers = new Map<WindowName, { focus(): void }>();

/** On the way in through the lit window: since when, where the picture closes in on, and the badges that the press has brought. */
let entering: { readonly began: number; readonly into: { readonly x: number; readonly y: number } | null; readonly earned: EarnedBadge[]; readonly timer: number } | null = null;
/** The page of the town that is up, and its way home; it may be drawn again on the way in. */
let up: { readonly page: HTMLElement; readonly boards: Signboards; readonly home: (earned: readonly EarnedBadge[]) => void; readonly setFlag: (flag: FlagSign | null) => void } | null = null;

/** Somebody has come to the plaza, or gone: its windows show it, and its board says who. The same for the flag on the tower. */
export function lookUp(profile: Profile, today: number, glance: Glance | null, flag: FlagSign | null): void {
  if (!__TEAM_SERVER__ || !up?.page.isConnected) return;
  panorama().setGlance(glance, flag);
  up.setFlag(flag);
  const { heading, line } = teamPlate(profile, today, glance);
  up.boards.tell('team', heading, line);
}

/** Ears on the window for the page that is up; it may be drawn many times over. */
let windowKeys: AbortController | null = null;

/** The places coming on for the first time; the page may be drawn again before they all have. */
let waking: Waking | null = null;

export const ICONS = {
  medal: ['M12 9.5a5.8 5.8 0 1 0 0 11.6 5.8 5.8 0 0 0 0-11.6z', 'M8.6 10.6 5 3h4.4L12 8.4', 'M15.4 10.6 19 3h-4.4L12 8.4', 'm12 12.7.9 1.7 1.9.3-1.4 1.3.4 1.9-1.8-.9-1.8.9.4-1.9-1.4-1.3 1.9-.3z'],
  help: ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z', 'M9.3 9.4a2.8 2.8 0 1 1 4.2 2.5c-1 .6-1.5 1.1-1.5 2.1', 'M12 17.1v.1'],
} as const satisfies Readonly<Record<string, IconPaths>>;

function dailySurpriseName(day: number): string {
  const kind = dailySurprise(day);
  return surprisesOf(OFFICE, kind ? [kind] : []).map((s) => s.name).join('') || 'Sürprizsiz';
}

export function gameButton(className: string, label: string, note: string, action?: () => void): HTMLButtonElement {
  const button = h(
    'button',
    { type: 'button', class: `gbtn ${className}` },
    note ? h('span', {}, label, h('span', { class: 'gbtn__note' }, note)) : label,
  );
  if (action) button.addEventListener('click', () => action());
  return button;
}

/** The sign that hangs over every menu. */
const sign = (): HTMLElement => h('header', { class: 'sign' }, wordmark());

const noticeOf = (notice: string): HTMLElement[] => (notice ? [h('p', { class: 'home__notice', role: 'status' }, notice)] : []);

/** What a page has in front of the picture, and what the picture has to know. */
interface Front {
  readonly bay: Bay;
  readonly outfit: Outfit;
  readonly town: Town;
  readonly places: Places;
  readonly boards: Signboards;
  /** A press on a place that has no board, and so nothing to choose. */
  readonly onPlace: (place: Place) => void;
  readonly secrets: SecretActions;
}

interface Bay {
  readonly el: HTMLElement;
  readonly town: HTMLElement;
  readonly island: HTMLElement;
  /** The names on the places and the frames around them, which move with the picture. */
  readonly signs: HTMLElement;
}

/** The part of the page that shows the picture: where the town and the island stand in it, and what hangs there. */
function bayOf(places: Places): Bay {
  const [town, island] = [h('div', { class: 'bay__town' }), h('div', { class: 'bay__island' })];
  return { el: h('div', { class: 'bay' }, town, island), town, island, signs: h('div', { class: 'bay__signs' }, ...places.lit(() => true), ...places.frames) };
}

const isCalm = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Puts a page over the picture. */
function mount(root: HTMLElement, page: HTMLElement, front: Front): void {
  const { bay, outfit, town, places, boards, secrets } = front;
  root.replaceChildren(page);
  Object.assign(boards, { page, layer: bay.signs });
  panorama().setDress(dress(outfit));
  panorama().show(page, { office: bay.town, light: bay.island }, { town, attention: boards, onCompose: (c) => places.arrange(c) });
  homeLife().attach(page, page.querySelector<HTMLElement>('.sign')!, dress(outfit), secrets);
  panorama().invite(homeLife());
  listen(page, front);
}

/**
 * One of the secrets is a part of its place, and the first thing anybody presses there: the
 * window that burns. (The other windows of the building are no secrets: they are the building.)
 * It answers, and lets one in as well. Everything else that answers is only itself, wherever it stands or lies.
 */
const PART_OF: Readonly<Record<string, PlaceId>> = { litWindow: 'office' };

interface Meant {
  readonly x: number;
  readonly y: number;
  readonly place: Place | null;
  readonly isSecret: boolean;
  /** One of those that give themselves away. */
  readonly isCat: boolean;
}

/** A press on a place chooses it, and then only its board goes in; under the mouse it glows. Whatever else is in the picture has a life of its own (home-secrets.ts). */
function listen(page: HTMLElement, { places, boards, onPlace, secrets }: Front): void {
  const meant = (e: MouseEvent): Meant | null => {
    if (!isPicture(e.target)) return null;
    const { left, top } = panorama().canvas.getBoundingClientRect();
    const { x, y } = panorama().under(e.clientX - left, e.clientY - top);
    const thing = nearest([...homeLife().secrets(), ...places.zones], x, y);
    if (thing && 'place' in thing) return { x, y, place: thing.place, isSecret: false, isCat: false };
    const part = thing && PART_OF[thing.id];
    return { x, y, place: (part && places.zones.find((z) => z.place.id === part)?.place) || null, isSecret: thing !== null, isCat: thing?.id === 'officeCat' || thing?.id === 'islandCat' };
  };

  // The focus stays where it is, and nothing gets selected
  page.addEventListener('mousedown', (e) => { if (isPicture(e.target)) e.preventDefault(); });
  page.addEventListener('click', (e) => {
    const it = meant(e);
    if (!it) return;
    // First the place, then the secret: a badge may bring a new page, and that one asks what is chosen
    if (it.place && boards.doorOf(it.place.id)) {
      if (boards.choice.id !== it.place.id && !it.isSecret) secrets.play('lamp');
      boards.choose(it.place.id);
    } else if (it.place) onPlace(it.place);
    // The open sky answers too, and a press there lets go
    else if (!it.isSecret) boards.choose(null);
    if (it.isSecret || !it.place) homeLife().poke(it.x, it.y);
  });
  page.addEventListener('keydown', (e) => { if (e.key === 'Escape') boards.choose(null); });
  // A press on the picture leaves the focus nowhere, and keys pressed there do not come through the page
  windowKeys?.abort();
  windowKeys = new AbortController();
  window.addEventListener('keydown', (e) => {
    if (!page.isConnected) return;
    if (e.key === 'Escape' && !e.defaultPrevented && e.target === document.body && !document.querySelector('dialog[open]')) boards.choose(null);
  }, { signal: windowKeys.signal });
  page.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return;
    const it = meant(e);
    page.classList.toggle('is-over-place', it !== null && (it.place !== null || it.isCat));
    boards.hover(it?.place?.id ?? null);
  });
  page.addEventListener('pointerleave', () => boards.hover(null));
}

/** Names that wait for the light of their place; that of the team is on its roof, and drawn there. */
const LIT_BY: Readonly<Partial<Record<PlaceId, Light>>> = { bottle: 'bottle' };

/** Every place that comes on brings its name along, with the sound of a lamp. A place can be used before that. */
function bringOn(page: HTMLElement, places: Places, lights: Waking, play: SecretActions['play']): void {
  for (const [light, inMs] of lights.ahead(performance.now())) {
    const signs = places.lit((id) => LIT_BY[id] === light);
    for (const el of signs) el.classList.add('is-asleep');
    window.setTimeout(() => {
      for (const el of signs) el.classList.remove('is-asleep');
      if (page.isConnected) play('lightOn');
    }, inMs);
  }
}

/** The name on a place. */
function plaqueOf(id: PlaceId, name: string): HTMLElement {
  return h('span', { class: `place-name place-name--${id}`, 'data-place': id, 'aria-hidden': 'true' }, name);
}

/** Once he is inside, the picture closes in on the window; from as far as it has come if the page has been drawn again meanwhile. home.css moves it. */
function goIn(page: HTMLElement): void {
  if (!entering?.into) return;
  const { into: { x, y }, began } = entering;
  page.setAttribute('style', `--into: ${Math.round(x)}px ${Math.round(y)}px; --late: ${Math.round(began + WALK.insideMs - performance.now())}ms`);
  page.classList.add('is-entering');
}

/** How the town has to be held for its house to stand where it stood in `before`, and as large; never past an edge of the picture. */
export function heldAs(before: Composition, now: Composition): { readonly x: number; readonly y: number; readonly s: number } {
  const s = Math.max(1, before.house.u / now.house.u);
  const along = (was: number, is: number, whole: number): number => Math.min(0, Math.max(whole * (1 - s), was - is * s));
  return { s, x: along(before.house.x, now.house.x, now.w), y: along(before.house.y, now.house.y, now.h) };
}

/** Since when the picture draws back; the page is often drawn again before that is over. */
let drawnBack = { began: -Infinity, ms: 0 };

/** Out of the opening: the picture draws back from the one window until all of the town is in it. */
function drawBack(before: Composition, ms: number): void {
  const now = panorama().composition;
  drawnBack = { began: performance.now(), ms };
  if (!now || isCalm()) return;
  const { x, y, s } = heldAs(before, now);
  panorama().canvas.animate?.([{ transformOrigin: '0 0', transform: `translate(${x}px, ${y}px) scale(${s})` }, { transformOrigin: '0 0', transform: 'none' }], { duration: ms, easing: 'cubic-bezier(0.45, 0, 0.2, 1)' });
}

/** And only when it is where it belongs, the signs are there: they hang in their places from the start. */
function signsCome(page: HTMLElement): void {
  const { began, ms } = drawnBack;
  const gone = performance.now() - began;
  if (gone >= ms) return;
  const wait = isCalm() ? 0 : ms * 0.7;
  for (const el of page.children) if (el !== panorama().canvas) el.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: ms - wait, delay: wait - gone, fill: 'backwards' });
}

/** What can be done in the town: everything of the home, and going back to it. */
export interface TownActions extends StartActions {
  /** Into the flat behind the lit window (flat/flat.ts), where the games of one are; `earned`: badges that nobody has been told about. */
  readonly onHome: (earned: readonly EarnedBadge[]) => void;
}

/** The town: the plaza of the team, the building one lives in, and what is only there to be looked at. */
export function showStart(root: HTMLElement, info: StartInfo, actions: TownActions): void {
  const { profile, today, notice } = info;
  const { onTeam } = actions;
  openers.clear();
  // Not drawn again, but come back to
  if (!root.firstElementChild) {
    chosen = null;
    if (entering) window.clearTimeout(entering.timer);
    entering = null;
    panorama().walk(info.fromHome ? 'out' : null);
  }

  /** Whatever leaves for another screen, or opens a dialog of its own, puts the window away first. */
  const leaving = <A extends readonly unknown[]>(action: (...args: A) => void) => (...args: A): void => {
    windows.close();
    action(...args);
  };

  let flag = (onTeam && info.flag) || null;
  const paneOf = (name: WindowName): Pane | null => {
    switch (name) {
      case 'team':
        // The first half goes when there is no server, and all words of the team with it
        return __TEAM_SERVER__ && onTeam ? teamPane(profile, today, leaving(onTeam), actions.onForgetBuilding) : null;
      case 'tower':
        return __TEAM_SERVER__ && flag ? towerPane(flag, today) : null;
      case 'how':
        return wherePane(dress(profile), onTeam !== null);
    }
  };
  /** Opens a window from the page. */
  const open = (name: WindowName): void => {
    actions.isCurrent();
    windows.open(name);
  };
  const windowDeed = (id: PlaceId, name: WindowName, label: string): Deed => {
    openers.set(name, { focus: () => boards.secondOf(id)?.focus() });
    return { label, isWindow: true, act: () => open(name) };
  };

  const letter = letterOf(profile, today, actions.onChallenge);
  const { team, names } = HOME_SIGNS;
  const latest = profile.buildings.at(-1);
  // From left to right, as they stand there: the same order for whoever goes through them with the Tab key
  const boards: Signboards = new Signboards([
    ...(__TEAM_SERVER__ && onTeam ? [{
      id: 'team', ...teamPlate(profile, today, info.glance ?? null),
      main: { label: latest ? team.enter : team.open, act: () => leaving(onTeam)(latest?.id ?? null) },
      second: windowDeed('team', 'team', latest ? team.others : team.join),
    } as const] : []),
    ...(letter ? [letter.board(leaving)] : []),
  ], () => places, { calm: isCalm, last: info.lastPlace, invites: isNewcomer(profile), onChange: (id) => (chosen = id), wake: () => panorama().wake() });

  // Not a mode, so there is nothing to choose: it says one thing, also to those who cannot see the bubble
  const answer = h('span', { class: 'visually-hidden', role: 'status' });
  const lot = h('button', { type: 'button', class: 'visually-hidden' }, 'Yakında');
  lot.addEventListener('click', () => (answer.textContent = homeLife().pokeLot() ?? ''));

  // The clock tower has a door as soon as somebody has the flag. Before that it has its bell
  const tower = h('button', { type: 'button', class: 'visually-hidden' }, HOME_SIGNS.tower.name);
  tower.addEventListener('click', () => {
    if (!flag) {
      if (!panorama().ringTower()) return;
      actions.secrets.play('bell');
      // Emptied first, or the second time is no news
      answer.textContent = '';
      answer.textContent = HOME_SIGNS.tower.rings;
      return;
    }
    actions.secrets.play('press');
    open('tower');
  });
  openers.set('tower', tower);
  const setFlag = (now: FlagSign | null): void => {
    flag = onTeam ? now : null;
    if (flag) tower.setAttribute('aria-haspopup', 'dialog');
    else tower.removeAttribute('aria-haspopup');
    windows.refresh(paneOf);
  };

  // Nothing to choose there either: whoever presses it is let in
  const door = h('button', { type: 'button', class: 'visually-hidden' }, HOME_SIGNS.enter);
  door.addEventListener('click', () => {
    if (entering) return;
    const at = isCalm() ? undefined : homeLife().secrets().find(({ id }) => id === 'litWindow');
    // Over the roof and in by its door first: then the light behind the window comes up
    if (at) panorama().walk('in');
    window.setTimeout(() => actions.secrets.play('lamp'), at ? WALK.insideMs : 0);
    // Not at once even without motion: the window that has been pressed answers first
    entering = {
      began: performance.now(), into: at ? panorama().over(at.x, at.y) : null, earned: [],
      timer: window.setTimeout(() => {
        const earned = entering?.earned ?? [];
        entering = null;
        if (up?.page.isConnected) up.home(earned);
      }, at ? WALK.inMs : 0),
    };
    goIn(page);
  });
  // The page that says which badge that was is about to go: it is said at home
  const secrets: SecretActions = {
    ...actions.secrets,
    onFound: (id) => {
      const earned = actions.secrets.onFound(id);
      if (!entering) return earned;
      entering.earned.push(...earned);
      return [];
    },
  };

  const plaques: Readonly<Partial<Record<PlaceId, HTMLElement>>> = {
    office: plaqueOf('office', names.office),
    ...(letter ? { bottle: plaqueOf('bottle', letter.from) } : {}),
  };
  const IDS = ['team', 'office', 'tower', 'lot', 'bottle'] as const;
  const places = new Places(IDS.flatMap((id) => {
    const button = id === 'lot' ? lot : id === 'office' ? door : id === 'tower' ? tower : boards.doorOf(id);
    const plaque = plaques[id];
    return button ? [{ id, button, ...(plaque ? { plaque } : {}) }] : [];
  }));
  // The first time that anybody is here, one light after the other comes on
  if (!profile.placesLit) {
    const isThere = (light: Light): boolean => (light === 'team' ? onTeam !== null : light !== 'bottle' || letter !== null);
    waking = isCalm() ? null : new Waking(isThere, performance.now());
    actions.onPlacesLit();
  }
  const bay = bayOf(places);
  const tab = (name: WindowName, sign: Element, label: string): HTMLElement => {
    const button = h('button', { type: 'button', class: 'gbtn dock__tab', title: label, 'aria-haspopup': 'dialog' }, sign, h('span', { class: 'visually-hidden' }, label));
    button.addEventListener('click', () => open(name));
    openers.set(name, button);
    return button;
  };

  // The building stands to the right of the plaza, and the lot between it and the water
  const elements = boards.elements;
  elements.splice(boards.doorOf('team') ? 2 : 0, 0, door, tower, lot, answer);
  const page: HTMLElement = h(
    'main',
    { class: 'home', tabindex: '-1' },
    sign(),
    ...noticeOf(notice),
    bay.el,
    bay.signs,
    ...elements,
    h('nav', { class: 'dock', 'aria-label': 'Menü' }, tab('how', h('span', { class: 'dock__icon' }, icon(ICONS.help)), WHERE.title), createSoundButton('gbtn dock__tab', profile.sound.home, actions.onSound).el),
  );
  up = { page, boards, home: leaving(actions.onHome), setFlag };
  goIn(page);
  const before = info.glideMs ? panorama().composition : null;
  boards.choose(chosen, true);
  mount(root, page, {
    bay, outfit: profile, places, boards, secrets, onPlace: ({ button }) => button?.click(),
    town: {
      team: onTeam !== null, plant: latest !== undefined, name: latest?.name ?? names.team, busy: isPlayedThisWeek(profile, today), glance: info.glance ?? null, flag,
      ...(waking ? { waking: waking.lightOf.bind(waking) } : {}), bottle: null,
    },
  });
  if (before && info.glideMs) drawBack(before, info.glideMs);
  signsCome(page);
  if (waking) bringOn(page, places, waking, actions.secrets.play);
  setFlag(flag);
  if (info.goesIn) door.click();
}

const DUEL = "Bir Uzun Nöbet'i ya da Günün Nöbeti'ni bitirince sana bir link veririz. Arkadaşına gönder, aynı geceleri o da yaşasın.";
const breakRule = (): HTMLElement[] => [
  h('p', { class: 'note keys-only' }, 'Gecede iki mola hakkın var: Esc ya da P.'),
  h('p', { class: 'note touch-only' }, 'Gecede iki mola hakkın var: üstteki mola düğmesi.'),
];

/** One of the games of the flat, in the words of its place. */
export const rulesPane = (name: string, setting: Setting): Pane => ({
  title: name,
  body: [howToPlay(setting), ...breakRule(), h('h3', { class: 'window__sub' }, 'Meydan okuma'), h('p', { class: 'window__text' }, DUEL)],
});

// --- The two places --------------------------------------------------------------

export interface Choice {
  readonly label: string;
  readonly note?: string;
  readonly act: () => void;
}

/** What a place has to say and to offer right now. */
export interface Offer {
  /** Something that waits there, whatever else is going on. */
  readonly news?: string;
  readonly status: string;
  /** Null while another tab is playing: hands off. */
  readonly main: Choice | null;
  /** Everything else that can be done there. */
  readonly more: readonly Choice[];
}

export function offerOf(id: SettingId, { profile, held }: StartInfo, actions: StartActions): Offer {
  const setting: Setting = settingById(id);
  const { run } = setting.words;
  const { saved, bestNights, finished } = profile.places[id];
  const { story } = profile;
  const isTale = id === 'lighthouse';
  const tale = isTale && !story.ended ? taleOffer(profile, actions) : null;
  const keeper: Choice[] = isTale
    ? [
        ...(story.opened || story.received.length ? [{ label: 'Defter', act: actions.onLogbook }] : []),
        ...(story.ended && story.lastLine ? [{ label: 'Nöbeti devret', act: actions.onHandover }] : []),
      ]
    : [];

  if (saved) {
    // A friend's link can start the endless mode before the story is over
    const more = [...(tale ? [{ ...tale.main, note: tale.label }] : []), { label: run.again, act: () => actions.onNewSeries(id) }, ...keeper];
    const best = finished > 0 ? ` · Rekor: ${bestNights} gece` : '';
    return { more, ...(tale?.isWaiting ? { news: tale.status } : {}), ...savedOffer(id, setting, profile, held[id] ?? null, best, () => actions.onContinue(id)) };
  }
  // The endless mode of the island comes after its story
  if (tale) return { status: tale.status, main: tale.main, more: keeper };
  return {
    status: finished === 0 ? 'Henüz bir rekorun yok.' : `Rekor: ${bestNights} gece`,
    main: { label: run.start, act: () => actions.onNewSeries(id) },
    more: keeper,
  };
}

const goOn = (night: number): string => HOME_SIGNS.go.replace('{n}', String(night));

function savedOffer(id: SettingId, setting: Setting, profile: Profile, held: boolean | null, best: string, act: () => void): Pick<Offer, 'status' | 'main'> {
  const saved = profile.places[id].saved!;
  const { night, score } = saved.series;
  const resume = resumeOf(saved, held);
  if (resume.kind === 'playing') return { status: HOME_SIGNS.elsewhere.replace('{n}', String(night)), main: null };
  if (resume.kind !== 'abandoned') {
    const against = saved.rival ? `${rivalName(saved.rival.name)} ile kapışma · ` : '';
    return { status: `${against}${formatScore(score)} puan${saved.rival ? '' : best}`, main: { label: goOn(night), act } };
  }
  // That night is lost: whoever goes on goes into the next one
  const { walkedOut } = HOME_SIGNS;
  const price = resume.fatal ? walkedOut.ends : `${setting.words.meter} ${formatCost(CONFIG.meter.abandoned)}`;
  return {
    status: walkedOut[resume.certain ? 'certain' : 'unsure'].replace('{n}', String(night)).replace('{bedel}', price),
    main: { label: resume.fatal ? walkedOut.see : HOME_SIGNS.goPast.replace('{n}', String(night + 1)), act },
  };
}

/** Where the story stands, and the way into it. */
export const isNoteWaiting = ({ story }: Profile): boolean => story.inherited !== null && !story.inheritedRead;

function taleOffer(profile: Profile, { onStory }: StartActions): { isWaiting: boolean; status: string; label: string; main: Choice } {
  const { story } = profile;
  const label = !story.opened
    ? `Hikâye · ${LAST_NIGHT} gece`
    : story.morning && story.morning.n < LAST_NIGHT
      ? `${storyLabel(storyEntry(story.morning.n))} sabahı`
      : story.night > LAST_NIGHT
        ? `${storyEntry(LAST_NIGHT).chapter.title} · Sabah`
        : storyLabel(storyEntry(story.night));
  const isWaiting = isNoteWaiting(profile);
  return {
    isWaiting,
    label,
    status: isWaiting ? 'İskelede seni bekleyen bir not var.' : story.opened ? label : FENER_STORY.tagline,
    main: { label: story.opened ? 'Devam' : 'Başla', act: onStory },
  };
}

// --- The other places ----------------------------------------------------------------

/** `playing`: some other tab is in the middle of it. What is stored looks abandoned then, and is not. */
export function dailyLine(profile: Profile, today: number, playing: boolean): string {
  const { daily } = HOME_SIGNS;
  const state = playing ? daily.elsewhere : { open: daily.open, played: daily.played.replace('{puan}', formatScore(profile.daily?.score ?? 0)), abandoned: daily.abandoned }[dailyStatus(profile.daily, today)];
  return `${dailySurpriseName(today)} · ${state}`;
}

export function dailyPane(profile: Profile, today: number, playing: boolean, onDaily: () => void): Pane {
  const status = dailyStatus(profile.daily, today);
  const kind = dailySurprise(today);
  const surprise = surprisesOf(OFFICE, kind ? [kind] : [])[0];
  const streak = currentStreak(profile.daily, today);
  return {
    title: `Günün Nöbeti #${today}`,
    body: [
      h(
        'div',
        { class: 'tonight' },
        h('span', { class: 'tonight__icon' }, conditionIcon(OFFICE, kind)),
        h('div', {}, h('h3', {}, dailySurpriseName(today)), ...(surprise ? [h('p', {}, surprise.announcement)] : [])),
      ),
      h('p', { class: 'window__text' }, playing ? 'Bu gece başka bir sekmede oynanıyor. Orada bitince buradan oynayabilirsin.' : {
        open: 'Herkese aynı gece, tek resmi hak. Hatalar burada daha pahalı.',
        played: `Resmi skorun ${formatScore(profile.daily?.score ?? 0)}. Artık antrenman.`,
        abandoned: 'Resmi nöbet yarıda kaldı. Artık antrenman.',
      }[status]),
      ...(streak > 0 ? [h('p', { class: 'streak' }, `Üst üste ${streak} gün${status === 'open' ? '. Bugün de oynarsan sürer.' : '.'}`)] : []),
      ...(playing ? [] : [gameButton('gbtn--primary gbtn--big', HOME_SIGNS.daily[status === 'open' ? 'start' : 'practise'], '', onDaily)]),
    ],
  };
}

/** The latest link from a friend, a letter in a bottle: whose it is and what is going on with it. Only words while that night is being played. */
function letterOf(profile: Profile, today: number, onChallenge: (rival: Challenge) => void): { readonly from: string; readonly board: (leaving: (act: () => void) => () => void) => Board } | null {
  const news = challengeNews(profile, today);
  if (!news) return null;
  const { rival } = news;
  const name = rivalName(rival.name);
  const what = rival.kind === 'series' ? `${heldOut(rival.survived).toLocaleLowerCase('tr')}` : `Günün Nöbeti #${rival.day}, ${formatScore(totalScore(rival))} puan`;
  const line = {
    waiting: `${name} sıranı bekliyor: ${what}.`,
    running: `${name} ile kapışman sürüyor: ${what}.`,
    played: news.state === 'played' ? { win: `${name} ile kapıştın, kazandın.`, loss: `${name} ile kapıştın, bu sefer o kazandı.`, tie: `${name} ile kapıştın, berabere kaldınız.` }[news.verdict] : '',
  }[news.state];
  const label = { waiting: 'Linki aç', running: '', played: 'Bir daha kapış' }[news.state];
  return { from: name, board: (leaving) => ({ id: 'bottle', heading: HOME_SIGNS.headings.bottle, line, main: label ? { label, act: leaving(() => onChallenge(rival)) } : null }) };
}

const LETTER: IconPaths = ['M3.5 6.5h17v12h-17z', 'm4 7 8 6.5L20 7'];

/** The first sight of the island for somebody a keeper has sent. */
export function showArrival(root: HTMLElement, outfit: Outfit, { onStory, onHome }: { readonly onStory: () => void; readonly onHome: () => void }): void {
  const go = bigButton('gbtn--primary', 'Fenere git', FENER_STORY.tagline);
  go.addEventListener('click', onStory);
  const home = gameButton('gbtn--quiet', 'Ana ekrana git', '', onHome);
  const title = h('h1', { tabindex: '-1' }, 'İskelede seni bekleyen bir not var.');
  root.replaceChildren(
    h(
      'main',
      { class: 'screen vista vista--tall arrival', 'data-place': 'lighthouse' },
      vista(SCENE_ART.lighthouse, outfit, 0.1, [h('p', { class: 'arrival__place' }, FENER_STORY.title)], true),
      h(
        'div',
        { class: 'vista__body' },
        h(
          'div',
          { class: 'plate arrival__plate' },
          h('span', { class: 'pick__art' }, icon(LETTER)),
          title,
          h('nav', { class: 'arrival__cta' }, go, home),
        ),
      ),
    ),
  );
  title.focus({ preventScroll: true });
}

/** What someone sees after opening a friend's challenge link. */
export function showWelcome(
  root: HTMLElement,
  { rival, profile, today }: { rival: Challenge; profile: Profile; today: number },
  { onAccept, onHome, closet }: { onAccept: () => void; onHome: () => void; closet: Closet },
): void {
  const name = rivalName(rival.name);
  const own = isOwnLink(profile, rival);
  const points = h('strong', {}, `${formatScore(totalScore(rival))} puan`);

  const facts: (Node | string)[] =
    rival.kind === 'series'
      ? [
          `${settingById(rival.setting).words.run.name} (${settingById(rival.setting).name}): ${heldOut(rival.survived).toLocaleLowerCase('tr')}, ${rival.nightScores.length}. gecede düştü, `,
          points, '.',
        ]
      : [
          `Günün Nöbeti #${rival.day} (${dailySurpriseName(rival.day)}): `,
          rival.clockMinutes >= CONFIG.hoursPerNight * 60 ? 'sabahı gördü, ' : `${clockDative(rival.clockMinutes)} kadar dayandı, `,
          points, '.',
        ];
  const heading =
    own ? 'Bu senin linkin' : rival.kind === 'series' ? `${name}: ${heldOut(rival.survived)}. Sen?` : `${name} sana meydan okudu`;
  const note =
    rival.kind === 'series'
      ? 'Aynı geceler, aynı sürprizler, aynı teklifler.'
      : rival.day === today
        ? {
            open: `Bugünün nöbeti. Bu deneme resmi sayılır.`,
            played: `Bugünün nöbeti. Resmi skorun var, bu antrenman.`,
            abandoned: `Bugünün nöbeti. Resmi hakkın yarıda kaldı, bu antrenman.`,
          }[dailyStatus(profile.daily, today)]
        : 'Aynı gece, aynı alarmlar.';

  // Only a crafted link, or a clock that is behind, gets here before the day itself.
  const early = isTooEarly(rival, today);
  const accept = gameButton('gbtn--primary gbtn--big', own ? 'Kendinle kapış' : 'Kapış', early ? 'Bu nöbetin günü daha gelmedi. O gün yeniden aç.' : note);
  accept.disabled = early;
  accept.addEventListener('click', onAccept);
  const home = h('button', { type: 'button', class: 'gbtn gbtn--quiet' }, 'Ana ekrana git');
  home.addEventListener('click', onHome);

  const place = rival.kind === 'series' ? rival.setting : 'office';
  root.replaceChildren(
    h(
      'main',
      { class: 'screen vista welcome', 'data-place': place, style: `--tint: ${LOOK_INFO[rival.look].color}` },
      vista(SCENE_ART[place], rival, 0.1, [h('h1', {}, heading)]),
      h(
        'div',
        { class: 'vista__body' },
        h(
          'section',
          { class: 'plate rival' },
          ...(own ? [h('p', {}, 'Rakibine gönder, sıra onda. Kendini yenmek rozet kazandırmaz.')] : []),
          h('p', {}, ...facts),
          ...(rival.title ? [h('p', { class: 'rival__title' }, `Unvanı: ${titleById(rival.title, place).name}`)] : []),
        ),
        wardrobeDoor(closet).el,
        ...(isNewcomer(profile) ? [h('section', { class: 'plate welcome__how', 'aria-label': 'Nasıl oynanır' }, howToPlay(settingById(place)), ...breakRule())] : []),
        h('div', { class: 'welcome__cta' }, accept, home),
      ),
    ),
  );
}
