import { BUILDING } from '../../content/building';
import { CAT_GAME } from '../../content/cat-game';
import { GUIDE } from '../../content/team-guide';
import { FLAG_WORDS } from '../../content/flag';
import { TEAM_BOTS } from '../../content/team-bots';
import { TEAM } from '../../team/config';
import { LIFT_GAMES, type LiftGame } from '../../team/lift';
import { MAX_BUILDING_LENGTH, type Appearance, type ClientMessage } from '../../team/protocol';
import { h, setText } from '../dom';
import { icon } from '../icons';
import { LOBBY_OBJECTS } from '../../team/lobby-objects';
import { copyText } from '../storage';
import { hooksOf } from '../../team/doors';
import { LEVER, floorColor, lobbyDoors, type LiftPart } from '../team-art';
import { doorSize } from '../../team/building';
import { dressOf } from './dress';
import { spoken } from './names';
import { isLit, roomHelp, type HelpView } from './lobby-help';
import { Windows } from '../window';
import { wardrobeDoor, type Closet } from '../wardrobe';
import { photoName, type HouseWindows } from './house-windows';
import type { Dial } from './dial';
import type { PersonInfo } from '../../team/protocol';
import { NOTHING_CHOSEN, decodeWear, withFace, type Outfit } from '../../meta/wardrobe';
import type { TeamModel } from './model';
import { dress } from '../looks';
import { closePersonCard, faceOf, figureOf } from './person-card';
import { createSlowSender } from './slowly';

export interface LobbyActions {
  readonly send: (message: ClientMessage) => void;
  readonly onGuests: () => void;
  /** Out of the door, to the town. */
  readonly onLeave: () => void;
  readonly windows: HouseWindows;
  readonly link: string;
  readonly closet: Closet;
  /** What the others get to see of the player now. */
  readonly appearance: () => Appearance;
  /** They do not want to be the hidden cat, and what to do when they change their mind. */
  readonly shy: boolean;
  readonly onShy: (on: boolean) => void;
  readonly dial: Dial;
  /** There is a second game to choose. */
  readonly hasStudio: boolean;
  /** They have pressed the lift itself: from then on the picture is enough. */
  readonly knowsLift: () => boolean;
}

/** The room has answered by then, also when the slow sender was still busy. */
const ANSWER_MS = 4_000;

const switchOf = (input: HTMLInputElement, { name, note }: { readonly name: string; readonly note: string }): HTMLElement =>
  h('label', { class: 'switch' }, input, h('span', {}, h('strong', {}, name), h('small', {}, note)));

const GAMES: Readonly<Record<LiftGame, string>> = { night: 'Ekip Gecesi', words: BUILDING.tonight.words, roof: FLAG_WORDS.ask };

const HELP = ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z', 'M9.3 9.4a2.8 2.8 0 1 1 4.2 2.5c-1 .6-1.5 1.1-1.5 2.1', 'M12 17.1v.1'];
const COG = [
  'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  'm10.3 3-.5 2.4-1.7 1-2.3-.8-1.7 2.9 1.8 1.6v2l-1.8 1.6 1.7 2.9 2.3-.8 1.7 1 .5 2.4h3.4l.5-2.4 1.7-1 2.3.8 1.7-2.9-1.8-1.6v-2l1.8-1.6-1.7-2.9-2.3.8-1.7-1-.5-2.4z',
];
/** Head and shoulders, dashed (lobby.css): whoever is missing. */
const SOMEBODY = ['M12 3.5a4 4 0 1 1 0 8 4 4 0 0 1 0-8', 'M4.5 20.5c0-4.6 3.2-6.5 7.5-6.5s7.5 1.9 7.5 6.5'];
const DICE = ['M4 8.5 12 4l8 4.5v7L12 20l-8-4.5z', 'M4 8.5l8 4.5 8-4.5', 'M12 13v7', 'M12 8.4v.1', 'M8 13.6v.1', 'M16 13.6v.1'];
/** So long the good news about the link stays; the bad news stays with the link it leaves to be copied. */
const COPIED_MS = 6_000;

