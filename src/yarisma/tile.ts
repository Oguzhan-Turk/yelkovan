import { TINT, type Side } from '../ornek-salon/data';
import { INK } from '../ornek-salon/hall';
import { capitals, letter } from '../ornek-salon/label';
import { box, shade, type Ctx } from '../ui/scene/paint';
import { softGlow } from '../ui/team-art/light';

/**
 * A card of the word game (docs/kelime-oyunu.md §12). A closed word is a tile that stands out of the board; once it is
 * opened it has turned and lies in its bay, cut like a signpost towards the tower of its team. Height, outline and
 * silhouette tell the states apart; the colour only says it once more. Gold means one thing: ready to be opened.
 * Every screen and every name card draws with `drawCard`; (cx, top) is the middle of the upper edge of a card.
 */
export const CARD = { w: 130, h: 63 } as const;
export const GOLD = '#ffcf6b';
/** Whose a word is; undefined: nobody has turned it, and this screen does not know. */
export type State = Side | 'dull' | 'cat' | undefined;

export interface CardLook {
  /** 0..1 of the ring that fills while the button is held, and its colour. */
  readonly held?: number;
  readonly ring?: string;
  /** Under the pointer, or our own, 0..1: it comes towards us. */
  readonly up?: number;
  /** 1 is flat, 0 is seen from its edge. */
  readonly open?: number;
  /** Enough darts are on it: 0..1, breathing. It comes loose and gets its gold rim. */
  readonly ready?: number;
  /** Look here: 0..1. It is lifted and there is light behind it, in `tint` if that is given; no gold. */
  readonly call?: number;
  readonly tint?: string;
  /** Shakes its head: pixels. */
  readonly shake?: number;
  /** Not turned, and this screen knows whose it is: the narrator's key, or what is left at the end. */
  readonly key?: State;
  /** How much of the key has come up, 0..1. */
  readonly shown?: number;
  /** Turned: 0 it still stands out, 1 it lies in its bay. */
  readonly press?: number;
  /** Nobody's to press yet: a flat, pale tile. */
  readonly pale?: boolean;
}

/** What a card looks like without its colours. */
export interface Form {
  readonly stands: 'out' | 'loose' | 'in' | 'flat';
  /** The side its cut end points to, and the side of the band on a closed one: -1 left, 1 right. */
  readonly point: -1 | 0 | 1;
  readonly band: -1 | 0 | 1;
  readonly empty: boolean;
  readonly ears: boolean;
  readonly eyes: 'none' | 'shut' | 'open';
}
/** Blue sits on the left, red on the right. */
const towards = (state: State): -1 | 0 | 1 => (state === 'up' ? -1 : state === 'down' ? 1 : 0);
export function formOf(state: State, { key, ready = 0, pale = false }: CardLook = {}): Form {
  const cat = (state ?? key) === 'cat';
  return state
    ? { stands: 'in', point: towards(state), band: 0, empty: state === 'dull', ears: cat, eyes: cat ? 'open' : 'none' }
    : { stands: ready > 0 ? 'loose' : pale ? 'flat' : 'out', point: 0, band: towards(key), empty: false, ears: cat, eyes: cat ? 'shut' : 'none' };
}

const FACE = '#f9efd6';
const EDGE = '#b78a47';
const PALE = { up: '#d3e6fa', down: '#fdd7cd' } as const;
const FADED = { face: '#b9b4cc', edge: '#6f688c', ink: '#3a3456' } as const;
const NIGHT = '#221c30';
/** A tile with enough darts on it has come loose: so far out of its bay, and turned so much. */
const LOOSE = { lift: 5, turn: -0.045 } as const;
/** How wide the owner's end of a closed tile is. */
const BAND = 16;

/** Two words as two lines, cut at the space nearest their middle; null for one word. */
export function twoLines(text: string): readonly [string, string] | null {
  const cuts = [...text].flatMap((c, i) => (c === ' ' ? [i] : [])).sort((a, b) => Math.abs(2 * a + 1 - text.length) - Math.abs(2 * b + 1 - text.length));
  const at = cuts[0];
  return at === undefined ? null : [text.slice(0, at), text.slice(at + 1)];
}

