import {
  CONFIG, nightsSurvived, stationOf, worstAction, worstStation, type NightRun, type Setting, type Series, type Tally,
} from '../engine';
import type { Outfit } from '../meta/wardrobe';
import { badgesById, type EarnedBadge } from '../meta/badges';
import {
  dailyChallenge, encodeChallenge, seriesChallenge, totalScore, type Challenge, type Verdict,
} from '../meta/challenge';
import type { DailyResult, DailyShift, SeriesEnd, SeriesResult } from '../meta/profile';
import { titleById, type Title } from '../meta/titles';
import { settingById, surprisesOf, type SettingId } from '../settings';
import { OFFICE } from '../settings/office';
import { newBadgeRow } from './badge-case';
import { openChallengeDialog } from './challenge-dialog';
import { h, lockUntilQuiet } from './dom';
import {
  dailyChallengeText, dailyLabel, dailyShareText, fooledLine, blindLine, formatClock, formatMeter, formatScore, rivalName,
  seriesChallengeText, seriesShareText, type DailySummary, type SeriesSummary,
} from './format';
import { dailyNearMisses, seriesNearMisses } from './near-miss';
import { bigButton, counters, perkIcons, vista } from './parts';
import { SCENE_ART } from './scene';
import { cardPreview, shareCard, type CardInfo } from './share-card';
import { copyText } from './storage';
import './home.css';
import './end.css';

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

/** Everything the two result screens fill in differently. */
interface EndPage {
  readonly won: boolean;
  readonly headline: readonly (Node | string)[];
  readonly label: string;
  /** How far the night got, 0..1, for the sky over the page. */
  readonly light: number;
  readonly title: Title;
  readonly card: CardInfo;
  readonly shareText: string;
  readonly challengeText: string;
  readonly createChallenge: (name: string) => Challenge;
  readonly nickname: string | null;
  readonly rival: Challenge | null;
  readonly verdict: Verdict | null;
  /** Rows of the head-to-head table: label, mine, theirs. */
  readonly rows: readonly (readonly [string, string, string])[];
  readonly margin: string;
  readonly stats: readonly (readonly [string, string])[];
  readonly notes: readonly string[];
  readonly badges: readonly EarnedBadge[];
  readonly extra: readonly HTMLElement[];
  readonly again: readonly [label: string, note: string];
  readonly worst: string | null;
  readonly fooled: string | null;
  readonly blind: string | null;
}

/** Only what the player has on, out of all that is remembered. */
const outfitOf = ({ look, wear }: Outfit): Outfit => ({ look, ...(wear && { wear }) });
const lightAt = (clockMinutes: number): number => clockMinutes / (CONFIG.hoursPerNight * 60);

/** What went wrong most, in one line. */
function worstLine(setting: Setting, tally: Tally): string | null {
  const station = worstStation(tally);
  const action = worstAction(tally);
  if (!station || !action) return null;
  return `En çok ${stationOf(setting, station).name} alarmları kaçtı. En çok atlanan cevap: ${setting.words.actions[action]}.`;
}

/** Result of a daily shift. Returns a function that removes the screen's global listeners. */
export function showDailyEnd(
  root: HTMLElement,
  { run, shift, result }: { run: NightRun; shift: DailyShift; result: DailyResult },
  actions: EndActions,
): () => void {
  const { day, official, rival } = shift;
  const { title, verdict, profile } = result;
  const surprise = surprisesOf(OFFICE, run.conditions)[0]?.name ?? null;
  const info: DailySummary = { day, official, won: run.won, clockMinutes: run.clockMinutes, score: run.score, surprise };
  const difference = rival ? Math.abs(run.score - rival.score) : 0;
  return showEnd(root, actions, {
    won: run.won,
    headline: [run.won ? OFFICE.words.won : OFFICE.words.lost],
    light: lightAt(run.clockMinutes),
    label: [dailyLabel(day, official), ...(surprise ? [surprise] : [])].join('\u00a0· '),
    title,
    card: { kind: 'daily', info, title, ...outfitOf(profile), meter: run.meter, badges: result.earned.map((b) => b.id), place: 'office' },
    shareText: dailyShareText(info, title.name),
    challengeText: dailyChallengeText(info),
    createChallenge: (name) => dailyChallenge(run, day, { name, ...outfitOf(profile), title: title.id }),
    nickname: profile.nickname,
    rival, verdict,
    rows: rival
      ? [
          ['puan', formatScore(run.score), formatScore(rival.score)],
          ['saat', formatClock(run.clockMinutes), formatClock(rival.clockMinutes)],
          [OFFICE.words.meter.toLocaleLowerCase('tr'), formatMeter(run.meter), formatMeter(rival.meter)],
        ]
      : [],
    margin: difference > 0 ? `${formatScore(difference)} puan farkla` : '',
    stats: [
      ['Puan', formatScore(run.score)],
      ['Saat', formatClock(run.clockMinutes)],
      [OFFICE.words.meter, formatMeter(run.meter)],
      ['Çözülen', String(Object.values(run.tally.solved).reduce((a, b) => a + b, 0))],
    ],
    notes: dailyNearMisses(run, rival, rivalName(rival?.name ?? '')),
    badges: result.earned,
    extra: [],
    again: ['Tekrar', 'Aynı gece, antrenman.'],
    worst: worstLine(OFFICE, run.tally),
    fooled: fooledLine(run.tally),
    blind: blindLine(run.tally.blind),
  });
}

