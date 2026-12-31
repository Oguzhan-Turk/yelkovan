import type { Action, ConditionKind, PerkId } from '../engine';

/** Line icons as SVG path data on a 24×24 grid, used by the interface and on the canvas alike. */
export type IconPaths = readonly string[];

/** By station id. */
export const STATION_ICONS: Readonly<Record<string, IconPaths>> = {
  odeme: ['M3 7.5A1.5 1.5 0 0 1 4.5 6h15A1.5 1.5 0 0 1 21 7.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 16.5z', 'M3 10.5h18', 'M6.5 14.5h4'],
  giris: ['M6 11h12v9H6z', 'M8.5 11V8a3.5 3.5 0 0 1 7 0v3', 'M12 14.5v2'],
  'ana-sayfa': ['M3.5 12 12 5l8.5 7', 'M6 10v9h12v-9', 'M10 19v-5h4v5'],
  arama: ['M10.5 4.5a6 6 0 1 0 0 12 6 6 0 0 0 0-12z', 'm15 15 5 5'],
  uygulama: ['M8 3h8a1.5 1.5 0 0 1 1.5 1.5v15A1.5 1.5 0 0 1 16 21H8a1.5 1.5 0 0 1-1.5-1.5v-15A1.5 1.5 0 0 1 8 3z', 'M11 17.5h2'],
  // Yelkovan island
  fener: ['M9.5 10h5l1.5 11h-8z', 'M9 10V6.5h6V10', 'M8.5 6.5 12 3l3.5 3.5', 'M8.5 15.5h7', 'M2.5 6l3.5 1.5', 'm21.5 6-3.5 1.5'],
  duduk: ['M4 10h4l8-5.5v15L8 14H4z', 'M6 14v4.5h3V14.5', 'M19 9a4.5 4.5 0 0 1 0 6'],
  jenerator: ['M13 2.5 5 13.5h6L10 21.5l9-12h-6.5z'],
  pompa: ['M12 3c3.5 4.5 6 7.5 6 11a6 6 0 0 1-12 0c0-3.5 2.5-6.5 6-11z', 'M9 14.5a3 3 0 0 0 3 3'],
  telsiz: ['M4 10h16v10H4z', 'M7 10 17 4', 'M7.5 13.5h4.5', 'M7.5 16.5h4.5', 'M15 15a1.5 1.5 0 1 0 3 0 1.5 1.5 0 1 0-3 0z'],
  iskele: ['M12 8v13', 'M12 8a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z', 'M8 11.5h8', 'M4 14c0 4.5 3.5 7 8 7s8-2.5 8-7', 'm2.5 15.5 1.5-2 2 1.5', 'm21.5 15.5-1.5-2-2 1.5'],
  bildirim: ['M18 9.5a6 6 0 0 0-12 0c0 6-2 7-2 7h16s-2-1-2-7', 'M10 20a2.2 2.2 0 0 0 4 0'],
};

const ACTION_ICONS: Readonly<Record<Action, IconPaths>> = {
  restart: ['M20 11a8 8 0 1 0-2.3 6.2', 'M20 4v7h-7'],
  rollback: ['M9 5 4 10l5 5', 'M4 8h10a6 6 0 0 1 0 12h-3'],
  scale: ['M14 4h6v6', 'm20 4-7 7', 'M10 20H4v-6', 'm4 20 7-7'],
  ignore: ['M18 9a6 6 0 0 0-9.5-4.9', 'M6 9c0 6-2 7-2 7h12', 'M10 20a2 2 0 0 0 4 0', 'm3 3 18 18'],
};

/** An ear, for `ignore` while somebody is calling. */
export const LISTEN: IconPaths = ['M7 9.5a5.2 5.2 0 0 1 10.4 0c0 3.4-3.2 4.2-3.2 7a3.2 3.2 0 0 1-5.8 1.9', 'M9.8 10a2.4 2.4 0 0 1 4.8 0c0 1.7-2.3 2-2.3 4', 'M3.5 6.5a9 9 0 0 0 0 6.5'];

