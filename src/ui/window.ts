import { h } from './dom';

export interface Pane {
  readonly title: string;
  readonly body: readonly (Node | string)[];
  /** The choice its controls show right now, which the words do not tell. */
  readonly chosen?: () => string;
}

/**
 * The windows of the menu: one at a time, each known by a name. The menu may be drawn
 * again while one is open; `refresh` then gives the window its new content as well.
 */
export class Windows<Name extends string> {
  private open_: { readonly name: Name; readonly dialog: HTMLDialogElement; pane: Pane; text: string } | null = null;

  /** `after` runs when somebody closes the window, with its name. */
  constructor(private paneOf: (name: Name) => Pane | null, private readonly after: (name: Name) => void) {}

  open(name: Name): void {
    const pane = this.paneOf(name);
    if (!pane) return;
    this.close();
    const dialog = h('dialog', { class: `sheet window window--${name}`, 'aria-labelledby': 'window-title' });
    // A click on the backdrop lands on the dialog element itself.
    dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
    dialog.addEventListener('close', () => {
      dialog.remove();
      if (this.open_?.dialog !== dialog) return;
      this.open_ = null;
      this.after(name);
    });
    this.open_ = { name, dialog, pane, text: this.fill(dialog, pane) };
    document.body.append(dialog);
    dialog.showModal();
  }

  /** Closes what is open without handing the focus back: something else comes now. */
  close(): void {
    const { dialog } = this.open_ ?? {};
    this.open_ = null;
    dialog?.close();
  }

  refresh(paneOf: (name: Name) => Pane | null): void {
    this.paneOf = paneOf;
    // The next screen has taken it away
    if (this.open_ && !this.open_.dialog.isConnected) this.open_ = null;
    if (!this.open_) return;
    const { name, dialog, text, pane: shown } = this.open_;
    const pane = paneOf(name);
    if (!pane) return this.close();
    // Only when it says something new: whoever is typing or reading in there is left alone.
    if (textOf(pane) === text && pane.chosen?.() === shown.chosen?.()) return;
    Object.assign(this.open_, { pane, text: this.fill(dialog, pane) });
  }

  private fill(dialog: HTMLDialogElement, pane: Pane): string {
    const close = h('button', { type: 'button', class: 'gbtn gbtn--quiet window__close', 'aria-label': 'Kapat' }, '×');
    close.addEventListener('click', () => dialog.close());
    dialog.replaceChildren(
      h('header', { class: 'window__head' }, h('h2', { class: 'sheet__title', id: 'window-title' }, pane.title), close),
      h('div', { class: 'window__body' }, ...pane.body),
    );
    return textOf(pane);
  }
}

const textOf = ({ title, body }: Pane): string => [title, ...body.map((n) => (typeof n === 'string' ? n : n.textContent))].join('\n');
