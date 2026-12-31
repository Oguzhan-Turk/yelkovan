import { expect, it } from 'vitest';
import { Waking } from './waking';

it('lights the places that are there one after the other, half a second apart, and leaves them on', () => {
  const all = new Waking(() => true, 1000);
  expect(all.ahead(1000).map(([light]) => light)).toEqual(['lighthouse', 'daily', 'team', 'bottle']);
  const times = all.ahead(1000).map(([, ms]) => ms);
  times.slice(1).forEach((ms, i) => expect(ms - times[i]!).toBe(500));
  expect(all.lightOf('lighthouse', 1000)).toBe(0);
  expect([all.lightOf('lighthouse', 2100), all.lightOf('daily', 2100)]).toEqual([1, 0]);
  expect(all.ahead(2100).map(([light]) => light)).toEqual(['team', 'bottle']);
  expect(all.ahead(9000)).toEqual([]);
  expect(all.lightOf('bottle', 9000)).toBe(1);
  // What is not there takes no time
  expect(new Waking((light) => light !== 'team', 0).ahead(0).map(([light, ms]) => [light, ms - times[0]!])).toEqual([['lighthouse', 0], ['daily', 500], ['bottle', 1000]]);
});
