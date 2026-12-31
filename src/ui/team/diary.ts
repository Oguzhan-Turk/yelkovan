import type { TeamGame } from '../../meta/team-record';
import { hash32 } from '../../meta/daily';
import { BASEMENT } from '../../team/building';
import type { News, TeamModel } from './model';

interface Page {
  readonly nights: readonly number[];
  readonly wentDown: boolean;
  readonly guestChain: boolean;
}
const EMPTY: Page = { nights: [], wentDown: false, guestChain: false };

/** Writes down what the player lives through in one game, for the badges. Survives a reload of the tab. */
export class Diary {
  private page: Page;

  constructor(private readonly store: { readonly load: () => string | null; readonly save: (text: string) => void }) {
    this.page = parse(store.load());
  }

  note(news: News, model: TeamModel): void {
    const { stage, here } = model;
    if (news.n === 'stage' && (stage?.t === 'draw' || stage?.t === 'lobby')) this.write(EMPTY);
    if (news.n === 'stage' && stage?.t === 'night' && !this.page.nights.includes(stage.night)) this.write({ nights: [...this.page.nights, stage.night] });
    if (model.isCat) return;
    if (news.n === 'place' && here.at === BASEMENT) this.write({ wentDown: true });
    const isGuest = here.at >= 0 && model.home !== null && here.at !== model.home;
    if (news.n === 'event' && news.event.e === 'chain' && news.event.is === 'solved' && isGuest && model.chainMine) this.write({ guestChain: true });
  }

  /** Another game has gone by while we were away: what is written down here does not belong to it. */
  forget(): void {
    this.write(EMPTY);
  }

  /** The finished game; `room` and the result together tell it apart from every other. */
  close(model: TeamModel, room: string, day: number): TeamGame | null {
    const { stage } = model;
    if (stage?.t !== 'end') return null;
    const played = !model.isCat && model.home !== null;
    const longest = Math.max(0, ...stage.floors.map((f) => f.nights));
    return {
      fingerprint: hash32(`${room} ${JSON.stringify([stage.floors, stage.people.map((p) => [p.id, p.title])])}`).toString(36),
      day, full: stage.full, ...(stage.solo ? { solo: true } : {}), played,
      // Whoever came for the last few minutes has seen something, but not a game.
      watched: !played && this.page.nights.length >= Math.max(1, Math.min(longest, 2)),
      wentDown: played && this.page.wentDown, guestChain: played && this.page.guestChain,
    };
  }

  private write(change: Partial<Page>): void {
    this.page = { ...this.page, ...change };
    this.store.save(JSON.stringify(this.page));
  }
}

function parse(text: string | null): Page {
  try {
    const { nights, wentDown, guestChain } = JSON.parse(text ?? '') as Record<string, unknown>;
    return { nights: Array.isArray(nights) ? nights.filter((n): n is number => Number.isInteger(n)).slice(0, 9) : [], wentDown: wentDown === true, guestChain: guestChain === true };
  } catch {
    return EMPTY;
  }
}
