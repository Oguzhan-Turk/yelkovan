import { TEAM_BOTS } from '../../content/team-bots';
import { FLAG_WORDS } from '../../content/flag';
import { GUIDE } from '../../content/team-guide';
import { GAZETTE_UI } from '../../content/gazette';
import type { EarnedBadge } from '../../meta/badges';
import { buildGazette } from '../../team/gazette';
import type { ServerMessage } from '../../team/protocol';
import { TEAM_TITLES } from '../../team/words';
import { newBadgeRow } from '../badge-case';
import { h, lockUntilQuiet } from '../dom';
import { blindLine, formatScore } from '../format';
import { PHOTO, drawRooftop, floorColor, plumageOf, renderRooftopPhoto, type PhotoPerson, type RooftopState } from '../team-art';
import { fitCanvas } from './canvas';
import { dressOf } from './dress';
import { openGazette } from './gazette-view';
import type { TeamModel } from './model';
import { namedList, spoken } from './names';
import { download } from './print';

type End = Extract<ServerMessage, { t: 'end' }>;
/** As much of a result as the photo needs: what the building keeps of its last rounds. */
type Shown = Pick<End, 'building' | 'floors' | 'full' | 'asleep' | 'bonus' | 'people' | 'cut'>;
/** The buttons wait for a pause: the last taps of the night must not start or leave anything. */
const QUIET_MS = 700;

/** How the game ended, for the caption of the photo and the heading. */
export function verdictOf(end: Pick<End, 'floors' | 'full' | 'asleep' | 'bonus' | 'cut'>): { readonly heading: string; readonly line: string; readonly caption: string } {
  const { floors, full, asleep, cut } = end;
  if (cut) return { heading: GUIDE.host.cut, line: GUIDE.host.ended.replace('{ad}', cut.by), caption: GUIDE.host.cut };
  const most = Math.max(...floors.map((f) => f.nights));
  if (full) {
    return floors.length === 1
      ? { heading: 'Sabah oldu!', line: 'Kat son geceyi de çıkardı.', caption: 'Hep birlikte sabahı gördük' }
      : { heading: 'Tam Bina!', line: `Bütün katlar sabahı gördü. Her kata ${formatScore(end.bonus)} puan ikramiye.`, caption: 'Tam Bina: herkes sabahı gördü' };
  }
  const nap = floors.some((f) => f.slept > 0);
  if (asleep) return { heading: 'Herkes uyuyakalmış', line: 'Bir dakika boyunca kimseden ses çıkmadı, bina da ışıkları kıstı.', caption: 'Bina erken uyudu' };
  if (nap && floors.every((f) => f.alive)) {
    return { heading: 'Sabah oldu!', line: 'Bir kat bağlantı yüzünden geceyi uyuyarak geçirdi. Tam Bina için her kat her geceyi oynamalı.', caption: 'Bina sabahı gördü' };
  }
  const best = floors.flatMap((f, i) => (f.rank === 1 ? [`${i + 1}. kat`] : []));
  const nights = most === 0 ? 'İlk gece zor çıktı' : `${most} gece dayanıldı`;
  if (most === 0 || floors.length === 1) return { heading: 'Bu gecelik bu kadar', line: `${nights}. ${GUIDE.down.still}`, caption: nights };
  return { heading: `Gecenin katı: ${best.join(' ve ')}`, line: `${nights}. Bir dahaki sefere bütün bina.`, caption: `Gecenin katı: ${best.join(' ve ')}` };
}

/** The picture, for those who do not see it. */
export const roofLabel = (roof: RooftopState): string => `Çatıda şafak: ${[...roof.people, ...roof.waving].map((p) => `${spoken(p)}, ${p.title}`).join('; ')}`;

