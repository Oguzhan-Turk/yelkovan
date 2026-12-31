import type { ConditionKind, Station } from '../../engine';
import { OFFICE } from '../../settings/office';
import { STATION_ICONS } from '../icons';
import { alarmBeat, widePlate, type Keepsakes, type SceneArt, type Stage } from './art';
import { inTheArmchair } from './break-art';
import { sittingCat, type Coat, type Perch } from './cat';
import { drawCharacter } from './character';
import type { FeelArt, Light, Part } from './feel';
import { box, clamp01, disc, drawIcon, fade, glow, halo, hexToRgb, label, noise, ramp, rgba, roundedPath, shade, type Ctx, type Rgb } from './paint';
import { withHeadroom, type Dress } from './wardrobe';

const { stations: STATIONS, rest: COFFEE } = OFFICE.room;
const [BLUE, VIOLET, LIME] = [STATIONS[0]!.color, STATIONS[2]!.color, STATIONS[4]!.color];
/** Hours in a night; the wall clock goes from 12 to 6. */
const HOURS = 6;

const WALL_H = 17;
const WINDOWS = [{ x: 4, w: 19 }, { x: 77, w: 19 }] as const;
const RED: Rgb = [255, 84, 76];

function drawStatic(ctx: Ctx, conditions: readonly ConditionKind[], keepsakes: Keepsakes): void {
  // Carpet tiles
  ctx.fillStyle = '#28324a';
  ctx.fillRect(0, 0, 100, 100);
  for (let ty = 0; ty < 11; ty++) {
    for (let tx = 0; tx < 13; tx++) {
      if ((tx + ty) % 2) continue;
      ctx.fillStyle = `rgba(255, 255, 255, ${0.014 + noise(tx, ty) * 0.014})`;
      ctx.fillRect(tx * 8 - 2, WALL_H + ty * 8, 8, 8);
    }
  }

  // Three areas, coloured so the way is easy to remember
  zone(ctx, 23, WALL_H, 54, 13, BLUE);
  zone(ctx, 0, 32, 20, 55, VIOLET);
  zone(ctx, 80, 32, 20, 55, LIME);

  // Rug with the game's pulse line woven in
  box(ctx, 29, 42, 42, 30, 3, '#413560');
  ctx.strokeStyle = '#6a5792';
  ctx.lineWidth = 0.7;
  roundedPath(ctx, 30.8, 43.8, 38.4, 26.4, 2);
  ctx.stroke();
  ctx.lineWidth = 1.1;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  for (const [x, y] of [[34, 58], [42, 58], [45.5, 49], [51, 66], [55, 55], [57, 58], [66, 58]] as const) ctx.lineTo(x, y);
  ctx.stroke();

  // Back wall
  ctx.fillStyle = '#35415f';
  ctx.fillRect(0, 0, 100, WALL_H - 1.6);
  ctx.fillStyle = '#4b5a7e';
  ctx.fillRect(0, WALL_H - 1.6, 100, 1.2);
  ctx.fillStyle = 'rgba(5, 8, 18, 0.35)';
  ctx.fillRect(0, WALL_H - 0.4, 100, 1.6);

  // Side and front walls, seen as a thin rim
  ctx.fillStyle = '#1b2336';
  ctx.fillRect(0, 0, 1, 100);
  ctx.fillRect(99, 0, 1, 100);
  ctx.fillRect(0, 98.8, 100, 1.2);

  if (keepsakes.postcard) postcard(ctx);
  if (conditions.includes('mix-rollback')) releaseBoard(ctx);
  if (conditions.includes('mix-scale')) confetti(ctx);

  plant(ctx, 8, 96, 1);
  plant(ctx, 93, 29, 0.8);
  drawer(ctx, 5, 20);
  beanbag(ctx, 90, 93);
  pizza(ctx, 76, 94);

  for (const station of STATIONS) {
    const { x, y, w, h } = station.box;
    disc(ctx, x + w / 2, y + h, w * 0.56, 1.8, 'rgba(5, 8, 18, 0.45)');
    if (station.look === 'rack') rack(ctx, station);
    else if (station.look === 'screen') webDesk(ctx, station);
    else phoneDesk(ctx, station);
    if (!keepsakes.plain) drawSign(ctx, station, 1, keepsakes.smallScreen);
  }
  coffeeCounter(ctx);
}

