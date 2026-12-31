import { h, setText } from './dom';
import type { Sound } from './sound';
import { soundSwitch, type SoundMode } from './volume';
import './pause.css';

export interface BreakOptions {
  /** What there is to see on the cover: somebody on a break, and nothing of the night. */
  readonly picture: () => HTMLElement;
  /** The play screen. In a break all of it goes under the cover, out of reach of eyes, selection and screen readers. */
  readonly screen: () => HTMLElement;
  /** Class of the part the small menu opens in once the breaks are used up: over the scene, so the lamps and the keys stay in reach. */
  readonly over: string;
  readonly rules: { readonly perNight: number; readonly countdownSeconds: number };
  readonly sound: Pick<Sound, 'play'>;
  readonly soundMode: () => SoundMode;
  readonly onSoundMode: (mode: SoundMode) => void;
  /** What quitting right now costs, in plain words. */
  readonly quitWarning: () => string;
  readonly onQuit: () => void;
  /** The cover is about to be laid: the world has to stand still from here... */
  readonly onStop: () => void;
  /** ...until it has been lifted again. */
  readonly onGo: () => void;
  /** The question whether to quit is up, over a night that may still be running. */
  readonly onAsk: () => void;
}

export interface Breaks {
  /** The button for the top bar. */
  readonly button: HTMLElement;
  /** The cover is down, counting included: the night stands still. */
  readonly covered: boolean;
  /** The page has gone out of sight, or has stood still. Returns whether the night stands still; if not, no break was left. */
  leavePage(): boolean;
  /** Takes the keys that belong to a break. Returns whether the night must not see this one. */
  key(e: KeyboardEvent): boolean;
  /** The sound was changed somewhere else. */
  refreshSound(): void;
  /** The night may have gone on under the question whether to quit. */
  refreshPrice(): void;
  /** The night is over: nothing to pause or quit any more. */
  close(): void;
}

const partsOf = (el: HTMLElement): HTMLElement[] => Array.from(el.children) as HTMLElement[];

function pauseIcon(): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = '<path d="M8 5v14M16 5v14"/>';
  return svg;
}

function gameButton(kind: string, label: string, onClick: (e: MouseEvent) => void): HTMLButtonElement {
  const el = h('button', { type: 'button', class: `gbtn ${kind}`.trim() }, label);
  el.addEventListener('click', onClick);
  return el;
}

/**
 * Breaks and quitting, the same in every night that is played alone
 * (docs/game-design-faz-7.md §2). Breaks are counted here and nowhere else, so they last
 * as long as the night does: a reload is not a break, it is walking out.
 */
