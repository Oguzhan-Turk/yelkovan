import { expect, it } from 'vitest';
import { betweenPlans, closedPlan, openPlan, sillOf, windowsOf } from './house-plan';

it('never shows the wall of an opening floor as one more storey', () => {
  const taken = { top: 0, right: 200, bottom: 0 };
  const [closed, open] = [closedPlan(1173, 781, 3, taken), openPlan(1173, 781, 3, 1, taken)];
  for (let t = 0; t <= 1; t += 0.02) {
    const plan = betweenPlans({ ...closed, open: 1 }, open, t);
    expect(windowsOf(plan, 0)).toBe(1);
    expect(windowsOf(plan, 2)).toBe(1);
    // As soon as there is a room to be seen over it, and until that is all there
    if (plan.room > 3) expect(windowsOf(plan, 1)).toBe(0);
  }
  expect(windowsOf(closed, 1)).toBe(1);
  expect(windowsOf(open, 1)).toBe(0);
  expect([0, 1, 2].map((floor) => sillOf(open, floor))).toEqual([0, 1, 0]);
  expect(sillOf(closed, 1)).toBe(0);
});
