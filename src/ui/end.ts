import type { World } from '../engine';
import { ACTION_INFO } from './actions';
import { h, lockUntilQuiet } from './dom';
import { formatClock, formatScore, formatUptime, shareText } from './format';
import { drawPortrait } from './scene/character';
import { copyText } from './storage';
import { TEAM_INFO } from './teams';

/** Buttons wait for a pause this long, so frantic last taps do not skip the result. */
const QUIET_MS = 700;

export function showEnd(
  root: HTMLElement,
  { game, role }: World,
  best: { score: number; isNew: boolean },
  { onRestart, onChangeRole }: { onRestart: () => void; onChangeRole: () => void },
): void {
  const won = game.status === 'won';
  const { worstCategory, worstTeam } = game;
  const { role: roleName, color } = TEAM_INFO[role];

  const title = h('h1', { tabindex: '-1' }, won ? 'Nöbeti devrettin' : 'SLA ihlali — postmortem yazılıyor');
  const subtitle = won
    ? 'Güneş doğdu, servisler ayakta. Kahveyi hak ettin.'
    : "Error budget bitti. Action item'lar sana assign edildi.";

  const stat = (label: string, value: string, extra = '') =>
    h('div', { class: `stat ${extra}` }, h('dt', {}, label), h('dd', { class: 'num' }, value));

  const share = shareText(game, role);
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
  again.addEventListener('click', onRestart);

  const changeRole = h('button', { type: 'button', class: 'btn btn--quiet' }, 'Rol değiştir');
  changeRole.addEventListener('click', onChangeRole);

  const controls = h('footer', { class: 'end__cta' }, copy, again, changeRole);
  lockUntilQuiet(controls, QUIET_MS);

  const portrait = h('canvas', { class: 'end__portrait', 'aria-hidden': 'true' });
  drawPortrait(portrait, color, 88);

  root.replaceChildren(
    h(
      'main',
      { class: `screen end ${won ? 'end--won' : 'end--lost'}` },
      h(
        'header',
        { class: 'end__header' },
        h('div', {}, title, h('p', { class: 'end__subtitle' }, subtitle)),
        h('figure', { class: 'end__role' }, portrait, h('figcaption', {}, roleName)),
      ),
      h(
        'dl',
        { class: 'stats' },
        stat('Puan', formatScore(game.score), 'stat--main'),
        stat('Çözülen', String(game.resolved)),
        stat('Ulaşılan saat', formatClock(game.clockMinutes)),
        stat('Kalan uptime', formatUptime(game.uptime)),
      ),
      h(
        'p',
        { class: 'end__worst' },
        ...(worstCategory && worstTeam
          ? [
              'En çok ',
              h('strong', {}, TEAM_INFO[worstTeam.team].label),
              ' alarmlarında yanıldın. En zor aksiyon: ',
              h('strong', {}, ACTION_INFO[worstCategory.action].label),
              ` (${ACTION_INFO[worstCategory.action].hint}).`,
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
      controls,
      fallback,
    ),
  );
  title.focus({ preventScroll: true });
}