const PERK_ICONS: Readonly<Record<PerkId, IconPaths>> = {
  shoes: ['M3 8v8.5a1 1 0 0 0 1 1h16a1 1 0 0 0 1-1v-1.7c0-1.6-1.2-2.6-2.8-3L14 10.8 11 7 8.5 9.2C7 10 5 9.6 3 8z', 'M3 14.5h18', 'm11.5 11.2 1.6-1.5', 'm14 12.4 1.3-1.5'],
  thermos: ['M7 9h8v10a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2z', 'M8 9V6h6v3', 'M9.5 6V3.5h3V6', 'M15 11.5h1.5A1.5 1.5 0 0 1 18 13v2a1.5 1.5 0 0 1-1.5 1.5H15', 'M7 13.5h4'],
  'quick-brew': ['M4.5 11h11v4.5a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5z', 'M15.5 12.5H17a2.5 2.5 0 0 1 0 5h-1.8', 'M11.5 2 8.5 5.5h4L9.5 9'],
  patience: ['M6.5 3h11', 'M6.5 21h11', 'M8 3v3.5C8 9 12 10.5 12 12s-4 3-4 5.5V21', 'M16 3v3.5C16 9 12 10.5 12 12s4 3 4 5.5V21', 'M10.5 18.5h3'],
  fuse: ['M3 7.5h15v9H3z', 'M18 10.5h2.5v3H18', 'm11.2 9-2.2 3h3.2L10 15'],
  'soft-landing': ['M3.5 11a8.5 8 0 0 1 17 0z', 'M3.5 11 12 20.5 20.5 11', 'M9 11l3 9.5L15 11'],
  glasses: ['M2.5 14a3.7 3.7 0 1 0 7.4 0 3.7 3.7 0 0 0-7.4 0z', 'M14.1 14a3.7 3.7 0 1 0 7.4 0 3.7 3.7 0 0 0-7.4 0z', 'M9.9 13.2c1-1 3.2-1 4.2 0', 'M2.9 12.5 5.3 6.5h1.5', 'M21.1 12.5 18.7 6.5h-1.5'],
  'long-arm': ['M2.5 9H11l4.5-2.5', 'M2.5 15H12l4-1.5', 'M15.5 6.5 19 5', 'm15.8 9.3 5.2-.8', 'm16.2 11.7 5.3.4', 'M16 13.5l3.8 2', 'M15.5 6.5c-.8 2.5-.7 5 .5 7'],
  'cool-head': ['M12 2.5v19', 'm3.8 7.2 16.4 9.6', 'M20.2 7.2 3.8 16.8', 'm9.5 4 2.5 2.2L14.5 4', 'm9.5 20 2.5-2.2 2.5 2.2', 'm3.7 10.8 3.2-1-.8-3.3', 'm20.3 13.2-3.2 1 .8 3.3'],
  'cat-pact': ['M5 10V4l4.2 3h5.6L19 4v6c.8 6-2 10.5-7 10.5S4.2 16 5 10z', 'M9 11.5v1.2', 'M15 11.5v1.2', 'm10.8 15.2 1.2 1 1.2-1', 'M2.5 14.5l3 .3', 'm21.5 14.5-3 .3'],
  bonus: ['M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17z', 'm12 7.5 1.4 2.9 3.2.4-2.3 2.2.6 3.2L12 14.7l-2.9 1.5.6-3.2-2.3-2.2 3.2-.4z'],
  'warm-up': ['M12 3c.5 3.5 5.5 5.5 5.5 11a5.5 5.5 0 0 1-11 0c0-2.5 1.2-4 2.3-5.5.4 1.4 1 2 1.9 2.3C10.3 8 10.8 5 12 3z', 'M12 20.5c-1.5 0-2.3-1.1-2.3-2.3 0-1.5 1.3-2.2 2.3-3.7 1 1.5 2.3 2.2 2.3 3.7 0 1.2-.8 2.3-2.3 2.3z'],
};

