import type { Point } from '../../engine';

/**
 * Where names go in a crowded room. Every tag wants to sit right over its head; the one further in
 * front wins, and the others make room: up by one row, or to the side. Whoever finds none of these free gets
 * the nearest free spot of the whole room, on a line to their head. All names together cover a small part of the
 * room, so there always is one: nobody is ever without a name. Pure: the same crowd is laid out the same way, and who stands still keeps their place.
 * Which co-workers have a name at all is decided in ui/team/callouts.ts.
 */
export interface Box {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export interface Wish {
  readonly id: string;
  /** The larger, the further in front; `first` goes before that. */
  readonly y: number;
  /** 2: the viewer's own, which never gives way to anybody. 1: somebody who has been asked for. */
  readonly first: 0 | 1 | 2;
  readonly head: Box;
  /** Size of the tag, and its lower edge when it sits over the head. */
  readonly w: number;
  readonly h: number;
  readonly over: number;
  /** What they are busy with, which their own name must not cover. */
  readonly using?: Box | undefined;
}

export type Slot = 'over' | 'up1' | 'right' | 'left' | 'free';

export interface Placed {
  readonly slot: Slot;
  readonly box: Box;
}

/** How much a place is worth less than the one over the head. */
const COST = { over: 0, right: 1.6, left: 1.7, up1: 1.2 } as const;
const SLOTS = Object.keys(COST) as readonly (keyof typeof COST)[];
/** From here on any free spot of the room is better. */
const FREE = 7;
/** For hiding somebody's face. The own name hardly minds: it has to be where one looks for it. */
const [FACE, FACE_FOR_OWN] = [1, 0.2];
/** Next to a head and on that of a neighbour it would be read as the neighbour's: no name is better. */
const WRONG_FACE = 7;
/** Far over its own head and on somebody else's chest it would be read as theirs, too. */
const WRONG_CHEST = 2.6;
/** Whoever has a place keeps it unless another one is better by more than this, */
const HABIT = 0.8;
/** and a new one has to have this much air around it, in parts of the height of a tag. */
const AIR = 0.16;
const EDGE = 0.8;

export const overlaps = (a: Box, b: Box, air = 0): boolean => a.x < b.x + b.w + air && b.x < a.x + a.w + air && a.y < b.y + b.h + air && b.y < a.y + a.h + air;

/** How far to the side of a head a name may go to be past what its owner is busy with. */
const ASIDE = 5;

/** Over a head in the middle, or a little to the side if that is enough to be off what its owner is busy with. */
function beside(middle: number, w: number, using: Box | undefined, gap: number): number {
  const x = middle - w / 2;
  if (!using || x >= using.x + using.w || x + w <= using.x) return x;
  const [right, left] = [using.x + using.w + gap, using.x - gap - w];
  return right < middle - 1 ? right : left + w > middle + 1 ? left : x;
}

function boxAt({ head, w, h, over, using }: Wish, slot: keyof typeof COST): Box {
  const middle = head.x + head.w / 2;
  const gap = h * 0.18;
  const [right, left] = [head.x + head.w + gap, head.x - gap];
  const past = using ? [using.x + using.w + gap, using.x - gap] as const : [right, left] as const;
  const x = slot === 'right' ? (past[0] > right && past[0] < right + ASIDE ? past[0] : right) : slot === 'left' ? (past[1] < left && past[1] > left - ASIDE ? past[1] : left) - w : Math.min(100 - EDGE - w, Math.max(EDGE, beside(middle, w, using, gap)));
  const y = slot === 'right' || slot === 'left' ? head.y + (head.h - h) / 2 : over - h - (slot === 'up1' ? h * 1.25 : 0);
  return { x, y, w, h };
}

/** So far from one try to the next, and what a unit of the way and of a leap costs, a head or a chest under the name, and one the line would cross. */
const SEARCH = { step: 0.7, way: 0.7, leap: 0.8, face: 16, chest: 1.6, crossed: 3 } as const;
/** What stays where it is does so unless another spot is better by this much. */
const FREE_HABIT = 2.5;

/** The point of a box nearest to another one. */
const nearest = (box: Box, x: number, y: number): Point => ({ x: Math.min(box.x + box.w, Math.max(box.x, x)), y: Math.min(box.y + box.h, Math.max(box.y, y)) });
/** The line from a name to the head it belongs to: from edge to edge. */
export function leaderOf(box: Box, head: Box): readonly [Point, Point] {
  const middle = { x: head.x + head.w / 2, y: head.y + head.h / 2 };
  const from = nearest({ x: box.x + 0.6, y: box.y, w: Math.max(0, box.w - 1.2), h: box.h }, middle.x, middle.y);
  return [from, nearest({ x: head.x + head.w * 0.1, y: head.y + head.h * 0.06, w: head.w * 0.8, h: head.h * 0.94 }, from.x, from.y)];
}
function crosses([a, b]: readonly [Point, Point], box: Box): boolean {
  for (let i = 1; i < 8; i++) {
    const [x, y] = [a.x + ((b.x - a.x) * i) / 8, a.y + ((b.y - a.y) * i) / 8];
    if (x > box.x && x < box.x + box.w && y > box.y && y < box.y + box.h) return true;
  }
  return false;
}

/** The best spot of the whole room that nothing is in, from the head outwards. `had`: where it was, seen from the head. */
function freeSpot({ head, w, h, using }: Wish, taken: readonly Box[], heads: readonly Box[], had: Point | undefined): Box | null {
  const others = heads.filter((one) => one !== head);
  const all = using ? [...taken, using] : taken;
  const middle = { x: head.x + head.w / 2 - w / 2, y: head.y + head.h / 2 - h / 2 };
  const costOf = (box: Box, air: number): number => {
    if (box.x < EDGE || box.x + box.w > 100 - EDGE || box.y < EDGE || box.y + box.h > 100 - EDGE || overlaps(box, head) || all.some((b) => overlaps(box, b, air))) return Infinity;
    const line = leaderOf(box, head);
    let cost = Math.hypot(line[1].x - line[0].x, line[1].y - line[0].y) * SEARCH.way;
    for (const one of others) cost += overlaps(box, one) ? SEARCH.face : overlaps(box, { ...one, y: one.y + one.h }) ? SEARCH.chest : crosses(line, one) ? SEARCH.crossed : 0;
    return cost;
  };
  let best: Box | null = null;
  let least = Infinity;
  const was = had && { x: head.x + had.x, y: head.y + had.y, w, h };
  if (was) {
    least = costOf(was, 0) - FREE_HABIT;
    if (least < Infinity) best = was;
  }
  // Rings around the head, as long as one further out could still be better
  for (let ring = 1; ring * SEARCH.step < 100; ring++) {
    if ((ring * SEARCH.step - (w + head.w) / 2 - 1) * SEARCH.way > least) break;
    for (let i = -ring; i <= ring; i++) for (const [dx, dy] of Math.abs(i) === ring ? [[i, -ring], [i, ring]] as const : [[i, -ring], [i, ring], [-ring, i], [ring, i]] as const) {
      const box = { x: middle.x + dx * SEARCH.step, y: middle.y + dy * SEARCH.step, w, h };
      // Pushed away, it gives way a little rather than leap to the other side
      const cost = costOf(box, AIR * h) + (was ? Math.hypot(box.x - was.x, box.y - was.y) * SEARCH.leap : 0);
      if (cost < least) [best, least] = [box, cost];
    }
  }
  return best;
}

/**
 * `blocked`: what no name may cover: the counters of the lifts, and what is being said.
 * `before`: the places of the last picture, `spots` those of the free ones, seen from their heads. `heads`: everybody's, also of those without a name.
 */
export function layoutTags(wishes: readonly Wish[], blocked: readonly Box[] = [], before: ReadonlyMap<string, Slot> = new Map(), heads: readonly Box[] = wishes.map(({ head }) => head), spots: ReadonlyMap<string, Point> = new Map()): Map<string, Placed> {
  const placed = new Map<string, Placed>();
  const taken: Box[] = [...blocked];
  const order = [...wishes].sort((a, b) => b.first - a.first || b.y - a.y || (a.id < b.id ? -1 : 1));
  for (const wish of order) {
    const had = before.get(wish.id);
    let best: Placed | null = null;
    let least: number = FREE - (had === 'free' ? HABIT : 0);
    for (const slot of SLOTS) {
      const box = boxAt(wish, slot);
      if (box.x < EDGE - 0.01 || box.x + box.w > 100 - EDGE + 0.01 || box.y < EDGE) continue;
      const air = slot === had ? 0 : AIR * wish.h;
      if ([...taken, ...(wish.using ? [wish.using] : [])].some((b) => overlaps(box, b, air))) continue;
      const faces = heads.filter((head) => head !== wish.head && overlaps(box, head)).length;
      const isAside = slot === 'right' || slot === 'left';
      const chests = isAside || slot === 'over' ? 0 : heads.filter((head) => head !== wish.head && overlaps(box, { ...head, y: head.y + head.h })).length;
      const cost = COST[slot] + chests * WRONG_CHEST + faces * (isAside ? WRONG_FACE : wish.first === 2 ? FACE_FOR_OWN : FACE) - (slot === had ? HABIT : 0);
      if (cost < least) [best, least] = [{ slot, box }, cost];
    }
    // We look for ourselves right over our own head, whatever is there
    if (!best && wish.first !== 2) {
      const box = freeSpot(wish, taken, heads, had === 'free' ? spots.get(wish.id) : undefined);
      if (box) best = { slot: 'free', box };
    }
    best ??= { slot: 'over', box: boxAt(wish, 'over') };
    taken.push(best.box);
    placed.set(wish.id, best);
  }
  return placed;
}

/** What the tags of a room remember from one picture to the next. */
export class TagMemory {
  slots: ReadonlyMap<string, Slot> = new Map();
  /** Of those on a free spot: where it is, seen from their head. */
  spots: ReadonlyMap<string, Point> = new Map();
  /** Where the names of the last picture are to be found. */
  boxes: ReadonlyMap<string, Box> = new Map();
  private readonly shifts = new Map<string, { x: number; y: number }>();
  private lastAt: number | null = null;
  private step = 1;

