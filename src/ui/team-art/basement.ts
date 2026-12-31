import type { Point } from '../../engine';
import { FONT, box, clamp01, disc, fade, hexToRgb, noise, rgba, roundedPath, shade, type Ctx } from '../scene/paint';
import { bolt } from './building';
import { drawCatFigure } from './cats';
import type { SpectatorOwl } from './owl';
import { speckle } from './decor';
import { drawVeil, layer, type LightPool } from './layer';
import { softGlow } from './light';
import { owlProps, drawBodies, drawConfetti, drawTags, type Prop, type TagView, type TeamPerson } from './people';
import { write } from './text';

/** A little smaller than in the office: several people from every floor may turn up. */
export const BASEMENT_SCALE = 0.72;
export const BASEMENT_FLOOR = { x: 5, y: 42, w: 90, h: 52 } as const;
/** What stands around, as it covers the picture: nobody's feet belong in these. The last ones reach the walls. */
export const BASEMENT_OBSTACLES = [
  { x: -60, y: 60.5, w: 85.5, h: 36 }, // boiler
  { x: 20, y: 75, w: 20, h: 21.5 }, // bucket, mop and the sign
  { x: 77, y: 63, w: 80, h: 33 }, // something under a sheet
  { x: 62, y: 85, w: 95, h: 11 }, // cartons
] as const;
/** Middle of the lift plate in the floor: people come up from here, and leave from here. */
export const BASEMENT_LIFT: Point = { x: 50, y: 89.6 };
/** Middle of the fuse board. */
const BOARD_X = 50;

export type BasementPhase = 'dark' | 'holding' | 'restored';

export interface BasementSwitch {
  readonly name: string;
  readonly color: string;
  /** Somebody of this floor stands on its mark. */
  readonly held: boolean;
}

export interface BasementState {
  readonly phase: BasementPhase;
  /** Lowest floor first, 1 to 4. */
  readonly switches: readonly BasementSwitch[];
  /** 0..1 of the three seconds in which all must stay. */
  readonly hold: number;
  /** Seconds the phase has lasted; the lights come back over the first two. */
  readonly since: number;
  /** Until everybody has to pay. */
  readonly secondsLeft?: number;
  readonly people: readonly TeamPerson[];
  readonly owls: readonly SpectatorOwl[];
  /** How the names are drawn; without it, as if for the first time. */
  readonly tags?: TagView;
  readonly calm?: boolean;
}

const WALL = 37;
/** Where the pipe drips. */
const LEAK_X = 32;
const HOLD_SECONDS = 3;

/** Marks on the floor: whoever holds a switch stands exactly here. */
export function basementMarks(count: number): readonly Point[] {
  return Array.from({ length: count }, (_, i) => ({ x: BOARD_X + (i - (count - 1) / 2) * 20, y: 56 }));
}

/** 0 dark .. 1 bright. The tubes need a few tries, as they always do. */
export function lightsBack(since: number, calm = false): number {
  if (calm) return clamp01(since / 0.6);
  if (since < 0.12) return 0.55;
  if (since < 0.42) return 0.12;
  if (since < 0.6) return 0.75;
  if (since < 0.85) return 0.3;
  return clamp01(0.55 + (since - 0.85) * 0.9);
}

