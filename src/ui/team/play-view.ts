import { BUILDING } from '../../content/building';
import { CAT_GAME } from '../../content/cat-game';
import { LOBBY_FUN } from '../../content/lobby-fun';
import { GUIDE } from '../../content/team-guide';
import { TEAM_TOOLS } from '../../content/team-tools';
import { ACTIONS, CONFIG, distance, stationOf, type Action, type Point } from '../../engine';
import { OFFICE } from '../../settings/office';
import { surprisesOf } from '../../settings';
import { BASEMENT, BASEMENT_ROOM, LOBBY, LOBBY_ROOM, OFFICE_ELEVATOR, RIDING, besideDoor, doorSize, outside, type Place } from '../../team/building';
import { TEAM } from '../../team/config';
import type { LiftSetting } from '../../team/lift';
import { hasteOf } from '../../team/lobby-fun';
import { LOBBY_OBSTACLES } from '../../team/lobby-objects';
import { robotAt } from '../../team/robot';
import type { ClientMessage, Emote, LobbyFun, PersonInfo, RoomEvent, ServerMessage } from '../../team/protocol';
import { STANDING, chairPace, isLoot, isTool, roll, type Roll, type Thing } from '../../team/things';
import { NOTICES } from '../../team/words';
import { actionSound } from '../place-sounds';
import { h, setText } from '../dom';
import { actionName, formatClock, formatCost, formatMeter, formatScore } from '../format';
import { STAMPS } from '../device';
import { confirmDialog } from '../confirm';
import { nearestStation } from '../last-seconds';
import { conditionIcon, perkIcons } from '../parts';
import { setDawn } from '../sky';
import type { Sound } from '../sound';
import { createSoundButton, type SoundMode } from '../volume';
import { LOBBY_OBJECTS, floorColor, floorStatus, lobbyDoors, type LiftPart, type LobbyThing } from '../team-art';
import { mix } from '../scene/paint';
import { drawThing } from '../team-art/things-art';
import { DOWN, HOUSE_W, besidePlan, betweenPlans, lobbyPlan, phonePlan, closedPlan, lookInto, openPlan, levelAt, roomRect, standApart, type HousePlan, type Taken } from '../team-art/house-plan';
import { ease } from '../team-art/light-map';
import { LOOK_INFO } from '../looks';
import { playCue, type Cue } from './cues';
import type { TagSound } from './tags-show';
import { beside, isAtHome, standWith } from './dawn-show';
import { createDawnPanel } from './dawn-panel';
import { openPersonCard } from './person-card';
import { Director } from './director';
import { fallsTo } from './duty';
import { FUSE_S } from './fuse';
import { groundOf, isInside } from './geometry';
import { HousePicture } from './house-picture';
import type { HouseWindows } from './house-windows';
import type { Dress } from '../scene/wardrobe';
import { dressOf } from './dress';
import { lobbyMoment } from './lobby-house';
import { PASSAGE, foldLobby, onTheWay } from './passage';
import type { createLobbyPanel } from './lobby-panel';
import { isClose, placeName, type News, type TeamModel } from './model';
import { gear, spoken } from './names';
import { NightHouse, openAt, pictured } from './night-house';
import { createTeamPanel } from './panel';
import { tap } from './press';
import { createProwl } from './prowl';
import { RoomScene, type SceneOptions } from './room-scene';
import { COLUMN, OUTSIDE } from './bubble-plan';
import type { Dial } from './dial';
import type { Learned } from './learned';
import type { LineUse } from './support-line';
import { largeness } from '../large';
import { taskOf, type Task } from './task';
import { Walker } from './walker';

/** Physical keys, so they sit in the same place on every keyboard layout. */
const DIRECTION_KEYS: Readonly<Record<string, Point>> = {
  KeyW: { x: 0, y: -1 }, ArrowUp: { x: 0, y: -1 }, KeyS: { x: 0, y: 1 }, ArrowDown: { x: 0, y: 1 },
  KeyA: { x: -1, y: 0 }, ArrowLeft: { x: -1, y: 0 }, KeyD: { x: 1, y: 0 }, ArrowRight: { x: 1, y: 0 },
};
/** Signals of the players, with the keys around WASD. */
const SIGNALS: readonly { readonly k: Emote; readonly key: string; readonly code: string; readonly face: string; readonly label: string }[] = [
  { k: 'ok', key: 'Q', code: 'KeyQ', face: '👍', label: 'Tamam' },
  { k: 'help', key: 'E', code: 'KeyE', face: '🆘', label: 'Yardım!' },
  { k: 'coffee', key: 'R', code: 'KeyR', face: '☕', label: 'Kahve?' },
  { k: 'laugh', key: 'F', code: 'KeyF', face: '😹', label: 'Gülen kedi' },
];
/** Slower than the rules allow, so an owl glides instead of racing. */
const OWL_SPEED = 46;
/** What the whole lobby says at once is heard, too; a single sign is not. */
const CHORUS_SOUNDS = { like: 'correct', help: 'alarm', coffee: 'rest', laugh: 'meow' } as const;
/** Several people answer alarms here; the bell must not ring all the time. */
const BELL_MS = 1200;
const LOW_ENERGY = 35;
const SINK_MS = 110;
/** Longest stretch walked in one go. */
const STRIDE_S = 0.1;
const CHOOSER = -1;
/** After the number keys have changed their meaning, swallow a press meant for what was there before. */
const MISFIRE_MS = 300;
const LOG_SECONDS = 6;
/** How long the camera takes from the whole building to our floor, and how long it looks at it first. */
const DESCENT = { looks: 0.55, ends: 2.15 } as const;
/** A night this young is still beginning, also for whoever's page took its time. */
const BEGINNING_MS = 5_000;
/** So long our tag waits over our head after the lever's show, before it goes and we go after it. */
const FOLLOW_MS = 350;
/** Pictures of the building a second while nothing in it is in a hurry. */
const HOUSE_FPS = 12;
/** Frames longer than this are slow; after so many of them the light is painted more coarsely. */
const SLOW_S = 1 / 34;
const SLOW_FRAMES = 40;
/** Waiting this long for the server before asking for the same thing once more. */
const REPEAT_MS = 1_000;
/** This close to its front, one stands before a thing in the lobby. */
const AT_THING = 3;

const TAG_CUES = { pulled: 'liftDoors', shuffled: 'liftCounts', hung: 'liftKey', hungOwn: 'fitted', fell: 'lost' } as const satisfies Record<TagSound, Cue>;
/** Leaning against the door to the town for this long opens it: whoever only strolls past it stays. */
const PUSH_MS = 350;
/** The doors open on the way to the studio, and one sees oneself step in. */
const GO_UP_MS = 1_300;

/** The same question as for `.keys-only` in the style sheet. */

export interface PlayViewOptions {
  readonly model: TeamModel;
  readonly now: () => number;
  readonly send: (message: ClientMessage) => void;
  readonly sound: Sound;
  readonly soundMode: () => SoundMode;
  readonly onSoundMode: (mode: SoundMode) => void;
  readonly onLeave: () => void;
  readonly onGuests: () => void;
  /** Behind the things in the lobby. */
  readonly windows: HouseWindows;
  readonly lobbyPanel: ReturnType<typeof createLobbyPanel>;
  readonly scene: SceneOptions;
  /** What this player's hands know by now. */
  readonly learned: Learned;
  readonly lineUse: LineUse;
  /** The same for the lift: has it ever been pressed in the picture? */
  readonly liftUse: LineUse;
  readonly dial: Dial;
  /** Out of this page, up to the studio of this building; without one there is none. */
  readonly onStudio?: () => void;
}