/** Enamel plate on the front of a station: icon and name, readable from across the room. `scale`: from its lower edge up. */
export function drawSign(ctx: Ctx, station: Station, scale = 1, smallScreen = false): void {
  const { id, name, box: b, color } = station;
  const text = name.toLocaleUpperCase('tr');
  if (smallScreen) {
    const p = widePlate(station, text);
    box(ctx, p.x, p.y + 0.5, p.w, p.h, 1.2, 'rgba(5, 8, 18, 0.5)');
    box(ctx, p.x, p.y, p.w, p.h, 1.2, shade(color, -0.45));
    box(ctx, p.x + 0.35, p.y + 0.35, p.w - 0.7, p.h - 0.7, 0.9, '#0f1626');
    drawIcon(ctx, STATION_ICONS[id] ?? [], p.x + 2.4, p.y + p.h / 2, 3.4, color, 2.6);
    label(ctx, text, p.x + 4.4 + (p.w - 5.2) / 2, p.y + p.h / 2 + 0.1, p.size, '#eef2fa', { weight: 800 });
    return;
  }
  ctx.save();
  ctx.translate(b.x + b.w / 2, b.y + b.h + 0.4);
  ctx.scale(scale, scale);
  ctx.translate(-b.x - b.w / 2, -b.y - b.h - 0.4);
  const x = b.x - 0.3;
  const y = b.y + b.h - 3.9;
  const w = b.w + 0.6;
  box(ctx, x, y + 0.5, w, 4.3, 1.1, 'rgba(5, 8, 18, 0.5)');
  box(ctx, x, y, w, 4.3, 1.1, shade(color, -0.45));
  box(ctx, x + 0.35, y + 0.35, w - 0.7, 3.6, 0.85, '#0f1626');
  drawIcon(ctx, STATION_ICONS[id] ?? [], x + 2.6, y + 2.15, 3.2, color, 2.6);
  // As large as the longest name allows
  const size = Math.min(2.6, (w - 6.2) / (text.length * 0.61));
  label(ctx, text, x + 4.4 + (w - 5.2) / 2, y + 2.25, size, '#eef2fa', { weight: 800 });
  ctx.restore();
}

/** A card with a lighthouse on it, and a note in the same hand. */
function postcard(ctx: Ctx): void {
  ctx.save();
  ctx.translate(48.6, 13.4);
  ctx.rotate(-0.07);
  box(ctx, -4, -2.6, 8.2, 5.8, 0.2, 'rgba(5, 8, 18, 0.4)');
  box(ctx, -4.1, -2.9, 8.2, 5.8, 0.2, '#f7f1df');
  box(ctx, -3.7, -2.5, 7.4, 5, 0.1, '#23365f');
  disc(ctx, -2.2, -1.5, 0.12, 0.12, '#ffffff');
  disc(ctx, 0.2, -2, 0.1, 0.1, '#ffffff');
  ctx.fillStyle = 'rgba(255, 226, 150, 0.55)';
  ctx.beginPath();
  ctx.moveTo(1.9, -1.2);
  ctx.lineTo(-3.7, -2.2);
  ctx.lineTo(-3.7, 0.2);
  ctx.fill();
  box(ctx, -3.7, 1.3, 7.4, 1.2, 0, '#2f6f96');
  disc(ctx, 2, 1.7, 2, 0.7, '#4f5a68');
  box(ctx, 1.4, -0.8, 1.1, 2.5, 0.1, '#fbf5e6');
  box(ctx, 1.4, -0.1, 1.1, 0.7, 0, '#d2554a');
  box(ctx, 1.35, -1.5, 1.2, 0.8, 0.1, '#ffd98a');
  box(ctx, 1.2, -1.8, 1.5, 0.4, 0.2, '#d2554a');
  disc(ctx, 0, -2.8, 0.45, 0.45, '#e2655a');
  ctx.restore();
  ctx.save();
  ctx.translate(55.2, 13.5);
  ctx.rotate(0.06);
  box(ctx, -2.5, -2.7, 5.3, 5.8, 0.1, 'rgba(5, 8, 18, 0.4)');
  box(ctx, -2.6, -3, 5.3, 5.8, 0.1, '#ffe27a');
  box(ctx, -2.6, -3, 5.3, 1, 0.1, 'rgba(214, 168, 40, 0.35)');
  ['Işık', 'sönmesin.', 'Gerisi', 'hallolur.'].forEach((word, i) => label(ctx, word, 0.05, -1.4 + i * 1.12, 0.92, '#4a3a12', { weight: 700 }));
  ctx.restore();
}

/** "New version today", pinned up between the racks with some pride. */
function releaseBoard(ctx: Ctx): void {
  box(ctx, 43.4, 10.6, 13.2, 8.8, 0.7, 'rgba(5, 8, 18, 0.4)');
  box(ctx, 43.2, 10.1, 13.2, 8.8, 0.7, '#8a6a4b');
  box(ctx, 43.8, 10.7, 12, 7.6, 0.3, '#f7f1df');
  label(ctx, 'BUGÜN', 49.8, 12.4, 1.7, '#7a5a3c');
  label(ctx, 'YENİ SÜRÜM', 49.8, 14.5, 1.75, '#c4473d', { weight: 800 });
  label(ctx, 'ÇIKTI!', 49.8, 16.7, 1.9, '#c4473d', { weight: 800 });
  for (const [x, c] of [[43.8, '#e2655a'], [55.8, '#6fb7ff']] as const) disc(ctx, x, 10.6, 0.5, 0.5, c);
}

/** Left over from the launch party of the campaign. */
function confetti(ctx: Ctx): void {
  const colors = ['#f5b83d', '#6fb7ff', '#b9a2ff', '#c3dc6a', '#ff8a83', '#ffffff'];
  for (let i = 0; i < 90; i++) {
    ctx.save();
    ctx.translate(21 + noise(i, 40) * 58, 31 + noise(i, 41) * 55);
    ctx.rotate(noise(i, 42) * Math.PI);
    fade(ctx, 0.45 + noise(i, 43) * 0.4);
    box(ctx, -0.6, -0.25, 0.7 + noise(i, 44) * 0.8, 0.5, 0.12, colors[i % colors.length]!);
    ctx.restore();
  }
}

