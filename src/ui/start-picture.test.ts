/** The town is one picture for the whole page, so what is painted on it is read in a file of its own. */
import { afterEach, expect, it, vi } from 'vitest';
import { NEW_PROFILE, type Profile } from '../meta/profile';
import { fakeCanvas, type Call } from './scene/testing';
import type { StartInfo, TownActions } from './start';
import { fakeCloset } from './testing-closet';
import { fakeFrames, fakePage } from './testing-dom';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const TODAY = 9;
const VETERAN: Profile = { ...NEW_PROFILE, badges: ['domino'], placesLit: true };

/** Everything the canvases were told while the town was drawn for this player. */
async function paintedFor(profile: Profile, held: StartInfo['held'] = {}): Promise<string> {
  vi.resetModules();
  // The sea moves and the tower tells the time: both stand still for the reading
  vi.useFakeTimers({ now: new Date(2026, 11, 31, 3, 10) });
  vi.stubGlobal('performance', { now: () => 1000 });
  const [{ showStart }, { panorama }] = await Promise.all([import('./start'), import('./panorama')]);
  const page = fakePage();
  const calls: Call[] = [];
  const create = document.createElement.bind(document);
  Object.assign(document, { createElement: (tag: string) => Object.assign(create(tag === 'canvas' ? 'div' : tag), tag === 'canvas' ? fakeCanvas(calls) : {}, { offsetLeft: 20, offsetTop: 160, offsetWidth: 400, offsetHeight: 500 }) });
  vi.stubGlobal('matchMedia', (query: string) => Object.assign(new EventTarget(), { matches: false, query }));
  const frames = fakeFrames();
  Object.assign(panorama().canvas, { offsetWidth: 1173, offsetHeight: 781, getBoundingClientRect: () => ({ left: 0, top: 0, width: 1173, height: 781 }) });
  const actions: TownActions = {
    isCurrent: () => true, closet: fakeCloset(profile, []), onPlacesLit: () => {}, onDaily: () => {}, onContinue: () => {}, onNewSeries: () => {}, onSound: () => {}, onChallenge: () => {},
    onStory: () => {}, onLogbook: () => {}, onHandover: () => {}, onTeam: () => {}, onForgetBuilding: () => {}, onHome: () => {},
    secrets: { found: () => [], onFound: () => [], play: () => {} },
  };
  showStart(page.root as unknown as HTMLElement, { profile, today: TODAY, notice: '', held, lastPlace: 'office' }, actions);
  frames.run(0.1);
  // Pictures handed to each other are only named: they are the same ones by their place in the list
  return calls.map(([name, args, alpha]) => `${name} ${args.map((a) => (typeof a === 'object' && a ? '·' : String(a))).join(',')} ${alpha}`).join('\n');
}

it('paints the town the same whatever became of today’s shift', async () => {
  const shift = (score: number | null): Profile => ({ ...VETERAN, daily: { day: TODAY, streak: 1, score } });
  const open = await paintedFor(VETERAN);
  expect(open.length).toBeGreaterThan(20_000);
  expect(await paintedFor(VETERAN) === open, 'the same player twice').toBe(true);
  expect(await paintedFor(shift(4321)) === open, 'played').toBe(true);
  expect(await paintedFor(shift(null)) === open, 'walked out of').toBe(true);
  expect(await paintedFor(VETERAN, { daily: true }) === open, 'left in another tab').toBe(true);
});
