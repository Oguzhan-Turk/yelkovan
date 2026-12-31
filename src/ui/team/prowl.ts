import { CAT_GAME } from '../../content/cat-game';
import { distance, type Point } from '../../engine';
import { OFFICE } from '../../settings/office';
import { inPrankReach, prankSpot, PRANKS, type PrankKind } from '../../team/cat';
import { TEAM } from '../../team/config';
import type { ClientMessage } from '../../team/protocol';
import { LOOT, LOOT_SPOTS, type Loot } from '../../team/things';
import { h, setText } from '../dom';
import type { TeamModel } from './model';

const { holdMs, delayMs } = TEAM.cat;
/** Without an answer the room has seen us move a little later than we did: asked again after this. */
const REPEAT_MS = 500;
/** What making a thing disappear counts as. */
const COUNTS_AS: Readonly<Record<Loot, PrankKind>> = { cup: 'cup', file: 'fur', flower: 'fur', lamp: 'light' };
/** How long "Oldu." stays over the list. */
const DONE_MS = 2_600;

interface Hold {
  readonly k: PrankKind;
  readonly station: string | null;
  /** Something a guest could have taken: they are here, and it will look like them. */
  readonly thing: Loot | null;
  readonly from: number;
  askedAt: number;
}

/**
 * The part of the hidden cat: its list of pranks, and standing still for them. Nothing in here ever
 * shows for anybody else. The room has the last word; this only knows when it is worth asking.
 */
export function createProwl(model: TeamModel, send: (message: ClientMessage) => void) {
  const items = PRANKS.map((k) => ({ k, el: h('li', { class: 'pranks__item' }, h('i', { class: 'pranks__ring', 'aria-hidden': 'true' }), CAT_GAME.pranks[k]) }));
  const head = h('strong', { class: 'pranks__head', role: 'status' });
  const el = h('section', { class: 'pranks', 'aria-label': CAT_GAME.list, hidden: true }, head, h('ul', {}, ...items.map((i) => i.el)));
  let hold: Hold | null = null;
  /** The one that has just worked. */
  let last: Hold | null = null;
  let newsUntil = -Infinity;
  let key = '';

  /** Where a mug can be knocked over: the counter, the blue one on its stool, and any that somebody has put down. */
  const mugs = (): readonly Point[] => [prankSpot(OFFICE, 'cup', null)!, ...(model.goods?.gone.includes('cup') ? [] : [LOOT_SPOTS.cup]), ...(model.goods?.loose ?? []).filter((l) => l.thing === 'coffee')];
  const spotsOf = (k: PrankKind, station: string | null): readonly Point[] => (k === 'cup' ? mugs() : [prankSpot(OFFICE, k, station)!]);
  /** The prank that can be done from here, the closest one. */
  function within(at: Point, now: number): Pick<Hold, 'k' | 'station' | 'thing'> | null {
    const { pranks, here, home, stage } = model;
    if (!pranks || stage?.t !== 'night' || here.at < 0 || here.at !== home || !here.rules || stage.ends - now <= delayMs) return null;
    const guests = [...model.figures.keys()].some((id) => { const p = model.people.get(id); return p && !p.watch && p.home !== null && p.home !== here.at && model.brief[p.home]?.alive === true; });
    const thing = guests ? LOOT.find((l) => !pranks.includes(COUNTS_AS[l]) && !model.goods?.gone.includes(l) && model.goods?.locked !== l && distance(at, LOOT_SPOTS[l]) <= TEAM.guest.reach) : undefined;
    if (thing) return { k: COUNTS_AS[thing], station: null, thing };
    const spots = PRANKS.filter((k) => !pranks.includes(k)).flatMap((k) =>
      (k === 'fur' ? OFFICE.room.stations.filter((s) => !model.alarmAt(s.id)).map((s) => s.id) : [null]).map((station) => ({ k, station, thing: null, away: Math.min(...spotsOf(k, station).map((spot) => distance(at, spot))) })));
    const [first] = spots.sort((a, b) => a.away - b.away);
    return first && spotsOf(first.k, first.station).some((spot) => inPrankReach(at, spot)) ? first : null;
  }

  return {
    el,
    get last(): Pick<Hold, 'k' | 'station' | 'thing'> | null {
      return last;
    },
    /** Another one is finished. */
    done(now: number): string {
      newsUntil = now + DONE_MS;
      last = hold;
      hold = null;
      return CAT_GAME.done;
    },
    /** `standing`: we are not moving. Returns how much of the time is over, for the ring under our feet. */
    follow(at: Point, standing: boolean, now: number): number | null {
      const spot = standing ? within(at, now) : null;
      if (!spot) hold = null;
      else if (hold?.k !== spot.k || hold.station !== spot.station || hold.thing !== spot.thing) hold = { ...spot, from: now, askedAt: -Infinity };
      const share = hold ? Math.min(1, (now - hold.from) / (hold.thing ? TEAM.guest.lootMs : holdMs[hold.k])) : null;
      if (hold && share === 1 && now - hold.askedAt >= REPEAT_MS) {
        hold.askedAt = now;
        send(hold.thing ? { t: 'hide', thing: hold.thing } : { t: 'prank', k: hold.k, station: hold.station });
      }
      render(share, now);
      return share;
    },
  };

  function render(share: number | null, now: number): void {
    const done = model.pranks ?? [];
    el.hidden = model.pranks === null;
    const next = JSON.stringify([done, hold?.k, now < newsUntil]);
    if (next !== key) {
      key = next;
      el.classList.toggle('is-holding', hold !== null);
      setText(head, hold ? CAT_GAME.hold : now < newsUntil ? CAT_GAME.done : CAT_GAME.list);
      for (const { k, el: item } of items) {
        item.classList.toggle('is-done', done.includes(k));
        item.classList.toggle('is-now', hold?.k === k);
      }
    }
    if (hold) items.find((i) => i.k === hold!.k)!.el.style.setProperty('--hold', String(share ?? 0));
  }
}
