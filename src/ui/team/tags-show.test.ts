import { describe, expect, it } from 'vitest';
import type { Seated } from '../../team/doors';
import { TagsShow, type Sight, type TagSound } from './tags-show';

const ME = 1;
const seated = (...seats: (number | null)[]): Seated[] => seats.map((seat, i) => ({ id: i + 1, seat, bot: false }));
const sight = (people: readonly Seated[], over: Partial<Sight> = {}): Sight => ({ people, doors: 3, me: ME, mix: null, called: false, over: null, isStale: false, on: () => ({ x: 50, y: 60 }), still: false, ...over });
/** Runs from one second to another and says what was heard. */
function run(show: TagsShow, from: number, to: number, at: (t: number) => Sight): TagSound[] {
  const heard: TagSound[] = [];
  for (let t = from; t <= to + 1e-9; t += 1 / 30) {
    show.follow(t, at(t));
    heard.push(...show.sounds());
  }
  return heard;
}
const NINE = seated(0, 1, 2, 0, 1, 2, 0, 1, 2);
const MIXED = seated(2, 0, 1, 2, 0, 1, 2, 0, 1);

describe('the tags on the racks', () => {
  it('hang at once for whoever comes in, each over its door, and leave hooks for those without', () => {
    const show = new TagsShow();
    show.follow(0, sight(seated(0, 1, null, 1, null)));
    expect(show.tags.map((t) => [t.id, t.seat, t.flies])).toEqual([[1, 0, false], [2, 1, false], [4, 1, false]]);
    // and one where we could go ourselves
    expect(show.free.map((f) => f.door).sort()).toEqual([0, 1, 2]);
    expect(show.sounds()).toEqual([]);
  });
  it('fly to a hook from whoever wears them, and drop back when the doors change', () => {
    const show = new TagsShow();
    show.follow(0, sight(seated(null, 1, 2, 0, 1, 2)));
    const flown = seated(0, 1, 2, 0, 1, 2);
    show.follow(0.1, sight(flown));
    expect(show.tags.find((t) => t.id === ME)).toMatchObject({ flies: true, seat: 0 });
    expect(run(show, 0.2, 1, () => sight(flown))).toEqual(['hungOwn']);
    expect(show.tags.find((t) => t.id === ME)!.flies).toBe(false);
    expect(run(show, 1, 2.5, () => sight(seated(null, null, null, null, null, null), { doors: 2 }))).toEqual(['fell']);
    expect(show.tags).toEqual([]);
  });
  it('go where we click before the room has answered, and come back when it does not agree', () => {
    const show = new TagsShow();
    show.follow(0, sight(NINE));
    expect(show.choose(1, sight(NINE))).toBe(true);
    show.follow(0.1, sight(NINE));
    expect(show.tags.find((t) => t.id === ME)!.seat).toBe(1);
    expect(show.choose(1, sight(NINE))).toBe(false);
    run(show, 0.2, 3, () => sight(NINE));
    expect(show.tags.find((t) => t.id === ME)!.seat).toBe(0);
  });
  it('show where there is room to whoever would leave another two short', () => {
    const show = new TagsShow();
    const people = seated(0, 0, 0, 1, 1, 1, 1, 2, 2);
    show.follow(0, sight(people));
    expect(show.choose(1, sight(people))).toBe(false);
    expect(show.hasRefused).toBe(true);
    show.follow(0.2, sight(people));
    expect(show.free.filter((f) => f.calls > 0.5).map((f) => f.door)).toEqual([2]);
  });
  it('leave a free hook at every door that has room for us, and none at a full one', () => {
    const show = new TagsShow();
    show.follow(0, sight(seated(0, 0, 0, 1, 1, 1, 1, 2, 2, 2)));
    expect(show.free.map((f) => [f.door, f.calls])).toEqual([[2, 0]]);
    show.follow(0.1, sight(seated(0, 0, 0, 1, 1, 1, 1, 2, 2, 2), { called: true }));
    expect(show.free).toEqual([]);
  });
  it('show that they come off the hook when they are only touched', () => {
    const show = new TagsShow();
    run(show, 0, 1, () => sight(NINE));
    const { x, y } = show.tags.find((t) => t.id === ME)!;
    show.nudge();
    show.follow(1.3, sight(NINE));
    expect(show.tags.find((t) => t.id === ME)).toMatchObject({ flies: true, seat: 0 });
    expect(show.tags.find((t) => t.id === ME)!.y).toBeGreaterThan(y + 0.8);
    run(show, 1.4, 2.5, () => sight(NINE));
    expect(show.tags.find((t) => t.id === ME)).toMatchObject({ flies: false, seat: 0, x, y });
  });
  it('fetch us after the lever and go ahead of us, and hang up only when we are there', () => {
    const show = new TagsShow();
    const body = { x: 40, y: 38 };
    const on = () => body;
    show.follow(0, sight(NINE, { on }));
    const at = (t: number): Sight => sight(MIXED, { on, mix: { n: 1, age: t - 1 }, leads: t < 4.4 ? 'waits' : t < 6 ? 'goes' : null });
    const own = () => show.tags.find((t) => t.id === ME)!;
    expect(run(show, 1, 4.3, at)).not.toContain('hungOwn');
    // Everybody else hangs by now, and ours is over our head
    expect(show.tags.filter((t) => t.flies).map((t) => t.id)).toEqual([ME]);
    expect(Math.hypot(own().x - body.x, own().y - body.y + 13)).toBeLessThan(2);
    for (let t = 4.4; t < 5.9; t += 1 / 30) {
      body.x += 0.3;
      show.follow(t, at(t));
      expect(show.sounds()).toEqual([]);
      expect(show.ownAge).toBe(0);
    }
    expect(own().x).toBeGreaterThan(body.x);
    expect(run(show, 6, 7, at)).toEqual(['hungOwn']);
    expect(own()).toMatchObject({ flies: false, seat: 2 });
  });
  it('let us go wherever else we like meanwhile, and wait for nobody without motion', () => {
    const show = new TagsShow();
    show.follow(0, sight(NINE));
    run(show, 1, 4.2, (t) => sight(MIXED, { mix: { n: 1, age: t - 1 }, leads: t < 3.8 ? 'waits' : null }));
    expect(run(show, 4.2, 5, (t) => sight(MIXED, { mix: { n: 1, age: t - 1 } }))).toEqual(['hungOwn']);
    const still = new TagsShow();
    still.follow(0, sight(NINE, { still: true }));
    still.follow(0.1, sight(MIXED, { still: true, mix: { n: 1, age: 0 }, leads: 'waits' }));
    expect(still.tags.every((t) => !t.flies)).toBe(true);
  });
  it('go to a full door, are turned away by those who hang there, and come back', () => {
    const show = new TagsShow();
    const people = seated(0, 0, 0, 1, 1, 1, 1, 2, 2);
    show.follow(0, sight(people));
    const before = show.tags.map((t) => ({ ...t }));
    show.choose(1, sight(people));
    show.follow(0.36, sight(people));
    const mine = show.tags.find((t) => t.id === ME)!;
    expect(mine.flies).toBe(true);
    expect(mine.x - before[0]!.x).toBeGreaterThan(4);
    show.follow(0.42, sight(people));
    const [there, elsewhere] = [5, 8].map((id) => show.tags.find((t) => t.id === id)!.x - before.find((t) => t.id === id)!.x);
    expect(Math.abs(there!)).toBeGreaterThan(0.05);
    expect(elsewhere).toBe(0);
    run(show, 0.5, 1.5, () => sight(people));
    expect(show.tags.find((t) => t.id === ME)).toMatchObject({ x: before[0]!.x, y: before[0]!.y, flies: false, seat: 0 });
  });
  it('follow the hand that has taken ours, and fly from there to where they are let go', () => {
    const show = new TagsShow();
    show.follow(0, sight(NINE));
    show.follow(0.1, sight(NINE, { carried: { x: 60, y: 25 } }));
    expect(show.tags.find((t) => t.id === ME)).toMatchObject({ x: 60, y: 25, flies: true });
    show.choose(1, sight(NINE));
    show.follow(0.12, sight(NINE));
    const flying = show.tags.find((t) => t.id === ME)!;
    expect([flying.seat, flying.flies, Math.hypot(flying.x - 60, flying.y - 25) < 1]).toEqual([1, true, true]);
    // Let go over nothing it goes home
    const other = new TagsShow();
    other.follow(0, sight(NINE));
    const home = { ...other.tags.find((t) => t.id === ME)! };
    other.follow(0.1, sight(NINE, { carried: { x: 60, y: 25 } }));
    expect(run(other, 0.15, 1, () => sight(NINE))).toEqual(['hungOwn']);
    expect(other.tags.find((t) => t.id === ME)).toMatchObject({ x: home.x, y: home.y, seat: 0, flies: false });
  });
  it('light the hook of a door that is two short', () => {
    const show = new TagsShow();
    show.follow(0.4, sight(seated(0, 0, 0, 1, 1, 1, 2)));
    expect(show.free.map((f) => f.door)).toEqual([2]);
    show.follow(0.5, sight(seated(0, 0, 0, 1, 1, 1, 2), { called: true }));
    expect(show.free.every((f) => f.calls === 0)).toBe(true);
  });
});

