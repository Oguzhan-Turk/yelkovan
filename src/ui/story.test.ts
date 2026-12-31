import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FENER_STORY } from '../content/fener-story';
import { BADGES } from '../meta/badges';
import { NEW_STORY } from '../meta/story-state';
import { LAST_NIGHT, STORY_NIGHTS, storyEntry } from '../meta/story';
import { LIGHTHOUSE } from '../settings/lighthouse';
import { badgeCase } from './badge-case';
import { SCENE_ART } from './scene';
import { showClosing, showEvening, showLastLine, showLightOut, showLogbook, showPages, showRadio } from './story';
import { CONTROLS_HINT, endingPages, keeperPage, morningPages, openingPages, type StoryPage } from './story-pages';
import { fakePage, type FakeElement, type FakePage } from './testing-dom';

let page: FakePage;
const backdrop = { art: SCENE_ART.lighthouse, look: 'blue', progress: 0 } as const;
const root = () => page.root as unknown as HTMLElement;

beforeEach(() => {
  vi.useFakeTimers();
  page = fakePage();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const texts = (el: FakeElement, tag: string) => el.byTag(tag).map((e) => e.textContent);
/** The sheet as it is on screen after opening exactly this page. */
function sheetOf(content: StoryPage): FakeElement {
  showPages(root(), backdrop, [content], { choices: [{ label: 'Devam', onPick: () => {} }] });
  return page.root.byClass('paper')[0]!;
}

describe('what stands on the paper', () => {
  it('is every found page in full, with its heading and its aside', () => {
    for (const { night } of STORY_NIGHTS) {
      if (!night.page) continue;
      const { heading, paragraphs, aside } = night.page;
      const sheet = sheetOf({ kind: 'found', page: night.page });
      expect(texts(sheet, 'h2')).toEqual([heading]);
      expect(texts(sheet, 'p')).toEqual([...paragraphs, ...(aside ? [aside] : [])]);
    }
    expect(STORY_NIGHTS.some((e) => e.night.page?.aside)).toBe(true);
  });

  it('is every letter in full, from the sender to the signature', () => {
    for (const { letter } of FENER_STORY.chapters) {
      const sheet = sheetOf({ kind: 'letter', letter });
      expect(texts(sheet, 'h2')).toEqual([letter.from]);
      expect(texts(sheet, 'p')).toEqual([...letter.paragraphs, letter.signature]);
    }
  });

  it('is the whole line of a player, however long', () => {
    const line = `${'uzun bir satır '.repeat(30)}son.`;
    expect(sheetOf({ kind: 'own', line }).textContent).toBe(line);
  });

  it('is the note of another keeper, as text and nothing else', () => {
    const sheet = sheetOf(keeperPage({ line: '<b>Işık</b> {name}', name: 'Ada', n: 3 }));
    expect(texts(sheet, 'p')).toEqual(['«<b>Işık</b> {name}»', 'Ada, bu fenerin 3. nöbetçisi']);
    expect(sheet.byTag('b')).toEqual([]);
  });

  it('is İlyas on the devices, and the game itself below him', () => {
    const sheet = sheetOf(openingPages(null).at(-1)!);
    expect(texts(sheet, 'li')).toEqual(FENER_STORY.notes.map((n) => n.text));
    expect(sheet.textContent).not.toContain(CONTROLS_HINT);
    expect(page.root.byClass('tale__hint').map((e) => e.textContent)).toEqual([
      'Yürümek için yere ya da bir cihaza dokun; klavyede WASD ya da ok tuşları. Cihazın başına gelince dört düğmeden birini seç.',
    ]);
  });
});

describe('turning pages', () => {
  it('goes on and back by keys, and ends at the choices', () => {
    const done = vi.fn();
    showPages(root(), backdrop, openingPages(null), { choices: [{ label: 'Devam', onPick: done }] });
    const shown = () => page.root.byClass('paper')[0]!.byTag('p').length;
    expect(shown()).toBe(1);
    page.key('Enter');
    page.key(' ');
    expect(shown()).toBe(3);
    page.key('ArrowLeft');
    expect(shown()).toBe(2);
    page.press('Geç');
    expect(page.root.byClass('paper--notes')).toHaveLength(1);
    expect(done).not.toHaveBeenCalled();
    page.key('Enter');
    expect(done).toHaveBeenCalledOnce();
  });

  it('shows the badges of a night on its last page', () => {
    const badges = BADGES.filter((b) => b.id === 'fener-devir');
    showPages(root(), backdrop, morningPages(5, 'Satırım.'), { badges, choices: [{ label: 'Devam', onPick: () => {} }] });
    expect(page.root.byClass('new-badges')).toEqual([]);
    page.press('Geç');
    expect(page.root.byClass('paper--letter')).toHaveLength(1);
    expect(page.root.byClass('new-badges')[0]!.textContent).toContain('Devir');
  });
});

const screens: Readonly<Record<string, () => void>> = {
  pages: () => showPages(root(), backdrop, endingPages(), { choices: [{ label: 'Devam', onPick: () => {} }] }),
  evening: () => showEvening(root(), backdrop, LIGHTHOUSE, storyEntry(6), { isCalm: false, onStart: () => {}, onLater: () => {} }),
  'light out': () => showLightOut(root(), backdrop, { entry: storyEntry(6), fooled: null, blind: null, calm: 'offered', onAgain: () => {}, onHome: () => {} }),
  radio: () => showRadio(root(), backdrop, { onAnswer: () => {}, onDone: () => {} }),
  'last line': () => showLastLine(root(), backdrop, null, { onSave: () => {}, onCancel: null }),
  closing: () => showClosing(root(), backdrop, [], () => {}),
  logbook: () => showLogbook(root(), backdrop, NEW_STORY, { onHome: () => {}, onEnding: () => {}, onEditLine: () => {} }),
};

describe('the focus', () => {
  const visible = () => page.activeElement !== null && page.root.all().includes(page.activeElement);
  it.each(Object.keys(screens))('is on the new screen: %s', (name) => {
    page.activeElement = null;
    screens[name]!();
    expect(visible()).toBe(true);
  });

  it('stays while the answer at the radio is being written', () => {
    screens.radio!();
    page.press(FENER_STORY.ending.ritual.button);
    for (let ms = 0; ms < 3000; ms += 100) {
      vi.advanceTimersByTime(100);
      expect(visible(), `after ${ms} ms`).toBe(true);
      expect(page.activeElement!.attrs.has('disabled')).toBe(false);
    }
    expect(page.activeElement!.textContent).toBe('Devam');
    expect(page.root.textContent).toContain(FENER_STORY.ending.ritual.reply);
    expect(page.root.textContent).toContain(FENER_STORY.ending.ritual.after);
  });
});

describe('buttons', () => {
  const everything: Readonly<Record<string, () => void>> = {
    ...screens,
    'last line, to change it': () => showLastLine(root(), backdrop, 'Eski satır.', { onSave: () => {}, onCancel: () => {} }),
    'light out again': () => showLightOut(root(), backdrop, { entry: storyEntry(6), fooled: null, blind: null, calm: 'accepted', onAgain: () => {}, onHome: () => {} }),
    'the whole logbook': () =>
      showLogbook(root(), backdrop, { ...NEW_STORY, opened: true, night: LAST_NIGHT + 1, ended: true, lastLine: 'Son.', logs: STORY_NIGHTS.map(() => 'Bir satır.') }, {
        onHome: () => {}, onEnding: () => {}, onEditLine: () => {},
      }),
  };
  /** The flat ones of the first days. */
  const isPlain = (e: FakeElement) => e.classes.some((c) => c === 'btn' || c.startsWith('btn--'));
  const look = (when: string): void => {
    expect(page.root.all().filter(isPlain).map((e) => e.textContent), when).toEqual([]);
    const buttons = page.root.byTag('button');
    expect(buttons.length, when).toBeGreaterThan(0);
    for (const button of buttons) expect(button.classes, `${when}: ${button.textContent}`).toContain('gbtn');
    expect(page.root.children.map((c) => typeof c !== 'string' && c.attrs.get('data-place')), when).toEqual(['lighthouse']);
  };

  it.each(Object.keys(everything))('come from the kit, in the skin of the island: %s', (name) => {
    everything[name]!();
    look(name);
  });

  it('do so on every page that can be turned, and after the answer at the radio', () => {
    for (const pages of [openingPages({ line: 'Bir not.', name: 'Ada', n: 3 }), endingPages(), ...STORY_NIGHTS.map((e) => morningPages(e.n, 'Satırım.'))]) {
      showPages(root(), backdrop, pages, { choices: [{ label: 'Devam', onPick: () => {} }, { label: 'Sonra', onPick: () => {} }] });
      for (const { kind } of pages) {
        look(kind);
        page.key('ArrowRight');
      }
    }
    screens.radio!();
    page.press(FENER_STORY.ending.ritual.button);
    vi.advanceTimersByTime(5000);
    look('radio');
  });
});

/** Only a press of a button makes a sound, so whatever a key does has to go through one. */
describe('the keyboard', () => {
  const pressed = (key: string): string[] => {
    const heard: string[] = [];
    for (const b of page.root.byTag('button')) b.addEventListener('click', () => heard.push(b.textContent));
    page.key(key);
    return heard;
  };

  it('turns pages and leaves them through the buttons', () => {
    showPages(root(), backdrop, endingPages().slice(-2), { choices: [{ label: 'Son', onPick: () => {} }] });
    page.activeElement = null;
    expect(pressed('ArrowLeft')).toEqual([]);
    expect(pressed('ArrowRight')).toEqual(['Devam']);
    expect(pressed('ArrowRight')).toEqual([]);
    expect(pressed('Enter')).toEqual(['Son']);
    expect(pressed('ArrowLeft')).toEqual(['Geri']);
  });

  it.each([['evening', 'Nöbete başla'], ['light out', 'Bu geceyi yeniden yaşa'], ['closing', 'Devam']])('presses the main button: %s', (name, label) => {
    screens[name]!();
    vi.advanceTimersByTime(1000);
    page.activeElement = null;
    expect(pressed('Enter')).toEqual([label]);
  });
});

describe('small print', () => {
  it('asks for a calmer sea only when it is on offer, and says so once it is there', () => {
    const out = (calm: 'no' | 'offered' | 'accepted') => {
      showLightOut(root(), backdrop, { entry: storyEntry(6), fooled: null, blind: null, calm, onAgain: () => {}, onHome: () => {} });
      return [page.root.byClass('tale__offer').length, page.root.byClass('tale__calm').length];
    };
    expect([out('no'), out('offered'), out('accepted')]).toEqual([[0, 0], [1, 0], [0, 1]]);
  });

  it('hands over what was typed as it is, and offers a way back only when changing a line', () => {
    const onSave = vi.fn();
    const onCancel = vi.fn();
    showLastLine(root(), backdrop, null, { onSave, onCancel: null });
    page.root.byTag('form')[0]!.requestSubmit();
    expect(onSave).toHaveBeenLastCalledWith('');
    expect(() => page.press('Vazgeç')).toThrow();
    showLastLine(root(), backdrop, 'Eski satır.', { onSave, onCancel });
    expect(page.root.byTag('textarea')[0]!.value).toBe('Eski satır.');
    page.press('Vazgeç');
    expect(onCancel).toHaveBeenCalledOnce();
  });

  it('has the whole ending in the logbook', () => {
    const story = { ...NEW_STORY, opened: true, night: LAST_NIGHT + 1, ended: true, lastLine: 'Son satırım.', logs: STORY_NIGHTS.map((e) => `${e.n}. gece, ${'uzun bir satır '.repeat(20)}bitti.`) };
    showLogbook(root(), backdrop, story, { onHome: () => {}, onEnding: () => {}, onEditLine: () => {} });
    expect(page.root.byClass('paper--letter')).toHaveLength(3);
    expect(page.root.byClass('paper--own').map((e) => e.textContent)).toEqual([...story.logs, 'Son satırım.']);
  });

  it('gives the end of the story away nowhere in the cabinet', () => {
    const read = (owned: string[]) => {
      const el = badgeCase(owned) as unknown as FakeElement;
      const pin = el.byClass('case__pin')[BADGES.findIndex((b) => b.id === 'fener-yandi')]!;
      pin.click();
      return [el.byClass('case__story')[0]!.textContent, ...el.all().flatMap((e) => [e.textContent, ...e.attrs.values()])];
    };
    const locked = read([]);
    expect(locked[0]).toBe('???Hikâyenin sonunda.');
    expect(locked.filter((t) => /Yandı|sonuna kadar yaşa/.test(t))).toEqual([]);
    expect(read(['fener-yandi'])[0]).toBe('YandıKazanıldı. Fenerin hikâyesini sonuna kadar yaşa.');
  });
});
