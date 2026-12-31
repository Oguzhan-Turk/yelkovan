import { expect, it } from 'vitest';
import page from '../../index.html?raw';

const scripts = import.meta.glob<string>(['../**/*.ts', '!../**/*.test.ts', '!./testing-dom.ts'], { query: '?raw', import: 'default', eager: true });
const sheets = import.meta.glob<string>(['./*.css', './team/*.css', './flat/*.css'], { query: '?raw', import: 'default', eager: true });

/**
 * Classes that more than one stylesheet may define on their own, because it is the same thing
 * in both. Everything else belongs to one file: all of them end up on one page, and the one
 * that comes last would lay out a stranger.
 */
const SHARED: Readonly<Record<string, string>> = {
  play: 'pause.css hides it from the print dialog',
};

/** Splits a selector list at the commas that are not inside brackets. */
function alternatives(list: string): string[] {
  const parts = [''];
  let depth = 0;
  for (const c of list) {
    if (c === '(' || c === '[') depth += 1;
    if (c === ')' || c === ']') depth -= 1;
    if (c === ',' && depth === 0) parts.push('');
    else parts[parts.length - 1] += c;
  }
  return parts.map((p) => p.trim());
}

/** Classes that a stylesheet styles wherever they are: `.a`, `.a:hover`, but not `.b .a` or `.a.b`. */
function definedIn(css: string): Set<string> {
  const bare = css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/"[^"]*"/g, '""');
  const found = new Set<string>();
  for (const [, list] of bare.matchAll(/([^{};]+)\{/g)) {
    for (const selector of alternatives(list!.trim())) {
      const name = /^\.([\w-]+)(?:::?[\w-]+(?:\([^)]*\))?|\[[^\]]*\])*$/.exec(selector)?.[1];
      if (name) found.add(name);
    }
  }
  return found;
}

it('finds what a stylesheet defines', () => {
  expect([...definedIn('/* .no { */ .a, .b:hover { x: y } @media (x) { .c[hidden]::after { } .d .e { } .f.g { } } .h:is(.i, .j) .k {}')]).toEqual(['a', 'b', 'c']);
});

it('no two movements have the same name: the later one would be played for both', () => {
  const names = Object.values(sheets).flatMap((css) => [...css.matchAll(/@keyframes\s+([\w-]+)/g)].map(([, name]) => name!));
  expect(names.length).toBeGreaterThan(20);
  expect(names.filter((name, i) => names.indexOf(name) !== i)).toEqual([]);
});

it('no two stylesheets mean different things by the same class', () => {
  expect(Object.keys(sheets).length).toBeGreaterThanOrEqual(7);
  const homes = new Map<string, string[]>();
  for (const [file, css] of Object.entries(sheets)) {
    const names = definedIn(css);
    expect(names.size, file).toBeGreaterThan(2);
    for (const name of names) homes.set(name, [...(homes.get(name) ?? []), file]);
  }
  const twice = [...homes].filter(([name, files]) => files.length > 1 && !(name in SHARED));
  expect(Object.fromEntries(twice)).toEqual({});
  for (const name of Object.keys(SHARED)) expect(homes.get(name)?.length, `${name} need not be on the list`).toBeGreaterThan(1);
});

/** A string of the code that can only be classes: 'gbtn gbtn--quiet', 'tale__board', 'is-lit'. */
const LOOKS_LIKE_CLASSES = /^\s*(?:[a-z][\w-]*\s+)*(?:[a-z][\w-]*(?:__|--)[\w-]+|(?:is|has)-[\w-]+)(?:\s+[a-z][\w-]*)*\s*$/;
/** Where the code says that what follows is classes: a value, or everything up to the end of a call. */
const CLASS_PLACES = /\bclass: |\bclassName = |\btaleScreen\(\s*\w[^,]*, *\s*|\bclassList\.\w+\(|\bsetAttribute\('class', /g;

/** What comes from `start` on, up to the bracket that ends it, or the comma unless it is a `call`. */
function valueAt(code: string, start: number, call: boolean): string {
  let depth = 0;
  let quote = '';
  for (let i = start; i < code.length; i++) {
    const c = code[i]!;
    if (quote) {
      if (c === quote) quote = '';
    } else if (c === "'" || c === '`') quote = c;
    else if ('([{'.includes(c)) depth += 1;
    else if (')]}'.includes(c) && --depth < 0) return code.slice(start, i);
    else if (!call && ',;'.includes(c) && depth === 0) return code.slice(start, i);
  }
  return code.slice(start);
}

/** Classes that the code can put on an element; those it puts together from a variable by their beginning. */
function producedBy(code: string): { readonly whole: Set<string>; readonly begins: Set<string> } {
  const whole = new Set<string>();
  const begins = new Set<string>();
  const bare = code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  const take = (text: string): void => {
    for (const word of text.split(/\s+/)) {
      const [, name, filled] = /^([\w-]+)(\$*)$/.exec(word) ?? [];
      if (name) (filled && /(?:--|__)$/.test(name) ? begins : whole).add(name);
    }
  };
  /** The words of every string in there; `$` stands for whatever a template fills in. */
  const strings = (text: string): string[] => [
    ...[...text.matchAll(/'((?:[^'\\\n]|\\.)*)'/g)].map((m) => m[1]!),
    ...[...text.matchAll(/`((?:[^`\\]|\\.)*)`/g)].map((m) => m[1]!.replace(/\$\{[^}]*\}/g, '$')),
  ];
  for (const place of bare.matchAll(CLASS_PLACES)) {
    const start = place.index + place[0].length;
    for (const text of strings(valueAt(bare, start, place[0].endsWith('(')))) take(text);
  }
  for (const text of strings(bare)) if (LOOKS_LIKE_CLASSES.test(text.replace(/\$/g, 'x'))) take(text);
  return { whole, begins };
}

/** Every class that a selector of the stylesheet mentions. */
function mentionedIn(css: string): Set<string> {
  const bare = css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/"[^"]*"/g, '""');
  return new Set([...bare.matchAll(/([^{};]+)\{/g)].flatMap(([, list]) => [...list!.matchAll(/\.([a-z][\w-]*)/gi)].map((m) => m[1]!)));
}

it('finds the classes that code can produce', () => {
  const { whole, begins } = producedBy(`
    // h('p', { class: 'commented' })
    h('p', { class: on ? 'a is-on' : 'b', title: 'perk' }, 'fold');
    h('p', { class: \`c c--\${kind}\${far ? ' is-far' : ''}\` });
    el.classList.remove('d', 'f'); button('gbtn e--big', 'Tek sefer'); paneOf('how');
  `);
  expect([...whole].sort()).toEqual(['a', 'b', 'c', 'd', 'e--big', 'f', 'gbtn', 'is-far', 'is-on']);
  expect([...begins]).toEqual(['c--']);
});

it('no stylesheet has rules for something that is never there', () => {
  const { whole, begins } = producedBy(Object.values(scripts).join('\n'));
  for (const [, name] of page.matchAll(/ class="([\w-]+)"/g)) whole.add(name!);
  expect(whole.size).toBeGreaterThan(300);
  const dead = Object.entries(sheets).flatMap(([file, css]) =>
    [...mentionedIn(css)].filter((name) => !whole.has(name) && ![...begins].some((b) => name.startsWith(b))).map((name) => `${file} .${name}`));
  expect(dead).toEqual([]);
});
