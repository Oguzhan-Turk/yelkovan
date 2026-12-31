import { GUIDE } from '../../content/team-guide';
import { TEAM } from '../../team/config';
import { h } from '../dom';
import { formatMeter, formatScore } from '../format';
import { mix, mixRgb, type Rgb } from '../scene/paint';
import { floorColor, floorStatus, plumageOf } from '../team-art';
import { closedPlan, type HousePlan } from '../team-art/house-plan';
import { ease } from '../team-art/light-map';
import { bluffs, createCountdown, guestsOf, nextNight, type Morning } from './dawn-parts';
import type { TeamModel } from './model';
import { namedList } from './names';
import { dressOf } from './dress';
import { HousePicture, type HouseMoment } from './house-picture';
import { moodOf, panesOf, percentOf, strollOf } from './neighbours';


const TO_THE_ROOF = 'Birazdan hep birlikte çatıdayız.';

/** The sun climbs the building: when it starts, seconds from one floor to the next, and how long each takes. */
const SUNRISE = { starts: 0.5, step: 0.32, takes: 0.9 } as const;
/** The next night draws in over the last seconds of a morning. */
const DUSK_MS = 5_000;
/** What falls on a level before the sun does, on one that has made it, and on one that has not. */
const BEFORE: Rgb = [118, 112, 156];
const SUNLIT: Rgb = [255, 240, 214];
const SHADOW: Rgb = [92, 90, 132];
const PICTURE_MS = 66;
/** Pixels in a unit of the building: more, and its people would be larger than those of the night. */
const MOST_UNIT = 8;

/** What the night came to for one floor, in words that nobody has to be ashamed of. */
export function floorNews(floor: Morning['floors'][number]): string {
  if (!floor.alive) return 'ışıkları söndü, ekibi destek veriyor';
  const status = floorStatus(floor.meter);
  if (status === 'critical') return 'kıl payı sabahı gördü';
  return floor.meter >= 100_000 ? 'kılı kıpırdamadan sabahı gördü' : 'sabahı gördü';
}