function zone(ctx: Ctx, x: number, y: number, w: number, h: number, color: string): void {
  box(ctx, x, y, w, h, 2.5, rgba(hexToRgb(color), 0.13));
}

function plant(ctx: Ctx, x: number, y: number, s: number): void {
  disc(ctx, x, y, 3.6 * s, 1.2 * s, 'rgba(5, 8, 18, 0.45)');
  for (let i = 0; i < 7; i++) {
    const a = -Math.PI / 2 + (i - 3) * 0.42;
    ctx.save();
    ctx.translate(x, y - 3.4 * s);
    ctx.rotate(a);
    disc(ctx, 3.4 * s, 0, 3 * s, 1.05 * s, i % 2 ? '#3f8a68' : '#2f6f58');
    ctx.restore();
  }
  box(ctx, x - 2.3 * s, y - 4 * s, 4.6 * s, 4 * s, 0.9 * s, '#b5694a');
  box(ctx, x - 2.7 * s, y - 4.4 * s, 5.4 * s, 1.3 * s, 0.5 * s, '#cf8160');
}

function drawer(ctx: Ctx, x: number, y: number): void {
  box(ctx, x, y - 4, 13, 10.5, 1, '#566488');
  box(ctx, x, y - 4, 13, 2.6, 1, '#6d7ca3');
  for (const d of [0, 1]) {
    box(ctx, x + 1 + d * 5.8, y - 0.4, 5.2, 5.6, 0.5, '#4a5779');
    box(ctx, x + 2.8 + d * 5.8, y + 1.6, 1.6, 0.6, 0.3, '#93a2c6');
  }
  // Books nobody has opened since onboarding
  [['#e08a6d', 2.6], ['#6fb7ff', 3.3], ['#ece3cf', 2.9], ['#a98be0', 3.2]].forEach(([c, h], i) => {
    box(ctx, x + 1.4 + i * 1.5, y - 3 - Number(h), 1.3, Number(h), 0.2, String(c));
  });
}

function beanbag(ctx: Ctx, x: number, y: number): void {
  disc(ctx, x, y + 2.6, 6.8, 2, 'rgba(5, 8, 18, 0.45)');
  disc(ctx, x, y, 6.4, 4.4, '#8a5bb5');
  disc(ctx, x - 0.4, y - 1.6, 4.6, 2.5, '#a276cc');
  disc(ctx, x - 0.4, y - 1.2, 2.8, 1.2, '#8f62b9');
}

function pizza(ctx: Ctx, x: number, y: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-0.2);
  box(ctx, -4, -3, 8, 6.4, 0.5, '#c9a67a');
  box(ctx, -3.4, -2.4, 6.8, 5.2, 0.3, '#e6caa1');
  ctx.fillStyle = '#f0a43c';
  ctx.beginPath();
  ctx.moveTo(-1.8, 1.8);
  ctx.lineTo(2.2, 1.2);
  ctx.lineTo(-0.4, -1.6);
  ctx.fill();
  disc(ctx, 0, 0.6, 0.5, 0.5, '#c94f3d');
  ctx.restore();
}

function rack(ctx: Ctx, { box: b }: Station): void {
  box(ctx, b.x, b.y, b.w, b.h, 1, '#141a29');
  box(ctx, b.x, b.y, b.w, 2.6, 1, '#5b6a8f');
  for (let i = 0; i < 6; i++) {
    const y = b.y + 3.6 + i * 2.7;
    box(ctx, b.x + 1.1, y, b.w - 2.2, 2.1, 0.35, '#2c3751');
    ctx.fillStyle = '#19202f';
    for (let v = 0; v < 4; v++) ctx.fillRect(b.x + 8 + v * 1.3, y + 0.6, 0.7, 0.9);
  }
}

function desk(ctx: Ctx, { box: b }: Station): void {
  const top = b.y + b.h - 6;
  box(ctx, b.x + 1, top + 2, 1.6, 4, 0.3, '#5d4434');
  box(ctx, b.x + b.w - 2.6, top + 2, 1.6, 4, 0.3, '#5d4434');
  box(ctx, b.x, top - 1.2, b.w, 3.6, 0.8, '#a57a58');
  box(ctx, b.x, top + 1.4, b.w, 1.4, 0.4, '#7d5a41');
}

function webDesk(ctx: Ctx, station: Station): void {
  const { x, y, w, h } = station.box;
  desk(ctx, station);
  box(ctx, x + w / 2 - 1.6, y + h - 8, 3.2, 2, 0.3, '#8c9abb');
  box(ctx, x + 0.4, y, w - 0.8, 10, 0.9, '#d9e0ee');
  box(ctx, x + 1.1, y + 0.7, w - 2.2, 8.4, 0.4, '#101626');
  box(ctx, x + 3, y + h - 6.4, 7.4, 1.5, 0.4, '#e9eef8');
  disc(ctx, x + 12.4, y + h - 5.7, 0.8, 0.95, '#e9eef8');
}