  /** Another picture, `time` in seconds. */
  begin(time: number, calm: boolean): void {
    const dt = this.lastAt === null ? Infinity : Math.max(0, time - this.lastAt);
    this.lastAt = time;
    this.step = calm ? 1 : 1 - Math.exp(-dt * 26);
  }
  keep(placed: ReadonlyMap<string, Placed>, wishes: readonly Wish[]): void {
    this.spots = new Map(wishes.flatMap(({ id, head }) => {
      const at = placed.get(id);
      return at?.slot === 'free' ? [[id, { x: at.box.x - head.x, y: at.box.y - head.y }] as const] : [];
    }));
    this.slots = new Map([...placed].map(([id, { slot }]) => [id, slot]));
    for (const id of this.shifts.keys()) if (!placed.has(id)) this.shifts.delete(id);
  }
  /** Two on their way would cross: they are there at once, so that no name ever lies on another. Moves what `boxes` has. */
  part(boxes: Map<string, Box>, placed: ReadonlyMap<string, Placed>): void {
    for (let again = true; again; ) {
      again = false;
      const all = [...boxes];
      for (const [i, [id, box]] of all.entries()) for (const [other, its] of all.slice(i + 1)) if (overlaps(box, its)) for (const one of [id, other]) {
        const { box: there } = placed.get(one)!;
        const now = boxes.get(one)!;
        if (now === there) continue;
        const at = this.shifts.get(one)!;
        this.shifts.set(one, { x: at.x + there.x - now.x, y: at.y + there.y - now.y });
        boxes.set(one, there);
        again = true;
      }
    }
  }
  /** On the way to its new place, seen from the one over the head: nothing jumps. */
  glide(id: string, x: number, y: number): { readonly x: number; readonly y: number } {
    const at = this.shifts.get(id);
    if (!at) this.shifts.set(id, { x, y });
    else {
      at.x += (x - at.x) * this.step;
      at.y += (y - at.y) * this.step;
      if (Math.abs(at.x - x) + Math.abs(at.y - y) < 0.02) [at.x, at.y] = [x, y];
    }
    return this.shifts.get(id)!;
  }
}

/** From here on a room is full, and names get smaller once more. */
const CROWD = 8;
/** Letters no smaller than this many pixels of the page, and never larger than they once were. */
const LEGIBLE = { few: 8.4, many: 7.6 } as const;
const LARGEST = 2.4;

/** Size of the letters, in units of the room. `unit`: pixels of the page in one of them. */
export function letterSize({ scale, heads, unit }: { readonly scale: number; readonly heads: number; readonly unit: number }): number {
  const many = heads > CROWD;
  const wanted = (scale < 0.8 ? 1.6 : 1.8) * (many ? 0.86 : 1);
  return Math.min(LARGEST, Math.max(wanted, (many ? LEGIBLE.many : LEGIBLE.few) / unit));
}