/** Lobby, elevators and nights: everything that happens in a room one can walk around in. */
export function createPlayView({ model, now, send, sound, soundMode, onSoundMode, onLeave, onGuests, windows, lobbyPanel, scene: sceneOptions, learned, lineUse, liftUse, dial, onStudio }: PlayViewOptions) {
  const listeners = new AbortController();
  const { signal } = listeners;
  const held = new Set<string>();
  let walkPointer: number | null = null;
  let bellAt = -Infinity;
  /** What the number keys stand for: an alarm by its id, the floors, or nothing. */
  let numberKeys = 0;
  let switchedAt = -Infinity;
  let logUntil = 0;
  /** Our own last mistake: what it did to a chain must not hide what became of our press. */
  let mistakeAt = -Infinity;
  /** Alarms we have pressed a button for, and when; the server still owes us a word about them. */
  const pressed = new Map<number, number>();
  /** What we pressed for each alarm tonight: the server only says whether it was right. */
  const did = new Map<number, Action>();
  let director: Director | null = null;
  /** Where the camera has asked to be taken last. */
  let requested = { to: LOBBY, at: -Infinity };
  /** The player is on the way to something in the lobby, to look at it there. */
  let wantsThing: { readonly thing: LobbyThing; readonly front: Point } | null = null;
  /** Going up to the studio since then, on our clock. */
  let upSince: number | null = null;
  /** The last second of the countdown that has been heard. */
  let countHeard = 0;
  /** The player is on the way out, to the town. */
  let wantsOut = false;
  let wantsLine = false;
  /** Since when they lean against its door. */
  let pushing: number | null = null;
  /** The player is on the way to the elevator to choose a floor. */
  let wantsLift = false;
  let task: Task | null = null;

  /** How the chair rolls, as the room works it out as well. */
  let rolling: Roll = STANDING;
  let reported: Point = LOBBY_ROOM.start;
  /** Somebody we are walking up to, wherever they go meanwhile. */
  let after: number | null = null;
  /** The room knows that we are on our way to somebody. */
  let met = false;
  let metAt = -Infinity;
  /** We come out of a lift. */
  let rode = false;
  /** We sat on the chair the last time we looked: the lift does not take it along. */
  let sat = false;
  /** When we have last called a lift ourselves. */
  let calledAt = -Infinity;
  const walker = new Walker(groundOf(LOBBY, 0), LOBBY_ROOM.start, (step) => {
    // The chair gathers speed and meets walls by what the room hears of our way, so we count along with the same words
    if (model.figure?.is('riding')) rolling = roll(rolling, reported, step, walkerGround().box, now());
    reported = { x: step.x, y: step.y };
    send({ t: 'move', ...step });
  });
  const walkerGround = () => groundOf(model.here.at === RIDING ? model.here.from : model.here.at, model.floors);

  // --- Elements ------------------------------------------------------------------

  const nightLabel = h('span', { class: 'hud__night' });
  /** At night the nights of the round are dots: this one, and those before and after it. */
  const nights = h('span', { class: 'night-dots', 'aria-hidden': 'true' });
  const clock = h('span', { class: 'hud__clock num' });
  const meterName = h('span', { class: 'hud__label' });
  const meter = h('span', { class: 'hud__uptime num' });
  const budgetFill = h('div', { class: 'meter__fill' });
  const budget = h('div', { class: 'meter', 'aria-hidden': 'true' }, budgetFill);
  const energyValue = h('span', { class: 'hud__energy num' });
  const energyFill = h('div', { class: 'meter__fill' });
  const energy = h('div', { class: 'meter meter--energy', 'aria-hidden': 'true' }, energyFill);
  const energyBox = h('div', { class: 'hud__meter' }, h('span', { class: 'hud__label' }, 'Enerjin'), energyValue, energy);
  const score = h('span', { class: 'hud__score num' });
  const speaker = createSoundButton('mute', soundMode(), (mode) => {
    onSoundMode(mode);
    // Heard only when all of it is on again
    sound.play('press');
  });
  const mute = speaker.el;
  const leave = h('button', { type: 'button', class: 'gbtn gbtn--quiet team-leave' }, 'Çık');
  leave.addEventListener('click', onLeave);
  const guests = h('button', { type: 'button', class: 'gbtn gbtn--quiet team-leave team-guests', 'aria-label': 'Kişiler' }, lineIcon(PEOPLE_ICON), h('span', {}, 'Kişiler'));
  guests.addEventListener('click', onGuests);
  const finish = h('button', { type: 'button', class: 'gbtn gbtn--quiet team-leave team-finish', 'aria-label': GUIDE.host.end }, lineIcon(FINISH_ICON), h('span', {}, GUIDE.host.end));
  finish.addEventListener('click', () => confirmDialog({ title: GUIDE.host.endTitle, text: GUIDE.host.endText, yes: GUIDE.host.endYes, no: GUIDE.host.no, main: 'no', signs: { yes: lineIcon(FINISH_ICON), no: lineIcon(PLAY_ICON) }, onYes: () => send({ t: 'finish' }) }));
  const extras = h('ul', { class: 'hud__extras', 'aria-label': 'Bu gece' });
  const crew = h('ul', { class: 'crew', 'aria-label': 'Ekibin' });
  const hudPoints = h('div', { class: 'hud__points' }, score, mute, guests, finish, leave);
  const hud = h(
    'header',
    { class: 'hud' },
    h('div', { class: 'hud__time' }, nightLabel, clock, nights),
    h('div', { class: 'hud__meter hud__sla' }, meterName, meter, budget),
    energyBox,
    hudPoints,
  );
  const crewRow = h('div', { class: 'team-crew' }, crew, extras);

  const taskTitle = h('strong');
  const taskLine = h('span', { class: 'task__line' });
  const taskSlots = h('ul', { class: 'task__slots' });
  const taskTime = h('span', { class: 'task__time num' });
  /** The box stands where the crew and tonight's surprise do. The surprise is still news, so it comes along. */
  const taskChips = h('ul', { class: 'task__chips' });
  const taskBox = h('section', { class: 'task', role: 'status' }, h('div', { class: 'task__text' }, taskTitle, taskLine), h('div', { class: 'task__side' }, taskTime, taskChips), taskSlots);

  const canvas = h('canvas', { class: 'room__canvas', role: 'img' });
  const log = h('p', { class: 'log', role: 'status' });
  const lift = h('button', { type: 'button', class: 'gbtn gbtn--small lift-call', hidden: true }, 'Asansör', h('kbd', { class: 'key keys-only', 'aria-hidden': 'true' }, 'C'));
  tap(lift, sound, walkToElevator);
  const room = h('div', { class: 'room' }, canvas, lobbyPanel.guide, lift, log);
  const houseCanvas = h('canvas', { class: 'house', role: 'img', 'aria-label': 'Bina: katların durumu', hidden: true });
  const over = h('canvas', { class: 'house house--over', 'aria-hidden': 'true', hidden: true });
  const scene = new RoomScene(canvas, model, walker, sceneOptions);
  const picture = new HousePicture(houseCanvas);
  const nightHouse = new NightHouse(model, scene, sceneOptions.calm);

  const signalKeys = new Map<Emote, HTMLElement>();
  const signals = h('div', { class: 'signals', role: 'group', 'aria-label': 'İşaretler' }, ...SIGNALS.map(({ k, key, face, label }) => {
    const button = h('button', { type: 'button', class: 'signal', title: label, 'aria-label': label },
      h('span', { class: 'signal__cap', 'aria-hidden': 'true' }, face, h('kbd', { class: 'key keys-only' }, key)));
    tap(button, sound, () => signalWith(k));
    signalKeys.set(k, button);
    return button;
  }));

  /** What hands can do that has no place to click at: to the nearest one, or down. Only there while there is something to do it with. */
  const handKey = (code: string, key: string, name: string, paths: readonly string[], action: () => void) => {
    const button = h('button', { type: 'button', class: 'signal', title: name, 'aria-label': name, hidden: true }, h('span', { class: 'signal__cap', 'aria-hidden': 'true' }, lineIcon(paths), h('kbd', { class: 'key keys-only' }, key)));
    tap(button, sound, action);
    return { code, button, action };
  };
  const giving = handKey('KeyG', 'G', HAND_WORDS.give, GIVE_ICON, handOver);
  const putting = handKey('KeyX', 'X', HAND_WORDS.put, PUT_ICON, () => { if (scene.hasHandsFull) putDown(); });
  /** What we hold is on the key that puts it down: there one looks for what to do with it. */
  const heldPicture = h('canvas', { class: 'hand-keys__thing', width: '96', height: '96', 'aria-hidden': 'true' });
  putting.button.firstElementChild!.append(heldPicture);
  let heldShown: Thing | null = null;
  function showHeld(): void {
    const thing = model.figure?.is('riding') ? 'chair' : model.hands;
    if (thing === heldShown) return;
    heldShown = thing;
    const ctx = heldPicture.getContext('2d');
    if (!ctx || thing === null) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, 96, 96);
    ctx.scale(6.6, 6.6);
    drawThing(ctx, thing, { x: 7.27, y: 12.4 }, 1, 0);
  }
  const handKeys = h('div', { class: 'hand-keys' }, giving.button, putting.button);

  const panel = createTeamPanel({ onStation: walkToStation, onAction: act, learned });

  /** Only filled, and only seen, when we are the hidden cat. */
  const prowl = createProwl(model, (m) => {
    walker.report(now());
    send(m);
  });

  // --- For cats --------------------------------------------------------------------

  const floorButtons = h('div', { class: 'cat__floors', role: 'group', 'aria-label': 'Katlar' });
  const catButton = (label: string, key: string, action: () => void, className = 'gbtn'): HTMLButtonElement => {
    const button = h('button', { type: 'button', class: className }, label, h('kbd', { class: 'key keys-only', 'aria-hidden': 'true' }, key));
    tap(button, sound, action);
    return button;
  };
  const hoot = catButton(GUIDE.owl.hoot, 'Q', () => signalWith('meow'));
  const broadcast = catButton('Yayın görünümü', 'R', () => setBroadcast(director === null), 'gbtn gbtn--primary');
  const catPanel = h('section', { class: 'plate cat', 'aria-label': GUIDE.owl.mark }, floorButtons, h('div', { class: 'cat__row' }, hoot, broadcast));
  const castClock = h('span', { class: 'caption__clock num' });
  const caption = h('p', { class: 'caption', role: 'status' });
  const endBroadcast = h('button', { type: 'button', class: 'gbtn gbtn--small caption__end' }, 'Yayından çık');
  endBroadcast.addEventListener('click', () => setBroadcast(false));
  const captionBar = h('div', { class: 'plate caption-bar' }, h('span', { class: 'caption__live' }, 'YAYIN'), castClock, caption, endBroadcast);

  /** The words of the morning, where the device is at night. */
  const dawnSlot = h('div', { class: 'dawn-slot', hidden: true });
  let dawnPanel: ReturnType<typeof createDawnPanel> | null = null;
  const console_ = h('div', { class: 'team-console' }, prowl.el, panel.el, dawnSlot, catPanel, lobbyPanel.el);
  const el = h('main', { class: 'screen team' }, h('h1', { class: 'visually-hidden' }, 'Ekip Gecesi'), houseCanvas, room, over, hud, crewRow, taskBox, signals, handKeys, console_, captionBar);

  // --- Doing things ------------------------------------------------------------------

  const isNight = (): boolean => model.stage?.t === 'night';
  /** A morning that is spent in our own room, on foot. */
  const isDawn = (): boolean => model.stage?.t === 'morning' && isAtHome(model, model.stage);
  /** The picture has the whole window. */
  const isUpstairs = (): boolean => isNight() || isDawn();
  const isLobby = (): boolean => model.stage?.t === 'lobby';
  /** The waiting room on its street: until everybody is in the lifts it stays where it is. */
  const isDownstairs = (): boolean => isLobby() || model.stage?.t === 'draw';
  const canWalk = (): boolean => model.here.at !== RIDING && director === null && (model.stage?.t === 'lobby' || isNight() || (isDawn() && model.here.at >= 0));

  function say(text: string, tone: 'good' | 'bad' | 'info' = 'info'): void {
    setText(log, text);
    log.dataset.tone = tone;
    logUntil = now() + LOG_SECONDS * 1000;
    unsaid = null;
  }
  /** After what is being said. */
  let unsaid: { readonly text: string; readonly tone: 'good' | 'bad' | 'info' } | null = null;
  function sayNext(text: string, tone: 'good' | 'bad' | 'info' = 'info'): void {
    if (!log.textContent) return say(text, tone);
    unsaid = { text, tone };
  }

  function signalWith(k: Emote): void {
    if ((k === 'meow') !== model.isCat) return;
    send({ t: 'emote', k });
  }

  /** A round key goes down on the screen as well when its letter is typed. */
  function sink(key: HTMLElement): void {
    key.classList.add('is-down');
    setTimeout(() => key.classList.remove('is-down'), SINK_MS);
  }

  function setBroadcast(on: boolean): void {
    if (on && !model.isCat) return;
    director = on ? new Director() : null;
    sceneOptions.hideOwn = on;
    el.classList.toggle('is-broadcast', on);
    requestAnimationFrame(fit);
    walker.stop();
    requested = { to: LOBBY, at: -Infinity };
    if (on) endBroadcast.focus({ preventScroll: true });
  }

  function walkToStation(id: string): void {
    walkPointer = null;
    leaveOff();
    wantsLift = false;
    // From the megaphone a word is enough
    if (scene.speaking && scene.hears(id)) return void (scene.called = id);
    if (canWalk() && model.here.at >= 0) walker.walkTo(stationOf(OFFICE, id).front);
  }

  function ride(to: Place): void {
    if (model.isCat) {
      if (to !== model.here.at) send({ t: 'ride', to });
      return;
    }
    walker.stop();
    walker.report(now());
    calledAt = now();
    send({ t: 'ride', to });
  }

  /** The alarm the player stands in front of. */
  const selected = () => {
    if (model.isCat || !isNight()) return null;
    const station = scene.selected();
    return station && model.alarmAt(station.id);
  };

  function act(action: Action): void {
    if (!isNight() || model.isCat || performance.now() - switchedAt < MISFIRE_MS) return;
    const alarm = selected();
    // Answered a moment ago: the keys are still there, and a second press means nothing any more
    if (!alarm && (panel.el.classList.contains('is-showing') || panel.hasJustClosed)) return;
    // It has only just opened: nobody can have read it, so the press was meant for something else
    if (alarm && !panel.isReady) return;
    if (!alarm) panel.refuse();
    if (!alarm) return say(model.here.at >= 0 ? 'Önce alarm veren bir istasyona git.' : 'Burada düğmelik bir iş yok.');
    if (model.inChain(alarm) && model.isHolding) return say('Tutuyorsun. Öbürleri gelene kadar yerinde kal.', 'good');
    // One press, one answer: a nervous finger must not press for what comes next.
    if (now() - (pressed.get(alarm.id) ?? -Infinity) < REPEAT_MS) return;
    // The server measures from where it believes we are.
    walker.report(now());
    pressed.set(alarm.id, now());
    did.set(alarm.id, action);
    send({ t: 'act', id: alarm.id, a: action, ...(panel.isLooking(alarm.id) ? { early: true } : {}) });
    flash(panel.keys.get(action)!, 'flash-press');
  }

  function flash(target: HTMLElement, name: string): void {
    target.classList.remove('flash-good', 'flash-bad', 'flash-press', 'nudge');
    void target.offsetWidth;
    target.classList.add(name);
  }

  function refuseFloor(to: Place): void {
    say(to === model.here.at ? 'Zaten bu kattasın.' : 'Bu kata şu an gidilmiyor.');
    playCue(sound, 'refused');
  }
  function choose(index: number): boolean {
    const choice = scene.choices()[index];
    if (!choice) return false;
    if (performance.now() - switchedAt < MISFIRE_MS) return true;
    if (choice.blocked) refuseFloor(choice.to);
    else ride(choice.to);
    return true;
  }

  // --- What became of our own press -------------------------------------------------------

  /** Only the one who pressed gets to hear this. */
  function tellAnswer({ id, r, cost, answer, points = 0, bluff, blind, says }: Extract<ServerMessage, { t: 'answer' }>): void {
    pressed.delete(id);
    const station = model.alarms.get(id)?.station;
    if (r === 'right') {
      const action = did.get(id);
      if (action) panel.right(action);
      sound.play(action ? actionSound(OFFICE.id, action) : 'correct', 1);
      panel.stamp(id, `${blind ? STAMPS.blind : bluff ? STAMPS.sawThrough : STAMPS.right} +${points}`, true);
      say(bluff ? 'Blöfü gördün!' : 'Doğru!', 'good');
    } else if (r === 'needs') {
      panel.refuse();
      if (station) scene.refuse(station, now());
    } else if (r === 'late') say(NOTICES.late);
    else if (r === 'wrong') {
      mistakeAt = now();
      sound.play('wrong');
      if (bluff) panel.stamp(id, STAMPS.fooled, false);
      else if (answer) panel.stamp(id, STAMPS.wrong, false, answer);
      const what = bluff ? 'Lafa kandın' : 'Bu düğme değildi';
      if (bluff && answer) {
        const right = actionName(OFFICE.words, answer, false);
        say(cost ? `Lafa kandın. Doğrusu ${right}, ${formatCost(cost)}.` : `Lafa kandın ama bu sefer affedildi. Doğrusu ${right}.`, cost ? 'bad' : 'info');
      } else say(cost === 0 ? `${what} ama bu sefer affedildi.` : `${what}${cost ? `, ${formatCost(cost)}` : ''}. Olur öyle.`, cost === 0 ? 'info' : 'bad');
    } else if (model.openChain().some((a) => a.id === id)) say('Doğru. Öbürleri gelene kadar yerinde kal.', 'good');
    if (says && station) panel.speak(station, says);
  }

  // --- News ----------------------------------------------------------------------------

  function hear(news: News): void {
    switch (news.n) {
      case 'place':
        after = null;
        rolling = STANDING;
        reported = news.at;
        if (model.here.at === RIDING) leftFloor();
        walker.place(groundOf(model.here.at === RIDING ? model.here.from : model.here.at, model.floors), news.at, now());
        if (model.here.at !== RIDING) scene.moved();
        if (model.here.at === RIDING) rode = true;
        else {
          if (model.here.at >= 0 || model.here.at === BASEMENT) playCue(sound, rode ? 'liftArrives' : 'hour');
          rode = false;
        }
        wantsLift = false;
        if (cameDown) stepOut();
        cameDown = false;
        pressed.clear();
        did.clear();
        // The room's clock may have been set back.
        bellAt = mistakeAt = -Infinity;
        logUntil = Math.min(logUntil, now() + LOG_SECONDS * 1000);
        releaseKeys();
        describe();
        break;
      case 'stage':
        cameDown = news.before !== null && model.stage?.t === 'lobby';
        onStage();
        break;
      case 'answer':
        tellAnswer(news.answer);
        break;
      case 'note':
        // Our own press has its answer; the old note only says the same again.
        if (news.note === 'late') break;
        say(NOTICES[news.note], news.note === 'help-over' || news.note === 'roving' ? 'bad' : 'info');
        break;
      case 'event':
        scene.react(news.event, now(), news.event.e === 'close' && news.event.by === model.id ? did.get(news.event.id) ?? null : null);
        onEvent(news.event, news.at);
        break;
      case 'prank':
        sound.play('rest');
        say(prowl.done(now()), 'good');
        // Not only a tick on a list: it falls over in front of us, before anybody else notices
        if (prowl.last?.thing) scene.show.hid(prowl.last.thing, now());
        else if (prowl.last) scene.didMischief(prowl.last.k, prowl.last.station, now());
        break;
      case 'up':
        // Without a studio there is nowhere to go; the lobby stays as it is
        if (!onStudio || upSince !== null) break;
        upSince = now();
        scene.goUp();
        playCue(sound, 'liftDoors');
        releaseKeys();
        walker.walkTo({ x: lobbyDoors(model.doors)[model.doors >> 1]!.x, y: LOBBY_ROOM.floor.y });
        break;
      case 'fun':
        onFun(news.before);
        break;
      case 'house':
      case 'reset':
        break;
    }
  }

  /** The doors have shut on somebody else's floor, with their things. Whoever is shown out has been told so already. */
  function leftFloor(): void {
    const { from } = model.here;
    if (model.isCat || model.home === null || from < 0 || !isNight()) return;
    const hands = sat ? 'chair' : scene.show.look.hands;
    const called = now() - calledAt < TEAM.guest.doorsMs + 2_500;
    // Nothing that belongs here goes up or down with us, and that is to be seen
    if (called && hands !== null && !isLoot(hands) && (!isTool(hands) || from === model.home)) return scene.leaveBehind(hands, now());
    if (called && from !== model.home && hands !== null && (isLoot(hands) || isTool(hands))) scene.escape(now());
  }

  /** The phone has gone from hand to hand, or home. */
  function onFun({ pager: before, robot: ridden }: LobbyFun): void {
    const rider = model.fun?.robot?.by ?? null;
    if (rider !== null && rider !== ridden?.by) playCue(sound, 'robotTaken', 1, rider === model.id);
    const pager = model.fun?.pager ?? null;
    if (pager?.by === before?.by && pager?.since === before?.since) return;
    const { taken, yours, back } = LOBBY_FUN.pager;
    if (!pager) {
      say(back);
      return sound.play('rest');
    }
    const mine = pager.by === model.id;
    if (!before) say(taken.replace('{ad}', model.people.get(pager.by)?.name ?? ''));
    if (mine) say(yours, 'bad');
    // It is out of our hands, and so is what to do with it
    else if (before?.by === model.id) say('');
    // Those who are only watching need not hear every tag
    if (mine) sound.play('alarm', 1, { signal: false });
    else if (!before || pager.from === model.id) sound.play('tick');
  }

  /** Out of the lift we went up with, among our crew: whoever stays in front of the doors hides the racks. */
  function stepOut(): void {
    const seat = model.me?.seat;
    if (seat === undefined || model.doors < 2) return;
    const crew = model.players.filter((p) => p.seat === seat).map((p) => p.id).sort((a, b) => a - b);
    walker.walkTo(outside(seat, model.doors, crew.indexOf(model.id)));
  }
  /** The finger that has our own tag, and where it took it. */
  let carries: { readonly id: number; readonly x: number; readonly y: number; moved?: true } | null = null;
  /** The finger on the lever, and where it took hold. */
  let pulledFrom: { readonly id: number; readonly y: number } | null = null;
  /** A round is over and our place in the waiting room has yet to come. */
  let cameDown = false;

  function onStage(): void {
    const { stage } = model;
    el.dataset.stage = isDawn() ? 'night' : (stage?.t ?? 'lobby');
    after = null;
    wantsThing = null;
    wantsLift = false;
    if (stage?.t !== 'lobby') lobbyPanel.leave();
    if (stage?.t === 'draw') say('');
    if (stage?.t === 'night') {
      scene.show.newNight();
      scene.hush();
      say('');
      const begins = stage.now - stage.starts < BEGINNING_MS;
      // Whoever is the cat has to know, also after a reload; everybody else once, that there may be one
      if (model.pranks) say(CAT_GAME.role.head, 'good');
      else if (begins && stage.night === 1 && model.mayHaveCat) say(CAT_GAME.warning.head);
      const left = stage.night === 1 && model.pager !== null ? model.people.get(model.pager) : undefined;
      if (left && begins) sayNext(LOBBY_FUN.pager.left.replace('{ad}', left.name));
      // Once in a round, and not again when the line was lost for a moment
      if (begins && stage.night === 1 && stage.starts !== descended && !sceneOptions.calm) descend();
      descended = stage.starts;
    } else landed();
    if (isDawn()) say('');
    else {
      dawnPanel = null;
      dawnSlot.replaceChildren();
    }
    if (stage?.t === 'lobby') {
      scene.hush();
      say('Hoş geldin. Dolaşmak için bir yere dokun.');
    }
    walker.stop();
    setDawn(isDawn() ? 1 : 0);
    describe();
  }

  function describe(): void {
    const { here } = model;
    canvas.setAttribute('aria-label', here.at >= 0 ? OFFICE.words.scene : placeName(here.at === RIDING ? here.from : here.at));
  }

  /** For the ear: the station the player is at, or nearest to, is theirs. */
  const whoseIs = (station: string) => (!model.isCat && nearestStation(OFFICE.room.stations, walker.position) === station ? 'own' : 'others');

  /** In a meeting it rings at one person alone: whether that is us. */
  function isOnDuty({ id, station }: { readonly id: number; readonly station: string }): boolean {
    // As the room has told everybody, also about ourselves: every laptop has to come to the same answer
    const real = [...model.figures].flatMap(([who, { last }]) => {
      const person = model.people.get(who);
      return person?.here && !person.bot && !person.watch ? [{ id: who, at: last }] : [];
    });
    const others = [...model.alarms.values()].filter((a) => a.id !== id && a.station !== station).map((a) => stationOf(OFFICE, a.station).front);
    return fallsTo(stationOf(OFFICE, station).front, real, others) === model.id;
  }

  /** `at`: when it happened, on the room's clock. */
  function onEvent(event: RoomEvent, at: number): void {
    const nameOf = (id: number): string => model.people.get(id)?.name ?? '';
    switch (event.e) {
      case 'open':
        if (!event.alarm.chain && director === null) {
          const signal = isOnDuty(event.alarm);
          // One bell for several at once; but in a meeting the one that is ours must not go under in those we do not hear
          if (soundMode() === 'meeting' ? !signal : now() - bellAt <= BELL_MS) break;
          bellAt = now();
          sound.play('alarm', 1, { station: event.alarm.station, whose: whoseIs(event.alarm.station), signal });
        }
        break;
      case 'close': {
        const place = stationOf(OFFICE, event.station).name;
        if (event.how === 'correct') {
          if (event.by === model.id) say(`${place} tamam, +${event.points}`, 'good');
          else if (event.by !== null) say(`${nameOf(event.by)}: ${place} tamam, +${event.points}`, 'good');
        } else if (event.how === 'timeout') {
          sound.play('timeout', 1, { whose: whoseIs(event.station) });
          say(`${place} cevapsız kaldı, ${formatCost(event.cost)}`, 'bad');
          if (event.says) panel.speak(event.station, event.says);
        }
        break;
      }
      case 'chain':
        if (event.is === 'open') {
          playCue(sound, 'chain', 1, !model.isCat);
        } else if (event.is === 'solved') {
          sound.play('chainSolved');
          say(`Birlikte tuttunuz, bitti. +${event.points}`, 'good');
        } else if (now() - mistakeAt > REPEAT_MS) say('Zincir elden kaçtı. Sıradaki alarma bakın.', 'bad');
        break;
      case 'hour':
        if (!model.isCat && model.here.rules?.restBrokenUntil === event.hour && event.hour > 0) say(OFFICE.words.restFixed, 'good');
        break;
      case 'rested':
        if (event.by === model.id) {
          sound.play('rest');
          say(OFFICE.words.rested, 'good');
        }
        break;
      case 'fell':
        sound.play('lose', 1, { signal: event.floor === model.home });
        say(`${event.floor + 1}. kat: ${event.floor === model.home ? 'Oyun bitmedi: destek ekibi oldunuz.' : 'Ekibi artık bütün binaya destek.'}`, 'bad');
        break;
      case 'blackout':
        // The picture says it: nothing is written
        if (event.is === 'on') cueAt = 0;
        else if (event.is === 'solved') playCue(sound, 'allLit');
        else {
          // What it has cost hangs on the lift (loss)
          sound.play('timeout');
        }
        break;
      case 'fit':
        // It is in: the keys light up once, as soon as the part has clicked into its place
        setTimeout(() => { if (selected()?.id === event.id) panel.ready(); }, (FIT_MS + scene.show.settlesIn * 1000) / model.slow);
        break;
      case 'shut':
        if (model.hands === event.thing) {
          met = false;
          after = scene.meantId = null;
        }
        break;
      case 'pass':
        if (met && (event.by === model.id || event.to === model.id)) {
          met = false;
          after = scene.meantId = null;
        }
        if (event.thing === 'coffee' && event.to === model.id) say(TEAM_TOOLS.coffee.brought.replace('{ad}', nameOf(event.by)), 'good');
        break;
      case 'bump':
        if (event.by !== model.id) break;
        // The room has the last word about the wall
        rolling = { ...STANDING, stunned: now() + TEAM.tools.chair.stunMs };
        walker.stop();
        break;
      case 'trace':
        // Something fell over there: soft, and the same for everybody
        sound.play('tick', 1, { whose: 'others' });
        break;
      case 'emote': {
        const together = scene.hearSign(event.k, event.by, at);
        if (together) sound.play(CHORUS_SOUNDS[together], 1, { whose: 'others' });
        break;
      }
    }
  }

  // --- Every frame ------------------------------------------------------------------------

  function speed(): number {
    if (model.isCat) return OWL_SPEED * model.slow;
    const { rules, at } = model.here;
    if (at === LOBBY) return TEAM.lobby.speed * model.slow * (model.fun ? hasteOf(model.fun, model.id, now()) : 1);
    // `rules.speed` comes at the pace of the room's clock already
    if (at < 0 || !rules) return CONFIG.walk.speed * model.slow;
    const chair = model.figure?.is('riding') ? chairPace(rolling, now()) : 1;
    return chair * model.pace(now()) * rules.speed * (rules.tiredFactor + ((1 - rules.tiredFactor) * (model.figure?.energy ?? 100)) / 100);
  }

  /** What there is to hear while the fuse goes, in its order; nothing is due from `cueAt` on. */
  const FUSE_CUES = [[0, 'fuseGoes'], [FUSE_S.gone, 'fuseSilence'], [FUSE_S.lamp, 'fuseLamp'], [FUSE_S.doors[0], 'fuseDoors']] as const;
  let cueAt: number = FUSE_CUES.length;
  let switches: readonly boolean[] = [];
  let calling: readonly boolean[] = [];
  function listen(moment: number): void {
    const since = scene.fuse.since(moment);
    if (since < 0) cueAt = FUSE_CUES.length;
    while (cueAt < FUSE_CUES.length && since >= FUSE_CUES[cueAt]![0]) playCue(sound, FUSE_CUES[cueAt++]![1]);
    const held = model.blackout?.held ?? [];
    held.forEach((on, i) => { if (on && switches[i] === false) playCue(sound, 'floorLit', i + 1); });
    switches = held;
    const calls = model.brief.map((f, i) => f.alive && f.help > moment && i !== model.here.at);
    if (calls.some((on, i) => on && calling[i] === false)) playCue(sound, 'callForHelp');
    calling = calls;
  }

  /** One picture goes over into the other, for whoever wants no camera. */
  let fadedFor = 0;
  function crossFade(): void {
    over.width = houseCanvas.width;
    over.height = houseCanvas.height;
    const ctx = over.getContext('2d');
    if (!ctx || current === null) return;
    ctx.drawImage(houseCanvas, 0, 0);
    const density = houseCanvas.width / Math.max(1, windowSize.w);
    const { left, top, side } = roomRect(current);
    ctx.drawImage(canvas, left * density, top * density, side * density, side * density);
    over.hidden = false;
    over.classList.remove('is-going');
    void over.offsetWidth;
    over.classList.add('is-going');
    setTimeout(() => { over.hidden = true; }, 450);
  }

  /** A station opens, or closes, while we stand there or leave. */
  let trailAt = -Infinity;
  function openStation(moment: number): void {
    if (!isNight() || model.isCat) return;
    const { field, w, h: high } = windowSize;
    const alarm = selected();
    // Its place is settled before it is seen, and stays while it is
    if (current !== null) panel.place(plansNow(pictured(model)).rest, plansNow(model.home ?? 0).rest, { w, h: high, column, px: field?.px ?? 1, list: field && !prowl.el.hidden && high > 500 ? PRANKS_PX : 0 });
    el.classList.toggle('is-answering', panel.el.classList.contains('is-showing'));
    if (panel.opens()) {
      playCue(sound, 'stationOpens');
      trailAt = moment + TRAIL_MS.first;
    }
    // Where to get what is missing: said by the room, over and over, for as long as we stand and wait
    if (alarm?.needs && model.hands !== alarm.needs && moment >= trailAt) {
      trailAt = moment + TRAIL_MS.again;
      scene.showWhere(alarm.station, moment);
    }
  }

  /** The ride we hear, by when it ends, and what of it has been heard. */
  let heard = { ride: 0, step: 0 };
  function frame(dt: number): void {
    const moment = now();
    const ride = isNight() ? scene.ride(moment) : null;
    if (ride) {
      if (heard.ride !== model.here.opens) heard = { ride: model.here.opens, step: 0 };
      if (heard.step === 0 && ride.shut > 0) {
        heard.step = 1;
        playCue(sound, 'liftDoors');
      }
      if (heard.step === 1 && ride.way > 0) {
        heard.step = 2;
        playCue(sound, ride.to > ride.from ? 'liftUp' : 'liftDown');
      }
      if (sceneOptions.calm && ride.at !== ride.from && fadedFor !== model.here.opens) {
        fadedFor = model.here.opens;
        crossFade();
      }
    }
    followStudio(moment);
    if (model.stage?.t === 'lobby') {
      followLift(moment);
      const line = scene.followLine(moment, lineUse.isKnown);
      // It was us who held it: whoever has called somebody once knows what it is for
      if (line === 'answers' && scene.atIntercom) lineUse.answered();
      if (line) playCue(sound, line === 'answers' ? 'called' : 'lineRings');
    }
    if (isNight()) listen(moment);
    scene.dawn.follow(moment);
    if (model.here.at !== RIDING) sat = model.figure?.is('riding') === true;
    if (canWalk()) {
      chase();
      followRobot(moment);
      // In strides, so that a slow page walks as fast as any other and still not through a wall
      for (let left = dt; left > 1e-9; left -= STRIDE_S) walker.advance(Math.min(left, STRIDE_S), speed(), moment);
      const { figure } = model;
      if (figure) walker.correct(figure.last, moment);
      arrive();
    }
    if (director && isNight()) {
      const shot = director.next({ now: moment, floors: model.brief, blackout: model.blackout });
      // It takes a moment until we are there; asking on every frame would only anger the server.
      if (shot.at !== model.here.at && moment - requested.at >= REPEAT_MS) {
        requested = { to: shot.at, at: moment };
        send({ t: 'ride', to: shot.at });
      }
      setText(caption, shot.caption);
    }
    scene.hold = model.pranks ? prowl.follow(walker.position, !walker.moving && !walker.steering && walker.target === null, moment) : null;
    // Until the panels of this stage have been sorted out, there may be no room for a picture at all.
    if (isUpstairs()) follow(moment, dt);
    else if (isDownstairs()) followLobby(moment);
    if (sized) scene.draw(moment);
    if (isDownstairs()) followDoors();
    const bell = scene.followBell(moment);
    if (bell) playCue(sound, bell.cue, 1, bell.cue === 'deskBell' && bell.by === model.id);
    render(moment);
    openStation(moment);
  }

  /** Close enough to hand something over, and to be with them in the morning. */
  const WITH = 5.4;
  /** To hand something over two whole figures have to be seen, and the thing between them. */
  const REACHING = 6;
  const closeTo = (id: number): number => (isNight() && scene.canHand(id) ? REACHING : WITH);
  /** Around one of the three tools. */
  const AROUND = 6.4;
  function withThem(who: number, at: Point): Point {
    const { ballot } = model;
    const pointed = ballot?.stands.find(([id]) => id === who)?.[1];
    // Already there is good enough: nobody has to dance around somebody who does not move
    if (ballot?.mine === who) return walker.position;
    const others = (ballot?.suspects ?? []).flatMap((id) => (id === who || id === model.id ? [] : (scene.whereIs(id) ?? [])));
    return standWith(at, walker.position, others, pointed && pointed !== model.id ? scene.whereIs(pointed) : null);
  }
  function chase(): void {
    if (after === null) return;
    const at = scene.whereIs(after);
    if (!at || walker.steering) return leaveOff();
    const { target } = walker;
    if (isDawn()) {
      const goal = withThem(after, at);
      if (distance(target ?? walker.position, goal) > (target ? 1.5 : 0.3)) walker.walkTo(goal);
      // Until the ring around them is ours we go where they go
      else if (!target && model.ballot?.mine === after) after = scene.meantId = null;
      return;
    }
    const near = closeTo(after);
    const goal = beside(at, walker.position, near);
    if (target ? distance(target, goal) > 1.5 : distance(walker.position, at) > Math.max(WITH + 0.6, near + 0.2)) walker.walkTo(goal);
    // Until it has changed hands we stay with them, wherever they go
    else if (met && now() - metAt < TEAM.things.meetMs && scene.canHand(after)) return;
    // There, and so are they: from now on they may go where they like
    else if (!target && !model.figures.get(after)?.is('walking')) after = scene.meantId = null;
  }
  /** Up to somebody. Whoever is next to them already takes a step all the same: the room goes by who comes to a stop. */
  /** We mean nobody any more. */
  function leaveOff(): void {
    after = scene.meantId = null;
    if (met) send({ t: 'meet', id: 0 });
    met = false;
  }
  /** To whoever is nearest and has free hands, or, with free hands, from whoever has something. */
  function handOver(): void {
    const id = canWalk() ? scene.handyFor() : null;
    if (id !== null) approach(id);
  }
  // --- The vacuum cleaner -----------------------------------------------------------------

  /** We are on our way to it: it does not wait. */
  let wantsRobot = false;
  /** Next to it is on it, for whoever sees it. */
  const ON_IT = 1.2;
  /** Up to it and onto it; from its back, down again and a step aside. Taken, it says so by itself. */
  function pressRobot(): void {
    if (model.isOnRobot) {
      getOff();
      const { x, y } = walker.position;
      const { floor } = LOBBY_ROOM;
      const beside = [{ x: x + 5, y }, { x: x - 5, y }, { x, y: y - 5 }].find((p) => isInside(p, floor) && !LOBBY_OBSTACLES.some((o) => isInside(p, o)));
      return walker.walkTo(beside ?? { x, y });
    }
    if (model.fun?.robot?.by != null || model.lift.leaves !== undefined) return refuseRobot();
    wantsRobot = true;
  }
  function refuseRobot(): void {
    scene.refuseRobot();
    playCue(sound, 'robotRefuses');
  }
  function getOff(): void {
    if (!model.isOnRobot) return;
    // It stays where we get down
    walker.report(now());
    send({ t: 'hop', on: false });
  }
  function followRobot(moment: number): void {
    if (!wantsRobot) return;
    const robot = model.fun?.robot;
    if (!isLobby() || walker.steering || robot === undefined || model.isOnRobot) {
      wantsRobot = false;
      return;
    }
    if (robot?.by != null || model.lift.leaves !== undefined) {
      wantsRobot = false;
      return refuseRobot();
    }
    const at = robotAt(robot, moment);
    if (distance(walker.position, at) > ON_IT) {
      if (!walker.target || distance(walker.target, at) > ON_IT / 2) walker.walkTo(at);
      return;
    }
    // It still catches its breath from the last one
    if (robot && moment - robot.since <= TEAM.lobby.robot.restMs) return;
    wantsRobot = false;
    walker.stop();
    walker.report(moment);
    send({ t: 'hop', on: true });
  }
  /** What we hold is left where we stand. */
  function putDown(): void {
    walker.report(now());
    send({ t: 'put' });
  }
  /** Coming to stand there lifts it. A press from there hangs up, lifts it again, or sends home whoever has come. */
  function useLine(front: Point): void {
    // It answers to whoever may start: the others see who that is
    if (!model.isHost && !model.people.get(model.id)?.owner) {
      scene.answerLift('holder');
      playCue(sound, 'refused');
    }
    if (distance(walker.position, front) <= 1.5 && walker.target === null) return send({ t: 'buzz' });
    // Whoever has pressed it means it, also where standing there would do nothing
    wantsLine = model.players.some((p) => p.bot);
    walker.walkTo(front);
  }

  /** `handing`: to give or to take something. A finger on a guest, with free hands, means the guest and not what they carry. */
  function approach(id: number, handing = true): void {
    after = scene.meantId = id;
    if (!isDawn()) scene.point(id, now());
    if (handing) {
      met = true;
      metAt = now();
      send({ t: 'meet', id });
    }
    const at = scene.whereIs(id);
    if (!at || isDawn() || model.figures.get(id)?.is('walking')) return;
    const far = distance(walker.position, at);
    if (far <= WITH + 0.6) walker.walkTo(beside(at, walker.position, far > 5.2 && closeTo(id) === WITH ? 4.1 : far > 5.6 ? 5 : closeTo(id)));
  }

  /** Standing still is enough: neither kind of elevator needs a second press. */
  function arrive(): void {
    if (walker.steering) {
      wantsThing = null;
    }
    if (isLobby() && isAtDoor()) return onLeave();
    if (walker.target !== null || walker.steering) return;
    if (wantsThing) {
      const { thing, front } = wantsThing;
      wantsThing = null;
      if (model.stage?.t === 'lobby' && distance(walker.position, front) <= AT_THING) lookAt(thing);
    }
    if (wantsLine) {
      wantsLine = false;
      // The room has to know first that we stand there
      walker.report(now());
      if (scene.atIntercom) send({ t: 'buzz' });
    }
    if (wantsLift) {
      wantsLift = false;
      if (scene.atLift) scene.openChooser();
    }
  }

  /** We have come to the door to the town because it was pressed, or are walking against it. */
  function isAtDoor(): boolean {
    const { front } = LOBBY_OBJECTS.wayOut;
    const { x, y } = walker.position;
    if (wantsOut && walker.target === null) {
      wantsOut = false;
      return !walker.steering && distance(walker.position, front()) <= AT_THING;
    }
    const leans = x <= LOBBY_ROOM.floor.x + 0.3 && y >= LOBBY_OBJECTS.wayOut.tap.y - 1 && [...held].some((code) => DIRECTION_KEYS[code]!.x < 0);
    if (!leans) pushing = null;
    else if (pushing === null) pushing = now();
    else if (now() - pushing >= PUSH_MS) {
      // Once: whoever is asked whether they mean it has let go of the key by then
      pushing = Infinity;
      return true;
    }
    return false;
  }

  /**
   * A key of the lift, in the picture or in its drawer. It acts at once, from wherever one stands; the way over there
   * is for the others to see. The room has the last word (room.ts), so nothing here is more than a request.
   */
  function pressLift(pressed: LiftPart): void {
    const { lift, isHost } = model;
    // After a long sitting the display only asks one thing
    const part = lift.rest && (pressed === 'less' || pressed === 'more') ? 'call' : pressed;
    const { leaves, studio } = lift;
    const { game, nights } = dial.setting;
    const others = studio?.n ?? 0;
    const answer = (why: 'short' | 'holder'): void => {
      scene.answerLift(why);
      playCue(sound, 'refused');
    };
    const turn = (change: Partial<LiftSetting>): void => {
      liftUse.answered();
      playCue(sound, 'liftKey');
      dial.turn(change);
    };
    const follow = (): void => {
      liftUse.answered();
      playCue(sound, 'liftCalled');
      send({ t: 'up' });
    };
    if (part === 'words' && onStudio && others > 0 && !(isHost && model.canStartAs('words'))) return follow();
    if (part === 'call' || part === 'lintel') {
      if (onStudio && model.canFollowAs(game) && leaves === undefined) return follow();
      // Beside the button nobody means to stop it
      if (part === 'lintel' && leaves !== undefined) return;
      if (!model.mayCall(scene.atLobbyLift)) return leaves === undefined ? answer('holder') : undefined;
      if (leaves === undefined && !model.canStartAs(game)) {
        if (game === 'words') lobbyPanel.pointAtLink(scene.displayAt);
        return answer('short');
      }
      // The lift itself has done something for them: from now on they know where it is
      liftUse.answered();
      playCue(sound, leaves === undefined ? 'liftCalled' : 'liftKey');
      return send({ t: 'call', on: leaves === undefined });
    }
    if (part === 'roof' && lift.roof?.due !== true) {
      // Not yet, whoever asks: its lamps blink, and the display says how many games are missing
      scene.answerLift('roof');
      return playCue(sound, 'refused');
    }
    if (!isHost) return answer('holder');
    if (part === 'less' || part === 'more') {
      const { min, max } = TEAM.nights;
      const next = Math.min(max, Math.max(min, nights + (part === 'more' ? 1 : -1)));
      if (next !== nights) turn({ nights: next });
    } else if (part !== game) turn({ game: part });
  }

  /** What the lift does while everybody waits: its seconds are heard, and at the end of them the studio takes us up. */
  function followLift(moment: number): void {
    const { leaves } = model.lift;
    const left = leaves === undefined ? 0 : Math.ceil((leaves - moment) / 1000);
    if (left !== countHeard && left > 0) playCue(sound, countHeard === 0 && model.lift.by !== model.id ? 'liftLeaves' : 'liftCounts');
    countHeard = left;
  }
  function followStudio(moment: number): void {
    if (upSince !== null && moment - upSince >= (sceneOptions.calm ? 200 : GO_UP_MS)) {
      upSince = Infinity;
      onStudio?.();
    }
  }

  /** On the card of a colleague: the door they hang at, if it is not ours. */
  function wayTo({ seat }: PersonInfo): { readonly floor: number; readonly go: () => void } | undefined {
    if (!isLobby() || model.isCat || seat === undefined || model.doors < 2 || model.lift.game !== 'night' || model.me?.seat === seat) return undefined;
    return { floor: seat, go: () => goToDoor(seat) };
  }
  /** That is the floor we want to play on: our tag goes there, and so do we. While another game is chosen it is only a way to go. */
  function goToDoor(door: number): void {
    if (door >= model.doors) return;
    wantsRobot = false;
    getOff();
    releaseKeys();
    walkPointer = null;
    if (!model.isCat && model.lift.game === 'night' && model.doors > 1) {
      if (scene.takeSeat(door)) {
        playCue(sound, 'liftKey');
        send({ t: 'seat', to: door });
      } else if (scene.tagsShow.hasRefused) return playCue(sound, 'refused');
    }
    walker.walkTo({ x: lobbyDoors(model.doors)[door]!.x, y: 34 });
  }
  /** The lever has to be held; a press alone only shows that it moves. */
  function pullLever(isDown: boolean): void {
    if (!isDown) return scene.letGo();
    if (scene.grab()) return playCue(sound, 'liftKey');
    playCue(sound, 'refused');
    if (model.lift.leaves === undefined && !model.mayCall(scene.atLobbyLift)) scene.answerLift('holder');
  }
  /** On the carpet before the lifts, but not before the door of `seat`. */
  const isBefore = ({ x, y }: Point, seat: number): boolean => {
    const { w, step } = doorSize(model.doors);
    const doors = lobbyDoors(model.doors);
    return y < 52 && x > doors[0]!.x - w && x < doors.at(-1)!.x + w && Math.abs(doors[seat]!.x - x) > step * 0.55;
  };
  /** Our tag hangs somewhere else now, and we still stand before the old door, or where our tag has taken us. */
  function isAtOtherDoor(): boolean {
    const seat = model.me?.seat;
    if (!isLobby() || model.isCat || seat === undefined || walker.target !== null || held.size > 0) return false;
    return isBefore(walker.position, seat) || (brought !== null && brought.seat !== seat && Math.hypot(walker.position.x - brought.at.x, walker.position.y - brought.at.y) < 1);
  }
  /** After our tag, to the nearest free spot before its door. Those who are sent there with us choose in the order of their numbers. */
  function followTag(): void {
    const seat = model.me?.seat;
    if (seat === undefined) return;
    const others = [...model.figures.values()].filter((f) => f.id !== model.id).map(({ id, last }) => ({ id, at: last }));
    const isSent = ({ id, at }: (typeof others)[number]): boolean => model.people.get(id)?.seat === seat && !model.people.get(id)?.bot && isBefore(at, seat);
    walker.walkTo(besideDoor(seat, model.doors, others.filter((o) => o.id < model.id && isSent(o)).length, others.filter((o) => !isSent(o)).map(({ at }) => at)));
    led = walker.target;
    brought = led && { seat, at: led };
  }
  /** The last pull of the lever after which we have seen to where we stand; null: we have just come in. */
  let followed: number | null = null;
  /** Where our tag is taking us. */
  let led: Point | null = null;
  /** Where it has taken us last, and before whose door that is. */
  let brought: { readonly seat: number; readonly at: Point } | null = null;
  function followDoors(): void {
    if (scene.followGrab()) send({ t: 'mix' });
    for (const heard of scene.tagsShow.sounds()) playCue(sound, TAG_CUES[heard], 1, heard === 'hungOwn');
    const { mix } = model;
    const isNew = mix !== null && followed !== null && mix.n !== followed;
    if (mix && mix.n !== followed && now() - mix.at >= TEAM.mix.showMs + FOLLOW_MS) {
      if (isNew && isAtOtherDoor()) {
        followTag();
      }
      followed = mix.n;
    } else if (!mix) followed = 0;
    followed ??= mix?.n ?? 0;
    // Whoever goes anywhere else is not led any more
    if (led !== null && walker.target !== led) led = null;
    scene.led = led !== null ? 'goes' : isNew && mix.n !== followed && isAtOtherDoor() ? 'waits' : null;
  }
  lobbyPanel.wire(pressLift, () => scene.atLobbyLift, goToDoor, pullLever);

  function render(moment: number): void {
    const { stage, here, home, brief, isCat } = model;
    const night = isNight();
    const dawn = isDawn();
    el.dataset.stage = dawn ? 'night' : (stage?.t ?? 'lobby');
    el.classList.toggle('is-dawn', dawn);
    el.classList.toggle('is-cat', isCat);
    // In the lobby the list is behind the number on the ticket; later only the host has a use for it.
    guests.hidden = stage?.t === 'lobby' || !model.isHost;
    finish.hidden = stage?.t === 'lobby' || model.ender === 0 || model.ender !== model.id;
    dawnSlot.hidden = !dawn;
    if (dawn) dawnPanel?.render(moment, scene.dawn);
    lobbyPanel.el.hidden = stage?.t !== 'lobby';
    catPanel.hidden = !isCat || !night;
    panel.el.hidden = !night || isCat;
    prowl.el.hidden = !night || isCat || model.pranks === null || (home !== null && brief[home]?.alive === false);
    signals.hidden = isCat || stage === null;
    houseCanvas.hidden = !night && !dawn && !isDownstairs();
    el.classList.toggle('is-downstairs', isDownstairs());
    // Downstairs the room has everything in it, and a door instead of a button; only the sound stands in a corner
    hud.hidden = stage === null || isLobby();
    const corner = hud.hidden ? lobbyPanel.sound : hudPoints;
    if (mute.parentElement !== corner) {
      if (corner === hudPoints) hudPoints.replaceChildren(score, mute, guests, finish, leave);
      else corner.append(mute);
    }
    // Mostly there is nobody to give anything to, or nothing to give
    giving.button.hidden = !night || isCat || scene.handyFor() === null;
    putting.button.hidden = !night || !scene.hasHandsFull;
    showHeld();
    putting.button.classList.toggle('is-wanted', scene.show.wantsFreeHands);
    panel.el.classList.toggle('is-unlit', night && scene.fuse.out && here.at !== BASEMENT);
    captionBar.hidden = director === null;
    if (moment > logUntil && log.textContent) {
      setText(log, '');
      if (unsaid) say(unsaid.text, unsaid.tone);
    }
    if (stage?.t === 'lobby') lobbyPanel.render(model);

    // Top line
    const at = here.at === RIDING ? (here.to ?? here.from) : here.at;
    if (stage?.t === 'night') {
      const minutes = Math.min(360, Math.max(0, ((moment - stage.starts) / stage.hourMs) * 60));
      setText(nightLabel, `${stage.night}/${stage.of}. gece`);
      setText(clock, formatClock(Math.floor(minutes)));
      const dots = `${stage.night}/${stage.of}`;
      if (nights.dataset.of !== dots) {
        nights.dataset.of = dots;
        nights.replaceChildren(...Array.from({ length: stage.of }, (_, i) => h('i', { class: i + 1 === stage.night ? 'night-dot night-dot--now' : i + 1 < stage.night ? 'night-dot night-dot--over' : 'night-dot' })));
      }
      setText(castClock, clock.textContent ?? '');
      setDawn(minutes / 360);
    } else if (dawn && stage?.t === 'morning') {
      setText(nightLabel, `${stage.night}/${stage.of}. gece`);
      setText(clock, formatClock(360));
    } else {
      setText(nightLabel, stage?.t === 'draw' ? 'Asansörler' : (model.building ?? 'Zemin kat'));
      // The lift has counted already: a second count would be another question
      setText(clock, '');
    }
    const floor = home ?? (at >= 0 ? at : 0);
    const f = brief[floor];
    hud.classList.toggle('is-quiet', !night || !f);
    if (dawn) energyBox.hidden = true;
    if (night && f) {
      setText(meterName, `${floor + 1}. kat`);
      setText(meter, f.alive ? formatMeter(f.meter) : 'söndü');
      const status = floorStatus(f.meter, !f.alive);
      budgetFill.style.transform = `scaleX(${f.alive ? Math.max(0, (f.meter - 99_000) / 1000) : 0})`;
      budget.dataset.level = status === 'healthy' ? 'ok' : status === 'troubled' ? 'low' : 'critical';
      setText(score, formatScore(f.score));
      const own = model.figure?.energy ?? 100;
      energyBox.hidden = isCat;
      energyFill.style.transform = `scaleX(${own / 100})`;
      energy.dataset.level = own > LOW_ENERGY ? 'ok' : 'critical';
      setText(energyValue, own > LOW_ENERGY ? `%${own}` : 'kahve!');
    }
    renderCrew();
    renderTask(moment);

    // Console
    if (night && !isCat) {
      const alarm = selected();
      const asking = scene.choices().length > 0;
      // The number keys mean something else from now on.
      const keys = alarm ? alarm.id : asking ? CHOOSER : 0;
      if (keys !== numberKeys) {
        if (keys !== 0 && numberKeys !== 0) switchedAt = performance.now();
        numberKeys = keys;
      }
      lift.hidden = alarm === null || !scene.atLift || walker.moving || model.isHolding;
      panel.render(model, moment, alarm);
    }
    if (!night || isCat) lift.hidden = true;
    if (night && isCat) renderCat();
  }

  let crewKey = '';
  function renderCrew(): void {
    const { home, isCat, stage, here } = model;
    const mates = stage?.t === 'night' && !isCat ? model.crewOf(home) : [];
    const surprise = stage?.t === 'night' ? stage.surprise : null;
    const state = mates.map((p) => ({ p, there: here.at !== home ? null : model.figures.has(p.id) }));
    const key = JSON.stringify([state.map(({ p, there }) => [p.id, p.name, p.here, there]), surprise, here.perks, stage?.t]);
    if (key === crewKey) return;
    crewKey = key;
    crew.replaceChildren(...state.map(({ p, there }) => {
      const where = !p.here ? 'kahve molasında' : there === false ? 'başka yerde' : '';
      return h(
        'li',
        { class: `mate${p.id === model.id ? ' is-me' : ''}${where ? ' is-out' : ''}`, style: `--tint: ${LOOK_INFO[p.look].color}`, title: where ? `${spoken(p)}: ${where}` : spoken(p) },
        h('span', { class: 'mate__name' }, p.name), ...(p.bot ? [gear()] : []), ...(where ? [h('span', { class: 'mate__where', 'aria-label': where }, p.here ? '↕' : '☕')] : []),
      );
    }));
    const chips = (): HTMLElement[] => surprisesOf(OFFICE, surprise ? [surprise] : []).map((s) => h('li', { class: 'surprise-chip', title: s.announcement }, conditionIcon(OFFICE, s.kind), h('span', {}, s.name)));
    extras.replaceChildren(...chips(), ...perkIcons(OFFICE, here.perks));
    taskChips.replaceChildren(...chips());
  }

  /**
   * What the picture cannot say yet, as a small label at the edge: what is over on a dark floor of ours, and
   * whose switch is whose. The rest is there for screen readers only.
   */
  function needsWords(): boolean {
    const { here, home, brief, blackout } = model;
    if (blackout) return here.at === BASEMENT;
    return home !== null && here.at === home && brief[home]?.alive === false;
  }

  let taskKey = '';
  function renderTask(moment: number): void {
    task = taskOf(model, moment, (id) => scene.holderAt(stationOf(OFFICE, id)));
    const show = task !== null && director === null && (!isNight() || needsWords());
    taskBox.classList.toggle('is-shown', show);
    el.classList.toggle('has-task', show);
    if (!task) return;
    const key = JSON.stringify([task.tone, task.title, task.line, task.slots]);
    if (key !== taskKey) {
      taskKey = key;
      taskBox.dataset.tone = task.tone;
      setText(taskTitle, task.title);
      setText(taskLine, task.line);
      // The switches themselves show which of them are held
      taskSlots.replaceChildren(...(model.blackout ? [] : task.slots).map(({ label, done, who, floor }) =>
        h('li', { class: done ? 'slot is-done' : 'slot', ...(floor === null ? {} : { style: `--tint: ${floorColor(floor)}` }) },
          h('span', { class: 'slot__mark', 'aria-hidden': 'true' }, done ? '✓' : '○'), label, ...(who ? [h('b', {}, who)] : []),
          h('span', { class: 'visually-hidden' }, done ? 'tamam' : 'boş'))));
    }
    setText(taskTime, task.ends === null ? '' : String(Math.max(0, Math.ceil((task.ends - moment) / 1000))));
  }

  let floorsKey = '';
  function renderCat(): void {
    const { brief, here, blackout } = model;
    const key = JSON.stringify([brief.map((f) => [f.alive, isClose(f.meter), f.heads]), here.at, blackout !== null]);
    if (key !== floorsKey) {
      floorsKey = key;
      const button = (label: string, note: string, to: Place, color: string, keyName: string): HTMLButtonElement => {
        const b = h('button', { type: 'button', class: 'gbtn cat__floor', 'aria-pressed': String(here.at === to), style: `--tint: ${color}` }, h('strong', {}, label), h('small', {}, note), h('kbd', { class: 'key keys-only', 'aria-hidden': 'true' }, keyName));
        tap(b, sound, () => ride(to));
        return b;
      };
      floorButtons.replaceChildren(
        ...brief.map((f, i) => button(`${i + 1}. kat`, !f.alive ? 'ışıklar söndü' : isClose(f.meter) ? 'zor durumda' : `${f.heads} kişi`, i, floorColor(i), String(i + 1))),
        button('Bodrum', blackout ? 'sigorta attı!' : 'sakin', BASEMENT, blackout ? '#ffc861' : '#8d9cc0', 'B'),
      );
    }
  }

  // --- The building around the room ------------------------------------------------------------

  /** Moment the camera set out from the whole building; null once it has arrived. */
  let setOut: number | null = null;
  let descended = -Infinity;
  interface Plans {
    readonly rest: HousePlan;
    readonly closed: HousePlan;
  }
  /** Width of what is ours beside the building. */
  let column = 0;
  const plans = new Map<number, Plans>();
  let plansKey = '';
  let current: HousePlan | null = null;
  let drawnAt = -Infinity;

  /** The waiting room as we have left it, while its picture folds up under the house. */
  let below: { readonly plan: HousePlan; readonly room: HTMLCanvasElement } | null = null;
  /** Its plan, as long as we are down there. */
  let lobbyNow: HousePlan | null = null;
  let isRising = false;

  /** Ourselves, and one of those who have got in with us: there is no more room in the picture of a cabin. */
  const withUs = (): readonly { readonly id: string; readonly dress: Dress }[] => {
    const { me } = model;
    if (!me) return [];
    const mates = model.home === null ? [] : model.crewOf(model.home).filter((p) => p.here && p.id !== me.id);
    return [me, ...mates.slice(0, 1)].map((p) => ({ id: p.name, dress: dressOf(p) }));
  };

  function descend(): void {
    setOut = now();
    el.classList.add('is-arriving');
    if (lobbyNow && canvas.width > 0) {
      const room = document.createElement('canvas');
      [room.width, room.height] = [canvas.width, canvas.height];
      room.getContext('2d')?.drawImage(canvas, 0, 0);
      below = { plan: lobbyNow, room };
      isRising = false;
    }
    playCue(sound, 'descent');
  }
  function landed(): void {
    setOut = null;
    below = null;
    el.classList.remove('is-arriving');
  }

  /** Window, interface and floor: only when one of them changes there is something to work out. */
  function plansNow(at: Place): Plans {
    const { w, h: high, beside, field, sheet } = windowSize;
    const floors = Math.max(1, model.brief.length || model.floors);
    const open = Math.min(floors - 1, openAt(at));
    const key = `${w}x${high} ${JSON.stringify([windowSize.taken, beside, field, sheet])} ${floors} ${model.home}`;
    if (key !== plansKey) plans.clear();
    plansKey = key;
    const known = plans.get(open);
    if (known) return known;
    let { taken } = windowSize;
    let edge = 0;
    if (field) {
      // The building in the middle, and the same on both sides of it: a station opens on its own side
      const least = field.least + field.gap + EDGE;
      const { unit } = besidePlan(w, high, floors, Math.min(floors - 1, Math.max(0, model.home ?? 0)), { ...taken, left: least, right: least });
      const side = (w - HOUSE_W * unit) / 2 - field.gap;
      column = Math.floor(Math.min(field.most, side - EDGE));
      edge = Math.max(EDGE, Math.floor(side - column));
      taken = { ...taken, left: least, right: least };
    } else if (beside) {
      // Measured with our own floor open, so that nothing moves aside when we visit another
      const { unit } = besidePlan(w, high, floors, Math.min(floors - 1, Math.max(0, model.home ?? 0)), { ...taken, left: beside.column + beside.gap, right: beside.panel + beside.gap });
      edge = standApart(w, HOUSE_W * unit, beside);
      taken = { ...taken, left: edge + beside.column + beside.gap, right: edge + beside.panel + beside.gap };
    }
    el.style.setProperty('--apart', `${edge}px`);
    el.style.setProperty('--column', `${column}px`);
    const rest = sheet > 0 ? phonePlan(w, high, floors, open, taken, sheet) : (beside || field ? besidePlan : openPlan)(w, high, floors, open, taken);
    const all = closedPlan(w, high, floors, taken, rest.unit * 0.94);
    // It stands in the same street before and after
    const made = { rest, closed: { ...all, street: rest.street, middle: rest.middle } };
    plans.set(open, made);
    return made;
  }

  /** Puts the room where the building has its hole, and draws the building around it. */
  function follow(moment: number, dt: number): void {
    if (windowSize.w === 0) return;
    lobbyNow = null;
    const ride = scene.ride(moment);
    const { rest, closed } = plansNow(ride?.at ?? pictured(model));
    const wide = windowSize.beside !== null || windowSize.field !== null;
    const age = setOut === null ? Infinity : (moment - setOut) / 1000;
    const [looks, ends] = below ? [PASSAGE.opens, PASSAGE.ends] : [DESCENT.looks, DESCENT.ends];
    if (setOut !== null && age >= ends) landed();
    const share = ease(age, looks, ends);
    if (below && !isRising && age >= PASSAGE.rides[0]) {
      isRising = true;
      playCue(sound, 'liftUp');
    }
    const look = nightHouse.lookedInto(moment, dt);
    const passing = (): HousePlan => {
      // The whole house slides from where it stands with one floor open to where it stands with the other
      const [from, to] = [plansNow(ride!.from), plansNow(ride!.to)];
      const between = betweenPlans(from.closed, to.closed, ride!.way);
      // The basement has its own front wall: it opens from the height it has as a row
      const down = rest.open === DOWN;
      if (down && ride!.open === 0) return { ...between, open: null, room: 0 };
      const whole = { ...between, open: rest.open, room: down ? between.base : 0 };
      return betweenPlans(whole, rest, ride!.open);
    };
    const plan = ride && !sceneOptions.calm ? passing() : setOut === null ? ((wide || windowSize.sheet > 0) && look ? lookInto(rest, look.level, look.share) : rest) : below && age < PASSAGE.opens ? foldLobby(below.plan, closed, ease(age, 0, PASSAGE.folds)) : betweenPlans({ ...closed, open: rest.open }, rest, share);
    if (plan !== current) {
      current = plan;
      const { left, top, side } = roomRect(plan);
      Object.assign(canvas.style, { left: `${left}px`, top: `${top}px`, width: `${side}px`, height: `${side}px`, clipPath: plan.room >= 100 ? '' : `inset(0 0 ${100 - plan.room}% 0)` });
      scene.resize(Math.floor(roomRect(rest).side));
    }
    // A machine that cannot keep up paints the light more coarsely, and the building less often
    slow = dt > SLOW_S && dt < 0.4 ? slow + 1 : Math.max(0, slow - 2);
    if (slow > SLOW_FRAMES && scene.thrift < 2) {
      picture.thrift = scene.thrift += 1;
      slow = 0;
    }
    const { thrift } = scene;
    const pause = setOut !== null ? 0 : nightHouse.lively(moment) ? thrift * 22 : (1000 / HOUSE_FPS) * (1 + thrift);
    if (moment - drawnAt < pause && moment >= drawnAt && drawnFor === plan) return;
    drawnAt = moment;
    drawnFor = plan;
    if (model.brief.length === 0) return;
    const seen = nightHouse.moment(plan, rest, moment, moment / 1000, ride ? mix(plansNow(ride.from).rest.unit, plansNow(ride.to).rest.unit, ride.way) : rest.unit);
    picture.draw(below ? onTheWay(seen, age, { floor: Math.max(0, rest.open ?? 0), from: below.plan, room: below.room, riders: withUs() }) : seen);
  }
  let slow = 0;
  let drawnFor: HousePlan | null = null;

  // --- The waiting room in its street -------------------------------------------------------------

  /** What the interface takes of the window downstairs. */
  let around: { readonly w: number; readonly h: number; readonly taken: Taken } | null = null;
  let lobbyKey = '';
  function followLobby(moment: number): void {
    if (around === null) return;
    const { w, h: high, taken } = around;
    const floors = model.stage?.t === 'draw' ? model.stage.floors : model.doors;
    const key = `${w}x${high} ${JSON.stringify(taken)} ${floors}`;
    if (key !== lobbyKey || current === null) {
      lobbyKey = key;
      const plan = (lobbyNow = current = lobbyPlan(w, high, floors, taken));
      const { left, top, side } = roomRect(plan);
      const box = { left: `${left}px`, top: `${top}px`, width: `${side}px`, height: `${side}px` };
      Object.assign(canvas.style, box, { clipPath: '' });
      Object.assign(lobbyPanel.things.style, box);
      Object.assign(lobbyPanel.guide.style, box);
      const wall = 3 * plan.unit;
      // Also for the news, which stand beside this page and not in it
      const { style } = el.parentElement ?? el;
      for (const [name, px] of [['left', left - wall], ['right', w - left - side - wall], ['under', high - top - side], ['side', side]] as const) style.setProperty(`--lobby-${name}`, `${Math.max(0, Math.floor(px))}px`);
      scene.resize(Math.floor(side));
      drawnFor = null;
    }
    const plan = current!;
    if (moment - drawnAt < 1000 / HOUSE_FPS && moment >= drawnAt && drawnFor === plan) return;
    drawnAt = moment;
    drawnFor = plan;
    picture.draw(lobbyMoment(plan, model.building ?? '', moment / 1000, sceneOptions.calm));
  }

  /** The floor beside the room that is there, if pressing it leads anywhere: the ground floor, the roof and the street do not. */
  function floorAt(e: PointerEvent): number | null {
    if (!isNight() || current === null || director !== null) return null;
    const rect = houseCanvas.getBoundingClientRect();
    const level = levelAt(current, e.clientX - rect.left, e.clientY - rect.top);
    return level === current.open ? null : level;
  }
  // Only what can be pressed looks like it
  houseCanvas.addEventListener('pointermove', (e) => { houseCanvas.style.cursor = floorAt(e) === null ? '' : 'pointer'; }, { signal });
  houseCanvas.addEventListener('pointerdown', (e) => {
    if (isLobby()) lobbyPanel.close();
    const level = e.button === 0 ? floorAt(e) : null;
    if (level === null) return;
    const to = level === DOWN ? BASEMENT : level;
    if (model.isCat) ride(to);
    else walkToElevator();
  }, { signal });
  // Any sign of life wakes a building that is falling asleep
  let wokeAt = -Infinity;
  for (const type of ['pointerdown', 'pointermove', 'keydown'] as const) window.addEventListener(type, () => {
    if (model.asleepAt === null || performance.now() - wokeAt < WAKE_MS) return;
    wokeAt = performance.now();
    send({ t: 'meet', id: after ?? 0 });
  }, { signal, capture: true });
  // Whoever is in a hurry is there at once
  let cutShort = -1;
  for (const type of ['pointerdown', 'keydown'] as const) window.addEventListener(type, (e) => {
    if (setOut === null) return;
    cutShort = e.timeStamp;
    landed();
  }, { signal, capture: true });

  // --- Input -----------------------------------------------------------------------------------

  // While the help lies over the room a press ends it; what is lit in it does what it always does
  window.addEventListener('pointerdown', (e) => {
    const { left, top, width } = canvas.getBoundingClientRect();
    const at = e.target === canvas && width > 0 ? { x: ((e.clientX - left) / width) * 100, y: ((e.clientY - top) / width) * 100 } : null;
    if (lobbyPanel.readOn(e.composedPath(), at)) e.stopPropagation();
  }, { signal, capture: true });
  window.addEventListener('keydown', (e) => { if (e.key !== 'Tab' && e.key !== 'Shift') lobbyPanel.readOn(e.composedPath(), null); }, { signal, capture: true });

  function walkToElevator(): void {
    if (!isNight() || !canWalk() || model.isCat) return;
    releaseKeys();
    walkPointer = null;
    leaveOff();
    if (scene.atLift && !walker.moving) return scene.choices().length > 0 && scene.inReach() ? scene.closeChooser() : scene.openChooser();
    wantsLift = true;
    walker.walkTo(model.here.at === BASEMENT ? BASEMENT_ROOM.elevator : OFFICE_ELEVATOR);
  }

  function steer(): void {
    let [x, y] = [0, 0];
    for (const code of held) {
      x += DIRECTION_KEYS[code]!.x;
      y += DIRECTION_KEYS[code]!.y;
    }
    walker.steer({ x, y });
  }
  function releaseKeys(): void {
    held.clear();
    walker.steer({ x: 0, y: 0 });
  }

  /** Opens what a thing in the lobby is about, or says it. */
  function lookAt(thing: LobbyThing): void {
    const { house } = model;
    if (!house) return;
    const { room: words } = BUILDING;
    if (thing.thing === 'pager') say(LOBBY_FUN.pager.sign);
    else if (thing.thing === 'board') windows.open('season');
    else if (thing.thing === 'book') windows.open('book');
    else if (thing.thing === 'plant') say(words.plant.replace('{n}', String(house.weeks)));
    else if (thing.thing === 'photo') windows.openPhoto(house.photos[thing.index]!);
    else if (thing.thing === 'cup') say(thing.index === 0 ? words.cups.five : words.cups.ten);
    else if (thing.thing === 'plaque') {
      const { n, names } = house.plaques[thing.index]!;
      say(words.plaque.replace('{n}', String(n)).replace('{ad}', names.join(', ')));
    }
  }

  /** Somebody in the lobby who is being pressed, or something. */
  let touchedThing: { readonly thing: LobbyThing; readonly front: Point } | null = null;
  let touched: number | null = null;
  // Whose name is wanted: a mouse says so by being there, a finger by touching
  canvas.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') scene.hover(e); }, { signal });
  canvas.addEventListener('pointerleave', () => scene.hover(null), { signal });
  canvas.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse') scene.touch(e); }, { signal });
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || held.size > 0 || !canWalk()) return;
    walkPointer = null;
    wantsLift = wantsOut = wantsLine = wantsRobot = false;
    wantsThing = null;
    if (isLobby()) lobbyPanel.close();
    // The camera is still on its way: whoever presses now wants to be there, and has not aimed at anything
    if (e.timeStamp === cutShort) return;
    const hit = scene.hit(e.clientX, e.clientY, e.pointerType === 'touch');
    if (scene.tagsShow.isMixing) {
      // Whoever has seen enough
      scene.tagsShow.skip();
      if (hit.type === 'lever' || hit.type === 'door') return;
    }
    const someone = hit.type === 'floor' && isNight() ? scene.someoneAt(e) ?? scene.guestNear(hit.point) : null;
    leaveOff();
    if (someone !== null) {
      scene.point(someone, now());
      const at = scene.whereIs(someone);
      // Beside them, and not into them
      if (at && !model.isGuest) return walker.walkTo(beside(at, walker.position, WITH));
    }
    if (hit.type === 'self') return putDown();
    if (hit.type === 'robot') return pressRobot();
    // On wheels to a bare spot, on foot to everything that wants to be used
    if (hit.type === 'intercom' || hit.type === 'wayOut' || hit.type === 'thing' || (hit.type === 'lift' && (hit.part === 'call' || hit.part === 'lintel')) || (hit.type === 'floor' && hit.isFront)) getOff();
    if (hit.type === 'intercom') return useLine(hit.front);
    if (hit.type === 'lift') {
      if (hit.part === 'call' || hit.part === 'lintel') walker.walkTo(hit.front);
      return pressLift(hit.part);
    }
    if (hit.type === 'poster') return scene.answerLift('poster');
    if (hit.type === 'wayOut') {
      wantsOut = true;
      return walker.walkTo(hit.front);
    }
    if (hit.type === 'choice') return ride(hit.to);
    if (hit.type === 'shut') return refuseFloor(hit.to);
    if (hit.type === 'mate') return approach(hit.id, isDawn() || model.hands !== null || model.figure?.is('riding') === true || !scene.isVisiting(hit.id));
    if (hit.type === 'spot') return walker.walkTo(hit.point);
    if (hit.type === 'offer') return walker.walkTo(beside(hit.point, walker.position, AROUND));
    if (hit.type === 'station') return walkToStation(hit.id);
    if (hit.type === 'rest') return walker.walkTo(OFFICE.room.rest.front);
    if (hit.type === 'elevator') return walkToElevator();
    touched = hit.type === 'person' ? hit.id : null;
    touchedThing = hit.type === 'thing' ? hit : null;
    if (hit.type === 'person' || hit.type === 'thing') return;
    if (hit.type === 'door') {
      if (!scene.isOwnTag(e.clientX, e.clientY)) return goToDoor(hit.floor);
      // Into the hand; where it is let go is where it goes
      carries = { id: e.pointerId, x: e.clientX, y: e.clientY };
      return;
    }
    if (hit.type === 'lever') {
      pulledFrom = { id: e.pointerId, y: e.clientY };
      return pullLever(true);
    }
    if (isLobby() && distance(hit.point, LOBBY_OBJECTS.bell.front()) < 0.01) scene.pressBell(now());
    walker.walkTo(hit.point);
    walkPointer = e.pointerId;
  }, { signal });
  // Only when the finger is up again, or its click would land on the card
  canvas.addEventListener('click', () => {
    const person = touched === null ? undefined : model.people.get(touched);
    touched = null;
    if (person) openPersonCard(person, wayTo(person));
    if (touchedThing) {
      if (distance(walker.position, touchedThing.front) > AT_THING) walker.walkTo(touchedThing.front);
      wantsThing = touchedThing;
    }
    touchedThing = null;
  }, { signal });
  window.addEventListener('pointermove', (e) => {
    if (e.pointerId === pulledFrom?.id) scene.drag(e.clientY - pulledFrom.y);
    if (carries && e.pointerId === carries.id && Math.hypot(e.clientX - carries.x, e.clientY - carries.y) > 4) {
      carries.moved = true;
      scene.carry({ x: e.clientX, y: e.clientY });
    }
    if (e.pointerId !== walkPointer) return;
    const hit = scene.hit(e.clientX, e.clientY);
    if (hit.type === 'floor') walker.walkTo(hit.point);
  }, { signal });
  for (const type of ['pointerup', 'pointercancel'] as const) {
    window.addEventListener(type, (e) => {
      if (e.pointerId === walkPointer) walkPointer = null;
      if (carries && e.pointerId === carries.id) {
        if (!carries.moved) scene.nudgeTag();
        carries = null;
        scene.carry(null);
        const under = type === 'pointerup' && isLobby() ? scene.hit(e.clientX, e.clientY) : null;
        if (under?.type === 'door') goToDoor(under.floor);
      }
      if (e.pointerId === pulledFrom?.id) {
        // Fast enough to be over before the next picture
        followDoors();
        pulledFrom = null;
      }
      scene.letGo();
    }, { signal });
  }

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Meta') releaseKeys();
    if (e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog')) return;
    if (e.target instanceof HTMLInputElement && e.target.type !== 'radio' && e.target.type !== 'checkbox') return;
    if (e.code in DIRECTION_KEYS) {
      // Arrows belong to a group of choices while one of them has the focus.
      if (e.target instanceof HTMLInputElement && e.code.startsWith('Arrow')) return;
      // On the screens without a room they scroll the page.
      if (!canWalk()) return;
      e.preventDefault();
      if (held.has(e.code)) return;
      held.add(e.code);
      walkPointer = null;
      leaveOff();
      wantsLift = wantsOut = wantsLine = wantsRobot = false;
      steer();
      return;
    }
    if (e.repeat) return;
    if (e.code === 'KeyM') return speaker.turn();
    if (e.key === 'Escape' && director) return setBroadcast(false);
    if (e.key === 'Escape' && isLobby()) return lobbyPanel.close();
    const number = Number(e.key);
    if (model.isCat) {
      if (e.code === 'KeyQ') signalWith('meow');
      if (e.code === 'KeyR' && isNight()) setBroadcast(director === null);
      if (director === null && isNight() && number >= 1 && number <= model.brief.length) ride(number - 1);
      if (director === null && isNight() && e.code === 'KeyB') ride(BASEMENT);
      return;
    }
    for (const { code, button, action } of [giving, putting]) if (e.code === code && !button.hidden) {
      sound.play('press');
      sink(button);
      return action();
    }
    const sign = SIGNALS.find((s) => s.code === e.code);
    if (sign) {
      // Mornings and the roof have no round keys on the screen.
      if (el.isConnected && !signals.hidden) {
        sound.play('press');
        sink(signalKeys.get(sign.k)!);
      }
      return signalWith(sign.k);
    }
    if (e.code === 'KeyC') return walkToElevator();
    if (e.code === 'KeyB') {
      // No alarm uses this key, so it works next to one as well.
      if (!isNight() || model.blackout === null || model.here.at < 0) return;
      return scene.atLift ? ride(BASEMENT) : walkToElevator();
    }
    if (isLobby() && number >= 1 && number <= 4) return goToDoor(number - 1);
    if (isLobby() && e.code === 'KeyK' && model.doors > 1) return pullLever(true);
    if (number >= 1 && number <= 4) {
      // In front of an alarm the numbers answer it; at the elevator they choose a floor.
      if (selected() === null && choose(number - 1)) return;
      act(ACTIONS[number - 1]!);
    }
  }, { signal });
  window.addEventListener('keyup', (e) => {
    if (e.code === 'KeyK') scene.letGo();
    if (e.key === 'Meta') releaseKeys();
    else if (held.delete(e.code)) steer();
  }, { signal });
  const letGo = (): void => {
    walkPointer = null;
    releaseKeys();
    walker.stop();
    if (walker.moving) {
      walker.moving = false;
      walker.report(now());
    }
  };
  window.addEventListener('blur', () => { walkPointer = null; scene.letGo(); releaseKeys(); }, { signal });
  document.addEventListener('visibilitychange', () => { if (document.hidden) letGo(); }, { signal });

  // --- Sizes ------------------------------------------------------------------------------------

  scene.lift.onDoors = () => playCue(sound, 'liftDoors', 1, false);
  scene.show.onCue = scene.dawn.onCue = (cue: Parameters<typeof playCue>[1], own = true, nth = 1): void => playCue(sound, cue, nth, own);

  let resizeId = 0;
  let sized = false;
  /** The window at night, and what the interface takes of it. */
  let windowSize: { readonly w: number; readonly h: number; readonly taken: Taken; /** On a wide window: what stands to either side of the building. */ readonly beside: { readonly column: number; readonly panel: number; readonly gap: number; readonly least: number } | null; /** The same for whoever plays: columns of one width on both sides. */ readonly field: { readonly least: number; readonly most: number; readonly gap: number; readonly px: number } | null; /** On a phone: how high what comes up from below may be. */ readonly sheet: number } = { w: 0, h: 0, taken: { top: 0, right: 0, bottom: 0 }, beside: null, field: null, sheet: 0 };
  function fit(): void {
    if (isUpstairs()) return fitWindow();
    if (isDownstairs()) return fitLobby();
    Object.assign(canvas.style, { left: '', top: '', clipPath: '' });
    current = null;
    const side = Math.floor(Math.min(room.clientWidth, room.clientHeight));
    if (side <= 0) return;
    canvas.style.width = canvas.style.height = `${side}px`;
    // What is written at the foot of the picture stays there, however much room is left under it.
    log.style.bottom = `${6 + Math.max(0, room.clientHeight - canvas.offsetTop - side)}px`;
    scene.resize(side);
    sized = true;
  }

  /** Downstairs as well: the room in the middle, on a phone under the ticket and over the place of the lift's panel. */
  function fitLobby(): void {
    el.classList.add('is-downstairs');
    // What stands in the corner has to be there to be measured; while the lots are drawn it is gone, and its place is kept
    if (isLobby()) {
      lobbyPanel.el.hidden = false;
      el.dataset.stage = 'lobby';
    }
    const [w, high] = [el.clientWidth, el.clientHeight];
    if (w <= 0 || high <= 0) return;
    log.style.bottom = '';
    const px = largeness();
    const upright = w < high;
    const beside = Math.round(Math.max(LOBBY_SIDE.least, Math.min(LOBBY_SIDE.most * px, w * 0.31 - 141)));
    const taken = upright ? { top: Math.round((isLobby() ? lobbyPanel.corner : hud).getBoundingClientRect().bottom) + 8, right: 0, bottom: Math.round(Math.min(LOBBY_SHEET.most, Math.max(LOBBY_SHEET.least, high * 0.31))) }
      // A small phone on its side has everything on one side of the room
      : w < 700 ? { top: 0, left: 14, right: Math.max(LOBBY_SIDE.least, w - 14 - (high / 107.4) * HOUSE_W), bottom: 0 }
        : { top: 0, left: beside, right: beside, bottom: 0 };
    if (!isLobby() && around?.w === w && around.h === high) taken.top = around.taken.top;
    around = { w, h: high, taken };
    picture.resize(w, high);
    current = null;
    sized = true;
  }

  /** The picture has the whole window; the building stands where the interface leaves room for it. */
  function fitWindow(): void {
    const [w, high] = [el.clientWidth, el.clientHeight];
    if (w <= 0 || high <= 0) return;
    log.style.bottom = '';
    const bar = hud.getBoundingClientRect();
    if (director === null && !model.isCat) {
      const phone = w < 700 || w < high;
      const dawn = isDawn();
      const small = high < 620;
      el.classList.toggle('is-phone', phone);
      const signs = 64;
      const morning = small ? 150 : 268;
      const sheet = !phone ? 0 : dawn ? morning + 8 + signs : small ? 208 : 232;
      const px = largeness();
      el.style.setProperty('--under', phone && dawn ? `${morning + 8}px` : '0px');
      windowSize = {
        w, h: high, taken: { top: phone ? Math.round(bar.bottom) : 0, right: 0, bottom: phone ? (dawn ? sheet : signs) : 0 }, beside: null, sheet,
        field: phone ? null : { least: (high <= 500 ? 150 : COLUMN.least) * px, most: COLUMN.most * px, gap: OUTSIDE * px, px },
      };
      picture.resize(w, high);
      drawnFor = null;
      sized = true;
      return;
    }
    el.classList.remove('is-phone');
    const beside = console_.getBoundingClientRect();
    /** On a narrow window it is under the picture, on a wide one next to it. */
    const under = beside.height > 0 && beside.width > w * 0.6;
    el.style.setProperty('--under', under ? `${Math.round(high - beside.top)}px` : '0px');
    const keys = signals.getBoundingClientRect();
    const foot = director !== null ? high - captionBar.getBoundingClientRect().top + GAP : 0;
    const taken = director !== null ? { top: 0, right: 0, bottom: foot } : under
      ? { top: bar.bottom, right: 0, bottom: high - Math.min(beside.top, keys.height > 0 ? keys.top : high) + 4 }
      : { top: 0, right: 0, bottom: 0 };
    // Everything there is as much larger as the device
    const large = beside.width / PANEL_PX;
    const wide = director === null && !under && beside.width > 0;
    windowSize = {
      w, h: high, taken: { top: Math.round(taken.top), right: Math.round(taken.right), bottom: Math.round(taken.bottom) },
      beside: wide ? { column: Math.round((high <= 500 ? 60 : w < NARROW_PX ? COLUMN_NARROW_PX : COLUMN_PX) * large), panel: Math.round(beside.width), gap: Math.round(GAP * (w < NARROW_PX ? 1.2 : 1.8) * large), least: high <= 500 ? 8 : w < NARROW_PX ? 12 : 20 } : null, field: null, sheet: 0,
    };
    picture.resize(w, high);
    drawnFor = null;
    sized = true;
  }
  const sizes = new ResizeObserver(() => {
    cancelAnimationFrame(resizeId);
    resizeId = requestAnimationFrame(fit);
  });
  for (const box of [el, room, console_, signals]) sizes.observe(box);

  return {
    el, hear, frame, fit,
    get isCalling(): boolean {
      return scene.atIntercom;
    },
    /** The morning's words, for as long as it is that morning. */
    dawn(options: Omit<Parameters<typeof createDawnPanel>[0], 'model'>): void {
      dawnPanel = createDawnPanel({ model, ...options });
      dawnSlot.replaceChildren(dawnPanel.el);
    },
    stop(): void {
      listeners.abort();
      sizes.disconnect();
      cancelAnimationFrame(resizeId);
      scene.leave();
    },
  };
}

