import { CAT_GAME } from '../../content/cat-game';
import { TEAM_TOOLS } from '../../content/team-tools';
import { TEAM } from '../../team/config';
import { h, setText } from '../dom';
import { formatMeter } from '../format';
import { bluffs, createCountdown, createVerdict, guestsOf, nextNight, type Morning } from './dawn-parts';
import type { DawnShow } from './dawn-show';
import type { TeamModel } from './model';

/** Next to the room in the morning, where the device was all night: what came of the night, and how long this takes. */
export function createDawnPanel({ model, morning, newBluffs }: { readonly model: TeamModel; readonly morning: Morning; readonly newBluffs: boolean }) {
  const { last = false } = morning;
  const own = model.home === null ? null : (morning.floors[model.home] ?? null);
  const heading = h('h1', {});
  const meter = h('strong', { class: 'num' });
  const countdown = createCountdown();
  const verdict = createVerdict(model);
  const guests = guestsOf(model);
  const next = last ? null : nextNight(morning);
  const news = newBluffs && !last ? bluffs() : null;
  const el = h('section', { class: 'dawn-panel', 'aria-label': `${morning.night}. gece bitti` }, h('div', { class: 'plate dawn-panel__head' }, h('div', { class: 'dawn-panel__line' }, heading, meter), countdown.el), verdict.el, ...[guests, news, next].flatMap((e) => e ?? []));

  function render(now: number, show: DawnShow): void {
    const { stage } = model;
    if (stage?.t !== 'morning') return;
    const { trial } = stage;
    const asking = show.isAsking(now);
    const age = show.sinceVerdict(now);
    const reading = age >= 0 && now < (trial?.shows ?? 0);
    const choosing = show.isChoosing(now);
    const won = model.votes?.won ?? null;
    setText(heading, asking ? CAT_GAME.vote.title : won !== null ? TEAM_TOOLS[stage.tools[won]!].name : `${stage.night}. gece bitti`);
    if (own) {
      // A morning told again already has both in it
      const worth = own.alive && model.verdict && stage.now < (trial?.ends ?? 0) && age >= 2 ? model.verdict.worth : 0;
      setText(meter, own.alive ? formatMeter(own.next + worth) : 'söndü');
    }
    verdict.show(age, reading || last);
    const until = asking ? trial!.ends : choosing ? stage.voteEnds : stage.next;
    const whole = asking ? TEAM.cat.voteMs : choosing ? TEAM.tools.chooseMs : last ? TEAM.cat.verdictMs : TEAM.countdownMs + 4_000;
    countdown.show(until - now, whole, asking || choosing ? 'Oylama sürüyor' : last ? 'Çatıya çıkıyoruz' : `${stage.night + 1}. gece başlıyor`, { paused: reading && !last, close: !asking && !choosing && !reading });
    // One thing at a time: what comes next has to wait for who it was
    for (const later of [guests, news, next]) if (later) later.hidden = asking || reading;
  }
  return { el, render };
}
