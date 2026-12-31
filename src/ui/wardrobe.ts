import type { Point } from '../engine';
import { BADGES, badgeLabel, badgesOnShow } from '../meta/badges';
import { MIRROR, NOTHING_CHOSEN, SLOTS, WARDROBE, openParts, putOn, wornIn, type Outfit, type Part, type PartOf, type Slot } from '../meta/wardrobe';
import { h } from './dom';
import { icon, type IconPaths } from './icons';
import { sharpness } from './large';
import { HAIR_COLORS, SKINS, dress } from './looks';
import { portrait } from './parts';
import { drawCharacter } from './scene/character';
import { box, disc, type Ctx } from './scene/paint';
import { faceAlone, hatAlone, itemAlone, palAlone, patchAlone } from './kit/alone';
import { copyText } from './storage';
import { Windows, type Pane } from './window';
import './wardrobe.css';

/** What the wardrobe has to know, and whom it tells. The same for every page it opens from. */
export interface Closet {
  /** What is on, and what has been earned, right now. */
  readonly owner: () => Outfit & { readonly badges: readonly string[] };
  /** Parts that only the team nights bring are shown where there are team nights. */
  readonly withTeam: boolean;
  /** Something else is on: to be kept at once. */
  readonly onWear: (outfit: Outfit) => void;
  /** Whatever is new in there has been seen. */
  readonly onOpen: () => void;
  /** A building holds the face they have for this evening (team/mirror.ts). Left out: the mirror is always open. */
  readonly isHeld?: () => boolean;
  /** A link with everything that is remembered, for another device. */
  readonly transferLink: () => Promise<string>;
}

const PADLOCK: IconPaths = ['M6 11h12v9.5H6z', 'M8.5 11V7.8a3.5 3.5 0 0 1 7 0V11', 'M12 14.6v2.4'];

/** The mirror on the door, who somebody is; then a drawer for everything there is to wear. */
type MirrorSlot = (typeof MIRROR)[number];
type Drawer = 'mirror' | Exclude<Slot, MirrorSlot>;
const isOfMirror = (s: Slot): s is MirrorSlot => MIRROR.some((m) => m === s);
const DRAWERS: readonly Drawer[] = ['mirror', ...SLOTS.filter((s) => !isOfMirror(s)) as Exclude<Slot, MirrorSlot>[]];
const nameOf = (of: Drawer): string => (of === 'mirror' ? 'Ayna' : WARDROBE[of].name);
const SWATCHES: Partial<Record<Slot, Readonly<Record<string, string>>>> = { skin: SKINS, hairColor: HAIR_COLORS };
const SHOWS_HAIR: readonly string[] = ['headphones', 'bare', 'headband'];
/** Whoever has just chosen hair lifts their hat to show it. It comes back by itself, or it would look thrown away. */
const HAT_OFF_SECONDS = 2;
const hatless = ({ look, wear = NOTHING_CHOSEN }: Outfit): Outfit => ({ look, wear: { ...wear, head: wear.head === null || SHOWS_HAIR.includes(wear.head) ? wear.head : 'bare' } });

/** What was looked at last; it is still open when the window is filled again. */
let drawer: Drawer | null = null;

const byId = new Map(BADGES.map((badge) => [badge.id, badge]));
/** How to get a part, in the words of its badge. */
const hintOf = ({ badge }: Part): string => (badge ? badgeLabel(byId.get(badge)!, true).hint : '');

/** Before a mirror that is held (team/mirror.ts). */
const HELD = 'Bu akşam böylesin. Ayna yarın açılır.';

// --- One part on a card ---------------------------------------------------------------

const ART = 84;

