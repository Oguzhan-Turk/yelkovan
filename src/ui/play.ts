import { ACTIONS, type Action, type GameEvent, type Incident, type Point, type World, type WorldEvent } from '../engine';
import { rivalScoreAt, type Challenge } from '../meta/challenge';
import { ACTION_INFO, actionIcon } from './actions';
import { h, onPress, setText } from './dom';
import { formatClock, formatCost, formatScore, formatUptime, rivalName } from './format';
import { createPanel } from './panel';
import { Scene } from './scene/scene';
import { setDawn } from './sky';
import type { Sound } from './sound';

/** Longest step fed to the world per frame, so a stalled tab does not skip ahead. */
const MAX_FRAME_S = 0.25;
/** After the panel jumps from one incident to another, swallow an action meant for the first. */
const MISFIRE_GUARD_MS = 300;
const END_DELAY_MS = 1200;
const NEW_BADGE_MS = 8000;
const LOW_ENERGY = 0.35;

/** Physical keys, so WASD sits in the same place on every keyboard layout. */
const DIRECTION_KEYS: Readonly<Record<string, Point>> = {
  KeyW: { x: 0, y: -1 }, ArrowUp: { x: 0, y: -1 },
  KeyS: { x: 0, y: 1 }, ArrowDown: { x: 0, y: 1 },
  KeyA: { x: -1, y: 0 }, ArrowLeft: { x: -1, y: 0 },
  KeyD: { x: 1, y: 0 }, ArrowRight: { x: 1, y: 0 },
};

export interface PlayOptions {
  readonly rival: Challenge | null;
  readonly sound: Sound;
  readonly muted: boolean;
  readonly onMuted: (muted: boolean) => void;
  readonly onEnd: (world: World) => void;
}