export function drawBasement(ctx: Ctx, state: BasementState, time: number): void {
  const { phase, switches, hold, since, people, owls, calm = false } = state;
  const t = calm ? 1 : time;
  const light = phase === 'restored' ? lightsBack(since, calm) : 0;
  const marks = basementMarks(switches.length);

  layer(ctx, `basement:${switches.map((s) => s.name + s.color).join()}`, 0, 0, 100, 100, (c) => drawStatic(c, switches, marks));
  drawBoiler(ctx, t, light, calm);
  drawDrip(ctx, t, calm);
  switches.forEach((sw, i) => {
    drawSwitch(ctx, sw, i, marks[i]!.x, phase, since, calm);
    drawMark(ctx, sw, marks[i]!, phase, hold, t, calm);
  });
  drawBodies(ctx, people, [...props(t, light, calm), ...owlProps(owls, BASEMENT_SCALE)], t, BASEMENT_SCALE, calm);

  const flicker = calm ? 0 : Math.sin(t * 9) * 0.5;
  if (light < 1) {
    const pools: LightPool[] = [
      ...people.map(({ at }) => ({ x: at.x, y: at.y - 6, r: 17 + flicker, strength: 0.85 })),
      { x: BASEMENT_LIFT.x, y: BASEMENT_LIFT.y, r: 17, strength: 0.6 },
      // The fuse board has its own battery
      ...marks.map(({ x }) => ({ x, y: 21, r: 15, strength: 0.62 })),
      ...marks.map(({ x, y }) => ({ x, y, r: 10, strength: 0.4 })),
      { x: 13, y: 78, r: 13, strength: 0.4 },
    ];
    drawVeil(ctx, `rgba(7, 8, 24, ${0.88 * (1 - light)})`, pools);
    drawDarkness(ctx, people, marks, switches, t, 1 - light, calm);
  }
  drawTubes(ctx, light);
  drawMaster(ctx, state, t);
  drawTags(ctx, people, owls, { scale: BASEMENT_SCALE, calm, view: state.tags });
  if (phase === 'restored' && since > 0.85) {
    ctx.save();
    fade(ctx, clamp01((since - 0.85) * 2) * clamp01((6 - since) / 1.5));
    drawConfetti(ctx, 100, 100, 46, 1.7, t);
    ctx.restore();
  }
}

function drawStatic(ctx: Ctx, switches: readonly BasementSwitch[], marks: readonly Point[]): void {
  // Poured concrete, cracked and patched
  ctx.fillStyle = '#4a4d5c';
  ctx.fillRect(0, 0, 100, 100);
  for (let i = 0; i < 26; i++) disc(ctx, noise(i, 181) * 100, WALL + noise(i, 182) * 64, 4 + noise(i, 183) * 9, 2 + noise(i, 184) * 5, i % 2 ? 'rgba(255, 255, 255, 0.022)' : 'rgba(10, 12, 24, 0.07)');
  speckle(ctx, 0, WALL, 100, 63, 520, ['rgba(255, 255, 255, 0.07)', 'rgba(10, 12, 24, 0.28)']);
  ctx.strokeStyle = 'rgba(12, 14, 28, 0.5)';
  ctx.lineWidth = 0.35;
  for (const x of [33, 66]) line(ctx, [[x, WALL], [x, 100]]);
  line(ctx, [[0, 69], [100, 69]]);
  ctx.lineWidth = 0.25;
  line(ctx, [[70, 100], [73, 93], [71, 88], [75, 82], [74, 78]]);
  line(ctx, [[75, 82], [80, 80]]);
  line(ctx, [[0, 62], [5, 60], [8, 62], [12, 58]]);

  drawLift(ctx);
  // Coloured lines from the lift to the marks, like in a hospital
  switches.forEach((sw, i) => {
    const from = BASEMENT_LIFT.x + (i - (switches.length - 1) / 2) * 2.2;
    const turn = 71.5 + Math.abs(i - (switches.length - 1) / 2) * 1.6;
    ctx.strokeStyle = rgba(hexToRgb(sw.color), 0.5);
    ctx.lineWidth = 0.75;
    ctx.lineJoin = 'round';
    line(ctx, [[from, BASEMENT_LIFT.y - 6.4], [from, turn], [marks[i]!.x, turn], [marks[i]!.x, marks[i]!.y + 4.4]]);
  });

  // Block wall
  ctx.fillStyle = '#3a3f55';
  ctx.fillRect(0, 0, 100, WALL);
  for (let row = 0; row < 7; row++) {
    for (let i = -1; i < 11; i++) {
      const x = i * 10 + (row % 2) * 5;
      box(ctx, x + 0.2, row * 5.4 + 0.2, 9.6, 5, 0.2, `rgba(${noise(i, row + 190) > 0.5 ? '255, 255, 255' : '8, 10, 22'}, ${0.03 + noise(i, row + 191) * 0.05})`);
    }
  }
  ctx.fillStyle = '#2b2f42';
  ctx.fillRect(0, WALL - 1.4, 100, 1.4);
  ctx.fillStyle = 'rgba(5, 8, 18, 0.4)';
  ctx.fillRect(0, WALL, 100, 1.6);
  ctx.fillStyle = '#23273a';
  ctx.fillRect(0, WALL, 1, 70);
  ctx.fillRect(99, WALL, 1, 70);
  ctx.fillRect(0, 99, 100, 1);

  // Pipes: one for water, one for heat, one nobody knows about
  pipe(ctx, 2.6, 2.4, '#8a5a48', [22, 48, 90]);
  pipe(ctx, 6, 1.5, '#4f7390', [35, 72]);
  box(ctx, 20.6, 7.4, 1.5, 31, 0, '#4f7390');
  box(ctx, 20.6, 7.4, 0.5, 31, 0, 'rgba(255, 255, 255, 0.2)');
  box(ctx, 19.9, 24, 2.9, 1.4, 0.3, '#6f94b2');
  disc(ctx, 21.3, 17, 2, 2, '#c4473d');
  disc(ctx, 21.3, 17, 1.3, 1.3, '#4a4d5c');
  box(ctx, 19.5, 16.75, 3.6, 0.5, 0.2, '#c4473d');
  box(ctx, 21.05, 15.2, 0.5, 3.6, 0.2, '#c4473d');

  // The board all switches sit on
  const from = marks[0]!.x - 9.6;
  const to = marks.at(-1)!.x + 9.6;
  box(ctx, from + 0.6, 12.4, to - from, 21.6, 1.2, 'rgba(5, 8, 18, 0.45)');
  box(ctx, from, 11.4, to - from, 21.6, 1.2, '#6a7390');
  box(ctx, from + 0.8, 12.2, to - from - 1.6, 20, 0.8, '#4d5570');
  for (const x of [from + 1.6, to - 1.6]) for (const y of [13, 31.4]) disc(ctx, x, y, 0.45, 0.45, '#aeb9d6');

  // Cobweb in the corner
  ctx.strokeStyle = 'rgba(222, 230, 250, 0.3)';
  ctx.lineWidth = 0.18;
  for (let i = 0; i < 5; i++) {
    const a = (i / 4) * (Math.PI / 2);
    line(ctx, [[99, WALL + 1], [99 - Math.cos(a) * 9, WALL + 1 + Math.sin(a) * 9]]);
  }
  for (const r of [2.6, 4.8, 7]) {
    ctx.beginPath();
    for (let i = 0; i < 5; i++) {
      const a = (i / 4) * (Math.PI / 2);
      ctx.lineTo(99 - Math.cos(a) * r, WALL + 1 + Math.sin(a) * r);
    }
    ctx.stroke();
  }

  // Mouse hole with a welcome mat
  ctx.fillStyle = '#12141f';
  ctx.beginPath();
  ctx.arc(29.6, WALL - 0.2, 1.7, Math.PI, 0);
  ctx.fill();
  box(ctx, 27.9, WALL + 0.4, 3.4, 1.1, 0.2, '#a8604a');

  // Puddle under the leak
  disc(ctx, LEAK_X + 0.6, 88.4, 7, 2.8, '#38485f');
  disc(ctx, LEAK_X, 88, 5.2, 1.9, '#4a6482');
  disc(ctx, LEAK_X - 2.2, 87.4, 2.4, 0.6, 'rgba(255, 255, 255, 0.25)');
}

