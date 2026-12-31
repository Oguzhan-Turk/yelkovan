import type { Point } from '../engine';
import type { AlarmView } from '../ui/device';
import type { Tell } from '../ui/scene/tells';
import type { Dress } from '../ui/scene/wardrobe';
import { colleagueLook } from '../ui/team/colleague-looks';
import { floorColor, type TeamPerson } from '../ui/team-art';

/**
 * Everybody and everything in the mock-ups of docs/game-design-faz-12.md, written by hand. Move
 * things here. Places are units of the room: 0..100 across, 0..100 down, feet of whoever stands there.
 */

/** Figures, tags, clocks and numbers, against what they are in the game today. */
export const SMALLER = 2 / 3;

export type Figure = Omit<TeamPerson, 'id'>;

const BLUE = '#6fb7ff';
const colours = { violet: '#b9a2ff', green: '#c3dc6a', turquoise: '#3fcfc0', sand: '#e3cfa6', pink: '#ff9fc6', midnight: '#4a62c8' } as const;
const real = (name: string, hoodie: string, more: Partial<Dress> = {}) => ({ name, hoodie, extra: { kind: 'none', color: '#ffffff' } as const, ...more });
const bot = (name: string, hoodie: string) => ({ name, bot: true as const, ...colleagueLook(name, hoodie) });

const LEFT: Point = { x: -1, y: 0.1 };
const RIGHT: Point = { x: 1, y: 0.1 };
const UP: Point = { x: 0, y: -1 };
const DOWN: Point = { x: 0, y: 1 };

// --- A neighbour, seen through its six windows ---------------------------------------------

/** One window, one station, from the left: Ana Sayfa, Arama, Ödeme, (the shaft), Giriş, Uygulama, Bildirim. */
export interface Pane {
  /** 0 dark .. 1 warm and steady. */
  readonly light: number;
  /** It drops out now and then. */
  readonly flickers?: boolean;
  /** This station rings; 0..1 how urgent. */
  readonly alarm?: number;
  readonly people?: readonly { readonly who: Dress & { readonly name: string }; readonly dx: number; readonly facing: Point; readonly works?: boolean; readonly waves?: boolean; readonly runs?: boolean }[];
}

export interface Neighbour {
  /** From 0. */
  readonly floor: number;
  readonly percent: string;
  readonly mood: 'well' | 'trouble' | 'fallen';
  readonly panes: readonly Pane[];
  /** 0..1: the red call for help out of its windows. */
  readonly call: number;
}

const well: Neighbour = {
  floor: 0, percent: '99.9', mood: 'well', call: 0,
  panes: [
    { light: 1, people: [{ who: bot('Emekli', colours.sand), dx: 3, facing: LEFT }] },
    { light: 1 },
    { light: 1, people: [{ who: real('Ceren', colours.turquoise), dx: 2.6, facing: UP, works: true }] },
    { light: 1, people: [{ who: bot('Çaycı', colours.green), dx: -2.6, facing: DOWN }] },
    { light: 1, people: [{ who: real('Kaan', colours.violet), dx: -2.4, facing: RIGHT, works: true }] },
    { light: 1 },
  ],
};

/** Upstairs, when nothing much is wrong yet: two windows are gone, one falters. */
const uneasy: Neighbour = {
  floor: 2, percent: '99.4', mood: 'trouble', call: 0.45,
  panes: [
    { light: 0.8, flickers: true },
    { light: 0.1 },
    { light: 0.7, flickers: true, people: [{ who: real('Elif', colours.pink), dx: 2.8, facing: LEFT, works: true }] },
    { light: 0.55, flickers: true, alarm: 0.5, people: [{ who: bot('Bekçi', colours.green), dx: -3, facing: RIGHT, runs: true }] },
    { light: 0.1 },
    { light: 0.75, flickers: true },
  ],
};

