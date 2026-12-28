import {
  COFFEE, ROOM_SIZE, STATIONS,
  type GameEvent, type Incident, type Point, type Station, type World, type WorldEvent,
} from '../../engine';
import { ACTION_INFO } from '../actions';
import { formatCost } from '../format';
import { TEAM_INFO } from '../teams';
import { Cat } from './cat';
import { drawCharacter } from './character';
import { box, clamp01, disc, hexToRgb, label, mix, mixRgb, noise, rgba, type Ctx, type Rgb } from './paint';
import { drawAmbience, drawStaticRoom, drawStationLights, drawSteam, drawWindows, outlineStation } from './room';

const AMBER: Rgb = [245, 184, 61];
const RED: Rgb = [255, 84, 76];
/** Bubbles turn red once less than this share of the time is left. */
const URGENT = 0.35;
const TIRED = 0.35;

interface Effect {
  readonly station: Station;
  readonly good: boolean;
  readonly lines: readonly string[];
  readonly duration: number;
  readonly color: string;
  age: number;
}

interface Banner {
  readonly heading: string;
  readonly line: string;
  readonly color: string;
  age: number;
}

const BANNER_SECONDS = 2.6;

export type Hit =
  | { readonly type: 'station'; readonly id: string }
  | { readonly type: 'coffee' }
  | { readonly type: 'floor'; readonly point: Point };

const bubbleAt = ({ box: b, team }: Station): Point =>
  team === 'backend' ? { x: b.x + b.w / 2, y: 7.4 } : { x: b.x + b.w / 2, y: b.y - 4.6 };

/** Draws the office. Reads the world, never changes it. */
export class Scene {
  private readonly ctx: Ctx;
  private readonly background = document.createElement('canvas');
  private scale = 1;
  /** Last applied size in device pixels; a fresh canvas has a default size of its own. */
  private pixels = 0;
  private time = 0;
  private effects: Effect[] = [];
  private banner: Banner | null = null;
  private readonly cat: Cat;

