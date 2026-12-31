import { h } from './dom';
import { HOUSE, lotOf, type Composition, type Town } from './panorama';
import { mix } from './scene/paint';
import { CLOCK_TOWER, QUAY_END, TEAM_HOUSE } from './town';

/**
 * The places of the picture are the menu (docs/game-design-faz-9.md §10b): each one is a mode. A
 * finger presses the building itself, once to choose it and once more to go in (signboards.ts);
 * whoever has a keyboard or listens to the page finds a real button for it, and sees a frame
 * around the place that has the focus.
 */

export type PlaceId = 'team' | 'office' | 'tower' | 'lot' | 'bottle';

/** Something in the picture that can be pressed: its middle, and from there to its edges, in pixels of the picture. */
export interface Zone {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  /** Something large that others lie in front of: where they are, it is not meant. */
  readonly isBehind?: true;
}

export interface Place {
  readonly id: PlaceId;
  /** Its way in for whoever cannot press the picture. Not seen itself; the frame around the place is. Null where there is nothing to do; hidden while there is nothing yet. */
  readonly button: HTMLButtonElement | null;
  /** The name on the place itself. */
  readonly plaque?: HTMLElement;
}

/** What a finger can hit, from the middle of a thing to its edge, in pixels. */
export const REACH = 22;

/**
 * The nearest one within reach of (x, y): small ones are met generously, but never in the place of
 * another. On a building that can be pressed, only what is drawn at that very spot counts besides
 * it: on a small screen the reach of its windows would leave nothing of the building.
 */
export function nearest<Z extends Zone>(zones: readonly Z[], x: number, y: number): Z | null {
  const covers = (z: Z): boolean => Math.abs(x - z.x) <= z.w && Math.abs(y - z.y) <= z.h;
  const isOnBuilding = zones.some((z) => z.isBehind === true && covers(z));
  let best: { zone: Z; far: number; off: number } | null = null;
  for (const zone of zones) {
    if (isOnBuilding && !covers(zone)) continue;
    const [dx, dy] = [Math.abs(x - zone.x), Math.abs(y - zone.y)];
    if (dx > Math.max(zone.w, REACH) || dy > Math.max(zone.h, REACH)) continue;
    const far = Math.hypot(Math.max(0, dx - zone.w), Math.max(0, dy - zone.h));
    const off = Math.hypot(dx / zone.w, dy / zone.h);
    const closer = !best || far !== best.far ? !best || far < best.far
      : zone.isBehind !== best.zone.isBehind ? !zone.isBehind
      : off < best.off;
    if (closer) best = { zone, far, off };
  }
  return best?.zone ?? null;
}

const between = (left: number, top: number, right: number, bottom: number): Zone => ({ x: (left + right) / 2, y: (top + bottom) / 2, w: (right - left) / 2, h: (bottom - top) / 2 });

/** Where a place is in the picture. The bottle floats wherever there is room for it. */
function zoneOf(id: PlaceId, c: Composition, bottle: Town['bottle']): Zone | null {
  const { house: { x, y, u } } = c;
  const building = (at: number, half: number, top: number): Zone => between(x + (at - half) * u, y - top * u, x + (at + half) * u, y);
  switch (id) {
    case 'office': return building(0, HOUSE.half + 1.2, HOUSE.wall + 2.4);
    case 'team': return building(TEAM_HOUSE.x, TEAM_HOUSE.half + 0.9, TEAM_HOUSE.top);
    case 'tower': return building(CLOCK_TOWER.x, CLOCK_TOWER.half + 0.8, CLOCK_TOWER.top);
    case 'lot': {
      const lot = lotOf(c);
      return between(lot.x - lot.half, lot.y - 9 * lot.size, lot.x + lot.half, lot.y + lot.size);
    }
    case 'bottle': return bottle && { ...bottle, w: 16, h: 11 };
  }
}

/** The flag of the team beside the tower (town.ts), full up or half way: whoever presses it means the tower. */
const FLAG_SPAN = { top: 70, bottom: 51, right: 58 } as const;

/** From the middle of the bottle to the name under it. */
const UNDER_BOTTLE = 16;

/** Where the board of a place hangs from, in pixels of the picture: the sill of its door. `above`: where it ends instead if there is no room below. */
export function sillOf(id: PlaceId, { house: { x, y, u } }: Composition, bottle: Town['bottle']): Sill {
  switch (id) {
    case 'team': return { x: x + TEAM_HOUSE.x * u, y: y + 0.6 * u };
    case 'bottle': return bottle ? { x: bottle.x, y: bottle.y + UNDER_BOTTLE + 12, above: bottle.y - 26 } : { x, y };
    default: return { x, y: y + 0.6 * u };
  }
}

