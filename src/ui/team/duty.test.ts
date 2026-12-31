import { describe, expect, it } from 'vitest';
import { fallsTo } from './duty';

const at = (x: number, y = 50) => ({ x, y });

describe('whose alarm it is, for the ears', () => {
  it('is that of the one with the shortest way', () => {
    expect(fallsTo(at(10), [{ id: 1, at: at(60) }, { id: 2, at: at(30) }], [])).toBe(2);
  });

  it('is not that of somebody who is at another alarm, as long as somebody else is free', () => {
    const people = [{ id: 1, at: at(60) }, { id: 2, at: at(30) }];
    expect(fallsTo(at(10), people, [at(32)])).toBe(1);
    expect(fallsTo(at(10), people, [at(32), at(60)])).toBe(2);
  });

  it('is the same one on every laptop, whoever is looked at first', () => {
    const people = [{ id: 7, at: at(30) }, { id: 3, at: at(30) }];
    expect(fallsTo(at(10), people, [])).toBe(3);
    expect(fallsTo(at(10), [...people].reverse(), [])).toBe(3);
  });

  it('is nobody\'s where nobody is', () => expect(fallsTo(at(10), [], [])).toBeNull());
});
