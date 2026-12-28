import type { Run } from '../engine';
import type { Title } from '../meta/titles';
import { formatClock, formatScore, formatUptime, shiftName } from './format';
import { drawCharacter } from './scene/character';
import { FONT, box, disc, label, noise, ramp, rgba, type Ctx, type Rgb } from './scene/paint';
import { TEAM_INFO } from './teams';

export interface CardInfo {
  readonly run: Run;
  readonly title: Title;
  readonly day: number | null;
  readonly official: boolean;
}

const WIDTH = 1080;
const HEIGHT = 1350;
const TEXT_FONT = "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";
const SKY_TOP: readonly Rgb[] = [[9, 13, 34], [14, 18, 48], [44, 38, 92], [92, 98, 164]];
const SKY_LOW: readonly Rgb[] = [[26, 36, 82], [36, 42, 96], [150, 82, 116], [255, 178, 110]];

function wrap(ctx: Ctx, text: string, maxWidth: number): string[] {
  const lines: string[] = [];
  for (const word of text.split(' ')) {
    const last = lines.at(-1);
    if (last !== undefined && ctx.measureText(`${last} ${word}`).width <= maxWidth) lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word);
  }
  return lines;
}

/** Vertical card for chats and stories: who you were tonight, in one picture. */
export function drawShareCard(canvas: HTMLCanvasElement, { run, title, day, official }: CardInfo): void {
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext('2d')!;
  const progress = run.clockMinutes / 480;
  const { color, role } = TEAM_INFO[run.role];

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
  // Skyline with the last lit offices
  for (let i = 0; i < 13; i++) {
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
  drawCharacter(ctx, {
    at: { x: 0, y: 0 }, facing: { x: 0, y: 1 }, stride: 0, gait: 0, hoodie: color,
    energy: run.won ? 1 : 0.12, time: 1, hop: 0, mug: true, working: false, dismay: 0, calm: true,
  });
  ctx.restore();

  label(ctx, shiftName({ day, official }), WIDTH / 2, 92, 46, '#ffffff', { weight: 700 });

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

  label(ctx, formatClock(run.clockMinutes), WIDTH / 2, 1000, 150, run.won ? '#45d69a' : '#ffffff', { weight: 700 });
  const stats = [
    ['puan', formatScore(run.score)],
    ['uptime', formatUptime(run.uptime)],
    [role, `${run.resolved} çözüm`],
  ] as const;
  stats.forEach(([name, value], i) => {
    const x = 190 + i * 350;
    label(ctx, value, x, 1160, 50, '#ffffff', { weight: 700 });
    ctx.font = `500 32px ${TEXT_FONT}`;
    ctx.fillStyle = '#9dabc2';
    ctx.fillText(name, x, 1214);
  });
  ctx.font = `600 30px ${FONT}`;
  ctx.fillStyle = color;
  ctx.fillText('Aynı nöbet, sıra sende.', WIDTH / 2, 1298);
}

/** Opens the system share sheet with the picture, or downloads it where that is not possible. */
export async function shareCard(info: CardInfo, text: string): Promise<'shared' | 'saved' | 'cancelled' | 'failed'> {
  const canvas = document.createElement('canvas');
  drawShareCard(canvas, info);
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/png'));
  if (!blob) return 'failed';
  const name = info.day === null ? 'nobetci.png' : `nobetci-${info.day}.png`;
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
