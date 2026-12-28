import { ACTIONS, TEAMS, type Team } from '../engine';
import { ACTION_INFO, actionIcon } from './actions';
import { h, ignoreOngoingPress } from './dom';
import { formatScore } from './format';
import { drawPortrait } from './scene/character';
import { TEAM_INFO } from './teams';

export function showStart(
  root: HTMLElement,
  { best, role }: { best: number; role: Team },
  onStart: (role: Team) => void,
): void {
  let chosen = role;
  const listeners = new AbortController();
  ignoreOngoingPress(listeners.signal);

  const roles = TEAMS.map((team) => {
    const { role: name, color } = TEAM_INFO[team];
    const input = h('input', { type: 'radio', name: 'role', value: team, class: 'visually-hidden' });
    input.checked = team === role;
    input.addEventListener('change', () => (chosen = team));
    const portrait = h('canvas', { class: 'role__portrait', 'aria-hidden': 'true' });
    drawPortrait(portrait, color, 88);
    return h('label', { class: 'role', style: `--team: ${color}` }, input, portrait, h('span', { class: 'role__name' }, name));
  });

  const start = h('button', { type: 'submit', class: 'btn btn--primary' }, 'Nöbeti devral');
  const form = h(
    'form',
    { class: 'start__form' },
    h(
      'fieldset',
      { class: 'roles' },
      h('legend', {}, 'Hangi ekiptensin?'),
      h('div', { class: 'roles__row' }, ...roles),
      h('p', { class: 'roles__note' }, 'Kendi ekibinin ipuçları bütün gece vurgulu görünür.'),
    ),
    h(
      'div',
      { class: 'start__cta' },
      start,
      h('p', { class: 'start__note' }, best > 0 ? `En iyi skor: ${formatScore(best)}` : 'Bir nöbet 4 dakika sürer.'),
    ),
  );
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    listeners.abort();
    onStart(chosen);
  });

  const rules = [
    'Alarm çalan istasyona koş, metni oku, doğru aksiyonu seç.',
    "Yanlış ya da cevapsız alarm uptime'ı düşürür. %99.000'un altında nöbet biter.",
    'Yoruldukça yavaşlarsın. Kahve makinesinin önünde dur, kendine gel.',
  ];

  root.replaceChildren(
    h(
      'main',
      { class: 'screen start' },
      h(
        'header',
        { class: 'start__intro' },
        h('h1', {}, 'Nöbetçi'),
        h('p', { class: 'start__tagline' }, 'Ofis senin. Herkes uyuyor, alarmlar hariç.'),
      ),
      form,
      h(
        'section',
        { class: 'help', 'aria-label': 'Nasıl oynanır' },
        h('ol', { class: 'rules' }, ...rules.map((r) => h('li', {}, r))),
        h(
          'dl',
          { class: 'guide' },
          ...ACTIONS.map((action, i) =>
            h(
              'div',
              { class: 'guide__row' },
              actionIcon(action),
              h('dt', {}, ACTION_INFO[action].label),
              h('dd', {}, ACTION_INFO[action].hint),
              h('kbd', { class: 'key keys-only', 'aria-hidden': 'true' }, String(i + 1)),
            ),
          ),
        ),
        h('p', { class: 'start__note keys-only' }, 'WASD ya da ok tuşlarıyla yürü, 1–4 ile aksiyon seç. Odaya tıklayarak da yürüyebilirsin.'),
        h('p', { class: 'start__note touch-only' }, 'Gitmek istediğin yere ya da istasyona dokun.'),
      ),
    ),
  );
}
