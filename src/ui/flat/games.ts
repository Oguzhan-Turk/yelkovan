/**
 * The games of the flat, a model on the unit each. One row per game: what it is called, its
 * light, its model, the picture for the screen, and what the screen offers. Another game is
 * another row. Nothing here draws by itself, so that all of it can be asked in a test.
 */
import type { ConditionKind } from '../../engine';
import type { Cover } from './frame';
import { HOME_SIGNS } from '../../content/home-signs';
import { dailyStatus, dailySurprise } from '../../meta/daily';
import { isNewcomer } from '../../meta/profile';
import type { SettingId } from '../../settings';
import { OFFICE } from '../../settings/office';
import { dailyLine, offerOf, type Offer, type StartActions, type StartInfo } from '../start';
import { FLOORS } from '../panorama';
import type { Ctx, Rgb } from '../scene/paint';
import { dailyModel, lighthouseModel, officeModel, trialModel, type Facts } from './models';

export type GameId = 'office' | 'daily' | 'lighthouse' | 'trial';

/** A button on the screen: something to do, or a page to go to. */
export interface Choice {
  readonly label: string;
  /** A second, smaller line on the button. */
  readonly note?: string;
  readonly isMain?: boolean;
  /** Where it opens a window, not a game. */
  readonly opens?: 'daily';
  readonly act?: () => void;
  readonly href?: string;
}

export interface Screen {
  readonly status: string;
  readonly choices: readonly Choice[];
}

/** What the screen needs to know to say what it offers. */
export interface Deps {
  readonly info: StartInfo;
  readonly actions: StartActions;
  /** Puts the open window away before leaving for somewhere else. */
  readonly leaving: (act: () => void) => () => void;
}

export interface Game {
  readonly id: GameId;
  readonly name: string;
  /** Where it is played, whose rules can be read beside it; left out: none. */
  readonly rules?: SettingId;
  /** The colour of the name on the screen, and of the light the game throws into the room. */
  readonly ink: string;
  readonly glow: Rgb;
  readonly model: (ctx: Ctx, facts: Facts) => void;
  /** The cover on the screen; null leaves it dark. */
  readonly picture: ((today: number) => Cover) | null;
  readonly shown: (deps: Deps) => Screen;
}

/** What an office and a lighthouse offer: the main thing first, then everything else there is. */
function choicesOf(offer: Offer, { leaving }: Deps): Screen {
  return {
    // What waits is said first, and what is going on besides is not left out
    status: [offer.news, offer.status].filter(Boolean).join(' '),
    choices: [
      ...(offer.main ? [{ label: offer.main.label, isMain: true, act: leaving(offer.main.act) }] : []),
      ...offer.more.map(({ label, note, act }) => ({ label, ...(note ? { note } : {}), act: leaving(act) })),
    ],
  };
}

const OFFICE_GAME: Game = {
  id: 'office',
  rules: 'office',
  name: OFFICE.words.run.name,
  ink: '#ffd98a',
  glow: [255, 196, 110],
  model: officeModel,
  // By the window on the far side, the racks humming along
  picture: () => ({ place: 'office', conditions: [], hero: { x: 80, y: 24 }, at: { x: 0.74, y: 0.5 }, span: 84 }),
  shown: (deps) => {
    // The first night of somebody who has never played: no record to speak of, and nothing else to choose
    const { first } = HOME_SIGNS;
    if (isNewcomer(deps.info.profile)) return { status: '', choices: [{ label: first.start, note: first.note, isMain: true, act: deps.leaving(() => deps.actions.onNewSeries('office')) }] };
    return choicesOf(offerOf('office', deps.info, deps.actions), deps);
  },
};

type Spot = Pick<Cover, 'hero' | 'at' | 'span' | 'cat'>;

const CALM: Spot = { hero: { x: 24, y: 29 }, at: { x: 0.68, y: 0.5 }, span: 72 };

