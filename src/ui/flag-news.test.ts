import { expect, it, vi } from 'vitest';
import type { FlagSign } from '../team/flag';
import { FlagNews, type Wire } from './flag-news';

const ADA: FlagSign = { name: 'Ada', look: 'pink', since: 3, darts: 2, past: [] };
const NAZ: FlagSign = { ...ADA, name: 'Naz' };

/** Two tabs of one browser: what one posts the other gets, as a copy. */
function tabs() {
  type Ear = Parameters<Wire['addEventListener']>[1];
  const ears: Ear[] = [];
  const wire = (other: number) => ({ postMessage: vi.fn((data: unknown) => ears[other]!({ data: structuredClone(data) } as MessageEvent)), addEventListener: (_: 'message', hear: Ear) => void ears.push(hear) });
  const [a, b] = [wire(1), wire(0)];
  const heard = vi.fn();
  return { a, b, heard, plays: new FlagNews(a, () => {}), town: new FlagNews(b, heard) };
}

it('the town in another tab knows at once who has the flag, and hears of it once', () => {
  const { a, b, heard, plays, town } = tabs();
  town.keep('oda', ADA);
  plays.tell('oda', NAZ);
  plays.tell('oda', NAZ);
  expect(town.of('oda')).toEqual(NAZ);
  expect(heard).toHaveBeenCalledTimes(1);
  expect(a.postMessage).toHaveBeenCalledTimes(1);
  // Nobody says it back
  expect(b.postMessage).not.toHaveBeenCalled();
});
it('is no news when it knew already, or when it is nonsense', () => {
  const { a, heard, plays, town } = tabs();
  town.keep('oda', ADA);
  plays.tell('oda', ADA);
  for (const data of [null, 7, {}, { building: 'oda' }, { building: 'oda', flag: 'x' }, { flag: NAZ }]) a.postMessage(data);
  expect(heard).not.toHaveBeenCalled();
  expect(town.of('oda')).toEqual(ADA);
});
it('works alone as well', () => {
  const news = new FlagNews(null, () => {});
  news.tell('oda', ADA);
  expect(news.of('oda')).toEqual(ADA);
  news.forget('oda');
  expect(news.of('oda')).toBeNull();
});
