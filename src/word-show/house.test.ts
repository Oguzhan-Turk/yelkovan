import { expect, it, vi } from 'vitest';
import { parseProfile } from '../meta/profile';
import { findHouse, remember } from './house';

const A = 'a'.repeat(64);
const B = 'b'.repeat(64);
const C = 'c'.repeat(64);
const doors = (over: Partial<Parameters<typeof findHouse>[0]> = {}) => ({ known: [A, B], stands: async (id: string) => id === B, build: vi.fn(async () => C), wait: vi.fn(async () => {}), ...over });

it('goes to the first building that still stands', async () => {
  const d = doors();
  expect(await findHouse(d)).toBe(B);
  expect(d.build).not.toHaveBeenCalled();
});
it('builds one when none does, and when nobody knows any', async () => {
  expect(await findHouse(doors({ stands: async () => false }))).toBe(C);
  expect(await findHouse(doors({ known: [] }))).toBe(C);
  expect(await findHouse(doors({ known: ['nonsense'], stands: async () => true }))).toBe(C);
});
it('asks again while the server is away, for the old ones first', async () => {
  let up = false;
  const d = doors({ stands: async () => up, build: vi.fn(async () => null), wait: vi.fn(async () => { up = true; }) });
  expect(await findHouse(d)).toBe(A);
  expect(d.wait).toHaveBeenCalledTimes(1);
});
it('remembers a building that has let us in, and keeps the name it already has', () => {
  const fresh = parseProfile(null);
  const known = remember(fresh, A, 100);
  expect(known.buildings.map((b) => [b.id, b.name])).toEqual([[A, 'Ekibin binası']]);
  const named = { ...known, buildings: [{ ...known.buildings[0]!, name: 'Sis Han' }] };
  expect(remember(remember(named, B, 101), A, 102).buildings.map((b) => b.name)).toEqual(['Ekibin binası', 'Sis Han']);
});
