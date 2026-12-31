import { FLAG_WORDS, reasonOf } from '../content/flag';
import type { FlagSign } from '../team/flag';
import { h } from './dom';
import { sharpness } from './large';
import { dressOfSign } from './looks';
import { drawFlag } from './scene/flag';
import type { Pane } from './window';

/** The door at the foot of the clock tower: a notch in its wood for every day that somebody has had the flag. */
const MOST_NOTCHES = 15;

/** Whole days since; the clock of this computer may be behind that of the server. */
const daysSince = (flag: FlagSign, today: number): number => Math.max(0, today - flag.since);

/** Cut in fives, as people do who wait for something. */
function notches(days: number): HTMLElement {
  const cuts = Math.min(MOST_NOTCHES, days);
  const fives = Array.from({ length: Math.ceil(cuts / 5) }, (_, i) => Math.min(5, cuts - i * 5));
  return h('span', { class: 'tower-door__cuts', 'aria-hidden': 'true' }, ...fives.map((n) => h('span', { class: `tower-door__five${n === 5 ? ' is-full' : ''}` }, ...Array.from({ length: Math.min(4, n) }, () => h('i', {})))));
}

function flagPicture(flag: FlagSign): HTMLCanvasElement {
  const [w, tall] = [190, 118];
  const scale = sharpness();
  const canvas = h('canvas', { class: 'tower-door__flag', width: String(Math.round(w * scale)), height: String(Math.round(tall * scale)), 'aria-hidden': 'true' });
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.scale(scale, scale);
    ctx.translate(10, 8);
    drawFlag(ctx, dressOfSign(flag), { long: 168, high: 94, time: 1, calm: true });
  }
  return canvas;
}

export function towerPane(flag: FlagSign, today: number): Pane {
  const { title, line } = reasonOf(flag);
  const days = daysSince(flag, today);
  const since = days === 0 ? FLAG_WORDS.since.today : FLAG_WORDS.since.days.replace('{n}', String(days));
  return {
    title: FLAG_WORDS.door,
    body: [
      h('div', { class: 'tower-door__now' },
        flagPicture(flag),
        h('div', { class: 'tower-door__who' },
          h('strong', { class: 'tower-door__name' }, flag.name),
          h('span', {}, since),
          h('em', {}, title),
          h('span', {}, line))),
      ...(flag.low ? [h('p', { class: 'tower-door__low' }, FLAG_WORDS.low)] : []),
      ...(flag.past.length > 0 ? [h('ol', { class: 'tower-door__past', 'aria-label': FLAG_WORDS.past }, ...flag.past.map(([name, long]) =>
        h('li', {}, h('span', { class: 'visually-hidden' }, FLAG_WORDS.notch.replace('{ad}', name).replace('{n}', String(long))), h('span', { 'aria-hidden': 'true' }, name), notches(long), h('b', { 'aria-hidden': 'true' }, FLAG_WORDS.days.replace('{n}', String(long))))))] : []),
    ],
    // The picture says who as well, and words do not tell its colours
    chosen: () => `${flag.look} ${flag.wear ?? ''}`,
  };
}
