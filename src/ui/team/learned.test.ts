import { expect, it } from 'vitest';
import { Learned } from './learned';

const storeOf = (kept = new Map<string, string>()) => ({ kept, getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) });

it('a key explains itself until it has been right twice, also on another evening', () => {
  const store = storeOf();
  const first = new Learned(() => store);
  first.right('scale');
  expect(first.knows('scale')).toBe(false);
  const later = new Learned(() => store);
  later.right('scale');
  expect([later.knows('scale'), later.knows('restart')]).toEqual([true, false]);
  expect(new Learned(() => store).knows('scale')).toBe(true);
});

it('does without a place to keep it, and with nonsense in it', () => {
  const none = new Learned(() => { throw new Error('blocked'); });
  none.right('ignore');
  none.right('ignore');
  expect(none.knows('ignore')).toBe(true);
  for (const junk of ['[', 'null', '3', '{"scale":"9","restart":-4}']) expect(new Learned(() => storeOf(new Map([['nobetci.tuslar', junk]]))).knows('scale')).toBe(false);
});