export function rooftopOf(end: Shown, date: string, calm: boolean, mine: number | null = null): RooftopState {
  const photo = (p: End['people'][number]): PhotoPerson => ({
    id: p.name, name: p.name, title: TEAM_TITLES[p.title].name, ...dressOf(p), home: floorColor(p.home ?? 0), ...(p.bot ? { bot: true } : {}),
  });
  const players = end.people.filter((p) => p.home !== null);
  const isUp = (p: End['people'][number]): boolean => end.floors[p.home!]?.alive === true;
  // Floors stand together, the best one first.
  // For whoever looks at it their own floor is in front
  const order = (p: End['people'][number]): number => (p.home === mine ? -100 : 0) + (end.floors[p.home!]?.rank ?? 9) * 10 + p.home!;
  return {
    people: players.filter(isUp).sort((a, b) => order(a) - order(b)).map(photo),
    waving: players.filter((p) => !isUp(p)).sort((a, b) => Number(b.home === mine) - Number(a.home === mine)).map(photo),
    ...(mine !== null && end.floors[mine]?.alive === false ? { ours: players.filter((p) => p.home === mine).length } : {}),
    owls: end.people.filter((p) => p.home === null).map((p) => ({ name: p.name, plumage: plumageOf(p.id) })),
    building: end.building, date, result: verdictOf(end).caption, calm,
  };
}