/** Only the thing itself, its middle at the origin, some 10 units large. */
function drawAlone(ctx: Ctx, of: Slot, id: string): void {
  switch (of) {
    case 'head':
      ctx.translate(0, id === 'party' ? 6.2 : id === 'headphones' ? 0.8 : 4);
      return hatAlone(ctx, id as PartOf<'head'>);
    case 'face':
      ctx.scale(1.25, 1.25);
      ctx.translate(0, id === 'mask' ? 1.6 : -1.2);
      return faceAlone(ctx, id as PartOf<'face'>);
    case 'hand':
      ctx.scale(id === 'mug' ? 2.5 : 1.8, id === 'mug' ? 2.5 : 1.8);
      if (id === 'cactus') ctx.translate(0, 1);
      return itemAlone(ctx, id as PartOf<'hand'>, 0, 0);
    case 'pal':
      ctx.scale(1.35, 1.35);
      ctx.translate(0, id === 'robot' ? 1.4 : 3);
      return palAlone(ctx, id as PartOf<'pal'>);
    case 'back':
      ctx.scale(2.6, 2.6);
      return patchAlone(ctx, id as PartOf<'back'>);
    case 'look':
      box(ctx, -4.2, -3.6, 8.4, 8, 2.6, '#fff');
      disc(ctx, 0, -3, 3.6, 2.2, '#fff');
      for (const d of [-1, 1]) box(ctx, d * 4.9 - 1.2, -2.6, 2.4, 6, 1.2, '#fff');
  }
}

/** Part of the character that tells most about a slot, as the middle of the picture and units across. */
const CLOSE: Partial<Record<Slot, { readonly y: number; readonly wide: number }>> = { hair: { y: -13.8, wide: 14 }, beard: { y: -11.6, wide: 11.6 }, look: { y: -9.4, wide: 21 }, head: { y: -15.4, wide: 16.4 }, face: { y: -13.2, wide: 11.6 }, back: { y: -7.6, wide: 9.6 } };

function partArt(outfit: Outfit, of: Slot, id: string, locked: boolean): HTMLCanvasElement {
  const canvas = h('canvas', { class: 'part__art', 'aria-hidden': 'true' });
  const scale = sharpness();
  canvas.width = canvas.height = ART * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  ctx.translate(canvas.width / 2, canvas.height / 2);
  const close = CLOSE[of];
  if (locked || !close) {
    const unit = canvas.width / 15;
    ctx.scale(unit, unit);
    ctx.save();
    if (id === 'none') {
      ctx.strokeStyle = '#7f8eab';
      ctx.lineWidth = 0.6;
      ctx.setLineDash([1.6, 1.2]);
      ctx.beginPath();
      ctx.arc(0, 0, 3.6, 0, Math.PI * 2);
      ctx.stroke();
    } else drawAlone(ctx, of, id);
    ctx.restore();
    if (locked) {
      ctx.globalCompositeOperation = 'source-in';
      ctx.fillStyle = '#4a5878';
      ctx.fillRect(-8, -8, 16, 16);
    }
    return canvas;
  }
  ctx.scale(canvas.width / close.wide, canvas.width / close.wide);
  ctx.translate(0, -close.y);
  // On the character as it is now, without what would only get in the way
  const { look, wear = NOTHING_CHOSEN } = outfit;
  const shown: Outfit = of === 'look' ? { look: id as Outfit['look'], wear } : { look, wear: { ...wear, ...((of === 'face' || isOfMirror(of)) && { head: 'bare' }), ...(isOfMirror(of) && { face: null, back: null }), [of]: id } };
  const { hoodie, wear: on, features } = dress(shown);
  drawCharacter(ctx, {
    at: { x: 0, y: 0 }, facing: { x: 0, y: of === 'back' && id !== 'scarf' ? -1 : 1 }, stride: 0, gait: 0, hoodie, ...(features && { features }), wear: { ...on!, hand: null, pal: null },
    energy: 1, time: 1, hop: 0, mug: false, working: false, dismay: 0, calm: true,
  });
  return canvas;
}

// --- The one who wears it ---------------------------------------------------------------

/** What the stage shows, in units of the character, and where the feet are. */
const STAGE = { w: 21, h: 29, x: 10.3, y: 26.6 } as const;
const STAGE_PX = 270;
const HOP_SECONDS = 0.42;
/** Before the mirror it steps closer: so much larger, around this height of the body. */
const CLOSER = { by: 1.5, y: 11.4 } as const;
const STEP_SECONDS = 0.3;

