import { describe, expect, it } from 'vitest';
import { BADGES } from '../meta/badges';
import { BADGE_ART_IDS, createBadgeArt, describeBadgeArt, type ArtNode } from './badge-art';

const FENER = ['fener-devir', 'fener-sis', 'fener-poyraz', 'fener-yandi', 'fener-temiz', 'fener-devraldi', 'fener-devretti'];

const flatten = (node: ArtNode): ArtNode[] => [node, ...(node.children ?? []).flatMap(flatten)];
const attrsOf = (node: ArtNode, name: string): string[] => flatten(node).flatMap(({ attrs }) => (name in attrs ? [String(attrs[name])] : []));
/** Without the ids, which differ between badges even when the drawing does not. */
const drawing = (node: ArtNode): string => JSON.stringify(node).replace(/badge\.[\w.-]+/g, '');

class FakeElement {
  readonly attrs = new Map<string, string>();
  readonly children: FakeElement[] = [];
  textContent = '';
  constructor(readonly namespace: string, readonly tag: string) {}
  setAttribute(name: string, value: string): void { this.attrs.set(name, value); }
  append(child: FakeElement): void { this.children.push(child); }
  all(): FakeElement[] { return [this, ...this.children.flatMap((child) => child.all())]; }
}
const fakeDocument = { createElementNS: (namespace: string, tag: string) => new FakeElement(namespace, tag) } as unknown as Document;
const create = (...args: Parameters<typeof describeBadgeArt>) => createBadgeArt(fakeDocument, ...args) as unknown as FakeElement;

describe('badge art', () => {
  it('has a hand-made emblem for every badge, and for the lighthouse ones to come', () => {
    expect(BADGE_ART_IDS).toEqual(expect.arrayContaining([...BADGES.map(({ id }) => id), ...FENER]));
  });

  it('draws the same badge the same way, and no two badges alike', () => {
    for (const id of BADGE_ART_IDS) expect(describeBadgeArt(id)).toEqual(describeBadgeArt(id));
    expect(new Set(BADGE_ART_IDS.map((id) => drawing(describeBadgeArt(id)))).size).toBe(BADGE_ART_IDS.length);
  });

  it.each(BADGE_ART_IDS)('%s is well formed and light', (id) => {
    const art = describeBadgeArt(id, { fresh: true });
    const numbers = flatten(art).flatMap(({ attrs }) => Object.values(attrs)).join(' ');
    expect(numbers).not.toMatch(/NaN|undefined|Infinity/);
    expect(attrsOf(art, 'd').every((d) => d.startsWith('M'))).toBe(true);
    expect(flatten(art).some(({ tag }) => tag === 'text')).toBe(false);
    expect(JSON.stringify(art).length).toBeLessThan(6000);
  });

  it('keeps the silhouette of a locked badge but not its glyph', () => {
    // What is left once every glyph is gone: shapes repeat, so far fewer drawings than badges
    expect(new Set(BADGE_ART_IDS.map((id) => drawing(describeBadgeArt(id, { locked: true })))).size).toBeLessThanOrEqual(8);
    for (const id of BADGE_ART_IDS) {
      const earned = describeBadgeArt(id);
      const locked = describeBadgeArt(id, { locked: true });
      const glyph = flatten(earned).find(({ attrs }) => 'paint-order' in attrs)!;
      const lockedPaths = new Set(attrsOf(locked, 'd'));
      expect(attrsOf(glyph, 'd').length, id).toBeGreaterThan(0);
      expect(attrsOf(glyph, 'd').filter((d) => lockedPaths.has(d)), id).toEqual([]);
      expect(lockedPaths.has(attrsOf(earned, 'd')[0]!), id).toBe(true);
    }
  });

  it('marks a fresh badge for animation, never a locked one', () => {
    const classes = (options: Parameters<typeof describeBadgeArt>[1]) => attrsOf(describeBadgeArt('domino', options), 'class');
    expect(classes({})).toEqual(['badge-art']);
    expect(classes({ fresh: true })).toEqual(['badge-art badge-art--fresh', 'badge-art__shine']);
    expect(classes({ fresh: true, locked: true })).toEqual(['badge-art badge-art--locked']);
  });

  it('refers only to its own ids, which are unique per badge, state and key', () => {
    const seen = new Set<string>();
    for (const [id, options] of [
      ['domino', {}], ['domino', { locked: true }], ['domino', { key: 'a' }], ['audit', {}], ['a b', {}], ['a_20_b', {}], ['ğ")<', {}],
    ] as const) {
      const art = describeBadgeArt(id, options);
      const ids = attrsOf(art, 'id');
      expect(ids).toHaveLength(3);
      for (const own of ids) {
        expect(own).toMatch(/^[\w.-]+$/);
        expect(seen.has(own), own).toBe(false);
        seen.add(own);
      }
      const used = JSON.stringify(art).match(/url\(#[^)]*\)/g)!.map((url) => url.slice(5, -1));
      expect(new Set(used)).toEqual(new Set(ids));
    }
  });

  it.each(['henuz-yok', '', 'constructor', '__proto__', '<b>'])('gives the unknown id "%s" a generic emblem', (id) => {
    expect(describeBadgeArt(id)).toEqual(describeBadgeArt(id));
    const svg = create(id);
    expect(svg.tag).toBe('svg');
    expect(svg.all().filter(({ tag }) => tag === 'path').length).toBeGreaterThan(5);
  });

  it('builds SVG elements of the asked size', () => {
    const svg = create('barista', { size: 40 });
    expect(svg.all().every(({ namespace }) => namespace === 'http://www.w3.org/2000/svg')).toBe(true);
    expect([svg.attrs.get('width'), svg.attrs.get('height'), svg.attrs.get('viewBox')]).toEqual(['40', '40', '0 0 100 100']);
  });

  it('is decorative without a title, and puts a hostile title nowhere but in text', () => {
    const plain = create('barista');
    expect([plain.attrs.get('aria-hidden'), plain.attrs.has('role')]).toEqual(['true', false]);
    expect(plain.all().some(({ tag }) => tag === 'title')).toBe(false);

    const title = '<img src=x onerror=alert(1)>';
    const svg = create('barista', { title });
    expect([svg.attrs.has('aria-hidden'), svg.attrs.get('role')]).toEqual([false, 'img']);
    expect(svg.children[0]).toMatchObject({ tag: 'title', textContent: title });
    expect(svg.all().filter(({ textContent }) => textContent !== '')).toHaveLength(1);
    expect(svg.all().some(({ tag }) => tag === 'img')).toBe(false);
    expect(svg.all().flatMap(({ attrs }) => [...attrs.values()]).join()).not.toContain('onerror');
  });
});
