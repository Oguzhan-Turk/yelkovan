import { h } from './dom';

/**
 * Asks before something that cannot be undone. Yellow is the way on everywhere in the game, so it never says
 * "never mind": `main` is the answer that takes it, `no` where that means to stay and play, `yes` where one has come
 * for just that. Without it nothing is yellow: what is lost for good is red, and backing out is quiet.
 */
export function confirmDialog({ title, text, yes, no, main, signs, onYes }: {
  readonly title: string;
  readonly text: string;
  readonly yes: string;
  readonly no: string;
  readonly main?: 'yes' | 'no';
  /** Pictures on the two answers. */
  readonly signs?: { readonly yes: Node; readonly no: Node };
  readonly onYes: () => void;
}): void {
  const dialog = h('dialog', { class: 'sheet', 'aria-label': title });
  dialog.addEventListener('close', () => dialog.remove());
  dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
  const confirm = h('button', { type: 'button', class: `gbtn gbtn--${main === 'yes' ? 'primary' : main === 'no' ? 'quiet' : 'danger'}` }, ...(signs ? [signs.yes] : []), yes);
  const cancel = h('button', { type: 'button', class: `gbtn gbtn--${main === 'no' ? 'primary' : 'quiet'}` }, ...(signs ? [signs.no] : []), no);
  confirm.addEventListener('click', () => {
    dialog.close();
    onYes();
  });
  cancel.addEventListener('click', () => dialog.close());
  dialog.append(h('div', { class: 'sheet__body' }, h('h2', { class: 'sheet__title' }, title), h('p', {}, text), h('div', { class: 'sheet__row' }, confirm, cancel)));
  document.body.append(dialog);
  dialog.showModal();
  cancel.focus();
}
