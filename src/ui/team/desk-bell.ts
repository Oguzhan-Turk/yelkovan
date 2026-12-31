import { BELL_SHOWS, type LobbyLife } from '../team-art/lobby-life';

/** Later than this into the picture, in seconds, a sound would belong to something else: whoever comes back to the page has missed it. */
const TOO_LATE = 0.5;
/** Two moments closer than this are the same one, seen in two frames. */
const SAME = 0.05;

/** A finger is not faster than this on it, in seconds. */
export const AGAIN = 0.25;

/** The bell when we, who already stand at it, have pressed it once more `since` seconds ago: it answers at once. Ours alone, the room counts who comes. */
export function pressedAgain(bell: LobbyLife['bell'], since: number, by: number): LobbyLife['bell'] {
  const rung = since + BELL_SHOWS.dings;
  return bell.gone || rung >= bell.rung || rung > BELL_SHOWS.over ? bell : { ...bell, rung, by };
}

/** What the desk bell of the waiting room gives to hear: each ring once, as the picture shows it, and the cat that has had enough. */
export class DeskBell {
  /** When the last ring and the last theft that were heard began. */
  private rangAt = -Infinity;
  private takenAt = -Infinity;

  /** `now`: seconds, on the clock that `bell` was made with. `by`: whoever has rung. */
  follow({ rung, by, stolen, gone }: LobbyLife['bell'], now: number): { readonly cue: 'deskBell'; readonly by: number } | { readonly cue: 'catGrumbles' } | null {
    if (gone) {
      if (stolen < 0 || stolen > TOO_LATE || now - stolen <= this.takenAt + SAME) return null;
      this.takenAt = now - stolen;
      return { cue: 'catGrumbles' };
    }
    const since = rung - BELL_SHOWS.dings;
    if (by === null || since < 0 || since > TOO_LATE || now - rung <= this.rangAt + SAME) return null;
    this.rangAt = now - rung;
    return { cue: 'deskBell', by };
  }
}
