import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { FLAG } from '../../team/config';
import type { ClientMessage, ServerMessage } from '../../team/protocol';
import { fakePage, type FakeElement } from '../testing-dom';
import { FINALE } from '../team-art/dart-roof';
import type { TeamModel } from './model';
import { createRoofView } from './roof-view';

type RoofNow = Extract<ServerMessage, { t: 'roof' }>;
beforeEach(() => {
  fakePage();
  vi.stubGlobal('ResizeObserver', class { observe(): void {} disconnect(): void {} });
});
afterEach(() => vi.unstubAllGlobals());

/** 1 is us, 3 has the flag, 4 is new in the building. */
function onRoof(first: Partial<RoofNow> = {}) {
  let time = 0;
  const sent: ClientMessage[] = [];
  const played: string[] = [];
  const people = new Map(['Sen', 'Ada', 'Can', 'Naz'].map((name, i) => [i + 1, { id: i + 1, name, look: 'blue', watch: false, home: null, here: true }]));
  const roof = (more: Partial<RoofNow> = {}): RoofNow => ({ t: 'roof', now: time, stage: 'throw', ends: FLAG.throwMs, me: 1, stand: [[1, 1], [2, 1], [3, 2], [4, 0]], darts: [], ...more });
  const view = createRoofView({
    model: { people } as unknown as TeamModel, first: roof(first), before: null, now: () => time, send: (m) => void sent.push(m),
    sound: { play: (name: string) => void played.push(name) } as never, calm: true, throughLift: false, onLeave: () => {},
  });
  const el = view.el as unknown as FakeElement;
  const one = (name: string): FakeElement => el.byTag('button').find((b) => (b.getAttribute('aria-label') ?? '').includes(name))!;
  const pass = (seconds: number): void => {
    for (let i = 0; i < seconds * 10; i++) {
      time += 100;
      view.frame(0.1, time / 1000);
    }
  };
  return { view, el, one, sent, played, roof, pass };
}

it('one press on somebody is a dart, and another press a change of mind', () => {
  const { one, sent, view, roof } = onRoof();
  one('Ada').click();
  one('Ada').click();
  expect(sent).toEqual([{ t: 'throw', at: 2 }]);
  expect(one('Ada').getAttribute('aria-pressed')).toBe('true');
  view.hear(roof({ stand: [[1, 1], [2, 1], [3, 2], [4, 1]], darts: [[1, 2]] }));
  one('Naz').click();
  expect(sent.at(-1)).toEqual({ t: 'throw', at: 4 });
});
it('no dart goes to whoever has the flag, to a stranger, or to oneself', () => {
  const { one, sent } = onRoof();
  for (const name of ['Can', 'Naz', 'Sen']) one(name).click();
  expect(sent).toEqual([]);
});
it('a dart that the room never took is back in the hand', () => {
  const { one, pass } = onRoof();
  one('Ada').click();
  pass(4);
  expect(one('Ada').getAttribute('aria-pressed')).toBe('false');
});
it('in a tie only the one who decides may throw, and only between the two', () => {
  const { one, sent, view, roof, el } = onRoof({ stand: [[1, 2], [2, 1], [3, 1], [4, 1]] });
  view.hear(roof({ stage: 'tie', stand: [[1, 2], [2, 1], [3, 1], [4, 1]], darts: [[2, 3], [3, 2]], tied: [2, 3], judge: 1 }));
  expect(el.byTag('h1')[0]!.textContent).toContain('sende');
  one('Naz').click();
  expect(sent).toEqual([]);
  one('Ada').click();
  expect(sent).toEqual([{ t: 'throw', at: 2 }]);
  view.hear(roof({ stage: 'tie', darts: [[2, 3], [3, 2]], tied: [2, 3], judge: 4 }));
  expect(el.byTag('h1')[0]!.textContent).toContain('Naz');
  one('Can').click();
  expect(sent).toHaveLength(1);
});
it('the name comes once the flag is up, and never before', () => {
  const { el, view, roof, pass } = onRoof();
  const card = el.byClass('flag-roof__card')[0]!;
  view.hear(roof({ stage: 'done', ends: FLAG.showMs, darts: [[1, 2]], winner: 2, flag: { name: 'Ada', look: 'pink', since: 1, darts: 1, past: [] } }));
  pass(FINALE.up);
  expect(card.hidden).toBe(true);
  pass(1.5);
  expect(card.hidden).toBe(false);
  expect(card.textContent).toContain('Ada');
});
it('says how it came about when they were level and nobody decided', () => {
  const said = (darts: RoofNow['darts']): boolean => {
    const { el, view, roof, pass } = onRoof({ stand: [[1, 1], [2, 1], [3, 2], [4, 1]] });
    view.hear(roof({ stage: 'done', stand: [[1, 1], [2, 1], [3, 2], [4, 1]], ends: FLAG.showMs, darts, winner: 2, flag: { name: 'Ada', look: 'pink', since: 1, darts: 1, past: [] } }));
    pass(FINALE.bell + 1);
    return !el.byClass('flag-roof__card')[0]!.byTag('small').at(-1)!.hidden;
  };
  expect(said([[1, 2], [2, 1]])).toBe(true);
  expect(said([[1, 2], [2, 1], [4, 2]])).toBe(false);
  // Whoever had it has decided, for the one they had thrown at already
  expect(said([[3, 2], [2, 1]])).toBe(false);
});