const PHONES = [
  { dx: 1.4, w: 3.7, h: 7 },
  { dx: 6, w: 4.7, h: 8.8 },
  { dx: 11.6, w: 3.2, h: 6 },
] as const;

function phoneDesk(ctx: Ctx, station: Station): void {
  const { x, y, h } = station.box;
  desk(ctx, station);
  const base = y + h - 6.2;
  for (const p of PHONES) {
    box(ctx, x + p.dx + p.w / 2 - 1.2, base - 0.8, 2.4, 1, 0.3, '#5d6b8e');
    box(ctx, x + p.dx, base - p.h, p.w, p.h, 0.7, '#e3e8f4');
    box(ctx, x + p.dx + 0.4, base - p.h + 0.5, p.w - 0.8, p.h - 1.1, 0.35, '#101626');
  }
}

function coffeeCounter(ctx: Ctx): void {
  const { x, y, w, h } = COFFEE.box;
  box(ctx, x, y + 4, w, h - 4, 1, '#7a5840');
  box(ctx, x, y + 3, w, 3.4, 1, '#c59a72');
  label(ctx, 'KAHVE', x + w / 2, y + 9.8, 2.9, '#ffe0b8');
  // Machine
  box(ctx, x + 7.6, y - 5, 8.8, 9.6, 1.1, '#c4473d');
  box(ctx, x + 7.6, y - 5, 8.8, 2.4, 1.1, '#e2655a');
  box(ctx, x + 9.2, y - 1.4, 5.6, 5.4, 0.5, '#2a1c1e');
  box(ctx, x + 11, y - 1.6, 2, 1.2, 0.3, '#d9dfec');
  box(ctx, x + 10.9, y + 1.5, 2.3, 2.2, 0.4, '#f8f4ea');
  // Mugs and a jar of beans
  for (const [dx, c] of [[1.6, '#6fb7ff'], [4.3, '#b9a2ff'], [18.2, '#c3dc6a']] as const) {
    box(ctx, x + dx, y + 1.5, 2.1, 2.4, 0.4, c);
    box(ctx, x + dx + 1.8, y + 2, 0.9, 1.2, 0.4, c);
  }
  box(ctx, x + 21, y + 0.4, 2.2, 3.6, 0.5, '#5b3a28');
}

const SKY_TOP: readonly Rgb[] = [[9, 13, 36], [12, 17, 46], [38, 34, 84], [98, 104, 168]];
const SKY_LOW: readonly Rgb[] = [[22, 32, 74], [30, 38, 86], [132, 74, 110], [255, 176, 108]];
const BEAM: readonly Rgb[] = [[130, 160, 255], [140, 150, 240], [236, 140, 140], [255, 190, 120]];

/** Sky behind the windows and the wall clock. `progress` is 0..1 through the night. */
function drawWindows(ctx: Ctx, { progress, time, moment }: Stage): void {
  for (const win of WINDOWS) {
    box(ctx, win.x - 0.8, 1.2, win.w + 1.6, 12.2, 0.8, '#5d6d94');
    ctx.save();
    ctx.beginPath();
    ctx.rect(win.x, 2, win.w, 10.4);
    ctx.clip();
    const sky = ctx.createLinearGradient(0, 2, 0, 12.4);
    sky.addColorStop(0, rgba(ramp(SKY_TOP, progress)));
    sky.addColorStop(1, rgba(ramp(SKY_LOW, progress)));
    ctx.fillStyle = sky;
    ctx.fillRect(win.x, 2, win.w, 10.4);
    const stars = Math.max(0, 1 - progress * 1.5);
    for (let i = 0; i < 9 && stars > 0; i++) {
      const twinkle = 0.6 + 0.4 * Math.sin(time * (1 + noise(i)) + i);
      disc(ctx, win.x + noise(i, win.x) * win.w, 2.6 + noise(i, 7) * 5, 0.2, 0.2, `rgba(255,255,255,${stars * twinkle})`);
    }
    if (win.x < 50) {
      // The moon sets as the night goes on.
      disc(ctx, win.x + 14, 4.8 + progress * 9, 1.6, 1.6, '#f4efd8');
      disc(ctx, win.x + 14.8, 4.4 + progress * 9, 1.4, 1.4, rgba(ramp(SKY_TOP, progress)));
    } else {
      const up = Math.max(0, progress - 0.72) / 0.28;
      if (up > 0) {
        glow(ctx, win.x + 7, 13.5 - up * 5, 8, [255, 205, 130], 0.8);
        disc(ctx, win.x + 7, 13.5 - up * 5, 2, 2, '#ffe9b8');
      }
    }
    for (let i = 0; i < 6; i++) {
      const h = 2 + noise(i, win.x + 3) * 3.6;
      const x = win.x + i * 3.3 - 0.3;
      ctx.fillStyle = '#141a30';
      ctx.fillRect(x, 12.4 - h, 3, h);
      for (let k = 0; k < 3; k++) {
        if (noise(i * 5 + k, win.x) < 0.45 + progress * 0.4) continue;
        ctx.fillStyle = '#ffd98a';
        ctx.fillRect(x + 0.5 + (k % 2) * 1.2, 12.9 - h + k * 1.1, 0.6, 0.6);
      }
    }
    ctx.restore();
    ctx.fillStyle = '#5d6d94';
    ctx.fillRect(win.x + win.w / 2 - 0.35, 2, 0.7, 10.4);
  }

  // Wall clock, in step with the game: one turn of the short hand per 12 hours.
  disc(ctx, 50, 5.8, 4, 4, '#eef2fa');
  disc(ctx, 50, 5.8, 3.4, 3.4, '#ffffff');
  ctx.lineCap = 'round';
  const back = moment?.back ?? 0;
  for (const [turns, length, width] of [[(progress * HOURS) / 12 - back * 0.08, 1.7, 0.75], [progress * HOURS - back * 0.45, 2.6, 0.5]] as const) {
    const a = turns * Math.PI * 2 - Math.PI / 2;
    ctx.strokeStyle = '#1b2336';
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(50, 5.8);
    ctx.lineTo(50 + Math.cos(a) * length, 5.8 + Math.sin(a) * length);
    ctx.stroke();
  }
}

