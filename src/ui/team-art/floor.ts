import type { Point } from '../../engine';
import { FONT, box, clamp01, disc, fade, shade, type Ctx } from '../scene/paint';
import { statusSign, bolt } from './building';
import { doorPlate, elevator, floorLight } from './decor';
import { softGlow } from './light';
import { cup, type Prop } from './people';
import type { FloorStatus } from './status';
import { write } from './text';

/** Middle of the sill, between the two racks of the office and under its clock. */
export const OFFICE_ELEVATOR = { x: 50, y: 28, w: 10.4, h: 13.4, front: { x: 50, y: 32 } } as const;

/** Which floor this is: no name over that. */
export const FLOOR_PLATE = doorPlate(OFFICE_ELEVATOR.x, OFFICE_ELEVATOR.y, OFFICE_ELEVATOR.w, OFFICE_ELEVATOR.h);

export interface ElevatorChoice {
  /** What the button says: "1".."4", or "B" for the basement. */
  readonly label: string;
  readonly color: string;
  readonly status?: FloorStatus;
  /** The basement while the fuse is blown. */
  readonly urgent?: boolean;
  /** Guests there and how many fit, if there is a limit. */
  readonly guests?: { readonly count: number; readonly max: number };
  /** Full, or the floor one is standing on. */
  readonly blocked?: boolean;
}

export interface OfficeElevatorState {
  readonly floor: { readonly label: string; readonly color: string };
  /** 0 shut .. 1 wide open. */
  readonly open: number;
  readonly motion?: 'up' | 'down';
  /** Buttons to choose from, while the viewer stands in front of it. */
  readonly choices?: readonly ElevatorChoice[];
  /** Index of the highlighted choice. */
  readonly selected?: number;
  /** 0..1 of the ride, while the viewer travels. */
  readonly ride?: number;
  /** On a release night the poster of the office hangs behind the elevator; it moves to the door. */
  readonly poster?: boolean;
  readonly calm?: boolean;
}

/** The elevator on the back wall. Drawn after the office itself and before the people. */
export function drawOfficeElevator(ctx: Ctx, state: OfficeElevatorState, time: number): void {
  const { x, y, w, h } = OFFICE_ELEVATOR;
  const { floor, open, motion, poster, calm = false } = state;
  // Housing: stands out from the wall as far as the racks do
  disc(ctx, x, y + 0.6, 9, 1.6, 'rgba(5, 8, 18, 0.45)');
  box(ctx, x - 7.4, y - h - 6.4, 14.8, h + 6.8, 0.9, '#202a42');
  box(ctx, x - 7.4, y - h - 6.4, 14.8, 1.1, 0.5, '#5b6a8f');
  elevator(ctx, x, y, w, h, { label: floor.label, color: floor.color, open, motion });
  // Call button
  const ready = calm ? 1 : 0.6 + 0.4 * Math.sin(time * 2.6);
  disc(ctx, x + 6.6, y - 6.2, 0.62, 0.62, '#0b1020');
  disc(ctx, x + 6.6, y - 6.2, 0.4, 0.4, state.choices ? '#ffd98a' : `rgba(255, 200, 97, ${ready})`);
  if (poster && open < 0.5) {
    ctx.save();
    ctx.translate(x - 2.4 - open * 5, y - 7.4);
    ctx.rotate(-0.05);
    box(ctx, -2.4, -2.6, 4.9, 5.4, 0.2, '#f7f1df');
    write(ctx, 'YENİ', 0, -1.2, { size: 1.5, fill: '#c4473d', align: 'center', weight: 800 });
    write(ctx, 'SÜRÜM', 0, 0.3, { size: 1.3, fill: '#c4473d', align: 'center', weight: 800 });
    write(ctx, 'ÇIKTI!', 0, 1.8, { size: 1.2, fill: '#7a5a3c', align: 'center', weight: 700 });
    disc(ctx, 0, -2.3, 0.35, 0.35, '#6fb7ff');
    ctx.restore();
  }
  if (open > 0.05) floorLight(ctx, x, y + 4, 15, 0.6 * open);
}

/** On the housing, beside the clock and not over it. */
export const LIFT_LAMP: Point = { x: 44.2, y: 8.3 };
export const WAY_SIGN = { x: 61.2, y: 17.4, size: 5.2 } as const;

