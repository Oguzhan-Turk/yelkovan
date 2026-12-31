import './team.css';
import './night.css';
import './lobby.css';
import './flag-roof.css';
import { dateOf } from '../../meta/daily';
import type { EarnedBadge } from '../../meta/badges';
import type { Profile } from '../../meta/profile';
import type { TeamGame } from '../../meta/team-record';
import { TEAM } from '../../team/config';
import type { FlagSign } from '../../team/flag';
import type { Appearance } from '../../team/protocol';
import type { Transport } from '../../team/transport';
import { FAREWELLS, type Farewell } from '../../team/words';
import { h } from '../dom';
import { isAtHome } from './dawn-show';
import { confirmDialog } from '../confirm';
import { TEAM_PAGE } from '../large';
import type { Sound } from '../sound';
import type { SoundMode } from '../volume';
import { dropLayers } from '../team-art';
import type { Closet } from '../wardrobe';
import { BUILDING } from '../../content/building';
import { FLAG_WORDS } from '../../content/flag';
import { TEAM_BOTS } from '../../content/team-bots';
import { Dial } from './dial';
import { Diary } from './diary';
import { appearanceOf } from './dress';
import { createEndView } from './end-view';
import { openGuestList } from './guest-list';
import { createHouseWindows } from './house-windows';
import { createSeen } from './wall';
import { createJoinView, type JoinChoice } from './join-view';
import { createLobbyPanel } from './lobby-panel';
import { TeamModel, type News } from './model';
import { createMorningView } from './morning-view';
import { Learned } from './learned';
import { LineUse } from './support-line';
import { createPlayView } from './play-view';
import { createRoofView } from './roof-view';
import { clickSounds } from './press';
import { Session, type Hello, type Link } from './session';
import { createRoom, openSocket } from './socket';

export interface TeamOptions {
  /** null: open a new room. */
  readonly room: string | null;
  readonly server: { readonly http: string; readonly ws: string };
  readonly name: string;
  readonly closet: Closet;
  /** The profile as it is right now. */
  readonly profile: () => Profile;
  /** Has been in this building before, and has a name: no questions at the door. */
  readonly known?: boolean;
  /** We are in a building, or, with a `day`, a round has ended there. */
  readonly onBuilding: (building: { readonly id: string; readonly name: string; readonly day?: number }) => void;
  /** Takes a building that is gone off the player's list; null when it is not on it. */
  readonly onForget: (room: string) => (() => void) | null;
  readonly postcard: boolean;
  readonly sound: Sound;
  readonly soundMode: () => SoundMode;
  readonly onSoundMode: (mode: SoundMode) => void;
  readonly onName: (name: string) => void;
  /** The room is known now; answers with the link to it. */
  readonly onRoom: (room: string) => string;
  /** Whose flag flies on the clock tower, as the building says it. */
  readonly onFlag?: (building: string, flag: FlagSign) => void;
  /** A game is over. Answers with the badges it brought. */
  readonly onGame: (game: TeamGame) => readonly EarnedBadge[];
  readonly onLeave: () => void;
  /** Where the studio of this building is; without it the lift has no key for it. */
  readonly studio?: (room: string) => string;
  /** A night begins, or is over. */
  readonly onNight?: (on: boolean) => void;
  readonly today: () => number;
  /** Replaced in tests. */
  readonly connect?: (room: string) => Transport;
  readonly storage?: Pick<Storage, 'getItem' | 'setItem'>;
  /** What outlives the page as well. */
  readonly lasting?: () => Pick<Storage, 'getItem' | 'setItem'>;
}

/** Longest step per frame: a page that draws three a second keeps up, one that was stuck does not go on walking by itself. */
const MAX_FRAME_S = 0.5;
/** A running game speaks every second; after this much silence the line is given up. */
const PULSE_MS = 7_000;
/** So long without a frame, and nobody has listened either. */
const BLINK_MS = 1_000;
/** From here on it is more than a hiccup. */
const LONG_TRIES = 4;
/** Somebody who has never got in is told after this long what usually stands in the way. */
const HINT_MS = 15_000;
const TOAST_MS = 7_000;
const LATE = 'Oyun başlamış. Bu turu baykuş olarak izle, sıradakinde oynarsın.';
const NO_SEAT = 'Oyuncu yerleri dolu. Şimdilik baykuş olarak izliyorsun.';

