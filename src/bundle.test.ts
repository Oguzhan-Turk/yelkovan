import { afterEach, expect, it, vi } from 'vitest';
import { build } from 'vite';
import { BUILDING } from './content/building';
import * as CATS from './content/cat-game';
import * as GAZETTE from './content/gazette';
import { TEAM_BOTS } from './content/team-bots';
import mockUps from './ornek/data.ts?raw';
import { WORDS } from './content/word-list';
import trials from './word-show/who.ts?raw';

afterEach(() => vi.unstubAllEnvs());

type Output = Extract<Awaited<ReturnType<typeof build>>, { output: unknown }>['output'][number];
async function files(teamServer: string): Promise<readonly Output[]> {
  vi.stubEnv('NODE_ENV', 'production');
  vi.stubEnv('VITE_TEAM_SERVER', teamServer);
  const result = await build({ logLevel: 'silent', mode: 'production', build: { write: false } });
  return (Array.isArray(result) ? result : [result]).flatMap((r) => ('output' in r ? r.output : []));
}
/** The scripts of a production build: what every visitor of a page loads at once, and what is fetched later or by another page. */
async function bundle(teamServer: string, page = 'index.html') {
  const chunks = (await files(teamServer)).flatMap((o) => (o.type === 'chunk' ? [o] : []));
  const first = new Set(chunks.filter((c) => c.isEntry && c.facadeModuleId?.endsWith(`/${page}`)).map((c) => c.fileName));
  for (const name of first) for (const next of chunks.find((c) => c.fileName === name)?.imports ?? []) first.add(next);
  const code = (atOnce: boolean): string => chunks.filter((c) => first.has(c.fileName) === atOnce).map((c) => c.code).join('');
  return { main: code(true), later: code(false) };
}

