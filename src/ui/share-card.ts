import type { Outfit } from '../meta/wardrobe';
import type { SettingId } from '../settings';
import type { Title } from '../meta/titles';
import { CONFIG } from '../engine';
import { loadEmblems } from './badge-case';
import { h } from './dom';
import { dailyName, formatClock, formatMeter, formatScore, type DailySummary, type SeriesSummary } from './format';
import { loadMark } from './identity';
import { dress } from './looks';
import { SCENE_ART } from './scene';
import { FONT, box, disc, label, noise, ramp, rgba, shade, wrap, type Ctx, type Rgb } from './scene/paint';

interface CardBase extends Outfit {
  readonly title: Title;
  /** Badges earned with this result, oldest first. */
  readonly badges: readonly string[];
  readonly place: SettingId;
}
export type CardInfo =
  | (CardBase & { readonly kind: 'series'; readonly info: SeriesSummary })
  | (CardBase & { readonly kind: 'daily'; readonly info: DailySummary; readonly meter: number });

/** What the lower half of the card says. */
interface CardText {
  readonly heading: string;
  /** The number everybody looks at, and what it counts. */
  readonly result: string;
  readonly unit: string;
  readonly good: boolean;
  readonly stats: readonly (readonly [name: string, value: string])[];
  /** How far into the morning the sky is, 0..1. */
  readonly light: number;
  readonly footer: string;
}

function cardText(card: CardInfo): CardText {
  if (card.kind === 'series') {
    const { survived, fellIn, score } = card.info;
    return {
      heading: `Yelkovan · ${card.info.mode}`,
      result: String(survived),
      unit: 'GECE DAYANDI',
      good: survived >= 7,
      stats: [['düştüğü gece', `${fellIn}.`], ['puan', formatScore(score)]],
      light: Math.min(0.75, survived / 12),
      footer: 'Aynı geceler, sıra sende.',
    };
  }
  const { day, official, won, clockMinutes, score, surprise } = card.info;
  return {
    heading: dailyName(day, official),
    result: formatClock(clockMinutes),
    unit: (surprise ?? 'Günün Nöbeti').toLocaleUpperCase('tr'),
    good: won,
    stats: [['puan', formatScore(score)], ['uptime', formatMeter(card.meter)]],
    light: clockMinutes / (CONFIG.hoursPerNight * 60),
    footer: 'Aynı gece, sıra sende.',
  };
}

const WIDTH = 1080;
const HEIGHT = 1350;
const TEXT_FONT = "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";
const SKY_TOP: readonly Rgb[] = [[9, 13, 34], [14, 18, 48], [44, 38, 92], [92, 98, 164]];
const SKY_LOW: readonly Rgb[] = [[26, 36, 82], [36, 42, 96], [150, 82, 116], [255, 178, 110]];

/** The card has room for this many emblems. */
const EMBLEMS = 3;
const EMBLEM_SIZE = 116;

/** Open water behind the keeper, and the light that brought them through. */
function seaside(ctx: Ctx, progress: number): void {
  const scale = 13;
  const units = 34;
  const picture = document.createElement('canvas');
  picture.width = WIDTH + 120;
  picture.height = units * scale;
  const sea = picture.getContext('2d')!;
  sea.save();
  sea.scale(scale, scale);
  SCENE_ART.lighthouse.drawVignette(sea, units, progress, null);
  sea.restore();
  // Its sky melts into the one of the card
  const fade = sea.createLinearGradient(0, 0, 0, 170);
  fade.addColorStop(0, 'rgba(0, 0, 0, 0)');
  fade.addColorStop(1, 'rgba(0, 0, 0, 1)');
  sea.globalCompositeOperation = 'destination-in';
  sea.fillStyle = fade;
  sea.fillRect(0, 0, picture.width, picture.height);
  ctx.drawImage(picture, -120, 876 - picture.height);
}