/** An old goods lift: a steel plate in the floor with worn warning stripes. */
function drawLift(ctx: Ctx): void {
  const { x, y } = BASEMENT_LIFT;
  const [w, h] = [21, 11];
  box(ctx, x - w / 2 - 0.6, y - h / 2 - 0.2, w + 1.2, h + 1.4, 1, 'rgba(5, 8, 18, 0.5)');
  ctx.save();
  roundedPath(ctx, x - w / 2, y - h / 2, w, h, 0.8);
  ctx.clip();
  ctx.fillStyle = '#c9962f';
  ctx.fillRect(x - w / 2, y - h / 2, w, h);
  ctx.strokeStyle = '#1b2030';
  ctx.lineWidth = 1.3;
  for (let i = -8; i < 20; i++) line(ctx, [[x - w / 2 + i * 2.6, y + h / 2], [x - w / 2 + i * 2.6 + h, y - h / 2]]);
  ctx.restore();
  box(ctx, x - w / 2 + 1.3, y - h / 2 + 1.3, w - 2.6, h - 2.6, 0.5, '#5f6a86');
  for (let row = 0; row < 4; row++) for (let i = 0; i < 9; i++) box(ctx, x - 8.3 + i * 2 + (row % 2), y - 3.4 + row * 2, 1.1, 0.4, 0.2, 'rgba(255, 255, 255, 0.14)');
  box(ctx, x - 7.4, y - 1.9, 14.8, 3.8, 0.8, '#1b2235');
  write(ctx, 'ASANSÖR', x, y + 0.1, { size: 2.5, fill: '#ffd98a', align: 'center', weight: 800 });
}