  // Character animation state, smoothed so it does not snap between poses.
  private facing: Point = { x: 0, y: 1 };
  private gait = 0;
  private hop = 1;
  private dismay = 0;
  private mug = 0;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly world: World,
    private readonly calm: boolean,
  ) {
    this.ctx = canvas.getContext('2d')!;
    this.cat = new Cat(calm);
  }

  /** Sets the drawing size in CSS pixels; the backing store follows the screen density. */
  resize(side: number): void {
    const pixels = Math.max(1, Math.round(side * (window.devicePixelRatio || 1)));
    if (pixels === this.pixels) return;
    this.pixels = pixels;
    this.scale = pixels / ROOM_SIZE;
    for (const c of [this.canvas, this.background]) {
      c.width = pixels;
      c.height = pixels;
    }
    const bg = this.background.getContext('2d')!;
    bg.scale(this.scale, this.scale);
    drawStaticRoom(bg);
  }

  /** What is under a pointer. Stations and the machine get a generous margin for fingers. */
  hit(clientX: number, clientY: number): Hit {
    const rect = this.canvas.getBoundingClientRect();
    const point = {
      x: ((clientX - rect.left) / rect.width) * ROOM_SIZE,
      y: ((clientY - rect.top) / rect.height) * ROOM_SIZE,
    };
    const inside = (b: Station['box'], margin: number, above = margin) =>
      point.x >= b.x - margin && point.x <= b.x + b.w + margin && point.y >= b.y - above && point.y <= b.y + b.h + margin;
    // The bubble above a station belongs to it as well.
    const station = STATIONS.find((s) => inside(s.box, 2.5, 9));
    if (station) return { type: 'station', id: station.id };
    if (inside(COFFEE.box, 1, 6)) return { type: 'coffee' };
    return { type: 'floor', point };
  }

  react(event: WorldEvent): void {
    if (event.type === 'resolve') this.resolve(event);
    if (event.type === 'coffee') this.mug = 5;
    if (event.type === 'chain' && event.phase === 'open') {
      this.banner = { heading: 'ZİNCİRLEME ARIZA', line: event.title, color: '#ff8a83', age: 0 };
    }
    if (event.type === 'chain' && event.phase === 'solved') {
      this.banner = { heading: `ZİNCİR KIRILDI +${event.points}`, line: event.title, color: '#5cf0b1', age: 0 };
    }
  }

  private resolve({ incident, outcome, points, cost }: Extract<GameEvent, { type: 'resolve' }>): void {
    const station = STATIONS.find((s) => s.id === incident.station)!;
    const good = outcome === 'correct';
    this.effects = this.effects.filter((e) => e.station !== station);
    this.effects.push({
      station,
      good,
      lines: good ? [`+${points}`] : [formatCost(cost), ACTION_INFO[incident.answer].label],
      duration: good ? 1.2 : 2.2,
      color: TEAM_INFO[incident.team].color,
      age: 0,
    });
    if (good) this.hop = 0;
    else this.dismay = 1;
  }

  draw(dt: number): void {
    const { ctx, world, calm } = this;
    const { game } = world;
    this.time += dt;
    const time = calm ? 0 : this.time;
    const progress = game.elapsed / game.shiftSeconds;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(this.background, 0, 0);
    ctx.setTransform(this.scale, 0, 0, this.scale, 0, 0);

    drawWindows(ctx, progress, time);
    drawAmbience(ctx, progress);

    const byStation = new Map(game.incidents.map((i) => [i.station, i]));
    const selected = world.selected;
    for (const station of STATIONS) {
      const incident = byStation.get(station.id);
      const urgency = incident ? 1 - incident.remaining / incident.duration : null;
      drawStationLights(ctx, station, urgency, time, calm);
    }
    if (selected) outlineStation(ctx, STATIONS.find((s) => s.id === selected.station)!);
    for (const e of this.effects) if (!e.good) this.drawSmoke(e);

    if (!calm) drawSteam(ctx, time, world.coffeeProgress > 0 ? 2.2 : 1);
    this.drawChainLinks(game.incidents);
    this.drawTarget();
    // Whoever stands lower in the room is closer to the viewer.
    this.cat.update(dt, new Set(byStation.keys()));
    const catInFront = this.cat.position.y > world.drawPosition.y;
    if (!catInFront) this.cat.draw(ctx, this.time);
    this.drawPlayer(dt, selected);
    if (catInFront) this.cat.draw(ctx, this.time);
    this.drawCoffeeHint();

    for (const station of STATIONS) {
      const incident = byStation.get(station.id);
      if (incident) this.drawBubble(station, incident, incident === selected);
    }
    for (const e of this.effects) {
      e.age += dt;
      this.drawEffect(e);
    }
    this.effects = this.effects.filter((e) => e.age < e.duration);
    if (this.banner) this.drawBanner(this.banner, dt);
  }

  /** Live wires between the open incidents of the chain failure. */
  private drawChainLinks(incidents: readonly Incident[]): void {
    const points = STATIONS.filter((s) => incidents.some((i) => i.chain && i.station === s.id)).map(bubbleAt);
    if (points.length < 2) return;
    const { ctx } = this;
    ctx.save();
    ctx.lineJoin = 'round';
    ctx.beginPath();
    for (const p of points) ctx.lineTo(p.x, p.y);
    if (points.length > 2) ctx.closePath();
    ctx.strokeStyle = 'rgba(255, 84, 76, 0.3)';
    ctx.lineWidth = 2.4;
    ctx.stroke();
    ctx.setLineDash([2.4, 2.4]);
    ctx.lineDashOffset = this.calm ? 0 : -this.time * 14;
    ctx.strokeStyle = '#ffc861';
    ctx.lineWidth = 0.9;
    ctx.stroke();
    ctx.restore();
  }

  private drawBanner(banner: Banner, dt: number): void {
    const { ctx } = this;
    banner.age += dt;
    if (banner.age >= BANNER_SECONDS) {
      this.banner = null;
      return;
    }
    const show = Math.min(1, banner.age / 0.18, (BANNER_SECONDS - banner.age) / 0.3);
    ctx.save();
    ctx.globalAlpha = clamp01(show);
    ctx.fillStyle = 'rgba(10, 14, 24, 0.88)';
    ctx.fillRect(0, 50, ROOM_SIZE, 18);
    ctx.fillStyle = banner.color;
    ctx.fillRect(0, 50, ROOM_SIZE, 0.7);
    ctx.fillRect(0, 67.3, ROOM_SIZE, 0.7);
    label(ctx, banner.heading, 50, 56.6, 6, banner.color, { weight: 800 });
    label(ctx, banner.line, 50, 63.2, 4, '#ffffff', { weight: 600 });
    ctx.restore();
  }

  private drawTarget(): void {
    const { target } = this.world;
    if (!target) return;
    const { ctx } = this;
    const pulse = this.calm ? 0.5 : (this.time * 1.6) % 1;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
    ctx.lineWidth = 0.5;
    ctx.beginPath();
    ctx.ellipse(target.x, target.y, 2.4, 1.2, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = `rgba(255, 255, 255, ${0.6 * (1 - pulse)})`;
    ctx.beginPath();
    ctx.ellipse(target.x, target.y, 2.4 + pulse * 3, 1.2 + pulse * 1.5, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  private drawPlayer(dt: number, selected: Incident | null): void {
    const { world } = this;
    const at = world.drawPosition;
    const station = selected && STATIONS.find((s) => s.id === selected.station)!;
    const working = station !== null && !world.moving;

    // Look at the station while standing at it, otherwise where the feet are going.
    let look = world.facing;
    if (station && !world.moving) {
      const dx = station.box.x + station.box.w / 2 - at.x;
      const dy = station.box.y + station.box.h / 2 - at.y;
      look = station.team === 'backend' ? { x: 0, y: -1 } : { x: Math.sign(dx), y: Math.sign(dy) * 0.1 };
    } else if (world.coffeeProgress > 0) {
      look = { x: 0, y: 1 };
    }
    const turn = 1 - Math.exp(-dt * 16);
    this.facing = { x: mix(this.facing.x, look.x, turn), y: mix(this.facing.y, look.y, turn) };
    this.gait = mix(this.gait, world.moving ? 1 : 0, 1 - Math.exp(-dt * 14));
    this.hop = Math.min(1, this.hop + dt / 0.42);
    this.dismay = Math.max(0, this.dismay - dt / 1.1);
    this.mug = Math.max(0, this.mug - dt);

    const shake = this.calm ? 0 : Math.sin(this.time * 55) * this.dismay * this.dismay * 0.6;
    drawCharacter(this.ctx, {
      at: { x: at.x + shake, y: at.y },
      facing: this.facing,
      stride: world.walked * 0.62,
      gait: this.gait,
      hoodie: TEAM_INFO[world.role].color,
      energy: world.energy,
      time: this.time,
      hop: this.calm ? 0 : Math.sin(this.hop * Math.PI) * 4.5,
      mug: this.mug > 0,
      working,
      dismay: this.dismay,
      calm: this.calm,
    });
  }

  /** Brewing ring, or a nudge towards the machine when energy runs low. */
  private drawCoffeeHint(): void {
    const { ctx, world } = this;
    const brewing = world.coffeeProgress;
    if (brewing === 0 && world.energy > TIRED) return;
    const x = COFFEE.box.x + 28;
    const y = COFFEE.box.y + 1 + (this.calm || brewing > 0 ? 0 : Math.sin(this.time * 5) * 0.8);
    disc(ctx, x, y, 4.4, 4.4, '#fff4e2');
    box(ctx, x - 2, y - 1.4, 3.3, 3.3, 0.7, '#8a5434');
    ctx.strokeStyle = '#8a5434';
    ctx.lineWidth = 0.6;
    ctx.beginPath();
    ctx.arc(x + 1.5, y + 0.1, 0.95, -Math.PI / 2, Math.PI / 2);
    ctx.stroke();
    if (brewing > 0) {
      ctx.strokeStyle = '#45d69a';
      ctx.lineWidth = 1.2;
      ctx.lineCap = 'butt';
      ctx.beginPath();
      ctx.arc(x, y, 4.4, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * brewing);
      ctx.stroke();
    }
  }

  private drawBubble(station: Station, incident: Incident, active: boolean): void {
    const { ctx } = this;
    const left = incident.remaining / incident.duration;
    const urgent = left < URGENT;
    const color = urgent ? RED : hexToRgb(TEAM_INFO[station.team].color);
    const at = bubbleAt(station);
    const appear = this.calm ? 1 : clamp01((incident.duration - incident.remaining) / 0.22);
    const beat = urgent && !this.calm ? Math.sin(this.time * 11) * 0.05 : 0;
    const grow = (active ? 1.14 : 1) + beat;

    ctx.save();
    ctx.translate(at.x, at.y);
    ctx.scale(appear * grow, appear * grow);
    ctx.fillStyle = '#0c111c';
    ctx.beginPath();
    ctx.moveTo(-2.2, 4.6);
    ctx.lineTo(0, 8);
    ctx.lineTo(2.2, 4.6);
    ctx.fill();
    disc(ctx, 0, 0, 6, 6, '#0c111c');
    disc(ctx, 0, 0, 4.4, 4.4, rgba(color));
    ctx.strokeStyle = rgba(mixRgb(RED, AMBER, clamp01(left * 1.4)));
    ctx.lineWidth = 1.1;
    ctx.lineCap = 'butt';
    ctx.beginPath();
    ctx.arc(0, 0, 5.2, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * left);
    ctx.stroke();
    label(ctx, String(Math.ceil(incident.remaining)), 0, 0.2, 4.9, '#0c111c', { weight: 800 });
    ctx.restore();
  }

  private drawEffect(effect: Effect): void {
    const { ctx, calm } = this;
    const { good, lines, duration, color, station } = effect;
    const t = clamp01(effect.age / duration);
    const at = bubbleAt(station);
    // Text needs room: keep it inside the canvas next to the walls.
    const x = Math.min(84, Math.max(16, at.x));
    const y = Math.max(good ? 8 : 6, at.y - (calm ? 0 : (1 - (1 - t) ** 3) * 5));

    if (good && !calm) {
      const b = station.box;
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2 + noise(i);
        const d = (1 - (1 - t) ** 3) * (9 + noise(i, 3) * 6);
        const r = (1 - t) * 1.1;
        disc(ctx, b.x + b.w / 2 + Math.cos(a) * d, b.y + b.h / 2 + Math.sin(a) * d, r, r, i % 3 ? color : '#ffffff');
      }
    }

    ctx.globalAlpha = clamp01((1 - t) * 4);
    const outline = '#0c111c';
    if (good) {
      label(ctx, lines[0]!, x, y, 6.4, '#5cf0b1', { weight: 800, outline });
    } else {
      label(ctx, lines[0]!, x, y, 5.4, '#ff8a83', { weight: 800, outline });
      label(ctx, `→ ${lines[1]}`, x, y + 6, 4, '#ffffff', { weight: 700, outline });
    }
    ctx.globalAlpha = 1;
  }

  private drawSmoke({ station, age, duration }: Effect): void {
    if (this.calm) return;
    const { x, y, w } = station.box;
    for (let i = 0; i < 5; i++) {
      const t = (age * 0.8 + i / 5) % 1;
      const r = 1.2 + t * 2.4;
      const alpha = (1 - t) * 0.5 * clamp01((duration - age) * 2);
      disc(this.ctx, x + w * (0.25 + noise(i) * 0.5) + Math.sin(age * 3 + i) * 0.8, y + 4 - t * 9, r, r, `rgba(150, 156, 175, ${alpha})`);
    }
  }
}
