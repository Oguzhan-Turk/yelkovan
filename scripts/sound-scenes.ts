/**
 * What is played, and when, in three whole scenes: for measure-sound.ts. The events come from the
 * real rules and the real bots; what is heard of them follows play.ts and team/play-view.ts.
 */
import { planNight, type WorldEvent } from '../src/engine';
import { playNight, SLOW_BOT } from '../src/engine/bot';
import { createRng, pick } from '../src/engine/rng';
import { LIGHTHOUSE } from '../src/settings/lighthouse';
import { OFFICE } from '../src/settings/office';
import { TEAM } from '../src/team/config';
import type { ServerMessage } from '../src/team/protocol';
import { Party } from '../src/team/testing';
import type { About } from '../src/ui/sound';
import type { SoundName } from '../src/ui/instruments';
import { nearestStation } from '../src/ui/last-seconds';
import { actionSound, placeSound } from '../src/ui/place-sounds';
import { TeamModel } from '../src/ui/team/model';

export interface SceneCue { readonly at: number; readonly name: SoundName; readonly combo: number; readonly about?: About }
export interface Timeline {
  readonly name: string;
  readonly seconds: number;
  readonly cues: readonly SceneCue[];
  /** The place whose night is heard under it. */
  readonly bed?: string;
}

/** Everything starts a moment after the recording does. */
const LEAD = 1;
const TAIL = 3.5;

function lighthouseNight(): Timeline {
  const cues: SceneCue[] = [];
  let seconds = 0;
  playNight(LIGHTHOUSE, planNight(LIGHTHOUSE, { seed: 12, night: 4, tier: 4 }), SLOW_BOT, undefined, 0, (world) => {
    const { game } = world;
    const play = (name: SoundName, combo = 1, about?: About): void => void cues.push({ at: LEAD + game.elapsed, name, combo, ...(about ? { about } : {}) });
    const hear = (events: readonly WorldEvent[]): void => {
      seconds = game.elapsed;
      for (const e of events) {
        if (e.type === 'spawn' && !e.incident.chain) {
          const own = placeSound(LIGHTHOUSE.id, 'spawn', e.incident);
          if (own !== null) play(own ?? 'alarm', 1, { station: e.incident.station });
        } else if (e.type === 'resolve' && e.outcome === 'timeout') play('timeout');
        else if (e.type === 'hour' || e.type === 'rest') play(e.type);
        else if (e.type === 'chain' && e.phase !== 'failed') play(e.phase === 'open' ? 'chain' : 'chainSolved');
        else if (e.type === 'end') play(e.status === 'won' ? 'win' : 'lose');
      }
    };
    const advance = world.advance.bind(world), act = world.act.bind(world);
    world.advance = (dt) => {
      const events = advance(dt);
      hear(events);
      return events;
    };
    world.act = (action) => {
      const events = act(action);
      const done = events?.find((e) => e.type === 'resolve');
      if (done) {
        const good = done.outcome === 'correct';
        play(good ? actionSound(LIGHTHOUSE.id, action) : 'wrong', game.combo);
        const own = good ? placeSound(LIGHTHOUSE.id, 'solved', done.incident) : undefined;
        if (own) play(own);
      }
      hear(events ?? []);
      return events;
    };
  });
  return { name: 'night', seconds: LEAD + seconds + TAIL, cues, bed: LIGHTHOUSE.id };
}

/** The second night of a round for four, heard by one of them. */
function teamFloor(): Timeline {
  const party = new Party(3, 4);
  const cues: SceneCue[] = [];
  const model = new TeamModel();
  const line = party.transports[0]!, bot = party.bots[0]!;
  const did = new Map<number, Parameters<typeof actionSound>[1]>();
  let began = 0, ended = 0, bell = -Infinity;
  const now = (): number => party.network.now;
  const listening = (): boolean => began > 0 && ended === 0;
  const play = (name: SoundName, combo = 1, about?: About): void => {
    if (listening()) cues.push({ at: LEAD + (now() - began) / 1000, name, combo, ...(about ? { about } : {}) });
  };
  const spot = (): { x: number; y: number } => bot['position'];
  const whose = (station: string): 'own' | 'others' => (nearestStation(OFFICE.room.stations, spot()) === station ? 'own' : 'others');
  const send = line.send.bind(line), inner = line.onMessage;
  line.send = (m) => {
    if (m.t === 'act') did.set(m.id, m.a);
    send(m);
  };
  line.onMessage = (m: ServerMessage) => {
    inner(m);
    if (m.t === 'night' && m.night === 2) began = m.starts;
    for (const news of model.hear(m)) {
      if (news.n === 'stage' && model.stage?.t === 'morning' && listening()) {
        play('win');
        ended = now();
      } else if (news.n === 'answer') {
        if (news.answer.r === 'right') play(actionSound(OFFICE.id, did.get(news.answer.id)!));
        else if (news.answer.r === 'wrong') play('wrong');
      } else if (news.n === 'place') play('hour');
      else if (news.n === 'event') {
        const e = news.event;
        if (e.e === 'open' && !e.alarm.chain && now() - bell > 1200) {
          bell = now();
          play('alarm', 1, { station: e.alarm.station, whose: whose(e.alarm.station) });
        } else if (e.e === 'close' && e.how === 'timeout') play('timeout', 1, { whose: whose(e.station) });
        else if (e.e === 'chain' && e.is !== 'failed') play(e.is === 'open' ? 'chain' : 'chainSolved');
        else if (e.e === 'rested' && e.by === model.id) play('rest');
        else if (e.e === 'fell') play('lose');
        else if (e.e === 'blackout') play(e.is === 'on' ? 'chain' : e.is === 'solved' ? 'win' : 'timeout');
        else if (e.e === 'trace') play('tick', 1, { whose: 'others' });
      }
    }
  };
  bot.start(TEAM.nights.min);
  party.until(() => ended > 0);
  return { name: 'team-floor', seconds: LEAD + (ended - began) / 1000 + TAIL, cues, bed: OFFICE.id };
}

/** Somebody finds out that the picture answers: a poke every second or two, some of them on the same cat. Made up, not simulated. */
function home(): Timeline {
  const rng = createRng(5);
  const cues: SceneCue[] = [{ at: LEAD, name: 'lightOn', combo: 1 }, { at: LEAD + 0.55, name: 'intro', combo: 1 }];
  const pokes: readonly SoundName[] = ['meow', 'meow', 'purr', 'toot', 'lamp', 'lamp', 'lamp', 'press', 'press'];
  let name: SoundName = 'meow';
  for (let at = LEAD + 4; at < 58; at += 0.7 + rng() * 1.6) {
    if (rng() < 0.7) name = pick(rng, pokes);
    cues.push({ at, name, combo: 1 });
  }
  return { name: 'home', seconds: 62, cues };
}

export const timelines = (): Timeline[] => [lighthouseNight(), teamFloor(), home()];
