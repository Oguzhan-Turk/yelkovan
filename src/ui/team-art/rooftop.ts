import { box, clamp01, disc, noise, shade, type Ctx } from '../scene/paint';
import { drawWaving } from './building';
import { SITTING, drawOwl, eyes, glance, type Plumage } from './owl';
import { pizzaBox, umbrella } from './decor';
import { layer } from './layer';
import { softGlow } from './light';
import { outfitOf, type Dress } from '../scene/wardrobe';
import { drawConfetti, drawPerson, gear, hash, isHatted, type Cheer } from './people';
import { LIGHTHOUSE_X, PHOTO, PRINT, layoutRoof, type Box, type RoofLayout } from './roof-layout';
import { SANS, fit, write } from './text';

export interface PhotoPerson extends Dress {
  readonly id: string;
  readonly name: string;
  readonly title: string;
  /** A co-worker: a gear stands behind the name. */
  readonly bot?: true;
  /** Colour of their floor. */
  readonly home: string;
}

export interface PhotoOwl {
  readonly name: string;
  readonly plumage: Plumage;
}

export interface RooftopState {
  /** Made it to the morning, in the order they should stand. 0 to 20 people. */
  readonly people: readonly PhotoPerson[];
  /** Players of fallen floors: they wave from the windows below. */
  readonly waving: readonly PhotoPerson[];
  /** So many of them, the first ones, are from the floor of whoever looks at it. */
  readonly ours?: number;
  readonly owls: readonly PhotoOwl[];
  /** The caption. All texts come from the caller. */
  readonly building: string;
  readonly date: string;
  readonly result: string;
  readonly calm?: boolean;
}

const BLINK_SECONDS = 6;
/** A moment in which the light on the horizon is on, nobody blinks and confetti is in the air. */
const PHOTO_TIME = 7.35;

/** 0..1, for a short while every six seconds. */
export const lighthouseLight = (time: number): number => clamp01(1 - Math.abs((time % BLINK_SECONDS) - 1.35) / 0.75);

/** The end of the round, 1600×900 units: dawn, the city, and everybody. */
export function drawRooftop(ctx: Ctx, state: RooftopState, time: number): void {
  const { people, waving, owls, ours = 0, calm = false } = state;
  const t = calm ? PHOTO_TIME : time;
  const layout = layoutRoof(people.map(isHatted), waving.length, ours);
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, PHOTO.w, PHOTO.h);
  ctx.clip();
  layer(ctx, `roof:${layout.far.toFixed(1)}:${layout.near}:${waving.length}:${ours}`, 0, 0, PHOTO.w, PHOTO.h, (c) => drawStatic(c, layout));

  ctx.save();
  ctx.beginPath();
  ctx.rect(PRINT.x, PRINT.y, PRINT.w, PRINT.h);
  ctx.clip();
  drawAir(ctx, t, calm);
  drawLighthouse(ctx, t, layout.horizon);
  drawOwls(ctx, owls, layout, t, calm);
  waving.forEach((person, i) => {
    const { pane } = layout.windows[i]!;
    drawWaving(ctx, person, pane.x + pane.w / 2, pane.y + pane.h, i < ours ? Math.min(pane.h / 17.8, pane.w / 13) : 4.4, t, calm, i % 2 ? 1 : -1);
  });

  // The whole building made it. Behind the people: nobody wants paper on their face
  if (waving.length === 0) drawConfetti(ctx, PHOTO.w, layout.near, 90, 13, t);

  // Back row first
  const order = people.map((_, i) => i).sort((a, b) => layout.spots[b]!.row - layout.spots[a]!.row);
  for (const i of order) drawGuest(ctx, people[i]!, i, layout, t, calm);
  // Morning sun over all of it
  ctx.globalCompositeOperation = 'screen';
  softGlow(ctx, 1030, layout.horizon + 20, 900, [255, 176, 96], 0.2);
  ctx.globalCompositeOperation = 'source-over';
  drawVignette(ctx);
  for (const i of order) drawLabel(ctx, people[i]!, layout.spots[i]!.label);
  waving.forEach((person, i) => drawLabel(ctx, person, layout.windows[i]!.label));
  ctx.restore();
  drawCaption(ctx, state);
  ctx.restore();
}