function line(ctx: Ctx, points: readonly (readonly [number, number])[]): void {
  ctx.beginPath();
  for (const [x, y] of points) ctx.lineTo(x, y);
  ctx.stroke();
}

function pipe(ctx: Ctx, y: number, w: number, color: string, joints: readonly number[]): void {
  box(ctx, 0, y - w / 2, 100, w, 0, color);
  box(ctx, 0, y - w / 2 + w * 0.15, 100, w * 0.2, 0, 'rgba(255, 255, 255, 0.24)');
  box(ctx, 0, y + w / 2 - w * 0.25, 100, w * 0.25, 0, 'rgba(5, 8, 18, 0.3)');
  for (const x of joints) box(ctx, x, y - w * 0.72, 2.2, w * 1.44, 0.4, shade(color, 0.16));
}

/** Knife switch as long as an arm: up is on. */
function drawSwitch(ctx: Ctx, { name, color, held }: BasementSwitch, index: number, x: number, phase: BasementPhase, since: number, calm: boolean): void {
  const up = phase === 'restored' ? 1 : held ? 0.45 : 0;
  box(ctx, x - 7.8, 13.6, 15.6, 17.4, 1, '#151a2b');
  box(ctx, x - 7.8, 13.6, 15.6, 1.3, 0.6, color);
  // Hazard stripes
  ctx.save();
  ctx.beginPath();
  ctx.rect(x - 7, 15.6, 1.6, 10.6);
  ctx.rect(x + 5.4, 15.6, 1.6, 10.6);
  ctx.clip();
  ctx.fillStyle = '#f5b83d';
  ctx.fillRect(x - 8, 15, 16, 12);
  ctx.strokeStyle = '#151a2b';
  ctx.lineWidth = 0.9;
  for (let y = 12; y < 30; y += 2.2) line(ctx, [[x - 7.4, y + 2], [x - 5, y]]);
  for (let y = 12; y < 30; y += 2.2) line(ctx, [[x + 5, y + 2], [x + 7.4, y]]);
  ctx.restore();
  // Contacts, slot, lever
  for (const y of [16, 25]) box(ctx, x - 2.6, y, 5.2, 1.5, 0.4, '#c59a72');
  box(ctx, x - 0.8, 16.4, 1.6, 9.6, 0.8, '#05070f');
  const knob = 24.6 - up * 7.6;
  box(ctx, x - 0.55, Math.min(knob, 21), 1.1, Math.abs(knob - 21) + 0.4, 0.4, '#b4c0d6');
  disc(ctx, x, 21, 1.2, 1.2, '#8492ad');
  box(ctx, x - 3.8, knob - 1.5, 7.6, 3.2, 1.5, shade(color, -0.35));
  box(ctx, x - 3.8, knob - 1.7, 7.6, 2.7, 1.3, color);
  box(ctx, x - 3, knob - 1.4, 6, 0.6, 0.3, 'rgba(255, 255, 255, 0.45)');
  // Lamp: red while off, amber while somebody holds it, green at the end
  const lamp = phase === 'restored' ? '#45d69a' : held ? '#ffc861' : '#ff5f57';
  softGlow(ctx, x + 3.9, 17.1, 3.4, hexToRgb(lamp), 0.7);
  disc(ctx, x + 3.9, 17.1, 0.85, 0.85, lamp);
  write(ctx, String(index + 1), x, knob - 0.2, { size: 2.9, fill: '#10152a', align: 'center', weight: 800, family: FONT });
  write(ctx, name, x, 28.8, { size: 2.3, fill: '#eef2fa', align: 'center', weight: 700, maxWidth: 14.2 });
  if (phase === 'restored' && since < 0.5 && !calm) {
    for (let i = 0; i < 7; i++) {
      const a = -Math.PI * noise(i, index + 60);
      const d = since * 22 * (0.5 + noise(i, index + 61));
      disc(ctx, x + Math.cos(a) * d, 17 + Math.sin(a) * d + since * since * 30, 0.4, 0.4, '#ffe9a8');
    }
  }
}

