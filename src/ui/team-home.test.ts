import { expect, it } from 'vitest';
import { NEW_PROFILE } from '../meta/profile';
import { glanceOf } from '../team/glance';
import { teamPlate } from './team-home';
import { playedFloors, waitingIn } from './town';

const known = { ...NEW_PROFILE, buildings: [{ id: 'a'.repeat(64), name: 'Pusula Plaza', week: null }] };
const line = (...args: Parameters<typeof glanceOf>): string => teamPlate(known, 100, glanceOf(...args)).line;

it('says who is there and what they play', () => {
  expect(line(['Ada'], 0, [], false)).toBe('Ada bekleme odasında.');
  expect(line(['Ada', 'Can'], 0, [], false)).toBe('Ada ve Can bekleme odasında.');
  expect(line(['Ada', 'Can', 'Ece', 'Naz', 'Mert'], 0, [], false)).toBe('Ada, Can, Ece ve 2 kişi daha bekleme odasında.');
  expect(line(['Ada', 'Can'], 2, [], false)).toBe('Ekip Gecesi oynanıyor: Ada ve Can.');
  expect(line([], 0, ['', ''], true)).toBe('Gizli Özne oynanıyor: 2 kişi.');
  expect(line(['$&'], 0, ['Ece', ''], false)).toBe('$& bekleme odasında. Ece ve 1 kişi daha stüdyoda.');
});

it('says what it always has when nobody is there, or nobody has a building', () => {
  expect(teamPlate(known, 100, null)).toEqual({ heading: 'Ekip Gecesi', line: 'Pusula Plaza · bu hafta oynanmadı' });
  expect(teamPlate(NEW_PROFILE, 100, glanceOf(['Ada'], 0, [], false)).heading).toBe('Ekip Gecesi');
});

it('has as many in the windows of the waiting room as there are, and then a crowd', () => {
  const names = (n: number): string[] => Array.from({ length: n }, (_, i) => `K${i}`);
  for (let n = 1; n <= 6; n++) expect(waitingIn(glanceOf(names(n), 0, [], false))).toMatchObject({ front: { length: n }, behind: { length: 0 } });
  expect(waitingIn(glanceOf(names(7), 0, [], false)).behind.length).toBeGreaterThan(0);
  // While a night is played they are on its floors
  expect(waitingIn(glanceOf(names(7), 2, [], false)).front).toHaveLength(0);
  const floors = playedFloors(glanceOf(names(7), 2, ['Ada'], false));
  expect(floors.map((f) => f.people)).toEqual([1, 4, 3]);
  expect(new Set(floors.map((f) => f.floor)).size).toBe(3);
  expect(waitingIn(null).front).toHaveLength(0);
});
