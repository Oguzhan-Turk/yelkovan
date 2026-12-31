import { FENER_STORY } from '../content/fener-story';
import type { Setting, Surprise } from '../engine';
import type { EarnedBadge } from '../meta/badges';
import { MAX_LINE_LENGTH } from '../meta/challenge';
import type { Outfit } from '../meta/wardrobe';
import { LAST_NIGHT, WEATHER, storyLabel, type StoryEntry } from '../meta/story';
import type { StoryState } from '../meta/story-state';
import { surprisesOf } from '../settings';
import { newBadgeRow } from './badge-case';
import { h, lockUntilQuiet } from './dom';
import { conditionIcon, backdrop } from './parts';
import type { SceneArt } from './scene/art';
import { keeperPage, logbook, type StoryPage } from './story-pages';
import './story.css';

/** Screens after a night wait for a pause this long, so the last frantic keys turn no pages. */
const QUIET_MS = 700;
/** Milliseconds per letter when the player's own hand is writing. */
const WRITING_MS = 26;
/** How long a turned page takes to be gone; the same as in the stylesheet. */
const LEAVING_MS = 340;

const isCalm = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** What every story screen stands on. */
export interface Backdrop extends Outfit {
  readonly art: SceneArt;
  /** 0 midnight, 1 sunrise. */
  readonly progress: number;
}

const picture = ({ art, progress, ...outfit }: Backdrop): HTMLElement =>
  h('div', { class: 'tale__sea', 'aria-hidden': 'true' }, backdrop(art, outfit, progress, 'tale__picture'));

/** Every story screen: the sea behind, and the island's wood and brass for whatever lies on it. */
const taleScreen = (backdrop: Backdrop, kind: string, ...children: HTMLElement[]): HTMLElement =>
  h('main', { class: `screen tale ${kind}`.trim(), 'data-place': 'lighthouse' }, picture(backdrop), ...children);

/** A button of the kit. `kind`: '', 'gbtn--primary' or 'gbtn--quiet'. */
function key(kind: string, label: string, onClick: () => void): HTMLButtonElement {
  const el = h('button', { type: 'button', class: `gbtn ${kind}`.trim() }, label);
  el.addEventListener('click', onClick);
  return el;
}

/** The wooden board that papers lie on, with the keys along its lower edge. */
const BOARD = 'tale__body plate tale__board';

/** Holds a sheet to the board. */
const clip = (): HTMLElement => h('span', { class: 'tale__clip', 'aria-hidden': 'true' });

/** Puts a text on screen letter by letter. Whoever listens gets all of it at once. Returns a way to finish early. */
function write(el: HTMLElement, text: string): () => void {
  if (isCalm()) {
    el.textContent = text;
    return () => {};
  }
  const visible = h('span', { 'aria-hidden': 'true' });
  // Holds the room the whole line will take, so nothing jumps while it is written
  const rest = h('span', { class: 'writing__rest', 'aria-hidden': 'true' }, text);
  el.replaceChildren(h('span', { class: 'visually-hidden' }, text), visible, rest);
  let at = 0;
  const timer = window.setInterval(() => {
    at += 1;
    visible.textContent = text.slice(0, at);
    rest.textContent = text.slice(at);
    if (at >= text.length || !el.isConnected) clearInterval(timer);
  }, WRITING_MS);
  return () => {
    clearInterval(timer);
    el.textContent = text;
  };
}

const paragraphs = (texts: readonly string[]): HTMLElement[] => texts.map((t) => h('p', {}, t));