/** Room darkness and window light on the floor. */
function drawAmbience(ctx: Ctx, { progress, conditions }: Stage): void {
  // On a quiet night somebody has turned most of the lights off.
  const dim = conditions.includes('sparse-costly') ? 0.3 : 0;
  ctx.fillStyle = `rgba(9, 12, 34, ${0.27 + dim - progress * (0.22 + dim * 0.6)})`;
  ctx.fillRect(0, WALL_H, 100, 100);
  const color = ramp(BEAM, progress);
  const strength = 0.07 + Math.max(0, progress - 0.45) * 0.55;
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  for (const win of WINDOWS) {
    const lean = win.x < 50 ? 20 : -20;
    const beam = ctx.createLinearGradient(0, WALL_H, 0, 78);
    beam.addColorStop(0, rgba(color, strength));
    beam.addColorStop(1, rgba(color, 0));
    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.moveTo(win.x, WALL_H);
    ctx.lineTo(win.x + win.w, WALL_H);
    ctx.lineTo(win.x + win.w + lean + 6, 78);
    ctx.lineTo(win.x + lean - 6, 78);
    ctx.fill();
  }
  ctx.restore();
}

/** Screens, LEDs and light of one station. */
function drawStation(ctx: Ctx, station: Station, alarm: number | null, { time, calm, conditions }: Stage): void {
  const { x, y, w, h } = station.box;
  const own = hexToRgb(station.color);
  const beat = alarmBeat({ time, calm });
  const alert = rgba(RED, alarm === null ? 0 : 0.35 + 0.65 * beat);

  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  if (alarm === null) halo(ctx, x + w / 2, y + h * 0.7, 15, own, 0.16);
  else halo(ctx, x + w / 2, y + h * 0.6, 21, RED, 0.22 + 0.3 * beat);
  ctx.restore();

  if (station.look === 'rack') {
    for (let row = 0; row < 5; row++) {
      for (let led = 0; led < 3; led++) {
        const seed = row * 3 + led + x;
        const on = calm || noise(seed, Math.floor(time * (1.5 + noise(seed) * 4))) > 0.35;
        const color = alarm !== null ? alert : on ? (led === 2 ? '#ffc861' : '#59e0a6') : '#33415f';
        box(ctx, x + 2 + led * 1.7, y + 4.2 + row * 2.7, 1.1, 0.95, 0.3, color);
      }
    }
    return;
  }

  if (station.look === 'screen') {
    const sx = x + 1.1;
    const sy = y + 0.7;
    ctx.save();
    ctx.beginPath();
    ctx.rect(sx, sy, w - 2.2, 8.4);
    ctx.clip();
    if (alarm !== null) {
      screenAlert(ctx, sx + (w - 2.2) / 2, sy + 4.2, w, alert, 6.4);
    } else if (conditions.includes('mix-scale')) {
      risingChart(ctx, sx, sy, w - 2.2, 8.4, time, calm);
    } else {
      // A web page scrolling by
      ctx.fillStyle = '#f4f6fc';
      ctx.fillRect(sx, sy, w, 9);
      const roll = calm ? 0 : (time * 0.9 + x + y) % 7;
      for (let i = 0; i < 3; i++) {
        const top = sy + 2.4 + i * 7 - roll;
        box(ctx, sx + 1, top, 5, 4.4, 0.4, i % 2 ? '#9fc3ff' : '#ffb3da');
        for (let l = 0; l < 3; l++) box(ctx, sx + 7, top + 0.3 + l * 1.5, 5.5 - l * 1.1, 0.8, 0.3, '#aeb9d2');
      }
      ctx.fillStyle = '#7f6ad8';
      ctx.fillRect(sx, sy, w, 1.5);
    }
    ctx.restore();
    return;
  }

  const base = y + h - 6.2;
  PHONES.forEach((p, i) => {
    const sx = x + p.dx + 0.4;
    const sy = base - p.h + 0.5;
    const sw = p.w - 0.8;
    const sh = p.h - 1.1;
    if (alarm !== null) {
      screenAlert(ctx, sx + sw / 2, sy + sh / 2, sw, alert, i === 1 ? 5 : 3.6, sh);
      return;
    }
    if (conditions.includes('mix-scale')) {
      risingChart(ctx, sx, sy, sw, sh, time + i * 0.8, calm);
      return;
    }
    box(ctx, sx, sy, sw, sh, 0.35, ['#8fd3c4', '#c3dc6a', '#ffcf8a'][i]!);
    const page = calm ? 0 : Math.floor(time / 2.5 + i * 0.7) % 3;
    for (let row = 0; row < 2; row++) {
      for (let col = 0; col < 2; col++) {
        const lit = (row * 2 + col + page) % 3 === 0;
        box(ctx, sx + 0.4 + col * (sw / 2 - 0.1), sy + 0.9 + row * 1.6, sw / 2 - 0.7, 1, 0.25, lit ? '#ffffff' : 'rgba(20, 30, 50, 0.35)');
      }
    }
  });
}