/** The character, large and alive: turns to show its back, and is glad about everything new. */
function createStage(first: Outfit, calm: boolean) {
  const canvas = h('canvas', { class: 'wardrobe__canvas', 'aria-hidden': 'true' });
  const scale = Math.max(1, sharpness());
  canvas.width = STAGE_PX * scale;
  canvas.height = (STAGE_PX * scale * STAGE.h) / STAGE.w;
  const ctx = canvas.getContext('2d');
  let outfit = first;
  let hop = 1;
  /** Seconds until the hat is on again. */
  let lifted = 0;
  let hatBack = 0;
  /** 0 looks at us, 1 away: only what is on the back is seen from there. */
  const away = (): number => Number(drawer === 'back' && wornIn(outfit, 'back') !== 'scarf');
  let turned = away();
  /** 0 at arm's length, 1 before the mirror. */
  const near = (): number => Number(drawer === 'mirror');
  let close = near();
  let last = 0;
  let missing = 0;

  function draw(time: number): void {
    if (!ctx) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.scale(canvas.width / STAGE.w, canvas.width / STAGE.w);
    const closer = close * close * (3 - 2 * close);
    const grown = 1 + (CLOSER.by - 1) * closer;
    ctx.translate(STAGE.x, STAGE.h / 2);
    ctx.scale(grown, grown);
    ctx.translate(-STAGE.x, -STAGE.h / 2 - (STAGE.y - CLOSER.y - STAGE.h / 2) * closer);
    disc(ctx, STAGE.x, STAGE.y, 9.6, 2.4, 'rgba(255, 214, 140, 0.16)');
    const angle = turned * Math.PI;
    const facing: Point = { x: turned === 0 || turned === 1 ? 0 : Math.sin(angle), y: Math.cos(angle) };
    drawCharacter(ctx, {
      at: { x: STAGE.x, y: STAGE.y }, facing, stride: 0, gait: 0, ...dress(lifted > 0 && drawer === 'mirror' ? hatless(outfit) : outfit), energy: 1, time: calm ? 1 : time,
      hop: calm ? 0 : Math.sin(hop * Math.PI) * 4.2, mug: true, working: false, dismay: 0, calm,
    });
  }

  function frame(at: number): void {
    // Until it is on the page, and never after it has left it
    missing = canvas.isConnected ? 0 : missing + 1;
    if (missing > 5) return;
    requestAnimationFrame(frame);
    const dt = Math.min(0.1, (at - last) / 1000);
    last = at;
    hop = Math.min(1, hop + dt / HOP_SECONDS);
    lifted = Math.max(0, lifted - dt);
    const goal = away();
    close = near() > close ? Math.min(1, close + dt / STEP_SECONDS) : Math.max(near(), close - dt / STEP_SECONDS);
    turned = goal > turned ? Math.min(goal, turned + dt * 3.4) : Math.max(goal, turned - dt * 3.4);
    draw(at / 1000);
  }

  draw(1);
  if (ctx && !calm) requestAnimationFrame(frame);
  /** Another part, or another slot. */
  const show = (next: Outfit, glad: boolean, of: Slot | null = null): void => {
    outfit = next;
    if (glad) hop = 0;
    lifted = glad && (of === 'hair' || of === 'hairColor') ? HAT_OFF_SECONDS : 0;
    if (!calm) return;
    turned = away();
    close = near();
    draw(1);
    clearTimeout(hatBack);
    if (lifted > 0) hatBack = window.setTimeout(() => {
      lifted = 0;
      draw(1);
    }, HAT_OFF_SECONDS * 1000);
  };
  return { canvas, show };
}

// --- The window --------------------------------------------------------------------------