const CONDITION_ICONS: Readonly<Record<ConditionKind, IconPaths>> = {
  dark: ['M9.5 17.5h5', 'M10.5 20.5h3', 'M8.3 14a6 6 0 1 1 7.4 0c-.8.7-1.1 1.5-1.2 3.5h-5c-.1-2-.4-2.8-1.2-3.5z', 'm3.5 3 17 18'],
  'mix-scale': ['M3.5 20h17', 'm4 15.5 5-5 4 3L20 5.5', 'M14.8 5h5.5v5.5'],
  'mix-rollback': ['M12 2.5c3.2 2 4.7 5.2 4.7 8.8L15.2 15H8.8l-1.5-3.7c0-3.6 1.5-6.8 4.7-8.8z', 'M10.5 9.2a1.5 1.5 0 1 0 3 0 1.5 1.5 0 0 0-3 0z', 'M7.6 12.3 5 15v3.5l3.8-3.5', 'M16.4 12.3 19 15v3.5L15.2 15', 'M12 17.5v4'],
  'rest-broken': ['M4.5 9.5h11v5.5a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5z', 'M15.5 11H17a2.5 2.5 0 0 1 0 5h-1.6', 'm10.5 9.5-1.7 3 2.6 1.5-1.6 3', 'm6.5 3 7 3.5', 'm13.5 3-7 3.5'],
  'mix-ignore': ['M12 12c-2.6 0-5 2.7-5 5 0 1.6 1.2 2.6 2.6 2.6 1 0 1.6-.5 2.4-.5s1.4.5 2.4.5c1.4 0 2.6-1 2.6-2.6 0-2.3-2.4-5-5-5z', 'M3.5 11a1.5 2 0 1 0 3 0 1.5 2 0 1 0-3 0z', 'M7.7 6.5a1.5 2 0 1 0 3 0 1.5 2 0 1 0-3 0z', 'M13.3 6.5a1.5 2 0 1 0 3 0 1.5 2 0 1 0-3 0z', 'M17.5 11a1.5 2 0 1 0 3 0 1.5 2 0 1 0-3 0z'],
  storm: ['M6.5 14a4 4 0 0 1 .5-8 5.5 5.5 0 0 1 10.5 1.5 3.3 3.3 0 0 1 0 6.5', 'M13 10.5 9.5 16h4L11 21.5'],
  'sparse-costly': ['M18.5 14.8A7.8 7.8 0 1 1 9.7 5a6.3 6.3 0 0 0 8.8 9.8z', 'M15.5 3.5h4.5L15.5 9H20'],
};

