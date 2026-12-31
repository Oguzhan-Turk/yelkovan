import {
  CONFIG, World, conditionsOf, currentOffer, nightsSurvived, planSeriesNight, summarizeNight,
  isFirstWithBluffs, type NightRun, type Perk, type Series,
} from './engine';
import type { EarnedBadge } from './meta/badges';
import { decodeChallenge, encodeChallenge, type Challenge, type Handover, type DailyChallenge, type SeriesChallenge } from './meta/challenge';
import { dayNumber, planDaily } from './meta/daily';
import { isFatalToLeave, isFirstNightIn, keepsakesOf, resumeOf, standingIn } from './meta/flow';
import {
  arrivalOf, beginDaily, forgetBuilding, rememberBuilding, withPlayerId, dressed, openedWardrobe, bookNight, handOver, handoverOf, receiveHandover, enterNight, finishDaily, finishTeamGame, openSeries, isOwnLink, quitNight, receiveChallenge, rememberLink, findSecret, saveMeter, serializeProfile, settleAbandoned, settleBadges,
  type DailyResult, type Profile, type SeriesResult,
} from './meta/profile';
import { mergeProfiles } from './meta/merge';
import { decodeTransfer, encodeTransfer, isTransfer, summaryOf } from './meta/transfer';
import { NOTHING_CHOSEN } from './meta/wardrobe';
import { roomHash, roomOf, serverAddress } from './meta/team-link';
import { SETTING_IDS, settingById, surprisesOf, type SettingId } from './settings';
import { OFFICE } from './settings/office';
import { createStoryFlow } from './story-flow';
import { showBadgeNote } from './ui/badge-case';
import { openChallengeDialog } from './ui/challenge-dialog';
import { confirmDialog } from './ui/confirm';
import { h, ignoreOngoingPress } from './ui/dom';
import { showDailyEnd, showSeriesEnd, type EndActions } from './ui/end';
import { dress } from './ui/looks';
import { isDarkFor, showOpening } from './ui/intro';
import { lastPlace, rememberPlace } from './ui/last-place';
import { showMorning } from './ui/morning';
import { NIGHT_KINDS, createNightLock, type NightKind } from './ui/night-lock';
import { mountPlay, type PlayOptions } from './ui/play';
import { SCENE_ART } from './ui/scene';
import { setDawn } from './ui/sky';
import { formatCost, formatMeter } from './ui/format';
import { jumpToNight } from './dev';
import { createSound } from './ui/sound';
import { Lookout } from './ui/lookout';
import type { FlagSign } from './team/flag';
import { FlagNews } from './ui/flag-news';
import { readFlagOf, readGlance } from './team/glance';
import { GLANCE } from './team/config';
import { lookUp, showArrival, showStart, showWelcome, type StartActions, type StartInfo } from './ui/start';
import { lookAcross, showFlat, type FlatActions } from './ui/flat/flat';
import type { GameId } from './ui/flat/games';
import { createProfileStore, touchesProfile } from './ui/storage';
import type { Closet } from './ui/wardrobe';
import { applySound, withSoundMode, type SoundMode } from './ui/volume';
import './ui/styles.css';
import './ui/game-ui.css';

const MOVED_ON = 'Bu nöbet başka bir sekmede ilerledi.';
const PLAYING = 'Bu gece başka bir sekmede oynanıyor.';
const FINISH_FIRST = 'Önce süren geceyi bitir, sonra linki yeniden aç.';
const HALT_MS = 6000;

const root = document.querySelector<HTMLElement>('#app')!;
const store = createProfileStore(() => localStorage);
let audio: AudioContext | null = null;
const sound = createSound(window, document, () => (audio = new AudioContext()), store.load().sound.home === 'off');
applySound(sound, store.load(), 'home');
const nightLock = createNightLock(navigator.locks);
/** While a menu says that another tab is playing, it asks this often whether that is still so. */
const LOOK_AGAIN_MS = 2000;
/** Places where some tab is playing a night right now, as far as known; null before anyone could tell. */
let held: Readonly<Partial<Record<NightKind, boolean | null>>> = {};
/** Stops whatever the current screen keeps running outside its own elements. */
let leave = (): void => {};
/** Brings the current screen up to date with the stored profile; nights ignore it. */
let refresh = (): void => {};

/** The address when the night on this screen began; null: there is none. */
let nightAddress: string | null = null;

const today = (): number => dayNumber(Date.now());
let lookTimer = 0;
/** Counts the questions: an answer that a later question has overtaken is old news. */
let looks = 0;
/** A menu is up, and says who is playing. */
let onMenu = false;