/** The wardrobe as the content of a window. `onChange` is for the page behind it. */
export function wardrobePane(closet: Closet, onChange: (outfit: Outfit) => void = () => {}): Pane {
  const { badges, look, wear } = closet.owner();
  let outfit: Outfit = { look, wear: wear ?? NOTHING_CHOSEN };
  const held = closet.isHeld?.() ?? false;
  // The mirror comes first, unless there is nothing to do before it
  let shown = (drawer ??= held ? 'look' : 'mirror');
  const stage = createStage(outfit, matchMedia('(prefers-reduced-motion: reduce)').matches);
  const onShow = new Set(badgesOnShow(badges, closet.withTeam).map((b) => b.id));
  const inside = h('div', { class: 'wardrobe__drawer' });

  /** Made beforehand: a browser lets a page copy only in the moment of a press. */
  let ready = closet.transferLink();

  function choose(id: string, of: Slot): void {
    if (held && isOfMirror(of)) return;
    const next = putOn(outfit, of, id, badges);
    if (JSON.stringify(next) === JSON.stringify(outfit)) return;
    // The first part of a slot may be on already without anybody having chosen it
    const glad = wornIn(next, of) !== wornIn(outfit, of);
    outfit = next;
    stage.show(outfit, glad, of);
    closet.onWear(outfit);
    onChange(outfit);
    ready = closet.transferLink();
  }

  function radio(of: Slot, id: string, open: boolean, after: () => void): HTMLInputElement {
    const input = h('input', { type: 'radio', name: `part-${of}`, value: id, class: 'visually-hidden', disabled: !open });
    input.checked = open && id === wornIn(outfit, of);
    if (open) for (const type of ['change', 'click'] as const) input.addEventListener(type, () => {
      choose(id, of);
      after();
    });
    return input;
  }

  /** Colours, as drops in a row. */
  function drops(of: 'skin' | 'hairColor', after: () => void): HTMLElement {
    return h('div', { class: 'wardrobe__colors', role: 'radiogroup', 'aria-label': WARDROBE[of].name }, ...WARDROBE[of].parts.map(({ id, name }) => {
      const input = radio(of, id, !held, after);
      input.checked = id === wornIn(outfit, of);
      const drop = h('span', { class: 'wardrobe__color' });
      drop.style.setProperty('--color', SWATCHES[of]![id]!);
      return h('label', { class: 'wardrobe__dye' }, input, drop, h('span', { class: 'visually-hidden' }, name));
    }));
  }

  function card(of: Slot, part: Part, open: boolean, after = (): void => {}): HTMLElement {
    const { id, name } = part;
    const input = radio(of, id, open, after);
    if (held && isOfMirror(of)) input.disabled = true;
    return h(
      'label',
      { class: open ? 'pick part' : 'pick part is-locked' },
      input,
      partArt(outfit, of, id, !open),
      ...(open ? [] : [h('span', { class: 'part__lock' }, icon(PADLOCK), h('span', { class: 'visually-hidden' }, 'Kilitli: '))]),
      h('span', { class: 'pick__name' }, name),
      ...(open ? [] : [h('span', { class: 'part__hint' }, hintOf(part))]),
    );
  }

  /** Who somebody is, in four rows. Every picture in there shows the face as it is by now. */
  function mirror(): HTMLElement {
    const pictures: { readonly el: HTMLElement; readonly of: Slot; readonly id: string }[] = [];
    const repaint = (): void => pictures.forEach(({ el, of, id }) => el.querySelector('.part__art')!.replaceWith(partArt(outfit, of, id, false)));
    const row = (of: 'hair' | 'beard'): HTMLElement => h('div', { class: `picks wardrobe__faces wardrobe__faces--${of}`, role: 'radiogroup', 'aria-label': WARDROBE[of].name }, ...WARDROBE[of].parts.map((part) => {
      const el = card(of, part, true, repaint);
      pictures.push({ el, of, id: part.id });
      return el;
    }));
    const rows = h('div', { class: held ? 'wardrobe__mirror is-held' : 'wardrobe__mirror' }, drops('skin', repaint), row('hair'), drops('hairColor', repaint), row('beard'));
    if (!held) return rows;
    const why = h('p', { class: 'wardrobe__held' }, icon(PADLOCK), HELD);
    // Whoever tries all the same is shown the lock
    rows.addEventListener('click', () => {
      why.classList.remove('is-asked');
      void why.offsetWidth;
      why.classList.add('is-asked');
    });
    return h('div', { class: 'wardrobe__mirror' }, why, rows);
  }

  function clothes(of: Slot): HTMLElement {
    const open = new Set(openParts(of, badges));
    return h('div', { class: 'picks wardrobe__parts', role: 'radiogroup', 'aria-label': WARDROBE[of].name }, ...WARDROBE[of].parts.filter((p) => p.badge === null || onShow.has(p.badge)).map((p) => card(of, p, open.has(p))));
  }

  const board = h('div', { class: 'wardrobe__stage' }, stage.canvas);
  const tabs = DRAWERS.map((of) => {
    const tab = h('button', { type: 'button', class: 'seg__opt' }, ...(of === 'mirror' && held ? [icon(PADLOCK)] : []), nameOf(of));
    tab.addEventListener('click', () => {
      shown = drawer = of;
      fill();
      stage.show(outfit, false);
    });
    return tab;
  });

  function fill(): void {
    tabs.forEach((tab, i) => tab.setAttribute('aria-pressed', String(DRAWERS[i] === shown)));
    board.classList.toggle('is-mirror', shown === 'mirror');
    const content = shown === 'mirror' ? mirror() : clothes(shown);
    inside.replaceChildren(content);
    // Not on the page yet when the window opens
    if (shown !== 'mirror' && typeof requestAnimationFrame === 'function') requestAnimationFrame(() => content.querySelector('input:checked')?.closest('label')?.scrollIntoView?.({ block: 'nearest' }));
  }
  fill();

  const status = h('p', { class: 'sheet__status wardrobe__status', role: 'status' });
  const link = h('input', { class: 'field num', readonly: true, hidden: true, 'aria-label': 'Taşıma linki' });
  const carry = h('button', { type: 'button', class: 'gbtn gbtn--quiet gbtn--small' }, 'Başka cihaza taşı');
  carry.addEventListener('click', async () => {
    const text = await ready;
    const done = await copyText(text, carry.closest('dialog') ?? document.body);
    status.textContent = done ? 'Link kopyalandı. Öbür cihazda aç.' : 'Kopyalanamadı, linki elle seç.';
    if (done) return;
    link.value = text;
    link.hidden = false;
    link.select();
  });

  return {
    title: 'Dolap',
    body: [
      h(
        'div',
        { class: 'wardrobe' },
        board,
        h('div', { class: 'seg wardrobe__slots', role: 'group', 'aria-label': 'Dolabın gözleri' }, ...tabs),
        inside,
        h('div', { class: 'wardrobe__foot' }, carry, status, link),
      ),
    ],
    chosen: () => JSON.stringify(outfit),
  };
}