function screenAlert(ctx: Ctx, cx: number, cy: number, w: number, color: string, size: number, h = 9): void {
  box(ctx, cx - w / 2, cy - h / 2, w, h, 0.35, '#3a1018');
  box(ctx, cx - w / 2, cy - h / 2, w, h, 0.35, color);
  label(ctx, '!', cx, cy + size * 0.05, size, '#ffffff', { weight: 800 });
}

/** Everybody comes at once, and every screen in the office is proud of it. */
function risingChart(ctx: Ctx, x: number, y: number, w: number, h: number, time: number, calm: boolean): void {
  ctx.fillStyle = '#0f2a2a';
  ctx.fillRect(x, y, w, h);
  const grow = calm ? 1 : Math.min(1, ((time * 0.35) % 1.4) + 0.15);
  const bars = Math.max(3, Math.floor(w / 2.1));
  const step = w / bars;
  for (let i = 0; i < bars; i++) {
    const height = h * (0.14 + 0.66 * (i / (bars - 1)) ** 1.6) * grow;
    box(ctx, x + i * step + step * 0.18, y + h - height, step * 0.64, height, 0.15, i === bars - 1 ? '#f5b83d' : '#45d69a');
  }
  if (w < 6) return;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 0.45;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  for (let i = 0; i < bars; i++) ctx.lineTo(x + (i + 0.5) * step, y + h - h * (0.24 + 0.66 * (i / (bars - 1)) ** 1.6) * grow);
  ctx.stroke();
}

/** Steam from the machine, or the note that tells there will be none. */
function drawRest(ctx: Ctx, { time, calm, restWorks, resting }: Stage): void {
  const { x, y } = COFFEE.box;
  if (!restWorks) {
    ctx.save();
    ctx.translate(x + 12, y - 0.4);
    ctx.rotate(-0.07);
    box(ctx, -5.3, -2.3, 10.8, 5, 0.3, 'rgba(5, 8, 18, 0.45)');
    box(ctx, -5.4, -2.6, 10.8, 5, 0.3, '#fdf6e0');
    box(ctx, -1.6, -3.3, 3.2, 1.3, 0.1, 'rgba(255, 214, 120, 0.85)');
    label(ctx, 'ARIZALI', 0, 0.1, 2.3, '#c4473d', { weight: 800 });
    ctx.restore();
    // Its light blinks like it means it
    if (!calm && Math.sin(time * 6) > 0) disc(ctx, x + 15.2, y + 3.4, 0.5, 0.5, '#ff6a5f');
    return;
  }
  if (calm) return;
  for (let i = 0; i < 3; i++) {
    const t = (time * 0.45 + i / 3) % 1;
    const sx = x + 11.4 + i * 0.7 + Math.sin(time * 2 + i * 2 + t * 5) * 0.8;
    disc(ctx, sx, y - 5.5 - t * 7, 0.7 + t * 1.3, 0.7 + t * 1.3, `rgba(230, 236, 250, ${(1 - t) * 0.3 * (resting ? 2.2 : 1)})`);
  }
}

/** Power is out: the windows are the only light left. */
function drawThroughVeil(ctx: Ctx, stage: Stage): void {
  const { progress } = stage;
  drawWindows(ctx, stage);
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  for (const win of WINDOWS) {
    const lean = win.x < 50 ? 22 : -22;
    const beam = ctx.createLinearGradient(0, WALL_H, 0, 86);
    const color = ramp(BEAM, progress);
    beam.addColorStop(0, rgba(color, 0.3 + progress * 0.2));
    beam.addColorStop(0.6, rgba(color, 0.1));
    beam.addColorStop(1, rgba(color, 0));
    ctx.fillStyle = beam;
    for (const half of [0, 1]) {
      const from = win.x + (half * win.w) / 2 + 0.5;
      ctx.beginPath();
      ctx.moveTo(from, WALL_H);
      ctx.lineTo(from + win.w / 2 - 1, WALL_H);
      ctx.lineTo(from + win.w / 2 - 1 + lean * 1.1 + 2, 86);
      ctx.lineTo(from + lean * 1.1 - 2, 86);
      ctx.fill();
    }
  }
  ctx.restore();
}

