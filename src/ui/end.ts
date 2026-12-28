import type { Run } from '../engine';
import { challengeFrom, encodeChallenge, type Challenge, type Verdict } from '../meta/challenge';
import type { ShiftResult, StartedShift } from '../meta/profile';
import { titleById } from '../meta/titles';
import { openChallengeDialog } from './challenge-dialog';
import { h, lockUntilQuiet } from './dom';
import { challengeText, formatClock, formatScore, formatUptime, rivalName, shareText, shiftName } from './format';
import { nearMisses } from './near-miss';
import { bigButton, portrait } from './parts';
import { shareCard } from './share-card';
import { copyText } from './storage';
import { TEAM_INFO } from './teams';

/** Buttons wait for a pause this long, so frantic last taps do not skip the result. */
const QUIET_MS = 700;

const VERDICTS: Readonly<Record<Verdict, (name: string) => string>> = {
  win: () => 'Kazandın',
  loss: (name) => `${name} kazandı`,
  tie: () => 'Berabere. İkiniz de uykusuzsunuz.',
};

export interface EndActions {
  readonly onRestart: () => void;
  readonly onHome: () => void;
  readonly onNickname: (name: string) => void;
  readonly onLink: (challenge: Challenge) => void;
}

/** Returns a function that removes the screen's global listeners. */
export function showEnd(
  root: HTMLElement,
  { run, shift, result }: { run: Run; shift: StartedShift; result: ShiftResult },
  { onRestart, onHome, onNickname, onLink }: EndActions,
): () => void {
  const listeners = new AbortController();
  const { rival, day, official } = shift;
  const { title, verdict } = result;
  const { role } = TEAM_INFO[run.role];
  const info = { run, day, official };
  const text = shareText({ ...info, title: title.name });
  let nickname = result.profile.nickname;

  const outcome = h(
    'h1',
    { tabindex: '-1', class: run.won ? 'end__outcome is-won' : 'end__outcome is-lost' },
    run.won ? 'Nöbeti devrettin' : 'SLA ihlali — postmortem yazılıyor',
  );
  const stat = (name: string, value: string) =>
    h('div', { class: 'stat' }, h('dt', {}, name), h('dd', { class: 'num' }, value));

  // --- Buttons ---------------------------------------------------------------

  const status = h('p', { class: 'end__status', role: 'status' });
  const fallback = h('textarea', { class: 'field num', readonly: true, hidden: true, rows: '4', 'aria-label': 'Paylaşım metni' });

  const challenge = bigButton(
    'btn--primary',
    rival ? 'Rövanş linki' : 'Meydan oku',
    rival ? 'Aynı gece, bu sefer senin skorunla.' : 'Aynı geceyi bir arkadaşın oynasın.',
  );
  challenge.addEventListener('click', () => {
    openChallengeDialog({
      nickname,
      text: challengeText(run),
      createLink: (name) => {
        const mine = challengeFrom(run, title.id, name, day);
        onLink(mine);
        const url = new URL(location.href);
        url.hash = encodeChallenge(mine);
        return url.href;
      },
      onNickname: (name) => {
        nickname = name;
        onNickname(name);
      },
    });
  });

  const again = bigButton('', 'Tekrar', rival || day !== null ? 'Aynı gece, bir tur daha.' : 'Yeni bir gece.');
  again.addEventListener('click', onRestart);

  const picture = h('button', { type: 'button', class: 'btn' }, 'Görseli paylaş');
  picture.addEventListener('click', async () => {
    const done = await shareCard({ ...info, title }, text);
    status.textContent = { shared: '', cancelled: '', saved: 'Görsel indirildi.', failed: 'Görsel oluşturulamadı.' }[done];
  });

  const copy = h('button', { type: 'button', class: 'btn' }, 'Skoru kopyala');
  copy.addEventListener('click', async () => {
    if (await copyText(text)) {
      status.textContent = 'Skor kopyalandı.';
      return;
    }
    // Last resort: show the text so it can be copied by hand.
    fallback.value = text;
    fallback.hidden = false;
    fallback.select();
    status.textContent = 'Kopyalanamadı, metni elle seç.';
  });

  const home = h('button', { type: 'button', class: 'btn btn--quiet' }, 'Ana ekran');
  home.addEventListener('click', onHome);

  const mainButtons = h('div', { class: 'end__cta end__cta--main' }, challenge, again);
  const moreButtons = h('div', { class: 'end__cta' }, picture, copy, home);
  lockUntilQuiet(mainButtons, QUIET_MS);
  lockUntilQuiet(moreButtons, QUIET_MS);

  window.addEventListener(
    'keydown',
    (e) => {
      if (mainButtons.inert || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      // Not behind an open dialog, wherever the browser says the focus is.
      if (document.querySelector('dialog[open]')) return;
      // Leave the text field and buttons that have focus alone.
      const target = e.target instanceof Element ? e.target : null;
      if (target?.closest('textarea')) return;
      if (e.code === 'KeyR' || (e.key === 'Enter' && !target?.closest('button'))) onRestart();
    },
    { signal: listeners.signal },
  );

  // --- Head to head ----------------------------------------------------------

  const duel = (): HTMLElement[] => {
    if (!rival || !verdict) return [];
    const name = rivalName(rival.name);
    const difference = Math.abs(run.score - rival.score);
    const row = (labelText: string, mine: string, theirs: string) =>
      h('tr', {}, h('td', { class: 'num' }, mine), h('th', { scope: 'row' }, labelText), h('td', { class: 'num' }, theirs));
    return [
      h(
        'section',
        { class: `duel duel--${verdict}`, 'aria-label': 'Kafa kafaya' },
        h(
          'p',
          { class: 'duel__verdict' },
          h('strong', {}, VERDICTS[verdict](name)),
          ...(difference > 0 ? [h('span', { class: 'num' }, ` ${formatScore(difference)} farkla`)] : []),
        ),
        h(
          'table',
          {},
          h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Sen'), h('td', {}), h('th', { scope: 'col' }, name))),
          h(
            'tbody',
            {},
            row('puan', formatScore(run.score), formatScore(rival.score)),
            row('saat', formatClock(run.clockMinutes), formatClock(rival.clockMinutes)),
            row('uptime', formatUptime(run.uptime), formatUptime(rival.uptime)),
          ),
        ),
        ...(rival.title ? [h('p', { class: 'duel__title' }, `${name}: ${titleById(rival.title).name}`)] : []),
      ),
    ];
  };

  const notes = [
    ...(result.isRecord && result.previousRecord > 0 ? [`Yeni ${role} rekoru!`] : []),
    ...nearMisses(run, result.previousRecord, rival, rivalName(rival?.name ?? '')),
  ];

  root.replaceChildren(
    h(
      'main',
      { class: 'screen end' },
      h(
        'section',
        { class: 'hero' },
        outcome,
        portrait(run.role, 'hero__portrait', 128),
        h('p', { class: 'hero__label' }, `${shiftName(info)} · ${role}`),
        h('p', { class: 'hero__title' }, title.name),
        h('p', { class: 'hero__line' }, title.line),
      ),
      // The head-to-head table already holds these numbers.
      ...(rival
        ? duel()
        : [
            h(
              'dl',
              { class: 'stats' },
              stat('Puan', formatScore(run.score)),
              stat('Saat', formatClock(run.clockMinutes)),
              stat('Uptime', formatUptime(run.uptime)),
              stat('Çözülen', String(run.resolved)),
            ),
          ]),
      ...(notes.length ? [h('p', { class: 'end__notes' }, notes.join(' '))] : []),
      ...(result.newBadges.length
        ? [
            h(
              'p',
              { class: 'end__badges' },
              'Yeni rozet: ',
              ...result.newBadges.map((b) => h('span', { class: 'badge-chip' }, b.name)),
            ),
          ]
        : []),
      mainButtons,
      moreButtons,
      status,
      fallback,
      ...(run.worstTeam
        ? [h('p', { class: 'end__worst' }, `En çok ${TEAM_INFO[run.worstTeam].label} alarmlarında yanıldın.`)]
        : []),
      h('p', { class: 'end__worst keys-only' }, 'Hızlı tekrar: Enter ya da R'),
    ),
  );
  outcome.focus({ preventScroll: true });
  return () => listeners.abort();
}