/** Vertical card for chats and stories: who you were tonight, in one picture. */
export function drawShareCard(canvas: HTMLCanvasElement, card: CardInfo, emblems: readonly HTMLImageElement[] = [], mark: HTMLImageElement | null = null): void {
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext('2d')!;
  const { title } = card;
  const { heading, result, unit, good, stats, light: progress, footer } = cardText(card);
  const worn = dress(card);
  const { hoodie: color } = worn;

  const sky = ctx.createLinearGradient(0, 0, 0, 900);
  sky.addColorStop(0, rgba(ramp(SKY_TOP, progress)));
  sky.addColorStop(1, rgba(ramp(SKY_LOW, progress)));
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  for (let i = 0; i < 70; i++) {
    disc(ctx, noise(i) * WIDTH, noise(i, 2) * 620, 2 + noise(i, 3) * 2, 2 + noise(i, 3) * 2, `rgba(255,255,255,${0.8 * Math.max(0, 1 - progress)})`);
  }
  // Keeps the title readable when the sky is bright
  const shadow = ctx.createLinearGradient(0, 0, 0, 620);
  shadow.addColorStop(0, 'rgba(8, 11, 28, 0.62)');
  shadow.addColorStop(0.7, 'rgba(8, 11, 28, 0.5)');
  shadow.addColorStop(1, 'rgba(8, 11, 28, 0)');
  ctx.fillStyle = shadow;
  ctx.fillRect(0, 0, WIDTH, 620);
  // Skyline with the last lit offices, or the sea with a tower in it
  if (card.place === 'lighthouse') seaside(ctx, progress);
  else for (let i = 0; i < 13; i++) {
    const h = 90 + noise(i, 9) * 210;
    ctx.fillStyle = '#121830';
    ctx.fillRect(i * 88 - 20, 890 - h, 80, h);
    for (let k = 0; k < 6; k++) {
      if (noise(i, k + 20) > 0.35) continue;
      ctx.fillStyle = '#ffd98a';
      ctx.fillRect(i * 88 - 4 + (k % 2) * 30, 910 - h + Math.floor(k / 2) * 46, 14, 18);
    }
  }
  ctx.fillStyle = '#0c111c';
  ctx.fillRect(0, 880, WIDTH, HEIGHT - 880);
  box(ctx, 0, 872, WIDTH, 12, 0, color);

  // The hero, standing on the edge of the night
  ctx.save();
  ctx.translate(WIDTH / 2, 872);
  ctx.scale(19, 19);
  SCENE_ART[card.place].drawCharacter(ctx, {
    at: { x: 0, y: 0 }, facing: { x: 0, y: 1 }, stride: 0, gait: 0, ...worn,
    energy: good ? 1 : 0.12, time: 1, hop: 0, mug: true, working: false, dismay: 0, calm: true,
  });
  ctx.restore();

  // Emblem and name as one centred line
  const markSize = mark ? 92 : 0;
  ctx.font = `700 46px ${FONT}`;
  const nameWidth = ctx.measureText(heading).width;
  const left = (WIDTH - nameWidth - (mark ? markSize + 24 : 0)) / 2;
  if (mark) ctx.drawImage(mark, left, 88 - markSize / 2, markSize, markSize);
  label(ctx, heading, WIDTH - left - nameWidth / 2, 92, 46, '#ffffff', { weight: 700 });

  // Title, as large as it fits
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  let size = 104;
  let lines: string[];
  do {
    size -= 4;
    ctx.font = `800 ${size}px ${TEXT_FONT}`;
    lines = wrap(ctx, title.name, WIDTH - 120);
  } while (size > 56 && (lines.length > 2 || lines.some((l) => ctx.measureText(l).width > WIDTH - 120)));
  ctx.fillStyle = '#ffc95c';
  const lineHeight = size * 1.08;
  const titleTop = 250 - ((lines.length - 1) * lineHeight) / 2;
  lines.forEach((line, i) => ctx.fillText(line, WIDTH / 2, titleTop + i * lineHeight));
  ctx.font = `500 34px ${TEXT_FONT}`;
  ctx.fillStyle = '#ffffff';
  wrap(ctx, title.line, WIDTH - 200).forEach((line, i) => ctx.fillText(line, WIDTH / 2, titleTop + lines.length * lineHeight + i * 46));

  // Emblems get a shelf of their own; without any the text spreads out.
  const shelf = emblems.length > 0;
  const [resultY, unitY, statsY, footerY] = shelf ? [962, 1050, 1108, 1328] : [985, 1092, 1176, 1300];
  label(ctx, result, WIDTH / 2, resultY, shelf ? 156 : 170, good ? '#45d69a' : '#ffffff', { weight: 800 });
  label(ctx, unit, WIDTH / 2, unitY, 40, good ? '#45d69a' : '#c3cddd', { weight: 700 });
  stats.forEach(([name, value], i) => {
    const x = 330 + i * 420;
    label(ctx, value, x, statsY, shelf ? 46 : 52, '#ffffff', { weight: 700 });
    ctx.font = `500 ${shelf ? 28 : 32}px ${TEXT_FONT}`;
    ctx.fillStyle = '#9dabc2';
    ctx.fillText(name, x, statsY + (shelf ? 40 : 50));
  });
  emblems.forEach((image, i) => {
    const x = WIDTH / 2 + (i - (emblems.length - 1) / 2) * (EMBLEM_SIZE + 34) - EMBLEM_SIZE / 2;
    ctx.drawImage(image, x, 1188, EMBLEM_SIZE, EMBLEM_SIZE);
  });
  ctx.font = `600 ${shelf ? 26 : 30}px ${FONT}`;
  // The darkest hoodie would be hard to read as letters
  ctx.fillStyle = card.look === 'midnight' ? shade(color, 0.4) : color;
  ctx.fillText(footer, WIDTH / 2, footerY);
}

/** The picture with everything on it, once that has been loaded. */
async function paintCard(canvas: HTMLCanvasElement, info: CardInfo): Promise<void> {
  drawShareCard(canvas, info, await loadEmblems(info.badges.slice(-EMBLEMS), EMBLEM_SIZE), await loadMark());
}

/** The card to look at, before it is sent. Everything on it stands on the page in words as well. */
export function cardPreview(info: CardInfo, className: string): HTMLCanvasElement {
  const canvas = h('canvas', { class: className, 'aria-hidden': 'true' });
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  if (canvas.getContext('2d')) void paintCard(canvas, info);
  return canvas;
}

/** Opens the system share sheet with the picture, or downloads it where that is not possible. */
export async function shareCard(info: CardInfo, text: string): Promise<'shared' | 'saved' | 'cancelled' | 'failed'> {
  const canvas = document.createElement('canvas');
  await paintCard(canvas, info);
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/png'));
  if (!blob) return 'failed';
  const name = info.kind === 'series' ? 'nobetci.png' : `nobetci-${info.info.day}.png`;
  const file = new File([blob], name, { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], text });
      return 'shared';
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return 'cancelled';
      // Anything else: fall through and save the picture instead.
    }
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return 'saved';
}
