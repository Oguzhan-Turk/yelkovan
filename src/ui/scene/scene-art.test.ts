import { afterEach, describe, expect, it, vi } from 'vitest';
import { NEW_PROFILE } from '../../meta/profile';
import { NOTHING_CHOSEN } from '../../meta/wardrobe';
import { keepsakesOf } from '../../meta/flow';
import { alarmBeat } from './art';
import { SCENE_ART } from './index';
import { lampOf } from './lighthouse';
import { box, fade, label, type Ctx } from './paint';
import type { Dress } from './wardrobe';

/** Takes every call and remembers it. */
function recorder(missing: readonly string[] = []) {
  const calls: (readonly [name: string, args: readonly unknown[], alpha: number])[] = [];
  const state: Record<string, unknown> = { globalAlpha: 1 };
  const ctx = new Proxy(state, {
    get: (target, name: string) => {
      if (missing.includes(name)) return undefined;
      if (name in target) return target[name];
      if (name === 'measureText') return (text: string) => ({ width: text.length * 2 });
      return (...args: unknown[]) => {
        calls.push([name, args, target.globalAlpha as number]);
        return { addColorStop: () => {} };
      };
    },
  }) as unknown as Ctx;
  return { ctx, calls, texts: () => calls.filter(([name]) => name === 'fillText').map(([, [text]]) => text) };
}

afterEach(() => vi.unstubAllGlobals());

/** Turning points per second of something that goes up and down. */
function reversals(level: (time: number) => number, seconds = 60): number {
  let turns = 0;
  let last = level(0);
  let direction = 0;
  let most = 0;
  let inSecond: number[] = [];
  for (let t = 0.005; t < seconds; t += 0.005) {
    const v = level(t);
    const d = Math.sign(Math.round((v - last) * 1e6));
    if (d !== 0 && direction !== 0 && d !== direction) {
      turns += 1;
      inSecond = [...inSecond.filter((at) => at > t - 1), t];
      most = Math.max(most, inSecond.length);
    }
    if (d !== 0) direction = d;
    last = v;
  }
  expect(turns).toBeGreaterThan(0);
  return most;
}

describe('light that changes', () => {
  const alarm = { level: 1, alarms: new Set(['fener']) };

  it('never turns more than three times in any second', () => {
    expect(reversals((time) => lampOf({ ...alarm, time, calm: false }))).toBeLessThanOrEqual(3);
    expect(reversals((time) => alarmBeat({ time, calm: false }))).toBeLessThanOrEqual(3);
  });

  it('does not go out while it ails, and stands still, only dimmer, without motion', () => {
    const levels = Array.from({ length: 4000 }, (_, i) => lampOf({ ...alarm, time: i / 50, calm: false }));
    expect(Math.min(...levels)).toBeGreaterThanOrEqual(0.5);
    expect(Math.max(...levels)).toBeLessThanOrEqual(0.85);
    const still = [0, 1.3, 7.7].map((time) => lampOf({ ...alarm, time, calm: true }));
    expect(new Set(still).size).toBe(1);
    expect(still[0]).toBeLessThan(lampOf({ ...alarm, alarms: new Set(), time: 0, calm: true }) - 0.2);
  });
});

describe('drawing on browsers with less', () => {
  it('rounds corners with arcs where there is no roundRect', () => {
    const { ctx, calls } = recorder(['roundRect']);
    box(ctx, 0, 0, 10, 4, 5, '#fff');
    expect(calls.filter(([name]) => name === 'arcTo').map(([, args]) => args.at(-1))).toEqual([2, 2, 2, 2]);
    const modern = recorder();
    box(modern.ctx, 0, 0, 10, 4, 5, '#fff');
    expect(modern.calls.map(([name]) => name)).toContain('roundRect');
  });

  it('never draws text with nothing to see: WebKit would not show it later either', () => {
    const { ctx, calls } = recorder();
    for (const alpha of [0, -1, 0.5, 7]) {
      fade(ctx, alpha);
      label(ctx, 'x', 0, 0, 2, '#fff');
    }
    expect(calls.filter(([name]) => name === 'fillText').map(([, , alpha]) => alpha)).toEqual([0.02, 0.02, 0.5, 1]);
  });

  it('goes through those two helpers everywhere', () => {
    const sources = import.meta.glob<string>(['./*.ts', '../share-card.ts', '../panorama.ts', '../town.ts', '../home-art.ts', '../home-secrets.ts', '../intro.ts', '../team-art/*.ts', '../team/*.ts', '!../**/*.test.ts', '!./*.test.ts', '!./testing.ts', '!./paint.ts'], { query: '?raw', import: 'default', eager: true });
    const files = Object.keys(sources);
    for (const part of ['./character.ts', './cat-poses.ts', '../panorama.ts', '../town.ts', '../home-art.ts', '../town.ts', '../home-art.ts', '../home-secrets.ts', '../intro.ts', '../team-art/rooftop.ts', '../team-art/people.ts', '../team/room-scene.ts']) expect(files).toContain(part);
    for (const [file, code] of Object.entries(sources)) {
      expect(code.match(/\.roundRect\(/g), file).toBeNull();
      expect(code.match(/globalAlpha \*?= (?!1;)/g), file).toBeNull();
    }
  });
});

it('the picture behind the menu has no words in it: those are on the page, where everybody can read them', () => {
  const [code] = Object.values(import.meta.glob<string>('../panorama.ts', { query: '?raw', import: 'default', eager: true }));
  expect(code).not.toMatch(/fillText|strokeText|\blabel\(/);
});

it('the picture of a break stands still, has no words in it, and shows what the player wears', () => {
  for (const art of Object.values(SCENE_ART)) {
    const draw = (dress: Dress) => {
      const { ctx, calls, texts } = recorder();
      art.drawBreak(ctx, dress);
      expect(texts()).toEqual([]);
      return JSON.stringify(calls);
    };
    const plain = draw({ hoodie: '#6fb7ff' });
    expect(draw({ hoodie: '#6fb7ff' })).toBe(plain);
    for (const wear of [{ head: 'beanie' }, { hand: 'flask' }, { pal: 'gull' }] as const) expect(draw({ hoodie: '#6fb7ff', wear: { ...NOTHING_CHOSEN, ...wear } })).not.toBe(plain);
  }
});

it('the postcard hangs in the office only once the story is over', () => {
  const words = (ended: boolean) => {
    const { ctx, texts } = recorder();
    SCENE_ART.office.drawStatic(ctx, [], keepsakesOf({ story: { ...NEW_PROFILE.story, ended } }));
    return texts();
  };
  expect(words(true)).toEqual(expect.arrayContaining(['Işık', 'sönmesin.', 'Gerisi', 'hallolur.']));
  expect(words(false)).not.toContain('sönmesin.');
  // And the page asks this very function
  const [main] = Object.values(import.meta.glob<string>('../../main.ts', { query: '?raw', import: 'default', eager: true }));
  expect(main).toContain('keepsakes: keepsakesOf(profile)');
});