const widths = new Map<string, number>();
function widthOf(ctx: Ctx, caps: string): number {
  let wide = widths.get(caps);
  if (wide === undefined) { ctx.save(); ctx.globalAlpha = 0; wide = letter(ctx, caps, 0, 0, INK, 1); ctx.restore(); widths.set(caps, wide); }
  return wide;
}
/** The two lines this text needs on a card that leaves it `room`, or null while one will do. */
const broken = (ctx: Ctx, text: string, room: number, scale = 1.06): readonly [string, string] | null =>
  (text && widthOf(ctx, capitals(text)) * scale > room ? twoLines(capitals(text)) : null);
/** The word in the game's own letters, never wider than `room`; two words that are too long for one line lie in two. */
function word(ctx: Ctx, text: string, x: number, y: number, fill: string, room: number, scale = 1.06): void {
  if (!text) return;
  const caps = capitals(text);
  const parts = broken(ctx, text, room, scale);
  if (!parts) { letter(ctx, caps, x, y, fill, Math.min(scale, room / widthOf(ctx, caps))); return; }
  const small = Math.min(scale * 0.84, room / Math.max(...parts.map((p) => widthOf(ctx, p))));
  parts.forEach((p, i) => letter(ctx, p, x, y + (i ? 8.5 : -8.5), fill, small));
}

/** The wall of the board inside its frame: lit from above, with a bay for every word. */
export function wall(ctx: Ctx, x: number, y: number, w: number, h: number, bays: readonly { readonly x: number; readonly y: number }[]): void {
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 9); ctx.clip();
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, '#243063');
  g.addColorStop(0.55, '#1a2348');
  g.addColorStop(1, '#131a3a');
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);
  softGlow(ctx, x + w / 2, y + h * 0.3, w * 0.62, [96, 128, 235], 0.3);
  // The frame throws its shadow on it
  const top = ctx.createLinearGradient(0, y, 0, y + 22);
  top.addColorStop(0, 'rgba(4, 6, 20, 0.6)');
  top.addColorStop(1, 'rgba(4, 6, 20, 0)');
  ctx.fillStyle = top;
  ctx.fillRect(x, y, w, 22);
  for (const side of [0, 1]) {
    const s = ctx.createLinearGradient(side ? x + w : x, 0, side ? x + w - 14 : x + 14, 0);
    s.addColorStop(0, 'rgba(4, 6, 20, 0.45)');
    s.addColorStop(1, 'rgba(4, 6, 20, 0)');
    ctx.fillStyle = s;
    ctx.fillRect(side ? x + w - 14 : x, y, 14, h);
  }
  ctx.restore();
  for (const b of bays) bay(ctx, b.x, b.y);
}
/** Where a tile belongs: a shallow hollow, dark at its upper edge and light at its lower one. */
function bay(ctx: Ctx, cx: number, top: number): void {
  const { w, h } = CARD;
  box(ctx, cx - w / 2 - 1, top, w + 2, h + 1, 8, '#060919');
  box(ctx, cx - w / 2 - 1, top + 3, w + 2, h - 2, 8, '#0e1431');
  box(ctx, cx - w / 2 + 7, top + h, w - 14, 1.2, 0.6, 'rgba(150, 172, 255, 0.3)');
}

/** How far a closed tile is out of its place. */
const liftOf = ({ up = 0, call = 0, ready = 0, held = 0 }: CardLook): number => up * 3 + call * 5 + (ready > 0 ? LOOSE.lift : 0) - (held > 0 ? 3 : 0);
/**
 * Whatever sticks on a closed tile, or lies over it, moves with it: `paint` draws in the places of a tile that lies still.
 */
export function onTile(ctx: Ctx, cx: number, top: number, look: CardLook, paint: () => void): void {
  const { ready = 0, shake = 0 } = look;
  ctx.save();
  ctx.translate(cx + shake, top + CARD.h / 2);
  if (ready > 0) ctx.rotate(LOOSE.turn);
  ctx.translate(-cx, -top - CARD.h / 2 - liftOf(look));
  paint();
  ctx.restore();
}

/** A turned tile comes down into its bay: a little too deep, and up again. `press` 0..1; how high it still stands. */
export function standsOut(press: number): number {
  const lands = 0.62;
  if (press >= 1) return 0;
  return press < lands ? 6 * (1 - (press / lands) ** 2) : -1.6 * Math.sin((Math.PI * (press - lands)) / (1 - lands));
}
/** The moment of `press` at which it lands, for the sound. */
export const LANDS = 0.62;

