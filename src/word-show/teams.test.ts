import { describe, expect, it } from 'vitest';
import type { RoomInfo } from '../word-game/protocol';
import { hintOf, leads, maySit, missing, sameTeams, uneven } from './teams';
import { game, room, type Seat } from './testing';

const info = (blue: number, red: number, more: Partial<RoomInfo> & { standing?: number; owls?: number } = {}): RoomInfo => {
  const { standing = 0, owls = 0, ...rest } = more;
  const seats = [...Array(blue).fill('blue'), ...Array(red).fill('red'), ...Array(standing).fill(null), ...Array(owls).fill('owl')] as RoomInfo['people'][number]['seat'][];
  return {
    phase: 'waiting', people: seats.map((seat, i) => ({ id: i + 1, name: `N${i}`, look: 'blue', seat, here: true, told: false })),
    mics: { blue: null, red: null }, ready: false, host: 1, open: false, mix: null, played: [], streaks: {}, came: null, pace: null, clap: null, ...rest,
  };
};
const said = (r: RoomInfo): string => missing(r).map((m) => ('team' in m ? `${m.t}:${m.team}` : m.t)).join(' ');

describe('what is missing', () => {
  const held = { mics: { blue: 1, red: 9 } };
  it('is an empty seat first, then a microphone', () => {
    expect(said(info(0, 0))).toBe('seat:blue seat:red');
    expect(said(info(1, 0))).toBe('seat:blue mic:blue');
    expect(said(info(1, 4))).toBe('seat:blue mic:blue mic:red');
    expect(said(info(0, 4, held))).toBe('seat:blue');
    expect(said(info(2, 2))).toBe('mic:blue mic:red');
    expect(said(info(2, 2, { mics: { blue: 1, red: null } }))).toBe('mic:red');
    expect(said(info(2, 2, held))).toBe('');
  });
  it('is the lever for two who sit opposite one another and have nobody else', () => {
    expect(said(info(1, 1, { ...held, owls: 1 }))).toBe('lever');
    expect(said(info(1, 1, { ...held, standing: 1 }))).toBe('seat:blue seat:red people');
  });
  it('is whoever stands around only while seats are empty', () => {
    expect(said(info(0, 0, { standing: 2 }))).toBe('seat:blue seat:red people');
    expect(said(info(2, 2, { standing: 1 }))).toBe('mic:blue mic:red');
  });
  it('is nothing exactly when the room is ready', () => {
    const r = room(6);
    let ready = 0;
    const steps: [number, Parameters<typeof r.say>[1]][] = [
      [0, { t: 'seat', to: 'blue' }], [0, { t: 'mic', team: 'blue' }], [1, { t: 'seat', to: 'blue' }], [2, { t: 'seat', to: 'blue' }], [3, { t: 'seat', to: 'blue' }],
      [3, { t: 'seat', to: 'red' }], [3, { t: 'mic', team: 'red' }], [4, { t: 'seat', to: 'red' }], [2, { t: 'seat', to: 'red' }], [1, { t: 'seat', to: 'red' }], [0, { t: 'hand', to: 0 }], [0, { t: 'mix' }],
    ];
    for (const [who, message] of steps) {
      r.say(r.seats[who]!, message);
      const now = r.seats[5]!.client.room!;
      expect(missing(now).length === 0, JSON.stringify(message)).toBe(now.ready);
      ready += Number(now.ready);
    }
    expect(ready).toBeGreaterThan(2);
  });
});

it('towers are uneven by two or more, but a team of three may play alone', () => {
  expect(uneven(info(3, 2))).toBeNull();
  expect(uneven(info(4, 2))).toBe('red');
  expect(uneven(info(1, 3))).toBe('blue');
  expect(uneven(info(3, 0))).toBeNull();
  expect(uneven(info(4, 0))).toBe('red');
});