/** Runs one shift. Returns a function that stops it early, without a result. */
export function mountPlay(
  root: HTMLElement,
  world: World,
  { rival, sound, muted, onMuted, onEnd }: PlayOptions,
): () => void {
  const { game } = world;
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

  // --- Layout --------------------------------------------------------------

  const clock = h('span', { class: 'hud__clock num' });
  const uptime = h('span', { class: 'hud__uptime num' });
  const budgetFill = h('div', { class: 'meter__fill' });
  const budget = h('div', { class: 'meter', 'aria-hidden': 'true' }, budgetFill);
  const energyValue = h('span', { class: 'hud__energy num' });
  const energyFill = h('div', { class: 'meter__fill' });
  const energy = h('div', { class: 'meter meter--energy', 'aria-hidden': 'true' }, energyFill);
  const score = h('span', { class: 'hud__score num' });
  const combo = h('span', { class: 'hud__combo num' });

  const mute = h('button', { type: 'button', class: 'mute' });
  function showMuted(): void {
    mute.replaceChildren(soundIcon(muted));
    mute.setAttribute('aria-label', muted ? 'Sesi aç' : 'Sesi kapat');
  }
  function toggleMute(): void {
    muted = !muted;
    showMuted();
    onMuted(muted);
  }
  showMuted();
  mute.addEventListener('click', toggleMute);

  const rivalWho = h('span', { class: 'hud__rival-name' });
  const rivalScore = h('span');
  const rivalGap = h('span', { class: 'hud__rival-gap' });
  const rivalLine = h('p', { class: 'hud__rival', hidden: rival === null }, rivalWho, rivalScore, rivalGap);

  const canvas = h('canvas', {
    class: 'room__canvas',
    role: 'img',
    'aria-label': 'Gece ofisi: üstte backend, solda frontend, sağda mobile istasyonları, altta kahve makinesi',
  });
  const room = h('div', { class: 'room' }, canvas);
  const scene = new Scene(canvas, world, calm);
  const panel = createPanel(world, (id) => {
    walkPointer = null;
    world.walkToStation(id);
  });
  const log = h('p', { class: 'log', role: 'status' }, 'Nöbet sende. Şimdilik sessiz.');

  const actionButtons = new Map<Action, HTMLButtonElement>();
  ACTIONS.forEach((action, i) => {
    const { label, hint } = ACTION_INFO[action];
    const button = h(
      'button',
      { type: 'button', class: 'action', 'data-action': action },
      actionIcon(action),
      h('span', { class: 'action__label' }, label),
      h('span', { class: 'action__hint' }, hint),
      h('kbd', { class: 'key keys-only', 'aria-hidden': 'true' }, String(i + 1)),
    );
    onPress(button, () => act(action));
    actionButtons.set(action, button);
  });
  const actions = h('nav', { class: 'actions is-idle', 'aria-label': 'Aksiyonlar' }, ...actionButtons.values());

  root.replaceChildren(
    h(
      'main',
      { class: 'screen play' },
      h('h1', { class: 'visually-hidden' }, 'Nöbetçi'),
      h(
        'header',
        { class: 'hud' },
        h('div', { class: 'hud__time' }, clock, h('span', { class: 'hud__until num' }, '→ 08:00')),
        h(
          'div',
          { class: 'hud__meter hud__sla' },
          h('span', { class: 'hud__label' }, 'uptime'),
          uptime,
          budget,
        ),
        h('div', { class: 'hud__meter' }, h('span', { class: 'hud__label' }, 'enerji'), energyValue, energy),
        h('div', { class: 'hud__points' }, score, combo, mute),
        rivalLine,
      ),
      room,
      h('div', { class: 'console' }, log, panel.el, actions),
    ),
  );

  // --- Actions and feedback ------------------------------------------------

  function act(action: Action): void {
    if (game.status !== 'playing' || performance.now() - switchedAt < MISFIRE_GUARD_MS) return;
    const events = world.act(action);
    if (!events) {
      writeLog('Önce alarm veren bir istasyona git.', 'info');
      flash(panel.el, 'nudge');
      return;
    }
    const good = events.some((e) => e.type === 'resolve' && e.outcome === 'correct');
    sound.play(good ? 'correct' : 'wrong', game.combo);
    flash(actionButtons.get(action)!, good ? 'flash-good' : 'flash-bad');
    // The jump to the next incident in reach is the player's own doing, not a misfire.
    selected = null;
    handle(events);
  }

  function flash(el: HTMLElement, name: string): void {
    el.classList.remove('flash-good', 'flash-bad', 'nudge');
    void el.offsetWidth; // restart the animation if it is already running
    el.classList.add(name);
  }

  function writeLog(text: string, tone: 'good' | 'bad' | 'info'): void {
    setText(log, text);
    log.dataset.tone = tone;
  }

  function handle(events: readonly WorldEvent[]): void {
    for (const event of events) {
      scene.react(event);
      switch (event.type) {
        case 'spawn':
          if (!event.incident.chain) sound.play('alarm');
          if (event.incident.id === 1) writeLog('İlk alarm geldi. İstasyona koş!', 'info');
          break;
        case 'resolve':
          reportOutcome(event);
          if (event.outcome === 'timeout') sound.play('timeout');
          break;
        case 'hour':
          announceHour(event.unlocked);
          sound.play('hour');
          break;
        case 'coffee':
          writeLog('Kahve içildi. Gözler açıldı.', 'good');
          sound.play('coffee');
          break;
        case 'chain':
          reportChain(event);
          break;
        case 'end':
          sound.play(event.status === 'won' ? 'win' : 'lose');
          finish();
          break;
      }
    }
  }

  function reportOutcome({ incident, outcome, points, cost }: Extract<GameEvent, { type: 'resolve' }>): void {
    const answer = ACTION_INFO[incident.answer].label;
    // The right answer comes first, so it survives when a narrow screen cuts the line.
    const text = {
      correct: `${answer} tuttu, +${points}`,
      wrong: `Doğrusu ${answer}. Yanlış aksiyon, ${formatCost(cost)}`,
      needless: `Doğrusu ${answer}. Boşuna müdahale, ${formatCost(cost)}`,
      timeout: `Doğrusu ${answer}. Cevapsız kaldı, ${formatCost(cost)}`,
    }[outcome];
    writeLog(text, outcome === 'correct' ? 'good' : 'bad');
    if (cost > 0) flash(uptime, 'flash-bad');
  }

  function reportChain({ phase, points }: Extract<GameEvent, { type: 'chain' }>): void {
    if (phase === 'open') {
      writeLog(`Zincirleme arıza! Üçünü de çöz: +${formatScore(game.config.chain.bonus)}`, 'bad');
      sound.play('chain');
    } else if (phase === 'solved') {
      writeLog(`Zincir kırıldı! +${formatScore(points)}`, 'good');
      sound.play('chainSolved');
    }
  }

  function announceHour(unlocked: readonly Action[]): void {
    const { hour, config } = game;
    const news: string[] = [];
    if (unlocked.length) news.push(`yeni alarm türü: ${unlocked.map((a) => ACTION_INFO[a].label).join(', ')}`);
    if (hour === config.learningHours) news.push('ipuçları artık sadece kendi ekibinde');
    if (hour === config.misleading.fromHour) news.push('ikinci satırlar kafa karıştırabilir');
    writeLog(`${formatClock(hour * 60)} ${news.join(', ') || 'tempo artıyor'}`, 'info');
    for (const action of unlocked) {
      const badge = h('span', { class: 'action__new', 'aria-hidden': 'true' }, 'yeni');
      actionButtons.get(action)!.append(badge);
      setTimeout(() => badge.remove(), NEW_BADGE_MS);
    }
  }

  function finish(): void {
    listeners.abort();
    world.steer({ x: 0, y: 0 });
    // Frames keep running until the screen changes, so the last result can be seen.
    endTimer = window.setTimeout(() => {
      stop();
      onEnd(world);
    }, END_DELAY_MS);
  }

  function stop(): void {
    clearTimeout(endTimer);
    listeners.abort();
    stopFrames();
    sizes.disconnect();
  }

  // --- Frames --------------------------------------------------------------

  function render(dt: number): void {
    const now = world.selected;
    if (now !== selected) {
      if (now && selected) switchedAt = performance.now();
      selected = now;
    }
    actions.classList.toggle('is-idle', now === null);
    panel.render(now);
    setText(clock, formatClock(game.clockMinutes));
    setText(uptime, formatUptime(game.uptime));
    setText(score, formatScore(game.score));
    setText(combo, `×${game.combo}`);
    combo.dataset.combo = String(game.combo);
    const ratio = game.budgetRatio;
    budgetFill.style.transform = `scaleX(${ratio})`;
    budget.dataset.level = ratio > 0.5 ? 'ok' : ratio > 0.25 ? 'low' : 'critical';
    energyFill.style.transform = `scaleX(${world.energy})`;
    energy.dataset.level = world.energy > LOW_ENERGY ? 'ok' : 'critical';
    setText(energyValue, world.energy > LOW_ENERGY ? `%${Math.ceil(world.energy * 100)}` : 'kahve!');
    if (rival) renderRival(rival);
    setDawn(game.elapsed / game.shiftSeconds);
    scene.draw(dt);
  }

  function renderRival(them: Challenge): void {
    const theirs = rivalScoreAt(them, game.elapsed, game.config.secondsPerHour);
    const lead = game.score - theirs;
    const fired = them.clockMinutes < game.config.hours.length * 60 && game.clockMinutes >= them.clockMinutes;
    const gap = lead === 0 ? 'başa baş' : lead > 0 ? `+${formatScore(lead)} öndesin` : `${formatScore(-lead)} geridesin`;
    // The name gives way on narrow screens; the score and the gap never do.
    setText(rivalWho, `${rivalName(them.name)}${fired ? ' (kovuldu)' : ''}`);
    setText(rivalScore, formatScore(theirs));
    setText(rivalGap, gap);
    rivalLine.dataset.lead = lead >= 0 ? 'ahead' : 'behind';
  }

  function frame(now: number): void {
    // The first frame can carry a timestamp from just before the loop started.
    const dt = Math.min(MAX_FRAME_S, Math.max(0, (now - lastFrame) / 1000));
    lastFrame = now;
    frameId = requestAnimationFrame(frame);
    handle(world.advance(dt));
    render(dt);
  }

  function startFrames(): void {
    if (frameId || document.hidden) return;
    lastFrame = performance.now();
    frameId = requestAnimationFrame(frame);
  }

  function stopFrames(): void {
    cancelAnimationFrame(frameId);
    frameId = 0;
  }

  const sizes = new ResizeObserver(() => {
    const side = Math.floor(Math.min(room.clientWidth, room.clientHeight));
    canvas.style.width = `${side}px`;
    canvas.style.height = `${side}px`;
    scene.resize(side);
    render(0);
  });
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
      else if (hit.type === 'coffee') world.walkToCoffee();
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
      if (e.code in DIRECTION_KEYS) {
        e.preventDefault();
        if (held.has(e.code)) return;
        held.add(e.code);
        walkPointer = null;
        steerFromKeys();
        return;
      }
      if (e.code === 'KeyM' && !e.repeat) toggleMute();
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
      } else {
        startFrames();
      }
    },
    { signal },
  );

  startFrames();
  return stop;
}

function soundIcon(muted: boolean): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = `<path d="M4 9v6h4l5 4V5L8 9z"/>${muted ? '<path d="m17 9 5 6"/><path d="m22 9-5 6"/>' : '<path d="M17 9a4 4 0 0 1 0 6"/><path d="M19.5 6.5a8 8 0 0 1 0 11"/>'}`;
  return svg;
}
