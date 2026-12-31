import { INK } from '../ornek-salon/hall';
import { box, type Ctx } from '../ui/scene/paint';
import { SANS, write } from '../ui/team-art/text';
import { W } from '../yarisma/art';
import { goldButton, type Rect } from '../yarisma/pieces';
import { seatOf, type Client } from './model';
import { maySit } from './teams';

/**
 * Whoever comes while a game runs is given a chair when the turn changes (docs/word-protocol.md, "sonradan gelen"). Under
 * the shelf of the owls they are told so, and may say that they only want to watch. The room does not seat those who were
 * here when the game began, so what is seen first of each game is written down, by person, and holds after a reload.
 */
export const PLATE: Rect = { x: W / 2 - 212, y: 732, w: 424, h: 47 };
/** The gold button is drawn some pixels around itself, more below: all of that stays on the plate. */
export const WATCH: Rect = { x: PLATE.x + PLATE.w - 156, y: PLATE.y + 6, w: 148, h: 35 };

interface Seen { readonly of: string; readonly game: string; readonly late: boolean }
const NAME = 'nobetci.word.late';
/** People of rooms that are remembered in one browser. */
const MOST = 12;

export function createLate(shelf: () => Pick<Storage, 'getItem' | 'setItem'>) {
  /** Whether a game was already running when the room first told of itself; null until it has. */
  let mid: boolean | null = null;
  let judged: Seen | null = null;

  const read = (): readonly Seen[] => {
    try {
      const all: unknown = JSON.parse(shelf().getItem(NAME) ?? '[]');
      return Array.isArray(all) ? (all as Seen[]).filter((s) => !!s && typeof s.of === 'string' && typeof s.game === 'string') : [];
    } catch {
      return [];
    }
  };
  /** False if it cannot be kept: then a reload would forget, and nothing is promised. */
  const keep = (next: Seen): boolean => {
    try {
      shelf().setItem(NAME, JSON.stringify([...read().filter((s) => s.of !== next.of), next].slice(-MOST)));
      return true;
    } catch {
      return false;
    }
  };

  return {
    /** Everything that comes from the room goes by here. `of`: whose page this is, in which room. */
    see(c: Client, of: string): void {
      if (!c.room) return;
      mid ??= c.room.phase === 'game';
      const v = c.view;
      if (!v || v.over || c.room.phase !== 'game') return;
      const game = v.words.join();
      if (judged?.game === game && judged.of === of) return;
      const before = read().find((s) => s.of === of && s.game === game);
      const late = before ? before.late : mid && judged === null;
      judged = { of, game, late };
      if (!before && !keep(judged)) judged = { of, game, late: false };
    },
    /** Whether the chair that is coming is to be told of. */
    shows(c: Client): boolean {
      const v = c.view;
      if (!v || v.over || c.room?.phase !== 'game' || !judged?.late || judged.game !== v.words.join()) return false;
      // Somebody who has said anything, sat anywhere or seen the key is not seated by itself
      return v.you.role === 'owl' && !v.you.team && !v.people[c.me]?.knows && seatOf(c) === null && (maySit(c, 'blue') || maySit(c, 'red'));
    },
  };
}

export function latePlate(ctx: Ctx, over: boolean): void {
  const { x, y, w, h } = PLATE;
  box(ctx, x - 2, y - 2, w + 4, h + 4, 12, INK);
  box(ctx, x, y, w, h, 10, '#fff8e6');
  write(ctx, 'Sıra değişince yerin hazır.', x + (w - WATCH.w - 6) / 2, y + h / 2 + 1, { size: 16, fill: INK, align: 'center', weight: 700, family: SANS, maxWidth: w - WATCH.w - 20 });
  goldButton(ctx, WATCH, 'Yalnızca izle', over, { glow: 0, size: 17 });
}
