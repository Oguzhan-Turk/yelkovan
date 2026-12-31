import { vi } from 'vitest';

/** Test helper: as much of a document as the screens need, so their markup can be checked without a browser. */
export class FakeElement extends EventTarget {
  readonly attrs = new Map<string, string>();
  children: (FakeElement | string)[] = [];
  parent: FakeElement | null = null;
  hidden = false;
  inert = false;
  value = '';
  tabIndex = 0;
  offsetTop = 0;
  innerHTML = '';
  readonly isConnected = true;
  disabled = false;
  checked = false;
  readOnly = false;
  type = '';
  title = '';
  clientWidth = 0;
  clientHeight = 0;
  offsetWidth = 0;
  width = 0;
  height = 0;
  readonly style: Record<string, unknown> = { setProperty: () => {} };
  readonly dataset: Record<string, string> = {};
  readonly classList = {
    add: (...names: string[]) => this.setClasses([...this.classes, ...names]),
    remove: (...names: string[]) => this.setClasses(this.classes.filter((c) => !names.includes(c))),
    toggle: (name: string, on = !this.classes.includes(name)) => this.setClasses([...this.classes.filter((c) => c !== name), ...(on ? [name] : [])]),
    contains: (name: string) => this.classes.includes(name),
  };

  constructor(readonly tag: string, private readonly page: FakePage) { super(); }

  get classes(): string[] { return (this.attrs.get('class') ?? '').split(' ').filter(Boolean); }
  private setClasses(names: string[]): void { this.attrs.set('class', [...new Set(names)].join(' ')); }
  setAttribute(name: string, value: string): void {
    this.attrs.set(name, value);
    if (name === 'hidden' || name === 'disabled') this[name] = true;
    if (name === 'value' || name === 'type') this[name] = value;
  }
  removeAttribute(name: string): void { this.attrs.delete(name); }
  get firstElementChild(): FakeElement | null { return this.children.find((c): c is FakeElement => typeof c !== 'string') ?? null; }
  get parentElement(): FakeElement | null { return this.parent; }
  get lastElementChild(): FakeElement | null { return this.children.filter((c) => typeof c !== 'string').at(-1) ?? null; }
  remove(): void { if (this.parent) this.parent.children = this.parent.children.filter((c) => c !== this); }
  select(): void {}
  replaceWith(...nodes: (FakeElement | string)[]): void {
    const { parent } = this;
    if (!parent) return;
    for (const n of nodes) if (n instanceof FakeElement) n.parent = parent;
    parent.children = parent.children.flatMap((c) => (c === this ? nodes : [c]));
  }
  scrollIntoView(): void { this.page.scrolledTo = this; }
  /** Whether the browser would show a ring around it now; nothing else can be asked. */
  focusRing = false;
  matches(selector: string): boolean { return selector === ':focus-visible' && this.focusRing; }
  getBoundingClientRect() { return { left: 0, top: 0, x: 0, y: 0, width: 100, height: 100 }; }
  getAttribute(name: string): string | null { return this.attrs.get(name) ?? null; }
  append(...nodes: (FakeElement | string)[]): void {
    for (const n of nodes) if (n instanceof FakeElement) n.parent = this;
    this.children.push(...nodes);
  }
  prepend(...nodes: (FakeElement | string)[]): void {
    const rest = this.children;
    this.children = [];
    this.append(...nodes, ...rest);
  }
  replaceChildren(...nodes: (FakeElement | string)[]): void {
    this.children = [];
    this.append(...nodes);
  }
  get textContent(): string { return this.children.map((c) => (typeof c === 'string' ? c : c.textContent)).join(''); }
  set textContent(text: string) { this.children = [text]; }
  getContext(): null { return null; }
  focus(): void { this.page.activeElement = this; }
  blur(): void { if (this.page.activeElement === this) this.page.activeElement = null; }
  showModal(): void {}
  close(): void { this.dispatchEvent(new Event('close')); }
  requestSubmit(): void { this.dispatchEvent(new Event('submit', { cancelable: true })); }
  /** Only a single class. */
  querySelector(selector: string): FakeElement | null { return this.byClass(selector.slice(1))[0] ?? null; }
  /** Only plain tag names. */
  closest(selector: string): FakeElement | null {
    return selector.split(',').some((s) => s.trim() === this.tag) ? this : (this.parent?.closest(selector) ?? null);
  }

