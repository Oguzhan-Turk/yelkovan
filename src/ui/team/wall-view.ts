import { BUILDING } from '../../content/building';
import { WORD_TITLES } from '../../content/word-wall';
import type { PastWords, WallRow, WallTitle } from '../../team/protocol';
import { h } from '../dom';
import { formOf, holders, isPale, runOf, sheets, SHEET_SIZE } from './wall';

/** The two halves of the season's wall (docs/kelime-oyunu.md §11): the table of the word game and the pinned titles. */
const { wall: words } = BUILDING;
const fill = (text: string, values: Readonly<Record<string, string | number>>): string => text.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? ''));

/** The last ten games, the newest to the right: filled for a win, hollow for a defeat, faint where there was none. */
function dots(last: string): HTMLElement {
  const won = [...last].filter((x) => x === '1').length;
  const all = [...'-'.repeat(10 - last.length), ...last];
  return h('span', { class: 'wall-dots', role: 'img', 'aria-label': fill(words.lastTen, { w: won, l: last.length - won }) },
    ...all.map((x) => h('i', { class: x === '1' ? 'is-won' : x === '0' ? 'is-lost' : 'is-none' })));
}

function run(streak: number): HTMLElement {
  const kind = runOf(streak);
  if (!kind) return h('span', { class: 'wall-run' }, '–');
  const n = Math.abs(streak);
  return h('span', { class: 'wall-run', title: fill(streak > 0 ? words.wins : words.losses, { n }) }, h('i', { class: kind === 'flame' ? 'flame' : 'cloud', 'aria-hidden': 'true' }), String(n));
}

/** The columns of the wall: the night points only once there has been a night this season. */
export const wallColumns = (nights: boolean): readonly string[] => (nights ? words.columns : words.columns.slice(0, -1));

export function wallTable(rows: readonly WallRow[], me: number | null, nights: boolean): HTMLElement {
  const [name, ...rest] = wallColumns(nights);
  return h('div', { class: 'standings wall-table', tabindex: '0', role: 'region', 'aria-label': BUILDING.room.board },
    h('table', {},
      h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, name!), ...rest.map((head) => h('th', { scope: 'col' }, head)))),
      h('tbody', {}, ...rows.map((row) => {
        const [n, who, wins, losses, streak, last, score] = row;
        const classes = [n === me ? 'is-me' : '', isPale(row, rows) ? 'is-pale' : ''].filter(Boolean).join(' ');
        return h('tr', classes ? { class: classes } : {}, h('th', { scope: 'row' }, who), h('td', { class: 'wall-form' }, h('strong', {}, String(formOf(row))), dots(last)),
          h('td', { class: 'num' }, String(wins)), h('td', { class: 'num' }, String(losses)), h('td', {}, run(streak)), ...(nights ? [h('td', { class: 'num' }, String(score))] : []));
      }))));
}

function pinnedTitle(t: WallTitle, me: number | null, seen: number): HTMLElement {
  const mine = t.who.some(([n]) => n === me);
  return h('li', { class: mine ? 'pinned is-mine' : 'pinned' },
    h('i', { class: t.game > seen ? 'pinned__pin is-new' : 'pinned__pin', 'aria-hidden': 'true' }),
    h('strong', { class: 'pinned__title' }, WORD_TITLES[t.title].name),
    h('span', { class: 'pinned__who' }, holders(t)),
    h('span', { class: 'pinned__line' }, t.line));
}

/**
 * The titles as sheets of paper on a pin-board. Twelve hang on the first; where there are more, a press on the corner
 * of the one behind brings it forward, and the same corner takes it back.
 */
export function pinBoard(titles: readonly WallTitle[], me: number | null, seen: number, page: { on: number }): HTMLElement {
  const all = sheets(titles);
  const paper = h('ul', { class: 'pins' });
  const corner = h('button', { type: 'button', class: 'pins__corner' });
  const show = (): void => {
    page.on = Math.min(page.on, all.length - 1);
    paper.replaceChildren(...all[page.on]!.map((t) => pinnedTitle(t, me, seen)));
    paper.className = all[page.on]!.length > SHEET_SIZE ? 'pins pins--many' : 'pins';
    paper.scrollTop = 0;
    corner.textContent = page.on === 0 ? `+${titles.length - all[0]!.length}` : '‹';
    corner.setAttribute('aria-label', page.on === 0 ? words.second : words.first);
  };
  show();
  corner.addEventListener('click', () => { page.on = page.on === 0 ? 1 : 0; show(); });
  return h('section', { class: all.length > 1 ? 'board board--two' : 'board', 'aria-label': words.titles },
    titles.length === 0 ? h('i', { class: 'board__pin', 'aria-hidden': 'true' }) : paper,
    ...(all.length > 1 ? [corner] : []));
}

/** What a closed season kept of the word game: who came first, and the titles it ended with. */
export function pastWall({ top, titles }: PastWords): HTMLElement[] {
  const wins = words.columns[2]!;
  return [
    h('ol', { class: 'past-top' }, ...top.map(([name, won]) => h('li', {}, h('strong', {}, name), ` · ${won} ${wins.toLocaleLowerCase('tr')}`))),
    ...(titles.length === 0 ? [] : [h('ul', { class: 'past-titles', 'aria-label': words.titles }, ...titles.map(([title, names]) => h('li', {}, h('strong', {}, WORD_TITLES[title].name), ` ${names.join(' ile ')}`)))]),
  ];
}
