import { FENER_STORY } from './content/fener-story';
import { CONFIG, World, summarizeNight, type Action, type NightRun } from './engine';
import type { EarnedBadge } from './meta/badges';
import {
  calmSea, endStory, failStoryNight, finishStoryNight, openStory, readInherited, readMorning, unreadMorning, writeLastLine,
  type Profile, type StoryMorning,
} from './meta/profile';
import { LAST_NIGHT, boatIn, planStoryNight, storyEntry } from './meta/story';
import { calmOf, offersCalm, storyStep } from './meta/story-state';
import { LIGHTHOUSE } from './settings/lighthouse';
import { blindLine, fooledLine } from './ui/format';
import type { PlayOptions } from './ui/play';
import { SCENE_ART } from './ui/scene';
import { showClosing, showEvening, showLastLine, showLightOut, showLogbook, showPages, showRadio, type Backdrop } from './ui/story';
import { endingPages, keeperPage, morningPages, openingPages, type StoryPage } from './ui/story-pages';

/** What the story needs from the page around it. */
export interface StoryHost {
  readonly root: HTMLElement;
  readonly load: () => Profile;
  readonly update: (change: (current: Profile) => Profile) => void;
  readonly commit: <T extends { readonly profile: Profile }>(change: (current: Profile) => T | null) => T | null;
  /** Leaves the screen before; `dawn` lights the sky behind the page, 0..1. */
  readonly enter: (dawn: number) => void;
  /** Hands over what stops the new screen. */
  readonly onLeave: (stop: () => void) => void;
  readonly mountNight: (world: World, options: Pick<PlayOptions, 'label' | 'notes' | 'newBluffs' | 'boat' | 'quitWarning' | 'onQuit' | 'onDecided' | 'onEnd'>) => void;
  readonly playRadio: () => void;
  readonly home: (notice?: string) => void;
}

/** Closing the page in the middle of a story night leaves no trace, so quitting does not either. */
const QUIT = 'Bu geceyi yarıda bırakırsan gece sayılmaz. Döndüğünde aynı gece baştan başlar.';

const MOVED_ON = 'Hikâye başka bir sekmede ilerledi.';

/** İlyas's notes by the action they are about, for the first night. */
const NOTES: NonNullable<PlayOptions['notes']> = {
  byAction: Object.fromEntries(FENER_STORY.notes.flatMap(({ action, text }) => (action ? [[action, text]] : []))) as Partial<Record<Action, string>>,
  call: FENER_STORY.notes.find((n) => n.action === null)!.text,
};

/** On the second night all four actions are open, and one note has not been seen in use yet. */
const NOTES_BY_NIGHT: Readonly<Record<number, PlayOptions['notes']>> = {
  1: NOTES,
  2: { byAction: { rollback: NOTES.byAction!.rollback! } },
};

/**
 * What is written on the devices tonight. İlyas's notes about their tempers go up the first
 * time each of them bluffs. Every night is the same for everybody, so a look at the nights
 * before tells which are up already, and nobody has to remember.
 */
export function notesFor(n: number): PlayOptions['notes'] {
  const { fromNight } = CONFIG.story.bluff;
  const evasive = (night: number) => planStoryNight(night).script.entries.flatMap(({ station, speech }) => (speech.bluff || speech.sounds === null ? [station] : []));
  if (n < fromNight) return NOTES_BY_NIGHT[n];
  const before = new Set(Array.from({ length: n - fromNight }, (_, i) => evasive(fromNight + i)).flat());
  return { byStation: Object.fromEntries(Object.entries(FENER_STORY.temperNotes).filter(([station]) => !before.has(station))) };
}

