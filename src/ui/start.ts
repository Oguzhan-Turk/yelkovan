import type { Team } from '../engine';
import { BADGES } from '../meta/badges';
import type { Challenge } from '../meta/challenge';
import { currentStreak } from '../meta/daily';
import type { Profile } from '../meta/profile';
import { titleById } from '../meta/titles';
import { h, ignoreOngoingPress } from './dom';
import { clockDative, formatScore, rivalName } from './format';
import { bigButton, howToPlay, portrait, rolePicker } from './parts';
import { TEAM_INFO } from './teams';

export interface StartActions {
  readonly onDaily: (role: Team) => void;
  readonly onFree: (role: Team) => void;
}

/** Home screen. `notice` explains why someone who followed a link landed here. */
export function showStart(
  root: HTMLElement,
  { profile, today, notice }: { profile: Profile; today: number; notice: string },
  { onDaily, onFree }: StartActions,
): void {
  let role = profile.role;
  const listeners = new AbortController();
  ignoreOngoingPress(listeners.signal);
  const leave = (action: (role: Team) => void) => () => {
    listeners.abort();
    action(role);
  };

  const played = profile.daily?.day === today ? profile.daily : null;
  const daily = bigButton(
    'btn--primary',
    `Günün Nöbeti #${today}`,
    played ? `Resmi skorun ${formatScore(played.score)}. Artık antrenman.` : 'Herkes aynı gecede. İlk deneme resmi.',
  );
  const free = h('button', { type: 'button', class: 'btn' }, 'Serbest nöbet');
  daily.addEventListener('click', leave(onDaily));
  free.addEventListener('click', leave(onFree));
  const streak = currentStreak(profile.daily, today);

  const rules = [
    "Yanlış ya da cevapsız alarm uptime'ı düşürür. %99.000'un altında nöbet biter.",
    'Yoruldukça yavaşlarsın. Kahve makinesinin önünde dur, kendine gel.',
  ];
  // Newcomers need it, and wide screens have the room.
  const showHelp = profile.runs === 0 || matchMedia('(min-width: 860px)').matches;

  root.replaceChildren(
    h(
      'main',
      { class: 'screen start' },
      h(
        'header',
        { class: 'start__intro' },
        h('h1', {}, 'Nöbetçi'),
        h('p', { class: 'start__tagline' }, 'Ofis senin. Herkes uyuyor, alarmlar hariç.'),
        ...(notice ? [h('p', { class: 'notice', role: 'status' }, notice)] : []),
      ),
      rolePicker(role, profile.records, (chosen) => (role = chosen)),
      h(
        'div',
        { class: 'start__cta' },
        ...(streak > 0
          ? [h('p', { class: 'streak' }, `${streak} günlük seri${played ? '' : '. Bugün de oynarsan sürer.'}`)]
          : []),
        daily,
        free,
      ),
      h(
        'div',
        { class: 'help' },
        h(
          'details',
          { class: 'fold', open: showHelp },
          h('summary', {}, 'Nasıl oynanır?'),
          howToPlay(),
          h('ul', { class: 'rules' }, ...rules.map((r) => h('li', {}, r))),
          h('p', { class: 'start__note keys-only' }, 'WASD ya da ok tuşlarıyla yürü, 1–4 ile aksiyon seç. Odaya tıklayarak da yürüyebilirsin.'),
          h('p', { class: 'start__note touch-only' }, 'Gitmek istediğin yere ya da istasyona dokun.'),
        ),
        h(
          'details',
          { class: 'fold' },
          h('summary', {}, 'Rozetler ', h('span', { class: 'num' }, `${profile.badges.length}/${BADGES.length}`)),
          h(
            'ul',
            { class: 'badges' },
            ...BADGES.map(({ id, name, hint }) => {
              const owned = profile.badges.includes(id);
              return h(
                'li',
                { class: owned ? 'badge is-owned' : 'badge' },
                h('strong', {}, name),
                h('span', {}, owned ? 'Kazanıldı' : hint),
              );
            }),
          ),
        ),
      ),
    ),
  );
}

/** What someone sees after opening a friend's challenge link. */
export function showWelcome(
  root: HTMLElement,
  { rival, profile, today }: { rival: Challenge; profile: Profile; today: number },
  { onAccept, onHome }: { onAccept: (role: Team) => void; onHome: () => void },
): void {
  let role = profile.role;
  const { role: rivalRole, color } = TEAM_INFO[rival.role];
  const name = rivalName(rival.name);
  const isDaily = rival.day === today && (profile.daily === null || profile.daily.day < today);

  const accept = bigButton(
    'btn--primary',
    'Kapış',
    isDaily ? `Günün Nöbeti #${today}: bu deneme resmi sayılır.` : 'Aynı gece, aynı alarmlar.',
  );
  accept.addEventListener('click', () => onAccept(role));
  const home = h('button', { type: 'button', class: 'btn btn--quiet' }, 'Ana ekrana git');
  home.addEventListener('click', onHome);

  root.replaceChildren(
    h(
      'main',
      { class: 'screen welcome' },
      h(
        'header',
        { class: 'rival-card', style: `--team: ${color}` },
        portrait(rival.role, 'rival-card__portrait', 112),
        h(
          'div',
          {},
          h('h1', {}, `${name} sana meydan okudu`),
          h(
            'p',
            {},
            `${name} (${rivalRole}) ${clockDative(rival.clockMinutes)} kadar dayandı, `,
            h('strong', { class: 'num' }, `${formatScore(rival.score)} puan`),
            '. Aynı nöbet, sıra sende.',
          ),
          ...(rival.title ? [h('p', { class: 'rival-card__title' }, `Unvanı: ${titleById(rival.title).name}`)] : []),
        ),
      ),
      rolePicker(role, profile.records, (chosen) => (role = chosen)),
      ...(profile.runs === 0
        ? [h('section', { class: 'help', 'aria-label': 'Nasıl oynanır' }, howToPlay())]
        : []),
      home,
      h('div', { class: 'start__cta' }, accept),
    ),
  );
}
