import { afterEach, expect, it, vi } from 'vitest';
import { setDawn } from './sky';

afterEach(() => vi.unstubAllGlobals());

it('asks extensions that darken pages to keep off, once and from the first screen on', () => {
  const head: { readonly name?: string }[] = [];
  vi.stubGlobal('document', {
    createElement: () => {
      const attrs: Record<string, string> = {};
      return Object.assign(attrs, { setAttribute: (name: string, value: string) => (attrs[name] = value), append: () => {} });
    },
    head: { append: (el: object) => head.push(el) },
    documentElement: { style: { setProperty: () => {} } },
  });
  setDawn(0);
  setDawn(1);
  expect(head.map((el) => el.name)).toEqual(['darkreader-lock']);
});
