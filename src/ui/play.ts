import { ACTIONS, CONFIG, type Action, type GameEvent, type Incident, type Point, type World, type WorldEvent } from '../engine';
import { rivalScoreAt, type Challenge, type DailyChallenge, type SeriesChallenge, type Standing } from '../meta/challenge';
import type { Boat } from '../meta/story';
import { surprisesOf } from '../settings';
import { STAMPS, restart } from './device';
import { h, setText } from './dom';
import { answerName, formatClock, formatCost, formatGain, formatMeter, formatScore, rivalName } from './format';
import { createPanel } from './panel';
import { BLUFF_BANNER, breakPicture, conditionIcon, perkIcons } from './parts';
import { createBreaks } from './pause';
import { actionSound, hasAmbience, placeSound } from './place-sounds';
import type { Keepsakes, SceneArt } from './scene/art';
import { Scene, type Banner } from './scene/scene';
import type { Dress } from './scene/wardrobe';
import { setDawn } from './sky';
import type { Sound } from './sound';
import { createSoundButton, type SoundMode } from './volume';

/** Longest step fed to the world per frame, so a stalled tab does not skip ahead. */
const MAX_FRAME_S = 0.25;
/** After the panel jumps from one incident to another, swallow an action meant for the first. */
const MISFIRE_GUARD_MS = 300;
const END_DELAY_MS = 1200;
/** How long other news may take the place of the words that say how to walk. */
const BACK_TO_WALKING_MS = 2500;
/** Nights on which every key says when to use it, on however small a screen. */
const NIGHTS_WITH_HINTS = 2;
const LOW_ENERGY = 0.35;

/** Physical keys, so WASD sits in the same place on every keyboard layout. */
const DIRECTION_KEYS: Readonly<Record<string, Point>> = {
  KeyW: { x: 0, y: -1 }, ArrowUp: { x: 0, y: -1 },
  KeyS: { x: 0, y: 1 }, ArrowDown: { x: 0, y: 1 },
  KeyA: { x: -1, y: 0 }, ArrowLeft: { x: -1, y: 0 },
  KeyD: { x: 1, y: 0 }, ArrowRight: { x: 1, y: 0 },
};

/** What has to be known to get to the first alarm, for a finger and for a hand on a mouse. The keys are DIRECTION_KEYS. */
export const WALKING = { touch: 'Çalan istasyona dokun.', mouse: 'Çalan istasyona tıkla. Klavyeyle de yürürsün: WASD ya da ok tuşları.' } as const;

/** Handwriting on the devices, pinned when there is a reason to. */
export interface NightNotes {
  /** The first time an alarm asks for this action. */
  readonly byAction?: Partial<Readonly<Record<Action, string>>>;
  readonly call?: string;
  /** By station: the first time its words are not worth listening to. */
  readonly byStation?: Partial<Readonly<Record<string, string>>>;
}

export interface PlayOptions {
  readonly art: SceneArt;
  /** What the player has on. */
  readonly dress: Dress;
  readonly keepsakes: Keepsakes;
  readonly boat: Boat;
  /** What is written on the devices, for a first night: shown the first time each kind of alarm comes up. */
  readonly notes?: NightNotes;
  /** Stations bluff tonight, and the player has not been told yet. */
  readonly newBluffs?: boolean;
  /** The player's first night in this place: nobody has said yet how to get to an alarm. */
  readonly firstHere?: boolean;
  /** Which night it is, shown next to the clock. */
  readonly label: string;
  /** Points from the nights before; the display counts on from there. */
  readonly scoreBefore: number;
  readonly rival: Challenge | null;
  /** Against a series rival: how things stood when the night began. */
  readonly standing: Standing | null;
  readonly sound: Sound;
  readonly soundMode: SoundMode;
  readonly onSoundMode: (mode: SoundMode) => void;
  /** What quitting costs with the meter where it is, in plain words. */
  readonly quitWarning: (meter: number) => string;
  /** The player walks out. Has to come to the same as closing the page right now. */
  readonly onQuit: () => void;
  /** Wall clock in milliseconds; only the time of a page that was left is taken from it. */
  readonly now?: () => number;
  /** The meter has gone down. Called at once, so closing the page is charged from there. */
  readonly onMeter: (meter: number) => void;
  /** The night is decided. Called at once, so closing the page now changes nothing any more. */
  readonly onDecided: (world: World) => void;
  /** The last result has been on screen long enough. */
  readonly onEnd: () => void;
}

