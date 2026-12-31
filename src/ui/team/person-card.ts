import type { PersonInfo } from '../../team/protocol';
import { TEAM_TITLES } from '../../team/words';
import { h } from '../dom';
import { sharpness } from '../large';
import { LOOK_INFO } from '../looks';
import { counters } from '../parts';
import { drawPortrait } from '../scene/bust';
import type { Dress } from '../scene/wardrobe';
import { SITTING, dressedAs, drawOwl, drawPerson, floorColor, plumageOf } from '../team-art';
import { dressOf } from './dress';
import { named, spoken } from './names';

const PX = 150;
const FACE_PX = 34;

/** Somebody the way the whole room sees them, standing still. `name` picks what they wear if they have not. */
export function figureOf(name: string, worn: Dress, className: string, wide = 24): HTMLCanvasElement {
  return picture(className, wide, (ctx) => drawPerson(ctx, { id: name, name, ...worn, at: { x: 0, y: 0 } }, 1, true));
}

/** Only the face, in a round frame, as on the racks over the lifts. */
export function faceOf(name: string, worn: Dress, className: string): HTMLCanvasElement {
  const canvas = h('canvas', { class: className, 'aria-hidden': 'true' });
  const scale = sharpness();
  canvas.width = canvas.height = FACE_PX * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  ctx.scale(scale, scale);
  ctx.translate(FACE_PX / 2, FACE_PX * 0.56);
  drawPortrait(ctx, dressedAs(name, worn), FACE_PX * 0.44);
  return canvas;
}

function picture(className: string, wide: number, draw: (ctx: CanvasRenderingContext2D) => void): HTMLCanvasElement {
  const canvas = h('canvas', { class: className, 'aria-hidden': 'true' });
  const scale = sharpness();
  canvas.width = canvas.height = PX * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  ctx.scale(canvas.width / wide, canvas.width / wide);
  ctx.translate(wide * 0.52, wide - 1.8);
  draw(ctx);
  return canvas;
}

let shown: HTMLDialogElement | null = null;

/** The elevators are here: nobody reads on now. */
export const closePersonCard = (): void => shown?.close();

/** The card of somebody in the building: who they are, and what they have been through. The numbers are their own word. */
/** `way`: to the door they hang at. */
export function openPersonCard(person: PersonInfo, way?: { readonly floor: number; readonly go: () => void }): void {
  closePersonCard();
  const { id, name, title, card, watch } = person;
  const dialog = h('dialog', { class: 'sheet person-card', 'aria-label': `Nöbetçi kartı: ${spoken(person)}`, style: `--tint: ${LOOK_INFO[person.look].color}` });
  const close = h('button', { type: 'button', class: 'gbtn' }, 'Kapat');
  close.addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
  dialog.addEventListener('close', () => {
    dialog.remove();
    if (shown === dialog) shown = null;
  });
  shown = dialog;
  const face = watch
    ? picture('person-card__figure', 16, (ctx) => drawOwl(ctx, plumageOf(id), SITTING))
    : figureOf(name, dressOf(person), 'person-card__figure', 26);
  dialog.append(h(
    'div',
    { class: 'sheet__body' },
    h('div', { class: 'person-card__who' }, face, h('div', {}, h('h2', { class: 'sheet__title' }, ...named(person)), ...(title ? [h('p', { class: 'person-card__title' }, `Son unvanı: ${TEAM_TITLES[title].name}`)] : []))),
    ...(card ? [counters([['Ekip Gecesi', String(card.games)], ['Tam Bina', String(card.full)], ['Rozet', String(card.badges)]])] : []),
    ...(way ? [beside(way, () => dialog.close())] : []),
    close,
  ));
  document.body.append(dialog);
  dialog.showModal();
  close.focus();
}

function beside({ floor, go }: { readonly floor: number; readonly go: () => void }, close: () => void): HTMLButtonElement {
  const button = h('button', { type: 'button', class: 'gbtn gbtn--primary', style: `--tint: ${floorColor(floor)}` }, `Onun katına geç: ${floor + 1}`);
  button.addEventListener('click', () => {
    close();
    go();
  });
  return button;
}