/** One sheet of paper. `onWrite` gets the element of a line that should write itself. */
function sheet(page: StoryPage, onWrite?: (el: HTMLElement, text: string) => void): HTMLElement {
  switch (page.kind) {
    case 'prose':
      return h('article', { class: 'paper paper--prose' }, ...page.paragraphs.map((t, i) =>
        h('p', i === page.paragraphs.length - 1 && i > 0 ? { class: 'is-new' } : {}, t)));
    case 'notes':
      return h('article', { class: 'paper paper--notes' }, h('ul', {}, ...page.notes.map((t) => h('li', {}, t))));
    case 'found': {
      const { heading, paragraphs: texts, aside } = page.page;
      return h('article', { class: 'paper paper--found' }, h('h2', {}, heading), ...paragraphs(texts), ...(aside ? [h('p', { class: 'paper__aside' }, aside)] : []));
    }
    case 'letter':
      return h(
        'article',
        { class: 'paper paper--letter' },
        h('h2', {}, page.letter.from),
        ...paragraphs(page.letter.paragraphs),
        h('p', { class: 'paper__signature' }, page.letter.signature),
      );
    case 'inherited':
      return h('article', { class: 'paper paper--slip' }, h('h2', {}, page.heading), h('p', { class: 'paper__line' }, page.body), h('p', { class: 'paper__signature' }, page.signed));
    case 'own': {
      const line = h('p', { class: 'paper__own' }, page.line);
      onWrite?.(line, page.line);
      return h('article', { class: 'paper paper--own' }, line);
    }
  }
}

export interface Choice {
  readonly label: string;
  readonly onPick: () => void;
}

export interface ReaderOptions {
  /** Above the page, small: where in the story this is. */
  readonly label?: string;
  /** What the last page leads to. The first one answers to Enter and skipping. */
  readonly choices: readonly [Choice, ...Choice[]];
  readonly badges?: readonly EarnedBadge[];
  /** Follows straight on a night. */
  readonly afterNight?: boolean;
}

interface Sheet {
  readonly page: StoryPage;
  readonly el: HTMLElement;
}

/** The opening is told on one sheet that fills up; everything else has a sheet of its own. */
const isNewSheet = (page: StoryPage, before: StoryPage): boolean => page.kind !== 'prose' || before.kind !== 'prose';

/** Forwards the sheet on top is drawn away and shows the next one; backwards it is laid on top again. */
function turnSheet(stack: HTMLElement, el: HTMLElement, page: StoryPage, { page: before, el: old }: Sheet, turn: 'on' | 'back'): void {
  if (!isNewSheet(page, before)) return;
  if (turn === 'back') return el.classList.add('is-returning');
  old.classList.remove('is-returning');
  old.classList.add('is-leaving');
  old.inert = true;
  // It must never stay on top of what is to be read, whatever becomes of its animation
  window.setTimeout(() => old.remove(), LEAVING_MS);
  stack.append(old);
}

