import './gazette.css';
import { GAZETTE_UI, TABLE_COLUMNS } from '../../content/gazette';
import { besides, tableText, type Gazette, type GazetteStory, type Headline } from '../../team/gazette';
import { h } from '../dom';
import { keepSharp } from '../sharp-canvas';
import { copyText } from '../storage';
import { drawGazettePicture, renderGazette, type RooftopState } from '../team-art';
import { gear } from './names';
import { download } from './print';

const FILE = 'nobet-postasi.png';

/** The front page in a window: to read, to save as a picture, and with a table to take along. */
export function openGazette({ page, roof, onClose }: {
  readonly page: Gazette;
  /** The team photo; its date and result go on the page and under the table. */
  readonly roof: RooftopState;
  readonly onClose: () => void;
}): { readonly close: () => void } {
  const picture = h('canvas', { class: 'gazette__picture', role: 'img', 'aria-label': 'Ekip fotoğrafı' });
  const { beside, below } = besides(page);
  const paper = h(
    'article',
    { class: 'gazette', tabindex: '0', 'aria-labelledby': 'gazette-name' },
    h('header', { class: 'gazette__top' },
      h('h2', { class: 'gazette__name', id: 'gazette-name' }, page.name),
      h('p', { class: 'gazette__line' }, h('b', {}, page.issue), h('i', {}, page.motto), h('b', {}, roof.date))),
    h('section', { class: 'gazette__lead' }, h('h3', {}, page.lead.head), h('p', {}, page.lead.sub)),
    picture,
    ...(beside.length > 0 ? [h('div', { class: 'gazette__stories' }, ...beside.map(story))] : []),
    ...(page.stories.length > 0 ? [awards(page.stories)] : []),
    table(page),
    h('footer', { class: 'gazette__small' }, ...below.map(({ head, sub }) => `${head}. ${sub}`).concat(page.fillers).map((text) => h('p', {}, text))),
  );

  const status = h('p', { class: 'sheet__status', role: 'status' });
  const button = (label: string, action: () => void): HTMLButtonElement => {
    const b = h('button', { type: 'button', class: 'gbtn gbtn--small' }, label);
    b.addEventListener('click', action);
    return b;
  };
  const close = h('button', { type: 'button', class: 'gbtn gbtn--small gbtn--quiet gazette__close', 'aria-label': 'Kapat' }, '×');
  close.addEventListener('click', () => dialog.close());
  /** Only when the clipboard is out of reach. */
  const byHand = h('textarea', { class: 'gazette__text', readonly: true, 'aria-label': GAZETTE_UI.table, rows: '5' });
  byHand.hidden = true;
  const dialog = h(
    'dialog', { class: 'sheet gazette-window', 'aria-labelledby': 'gazette-name' },
    paper,
    h('div', { class: 'gazette__bar' }, button(GAZETTE_UI.download, () => void save()), button(GAZETTE_UI.copyTable, () => void copy()), close, status, byHand),
  );

  async function save(): Promise<void> {
    const print = document.createElement('canvas');
    renderGazette(print, page, roof);
    const blob = await new Promise<Blob | null>((done) => print.toBlob(done, 'image/png'));
    if (blob) download(blob, FILE);
    status.textContent = blob ? 'İndirildi. Ekip sohbetine çok yakışır.' : GAZETTE_UI.failed;
  }

  async function copy(): Promise<void> {
    const text = tableText(page, roof.date, roof.result);
    const copied = await copyText(text, dialog);
    status.textContent = copied ? GAZETTE_UI.copied : GAZETTE_UI.noClipboard;
    byHand.hidden = copied;
    if (copied) return;
    byHand.value = text;
    byHand.focus();
    byHand.select();
  }

  dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
  dialog.addEventListener('close', () => {
    dialog.remove();
    onClose();
  });
  document.body.append(dialog);
  dialog.showModal();
  // The arrow keys scroll what has the focus.
  paper.focus({ preventScroll: true });
  keepSharp(picture, (ctx, width) => drawGazettePicture(ctx, roof, width));
  return { close: () => dialog.close() };
}

const story = ({ head, sub }: Headline): HTMLElement => h('section', {}, h('h3', {}, head), h('p', {}, sub));

function awards(stories: readonly GazetteStory[]): HTMLElement {
  return h('section', { class: 'gazette__awards' },
    h('h3', {}, GAZETTE_UI.awards),
    h('ul', {}, ...stories.map(({ award, name }) => h('li', {}, h('strong', {}, award), ' ', h('span', {}, name)))));
}

function table({ table: rows }: Gazette): HTMLElement {
  return h('table', { class: 'gazette__table' },
    h('caption', {}, GAZETTE_UI.table),
    h('thead', {}, h('tr', {}, ...TABLE_COLUMNS.map((name) => h('th', { scope: 'col' }, h('span', {}, name))))),
    h('tbody', {}, ...rows.map(({ home, cells, bot }, i) =>
      h('tr', { class: [home === null ? 'is-cat' : '', rows[i - 1]?.home === home ? '' : 'is-first'].filter(Boolean).join(' ') },
        ...cells.map((text, column) => (column === 0 ? h('th', { scope: 'row' }, text, ...(bot ? [gear()] : [])) : h('td', {}, text)))))));
}
