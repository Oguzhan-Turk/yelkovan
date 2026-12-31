import { describe, expect, it } from 'vitest';
import { FENER_STORY } from '../content/fener-story';
import { NEW_STORY } from '../meta/story-state';
import { STORY_NIGHTS } from '../meta/story';
import { endingPages, keeperPage, logbook, morningPages, openingPages, type StoryPage } from './story-pages';

/** Every string a page shows. */
function said(page: StoryPage): string[] {
  switch (page.kind) {
    case 'prose': return [...page.paragraphs];
    case 'notes': return [...page.notes];
    case 'found': return [page.page.heading, ...page.page.paragraphs, ...(page.page.aside ? [page.page.aside] : [])];
    case 'letter': return [page.letter.from, ...page.letter.paragraphs, page.letter.signature];
    case 'inherited': return [page.heading, page.body, page.signed];
    case 'own': return [page.line];
  }
}

describe('the words of the story', () => {
  it('reach the pages exactly as they were written, in their order', () => {
    const opening = openingPages(null);
    expect(opening.at(-2)).toEqual({ kind: 'prose', paragraphs: FENER_STORY.opening });
    expect(said(opening.at(-1)!)).toEqual(FENER_STORY.notes.map((n) => n.text));
    // One paragraph more on each page
    opening.slice(0, -1).forEach((p, i) => expect(said(p)).toEqual(FENER_STORY.opening.slice(0, i + 1)));

    const ending = endingPages();
    expect(ending.at(-2)).toEqual({ kind: 'prose', paragraphs: FENER_STORY.ending.dawn });
    expect(ending.at(-1)).toEqual({ kind: 'letter', letter: FENER_STORY.chapters[2].letter });
  });

  it('come the morning after their night: page, then letter at the end of a chapter', () => {
    for (const { n, night, letter } of STORY_NIGHTS) {
      const [own, ...rest] = morningPages(n, 'Satırım.');
      expect(own).toEqual({ kind: 'own', line: 'Satırım.' });
      const expected = [...(night.page ? [{ kind: 'found', page: night.page }] : []), ...(letter && n < 15 ? [{ kind: 'letter', letter }] : [])];
      expect(rest).toEqual(expected);
      // The very objects of the content file, not copies somebody could have touched up
      if (night.page) expect((rest[0] as { page: unknown }).page).toBe(night.page);
    }
  });

  it('are all shown somewhere', () => {
    const shown = new Set([...openingPages(null), ...STORY_NIGHTS.flatMap((e) => morningPages(e.n, '')), ...endingPages()].flatMap(said));
    const written = [
      ...FENER_STORY.opening, ...FENER_STORY.notes.map((n) => n.text), ...FENER_STORY.ending.dawn,
      ...FENER_STORY.chapters.flatMap((c) => [...c.letter.paragraphs, c.letter.signature, c.letter.from]),
      ...STORY_NIGHTS.flatMap((e) => (e.night.page ? [e.night.page.heading, ...e.night.page.paragraphs, ...(e.night.page.aside ? [e.night.page.aside] : [])] : [])),
    ];
    expect(written.filter((t) => !shown.has(t))).toEqual([]);
  });

  /** The screens that are not pages take their strings from the content by name; none is typed out again. */
  it('are never repeated in the code', () => {
    const sources = import.meta.glob<string>(['../**/*.ts', '!../**/*.test.ts', '!../content/**'], { query: '?raw', import: 'default', eager: true });
    const { ritual, lastLine, closing, unlocked } = FENER_STORY.ending;
    const lines = [
      ...Object.values(ritual), lastLine.prompt, lastLine.save, closing[1], unlocked, FENER_STORY.tagline, FENER_STORY.ownLog.failed,
      ...STORY_NIGHTS.map((e) => e.night.evening), ...FENER_STORY.opening, ...FENER_STORY.notes.map((n) => n.text),
    ];
    for (const [file, code] of Object.entries(sources)) for (const line of lines) expect(code.includes(line), `${file}: ${line}`).toBe(false);
    const story = sources['./story.ts']!;
    for (const name of ['ownLog.failed', 'ending.ritual', 'ending.lastLine', 'closing, unlocked', 'night.evening', 'night.title']) expect(story).toContain(name);
  });
});

describe('the logbook', () => {
  it('shows what was lived and gives nothing away about the rest', () => {
    const book = logbook({ logs: ['a', 'b', 'c', 'd', 'e', 'f'] });
    expect(book.map((e) => [e.n, e.chapter])).toEqual([[1, 'Devir'], [2, null], [3, null], [4, null], [5, null], [6, 'Sis']]);
    expect(book[4]!.pages.map((p) => p.kind)).toEqual(['own', 'found', 'letter']);
    expect(book.flatMap((e) => e.pages).flatMap(said)).not.toContain(STORY_NIGHTS[6]!.night.page!.heading);
    expect(logbook(NEW_STORY)).toEqual([]);
  });

  it('signs the note of another keeper with a name or without', () => {
    expect(keeperPage({ line: 'Çay var.', name: 'Ada', n: 3 })).toEqual({
      kind: 'inherited', heading: FENER_STORY.inherited.heading, body: '«Çay var.»', signed: 'Ada, bu fenerin 3. nöbetçisi',
    });
    expect(keeperPage({ line: '{name} {n}', name: '', n: 1 })).toMatchObject({ body: '«{name} {n}»', signed: 'Bu fenerin 1. nöbetçisi' });
    expect(openingPages({ line: 'x', name: '', n: 1 }).map((p) => p.kind)).toEqual(['prose', 'prose', 'prose', 'prose', 'inherited', 'notes']);
  });
});
