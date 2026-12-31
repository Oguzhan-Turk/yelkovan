import type { PartOf } from '../../meta/wardrobe';
import { drawMitten, drawPatch } from './hold';
import { CREAM, dusky, fill, lamps, light, limb, line, lit, tone, within, type Lamps, type Pen, type Side } from './light';
import { between, box, capsule, clamp01, ell, lerp, once, shape, type At } from './path';

/**
 * Everything below the head, in the kit's units: feet at the origin, up is negative. The shoulders are
 * a touch above the chin and there is no neck: the head stands in the collar of the hoodie.
 */

export const BODY = {
  /** The shoulder line, and the lower edge of the hoodie. */
  top: -56.8,
  hem: -23.6,
  /** Half the width at the shoulders and at the hem, and how much of it is left from the side. */
  shoulder: 20,
  waist: 20.6,
  /** Where the middle of the head is, and how large it is drawn: its own measures are 52 wide. */
  headY: -75.4,
  head: 0.84,
  /** How much higher a body is on a seat than standing in front of it: its hoodie ends where the seats of the game are. */
  seat: 9.4,
} as const;

export const DENIM = '#46598a';
const RUBBER = '#33473d';

/** Which way a body looks: `t` -1..1 to the left or right of the picture, `s` how far from straight ahead. */
export interface View {
  readonly t: number;
  readonly s: number;
  readonly back: boolean;
}

const sideOf = (d: number): Side => (d > 0 ? 'warm' : 'cool');

// --- Legs ------------------------------------------------------------------------

export interface Legs {
  readonly hoodie: string;
  readonly coat: boolean;
  /** Sine of the walk, -1..1, and how much of a walk it is. */
  readonly swing: number;
  readonly gait: number;
  /** Cosine of it: which foot is on its way forward. */
  readonly pass: number;
}

/** Two legs that stand or walk: swinging along the way they go, lifted where it goes towards us or away. */
export function drawLegs(pen: Pen, { t, s, back }: View, { hoodie, coat, swing, gait, pass }: Legs): void {
  // The near one is on the side that the body turns towards us, and it lies over the other one
  const near: 1 | -1 = (back ? t < 0 : t > 0) ? -1 : 1;
  for (const d of [-near, near] as const) {
    const phase = swing * d;
    const hip = d * 9.3 * (1 - s * 0.66);
    const foot = hip + phase * 11.5 * t;
    // From the side the foot that comes forward is off the ground, from the front the one that is up
    const up = lerp(Math.max(0, phase) * 6.6, Math.max(0, -pass * d * Math.sign(t || 1)) * 4.6 * gait, s);
    const far = s > 0.4 && d !== near;
    const lamp = s > 0.4 ? 'both' : sideOf(d);
    const jeans = coat ? RUBBER : DENIM;
    const top: At = [hip, -30];
    const ankle: At = [foot, -9 - up];
    const color = far ? tone(jeans, -0.2) : jeans;
    const leg = capsule(top, ankle, 6.1, 5.9);
    lit(pen, leg, color, coat ? dusky(limb(12.2, lamp)) : limb(12.2, lamp));
    if (coat) {
      const cuff = between(top, ankle, 0.62);
      fill(pen, capsule([cuff[0] - 5.4, cuff[1]], [cuff[0] + 5.4, cuff[1]], 1.5), tone(RUBBER, 0.2));
    }
    drawShoe(pen, [foot, -up], d, { t, s, back }, coat ? null : hoodie, far, phase * t * 0.2 * gait);
  }
}

/** From the front it is as wide as it is long from the side. `hoodie` null: a rubber boot. */
export function drawShoe(pen: Pen, [x, y]: At, d: number, { t, s, back }: View, hoodie: string | null, far = false, pitch = 0): void {
  const { c, plain } = pen;
  const bright = limb(15.8, s > 0.4 ? 'both' : sideOf(d));
  const lamp = hoodie ? bright : dusky(bright);
  const [cloth, sole] = hoodie ? ['#f3f5fa', '#bfc7da'] : ['#2b3c33', '#1d2a24'];
  // Its toe points where somebody goes
  const [left, right] = [x + d * 1.3 * (1 - s) + t * 2.6 - 7.9 - Math.max(0, -t) * 1.2, x + d * 1.3 * (1 - s) + t * 2.6 + 7.9 + Math.max(0, t) * 1.2];
  const toe = (way: number): number => lerp(5.4, way > 0 ? 6.4 : 4, clamp01(Math.abs(t)));
  c.save();
  if (pitch !== 0) {
    c.translate(x, y);
    c.rotate(-pitch);
    c.translate(-x, -y);
  }
  const upper = box(left, y - 7.8, right - left, 8.2, [toe(-t), toe(t), 2.2, 2.2]);
  fill(pen, upper, far ? tone(cloth, -0.16) : cloth);
  if (!plain) {
    fill(pen, box(left, y - 2.2, right - left, 2.6, [0, 0, 2.2, 2.2]), far ? tone(sole, -0.16) : sole);
    if (hoodie) {
      if (back) fill(pen, box(x + d * 1.3 - 1.6, y - 7, 3.2, 4.4, 1.2), hoodie);
      else fill(pen, box(x + d * 1.3 * (1 - s) + t * 0.6 - 2.9, y - 7.8, 5.8, 2.7, [0, 0, 1.6, 1.6]), hoodie);
    }
  }
  light(pen, [upper], lamp);
  c.restore();
}

