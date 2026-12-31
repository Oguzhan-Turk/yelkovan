import { box, disc, type Ctx } from '../scene/paint';
import { softGlow } from './light';

/**
 * The way out of the waiting room: a glass door in the side wall, at the lower left, where the pavement
 * is seen to go on. Its inside belongs to the picture of the room, its outside to that of the house. It is
 * quiet: the lifts are what the room is about (docs/yonetmen.md §2).
 */
const DOOR = { top: 84.6, foot: 98.4 } as const;
/** In front of it, and never stepped on: feet end above it (LOBBY_ROOM). */
const MAT = { x: 2.2, y: 90.2, w: 17.6, h: 6.4 } as const;

export function drawWayOut(ctx: Ctx): void {
  const { top, foot } = DOOR;
  // Light of the street lamp, in through the door
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  const light = ctx.createLinearGradient(0, 0, 26, 0);
  light.addColorStop(0, 'rgba(255, 206, 128, 0.5)');
  light.addColorStop(1, 'rgba(255, 206, 128, 0)');
  ctx.fillStyle = light;
  ctx.beginPath();
  for (const [x, y] of [[0, top + 2.6], [27, top - 1], [27, foot], [0, foot]] as const) ctx.lineTo(x, y);
  ctx.fill();
  ctx.restore();
  box(ctx, 0, top, 1.1, foot - top, 0, '#e8c587');
  // Its glass leaf stands open into the room
  ctx.fillStyle = 'rgba(190, 220, 255, 0.2)';
  ctx.strokeStyle = '#c59a72';
  ctx.lineWidth = 0.6;
  ctx.beginPath();
  for (const [x, y] of [[0.6, top], [6.2, top - 1.8], [6.2, top + 5.4], [0.6, top + 7]] as const) ctx.lineTo(x, y);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  box(ctx, 5.5, top + 3, 0.4, 1.8, 0.2, '#ffd98a');
  exitSign(ctx);
  const { x, y, w, h } = MAT;
  box(ctx, x - 0.7, y - 0.7, w + 1.4, h + 1.4, 0.8, '#2c2440');
  box(ctx, x, y, w, h, 0.5, '#8a5a3c');
  box(ctx, x + 1, y + 0.9, w - 2, h - 1.8, 0.3, '#7a4c30');
  for (let i = 0; i < 8; i++) box(ctx, x + 2 + i * 1.8, y + 1.5, 0.7, h - 3, 0.2, '#9a6a48');
  // What has dripped from the umbrellas: whoever crosses it leaves wet steps for a while
  disc(ctx, 28.4, 91.2, 4.6, 1.3, 'rgba(150, 190, 255, 0.3)');
  disc(ctx, 31.8, 90.4, 2, 0.6, 'rgba(150, 190, 255, 0.3)');
  disc(ctx, 30.6, 90.9, 1.5, 0.28, 'rgba(225, 238, 255, 0.4)');
}

/** Green and lit, as over any door that leads out: somebody on their way, and an arrow. It hangs on the leaf of the door. */
function exitSign(ctx: Ctx): void {
  ctx.save();
  ctx.translate(3.2, DOOR.top + 1.1);
  ctx.transform(1, -0.3, 0, 1, 0, 0);
  box(ctx, -2.3, -1.7, 4.6, 3.4, 0.35, '#0f5a3a');
  box(ctx, -2.1, -1.5, 4.2, 3, 0.25, '#2fb673');
  ctx.strokeStyle = ctx.fillStyle = '#f4fff8';
  disc(ctx, 0.5, -0.85, 0.36, 0.36, '#f4fff8');
  ctx.lineWidth = 0.38;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const line of [[[0.5, -0.4], [0.7, 0.35], [0.2, 1.1]], [[0.7, 0.35], [1.35, 0.6], [1.6, 1]], [[-0.25, -0.05], [0.5, -0.3], [1.2, 0.05]]] as const) {
    ctx.beginPath();
    for (const [px, py] of line) ctx.lineTo(px, py);
    ctx.stroke();
  }
  ctx.beginPath();
  for (const [px, py] of [[-1.8, 0], [-0.9, -0.75], [-0.9, 0.75]] as const) ctx.lineTo(px, py);
  ctx.fill();
  ctx.globalCompositeOperation = 'screen';
  softGlow(ctx, 0, 0, 5, [90, 230, 160], 0.45);
  ctx.restore();
}

/** From the pavement: the open door and its awning. The origin is the lower left corner of the room, as in house.ts. */
export function drawStreetDoor(ctx: Ctx): void {
  const [from, to] = [DOOR.top - 100, DOOR.foot - 100];
  box(ctx, -3.1, from, 3.2, to - from, 0, '#c79a5c');
  box(ctx, -3.4, from - 0.9, 3.8, 1.1, 0.2, '#c59a72');
  for (let i = 0; i < 4; i++) box(ctx, -9.4 + i * 1.6, from - 2.6, 1.6, 2.4, 0.3, i % 2 ? '#a99f90' : '#8d5433');
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  softGlow(ctx, -4, -7, 14, [255, 200, 116], 0.3);
  ctx.restore();
}
