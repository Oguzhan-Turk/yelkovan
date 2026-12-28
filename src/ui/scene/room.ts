import { COFFEE, STATIONS, type Station } from '../../engine';
import { TEAM_INFO } from '../teams';
import { box, disc, glow, hexToRgb, label, noise, ramp, rgba, type Ctx, type Rgb } from './paint';

const WALL_H = 17;
const WINDOWS = [{ x: 4, w: 19 }, { x: 77, w: 19 }] as const;
const RED: Rgb = [255, 84, 76];

/** Everything that never moves. Drawn once per size into an offscreen canvas. */
export function drawStaticRoom(ctx: Ctx): void {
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

  // Team areas
  zone(ctx, 23, WALL_H, 54, 13, TEAM_INFO.backend.color);
  zone(ctx, 0, 32, 20, 55, TEAM_INFO.frontend.color);
  zone(ctx, 80, 32, 20, 55, TEAM_INFO.mobile.color);

  // Rug with the game's pulse line woven in
  box(ctx, 29, 42, 42, 30, 3, '#413560');
  ctx.strokeStyle = '#6a5792';
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  ctx.roundRect(30.8, 43.8, 38.4, 26.4, 2);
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

  label(ctx, 'BACKEND', 50, 13, 2.9, TEAM_INFO.backend.color);
  label(ctx, 'FRONTEND', 10.2, 83.8, 3.3, TEAM_INFO.frontend.color);
  label(ctx, 'MOBILE', 89.8, 83.8, 3.3, TEAM_INFO.mobile.color);

  plant(ctx, 8, 96, 1);
  plant(ctx, 93, 29, 0.8);
  drawer(ctx, 5, 20);
  beanbag(ctx, 90, 93);
  pizza(ctx, 76, 94);

  for (const station of STATIONS) {
    const { x, y, w, h } = station.box;
    disc(ctx, x + w / 2, y + h, w * 0.56, 1.8, 'rgba(5, 8, 18, 0.45)');
    if (station.team === 'backend') rack(ctx, station);
    else if (station.team === 'frontend') webDesk(ctx, station);
    else phoneDesk(ctx, station);
  }
  coffeeCounter(ctx);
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

/** Sky behind the windows, the wall clock and the light that falls in. `progress` is 0..1 through the shift. */
export function drawWindows(ctx: Ctx, progress: number, time: number): void {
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
      // The moon sets as the shift goes on.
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
  for (const [turns, length, width] of [[(progress * 8) / 12, 1.7, 0.75], [progress * 8, 2.6, 0.5]] as const) {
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
export function drawAmbience(ctx: Ctx, progress: number): void {
  ctx.fillStyle = `rgba(9, 12, 34, ${0.27 - progress * 0.22})`;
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

/** Screens, LEDs and light of one station. `alarm` is null when quiet, else 0..1 urgency. */
export function drawStationLights(ctx: Ctx, station: Station, alarm: number | null, time: number, calm: boolean): void {
  const { x, y, w, h } = station.box;
  const own = hexToRgb(TEAM_INFO[station.team].color);
  const beat = calm ? 1 : 0.5 + 0.5 * Math.sin(time * (5 + (alarm ?? 0) * 7));
  const alert = rgba(RED, alarm === null ? 0 : 0.35 + 0.65 * beat);

  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  if (alarm === null) glow(ctx, x + w / 2, y + h * 0.7, 15, own, 0.16);
  else glow(ctx, x + w / 2, y + h * 0.6, 21, RED, 0.22 + 0.3 * beat);
  ctx.restore();

  if (station.team === 'backend') {
    for (let row = 0; row < 6; row++) {
      for (let led = 0; led < 3; led++) {
        const seed = row * 3 + led + x;
        const on = calm || noise(seed, Math.floor(time * (1.5 + noise(seed) * 4))) > 0.35;
        const color = alarm !== null ? alert : on ? (led === 2 ? '#ffc861' : '#59e0a6') : '#33415f';
        box(ctx, x + 2 + led * 1.7, y + 4.2 + row * 2.7, 1.1, 0.95, 0.3, color);
      }
    }
    return;
  }

  if (station.team === 'frontend') {
    const sx = x + 1.1;
    const sy = y + 0.7;
    ctx.save();
    ctx.beginPath();
    ctx.rect(sx, sy, w - 2.2, 8.4);
    ctx.clip();
    if (alarm !== null) {
      screenAlert(ctx, sx + (w - 2.2) / 2, sy + 4.2, w, alert, 6.4);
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

export function drawSteam(ctx: Ctx, time: number, strength: number): void {
  const { x, y } = COFFEE.box;
  ctx.lineCap = 'round';
  for (let i = 0; i < 3; i++) {
    const t = (time * 0.45 + i / 3) % 1;
    const sx = x + 11.4 + i * 0.7 + Math.sin(time * 2 + i * 2 + t * 5) * 0.8;
    disc(ctx, sx, y - 5.5 - t * 7, 0.7 + t * 1.3, 0.7 + t * 1.3, `rgba(230, 236, 250, ${(1 - t) * 0.3 * strength})`);
  }
}

export function outlineStation(ctx: Ctx, { box: b }: Station, color = '#ffffff'): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  ctx.roundRect(b.x - 1, b.y - 1, b.w + 2, b.h + 2, 1.8);
  ctx.stroke();
}

