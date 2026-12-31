import './house.css';
import { BUILDING } from '../../content/building';
import { TEAM_BOTS } from '../../content/team-bots';
import { GAZETTE_UI } from '../../content/gazette';
import { dateOf } from '../../meta/daily';
import type { ClientMessage, Photo, Row, ServerMessage } from '../../team/protocol';
import { BY_SCORE, cellsOf, seasonText, sorted, type Sorting } from '../../team/season-text';
import { confirmDialog } from '../confirm';
import { h } from '../dom';
import { copyText } from '../storage';
import { keepSharp } from '../sharp-canvas';
import { PHOTO, drawRooftop } from '../team-art';
import { Windows, type Pane } from '../window';
import { roofLabel, rooftopOf } from './end-view';
import type { TeamModel } from './model';
import { hasWall, hasWords, wallText, freshest, type Seen } from './wall';
import { pastWall, pinBoard, wallColumns, wallTable } from './wall-view';

type Name = 'season' | 'book' | 'photo' | 'owner' | 'merge' | 'pass';

const fill = (text: string, values: Readonly<Record<string, string | number>>): string => text.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? ''));
export const seasonName = (n: number): string => fill(BUILDING.season.title, { n });
export const photoName = ({ round }: Photo): string => fill(BUILDING.room.photo, { n: round });

/**
 * The windows behind the things in the lobby: the season's table, the guest book, a photo, and
 * what only the owner of the building may do. The long lists are asked for when one is opened.
 */
