import type { StationVoice } from '../content/voice';
import { byAction, parseAlarm, type Station, type Voice } from '../engine';

/** The voices of a place as the engine wants them: every station has one, and every fact its clue. */
export function voicesOf(stations: readonly Station[], voices: Readonly<Record<string, StationVoice | undefined>>): Readonly<Record<string, Voice>> {
  return Object.fromEntries(stations.map(({ id, name }) => {
    const voice = voices[id];
    if (!voice) throw new Error(`No voice for "${id}"`);
    const lines = byAction((action) => voice.lines[action].map(({ say, fact, sounds, after }) => ({ say, sounds, after, alarm: parseAlarm(`${name} | ${fact}`) })));
    return [id, { lines, wrong: voice.wrong, late: voice.late }];
  }));
}