/** The same floor a few seconds later. */
const calling: Neighbour = {
  floor: 2, percent: '99.1', mood: 'trouble', call: 1,
  panes: [
    { light: 0.1 },
    { light: 0.45, flickers: true, alarm: 0.9 },
    { light: 0.1 },
    { light: 0.75, alarm: 1, people: [{ who: real('Elif', colours.pink), dx: -0.4, facing: DOWN, waves: true }] },
    { light: 0.6, alarm: 1, people: [{ who: bot('Bekçi', colours.green), dx: -2.6, facing: LEFT, runs: true }] },
    { light: 0.1 },
  ],
};

/** Nobody waves in the dark of the fuse: they only stand there. */
const waiting = (n: Neighbour): Neighbour => ({
  ...n, call: 0,
  panes: n.panes.map(({ people, light }) => ({ light, ...(people && { people: people.map(({ who, dx }) => ({ who, dx, facing: { x: Math.sign(-dx) * 0.3, y: 1 } })) }) })),
});
const morningOf = (n: Neighbour, fallen: boolean): Neighbour => ({
  ...waiting(n), mood: fallen ? 'fallen' : 'well', panes: waiting(n).panes.map((p) => ({ ...p, light: fallen ? 0 : 1, ...(fallen && { people: [] }) })),
});

export const NEIGHBOURS = {
  a1: { above: uneasy, below: well },
  a2: { above: calling, below: well },
  fuse: { above: waiting({ ...uneasy, percent: '99.4' }), below: waiting(well) },
  morning: { above: morningOf(uneasy, true), below: morningOf(well, false) },
} as const;

// --- The night, on our own floor -------------------------------------------------------------

export interface Clock {
  readonly station: string;
  readonly left: number;
  readonly lasts: number;
  readonly tell: Tell;
  readonly own?: boolean;
}

const me = { ...real('Deniz', BLUE), own: true as const, home: floorColor(1) };
const ada = { ...real('Ada', colours.violet), home: floorColor(1) };
/** Lives one floor down. */
const guest = { ...bot('Kurye', colours.midnight), home: floorColor(0), guest: true as const };

export const NIGHT = {
  /** Share of the night that is over. */
  progress: 0.42,
  clock: { a1: '02:31', a2: '02:36' },
  energy: 0.72,
  score: '1.240',
  percent: '99.7',
  owl: { x: 8.6, y: 13.5 },
  a1: {
    people: [
      { ...me, at: { x: 23.4, y: 48.5 }, facing: LEFT, working: true },
      { ...ada, at: { x: 77.4, y: 76 }, facing: RIGHT, working: true },
      { ...bot('Stajyer', colours.turquoise), at: { x: 43.5, y: 41 }, facing: { x: -0.75, y: -0.4 }, gait: 1, stride: 0.9 },
      { ...bot('Fazla Mesai', colours.sand), at: { x: 65.5, y: 33.5 }, facing: UP, working: true },
      { ...guest, at: { x: 58.8, y: 82.5 }, facing: { x: -0.25, y: 1 } },
    ] as readonly Figure[],
    clocks: [
      { station: 'ana-sayfa', left: 16, lasts: 24, tell: 'queue', own: true },
      { station: 'odeme', left: 21, lasts: 24, tell: 'mumble' },
    ] as readonly Clock[],
    /** What an answer has just brought, over its station. */
    won: { station: 'bildirim', text: '+120', age: 0.35 },
  },
  a2: {
    people: [
      { ...me, at: { x: 31, y: 48 }, facing: { x: 0.35, y: -0.94 } },
      { ...ada, at: { x: 74.5, y: 74 }, facing: { x: -0.3, y: -0.95 } },
      { ...bot('Stajyer', colours.turquoise), at: { x: 36, y: 33.5 }, facing: UP, working: true },
      { ...bot('Fazla Mesai', colours.sand), at: { x: 57.6, y: 38 }, facing: { x: -0.7, y: -0.5 }, gait: 1, stride: 2.4 },
      { ...guest, at: { x: 58.2, y: 82.5 }, facing: { x: -0.35, y: 0.95 } },
    ] as readonly Figure[],
    clocks: [{ station: 'odeme', left: 15, lasts: 24, tell: 'mumble' }] as readonly Clock[],
    won: { station: 'ana-sayfa', text: '+140', age: 0.75 },
  },
} as const;