/** Asks which nights are being played, and updates the screen if that has changed. */
async function lookAround(): Promise<void> {
  const look = ++looks;
  const answers = await Promise.all(([...SETTING_IDS, 'daily'] as const).map(async (id) => [id, await nightLock.isHeld(id)] as const));
  if (look !== looks) return;
  const next = Object.fromEntries(answers);
  clearTimeout(lookTimer);
  // Nothing tells when another tab is closed
  if (onMenu && Object.values(next).some(Boolean)) lookTimer = window.setTimeout(() => void lookAround(), LOOK_AGAIN_MS);
  if (JSON.stringify(next) === JSON.stringify(held)) return;
  held = next;
  refresh();
}

/** Says so when a later version of the game has taken over the storage. */
function warnIfOutdated(): void {
  if (!store.outdated || document.querySelector('.outdated')) return;
  document.body.append(
    h('p', { class: 'outdated', role: 'status' }, 'Oyunun daha yeni bir sürümü açılmış. Bu sekme artık kaydetmiyor, sayfayı yenile.'),
  );
}

/** 32 hex digits nobody can guess. */
const randomId = (): string => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
const randomSeed = (): number => crypto.getRandomValues(new Uint32Array(1))[0]!;

/** Applies a change that may turn out to be impossible; null leaves the profile alone. */
function commit<T extends { readonly profile: Profile }>(change: (current: Profile) => T | null): T | null {
  let result: T | null = null;
  store.update((current) => {
    result = change(current);
    return result?.profile ?? current;
  });
  return result;
}

/** Badges that nobody has been told about yet: the next home screen does, once and for all of them. */
let untold: readonly EarnedBadge[] = [];
/** Gives what the numbers of the profile already prove: after two records became one, and when the page opens. */
function settleUp(): void {
  if (store.outdated || settleBadges(store.load()).earned.length === 0) return;
  untold = [...untold, ...(commit(settleBadges)?.earned ?? [])];
}

/** Clears the previous screen, including a dialog that may still be open on top of it. */
function enter(): void {
  leave();
  leave = () => {};
  refresh = () => {};
  nightAddress = null;
  document.querySelector('dialog')?.remove();
  document.querySelector('body > .secret-badge')?.remove();
  window.scrollTo(0, 0);
  warnIfOutdated();
}

function clearLink(): void {
  if (location.hash) history.replaceState(null, '', location.pathname + location.search);
}

/** Decides the screen from the link in the address. `opening`: the page has just been opened, and without a link that is a visit to the town. */
function route(opening = false): void {
  const room = teamDoor && roomOf(location.hash);
  if (room) return teamDoor(room);
  if (!__TEAM_SERVER__ && roomOf(location.hash)) return town('Bu oyunda Ekip Gecesi henüz açık değil.');
  if (isTransfer(location.hash)) return void moveIn(location.hash);
  const decoded = decodeChallenge(location.hash);
  if (decoded.status === 'ok') {
    if (decoded.challenge.kind === 'handover') arrive(decoded.challenge);
    else welcome(decoded.challenge);
  }
  else if (decoded.status === 'version') town('Bu meydan okuma linki oyunun başka bir sürümünden. Yenisini iste.');
  else if (decoded.status === 'broken') town('Meydan okuma linki yolda zarar görmüş. Tekrar göndermesini iste.');
  else if (!opening) home('', false);
  else if (isDarkFor(store.load())) lightUp();
  else town();
}

/** Whether a night is being played on this device, in whatever tab. */
async function isNightOn(): Promise<boolean> {
  if (nightAddress !== null) return true;
  const answers = await Promise.all(NIGHT_KINDS.map((kind) => nightLock.isHeld(kind)));
  // Where the browser cannot tell, one that has been begun counts
  const begun = (): boolean => Object.values(store.load().places).some((p) => p.saved?.series.phase === 'night');
  return answers.includes(true) || (answers.includes(null) && begun());
}

/**
 * The player's own record arrives from another device. After a yes the two become one, in which
 * nothing is lost (merge.ts), but never while a night is going on: it will be booked into the
 * record it began with.
 */
