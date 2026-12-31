import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FENER_STORY } from './content/fener-story';
import type { World } from './engine';
import { IDLE_BOT, REFERENCE_BOT, playNight } from './engine/bot';
import { NEW_PROFILE, parseProfile, receiveHandover, serializeProfile, type Profile } from './meta/profile';
import { LAST_NIGHT, STORY_NIGHTS, planStoryNight, storyEntry } from './meta/story';
import { createStoryFlow, notesFor, type StoryHost } from './story-flow';
import { LIGHTHOUSE } from './settings/lighthouse';
import { fakePage, type FakePage } from './ui/testing-dom';

type Night = Parameters<StoryHost['mountNight']>[1] & { readonly world: World };

let page: FakePage;
let stored: string;
let nights: Night[];
let homes: (string | undefined)[];
let leave = (): void => {};
let flow: ReturnType<typeof createStoryFlow>;

const load = (): Profile => parseProfile(stored);
const save = (profile: Profile): void => { stored = serializeProfile(profile); };
const now = () => page.root.textContent;

/** Opens the page: nothing survives from before but what is stored. */
function open(): void {
  page.root.replaceChildren();
  flow = createStoryFlow({
    root: page.root as unknown as HTMLElement,
    load,
    update: (change) => save(change(load())),
    commit: (change) => {
      const result = change(load());
      if (result) save(result.profile);
      return result;
    },
    enter: () => {
      leave();
      leave = () => {};
      page.root.replaceChildren();
    },
    onLeave: (stop) => { leave = stop; },
    mountNight: (world, options) => { nights.push({ world, ...options }); },
    playRadio: () => {},
    home: (notice) => {
      page.root.replaceChildren();
      homes.push(notice);
    },
  });
}

/** Before story night `n`; one past the last for the ending. */
function standAt(n: number, over: Partial<Profile['story']> = {}): void {
  const logs = Array.from({ length: n - 1 }, (_, i) => `satır ${i + 1}`);
  save({ ...NEW_PROFILE, story: { ...NEW_PROFILE.story, opened: true, night: n, logs, ...over } });
  open();
}

/** Plays the night that is on: to the morning, or with folded arms until the light is out. `leave`: closes the page right then. */
function live(won: boolean, leave = false): Night {
  const night = nights.at(-1)!;
  const { plan } = night.world;
  // Nobody loses the first night by doing nothing for long enough; make sure of both ends
  const config = { ...plan.config, meter: { ...plan.config.meter, floor: won ? -1e9 : plan.config.meter.max - 1 } };
  night.onDecided(playNight(LIGHTHOUSE, { ...plan, config }, won ? REFERENCE_BOT : IDLE_BOT));
  if (leave) open();
  else {
    night.onEnd();
    // Screens after a night wait for quiet fingers
    vi.advanceTimersByTime(1000);
  }
  return night;
}
const startNight = (): void => {
  flow.resume();
  page.press('Nöbete başla');
};