function drawMark(ctx: Ctx, { color, held }: BasementSwitch, { x, y }: Point, phase: BasementPhase, hold: number, time: number, calm: boolean): void {
  const rgb = hexToRgb(color);
  const beat = calm || held ? 0.5 : 0.5 + 0.5 * Math.sin(time * 3 + x);
  disc(ctx, x, y, 7.4, 3.3, rgba(rgb, held ? 0.4 : 0.12 + beat * 0.12));
  ctx.strokeStyle = rgba(rgb, held ? 1 : 0.75);
  ctx.lineWidth = held ? 1 : 0.7;
  if (!held) ctx.setLineDash([2.2, 1.5]);
  ctx.beginPath();
  ctx.ellipse(x, y, 7.4, 3.3, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  if (!held) for (const d of [-1, 1]) {
    disc(ctx, x + d * 1.7, y - 0.3, 1, 1.35, rgba(rgb, 0.8));
    disc(ctx, x + d * 1.7, y + 1.3, 0.75, 0.55, rgba(rgb, 0.8));
  }
  if (phase === 'holding' && hold > 0) {
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.ellipse(x, y, 8.8, 4.1, 0, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * clamp01(hold));
    ctx.stroke();
  }
}

/** The big lamp over the board: how many are here, how long they still have to hold. */
function drawMaster(ctx: Ctx, { phase, hold, switches, secondsLeft }: BasementState, time: number): void {
  const x = BOARD_X;
  const y = 6.8;
  const held = switches.filter((s) => s.held).length;
  const color = phase === 'restored' ? '#45d69a' : phase === 'holding' ? '#ffc861' : '#ff5f57';
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  softGlow(ctx, x, y, 17, hexToRgb(color), phase === 'dark' ? 0.3 : 0.55);
  ctx.restore();
  disc(ctx, x, y, 6.3, 6.3, '#0b1020');
  ctx.strokeStyle = '#2a364b';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(x, y, 5.3, 0, Math.PI * 2);
  ctx.stroke();
  const share = phase === 'restored' ? 1 : phase === 'holding' ? clamp01(hold) : 0;
  if (share > 0) {
    ctx.strokeStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, 5.3, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * share);
    ctx.stroke();
  }
  if (phase === 'restored') bolt(ctx, x, y, 3.8, '#a8f5d2');
  else if (phase === 'holding') write(ctx, String(Math.max(1, Math.ceil((1 - hold) * HOLD_SECONDS))), x, y + 0.3, { size: 7, fill: '#ffd98a', align: 'center', weight: 800, family: FONT });
  else write(ctx, `${held}/${switches.length}`, x, y + 0.2, { size: 4.2, fill: '#ffb3ad', align: 'center', weight: 800, family: FONT });
  if (secondsLeft === undefined || phase === 'restored') return;
  // Alarm clock on the wall
  const late = secondsLeft <= 10 && Math.sin(time * 6) > 0;
  box(ctx, 4.6, 6.6, 11.8, 6.4, 0.9, '#0b1020');
  write(ctx, String(Math.ceil(secondsLeft)).padStart(2, '0'), 10.5, 10, { size: 5.2, fill: late ? '#ffffff' : '#ff8a83', align: 'center', weight: 800, family: FONT });
}

/** Emergency light that turns, and eyes that belong to nobody bad. */
function drawDarkness(ctx: Ctx, people: readonly TeamPerson[], marks: readonly Point[], switches: readonly BasementSwitch[], time: number, dark: number, calm: boolean): void {
  ctx.save();
  fade(ctx, dark);
  ctx.globalCompositeOperation = 'screen';
  const [lx, ly] = [90, 8.4];
  const turn = calm ? 2.5 : time * 1.9;
  // Seen from above the beam sweeps the floor; it is brighter when it points at the viewer
  const sweep = Math.cos(turn);
  softGlow(ctx, lx, ly, 34, [255, 60, 50], 0.42 + 0.2 * Math.sin(turn));
  const beam = ctx.createLinearGradient(lx, ly, lx - 56 + sweep * 40, 92);
  beam.addColorStop(0, 'rgba(255, 70, 60, 0.13)');
  beam.addColorStop(1, 'rgba(255, 70, 60, 0)');
  ctx.fillStyle = beam;
  // Several cones inside each other, so the edge is soft
  for (const half of [22, 18, 14.5, 11, 7.5, 4]) {
    ctx.beginPath();
    ctx.moveTo(lx, ly);
    ctx.lineTo(lx - 56 + sweep * 40 - half, 100);
    ctx.lineTo(lx - 56 + sweep * 40 + half, 100);
    ctx.fill();
  }
  for (const { at } of people) softGlow(ctx, at.x, at.y - 7, 17, [255, 206, 140], 0.2);
  marks.forEach(({ x, y }, i) => {
    if (switches[i]!.held) softGlow(ctx, x, y, 15, hexToRgb(switches[i]!.color), 0.4);
  });
  ctx.globalCompositeOperation = 'source-over';
  box(ctx, lx - 2.6, ly - 0.2, 5.2, 1.4, 0.5, '#2b2f42');
  ctx.fillStyle = '#ff5f57';
  ctx.beginPath();
  ctx.arc(lx, ly, 2.1, Math.PI, 0);
  ctx.fill();
  disc(ctx, lx + sweep * 1.1, ly - 0.9, 0.7, 0.7, '#ffe0dc');
  // Mouse, and whoever is under the sheet
  const blink = (seed: number) => calm || (time + seed) % 3.9 > 0.2;
  if (blink(1)) for (const d of [-0.5, 0.5]) disc(ctx, 29.6 + d, WALL - 1, 0.26, 0.3, '#fff1c4');
  if (blink(2.2)) for (const d of [-1.5, 1.5]) disc(ctx, 86.6 + d, 76.4, 0.75, 1, '#d9f59a');
  ctx.restore();
}

