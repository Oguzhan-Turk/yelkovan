import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Expected } from '../kit/warm';
import { Foresight, type Expected as Person } from './foresight';

const { warm, stops } = vi.hoisted(() => {
  const stops: number[] = [];
  let n = 0;
  return { stops, warm: vi.fn((_: readonly unknown[]) => { const mine = n++; return () => { stops.push(mine); }; }) };
});
vi.mock('../kit/warm', () => ({ warm }));

const person = (id: number, more: Partial<Person> = {}): Person => ({ id, name: `Ece ${id}`, look: 'blue', watch: false, ...more } as Person);
const crew = [person(1), person(2, { look: 'pink' }), person(3, { watch: true }), person(4, { bot: true })];
const asked = (): readonly Expected[] => warm.mock.lastCall![0] as readonly Expected[];

describe('the pictures of a building, made ahead', () => {
  beforeEach(() => { warm.mockClear(); stops.length = 0; });

  it('are those of everybody but the owls, ourselves first, wherever they are', () => {
    new Foresight().expect('0', crew, 2, 3, false);
    expect(asked()).toHaveLength(3);
    expect(asked()[0]!.figure.hoodie).not.toBe(asked()[1]!.figure.hoodie);
    expect(asked().every(({ scale }) => scale === 3)).toBe(true);
  });

  it('are begun once, and anew for another floor or somebody new', () => {
    const it = new Foresight();
    for (let i = 0; i < 50; i++) it.expect('0', crew, 1, 3, false);
    expect(warm).toHaveBeenCalledTimes(1);
    it.expect('1', crew, 1, 3, false);
    it.expect('1', [...crew, person(9)], 1, 3, false);
    expect(warm).toHaveBeenCalledTimes(3);
    expect(stops).toHaveLength(2);
  });

  it('are not made for the sizes a window goes through, only for the one it stays at', () => {
    const it = new Foresight();
    it.expect('0', crew, 1, 3, false);
    for (let i = 1; i < 200; i++) it.expect('0', crew, 1, 3 + i / 100, false);
    expect(warm).toHaveBeenCalledTimes(1);
    for (let i = 0; i < 40; i++) it.expect('0', crew, 1, 5, false);
    expect(warm).toHaveBeenCalledTimes(2);
    expect(asked()[0]!.scale).toBe(5);
  });

  it('are given up when we leave, and begun again when we are back', () => {
    const it = new Foresight();
    it.expect('0', crew, 1, 3, false);
    it.end();
    expect(stops).toHaveLength(1);
    it.expect('0', crew, 1, 3, false);
    expect(warm).toHaveBeenCalledTimes(2);
  });
});
