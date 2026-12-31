import { INK } from '../ornek-salon/hall';
import { TINT } from '../ornek-salon/data';
import { h } from '../ui/dom';
import { box, disc, type Ctx } from '../ui/scene/paint';
import { keepSharp } from '../ui/sharp-canvas';
import { SANS, write } from '../ui/team-art/text';
import { dart, face, stuck } from '../yarisma/art';
import type { Point } from '../engine';
import { catCard, holdingHint } from '../yarisma/pieces';
import { drawCard } from '../yarisma/tile';
import './help.css';

/**
 * How the word game is played, in five small pictures of one line each. The "?" of the studio opens it, and so may the
 * waiting room: nothing here knows the stage.
 */
export const HELP: Point = { x: 816, y: 31 };
export const HELP_HIT = 18;

/** The round sign with the question mark. */
export function helpButton(ctx: Ctx, over: boolean): void {
  const r = over ? 15 : 13.5;
  disc(ctx, HELP.x, HELP.y + 2, r + 2, r + 2, 'rgba(0, 0, 0, 0.45)');
  disc(ctx, HELP.x, HELP.y, r + 2, r + 2, INK);
  disc(ctx, HELP.x, HELP.y, r, r, over ? '#ffe9a8' : '#ffcf6b');
  write(ctx, '?', HELP.x, HELP.y + 1.5, { size: 20, fill: INK, align: 'center', weight: 800, family: SANS });
}

/** The pictures are made for this size. */
const PICTURE = { w: 144, h: 84 } as const;
/** `paint` with everything `s` times as large around the middle of the upper edge of a card at `x`, `y`. */
function at(ctx: Ctx, x: number, y: number, s: number, paint: () => void): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  paint();
  ctx.restore();
}

export const HELP_ITEMS: readonly { readonly line: string; readonly paint: (ctx: Ctx) => void }[] = [
  {
    line: 'Anlatan tek kelime ve bir sayı söyler.',
    paint: (ctx) => {
      face(ctx, 'Ada', 28, 52, 18, { dressed: true });
      box(ctx, 55, 16, 82, 36, 9, INK);
      ctx.fillStyle = INK;
      ctx.beginPath(); ctx.moveTo(58, 38); ctx.lineTo(46, 50); ctx.lineTo(70, 46); ctx.fill();
      box(ctx, 57, 18, 78, 32, 7, '#fff8e6');
      write(ctx, 'DENİZ', 87, 35, { size: 14, fill: INK, align: 'center', weight: 800, family: SANS });
      disc(ctx, 122, 34, 11, 11, INK);
      disc(ctx, 122, 34, 9, 9, '#ffcf6b');
      write(ctx, '2', 122, 35, { size: 14, fill: INK, align: 'center', weight: 800, family: SANS });
    },
  },
  {
    line: 'Takımı, aklına yatan kelimelere ok atar.',
    paint: (ctx) => {
      at(ctx, 90, 22, 0.66, () => { drawCard(ctx, 'MARTI', 0, 0); stuck(ctx, ['Ada'], 0, 0); });
      dart(ctx, 'Bora', [{ x: 4, y: 82 }, { x: 36, y: 8 }, { x: 74, y: 30 }], 0.92);
    },
  },
  {
    line: 'Kelimeyi basılı tut: yeterince ok varsa açılır, yoksa oraya yürürsün. Tahmin eden tek kişiyse basması yeter.',
    paint: (ctx) => at(ctx, 66, 22, 0.72, () => holdingHint(ctx, 'MARTI', { x: 0, y: 0 }, 0.6, [{ who: 'Ada', own: true }, { who: 'Bora', own: false }])),
  },
  {
    line: 'Kediyi açan takım oyunu o an kaybeder.',
    paint: (ctx) => catCard(ctx, PICTURE.w / 2, PICTURE.h / 2, 0.8, false),
  },
  {
    line: 'İki kişiyseniz aynı kuleye oturun: karşınıza Hayali Rakip çıkar.',
    paint: (ctx) => {
      box(ctx, 6, 66, 62, 9, 3, TINT.up);
      face(ctx, 'Ada', 22, 46, 13, { dressed: true });
      face(ctx, 'Bora', 52, 46, 13, { dressed: true });
      box(ctx, 76, 66, 62, 9, 3, TINT.down);
      for (const x of [88, 107, 126]) {
        disc(ctx, x, 48, 10.5, 10.5, INK);
        disc(ctx, x, 48, 9, 9, '#3b2540');
        write(ctx, '?', x, 49, { size: 13, fill: TINT.down, align: 'center', weight: 800, family: SANS });
      }
      write(ctx, 'Hayali Rakip', 107, 22, { size: 11.5, fill: TINT.down, align: 'center', weight: 700, family: SANS });
    },
  },
];

/** Opens the window over `parent`; it takes itself away when it is closed. */
export function openWordHelp(parent: HTMLElement): HTMLDialogElement {
  const dialog = h('dialog', { class: 'sheet word-help', 'aria-label': 'Nasıl oynanır?' });
  const items = HELP_ITEMS.map(({ line, paint }) => {
    const picture = h('canvas', { class: 'word-help__picture', 'aria-hidden': 'true' });
    keepSharp(picture, (ctx, width, height) => {
      ctx.scale(width / PICTURE.w, height / PICTURE.h);
      box(ctx, 0, 0, PICTURE.w, PICTURE.h, 0, '#231a38');
      paint(ctx);
    });
    return h('li', { class: 'word-help__item' }, picture, h('p', {}, line));
  });
  const close = h('button', { class: 'gbtn gbtn--primary', type: 'button' }, 'Tamam');
  close.addEventListener('click', () => dialog.close());
  dialog.append(h('h2', { class: 'sheet__title' }, 'Nasıl oynanır?'), h('ul', { class: 'word-help__list' }, ...items), close);
  // A press beside the window closes it
  dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
  dialog.addEventListener('close', () => dialog.remove());
  parent.append(dialog);
  dialog.showModal();
  return dialog;
}
