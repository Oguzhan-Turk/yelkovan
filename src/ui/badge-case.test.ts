import { expect, it } from 'vitest';
import { moveInCase } from './badge-case';

it('arrow keys move through the cabinet and stop at its edges', () => {
  const move = (key: string, index: number) => moveInCase(key, index, 4, 10);
  expect([move('ArrowRight', 3), move('ArrowLeft', 3), move('ArrowDown', 3), move('ArrowUp', 7)]).toEqual([4, 2, 7, 3]);
  expect([move('ArrowRight', 9), move('ArrowLeft', 0), move('ArrowDown', 8), move('ArrowUp', 2)]).toEqual([9, 0, 8, 2]);
  expect([move('Home', 5), move('End', 5)]).toEqual([0, 9]);
  expect([move('Tab', 5), move('Enter', 5), move('a', 5)]).toEqual([null, null, null]);
});