describe('the lever', () => {
  const pull = (t: number, start = 1): Sight => (t < start ? sight(NINE) : sight(MIXED, { mix: { n: 1, age: t - start } }));
  it('keeps to itself who goes where until a tag has turned, ours last', () => {
    const show = new TagsShow();
    run(show, 0, 2, pull);
    expect(show.isMixing).toBe(true);
    expect(MIXED.every(({ id, seat }) => show.seatOf(id, seat) === null)).toBe(true);
    run(show, 2, 3.1, pull);
    expect(show.seatOf(2, 0)).toBe(0);
    expect(show.seatOf(ME, 2)).toBeNull();
    const heard = run(show, 3.1, 4.2, pull);
    expect(heard.filter((s) => s === 'hungOwn')).toEqual(['hungOwn']);
    expect(show.isMixing).toBe(false);
    expect(show.tags.every((t) => !t.flies && t.back === 0)).toBe(true);
  });
  it('takes as long for four as for twenty', () => {
    for (const n of [6, 20]) {
      const show = new TagsShow();
      const [a, b] = [0, 1].map((off) => seated(...Array.from({ length: n }, (_, i) => (i + off) % 3)));
      run(show, 0, 3.95, (t) => (t < 1 ? sight(a!) : sight(b!, { mix: { n: 1, age: t - 1 } })));
      expect(show.tags.filter((t) => t.flies)).toEqual([]);
    }
  });
  it('can be cut short on our own screen', () => {
    const show = new TagsShow();
    run(show, 0, 1.8, pull);
    show.skip();
    expect(show.sounds()).toContain('hungOwn');
    show.follow(1.9, pull(1.9));
    expect([show.isMixing, show.seatOf(ME, 2)]).toEqual([false, 2]);
    expect(show.tags.every((t) => !t.flies)).toBe(true);
    expect(run(show, 2, 5, pull)).toEqual([]);
  });
  it('is over for whoever comes in later, and stands still for whoever asks for that', () => {
    const late = new TagsShow();
    late.follow(0, sight(MIXED, { mix: { n: 4, age: 0.2 } }));
    expect(late.isMixing).toBe(false);
    const calm = new TagsShow();
    calm.follow(0, sight(NINE, { still: true }));
    calm.follow(0.1, sight(MIXED, { still: true, mix: { n: 1, age: 0 } }));
    expect(calm.isMixing).toBe(false);
    expect(calm.sounds()).toContain('hungOwn');
    expect(calm.ownAge).toBeLessThan(0.2);
  });
  it('dips by itself when the call deals those who had none', () => {
    const show = new TagsShow();
    show.follow(0, sight(seated(null, 0, 1, null, 2)));
    const heard = run(show, 0.1, 0.4, () => sight(seated(2, 0, 1, 0, 2), { called: true }));
    expect(heard).toContain('pulled');
    expect(show.arm).toBeGreaterThan(0.8);
  });
  it('twitches when these floors have had two rounds, and not once it is called', () => {
    const [stale, called] = [new TagsShow(), new TagsShow()];
    let most = 0;
    for (let t = 0; t < 5; t += 0.05) {
      stale.follow(t, sight(NINE, { isStale: true }));
      called.follow(t, sight(NINE, { isStale: true, called: true }));
      most = Math.max(most, stale.arm);
      expect(called.arm).toBe(0);
    }
    expect(most).toBeGreaterThan(0.05);
  });
});
