/**
 * The player's own flat: the games of one, each a model on the unit, and the picked one on the
 * big screen with what there is to do in it. The same things can be done here as on the signs
 * of the town (start.ts, whose words and offers are used); the town itself is behind the glass.
 */
import { badgesOnShow } from '../../meta/badges';
import { dailyStatus, dailySurprise, dateOf } from '../../meta/daily';
import { hasNewParts, isNewcomer, type Profile } from '../../meta/profile';
import type { Outfit } from '../../meta/wardrobe';
import { HOME_SIGNS, WHERE } from '../../content/home-signs';
import { settingById } from '../../settings';
import { OFFICE } from '../../settings/office';
import { createBadgeArt } from '../badge-art';
import { badgeCase } from '../badge-case';
import type { FlagSign } from '../../team/flag';
import type { Glance } from '../../team/glance';
import { h, setText } from '../dom';
import { MOON, POWER, conditionPaths, icon } from '../icons';
import { homeLife } from '../home-secrets';
import { dress } from '../looks';
import { RECORDS, type RecordId } from '../records';
import { ICONS, dailyPane, gameButton, rulesPane, isNoteWaiting, type StartActions, type StartInfo } from '../start';
import { createSoundButton, type SoundMode } from '../volume';
import { wardrobePane } from '../wardrobe';
import { wherePane } from '../where';
import { Windows, type Pane } from '../window';
import { LIGHTS_OUT, isMoving, motionAt, quack, type Answer, type Asked, type Noticed } from './answers';
import { paintCover, paintGlass } from './frame';
import { gamesOf, nightWindows, type Choice, type Game, type GameId } from './games';
import { BADGE_BOARD, PAGE, layoutOf, reach, type Box, type Layout } from './layout';
import type { Facts } from './models';
import { REFUSAL, STANDING, isTurning, poseOf, switched, type Playing } from './player';
import { paintGlow, paintLamp, paintLive, paintRoom, type Shown, type Thing } from './paint';
import './flat.css';

export interface FlatActions extends StartActions {
  /** The record player: what is on, heard or not, and something else to put on, or nothing. */
  readonly records: {
    readonly playing: () => RecordId | null;
    readonly put: (id: RecordId | null) => void;
    /** Whether there is a player in the room: on a narrow screen there is none, and nothing that could be taken off. */
    readonly isThere: (isThere: boolean) => void;
  };
  /** Out by the balcony door, to the town. */
  readonly onTown: () => void;
  /** Where the trial night is, for the pages of the dev server that have it. */
  readonly trial?: string;
}

/** The game on the screen, for a page that is drawn again meanwhile. */
let picked: GameId | null = null;

/** The big screen: off when somebody comes in from the town, on when they come back from a game. */
let isOn = false;

/** When somebody came in; the room is often drawn again before it has come up. */
let arrivedAt = -Infinity;
const COME_MS = 380;

/** Somebody new has pressed a model to look around; holds for as long as the page is open. */
let lookingAround = false;

/** The lamp on the desk stays as it was left while the page is open; so does what the duck said last. */
let isLampOff = false;
let lastQuack = '';

/** Takes down what the page before hung on the window. */
let leaveFlat: (() => void) | null = null;

type WindowName = 'daily' | 'badges' | 'how' | 'rules' | 'look';
const windows = new Windows<WindowName>(() => null, (name) => openers.get(name)?.focus());
/** What on the page opens each window, to give the focus back to. */
const openers = new Map<WindowName, { focus(): void }>();

/** What the page shows of the player now. A window may outlive the page it was opened from. */
let here: { outfit: Outfit; sound: SoundMode; redraw: () => void; readonly showGlance: (glance: Glance | null, flag: FlagSign | null) => void } | null = null;

/** Somebody has come to the plaza across the street, or gone. */
export function lookAcross(glance: Glance | null, flag: FlagSign | null): void {
  here?.showGlance(glance, flag);
}

/** As many badges as the board has hooks for. */
const HOOKS = 8;
/** How long the duck's words stay up. */
const QUACK_MS = 2600;
/** The bubble fades for so long; as in flat.css. */
const HUSH_MS = 240;
/** A squeak has to be over before the next. */
const SQUEAK_MS = 320;
/** The tail at rest is drawn this often; an answer every frame. */
const IDLE_MS = 90;

/** The one record there is. Another would be another entry in records.ts, and a way to choose. */
const THE_RECORD: RecordId = 'nightShift';

