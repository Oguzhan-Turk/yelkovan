import { describe, expect, it } from 'vitest';
import { HAIR_COLORS, SKINS } from '../looks';
import { PLAIN } from '../scene/features';
import { apart, clearOn, hairOn } from './contrast';

const PAIRS = Object.values(SKINS).flatMap((skin) => Object.values(HAIR_COLORS).map((hair) => [skin, hair] as const));

describe('hair on skin', () => {
  it('is told from every skin in every colour: by its tone, and dark from dark by an edge as well', () => {
    for (const [skin, hair] of PAIRS) {
      const { color, edge } = hairOn(skin, hair);
      expect(apart(skin, color), `${hair} on ${skin}`).toBeGreaterThanOrEqual(edge ? clearOn(skin) * 0.7 : clearOn(skin));
      if (!edge || apart(skin, '#000000') > 0.55) continue;
      const [r, g, b] = edge.match(/[\d.]+/g)!.map((v) => Math.round(Number(v)));
      const line = `#${[r, g, b].map((v) => v!.toString(16).padStart(2, '0')).join('')}`;
      expect(apart(line, color), `the edge of ${hair} on ${skin}`).toBeGreaterThan(0.2);
    }
  });
  it('stays the colour somebody has chosen, and two choices stay two', () => {
    for (const [skin, hair] of PAIRS) expect(apart(hair, hairOn(skin, hair).color), `${hair} on ${skin}`).toBeLessThan(0.15);
    for (const skin of Object.values(SKINS)) {
      const colors = Object.values(HAIR_COLORS).map((hair) => hairOn(skin, hair).color);
      colors.forEach((one, i) => colors.slice(i + 1).forEach((other) => expect(apart(one, other), `${one} and ${other} on ${skin}`).toBeGreaterThan(0.04)));
    }
  });
  it('leaves the face of the game alone', () => {
    expect(hairOn(PLAIN.skin, PLAIN.hairColor)).toEqual({ color: PLAIN.hairColor, edge: null });
  });
});