/** One moon per night: how the run went at a glance. */
function nightline(series: Series): HTMLElement {
  const items = series.nights.map((n, i) => {
    const fell = i === series.nights.length - 1;
    const state = n.abandoned ? 'yarıda kaldı' : fell ? 'düştün' : 'sabah oldu';
    return h('li', { class: n.abandoned ? 'is-abandoned' : fell ? 'is-fallen' : '', title: `${i + 1}. gece: ${state}, ${formatScore(n.score)} puan` });
  });
  return h('ol', { class: 'nightline', 'aria-hidden': 'true' }, ...items);
}

/** Result of a series. `run` is its last night; null when the player walked out of that one. */
export function showSeriesEnd(
  root: HTMLElement,
  { place, run, result, end }: { place: SettingId; run: NightRun | null; result: SeriesResult; end: SeriesEnd },
  actions: EndActions,
): () => void {
  const setting = settingById(place);
  const { series, rival, profile } = result;
  const { title, verdict } = end;
  const { score, nights } = series;
  const survived = nightsSurvived(series);
  const info: SeriesSummary = { mode: setting.words.run.name, survived, fellIn: nights.length, score };
  const difference = rival ? Math.abs(survived - rival.survived) : 0;
  const points = rival ? Math.abs(score - totalScore(rival)) : 0;
  const clock = nights.at(-1)?.clockMinutes ?? 0;
  // This page speaks to whoever played; `heldOut` speaks of them, on what is sent to others
  const headline = survived === 0
    ? ['İlk sabahı göremedin']
    : [h('span', { class: 'end__nights' }, String(survived)), 'gece dayandın'];
  return showEnd(root, actions, {
    won: false,
    headline,
    light: lightAt(clock),
    label: `${nights.length}. gecede ${run ? `${formatClock(clock)} sularında` : 'yarıda bırakıp'} düştün`,
    title,
    card: { kind: 'series', info, title, ...outfitOf(profile), badges: result.earnedInSeries, place },
    shareText: seriesShareText(info, title.name),
    challengeText: seriesChallengeText(info),
    createChallenge: (name) => seriesChallenge(place, series, { name, ...outfitOf(profile), title: title.id }),
    nickname: profile.nickname,
    rival, verdict,
    rows: rival
      ? [['gece', String(survived), String(rival.survived)], ['puan', formatScore(score), formatScore(totalScore(rival))]]
      : [],
    margin: difference > 0 ? `${difference} gece farkla` : points > 0 ? `${formatScore(points)} puan farkla` : '',
    stats: [
      ['Puan', formatScore(score)],
      ['Çözülen', String(nights.reduce((sum, n) => sum + n.solved, 0))],
      ['Kaçan', String(nights.reduce((sum, n) => sum + n.missed, 0))],
      ['Üst üste', String(series.bestStreak)],
    ],
    notes: [
      ...(end.isRecord && end.previousNights > 0 ? ['Yeni rekor!'] : []),
      ...seriesNearMisses(run, info, { nights: end.previousNights, score: end.previousScore }, rival, rivalName(rival?.name ?? '')),
    ],
    badges: badgesById(result.earnedInSeries),
    extra: [
      ...(nights.length <= 24 ? [nightline(series)] : []),
      ...(series.perks.length ? [h('ul', { class: 'perk-list', 'aria-label': 'Güçlendirmelerin' }, ...perkIcons(setting, series.perks))] : []),
    ],
    again: [setting.words.run.again, rival ? 'Aynı geceler, baştan.' : 'Yeni geceler, 1. geceden.'],
    worst: worstLine(setting, series.tally),
    fooled: fooledLine(series.tally),
    blind: blindLine(series.tally.blind),
  });
}