async function moveIn(fragment: string): Promise<void> {
  if (await isNightOn()) {
    if (nightAddress === null) return town(FINISH_FIRST);
    // The night on this very screen goes on as if nothing had happened.
    history.replaceState(null, '', nightAddress);
    const strip = h('p', { class: 'halt', role: 'status' }, FINISH_FIRST);
    document.body.append(strip);
    setTimeout(() => strip.remove(), HALT_MS);
    return;
  }
  const transfer = await decodeTransfer(fragment);
  if (transfer.status === 'version') return town('Bu taşıma linki oyunun daha yeni bir sürümünden. Önce bu sayfayı yenile.');
  if (transfer.status !== 'ok') return town('Link yolda kesilmiş olabilir. Öbür cihazda yeniden kopyala; olmazsa başka bir uygulamayla gönder.');
  town();
  // This tab saves nothing any more, and says so already
  if (store.outdated) return;
  const { profile } = transfer;
  confirmDialog({
    title: 'Bu cihazdaki kayıtla birleştirilsin mi?',
    text: `Gelen: ${summaryOf(profile)}. Bu cihazda: ${summaryOf(store.load())}. İkisinden ilerisi kalır; hiçbir şey silinmez.`,
    yes: 'Birleştir',
    no: 'Vazgeç',
    onYes: () => void isNightOn().then((busy) => {
      if (busy) return town(FINISH_FIRST);
      store.update((current) => mergeProfiles(current, profile, today()));
      settleUp();
      town('Birleştirildi.');
    }),
  });
}

/** The very first visit: a dark town, and the switch. */
function lightUp(): void {
  enter();
  setDawn(0);
  leave = showOpening(root, {
    sound,
    audioState: () => audio?.state ?? null,
    onDone: (glideMs, isAtWindow) => {
      town('', { glideMs, goesIn: isAtWindow });
      // The button that had the focus is gone; the next Tab starts at the top of the menu.
      root.querySelector('main')?.focus({ preventScroll: true });
    },
  });
}

// --- Menus -------------------------------------------------------------------

/** Every button of the screen answers a press with a sound, also those of the windows on top, until the signal says that the screen is gone. */
function soundPresses(signal: AbortSignal): void {
  // Before the press is acted upon: that may already be the end of this screen
  window.addEventListener('click', (e) => {
    const button = e.target instanceof Element && e.target.closest('button');
    // The sound switch answers for itself, in the volume just chosen
    if (button && !button.matches('[data-own-sound], [aria-disabled="true"]')) sound.play('press');
  }, { capture: true, signal });
}

/** The same for a screen between two nights, which `stop` cleans up after. */
function withSound(stop: () => void): () => void {
  const listeners = new AbortController();
  soundPresses(listeners.signal);
  return () => {
    listeners.abort();
    stop();
  };
}

/**
 * Shows a menu, and draws it again when the profile or the day changed under it. Midnight
 * comes without a sign, so whatever depends on the day asks `isCurrent` first: it brings the
 * page up to date, and tells whether it was already.
 */
function showMenu(draw: (profile: Profile, day: number, isCurrent: () => boolean) => void): void {
  enter();
  setDawn(0);
  const listeners = new AbortController();
  ignoreOngoingPress(listeners.signal);
  soundPresses(listeners.signal);
  onMenu = true;
  leave = () => {
    listeners.abort();
    onMenu = false;
    clearTimeout(lookTimer);
  };

  let drawn = '';
  const isCurrent = (): boolean => {
    const before = drawn;
    refresh();
    return drawn === before;
  };
  refresh = () => {
    const profile = store.load();
    const day = today();
    // What is worn is kept up to date by the wardrobe itself, which would lose the focus otherwise.
    // A secret is not worth a new page either; the badge it may bring is. Nor is the light in the places, or the record that is on.
    const state = `${day} ${JSON.stringify(held)} ${serializeProfile({ ...profile, look: 'blue', wear: NOTHING_CHOSEN, partsSeen: 0, homeSecrets: [], placesLit: true, record: null })}`;
    if (state === drawn) return;
    drawn = state;
    draw(profile, day, isCurrent);
    warnIfOutdated();
  };
  root.replaceChildren();
  refresh();
  void lookAround();
}

/** The wardrobe, wherever it is opened. */
const closet: Closet = {
  owner: () => store.load(),
  withTeam: Boolean(__TEAM_SERVER__),
  onWear: (outfit) => {
    sound.play('press');
    store.update((current) => dressed(current, outfit));
  },
  onOpen: () => store.update(openedWardrobe),
  transferLink: async () => {
    const url = new URL(location.href);
    url.hash = await encodeTransfer(store.load());
    return url.href;
  },
};