export function createBreaks(options: BreakOptions): Breaks {
  const { picture, screen, over: place, rules, sound, soundMode, onSoundMode, quitWarning, onQuit, onStop, onGo, onAsk } = options;
  let left = rules.perNight;
  let cover: HTMLElement | null = null;
  let behind: readonly HTMLElement[] = [];
  let menu: HTMLElement | null = null;
  let question: { readonly dialog: HTMLDialogElement; readonly text: HTMLElement } | null = null;
  /** Holds the sound switch of whatever is open. */
  let soundSlot: HTMLElement | null = null;
  let countdown = 0;
  let counting = false;
  let over = false;
  /** What had the focus before the menu. */
  let before: HTMLElement | null = null;

  const button = h('button', { type: 'button', class: 'mute hud__pause' }, pauseIcon());
  button.addEventListener('click', (e) => {
    // A click leaves the focus here, and the next Enter in the night would open this again.
    if (e.detail !== 0) button.blur();
    open();
  });
  labelButton();

  function labelButton(): void {
    button.setAttribute('aria-label', left > 0 ? 'Mola ver' : 'Gece menüsü');
  }

  // --- Open and close --------------------------------------------------------

  function open(): void {
    if (over || cover) return;
    if (menu) closeMenu();
    else if (left > 0) startBreak('');
    else openMenu();
  }

  function startBreak(reason: string): void {
    left -= 1;
    labelButton();
    onStop();
    cover = h('section', { class: 'break', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Mola', tabindex: '-1' });
    behind = partsOf(screen());
    for (const el of behind) {
      el.inert = true;
      el.classList.add('is-away');
    }
    screen().append(cover);
    showBreak(reason);
    sound.play('pause');
  }

  function showBreak(reason = ''): void {
    const go = gameButton('gbtn--primary gbtn--big', 'Devam et', count);
    cover!.replaceChildren(
      h(
        'div',
        { class: 'break__body' },
        picture(),
        h('h2', { class: 'break__title' }, 'Mola'),
        h('p', { class: 'break__line' }, reason || 'Gece durdu, seni bekliyor.'),
        h('p', { class: 'break__left' }, left > 0 ? `Bu gece ${left} mola hakkın kaldı.` : 'Bu gece başka mola hakkın kalmadı.'),
        go,
        newSoundSlot(),
        gameButton('gbtn--danger', 'Nöbeti bırak', ask),
      ),
    );
    go.focus();
  }

  /** The cover only goes once the count is through: a break is no time to study the screen. */
  function count(): void {
    if (!cover || counting) return;
    counting = true;
    soundSlot = null;
    // Said once per number, because it changes. With the focus on it, it would be said twice.
    const number = h('p', { class: 'break__count', 'aria-live': 'assertive' });
    cover.replaceChildren(number);
    cover.focus();
    const step = (n: number): void => {
      if (n === 0) return lift();
      number.replaceChildren(h('span', {}, String(n)));
      sound.play('tick');
      countdown = window.setTimeout(() => step(n - 1), 1000);
    };
    step(rules.countdownSeconds);
  }

  function lift(): void {
    clearTimeout(countdown);
    counting = false;
    cover?.remove();
    cover = null;
    soundSlot = null;
    for (const el of behind) {
      el.inert = false;
      el.classList.remove('is-away');
    }
    // Not back to the pause button: the next Space or Enter there would spend another break.
    screen().focus({ preventScroll: true });
    sound.play('resume');
    onGo();
  }

  /** No break is left. This one stops nothing: without it, closing the tab would be the only way out. */
  function openMenu(): void {
    before = document.activeElement as HTMLElement | null;
    const close = gameButton('', 'Kapat', closeMenu);
    menu = h(
      'section',
      { class: 'night-menu', role: 'dialog', 'aria-label': 'Gece menüsü' },
      h('p', {}, 'Mola hakkın bitti; gece işliyor.'),
      newSoundSlot(),
      h('div', { class: 'night-menu__row' }, gameButton('gbtn--danger', 'Nöbeti bırak', ask), close),
    );
    const home = partsOf(screen()).find((el) => el.classList.contains(place)) ?? screen();
    home.classList.add('has-night-menu');
    home.append(menu);
    close.focus();
  }

  function closeMenu(): void {
    if (!menu) return;
    menu.parentElement?.classList.remove('has-night-menu');
    menu.remove();
    menu = null;
    soundSlot = null;
    if (before?.isConnected) before.focus({ preventScroll: true });
    before = null;
  }

  // --- Quitting --------------------------------------------------------------

  function ask(e: MouseEvent): void {
    if (question) return;
    onAsk();
    const asked = e.currentTarget as HTMLElement;
    const text = h('p', {}, quitWarning());
    const title = h('h2', { class: 'sheet__title' }, 'Nöbeti bırakıyor musun?');
    const quit = gameButton('gbtn--danger', 'Bırak', () => {
      close();
      onQuit();
    });
    const stay = gameButton('gbtn--primary', 'Nöbete dön', () => {
      closeQuestion();
      if (cover) count();
      else closeMenu();
    });
    const dialog = h('dialog', { class: 'sheet quit', 'aria-label': 'Nöbeti bırakıyor musun?' }, h('div', { class: 'sheet__body' }, title, text, h('div', { class: 'quit__row' }, quit, stay)));
    // Escape and a click beside it only take the question back.
    dialog.addEventListener('close', () => {
      dialog.remove();
      if (question?.dialog !== dialog) return;
      question = null;
      // By itself the browser does not: in Safari a clicked button never had the focus.
      asked.focus();
    });
    dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
    document.body.append(dialog);
    question = { dialog, text };
    dialog.showModal();
    stay.focus();
  }

  function closeQuestion(): void {
    const open = question;
    question = null;
    open?.dialog.close();
    // The close event comes a moment later, too late for a screen that changes now
    open?.dialog.remove();
  }

  // --- Sound -----------------------------------------------------------------

  function newSoundSlot(): HTMLElement {
    soundSlot = h('div', { class: 'break__sound' }, ...soundParts());
    return soundSlot;
  }

  const soundParts = (): HTMLElement[] => [
    h('span', { 'aria-hidden': 'true' }, 'Ses'),
    soundSwitch(soundMode(), (mode) => {
      onSoundMode(mode);
      // Lets the player hear how loud that is.
      sound.play('press');
    }),
  ];

  // --- From outside ----------------------------------------------------------

  function close(): void {
    over = true;
    clearTimeout(countdown);
    closeQuestion();
    closeMenu();
  }

  return {
    button,
    get covered() {
      return cover !== null;
    },
    leavePage() {
      if (over) return false;
      if (cover) {
        // Nothing has been seen yet, so this is still the same break.
        if (counting) {
          clearTimeout(countdown);
          counting = false;
          showBreak();
        }
        return true;
      }
      if (left === 0) return false;
      startBreak('Ekrandan ayrıldın, mola kendiliğinden başladı.');
      return true;
    },
    key(e) {
      if (over) return false;
      // The browser closes the question on Escape by itself.
      if (question) return true;
      const wanted = e.key === 'Escape' || e.key === 'p' || e.key === 'P';
      if (!cover) {
        if (!wanted) return false;
        if (!e.repeat) open();
        return true;
      }
      // Enter on a button presses that button.
      const onButton = e.target instanceof Element && e.target.closest('button') !== null;
      if (!counting && !e.repeat && (wanted || (e.key === 'Enter' && !onButton))) count();
      return true;
    },
    refreshSound() {
      soundSlot?.replaceChildren(...soundParts());
    },
    refreshPrice() {
      if (question) setText(question.text, quitWarning());
    },
    close,
  };
}
