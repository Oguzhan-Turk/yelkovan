import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ACTIONS, type Action, type Incident, type Outcome, type World } from '../../engine';
import { LIGHTHOUSE } from '../../settings/lighthouse';
import { OFFICE } from '../../settings/office';
import type { SceneArt, Stage } from './art';
import { FEEL_SECONDS, backAt, litAt, type FeelArt } from './feel';
import { SCENE_ART } from './index';
import { Scene } from './scene';
import { fakeCanvas, type Call } from './testing';

beforeEach(() => {
  vi.stubGlobal('window', { devicePixelRatio: 1 });
  vi.stubGlobal('document', { createElement: () => fakeCanvas([]) });
});
afterEach(() => vi.unstubAllGlobals());

const PLACES = [OFFICE, LIGHTHOUSE];

function sceneOf(setting: (typeof PLACES)[number], calm = false, dark = false) {
  const calls: Call[] = [];
  const stages: Stage[] = [];
  const waves: number[] = [];
  const own = SCENE_ART[setting.id as keyof typeof SCENE_ART] as SceneArt;
  /** Every request to the place's part of the motions, by station. */
  const asked: string[] = [];
  const feel: FeelArt = {
    lights: (s) => { asked.push(`restart ${s.id}`); return own.feel.lights(s); },
    part: (s) => { asked.push(`scale ${s.id}`); return own.feel.part(s); },
    shoo: (ctx, s, t) => { asked.push(`ignore ${s.id}`); own.feel.shoo(ctx, s, t); },
  };
  const art: SceneArt = {
    ...own, feel,
    drawBackdrop: (ctx, stage) => { stages.push(stage); own.drawBackdrop(ctx, stage); },
    drawCharacter: (ctx, pose) => { waves.push(pose.wave ?? 0); own.drawCharacter(ctx, pose); },
  };
  const { start } = setting.room;
  const world = {
    setting, plan: { conditions: [], config: {} }, config: { dark, guide: false },
    game: { incidents: [], elapsed: 20, nightSeconds: 180, config: { secondsPerHour: 30 }, meterRatio: 1 },
    canRest: true, restProgress: 0, position: start, drawPosition: start, selected: null, target: null, facing: { x: 0, y: 1 }, moving: false, walked: 0, energy: 1,
  } as unknown as World;
  const scene = new Scene(fakeCanvas(calls), world, art, { hoodie: '#6fb7ff' }, calm, { keepsakes: { postcard: false }, boat: 'absent' });
  scene.resize(400);
  const resolve = (station: string, answer: Action, outcome: Outcome = 'correct', call: { free: boolean } | null = null): void =>
    scene.react({ type: 'resolve', incident: { id: 1, station, answer, call } as unknown as Incident, outcome, points: 100, cost: 0, healed: 0, forgiven: false, fooled: false, blind: false });
  /** What is written during the next `seconds`. */
  const written = (seconds: number): Set<string> => {
    calls.length = 0;
    for (let i = 0; i < Math.round(seconds * 20); i++) scene.draw(0.05);
    return new Set(calls.filter(([name]) => name === 'fillText').map(([, [text]]) => String(text)));
  };
  return { scene, world, calls, stages, waves, asked, resolve, written };
}

const ellipses = (calls: readonly Call[]): number => calls.filter(([name]) => name === 'ellipse').length;

describe.each(PLACES)('what an action does in $id', (setting) => {
  it('shows on the station it was done at, and on no other', () => {
    for (const { id } of setting.room.stations) {
      for (const action of ['restart', 'scale', 'ignore'] as const) {
        const { scene, asked, resolve } = sceneOf(setting);
        resolve(id, action);
        for (let i = 0; i < 80; i++) scene.draw(1 / 60);
        expect(new Set(asked), `${action} ${id}`).toEqual(new Set([`${action} ${id}`]));
        // And it is over, for good
        asked.length = 0;
        scene.draw(1 / 60);
        expect(asked).toEqual([]);
      }
    }
  });

  it('has lights and a second one of everything for every station', () => {
    const { feel } = SCENE_ART[setting.id as keyof typeof SCENE_ART] as SceneArt;
    for (const station of setting.room.stations) {
      expect(feel.lights(station).length, station.id).toBeGreaterThanOrEqual(3);
      expect(feel.part(station), station.id).not.toBeNull();
    }
  });

  it('turns the clock back for a rollback only, and lets the watchkeeper wave for an ignore only', () => {
    for (const action of ACTIONS) {
      const { scene, stages, waves, resolve } = sceneOf(setting);
      resolve(setting.room.stations[0]!.id, action);
      let back = 0;
      for (let i = 0; i < 80; i++) {
        scene.draw(1 / 60);
        back = Math.max(back, stages.at(-1)!.moment!.back);
      }
      expect(back > 0.9, action).toBe(action === 'rollback');
      expect(waves.some((w) => w > 0), action).toBe(action === 'ignore');
      expect(stages.at(-1)!.moment!.back).toBe(0);
      expect(waves.at(-1)).toBe(0);
    }
  });

  it('draws the trail around the station of a rollback', () => {
    const [plain, turned] = [sceneOf(setting), sceneOf(setting)];
    for (const { scene } of [plain, turned]) scene.draw(0);
    turned.resolve(setting.room.stations[2]!.id, 'rollback');
    turned.calls.length = plain.calls.length = 0;
    for (const { scene } of [plain, turned]) { scene.draw(0.3); scene.draw(0); }
    expect(ellipses(turned.calls)).toBeGreaterThan(ellipses(plain.calls) + 20);
  });

  it('does none of it for an answer that was not right', () => {
    for (const outcome of ['wrong', 'needless', 'timeout'] as const) {
      for (const action of ACTIONS) {
        const { scene, asked, stages, waves, resolve } = sceneOf(setting);
        resolve(setting.room.stations[1]!.id, action, outcome);
        for (let i = 0; i < 40; i++) {
          scene.draw(1 / 60);
          expect(stages.at(-1)!.moment!.back).toBe(0);
          expect(stages.at(-1)!.moment!.lit(setting.room.stations[1]!.id)).toBe(1);
        }
        expect(asked).toEqual([]);
        expect(Math.max(...waves)).toBe(0);
      }
    }
  });

  it('only colours the station without motion', () => {
    for (const action of ACTIONS) {
      const { scene, asked, stages, waves, calls, resolve } = sceneOf(setting, true);
      scene.draw(0);
      resolve(setting.room.stations[3]!.id, action);
      const still: string[] = [];
      for (let i = 0; i < 6; i++) {
        calls.length = 0;
        scene.draw(0.1);
        // The same things in the same places; only how strong they are changes
        still.push(JSON.stringify(calls.map(([name, args]) => [name, args.filter((a) => typeof a === 'number')])));
      }
      expect(new Set(still.slice(1)).size, action).toBe(1);
      expect(asked).toEqual([]);
      expect(stages.every((s) => s.moment === undefined)).toBe(true);
      expect(Math.max(...waves)).toBe(0);
    }
  });

  it('never draws a word nobody can see, not even while a second station fades away', () => {
    for (const dark of [false, true]) {
      const { scene, calls, resolve } = sceneOf(setting, false, dark);
      setting.room.stations.forEach(({ id }, i) => resolve(id, ACTIONS[i % 4]!));
      for (let i = 0; i < 80; i++) scene.draw(1 / 60);
      const texts = calls.filter(([name]) => name === 'fillText' || name === 'strokeText');
      expect(texts.length).toBeGreaterThan(0);
      for (const [, , alpha] of texts) expect(alpha).toBeGreaterThanOrEqual(0.02);
    }
  });
});