function onSound(mode: SoundMode): void {
  store.update((current) => withSoundMode(current, 'home', mode));
  applySound(sound, store.load(), 'home');
  sound.play('press');
}

/** The game that was on last while the page has been open. */
let played: GameId | null = null;

/** The flat is on the screen. */
let isAtHome = false;
/** Whether the record that was left on another day has been handed over: from then on the sound knows what is on. */
let isRecordFound = false;

/** There is a record player in it: not on a narrow screen. */
let hasPlayer = true;

const records: FlatActions['records'] = {
  playing: sound.record,
  put: (id) => {
    store.update((current) => ({ ...current, record: id }));
    sound.setRecord(id);
  },
  isThere: (isThere) => {
    hasPlayer = isThere;
    if (isAtHome) sound.hearRecord(isThere);
  },
};

/**
 * Home: the player's own flat, with the games of one. Whoever comes back from a game finds it on
 * the screen, as they left it; whoever comes in otherwise finds the screen off, also the very first time.
 */
function home(notice = '', isScreenOn = true): void {
  if (!isRecordFound) sound.setRecord(store.load().record, 'leftOn');
  isRecordFound = true;
  showPlace((info, actions) => showFlat(root, { ...info, played, isScreenOn }, { ...actions, records, onTown: () => town('', { fromHome: true }) }), notice);
  isAtHome = true;
  sound.hearRecord(hasPlayer);
  const before = leave;
  leave = () => {
    before();
    isAtHome = false;
    // One notice after another leads from home to home: the record plays on through that
    queueMicrotask(() => {
      if (!isAtHome) sound.hearRecord(false);
    });
  };
}

/**
 * The town, where a plain visit begins: the plaza of the team and the building one lives in, side
 * by side, and everything that is only there. `fromHome`: out of the balcony door just now.
 */
function town(notice = '', { fromHome = false, glideMs = 0, goesIn = false } = {}): void {
  let first = { glideMs, goesIn };
  showPlace((info, actions) => {
    showStart(root, { ...info, fromHome, ...first }, { ...actions, onHome: (earned) => {
    untold = [...untold, ...earned];
    home('', false);
  } });
    first = { glideMs: 0, goesIn: false };
  }, notice, glideMs);
}

/**
 * Who is in the building right now: asked while the town or the flat is on the screen (ui/lookout.ts), and only by a browser that
 * has been in a building. The link is all it knows, and all it says.
 */
/** The flags of the buildings, as they were heard of last: they fly also while nobody is there to be seen. */
const flags = new FlagNews(__TEAM_SERVER__ && 'BroadcastChannel' in window ? new BroadcastChannel('nobetci.flag') : null, () => {
  lookUp(store.load(), today(), lookout?.now ?? null, flagNow());
  lookAcross(lookout?.now ?? null, flagNow());
});
const flagNow = (): FlagSign | null => {
  const flag = flags.of(store.load().buildings.at(-1)?.id ?? '');
  // Half mast is for somebody who waits there. With nobody known to be there it is only a flag
  if (!flag?.low || lookout?.now) return flag;
  const { low: _, ...flies } = flag;
  return flies;
};
const lookout = __TEAM_SERVER__ ? lookoutTo(__TEAM_SERVER__) : null;

function lookoutTo(address: string): Lookout | null {
  const server = serverAddress(address);
  if (!server) return null;
  const tell = (): void => {
    lookUp(store.load(), today(), it.now, flagNow());
    lookAcross(it.now, flagNow());
  };
  const it: Lookout = new Lookout({
    ask: async (building) => {
      const answer = await fetch(`${server.http}/rooms/${building}/who`, { cache: 'no-store', credentials: 'omit', signal: AbortSignal.timeout(GLANCE.patienceMs) });
      if (answer.status === 404) {
        flags.forget(building);
        return 'gone';
      }
      if (!answer.ok) throw new Error(String(answer.status));
      const said: unknown = await answer.json();
      const before = JSON.stringify(flagNow());
      flags.keep(building, readFlagOf(said));
      if (JSON.stringify(flagNow()) !== before) tell();
      return readGlance(said);
    },
    now: () => performance.now(),
    later: (act, ms) => window.setTimeout(act, ms),
    cancel: (timer) => clearTimeout(timer as number),
    isSeen: () => !document.hidden,
    // One of the two is on the screen, and the other does not listen
    onChange: () => tell(),
  });
  document.addEventListener('visibilitychange', () => it.looked());
  for (const sign of ['pointerdown', 'pointermove', 'keydown', 'wheel']) window.addEventListener(sign, () => it.stirred(), { passive: true });
  return it;
}