const COAT: Coat = { fur: '#e39a4f', stripe: '#b96f30', cream: '#fbe6c8' };

function perchAt({ id, wall, box: b }: Station): Perch {
  if (wall === 'top') return { floor: { x: b.x + b.w / 2 + 9.5, y: 31 }, station: id };
  const left = wall === 'left';
  return {
    floor: { x: left ? 21 : 79, y: b.y + b.h + 1 },
    seat: { x: left ? b.x + 7 : b.x + 8.5, y: b.y + b.h - 4.4 },
    station: id,
  };
}

const PERCHES: readonly Perch[] = [
  ...STATIONS.filter((s) => s.wall !== 'top').map(perchAt),
  { floor: { x: 82, y: 90 }, seat: { x: 89.6, y: 92.6 }, nap: true },
  { floor: { x: 60, y: 66 } },
  { floor: { x: 37, y: 50 } },
  { floor: { x: 34, y: 91 } },
];

// --- What the four actions do here ------------------------------------------------------

function lightsOf({ look, box: { x, y, w, h } }: Station): readonly Light[] {
  if (look === 'rack') return Array.from({ length: 5 }, (_, i) => ({ x: x + 1.6, y: y + 3.9 + i * 2.7, w: w - 3.2, h: 1.6, color: i === 2 ? '#ffc861' : '#59e0a6' }));
  // Line by line, the way a screen starts
  if (look === 'screen') return ['#7f6ad8', '#9fc3ff', '#ffb3da', '#9fc3ff'].map((color, i) => ({ x: x + 1.1, y: y + 0.7 + i * 2.1, w: w - 2.2, h: 2.1, color }));
  return PHONES.map((p, i) => ({ x: x + p.dx + 0.4, y: y + h - 5.7 - p.h, w: p.w - 0.8, h: p.h - 1.1, color: ['#8fd3c4', '#c3dc6a', '#ffcf8a'][i]! }));
}

function partOf(station: Station): Part {
  const { look, wall, box: { x, y, w, h } } = station;
  const lights = LIGHTS.get(station.id) ?? lightsOf(station);
  // Racks get company on the outer side; along the side walls there is room below.
  const out = wall === 'left' || (wall === 'top' && x < 50) ? -1 : 1;
  return {
    draw(ctx) {
      (look === 'rack' ? rack : look === 'screen' ? webDesk : phoneDesk)(ctx, station);
      for (const l of lights) box(ctx, l.x, l.y, l.w, l.h, 0.4, l.color);
    },
    foot: { x: x + w / 2, y: y + h },
    width: w,
    to: wall === 'top' ? { x: out * (w + 1), y: 0 } : { x: 0, y: 12 },
    from: { x: out * 18, y: 0 },
    scale: wall === 'top' ? 1 : 0.7,
  };
}

const LIGHTS = new Map(STATIONS.map((s) => [s.id, lightsOf(s)]));
const PARTS = new Map(STATIONS.map((s) => [s.id, partOf(s)]));

function pawPrint(ctx: Ctx, x: number, y: number, s: number, fill: string): void {
  disc(ctx, x, y + 0.7 * s, 1.5 * s, 1.2 * s, fill);
  for (const [dx, dy] of [[-1.7, -0.6], [-0.65, -1.5], [0.65, -1.5], [1.7, -0.6]] as const) disc(ctx, x + dx * s, y + dy * s, 0.56 * s, 0.72 * s, fill);
}

/** It was only the cat: the paw goes back behind the station, and a print stays for a moment. */
function pullPaw(ctx: Ctx, { wall, box: b }: Station, t: number): void {
  const out = wall === 'left' ? -1 : 1;
  const at = wall === 'top' ? { x: b.x + 1.6, y: b.y + 8.6 } : { x: b.x + b.w / 2 - out, y: b.y + 5 };
  const print = clamp01((t - 0.2) / 0.08) * (1 - clamp01((t - 0.62) / 0.38));
  if (print > 0) {
    fade(ctx, print);
    pawPrint(ctx, at.x, at.y + 0.25, 2.05, 'rgba(12, 17, 28, 0.75)');
    pawPrint(ctx, at.x, at.y, 1.75, '#ffe9c4');
    ctx.globalAlpha = 1;
  }
  const away = clamp01((t - 0.16) / 0.3) ** 2;
  if (away >= 1) return;
  ctx.save();
  // The arm hangs down from the top of a rack, or comes from the wall
  if (wall === 'top') {
    ctx.beginPath();
    ctx.rect(b.x - 4, b.y, b.w, b.h);
    ctx.clip();
  }
  ctx.translate(at.x, at.y);
  if (wall !== 'top') ctx.rotate(out * 1.25);
  ctx.translate(0, -away * 17 + Math.sin(Math.min(1, t / 0.16) * Math.PI) * 0.8);
  box(ctx, -2.5, -26, 5, 27, 2.4, '#0c111c');
  box(ctx, -2.1, -26, 4.2, 26.6, 2.1, COAT.fur);
  for (let i = 0; i < 4; i++) box(ctx, -2.1, -7 - i * 3.4, 4.2, 1.2, 0.5, COAT.stripe);
  disc(ctx, 0, 0, 3.1, 2.7, '#0c111c');
  disc(ctx, 0, 0, 2.7, 2.3, COAT.cream);
  for (const x of [-0.9, 0.9]) box(ctx, x - 0.17, 0.5, 0.34, 1.5, 0.15, COAT.stripe);
  ctx.restore();
}

