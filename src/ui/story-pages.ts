import { FENER_STORY, type FoundPage, type Letter } from '../content/fener-story';
import type { KeeperNote, StoryState } from '../meta/story-state';
import { LAST_NIGHT, STORY_NIGHTS, fill, storyEntry } from '../meta/story';

/**
 * What the story puts on screen, as plain data. Every sentence comes straight from
 * src/content/fener-story.ts and is passed on as it is; story-pages.test.ts holds it to that.
 */
export type StoryPage =
  /** Told one paragraph at a time; the last one is new. */
  | { readonly kind: 'prose'; readonly paragraphs: readonly string[] }
  /** The marks İlyas left on the devices, and below them how to get to a device at all. */
  | { readonly kind: 'notes'; readonly notes: readonly string[]; readonly hint: string }
  /** A sheet found the morning after. */
  | { readonly kind: 'found'; readonly page: FoundPage }
  | { readonly kind: 'letter'; readonly letter: Letter }
  /** A line another keeper left. */
  | { readonly kind: 'inherited'; readonly heading: string; readonly body: string; readonly signed: string }
  /** The player's own hand. */
  | { readonly kind: 'own'; readonly line: string };

/** The game speaking, not İlyas. */
export const CONTROLS_HINT =
  'Yürümek için yere ya da bir cihaza dokun; klavyede WASD ya da ok tuşları. Cihazın başına gelince dört düğmeden birini seç.';

const { opening, notes, ending, inherited } = FENER_STORY;

const told = (paragraphs: readonly string[]): StoryPage[] => paragraphs.map((_, i) => ({ kind: 'prose', paragraphs: paragraphs.slice(0, i + 1) }));

export const notesPage: StoryPage = { kind: 'notes', notes: notes.map((n) => n.text), hint: CONTROLS_HINT };

/** What a note from another keeper looks like on paper. */
export function keeperPage({ line, name, n }: KeeperNote): StoryPage {
  return {
    kind: 'inherited',
    heading: inherited.heading,
    body: fill(inherited.body, { line }),
    signed: fill(name ? inherited.signed : inherited.signedAnonymous, { name, n }),
  };
}

/** Before the first night: how it began, who was here before, and what the devices say. */
export function openingPages(before: KeeperNote | null): StoryPage[] {
  return [...told(opening), ...(before ? [keeperPage(before)] : []), notesPage];
}

/** The morning after night `n`: the player's line, what was found, and what the boat brought. */
export function morningPages(n: number, line: string): StoryPage[] {
  const { night, letter } = storyEntry(n);
  return [
    { kind: 'own', line },
    ...(night.page ? [{ kind: 'found', page: night.page } as const] : []),
    // The last letter belongs to the ending
    ...(letter && n < LAST_NIGHT ? [{ kind: 'letter', letter } as const] : []),
  ];
}

/** After the last night, up to the moment at the radio. */
export const endingPages = (): StoryPage[] => [...told(ending.dawn), { kind: 'letter', letter: storyEntry(LAST_NIGHT).letter! }];

/** One lived night in the logbook. */
export interface LogbookEntry {
  readonly n: number;
  readonly chapter: string | null;
  readonly pages: readonly StoryPage[];
}

/** The logbook as far as it has been lived. Nothing in it tells how much is still to come. */
export function logbook({ logs }: Pick<StoryState, 'logs'>): LogbookEntry[] {
  return logs.map((line, i) => {
    const { chapter, night } = STORY_NIGHTS[i]!;
    return { n: i + 1, chapter: chapter.nights[0] === night ? chapter.title : null, pages: morningPages(i + 1, line) };
  });
}