/**
 * On a seat: thighs that come towards us, shins that hang from the knees. Drawn from the floor, in front of
 * the hoodie, whose hem has been lifted by `BODY.seat`. A raincoat falls over the knees.
 */
export function drawSeatedLegs(pen: Pen, { t, s }: View, hoodie: string, coat: boolean): void {
  const jeans = coat ? RUBBER : DENIM;
  for (const d of [t > 0 ? 1 : -1, t > 0 ? -1 : 1] as const) {
    const far = s > 0.4 && d * t > 0;
    const hip = d * 9.4 * (1 - s * 0.5);
    const knee: At = [hip + d * 0.9 + t * 15, -25.6 + (far ? -1 : 0)];
    const foot: At = [knee[0] - t * 1.2 + d * 0.5, -8];
    const lamp = s > 0.4 ? 'both' : sideOf(d);
    const shin = limb(12, lamp);
    lit(pen, capsule([knee[0], knee[1] + 3], foot, 6.2, 5.8), tone(jeans, far ? -0.3 : -0.16), coat ? dusky(shin) : shin);
    drawShoe(pen, [foot[0], 0], d, { t, s, back: false }, coat ? null : hoodie, far);
    if (!coat) lit(pen, capsule([hip, -30.5], knee, 7.2, 7.6), far ? tone(jeans, -0.16) : jeans, limb(14.8, lamp));
  }
}

/** How much lower (or higher) the trunk is than standing, for every way to sit. Seated on a sill, the origin is its edge. */
export const SEATS = { front: -BODY.seat, back: 0, floor: 16.6, sill: 21 } as const;
export type Sitting = keyof typeof SEATS;

/** On the ground: from the front the legs are crossed, from the side the knees are up. Behind somebody seen from the back they only peep out. */
export function drawFloorLegs(pen: Pen, { t, s, back }: View, hoodie: string, coat: boolean): void {
  const jeans = coat ? RUBBER : DENIM;
  // Crossed legs open out to a side view as the body turns
  const k = clamp01((s - 0.45) / 0.35);
  const way = Math.sign(t) || 1;
  const near: 1 | -1 = way > 0 ? -1 : 1;
  for (const d of [-near, near] as const) {
    const far = d !== near;
    const color = tone(jeans, far ? -0.16 : 0);
    const lamp = k > 0.5 ? 'both' : sideOf(d);
    const lamps_ = (wide: number): Lamps => (coat ? dusky(limb(wide, lamp)) : limb(wide, lamp));
    const hip: At = [d * 9 * (1 - k * 0.7), lerp(-9.6, -7.6, k)];
    const knee: At = [lerp(d * 24.6 + t * 4, way * (far ? 21 : 17.4), k), lerp(-7.4, far ? -24.6 : -21.8, k)];
    const foot: At = [lerp(-d * 8.4 + t * 5, way * (far ? 30 : 26), k), lerp(far ? -5.6 : -4.4, -8, k)];
    if (back && k < 0.5) {
      lit(pen, capsule(hip, knee, 6.8, 6.6), color, lamps_(13.4));
      continue;
    }
    const shoe = (): void => {
      if (k > 0.5) drawShoe(pen, [foot[0] + way * 1.4, 0], d, { t: way * Math.max(0.7, s), s: Math.max(0.7, s), back: false }, coat ? null : hoodie, far);
      else {
        // The sole of a crossed leg looks out from under the other knee
        const cloth = coat ? '#2b3c33' : '#f3f5fa';
        lit(pen, ell(foot[0] - d * 3.6, foot[1] + 0.4, 7, 4.3, -d * 0.16), far ? tone(cloth, -0.16) : cloth, lamps_(13));
      }
    };
    shoe();
    lit(pen, capsule(knee, foot, 6.5, 5.7), tone(color, -0.13), lamps_(12.6));
    lit(pen, capsule(hip, knee, 7.2, 6.9), color, lamps_(14));
  }
}

