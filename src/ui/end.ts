import type { Game } from '../engine';
import { ACTION_INFO } from './actions';
import { h } from './dom';
import { formatClock, formatScore, formatUptime, shareText } from './format';
import { copyText } from './storage';

/** Buttons ignore input this long, so frantic last taps do not skip the result. */
const ARM_DELAY_MS = 600;

export function showEnd(
  root: HTMLElement,
  game: Game,
  best: { score: number; isNew: boolean },
  onRestart: () => void,
): void {
  const won = game.status === 'won';
  const worst = game.worstCategory;
  const shownAt = performance.now();
  const armed = () => performance.now() - shownAt > ARM_DELAY_MS;

  const title = h('h1', { tabindex: '-1' }, won ? 'Nöbeti devrettin' : 'SLA ihlali — postmortem yazılıyor');
  const subtitle = won
    ? 'Güneş doğdu, servisler ayakta. Kahveyi hak ettin.'
    : "Error budget bitti. Action item'lar sana assign edildi.";

  const stat = (label: string, value: string, extra = '') =>
    h('div', { class: `stat ${extra}` }, h('dt', {}, label), h('dd', { class: 'num' }, value));

  const share = shareText(game);
  const copyLabel = h('span', { 'aria-live': 'polite' }, 'Skoru kopyala');
  const copy = h('button', { type: 'button', class: 'btn' }, copyLabel);
  const fallback = h('textarea', {
    class: 'share-fallback num',
    readonly: true,
    hidden: true,
    rows: '4',
    'aria-label': 'Paylaşım metni',
  });
  copy.addEventListener('click', async () => {
    if (!armed()) return;
    if (await copyText(share)) {
      copyLabel.textContent = 'Kopyalandı';
      setTimeout(() => (copyLabel.textContent = 'Skoru kopyala'), 2000);
    } else {
      // Last resort: show the text so it can be copied by hand.
      fallback.value = share;
      fallback.hidden = false;
      fallback.select();
      copyLabel.textContent = 'Elle kopyala';
    }
  });

  const again = h('button', { type: 'button', class: 'btn btn--primary' }, 'Tekrar');
  again.addEventListener('click', () => {
    if (armed()) onRestart();
  });

  root.replaceChildren(
    h(
      'main',
      { class: `screen end ${won ? 'end--won' : 'end--lost'}` },
      h('header', {}, title, h('p', { class: 'end__subtitle' }, subtitle)),
      h(
        'dl',
        { class: 'stats' },
        stat('Puan', formatScore(game.score), 'stat--main'),
        stat('Çözülen incident', String(game.resolved)),
        stat('Ulaşılan saat', formatClock(game.clockMinutes)),
        stat('Kalan uptime', formatUptime(game.uptime)),
      ),
      h(
        'p',
        { class: 'end__worst' },
        ...(worst
          ? [
              'En çok yanıldığın kategori: ',
              h('strong', {}, ACTION_INFO[worst.action].label),
              ` (${worst.count}). ${ACTION_INFO[worst.action].when}`,
            ]
          : ['Tek hata yok. Bu kadar temiz bir nöbet audit gerektirir.']),
      ),
      ...(best.score > 0
        ? [
            h(
              'p',
              { class: 'end__best num' },
              best.isNew ? 'Yeni en iyi skor' : `En iyi skor: ${formatScore(best.score)}`,
            ),
          ]
        : []),
      h('footer', { class: 'end__cta' }, copy, again),
      fallback,
    ),
  );
  title.focus({ preventScroll: true });
}
