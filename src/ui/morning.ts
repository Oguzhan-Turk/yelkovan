import { CONFIG, PERK_IDS, countOf, meterWith, stationOf, type Perk, type Series, type Setting, type Surprise } from '../engine';
import { HOME_SIGNS } from '../content/home-signs';
import type { EarnedBadge } from '../meta/badges';
import type { SeriesChallenge } from '../meta/challenge';
import { rivalAtMorning } from '../meta/flow';
import type { Outfit } from '../meta/wardrobe';
import { h, lockUntilQuiet, setText } from './dom';
import { formatCost, formatGain, formatMeter, formatScore, rivalName } from './format';
import { icon, perkPaths } from './icons';
import { newBadgeRow } from './badge-case';
import { bigButton, counters, forecast, perkIcons, vista } from './parts';
import type { SceneArt } from './scene/art';
import './home.css';
import './morning.css';

/** Choices wait for a pause this long: the last taps of the night must not pick a perk. */
const QUIET_MS = 700;
const COUNT_MS = 1100;
/** The morning brings something back after a moment, so that it can be seen. */
const RECOVERY_MS = 500;
/** Any more dots than this would not be read as a number. */
const MAX_PIPS = 5;

/** With what the player has on. */
export interface MorningInfo extends Outfit {
  readonly setting: Setting;
  readonly art: SceneArt;
  /** At a morning, with at least one night behind it. */
  readonly series: Series;
  readonly offer: readonly Perk[];
  /** What the coming night has in store. */
  readonly surprises: readonly Surprise[];
  readonly rival: SeriesChallenge | null;
  readonly earned: readonly EarnedBadge[];
  /** Not straight out of the night, but from the home, whose sign has named the night to come. */
  readonly isBack?: boolean;
}

export interface MorningActions {
  /** Something has been picked, by hand or by key. */
  readonly onPick: () => void;
  readonly onStart: (perk: Perk | null) => void;
  readonly onLater: () => void;
}

