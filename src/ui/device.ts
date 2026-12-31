import { ACTIONS, type Action, type Setting } from '../engine';
import './device.css';
import { h, onPress, setText } from './dom';
import { actionName } from './format';
import { LISTEN, STATION_ICONS, actionPaths, icon } from './icons';

/** Lamps, the fuse and the seconds all turn red below this share of the time. */
const URGENT = 0.35;
/** How long an answer stays stamped on the screen. */
const STAMP_MS = 600;
/** How long news takes the place of the source while an alarm is on the screen. */
const NOTE_MS = 2600;
/** How long a station's last word stays, and what comes before it where no stamp was seen. */
const REPLY_MS = 1500;
const RESULT_MS = 1100;
const NEW_BADGE_MS = 8000;
/** Sizes of the alarm text to try, largest first: most lines are short, a few are not. */
const SHRINK = [1, 0.92, 0.85, 0.78, 0.72, 0.66] as const;
/** What must stay free under the text, for the candle. */
const FOOT_PX = 7;
/** The verdicts. */
export const STAMPS = { right: 'TUTTU', sawThrough: 'BLÖFÜ GÖRDÜN', blind: 'GÖZÜ KAPALI', fooled: 'LAFA KANDIN', wrong: 'DOĞRUSU' } as const;
const LOCKED = 'sonra açılır';
const LOOKING = 'Bakıyorsun…';
const PADLOCK = ['M5.5 11h13v9.5h-13z', 'M8 11V8a4 4 0 0 1 8 0v3'];
/** Drawn at the foot of the resting screen, twice over so it can run on: a heartbeat and the sea. */
const RESTING = {
  pulse: ['M0 14h38l5-9 7 17 6-12 3 4h61', 'M120 14h38l5-9 7 17 6-12 3 4h61'],
  waves: ['M0 14q15-10 30 0t30 0 30 0 30 0', 'M120 14q15-10 30 0t30 0 30 0 30 0'],
};

/** An alarm as the screen shows it. */
export interface AlarmView {
  /** Tells one alarm from the next. */
  readonly id: number;
  readonly station: string;
  readonly source: string;
  /** What the station says; null where it says nothing. Never highlighted: it is not to be trusted. */
  readonly say: string | null;
  /** What there is to see. */
  readonly text: string;
  /** Not yet, though: the watchkeeper is still looking, and until then `text` is nowhere on the page. */
  readonly looking?: boolean;
  /** The part of `text` to highlight, if it is given away. */
  readonly clue: readonly [start: number, end: number] | null;
  /** A remark of the device's own, under everything. */
  readonly detail?: string;
  readonly chain: boolean;
  /** Somebody is calling; not a failure. */
  readonly call?: boolean;
  /** Our part of a shared chain is done, and we have to stay. */
  readonly held?: boolean;
}

/** Time an alarm has left and had in the first place, in the same unit. */
export interface Fuse {
  readonly left: number;
  readonly lasts: number;
}

export interface Blind {
  readonly heading: string;
  readonly line: string;
}

export interface DeviceOptions {
  readonly onStation: (id: string) => void;
  readonly onAction: (action: Action) => void;
}

/**
 * What the watchkeeper holds: six lamps, a screen and four keys. The same everywhere; the
 * stylesheet dresses it for the place (`data-place` of the screen around it). It knows
 * nothing of rules or rooms: whoever uses it says what to show.
 */
