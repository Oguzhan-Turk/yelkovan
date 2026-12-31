import { afterEach, expect, it, vi } from 'vitest';
import { growing } from '../../scripts/grow-css';
import { LARGE, TEAM_PAGE, largeness } from './large';
import styles from './styles.css?raw';
import night from './team/night.css?raw';

afterEach(() => vi.unstubAllGlobals());

const at = (innerWidth: number, innerHeight: number): number => {
  vi.stubGlobal('window', { innerWidth, innerHeight });
  return largeness();
};

it('grows with the window from 1280 by 800 on, by the side that has less room, and not forever', () => {
  for (const [w, h] of [[320, 568], [812, 375], [1280, 800], [1920, 800], [1280, 1600], [700, 2000]] as const) expect(at(w, h)).toBe(1);
  expect(at(1994, 1244)).toBe(LARGE.most);
  expect(at(1600, 1000)).toBeCloseTo(1.25);
  expect(at(1728, 1080)).toBeCloseTo(1.35);
  expect(at(9000, 9000)).toBe(LARGE.most);
});

it('grows less with a team, where a large window shows more of the building instead', () => {
  vi.stubGlobal('document', { documentElement: { dataset: { mode: TEAM_PAGE } } });
  expect(at(1280, 800)).toBe(1);
  expect(at(1408, 880)).toBeCloseTo(1.1);
  for (const [w, h] of [[1994, 1244], [2560, 1440]] as const) expect(at(w, h)).toBe(LARGE.team);
  const { width, height, team } = LARGE;
  expect(night).toContain(`:root[data-mode='${TEAM_PAGE}'] {\n    --px: clamp(1px, min(${100 / height}vh, ${100 / width}vw), ${team}px);`);
});

it('is the same in the stylesheet', () => {
  const { width, height, most } = LARGE;
  expect(styles).toContain(`--px: clamp(1px, min(${100 / height}vh, ${100 / width}vw), ${most}px);`);
  expect(styles).toContain(`@media (min-width: ${width + 1}px) and (min-height: ${height + 1}px)`);
});

it('turns every length of a stylesheet into a number of those, and nothing else', () => {
  const same = ':root { --px: clamp(1px, 2vh, 3px); } @media (min-width: 700px) { .a { width: 50%; margin: 0px; background: url("x 5px"); content: "3px"; grid-area: a3px; } } /* 4px */';
  expect(growing(same)).toBe(same);
  expect(growing('.a { font: 700 14px/1.2 x; margin: -1.5px .5px }')).toBe('.a { font: 700 calc(14 * var(--px, 1px))/1.2 x; margin: calc(-1.5 * var(--px, 1px)) calc(.5 * var(--px, 1px)) }');
  expect(growing('@container (min-width: 620px) { .a { top: 1px } }')).toBe('@container (min-width: 38.75em) { .a { top: calc(1 * var(--px, 1px)) } }');
  // Whoever has larger letters in the browser keeps them
  expect(growing('.a { font-size: 1.05rem }')).toBe('.a { font-size: calc(1.05rem + 16.8 * (var(--px, 1px) - 1px)) }');
});
