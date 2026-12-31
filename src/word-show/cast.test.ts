import { expect, it } from 'vitest';
import { encodeWear, NOTHING_CHOSEN } from '../meta/wardrobe';
import { dressedAs } from '../ui/scene/extras';
import { dressOf } from '../ui/team/dress';
import { figure } from './cast';

it('somebody wears the same small thing in the studio as in the rest of the building, whatever number they have there', () => {
  for (const name of ['Ada', 'Bora', 'Can', 'Deniz', 'Ece']) for (const wear of [undefined, encodeWear({ ...NOTHING_CHOSEN, hair: 'curls' }), encodeWear({ ...NOTHING_CHOSEN, hand: 'mug' })]) {
    const person = { id: 7, name, look: 'pink' as const, ...(wear !== undefined && { wear }) };
    const { extra } = dressedAs(name, dressOf(person as never));
    const [here, there] = [3, 9].map((id) => figure(person as never, id, 'red'));
    expect([here!.extra, here!.color]).toEqual([extra!.kind, extra!.color]);
    expect(there!.extra).toBe(here!.extra);
  }
});
