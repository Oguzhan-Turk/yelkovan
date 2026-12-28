import { ACTIONS, type Action, type Card, type Game, type GameEvent } from '../engine';
import { ACTION_INFO, actionIcon } from './actions';
import { h, setText } from './dom';
import { formatClock, formatCost, formatScore, formatUptime } from './format';
import { setDawn } from './sky';

/** Longest step fed to the engine per frame, so a stalled tab does not skip ahead. */
const MAX_FRAME_S = 0.25;
/** Pointer travel before a press on a card turns into a drag. */
const DRAG_THRESHOLD_PX = 8;
/** Size of a card while it is dragged. */
const DRAG_SCALE = 0.62;
/** Extra catch area around the action buttons while dragging. */
const DROP_MARGIN_PX = 12;
/** If the selected card just timed out, swallow the action meant for it. */
const MISFIRE_GUARD_MS = 300;
/** How long a closed card stays visible with its feedback. */
const FEEDBACK_MS = { good: 420, bad: 1300 };
const END_DELAY_MS = 900;
const NEW_BADGE_MS = 8000;

interface CardView {
  readonly card: Card;
  readonly el: HTMLButtonElement;
  readonly time: HTMLElement;
  readonly slot: number;
}

interface Drag {
  readonly id: number;
  readonly pointerId: number;
  readonly startX: number;
  readonly startY: number;
  active: boolean;
  /** How far the card is raised, so it floats above the pointer, not over the target. */
  lift: number;
  target: Action | null;
}

