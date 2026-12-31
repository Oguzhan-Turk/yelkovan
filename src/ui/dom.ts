type Attrs = Record<string, string | boolean>;

/** Tiny element builder. String children become text nodes, so nothing needs escaping. */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Attrs = {},
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [name, value] of Object.entries(attrs)) {
    if (value === true) el.setAttribute(name, '');
    else if (value !== false) el.setAttribute(name, value);
  }
  el.append(...children);
  return el;
}

/** Writes text only when it changed, to keep per-frame updates cheap. */
export function setText(el: HTMLElement, text: string): void {
  if (el.textContent !== text) el.textContent = text;
}

/**
 * Runs `action` as soon as a finger or the mouse button goes down. Browsers send no
 * click for a second finger, so waiting for one would lose taps made while another
 * finger holds the floor. Keyboard and assistive technology still arrive as clicks.
 *
 * A pressed element does not keep the focus: with the next key of the keyboard, a step to
 * the left, the browser would draw a ring around it, and that looks like a hint.
 */
export function onPress(el: HTMLElement, action: () => void): void {
  let pressed = false;
  /** The focus that comes next may only be the echo of a press. */
  let byHand = false;
  el.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    pressed = byHand = true;
    action();
  });
  el.addEventListener('focus', () => {
    if (byHand && !el.matches(':focus-visible')) el.blur();
    byHand = false;
  });
  el.addEventListener('click', (e) => {
    // Keyboard clicks have detail 0; any other click right after a press is its echo.
    const echo = pressed && e.detail !== 0;
    pressed = false;
    if (!echo) action();
  });
}

/**
 * Keeps controls switched off until the player has stopped tapping and typing for
 * `pauseMs`. `inert` also covers a press that starts before and ends after the switch.
 */
export function lockUntilQuiet(el: HTMLElement, pauseMs: number): void {
  const listeners = new AbortController();
  let timer = 0;
  const wait = (): void => {
    clearTimeout(timer);
    timer = window.setTimeout(() => {
      el.inert = false;
      listeners.abort();
    }, pauseMs);
  };
  el.inert = true;
  for (const type of ['pointerdown', 'pointerup', 'keydown', 'keyup'] as const) {
    window.addEventListener(type, wait, { capture: true, signal: listeners.signal });
  }
  wait();
}

/** Drops the click of a press that began before this call, i.e. on the previous screen. */
export function ignoreOngoingPress(signal: AbortSignal): void {
  const begun = new Set<number>();
  let staleAt = -Infinity;
  const options = { capture: true, signal };
  window.addEventListener('pointerdown', (e) => begun.add(e.pointerId), options);
  window.addEventListener('pointerup', (e) => { if (!begun.delete(e.pointerId)) staleAt = e.timeStamp; }, options);
  window.addEventListener(
    'click',
    (e) => {
      // The click follows its pointerup at once; the margin covers slow touch devices.
      if (e.detail === 0 || e.timeStamp - staleAt > 400) return;
      e.preventDefault();
      e.stopImmediatePropagation();
    },
    options,
  );
}