/** Walks through the lighthouse story: evening, night, morning, and one day the end. */
export function createStoryFlow({ root, load, update, commit, enter, onLeave, mountNight, playRadio, home }: StoryHost) {
  const backdrop = (progress: number): Backdrop => {
    const { look, wear } = load();
    return { art: SCENE_ART.lighthouse, look, wear, progress };
  };

  /** Goes on wherever the story stands. Every screen that is done leads back here. */
  function resume(): void {
    const profile = load();
    const { story } = profile;
    switch (storyStep(story)) {
      case 'opening':
        return read(openingPages(story.inherited), (current) => readInherited(openStory(current)));
      case 'morning':
        return morning(unreadMorning(profile)!, false);
      // A note that came with a link after the story had begun
      case 'note':
        return read([keeperPage(story.inherited!)], readInherited);
      case 'evening':
        return evening();
      case 'ending':
        return ending();
      case 'logbook':
        return logbook();
    }
  }

  /** Pages to go through once; `done` remembers that they have been read. */
  function read(pages: readonly StoryPage[], done: (current: Profile) => Profile): void {
    enter(0);
    onLeave(showPages(root, backdrop(0), pages, {
      choices: [{ label: 'Devam', onPick: () => {
        update(done);
        resume();
      } }],
    }));
  }

  function evening(): void {
    const { story } = load();
    enter(0);
    onLeave(showEvening(root, backdrop(0.06), LIGHTHOUSE, storyEntry(story.night), {
      isCalm: calmOf(story) !== null,
      onStart: () => play(story.night),
      onLater: () => home(),
    }));
  }

  function play(n: number): void {
    const { story } = load();
    if (story.night !== n) return home(MOVED_ON);
    enter(0);
    const notes = notesFor(n);
    let run: NightRun;
    let next: StoryMorning | null;
    mountNight(new World(LIGHTHOUSE, planStoryNight(n, calmOf(story))), {
      label: `${n}. gece`,
      boat: boatIn(n),
      ...(notes ? { notes } : {}),
      newBluffs: n === CONFIG.story.bluff.fromNight,
      quitWarning: () => QUIT,
      onQuit: () => home(),
      onDecided: (world) => {
        run = summarizeNight(world);
        if (run.won) next = commit((current) => finishStoryNight(current, n, run));
        else update((current) => failStoryNight(current, n));
      },
      onEnd: () => {
        if (!run.won) lightOut(n, run);
        else if (next) morning(next, true);
        else home(MOVED_ON);
      },
    });
  }

  function lightOut(n: number, run: NightRun): void {
    const { story } = load();
    enter(0);
    onLeave(showLightOut(root, backdrop(0), {
      entry: storyEntry(n),
      fooled: fooledLine(run.tally),
      blind: blindLine(run.tally.blind),
      calm: offersCalm(story) ? 'offered' : calmOf(story) === null ? 'no' : 'accepted',
      onAgain: (accepted) => {
        if (accepted) update((current) => calmSea(current, n));
        play(n);
      },
      onHome: () => home(),
    }));
  }

  /** What the night has left behind. Comes back until it has been read, however the player left. */
  function morning({ n, line, earned }: Omit<StoryMorning, 'profile'>, afterNight: boolean): void {
    enter(1);
    const goOn = (next: () => void) => () => {
      update((current) => readMorning(current, n));
      next();
    };
    onLeave(showPages(root, backdrop(1), morningPages(n, line), {
      label: `${n}. gece`,
      badges: earned, afterNight,
      choices: n === LAST_NIGHT
        ? [{ label: 'Devam', onPick: goOn(resume) }]
        : [{ label: 'Devam', onPick: goOn(resume) }, { label: 'Sonra', onPick: goOn(() => home()) }],
    }));
  }

  /** Dawn, the letter, the radio, the line, the last words. Also for reading it all again. */
  function ending(): void {
    enter(1);
    onLeave(showPages(root, backdrop(1), endingPages(), { choices: [{ label: 'Devam', onPick: radio }] }));
  }

  function radio(): void {
    enter(0);
    onLeave(showRadio(root, backdrop(0), {
      onAnswer: playRadio,
      onDone: () => (load().story.lastLine === null ? lastLine(close, null) : close()),
    }));
    playRadio();
  }

  /** `onCancel`: null while the line belongs to the ending and has to be written. */
  function lastLine(then: () => void, onCancel: (() => void) | null): void {
    enter(0);
    onLeave(showLastLine(root, backdrop(0.1), load().story.lastLine, {
      onSave: (line) => {
        update((current) => writeLastLine(current, line));
        then();
      },
      onCancel,
    }));
  }

  function close(): void {
    const earned: readonly EarnedBadge[] = commit(endStory)?.earned ?? [];
    enter(1);
    onLeave(showClosing(root, backdrop(1), earned, () => home()));
  }

  function logbook(): void {
    // Once the story is over, this is where a note that is still waiting gets read.
    if (load().story.ended) update(readInherited);
    enter(0);
    onLeave(showLogbook(root, backdrop(0.3), load().story, { onHome: () => home(), onEnding: ending, onEditLine: () => lastLine(logbook, logbook) }));
  }

  return { resume, logbook };
}
