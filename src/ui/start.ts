import { ACTIONS } from '../engine';
import { ACTION_INFO, actionIcon } from './actions';
import { h } from './dom';
import { formatScore } from './format';

export function showStart(root: HTMLElement, best: number, onStart: () => void): void {
  const start = h('button', { type: 'button', class: 'btn btn--primary' }, 'Nöbeti devral');
  start.addEventListener('click', onStart);

  const rules = [
    'Alarm düşer, sayaç işler. Metni oku, doğru aksiyona yolla.',
    "Yanlış ya da cevapsız her alarm error budget'ı eritir. Gürültü de cevap ister: Ignore.",
    "Uptime %99.000'un altına inerse nöbet biter. 08:00'i görürsen kazandın.",
  ];

  root.replaceChildren(
    h(
      'main',
      { class: 'screen start' },
      h(
        'header',
        { class: 'start__intro' },
        h('p', { class: 'start__clock num', 'aria-hidden': 'true' }, '00:00'),
        h('h1', {}, 'Nöbetçi'),
        h('p', { class: 'start__tagline' }, 'Herkes uyuyor. Alarmlar hariç.'),
        h('ol', { class: 'rules' }, ...rules.map((r) => h('li', {}, r))),
      ),
      h(
        'section',
        { class: 'guide', 'aria-label': 'Aksiyonlar' },
        ...ACTIONS.map((action, i) =>
          h(
            'div',
            { class: 'guide__row' },
            actionIcon(action),
            h(
              'div',
              {},
              h('h2', {}, ACTION_INFO[action].label),
              h('p', {}, ACTION_INFO[action].when),
            ),
            h('kbd', { class: 'key' }, String(i + 1)),
          ),
        ),
      ),
      h(
        'footer',
        { class: 'start__cta' },
        start,
        h(
          'p',
          { class: 'start__note' },
          best > 0 ? `En iyi skor: ${formatScore(best)}` : 'Bir nöbet 4 dakika sürer.',
        ),
        h(
          'p',
          { class: 'start__note keys-only' },
          'Klavye: 1–4 aksiyon, Tab kart değiştirir. Kartı sürükleyebilirsin de.',
        ),
      ),
    ),
  );
  start.focus({ preventScroll: true });
}