/** To either side of the waiting room, for the ticket and the panel of the lift (lobby.css). */
const LOBBY_SIDE = { least: 176, most: 230 } as const;
/** Under it on a phone, for that panel. */
const LOBBY_SHEET = { least: 176, most: 262 } as const;
/** What stays free at the edge of the window. */
const EDGE = 10;
/** Pixels between the interface and the building. */
const GAP = 10;
/** From the click of the part in its holder to the keys lighting up. */
const FIT_MS = 90;
const WAKE_MS = 400;
/** The list of the hidden cat over the lamps (night.css). */
const PRANKS_PX = 104;
/** From when, and how often, dots run from what is missing to where it is. */
const TRAIL_MS = { first: 450, again: 4_200 } as const;
/** The device, and what stands to the left of the building (clock, signs, news), as night.css has them at their smallest. */
const PANEL_PX = 336;
const COLUMN_PX = 170;
/** Below this width that column has less, for the sake of the room (night.css). */
const NARROW_PX = 1120;
const COLUMN_NARROW_PX = 132;

export type PlayView = ReturnType<typeof createPlayView>;

const GIVE_ICON = ['M4 13v-2a1.5 1.5 0 0 1 3 0V6.5a1.5 1.5 0 0 1 3 0V11', 'M10 10a1.5 1.5 0 0 1 3 0v4a5 5 0 0 1-9 3l-1.5-2.6', 'M15 6h6m-2.6-2.8L21.2 6l-2.8 2.8'];
const PUT_ICON = ['M12 3v10m-4-3.6 4 4 4-4', 'M4 20h16', 'M8 20v-3h8v3'];
/** For those who do not see the picture; the keys themselves carry none. */
const HAND_WORDS = { give: 'Ver', put: 'Bırak' } as const;
const PEOPLE_ICON = ['M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z', 'M2.5 20a6.5 6.5 0 0 1 13 0', 'M16 4.4a3.5 3.5 0 0 1 0 6.4', 'M18 14.2a6.5 6.5 0 0 1 3.5 5.8'];
/** The flag at the end of a race. */
const FINISH_ICON = ['M5 21V3', 'M5 4h14v10H5', 'M9.7 4v10m4.6-10v10M5 9h14'];
const PLAY_ICON = ['M7 4.5v15l12-7.5z'];
function lineIcon(paths: readonly string[]): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('aria-hidden', 'true');
  for (const d of paths) {
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', d);
    svg.append(path);
  }
  return svg;
}