/**
 * What there is to press around the waiting room and in it: the ticket with the link, the corner with the
 * cog and what can be set behind it, and a drawer with the keys of the lift for whoever cannot press the picture. The things in the picture have a
 * button each for whoever goes by the keys.
 */
export function createLobbyPanel({ send, onGuests, onLeave, windows: house, link, closet, appearance, shy, onShy, dial, hasStudio, knowsLift }: LobbyActions) {
  const slow = createSlowSender(send, () => performance.now());

  // --- The ticket ---------------------------------------------------------------

  const count = h('strong', { class: 'num' });
  const crowd = h('span');
  const guests = h('button', { type: 'button', class: 'invite__count', title: 'Kişiler', 'aria-haspopup': 'dialog' }, count, crowd);
  guests.addEventListener('click', onGuests);
  const status = h('span', { class: 'invite__status', role: 'status' });
  /** The empty place of the lift's display, on the way to somebody who can take it. */
  const wanting = h('span', { class: 'invite__missing', hidden: true }, icon(SOMEBODY));
  /** On its way there. Not in the ticket, whose edge would cut it off. */
  const flyer = h('span', { class: 'invite__flyer', 'aria-hidden': 'true' }, icon(SOMEBODY));
  const copy = h('button', { type: 'button', class: 'gbtn' }, wanting, 'Linki kopyala');
  /** Only there when the browser does not let us copy. */
  const field = h('input', { class: 'num invite__link', readonly: true, value: link, 'aria-label': 'Oda linki', hidden: true });
  field.addEventListener('focus', () => field.select());
  let hushTimer: ReturnType<typeof setTimeout> | undefined;
  copy.addEventListener('click', async () => {
    const done = await copyText(link, document.body);
    clearTimeout(hushTimer);
    field.hidden = done;
    status.textContent = done ? 'Kopyalandı. Toplantı sohbetine yapıştır.' : 'Kopyalanamadı, linki elle seç.';
    if (done) hushTimer = setTimeout(() => { status.textContent = ''; }, COPIED_MS);
    else field.select();
  });
  const invite = h('section', { class: 'ticket ticket--team invite' }, guests, h('div', { class: 'invite__row' }, copy, field, status));

  // --- The corner ---------------------------------------------------------------

  /** Lies over the room (lobby-help.ts) while it is asked for. */
  const guide = h('div', { class: 'room-guide' });
  /** What of the room it is about. */
  let view: HelpView | null = null;
  let explained: LiftGame = 'night';
  const help = h('button', { type: 'button', class: 'gbtn lobby-corner__key', title: GUIDE.help.title, 'aria-label': GUIDE.help.title, 'aria-expanded': 'false' }, icon(HELP));
  /** The help of the word game is a window of its own, and it is fetched only when somebody asks for it. */
  let wordHelp: HTMLDialogElement | null = null;
  let asked = 0;
  const openWords = async (): Promise<void> => {
    const mine = ++asked;
    status.textContent = '';
    const page = await import('../../word-show/help').catch(() => null);
    // Asked again, gone up or gone home in the meantime
    if (mine !== asked) return;
    if (page) wordHelp = page.openWordHelp(document.body);
    else status.textContent = 'Anlatım gelmedi. Bir daha bas.';
  };
  const shutHelp = (): void => {
    asked++;
    const shown = guide.firstElementChild;
    if (shown) {
      // Whoever goes by the keys is back where they came from
      const had = shown === document.activeElement;
      guide.replaceChildren();
      help.setAttribute('aria-expanded', 'false');
      if (had) help.focus({ preventScroll: true });
    }
    wordHelp?.close();
    wordHelp = null;
  };
  // About the game whose key is lit
  help.addEventListener('click', () => {
    const wasOpen = guide.firstElementChild !== null;
    shutHelp();
    if (wasOpen) return;
    if (dial.setting.game === 'words') void openWords();
    else if (view) {
      const shown = roomHelp(view, dial.setting.game === 'night');
      explained = dial.setting.game;
      guide.append(shown);
      help.setAttribute('aria-expanded', 'true');
      shown.focus({ preventScroll: true });
    }
  });
  /** By this name the room picks something to wear for whoever has not. */
  let called = '';
  /** As the building sees us. A face it holds (team/mirror.ts) is the one in the mirror here, whatever has been chosen at home since; that one stays as it is. */
  let me: PersonInfo | null = null;
  const onFace = <T extends Outfit>(outfit: T, face: Outfit['wear']): T => ({ ...outfit, wear: withFace(outfit.wear ?? NOTHING_CHOSEN, face ?? NOTHING_CHOSEN) });
  const ours: Closet = {
    ...closet,
    isHeld: () => me?.held === true,
    owner: () => (me?.held ? onFace(closet.owner(), decodeWear(me.wear)) : closet.owner()),
    onWear: (outfit) => closet.onWear(me?.held ? onFace(outfit, closet.owner().wear) : outfit),
  };
  const wardrobe = wardrobeDoor(ours, {
    picture: (outfit) => figureOf(called, dress(outfit), 'closet-door__portrait'),
    onChange: () => slow.send({ t: 'look', ...appearance() }),
  });
  wardrobe.el.title = 'Dolap';
  /** The key of the sound is the same one all night; here it stands in this corner (play-view.ts). */
  const sound = h('div', { class: 'lobby-corner__sound' });
  const cog = h('button', { type: 'button', class: 'gbtn lobby-corner__key', title: 'Ayarlar', 'aria-label': 'Ayarlar', 'aria-haspopup': 'dialog' }, icon(COG));
  cog.addEventListener('click', () => setting.open('settings'));
  const corner = h('div', { class: 'lobby-corner' }, help, cog, wardrobe.el, sound);

  // --- For the host -------------------------------------------------------------

  /** What a key of the lift does is decided where its picture is (play-view.ts). */
  let press: (part: LiftPart) => void = () => {};
  const nightCount = h('output', { class: 'stepper__value num' });
  const step = (label: string, sign: string, part: LiftPart): HTMLButtonElement => {
    const button = h('button', { type: 'button', class: 'gbtn stepper__step', 'aria-label': label }, sign);
    button.addEventListener('click', () => {
      press(part);
      nightCount.textContent = `${dial.setting.nights} gece`;
    });
    return button;
  };
  /** What the switch was last set to by hand, until the room has said the same. */
  let wanted: boolean | null = null;
  const catGame = h('input', { type: 'checkbox', class: 'switch__box' });
  catGame.addEventListener('change', () => {
    wanted = catGame.checked;
    slow.send({ t: 'cats', on: catGame.checked });
  });
  // Neighbours: may guests loot, or only help?
  let wantedLoot: boolean | null = null;
  const manners = ([[false, GUIDE.guest.toggle.help], [true, GUIDE.guest.toggle.loot]] as const).map(([loot, text]) => {
    const button = h('button', { type: 'button', class: 'seg__opt' }, text);
    button.addEventListener('click', () => {
      wantedLoot = loot;
      slow.send({ t: 'loot', on: loot });
      showManners(loot);
    });
    return { loot, button };
  });
  const showManners = (on: boolean): void => manners.forEach(({ loot, button }) => button.setAttribute('aria-pressed', String(loot === on)));
  const mannersBox = h(
    'div', { class: 'helpers' },
    h('strong', { class: 'helpers__call', id: 'manners' }, GUIDE.guest.toggle.name), h('small', { class: 'helpers__hint' }, GUIDE.guest.toggle.note),
    h('div', { class: 'seg helpers__sizes', role: 'group', 'aria-labelledby': 'manners' }, ...manners.map(({ button }) => button)),
  );
  // Co-workers: how many people the building should have in all
  let wantedCrew: { readonly n: number; readonly until: number } | null = null;
  const sizes = [0, ...TEAM.bots.sizes].map((n) => {
    const button = h('button', { type: 'button', class: 'seg__opt' }, n === 0 ? TEAM_BOTS.lobby.none : String(n));
    button.addEventListener('click', () => {
      wantedCrew = { n, until: performance.now() + ANSWER_MS };
      slow.send({ t: 'crew', n });
      showCrew(n);
    });
    return { n, button };
  });
  const showCrew = (crew: number): void => sizes.forEach(({ n, button }) => button.setAttribute('aria-pressed', String(n === crew)));
  const crewHint = h('small', { class: 'helpers__hint' }, TEAM_BOTS.lobby.hint);
  const crewBox = h(
    'div', { class: 'helpers' },
    h('strong', { class: 'helpers__call' }, TEAM_BOTS.lobby.call), h('span', { class: 'helpers__count', id: 'crew-count' }, TEAM_BOTS.lobby.count),
    crewHint,
    h('div', { class: 'seg helpers__sizes', role: 'group', 'aria-labelledby': 'crew-count' }, ...sizes.map(({ button }) => button)),
  );
  const startWord = h('span');
  const startNote = h('span', { class: 'gbtn__note' });
  const start = h('button', { type: 'button', class: 'gbtn gbtn--primary gbtn--big' }, h('span', {}, startWord, startNote));
  start.addEventListener('click', () => press('call'));
  const games = LIFT_GAMES.filter((game) => game !== 'words' || hasStudio).map((game) => {
    const up = h('small');
    const button = h('button', { type: 'button', class: 'seg__opt' }, GAMES[game], up);
    button.addEventListener('click', () => press(game));
    return { game, button, up };
  });
  const gameKeys = h('div', { class: 'seg lift-panel__games', role: 'group', 'aria-label': 'Oyun' }, ...games.map(({ button }) => button));
  const name = h('input', { id: 'building-name', class: 'letters__name', type: 'text', maxlength: String(MAX_BUILDING_LENGTH), autocomplete: 'off', enterkeyhint: 'done' });
  const rename = h('form', { class: 'letters' }, h('label', { for: 'building-name' }, 'Binanın adı'), name, h('button', { type: 'submit', class: 'gbtn gbtn--small' }, 'As'));
  rename.addEventListener('submit', (e) => {
    e.preventDefault();
    slow.send({ t: 'building', name: name.value });
    name.blur();
  });
  // Leaving the field is enough; an empty one brings the first name back.
  name.addEventListener('change', () => slow.send({ t: 'building', name: name.value }));
  let shownName: string | null = null;

  // --- Behind the cog -------------------------------------------------------------

  const ownerTools = h('button', { type: 'button', class: 'gbtn gbtn--small', 'aria-haspopup': 'dialog' }, BUILDING.owner.label);
  ownerTools.addEventListener('click', () => {
    // One window at a time
    setting.close();
    house.open('owner');
  });
  // The name over the lifts is the owner's, the lever belongs to whoever starts tonight: mostly the same person
  const hosting = h('div', { class: 'lobby-settings__part' }, crewBox, switchOf(catGame, CAT_GAME.toggle), mannersBox);
  const owning = h('div', { class: 'lobby-settings__part' }, rename, ownerTools);
  // Everybody's own, and nobody hears of it
  const stayOut = h('input', { type: 'checkbox', class: 'switch__box' });
  stayOut.checked = shy;
  stayOut.addEventListener('change', () => onShy(stayOut.checked));
  const own = h('div', { class: 'stay-out' }, switchOf(stayOut, CAT_GAME.optOut));
  const role = h('button', { type: 'button', class: 'gbtn gbtn--quiet gbtn--small' });
  let watching = false;
  role.addEventListener('click', () => slow.send({ t: 'role', watch: !watching }));
  // The same elements for as long as we are here: `render` keeps them up to date, whether they are in sight or not
  const settings = h('div', { class: 'lobby-settings' }, hosting, owning, h('div', { class: 'lobby-settings__part' }, own, role));
  const setting = new Windows<'settings'>(() => ({ title: 'Bekleme odası', body: [settings] }), () => {});

  // --- Who plays on which floor -------------------------------------------------------

  let choose: (door: number) => void = () => {};
  let pull: (isDown: boolean) => void = () => {};
  /** In the drawer a row for each door, with the faces of those who hang there; over the picture a key for each. */
  const rows = h('div', { class: 'lift-doors', role: 'group', 'aria-label': 'Katlar' });
  const doorKeys = h('div', {});
  const lever = (className: string, ...inside: (Node | string)[]): HTMLButtonElement => {
    const key = h('button', { type: 'button', class: className, 'aria-label': 'Katları karıştır, basılı tut' }, ...inside);
    let since = -Infinity;
    const let_ = (): void => {
      // Too early: it fills by itself once, to say what it wants
      if (key.classList.contains('is-down') && performance.now() - since < 500 && !key.classList.contains('is-off')) key.classList.add('is-shown');
      key.classList.remove('is-down');
      pull(false);
    };
    key.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      since = performance.now();
      key.classList.remove('is-shown');
      key.classList.add('is-down');
      pull(true);
    });
    for (const type of ['pointerup', 'pointercancel', 'pointerleave', 'blur'] as const) key.addEventListener(type, let_);
    key.addEventListener('contextmenu', (e) => e.preventDefault());
    key.addEventListener('keydown', (e) => {
      if ((e.key !== 'Enter' && e.key !== ' ') || e.repeat) return;
      since = performance.now();
      key.classList.remove('is-shown');
      key.classList.add('is-down');
      pull(true);
    });
    key.addEventListener('keyup', (e) => { if (e.key === 'Enter' || e.key === ' ') let_(); });
    return key;
  };
  const mixKey = lever('gbtn lift-doors__mix', icon(DICE));
  const leverKey = lever('lobby-thing', 'Katları karıştır');
  Object.assign(leverKey.style, { left: `${LEVER.x}%`, top: `${LEVER.y}%`, width: `${LEVER.w}%`, height: `${LEVER.h}%` });
  const floorsBox = h('div', { class: 'lift-panel__doors' }, rows, mixKey);
  let shownDoors = '';
  let mixes = 0;
  function renderDoors(model: TeamModel): void {
    const isOn = model.doors > 1 && model.lift.game === 'night';
    floorsBox.hidden = doorKeys.hidden = leverKey.hidden = !isOn;
    if (!isOn) return;
    const can = model.canMix(isAtDoors());
    mixKey.classList.toggle('is-off', !can);
    mixKey.classList.toggle('is-wanted', can && (model.isStale || model.seated.some((p) => p.seat === null)));
    const { players, doors, isCat } = model;
    const key = JSON.stringify([doors, isCat, model.id, model.mix?.n, players.map((p) => [p.id, p.seat, p.name, p.look, p.wear, p.here])]);
    if (key === shownDoors) return;
    shownDoors = key;
    const isMixed = (model.mix?.n ?? 0) > mixes && mixes >= 0;
    mixes = model.mix?.n ?? 0;
    const hooks = hooksOf(model.seated, doors);
    const own = model.me?.seat;
    const focused = [rows, doorKeys].map((box) => [...box.children].indexOf(document.activeElement as HTMLElement));
    const rowOf = (door: number): HTMLButtonElement => {
      const here = players.filter((p) => p.seat === door);
      const label = `${door + 1}. kat: ${here.map(spoken).join(', ') || 'boş'}`;
      const row = h('button', { type: 'button', class: 'lift-doors__row', style: `--tint: ${floorColor(door)}`, 'aria-pressed': String(own === door), 'aria-label': label, disabled: isCat },
        h('strong', { class: 'lift-doors__number' }, String(door + 1)),
        h('span', { class: 'lift-doors__faces' }, ...here.map((p) => faceOf(p.name, dressOf(p), `lift-doors__face${p.id === model.id ? ' is-me' : ''}${p.here ? '' : ' is-away'}`)), ...Array.from({ length: Math.max(0, hooks[door]! - here.length) }, () => h('i', { class: 'lift-doors__free' }))));
      row.addEventListener('click', () => choose(door));
      return row;
    };
    rows.replaceChildren(...Array.from({ length: doors }, (_, door) => rowOf(door)));
    rows.classList.remove('is-mixed');
    if (isMixed) {
      void rows.offsetWidth;
      rows.classList.add('is-mixed');
    }
    const { w, h: high } = doorSize(doors);
    doorKeys.replaceChildren(...lobbyDoors(doors).map(({ x, y }, door) => thing(rows.children[door]!.getAttribute('aria-label')!, { x: x - w / 2, y: y - high, w, h: high }, () => choose(door), false)));
    // Whoever goes by the keys stays where they are
    [rows, doorKeys].forEach((box, i) => (box.children[focused[i]!] as HTMLElement | undefined)?.focus());
  }

  // --- The drawer of the lift --------------------------------------------------------

  const waitingFor = h('p', { class: 'lift-panel__wait' });
  const stepper = h('div', { class: 'stepper', role: 'group', 'aria-label': 'Kaç gece?' }, step('Bir gece az', '−', 'less'), nightCount, step('Bir gece fazla', '+', 'more'));
  const lift = h(
    'section', { class: 'lift-panel', 'aria-label': 'Asansör', hidden: true },
    h('div', { class: 'lift-panel__foot' }, gameKeys, floorsBox, waitingFor, stepper, start),
  );
  /** What is left of the panel when it is shut, where it was: nobody has to guess that the lift can be pressed. */
  const tab = h('button', { type: 'button', class: 'gbtn lift-tab', 'aria-expanded': 'false' }, h('span', { class: 'lift-tab__arrows', 'aria-hidden': 'true' }), 'Asansör');
  tab.addEventListener('click', () => open());
  /** Opened with the keys: they go back to where they came from. */
  let byKeys = false;
  function open(keys = false): void {
    byKeys = keys;
    // Dealt long ago: a drawer that opens would play it again
    rows.classList.remove('is-mixed');
    lift.hidden = false;
    tab.hidden = true;
    el.classList.add('is-lift-open');
    liftKey.setAttribute('aria-expanded', 'true');
    if (keys) (start.hidden ? (games.find(({ button }) => !button.disabled)?.button ?? cog) : start).focus();
  }
  /** Whoever goes on with something else: the panel is shut, and the link to copy by hand put away. */
  function close(): void {
    if (!field.hidden) {
      field.hidden = true;
      status.textContent = '';
    }
    if (lift.hidden) return;
    lift.hidden = true;
    tab.hidden = false;
    el.classList.remove('is-lift-open');
    liftKey.setAttribute('aria-expanded', 'false');
    if (byKeys) liftKey.focus();
    byKeys = false;
  }

  // --- The things in the picture ------------------------------------------------------

  interface Spot { readonly x: number; readonly y: number; readonly w: number; readonly h: number }
  const putAt = (key: HTMLElement, { x, y, w, h: high }: Spot): void => void Object.assign(key.style, { left: `${x}%`, top: `${y}%`, width: `${w}%`, height: `${high}%` });
  /** Over what it stands for, and seen only while it has the focus: a mouse or a finger presses the picture. */
  const thing = (label: string, spot: Spot, action: () => void, dialog = true): HTMLButtonElement => {
    const key = h('button', { type: 'button', class: 'lobby-thing', ...(dialog ? { 'aria-haspopup': 'dialog' } : {}) }, label);
    putAt(key, spot);
    key.addEventListener('click', action);
    return key;
  };
  const { board, book, photos: wall, wayOut, lift: { tap: liftBox } } = LOBBY_OBJECTS;
  const liftKey = thing('Asansör', liftBox, () => open(true), false);
  liftKey.setAttribute('aria-expanded', 'false');
  const photos = h('div');
  let shownPhotos: unknown = null;
  const things = h(
    'div', { class: 'lobby-things' },
    liftKey, thing(BUILDING.room.board, board.tap, () => house.open('season')), thing(BUILDING.room.book, book.tap, () => house.open('book')), photos,
    thing('KASABA', wayOut.tap, onLeave, false), doorKeys, leverKey,
  );

  const el = h('section', { class: 'lobby-panel', 'aria-label': 'Bekleme odası' }, things, lift, tab, invite, corner, flyer);

  let isAtDoors = (): boolean => false;
  function render(model: TeamModel): void {
    const { players, people, isHost, host } = model;
    const owls = [...people.values()].filter((p) => p.watch).length;
    setText(count, String(players.filter((p) => p.here).length));
    setText(crowd, ` oyuncu${owls > 0 ? `, ${owls} ${GUIDE.owl.mark}` : ''} burada${model.lift.studio?.n ? `, ${model.lift.studio.n}\u00a0üstte` : ''}`);
    const myName = people.get(model.id)?.name ?? '';
    const isNews = me?.held !== model.me?.held || (model.me?.held === true && me?.wear !== model.me.wear);
    me = model.me;
    // Somebody has turned the lift to another game: that was the help of this one
    if (guide.firstElementChild && dial.setting.game !== explained) shutHelp();
    view = { doors: model.doors, hasStudio, dress: me ? dressOf(me) : dress(ours.owner()) };
    if (myName !== called || isNews) {
      called = myName;
      wardrobe.redraw();
    }
    watching = model.isCat;
    setText(role, watching ? GUIDE.owl.leave : GUIDE.owl.join);
    if (model.building !== shownName) {
      shownName = model.building;
      name.value = shownName ?? '';
    }
    const { lift: set } = model;
    const { nights } = dial.setting;
    const may = model.mayCall(isAtDoors()) || (model.canFollow && model.lift.leaves === undefined);
    hosting.hidden = !isHost;
    stepper.hidden = !isHost || set.game !== 'night';
    start.hidden = !may;
    waitingFor.hidden = may;
    setText(nightCount, `${nights} gece`);
    for (const { game, button, up } of games) {
      button.setAttribute('aria-pressed', String(set.game === game));
      const n = game === 'words' ? (set.studio?.n ?? 0) : 0;
      setText(up, n > 0 ? `${n} kişi${set.studio?.live ? ' · yayında' : ''}` : '');
      // Whoever cannot choose can still go where others are
      button.disabled = !isHost && n === 0;
      if (game === 'roof') {
        button.hidden = set.roof?.due !== true;
      }
    }
    // One game alone is no choice
    gameKeys.hidden = games.filter(({ button }) => !button.hidden).length < 2;
    tab.classList.toggle('is-spare', knowsLift());
    owning.hidden = model.house?.mine !== true;
    if (model.house && model.house.photos !== shownPhotos) {
      shownPhotos = model.house.photos;
      photos.replaceChildren(...model.house.photos.map((photo, i) => thing(photoName(photo), { ...wall.tap, y: wall.tap.y + (i * wall.tap.h) / 3, h: wall.tap.h / 3 }, () => house.openPhoto(photo))));
    }
    if (wanted === model.catGame) wanted = null;
    catGame.checked = wanted ?? model.catGame;
    if (wantedLoot === model.lootGame) wantedLoot = null;
    showManners(wantedLoot ?? model.lootGame);
    own.hidden = watching || !model.catGame;
    // The room may say no to somebody who cannot make up their mind
    if (wantedCrew && (wantedCrew.n === model.crew || performance.now() > wantedCrew.until)) wantedCrew = null;
    showCrew(wantedCrew?.n ?? model.crew);
    // Somebody on a coffee break cannot start with us.
    const enough = model.canStart || model.canFollow;
    setText(crewHint, set.game === 'night' && players.filter((p) => p.here).length === 1 && !enough ? TEAM_BOTS.lobby.alone : TEAM_BOTS.lobby.hint);
    // Pressed too early it answers in the picture: what is missing blinks there
    start.classList.toggle('is-short', !enough);
    start.setAttribute('aria-disabled', String(!enough));
    const counts = set.leaves !== undefined;
    // Now it stops what it has started: red, like the key over the doors
    start.classList.toggle('gbtn--primary', !counts);
    start.classList.toggle('gbtn--danger', counts);
    // No colleague plays the word game: whoever is missing there comes by the link, and by nothing else
    const needs = set.game === 'words' && !enough && !counts;
    wanting.hidden = !needs;
    invite.classList.toggle('is-needed', needs);
    const rests = set.rest === true && set.game !== 'roof' && !counts && enough && !model.canFollow;
    setText(startWord, rests ? GUIDE.rest.yes : counts ? 'Dur' : model.canFollow ? 'Yukarı çık' : 'Asansörleri çağır');
    const floors = model.doors;
    renderDoors(model);
    setText(startNote, rests ? GUIDE.rest.why : counts ? 'Kapılar açılıyor' : model.canFollow ? `${set.studio?.n} kişi orada` : !enough ? (set.game === 'words' ? 'Bir kişi daha lazım' : set.game === 'roof' ? 'En az üç kişi lazım' : 'En az iki oyuncu lazım')
      : !isHost ? `${people.get(host)?.name ?? 'Odayı açan'} dalmış, sıra\u00a0sende`
      : set.game === 'words' ? `${model.heads.here} kişi stüdyoya çıkar` : set.game === 'roof' ? `${model.heads.here} kişi çatıya çıkar` : `${players.length} kişi ${floors === 1 ? 'tek katta' : `${floors} kata dağılır`}`);
    setText(waitingFor, counts ? 'Kapılar açılıyor' : `${people.get(host)?.name ?? 'Odayı açan'} herkes gelince çağıracak`);
  }

  /** The elevators are here: nobody reads on now. */
  const leave = (): void => {
    byKeys = false;
    close();
    shutHelp();
    setting.close();
    house.close();
    wardrobe.close();
    closePersonCard();
  };

  return {
    el, things, corner, sound, guide, render, open, close, leave,
    /** A press while the help is there ends it. True: it was meant for nothing that is lit, and does nothing else. */
    readOn(path: readonly EventTarget[], at: { readonly x: number; readonly y: number } | null): boolean {
      // The key of the help sees to itself
      if (!guide.firstElementChild || path.includes(help)) return false;
      shutHelp();
      return at !== null && view !== null && !isLit(at, view.doors, view.hasStudio);
    },
    /** Who answers the keys, and where the player stands. */
    wire(keys: (part: LiftPart) => void, atDoors: () => boolean, toDoor: (door: number) => void, lever: (isDown: boolean) => void): void {
      press = keys;
      choose = toDoor;
      pull = lever;
      isAtDoors = atDoors;
    },
    /** One more is needed who is no colleague: the link is the way to them. The empty place flies there from `from`, in pixels of the window. */
    pointAtLink(from: { readonly x: number; readonly y: number }): void {
      const { left, top, width, height } = wanting.getBoundingClientRect();
      const at = { left: left + width / 2, top: top + height / 2, '--from-x': from.x - left - width / 2, '--from-y': from.y - top - height / 2 };
      for (const [name, px] of Object.entries(at)) flyer.style.setProperty(name, `${px}px`);
      flyer.classList.remove('is-flying');
      invite.classList.remove('is-wanted');
      void invite.offsetWidth;
      invite.classList.add('is-wanted');
      flyer.classList.add('is-flying');
    },
    get isOpen(): boolean {
      return !lift.hidden;
    },
    stop(): void {
      shutHelp();
      clearTimeout(hushTimer);
      slow.stop();
    },
  };
}