/** Turns through pages: Enter, space or a tap goes on, back is always possible, and so is leaving. */
export function showPages(root: HTMLElement, backdrop: Backdrop, pages: readonly StoryPage[], { label, choices, badges = [], afterNight = false }: ReaderOptions): () => void {
  const listeners = new AbortController();
  let index = 0;
  let finishWriting: (() => void) | null = null;
  /** Lines that have written themselves once do not do it again. */
  let written = false;
  /** The sheet that is lying there now. */
  let shown: Sheet | null = null;

  const holder = h('div', { class: 'tale__page' });
  const back = key('gbtn--quiet tale__back', 'Geri', backward);
  const skip = key('gbtn--quiet tale__skip', 'Geç', () => {
    index = pages.length - 1;
    written = true;
    show('on');
  });
  const next = key('gbtn--primary', 'Devam', forward);
  const last = choices.map(({ label: text, onPick }, i) => key(i === 0 ? 'gbtn--primary' : 'gbtn--quiet', text, onPick));
  const nav = h('nav', { class: 'tale__nav', 'aria-label': 'Sayfalar' });
  const heading = h('p', { class: 'tale__label', tabindex: '-1' }, label ?? '');

  /** `turn`: which way the page before was left; the first one simply lies there. */
  function show(turn: 'on' | 'back' | null): void {
    const atEnd = index === pages.length - 1;
    finishWriting = null;
    const page = sheet(pages[index]!, (el, text) => {
      if (written) return;
      written = true;
      const finish = write(el, text);
      finishWriting = () => {
        finish();
        finishWriting = null;
      };
      window.setTimeout(() => { finishWriting = null; }, text.length * WRITING_MS + 100);
    });
    const current = pages[index]!;
    const under = pages.slice(index + 1).filter((p, i) => isNewSheet(p, pages[index + i]!)).length;
    const stack = h('div', { class: 'tale__stack', 'data-under': String(Math.min(under, 2)) }, page, clip());
    if (shown && turn && !isCalm()) turnSheet(stack, page, current, shown, turn);
    shown = { page: current, el: page };
    holder.replaceChildren(stack, ...(current.kind === 'notes' ? [h('p', { class: 'tale__hint' }, current.hint)] : []), ...(atEnd ? newBadgeRow(badges) : []));
    back.hidden = index === 0;
    nav.replaceChildren(...(atEnd ? [back, ...last] : [back, next, skip]));
    nav.classList.toggle('is-end', atEnd);
    window.scrollTo(0, 0);
    // The label is what a screen reader lands on; the page follows it.
    page.tabIndex = -1;
    page.focus({ preventScroll: true });
  }

  function forward(): void {
    // A first tap lets the line finish; only the next one turns the page.
    if (finishWriting) return finishWriting();
    if (index < pages.length - 1) {
      index += 1;
      show('on');
    }
  }
  function backward(): void {
    if (index === 0) return;
    index -= 1;
    show('back');
  }

  /** By key or by a tap on the sheet: through the button that does the same, so it also sounds the same. */
  function goOn(): void {
    if (finishWriting || index === pages.length - 1) forward();
    else next.click();
  }

  const main = taleScreen(backdrop, '', h('div', { class: BOARD }, ...(label ? [heading] : []), holder, nav));
  // A tap anywhere on the sheet turns it. On the last one only the buttons decide.
  holder.addEventListener('click', () => { if (!nav.inert) goOn(); });
  window.addEventListener(
    'keydown',
    (e) => {
      if (nav.inert || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      const onButton = e.target instanceof Element && e.target.closest('button');
      if (e.key === 'ArrowRight') goOn();
      else if (e.key === 'ArrowLeft' || e.key === 'Backspace') {
        if (index > 0) back.click();
      }
      else if ((e.key === 'Enter' || e.key === ' ') && !onButton) {
        e.preventDefault();
        if (index === pages.length - 1 && !finishWriting) last[0]!.click();
        else goOn();
      }
    },
    { signal: listeners.signal },
  );
  root.replaceChildren(main);
  show(null);
  if (afterNight) lockUntilQuiet(nav, QUIET_MS);
  return () => listeners.abort();
}

/** Enter presses this button, wherever the focus is not on one of its own. */
function onEnter(button: HTMLElement, isReady: () => boolean = () => true): () => void {
  const listeners = new AbortController();
  window.addEventListener(
    'keydown',
    (e) => {
      if (!isReady() || e.key !== 'Enter' || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.target instanceof Element && e.target.closest('button, input, textarea')) return;
      button.click();
    },
    { signal: listeners.signal },
  );
  return () => listeners.abort();
}

/** A surprise of the night, on the same ticket as on the home screen. */
const weatherTicket = (setting: Setting, { kind, name, announcement }: Surprise): HTMLElement =>
  h(
    'li',
    {},
    h(
      'div',
      { class: 'ticket ticket--weather' },
      h('span', { class: 'ticket__stub' }, conditionIcon(setting, kind)),
      h('div', { class: 'ticket__text' }, h('h2', {}, name), h('p', {}, announcement)),
    ),
  );

/** Before a night: where we are, what kind of evening it is, and the weather. */
export function showEvening(
  root: HTMLElement,
  backdrop: Backdrop,
  setting: Setting,
  entry: StoryEntry,
  { isCalm: calmed, onStart, onLater }: {
    /** The player has asked for a calmer sea tonight. */
    readonly isCalm: boolean;
    readonly onStart: () => void;
    readonly onLater: () => void;
  },
): () => void {
  const { night } = entry;
  const weather = surprisesOf(setting, night.weather.map((w) => WEATHER[w]));
  const start = key('gbtn--primary gbtn--big', 'Nöbete başla', onStart);
  const later = key('gbtn--quiet', 'Sonra', onLater);
  const title = h('h1', { tabindex: '-1' }, night.title);
  root.replaceChildren(
    taleScreen(
      backdrop,
      'tale--evening',
      h(
        'div',
        { class: BOARD },
        h(
          'div',
          { class: 'tale__stack', 'data-under': '1' },
          h(
            'article',
            { class: 'paper paper--evening' },
            h('p', { class: 'tale__label' }, storyLabel(entry)),
            title,
            h('p', { class: 'tale__evening' }, night.evening),
            ...(calmed ? [h('p', { class: 'tale__calm' }, 'Deniz bu gece biraz daha sakin.')] : []),
          ),
          clip(),
        ),
        ...(weather.length ? [h('ul', { class: 'tale__weather' }, ...weather.map((w) => weatherTicket(setting, w)))] : []),
        h('nav', { class: 'tale__nav is-end' }, start, later),
      ),
    ),
  );
  title.focus({ preventScroll: true });
  return onEnter(start);
}

/** The light went out. Nothing is lost but the night itself. */
export function showLightOut(
  root: HTMLElement,
  backdrop: Backdrop,
  { entry, fooled, blind, calm, onAgain, onHome }: {
    readonly entry: StoryEntry;
    /** Whose words did it, if anybody's. */
    readonly fooled: string | null;
    /** How often the keeper was right before there was anything to see, if ever. */
    readonly blind: string | null;
    /** Whether the sea may be asked to calm down, or already does. */
    readonly calm: 'no' | 'offered' | 'accepted';
    /** `accepted`: the offer was just taken. */
    readonly onAgain: (accepted: boolean) => void;
    readonly onHome: () => void;
  },
): () => void {
  const again = key('gbtn--primary', 'Bu geceyi yeniden yaşa', () => onAgain(false));
  const home = key('gbtn--quiet', 'Sonra', onHome);
  const gentle = key('', 'Olsun, biraz sakinlesin', () => onAgain(true));
  const nav = h('nav', { class: 'tale__nav is-end' }, again, home);
  const offer = h('section', { class: 'paper tale__offer' }, h('p', {}, 'Deniz bu gece biraz insaflı olsun mu? Işık her söndüğünde biraz daha durulur.'), gentle);
  const line = h('h1', { tabindex: '-1', class: 'tale__out' }, FENER_STORY.ownLog.failed);
  root.replaceChildren(
    taleScreen(
      backdrop,
      'tale--out',
      h(
        'div',
        { class: 'tale__body' },
        h('p', { class: 'tale__label' }, storyLabel(entry)),
        line,
        ...[blind, fooled].filter((l) => l !== null).map((l) => h('p', { class: 'tale__calm' }, l)),
        ...(calm === 'accepted' ? [h('p', { class: 'tale__calm' }, 'Deniz biraz daha duruldu.')] : []),
        h('div', { class: 'plate tale__board' }, ...(calm === 'offered' ? [offer] : []), nav),
      ),
    ),
  );
  lockUntilQuiet(nav, QUIET_MS);
  lockUntilQuiet(offer, QUIET_MS);
  line.focus({ preventScroll: true });
  return onEnter(again, () => !nav.inert);
}

/** 03:17, once more. This time there is a button. */
export function showRadio(root: HTMLElement, backdrop: Backdrop, { onAnswer, onDone }: { readonly onAnswer: () => void; readonly onDone: () => void }): () => void {
  const { incoming, button, reply, after } = FENER_STORY.ending.ritual;
  const answer = h('button', { type: 'button', class: 'gbtn gbtn--big radio__key' }, h('span', { class: 'radio__lamp', 'aria-hidden': 'true' }), button);
  const said = h('div', { class: 'radio__reply', 'aria-live': 'polite' });
  const nav = h('nav', { class: 'tale__nav is-end' }, answer);
  let answered = false;
  const timers: number[] = [];
  answer.addEventListener('click', () => {
    if (answered) return;
    answered = true;
    onAnswer();
    answer.classList.add('is-on', 'is-down');
    // Not `disabled`: that would drop the focus while the answer is being written
    answer.setAttribute('aria-disabled', 'true');
    const line = h('p', { class: 'radio__line radio__line--own' });
    said.append(line);
    write(line, reply);
    const pause = isCalm() ? 0 : reply.length * WRITING_MS;
    timers.push(window.setTimeout(() => said.append(h('p', { class: 'radio__after is-new' }, after)), pause + 1100));
    timers.push(window.setTimeout(() => {
      const go = key('gbtn--primary is-new', 'Devam', onDone);
      nav.replaceChildren(go);
      go.focus({ preventScroll: true });
    }, pause + 2600));
  });
  root.replaceChildren(
    taleScreen(backdrop, 'tale--radio', h('div', { class: 'tale__body' }, h('div', { class: 'radio' }, h('p', { class: 'radio__line' }, incoming), said), nav)),
  );
  answer.focus({ preventScroll: true });
  return () => timers.forEach(clearTimeout);
}

/** The keyboard of a phone covers the lower part of the page: `el` moves up until it can be reached. */
function keepAboveKeyboard(main: HTMLElement, el: HTMLElement): () => void {
  const seen = window.visualViewport;
  if (!seen) return () => {};
  const listeners = new AbortController();
  const fit = (): void => {
    // A page that is zoomed in shows less as well, and is where the player wants it
    if (seen.scale > 1.01) return;
    const covered = Math.max(0, window.innerHeight - seen.height);
    main.style.paddingBottom = covered > 0 ? `${covered + 16}px` : '';
    const below = el.getBoundingClientRect().bottom + 14 - (seen.offsetTop + seen.height);
    if (covered > 0 && below > 0) window.scrollBy(0, below);
  };
  seen.addEventListener('resize', fit, { signal: listeners.signal });
  fit();
  return () => listeners.abort();
}

/** The last line of the logbook. Also used to change it later. */
export function showLastLine(root: HTMLElement, backdrop: Backdrop, current: string | null, { onSave, onCancel }: {
  /** Gets what was typed, also when that is nothing. */
  readonly onSave: (line: string) => void;
  /** null: there is no way around it. */
  readonly onCancel: (() => void) | null;
}): () => void {
  const { prompt, placeholder, save } = FENER_STORY.ending.lastLine;
  const input = h('textarea', { id: 'last-line', class: 'paper__input', rows: '4', maxlength: String(MAX_LINE_LENGTH), placeholder, autocomplete: 'off', enterkeyhint: 'done' });
  input.value = current ?? '';
  const count = h('span', { class: 'paper__count num', 'aria-hidden': 'true' });
  const tally = (): void => { count.textContent = `${[...input.value].length}/${MAX_LINE_LENGTH}`; };
  input.addEventListener('input', () => {
    // One line, however it is pasted
    if (/\n/.test(input.value)) input.value = input.value.replace(/\s*\n\s*/g, ' ');
    tally();
  });
  input.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.isComposing) return;
    e.preventDefault();
    submit.click();
  });
  tally();
  const submit = h('button', { type: 'submit', class: 'gbtn gbtn--primary' }, save);
  const nav = h('nav', { class: 'tale__nav is-end' }, submit, ...(onCancel ? [key('gbtn--quiet', 'Vazgeç', onCancel)] : []));
  const form = h(
    'form',
    { class: BOARD },
    h('div', { class: 'tale__stack', 'data-under': '0' }, h('article', { class: 'paper paper--own paper--write' }, h('label', { for: 'last-line' }, prompt), input, count), clip()),
    nav,
  );
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    onSave(input.value);
  });
  const main = taleScreen(backdrop, 'tale--write', form);
  root.replaceChildren(main);
  const stop = keepAboveKeyboard(main, nav);
  input.focus();
  return stop;
}