/** On an edge with nothing under the feet, whose height is the origin: thighs that come towards us, shins that hang and swing. */
export function drawSillLegs(pen: Pen, { t, s }: View, hoodie: string, coat: boolean, swing: number): void {
  const jeans = coat ? RUBBER : DENIM;
  for (const d of [t > 0 ? 1 : -1, t > 0 ? -1 : 1] as const) {
    const far = s > 0.4 && d * t > 0;
    const lamp = s > 0.4 ? 'both' : sideOf(d);
    const on = (wide: number): Lamps => (coat ? dusky(limb(wide, lamp)) : limb(wide, lamp));
    const own = swing * d;
    const hip = d * 9.4 * (1 - s * 0.6);
    const knee: At = [hip + d * 0.9 + t * 17, 1.4 + (far ? -1 : 0)];
    // From the front a leg that swings is only shorter; from the side it goes to and fro
    const foot: At = [knee[0] + own * 5 * t + t * 1.4, 19.6 - Math.max(0, own) * 2.4 * (1 - s)];
    lit(pen, capsule([knee[0], knee[1] + 2], foot, 6.2, 5.6), tone(jeans, far ? -0.32 : -0.18), on(12));
    drawShoe(pen, [foot[0], foot[1] + 8.4], d, { t, s, back: false }, coat ? null : hoodie, far, own * t * 0.16 - 0.12 * t);
    lit(pen, capsule([hip, -5], knee, 7.2, 7.7), far ? tone(jeans, -0.16) : jeans, on(15));
  }
}

// --- Trunk -----------------------------------------------------------------------

export interface Trunk {
  readonly hoodie: string;
  readonly emblem: PartOf<'back'>;
  /** How far the chest has risen. */
  readonly breath: number;
  /** Its hood is up, or it has none: nothing hangs down the back. */
  readonly bare: boolean;
}

const halves = (s: number): readonly [number, number] => [BODY.shoulder - s * 3.4, BODY.waist - s * 3.6];

function trunkPath(S: number, W: number, top: number, hem: number): Path2D {
  const r = 5.5;
  return once(`M ${-S + r} ${top} Q ${-S} ${top} ${-S - 0.4} ${top + r + 1} L ${-W} ${hem - 7} Q ${-W} ${hem} ${-W + 7} ${hem} L ${W - 7} ${hem} Q ${W} ${hem} ${W} ${hem - 7} L ${S + 0.4} ${top + r + 1} Q ${S} ${top} ${S - r} ${top} Z`);
}

/** Where a sleeve in front of the chest leaves its shadow. */
export type Cast = (path: Path2D) => void;