export function createHouseWindows({ model, send, today, seen }: {
  readonly model: TeamModel;
  readonly send: (message: ClientMessage) => void;
  /** Number of the day, for the date under a copied table. */
  readonly today: () => number;
  /** Which change of a title this browser has seen. */
  readonly seen?: Seen;
}) {
  const { season: words, owner, room } = BUILDING;
  let photo: Photo | null = null;
  let isOpen: Name | null = null;
  /** The name pressed in the guest book, not said yet. */
  let picked: number | null = null;
  /** Which of the two sheets of titles is in front. */
  const pinned = { on: 0 };
  /** By season: how its table stands. It stays that way when new numbers come in. */
  const sortings = new Map<number, Sorting>();

  const button = (label: string, action: () => void, className = 'gbtn'): HTMLButtonElement => {
    const b = h('button', { type: 'button', class: className }, label);
    b.addEventListener('click', action);
    return b;
  };

  // --- The season -----------------------------------------------------------------------

  function tableOf(rows: readonly Row[], n: number, me: number | null): HTMLElement {
    const body = h('tbody');
    const heads = words.columns.map((name, column) => {
      const press = button(name, () => {
        const { column: by, down } = sortings.get(n) ?? BY_SCORE;
        // Numbers begin with the most, names with A; the same again turns it round
        sortings.set(n, { column, down: by === column ? !down : column > 0 });
        show();
      }, 'standings__sort');
      return h('th', { scope: 'col' }, press);
    });
    const show = (): void => {
      const by = sortings.get(n) ?? BY_SCORE;
      heads.forEach((head, i) => (i === by.column ? head.setAttribute('aria-sort', by.down ? 'descending' : 'ascending') : head.removeAttribute('aria-sort')));
      body.replaceChildren(...sorted(rows, by).map((row) =>
        h('tr', row[0] === me ? { class: 'is-me' } : {}, ...cellsOf(row).map((value, i) => (i === 0 ? h('th', { scope: 'row' }, String(value)) : h('td', { class: 'num' }, String(value)))))));
    };
    show();
    return h('div', { class: 'standings', tabindex: '0', role: 'region', 'aria-label': `${room.board}, ${seasonName(n)}` }, h('table', {}, h('thead', {}, h('tr', {}, ...heads)), body));
  }

  /** The button that copies a table, and what became of it. */
  function copyRow(textOf: () => string, ...more: Node[]): HTMLElement {
    const status = h('p', { class: 'sheet__status', role: 'status' });
    /** Only when the clipboard is out of reach. */
    const byHand = h('textarea', { class: 'standings__text', readonly: true, 'aria-label': room.board, rows: '4', hidden: true });
    const copy = button(words.copy, () => void (async () => {
      const text = textOf();
      const done = await copyText(text, copy.closest('dialog') ?? document.body);
      status.textContent = done ? words.copied : GAZETTE_UI.noClipboard;
      byHand.hidden = done;
      if (done) return;
      byHand.value = text;
      byHand.focus();
      byHand.select();
    })(), 'gbtn gbtn--small');
    return h('div', { class: 'standings__foot' }, h('div', { class: 'standings__row' }, copy, ...more), status, byHand);
  }

  /** Nobody but co-workers around. */
  function isAlone(): boolean {
    const { players } = model;
    return players.some((p) => p.bot) && players.filter((p) => !p.bot).length === 1;
  }

  const nightText = (rows: readonly Row[], n: number, date: string) => (): string => seasonText(sorted(rows, sortings.get(n) ?? BY_SCORE), model.building ?? '', n, date);

  function seasonPane(): Pane {
    const { season, house } = model;
    const n = season?.n ?? house?.season ?? 1;
    const title = seasonName(n);
    if (!season) return { title, body: [h('p', { class: 'window__text' }, '…')] };
    const { rows, me, past } = season;
    const close = button(words.close, () => confirmDialog({
      title: fill(words.closeTitle, { n }), text: words.closeText, yes: words.closeYes, no: words.no, onYes: () => send({ t: 'close', n }),
    }), 'gbtn gbtn--small gbtn--danger');
    const ownerMay = house?.mine && house.ripe ? [close] : [];
    const table = hasWords(season) ? season.table! : null;
    // The word game's table takes the place of the night's; the night points stay in it, once there is a night
    const nights = rows.length > 0;
    const left = table
      ? [wallTable(table, me, nights), copyRow(() => wallText(table, wallColumns(nights), `${model.building ?? ''} · ${title}`), ...ownerMay), ...(nights ? [h('p', { class: 'window__text wall__scoring' }, words.scoring)] : [])]
      : [h('p', { class: 'window__text' }, words.scoring), ...(rows.length === 0 ? [h('p', { class: 'slip' }, words.empty)] : [tableOf(rows, n, me), copyRow(nightText(rows, n, dateOf(today())), ...ownerMay)])];
    const notes = [
      // Whoever has just played alone looks for their numbers here, and whoever is about to should know
      ...(house?.photos[0]?.solo || isAlone() ? [h('p', { class: 'slip' }, TEAM_BOTS.noSeason)] : []),
      ...(past.length === 0 ? [] : [h('details', { class: 'seasons' }, h('summary', {}, words.past),
        ...past.map((p) => h('section', {}, h('h3', { class: 'window__sub' }, seasonName(p.n)), ...(p.words ? pastWall(p.words) : []), ...(p.rows.length === 0 ? [] : [tableOf(p.rows, p.n, me), copyRow(nightText(p.rows, p.n, ''))]))))]),
    ];
    if (!hasWall(season)) return { title, body: [...left, ...notes] };
    const since = seen?.since(n) ?? 0;
    const latest = freshest(season);
    if (latest) seen?.keep(n, latest.game);
    return { title, body: [h('div', { class: 'wall' }, h('div', { class: 'wall__left' }, ...left), pinBoard(season.titles ?? [], me, since, pinned)), ...notes] };
  }

  // --- The guest book ----------------------------------------------------------------------

  const visits = (name: string, n: number): string => fill(room.bookRow, { ad: name, n });
  /** Once, also when it is in the middle of doing it. */
  const flare = (lamp: HTMLElement): void => {
    lamp.classList.remove('is-flare');
    void lamp.offsetWidth;
    lamp.classList.add('is-flare');
  };
  /**
   * Somebody the building does not know presses a name, and then the button that says it. Whoever is in the building lies
   * pale with a lamp beside the name. `refused`: the last press could not be, and the button says so by shaking.
   */
  function askingPane(names: NonNullable<Extract<ServerMessage, { t: 'book' }>['names']>, refused: boolean): HTMLElement[] {
    const say = button('', () => { if (picked !== null) send({ t: 'claim', n: picked }); }, `gbtn gbtn--primary guest-say${refused ? ' is-refused' : ''}`);
    const lines = names.map(([n, name, , here]) => {
      const lamp = here ? h('i', { class: 'guest-name__lamp', 'aria-hidden': 'true' }) : null;
      // Not `disabled`: a press on it has to be heard, to be answered by the lamp
      const line = h('button', { type: 'button', class: 'guest-name', ...(here ? { 'aria-disabled': 'true', 'aria-label': fill(BUILDING.wall.here, { ad: name }), title: fill(BUILDING.wall.here, { ad: name }) } : {}) }, name, ...(lamp ? [lamp] : []));
      line.addEventListener('click', () => {
        if (lamp) return flare(lamp);
        picked = n;
        show();
      });
      return [n, name, line, here] as const;
    });
    const show = (): void => {
      const chosen = lines.find(([n]) => n === picked);
      for (const [n, , line] of lines) line.setAttribute('aria-pressed', String(n === picked));
      say.hidden = !chosen;
      say.disabled = chosen?.[3] === true;
      say.textContent = chosen ? fill(BUILDING.wall.me, { ad: chosen[1] }) : '';
    };
    show();
    return [h('h3', { class: 'window__sub' }, BUILDING.wall.who), h('div', { class: 'guest-book guest-book--asking', role: 'group', 'aria-label': BUILDING.wall.who }, ...lines.map(([, , line]) => line)), say];
  }

  function bookPane(): Pane {
    const { book } = model;
    if (!book) return { title: room.book, body: [h('p', { class: 'window__text' }, '…')] };
    if (book.names && book.names.length > 0) {
      // Each refusal draws it anew, also when the list is the same
      const anew = String(model.refusals);
      return { title: room.book, body: askingPane(book.names, book.refused === true), chosen: () => anew };
    }
    const mine = book.claimed;
    const me = book.rows.find(([n]) => n === mine);
    return {
      title: room.book,
      body: [
        h('ul', { class: 'guest-book' }, ...book.rows.map(([n, name, count]) => h('li', n === mine ? { class: 'is-me' } : {}, visits(name, count)))),
        // Pressed this evening, so it can still be given back
        ...(me ? [button(BUILDING.wall.notMe, () => { picked = null; send({ t: 'unclaim' }); }, 'gbtn gbtn--small guest-back')] : []),
      ],
    };
  }

  function photoPane(): Pane | null {
    if (!photo) return null;
    const { day } = photo;
    const roof = rooftopOf(photo, dateOf(day), true);
    const canvas = h('canvas', { class: 'wall-photo', role: 'img', 'aria-label': roofLabel(roof) });
    keepSharp(canvas, (ctx, width) => {
      ctx.scale(width / PHOTO.w, width / PHOTO.w);
      drawRooftop(ctx, { ...roof, calm: true }, 0);
    });
    return { title: photoName(photo), body: [canvas] };
  }

  // --- For the owner -------------------------------------------------------------------------

  function ownerPane(): Pane {
    const others = [...model.people.values()].some((p) => p.id !== model.id && p.here && !p.bot);
    const pass = button(owner.pass, () => open('pass'));
    pass.disabled = !others;
    return {
      title: owner.label,
      body: [
        pass,
        button(owner.merge, () => open('merge')),
        button(owner.remove, () => confirmDialog({
          title: owner.removeTitle, text: owner.removeText, yes: owner.removeYes, no: owner.no, onYes: () => send({ t: 'raze' }),
        }), 'gbtn gbtn--danger'),
        h('p', { class: 'slip' }, owner.keep),
      ],
    };
  }

  /** To somebody who is here: whoever cannot see it would not know. */
  function passPane(): Pane {
    const others = [...model.people.values()].filter((p) => p.id !== model.id && p.here && !p.bot);
    return {
      title: owner.pass,
      body: [h('div', { class: 'window__list' }, ...others.map((p) => button(p.name, () => confirmDialog({
        title: fill(owner.passTitle, { ad: p.name }), text: '', yes: owner.passYes, no: owner.no, main: 'yes',
        onYes: () => {
          windows.close();
          send({ t: 'pass', id: p.id });
        },
      }))))],
    };
  }

  function mergePane(): Pane {
    const rows = model.book?.rows ?? [];
    const names = new Intl.Collator('tr', { numeric: true });
    const options = [...rows].sort((a, b) => names.compare(a[1], b[1]) || a[0] - b[0]);
    const pick = (index: number): HTMLSelectElement => {
      const select = h('select', { class: 'field', 'aria-label': `${owner.merge}, ${index + 1}` }, ...options.map(([n, name, count]) => h('option', { value: String(n) }, visits(name, count))));
      select.value = String(options[Math.min(index, options.length - 1)]?.[0] ?? '');
      select.addEventListener('change', check);
      return select;
    };
    const merge = button(owner.mergeYes, () => {
      const [a, b] = picks.map((select) => options.find(([n]) => String(n) === select.value));
      if (!a || !b || a === b) return;
      confirmDialog({
        title: fill(owner.mergeTitle, { a: a[1], b: b[1] }), text: owner.mergeText, yes: owner.mergeYes, no: owner.no, main: 'yes',
        onYes: () => {
          send({ t: 'merge', a: a[0], b: b[0] });
          open('season');
        },
      });
    }, 'gbtn gbtn--primary');
    function check(): void {
      merge.disabled = options.length < 2 || picks[0]!.value === picks[1]!.value;
    }
    const picks = [pick(0), pick(1)];
    check();
    return { title: owner.merge, body: [...picks, merge] };
  }

  const PANES: Readonly<Record<Name, () => Pane | null>> = { season: seasonPane, book: bookPane, photo: photoPane, owner: ownerPane, merge: mergePane, pass: passPane };
  const windows = new Windows<Name>((name) => PANES[name](), () => { isOpen = null; });

  /** What a window shows that has to come from the room. */
  const ask = (name: Name): void => {
    if (name === 'season') send({ t: 'season' });
    if (name === 'book' || name === 'merge') send({ t: 'book' });
  };

  function open(name: Name): void {
    pinned.on = 0;
    picked = null;
    ask(name);
    windows.open(name);
    isOpen = name;
  }

  return {
    /** Whether the open window asks for the season itself when the building has changed. */
    get asksForSeason(): boolean {
      return isOpen === 'season';
    },
    open,
    openPhoto(which: Photo): void {
      photo = which;
      open('photo');
    },
    /** The building has changed, or a list is here. */
    refresh(what: 'house' | 'list'): void {
      if (isOpen === null) return;
      // Whoever has just handed the building on has nothing more to do in there
      if (!model.house?.mine && (isOpen === 'owner' || isOpen === 'merge' || isOpen === 'pass')) return windows.close();
      if (what === 'house') ask(isOpen);
      if (isOpen !== 'photo') windows.refresh((name) => PANES[name]());
    },
    close(): void {
      isOpen = null;
      windows.close();
    },
  };
}

export type HouseWindows = ReturnType<typeof createHouseWindows>;