export function createEndView({ model, end, date, calm, earned, now, onDown, onVote, onLeave }: {
  readonly model: TeamModel;
  readonly end: End;
  readonly date: string;
  readonly calm: boolean;
  readonly earned: readonly EarnedBadge[];
  /** The clock of the room. */
  readonly now: () => number;
  /** Everybody goes back to the waiting room. */
  readonly onDown: () => void;
  /** Everybody is on the roof already: the flag, right here. */
  readonly onVote: () => void;
  readonly onLeave: () => void;
}) {
  const mine = end.people.find((p) => p.id === model.id);
  const roof = rooftopOf(end, date, calm, mine?.home ?? null);
  const { heading: title, line } = verdictOf(end);

  const canvas = h('canvas', { class: 'roof__canvas', role: 'img', 'aria-label': roofLabel(roof) });
  const picture = h('div', { class: 'roof' }, canvas);
  const heading = h('h1', { tabindex: '-1' }, title);

  const ranking = h('ol', { class: 'standing' }, ...end.floors.map((f, i) => ({ f, i })).sort((a, b) => a.f.rank - b.f.rank || a.i - b.i).map(({ f, i }) =>
    h(
      'li',
      { class: `standing__row${i === mine?.home ? ' is-own' : ''}${f.alive ? '' : ' is-out'}`, style: `--tint: ${floorColor(i)}` },
      h('b', { class: 'standing__floor' }, `${i + 1}`),
      h('span', { class: 'standing__crew' }, ...namedList(end.people.filter((p) => p.home === i))),
      h('span', { class: 'standing__meter num' }, `${f.nights} gece${f.slept > 0 ? `, ${f.slept} uykuda` : ''}`),
      h('span', { class: 'standing__score num' }, formatScore(f.score)),
    )));

  const own = h('section', { class: 'own', 'aria-label': 'Senin gecen' });
  const down = h('button', { type: 'button', class: 'gbtn gbtn--primary gbtn--big roof__down' }, h('span', { class: 'lift-mark', 'aria-hidden': 'true' }), GUIDE.down.go);
  down.addEventListener('click', onDown);
  const vote = h('button', { type: 'button', class: 'gbtn gbtn--primary gbtn--big', hidden: true }, FLAG_WORDS.ask);
  vote.addEventListener('click', onVote);
  const waiting = h('p', { class: 'slip' });
  const status = h('p', { class: 'sheet__status', role: 'status' });
  const save = h('button', { type: 'button', class: 'gbtn' }, 'Fotoğrafı indir');
  save.addEventListener('click', () => void photo(false));
  const share = h('button', { type: 'button', class: 'gbtn' }, 'Fotoğrafı paylaş');
  share.addEventListener('click', () => void photo(true));
  // An older server sends no numbers to write about
  const page = buildGazette(end);
  let gazette: ReturnType<typeof openGazette> | null = null;
  const read = h('button', { type: 'button', class: 'gbtn' }, GAZETTE_UI.open);
  read.addEventListener('click', () => { if (page) gazette ??= openGazette({ page, roof, onClose: () => { gazette = null; } }); });
  const leave = h('button', { type: 'button', class: 'gbtn gbtn--quiet' }, FLAG_WORDS.toTown);
  leave.addEventListener('click', onLeave);
  const canShare = typeof navigator.canShare === 'function' && navigator.canShare({ files: [new File([''], 'x.png', { type: 'image/png' })] });
  const buttons = h('div', { class: 'roof__cta' }, vote, down, waiting, ...(page ? [read] : []), save, ...(canShare ? [share] : []), leave);
  lockUntilQuiet(buttons, QUIET_MS);

  async function photo(sharing: boolean): Promise<void> {
    const print = document.createElement('canvas');
    renderRooftopPhoto(print, roof);
    const blob = await new Promise<Blob | null>((done) => print.toBlob(done, 'image/png'));
    if (!blob) return void (status.textContent = 'Fotoğraf çıkmadı. Bir daha dene.');
    const file = new File([blob], 'ekip-gecesi.png', { type: 'image/png' });
    if (sharing) {
      // Closing the system sheet rejects as well; there is nothing to report then.
      await navigator.share({ files: [file], title: 'Ekip Gecesi' }).catch(() => {});
      return;
    }
    download(blob, file.name);
    status.textContent = 'İndirildi. Ekip sohbetine çok yakışır.';
  }

  const el = h(
    'main',
    { class: 'screen dawn dawn--end' },
    picture,
    h('div', { class: 'dawn__side' }, h('section', { class: 'plate dawn__head' }, heading, h('p', { class: 'dawn__lead' }, line), own, ...newBadgeRow(earned)), buttons, status, ranking, ...(end.solo ? [h('p', { class: 'slip' }, TEAM_BOTS.noSeason)] : [])),
  );
  const fitted = fitCanvas(picture, canvas);
  let ownKey = '';

  function frame(_dt: number, seconds: number): void {
    // The own numbers come a moment later than the result, and the host may leave.
    // Whoever may call the lift and does not is no longer waited for
    const isOurs = model.isHost || now() >= (end.opens ?? Infinity);
    const key = JSON.stringify([model.own, model.isHost, model.host, model.house?.vote, isOurs]);
    if (key !== ownKey) {
      ownKey = key;
      renderOwn();
      down.hidden = !isOurs;
      // One of the two is the next thing to do
      vote.hidden = !model.isHost || !model.house?.vote;
      down.classList.toggle('gbtn--primary', vote.hidden);
      down.classList.toggle('gbtn--big', vote.hidden);
      waiting.hidden = model.isHost;
      const starter = model.people.get(model.host)?.name ?? 'Odayı açan';
      const { yours, waits } = GUIDE.down;
      waiting.textContent = (isOurs ? yours : model.house?.vote ? FLAG_WORDS.soon : waits).replace('{ad}', starter);
    }
    const { ctx, width, height } = fitted.current();
    if (!ctx) return;
    const scale = Math.min(width / PHOTO.w, height / PHOTO.h);
    ctx.clearRect(0, 0, width, height);
    ctx.translate((width - PHOTO.w * scale) / 2, (height - PHOTO.h * scale) / 2);
    ctx.scale(scale, scale);
    drawRooftop(ctx, roof, seconds);
  }

  function renderOwn(): void {
    if (!mine) return;
    const { name, line: about } = TEAM_TITLES[mine.title];
    const stat = (label: string, value: number): HTMLElement => h('div', { class: 'own__stat' }, h('dt', {}, label), h('dd', { class: 'num' }, String(value)));
    const { own: n } = model;
    own.replaceChildren(
      h('p', { class: 'own__title' }, h('span', {}, 'Bu gecenin unvanı'), h('strong', {}, name), h('em', {}, about)),
      ...(n ? [h('dl', { class: 'own__stats' }, stat('Çözdüğün', n.solved), stat('Konukken', n.asGuest), stat('Zincirde', n.chains), stat('Yolculuk', n.rides), stat('Kahve', n.coffees))] : []),
      ...[blindLine(n?.blind ?? 0)].filter((l) => l !== null).map((l) => h('p', { class: 'own__blind' }, l)),
    );
  }

  // The gazette stays open when the others go down to the lobby: whoever is reading may finish.
  return { el, frame, closeGazette: () => gazette?.close(), focus: () => heading.focus({ preventScroll: true }), stop: () => fitted.stop() };
}