const FEEL: FeelArt = {
  lights: (station) => LIGHTS.get(station.id) ?? [],
  part: (station) => PARTS.get(station.id) ?? null,
  shoo: pullPaw,
};

const VIGNETTE_TOP: readonly Rgb[] = [[8, 11, 30], [16, 20, 54], [58, 48, 108], [108, 118, 184]];
const VIGNETTE_LOW: readonly Rgb[] = [[28, 38, 88], [48, 48, 108], [196, 104, 118], [255, 194, 126]];

/** The view from the office window: the city, the one who stayed, and the cat. */
function drawVignette(ctx: Ctx, height: number, progress: number, dress: Dress | null, aside = false): void {
  const sill = height - 5.5;
  const sky = ctx.createLinearGradient(0, 0, 0, sill);
  sky.addColorStop(0, rgba(ramp(VIGNETTE_TOP, progress)));
  sky.addColorStop(1, rgba(ramp(VIGNETTE_LOW, progress)));
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 100, height);
  for (let i = 0; i < 40; i++) {
    const r = 0.12 + noise(i, 3) * 0.16;
    disc(ctx, noise(i) * 100, noise(i, 2) * height * 0.6, r, r, `rgba(255, 255, 255, ${Math.max(0, 1 - progress * 1.3) * (0.4 + noise(i, 5) * 0.6)})`);
  }
  if (progress < 0.6) {
    disc(ctx, 80, 7.5 + progress * 12, 3, 3, '#f4efd8');
    disc(ctx, 81.4, 6.8 + progress * 12, 2.7, 2.7, rgba(ramp(VIGNETTE_TOP, progress)));
  } else {
    const y = sill - 6 - (progress - 0.6) * 14;
    glow(ctx, 55, y, 28, [255, 214, 140], 0.9);
    disc(ctx, 55, y, 3.8, 3.8, '#fff2cc');
  }
  // Two rows of houses; in the morning the last windows go out
  for (const [row, color] of [[0, mixHex('#1a2246', '#7a5a78', progress)], [1, mixHex('#10162e', '#4a3a5c', progress)]] as const) {
    for (let i = 0; i < 17; i++) {
      const h = 3.5 + noise(i, row * 9 + 4) * (row ? 6 : 10);
      const x = i * 6.2 - 2 + row * 2.4;
      ctx.fillStyle = color;
      ctx.fillRect(x, sill - h, 5.6, h);
      for (let k = 0; k < 6; k++) {
        if (noise(i * 7 + k, row + 11) < 0.62 + progress * 0.28) continue;
        ctx.fillStyle = 'rgba(255, 217, 138, 0.9)';
        ctx.fillRect(x + 1 + (k % 2) * 2.2, sill - h + 1 + Math.floor(k / 2) * 2, 0.9, 1.1);
      }
    }
  }
  // Sill with the things a night leaves behind
  box(ctx, 0, sill, 100, 6, 0, '#5d6d94');
  box(ctx, 0, sill, 100, 1, 0, '#8494bd');
  if (dress === null) return;
  const at = { x: 24, y: sill + 1.6 };
  withHeadroom(ctx, at, dress, () => drawCharacter(ctx, {
    at, facing: { x: 0.25, y: 1 }, stride: 0, gait: 0, ...dress, energy: progress > 0.5 ? 0.24 : 1,
    time: 1, hop: 0, mug: true, working: false, dismay: 0, calm: true,
  }));
  ctx.save();
  ctx.translate(aside ? 13 : 37, sill + 1.2);
  sittingCat(ctx, COAT, 1, true);
  ctx.restore();
  const [first, apart] = aside ? [29.5, 2.4] : [46, 3.1];
  for (let i = 0; i < 3; i++) {
    box(ctx, first + i * apart, sill - 1.7, 2.1, 2.5, 0.4, [BLUE, VIOLET, LIME][i]!);
    box(ctx, first + 0.3 + i * apart, sill - 1.7, 1.5, 0.6, 0.3, '#5b3a28');
  }
}

const mixHex = (a: string, b: string, t: number): string => rgba(ramp([hexToRgb(a), hexToRgb(b)], t));

export const OFFICE_ART: SceneArt = {
  drawBreak: inTheArmchair,
  drawStatic,
  drawBackdrop(ctx, stage) {
    drawWindows(ctx, stage);
    drawAmbience(ctx, stage);
  },
  drawStation,
  drawRest,
  veil: [5, 7, 18],
  drawThroughVeil,
  feel: FEEL,
  culprit: 'paw',
  cat: { types: true, coat: COAT, perches: PERCHES, perchAt },
  drawVignette,
  drawCharacter,
};