function ears(ctx: Ctx, y: number, fill: string, edge: string, width: number): void {
  const { w } = CARD;
  ctx.lineJoin = 'round';
  for (const d of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(d * (w / 2 - 6), y + 4);
    ctx.lineTo(d * (w / 2 - 11), y - 10);
    ctx.lineTo(d * (w / 2 - 28), y + 4);
    ctx.closePath();
    ctx.strokeStyle = edge; ctx.lineWidth = width; ctx.stroke();
    ctx.fillStyle = fill; ctx.fill();
  }
}
/** Asleep behind its tile, awake once somebody has opened it. */
function eyes(ctx: Ctx, y: number, awake: boolean, k = 1): void {
  for (const d of [-1, 1]) {
    const x = d * 15 * k;
    if (awake) {
      ctx.fillStyle = GOLD;
      ctx.beginPath(); ctx.ellipse(x, y, 7.5 * k, 5 * k, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#07060b';
      ctx.beginPath(); ctx.ellipse(x, y, 1.7 * k, 4.6 * k, 0, 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.strokeStyle = '#c9a65c'; ctx.lineWidth = 2.2 * k; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.arc(x, y - 3 * k, 6.5 * k, Math.PI * 0.18, Math.PI * 0.82); ctx.stroke();
    }
  }
}
/** The cat by itself, larger than on a card and with no word; (0, 0) is its middle. `shut`: in the middle of a blink. */
export function catTile(ctx: Ctx, shut: boolean): void {
  const { w, h } = CARD;
  ears(ctx, -h / 2, '#07060b', GOLD, 4);
  box(ctx, -w / 2 - 2, -h / 2 - 2, w + 4, h + 4, 9, GOLD);
  box(ctx, -w / 2, -h / 2, w, h, 7, '#07060b');
  ears(ctx, -h / 2, '#07060b', '#07060b', 0.5);
  eyes(ctx, 0, !shut, 1.5);
}

/** A signpost: one end is cut to a point, towards `d`. */
function post(ctx: Ctx, y: number, w: number, h: number, d: -1 | 1, deep: number): void {
  const [tip, back] = [d * (w / 2), -d * (w / 2)];
  const r = 5;
  ctx.beginPath();
  ctx.moveTo(tip, y + h / 2);
  ctx.lineTo(tip - d * deep, y);
  ctx.lineTo(back + d * r, y);
  ctx.quadraticCurveTo(back, y, back, y + r);
  ctx.lineTo(back, y + h - r);
  ctx.quadraticCurveTo(back, y + h, back + d * r, y + h);
  ctx.lineTo(tip - d * deep, y + h);
  ctx.closePath();
}

/** A word that has been turned, in its bay. (0, 0) is the middle of the card's upper edge. */
function turned(ctx: Ctx, text: string, state: Exclude<State, undefined>, press: number): void {
  const { w, h } = CARD;
  const [pw, ph, py] = [w - 8, h - 11, 7];
  const out = standsOut(press);
  // Still on its way down: its shadow is under it
  if (out > 0.3) box(ctx, -pw / 2 + 2, py + 3, pw - 4, ph, 7, `rgba(3, 4, 16, ${0.07 * out})`);
  ctx.translate(0, -out);
  if (state === 'dull') {
    // Nobody's: the bay is empty, and the word is left on its floor
    if (out > 0.3) box(ctx, -pw / 2, py, pw, ph, 5, `rgba(120, 130, 180, ${0.09 * out})`);
    ctx.save();
    ctx.setLineDash([7, 5]);
    ctx.strokeStyle = '#4b5688'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.roundRect(-pw / 2 + 1, py + 1, pw - 2, ph - 2, 5); ctx.stroke();
    ctx.restore();
    word(ctx, text, 0, py + ph / 2, '#99a4d6', pw - 22, 1);
    return;
  }
  if (state === 'cat') {
    ears(ctx, py, '#07060b', GOLD, 4);
    box(ctx, -pw / 2 - 1.5, py - 1.5, pw + 3, ph + 3, 6.5, GOLD);
    box(ctx, -pw / 2, py, pw, ph, 5, '#07060b');
    ears(ctx, py, '#07060b', '#07060b', 0.5);
    const two = !!broken(ctx, text, pw - 24, 0.94);
    eyes(ctx, py + (two ? 9 : 12), true, two ? 0.75 : 1);
    word(ctx, text, 0, py + ph / 2 + (two ? 8 : 9), GOLD, pw - 24, 0.94);
    return;
  }
  const d = state === 'up' ? -1 : 1;
  const color = TINT[state];
  ctx.save();
  post(ctx, py, pw, ph, d, 15);
  ctx.fillStyle = color; ctx.fill();
  ctx.clip();
  // The rim of the bay lies on it as a shadow
  ctx.fillStyle = shade(color, -0.32); ctx.fillRect(-w / 2, py, w, 3);
  ctx.fillStyle = shade(color, 0.22); ctx.fillRect(-w / 2, py + ph - 2, w, 2);
  ctx.restore();
  // The cut once more, inside: it reads as an arrow from across the room
  ctx.strokeStyle = shade(color, -0.4); ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.beginPath();
  const tip = d * (pw / 2 - 9);
  ctx.moveTo(tip - d * 11, py + 8); ctx.lineTo(tip, py + ph / 2); ctx.lineTo(tip - d * 11, py + ph - 8);
  ctx.stroke();
  word(ctx, text, -d * 9, py + ph / 2 + 0.5, INK, pw - 31, 1);
}

/** A tile that has not been turned. (0, 0) is the middle of the card's upper edge, before it is lifted. */
function closed(ctx: Ctx, text: string, look: CardLook): void {
  const { w, h } = CARD;
  const { key, shown = 1, ready = 0, call = 0, tint = '#ffe9b8', pale = false } = look;
  const form = formOf(undefined, look);
  const lift = liftOf(look);
  // How far it stands out of the wall
  const thick = form.stands === 'loose' ? 10 : form.stands === 'flat' ? 3 : 6;
  if (ready > 0) softGlow(ctx, 0, h / 2, 104, [255, 207, 107], 0.35 + 0.3 * ready);
  if (call > 0) glow(ctx, h / 2, tint, call);
  ctx.translate(0, h / 2);
  if (ready > 0) ctx.rotate(LOOSE.turn);
  ctx.translate(0, -h / 2);
  // Its shadow on the wall, from the lamps above
  const far = Math.max(0, lift);
  if (!pale) {
    box(ctx, -w / 2 + 3, 6 + far * 0.6 - lift, w - 6, h + far * 0.5, 9, 'rgba(3, 4, 16, 0.34)');
    box(ctx, -w / 2 + 1, 3 + far * 0.3 - lift, w - 2, h + far * 0.3, 8, 'rgba(3, 4, 16, 0.4)');
  }
  ctx.translate(0, -lift);
  // A call in a colour is framed in it as well: the light behind a tile alone is faint
  if (call > 0 && look.tint) {
    ctx.save();
    ctx.globalAlpha *= Math.min(1, call) * 0.85;
    box(ctx, -w / 2 - 3.5, -3.5, w + 7, h + 7, 10, look.tint);
    ctx.restore();
  }
  const side = key === 'up' || key === 'down' ? key : null;
  const cat = key === 'cat' && shown > 0.5;
  const base = pale ? FADED.face : FACE;
  const edge = pale ? FADED.edge : side && shown > 0.5 ? shade(EDGE, -0.05) : cat ? '#0b0912' : EDGE;
  if (ready > 0) box(ctx, -w / 2 - 3.5, -3.5, w + 7, h + 7 + (thick - 6), 10, GOLD);
  // The one tile nobody may open is the one dark thing on the wall: its edge is brass, or it would be lost there
  const rim = cat ? '#c79a52' : INK;
  if (cat) ears(ctx, 2, NIGHT, rim, 4.4);
  box(ctx, -w / 2, 0, w, h + (thick - 6), 7, rim);
  box(ctx, -w / 2 + 2, 2, w - 4, h - 4 + (thick - 6), 5.5, edge);
  const fh = h - 4 - 6;
  ctx.save();
  ctx.beginPath(); ctx.roundRect(-w / 2 + 2, 2, w - 4, fh, 5.5); ctx.clip();
  const paint = (face: string, lighter: number): void => {
    const g = ctx.createLinearGradient(0, 2, 0, 2 + fh);
    g.addColorStop(0, shade(face, lighter));
    g.addColorStop(1, shade(face, -0.06));
    ctx.fillStyle = g;
    ctx.fillRect(-w / 2, 0, w, h);
  };
  paint(base, pale ? 0.12 : 0.4);
  // The key comes up over the cream
  if ((side || key === 'cat') && shown > 0) {
    ctx.save();
    ctx.globalAlpha *= Math.min(1, shown);
    paint(side ? PALE[side] : NIGHT, side ? 0.4 : 0.1);
    ctx.restore();
  }
  const band = side ? BAND * Math.min(1, Math.max(0, shown)) : 0;
  if (side && band > 2) {
    // Its owner's end, on the side of their tower
    const d = form.band || 1;
    const bx = d < 0 ? -w / 2 + 2 : w / 2 - 2 - band;
    ctx.fillStyle = TINT[side]; ctx.fillRect(bx, 0, band, h);
    ctx.fillStyle = INK; ctx.fillRect(d < 0 ? bx + band : bx - 2, 0, 2, h);
    ctx.strokeStyle = INK; ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const mx = bx + band / 2 + d * 2.5;
    ctx.beginPath(); ctx.moveTo(mx - d * 5.5, 2 + fh / 2 - 9); ctx.lineTo(mx, 2 + fh / 2); ctx.lineTo(mx - d * 5.5, 2 + fh / 2 + 9); ctx.stroke();
  }
  ctx.restore();
  if (cat) ears(ctx, 2, shade(NIGHT, 0.1), NIGHT, 0.5);
  // One line of light along its upper edge, one of shade where the face ends
  if (!pale) box(ctx, -w / 2 + 8, 3.6, w - 16, 1.6, 0.8, cat ? 'rgba(255, 255, 255, 0.16)' : 'rgba(255, 255, 255, 0.9)');
  box(ctx, -w / 2 + 2, 2 + fh - 1, w - 4, 1.4, 0, 'rgba(25, 19, 24, 0.4)');
  const cy = 2 + fh / 2;
  if (cat) {
    const two = !!broken(ctx, text, w - 30, 0.94);
    eyes(ctx, cy - (two ? 16 : 11), false, two ? 0.75 : 1);
    word(ctx, text, 0, cy + (two ? 7 : 9), '#f8edd2', w - 30, 0.94);
  }
  else word(ctx, text, -form.band * (band / 2 + 1), cy, pale ? FADED.ink : INK, side ? w - band - 16 : w - 14);
}
const colours = new Map<string, readonly [number, number, number]>();
function glow(ctx: Ctx, y: number, tint: string, strength: number): void {
  let rgb = colours.get(tint);
  if (!rgb) colours.set(tint, (rgb = [1, 3, 5].map((i) => parseInt(tint.slice(i, i + 2), 16)) as [number, number, number]));
  softGlow(ctx, 0, y, 112, [...rgb], 0.85 * strength);
}

export function drawCard(ctx: Ctx, text: string, cx: number, top: number, state?: State, look: CardLook = {}): void {
  const { w, h } = CARD;
  const { held = 0, ring = GOLD, open = 1, shake = 0, press = 1 } = look;
  ctx.save();
  ctx.translate(cx + shake, top);
  ctx.scale(open, 1);
  if (state) turned(ctx, text, state, press);
  else {
    closed(ctx, text, look);
    if (held > 0) {
      // It fills around the card while the button is held
      const path = (): void => { ctx.beginPath(); ctx.roundRect(-w / 2 - 6, -6, w + 12, h + 12, 11); };
      ctx.lineCap = 'round';
      path(); ctx.strokeStyle = 'rgba(10, 8, 20, 0.85)'; ctx.lineWidth = 9; ctx.stroke();
      ctx.save(); path(); ctx.setLineDash([2 * (w + h + 24) * 0.97 * held, 999]); ctx.strokeStyle = ring; ctx.lineWidth = 5.5; ctx.stroke(); ctx.restore();
    }
  }
  ctx.restore();
}