/** Renders the picture onto a canvas of its own, 1600×900 pixels, ready for `toBlob`. */
export function renderRooftopPhoto(canvas: HTMLCanvasElement, state: RooftopState): void {
  canvas.width = PHOTO.w;
  canvas.height = PHOTO.h;
  const ctx = canvas.getContext('2d')!;
  drawRooftop(ctx, { ...state, calm: true }, PHOTO_TIME);
}

function drawStatic(ctx: Ctx, layout: RoofLayout): void {
  const { far, near, windows, horizon } = layout;
  // Paper of the print
  ctx.fillStyle = '#f6f0e3';
  ctx.fillRect(0, 0, PHOTO.w, PHOTO.h);
  for (let i = 0; i < 500; i++) box(ctx, noise(i, 201) * PHOTO.w, noise(i, 202) * PHOTO.h, 3, 1, 0, 'rgba(150, 120, 80, 0.05)');
  box(ctx, PRINT.x - 2, PRINT.y - 2, PRINT.w + 4, PRINT.h + 4, 3, '#d8ccb4');

  ctx.save();
  ctx.beginPath();
  ctx.rect(PRINT.x, PRINT.y, PRINT.w, PRINT.h);
  ctx.clip();
  drawDawn(ctx, far, near, horizon);
  drawFacade(ctx, near, windows.map((w) => w.pane));
  ctx.restore();
}

/** The morning, the city and the empty roof, without anybody and without a frame. */
export function drawDawn(ctx: Ctx, far: number, near: number, horizon: number): void {
  const sky = ctx.createLinearGradient(0, PRINT.y, 0, horizon + 40);
  for (const [at, color] of [[0, '#46518f'], [0.3, '#7f78b4'], [0.58, '#d98f9c'], [0.8, '#ffb983'], [1, '#ffdf9f']] as const) sky.addColorStop(at, color);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, PHOTO.w, PHOTO.h);
  // The last stars
  for (let i = 0; i < 40; i++) disc(ctx, noise(i, 211) * PHOTO.w, PRINT.y + noise(i, 212) * 90, 1 + noise(i, 213), 1 + noise(i, 213), `rgba(255, 255, 255, ${0.5 * noise(i, 214)})`);

  // Sun, half up
  softGlow(ctx, 1030, horizon, 520, [255, 226, 150], 0.9);
  disc(ctx, 1030, horizon - 14, 46, 46, '#fff4cf');
  ctx.save();
  ctx.translate(1030, horizon - 14);
  for (let i = 0; i < 13; i++) {
    ctx.save();
    ctx.rotate(-Math.PI + (i / 12) * Math.PI);
    const ray = ctx.createLinearGradient(50, 0, 760, 0);
    ray.addColorStop(0, `rgba(255, 240, 190, ${0.1 + noise(i, 215) * 0.1})`);
    ray.addColorStop(1, 'rgba(255, 240, 190, 0)');
    ctx.fillStyle = ray;
    ctx.beginPath();
    ctx.moveTo(50, -4);
    ctx.lineTo(760, -50 - noise(i, 216) * 30);
    ctx.lineTo(760, 46);
    ctx.lineTo(50, 4);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();

  // Sea to the right, with a path of light on it
  const sea = ctx.createLinearGradient(0, horizon, 0, horizon + 140);
  sea.addColorStop(0, '#f0b48c');
  sea.addColorStop(1, '#6a6496');
  ctx.fillStyle = sea;
  ctx.fillRect(0, horizon, PHOTO.w, 700);
  for (let i = 0; i < 70; i++) {
    const y = horizon + 3 + noise(i, 221) * 110;
    box(ctx, 1180 + noise(i, 222) * 400, y, 10 + noise(i, 223) * 34, 1.6, 0.8, `rgba(255, 236, 196, ${0.15 + noise(i, 224) * 0.35})`);
  }
  // A headland far out. No label: whoever has been there knows.
  ctx.fillStyle = '#a57f94';
  ctx.beginPath();
  ctx.moveTo(1424, horizon + 1.5);
  ctx.quadraticCurveTo(1482, horizon - 9, LIGHTHOUSE_X, horizon - 8);
  ctx.quadraticCurveTo(1552, horizon - 10, 1600, horizon - 3);
  ctx.lineTo(1600, horizon + 1.5);
  ctx.fill();
  ctx.fillStyle = '#fff1dc';
  ctx.fillRect(LIGHTHOUSE_X - 1.8, (horizon - 8) - 14, 3.6, 14);
  ctx.fillStyle = '#8a5f7c';
  ctx.fillRect(LIGHTHOUSE_X - 2.4, (horizon - 8) - 17.4, 4.8, 3.6);

  drawSkyline(ctx, horizon);
  drawDeck(ctx, far, near);
}

