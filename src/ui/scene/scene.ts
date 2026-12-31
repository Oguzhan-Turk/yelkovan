import {
  ROOM_SIZE, distance, stationOf,
  type GameEvent, type Incident, type Point, type Station, type World, type WorldEvent,
} from '../../engine';
import { answerName, formatCost } from '../format';
import type { Boat } from '../../meta/story';
import type { Keepsakes, SceneArt, Stage } from './art';
import { Cat, type CatMood } from './cat';
import { Banners, Effects, drawBeacon, drawBubble, drawChainLinks, drawPointer, drawTarget, outlineStation, type Banner, type Motion } from './overlays';
import { FEEL_SECONDS } from './feel';
import { tellOf } from './tells';
import { FONT, box, clamp01, disc, fade, gloom, halo, label, mix, wrap, type Ctx } from './paint';
import type { Dress } from './wardrobe';

const TIRED = 0.35;
/** A picture smaller than this, in CSS pixels, gets the station names on plates of their own size: a phone either way up. */
const SMALL_PICTURE = 480;

const NOTE_SECONDS = 6.5;
const NOTE_WIDTH = 38;
const noteHeight = (lines: readonly string[]): number => 4 + lines.length * 3.5;
/** In the dark, stations closer to the character than this can be read. */
const SIGHT = 17;

export type { Banner } from './overlays';

export type Hit =
  | { readonly type: 'station'; readonly id: string }
  | { readonly type: 'rest' }
  | { readonly type: 'floor'; readonly point: Point };

/** Draws the place and everyone in it. Reads the world, never changes it. */
export class Scene {
  private readonly ctx: Ctx;
  private readonly background = document.createElement('canvas');
  private scale = 1;
  /** Last applied size in device pixels; a fresh canvas has a default size of its own. */
  private pixels = 0;
  private time = 0;
  private readonly effects: Effects;
  private readonly banners = new Banners();
  private note: { readonly station: Station; readonly at: Point; readonly lines: readonly string[]; age: number } | null = null;
  /** Notes to pin once the one before is gone: two at a time cover each other. */
  private nextNotes: { readonly station: Station; readonly text: string; readonly urgent: boolean }[] = [];
  private readonly cat: Cat;
  /** Where somebody who has never been here is to go. */
  private pointed: string | null = null;