/**
 * The red lamp over the lift: dark all night, and turning while the fuse is out. `turn` in radians,
 * `on` 0..1. Goes over the darkness.
 */
export function drawLiftLamp(ctx: Ctx, turn: number, on: number): void {
  const { x, y } = LIFT_LAMP;
  if (on > 0) {
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    softGlow(ctx, x, y - 1.4, 13, [255, 74, 64], 0.7 * on);
    // Two beams, half a turn apart: wider as they come round to us
    for (const d of [0, Math.PI]) {
      const [across, near] = [Math.sin(turn + d), Math.cos(turn + d)];
      const tip = { x: x + across * 44, y: y + 8.6 + near * 12 };
      const spread = 6 + 7 * (0.5 + 0.5 * near);
      const g = ctx.createLinearGradient(x, y, tip.x, tip.y);
      g.addColorStop(0, `rgba(255, 86, 74, ${0.42 * on})`);
      g.addColorStop(1, 'rgba(255, 60, 60, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(x, y - 2);
      ctx.lineTo(tip.x, tip.y - spread);
      ctx.lineTo(tip.x, tip.y + spread);
      ctx.fill();
    }
    ctx.restore();
  }
  box(ctx, x - 2, y - 0.5, 4, 1, 0.4, '#39435c');
  ctx.fillStyle = on > 0.2 ? '#ff5f52' : '#6b2a30';
  ctx.beginPath();
  ctx.ellipse(x, y - 0.4, 1.55, 2.3, 0, Math.PI, 0);
  ctx.fill();
  if (on > 0.2) disc(ctx, x + Math.cos(turn) * 0.55, y - 1.4, 0.55, 0.75, `rgba(255, 232, 222, ${on})`);
}

/** Where the lift leads while the fuse is out. */
export function drawWaySign(ctx: Ctx, on: number): void {
  if (on <= 0.02) return;
  const { x, y, size } = WAY_SIGN;
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  softGlow(ctx, x, y, 9, [255, 196, 110], 0.5 * on);
  ctx.restore();
  box(ctx, x - size / 2 - 1.4, y - 0.4, 2, 0.8, 0, '#39435c');
  box(ctx, x - size / 2, y - size / 2, size, size, 0.8, '#0b1020');
  box(ctx, x - size / 2 + 0.4, y - size / 2 + 0.4, size - 0.8, size - 0.8, 0.6, shade('#ffc861', on - 1));
  write(ctx, 'B', x, y + 0.2, { size: 4, fill: '#0b1020', align: 'center', weight: 800, family: FONT });
}

const BUTTON = { w: 14.6, h: 17, gap: 1.8, top: 40 } as const;

/** Boxes of the buttons, for drawing and for taps. */
export function choiceBoxes(count: number): readonly { readonly x: number; readonly y: number; readonly w: number; readonly h: number }[] {
  const all = count * BUTTON.w + (count - 1) * BUTTON.gap;
  return Array.from({ length: count }, (_, i) => ({ x: 50 - all / 2 + i * (BUTTON.w + BUTTON.gap), y: BUTTON.top, w: BUTTON.w, h: BUTTON.h }));
}

/** The panel with one button per destination. Drawn last, over the people. */
export function drawElevatorChoice(ctx: Ctx, { choices, selected, ride, calm = false }: OfficeElevatorState, time: number): void {
  if (ride !== undefined) {
    drawRide(ctx, ride, choices?.[selected ?? -1]);
    return;
  }
  if (!choices || choices.length === 0) return;
  const boxes = choiceBoxes(choices.length);
  const left = boxes[0]!.x - 2.6;
  const right = boxes.at(-1)!.x + BUTTON.w + 2.6;
  const top = BUTTON.top - 7.4;
  ctx.fillStyle = 'rgba(12, 17, 28, 0.94)';
  ctx.beginPath();
  ctx.moveTo(47, top + 0.4);
  ctx.lineTo(50, top - 3);
  ctx.lineTo(53, top + 0.4);
  ctx.fill();
  box(ctx, left, top, right - left, BUTTON.h + 10, 2.2, 'rgba(12, 17, 28, 0.94)');
  write(ctx, 'Hangi kata?', 50, top + 3.9, { size: 3.4, fill: '#ffd98a', align: 'center', weight: 700 });
  choices.forEach((choice, i) => {
    const b = boxes[i]!;
    const on = i === selected && !choice.blocked;
    const beat = calm || !choice.urgent ? 1 : 0.9 + 0.1 * Math.sin(time * 5);
    ctx.save();
    if (choice.blocked) fade(ctx, 0.45);
    if (on) box(ctx, b.x - 0.9, b.y - 0.9, b.w + 1.8, b.h + 1.8, 2.5, '#ffffff');
    box(ctx, b.x, b.y, b.w, b.h, 1.8, shade(choice.color, on ? -0.35 : -0.68));
    box(ctx, b.x, b.y, b.w, 1.2, 0.6, choice.color);
    disc(ctx, b.x + b.w / 2, b.y + 6.4, 4.2, 4.2, choice.color);
    fade(ctx, ctx.globalAlpha * beat);
    write(ctx, choice.label, b.x + b.w / 2, b.y + 6.6, { size: 5.4, fill: '#0c111c', align: 'center', weight: 800, family: FONT });
    fade(ctx, choice.blocked ? 0.45 : 1);
    const line = b.y + 13.8;
    if (choice.urgent) {
      bolt(ctx, b.x + 3, line, 1.6, '#ffd98a');
      write(ctx, 'sigorta', b.x + 5, line + 0.1, { size: 2.3, fill: '#ffe9c4', weight: 700, maxWidth: b.w - 5.6 });
    } else {
      if (choice.status) statusSign(ctx, b.x + 3.4, line, 1.6, choice.status);
      if (choice.guests) {
        const { count, max } = choice.guests;
        write(ctx, count >= max ? 'dolu' : `${count}/${max}`, b.x + b.w - 1.6, line + 0.1, { size: 2.9, fill: count >= max ? '#ff8a83' : '#e8edf6', align: 'right', weight: 700, family: FONT });
      } else if (choice.blocked) {
        write(ctx, 'burası', b.x + b.w - 1.4, line + 0.1, { size: 2.4, fill: '#e8edf6', align: 'right', weight: 700, maxWidth: 8.4 });
      }
    }
    ctx.restore();
  });
}

/** Three seconds inside the cabin. */
function drawRide(ctx: Ctx, ride: number, to: ElevatorChoice | undefined): void {
  const color = to?.color ?? '#ffd98a';
  const x = 50;
  const y = 45;
  box(ctx, x - 17, y - 6.6, 34, 13.2, 3, 'rgba(12, 17, 28, 0.94)');
  cabinIcon(ctx, x - 11, y, color, ride);
  if (to) {
    disc(ctx, x + 11, y, 4, 4, color);
    write(ctx, to.label, x + 11, y + 0.2, { size: 5, fill: '#0c111c', align: 'center', weight: 800, family: FONT });
  }
  box(ctx, x - 5.6, y - 0.7, 11, 1.4, 0.7, '#2a364b');
  box(ctx, x - 5.6, y - 0.7, Math.max(1.4, 11 * clamp01(ride)), 1.4, 0.7, color);
}

function cabinIcon(ctx: Ctx, x: number, y: number, color: string, ride: number): void {
  const bob = Math.sin(ride * 40) * 0.12;
  box(ctx, x - 0.2, y - 6.4, 0.4, 3, 0, '#7f91c4');
  box(ctx, x - 3, y - 3.8 + bob, 6, 8, 0.8, color);
  box(ctx, x - 2.3, y - 3 + bob, 4.6, 6.4, 0.3, '#fff1c4');
  disc(ctx, x, y - 0.6 + bob, 1.2, 1.2, '#4a3030');
  disc(ctx, x, y - 0.3 + bob, 0.95, 0.85, '#f0c39b');
  box(ctx, x - 1.2, y + 0.9 + bob, 2.4, 2.5, 0.7, '#6fb7ff');
}

/** Where to stand for coffee: first the machine, then the line, which folds back once. */
export const QUEUE_SLOTS: readonly Point[] = [
  { x: 50, y: 84 }, { x: 60, y: 84 }, { x: 70, y: 84 },
  { x: 65, y: 63 }, { x: 55, y: 63 }, { x: 45, y: 63 }, { x: 35, y: 63 },
];

export interface CoffeeQueueState {
  /** Everybody at the machine or waiting for it. Nothing is drawn below two. */
  readonly length: number;
  /** 0..1 of the cup that is being brewed. */
  readonly brewing: number;
  readonly calm?: boolean;
}

/** Numbers on the floor and the cup in progress. Drawn before the people. */
export function drawQueueFloor(ctx: Ctx, { length, brewing }: CoffeeQueueState): void {
  if (length < 2) return;
  const slots = QUEUE_SLOTS.slice(0, length);
  ctx.strokeStyle = 'rgba(255, 224, 184, 0.28)';
  ctx.lineWidth = 0.7;
  ctx.setLineDash([1.6, 1.3]);
  ctx.beginPath();
  for (const slot of slots) ctx.lineTo(slot.x, slot.y + 0.4);
  ctx.stroke();
  ctx.setLineDash([]);
  slots.forEach((slot, i) => {
    disc(ctx, slot.x, slot.y + 0.4, 5.6, 2.3, i === 0 ? 'rgba(245, 184, 61, 0.85)' : 'rgba(255, 224, 184, 0.24)');
    disc(ctx, slot.x, slot.y + 0.4, 5, 1.9, i === 0 ? '#5a3a24' : 'rgba(20, 26, 44, 0.75)');
  });
  // Cup that fills up on the counter, seen by the whole line
  const [x, y] = [34, 90];
  disc(ctx, x, y, 3.5, 3.5, '#0c111c');
  disc(ctx, x, y, 2.7, 2.7, '#fff4e2');
  cup(ctx, x + 0.2, y + 0.5, 2.6, '#8a5434');
  ctx.strokeStyle = '#45d69a';
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.arc(x, y, 3.1, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * clamp01(brewing));
  ctx.stroke();
}

/** Rope and posts between the two rows. Sorted in with the people. */
export function queueProps({ length, calm = false }: CoffeeQueueState, time: number): readonly Prop[] {
  if (length < 2) return [];
  const posts = length > 3 ? [38, 55, 74] : [55, 65, 75];
  return [
    {
      y: 72,
      draw(ctx) {
        const sway = calm ? 0 : Math.sin(time * 1.2) * 0.2;
        for (const x of posts) {
          disc(ctx, x, 72, 1.7, 0.7, 'rgba(5, 8, 18, 0.45)');
          box(ctx, x - 1.3, 71.2, 2.6, 0.9, 0.4, '#c99a3a');
          box(ctx, x - 0.35, 64.6, 0.7, 7, 0.3, '#f5b83d');
          disc(ctx, x, 64.4, 0.8, 0.8, '#ffe09a');
        }
        ctx.lineCap = 'round';
        for (const [width, color] of [[1.1, '#7c2f3c'], [0.5, '#c4566a']] as const) {
          ctx.strokeStyle = color;
          ctx.lineWidth = width;
          ctx.beginPath();
          for (let i = 0; i + 1 < posts.length; i++) {
            ctx.moveTo(posts[i]!, 65.6);
            ctx.quadraticCurveTo((posts[i]! + posts[i + 1]!) / 2 + sway, 70.4, posts[i + 1]!, 65.6);
          }
          ctx.stroke();
        }
        // Far too official for one coffee machine
        const sign = posts.at(-1)!;
        box(ctx, sign - 4.6, 59, 9.2, 4.4, 0.7, '#f5b83d');
        box(ctx, sign - 4.2, 59.4, 8.4, 3.6, 0.5, '#2a1c1e');
        write(ctx, 'SIRA', sign, 61.3, { size: 2.6, fill: '#ffe0b8', align: 'center', weight: 800 });
      },
    },
  ];
}

/** Numbers of those who wait, on the floor in front of their feet. Drawn after the people. */
export function drawQueueNumbers(ctx: Ctx, { length }: CoffeeQueueState): void {
  if (length < 2) return;
  QUEUE_SLOTS.slice(1, length).forEach((slot, i) => {
    disc(ctx, slot.x + 4.6, slot.y + 1.2, 1.9, 1.9, '#0c111c');
    disc(ctx, slot.x + 4.6, slot.y + 1.2, 1.55, 1.55, '#ffe0b8');
    write(ctx, String(i + 1), slot.x + 4.6, slot.y + 1.3, { size: 2.2, fill: '#5a3a24', align: 'center', weight: 800, family: FONT });
  });
}