function drawSkyline(ctx: Ctx, horizon: number): void {
  const rows = [
    { step: 58, base: 52, high: 86, wall: '#c98d99', lit: 0.0, until: 1300 },
    { step: 74, base: 24, high: 92, wall: '#96719a', lit: 0.05, until: 1230 },
    { step: 96, base: -46, high: 100, wall: '#665a8a', lit: 0.08, until: 1330 },
    { step: 118, base: -150, high: 90, wall: '#48446f', lit: 0.1, until: 1700 },
  ];
  rows.forEach(({ step, base, high, wall, lit, until }, row) => {
    for (let i = 0; i * step < until; i++) {
      const x = i * step - 20 + row * 17;
      const w = step * (0.84 + noise(i, 231 + row) * 0.14);
      // Lower towards the sun and the sea
      const fall = row < 2 ? 1 - 0.55 * clamp01((x - 620) / 700) : 1;
      const top = horizon - base - noise(i, 241 + row) * high * fall + (row < 2 ? (1 - fall) * 40 : 0) + (row === 3 && x > 1290 ? 60 : 0);
      const face = ctx.createLinearGradient(x, 0, x + w, 0);
      face.addColorStop(0, wall);
      face.addColorStop(1, shade(wall, x < 1030 ? 0.12 : -0.06));
      ctx.fillStyle = face;
      ctx.fillRect(x, top, w, 800);
      const roof = noise(i, 251 + row);
      if (roof > 0.7) ctx.fillRect(x + w * 0.2, top - 13, w * 0.3, 14);
      else if (roof < 0.2) ctx.fillRect(x + w * 0.6, top - 26, 2.4, 27);
      else if (roof < 0.32) {
        ctx.beginPath();
        ctx.moveTo(x, top + 0.5);
        ctx.lineTo(x + w / 2, top - 18);
        ctx.lineTo(x + w, top + 0.5);
        ctx.fill();
      }
      for (let y = top + 12; y < horizon + 260; y += 20) {
        for (let k = 0; k < 4; k++) {
          const awake = noise(i * 17 + k, Math.round(y) + row) < lit;
          ctx.fillStyle = awake ? '#ffe3a0' : 'rgba(40, 32, 72, 0.16)';
          ctx.fillRect(x + w * (0.12 + k * 0.21), y, w * 0.11, 9);
        }
      }
    }
    // Haze between the rows
    const haze = ctx.createLinearGradient(0, horizon - 60, 0, horizon + 230);
    haze.addColorStop(0, 'rgba(255, 206, 160, 0)');
    haze.addColorStop(1, `rgba(255, 190, 150, ${row < 2 ? 0.34 : 0.16})`);
    ctx.fillStyle = haze;
    ctx.fillRect(0, horizon - 60, PHOTO.w, 700);
  });
}

