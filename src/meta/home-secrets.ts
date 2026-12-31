import { toList } from './saved';

/**
 * What there is to find in the picture behind the menu (docs/game-design-faz-9.md §9): every
 * object that answers a poke, and the ways it can answer. Each way counts once as a secret.
 * What only comes of insisting, like the cat that has had enough, is not on the list.
 */

export interface Reaction {
  readonly id: string;
  /** Pokes this object must have had before: 0 is the plainest one, which comes first. */
  readonly after: number;
  /** Not dealt from the deck: it follows from what the player has done. */
  readonly made?: true;
}

export interface HomeObject {
  readonly reactions: readonly Reaction[];
  /** Comes instead of a dealt one, with a chance of RARE_CHANCE. */
  readonly rare?: string;
  /** Pokes in a row that it puts up with; the next one makes it leave. */
  readonly patience: number;
}

export const RARE_CHANCE = 1 / 15;

export const HOME_OBJECTS = {
  officeCat: {
    reactions: [{ id: 'meow', after: 0 }, { id: 'stretch', after: 1 }, { id: 'tail', after: 1 }, { id: 'aerial', after: 2 }, { id: 'paw', after: 3 }, { id: 'sleep', after: 4 }],
    rare: 'fish', patience: 6,
  },
  islandCat: {
    reactions: [{ id: 'lick', after: 0 }, { id: 'moon', after: 1 }, { id: 'boat', after: 1 }, { id: 'step', after: 1 }, { id: 'chase', after: 2 }],
    rare: 'aboard', patience: 6,
  },
  keeper: {
    reactions: [{ id: 'wave', after: 0 }, { id: 'sip', after: 1 }, { id: 'hop', after: 1 }, { id: 'yawn', after: 2 }],
    rare: 'salute', patience: 6,
  },
  litWindow: { reactions: [{ id: 'off', after: 0 }], patience: 3 },
  darkWindows: {
    reactions: [{ id: 'plant', after: 0 }, { id: 'reader', after: 1 }, { id: 'screen', after: 1 }, { id: 'ears', after: 2 }, { id: 'dancer', after: 3 }],
    // Counted for each window: going from one to the next is curiosity
    rare: 'building', patience: 3,
  },
  moon: { reactions: [{ id: 'phase', after: 0 }], rare: 'shootingStar', patience: 6 },
  beam: { reactions: [{ id: 'blink', after: 0 }, { id: 'spin', after: 1 }, { id: 'roof', after: 2 }], rare: 'letter', patience: 6 },
  boat: { reactions: [{ id: 'horn', after: 0 }], patience: 3 },
  // Tied to the jetty
  rowboat: { reactions: [{ id: 'rock', after: 0 }], rare: 'sleeper', patience: 4 },
  lot: { reactions: [{ id: 'idea', after: 0 }], patience: 5 },
  // The sky has room; it does not get bored, it gets full
  sky: { reactions: [{ id: 'star', after: 0 }, { id: 'constellation', after: 0, made: true }], patience: Infinity },
  // Open water. Now and then somebody lives in it, see `Leaps` in ui/home-decks.ts; the sea does not get bored either
  sea: { reactions: [{ id: 'ring', after: 0 }, { id: 'fish', after: 0, made: true }], rare: 'catch', patience: Infinity },
  aerial: { reactions: [{ id: 'gull', after: 0 }], patience: 5 },
  dot: { reactions: [{ id: 'off', after: 0 }], patience: 5 },
} as const satisfies Readonly<Record<string, HomeObject>>;

export type HomeObjectId = keyof typeof HOME_OBJECTS;

export const secretId = (object: HomeObjectId, reaction: string): string => `${object}.${reaction}`;

/** Every secret there is, as it is stored. */
export const HOME_SECRET_IDS: readonly string[] = (Object.keys(HOME_OBJECTS) as HomeObjectId[]).flatMap((id) => {
  const { reactions, rare }: HomeObject = HOME_OBJECTS[id];
  return [...reactions.map((r) => r.id), ...(rare ? [rare] : [])].map((reaction) => secretId(id, reaction));
});

export const parseSecrets = (value: unknown): string[] => HOME_SECRET_IDS.filter((id) => toList(value).includes(id));
