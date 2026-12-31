import { describe, expect, it } from 'vitest';
import { GLANCE } from '../team/config';
import type { Glance } from '../team/glance';
import { Lookout, type Seen } from './lookout';

const ADA: Glance = { down: { n: 1, names: ['Ada'] }, floors: 0, up: { n: 0, names: [] }, live: false };
const MINUTE = GLANCE.everyMs;

/** A page with a clock that only goes when it is told to. */
class Page {
  time = 1_000_000;
  isSeen = true;
  answer: () => Promise<Seen> = async () => ADA;
  readonly asked: { readonly building: string; readonly at: number }[] = [];
  changes = 0;
  private timers: { readonly act: () => void; readonly at: number }[] = [];
  readonly lookout = new Lookout({
    ask: (building) => {
      this.asked.push({ building, at: this.time });
      return this.answer();
    },
    now: () => this.time,
    later: (act, ms) => {
      const timer = { act, at: this.time + ms };
      this.timers.push(timer);
      return timer;
    },
    cancel: (timer) => void (this.timers = this.timers.filter((t) => t !== timer)),
    isSeen: () => this.isSeen,
    onChange: () => void this.changes++,
  });
  get waiting(): number {
    return this.timers.length;
  }
  async wait(ms: number): Promise<void> {
    const until = this.time + ms;
    await settled();
    for (;;) {
      const next = this.timers.filter((t) => t.at <= until).sort((a, b) => a.at - b.at)[0];
      if (!next) break;
      this.timers = this.timers.filter((t) => t !== next);
      this.time = Math.max(this.time, next.at);
      next.act();
      await settled();
    }
    this.time = until;
  }
  see(isSeen: boolean): void {
    this.isSeen = isSeen;
    this.lookout.looked();
  }
}
const settled = async (): Promise<void> => { for (let i = 0; i < 5; i++) await Promise.resolve(); };

describe('asking who is there', () => {
  it('does not ask without a building', async () => {
    const page = new Page();
    page.lookout.follow(null);
    page.lookout.stirred();
    page.see(true);
    await page.wait(10 * MINUTE);
    expect(page.asked).toEqual([]);
    expect(page.waiting).toBe(0);
  });

  it('asks at once, and then once a minute while somebody is there', async () => {
    const page = new Page();
    page.lookout.follow('a');
    expect(page.asked).toHaveLength(1);
    for (let i = 0; i < 60; i++) {
      page.lookout.stirred();
      await page.wait(MINUTE);
    }
    expect(page.asked).toHaveLength(61);
    expect(page.lookout.now).toEqual(ADA);
    // The same answer is no news
    expect(page.changes).toBe(1);
  });

  it('an idle tab costs ten questions, then nothing; and says nothing it does not know any more', async () => {
    const page = new Page();
    page.lookout.follow('a');
    await page.wait(8 * 60 * MINUTE);
    expect(page.asked).toHaveLength(GLANCE.idleMs / GLANCE.everyMs);
    expect(page.lookout.now).toBeNull();
    expect(page.waiting).toBe(0);
    page.lookout.stirred();
    await settled();
    expect(page.asked).toHaveLength(11);
    expect(page.lookout.now).toEqual(ADA);
  });

  it('is silent in a hidden tab, and asks at once when it is seen again', async () => {
    const page = new Page();
    page.lookout.follow('a');
    await page.wait(20_000);
    page.see(false);
    await page.wait(60 * MINUTE);
    expect(page.asked).toHaveLength(1);
    page.see(true);
    expect(page.lookout.now).toBeNull();
    await settled();
    expect(page.asked).toHaveLength(2);
    expect(page.lookout.now).toEqual(ADA);
  });

  it('somebody who flicks between tabs does not ask every time', async () => {
    const page = new Page();
    page.lookout.follow('a');
    for (let i = 0; i < 30; i++) {
      page.see(false);
      await page.wait(500);
      page.see(true);
      await page.wait(500);
    }
    expect(page.asked.length).toBeLessThanOrEqual(1 + 30_000 / GLANCE.againMs);
  });

  it('knows on the way from the town into the flat what it knew, and does not ask again within the minute', async () => {
    const page = new Page();
    page.lookout.follow('a');
    await page.wait(5_000);
    page.lookout.follow(null);
    page.lookout.follow('a');
    await page.wait(5_000);
    expect(page.asked).toHaveLength(1);
    expect(page.lookout.now).toEqual(ADA);
    page.lookout.follow(null);
    await page.wait(30 * MINUTE);
    expect(page.asked).toHaveLength(1);
    page.lookout.follow('a');
    expect(page.lookout.now).toBeNull();
    expect(page.asked).toHaveLength(2);
  });

  it('whoever comes out of the building does not see themselves in its window', async () => {
    const page = new Page();
    page.lookout.follow('a');
    await page.wait(1000);
    page.lookout.follow(null);
    await page.wait(5 * MINUTE);
    page.lookout.left();
    page.lookout.follow('a');
    expect(page.lookout.now).toBeNull();
    await page.wait(GLANCE.sharedMs);
    expect(page.asked).toHaveLength(1);
    await page.wait(GLANCE.leftMs - GLANCE.sharedMs);
    expect(page.asked).toHaveLength(2);
  });

  it('a short visit does not leave the windows empty for a minute', async () => {
    const page = new Page();
    page.lookout.follow('a');
    await page.wait(10_000);
    page.lookout.follow(null);
    await page.wait(10_000);
    page.lookout.left();
    page.lookout.follow('a');
    await page.wait(GLANCE.leftMs);
    expect(page.lookout.now).toEqual(ADA);
  });

  it('another building is asked about at once, and the late answer of the one before is not taken for its own', async () => {
    const page = new Page();
    let late = (_: Seen): void => {};
    page.answer = () => new Promise((resolve) => (late = resolve));
    page.lookout.follow('a');
    const first = late;
    page.answer = async () => null;
    page.lookout.follow('b');
    first(ADA);
    await settled();
    expect(page.asked.map((q) => q.building)).toEqual(['a', 'b']);
    expect(page.lookout.now).toBeNull();
  });

  it('never has two questions on the way', async () => {
    const page = new Page();
    page.answer = () => new Promise(() => {});
    page.lookout.follow('a');
    await page.wait(MINUTE * 2);
    page.see(false);
    page.see(true);
    page.lookout.stirred();
    expect(page.asked).toHaveLength(1);
  });

  it('a server that cannot be reached shows nobody, and is asked again no sooner than any other', async () => {
    const page = new Page();
    page.lookout.follow('a');
    await page.wait(1000);
    page.answer = async () => { throw new Error('offline'); };
    await page.wait(MINUTE);
    expect(page.lookout.now).toBeNull();
    expect(page.asked).toHaveLength(2);
    await page.wait(3 * MINUTE);
    expect(page.asked).toHaveLength(5);
  });

  it('a building that is no more is not asked about again', async () => {
    const page = new Page();
    page.answer = async () => 'gone';
    page.lookout.follow('a');
    await page.wait(5 * MINUTE);
    page.see(true);
    page.lookout.follow(null);
    page.lookout.follow('a');
    expect(page.asked).toHaveLength(1);
    expect(page.waiting).toBe(0);
  });
});