function drawTubes(ctx: Ctx, light: number): void {
  for (const x of [28, 74]) {
    box(ctx, x, 0.2, 14, 1.5, 0.6, '#23273a');
    box(ctx, x + 0.6, 0.6, 12.8, 1, 0.5, light > 0.2 ? '#f2f7ff' : '#4d5570');
  }
  if (light <= 0) return;
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  softGlow(ctx, 35, 4, 54, [214, 228, 255], 0.3 * light);
  softGlow(ctx, 81, 4, 54, [214, 228, 255], 0.3 * light);
  softGlow(ctx, 50, 62, 56, [255, 214, 150], 0.22 * light);
  ctx.restore();
}

function drawDrip(ctx: Ctx, time: number, calm: boolean): void {
  if (calm) return;
  const p = (time * 0.7) % 1;
  const [x, bucket] = [LEAK_X, 80.6];
  if (p < 0.6) disc(ctx, x, 7 + (p / 0.6) ** 2 * (bucket - 7), 0.35, 0.6, '#a8d4ff');
  else {
    const ring = (p - 0.6) / 0.4;
    ctx.strokeStyle = `rgba(200, 226, 255, ${0.7 * (1 - ring)})`;
    ctx.lineWidth = 0.25;
    ctx.beginPath();
    ctx.ellipse(x, bucket, 0.5 + ring * 2, 0.2 + ring * 0.8, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
}

/** Grumpy by design: two gauges and a grate. It cheers up with the lights. */
function drawBoiler(ctx: Ctx, time: number, light: number, calm: boolean): void {
  const x = 13;
  const hum = calm ? 0 : Math.sin(time * 22) * 0.06;
  disc(ctx, x, 93, 11.4, 2.4, 'rgba(5, 8, 18, 0.5)');
  box(ctx, x - 1.4, 57, 2.8, 10, 0, '#5d6680');
  box(ctx, x - 2, 60, 4, 1.4, 0.4, '#7f89a6');
  for (const d of [-7, 5]) box(ctx, x + d, 90, 2, 3, 0.4, '#2b2f42');
  ctx.save();
  ctx.translate(hum, 0);
  box(ctx, x - 9.4, 65, 18.8, 26, 5, '#4f5a78');
  box(ctx, x - 9.4, 65, 6, 26, 4, 'rgba(255, 255, 255, 0.07)');
  for (const y of [68.6, 87]) box(ctx, x - 9.4, y, 18.8, 0.7, 0, '#39425c');
  for (const d of [-1, 1]) {
    // Gauges for eyes; the needles follow the pressure
    const ex = x + d * 4;
    disc(ctx, ex, 74, 2.9, 2.9, '#c59a72');
    disc(ctx, ex, 74, 2.3, 2.3, '#f7f1df');
    const a = -Math.PI / 2 + d * -0.5 + (calm ? 0 : Math.sin(time * 1.7 + d) * 0.4);
    ctx.strokeStyle = '#c4473d';
    ctx.lineWidth = 0.45;
    line(ctx, [[ex, 74], [ex + Math.cos(a) * 1.8, 74 + Math.sin(a) * 1.8]]);
    disc(ctx, ex, 74, 0.6, 0.6, '#221a24');
    // Brows
    const frown = (1 - light) * 0.36;
    ctx.save();
    ctx.translate(ex, 70.3);
    ctx.rotate(d * -frown);
    box(ctx, -2.6, -0.5, 5.2, 1, 0.5, '#2b2f42');
    ctx.restore();
  }
  const glowing = calm ? 0.8 : 0.7 + 0.3 * Math.sin(time * 7) * Math.sin(time * 3.1);
  box(ctx, x - 5.4, 80, 10.8, 5, 1.4, '#1a1420');
  ctx.save();
  roundedPath(ctx, x - 4.8, 80.5, 9.6, 4, 1);
  ctx.clip();
  ctx.fillStyle = `rgba(255, 130, 40, ${glowing})`;
  ctx.fillRect(x - 5, 80, 10, 5);
  for (let i = 0; i < 4; i++) disc(ctx, x - 3.6 + i * 2.4, 84.6, 1, 1.6 + (calm ? 0 : Math.sin(time * 8 + i * 2) * 0.6), '#ffe08a');
  for (let i = 0; i < 5; i++) box(ctx, x - 4.2 + i * 2, 80, 0.6, 5, 0, '#1a1420');
  ctx.restore();
  ctx.restore();
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  softGlow(ctx, x, 86, 15, [255, 140, 60], 0.34 * glowing);
  ctx.restore();
  if (calm) return;
  for (let i = 0; i < 3; i++) {
    const p = (time * 0.3 + i / 3) % 1;
    disc(ctx, x + 3 + p * 4 + Math.sin(time + i) * 0.5, 62 - p * 9, 0.8 + p * 1.8, 0.8 + p * 1.6, `rgba(214, 222, 240, ${(1 - p) * 0.24})`);
  }
}

function props(time: number, light: number, calm: boolean): readonly Prop[] {
  return [
    {
      // Bucket under the leak, mop, and a sign that has seen better days
      y: 85,
      covers: { x: 27, y: 64, w: 16, h: 25 },
      draw(target) {
        target.save();
        target.translate(LEAK_X - 36.6, 0);
        const ctx = target;
        disc(ctx, 36.6, 85, 3.8, 1.2, 'rgba(5, 8, 18, 0.45)');
        ctx.strokeStyle = '#b98c62';
        ctx.lineWidth = 0.9;
        ctx.lineCap = 'round';
        line(ctx, [[42.6, 85.4], [45.6, 65]]);
        for (let i = 0; i < 6; i++) {
          ctx.strokeStyle = i % 2 ? '#e8edf6' : '#c3cddd';
          line(ctx, [[42.6, 84], [40.4 + i * 0.95, 87.4 + (i % 3) * 0.4]]);
        }
        ctx.fillStyle = '#5f83b8';
        ctx.beginPath();
        ctx.moveTo(33.4, 80.4);
        ctx.lineTo(39.8, 80.4);
        ctx.lineTo(39, 85.6);
        ctx.lineTo(34.2, 85.6);
        ctx.fill();
        disc(ctx, 36.6, 80.4, 3.2, 0.95, '#a8c4e6');
        disc(ctx, 36.6, 80.6, 2.6, 0.65, '#3f6288');
        // Rubber duck
        disc(ctx, 35.4, 80, 1, 0.6, '#ffd34d');
        disc(ctx, 34.8, 79.2, 0.6, 0.6, '#ffd34d');
        box(ctx, 33.8, 79.15, 0.55, 0.3, 0.1, '#ff8a3e');
        ctx.restore();
      },
    },
    {
      y: 93,
      covers: { x: 23, y: 83, w: 11, h: 13 },
      draw(ctx) {
        ctx.save();
        ctx.translate(-22.6, 1);
        ctx.fillStyle = '#c99a1c';
        ctx.beginPath();
        ctx.moveTo(48.6, 93);
        ctx.lineTo(51.4, 83.4);
        ctx.lineTo(54.6, 93);
        ctx.fill();
        ctx.fillStyle = '#f5c93d';
        ctx.beginPath();
        ctx.moveTo(47, 93.8);
        ctx.lineTo(49.8, 83.4);
        ctx.lineTo(51.8, 83.4);
        ctx.lineTo(53, 93.8);
        ctx.fill();
        // Somebody falling, elegantly
        disc(ctx, 50.4, 87, 0.65, 0.65, '#2a1c1e');
        ctx.strokeStyle = '#2a1c1e';
        ctx.lineWidth = 0.55;
        line(ctx, [[50, 88], [49.2, 90], [51, 90.6], [51.8, 92]]);
        line(ctx, [[49.2, 90], [50.4, 91.8]]);
        line(ctx, [[48.8, 87.8], [50, 88.4], [51.6, 88]]);
        ctx.restore();
      },
    },
    {
      // Something under a sheet. It is only the coat rack. And a cat.
      y: 90,
      covers: { x: 78, y: 64, w: 24, h: 29 },
      draw(ctx) {
        const breath = calm ? 0 : Math.sin(time * 1.5) * 0.3;
        disc(ctx, 86.6, 90, 7, 1.8, 'rgba(5, 8, 18, 0.45)');
        ctx.strokeStyle = '#7d6a55';
        ctx.lineWidth = 1;
        line(ctx, [[86.6, 88], [86.6, 91]]);
        ctx.save();
        ctx.translate(91.6, 91);
        ctx.scale(0.9, 0.9);
        ctx.beginPath();
        ctx.rect(-1.4, -9, 12, 12);
        ctx.clip();
        drawCatFigure(ctx, 'tekir', 'loaf', time, { calm });
        ctx.restore();
        ctx.fillStyle = '#d9dfec';
        ctx.beginPath();
        ctx.moveTo(80, 89.6);
        ctx.quadraticCurveTo(80.6, 78, 82 - breath, 75);
        ctx.quadraticCurveTo(83, 69.6, 86.6, 69.4);
        ctx.quadraticCurveTo(90.2, 69.6, 91.2 + breath, 75);
        ctx.quadraticCurveTo(92.6, 78, 93.2, 89.6);
        for (let i = 0; i < 5; i++) ctx.quadraticCurveTo(91.9 - i * 2.64, i % 2 ? 91.4 : 87.6, 90.56 - i * 2.64, 89.6);
        ctx.fill();
        ctx.strokeStyle = 'rgba(110, 122, 154, 0.45)';
        ctx.lineWidth = 0.45;
        line(ctx, [[84, 76], [83, 87]]);
        line(ctx, [[87.6, 78], [87.8, 87.4]]);
        line(ctx, [[90.2, 76.6], [90.8, 86.6]]);
        if (light < 0.5) return;
        // In the light: a hat on top and a tag
        box(ctx, 82.4, 69.2, 8.4, 1, 0.5, '#5a4638');
        box(ctx, 84, 65.8, 5.2, 3.8, 1.2, '#6f5846');
        box(ctx, 84, 68.4, 5.2, 0.8, 0, '#c4473d');
      },
    },
    {
      y: 97,
      covers: { x: 61, y: 86, w: 29, h: 14 },
      draw(ctx) {
        carton(ctx, 69.4, 97, 13, 8.6, 'YILBAŞI');
        carton(ctx, 81.4, 97.4, 12, 7.4, 'KABLOLAR');
        write(ctx, '(karışık)', 81.4, 95.6, { size: 1.5, fill: '#5d4434', align: 'center', weight: 600 });
        // One strand has escaped, and still works a little
        const bulbs = ['#ff8a83', '#ffc861', '#6fb7ff', '#c3dc6a'];
        for (let i = 0; i < 4; i++) {
          const on = calm || Math.sin(time * 2.4 + i * 1.7) > 0;
          disc(ctx, 64 + i * 1.5, 89.4 + Math.sin(i * 1.4) * 1.2 + i * 0.2, 0.55, 0.65, on ? bulbs[i]! : shade(bulbs[i]!, -0.6));
        }
      },
    },
  ];
}

function carton(ctx: Ctx, x: number, y: number, w: number, h: number, text: string): void {
  disc(ctx, x, y, w * 0.55, 1.3, 'rgba(5, 8, 18, 0.45)');
  box(ctx, x - w / 2, y - h, w, h, 0.5, '#b08a5e');
  box(ctx, x - w / 2, y - h, w, 1.8, 0.5, '#c9a67a');
  box(ctx, x - 1, y - h, 2, h * 0.45, 0, 'rgba(255, 240, 210, 0.35)');
  write(ctx, text, x, y - h * 0.45, { size: 1.75, fill: '#5d4434', align: 'center', weight: 800, maxWidth: w - 0.8 });
}