it('what players get has no way to jump through the story', async () => {
  const { main: code } = await bundle('');
  expect(code).toContain('Yelkovan Feneri');
  expect(code).not.toContain('nobetci-dev-jump');
  expect(code).not.toMatch(/nobetci:\s*\{/);
}, 60_000);

/** Words that only the team mode says: from its client, its protocol and its drawings. */
const TEAM_ONLY = ['Asansörleri çağır', 'Yayın görünümü', 'Sigorta attı!', 'WebSocket', 'YILBAŞI'];
/** Everything the gazette says, in pieces that a bundler writes the way they are; without words that others use too. */
const texts = (value: unknown): string[] => (typeof value === 'string' ? [value] : typeof value === 'object' && value !== null ? Object.values(value).flatMap(texts) : []);
const { STORIES, LEADS, CAT_STORY, ONE_CAT_STORY, FILLERS, MASTHEAD, GAZETTE_UI } = GAZETTE;
const GAZETTE_ONLY = texts([STORIES.map(({ award, lines }) => [award, lines]), LEADS, CAT_STORY, ONE_CAT_STORY, FILLERS, MASTHEAD, GAZETTE_UI.open, GAZETTE_UI.download, GAZETTE_UI.copied, GAZETTE_UI.noClipboard, GAZETTE_UI.failed])
  .map((text) => text.split(/['{}]/).map((p) => p.trim()).sort((a, b) => b.length - a.length)[0]!);
/** What is said about the hidden cat; a few words are too short to be only its own. */
const CATS_ONLY = texts(CATS).map((text) => text.split(/['"{}]/).map((p) => p.trim()).sort((a, b) => b.length - a.length)[0]!).filter((text) => text.length > 11);
/** What the lasting building says. Its first words are needed on the home screen, so with a room server they come with the first file. Its short words are
 * those of other tables as well. */
const BUILDING_ONLY = texts(BUILDING).map((text) => text.split(/['"{}]/).map((p) => p.trim()).sort((a, b) => b.length - a.length)[0]!).filter((text) => text.length > 9);
/** What is said about the co-workers; their names are words like any other. */
const BOTS_ONLY = texts([TEAM_BOTS.lobby, TEAM_BOTS.noSeason, TEAM_BOTS.gazette.filler]).map((text) => text.split(/['"{}]/).map((p) => p.trim()).sort((a, b) => b.length - a.length)[0]!).filter((text) => text.length > 9);
const NOT_YET = 'Bu oyunda Ekip Gecesi henüz açık değil.';

it('without a room server there is no team mode, not even as a file', async () => {
  const { main, later } = await bundle('');
  expect(later).toBe('');
  for (const word of [...TEAM_ONLY, ...GAZETTE_ONLY, ...CATS_ONLY, ...BUILDING_ONLY, ...BOTS_ONLY]) expect(main.includes(word), word).toBe(false);
  // Whoever follows a link to a room gets an answer all the same.
  expect(main).toContain(NOT_YET);
}, 60_000);

it('with one, its code is fetched only when somebody goes there', async () => {
  const { main, later } = await bundle('https://rooms.example.dev');
  expect(GAZETTE_ONLY.length).toBeGreaterThan(50);
  expect(CATS_ONLY.length).toBeGreaterThan(35);
  expect(BUILDING_ONLY.length).toBeGreaterThan(30);
  expect(BOTS_ONLY.length).toBeGreaterThan(7);
  for (const word of BUILDING_ONLY) expect((main + later).includes(word), word).toBe(true);
  for (const word of [...TEAM_ONLY, ...GAZETTE_ONLY, ...CATS_ONLY, ...BOTS_ONLY].filter((w) => !BUILDING_ONLY.includes(w))) {
    expect(main.includes(word), word).toBe(false);
    expect(later.includes(word), word).toBe(true);
  }
  expect(main).toContain('rooms.example.dev');
  expect(main).not.toContain(NOT_YET);
}, 60_000);

/** Marks of the word game's page, which are nowhere else. */
const STUDIO_ONLY = ['Yayın koptu', 'Daveti kopyala', 'Hayali Rakip'];

it('the mock-ups are for the dev server only: no page, no script and no stylesheet of theirs is built', async () => {
  const built = await files('https://rooms.example.dev');
  expect(built.length).toBeGreaterThan(2);
  // If this mark is renamed the test would find nothing for the wrong reason
  expect(mockUps).toContain('Sayfa yetişemiyor');
  for (const file of built) {
    expect(file.fileName).not.toMatch(/ornek|deneme|yarisma/);
    const text = file.type === 'chunk' ? file.code : typeof file.source === 'string' ? file.source : '';
    for (const mark of ['ornek', 'Sayfa yetişemiyor']) expect(text.includes(mark), `${file.fileName}: ${mark}`).toBe(false);
  }
}, 60_000);

it('the word game is a page beside the game: the game does not load it, and nobody tries it out there under another name', async () => {
  const built = await files('https://rooms.example.dev');
  const pages = built.map((f) => f.fileName).filter((name) => name.endsWith('.html')).sort();
  expect(pages).toEqual(['index.html', 'kelime-salonu.html']);
  const home = await bundle('https://rooms.example.dev');
  const studio = await bundle('https://rooms.example.dev', 'kelime-salonu.html');
  for (const mark of STUDIO_ONLY) {
    expect(home.main.includes(mark), mark).toBe(false);
    expect(studio.main.includes(mark), mark).toBe(true);
  }
  expect(studio.main).toContain('rooms.example.dev');
  expect(studio.main).not.toContain('localhost');
  expect(home.main).toContain('kelime-salonu.html#');
  expect(trials).toContain("'nobetci.word.trial'");
  expect(studio.main).not.toContain('nobetci.word.trial');
}, 90_000);

it('the list of words stays with the server', async () => {
  const { main, later } = await bundle('https://rooms.example.dev', 'kelime-salonu.html');
  const there = WORDS.filter((word) => word.length > 7 && (main + later).includes(`"${word}"`));
  expect(there.length).toBeLessThan(WORDS.length / 20);
}, 60_000);

it('without a room server there is no page of the word game either', async () => {
  for (const file of await files('')) {
    expect(file.fileName).not.toMatch(/kelime/);
    const text = file.type === 'chunk' ? file.code : typeof file.source === 'string' ? file.source : '';
    for (const mark of [...STUDIO_ONLY, 'kelime-salonu']) expect(text.includes(mark), `${file.fileName}: ${mark}`).toBe(false);
  }
}, 60_000);