function drawDeck(ctx: Ctx, far: number, near: number): void {
  const deck = ctx.createLinearGradient(0, far, 0, near);
  deck.addColorStop(0, '#8d7a92');
  deck.addColorStop(1, '#5d5478');
  ctx.fillStyle = deck;
  ctx.fillRect(0, far, PHOTO.w, near - far);
  // Boards, warm where the sun reaches them
  for (let y = far + 26, i = 0; y < near; y += 26, i++) {
    ctx.fillStyle = 'rgba(40, 32, 62, 0.28)';
    ctx.fillRect(0, y, PHOTO.w, 1.6);
    for (let k = 0; k < 9; k++) {
      const x = ((k * 211 + i * 97) % 1700) - 40;
      ctx.fillRect(x, y - 26, 1.6, 26);
      ctx.fillStyle = `rgba(255, 220, 180, ${noise(i, k + 261) * 0.07})`;
      ctx.fillRect(x, y - 24.4, 200, 24);
      ctx.fillStyle = 'rgba(40, 32, 62, 0.28)';
    }
  }
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.translate(1030, far);
  ctx.scale(1, 0.42);
  softGlow(ctx, 0, 0, 820, [255, 170, 96], 0.4);
  ctx.restore();

  // Railing
  box(ctx, 0, far - 4, PHOTO.w, 10, 0, '#4d4568');
  for (let x = 40; x < PHOTO.w; x += 52) {
    box(ctx, x, far - 50, 5, 50, 1, '#4d4568');
    box(ctx, x + 3.4, far - 50, 1.6, 50, 0, '#ffcf9c');
  }
  box(ctx, 0, far - 28, PHOTO.w, 4, 0, '#4d4568');
  box(ctx, 0, far - 57, PHOTO.w, 10, 4, '#5d5478');
  box(ctx, 0, far - 57, PHOTO.w, 3, 1.5, '#ffd6a8');

  // Left behind by the night: pizza, umbrella, thermos and three cups
  pizzaBox(ctx, 96, near - 38, 9.4, -0.14);
  pizzaBox(ctx, 100, near - 52, 9.4, 0.1);
  umbrella(ctx, 1476, near - 22, 7.6, 1.32, '#e2655a');
  box(ctx, 176, near - 74, 22, 52, 6, '#3f8a68');
  box(ctx, 176, near - 60, 22, 5, 0, '#7ed0a0');
  box(ctx, 179, near - 84, 16, 14, 4, '#d9dfec');
  for (const [i, c] of ['#6fb7ff', '#b9a2ff', '#c3dc6a'].entries()) {
    box(ctx, 208 + i * 23, near - 40 + (i % 2) * 6, 16, 18, 4, c);
    box(ctx, 210 + i * 23, near - 40 + (i % 2) * 6, 12, 4, 2, '#5b3a28');
  }
}

function drawFacade(ctx: Ctx, near: number, panes: readonly Box[]): void {
  const wall = ctx.createLinearGradient(0, near, 0, PRINT.y + PRINT.h);
  wall.addColorStop(0, '#333a66');
  wall.addColorStop(1, '#232a50');
  ctx.fillStyle = wall;
  ctx.fillRect(0, near, PHOTO.w, 400);
  box(ctx, 0, near - 8, PHOTO.w, 16, 0, '#6f6a98');
  box(ctx, 0, near - 8, PHOTO.w, 4, 0, '#ffd0a0');
  for (const { x, y, w, h } of panes) {
    softGlow(ctx, x + w / 2, y + h / 2, 110, [255, 188, 92], 0.4);
    box(ctx, x - 6, y - 6, w + 12, h + 8, 5, '#151b38');
    const light = ctx.createLinearGradient(0, y, 0, y + h);
    light.addColorStop(0, '#ffe9a8');
    light.addColorStop(1, '#ffae2b');
    ctx.fillStyle = light;
    ctx.fillRect(x, y, w, h);
    box(ctx, x - 10, y + h, w + 20, 6, 2, '#8d9cd0');
  }
}

