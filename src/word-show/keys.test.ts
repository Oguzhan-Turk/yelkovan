import { describe, expect, it } from 'vitest';
import { findKeys, type Keys, type Locks, type Shelf } from './keys';

const shelf = (from: Record<string, string> = {}): Shelf & { readonly all: Record<string, string> } => {
  const all = { ...from };
  return { all, getItem: (k) => all[k] ?? null, setItem: (k, v) => { all[k] = v; } };
};

/** One browser: what it keeps, who holds what, and its tabs. */
function browser() {
  const kept = shelf();
  const held = new Map<string, object>();
  const queue = new Map<string, (() => void)[]>();
  const locksOf = (tab: object): Locks => ({
    request(name, { ifAvailable, signal }, hold) {
      const take = (): void => { held.set(name, tab); void hold({}); };
      if (!held.has(name)) { take(); return new Promise(() => {}); }
      if (ifAvailable) { void hold(null); return Promise.resolve(); }
      return new Promise((_, no) => {
        queue.set(name, [...(queue.get(name) ?? []), take]);
        signal!.addEventListener('abort', () => { queue.set(name, queue.get(name)!.filter((t) => t !== take)); no(new Error('gave up')); });
      });
    },
  });
  /** What patient ones wait for is given up as soon as the test says so. */
  let giveUp = new AbortController();
  const open = async (options: { trial?: string; room?: string; own?: ReturnType<typeof shelf>; locks?: false; fresh?: string } = {}) => {
    const own = options.own ?? shelf();
    const tab = {};
    const keys: Keys = await findKeys({
      room: options.room ?? 'r', trial: options.trial ?? '', tab: () => own, browser: () => kept,
      locks: options.locks === false ? undefined : locksOf(tab), within: () => giveUp.signal,
    });
    const came = keys.get();
    // The room knows them, or gives a new key
    keys.set(came ?? options.fresh ?? 'new');
    return {
      came, own, keys,
      close(): void {
        for (const [name, by] of [...held]) if (by === tab) { held.delete(name); queue.get(name)?.shift()?.(); }
      },
    };
  };
  return { open, kept, giveUp: () => { giveUp.abort(); giveUp = new AbortController(); } };
}

describe('who a tab was', () => {
  it('is nobody at first', async () => {
    expect((await browser().open()).came).toBeNull();
  });

  it('is the same after a reload, also when the old page lets go a moment later', async () => {
    const b = browser();
    const first = await b.open({ fresh: 'one' });
    const again = b.open({ own: first.own });
    first.close();
    expect((await again).came).toBe('one');
  });

  it('is the same after it was closed and the address opened again', async () => {
    const b = browser();
    (await b.open({ fresh: 'one' })).close();
    expect((await b.open()).came).toBe('one');
    expect((await b.open({ room: 'another' })).came).toBeNull();
  });

  it('is somebody new beside a living tab, and a duplicated one too', async () => {
    const b = browser();
    const first = await b.open({ fresh: 'one' });
    expect((await b.open({ fresh: 'two' })).came).toBeNull();
    const twin = b.open({ own: shelf(first.own.all), fresh: 'three' });
    await Promise.resolve();
    b.giveUp();
    expect((await twin).came).toBeNull();
    // The first comes back as the first, whoever came after
    first.close();
    expect((await b.open()).came).toBe('one');
  });

  it('two tabs that are closed come back as two', async () => {
    const b = browser();
    const tabs = [await b.open({ fresh: 'one' }), await b.open({ fresh: 'two' })];
    for (const t of tabs) t.close();
    const back = await Promise.all([b.open(), b.open()]);
    expect(back.map((t) => t.came).sort()).toEqual(['one', 'two']);
  });

  it('keeps the names of the address apart from the profile and from one another', async () => {
    const b = browser();
    (await b.open({ fresh: 'mine' })).close();
    const naz = await b.open({ trial: 'Naz', fresh: 'naz' });
    expect(naz.came).toBeNull();
    naz.close();
    expect((await b.open({ trial: 'Can', fresh: 'can' })).came).toBeNull();
    expect((await b.open({ trial: 'Naz' })).came).toBe('naz');
    expect((await b.open()).came).toBe('mine');
    // The same tab under another name is somebody else
    expect((await b.open({ own: naz.own, trial: 'Ece' })).came).toBeNull();
  });

  it('forgets a key that the room has not known', async () => {
    const b = browser();
    const first = await b.open({ fresh: 'one' });
    first.keys.set('other');
    first.close();
    expect((await b.open()).came).toBe('other');
    expect(JSON.stringify(b.kept.all)).not.toContain('"one"');
  });

  it('without locks only a reload brings one back, and broken storage nobody', async () => {
    const b = browser();
    const first = await b.open({ fresh: 'one', locks: false });
    expect((await b.open({ locks: false })).came).toBeNull();
    expect((await b.open({ own: first.own, locks: false })).came).toBe('one');
    const forbidden = (): Shelf => { throw new Error('no storage'); };
    const keys = await findKeys({ room: 'r', trial: '', tab: forbidden, browser: forbidden, locks: undefined });
    keys.set('k');
    expect(keys.get()).toBe('k');
    expect((await b.open({ own: shelf({ 'nobetci.word.keys': '{"a":1}' }), locks: false })).came).toBeNull();
  });
});
