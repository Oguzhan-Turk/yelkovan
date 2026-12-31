import {
  ACTIONS, CONFIG, PERK_IDS, countOf, stationOf, type ConditionKind, type Perk, type Setting, type Surprise,
} from '../engine';
import type { Outfit } from '../meta/wardrobe';
import { h } from './dom';
import { MOON, actionPaths, conditionPaths, icon, perkPaths } from './icons';
import { sharpness } from './large';
import { dress } from './looks';
import { keepSharp } from './sharp-canvas';
import { SCENE_ART } from './scene';
import type { SceneArt } from './scene/art';
import { BREAK_PICTURE } from './scene/break-art';
import type { Banner } from './scene/overlays';
import type { Dress } from './scene/wardrobe';

/** The player from the front, `size` pixels large in the stylesheet. `units` is how much of the world it shows: 22 the head and the feet, more a tall hat as well. */
export function portrait(outfit: Outfit, className: string, size: number, units = 22): HTMLCanvasElement {
  const canvas = h('canvas', { class: className, 'aria-hidden': 'true' });
  const scale = sharpness();
  canvas.width = size * scale;
  canvas.height = size * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  ctx.scale((size * scale) / units, (size * scale) / units);
  SCENE_ART.office.drawCharacter(ctx, {
    at: { x: units / 2, y: units - 1.6 }, facing: { x: 0, y: 1 }, stride: 0, gait: 0, ...dress(outfit), energy: 1,
    time: 1, hop: 0, mug: true, working: false, dismay: 0, calm: true,
  });
  return canvas;
}

/** The watchkeeper sitting down for a moment, for the cover of a break. Drawn once, and scaled by the stylesheet. */
export function breakPicture(art: SceneArt, dress: Dress): HTMLCanvasElement {
  const canvas = h('canvas', { class: 'break__scene', 'aria-hidden': 'true' });
  // As large as pause.css ever shows it
  const width = Math.round(290 * sharpness());
  canvas.width = width;
  canvas.height = Math.round((width * BREAK_PICTURE.h) / BREAK_PICTURE.w);
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.scale(width / BREAK_PICTURE.w, width / BREAK_PICTURE.w);
    art.drawBreak(ctx, dress);
  }
  return canvas;
}

/**
 * Keeps a wide picture of a place in a canvas. It has these proportions, and is cut to its box as
 * the stylesheet says (object-fit: cover, object-position), but only what is seen gets drawn.
 */
export function showVignette(canvas: HTMLCanvasElement, art: SceneArt, outfit: () => Outfit, progress: number, ratio: number): () => void {
  return keepSharp(canvas, (ctx, width, height) => {
    const [x = 50, y = 50] = getComputedStyle(canvas).objectPosition.split(' ').map(parseFloat);
    const whole = Math.max(width, height * ratio);
    ctx.translate(((width - whole) * x) / 100, ((height - whole / ratio) * y) / 100);
    ctx.scale(whole / 100, whole / 100);
    // On a phone the sign of a page hangs over the right of its strip (game-ui.css)
    const aside = ratio === STRIP && matchMedia('(max-width: 699px)').matches;
    art.drawVignette(ctx, 100 / ratio, progress, dress(outfit()), aside);
  });
}

/** Where a pointer is in such a picture, in its own units; the sill that somebody stands on is 5.5 above its lower edge. */
export function onVignette(canvas: HTMLCanvasElement, ratio: number, { clientX, clientY }: MouseEvent): { readonly x: number; readonly up: number } {
  const { left, top, width, height } = canvas.getBoundingClientRect();
  const [x = 50, y = 50] = getComputedStyle(canvas).objectPosition.split(' ').map(parseFloat);
  const whole = Math.max(width, height * ratio);
  return { x: ((clientX - left - ((width - whole) * x) / 100) * 100) / whole, up: ((top + ((height - whole / ratio) * y) / 100 + whole / ratio - clientY) * 100) / whole };
}

function vignette(art: SceneArt, outfit: Outfit, progress: number, ratio: number, className: string): HTMLCanvasElement {
  const canvas = h('canvas', { class: className, 'aria-hidden': 'true' });
  showVignette(canvas, art, () => outfit, progress, ratio);
  return canvas;
}

/** Shapes of a picture: a strip on top of a page, or the whole of it. */
const STRIP = 100 / 27;
export const FULL = 100 / 62;

/** A picture behind a whole page. */
export const backdrop = (art: SceneArt, outfit: Outfit, progress: number, className: string): HTMLCanvasElement => vignette(art, outfit, progress, FULL, className);

/** The top of a page of the kind `.vista`: the place at that time of the night, and a sign that hangs in it. */
export function vista(art: SceneArt, outfit: Outfit, progress: number, sign: readonly HTMLElement[], tall = false): HTMLElement {
  return h(
    'header',
    { class: 'vista__scene' },
    vignette(art, outfit, progress, tall ? FULL : STRIP, 'vista__picture'),
    h('div', { class: 'sign' }, ...sign),
  );
}