export function createMorningView({ model, morning, now, calm, newBluffs = false }: {
  readonly model: TeamModel;
  readonly morning: Morning;
  readonly now: () => number;
  readonly calm: boolean;
  /** The coming night is the first on which stations bluff, as far as this player has been told. */
  readonly newBluffs?: boolean;
}) {
  const { home } = model;
  const { last = false } = morning;
  const own = home === null ? null : (morning.floors[home] ?? null);
  const canvas = h('canvas', { class: 'building__canvas', role: 'img', 'aria-label': 'Binanın kesiti: bütün katların durumu' });
  const picture = h('div', { class: 'building' }, canvas);
  const heading = h('h1', { tabindex: '-1' }, `${morning.night}. gece bitti`);
  const lead = h('p', { class: 'dawn__lead' });
  if (own?.alive) {
    const gain = own.next - own.meter;
    lead.append(`Katınız ${floorNews(own)}: `, h('strong', { class: 'num' }, formatMeter(own.meter)), ...(gain > 0 ? [', sabah ', h('strong', { class: 'num' }, formatMeter(own.next)), '’e toparlandı'] : []), '.');
  } else if (own) lead.append(`Katınızın ışıkları söndü ama siz sönmediniz. ${last ? TO_THE_ROOF : 'Sıradaki gece istediğiniz kata destek olun.'}`);
  else if (last) lead.append(TO_THE_ROOF);
  else lead.append(GUIDE.house.morning.replace('{m}', String(morning.floors.length)).replace('{n}', String(morning.floors.filter((f) => f.alive).length)));

  const floors = h('ol', { class: 'standing', reversed: true, 'aria-label': 'Katlar' }, ...morning.floors.map((f, i) => ({ f, i })).reverse().map(({ f, i }) =>
    h(
      'li',
      { class: `standing__row${i === home ? ' is-own' : ''}${f.alive ? '' : ' is-out'}`, style: `--tint: ${floorColor(i)}` },
      h('b', { class: 'standing__floor' }, `${i + 1}`),
      h('span', { class: 'standing__crew' }, ...(model.crewOf(i).length > 0 ? namedList(model.crewOf(i)) : ['boş'])),
      // Nobody of them was here to play it: no harm done, but the night does not count.
      h('span', { class: 'standing__meter num' }, !f.alive ? 'söndü' : model.crewOf(i).some((p) => p.here) ? formatMeter(f.next) : 'uykuda'),
      h('span', { class: 'standing__score num' }, formatScore(f.score)),
    )));

  /** Under the building, which has said it already. */
  const numbers = h('div', { class: 'dawn__numbers' }, floors);

  const countdown = createCountdown();
  const guests = guestsOf(model);

  const el = h(
    'main',
    { class: 'screen dawn' },
    picture,
    h('div', { class: 'dawn__side' }, h('section', { class: 'plate dawn__head' }, heading, lead, countdown.el), ...(newBluffs ? [bluffs()] : []), ...(guests ? [guests] : []), ...(last ? [] : [nextNight(morning)])), numbers,
  );

  const house = new HousePicture(canvas);
  let plan: HousePlan | null = null;
  function fit(): void {
    const [w, high] = [picture.clientWidth, picture.clientHeight];
    if (w <= 0 || high <= 0) return;
    // In a wide window the picture is behind everything, and the building stands in what is left of it
    const [frame, side, under] = [picture, el.lastElementChild!.previousElementSibling!, numbers].map((e) => e.getBoundingClientRect()) as [DOMRect, DOMRect, DOMRect];
    const wide = side.left > frame.left + 40 && side.top < frame.bottom - 40;
    const right = wide ? Math.max(0, frame.right - side.left + 16) : 0;
    const bottom = wide && under.top > frame.top + high * 0.3 && under.top < frame.bottom ? frame.bottom - under.top + 8 : 0;
    plan = closedPlan(w, high, morning.floors.length, { top: 10, right, bottom }, MOST_UNIT);
    house.resize(w, high);
    drawnAt = -Infinity;
  }
  let drawnAt = -Infinity;
  let frameId = 0;
  const sizes = new ResizeObserver(() => {
    cancelAnimationFrame(frameId);
    frameId = requestAnimationFrame(fit);
  });
  for (const box of [picture, numbers]) sizes.observe(box);

  function frame(): void {
    const moment = now();
    // Everybody gets up earlier once the floors have made up their minds
    const { voteEnds, next } = model.stage?.t === 'morning' ? model.stage : morning;
    const voting = !last && moment < voteEnds;
    const until = voting ? voteEnds : next;
    countdown.show(until - moment, Math.max(TEAM.countdownMs, until - (voting ? morning.now : voteEnds)), voting ? 'Katlar oyluyor' : last ? 'Çatıya çıkıyoruz' : `${morning.night + 1}. gece başlıyor`, { close: !voting });
    if (!plan) fit();
    if (plan && moment - drawnAt >= PICTURE_MS) {
      drawnAt = moment;
      house.draw(houseAt(plan, moment));
    }
  }

  /** The building says how the night went: the sun climbs it, and passes by those who have fallen. */
  function houseAt(at: HousePlan, moment: number): HouseMoment {
    const time = moment / 1000;
    const age = calm ? Infinity : (moment - morning.now) / 1000;
    const day = Math.min(1, Math.max(0, (morning.next - moment) / DUSK_MS));
    const sun = (level: number): number => ease(age, SUNRISE.starts + (level + 1) * SUNRISE.step, SUNRISE.starts + (level + 1) * SUNRISE.step + SUNRISE.takes) * day;
    const alive = (level: number): boolean => level < 1 || morning.floors[level - 1]?.alive === true;
    return {
      plan: at, rest: at, name: model.building ?? 'Ekip Gecesi', time, calm,
      watching: [...model.people.values()].filter((p) => p.watch).map((p) => plumageOf(p.id)),
      night: mix(0.18, mix(0.72, 0.93, ease(age, 0, 2.4)), day),
      floors: morning.floors.map((f, i) => {
        const brief = { meter: f.next, alive: f.alive, score: f.score, heads: 0, guests: 0, help: 0, chain: 0, danger: false, rings: [], lamps: 0, who: [] };
        const people = f.alive ? model.crewOf(i).filter((p) => p.here).map((p, n) => ({ id: p.name, dress: dressOf(p), home: null, waving: false, ...strollOf(p.name, n, time) })) : [];
        return { index: i, mood: moodOf(brief), percent: percentOf(brief.meter), panes: panesOf(brief, i, moment), people };
      }),
      base: { power: 0.5, alarm: 0, held: morning.floors.map(() => true), people: [] },
      power: (level) => (alive(level) ? 1 : 0),
      outside: mixRgb([120, 118, 160], [206, 188, 196], sun(0)),
      light: (level) => mixRgb(BEFORE, level < 0 ? [150, 140, 156] : alive(level) ? SUNLIT : SHADOW, sun(level)),
      call: () => 0, beat: 0, glow: 1, wayDown: 0, cabin: null,
    };
  }

  return {
    el, frame, focus: () => heading.focus({ preventScroll: true }),
    stop(): void {
      sizes.disconnect();
      cancelAnimationFrame(frameId);
    },
  };
}