/** The hoodie without its sleeves. Hands back what draws the shadow of an arm on it. */
export function drawTrunk(pen: Pen, { t, s, back }: View, { hoodie, emblem, breath, bare }: Trunk): Cast {
  const { c, plain } = pen;
  const { hem } = BODY;
  const top = BODY.top - breath;
  const [S, W] = halves(s);
  const trunk = trunkPath(S, W, top, hem);
  if (s > 0.25 && !back && !bare) {
    // From the side the hood is seen where it lies: between the shoulder blades
    const d = -Math.sign(t);
    const out = (S - 0.6 + s * 1.8) * d;
    lit(pen, once(`M ${d * 6} ${top - 3.4} C ${d * 13} ${top - 4.4} ${out} ${top - 0.6} ${out} ${top + 5.4} C ${out} ${top + 10} ${out - d * 4} ${top + 11.6} ${d * 9} ${top + 10} Z`), tone(hoodie, -0.2), limb(16, d > 0 ? 'warm' : 'cool'));
  }
  fill(pen, trunk, hoodie);
  within(pen, trunk, () => {
    fill(pen, box(-30, hem - 6.4, 60, 7, 0), tone(hoodie, -0.2));
    if (back) return;
    const pw = 0.88 * (1 - s * 0.16);
    const [py, ph, x] = [hem - 8, 10.15, t * 7];
    const p = (v: number): number => x + v * pw;
    // The strings hang from the collar and the pocket sits on the belly: both go round with the body
    for (const d of [-1, 1]) {
      const at = t * 7.6 + d * (4 - s * 1.2);
      line(pen, once(`M ${at} ${top + 2} Q ${at + d * 0.8} ${top + 8} ${at + d * 0.4} ${top + 12.8 - (plain ? 2.5 : 0)}`), CREAM, plain ? 1.9 : 1.3);
      if (!plain) fill(pen, box(at + d * 0.4 - 1, top + 12.3, 2, 3.4, 0.8), '#ffc94d');
    }
    fill(pen, once(`M ${p(-10.5)} ${py - ph} L ${p(10.5)} ${py - ph} Q ${p(12.5)} ${py - ph} ${p(13)} ${py - ph + 2} L ${p(15.6)} ${py - 2} Q ${p(16)} ${py} ${p(14)} ${py} L ${p(-14)} ${py} Q ${p(-16)} ${py} ${p(-15.6)} ${py - 2} L ${p(-13)} ${py - ph + 2} Q ${p(-12.5)} ${py - ph} ${p(-10.5)} ${py - ph} Z`), tone(hoodie, -0.13));
  });
  if (s > 0.4) light(pen, [trunk], { ...lamps(26), shade: 0 });
  if (back) {
    if (emblem !== 'none') {
      c.save();
      c.translate(-t * 5, bare ? -41 : -34.6);
      c.scale(0.86 * (1 - s * 0.2), 0.86);
      drawPatch(pen, emblem);
      c.restore();
    }
  } else if (!bare) {
    // The soft ring where the hood meets the neckline; the chin lies on it: no skin, and nothing to balance on
    const x = t * 2.4;
    lit(pen, ell(x, top + 0.1, 14.6, 5.1), tone(hoodie, -0.1), lamps(29));
    fill(pen, ell(x, top - 1.1, 10.5, 3.3), tone(hoodie, -0.42));
  }
  return (path) => within(pen, trunk, () => {
    c.save();
    c.translate(-1.7, 1.9);
    fill(pen, path, '#24165c', 0.24);
    c.restore();
  });
}

/** From behind the hood lies on the shoulders, over the nape: drawn after the head. */
export function drawHoodDown(pen: Pen, { t }: View, hoodie: string, breath: number): void {
  const { c } = pen;
  const top = BODY.top - breath;
  const x = -t * 1.6;
  const hood = once(`M ${x - 15.6} ${top + 0.6} C ${x - 15.6} ${top - 5} ${x - 9} ${top - 2.6} ${x} ${top - 2} C ${x + 9} ${top - 2.6} ${x + 15.6} ${top - 5} ${x + 15.6} ${top + 0.6} C ${x + 17} ${top + 8} ${x + 8} ${top + 12.4} ${x} ${top + 13} C ${x - 8} ${top + 12.4} ${x - 17} ${top + 8} ${x - 15.6} ${top + 0.6} Z`);
  c.save();
  c.translate(-0.9, 1.5);
  fill(pen, hood, '#24165c', 0.2);
  c.restore();
  lit(pen, hood, tone(hoodie, -0.1), limb(30));
  // Where it opens
  fill(pen, once(`M ${x - 13} ${top - 0.6} Q ${x} ${top + 1.4} ${x + 13} ${top - 0.6} Q ${x + 8} ${top + 5} ${x} ${top + 5.2} Q ${x - 8} ${top + 5} ${x - 13} ${top - 0.6} Z`), tone(hoodie, -0.36));
}