/** Numbers side by side. */
export const counters = (stats: readonly (readonly [name: string, value: string])[]): HTMLElement =>
  h('dl', { class: 'counters' }, ...stats.map(([name, value]) => h('div', { class: 'counter' }, h('dt', {}, name), h('dd', {}, value))));

/** Opens the first night on which stations say something else than the truth. */
export const BLUFF_BANNER = {
  heading: 'LAFA GÜVENME', line: 'İstasyonlar lafı dolandırmaya başladı. Tırnak içine güvenme.', tone: 'info', seconds: 3.6, untilAlarm: true,
} as const satisfies Banner;

/** The game in one sentence, and what each action is for. */
export function howToPlay(setting: Setting): HTMLElement {
  const guide = h(
    'dl',
    { class: 'guide' },
    ...ACTIONS.map((action, i) =>
      h(
        'div',
        { class: 'guide__row' },
        icon(actionPaths(setting.id, action)),
        h('dt', {}, setting.words.actions[action]),
        h('dd', {}, setting.words.hints[action]),
        h('kbd', { class: 'key keys-only', 'aria-hidden': 'true' }, String(i + 1)),
      ),
    ),
  );
  const rules = [
    'Tırnak içi laftır. Altındaki gerçektir.',
    setting.words.meterRule,
    setting.words.restRule,
    setting.words.wonRule,
  ];
  return h(
    'div',
    {},
    h('p', { class: 'how' }, 'Alarm çalan istasyona koş, metni oku, doğru aksiyonu seç:'),
    guide,
    h('ul', { class: 'rules' }, ...rules.map((r) => h('li', {}, r))),
    // There is no room to click on the island
    h('p', { class: 'note keys-only' }, 'WASD ya da ok tuşlarıyla yürü, 1–4 ile aksiyon seç.', ...(setting.id === 'office' ? [' Odaya tıklayarak da yürüyebilirsin.'] : [])),
    h('p', { class: 'note touch-only' }, 'Gitmek istediğin yere ya da istasyona dokun.'),
  );
}

/** The main thing to do on a page, in two lines: what it does, and what to know about it. */
export function bigButton(className: string, label: string, note: string): HTMLButtonElement {
  return h(
    'button',
    { type: 'button', class: `gbtn gbtn--big ${className}` },
    h('span', {}, label, h('span', { class: 'gbtn__note' }, note)),
  );
}

/** Effect of a perk in words, with the stations it is about. */
export function perkEffect(setting: Setting, { id, stations }: Perk): string {
  const { effect } = setting.perks[id];
  return stations.length > 0 ? `${effect} ${stations.map((s) => stationOf(setting, s).name).join(', ')}.` : effect;
}

/** Small icons of everything owned, one per kind with a count. */
export function perkIcons(setting: Setting, perks: readonly Perk[]): HTMLElement[] {
  return PERK_IDS.filter((id) => countOf(perks, id) > 0).map((id) => {
    const count = countOf(perks, id);
    const stations = perks.filter((p) => p.id === id).flatMap((p) => p.stations);
    const text = `${setting.perks[id].name}${count > 1 ? ` ×${count}` : ''}: ${perkEffect(setting, { id, stations })}`;
    return h(
      'li',
      { class: 'perk-chip', title: text },
      icon(perkPaths(setting.id, id)),
      h('span', { class: 'visually-hidden' }, text),
      ...(count > 1 ? [h('span', { class: 'perk-chip__count num', 'aria-hidden': 'true' }, String(count))] : []),
    );
  });
}

export const conditionIcon = (setting: Setting, kind: ConditionKind | null): SVGSVGElement => icon(kind ? conditionPaths(setting.id, kind) : MOON);

/** What to expect from a night, on a ticket like those of the menu (home.css). */
export function forecast(setting: Setting, surprises: readonly Surprise[], heading: string): HTMLElement {
  const bonus = `Sabahı görürsen %${CONFIG.score.surpriseBonus * 100} ek puan.`;
  const [first] = surprises;
  return h(
    'section',
    { class: surprises.length ? 'ticket ticket--night is-surprise' : 'ticket ticket--night' },
    h('span', { class: 'ticket__stub' }, conditionIcon(setting, first?.kind ?? null)),
    h(
      'div',
      { class: 'ticket__text' },
      h('h2', {}, heading, surprises.length ? surprises.map((s) => s.name).join(' + ') : setting.words.calmNight),
      ...(surprises.length ? [h('p', {}, `${surprises.map((s) => s.announcement).join(' ')} ${bonus}`)] : []),
    ),
  );
}
