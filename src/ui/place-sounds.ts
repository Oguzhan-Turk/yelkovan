import type { Action, Incident } from '../engine';
import { BEDS } from './instruments';
import type { SoundName } from './sound';

interface PlaceSounds {
  /** Instead of the usual alarm. null is silence, undefined the usual one. */
  readonly spawn: (incident: Incident) => SoundName | null | undefined;
  /** After the sound of a right answer: the action is heard first, then the place answers. */
  readonly solved: (incident: Incident) => SoundName | undefined;
  /** Where an action does not sound as it does everywhere else. */
  readonly actions: Partial<Readonly<Record<Action, SoundName>>>;
}

const PLACES: Readonly<Record<string, PlaceSounds>> = {
  lighthouse: {
    spawn({ call, station, alarm }) {
      if (!call || station !== 'telsiz') return undefined;
      // On the one night nobody speaks, there is nothing to hear.
      return alarm.text.includes('«') ? 'radio' : null;
    },
    solved: ({ station }) => (station === 'duduk' ? 'foghorn' : undefined),
    actions: { ignore: 'didGull' },
  },
};

const ACTIONS: Readonly<Record<Action, SoundName>> = {
  restart: 'didRestart', rollback: 'didRollback', scale: 'didScale', ignore: 'didIgnore',
};

/** What a right answer sounds like, by what was done. Takes the place of the plain `correct`. */
export const actionSound = (place: string, action: Action): SoundName => PLACES[place]?.actions[action] ?? ACTIONS[action];

export const placeSound = (place: string, moment: 'spawn' | 'solved', incident: Incident): SoundName | null | undefined =>
  PLACES[place]?.[moment](incident);
export const hasAmbience = (place: string): boolean => Object.hasOwn(BEDS, place);