export function createDevice(setting: Setting, { onStation, onAction }: DeviceOptions) {
  // --- Lamps ---------------------------------------------------------------

  const lamps = setting.room.stations.map(({ id, name, color }) => {
    const ring = ringSvg();
    const el = h(
      'button',
      { type: 'button', class: 'chip', style: `--tint: ${color}`, title: name, 'aria-label': name },
      h('span', { class: 'chip__lamp' }, ring, icon(STATION_ICONS[id] ?? [])),
    );
    onPress(el, () => onStation(id));
    return { id, name, el, ring, label: name, left: -1 };
  });
  const strip = h('div', { class: 'queue', role: 'group', 'aria-label': 'İstasyonlar' }, ...lamps.map((l) => l.el));
  const blindHead = h('strong');
  const blindLine = h('span');
  const blind = h('div', { class: 'queue queue--dark', hidden: true }, blindHead, blindLine);

  // --- Screen --------------------------------------------------------------

  /** What the device says while nothing is in front of the player. Stays readable for a screen reader at all times. */
  const message = h('p', { class: 'device__message' });
  const resting = h('div', { class: 'device__resting', 'aria-hidden': 'true' }, restingSvg('pulse'), restingSvg('waves'));

  const source = h('span', { class: 'alarm__source' });
  const note = h('span', { class: 'alarm__note', 'aria-hidden': 'true' });
  const chain = h('span', { class: 'alarm__chain' }, 'zincir');
  const time = h('span', { class: 'alarm__time num' });
  const fuse = h(
    'div',
    { class: 'alarm__fuse', 'aria-hidden': 'true' },
    h('i', { class: 'alarm__burn' }),
    h('i', { class: 'alarm__head-of-fuse' }, h('i', { class: 'alarm__spark' })),
  );
  const say = h('p', { class: 'alarm__say' });
  /** Stands where the fact is about to be. Nothing for a screen reader: it would only delay the fact. */
  const looking = h(
    'p', { class: 'alarm__looking', 'aria-hidden': 'true', hidden: true },
    ringSvg('alarm__ring'), h('i', { class: 'alarm__dots' }), LOOKING,
  );
  const text = h('p', { class: 'alarm__text' });
  const detail = h('p', { class: 'alarm__detail' });
  const words = h('div', { class: 'alarm__words', 'aria-live': 'polite' }, say, looking, text, detail);
  const alarm = h(
    'article',
    { class: 'alarm' },
    fuse,
    h('header', { class: 'alarm__head' }, source, note, chain, time),
    // Only the text is announced; the ticking time would drown everything else.
    words,
  );
  /** A station has the last word. A line of its own: a screen reader hears it after the result, and neither of them twice. */
  const reply = h('p', { class: 'device__reply', role: 'status' });
  /** The same words are in the status line, so this one is for the eyes only. */
  const stampMark = h('div', { class: 'device__stamp', 'aria-hidden': 'true' });
  const screen = h(
    'section',
    { class: 'panel', 'aria-label': 'Alarm paneli' },
    h('div', { class: 'device__glass' }, resting, message, reply, alarm, stampMark),
    h('i', { class: 'device__clip', 'aria-hidden': 'true' }),
  );

  // --- Keys ----------------------------------------------------------------

  const keys = new Map<Action, HTMLButtonElement>();
  const hints = new Map<Action, HTMLElement>();
  const labels = new Map<Action, HTMLElement>();
  const locked = new Set<Action>();
  ACTIONS.forEach((action, i) => {
    const hint = h('span', { class: 'action__hint' }, setting.words.hints[action]);
    const label = h('span', { class: 'action__label' }, setting.words.actions[action]);
    const key = h(
      'button',
      { type: 'button', class: 'action', 'data-action': action },
      icon(actionPaths(setting.id, action)),
      label,
      hint,
      icon(PADLOCK, 'icon action__lock'),
      h('kbd', { class: 'key keys-only', 'aria-hidden': 'true' }, String(i + 1)),
    );
    onPress(key, () => onAction(action));
    keys.set(action, key);
    hints.set(action, hint);
    labels.set(action, label);
  });
  const actions = h('nav', { class: 'actions is-idle', 'aria-label': 'Aksiyonlar' }, ...keys.values());

  const el = h(
    'div',
    { class: 'device', 'data-light': 'calm' },
    h('div', { class: 'device__trim', 'aria-hidden': 'true' }, h('i', { class: 'device__grille' }), h('i', { class: 'device__light' })),
    strip,
    blind,
    screen,
    actions,
  );

  // --- What it shows ---------------------------------------------------------

  let shown: AlarmView | null = null;
  /** Somebody is calling, and there is a key to listen with. */
  let listening = false;
  let stamping = false;
  let stampTimer = 0;
  let noteTimer = 0;
  let replyTimer = 0;
  let burnt = -1;

  /** Waving a call away would read wrong, so for as long as it is on the screen that key says what it does. */
  function listen(on: boolean): void {
    if (on === listening) return;
    listening = on;
    setText(labels.get('ignore')!, actionName(setting.words, 'ignore', on));
    keys.get('ignore')!.firstElementChild?.replaceWith(icon(on ? LISTEN : actionPaths(setting.id, 'ignore')));
    writeHint('ignore');
  }

  function writeHint(action: Action): void {
    const { hints: usual, listenHint } = setting.words;
    setText(hints.get(action)!, locked.has(action) ? LOCKED : listening && action === 'ignore' ? listenHint : usual[action]);
  }

  function paint(view: AlarmView): void {
    const { text: line, clue } = view;
    alarm.style.setProperty('--tint', setting.room.stations.find((s) => s.id === view.station)?.color ?? '');
    source.replaceChildren(icon(STATION_ICONS[view.station] ?? []), h('b', {}, view.source));
    chain.hidden = !view.chain;
    alarm.classList.toggle('is-call', view.call === true);
    alarm.classList.toggle('is-held', view.held === true);
    looking.hidden = view.looking !== true;
    if (view.looking) text.replaceChildren();
    else if (clue) text.replaceChildren(line.slice(0, clue[0]), h('mark', {}, line.slice(...clue)), line.slice(clue[1]));
    else text.replaceChildren(line);
    say.hidden = view.say === null;
    setText(say, view.say === null ? '' : quoted(view.say));
    setText(detail, view.detail ?? '');
  }

  function clear(): void {
    text.replaceChildren();
    looking.hidden = true;
    say.hidden = true;
    setText(say, '');
    setText(detail, '');
  }

  function sync(): void {
    el.classList.toggle('is-showing', shown !== null || stamping);
    // An answer that is still stamped is no alarm any more: the lamps are needed again.
    el.classList.toggle('is-open', shown !== null);
    screen.classList.toggle('has-alarm', shown !== null);
    actions.classList.toggle('is-idle', shown === null);
  }

  /** Puts an alarm on the screen, or lets it rest. A stamped alarm stays until the ink has been seen. */
  function show(view: AlarmView | null): void {
    const arrives = view !== null && view.id !== shown?.id;
    const appears = !arrives && shown?.looking === true && view?.looking !== true;
    // What was said on the resting screen has been read there.
    if (arrives && shown === null && !stamping) alarm.classList.remove('has-note');
    shown = view;
    // Under its stamp the call is still there, and so is the key that met it.
    if (view || !stamping) listen(view?.call === true);
    if (view) paint(view);
    else if (!stamping) clear();
    if (arrives) {
      hush();
      burnt = -1;
      // Whatever was stamped belonged to the one before; the new text must be readable at once.
      stampMark.classList.toggle('is-aside', stamping);
      alarm.classList.remove('is-seen');
      look(0);
      restart(alarm, 'is-arriving');
    }
    if (view && appears) {
      // One animation at a time, or the second would only be the first with another length
      alarm.classList.remove('is-arriving');
      restart(alarm, 'is-seen');
    }
    sync();
    if (view) fit(view);
  }

  /**
   * The largest size that fits. Measured once per alarm, not per frame. While the fact is still
   * to come, something as long as it takes its place to be measured, so that nothing jumps later.
   */
  function fit({ text: fact, looking: waiting }: AlarmView): void {
    if (waiting) {
      looking.hidden = true;
      text.replaceChildren(fact.replace(/\S/g, 'n'));
    }
    for (const size of SHRINK) {
      el.style.setProperty('--shrink', String(size));
      if (words.offsetTop + words.offsetHeight <= alarm.clientHeight - FOOT_PX) break;
    }
    if (waiting) {
      text.replaceChildren();
      looking.hidden = false;
    }
  }

  /** How far the watchkeeper has got with looking, 0..1. `drowsy`: tired eyes, the look takes longer. */
  function look(share: number, drowsy = false): void {
    looking.style.setProperty('--left', String(step(share, 60)));
    looking.classList.toggle('is-drowsy', drowsy);
  }

  function burn({ left, lasts }: Fuse, seconds: string): void {
    const share = step(left / lasts, 500);
    if (share !== burnt) {
      burnt = share;
      fuse.style.setProperty('--left', String(share));
      alarm.classList.toggle('is-urgent', left / lasts < URGENT);
    }
    setText(time, seconds);
  }

  /** Lights the lamps; `fuseAt` tells how long the alarm at a station has left. */
  function light(fuseAt: (station: string) => Fuse | null): void {
    let state = 'calm';
    for (const lamp of lamps) {
      const f = fuseAt(lamp.id);
      const urgent = f !== null && f.left / f.lasts < URGENT;
      if (f) state = urgent || state === 'urgent' ? 'urgent' : 'alarm';
      const label = f ? `${lamp.name}, ${Math.ceil(Math.max(0, f.left))} sn` : lamp.name;
      if (label !== lamp.label) {
        lamp.label = label;
        lamp.el.setAttribute('aria-label', label);
      }
      const left = f ? step(f.left / f.lasts, 200) : 0;
      if (left === lamp.left) continue;
      lamp.left = left;
      lamp.ring.style.setProperty('--left', String(left));
      lamp.el.classList.toggle('is-active', f !== null);
      lamp.el.classList.toggle('is-urgent', urgent);
    }
    setLight(state);
  }

  function setLight(state: string): void {
    if (el.dataset.light !== state) el.dataset.light = state;
  }

  /** Covers the lamps with a line of text while the stations cannot be seen from afar. */
  function cover(hint: Blind | null): void {
    strip.hidden = hint !== null;
    blind.hidden = hint === null;
    if (!hint) return;
    setText(blindHead, hint.heading);
    setText(blindLine, hint.line);
    // Nor does the device tell more than the picture.
    setLight('calm');
  }

  /**
   * Stamps the verdict on the alarm with this id. False if that one is not on the screen.
   * `answer`: the action to name after it, in this place's word, which never breaks across two lines.
   */
  function stamp(id: number, verdict: string, good: boolean, answer?: Action): boolean {
    if (shown?.id !== id) return false;
    const name = answer && actionName(setting.words, answer, shown.call === true).toLocaleUpperCase('tr');
    stampMark.replaceChildren(verdict, ...(name ? [' ', h('span', { class: 'device__answer' }, name)] : []));
    stampMark.dataset.tone = good ? 'good' : 'bad';
    stampMark.classList.remove('is-aside');
    stampMark.classList.toggle('is-long', verdict.length > 12);
    restart(stampMark, 'is-down');
    stamping = true;
    // Answered on the station's word: there is nothing left to look for.
    looking.hidden = true;
    clearTimeout(stampTimer);
    stampTimer = window.setTimeout(() => {
      stamping = false;
      stampMark.classList.remove('is-down');
      if (!shown) {
        listen(false);
        clear();
      }
      sync();
    }, STAMP_MS);
    sync();
    return true;
  }

  /**
   * What a station says when it is over: after the stamp, or after the news if there was none.
   * Not while another alarm is on the screen, where it would look like that one's words.
   */
  function speak(station: string, line: string): void {
    hush();
    if (shown && !stamping) return;
    const name = setting.room.stations.find((s) => s.id === station)?.name ?? '';
    replyTimer = window.setTimeout(() => {
      if (shown) return;
      reply.replaceChildren(h('b', {}, `${name}:`), ' ', h('span', { class: 'device__quote' }, quoted(line)));
      el.classList.add('is-speaking');
      replyTimer = window.setTimeout(hush, REPLY_MS);
    }, stamping ? STAMP_MS : RESULT_MS);
  }

  function hush(): void {
    clearTimeout(replyTimer);
    reply.replaceChildren();
    el.classList.remove('is-speaking');
  }

  /** News that must be seen even though an alarm has the screen: for a moment it takes the place of the source. */
  function tell(news: string): void {
    setText(note, news);
    restart(alarm, 'has-note');
    clearTimeout(noteTimer);
    noteTimer = window.setTimeout(() => alarm.classList.remove('has-note'), NOTE_MS);
  }

  /** Locked keys stay in their place, so fingers learn where they will be. */
  function lock(action: Action, on: boolean): void {
    const key = keys.get(action)!;
    key.classList.toggle('is-locked', on);
    key.setAttribute('aria-disabled', String(on));
    if (on) locked.add(action);
    else locked.delete(action);
    writeHint(action);
  }

  function markNew(action: Action): void {
    const badge = h('span', { class: 'action__new', 'aria-hidden': 'true' }, 'yeni');
    keys.get(action)!.append(badge);
    setTimeout(() => badge.remove(), NEW_BADGE_MS);
  }

  return { el, message, screen, keys, show, look, burn, light, cover, stamp, speak, tell, lock, markNew };
}