/** Between two nights: what happened, what to take along, what is coming. Returns its clean-up. */
export function showMorning(
  root: HTMLElement,
  { setting, art, series, offer, surprises, rival, earned, isBack = false, ...outfit }: MorningInfo,
  { onPick, onStart, onLater }: MorningActions,
): () => void {
  const listeners = new AbortController();
  const { words } = setting;
  const last = series.nights.at(-1)!;
  const lastNight = series.night - 1;
  let picked: Perk | null = null;

  // --- Meter -----------------------------------------------------------------

  const { max, floor } = CONFIG.meter;
  const value = h('strong', { class: 'gauge__value' });
  const gain = h('span', { class: 'gauge__gain' });
  const fill = h('div', { class: 'meter__fill' });
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let shown = last.meter;
  let frameId = 0;

  function showMeter(meter: number): void {
    shown = meter;
    setText(value, formatMeter(Math.round(meter)));
    fill.style.transform = `scaleX(${Math.min(1, Math.max(0, (meter - floor) / (max - floor)))})`;
  }

  /** Counts from where the display is to `target`. */
  function countTo(target: number, delay = 0): void {
    cancelAnimationFrame(frameId);
    const change = target - last.meter;
    const text = change === 0 ? '' : change > 0 ? formatGain(change) : formatCost(-change);
    // A new element floats up anew
    if (gain.textContent !== text) gain.replaceChildren(...(text ? [h('span', { style: `--wait: ${delay}ms` }, text)] : []));
    if (calm) return showMeter(target);
    const from = shown;
    let start: number | null = null;
    const step = (now: number): void => {
      start ??= now + delay;
      const t = Math.min(1, Math.max(0, (now - start) / COUNT_MS));
      showMeter(from + (target - from) * (1 - (1 - t) ** 3));
      if (t < 1) frameId = requestAnimationFrame(step);
    };
    frameId = requestAnimationFrame(step);
  }

  const recovery = h(
    'section',
    { class: 'gauge__meter', 'aria-label': words.meter },
    h('div', { class: 'gauge__reading' }, h('span', { class: 'gauge__name' }, words.meter), gain, value),
    h('div', { class: 'meter', 'aria-hidden': 'true' }, fill),
    h(
      'p',
      { class: 'gauge__note' },
      last.abandoned
        ? `Gece yarıda kaldı: ${formatCost(CONFIG.meter.abandoned)}. Bu sabah toparlanma yok.`
        // Full again is not the same as never touched: the combo gives some back
      : last.meter >= max && last.missed === 0
          ? 'Bütün gece kılı kıpırdamadı.'
          // There is nothing to bring back in the morning
          : `Gece sonu ${formatMeter(last.meter)}, ${last.meter >= max ? 'gösterge hâlâ dolu' : 'sabah biraz toparlandı'}.`,
    ),
  );

  // --- Perks -----------------------------------------------------------------

  const start = bigButton('gbtn--primary', 'Geceye başla', '');
  const startNote = start.querySelector<HTMLElement>('.gbtn__note')!;

  function pick(perk: Perk): void {
    picked = perk;
    onPick();
    start.disabled = false;
    setText(startNote, `${series.night}. gece · ${setting.perks[perk.id].name}`);
    countTo(meterWith(series.meter, perk));
  }

  const inputs: HTMLInputElement[] = [];
  const cards = offer.map((perk, i) => {
    const { name } = setting.perks[perk.id];
    const { max: limit, meter = 0 } = CONFIG.perks[perk.id];
    const owned = countOf(series.perks, perk.id);
    const useless = meter > 0 && series.meter >= max + meter;
    const input = h('input', { type: 'radio', name: 'perk', value: perk.id, class: 'visually-hidden' });
    input.addEventListener('change', () => pick(perk));
    inputs.push(input);
    const tag = useless ? 'gösterge zaten dolu' : limit === Infinity ? '' : limit > 1 ? `${owned + 1}/${limit}` : 'tek sefer';
    const pips = useless || limit > MAX_PIPS
      ? []
      : [h('span', { class: 'pips', 'aria-hidden': 'true' }, ...Array.from({ length: limit }, (_, n) => h('i', { class: n < owned ? 'is-full' : n === owned ? 'is-next' : '' })))];
    return h(
      'label',
      { class: 'pick' },
      input,
      h('span', { class: 'pick__art' }, icon(perkPaths(setting.id, perk.id))),
      h('strong', { class: 'pick__name' }, name),
      h('span', { class: 'pick__text' }, setting.perks[perk.id].effect,
        ...(perk.stations.length ? [h('b', {}, ` ${perk.stations.map((s) => stationOf(setting, s).name).join(', ')}`)] : [])),
      ...(tag ? [h('span', { class: 'bag__stack' }, ...pips, h('span', { class: 'pick__note' }, tag))] : []),
      h('kbd', { class: 'key keys-only', 'aria-hidden': 'true' }, String(i + 1)),
      // The radio button says the same to whoever cannot see it
      h('span', { class: 'pick__stamp', 'aria-hidden': 'true' }, 'ALINDI'),
    );
  });
  const choice = h(
    'fieldset',
    { class: 'bag__choice' },
    h('legend', {}, `${series.night}. geceye ne götürüyorsun?`),
    h('div', { class: 'picks' }, ...cards),
  );

  // --- Buttons ---------------------------------------------------------------

  const begin = (): void => {
    if (offer.length > 0 && !picked) return;
    onStart(picked);
  };
  start.disabled = offer.length > 0;
  setText(startNote, offer.length > 0 ? 'Önce birini seç.' : `${series.night}. gece`);
  start.addEventListener('click', begin);
  const later = h('button', { type: 'button', class: 'gbtn gbtn--quiet' }, 'Sonra devam ederim');
  later.addEventListener('click', onLater);
  const buttons = h('div', { class: 'morning__cta' }, start, later);
  lockUntilQuiet(choice, QUIET_MS);
  lockUntilQuiet(buttons, QUIET_MS);

  window.addEventListener(
    'keydown',
    (e) => {
      if (choice.inert || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      const input = inputs[Number(e.key) - 1];
      if (input) {
        input.checked = true;
        input.focus();
        pick(offer[Number(e.key) - 1]!);
      } else if (e.key === 'Enter' && !(e.target instanceof Element && e.target.closest('button'))) {
        // On a thing that has not been taken yet, Enter takes it
        const at = inputs.findIndex((it) => it === e.target);
        if (at >= 0 && picked !== offer[at]) {
          inputs[at]!.checked = true;
          pick(offer[at]!);
        } else begin();
      }
    },
    { signal: listeners.signal },
  );

  // --- Page ------------------------------------------------------------------

  const { back } = HOME_SIGNS;
  const heading = h('h1', { tabindex: '-1' }, isBack ? back.heading.replace('{n}', String(series.night)) : last.abandoned ? `${lastNight}. gece yarıda kaldı` : `${lastNight}. gece bitti`);
  const theirs = rival && rivalAtMorning(series, rival);
  const owned = PERK_IDS.some((id) => countOf(series.perks, id) > 0);

  const badges = newBadgeRow(earned);

  root.replaceChildren(
    h(
      'main',
      { class: 'screen vista morning', 'data-place': setting.id },
      vista(art, outfit, 1, [heading, h('p', {}, isBack ? back[last.abandoned ? 'abandoned' : 'done'].replace('{n}', String(lastNight)) : last.abandoned ? `Yarım gece sayılmaz. Sırada ${series.night}. gece var.` : words.morning)]),
      h(
        'div',
        { class: 'vista__body' },
        h(
          'div',
          { class: 'morning__past' },
          h(
            'div',
            { class: 'plate gauge' },
            ...(last.abandoned
              ? []
              : [
                  counters([
                    ['Çözülen', String(last.solved)],
                    ['Kaçan', String(last.missed)],
                    ['Bu gece', formatScore(last.score)],
                    ['Toplam', formatScore(series.score)],
                  ]),
                ]),
            ...(rival && theirs !== null
              ? [h('p', { class: 'gauge__rival' }, `${rivalName(rival.name)} bu sabaha ${formatScore(theirs)} puanla çıkmıştı.`)]
              : []),
            recovery,
          ),
          ...(badges.length ? [h('div', { class: 'plate' }, ...badges)] : []),
        ),
        h(
          'div',
          { class: 'morning__next' },
          ...(offer.length || owned
            ? [
                h(
                  'div',
                  { class: 'bag' },
                  ...(offer.length ? [choice] : []),
                  ...(owned
                    ? [h('div', { class: 'bag__owned' }, h('span', {}, 'Yanındakiler'), h('ul', { class: 'perk-list' }, ...perkIcons(setting, series.perks)))]
                    : []),
                ),
              ]
            : []),
          forecast(setting, surprises, surprises.length ? 'Bu gece: ' : ''),
        ),
        buttons,
      ),
    ),
  );
  showMeter(last.meter);
  countTo(series.meter, RECOVERY_MS);
  heading.focus({ preventScroll: true });
  return () => {
    listeners.abort();
    cancelAnimationFrame(frameId);
  };
}
