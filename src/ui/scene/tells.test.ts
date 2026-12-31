import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ACTIONS, World, planNight } from '../../engine';
import { SETTING_IDS, settingById } from '../../settings';
import { bubbleAt } from './art';
import { SCENE_ART } from './index';
import { Scene } from './scene';
import { drawTell, tellOf, type Tell } from './tells';
import { fakeCanvas, type Call } from './testing';

let drawn: { tell: Tell; x: number; y: number }[] = [];
vi.mock('./tells', async (original) => ({
  ...(await original<typeof import('./tells')>()),
  drawTell: (_: unknown, tell: Tell, x: number, y: number) => void drawn.push({ tell, x, y }),
}));

beforeEach(() => {
  drawn = [];
  vi.stubGlobal('window', { devicePixelRatio: 1 });
  vi.stubGlobal('document', { createElement: () => fakeCanvas([]) });
});
afterEach(() => vi.unstubAllGlobals());

/** Lives a late night of a series with every alarm answered late, and tells which badges each drawing had. */
function night(place: (typeof SETTING_IDS)[number]) {
  const setting = settingById(place);
  const world = new World(setting, planNight(setting, { seed: 4, night: 6, tier: 6 }));
  const scene = new Scene(fakeCanvas([]), world, SCENE_ART[place], { hoodie: '#6fb7ff' }, true, { keepsakes: { postcard: false }, boat: 'absent' });
  scene.resize(400);
  const seen = [];
  while (world.game.status === 'playing') {
    world.advance(0.5);
    for (const i of world.game.incidents) if (i.duration - i.remaining > 6) world.game.act(i.id, i.answer);
    drawn = [];
    scene.draw(0.5);
    const { incidents } = world.game;
    seen.push({
      shown: drawn.map((d) => d.tell).sort(),
      said: incidents.flatMap((i) => (i.speech ? [tellOf(i.speech.sounds, SCENE_ART[place].culprit)] : [])).sort(),
      bluffs: incidents.filter((i) => i.speech?.bluff).length, chain: incidents.some((i) => i.chain),
    });
  }
  return seen;
}

it.each(SETTING_IDS)('a badge shows what the station says, all night long, true or not (%s)', (place) => {
  const seen = night(place);
  for (const { shown, said } of seen) expect(shown).toEqual(said);
  expect(new Set(seen.flatMap((s) => s.shown))).toEqual(new Set(['snowflake', 'tag', 'queue', 'mumble', place === 'office' ? 'paw' : 'gull']));
  expect(seen.slice(120).some((s) => s.bluffs > 0)).toBe(true);
  // A chain tells its own story
  expect(seen.some((s) => s.chain)).toBe(true);
});

it('every badge stays in the picture, beside the number', () => {
  for (const place of SETTING_IDS) {
    for (const station of settingById(place).room.stations) {
      const at = bubbleAt(station);
      const x = at.x + (at.x < 50 ? 1 : -1) * 9.6 * 1.14;
      expect(x - 5.5, station.id).toBeGreaterThan(0);
      expect(x + 5.5, station.id).toBeLessThan(100);
      expect(at.y - (2 + 4.1) * 1.14, station.id).toBeGreaterThan(0);
    }
  }
});

it('the drawings have no words in them', async () => {
  const { drawTell: draw } = await vi.importActual<{ drawTell: typeof drawTell }>('./tells');
  for (const culprit of ['paw', 'gull'] as const) {
    for (const sounds of [...ACTIONS, null]) {
      const calls: Call[] = [];
      draw(fakeCanvas(calls).getContext('2d')!, tellOf(sounds, culprit), 0, 0, 1);
      expect(calls.length).toBeGreaterThan(3);
      expect(calls.filter(([name]) => /text/i.test(name))).toEqual([]);
    }
  }
});
