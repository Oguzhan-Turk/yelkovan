import type { Point } from '../../engine';
import { box, clamp01, disc, label, shade, type Ctx } from './paint';

export interface CharacterPose {
  /** Feet position. */
  readonly at: Point;
  /** Unit-ish vector; blended by the caller so turning looks smooth. */
  readonly facing: Point;
  /** Walk cycle angle. */
  readonly stride: number;
  /** 0 standing, 1 walking; blended by the caller. */
  readonly gait: number;
  readonly hoodie: string;
  readonly energy: number;
  /** Seconds, for breathing, blinking and dozing. */
  readonly time: number;
  /** Height off the ground. */
  readonly hop: number;
  /** Holding a fresh coffee. */
  readonly mug: boolean;
  /** Typing at a station. */
  readonly working: boolean;
  /** 1 right after a mistake, fading to 0. */
  readonly dismay: number;
  /** Turns idle motion off. */
  readonly calm: boolean;
}

const SKIN = '#f0c39b';
const HAIR = '#4a3030';
const JEANS = '#39486b';
const INK = '#221a24';

/** A small sleep-deprived developer, about 17 units tall. */
export function drawCharacter(ctx: Ctx, pose: CharacterPose): void {
  const { facing: f, stride, gait, hoodie, energy, time, calm } = pose;
  const back = f.y < -0.45;
  const side = Math.abs(f.x);
  const sleepy = clamp01((0.4 - energy) / 0.3);
  const swing = Math.sin(stride) * gait;
  const breath = calm ? 0 : Math.sin(time * 2.2) * 0.12 * (1 - gait);
  const bob = Math.abs(Math.cos(stride)) * 0.7 * gait;
  const slump = sleepy * 0.7;

  ctx.save();
  ctx.translate(pose.at.x, pose.at.y);
  const lift = clamp01(pose.hop / 5);
  disc(ctx, 0, 0, 4.4 - lift * 1.4, 1.6 - lift * 0.5, `rgba(4, 6, 14, ${0.5 - lift * 0.2})`);
  ctx.translate(0, -pose.hop);

  // Legs: swing sideways when seen from the side, lift when seen from the front.
  for (const leg of [-1, 1]) {
    const phase = swing * leg;
    const x = leg * (1.7 - side * 0.7) + phase * 2 * f.x;
    const up = Math.max(0, phase) * (0.5 + 0.9 * (1 - side));
    box(ctx, x - 1.15, -4 - up, 2.3, 3.6, 0.9, JEANS);
    box(ctx, x - 1.3 + f.x * 0.4, -1.1 - up, 2.6, 1.5, 0.7, '#f3f5fa');
  }

  ctx.translate(0, -bob);
  // A slight lean into the walk.
  ctx.rotate(f.x * gait * 0.07);

  const w = 7.6 - side * 1.1;
  const arm = (dir: number): void => {
    const reach = pose.working ? 1.2 + (calm ? 0 : Math.sin(time * 26 + dir * 2) * 0.45) : 0;
    const x = dir * (w / 2 + 0.3) + swing * -dir * 1.5 * f.x;
    const y = -8.2 + breath - reach + swing * dir * 0.8 * (1 - side);
    box(ctx, x - 1.05, y, 2.1, 4.4, 1.05, shade(hoodie, -0.22));
    disc(ctx, x, y + 4.5, 0.95, 0.95, SKIN);
  };
  // The far arm goes behind the body when seen from the side.
  if (side > 0.45) arm(f.x > 0 ? -1 : 1);

  box(ctx, -w / 2, -9.4 + breath, w, 6.8 - breath, 2.4, hoodie);
  box(ctx, -w / 2, -4, w, 1.4, 0.7, shade(hoodie, -0.25));
  if (back) {
    // The hood hangs down the back.
    disc(ctx, 0, -8.4 + breath, 2.7, 1.9, shade(hoodie, -0.2));
  } else {
    box(ctx, -1.9 + f.x * 1.2, -6.2, 3.8, 1.9, 0.8, shade(hoodie, -0.14));
    ctx.strokeStyle = shade(hoodie, 0.7);
    ctx.lineWidth = 0.32;
    ctx.beginPath();
    for (const d of [-0.8, 0.8]) {
      ctx.moveTo(d + f.x * 1.4, -8.6 + breath);
      ctx.lineTo(d + f.x * 1.4, -7 + breath);
    }
    ctx.stroke();
  }

  if (side > 0.45) arm(f.x > 0 ? 1 : -1);
  else {
    arm(-1);
    arm(1);
  }

  if (pose.mug && !back) {
    const x = (f.x >= 0 ? 1 : -1) * (w / 2 + 0.9);
    box(ctx, x - 1.1, -6.2, 2.2, 2.4, 0.5, '#f8f4ea');
    box(ctx, x - 0.8, -6.2, 1.6, 0.6, 0.3, '#6d4327');
  }

  drawHead(ctx, pose, back, side, -12.9 + breath + slump, sleepy);
  ctx.restore();

  if (sleepy > 0.6 && !calm) {
    for (let i = 0; i < 2; i++) {
      const t = (time * 0.5 + i * 0.5) % 1;
      ctx.globalAlpha = Math.sin(t * Math.PI) * 0.9;
      label(ctx, 'z', pose.at.x + 5 + t * 3, pose.at.y - 17 - t * 5, 2.4 + t * 1.4, '#dfe7ff');
    }
    ctx.globalAlpha = 1;
  }
}

