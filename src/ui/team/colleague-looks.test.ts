import { describe, expect, it } from 'vitest';
import { TEAM_BOTS } from '../../content/team-bots';
import { WARDROBE } from '../../meta/wardrobe';
import { clothesOf, nameOf } from '../../team/colleague';
import { TEAM } from '../../team/config';
import { LOOK_INFO } from '../looks';
import { colleagueLook } from './colleague-looks';
import { dressOf } from './dress';

const MOST = TEAM.bots.sizes.at(-1)! - 1;
const lookOf = (n: number) => dressOf({ name: nameOf(n), bot: true, ...clothesOf(nameOf(n)) });
/** Without the hoodie: what there is to tell two people in the same colour apart. */
const bodyOf = ({ features, extra, wear }: ReturnType<typeof lookOf>) => JSON.stringify([features, extra?.kind === 'none' ? null : extra, wear?.head]);

describe('the looks of co-workers', () => {
  it('are twelve for the twelve names, and one for each of the largest crew', () => {
    const count = (n: number): number => new Set(Array.from({ length: n }, (_, i) => bodyOf(lookOf(i)))).size;
    expect(count(TEAM_BOTS.names.length)).toBe(12);
    expect(count(MOST)).toBe(MOST);
    expect(count(24)).toBe(24);
  });

  it('differ in hair, colour of hair or skin between any two, not only in small things', () => {
    const heads = Array.from({ length: 24 }, (_, i) => JSON.stringify(lookOf(i).features));
    expect(new Set(heads).size).toBe(24);
  });

  it('are the same for the same name on every screen, whatever else is known about them', () => {
    for (let n = 0; n < 24; n++) {
      const { look, wear } = clothesOf(nameOf(n));
      const first = lookOf(n);
      const again = dressOf(JSON.parse(JSON.stringify({ look, name: nameOf(n), bot: true, ...(wear && { wear }), id: n * 7, home: 2 })));
      expect(again).toEqual(first);
    }
    expect(colleagueLook('Somebody else', '#6fb7ff')).toEqual(colleagueLook('Somebody else', '#6fb7ff'));
  });

  it('take nothing from the wardrobe that has to be earned', () => {
    for (let n = 0; n < 24; n++) {
      const { wear } = lookOf(n);
      expect(WARDROBE.head.parts.find((p) => p.id === wear!.head)!.badge).toBeNull();
      expect([wear!.face, wear!.hand, wear!.pal, wear!.back]).toEqual([null, null, null, null]);
    }
  });

  it('leave real people alone, also one who calls themselves the same', () => {
    expect(dressOf({ name: 'Gececi', look: 'blue' })).toEqual({ hoodie: LOOK_INFO.blue.color });
  });
});