const isCalm = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches;

const place = (el: HTMLElement, { x, y, w, h: high }: Box, more = ''): void => el.setAttribute('style', `left:${x}px;top:${y}px;width:${w}px;height:${high}px;${more}`);

const isLiving = (thing: Thing): thing is Answer => thing === 'duck' || thing === 'cat' || thing === 'robot';

const hidden = (...words: string[]): HTMLElement => h('span', { class: 'visually-hidden' }, ...words);

/** A button that lies over a piece of the picture, with a name for whoever cannot see it. */
function hit(name: string, className: string, act: () => void, attrs: Record<string, string> = {}): HTMLButtonElement {
  const button = h('button', { type: 'button', class: `flat__hit ${className}`, ...attrs }, hidden(name));
  button.addEventListener('click', act);
  return button;
}

/** A run that goes on tomorrow or was left in the middle, the story halfway through, or a note from another keeper. */
const waitsIn = (profile: Profile, place: 'office' | 'lighthouse'): boolean =>
  profile.places[place].saved !== null || (place === 'lighthouse' && ((profile.story.opened && !profile.story.ended) || isNoteWaiting(profile)));
export const isAnythingWaiting = (profile: Profile): boolean => waitsIn(profile, 'office') || waitsIn(profile, 'lighthouse');

/**
 * What the screen shows first: what was played last. Unless something waits in another game and
 * nothing in that one: then the light on the set has blinked for the other.
 */
function firstShown({ profile, played, lastPlace }: StartInfo): GameId {
  // A note from another keeper is not left lying behind another game
  if (isNoteWaiting(profile)) return 'lighthouse';
  const last = played ?? lastPlace;
  if (last !== 'daily' && last !== 'trial' && waitsIn(profile, last)) return last;
  return (['office', 'lighthouse'] as const).find((place) => waitsIn(profile, place)) ?? last;
}