function showPlace(show: (info: StartInfo, actions: StartActions) => void, notice: string, glideMs = 0): void {
  // The challenge is over or unreadable: a reload should not bring it back.
  clearLink();
  const local = (): Storage => localStorage;
  /** Goes there, and explains the game in the words of that place from now on. */
  const to = (place: SettingId, go: () => void): void => {
    rememberPlace(local, place);
    played = place;
    go();
  };
  showMenu((profile, day, isCurrent) => {
    // Another tab may have changed it
    applySound(sound, profile, 'home');
    lookout?.follow(profile.buildings.at(-1)?.id ?? null);
    show({
      glance: lookout?.now ?? null, flag: flagNow(),
      profile, today: day, held, lastPlace: lastPlace(local, profile),
      notice: notice === PLAYING && !Object.values(held).some(Boolean) ? '' : notice,
    }, {
      isCurrent,
      onDaily: (shown) => to('office', () => playDaily(shown, null)),
      onContinue: (place) => to(place, () => void continueSeries(place)),
      onNewSeries: (place) => to(place, () => void startSeries(place, null)),
      onChallenge: welcome,
      onStory: () => to('lighthouse', story.resume),
      onLogbook: () => {
        played = 'lighthouse';
        story.logbook();
      },
      onHandover: passOn,
      onTeam: teamDoor,
      onForgetBuilding: (id) => {
        store.update((current) => forgetBuilding(current, id, today()));
        refresh();
      },
      closet, onSound,
      onPlacesLit: () => store.update((current) => ({ ...current, placesLit: true })),
      secrets: {
        found: () => store.load().homeSecrets,
        onFound: (id) => {
          if (store.load().homeSecrets.includes(id)) return [];
          const { earned } = commit((current) => findSecret(current, id))!;
          // The dock counts them
          if (earned.length > 0) refresh();
          return earned;
        },
        play: sound.play,
      },
    });
  });
  const before = leave;
  leave = () => {
    before();
    lookout?.follow(null);
  };
  // Not before the page has come up out of the opening; and beside it, for it may be drawn again at any moment
  if (untold.length > 0) window.setTimeout(() => {
    if (!onMenu) return;
    showBadgeNote(document.body, untold);
    untold = [];
  }, glideMs);
}

function welcome(rival: Challenge): void {
  store.update((current) => receiveChallenge(current, rival, today()));
  showMenu((profile, day, isCurrent) =>
    showWelcome(root, { rival, profile, today: day }, {
      onAccept: () => {
        // What the button said about today may be over, or too early for a clock turned back since.
        if (!isCurrent()) return;
        rememberPlace(() => localStorage, rival.kind === 'series' ? rival.setting : 'office');
        if (rival.kind === 'daily') playDaily(rival.day, rival);
        else void startSeries(rival.setting, rival);
      },
      onHome: () => town(),
      closet,
    }),
  );
}

// --- The lighthouse ------------------------------------------------------------

const ARRIVED = { added: 'Not defterine eklendi; en sonda duruyor.', known: 'Bu notu daha önce almıştın.' } as const;

/** Somebody hands the lighthouse over. */
function arrive(link: Handover): void {
  if (isOwnLink(store.load(), link)) return town('Bu senin linkin. Senden sonraki nöbetçiye gönder.');
  let arrival = 'known' as ReturnType<typeof arrivalOf>;
  store.update((current) => {
    const next = receiveHandover(current, link);
    arrival = arrivalOf(current, next);
    return next;
  });
  if (arrival !== 'waiting') return town(ARRIVED[arrival]);
  clearLink();
  showMenu((profile) => showArrival(root, profile, { onStory: story.resume, onHome: () => town() }));
}

function passOn(): void {
  if (!handoverOf(store.load(), '')) return home();
  openChallengeDialog({
    nickname: store.load().nickname,
    text: "Yelkovan Feneri'nde nöbeti devraldım, 15 gece ışık sönmedi. Sıra sende:",
    words: { label: 'Nöbeti devret', ask: 'Nöbeti kim devrediyor?', about: 'Açan kişi satırını okur ve senden sonraki nöbetçi olur.' },
    createLink: (name) => {
      const link = handoverOf(store.load(), name)!;
      store.update((current) => handOver(current, link).profile);
      const url = new URL(location.href);
      url.hash = encodeChallenge(link);
      return url.href;
    },
    onNickname: (nickname) => store.update((current) => ({ ...current, nickname })),
  });
}