const FIRST_ALARM = 'İlk alarm geldi. İstasyona koş!';

/** Runs one night. Returns a function that stops it early, without a result. */
export function mountPlay(
  root: HTMLElement,
  world: World,
  { art, dress, keepsakes, boat, notes, newBluffs = false, firstHere = false, label, scoreBefore, rival, standing, sound, soundMode, onSoundMode, quitWarning, onQuit, now = Date.now, onMeter, onDecided, onEnd }: PlayOptions,
): () => void {
  const { game, setting, plan } = world;
  const { words } = setting;
  const surprises = surprisesOf(setting, plan.conditions);
  const listeners = new AbortController();
  const { signal } = listeners;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const held = new Set<string>();
  /** Pointer that is dragging a walk target across the floor. */
  let walkPointer: number | null = null;
  let selected: Incident | null = null;
  let switchedAt = -Infinity;
  let frameId = 0;
  let lastFrame = 0;
  let endTimer = 0;
  /** Since when the page has been out of sight with the night going on; null: it is not. */
  let hiddenSince: number | null = null;
  /** Wall clock of the last frame. */
  let lastSeen = now();

  // --- Layout --------------------------------------------------------------

  const clock = h('span', { class: 'hud__clock num' });
  const meter = h('span', { class: 'hud__uptime num' });
  /** Rises beside the meter when a right answer gives a little of it back. */
  const gain = h('span', { class: 'hud__gain num', 'aria-hidden': 'true' });
  const budgetFill = h('div', { class: 'meter__fill' });
  const budget = h('div', { class: 'meter', 'aria-hidden': 'true' }, budgetFill);
  const energyValue = h('span', { class: 'hud__energy num' });
  const energyFill = h('div', { class: 'meter__fill' });
  const energy = h('div', { class: 'meter meter--energy', 'aria-hidden': 'true' }, energyFill);
  const score = h('span', { class: 'hud__score num' });
  const combo = h('span', { class: 'hud__combo num' });

  const speaker = createSoundButton('mute', soundMode, (mode) => {
    soundMode = mode;
    onSoundMode(mode);
    breaks.refreshSound();
    sound.play('press');
  });

  const rivalWho = h('span', { class: 'hud__rival-name' });
  // Each part in two lengths; the stylesheet picks the one that fits the screen.
  const rivalScore = h('span', { class: 'wide-only' });
  const rivalScoreShort = h('span', { class: 'narrow-only' });
  const rivalGap = h('span', { class: 'hud__rival-gap wide-only' });
  const rivalGapShort = h('span', { class: 'hud__rival-gap narrow-only' });
  const rivalLine = h('p', { class: 'hud__rival', hidden: rival === null }, rivalWho, rivalScore, rivalScoreShort, rivalGap, rivalGapShort);

  const extras = [
    ...surprises.map((s) => h('li', { class: 'surprise-chip', title: s.announcement }, conditionIcon(setting, s.kind), s.name)),
    ...perkIcons(setting, plan.perks),
  ];

  const canvas = h('canvas', {
    class: 'room__canvas',
    role: 'img',
    'aria-label': words.scene,
  });
  const room = h('div', { class: 'room' }, canvas);
  const scene = new Scene(canvas, world, art, dress, calm, { keepsakes, boat });
  const panel = createPanel(world, {
    onStation: (id) => {
      walkPointer = null;
      world.walkToStation(id);
    },
    onAction: act,
  });
  // The device's own message is also what a screen reader hears of every result, once.
  panel.el.classList.toggle('has-hints', plan.night <= NIGHTS_WITH_HINTS);
  const log = panel.message;
  log.setAttribute('role', 'status');
  log.append(words.nightStart);

  const breaks = createBreaks({
    picture: () => breakPicture(art, dress),
    screen: () => root.firstElementChild as HTMLElement,
    over: 'room',
    rules: CONFIG.pause,
    sound,
    soundMode: () => soundMode,
    onSoundMode(mode) {
      soundMode = mode;
      speaker.show(mode);
      onSoundMode(mode);
    },
    quitWarning: () => quitWarning(game.meter),
    onQuit() {
      stop();
      onQuit();
    },
    onAsk: letGo,
    onStop() {
      letGo();
      stopFrames();
      sound.setAmbience(false);
    },
    onGo() {
      // A key meant for the count must not answer an alarm.
      switchedAt = performance.now();
      sound.setAmbience(hasAmbience(setting.id), setting.id);
      startFrames();
    },
  });

  root.replaceChildren(
    h(
      'main',
      { class: 'screen play', 'data-place': setting.id, tabindex: '-1' },
      h('h1', { class: 'visually-hidden' }, 'Yelkovan'),
      h(
        'header',
        { class: 'hud' },
        h(
          'div',
          { class: 'hud__time' },
          h('span', { class: 'hud__night' }, label),
          clock,
          h('span', { class: 'hud__until num' }, `→ ${formatClock(game.config.hours.length * 60)}`),
        ),
        h(
          'div',
          { class: 'hud__meter hud__sla' },
          h('span', { class: 'hud__label' }, words.meter),
          gain,
          meter,
          budget,
        ),
        h('div', { class: 'hud__meter' }, h('span', { class: 'hud__label' }, words.energy), energyValue, energy),
        h('div', { class: 'hud__points' }, score, combo, breaks.button, speaker.el),
        h('ul', { class: 'hud__extras', hidden: extras.length === 0, 'aria-label': 'Bu gece' }, ...extras),
        rivalLine,
      ),
      room,
      h('div', { class: 'console' }, panel.el),
    ),
  );

  /** What there is to know before the first alarm. */
  function openingBanners(): Banner[] {
    // It has to be gone when the first alarm comes, so nothing goes before it. A surprise on the
    // same night has been told on the page before this one, and is named above the room.
    const banners: Banner[] = newBluffs ? [BLUFF_BANNER] : surprises.map((s) => ({
      heading: s.name.toLocaleUpperCase('tr'), line: s.announcement, tone: 'info', seconds: surprises.length > 1 ? 2.4 : 3.6,
    }));
    // Whoever came straight here from the first screen has read no instructions yet.
    if (plan.tier === 1 && !notes) {
      banners.push({ heading: 'ALARM ÇALAN YERE KOŞ', line: 'Metni oku, doğru düğmeyi seç.', tone: 'info', seconds: 2.2, untilAlarm: true });
    }
    if (rival?.kind === 'series' && standing?.state === 'decisive') {
      const name = rivalName(rival.name).toLocaleUpperCase('tr');
      // With nights walked out of, the two may meet on different night numbers.
      const same = plan.night === rival.nightScores.length;
      banners.push({
        heading: same ? `${name} BU GECE DÜŞTÜ` : `${name}: ${rival.survived} GECE`,
        line: 'Sabahı görürsen geçersin.', tone: 'good', seconds: 3.6,
      });
    }
    return banners;
  }

  // --- Actions and feedback ------------------------------------------------

  function act(action: Action): void {
    // A page that wakes up may bring the key before the first frame.
    if (noticeAbsence()) return;
    if (game.status !== 'playing' || performance.now() - switchedAt < MISFIRE_GUARD_MS) return;
    if (!game.isUnlocked(action)) {
      writeLog(`${words.actions[action]} tuşu daha açılmadı.`);
      return;
    }
    const events = world.act(action);
    if (!events) {
      writeLog('Önce alarm veren bir istasyona git.');
      flash(panel.screen, 'nudge');
      return;
    }
    const good = events.some((e) => e.type === 'resolve' && e.outcome === 'correct');
    const done = events.find((e) => e.type === 'resolve');
    // Somebody only wanted to be heard: no answer to that is a mistake.
    if (!good && done?.incident.call?.free) {
      selected = null;
      handle(events);
      return;
    }
    // Whoever listens to a caller hears the plain chime, not the gull.
    const listened = done?.incident.call != null && action === 'ignore';
    sound.play(!good ? 'wrong' : listened ? 'correct' : actionSound(setting.id, action), game.combo);
    const own = good && done ? placeSound(setting.id, 'solved', done.incident) : undefined;
    if (own) sound.play(own);
    flash(panel.keys.get(action)!, good ? 'flash-good' : 'flash-bad');
    if (!good) flash(panel.el, 'shake');
    // The jump to the next incident in reach is the player's own doing, not a misfire.
    selected = null;
    handle(events);
  }

  function flash(el: HTMLElement, name: string): void {
    el.classList.remove('flash-good', 'flash-bad', 'nudge', 'shake');
    restart(el, name);
  }

  /** The first alarm waits, and somebody who has never been here has not taken a step yet. */
  let isLost = false;
  let walkingTimer = 0;
  function sayHowToWalk(): void {
    clearTimeout(walkingTimer);
    log.replaceChildren(matchMedia('(hover: none)').matches ? WALKING.touch : WALKING.mouse);
  }
  /** Ends with the first step, or with the alarm. */
  function watchFirstSteps(): void {
    if (!isLost || (world.walked === 0 && game.incidents.some((i) => i.id === 1))) return;
    isLost = false;
    clearTimeout(walkingTimer);
    scene.pointAt(null);
    if (world.walked > 0) writeLog(FIRST_ALARM);
  }

  /** `stamped`: the eyes have it already, so it need not push in front of the alarm on the screen. */
  function writeLog(text: string, stamped = false): void {
    clearTimeout(walkingTimer);
    if (isLost) walkingTimer = window.setTimeout(sayHowToWalk, BACK_TO_WALKING_MS);
    // A new text node each time: the same words again are news again to a screen reader.
    log.replaceChildren(text);
    if (!stamped) panel.tell(text);
  }

  function handle(events: readonly WorldEvent[]): void {
    for (const event of events) {
      scene.react(event);
      switch (event.type) {
        case 'spawn':
          if (!event.incident.chain) {
            const own = placeSound(setting.id, 'spawn', event.incident);
            if (own !== null) sound.play(own ?? 'alarm', 1, { station: event.incident.station, signal: true });
          }
          pinNote(event.incident);
          if (event.incident.id !== 1) break;
          if (firstHere && world.walked === 0) {
            isLost = true;
            scene.pointAt(event.incident.station);
            sayHowToWalk();
          } else writeLog(FIRST_ALARM);
          break;
        case 'resolve':
          reportOutcome(event);
          if (event.cost > 0 || event.healed > 0) onMeter(game.meter);
          if (event.outcome === 'timeout' && !event.incident.call?.free) sound.play('timeout');
          break;
        case 'hour':
          announceHour(event.unlocked);
          sound.play('hour');
          break;
        case 'rest':
          writeLog(words.rested);
          sound.play('rest');
          break;
        case 'restDenied':
          writeLog(words.restBroken);
          break;
        case 'chain':
          reportChain(event);
          break;
        case 'end':
          sound.play(event.status === 'won' ? 'win' : 'lose');
          if (event.bonus > 0) writeLog(`Sürprizli geceyi çıkardın: +${formatScore(event.bonus)}`);
          finish();
          break;
      }
    }
  }

  /** Actions whose note has not been up yet. */
  const unread = new Set<Action>(ACTIONS);
  /** Stations that have been seen through, or not. */
  const known = new Set<string>();

  function pinNote({ call, answer, station, speech }: Incident): void {
    if (!notes) return;
    if (call) {
      if (notes.call) scene.pinNote(station, notes.call, true);
      return;
    }
    const text = notes.byAction?.[answer];
    if (text && unread.delete(answer)) scene.pinNote(station, text);
    // Whoever only sulks or chatters never bluffs, and is not to be asked either.
    const temper = speech && (speech.bluff || speech.sounds === null) ? notes.byStation?.[station] : undefined;
    if (temper && !known.has(station)) scene.pinNote(station, temper);
    if (temper) known.add(station);
  }

  function reportOutcome({ incident, outcome, points, cost, healed, forgiven, fooled, blind }: Extract<GameEvent, { type: 'resolve' }>): void {
    // Somebody only wanted to be heard. There is nothing to correct.
    if (incident.call?.free && outcome !== 'correct') return;
    const answer = answerName(words, incident);
    const listened = incident.call !== null && incident.answer === 'ignore';
    const bluff = incident.speech?.bluff === true;
    // The right answer comes first, so it survives when a narrow screen cuts the line.
    const price = forgiven ? 'bu seferlik ceza yok' : cost > 0 ? formatCost(cost) : 'zararı yok';
    const text = {
      correct: listened ? `Dinledin, +${points}` : `${blind ? 'Gözü kapalı' : bluff ? 'Blöfü gördün' : 'Tuttu'}: ${answer}, +${points}`,
      wrong: `Doğrusu ${answer}. ${fooled ? 'Lafa kandın' : 'Yanlış aksiyon'}, ${price}`,
      needless: `Doğrusu ${answer}. ${fooled ? 'Lafa kandın' : 'Boşuna müdahale'}, ${price}`,
      timeout: `Doğrusu ${answer}. Cevapsız kaldı, ${price}`,
    }[outcome];
    const good = outcome === 'correct';
    const stamped = good
      ? panel.stamp(incident.id, `${listened ? 'DİNLEDİN' : blind ? STAMPS.blind : bluff ? STAMPS.sawThrough : STAMPS.right} +${points}`, true)
      : fooled ? panel.stamp(incident.id, STAMPS.fooled, false) : panel.stamp(incident.id, STAMPS.wrong, false, incident.answer);
    writeLog(text, stamped);
    if (incident.speech) panel.speak(incident.station, { correct: incident.speech.after, wrong: incident.speech.wrong, needless: incident.speech.wrong, timeout: incident.speech.late }[outcome]);
    if (cost > 0) flash(meter, 'flash-bad');
    if (healed > 0) {
      setText(gain, formatGain(healed));
      restart(gain, 'is-up');
      flash(meter, 'flash-good');
    }
  }

  function reportChain({ phase, points }: Extract<GameEvent, { type: 'chain' }>): void {
    if (phase === 'open') {
      writeLog(`Zincirleme arıza! Üçünü de çöz: +${formatScore(game.config.chain!.bonus)}`);
      sound.play('chain');
    } else if (phase === 'solved') {
      writeLog(`Zincir kırıldı! +${formatScore(points)}`);
      sound.play('chainSolved');
    }
  }

  function announceHour(unlocked: readonly Action[]): void {
    const { hour, config } = game;
    const news: string[] = [];
    if (unlocked.length) news.push(`${unlocked.length > 1 ? 'yeni tuşlar' : 'yeni tuş'}: ${unlocked.map((a) => words.actions[a]).join(', ')}`);
    if (hour === config.highlight.hours) news.push('ipuçlarını artık kendin bul');
    if (hour === config.energy.brokenUntil) news.push(words.restFixed);
    writeLog(`${formatClock(hour * 60)} ${news.join(', ') || 'tempo artıyor'}`);
    for (const action of unlocked) panel.markNew(action);
    showLocks();
  }

  function showLocks(): void {
    for (const action of ACTIONS) panel.lock(action, !game.isUnlocked(action));
  }

  function finish(): void {
    listeners.abort();
    breaks.close();
    world.steer({ x: 0, y: 0 });
    onDecided(world);
    // Frames keep running until the screen changes, so the last result can be seen.
    endTimer = window.setTimeout(() => {
      stop();
      onEnd();
    }, END_DELAY_MS);
  }

  function stop(): void {
    clearTimeout(endTimer);
    clearTimeout(walkingTimer);
    sound.setAmbience(false);
    listeners.abort();
    breaks.close();
    stopFrames();
    sizes.disconnect();
    cancelAnimationFrame(resizeId);
  }

  // --- Frames --------------------------------------------------------------

  function render(dt: number): void {
    const now = world.selected;
    if (now !== selected) {
      if (now && selected) switchedAt = performance.now();
      selected = now;
    }
    panel.render();
    setText(clock, formatClock(game.clockMinutes));
    setText(meter, formatMeter(game.meter));
    setText(score, formatScore(scoreBefore + game.score));
    setText(combo, `×${game.combo}`);
    combo.dataset.combo = String(game.combo);
    const ratio = game.meterRatio;
    budgetFill.style.transform = `scaleX(${ratio})`;
    budget.dataset.level = ratio > 0.5 ? 'ok' : ratio > 0.25 ? 'low' : 'critical';
    energyFill.style.transform = `scaleX(${world.energy})`;
    energy.dataset.level = world.energy > LOW_ENERGY ? 'ok' : 'critical';
    setText(energyValue, world.energy > LOW_ENERGY ? `%${Math.ceil(world.energy * 100)}` : world.canRest ? words.tired : `%${Math.ceil(world.energy * 100)}`);
    if (rival?.kind === 'daily') renderDailyRival(rival);
    if (rival?.kind === 'series' && standing) renderSeriesRival(rival, standing);
    setDawn(game.elapsed / game.nightSeconds);
    scene.draw(dt);
  }

  function renderDailyRival(them: DailyChallenge): void {
    const theirs = rivalScoreAt(them, game.elapsed, game.config.secondsPerHour);
    // A surprise bonus only comes with the morning, for both.
    const lead = game.score - game.bonus - theirs;
    const fired = them.clockMinutes < game.config.hours.length * 60 && game.clockMinutes >= them.clockMinutes;
    const gap = lead === 0 ? 'başa baş' : lead > 0 ? `+${formatScore(lead)} öndesin` : `${formatScore(-lead)} geridesin`;
    // The name gives way on narrow screens; the score and the gap never do.
    setText(rivalWho, `${rivalName(them.name)}${fired ? ' (düştü)' : ''}`);
    for (const el of [rivalScore, rivalScoreShort]) setText(el, formatScore(theirs));
    setText(rivalGap, gap);
    setText(rivalGapShort, lead === 0 ? '· başa baş' : `· ${lead > 0 ? '+' : '−'}${formatScore(Math.abs(lead))}`);
    rivalLine.dataset.lead = lead >= 0 ? 'ahead' : 'behind';
  }

  function renderSeriesRival({ name, survived }: SeriesChallenge, { state, total }: Standing): void {
    const lead = scoreBefore + game.score - total;
    const points = formatScore(total);
    const ahead = `+${formatScore(lead)}`;
    // [score, short score, gap, short gap]
    const texts = {
      chasing: [`${points} puanla bu sabahı gördü`, points, lead > 0 ? `${ahead} öndesin` : '', lead > 0 ? `· ${ahead}` : ''],
      decisive: [`${survived} gecede kaldı`, `${survived} gece`, 'sabahı görürsen geçersin', '· sabah geçersin'],
      passed: [`${survived} gecede kaldı`, `${survived} gece`, 'geçtin', '· geçtin'],
    }[state];
    setText(rivalWho, rivalName(name));
    [rivalScore, rivalScoreShort, rivalGap, rivalGapShort].forEach((el, i) => setText(el, texts[i]!));
    rivalLine.dataset.lead = state === 'passed' || (state === 'chasing' && lead > 0) ? 'ahead' : 'level';
  }

  function frame(at: number): void {
    // The first frame can carry a timestamp from just before the loop started.
    const dt = Math.min(MAX_FRAME_S, Math.max(0, (at - lastFrame) / 1000));
    lastFrame = at;
    frameId = requestAnimationFrame(frame);
    if (noticeAbsence()) return;
    handle(world.advance(dt));
    watchFirstSteps();
    render(dt);
    breaks.refreshPrice();
  }

  /**
   * Frames can stop without a word from the browser: the machine sleeps, the print dialog is
   * open. That is leaving the page like any other, or it would be a break that costs nothing.
   */
  function noticeAbsence(): boolean {
    if (!frameId || game.status !== 'playing') return false;
    const gap = (now() - lastSeen) / 1000;
    lastSeen = now();
    if (gap <= CONFIG.pause.awaySeconds) return false;
    letGo();
    if (!breaks.leavePage()) catchUp(gap);
    return true;
  }

  /**
   * No frames come while the page is hidden. Without a break the night went on all the same.
   * What happened meanwhile is over: it counts, but it is not shown again, and a note for an
   * alarm that nobody saw is kept for the next one.
   */
  function catchUp(seconds: number): void {
    const events: WorldEvent[] = [];
    for (let left = seconds; left > 0 && game.status === 'playing'; left -= MAX_FRAME_S) {
      events.push(...world.advance(Math.min(left, MAX_FRAME_S)));
    }
    for (const e of events) if (e.type === 'hour') announceHour(e.unlocked);
    if (events.some((e) => e.type === 'resolve' && (e.cost > 0 || e.healed > 0))) onMeter(game.meter);
    const missed = events.filter((e) => e.type === 'resolve' && e.outcome === 'timeout' && !e.incident.call?.free).length;
    writeLog(missed > 0 ? `Yokken ${missed} alarm cevapsız kaldı.` : 'Yokken gece işledi, cevapsız alarm yok.');
    // The end is no pile of noise but the news of the night: said as always.
    handle(events.filter((e) => e.type === 'end'));
  }

  function startFrames(): void {
    if (frameId || document.hidden || breaks.covered) return;
    lastFrame = performance.now();
    lastSeen = now();
    frameId = requestAnimationFrame(frame);
  }

  function stopFrames(): void {
    cancelAnimationFrame(frameId);
    frameId = 0;
  }

  /** In a frame of its own: a new size inside the observer would call it again at once. */
  let resizeId = 0;
  const sizes = new ResizeObserver(() => {
    cancelAnimationFrame(resizeId);
    resizeId = requestAnimationFrame(fit);
  });

  function fit(): void {
    const side = Math.floor(Math.min(room.clientWidth, room.clientHeight));
    canvas.style.width = `${side}px`;
    canvas.style.height = `${side}px`;
    scene.resize(side);
    render(0);
  }
  sizes.observe(room);

  // --- Input ---------------------------------------------------------------

  function steerFromKeys(): void {
    let x = 0;
    let y = 0;
    for (const code of held) {
      x += DIRECTION_KEYS[code]!.x;
      y += DIRECTION_KEYS[code]!.y;
    }
    world.steer({ x, y });
  }

  /** macOS sends no key-up for keys released while Cmd is down, so Cmd lets go of them all. */
  function releaseKeys(): void {
    if (held.size === 0) return;
    held.clear();
    world.steer({ x: 0, y: 0 });
  }

  function letGo(): void {
    walkPointer = null;
    releaseKeys();
  }

  canvas.addEventListener(
    'pointerdown',
    (e) => {
      // Walking by keys wins over the pointer until the keys are released.
      if (e.button !== 0 || held.size > 0) return;
      walkPointer = null;
      const hit = scene.hit(e.clientX, e.clientY);
      if (hit.type === 'station') world.walkToStation(hit.id);
      else if (hit.type === 'rest') world.walkToRest();
      else {
        world.walkTo(hit.point);
        walkPointer = e.pointerId;
      }
    },
    { signal },
  );
  window.addEventListener(
    'pointermove',
    (e) => {
      if (e.pointerId !== walkPointer) return;
      const hit = scene.hit(e.clientX, e.clientY);
      if (hit.type === 'floor') world.walkTo(hit.point);
    },
    { signal },
  );
  for (const type of ['pointerup', 'pointercancel'] as const) {
    window.addEventListener(type, (e) => { if (e.pointerId === walkPointer) walkPointer = null; }, { signal });
  }

  window.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Meta') releaseKeys();
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.code === 'KeyM' && !e.repeat) speaker.turn();
      if (breaks.key(e)) return;
      if (e.code in DIRECTION_KEYS) {
        e.preventDefault();
        if (held.has(e.code)) return;
        held.add(e.code);
        walkPointer = null;
        steerFromKeys();
        return;
      }
      const action = ACTIONS[Number(e.key) - 1];
      if (action && !e.repeat) act(action);
    },
    { signal },
  );
  window.addEventListener(
    'keyup',
    (e) => {
      if (e.key === 'Meta') releaseKeys();
      else if (held.delete(e.code)) steerFromKeys();
    },
    { signal },
  );
  // Key-up events are lost while the window is in the background.
  window.addEventListener('blur', letGo, { signal });
  document.addEventListener(
    'visibilitychange',
    () => {
      if (document.hidden) {
        letGo();
        stopFrames();
        // A machine that fell asleep may say so only when it wakes up.
        if (!breaks.leavePage()) hiddenSince = lastSeen;
        return;
      }
      if (hiddenSince !== null) {
        const away = now() - hiddenSince;
        hiddenSince = null;
        catchUp(away / 1000);
      }
      startFrames();
    },
    { signal },
  );

  for (const banner of openingBanners()) scene.announce(banner);
  showLocks();
  // The second night is the first with all four actions.
  if (Math.round(plan.tier) === 2) for (const action of game.config.hours[0]!.unlocks) if (action === 'rollback') panel.markNew(action);
  sound.setAmbience(hasAmbience(setting.id), setting.id);
  startFrames();
  return stop;
}