export type Device = ReturnType<typeof createDevice>;

/** Words of a station, as everywhere in the game. */
const quoted = (line: string): string => `«${line}»`;

/** Steps too small to see are not worth a repaint. */
const step = (share: number, steps: number): number => Math.ceil(Math.min(1, Math.max(0, share)) * steps) / steps;

/** Adds a class whose animation starts over even if it is still running. */
export function restart(el: HTMLElement, name: string): void {
  el.classList.remove(name);
  void el.offsetWidth;
  el.classList.add(name);
}

const SVG = 'http://www.w3.org/2000/svg';

function ringSvg(className = 'chip__ring'): SVGSVGElement {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 40 40');
  svg.setAttribute('class', className);
  svg.setAttribute('aria-hidden', 'true');
  for (const name of ['chip__track', 'chip__left']) {
    const circle = document.createElementNS(SVG, 'circle');
    for (const [k, v] of Object.entries({ cx: '20', cy: '20', r: '18', pathLength: '100', class: name })) circle.setAttribute(k, v);
    svg.append(circle);
  }
  return svg;
}

function restingSvg(name: keyof typeof RESTING): SVGSVGElement {
  const svg = icon(RESTING[name], `device__${name}`);
  svg.setAttribute('viewBox', '0 0 240 28');
  svg.setAttribute('preserveAspectRatio', 'none');
  return svg;
}