/** Where to stand, and how near to look, on each kind of night the office has. */
const TONIGHT: Readonly<Partial<Record<ConditionKind, Spot>>> = {
  // A torch in the middle of the dark floor
  dark: { hero: { x: 50, y: 52 }, at: { x: 0.66, y: 0.5 }, span: 80 },
  // The rising lines on the screens along the wall, and what fell from the ceiling
  'mix-scale': { hero: { x: 30, y: 52 }, at: { x: 0.68, y: 0.51 }, span: 72 },
  // The notice on the back wall
  'mix-rollback': { hero: { x: 62, y: 29 }, at: { x: 0.72, y: 0.5 }, span: 70 },
  // The machine with its sign, and nobody pleased about it
  'rest-broken': { hero: { x: 66, y: 98 }, at: { x: 0.74, y: 0.52 }, span: 64, cat: { x: 34, y: 98 } },
  // Somebody is on the keyboard
  'mix-ignore': { hero: { x: 32, y: 52 }, at: { x: 0.68, y: 0.51 }, span: 68, cat: { x: 9, y: 47.6 } },
  // Most of the lights are off
  'sparse-costly': { hero: { x: 50, y: 30 }, at: { x: 0.7, y: 0.5 }, span: 96 },
};

const DAILY_GAME: Game = {
  id: 'daily',
  rules: 'office',
  name: HOME_SIGNS.names.daily,
  ink: '#ffe9d0',
  glow: [226, 120, 150],
  model: dailyModel,
  // Tonight's weather, but not tonight's alarms: the corner of the office where it shows
  picture: (today) => {
    const kind = dailySurprise(today);
    return { place: 'office', conditions: kind ? [kind] : [], ...((kind && TONIGHT[kind]) || CALM) };
  },
  shown: ({ info: { profile, today, held }, actions, leaving }) => {
    const playing = held.daily === true;
    const { daily } = HOME_SIGNS;
    const open = dailyStatus(profile.daily, today) === 'open';
    return {
      status: dailyLine(profile, today, playing),
      choices: [
        // Never a night other than the one described there: if that is over, the page is drawn anew
        ...(playing ? [] : [{ label: open ? daily.start : daily.practise, isMain: true, act: () => { if (actions.isCurrent()) leaving(() => actions.onDaily(today))(); } }]),
        { label: daily.about, opens: 'daily' as const },
      ],
    };
  },
};

const LIGHTHOUSE_GAME: Game = {
  id: 'lighthouse',
  rules: 'lighthouse',
  name: HOME_SIGNS.headings.lighthouse,
  ink: '#e9f6f4',
  glow: [120, 206, 214],
  model: lighthouseModel,
  picture: () => ({ place: 'lighthouse', conditions: [], hero: { x: 56, y: 0 }, at: { x: 0.56, y: 0.5 }, span: 100 }),
  shown: (deps) => choicesOf(offerOf('lighthouse', deps.info, deps.actions), deps),
};

/**
 * The trial night is not published: it is on the unit only while the game is being worked on,
 * and only for a page that says where it is (no file of the game leads there, proto/apart.test.ts).
 */
export function gamesOf(trial?: string): readonly Game[] {
  return [
    OFFICE_GAME,
    DAILY_GAME,
    LIGHTHOUSE_GAME,
    ...(import.meta.env.DEV && trial
      ? [{
          id: 'trial', name: 'deneme', ink: '#a6f2d2', glow: [120, 230, 170], model: trialModel, picture: null,
          shown: () => ({ status: '', choices: [{ label: 'Başla', isMain: true, href: trial }] }),
        } satisfies Game]
      : []),
  ];
}

/** The windows of the building from the street up, but for the one that always burns; where the door is, there is none. */
const UPWARDS = Array.from({ length: FLOORS * 3 }, (_, i) => ({ floor: FLOORS - 1 - Math.floor(i / 3), column: (i % 3) - 1 }))
  .filter(({ floor, column }) => column !== 0 || (floor !== 1 && floor !== FLOORS - 1));

/** One window for each night of the run: the one that burns is tonight's, these were left on. */
export const nightWindows = (night: number): readonly { readonly floor: number; readonly column: number }[] => UPWARDS.slice(0, Math.max(0, night - 1));