  // Character animation state, smoothed so it does not snap between poses.
  private facing: Point = { x: 0, y: 1 };
  private gait = 0;
  private hop = 1;
  private dismay = 0;
  private mug = 0;
  private waveArm: 1 | -1 = 1;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly world: World,
    private readonly art: SceneArt,
    private readonly dress: Dress,
    private readonly calm: boolean,
    private readonly extras: { readonly keepsakes: Keepsakes; readonly boat: Boat },
  ) {
    this.ctx = canvas.getContext('2d')!;
    this.effects = new Effects(art.feel);
    const { config, plan } = world;
    // A pact that has been paid for holds on the night of the cat on the keyboard too
    const mood: CatMood = config.guide ? 'guide' : plan.conditions.includes('mix-ignore') && art.cat.types ? 'typist' : 'wander';
    this.cat = new Cat(art.cat.perches, art.cat.coat, mood, calm, config.catSeconds);
  }

  private get stations(): readonly Station[] {
    return this.world.setting.room.stations;
  }

  announce(banner: Banner): void {
    this.banners.add(banner);
  }

  /** Puts an arrow over a station, or takes it away. */
  pointAt(station: string | null): void {
    this.pointed = station;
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
    this.art.drawStatic(bg, this.world.plan.conditions, { ...this.extras.keepsakes, smallScreen: side < SMALL_PICTURE });
  }

  /** What is under a pointer. Stations and the resting place get a generous margin for fingers. */
  hit(clientX: number, clientY: number): Hit {
    const rect = this.canvas.getBoundingClientRect();
    const point = {
      x: ((clientX - rect.left) / rect.width) * ROOM_SIZE,
      y: ((clientY - rect.top) / rect.height) * ROOM_SIZE,
    };
    const inside = (b: Station['box'], margin: number, above = margin) =>
      point.x >= b.x - margin && point.x <= b.x + b.w + margin && point.y >= b.y - above && point.y <= b.y + b.h + margin;
    // The bubble above a station belongs to it as well.
    const station = this.stations.find((s) => inside(s.box, 2.5, 9));
    if (station) return { type: 'station', id: station.id };
    if (inside(this.world.setting.room.rest.box, 1, 6)) return { type: 'rest' };
    return { type: 'floor', point };
  }

  react(event: WorldEvent): void {
    if (event.type === 'spawn') this.banners.alarm();
    if (event.type === 'resolve') this.resolve(event);
    if (event.type === 'rest') this.mug = 5;
    if (event.type === 'chain' && event.phase !== 'failed') {
      const solved = event.phase === 'solved';
      this.banners.interrupt({
        heading: solved ? `ZİNCİR KIRILDI +${event.points}` : 'ZİNCİRLEME ARIZA',
        line: event.title,
        tone: solved ? 'good' : 'bad',
      });
    }
  }

  private resolve({ incident, outcome, points, cost, healed, forgiven }: Extract<GameEvent, { type: 'resolve' }>): void {
    if (healed > 0) this.effects.mend();
    const station = stationOf(this.world.setting, incident.station);
    const good = outcome === 'correct';
    if (incident.call?.free && !good) return;
    // Listening to somebody is not shooing a gull away: no gull, no wave, only the points.
    const listened = incident.call !== null && incident.answer === 'ignore';
    this.effects.add(
      station, good,
      good ? [`+${points}`] : [forgiven ? 'affedildi' : cost > 0 ? formatCost(cost) : 'olsun', answerName(this.world.setting.words, incident)],
      listened ? null : incident.answer,
    );
    if (good && listened) return;
    // What is waved away is not worth a jump.
    if (good && incident.answer === 'ignore') {
      this.hop = 1;
      // With the arm that has room
      this.waveArm = station.box.x + station.box.w / 2 > this.world.drawPosition.x + 1 ? -1 : 1;
    } else if (good) this.hop = 0;
    else this.dismay = 1;
  }

  draw(dt: number): void {
    const { ctx, world, calm } = this;
    const { game } = world;
    this.time += dt;
    const time = calm ? 0 : this.time;
    const progress = game.elapsed / game.nightSeconds;
    const motion: Motion = { time: this.time, calm };

    const { conditions } = world.plan;
    const byStation = new Map(game.incidents.map((i) => [i.station, i]));
    const stage: Stage = {
      progress, time, calm, conditions, restWorks: world.canRest, resting: world.restProgress > 0,
      minutes: (game.elapsed / game.config.secondsPerHour) * 60, level: game.meterRatio, alarms: new Set(byStation.keys()),
      at: world.drawPosition, boat: this.extras.boat, ...(calm ? {} : { moment: this.effects }),
    };
    const { dark } = world.config;
    ctx.setTransform(this.scale, 0, 0, this.scale, 0, 0);
    this.art.drawBeneath?.(ctx, stage);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(this.background, 0, 0);
    ctx.setTransform(this.scale, 0, 0, this.scale, 0, 0);
    this.art.drawBackdrop(ctx, stage);

    const selected = world.selected;
    for (const station of this.stations) {
      const incident = byStation.get(station.id);
      this.art.drawStation(ctx, station, incident ? 1 - incident.remaining / incident.duration : null, stage);
    }
    if (selected) outlineStation(ctx, stationOf(world.setting, selected.station));
    this.effects.drawSmoke(ctx, motion);

    this.art.drawRest(ctx, stage);
    if (!dark) drawChainLinks(ctx, this.stations.filter((s) => byStation.get(s.id)?.chain), motion);
    if (world.target) drawTarget(ctx, world.target, motion);
    // Whoever stands lower in the room is closer to the viewer.
    this.cat.update(dt, new Set(byStation.keys()), this.errand());
    const catInFront = this.cat.position.y > world.drawPosition.y;
    if (dark || !catInFront) this.cat.draw(ctx, this.time);
    // Whoever carries the light is never swallowed by the dark.
    if (dark) this.drawVeil(stage);
    this.drawPlayer(dt, selected);
    if (!dark && catInFront) this.cat.draw(ctx, this.time);
    this.art.drawOver?.(ctx, stage);
    this.effects.drawFeel(ctx, motion);
    this.drawRestHint();
    this.drawNote(dt);

    for (const station of this.stations) {
      const incident = byStation.get(station.id);
      if (!incident) continue;
      if (dark && distance(world.drawPosition, station.front) > SIGHT) drawBeacon(ctx, station, motion);
      else {
        const tell = incident.speech && tellOf(incident.speech.sounds, this.art.culprit);
        drawBubble(ctx, station, incident, { active: incident === selected, special: incident.call !== null, tell }, motion);
      }
    }
    if (this.pointed !== null) {
      const speech = byStation.get(this.pointed)?.speech;
      drawPointer(ctx, stationOf(world.setting, this.pointed), this.stations, Boolean(speech && tellOf(speech.sounds, this.art.culprit)), motion);
    }
    this.effects.draw(ctx, dt, motion);
    this.banners.draw(ctx, dt);
  }

  /**
   * Where a guiding cat is to go: where the rules say it is heading or sits. Not while what rings
   * there now tells the truth (the rules then leave it sitting, without a mark): the cat beside
   * a station is the mark, so it gets up.
   */
  private errand() {
    const { catTarget, game } = this.world;
    if (!catTarget || game.incidents.some((i) => i.station === catTarget && i.speech?.bluff !== true)) return null;
    return this.art.cat.perchAt(stationOf(this.world.setting, catTarget));
  }

  /** Darkness with a pool of light around the character. */
  private drawVeil(stage: Stage): void {
    const { ctx, world } = this;
    const { veil } = this.art;
    const { x, y } = world.drawPosition;
    gloom(ctx, ROOM_SIZE, x, y - 7, 31, veil, [[0, 0], [0.29, 0], [0.61, 0.35], [0.86, 0.84], [1, 0.94]]);
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    halo(ctx, x, y - 7, 24, [255, 206, 140], 0.2);
    ctx.restore();
    this.art.drawThroughVeil(ctx, stage);
    this.cat.drawEyes(ctx, this.time);
  }

  /**
   * Pins a handwritten note next to a station for a few seconds. It waits while another one is
   * up. `urgent`: about this very alarm, so it goes before the others, and not at all once that is over.
   */
  pinNote(stationId: string, text: string, urgent = false): void {
    const note = { station: stationOf(this.world.setting, stationId), text, urgent };
    this.nextNotes = urgent ? [note, ...this.nextNotes] : [...this.nextNotes, note];
  }

  private takeNote(): void {
    const next = this.nextNotes.shift();
    if (!next) return;
    const { station, text, urgent } = next;
    if (urgent && !this.world.game.incidents.some((i) => i.station === station.id)) return this.takeNote();
    this.ctx.font = `800 2.7px ${FONT}`;
    const lines = wrap(this.ctx, text, NOTE_WIDTH - 4);
    this.note = { station, lines, at: this.placeForNote(station, noteHeight(lines)), age: 0 };
  }

  /** Next to its station, and not on top of the character who has to read it. */
  private placeForNote({ box: b, wall }: Station, height: number): Point {
    const { x: cx, y: cy } = this.world.position;
    const x = wall === 'left' ? b.x + b.w + 3 : wall === 'right' ? b.x - 3 - NOTE_WIDTH : Math.min(60, Math.max(3, b.x + b.w / 2 - NOTE_WIDTH / 2));
    const y = wall === 'top' ? b.y + b.h + 6 : b.y + 2;
    const covers = (p: Point): boolean => p.x < cx + 7 && p.x + NOTE_WIDTH > cx - 7 && p.y < cy + 3 && p.y + height > cy - 20;
    const above = cy - 21 - height;
    const options = [{ x, y }, { x, y: cy + 4 }, { x, y: above }, { x: cx + 8, y }, { x: cx - 8 - NOTE_WIDTH, y }];
    return options.find((p) => !covers(p) && p.x >= 2 && p.x + NOTE_WIDTH <= 98 && p.y >= 24 && p.y + height <= 96) ?? { x, y };
  }

  private drawNote(dt: number): void {
    const { ctx } = this;
    if (!this.note) this.takeNote();
    const { note } = this;
    if (!note) return;
    note.age += dt;
    const show = clamp01(Math.min(note.age / 0.25, (NOTE_SECONDS - note.age) / 0.4));
    const { lines, at: { x, y }, station: { wall } } = note;
    const w = NOTE_WIDTH;
    const height = noteHeight(lines);
    ctx.save();
    fade(ctx, show);
    ctx.translate(x + w / 2, y + height / 2);
    ctx.rotate(wall === 'left' ? -0.025 : 0.025);
    box(ctx, -w / 2 + 0.5, -height / 2 + 0.8, w, height, 0.3, 'rgba(5, 8, 18, 0.5)');
    box(ctx, -w / 2, -height / 2, w, height, 0.3, '#f4e9cd');
    box(ctx, -3, -height / 2 - 1, 6, 2, 0.1, 'rgba(214, 196, 150, 0.85)');
    lines.forEach((line, i) => label(ctx, line, 0, -height / 2 + 3.9 + i * 3.5, 2.7, '#2a2118', { weight: 800 }));
    ctx.restore();
    if (note.age >= NOTE_SECONDS) this.note = null;
  }

  private drawPlayer(dt: number, selected: Incident | null): void {
    const { world } = this;
    const at = world.drawPosition;
    const station = selected && stationOf(world.setting, selected.station);
    const working = station !== null && !world.moving;

    // Look at the station while standing at it, otherwise where the feet are going.
    let look = world.facing;
    if (station && !world.moving) {
      const dx = station.box.x + station.box.w / 2 - at.x;
      const dy = station.box.y + station.box.h / 2 - at.y;
      look = station.wall === 'top' ? { x: 0, y: -1 } : { x: Math.sign(dx), y: Math.sign(dy) * 0.1 };
    } else if (world.restProgress > 0) {
      look = { x: 0, y: 1 };
    }
    const turn = 1 - Math.exp(-dt * 16);
    this.facing = { x: mix(this.facing.x, look.x, turn), y: mix(this.facing.y, look.y, turn) };
    this.gait = mix(this.gait, world.moving ? 1 : 0, 1 - Math.exp(-dt * 14));
    this.hop = Math.min(1, this.hop + dt / 0.42);
    this.dismay = Math.max(0, this.dismay - dt / 1.1);
    this.mug = Math.max(0, this.mug - dt);

    const waved = this.calm ? null : this.effects.since('ignore');
    const shake = this.calm ? 0 : Math.sin(this.time * 55) * this.dismay * this.dismay * 0.6;
    this.art.drawCharacter(this.ctx, {
      at: { x: at.x + shake, y: at.y },
      facing: this.facing,
      stride: world.walked * 0.62,
      gait: this.gait,
      ...this.dress,
      energy: world.energy,
      time: this.time,
      hop: this.calm ? 0 : Math.sin(this.hop * Math.PI) * 4.5,
      mug: this.mug > 0,
      working,
      dismay: this.dismay,
      wave: waved === null ? 0 : waved / FEEL_SECONDS.ignore,
      waveArm: this.waveArm,
      calm: this.calm,
    });
  }

  /** Progress ring, or a nudge towards the resting place when energy runs low. */
  private drawRestHint(): void {
    const { ctx, world } = this;
    const brewing = world.restProgress;
    if (!world.canRest || (brewing === 0 && world.energy > TIRED)) return;
    const { box: rest } = world.setting.room.rest;
    const x = rest.x + rest.w + 4;
    const y = rest.y + 1 + (this.calm || brewing > 0 ? 0 : Math.sin(this.time * 5) * 0.8);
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
}