interface View {
  readonly el: HTMLElement;
  /** `dt` since the last frame, and the time of day of the page, both in seconds. */
  readonly frame: (dt: number, time: number) => void;
  readonly stop: () => void;
}

/** What survives a reload of the tab, but not its end. Blocked storage only costs the way back. */
function memory(room: string, storage: TeamOptions['storage']) {
  const at = (what: string): string => `nobetci.oda.${what}.${room.slice(0, 16)}`;
  const use = <T>(action: (s: Pick<Storage, 'getItem' | 'setItem'>) => T): T | null => {
    try {
      return action(storage ?? sessionStorage);
    } catch {
      return null;
    }
  };
  return {
    load: (what: string): string | null => use((s) => s.getItem(at(what))),
    save: (what: string, value: string): void => void use((s) => s.setItem(at(what), value)),
  };
}

/** Whose profile this is: for the building only, never for anybody in it. */
const identity = ({ playerId, formerIds }: Profile): Pick<Hello, 'who' | 'former'> => (playerId ? { who: playerId, ...(formerIds.length > 0 ? { former: formerIds } : {}) } : {});

/** The team mode, from the door to the roof. Returns what ends it, leaving nothing behind. */
export function mountTeam(root: HTMLElement, options: TeamOptions): () => void {
  const aborter = new AbortController();
  const { signal } = aborter;
  clickSounds(options.sound, signal);
  document.documentElement.dataset.mode = TEAM_PAGE;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let session: Session | null = null;
  let view: View | null = null;
  let frameId = 0;
  let last = 0;
  let stopped = false;

  function show(next: View): void {
    view?.stop();
    view = next;
    root.replaceChildren(next.el, cover, toasts);
    window.scrollTo(0, 0);
  }

  const toasts = h('div', { class: 'toasts' });
  /** When each of them has been there for long enough. */
  const toastEnds = new Map<HTMLElement, number>();
  /** A page in the background runs its timers late, if at all: what is over is gone the moment somebody looks again. */
  function dropToasts(): void {
    for (const [el, ends] of toastEnds) {
      if (performance.now() < ends) continue;
      el.remove();
      toastEnds.delete(el);
    }
  }

  // --- The line, over whatever is on screen ------------------------------------------

  const coverTitle = h('h2', { class: 'plate__title', tabindex: '-1' });
  const coverText = h('p');
  const coverButtons = h('div', { class: 'cover__cta' });
  const cover = h('section', { class: 'cover', role: 'alert', hidden: true }, h('div', { class: 'plate cover__card' }, h('span', { class: 'cover__cup', 'aria-hidden': 'true' }, '☕'), coverTitle, coverText, coverButtons));

  function button(label: string, action: () => void, className = 'gbtn'): HTMLButtonElement {
    const b = h('button', { type: 'button', class: className }, label);
    b.addEventListener('click', action);
    return b;
  }

  /** What the buttons are there for right now: they are only replaced when that changes, or they would lose the focus. */
  let offer = '';
  function offerWays(what: string, ...ways: (() => HTMLButtonElement)[]): void {
    if (what === offer) return;
    offer = what;
    coverButtons.replaceChildren(...ways.map((make) => make()));
  }
  const tryNow = (): HTMLButtonElement => button('Şimdi dene', () => session?.hurry(), 'gbtn gbtn--primary');
  const goHome = (isMain = false): HTMLButtonElement => button(FLAG_WORDS.toTown, options.onLeave, `gbtn gbtn--${isMain ? 'primary' : 'quiet'}`);

  /** When we first knocked, for whoever has never been let in. */
  let knockedAt = -Infinity;
  let hintTimer: ReturnType<typeof setTimeout> | null = null;

  function showLink(link: Link): void {
    const lost = link.state === 'lost';
    cover.hidden = !lost && link.state !== 'gone' && !(link.state === 'connecting' && model.id === 0);
    cover.dataset.state = link.state;
    if (link.state === 'connecting') {
      coverTitle.textContent = 'Kapı açılıyor…';
      coverText.textContent = '';
      offerWays('');
    } else if (lost && model.id === 0) {
      const waited = performance.now() - knockedAt;
      coverTitle.textContent = 'Binaya henüz ulaşamadık, deniyoruz.';
      coverText.textContent = waited < HINT_MS ? '' : 'VPN açıksa kapatmayı ya da başka bir ağı dene.';
      offerWays('try', tryNow, goHome);
      if (waited < HINT_MS) hintTimer ??= setTimeout(() => { if (session) showLink(session.link); }, HINT_MS - waited);
    } else if (lost) {
      coverTitle.textContent = 'Bağlantı koptu';
      coverText.textContent = link.tries < LONG_TRIES
        ? 'Karakterin kahve molasında, yerin duruyor. Hemen dönüyoruz.'
        : 'Hâlâ ulaşamıyoruz. İnternetine ya da VPN’ine bir bak; bağlantı gelince kendiliğinden döneceksin.';
      if (link.tries >= LONG_TRIES) offerWays('try', tryNow, goHome);
      else offerWays('');
    } else if (link.state === 'gone') sayGoodbye(link.why);
  }

  function sayGoodbye(why: Farewell): void {
    const forget = why === 'gone' ? options.onForget(at) : null;
    const [title, first]: readonly [string, HTMLButtonElement | null] =
      why === 'version' ? ['Oyun yenilendi', button('Sayfayı yenile', () => location.reload(), 'gbtn gbtn--primary')]
        : why === 'replaced' ? ['Burası kapandı', button('Buradan devam et', () => session?.again(), 'gbtn gbtn--primary')]
          : why === 'full' ? ['Bina dolu', button('Baykuş olarak dene', () => session?.again({ watch: true }), 'gbtn gbtn--primary')]
            : why === 'kicked' ? ['Bu odadan çıkarıldın', null]
              : why === 'gone' ? ['', forget && button(BUILDING.list.forget, () => { forget(); options.onLeave(); }, 'gbtn gbtn--quiet')]
              : why === 'ended' ? ['Oda kapandı', button('Yeni oda aç, aynı link', () => session?.again(), 'gbtn gbtn--primary')]
                : ['Bağlantı kesildi', button('Sayfayı yenile', () => location.reload(), 'gbtn gbtn--primary')];
    // Where there is no more to say than one sentence, that is the title
    coverTitle.textContent = title || FAREWELLS[why];
    coverText.textContent = title ? FAREWELLS[why] : '';
    offer = why;
    coverButtons.replaceChildren(...(first ? [first] : []), goHome(first === null || why === 'gone'));
    coverTitle.focus({ preventScroll: true });
  }

  // --- At the door ---------------------------------------------------------------------

  const model = new TeamModel();

  function knock(room: string | null, notice = ''): void {
    const join = createJoinView({
      opening: room === null, name: options.name, closet: options.closet, onBack: options.onLeave,
      onJoin: (choice) => void open(choice),
    });
    async function open(choice: JoinChoice): Promise<void> {
      options.onName(choice.name);
      if (room !== null) return enter(room, choice);
      join.busy(true);
      join.say('');
      try {
        const made = await createRoom(options.server.http, options.profile().playerId, signal);
        if (!stopped) enter(made, choice);
      } catch {
        if (stopped) return;
        join.busy(false);
        join.say('Binaya ulaşılamadı. İnternetine ya da VPN’ine bakıp bir daha dene.');
      }
    }
    show({ el: join.el, frame: () => {}, stop: () => {} });
    join.say(notice);
    join.focus();
  }

  // --- Inside ---------------------------------------------------------------------------

  /** The building whose door we have knocked at. */
  let at = '';

  function enter(room: string, choice: JoinChoice): void {
    at = room;
    const link = options.onRoom(room);
    const saved = memory(room, options.storage);
    const diary = new Diary({ load: () => saved.load('gece'), save: (text) => saved.save('gece', text) });
    const appearance = (): Appearance => appearanceOf(options.profile());
    const current = new Session({
      connect: () => (options.connect ?? ((id: string) => openSocket(`${options.server.ws}/rooms/${id}`)))(room),
      hello: { ...choice, ...appearance(), ...(saved.load('uslu') === '1' ? { shy: true } : {}), ...identity(options.profile()) },
      clock: () => performance.now(), random: Math.random, hidden: () => document.hidden,
      loadKey: () => saved.load('anahtar'), saveKey: (key) => saved.save('anahtar', key),
      onLink: showLink,
      onMessage: (message) => {
        if (message.t === 'welcome') newcomer = !message.back;
        const { building } = model;
        for (const news of model.hear(message)) tell(news);
        // The wall hangs in the room, so its numbers are asked for whenever the building has something new
        if ((message.t === 'welcome' && message.house) || (message.t === 'house' && !houseWindows.asksForSeason)) current.send({ t: 'season' });
        if (model.building !== null && (message.t === 'welcome' || model.building !== building)) options.onBuilding({ id: room, name: model.building });
      },
    });
    session = current;
    const now = (): number => current.now;
    const showGuests = (): void => openGuestList(model, (m) => current.send(m));

    const seen = createSeen(options.lasting ?? (() => options.storage ?? localStorage), room);
    const lasting = options.lasting ?? (() => options.storage ?? localStorage);
    const liftUse = new LineUse(lasting, 'nobetci.asansor');
    const dial = new Dial(model, (m) => current.send(m), () => performance.now());
    const houseWindows = createHouseWindows({ model, send: (m) => current.send(m), today: options.today, seen });
    const lobbyPanel = createLobbyPanel({
      windows: houseWindows,
      send: (m) => current.send(m), link, closet: options.closet, appearance, onGuests: showGuests, onLeave: askToLeave,
      shy: saved.load('uslu') === '1', hasStudio: options.studio !== undefined, knowsLift: () => liftUse.isKnown, dial,
      onShy: (on) => {
        saved.save('uslu', on ? '1' : '0');
        current.send({ t: 'shy', on });
      },
    });
    const { studio } = options;
    const play = createPlayView({
      model, now, send: (m) => current.send(m), sound: options.sound, soundMode: options.soundMode, onSoundMode: options.onSoundMode, onLeave: askToLeave, onGuests: showGuests, windows: houseWindows,
      lobbyPanel, scene: { calm, postcard: options.postcard, seen, hasStudio: studio !== undefined }, learned: new Learned(lasting), lineUse: new LineUse(lasting), liftUse, dial,
      ...(studio ? { onStudio: () => location.assign(studio(room)) } : {}),
    });
    // It outlives the mornings; only leaving the room ends it.
    signal.addEventListener('abort', () => {
      play.stop();
      lobbyPanel.stop();
    });
    const playView: View = { el: play.el, frame: play.frame, stop: () => {} };
    let ended: ReturnType<typeof createEndView> | null = null;
    let result = '';
    let roof: ReturnType<typeof createRoofView> | null = null;
    /** The flag as it was when everybody went up: the picture takes that one down. */
    let flag: FlagSign | null = null;
    /** Has just come in for the first time. */
    let newcomer = false;
    let whyCat: HTMLElement | null = null;

    /** Somebody who wanted to play finds themselves as a cat: say why. */
    function explainCat(text: string): void {
      whyCat?.remove();
      whyCat = notice(text);
    }

    function tell(news: News): void {
      diary.note(news, model);
      if (news.n === 'house') {
        if (model.house?.flag) options.onFlag?.(room, model.house.flag);
        return houseWindows.refresh(news.what);
      }
      if (news.n === 'came') {
        notice(BUILDING.wall.came.replace('{ad}', news.name));
        return;
      }
      if (news.n === 'crew') {
        const { came, left } = TEAM_BOTS.lobby;
        // Whoever has called them sees them step out of the lift: a note would only be in the way
        if (news.came > 0 && !play.isCalling) notice(came.replace('{n}', String(news.came)));
        // A whole shift at once is not worth a line each
        for (const name of news.left.slice(0, 2)) notice(left.replace('{ad}', name));
        return;
      }
      if (news.n === 'note' && news.note === 'game-full' && model.isCat) return explainCat(NO_SEAT);
      if (news.n === 'reset') return void notice('Oda yeniden kuruldu. Herkes baştan lobide buluşuyor.');
      if (news.n !== 'stage') return play.hear(news);
      const { stage } = model;
      options.onNight?.(stage?.t === 'night');
      if (stage?.t === 'roof') {
        if (roof && view === roof) return roof.hear(stage);
        ended?.closeGazette();
        flag = model.house?.flag ?? null;
        roof = createRoofView({ model, first: stage, before: stage.stage === 'done' ? null : flag, now, send: (m) => current.send(m), sound: options.sound, calm, throughLift: news.before === 'lobby', onLeave: options.onLeave });
        show(roof);
        return roof.focus();
      }
      if (newcomer && stage?.t !== 'lobby' && stage?.t !== 'end' && model.isCat && !current.watching) explainCat(LATE);
      newcomer = false;
      // The elevators take the paper out of everybody's hands.
      if (stage?.t !== 'lobby' && stage?.t !== 'end') ended?.closeGazette();
      if (stage?.t === 'morning') {
        // Once per room, however many rounds it plays; the same morning may arrive again after a lost connection
        const thisMorning = `${stage.night}.${stage.voteEnds}`;
        const told = saved.load('laf');
        const newBluffs = !stage.last && (TEAM.bluff[stage.night] ?? TEAM.bluff.at(-1)!) > 0 && (told === null || told === thisMorning);
        if (newBluffs) saved.save('laf', thisMorning);
        if (news.before === 'night') options.sound.play('win');
        if (isAtHome(model, stage)) {
          // On foot, in one's own room: there is no other page to turn to
          if (view !== playView) show(playView);
          play.dawn({ morning: stage, newBluffs });
          play.hear(news);
          play.fit();
          return;
        }
        const morning = createMorningView({ model, morning: stage, newBluffs, now, calm });
        show(morning);
        morning.focus();
      } else if (stage?.t === 'end') {
        // The result comes again after a reconnection; the roof is already there then.
        const next = JSON.stringify(stage);
        if (ended && news.before === 'end' && view === ended) {
          if (next === result) return;
          diary.forget();
        }
        result = next;
        const game = diary.close(model, room, options.today());
        options.onBuilding({ id: room, name: stage.building, day: stage.day ?? options.today() });
        const earned = game ? options.onGame(game) : [];
        // One more evening on the card
        if (game) current.send({ t: 'look', ...appearance() });
        ended?.closeGazette();
        ended = createEndView({
          model, end: stage, date: dateOf(stage.day ?? options.today()), calm,
          earned, now,
          onDown: () => current.send({ t: 'again' }), onVote: () => current.send({ t: 'roof' }), onLeave: options.onLeave,
        });
        options.sound.play(stage.full ? 'win' : 'chainSolved', 1, { signal: true });
        show(ended);
        ended.focus();
      } else {
        if (view !== playView) show(playView);
        play.hear(news);
        play.fit();
      }
    }

    knockedAt = performance.now();
    show(playView);
    current.start();
    window.addEventListener('online', () => current.hurry(), { signal });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) current.hurry(); }, { signal });
  }

  function notice(text: string): HTMLElement {
    const el = h('p', { class: 'slip toast', role: 'status' }, text);
    toasts.append(el);
    toastEnds.set(el, performance.now() + TOAST_MS);
    setTimeout(dropToasts, TOAST_MS);
    return el;
  }

  function askToLeave(): void {
    const playing = model.stage?.t === 'night' && !model.isCat;
    if (!playing) return options.onLeave();
    confirmDialog({
      title: 'Geceden çıkılsın mı?', text: 'Ekibin bir kişi eksik devam eder. Aynı linkle, bu sekmeden geri dönebilirsin.',
      yes: 'Çık', no: 'Kal', main: 'no', onYes: options.onLeave,
    });
  }

  // --- Frames ------------------------------------------------------------------------------

  function frame(at: number): void {
    frameId = requestAnimationFrame(frame);
    // The computer has slept: silence proves nothing yet
    if (at - last > BLINK_MS) session?.hurry();
    const dt = Math.min(MAX_FRAME_S, Math.max(0, (at - last) / 1000));
    last = at;
    view?.frame(dt, at / 1000);
    const stage = model.stage?.t;
    if (stage === 'draw' || stage === 'night' || stage === 'morning') session?.checkPulse(PULSE_MS);
  }
  function run(): void {
    cancelAnimationFrame(frameId);
    frameId = 0;
    if (document.hidden) return;
    dropToasts();
    last = performance.now();
    frameId = requestAnimationFrame(frame);
  }
  document.addEventListener('visibilitychange', run, { signal });

  root.replaceChildren();
  if (options.room !== null && memory(options.room, options.storage).load('anahtar') !== null) {
    // The same tab, reloaded: straight back in.
    enter(options.room, { name: options.name, watch: false });
  } else if (options.room !== null && options.known && options.name) enter(options.room, { name: options.name, watch: false });
  else knock(options.room);
  run();

  return () => {
    stopped = true;
    // Closing it properly also stops what keeps it up to date.
    document.querySelector('dialog')?.close();
    aborter.abort();
    if (hintTimer !== null) clearTimeout(hintTimer);
    session?.close();
    view?.stop();
    cancelAnimationFrame(frameId);
    dropLayers();
    delete document.documentElement.dataset.mode;
  };
}