describe('light and clock', () => {
  it('a restarted station goes dark once, comes back once, and is all there at the end', () => {
    expect(litAt(0)).toBe(0);
    expect(litAt(0.2)).toBe(0);
    expect(litAt(FEEL_SECONDS.restart)).toBe(1);
    for (let t = 0; t < 1; t += 0.01) expect(litAt(t + 0.01)).toBeGreaterThanOrEqual(litAt(t));
  });

  it('the clock jumps back and comes home', () => {
    expect(backAt(0)).toBe(0);
    expect(backAt(0.22)).toBe(1);
    expect(backAt(FEEL_SECONDS.rollback)).toBe(0);
  });
});

describe('words over the scene', () => {
  const spawn = { type: 'spawn', incident: { id: 1, station: 'fener' } } as unknown as Parameters<Scene['react']>[0];
  const banner = (heading: string, more = {}) => ({ heading, line: 'x', tone: 'info' as const, ...more });

  it('leave with the first alarm if they are only for before it', () => {
    const { scene, written } = sceneOf(OFFICE);
    scene.announce(banner('KOŞ', { seconds: 2.2, untilAlarm: true }));
    expect(written(1.5)).toContain('KOŞ');
    scene.react(spawn);
    written(0.3);
    expect(written(1)).not.toContain('KOŞ');
    // At the latest after its own time
    scene.announce(banner('KOŞ', { seconds: 2.2, untilAlarm: true }));
    written(2.2);
    expect(written(1)).not.toContain('KOŞ');
  });

  it('do not come up after it either, while the others keep their time', () => {
    const { scene, written } = sceneOf(OFFICE);
    scene.announce(banner('SİS', { seconds: 2.4 }));
    scene.announce(banner('KOŞ', { untilAlarm: true }));
    scene.announce(banner('FIRTINA', { seconds: 2.4 }));
    written(1.5);
    scene.react(spawn);
    expect(written(0.8)).toContain('SİS');
    const rest = written(4);
    expect(rest).toContain('FIRTINA');
    expect(rest).not.toContain('KOŞ');
  });

  it('tell that a caller was to be listened to', () => {
    const { resolve, written } = sceneOf(LIGHTHOUSE);
    resolve('telsiz', 'ignore', 'wrong', { free: false });
    const words = written(0.5);
    expect(words).toContain('→ Dinle');
    expect(words).not.toContain('→ Martıdır');
  });

  it('never pin a note over one that is still up: it waits, and a call goes first', () => {
    const { scene, world, written } = sceneOf(LIGHTHOUSE);
    const notes = ['BİR', 'İKİ', 'ÜÇ', 'ARAMA'];
    const up = (seconds: number): string[] => {
      const seen = written(seconds);
      return notes.filter((n) => seen.has(n));
    };
    (world.game.incidents as unknown as { station: string; remaining: number; duration: number; call: null }[]).push({ station: 'telsiz', remaining: 9, duration: 10, call: null });
    scene.pinNote('fener', 'BİR');
    expect(up(1)).toEqual(['BİR']);
    scene.pinNote('duduk', 'İKİ');
    scene.pinNote('pompa', 'ÜÇ');
    scene.pinNote('telsiz', 'ARAMA', true);
    expect(up(5)).toEqual(['BİR']);
    written(0.6);
    expect(up(5)).toEqual(['ARAMA']);
    written(1.6);
    expect(up(5)).toEqual(['İKİ']);
    // About a call that is over by the time there is room for it
    scene.pinNote('jenerator', 'ARAMA', true);
    written(1.6);
    expect(up(5)).toEqual(['ÜÇ']);
    written(1.6);
    expect(up(2)).toEqual([]);
  });
});