/** Where the island has other things for the same purpose. */
const ISLAND_PERKS: Partial<Readonly<Record<PerkId, IconPaths>>> = {
  shoes: ['M8 3h7v10.5l5 2.5v4H8z', 'M8 7h7', 'M8 17h12'],
  thermos: ['M8.5 4 4 7l1.5 5 2-1v9h9v-9l2 1L20 7l-4.5-3a3.5 2.5 0 0 1-7 0z', 'M7.5 16h9'],
  fuse: ['M12 3c2.5 3 4 5 4 7.5a4 4 0 0 1-8 0C8 8 9.5 6 12 3z', 'M12 14.5V18', 'M7 21c0-2 2-3 5-3s5 1 5 3z'],
  glasses: ['M4 20l1-4.5L16.5 4l3.5 3.5L8.5 19z', 'm14 6.5 3.5 3.5', 'M12 21h8'],
  'long-arm': ['M4 21 16 9', 'M16 9a4 4 0 1 1 3.5 2', 'M8 13l3 3'],
  'quick-brew': ['M6 10h10v5a5 5 0 0 1-5 5 5 5 0 0 1-5-5z', 'M16 12l4-2v2.5L16 16', 'M9 10V7.5h4V10', 'M11 4.5v1', 'M4 12.5v4'],
};
const ISLAND_ACTIONS: Partial<Readonly<Record<Action, IconPaths>>> = {
  restart: ['M20.7 9.5a9.2 9.2 0 1 0-1.9 8.7', 'M21.6 4.3v5.2h-5.2', 'M9 10h5', 'm9.6 10-.7 5.8h5.2l-.7-5.8', 'M10 9.5a1.5 1.8 0 0 1 3 0'],
  scale: ['M2 12a4.1 4.1 0 1 0 8.2 0 4.1 4.1 0 1 0-8.2 0z', 'M13.8 12a4.1 4.1 0 1 0 8.2 0 4.1 4.1 0 1 0-8.2 0z'],
  ignore: ['M14.2 9C13 11.8 8 11.3 2.5 15.3c4 3 10.5 3.2 13.5-.3 1.5-1.8 1.6-3.7 1.8-5.7', 'M14.2 9a2.7 2.7 0 1 1 5.2-1.5L22 8.8l-4.2.5', 'M9.5 17.5V21', 'M13.2 17.3V21'],
};
const ISLAND_CONDITIONS: Partial<Readonly<Record<ConditionKind, IconPaths>>> = {
  dark: ['M4 8h11', 'M18 8h2', 'M3 12h4', 'M10 12h11', 'M5 16h9', 'M17 16h3', 'M8 20h9'],
  'mix-scale': ['M3 15h18l-3 5H6z', 'M12 15V4l6 7h-6', 'M9 11.5V7'],
  'mix-rollback': ['M14.5 6.5a4 4 0 0 1 5-3.5l-2.5 2.5 1.5 1.5L21 4.5a4 4 0 0 1-5.5 5L7 18a2 2 0 0 1-3-3z'],
  'mix-ignore': ['M2 9c3-3 7-2 10 3 3-5 7-6 10-3', 'M12 12v2.5', 'M6 18c2-1.5 4-1.5 6 0 2-1.5 4-1.5 6 0'],
  'sparse-costly': ['M18.5 11.8A7 7 0 1 1 10.5 3a5.5 5.5 0 0 0 8 8.8z', 'M4 19h7', 'M14 19h6', 'M8 22h8'],
  'rest-broken': ['M6 9h12v9H6z', 'M8 18v3', 'M16 18v3', 'M10 12h4v3h-4z', 'M9 6c-1.5-1.5 1.5-2 0-3.5', 'M14 6c-1.5-1.5 1.5-2 0-3.5'],
};

export const actionPaths = (place: string, action: Action): IconPaths => (place === 'lighthouse' && ISLAND_ACTIONS[action]) || ACTION_ICONS[action];
export const perkPaths = (place: string, id: PerkId): IconPaths => (place === 'lighthouse' && ISLAND_PERKS[id]) || PERK_ICONS[id];
export const conditionPaths = (place: string, kind: ConditionKind): IconPaths =>
  (place === 'lighthouse' && ISLAND_CONDITIONS[kind]) || CONDITION_ICONS[kind];

/** A house with lit windows. */
export const BUILDING: IconPaths = ['M6 21V5l6-2 6 2v16', 'M3 21h18', 'M10 8h1', 'M13 8h1', 'M10 12h1', 'M13 12h1', 'M10.5 21v-4h3v4'];

/** Two links of a chain. */
export const LINK: IconPaths = ['M10 14a4 4 0 0 0 5.7 0l3.5-3.5a4 4 0 0 0-5.7-5.7l-1.7 1.7', 'M14 10a4 4 0 0 0-5.7 0l-3.5 3.5a4 4 0 0 0 5.7 5.7l1.7-1.7'];

/** No sound: the loudspeaker with a cross. */
export const MUTED: IconPaths = ['M4 9.5h3.5L12 5.5v13l-4.5-4H4z', 'm16 9.5 5 5', 'm21 9.5-5 5'];

export const MOON: IconPaths = ['M19.5 14.5A8.2 8.2 0 1 1 9.7 4.6a6.7 6.7 0 0 0 9.8 9.9z'];

const SVG = 'http://www.w3.org/2000/svg';

export function icon(paths: IconPaths, className = 'icon'): SVGSVGElement {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', className);
  svg.setAttribute('aria-hidden', 'true');
  for (const d of paths) {
    const path = document.createElementNS(SVG, 'path');
    path.setAttribute('d', d);
    svg.append(path);
  }
  return svg;
}

/** The sign on every switch of every device. */
export const POWER: IconPaths = ['M12 3.5v8.5', 'M7.2 6.4a8 8 0 1 0 9.6 0'];