const story = createStoryFlow({
  root, commit, home,
  load: () => store.load(),
  update: (change) => store.update(change),
  enter: (dawn) => {
    enter();
    setDawn(dawn);
  },
  onLeave: (stop) => {
    const presses = new AbortController();
    soundPresses(presses.signal);
    leave = () => {
      presses.abort();
      stop();
    };
  },
  mountNight: (world, options) => {
    const release = markNight('story');
    played = 'lighthouse';
    const onDecided = (w: World): void => {
      options.onDecided(w);
      release();
    };
    mountNight(world, 'lighthouse', { ...options, onDecided, scoreBefore: 0, rival: null, standing: null, onMeter: () => {} });
    releaseOnLeave(release);
  },
  playRadio: () => sound.play('radio', 1, { signal: false }),
});

// --- The team ------------------------------------------------------------------------

/**
 * Opens a building (null) or walks into one. The mode comes as a file of its own, fetched
 * only here; without the address of a room server neither exists.
 */
const teamDoor = __TEAM_SERVER__ ? (room: string | null): void => void openTeam(room) : null;

async function openTeam(room: string | null): Promise<void> {
  if (!__TEAM_SERVER__) return;
  const server = serverAddress(__TEAM_SERVER__);
  if (!server) return town('Ekip Gecesi’nin sunucu adresi yanlış yazılmış.');
  enter();
  setDawn(0);
  root.replaceChildren(h('p', { class: 'loading', role: 'status' }, 'Bina hazırlanıyor…'));
  let gone = false;
  leave = () => (gone = true);
  try {
    const { mountTeam } = await import('./ui/team');
    if (gone) return;
    store.update((current) => withPlayerId(current, randomId()));
    const profile = store.load();
    const { nickname, buildings, story: { ended } } = profile;
    // They sit in one call, and every laptop has a microphone
    applySound(sound, profile, 'team');
    let unmark = (): void => {};
    const onNight = (on: boolean): void => {
      if (on === (nightAddress !== null)) return;
      unmark();
      nightAddress = on ? location.href : null;
      unmark = on ? markNight('team') : () => {};
      sound.setAmbience(on, OFFICE.id);
    };
    leave = mountTeam(root, {
      onNight,
      lasting: () => localStorage,
      room, server, closet, profile: () => store.load(), sound, name: nickname ?? '', postcard: ended, today,
      soundMode: () => store.load().sound.team,
      onSoundMode: (mode) => {
        store.update((current) => withSoundMode(current, 'team', mode));
        applySound(sound, store.load(), 'team');
      },
      onName: (name) => store.update((current) => ({ ...current, nickname: name })),
      onRoom: (id) => {
        const url = new URL(location.href);
        url.hash = roomHash(id);
        // A reload comes back to the same door.
        history.replaceState(null, '', url);
        return url.href;
      },
      onFlag: (building, flag) => flags.tell(building, flag),
      known: buildings.some((b) => b.id === room),
      onBuilding: (building) => store.update((current) => rememberBuilding(current, building, today())),
      onForget: (id) => (store.load().buildings.some((b) => b.id === id) ? () => store.update((current) => forgetBuilding(current, id, today())) : null),
      onGame: (game) => commit((current) => finishTeamGame(current, game))?.earned ?? [],
      onLeave: () => {
        lookout?.left();
        town();
      },
      // The word game has its own page
      studio: (id) => `kelime-salonu.html#${id}`,
    });
    releaseOnLeave(() => onNight(false));
  } catch {
    if (!gone) town('Ekip Gecesi yüklenemedi. İnternetine bakıp bir daha dene.');
  }
}

const endActions = (onRestart: () => void): EndActions => ({
  onRestart,
  onHome: () => home(),
  onNickname: (nickname) => store.update((current) => ({ ...current, nickname })),
  onLink: (challenge) => store.update((current) => rememberLink(current, challenge)),
});

// --- Nights ------------------------------------------------------------------