function showEnd(root: HTMLElement, { onRestart, onHome, onNickname, onLink }: EndActions, page: EndPage): () => void {
  const listeners = new AbortController();
  const { rival, verdict, title } = page;
  let { nickname } = page;

  const outcome = h('h1', { tabindex: '-1', class: page.won ? 'end__outcome is-won' : 'end__outcome is-lost' }, ...page.headline);

  // --- Buttons ---------------------------------------------------------------

  const status = h('p', { class: 'end__status', role: 'status' });
  const fallback = h('textarea', { class: 'field num', readonly: true, hidden: true, rows: '4', 'aria-label': 'Paylaşım metni' });

  const challenge = bigButton(
    '',
    rival ? 'Rövanş linki' : 'Meydan oku',
    rival ? 'Aynı yerden, bu sefer senin sonucunla.' : page.card.kind === 'daily' ? 'Aynı geceyi bir arkadaşın oynasın.' : 'Aynı geceleri bir arkadaşın oynasın.',
  );
  challenge.addEventListener('click', () => {
    openChallengeDialog({
      nickname,
      text: page.challengeText,
      createLink: (name) => {
        const mine = page.createChallenge(name);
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

  const again = bigButton('gbtn--primary', ...page.again);
  again.addEventListener('click', onRestart);

  const picture = h('button', { type: 'button', class: 'gbtn' }, 'Görseli paylaş');
  picture.addEventListener('click', async () => {
    const done = await shareCard(page.card, page.shareText);
    status.textContent = { shared: '', cancelled: '', saved: 'Görsel indirildi.', failed: 'Görsel oluşturulamadı.' }[done];
  });

  const copy = h('button', { type: 'button', class: 'gbtn' }, 'Skoru kopyala');
  copy.addEventListener('click', async () => {
    if (await copyText(page.shareText)) {
      status.textContent = 'Skor kopyalandı.';
      return;
    }
    // Last resort: show the text so it can be copied by hand.
    fallback.value = page.shareText;
    fallback.hidden = false;
    fallback.select();
    status.textContent = 'Kopyalanamadı, metni elle seç.';
  });

  const home = h('button', { type: 'button', class: 'gbtn gbtn--quiet' }, 'Ana ekran');
  home.addEventListener('click', onHome);

  const mainButtons = h('div', { class: 'end__cta end__cta--main' }, again, challenge);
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
    return [
      h(
        'section',
        { class: `duel duel--${verdict}`, 'aria-label': 'Kafa kafaya' },
        h(
          'p',
          { class: 'duel__verdict' },
          h('strong', {}, VERDICTS[verdict](name)),
          ...(page.margin ? [h('span', {}, ` ${page.margin}`)] : []),
        ),
        h(
          'table',
          {},
          h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Sen'), h('td', {}), h('th', { scope: 'col' }, name))),
          h(
            'tbody',
            {},
            ...page.rows.map(([label, mine, theirs]) =>
              h('tr', {}, h('td', {}, mine), h('th', { scope: 'row' }, label), h('td', {}, theirs))),
          ),
        ),
        ...(rival.title ? [h('p', { class: 'duel__title' }, `${name}: ${titleById(rival.title, rival.kind === 'series' ? rival.setting : 'office').name}`)] : []),
      ),
    ];
  };

  root.replaceChildren(
    h(
      'main',
      { class: 'screen vista end', 'data-place': page.card.place },
      vista(SCENE_ART[page.card.place], page.card, page.light, [outcome, h('p', {}, page.label)]),
      h(
        'div',
        { class: 'vista__body' },
        h(
          'section',
          { class: 'plate report' },
          h(
            'div',
            { class: 'report__text' },
            h('div', { class: 'plaque' }, h('p', { class: 'plaque__name' }, title.name), h('p', { class: 'plaque__line' }, title.line)),
            ...(page.extra.length ? [h('div', { class: 'report__run' }, ...page.extra)] : []),
            // The head-to-head table already holds these numbers.
            ...(rival ? duel() : [counters(page.stats)]),
            ...(page.notes.length ? [h('p', { class: 'report__notes' }, page.notes.join(' '))] : []),
            ...newBadgeRow(page.badges),
            ...[page.blind, page.worst, page.fooled].filter((line) => line !== null).map((line) => h('p', { class: 'report__worst' }, line)),
          ),
          cardPreview(page.card, 'report__card'),
        ),
        mainButtons,
        moreButtons,
        status,
        fallback,
        h('p', { class: 'end__hint keys-only' }, 'Hızlı tekrar: Enter ya da R'),
      ),
    ),
  );
  outcome.focus({ preventScroll: true });
  return () => listeners.abort();
}
