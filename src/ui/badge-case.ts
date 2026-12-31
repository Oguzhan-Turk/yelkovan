import { partsFrom } from '../meta/wardrobe';
import { HOME_SECRETS } from '../content/home-secrets';
import { HOME_SECRET_IDS } from '../meta/home-secrets';
import { badgeLabel, badgesOnShow, type EarnedBadge } from '../meta/badges';
import { createBadgeArt } from './badge-art';
import { h } from './dom';

/** Which badge an arrow key leads to; null for keys that do not move. `columns` as laid out right now. */
export function moveInCase(key: string, index: number, columns: number, count: number): number | null {
  const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -columns, ArrowDown: columns }[key];
  if (key === 'Home') return 0;
  if (key === 'End') return count - 1;
  if (step === undefined) return null;
  const next = index + step;
  return next >= 0 && next < count ? next : index;
}

/**
 * The trophy cabinet: every badge as an emblem, locked ones as silhouettes. Tapping or
 * focusing one tells about it below. One tab stop; the arrow keys move inside.
 */
export function badgeCase(owned: readonly string[], withTeam = false, secrets = 0): HTMLElement {
  const badges = badgesOnShow(owned, withTeam);
  const name = h('strong');
  const about = h('span');
  const story = h('p', { class: 'case__story', role: 'status' }, name, about);

  const buttons = badges.map((badge, i) => {
    const { id } = badge;
    const locked = !owned.includes(id);
    const { name: title } = badgeLabel(badge, locked);
    return h(
      'button',
      { type: 'button', class: 'case__pin', tabindex: i === 0 ? '0' : '-1', 'aria-pressed': 'false' },
      createBadgeArt(document, id, { locked, size: 64, title: locked ? `${title}, kilitli` : title }),
    );
  });

  function show(index: number): void {
    const badge = badges[index]!;
    buttons.forEach((button, i) => {
      button.tabIndex = i === index ? 0 : -1;
      button.setAttribute('aria-pressed', String(i === index));
    });
    const locked = !owned.includes(badge.id);
    const { name: title, hint } = badgeLabel(badge, locked);
    name.textContent = title;
    about.textContent = locked ? hint : `Kazanıldı. ${hint}`;
  }

  buttons.forEach((button, i) => {
    button.addEventListener('focus', () => show(i));
    // Safari does not focus a button that is clicked
    button.addEventListener('click', () => show(i));
    button.addEventListener('keydown', (e) => {
      const top = buttons[0]!.offsetTop;
      const columns = buttons.filter((b) => b.offsetTop === top).length;
      const next = moveInCase(e.key, i, columns, buttons.length);
      if (next === null) return;
      e.preventDefault();
      buttons[next]!.focus();
    });
  });
  about.textContent = 'Bir rozete dokun, hikâyesini gör.';
  return h('div', { class: 'case' }, h('div', { class: 'case__shelf', role: 'group', 'aria-label': 'Rozetler' }, ...buttons), story, h('p', { class: 'case__secrets' }, secretsLine(secrets)));
}

/** How many of the secrets behind the menu have been found. */
export const secretsLine = (found: number): string => HOME_SECRETS.count.replace('{n}', String(found)).replace('{all}', String(HOME_SECRET_IDS.length));

/** Badges earned just now, each with its emblem catching the light once, and what they bring to wear. */
export function newBadgeRow(badges: readonly EarnedBadge[]): HTMLElement[] {
  if (badges.length === 0) return [];
  const parts = partsFrom(badges.map((b) => b.id));
  return [
    h(
      'section',
      { class: 'new-badges', 'aria-label': 'Yeni rozetler' },
      h('h2', {}, badges.length > 1 ? 'Yeni rozetler' : 'Yeni rozet'),
      h(
        'ul',
        {},
        ...badges.map((b, i) =>
          h('li', { style: `--turn: ${Math.min(i, 8)}` }, createBadgeArt(document, b.id, { fresh: true, size: 60 }), h('span', {}, b.name))),
      ),
      ...(parts.length ? [h('p', { class: 'new-badges__part' }, `Dolabına yeni parça: ${parts.map((p) => p.name).join(', ')}`)] : []),
    ),
  ];
}

const NOTE_MS = 6000;
/** More than these at once are shown smaller. */
const FEW = 3;
/** News of badges over a menu. It passes by itself, and nothing has to be pressed. */
export function showBadgeNote(page: HTMLElement, earned: readonly EarnedBadge[]): void {
  if (earned.length === 0) return;
  const note = h('div', { class: `secret-badge${earned.length > FEW ? ' secret-badge--many' : ''}`, role: 'status' }, ...newBadgeRow(earned));
  page.append(note);
  setTimeout(() => note.remove(), NOTE_MS);
}

/** Emblems as pictures for the canvas. One that cannot be loaded is left out. */
export async function loadEmblems(ids: readonly string[], size: number): Promise<HTMLImageElement[]> {
  const images = await Promise.all(
    ids.map(async (id) => {
      const svg = new XMLSerializer().serializeToString(createBadgeArt(document, id, { size }));
      const image = new Image();
      image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
      try {
        await image.decode();
        return [image];
      } catch {
        return [];
      }
    }),
  );
  return images.flat();
}