/** The last words, and what they open. */
export function showClosing(root: HTMLElement, backdrop: Backdrop, badges: readonly EarnedBadge[], onDone: () => void): () => void {
  const { closing, unlocked } = FENER_STORY.ending;
  const go = key('gbtn--primary', 'Devam', onDone);
  const lines = closing.map((line, i) => h('p', { class: 'closing__line', style: `--turn: ${i}`, tabindex: '-1' }, line));
  root.replaceChildren(
    taleScreen(
      backdrop,
      'tale--closing',
      h(
        'div',
        { class: 'tale__body' },
        ...lines,
        h('p', { class: 'closing__unlocked', style: `--turn: ${closing.length}` }, unlocked),
        ...newBadgeRow(badges),
        h('nav', { class: 'tale__nav is-end' }, go),
      ),
    ),
  );
  lines[0]!.focus({ preventScroll: true });
  return onEnter(go);
}

export interface LogbookActions {
  readonly onHome: () => void;
  readonly onEnding: () => void;
  readonly onEditLine: () => void;
}

/** Everything lived so far, one night after the other. */
export function showLogbook(root: HTMLElement, backdrop: Backdrop, story: StoryState, { onHome, onEnding, onEditLine }: LogbookActions): () => void {
  const listeners = new AbortController();
  const title = h('h1', { tabindex: '-1' }, 'Defter');
  const night = ({ n, chapter, pages }: ReturnType<typeof logbook>[number]): HTMLElement[] => [
    ...(chapter ? [h('h2', { class: 'book__chapter' }, chapter)] : []),
    h('section', { class: 'book__night', 'aria-label': `${n}. gece` }, ...pages.map((page) => sheet(page))),
  ];
  const { ending } = FENER_STORY;
  root.replaceChildren(
    taleScreen(
      backdrop,
      'book',
      h(
        'div',
        { class: 'tale__body' },
        h(
          'div',
          { class: 'book__cover' },
          title,
          h(
            'div',
            { class: 'book__leaf' },
            ...(story.inherited ? [sheet(keeperPage(story.inherited))] : []),
            ...(story.logs.length === 0 ? [h('p', { class: 'book__empty' }, 'İlk sayfa seni bekliyor.')] : []),
            ...logbook(story).flatMap(night),
            ...(story.logs.length >= LAST_NIGHT && story.ended
              ? [
                  h('section', { class: 'book__night' }, sheet({ kind: 'letter', letter: FENER_STORY.chapters.at(-1)!.letter })),
                  key('gbtn--quiet', 'O sabahı yeniden yaşa', onEnding),
                  ...(story.lastLine
                    ? [h('section', { class: 'book__night book__last' }, sheet({ kind: 'own', line: story.lastLine }), key('gbtn--quiet', 'Satırı değiştir', onEditLine))]
                    : [key('gbtn--quiet', ending.lastLine.save, onEditLine)]),
                ]
              : []),
            ...(story.received.length
              ? [h('h2', { class: 'book__chapter' }, 'Gelen notlar'), ...story.received.map((note) => sheet(keeperPage(note)))]
              : []),
          ),
        ),
        h('nav', { class: 'tale__nav is-end' }, key('', 'Defteri kapat', onHome)),
      ),
    ),
  );
  title.focus({ preventScroll: true });
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !e.repeat) onHome(); }, { signal: listeners.signal });
  return () => listeners.abort();
}