  // --- For the tests
  get isHidden(): boolean { return this.hidden || (this.parent?.isHidden ?? false); }
  all(): FakeElement[] { return [this, ...this.children.flatMap((c) => (typeof c === 'string' ? [] : c.all()))]; }
  byClass(name: string): FakeElement[] { return this.all().filter((e) => e.classes.includes(name)); }
  byTag(tag: string): FakeElement[] { return this.all().filter((e) => e.tag === tag); }
  click(): void { this.dispatchEvent(new Event('click')); }
}

export interface FakePage {
  activeElement: FakeElement | null;
  /** What was last brought into view. */
  scrolledTo?: FakeElement;
  readonly root: FakeElement;
  /** Where dialogs go. */
  readonly body: FakeElement;
  /** Presses a key where the focus is. Tells whether the page keeps the browser from acting on it. */
  key(key: string, code?: string): boolean;
  /** Lets go of it. */
  release(key: string, code?: string): void;
  /** Any other event of the window. */
  send(event: Event): void;
  /** The tab goes to the background, or comes back. */
  setVisible(visible: boolean): void;
  /** Clicks the button with this label; fails if it is not there. */
  press(label: string): void;
}

/** Puts a fake page in place of the globals. Motion is off, so everything is there at once. Undo with vi.unstubAllGlobals(). */
export function fakePage(): FakePage {
  const events = new EventTarget();
  const documentEvents = new EventTarget();
  function send(type: string, key: string, code: string): boolean {
    const e = Object.assign(new Event(type, { cancelable: true }), { key, code });
    Object.defineProperty(e, 'target', { value: page.activeElement });
    return !events.dispatchEvent(e);
  }
  const page: FakePage = {
    activeElement: null,
    root: null as never,
    body: null as never,
    key: (key, code = '') => send('keydown', key, code),
    release: (key, code = '') => void send('keyup', key, code),
    send: (event) => void events.dispatchEvent(event),
    setVisible(visible) {
      Object.assign(document, { hidden: !visible });
      documentEvents.dispatchEvent(new Event('visibilitychange'));
    },
    press(label) {
      const button = page.root.byTag('button').find((b) => b.textContent === label && !b.isHidden);
      if (!button) throw new Error(`No button "${label}" in: ${page.root.textContent}`);
      button.click();
    },
  };
  Object.assign(page, { root: new FakeElement('div', page), body: new FakeElement('body', page) });
  const create = (tag: string) => new FakeElement(tag, page);
  vi.stubGlobal('document', {
    createElement: create, createElementNS: (_: string, tag: string) => create(tag), querySelector: () => null, hidden: false, body: page.body,
    get activeElement() { return page.activeElement; },
    documentElement: create('html'), head: create('head'),
    addEventListener: documentEvents.addEventListener.bind(documentEvents), dispatchEvent: documentEvents.dispatchEvent.bind(documentEvents),
  });
  vi.stubGlobal('HTMLInputElement', class { static [Symbol.hasInstance](e: unknown): boolean { return e instanceof FakeElement && e.tag === 'input'; } });
  vi.stubGlobal('Element', FakeElement);
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('reduced-motion'), addEventListener: () => {} }));
  vi.stubGlobal('window', {
    addEventListener: events.addEventListener.bind(events), dispatchEvent: events.dispatchEvent.bind(events), scrollTo: () => {}, devicePixelRatio: 1,
    setTimeout: (...args: Parameters<typeof setTimeout>) => setTimeout(...args),
    clearTimeout: (id: ReturnType<typeof setTimeout>) => clearTimeout(id),
    setInterval: (...args: Parameters<typeof setInterval>) => setInterval(...args),
  });
  return page;
}

/** Frames that come only when asked for, on fake timers. As in a browser, none come to a hidden page. */
export function fakeFrames(): { run(seconds: number): void } {
  let waiting = new Map<number, FrameRequestCallback>();
  let lastId = 0;
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    waiting.set(++lastId, callback);
    return lastId;
  });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => waiting.delete(id));
  vi.stubGlobal('ResizeObserver', class { observe(): void {} disconnect(): void {} });
  return {
    run(seconds) {
      for (let left = Math.round(seconds * 50); left > 0; left--) {
        vi.advanceTimersByTime(20);
        if (document.hidden) continue;
        const due = waiting;
        waiting = new Map();
        for (const callback of due.values()) callback(performance.now());
      }
    },
  };
}