/** Parts of the page through which the picture can be seen and touched. Whatever else is there comes first. */
const SEE_THROUGH = ['home', 'panorama', 'bay', 'bay__town', 'bay__island', 'bay__signs'] as const;
export const isPicture = (target: EventTarget | null): boolean => target instanceof Element && SEE_THROUGH.some((name) => target.classList.contains(name));

export interface Sill { readonly x: number; readonly y: number; readonly above?: number }

/** Whether the last thing done on this page was done with the keyboard, or with nothing yet. */
let byKeys = true;
if (typeof window !== 'undefined') {
  window.addEventListener('keydown', () => { byKeys = true; }, true);
  window.addEventListener('pointerdown', () => { byKeys = false; }, true);
}

export class Places {
  /** What has to stand on the page for them, besides their names: the frames around those that have the focus. */
  readonly frames: readonly HTMLElement[];
  /** Where a press means a place. Those that only talk are not among them. */
  get zones(): readonly (Zone & { readonly place: Place })[] {
    return this.all.filter(({ place }) => place.button?.hidden !== true);
  }
  private all: readonly (Zone & { readonly place: Place })[] = [];
  /** Where the letter floats. */
  bottle: Town['bottle'] = null;

  constructor(private readonly places: readonly Place[]) {
    this.frames = places.flatMap(({ id, button }) => {
      if (!button) return [];
      const frame = h('span', { class: 'place-frame', 'data-place': id, 'aria-hidden': 'true' });
      // A window that closes gives the focus back, also to whoever has only a finger or a mouse
      button.addEventListener('focus', () => frame.classList.toggle('is-on', byKeys && button.matches(':focus-visible')));
      button.addEventListener('blur', () => frame.classList.remove('is-on'));
      return [frame];
    });
  }

  /** The names on the places that `isMeant` names. */
  lit(isMeant: (id: PlaceId) => boolean): HTMLElement[] {
    return this.places.flatMap(({ id, plaque }) => (plaque && isMeant(id) ? [plaque] : []));
  }

  /** The middle of a place, for whoever wants to look there. */
  middleOf(id: PlaceId): Zone | null {
    return this.zones.find((z) => z.place.id === id) ?? null;
  }

  /** The place at (x, y) of the picture that something happens at. */
  at(x: number, y: number): Place | null {
    return nearest(this.zones, x, y)?.place ?? null;
  }

  /** Puts names and frames where the places have come to stand, and says where there is room for the bottle. */
  arrange(c: Composition): Partial<Town> {
    const { house: { x, y, u } } = c;
    const put = (el: HTMLElement, middle: number, from: number): void => {
      // The narrow ones stand at the edge of a phone
      const half = Math.min(el.offsetWidth, c.w) / 2;
      el.setAttribute('style', `left: ${Math.round(Math.max(half + 3, Math.min(c.w - half - 3, middle)))}px; top: ${Math.round(from)}px`);
    };
    this.bottle = this.places.some(({ id }) => id === 'bottle') ? floatAt(c) : null;
    for (const { id, plaque } of this.places) {
      if (!plaque) continue;
      // Below the windows of the floor above
      if (id === 'office') put(plaque, x, y - 19.4 * u);
      else if (id === 'bottle') put(plaque, this.bottle!.x, this.bottle!.y + UNDER_BOTTLE);
    }
    this.all = this.places.flatMap((place) => {
      if (!place.button || place.id === 'lot') return [];
      const zone = zoneOf(place.id, c, this.bottle);
      const flag = place.id === 'tower' ? [{ ...between(x + CLOCK_TOWER.x * u, y - FLAG_SPAN.top * u, x + FLAG_SPAN.right * u, y - FLAG_SPAN.bottom * u), isBehind: true as const, place }] : [];
      return zone ? [{ ...zone, isBehind: true as const, place }, ...flag] : [];
    });
    for (const frame of this.frames) {
      const zone = zoneOf(frame.getAttribute('data-place') as PlaceId, c, this.bottle);
      if (zone) frame.setAttribute('style', `left: ${Math.round(zone.x - zone.w - 6)}px; top: ${Math.round(zone.y - zone.h - 6)}px; width: ${Math.round(zone.w * 2 + 12)}px; height: ${Math.round(zone.h * 2 + 12)}px`);
    }
    return { bottle: this.bottle };
  }
}

/** Off the end of the jetty, in the water between the town and the island; on a phone, beside the tower. */
function floatAt({ w, h: high, house: { x, y, u }, tower, quay }: Composition): { x: number; y: number } {
  if (!tower) return { x: w / 2, y: y + quay + 9 * u };
  if (tower.y > y + 40 * u) return { x: Math.max(34, (tower.x - 7 * tower.u) / 2), y: mix(y + quay, tower.y, 0.52) };
  return { x: mix(x + (QUAY_END + 14) * u, tower.x - 16 * tower.u, 0.5), y: Math.min(high - 48, Math.max(y + quay + 9 * u, tower.y + 4 * tower.u)) };
}