/** What the watch device shows in a1, in the words of the game. */
export const ON_THE_DEVICE: AlarmView = {
  id: 1, station: 'ana-sayfa', source: 'Ana Sayfa', say: 'Kapımda kuyruk var, sıra sokağa taştı.', text: 'Ziyaretçi sayısı bir saatte üçe katlandı. Sayfa yetişemiyor.', clue: null, chain: false,
};

// --- The fuse ----------------------------------------------------------------------------------

export const FUSE = {
  people: [
    { ...me, at: { x: 31, y: 56 }, looks: { x: 0.6, y: -0.8 } },
    { ...ada, at: { x: 75, y: 73 }, looks: { x: -0.7, y: -0.6 } },
    { ...bot('Fazla Mesai', colours.sand), at: { x: 66.5, y: 39 }, looks: { x: -0.95, y: -0.3 } },
    { ...guest, at: { x: 58.8, y: 82.5 }, looks: { x: -0.2, y: -0.95 } },
  ] as readonly (Figure & { readonly looks: Point })[],
  /** The one who goes: from where, and to where at the open doors. */
  runner: { ...bot('Stajyer', colours.turquoise), from: { x: 41, y: 60 }, to: { x: 49.4, y: 33.5 } },
  /** Down there, at the switch. */
  downstairs: [bot('Stajyer', colours.turquoise), real('Ceren', colours.turquoise)],
  /** Seconds. The lights: when, and how much there is of them. */
  power: [[0, 1], [0.3, 1], [0.38, 0.3], [0.52, 0.85], [0.68, 0.18], [0.82, 0.5], [1.05, 0]] as readonly (readonly [number, number])[],
  lampFrom: 1.3, doors: [1.55, 2.15], turnHeads: [1.85, 2.2], runs: [2.15, 3.35], lasts: 3.6, pause: 1.4,
  /** The moment of the still picture. */
  still: 2.72,
} as const;

/** The switch is up: how much light every floor has got back. */
export const RETURN = { basement: 1, lobby: 1, first: 1, own: 0.5, third: 0 } as const;

// --- The morning vote ----------------------------------------------------------------------------

const cat = { ...real('Mert', colours.green) };

export interface Voter {
  readonly who: Omit<Figure, 'at'>;
  /** Degrees around the ring; 0 is right, 90 in front. */
  readonly turn: number;
  /** What they do once the hood is down. */
  readonly then: 'recoils' | 'cheers';
}

export const VOTE = {
  progress: 1,
  clock: '06:00',
  /** The one most people stand around. */
  main: {
    who: cat, at: { x: 37, y: 60 }, rx: 15, ry: 9,
    voters: [
      { who: me, turn: 153, then: 'recoils' },
      { who: ada, turn: 27, then: 'cheers' },
      { who: bot('Stajyer', colours.turquoise), turn: 228, then: 'cheers' },
      { who: bot('Fazla Mesai', colours.sand), turn: 312, then: 'recoils' },
    ] as readonly Voter[],
  },
  other: {
    who: bot('Vardiya', colours.pink), at: { x: 69, y: 50.5 }, rx: 8.6, ry: 5,
    voters: [
      { who: real('Zeynep', colours.midnight), turn: 162, then: 'recoils' },
      { who: bot('Arşiv', colours.violet), turn: 20, then: 'cheers' },
    ] as readonly Voter[],
  },
  /** "There was no cat", with a cup in the hand. */
  alone: { who: { ...bot('Emekli', colours.sand), mug: true }, at: { x: 62.5, y: 83 }, rx: 5.4, ry: 2.6 },
  /** Where the edge of the sun is on the floor, at the foot of the back wall, in c and once time is up. */
  sun: { asking: 48, up: 17 },
  /** Seconds of the short film: the sun arrives and all is still, the hood lifts a little, and falls. */
  arrives: [0.1, 0.95], lifts: [1.15, 1.4], falls: [1.4, 1.72], ears: 1.62, moves: [1.68, 2.15], lasts: 3.4, pause: 1.6,
  still: 2.5,
} as const;
