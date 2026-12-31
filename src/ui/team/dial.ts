import type { LiftSetting } from '../../team/lift';
import type { ClientMessage } from '../../team/protocol';
import type { TeamModel } from './model';

/** The room has answered by then, or has not agreed. */
const ANSWER_MS = 3_000;

/**
 * What the lift is set to for whoever is setting it: their own last word until the room has said the same, so that
 * two quick presses are two steps on a slow line as well.
 */
export class Dial {
  private wish: { readonly setting: LiftSetting; readonly until: number } | null = null;

  constructor(private readonly model: Pick<TeamModel, 'lift'>, private readonly send: (message: ClientMessage) => void, private readonly clock: () => number) {}

  get setting(): LiftSetting {
    const { game, nights } = this.model.lift;
    const { wish } = this;
    if (wish && (this.clock() > wish.until || (wish.setting.game === game && wish.setting.nights === nights))) this.wish = null;
    return this.wish?.setting ?? { game, nights };
  }

  turn(change: Partial<LiftSetting>): void {
    const setting = { ...this.setting, ...change };
    this.wish = { setting, until: this.clock() + ANSWER_MS };
    this.send({ t: 'dial', ...setting });
  }
}