export function showFlat(root: HTMLElement, info: StartInfo, actions: FlatActions): void {
  const { profile, today, held } = info;
  leaveFlat?.();
  const listening = new AbortController();
  const { signal } = listening;
  openers.clear();
  // Not drawn again, but come back to
  if (!root.firstElementChild) {
    isOn = info.isScreenOn === true;
    // What they have just come back from; from the town, the screen is asked anew what it is to show
    picked = isOn ? (info.played ?? null) : null;
    arrivedAt = performance.now();
  }

  const games = gamesOf(actions.trial);
  let [glance, flag] = [info.glance ?? null, info.flag ?? null];
  const found = (id: string): Game => games.find((g) => g.id === id) ?? games[0]!;
  const isNew = (): boolean => isNewcomer(profile) && !lookingAround;
  // Somebody who has never played finds the office on the screen, whatever else they pressed
  let current = found(isNew() ? 'office' : (picked ?? firstShown(info)));
  const shines = (): boolean => isOn || isNew();
  const badges = badgesOnShow(profile.badges, actions.onTeam !== null);
  here = { outfit: { look: profile.look, wear: profile.wear }, sound: profile.sound.home, redraw: () => paint(), showGlance: (now, flies) => {
    [glance, flag] = [now, flies];
    if (page.isConnected) paint();
  } };
  const shared = here;

  const facts = (): Facts => {
    const kind = dailySurprise(today);
    const run = profile.places.office.saved;
    // A night that is running or has been walked out of counts as it stands
    return {
      windows: nightWindows(run?.series.night ?? 1),
      dress: dress(shared.outfit),
      day: { sign: kind ? conditionPaths(OFFICE.id, kind) : MOON, state: held.daily === true ? 'abandoned' : dailyStatus(profile.daily, today) },
      date: parseInt(dateOf(today), 10),
      now: new Date(),
    };
  };

  /** Whatever leaves for another screen, or opens a dialog of its own, puts the window away first. */
  const leaving = (act: () => void) => (): void => {
    windows.close();
    act();
  };

  const room = h('canvas', { class: 'flat__room', 'aria-hidden': 'true' });
  const lamp = h('canvas', { class: 'flat__lamp', 'aria-hidden': 'true' });
  const live = h('canvas', { class: 'flat__live', 'aria-hidden': 'true' });
  const tv = h('canvas', { class: 'flat__tv', 'aria-hidden': 'true' });
  const glow = h('canvas', { class: 'flat__glow', 'aria-hidden': 'true' });

  const door = hit(HOME_SIGNS.leave, 'flat__door', leaving(actions.onTown));
  const name = h('h2', { class: 'flat__name' });
  const line = h('p', { class: 'flat__line' });
  const menu = h('div', { class: 'flat__menu' });
  // How the game on the screen is played, for whoever wants to know before; nobody new is sent to read first
  const rulesOf = hidden();
  const rules = h('button', { type: 'button', class: 'flat__rules', 'aria-haspopup': 'dialog' }, icon(ICONS.help), rulesOf);
  openers.set('rules', rules);
  rules.addEventListener('click', () => open('rules'));
  const power = hit(HOME_SIGNS.screenOn, 'flat__power', () => {
    turnOn();
    // The button that was pressed is gone
    menu.querySelector<HTMLElement>('.gbtn')?.focus({ preventScroll: true });
  });
  power.append(h('span', { class: 'flat__standby' }, icon(POWER)));
  const screen = h('section', { class: 'flat__screen' }, name, line, menu, rules);
  const models = games.map((game) => hit(game.name, 'flat__model', () => pick(game.id), { 'data-game': game.id }));

  const paneOf = (window_: WindowName): Pane | null => {
    switch (window_) {
      case 'daily':
        return dailyPane(profile, today, held.daily === true, () => {
          // Never a night other than the one described in there: if that is over, the window says so now.
          if (actions.isCurrent()) leaving(() => actions.onDaily(today))();
        });
      case 'badges':
        return { title: `Rozetler ${profile.badges.length}/${badges.length}`, body: [badgeCase(profile.badges, actions.onTeam !== null, actions.secrets.found().length)] };
      case 'how':
        return wherePane(dress(shared.outfit), actions.onTeam !== null);
      case 'rules':
        return current.rules ? rulesPane(current.name, settingById(current.rules)) : null;
      case 'look':
        return wardrobePane({ ...actions.closet, owner: () => ({ ...shared.outfit, badges: profile.badges }) }, (outfit) => {
          here!.outfit = outfit;
          here!.redraw();
        });
    }
  };
  const open = (window_: WindowName): void => {
    actions.isCurrent();
    windows.open(window_);
  };
  const opener = (window_: WindowName, button: HTMLButtonElement): HTMLButtonElement => {
    openers.set(window_, button);
    return button;
  };

  // The badges really earned, the latest of them; the rest of the hooks show what is still to come
  const owned = badges.filter((b) => profile.badges.includes(b.id)).sort((a, b) => profile.badges.indexOf(a.id) - profile.badges.indexOf(b.id)).slice(-HOOKS);
  const open_ = badges.filter((b) => !profile.badges.includes(b.id)).slice(0, HOOKS - owned.length);
  const pegs = opener('badges', hit(`Rozetler ${profile.badges.length}/${badges.length}`, 'flat__badges', () => open('badges'), { 'aria-haspopup': 'dialog' }));
  const art = [...owned.map((b) => createBadgeArt(document, b.id, { size: 32 })), ...open_.map((b) => createBadgeArt(document, b.id, { size: 32, locked: true }))];
  pegs.append(...art);

  const news = h('span', { class: 'dock__news', hidden: !hasNewParts(profile) }, hidden(' Yeni parça var.'));
  const rack = opener('look', hit('Dolap', 'flat__wardrobe', () => {
    news.hidden = true;
    actions.closet.onOpen();
    open('look');
  }, { 'aria-haspopup': 'dialog' }));
  rack.append(news);

  const tab = (window_: WindowName, sign: Element, label: string): HTMLButtonElement => {
    const button = h('button', { type: 'button', class: 'gbtn dock__tab', title: label, 'aria-haspopup': 'dialog' }, sign, hidden(label));
    button.addEventListener('click', () => open(window_));
    return opener(window_, button);
  };
  const dock = h('nav', { class: 'dock', 'aria-label': 'Menü' }, tab('how', h('span', { class: 'dock__icon' }, icon(ICONS.help)), WHERE.title), createSoundButton('gbtn dock__tab', shared.sound, (mode) => {
    shared.sound = mode;
    actions.onSound(mode);
    showPlayer();
  }).el);

  // --- What answers a press ------------------------------------------------------
  const asked: Asked = {};
  const bubble = h('p', { class: 'flat__bubble', role: 'status', hidden: true });
  let quiet = 0;
  const hush = (): void => {
    bubble.classList.add('is-going');
    quiet = window.setTimeout(() => (bubble.hidden = true), HUSH_MS);
  };
  const say = (words: string): void => {
    lastQuack = words;
    setText(bubble, words);
    bubble.hidden = false;
    bubble.classList.remove('is-going');
    window.clearTimeout?.(quiet);
    quiet = window.setTimeout(hush, QUACK_MS);
    answer('duck');
  };
  let squeaked = -Infinity;
  const duckButton = hit('Ördek', 'flat__duck', () => {
    const now = performance.now();
    if (now - squeaked >= SQUEAK_MS) {
      squeaked = now;
      actions.secrets.play('squeak');
    }
    say(quack(lastQuack, Math.random()));
  }, { 'data-own-sound': '' });
  const catButton = hit('Kedi', 'flat__cat', () => {
    actions.secrets.play('meow');
    answer('cat');
  });
  const robotButton = hit('Süpürge', 'flat__robot', () => answer('robot'));
  const lampButton = hit('Lamba', 'flat__switch', () => {
    isLampOff = !isLampOff;
    actions.secrets.play('lamp');
    setLamp();
    if (isLampOff) say(LIGHTS_OUT);
  });
  // It may have been on since before the page was drawn, today or another day: then it is in full swing
  let deck: Playing = actions.records.playing() ? { ...STANDING, on: true, since: performance.now() - 60_000 } : STANDING;
  const isMuted = (): boolean => shared.sound === 'off';
  const playerButton = hit(HOME_SIGNS.player, 'flat__player', () => {
    if (actions.records.playing()) actions.records.put(null);
    else if (isMuted()) {
      deck = { ...deck, refused: performance.now() };
      window.setTimeout(showPlayer, REFUSAL);
    } else actions.records.put(THE_RECORD);
    showPlayer();
  });
  /** What the player does follows from what is on, whoever has changed that. */
  function showPlayer(): void {
    const on = actions.records.playing() !== null;
    if (on !== deck.on) deck = switched(deck, on, performance.now());
    playerButton.setAttribute('aria-pressed', String(on));
    playerButton.replaceChildren(hidden(HOME_SIGNS.player, isMuted() ? HOME_SIGNS.playerMuted : ''));
    if (!signal.aborted) drawLive(performance.now());
    run();
  }
  const setLamp = (): void => {
    lampButton.setAttribute('aria-pressed', String(!isLampOff));
    page.classList.toggle('is-lamp-off', isLampOff);
  };

  const page = h('main', { class: 'flat', tabindex: '-1' }, room, lamp, live, glow, tv, door, power, screen, ...models, pegs, rack, duckButton, bubble, catButton, lampButton, robotButton, playerButton, dock,
    // Why somebody who followed a link has landed here
    ...(info.notice ? [h('p', { class: 'home__notice', role: 'status' }, info.notice)] : []));
  /** The first night, for somebody who has never played. A press on the picture only points at the button: nobody starts a night by looking. */
  const begin = leaving(() => actions.onNewSeries('office'));
  const nudge = (el: HTMLElement): void => {
    el.classList.remove('is-wanted');
    void el.offsetWidth;
    el.classList.add('is-wanted');
  };
  screen.addEventListener('click', (e) => {
    if (isNew() && !(e.target as Element | null)?.closest('button')) nudge(menu);
  });

  const buttonOf = ({ label, note = '', isMain, act, href }: Choice): HTMLElement => {
    const className = isMain ? 'gbtn--primary' : '';
    if (href !== undefined) return h('a', { class: `gbtn ${className}`, href }, label);
    return gameButton(className, label, note, act);
  };

  function renderScreen(): void {
    const { first } = HOME_SIGNS;
    const { status, choices } = isNew()
      ? { status: '', choices: [{ label: first.start, note: first.note, isMain: true, act: begin }] }
      : current.shown({ info, actions, leaving });
    screen.hidden = !shines();
    power.hidden = shines();
    power.classList.toggle('is-waiting', isAnythingWaiting(profile));
    setText(name, current.name);
    rules.hidden = isNew() || !current.rules;
    rules.title = WHERE.rules.replace('{ad}', current.name);
    setText(rulesOf, rules.title);
    setText(line, status);
    line.hidden = status === '';
    const buttons = choices.map((choice) => {
      if (choice.opens !== 'daily') return buttonOf(choice);
      const button = gameButton('', choice.label, '', () => open('daily'));
      // The model, while another game is on the screen
      openers.set('daily', { focus: () => (current.id === 'daily' ? button : models[games.findIndex((g) => g.id === 'daily')]!).focus() });
      return button;
    });
    menu.replaceChildren(...buttons);
    screen.setAttribute('data-game', current.id);
    models.forEach((button, i) => button.setAttribute('aria-pressed', String(shines() && games[i] === current)));
  }

  /** The screen comes on, with whatever is on it; or goes over to another game. */
  function turnOn(): void {
    const wasOn = shines();
    isOn = true;
    renderScreen();
    paint();
    // The set comes up from a line across the glass; one that was on goes dark for a blink
    tv.classList.remove('is-changing', 'is-coming-on');
    void tv.offsetWidth;
    tv.classList.add(wasOn ? 'is-changing' : 'is-coming-on');
  }

  function pick(id: GameId): void {
    picked = id;
    // Trying a model is looking around: the light comes up
    lookingAround = true;
    current = found(id);
    turnOn();
  }

  // --- Movement ------------------------------------------------------------------
  let drawn: Shown | null = null;
  let liveCtx: CanvasRenderingContext2D | null = null;
  let glowCtx: CanvasRenderingContext2D | null = null;
  const noticed: Noticed = {};
  /** The thing that is lit under a pointer or the keyboard. */
  let over: Thing | null = null;
  let frame = 0;
  let lastDrawn = 0;

  function drawLive(now: number): void {
    if (!drawn || !liveCtx) return;
    liveCtx.clearRect(0, 0, drawn.layout.w, drawn.layout.h);
    paintLive(liveCtx, drawn, isCalm() ? motionAt({}, 0) : motionAt(asked, now, noticed), { pose: poseOf(deck, now, isMuted(), isCalm()), label: RECORDS[THE_RECORD].label });
    lastDrawn = now;
  }
  function tick(now: number): void {
    frame = 0;
    if (signal.aborted || !page.isConnected) return leaveFlat?.();
    if (isMoving(asked, now, noticed) || isTurning(deck, now) || now - lastDrawn >= IDLE_MS) drawLive(now);
    run();
  }
  /** Frames come while the page is seen, and none for whoever wants nothing to move. */
  function run(): void {
    if (frame || !liveCtx || isCalm() || document.hidden || signal.aborted) return;
    frame = requestAnimationFrame(tick);
  }
  function stop(): void {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
  }
  function answer(what: Answer): void {
    asked[what] = performance.now();
    run();
  }
  function drawGlow(): void {
    if (!drawn || !glowCtx) return;
    glowCtx.clearRect(0, 0, drawn.layout.w, drawn.layout.h);
    if (over) paintGlow(glowCtx, drawn, over);
  }
  /**
   * The thing itself answers a pointer: what lives moves, the rest is a little brighter.
   * Where nothing is to move, brightness is the answer of them all.
   */
  function notice(thing: Thing, on: boolean): void {
    if (isLiving(thing) && !isCalm()) {
      noticed[thing] = { at: performance.now(), on };
      return run();
    }
    if (on) {
      over = thing;
      glow.setAttribute('data-over', thing);
      drawGlow();
    } else if (over !== thing) return;
    else over = null;
    // What was drawn stays while it fades out
    glow.classList.toggle('is-on', over !== null);
  }
  function answering(button: HTMLElement, thing: Thing): void {
    // A finger does not hover: nothing would take the answer back
    button.addEventListener('pointerenter', (e) => void ((e as PointerEvent).pointerType !== 'touch' && notice(thing, true)));
    button.addEventListener('pointerleave', () => notice(thing, false));
    button.addEventListener('focus', () => void (button.matches(':focus-visible') && notice(thing, true)));
    button.addEventListener('blur', () => notice(thing, false));
  }

  /** Puts everything where the window now wants it, and draws it where there is something to draw on. */
  function paint(): void {
    // Not the window: a phone says it is wider for as long as anything has stuck out of it, as the town does on the way in
    const [w, high] = [page.clientWidth || window.innerWidth || PAGE.w, page.clientHeight || window.innerHeight || PAGE.h];
    const layout: Layout = layoutOf(w, high, games.length);
    page.setAttribute('class', `flat flat--${layout.kind}${isNew() ? ' is-newcomer' : ''}${isLampOff ? ' is-lamp-off' : ''}`);
    place(door, layout.door);
    place(screen, layout.screen);
    place(power, layout.screen);
    place(tv, layout.screen);
    name.setAttribute('style', `color:${current.ink};font-size:${Math.max(24, 52 * layout.s)}px`);
    models.forEach((button, i) => place(button, reach(layout.models[i]!)));
    place(pegs, reach(layout.badges));
    place(rack, reach(layout.rail));
    const hook = (layout.badges.w * 32) / BADGE_BOARD.w;
    for (const one of art) {
      one.setAttribute('width', String(hook));
      one.setAttribute('height', String(hook));
    }
    place(duckButton, reach(layout.duck));
    place(catButton, reach(layout.cat));
    actions.records.isThere(layout.player !== null);
    for (const [button, box] of [[lampButton, layout.lamp], [robotButton, layout.robot], [playerButton, layout.player]] as const) {
      button.hidden = !box;
      if (box) place(button, reach(box));
    }
    // Beside the bird in the wide room, over it on a narrow screen: pushed in from the edge where it has to be, the tail towards the duck
    const beak = layout.duck.x + layout.duck.w / 2;
    const beside = layout.kind === 'wide' ? layout.duck.w * 0.9 : -24;
    const left = Math.max(8, Math.min(w - 164, beak + beside));
    bubble.setAttribute('style', `left:${left}px;top:${layout.duck.y - 10}px;--tail:${Math.max(6, Math.min(120, beak - left - 9))}px`);
    draw(layout);
  }

  function draw(layout: Layout): void {
    const d = window.devicePixelRatio || 1;
    const sized = (canvas: HTMLCanvasElement, width: number, height: number): CanvasRenderingContext2D | null => {
      canvas.width = Math.round(width * d);
      canvas.height = Math.round(height * d);
      const ctx = canvas.getContext('2d');
      ctx?.setTransform(d, 0, 0, d, 0, 0);
      return ctx;
    };
    const [roomCtx, lampCtx] = [sized(room, layout.w, layout.h), sized(lamp, layout.w, layout.h)];
    liveCtx = sized(live, layout.w, layout.h);
    glowCtx = sized(glow, layout.w, layout.h);
    const tvCtx = sized(tv, layout.screen.w, layout.screen.h);
    // Without something to draw on, as in a test, there are only the buttons
    if (!roomCtx || !lampCtx || !liveCtx || !tvCtx) return;
    const shown: Shown = { layout, games, picked: shines() ? current : null, facts: facts(), moon: homeLife().moon, plaza: actions.onTeam ? (profile.buildings.at(-1)?.name ?? HOME_SIGNS.names.team) : null, glance: actions.onTeam ? glance : null, flag: actions.onTeam ? flag : null };
    paintRoom(roomCtx, shown);
    paintLamp(lampCtx, shown);
    drawn = shown;
    drawLive(performance.now());
    drawGlow();
    if (!shines()) paintGlass(tvCtx, layout.screen.w, layout.screen.h);
    else if (current.picture) paintCover(tvCtx, current.picture(today), shown.facts.dress, layout.screen.w, layout.screen.h, d);
  }

  leaveFlat = () => {
    listening.abort();
    stop();
    window.clearTimeout?.(quiet);
  };
  for (const [button, thing] of [[door, 'door'], [pegs, 'badges'], [rack, 'wardrobe'], [duckButton, 'duck'], [catButton, 'cat'], [lampButton, 'lamp'], [robotButton, 'robot'], [playerButton, 'player']] as const) answering(button, thing);
  models.forEach((button, i) => answering(button, games[i]!.id));
  root.replaceChildren(page);
  // The room comes up out of the dusk, never out of nothing, and goes on from where it was if the page is drawn again meanwhile
  const gone = performance.now() - arrivedAt;
  if (gone < COME_MS) page.animate?.([{ opacity: 0.35, transform: isCalm() ? 'none' : 'scale(1.05)' }, { opacity: 1, transform: 'none' }], { duration: COME_MS, delay: -gone, easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)' });
  renderScreen();
  paint();
  windows.refresh(paneOf);
  setLamp();
  showPlayer();
  document.addEventListener('visibilitychange', () => (document.hidden ? stop() : run()), { signal });
  window.addEventListener('resize', () => (page.isConnected ? paint() : leaveFlat?.()), { signal });
  // The sign on the plaza and the date on the calendar want the fonts of the page
  void document.fonts?.ready.then(() => { if (!signal.aborted && page.isConnected) paint(); });
}