/**
 * The player as they are dressed, next to a button that opens the wardrobe: for pages without
 * a menu of windows. `picture` draws them, by default on their own.
 */
export function wardrobeDoor(closet: Closet, { onChange = () => {}, picture = (outfit) => portrait(outfit, 'closet-door__portrait', 84, 26), withMirror = false }: {
  readonly onChange?: (outfit: Outfit) => void;
  readonly picture?: (outfit: Outfit) => HTMLElement;
  /** A second button, straight to the mirror: for whoever is about to be seen for the first time. */
  readonly withMirror?: boolean;
} = {}) {
  const face = h('span', { class: 'closet-door__face' });
  const button = h('button', { type: 'button', class: 'gbtn', 'aria-haspopup': 'dialog' }, 'Dolap');
  const redraw = (): void => face.replaceChildren(picture(closet.owner()));
  const windows = new Windows<'look'>(() => wardrobePane(closet, (outfit) => {
    redraw();
    onChange(outfit);
  }), () => pressed.focus());
  let pressed = button;
  const open = (by: HTMLButtonElement, at: Drawer | null): void => {
    pressed = by;
    drawer = at ?? drawer;
    closet.onOpen();
    windows.open('look');
  };
  const mirrored = h('button', { type: 'button', class: 'gbtn', 'aria-haspopup': 'dialog' }, 'Ayna');
  mirrored.addEventListener('click', () => open(mirrored, 'mirror'));
  button.addEventListener('click', () => open(button, withMirror ? 'look' : null));
  // Whoever presses the picture means the face in it
  face.addEventListener('click', () => (withMirror ? mirrored : button).click());
  redraw();
  return { el: h('div', { class: 'closet-door' }, face, ...(withMirror ? [mirrored] : []), button), redraw, toMirror: () => mirrored.click(), close: () => windows.close() };
}