/** Clouds, birds and the string of bulbs. */
function drawAir(ctx: Ctx, time: number, calm: boolean): void {
  for (let i = 0; i < 5; i++) {
    const x = ((noise(i, 271) * 1900 + time * (3 + i)) % 1900) - 150;
    const y = 62 + noise(i, 272) * 90;
    const w = 90 + noise(i, 273) * 120;
    for (const [dx, dy, s] of [[0, 0, 1], [0.3, -6, 0.6], [-0.28, 4, 0.7]] as const) box(ctx, x + dx * w - (w * s) / 2, y + dy, w * s, 9, 4.5, `rgba(255, 222, 206, ${0.26 + noise(i, 274) * 0.2})`);
  }
  ctx.strokeStyle = 'rgba(70, 54, 96, 0.75)';
  ctx.lineWidth = 2.4;
  ctx.lineCap = 'round';
  for (let i = 0; i < 5; i++) {
    const x = 330 + i * 34 + Math.sin(time * 0.3) * 24 + noise(i, 281) * 20;
    const y = 112 + noise(i, 282) * 40 - i * 5;
    const flap = 4 + (calm ? 0 : Math.sin(time * 6 + i * 1.3) * 4);
    ctx.beginPath();
    ctx.moveTo(x - 10, y - flap);
    ctx.quadraticCurveTo(x - 4, y - flap * 0.6, x, y);
    ctx.quadraticCurveTo(x + 4, y - flap * 0.6, x + 10, y - flap);
    ctx.stroke();
  }
}

function drawLighthouse(ctx: Ctx, time: number, horizon: number): void {
  const on = lighthouseLight(time);
  if (on === 0) return;
  const x = LIGHTHOUSE_X;
  const y = horizon - 8;
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  softGlow(ctx, x, y - 15.5, 38, [255, 240, 190], 0.9 * on);
  ctx.restore();
  disc(ctx, x, y - 15.5, 3 * on, 3 * on, '#ffffff');
}

function drawOwls(ctx: Ctx, owls: readonly PhotoOwl[], { rail, far, near }: RoofLayout, time: number, calm: boolean): void {
  owls.forEach((owl, i) => {
    const seat = rail[i];
    // When the railing is full there is still the edge in front of everybody
    const x = seat ?? 330 + (i - rail.length) * 150;
    const y = seat === undefined ? near - 5 : far - 55;
    if (x > PRINT.x + PRINT.w - 40) return;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(x > 800 ? -7 : 7, 7);
    drawOwl(ctx, owl.plumage, { ...SITTING, ...glance(i * 3, time, calm) });
    ctx.restore();
    // Name on a little plate below, like on a fence
    const w = fit(ctx, owl.name, `700 15px ${SANS}`, 84).width + 36;
    const top = seat === undefined ? y : y + 7;
    box(ctx, x - w / 2, top, w, 22, 7, 'rgba(24, 22, 48, 0.86)');
    eyes(ctx, x - w / 2 + 14, top + 11, 4.2, owl.plumage);
    write(ctx, owl.name, x - w / 2 + 25, top + 11.6, { size: 15, fill: '#fff1dc', weight: 700, maxWidth: 84 });
  });
}

const CHEERS: readonly (Cheer | undefined)[] = ['right', undefined, 'both', undefined, 'left', undefined, undefined];

function drawGuest(ctx: Ctx, person: PhotoPerson, index: number, { spots, scale }: RoofLayout, time: number, calm: boolean): void {
  const { x, y } = spots[index]!;
  const seed = hash(person.id);
  const cheer = CHEERS[(seed >>> 4) % CHEERS.length];
  // Long shadow away from the sun
  ctx.save();
  ctx.translate(x, y);
  ctx.transform(1, 0, (x - 1030) / 900, 0.5, 0, 0);
  const shadow = ctx.createLinearGradient(0, 0, 0, scale * 13);
  shadow.addColorStop(0, 'rgba(34, 24, 58, 0.42)');
  shadow.addColorStop(1, 'rgba(34, 24, 58, 0)');
  ctx.fillStyle = shadow;
  ctx.fillRect(-scale * 3.6, 0, scale * 7.2, scale * 13);
  ctx.restore();
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  drawPerson(ctx, {
    id: person.id, name: '', ...outfitOf(person), at: { x: 0, y: 0 }, facing: { x: ((800 - x) / 800) * 0.3, y: 1 },
    ...(cheer ? { cheer } : { mug: seed % 3 === 0 }),
  }, time, calm);
  ctx.restore();
}