/** The island's raincoat: wide at the hem, buttoned up. */
export function drawCoat(pen: Pen, { t, s, back }: View, { emblem, breath, color, cold }: { readonly emblem: PartOf<'back'>; readonly breath: number; readonly color: string; readonly cold: number }): Cast {
  const { c, plain } = pen;
  const top = BODY.top - breath + cold * 1.4;
  const [S, W, hem] = [BODY.shoulder + 0.8 - s * 3.4 - cold, 25 - s * 3.6 - cold * 1.6, -14];
  const coat = once(`M ${-S + 6} ${top} Q ${-S} ${top} ${-S - 0.6} ${top + 7} Q ${-S - 1} -34 ${-W} ${hem - 1.4} Q ${-W + 0.6} ${hem + 1} ${-W + 4} ${hem + 1.4} Q 0 ${hem + 5} ${W - 4} ${hem + 1.4} Q ${W - 0.6} ${hem + 1} ${W} ${hem - 1.4} Q ${S + 1} -34 ${S + 0.6} ${top + 7} Q ${S} ${top} ${S - 6} ${top} Z`);
  fill(pen, coat, color);
  within(pen, coat, () => {
    line(pen, once(`M -30 ${hem - 3.4} Q 0 ${hem + 1} 30 ${hem - 3.4}`), tone(color, -0.3), 1.8);
    if (back) return;
    const x = t * 7.4;
    line(pen, once(`M ${x} ${top} Q ${x + t} -34 ${x} -8`), tone(color, -0.3), plain ? 2 : 1.5);
    for (const y of [15, 24.6, 34.2]) fill(pen, ell(x + 4.8, top + y, 1.8, 1.8), '#fff1c4');
    if (!plain) for (const d of [-1, 1]) line(pen, once(`M ${x + d * 8} ${top + 26} L ${x + d * (17 - s * 3)} ${top + 25}`), tone(color, -0.28), 2.2);
  });
  light(pen, [coat], dusky(lamps(44)));
  if (back && emblem !== 'none') {
    c.save();
    c.translate(-t * 5, -38);
    drawPatch(pen, emblem);
    c.restore();
  }
  return (path) => within(pen, coat, () => {
    c.save();
    c.translate(-1.7, 1.9);
    fill(pen, path, '#6a3a0a', 0.24);
    c.restore();
  });
}

/** Around the collar, with one end that hangs down in front. */
export function drawScarf(pen: Pen, { t, s, back }: View, color: string, breath: number, hooded = false): void {
  // The hood of a raincoat falls over it
  if (back && hooded) return;
  const top = BODY.top - breath;
  const x = t * 2.4;
  if (!back) {
    const at = x + 5.4 - t * 4;
    const end = once(`M ${at - 4.6} ${top + 2} L ${at + 4.6} ${top + 2} L ${at + 5.2} ${top + 23} L ${at - 4.4} ${top + 23} Z`);
    fill(pen, end, tone(color, -0.1));
    if (!pen.plain) within(pen, end, () => fill(pen, box(at - 6, top + 19, 12, 2, 0), tone(color, 0.5)));
    light(pen, [end], lamps(9, 'warm'));
  }
  const W = 17.6 - s * 1.6;
  const ring = once(`M ${x - W} ${top - 1} C ${x - W - 1} ${top + 8} ${x - 8} ${top + 8.6} ${x} ${top + 8.6} C ${x + 8} ${top + 8.6} ${x + W + 1} ${top + 8} ${x + W} ${top - 1} Q ${x + W} ${top - 6} ${x} ${top - 6} Q ${x - W} ${top - 6} ${x - W} ${top - 1} Z`);
  lit(pen, ring, color, lamps(36));
  if (!pen.plain) line(pen, once(`M ${x - W + 2} ${top + 1} Q ${x} ${top + 6} ${x + W - 2} ${top + 0.4}`), tone(color, -0.22), 1.1, 0.8);
}

/** The paper face that somebody stuck on the hoodie. */
export function drawNote(pen: Pen, { t }: View, breath: number): void {
  const { c } = pen;
  c.save();
  c.translate(t * 7 + 11, BODY.top - breath + 11.4);
  c.rotate(0.1);
  fill(pen, box(-6.4, -6, 12.8, 12.8, 0.8), '#24165c', 0.18);
  fill(pen, box(-6, -6.4, 12.6, 12.6, 0.8), '#ffe27a');
  for (const d of [-2.2, 2.2]) fill(pen, ell(d, -1.8, 0.95, 1.3), '#5b4520');
  line(pen, shape('M -2.7 1.4 Q 0 4 2.7 1.4'), '#5b4520', 1.1);
  c.restore();
}

// --- Arms ------------------------------------------------------------------------

/** A sleeve from joint to joint, and the hand at its end. */
export interface Arm {
  readonly shoulder: At;
  readonly elbow: At;
  readonly wrist: At;
  readonly hand: At;
}

const THICK = 5.5;
const THIN = 4.8;
/** From the wrist to the middle of the hand. */
const PALM = 4.9;

/** Where the sleeve of one side begins. */
export const shoulderOf = (d: 1 | -1, { t, s, back }: View, breath: number): At => {
  const lead = (back ? -t : t) * d > 0;
  return [d * (21.6 - s * (lead ? 5.6 : 11)) + (lead ? 0 : t * 1.4), BODY.top + 5.4 - breath * 0.8];
};

/**
 * An arm that brings the hand to a place. It is as long as it has to be for that, within reason, and
 * the elbow goes out to `bend` (1 is the right of the picture).
 */