it('the first one starts, and after a while everybody who sits', () => {
  const r = info(2, 1, { standing: 1 });
  expect([1, 2, 3, 4].map((id) => leads(r, id))).toEqual([true, false, false, false]);
  expect([1, 2, 3, 4].map((id) => leads({ ...r, open: true, host: 4 }, id))).toEqual([true, true, true, true]);
  expect(leads({ ...r, open: true }, 4)).toBe(false);
});

describe('chairs', () => {
  it('are free for whoever watches as the rules have it, and after the game the teams are the same until somebody moves', () => {
    const g = game();
    const chairs = (s: Seat): string => (['blue', 'red'] as const).filter((t) => maySit(s.client, t)).join();
    expect(chairs(g.owl)).toBe('blue,red');
    expect(chairs(g.off.desks[0]!)).toBe('');
    g.say(g.owl, { t: 'sit', to: 'red' });
    expect(g.owl.client.view!.you.role).toBe('guesser');
    // Up again: back to where they were, and nowhere else
    g.say(g.owl, { t: 'sit', to: 'owl' });
    expect(chairs(g.owl)).toBe('red');
    const late = g.seats[7]!;
    expect(chairs(late)).toBe('blue,red');
    g.say(late, { t: 'sit', to: 'blue' });
    expect(chairs(late)).toBe('');

    g.say(g.on.teller, { t: 'clue', word: 'ÖZNE', number: 1 });
    const cat = g.card('cat');
    for (const s of g.on.desks) g.say(s, { t: 'dart', on: cat });
    if (g.on.teller === g.seats[0]) g.say(late, { t: 'dart', on: cat });
    g.say(g.on.desks[0]!, { t: 'open', card: cat });
    const c = g.owl.client;
    expect(c.view!.over).not.toBeNull();
    expect(sameTeams(c.room!, c.view)).toBe(true);
    expect(maySit(c, 'red')).toBe(false);
    g.say(late, { t: 'seat', to: 'red' });
    expect(sameTeams(g.owl.client.room!, g.owl.client.view)).toBe(false);
  });
});

describe('what a dull start says by itself', () => {
  const line = (r: RoomInfo): string | undefined => hintOf(r, 1)?.line;
  const apart = 'İki kişiyseniz aynı kuleye oturun, karşınıza Hayali Rakip çıkar.';

  it('asks one alone for another and lights the invitation', () => {
    expect(hintOf(info(1, 0), 1)).toMatchObject({ line: 'Bir kişi daha lazım. Daveti gönder.', invite: true, asks: [] });
    expect(line(info(0, 0, { standing: 1 }))).toBe('Bir kişi daha lazım. Daveti gönder.');
  });

  it('sends two who sit apart to one tower, and lights the chair beside the other one', () => {
    expect(hintOf(info(1, 1), 1)).toEqual({ line: apart, asks: [{ t: 'seat', team: 'red' }], chair: 'red', invite: false });
    expect(hintOf(info(1, 1), 2)?.chair).toBe('blue');
    expect(hintOf(info(1, 0, { standing: 1 }), 1)?.chair).toBe('blue');
    expect(hintOf(info(0, 0, { standing: 2 }), 1)).toMatchObject({ line: apart, chair: null, asks: [{ t: 'seat', team: 'blue' }, { t: 'seat', team: 'red' }] });
  });

  it('names the chair or the microphone that is missing otherwise', () => {
    expect(line(info(2, 0))).toBe('Mavi kulenin mikrofonunu biri alsın.');
    expect(line(info(2, 2))).toBe('İki kulede de mikrofonu biri alsın.');
    expect(line(info(1, 4))).toBe('Mavi kulede bir kişi daha lazım.');
    expect(line(info(0, 0, { standing: 4 }))).toBe('Önce iki kuleye de oturun.');
  });

  it('is silent when a game could start', () => {
    expect(hintOf(info(2, 2, { ready: true }), 1)).toBeNull();
    expect(hintOf(info(2, 2, { mics: { blue: 1, red: 3 } }), 1)).toBeNull();
  });
});