/** Name and title on one plate, in the colour of the floor. */
function drawLabel(ctx: Ctx, { name, title, home, bot }: PhotoPerson, slot: Box): void {
  const nameSize = slot.h * 0.43;
  const titleSize = slot.h * 0.33;
  const room = slot.w - 16;
  // Measured first, so that the plate is no wider than its text
  const at = slot.x + slot.w / 2;
  const mark = bot ? nameSize * 1.1 : 0;
  const nameW = fit(ctx, name, `800 ${nameSize}px ${SANS}`, room - mark).width;
  const w = Math.max(nameW + mark, fit(ctx, title, `600 ${titleSize}px ${SANS}`, room).width) + 16;
  box(ctx, at - w / 2, slot.y, w, slot.h, 9, 'rgba(20, 20, 44, 0.8)');
  box(ctx, at - w / 2 + 9, slot.y + slot.h - 3.4, w - 18, 3.4, 1.7, home);
  write(ctx, name, at - mark / 2, slot.y + slot.h * 0.3, { size: nameSize, fill: '#ffffff', align: 'center', weight: 800, maxWidth: room - mark });
  if (bot) gear(ctx, at + nameW / 2 + nameSize * 0.12, slot.y + slot.h * 0.29, nameSize * 0.42, '#b9c7e0');
  write(ctx, title, at, slot.y + slot.h * 0.69, { size: titleSize, fill: '#ffd98a', align: 'center', weight: 600, maxWidth: room });
}

function drawVignette(ctx: Ctx): void {
  layer(ctx, 'roof-edge', PRINT.x, PRINT.y, PRINT.w, PRINT.h, (c) => {
    const edge = c.createRadialGradient(800, 420, 520, 800, 420, 1000);
    edge.addColorStop(0, 'rgba(30, 20, 60, 0)');
    edge.addColorStop(1, 'rgba(30, 20, 60, 0.26)');
    c.fillStyle = edge;
    c.fillRect(PRINT.x, PRINT.y, PRINT.w, PRINT.h);
  });
}

function drawCaption(ctx: Ctx, { building, date, result }: RooftopState): void {
  const middle = (PRINT.y + PRINT.h + PHOTO.h) / 2;
  drawEmblem(ctx, 40, middle - 34, 68);
  const name = write(ctx, building, 126, middle - 14, { size: 36, fill: '#2a2440', weight: 800, maxWidth: 640 });
  const day = write(ctx, date, 126, middle + 21, { size: 23, fill: '#7a6c80', weight: 600, maxWidth: 640 });
  const from = 126 + Math.max(name, day) + 50;
  write(ctx, result, PHOTO.w - 40, middle, { size: 34, fill: '#b5601c', align: 'right', weight: 800, maxWidth: PHOTO.w - 40 - from });
}

/** The mark of the game: eight dark windows and one that is lit. */
function drawEmblem(ctx: Ctx, x: number, y: number, size: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / 64, size / 64);
  box(ctx, 0, 0, 64, 64, 14.5, '#141d38');
  for (let i = 0; i < 9; i++) if (i !== 4) box(ctx, 8 + (i % 3) * 18, 6 + Math.floor(i / 3) * 19.5, 12, 13, 1, '#2f3d66');
  softGlow(ctx, 32, 32, 27, [255, 180, 70], 0.8);
  box(ctx, 22.8, 22.6, 18.4, 18.8, 1.6, '#ffcf62');
  box(ctx, 21, 41.4, 22, 1.7, 0, '#fff1c4');
  ctx.restore();
}