export function armTo(shoulder: At, hand: At, bend: number): Arm {
  const [dx, dy] = [hand[0] - shoulder[0], hand[1] - shoulder[1]];
  const far = Math.hypot(dx, dy) || 1;
  const reach = Math.min(far, 38);
  const end: At = [shoulder[0] + (dx / far) * reach, shoulder[1] + (dy / far) * reach];
  const [upper, fore] = [Math.max(9.6, reach * 0.46), Math.max(12.4, reach * 0.6)];
  const along = Math.min(upper, Math.max(-upper, (reach * reach + upper * upper - fore * fore) / (2 * reach)));
  const out = Math.min(upper * 0.98, Math.sqrt(Math.max(0, upper * upper - along * along)));
  const [ux, uy] = [dx / far, dy / far];
  // An elbow goes outwards and hangs down; between the two it is straight, so that it never jumps from one side to the other
  const way = Math.max(-1, Math.min(1, 1.6 * (-uy * bend + ux)));
  const elbow: At = [shoulder[0] + ux * along - uy * out * way, shoulder[1] + uy * along + ux * out * way];
  const [hx, hy] = [end[0] - elbow[0], end[1] - elbow[1]];
  const fl = Math.hypot(hx, hy) || 1;
  const back = Math.min(PALM, fl * 0.6);
  return { shoulder, elbow, wrist: [end[0] - (hx / fl) * back, end[1] - (hy / fl) * back], hand: end };
}

/** Three joints that are given, and the hand where the forearm points. */
export function armOf(shoulder: At, elbow: At, wrist: At): Arm {
  const [x, y] = [wrist[0] - elbow[0], wrist[1] - elbow[1]];
  const far = PALM / (Math.hypot(x, y) || 1);
  return { shoulder, elbow, wrist, hand: [wrist[0] + x * far, wrist[1] + y * far] };
}

export const blendArms = (a: Arm, b: Arm, t: number): Arm => (t <= 0 ? a : t >= 1 ? b : {
  shoulder: between(a.shoulder, b.shoulder, t), elbow: between(a.elbow, b.elbow, t), wrist: between(a.wrist, b.wrist, t), hand: between(a.hand, b.hand, t),
});

/** Which way the hand points, 0 is down. */
export const pointing = ({ elbow, hand }: Arm): number => Math.atan2(hand[1] - elbow[1], hand[0] - elbow[0]) - Math.PI / 2;

export interface Sleeve {
  readonly color: string;
  readonly skin: string;
  readonly side: Side;
  /** Which way the thumb is; 0: not seen. */
  readonly thumb: 1 | -1 | 0;
  /** The hand is around something and drawn with it. */
  readonly full?: boolean;
  /** 0..1: the hand goes up the sleeve. */
  readonly cold?: number;
  /** Which way the fingers point, where that is not the way of the arm; 0 is down. */
  readonly palm?: number;
  /** No screen glows where this sleeve is. */
  readonly dusk?: boolean;
}

const HANDS: Lamps = { warm: 0, cool: 0, shade: 0, blur: 0.4 };

export function drawArm(pen: Pen, arm: Arm, { color, skin, side, thumb, full = false, cold = 0, palm = pointing(arm), dusk = false }: Sleeve): void {
  const { shoulder, elbow, wrist, hand } = arm;
  const { c, plain } = pen;
  const mid = (THICK + THIN) / 2;
  const cloth = tone(color, -0.13);
  const parts = [capsule(shoulder, elbow, THICK, mid), capsule(elbow, wrist, mid, THIN)];
  for (const part of parts) fill(pen, part, cloth);
  const on = (wide: number): Lamps => (dusk ? dusky(limb(wide, side)) : limb(wide, side));
  light(pen, parts, on(THICK * 2));
  if (!plain) {
    c.save();
    c.translate(...wrist);
    c.rotate(pointing(arm));
    lit(pen, box(-THIN - 0.5, -0.6, THIN * 2 + 1, 4.8, 2.2), tone(color, -0.26), on(THIN * 2));
    c.restore();
  }
  if (!full) {
    const lamp = { ...HANDS, ...(side === 'cool' ? { cool: 2.1 } : { warm: 2.5 }) };
    drawMitten(pen, between(hand, wrist, cold * 0.5), palm, thumb, skin, lamp);
  }
}

/** The outline of an arm, for its shadow on the chest. */
export const armShadow = ({ elbow, wrist }: Arm): Path2D => capsule(elbow, wrist, THIN + 0.6);