function mountNight(world: World, place: SettingId, options: Pick<PlayOptions, 'label' | 'scoreBefore' | 'rival' | 'standing' | 'quitWarning' | 'onQuit' | 'onMeter' | 'onDecided' | 'onEnd'> & Partial<Pick<PlayOptions, 'notes' | 'boat' | 'newBluffs'>>): void {
  const profile = store.load();
  applySound(sound, profile, 'home');
  // At the start of what is new in a series or in the story, and to whoever has not been told, wherever they meet it.
  const newBluffs = options.newBluffs === true || (world.config.bluff.rate > 0 && !profile.bluffsTold);
  if (newBluffs) store.update((current) => ({ ...current, bluffsTold: true }));
  nightAddress = location.href;
  leave = mountPlay(root, world, {
    // Poyraz keeps going past, story or not.
    boat: 'passes',
    ...options,
    newBluffs,
    firstHere: isFirstNightIn(profile, place),
    keepsakes: keepsakesOf(profile),
    art: SCENE_ART[place],
    dress: dress(profile),
    sound, soundMode: profile.sound.home,
    onSoundMode: (mode) => {
      store.update((current) => withSoundMode(current, 'home', mode));
      applySound(sound, store.load(), 'home');
    },
  });
}

async function playDaily(day: number, rival: DailyChallenge | null): Promise<void> {
  // Two tabs with the same night would be a rehearsal: one of them stands still while the other shows every alarm.
  played = 'daily';
  const release = await claimNight('daily');
  if (!release) return;
  enter();
  setDawn(0);
  const { shift } = commit((current) => beginDaily(current, { day, today: today(), rival }))!;
  let run: NightRun;
  let result: DailyResult;
  mountNight(new World(OFFICE, planDaily(day)), 'office', {
    label: `Nöbet #${day}`,
    scoreBefore: 0,
    rival,
    standing: null,
    quitWarning: () => shift.official
      ? 'Bu geceyi yarıda bırakırsan bugünkü resmi hakkın yanar, puanın yazılmaz. Sonrası antrenman.'
      : 'Bu gece antrenman. Yarıda bırakırsan hiçbir şey yazılmaz.',
    // Today's attempt was used up at the start. What is left is to open the page again.
    onQuit: () => {
      release();
      route();
    },
    onMeter: () => {},
    onDecided: (world) => {
      run = summarizeNight(world);
      result = commit((current) => finishDaily(current, run, shift))!;
      release();
    },
    onEnd: () => {
      enter();
      leave = withSound(showDailyEnd(root, { run, shift, result }, endActions(() => void playDaily(day, rival))));
    },
  });
  releaseOnLeave(release);
}

/** Starts from night one. A series that is still going only ends after asking. */
async function startSeries(place: SettingId, rival: SeriesChallenge | null): Promise<void> {
  if (await isPlayedElsewhere(place)) return home(PLAYING);
  const begin = (): void => {
    // From here on the series is in the profile; a reload should find it there, not the link.
    clearLink();
    store.update((current) => openSeries(current, place, randomSeed(), rival));
    void playNight(place, store.load().places[place].saved!.series, null);
  };
  const { saved } = store.load().places[place];
  if (!saved) return begin();
  const { series } = saved;
  confirmDialog({
    title: settingById(place).words.run.replace,
    text: `${series.night}. gecedesin, ${nightsSurvived(series)} gece dayandın. Yenisini başlatırsan bu nöbet burada biter; sonucu rekorlarına yazılır, ama devam edemezsin.`,
    yes: 'Bitir, yenisini başlat',
    no: 'Vazgeç',
    onYes: () => void isPlayedElsewhere(place).then((elsewhere) => (elsewhere ? home(PLAYING) : begin())),
  });
}

/** Asked again right before acting on it: the screen may be a while old. */
async function isPlayedElsewhere(place: SettingId): Promise<boolean> {
  return resumeOf(store.load().places[place].saved, await nightLock.isHeld(place)).kind === 'playing';
}

async function continueSeries(place: SettingId): Promise<void> {
  const resume = resumeOf(store.load().places[place].saved, await nightLock.isHeld(place));
  if (resume.kind === 'playing') return home(PLAYING);
  if (resume.kind === 'abandoned') {
    const settled = commit((current) => settleAbandoned(current, place));
    if (settled) return afterNight(place, null, settled, true);
  }
  const { saved } = store.load().places[place];
  if (!saved) home();
  // The first night has nothing to choose before it.
  else if (saved.series.night === 1) void playNight(place, saved.series, null);
  else morning(place, saved.series, saved.rival, [], true);
}

/** A second press while the lock is still being fetched must not count as another tab. */
let starting = false;

/** Null: nothing to start. Another tab is playing it, and this one has been sent home. */
async function claimNight(kind: NightKind): Promise<(() => void) | null> {
  if (starting) return null;
  starting = true;
  const release = await nightLock.claim(kind);
  starting = false;
  if (!release) {
    home(PLAYING);
    return null;
  }
  let given = false;
  return () => {
    // Asked for again on the way out, when another tab may already have it
    if (given) return;
    given = true;
    release();
    // Nobody plays it from here on, and the next menu must not say so while it asks.
    held = { ...held, [kind]: false };
  };
}