export function mountPlay(root: HTMLElement, game: Game, onEnd: (game: Game) => void): void {
  const listeners = new AbortController();
  const views = new Map<number, CardView>();
  let selectedId: number | null = null;
  let selectionLostAt = -Infinity;
  let drag: Drag | null = null;
  let frameId = 0;
  let lastFrame = 0;

  // --- Static layout -------------------------------------------------------

  const clock = h('span', { class: 'hud__clock num' });
  const uptime = h('span', { class: 'hud__uptime num' });
  const budgetFill = h('div', { class: 'budget__fill' });
  const budget = h('div', { class: 'budget', 'aria-hidden': 'true' }, budgetFill);
  const score = h('span', { class: 'hud__score num' });
  const combo = h('span', { class: 'hud__combo num' });
  const slots = Array.from({ length: game.config.maxCards }, () => h('div', { class: 'slot' }));
  const board = h('section', { class: 'board', 'aria-label': 'Alarmlar', tabindex: '-1' }, ...slots);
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
    button.addEventListener('click', () => actOnSelected(action));
    actionButtons.set(action, button);
  });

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
          { class: 'hud__sla' },
          h('span', { class: 'hud__label' }, 'uptime'),
          uptime,
          h('span', { class: 'hud__label hud__floor num' }, 'SLA %99.000'),
          budget,
        ),
        h('div', { class: 'hud__points' }, score, combo),
      ),
      board,
      log,
      h('nav', { class: 'actions', 'aria-label': 'Aksiyonlar' }, ...actionButtons.values()),
    ),
  );

  // --- Cards ---------------------------------------------------------------

  /** Cards keep their slot for life, so nothing moves under the player's finger. */
  function freeSlot(): number {
    const taken = new Set([...views.values()].map((v) => v.slot));
    const free = slots.map((_, i) => i).filter((i) => !taken.has(i));
    // Prefer a slot that is not still showing feedback for a closed card.
    return free.find((i) => slots[i]!.childElementCount === 0) ?? free[0]!;
  }

  function addCard(card: Card): void {
    const time = h('span', { class: 'card__time num' });
    const el = h(
      'button',
      { type: 'button', class: 'card', 'data-service': card.service, 'data-id': String(card.id) },
      h('span', { class: 'card__bar', 'aria-hidden': 'true' }),
      h('span', { class: 'card__head' }, h('span', { class: 'card__service' }, card.service), time),
      h('span', { class: 'card__text' }, card.text),
      ...(card.detail ? [h('span', { class: 'card__detail' }, card.detail)] : []),
    );
    el.addEventListener('click', () => pickCard(card.id));
    el.addEventListener('pointerdown', (e) => startDrag(e, card.id));
    const slot = freeSlot();
    slots[slot]!.replaceChildren(el);
    views.set(card.id, { card, el, time, slot });
  }

  function closeCard(event: Extract<GameEvent, { type: 'resolve' }>): void {
    const { card, outcome, points, cost } = event;
    const view = views.get(card.id);
    if (!view) return;
    // Needs the view, so it has to run before the view is dropped.
    if (drag?.id === card.id) stopDrag();
    views.delete(card.id);
    // A disabled element may swallow key events, so never leave focus on a closed card.
    if (view.el === document.activeElement) board.focus({ preventScroll: true });

    const good = outcome === 'correct';
    const answer = ACTION_INFO[card.answer].label;
    view.el.disabled = true;
    view.el.classList.remove('is-selected');
    view.el.classList.add('is-closed', good ? 'is-good' : 'is-bad');
    view.el.append(
      h(
        'span',
        { class: 'card__verdict', 'aria-hidden': 'true' },
        h('strong', { class: 'num' }, good ? `+${points}` : formatCost(cost)),
        ...(good ? [] : [h('span', {}, `Doğrusu: ${answer}`)]),
      ),
    );
    setTimeout(() => view.el.remove(), good ? FEEDBACK_MS.good : FEEDBACK_MS.bad);

    // The right answer comes first, so it survives when a narrow screen cuts the line.
    const verdict = {
      correct: `${answer} tuttu, +${points}`,
      wrong: `Doğrusu ${answer}. Yanlış aksiyon, ${formatCost(cost)}`,
      needless: `Doğrusu ${answer}. Boşuna müdahale, ${formatCost(cost)}`,
      timeout: `Doğrusu ${answer}. Cevapsız kaldı, ${formatCost(cost)}`,
    }[outcome];
    writeLog(verdict, good ? 'good' : 'bad');
  }

  function writeLog(text: string, tone: 'good' | 'bad' | 'info'): void {
    setText(log, `${formatClock(game.clockMinutes)}  ${text}`);
    log.dataset.tone = tone;
  }

  // --- Selection and actions -----------------------------------------------

  function select(id: number | null): void {
    if (id !== null && !views.has(id)) return;
    selectedId = id;
    for (const [cardId, { el }] of views) {
      el.classList.toggle('is-selected', cardId === id);
      el.setAttribute('aria-pressed', String(cardId === id));
    }
  }

  /** A deliberate choice by the player, so the next action cannot be a misfire. */
  function pickCard(id: number): void {
    selectionLostAt = -Infinity;
    select(id);
  }

  /** The oldest card is selected whenever the player has not picked another one. */
  function syncSelection(): void {
    if (selectedId === null || !views.has(selectedId)) select(game.cards[0]?.id ?? null);
    // Focus is parked on the board when a focused card closes; pass it on.
    if (selectedId !== null && document.activeElement === board) {
      views.get(selectedId)?.el.focus({ preventScroll: true });
    }
  }

  function cycleSelection(step: 1 | -1): void {
    const ids = game.cards.map((c) => c.id);
    if (ids.length === 0) return;
    const current = ids.indexOf(selectedId ?? -1);
    const next = ids[(current + step + ids.length) % ids.length]!;
    pickCard(next);
    views.get(next)?.el.focus({ preventScroll: true });
  }

  function actOnSelected(action: Action): void {
    if (performance.now() - selectionLostAt < MISFIRE_GUARD_MS) return;
    if (selectedId !== null) act(selectedId, action);
  }

  function act(cardId: number, action: Action): void {
    const events = game.act(cardId, action);
    if (events.length === 0) return;
    const good = events.some((e) => e.type === 'resolve' && e.outcome === 'correct');
    flash(actionButtons.get(action)!, good ? 'flash-good' : 'flash-bad');
    handle(events);
  }

  function flash(el: HTMLElement, name: string): void {
    el.classList.remove('flash-good', 'flash-bad');
    void el.offsetWidth; // restart the animation if it is already running
    el.classList.add(name);
  }

  // --- Drag and drop -------------------------------------------------------

  function startDrag(e: PointerEvent, id: number): void {
    if (drag || e.button !== 0 || game.status !== 'playing') return;
    pickCard(id);
    drag = { id, pointerId: e.pointerId, startX: e.clientX, startY: e.clientY, active: false, lift: 0, target: null };
  }

  function moveDrag(e: PointerEvent): void {
    if (!drag || e.pointerId !== drag.pointerId) return;
    const el = views.get(drag.id)?.el;
    if (!el) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    if (!drag.active) {
      if (Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;
      drag.active = true;
      const box = el.getBoundingClientRect();
      drag.lift = (box.bottom - drag.startY) * DRAG_SCALE;
      el.style.transformOrigin = `${drag.startX - box.left}px ${drag.startY - box.top}px`;
      el.style.scale = String(DRAG_SCALE);
      el.classList.add('is-dragging');
    }
    el.style.translate = `${dx}px ${dy - drag.lift}px`;
    setDropTarget(actionAt(e.clientX, e.clientY));
  }

  function endDrag(e: PointerEvent): void {
    if (!drag || e.pointerId !== drag.pointerId) return;
    const { id, active, target } = drag;
    stopDrag();
    if (e.type === 'pointerup' && active && target) act(id, target);
  }

  function stopDrag(): void {
    if (!drag) return;
    const el = views.get(drag.id)?.el;
    setDropTarget(null);
    drag = null;
    el?.classList.remove('is-dragging');
    el?.style.removeProperty('translate');
    el?.style.removeProperty('scale');
  }

  function setDropTarget(target: Action | null): void {
    if (!drag || drag.target === target) return;
    drag.target = target;
    for (const [action, button] of actionButtons) button.classList.toggle('is-target', action === target);
  }

  function actionAt(x: number, y: number): Action | null {
    let best: Action | null = null;
    let bestDistance = DROP_MARGIN_PX;
    for (const [action, button] of actionButtons) {
      const r = button.getBoundingClientRect();
      const distance = Math.hypot(
        Math.max(r.left - x, 0, x - r.right),
        Math.max(r.top - y, 0, y - r.bottom),
      );
      if (distance < bestDistance) {
        best = action;
        bestDistance = distance;
      }
    }
    return best;
  }

  // --- Engine events -------------------------------------------------------

  function handle(events: readonly GameEvent[]): void {
    for (const event of events) {
      switch (event.type) {
        case 'spawn':
          addCard(event.card);
          break;
        case 'resolve':
          if (event.outcome === 'timeout' && event.card.id === selectedId) {
            selectionLostAt = performance.now();
          }
          closeCard(event);
          if (event.cost > 0) flash(uptime, 'flash-bad');
          break;
        case 'hour':
          announceHour(event.unlocked);
          break;
        case 'end':
          finish();
          break;
      }
    }
    syncSelection();
    render();
  }

  function announceHour(unlocked: readonly Action[]): void {
    const misleading = game.hour === game.config.misleading.fromHour;
    const news = unlocked.length
      ? `yeni alarm türü, ${unlocked.map((a) => ACTION_INFO[a].label).join(', ')}`
      : misleading
        ? 'ikinci satırlara dikkat, kafa karıştırır'
        : 'tempo artıyor';
    writeLog(news, 'info');
    for (const action of unlocked) {
      const badge = h('span', { class: 'action__new', 'aria-hidden': 'true' }, 'yeni');
      actionButtons.get(action)!.append(badge);
      setTimeout(() => badge.remove(), NEW_BADGE_MS);
    }
  }

  function finish(): void {
    stopFrames();
    stopDrag();
    listeners.abort();
    setTimeout(() => onEnd(game), END_DELAY_MS);
  }

  // --- Rendering -----------------------------------------------------------

  function render(): void {
    setText(clock, formatClock(game.clockMinutes));
    setText(uptime, formatUptime(game.uptime));
    setText(score, formatScore(game.score));
    setText(combo, `×${game.combo}`);
    combo.dataset.combo = String(game.combo);
    const ratio = game.budgetRatio;
    budgetFill.style.transform = `scaleX(${ratio})`;
    budget.dataset.level = ratio > 0.5 ? 'ok' : ratio > 0.25 ? 'low' : 'critical';
    for (const { card, el, time } of views.values()) {
      const left = card.remaining / card.duration;
      el.style.setProperty('--left', left.toFixed(3));
      el.style.setProperty('--heat', `${((1 - left) * 100).toFixed(1)}%`);
      setText(time, card.remaining.toFixed(1));
    }
    setDawn(game.elapsed / game.shiftSeconds);
  }

  function frame(now: number): void {
    // The first frame can carry a timestamp from just before the loop started.
    const dt = Math.min(MAX_FRAME_S, Math.max(0, (now - lastFrame) / 1000));
    lastFrame = now;
    frameId = requestAnimationFrame(frame);
    handle(game.tick(dt));
  }

  function startFrames(): void {
    if (frameId || document.hidden || game.status !== 'playing') return;
    lastFrame = performance.now();
    frameId = requestAnimationFrame(frame);
  }

  function stopFrames(): void {
    cancelAnimationFrame(frameId);
    frameId = 0;
  }

  // --- Global input --------------------------------------------------------

  const { signal } = listeners;
  window.addEventListener('pointermove', moveDrag, { signal });
  window.addEventListener('pointerup', endDrag, { signal });
  window.addEventListener('pointercancel', endDrag, { signal });
  window.addEventListener(
    'keydown',
    (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'Tab') {
        e.preventDefault();
        cycleSelection(e.shiftKey ? -1 : 1);
        return;
      }
      const action = ACTIONS[Number(e.key) - 1];
      if (action && !e.repeat) actOnSelected(action);
    },
    { signal },
  );
  document.addEventListener(
    'visibilitychange',
    () => {
      if (document.hidden) {
        stopFrames();
        stopDrag();
      } else {
        startFrames();
      }
    },
    { signal },
  );

  render();
  startFrames();
}