function drawHead(ctx: Ctx, pose: CharacterPose, back: boolean, side: number, y: number, sleepy: number): void {
  const { facing: f, stride, gait, hoodie, time, calm, dismay } = pose;
  const r = 4.5;
  ctx.save();
  ctx.translate(f.x * 0.5, y);

  // Hood collar behind the neck, then hair with a tuft that never got combed.
  disc(ctx, 0, 2.9, 3.7, 1.9, shade(hoodie, -0.3));
  const flick = Math.sin(stride * 2) * 0.35 * gait + (calm ? 0 : Math.sin(time * 1.7) * 0.12);
  ctx.fillStyle = HAIR;
  ctx.beginPath();
  ctx.moveTo(-1.6, -3.8);
  ctx.quadraticCurveTo(-1.8 + flick, -6.4, -2.9 + flick * 2, -6.7);
  ctx.quadraticCurveTo(-0.6 + flick, -6.9, 0.2, -4.6);
  ctx.quadraticCurveTo(0.8 + flick, -6.4, 2.1 + flick * 2, -6.5);
  ctx.quadraticCurveTo(1.6, -5.2, 2, -3.6);
  ctx.fill();
  disc(ctx, 0, 0, r, r * 0.96, HAIR);

  if (!back) {
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(0, 0, r, r * 0.96, 0, 0, Math.PI * 2);
    ctx.clip();
    const fx = f.x * 1.7;
    disc(ctx, fx, 1.4, 3.9, 3.6, SKIN);
    // Fringe
    ctx.fillStyle = HAIR;
    ctx.beginPath();
    ctx.moveTo(fx - 4.4, -0.6);
    ctx.quadraticCurveTo(fx - 1.6, 0.2, fx - 0.6, -1.5);
    ctx.quadraticCurveTo(fx + 1.4, -0.1, fx + 4.4, -0.8);
    ctx.lineTo(fx + 4.4, -5);
    ctx.lineTo(fx - 4.4, -5);
    ctx.fill();

    const gap = 1.65 - side * 0.4;
    const blink = !calm && time % 3.7 < 0.13;
    for (const d of [-1, 1]) {
      const x = fx + d * gap + f.x * 0.5;
      if (blink) {
        box(ctx, x - 0.7, 1.2, 1.4, 0.35, 0.15, INK);
      } else {
        const wide = dismay > 0.1 ? 1.25 : 1;
        disc(ctx, x, 1.2, 0.62 * wide, 0.92 * wide, INK);
        disc(ctx, x + 0.2, 0.85, 0.2, 0.24, '#ffffff');
        if (sleepy > 0) {
          // Eyelids come down and bags appear as the coffee wears off.
          box(ctx, x - 0.85, 0.1, 1.7, 0.25 + sleepy * 0.95, 0.2, shade(SKIN, -0.12));
          box(ctx, x - 0.65, 2.25, 1.3, 0.28, 0.14, `rgba(120, 80, 110, ${sleepy * 0.7})`);
        }
      }
    }
    ctx.strokeStyle = INK;
    ctx.lineWidth = 0.35;
    ctx.lineCap = 'round';
    ctx.beginPath();
    if (dismay > 0.1) ctx.ellipse(fx + f.x * 0.5, 3.3, 0.55, 0.65, 0, 0, Math.PI * 2);
    else ctx.arc(fx + f.x * 0.5, 2.5, 0.9, 0.35, Math.PI - 0.35);
    ctx.stroke();
    ctx.restore();
  }

  // Headphones
  ctx.strokeStyle = '#1c2233';
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.arc(0, -0.2, r + 0.15, Math.PI * 1.05, Math.PI * 1.95);
  ctx.stroke();
  for (const d of [-1, 1]) {
    // From the side only the near cup is visible, further in on the head.
    if (side > 0.6 && d === Math.sign(f.x)) continue;
    const x = d * (r + 0.1) + (side > 0.6 ? f.x * 3.4 : 0);
    box(ctx, x - 0.95, -0.9, 1.9, 3.2, 0.9, '#1c2233');
    box(ctx, x - 0.4, -0.2, 0.8, 1.8, 0.4, hoodie);
  }
  ctx.restore();
}

/** Role portrait for the menus. */
export function drawPortrait(canvas: HTMLCanvasElement, hoodie: string, size: number): void {
  const scale = window.devicePixelRatio || 1;
  canvas.width = size * scale;
  canvas.height = size * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.scale((size * scale) / 22, (size * scale) / 22);
  drawCharacter(ctx, {
    at: { x: 11, y: 20.4 }, facing: { x: 0, y: 1 }, stride: 0, gait: 0, hoodie, energy: 1,
    time: 1, hop: 0, mug: true, working: false, dismay: 0, calm: true,
  });
}