beforeEach(() => {
  vi.useFakeTimers();
  page = fakePage();
  nights = [];
  homes = [];
  save(NEW_PROFILE);
  open();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('the way through the story', () => {
  it('begins with the opening and the notes, then the first evening', () => {
    flow.resume();
    expect(now()).toContain(FENER_STORY.opening[0]);
    page.press('Geç');
    page.press('Devam');
    expect(load().story.opened).toBe(true);
    expect(now()).toContain(storyEntry(1).night.evening);
    page.press('Nöbete başla');
    expect(nights).toHaveLength(1);
    expect(nights[0]!.notes!.byAction!.restart).toBe(FENER_STORY.notes.find((n) => n.action === 'restart')!.text);
    expect(nights[0]!.notes!.call).toBeDefined();
  });

  it('pins the note about taking back on the second night, the first where it can be used', () => {
    standAt(2);
    startNight();
    expect(nights[0]!.notes).toEqual({ byAction: { rollback: FENER_STORY.notes.find((n) => n.action === 'rollback')!.text } });
    standAt(3);
    startNight();
    expect(nights[1]!.notes).toBeUndefined();
  });

  it("puts each of İlyas's notes about the stations up once, from the first night they bluff", () => {
    const { temperNotes } = FENER_STORY;
    const due = STORY_NIGHTS.map(({ n }) => ({ n, notes: notesFor(n)?.byStation ?? {} }));
    expect(due.filter((d) => d.n < 4).flatMap((d) => Object.keys(d.notes))).toEqual([]);
    expect(due[3]!.notes).toEqual(temperNotes);
    // Whose turn came in a night is not on offer in the next
    for (const { n, notes } of due.slice(4)) {
      const evasive = planStoryNight(n - 1).script.entries.filter((e) => e.speech.bluff || e.speech.sounds === null).map((e) => e.station);
      for (const station of evasive) expect(Object.keys(notes), `night ${n}`).not.toContain(station);
    }
    expect(due.at(-1)!.notes).toEqual({});
    standAt(4);
    startNight();
    expect(nights[0]).toMatchObject({ newBluffs: true, notes: { byStation: temperNotes } });
    standAt(5);
    startNight();
    expect(nights[1]!.newBluffs).toBe(false);
  });

  it('goes from a won night to its morning, never to the dark, and on to the next evening', () => {
    standAt(1);
    startNight();
    live(true);
    expect(now()).toContain(load().story.logs[0]);
    expect(now()).not.toContain(FENER_STORY.ownLog.failed);
    page.press('Geç');
    expect(now()).toContain(storyEntry(1).night.page!.paragraphs[0]);
    page.press('Devam');
    expect(load().story.morning).toBeNull();
    expect(now()).toContain(storyEntry(2).night.evening);
  });

  it('shows the morning again to whoever left right after the night, letter and badges included', () => {
    standAt(5);
    startNight();
    live(true, true);
    const { letter } = storyEntry(5);
    for (let visit = 0; visit < 2; visit++) {
      flow.resume();
      expect(now()).toContain(load().story.logs[4]);
      page.press('Geç');
      expect(now()).toContain(letter!.paragraphs[0]);
      expect(now()).toContain('Devir');
      // Left once more in the middle of it
      if (visit === 0) open();
    }
    page.press('Sonra');
    expect(homes).toHaveLength(1);
    flow.resume();
    expect(now()).toContain(storyEntry(6).night.evening);
  });

  it('says so when another tab has lived the night meanwhile', () => {
    standAt(3);
    startNight();
    standAt(4);
    live(true);
    expect(homes).toEqual(['Hikâye başka bir sekmede ilerledi.']);
    expect(load().story.logs).toHaveLength(3);
  });
});

describe('when the light goes out', () => {
  const calm = 'Olsun, biraz sakinlesin';
  const offered = () => page.root.byTag('button').some((b) => b.textContent === calm);

  it('offers the calmer sea from the second time on, again after every refusal', () => {
    standAt(10);
    startNight();
    const seen: boolean[] = [];
    for (let i = 0; i < 4; i++) {
      live(false);
      expect(now()).toContain(FENER_STORY.ownLog.failed);
      seen.push(offered());
      page.press('Bu geceyi yeniden yaşa');
    }
    expect(seen).toEqual([false, true, true, true]);
    for (const night of nights) expect(night.world.plan).toEqual(planStoryNight(10));
  });

  it('makes the sea calmer once accepted, more with each failure, also after coming back', () => {
    standAt(10);
    startNight();
    live(false);
    page.press('Bu geceyi yeniden yaşa');
    live(false);
    page.press(calm);
    expect(nights.at(-1)!.world.plan).toEqual(planStoryNight(10, 0));
    live(false);
    expect(offered()).toBe(false);
    expect(now()).toContain('Deniz biraz daha duruldu.');
    open();
    flow.resume();
    expect(now()).toContain('Deniz bu gece biraz daha sakin.');
    page.press('Nöbete başla');
    expect(nights.at(-1)!.world.plan).toEqual(planStoryNight(10, 1));
    live(true);
    page.press('Geç');
    page.press('Devam');
    page.press('Nöbete başla');
    expect(nights.at(-1)!.world.plan).toEqual(planStoryNight(11));
  });
});

describe('the end', () => {
  const link = { kind: 'handover', line: 'Çay demliğin altında.', name: 'Ada', n: 4 } as const;
  const placeholder = FENER_STORY.ending.lastLine.placeholder;
  const type = (line: string): void => {
    page.root.byTag('textarea')[0]!.value = line;
    page.root.byTag('form')[0]!.requestSubmit();
  };
  const toLastLine = (): void => {
    flow.resume();
    expect(now()).toContain(FENER_STORY.ending.dawn[0]);
    page.press('Geç');
    page.press('Devam');
    page.press(FENER_STORY.ending.ritual.button);
    vi.advanceTimersByTime(4000);
    page.press('Devam');
  };

  it('goes from dawn over the radio and the last line to the last words', () => {
    standAt(LAST_NIGHT + 1);
    toLastLine();
    type('Benim satırım.');
    expect(load().story.lastLine).toBe('Benim satırım.');
    expect(now()).toContain(FENER_STORY.ending.closing[1]);
    expect(load().story.ended).toBe(true);
    page.press('Devam');
    flow.resume();
    expect(now()).toContain('Defter');
  });

  it('passes on what was said to the player when they write nothing', () => {
    standAt(LAST_NIGHT + 1);
    toLastLine();
    type('  ');
    expect(load().story.lastLine).toBe(placeholder);
  });

  it('does not let an empty form in one tab wipe the line of another', () => {
    standAt(LAST_NIGHT + 1);
    toLastLine();
    save({ ...load(), story: { ...load().story, lastLine: 'Öbür sekmede yazdım.' } });
    type('');
    expect(load().story.lastLine).toBe('Öbür sekmede yazdım.');
  });

  it('lets the line be changed from the logbook, kept when emptied, or left alone', () => {
    standAt(LAST_NIGHT + 1, { ended: true, lastLine: 'Eski satır.' });
    for (const [act, expected] of [[() => page.press('Vazgeç'), 'Eski satır.'], [() => type('\u200B'), 'Eski satır.'], [() => type('Yeni satır.'), 'Yeni satır.']] as const) {
      flow.logbook();
      page.press('Satırı değiştir');
      act();
      expect(load().story.lastLine).toBe(expected);
      expect(now()).toContain('Defteri kapat');
    }
  });

  it('reads out a note that came between the last night and the ending', () => {
    standAt(LAST_NIGHT + 1);
    save(receiveHandover(load(), link));
    flow.resume();
    expect(now()).toContain(link.line);
    page.press('Devam');
    expect(load().story.inheritedRead).toBe(true);
    expect(now()).toContain(FENER_STORY.ending.dawn[0]);
  });

  it('reads out a note that came in the middle of the story before the next evening', () => {
    standAt(4);
    save(receiveHandover(load(), link));
    flow.resume();
    expect(now()).toContain(link.line);
    page.press('Devam');
    expect(now()).toContain(storyEntry(4).night.evening);
    open();
    flow.resume();
    expect(now()).not.toContain(link.line);
  });
});