/** Lets the other tabs know of a night that needs no lock of its own. Returns what takes the mark away. */
function markNight(kind: NightKind): () => void {
  const claimed = nightLock.claim(kind);
  return () => void claimed.then((release) => release?.());
}

/** However the night that has just been mounted is left, the next one can be played. */
function releaseOnLeave(release: () => void): void {
  const stop = leave;
  leave = () => {
    stop();
    release();
  };
}

async function playNight(place: SettingId, from: Series, perk: Perk | null): Promise<void> {
  played = place;
  const release = await claimNight(place);
  if (!release) return;
  const entered = commit((current) => enterNight(current, place, from, perk));
  if (!entered) {
    release();
    return home(MOVED_ON);
  }
  enter();
  setDawn(0);
  const setting = settingById(place);
  const { series } = entered;
  const { rival } = entered.profile.places[place].saved!;
  let run: NightRun;
  let result: SeriesResult | null;
  mountNight(new World(setting, planSeriesNight(setting, series)), place, {
    label: `${series.night}. gece`,
    scoreBefore: series.score,
    rival,
    standing: rival && standingIn(series, rival),
    newBluffs: isFirstWithBluffs(series.night),
    quitWarning: (meter) => {
      const name = setting.words.meter.toLocaleLowerCase('tr');
      const { abandoned, floor } = CONFIG.meter;
      return isFatalToLeave(meter)
        ? `Bu geceyi yarıda bırakırsan ${name} ${formatMeter(floor)}'un altına iner: nöbet burada biter.`
        : `Bu geceyi yarıda bırakırsan ${name} ${formatCost(abandoned).slice(1)} düşer ve gece sayılmaz. Nöbet ${series.night + 1}. geceyle sürer.`;
    },
    onQuit: () => {
      release();
      const settled = commit((current) => quitNight(current, place, series));
      if (settled) afterNight(place, null, settled);
      else home(MOVED_ON);
    },
    onMeter: (meter) => store.update((current) => saveMeter(current, place, series, meter)),
    onDecided: (world) => {
      run = summarizeNight(world);
      result = commit((current) => bookNight(current, place, series, run));
      release();
    },
    onEnd: () => (result ? afterNight(place, run, result) : home(MOVED_ON)),
  });
  releaseOnLeave(release);
}

/** The next morning, or the end of the series. */
/** `isBack`: from the home, not straight out of the night. */
function afterNight(place: SettingId, run: NightRun | null, result: SeriesResult, isBack = false): void {
  const { series, rival, earned, end } = result;
  if (!end) return morning(place, series, rival, earned, isBack);
  enter();
  leave = withSound(showSeriesEnd(root, { place, run, result, end }, endActions(() => void startSeries(place, rival))));
}

function morning(place: SettingId, series: Series, rival: SeriesChallenge | null, earned: readonly EarnedBadge[], isBack = false): void {
  enter();
  setDawn(1);
  const setting = settingById(place);
  const outfit = store.load();
  leave = withSound(showMorning(
    root,
    {
      setting, series, rival, earned, isBack,
      art: SCENE_ART[place],
      look: outfit.look, wear: outfit.wear,
      offer: currentOffer(setting, series, CONFIG),
      surprises: surprisesOf(setting, conditionsOf(setting, series)),
    },
    { onPick: () => sound.play('press'), onStart: (perk) => void playNight(place, series, perk), onLater: () => home() },
  ));
  refresh = () => {
    const now = store.load().places[place].saved?.series;
    if (now?.seed === series.seed && now.night === series.night && now.phase === 'morning') return;
    // The home screen itself shows a night that is being played.
    home(now?.phase === 'night' ? '' : MOVED_ON);
  };
}

if (import.meta.env.DEV) {
  // For trying things out: nobetci.night(7) opens the evening of story night 7, nobetci.night(16) the ending.
  Object.assign(window, {
    nobetci: {
      night: (n: number) => {
        store.update((current) => jumpToNight(current, n));
        story.resume();
      },
    },
  });
}

window.addEventListener('hashchange', () => route());
// Another tab played, or the day turned while this one was in the background.
window.addEventListener('storage', (e) => {
  if (!touchesProfile(e)) return;
  refresh();
  void lookAround();
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  refresh();
  void lookAround();
});
settleUp();
route(true);
