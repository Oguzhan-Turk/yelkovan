import { describe, expect, it } from 'vitest';
import { NEW_PROFILE, finishTeamGame, parseProfile, serializeProfile } from '../../meta/profile';
import { NEW_TEAM_RECORD, countGame, parseTeamRecord, weekOf, type TeamGame } from '../../meta/team-record';
import { roomHash, roomOf, serverAddress } from '../../meta/team-link';
import { BASEMENT } from '../../team/building';
import { TEAM } from '../../team/config';
import type { BlackoutInfo, FloorBrief } from '../../team/protocol';
import { Party } from '../../team/testing';
import { Diary } from './diary';
import { Director } from './director';
import { TeamModel, type News } from './model';
import { taskOf, type Task } from './task';
import { readServer } from './wire';

/** Sits next to a bot and hears what it hears. */
function shadow(party: Party, index: number) {
  const model = new TeamModel();
  const news: News[] = [];
  const t = party.transports[index]!;
  const { onMessage } = t;
  // The welcome came before we did
  model.hear({ t: 'welcome', v: 1, now: 0, id: party.bots[index]!.id, key: 'k', back: false });
  t.onMessage = (raw) => {
    const m = readServer(raw);
    if (m) news.push(...model.hear(m));
    onMessage(raw);
  };
  return { model, news };
}

describe('the model, next to a player in a real game', () => {
  const party = new Party(11, 9, 1);
  const { model, news } = shadow(party, 4);
  const cat = shadow(party, 9);
  const tasks = new Map<string, Task>();
  const director = new Director();
  const shots: string[] = [];
  let text: string | null = null;
  const diary = new Diary({ load: () => text, save: (t) => (text = t) });
  let heardNews = 0;
  let mismatches = 0;
  party.bots[0]!.start(3);
  party.until(() => party.host.phase === 'end', () => {
    const bot = party.bots[4]!;
    const now = party.network.now;
    for (; heardNews < news.length; heardNews++) diary.note(news[heardNews]!, model);
    if (model.here.at !== bot.at) mismatches += 1;
    const task = taskOf(model, now, () => null);
    if (task) tasks.set(task.title.replace(/:.*/, ''), task);
    if (cat.model.stage?.t === 'night') {
      const shot = director.next({ now, floors: cat.model.brief, blackout: cat.model.blackout });
      if (shots.at(-1) !== shot.why) shots.push(shot.why);
    }
  });

  it('is always where the player is, with everybody who is there', () => {
    expect(mismatches).toBe(0);
    expect(model.people.size).toBe(10);
    expect(model.stage?.t).toBe('end');
  });

  it('has something to say when the building needs people, and stays quiet otherwise', () => {
    expect([...tasks.keys()]).toEqual(expect.arrayContaining(['Zincir', 'Sigorta attı!']));
    const chain = tasks.get('Zincir')!;
    expect(chain.slots).toHaveLength(3);
    expect(chain.ends).toBeGreaterThan(0);
    for (const { title, line } of tasks.values()) {
      expect(`${title} ${line}`).not.toMatch(/undefined|NaN|null/);
      // One line of a small phone
      expect(line.length, line).toBeLessThanOrEqual(44);
      // What we hold is said in the title alone
      if (!title.endsWith(' sende.')) expect(line, title).not.toBe('');
    }
    expect(chain.line).toMatch(/^(Birer kişi: doğru düğmeye bas, yerinde kal\.|Yerinde kal)/);
    expect(tasks.get('Sigorta attı!')!.line).toBe('Bir kişi asansörle bodruma insin.');
  });

  it('gives the camera something to do: the basement, chains, and a tour in between', () => {
    expect(shots).toContain('blackout');
    expect(shots.some((s) => s.startsWith('chain'))).toBe(true);
    expect(new Set(shots.filter((s) => s.startsWith('tour'))).size).toBeGreaterThan(1);
  });

  it('writes down the game once, however often it is counted', () => {
    const game = diary.close(model, 'room', 3)!;
    expect(game).toMatchObject({ played: true, watched: false, day: 3 });
    const first = finishTeamGame(NEW_PROFILE, game);
    expect(first.earned.map((b) => b.id)).toContain('ekip-ilk');
    expect(first.profile.team).toMatchObject({ games: 1, weeks: [0] });
    const again = finishTeamGame(parseProfile(serializeProfile(first.profile)), game);
    expect(again.earned).toEqual([]);
    expect(again.profile.team).toEqual(first.profile.team);
  });

  it('a cat that saw it all has watched a game', () => {
    const watched = new Diary({ load: () => JSON.stringify({ nights: [1, 2, 3] }), save: () => {} }).close(cat.model, 'room', 1)!;
    expect(watched).toMatchObject({ played: false, watched: true, wentDown: false });
    expect(finishTeamGame(NEW_PROFILE, watched).earned.map((b) => b.id)).toEqual(['ekip-kedi']);
    const late = new Diary({ load: () => '{"nights":[3]}', save: () => {} }).close(cat.model, 'room', 1)!;
    expect(late.watched).toBe(false);
    expect(finishTeamGame(NEW_PROFILE, late).profile).toBe(NEW_PROFILE);
  });
});

describe('what the room remembers', () => {
  const FLOOR: FloorBrief = { meter: 100_000, score: 0, alive: true, heads: 4, guests: 0, help: 0, chain: 0, danger: false, rings: [], lamps: 0, who: [] };
  const dot = (id: number, flags = 0) => [id, 50, 50, 100, flags] as const;
  const alarm = (id: number, station: string) => ({ id, station, say: null, sounds: null, text: 'x', clue: null, chain: true, ends: 9000, lasts: 9000 });
  const close = (id: number, station: string, by: number | null) => ({ e: 'close', id, station, how: by === null ? 'timeout' : 'correct', points: 1, cost: 0, by }) as const;
  /** Player 1 of floor `home`, on floor 0. */
  function room(home = 0) {
    const model = new TeamModel();
    model.hear({ t: 'welcome', v: 1, now: 0, id: 1, key: 'k', back: false });
    model.hear({ t: 'people', host: 1, people: [1, 2, 3].map((id) => ({ id, name: `P${id}`, look: 'blue', watch: false, home, here: true })) });
    const night = (n: number) => model.hear({ t: 'night', now: 0, night: n, of: 3, floors: 2, starts: 0, ends: 90_000, hourMs: 15_000, surprise: null, cats: false });
    night(1);
    const chain = FLOOR.chain + 9000;
    model.hear({ t: 'place', now: 0, at: 0, x: 50, y: 50, to: null, opens: 0, rules: null, alarms: [alarm(1, 'odeme'), alarm(2, 'giris')], goods: null, perks: [], traces: [] });
    model.hear({ t: 's', now: 0, at: 0, p: [dot(1), dot(2), dot(3)], b: [{ ...FLOOR, chain }, FLOOR] });
    return { model, night };
  }

  it('nobody who has left', () => {
    const { model } = room();
    model.hear({ t: 's', now: 125, at: 0, p: [dot(1), dot(3)] });
    expect([...model.figures.keys()]).toEqual([1, 3]);
    model.hear({ t: 'people', host: 1, people: [...model.people.values()].filter((p) => p.id !== 2) });
    expect([...model.people.keys()]).toEqual([1, 3]);
  });

  it('the fuse only while it is out', () => {
    const { model } = room();
    model.hear({ t: 's', now: 125, at: 0, x: { ends: 45_000, held: [false, false], lit: 0, down: [] } });
    expect(model.blackout).not.toBeNull();
    model.hear({ t: 's', now: 250, at: 0 });
    expect(model.blackout).not.toBeNull();
    model.hear({ t: 's', now: 375, at: 0, x: null });
    expect(model.blackout).toBeNull();
  });

  it('nothing of the night before: no votes, no darkness', () => {
    const { model, night } = room();
    model.hear({ t: 'votes', counts: [1, 0, 0], won: 0 });
    model.hear({ t: 's', now: 125, at: 0, x: { ends: 45_000, held: [false, false], lit: 0, down: [] } });
    night(2);
    expect(model.votes).toBeNull();
    expect(model.blackout).toBeNull();
  });

  it('no numbers of another game', () => {
    const { model } = room();
    const numbers = { solved: 3, wrong: 0, asGuest: 0, rides: 0, coffees: 0, chains: 0 };
    model.hear({ t: 'own', numbers });
    expect(model.own).toEqual(numbers);
    model.hear({ t: 'lobby', now: 0, building: 'Han', cats: true, lift: { game: 'night', nights: 3 }, doors: 1 });
    expect(model.own).toBeNull();
    model.hear({ t: 'own', numbers });
    model.hear({ t: 'draw', now: 0, ends: 4500, floors: 1 });
    expect(model.own).toBeNull();
  });

  it('no chain that is over, even if it only sees that from the floor', () => {
    const { model } = room();
    model.hear({ t: 's', now: 125, at: 0, p: [dot(1, 8), dot(2)] });
    expect(model.isHolding).toBe(true);
    model.hear({ t: 's', now: 250, at: 0, b: [FLOOR, FLOOR] });
    expect(model.isHolding).toBe(false);
    expect(model.alarms.size).toBe(2);
    expect(model.openChain()).toEqual([]);
    expect(taskOf(model, 60_000, () => null)).toBeNull();
  });

  it('no chain on coming back until the building says that one is open', () => {
    for (const open of [true, false]) {
      // The break came in the middle of a chain
      const { model } = room();
      model.hear({ t: 'welcome', v: 1, now: 5000, id: 1, key: 'k', back: true });
      model.hear({ t: 'place', now: 5000, at: 0, x: 50, y: 50, to: null, opens: 0, rules: null, alarms: [alarm(2, 'giris')], goods: null, perks: [], traces: [] });
      expect(model.openChain()).toEqual([]);
      expect(model.chainAt).toEqual([]);
      model.hear({ t: 's', now: 5125, at: 0, p: [dot(1)], b: [{ ...FLOOR, chain: open ? 9000 : 0 }, FLOOR] });
      expect(model.openChain().map((a) => a.id)).toEqual(open ? [2] : []);
      expect(model.chainAt).toEqual(open ? ['giris'] : []);
      expect(taskOf(model, 60_000, () => null) !== null).toBe(open);
    }
  });

  it('the name over the door, also for whoever comes in the middle', () => {
    const { model } = room();
    model.hear({ t: 'welcome', v: 1, now: 0, id: 1, key: 'k', back: true, building: 'Sis Han' });
    expect(model.building).toBe('Sis Han');
    // An older server does not say
    model.hear({ t: 'welcome', v: 1, now: 0, id: 1, key: 'k', back: true });
    expect(model.building).toBe('Sis Han');
  });

  it('who has helped with a chain on another floor, also with the very last press', () => {
    for (const [home, by, guest] of [[1, 1, true], [1, 2, false], [0, 1, false]] as const) {
      const { model } = room(home);
      const diary = new Diary({ load: () => null, save: () => {} });
      const ev = [close(1, 'odeme', 3), close(2, 'giris', by), { e: 'chain', is: 'solved', title: 'x', points: 1 }] as const;
      for (const news of model.hear({ t: 's', now: 250, at: 0, ev, b: [FLOOR, FLOOR] })) diary.note(news, model);
      model.hear({ t: 'end', building: 'Han', full: false, asleep: false, bonus: 0, floors: [], people: [] });
      expect(diary.close(model, 'r', 1)!.guestChain, `${home} ${by}`).toBe(guest);
    }
  });
});

describe('the director', () => {
  const quiet: FloorBrief = { meter: 100_000, score: 0, alive: true, heads: 4, guests: 0, help: 0, chain: 0, danger: false, rings: [], lamps: 0, who: [] };
  const run = (seconds: number, at: (t: number) => { floors: FloorBrief[]; blackout?: BlackoutInfo | null }) => {
    const director = new Director();
    const cuts: { t: number; at: number; why: string }[] = [];
    for (let now = 0; now < seconds * 1000; now += 100) {
      const { floors, blackout = null } = at(now);
      const shot = director.next({ now, floors, blackout });
      if (cuts.at(-1)?.why !== shot.why) cuts.push({ t: now, at: shot.at, why: shot.why });
    }
    return cuts;
  };

  it('tours a quiet building without hurry', () => {
    const cuts = run(60, () => ({ floors: [quiet, quiet, quiet] }));
    expect(cuts.map((c) => c.at)).toEqual([0, 1, 2, 0, 1]);
    cuts.slice(1).forEach((c, i) => expect(c.t - cuts[i]!.t).toBeGreaterThanOrEqual(12_000));
  });

  it('cuts to a chain, and to the basement when the lights go out', () => {
    const cuts = run(40, (t) => ({
      floors: [quiet, { ...quiet, chain: t > 5000 && t < 15_000 ? 15_000 : 0 }, quiet],
      blackout: t > 20_000 && t < 30_000 ? { ends: 65_000, held: [true, false, false], lit: 0, down: [] } : null,
    }));
    expect(cuts.find((c) => c.why === 'chain 1')!.t).toBeLessThan(6000);
    expect(cuts.find((c) => c.why === 'blackout')).toMatchObject({ at: BASEMENT });
  });

  it('never flickers between two floors that both need attention', () => {
    const cuts = run(60, (t) => ({ floors: [{ ...quiet, meter: 99_100 + Math.sin(t / 300) * 20 }, { ...quiet, meter: 99_100 + Math.cos(t / 300) * 20 }] }));
    cuts.slice(1).forEach((c, i) => expect(c.t - cuts[i]!.t).toBeGreaterThanOrEqual(2500));
  });
});

describe('what stays', () => {
  const game = (over: Partial<TeamGame> = {}): TeamGame => ({ fingerprint: 'a', day: 1, full: false, watched: false, played: true, wentDown: false, guestChain: false, ...over });

  it('counts weeks from Monday to Sunday', () => {
    expect([1, 7, 8, 14, 0, -6, -7].map(weekOf)).toEqual([0, 0, 1, 1, -1, -1, -2]);
    let record = NEW_TEAM_RECORD;
    [1, 3, 8, 15, 22].forEach((day, i) => { record = countGame(record, game({ day, fingerprint: `g${i}` })); });
    expect(record).toMatchObject({ games: 5, weeks: [0, 1, 2, 3] });
  });

  it('a Tam Bina among co-workers is a number, but no badge', () => {
    let { profile, earned } = finishTeamGame(NEW_PROFILE, game({ full: true, solo: true, wentDown: true, guestChain: true }));
    // What somebody has done with their own hands counts
    expect(earned.map((b) => b.id).sort()).toEqual(['ekip-bodrum', 'ekip-ilk', 'ekip-konuk-zincir']);
    for (const f of ['b', 'c', 'd']) ({ profile } = finishTeamGame(profile, game({ fingerprint: f, full: true, solo: true })));
    expect(profile.team).toMatchObject({ games: 4, full: 4, fullAlone: 4 });
    ({ profile, earned } = finishTeamGame(profile, game({ fingerprint: 'e', full: true })));
    expect(earned.map((b) => b.id)).toEqual(['ekip-tam']);
    expect(parseTeamRecord(JSON.parse(JSON.stringify(profile.team)))).toEqual(profile.team);
    // From before there were co-workers
    expect(parseTeamRecord({ games: 3, full: 3 })).toMatchObject({ full: 3, fullAlone: 0 });
  });

  it('is read back carefully', () => {
    for (const bad of [null, 5, 'x', [], {}]) expect(parseTeamRecord(bad)).toEqual(NEW_TEAM_RECORD);
    expect(parseTeamRecord({ games: 2, full: 9, watched: -1, weeks: [1, 'x', 1, 2.5, 3], counted: ['ab', '<b>', 5] })).toEqual({ games: 2, full: 2, fullAlone: 0, watched: 0, weeks: [1, 3], counted: ['ab'], countedAt: [] });
  });
});

describe('links and addresses', () => {
  const id = '0123456789abcdef'.repeat(4);
  it('finds a room in a fragment, a link or a whole message, and nowhere else', () => {
    for (const text of [`#${roomHash(id)}`, roomHash(id), `https://x.dev/oyun/#oda.${id}`, ` Gelin: https://x.dev/#oda.${id} bekliyoruz`]) expect(roomOf(text), text).toBe(id);
    for (const text of ['', '#m2.abc', `#oda.${id}a`, `#oda.${id.slice(1)}`, `#oda.${id.toUpperCase()}`, id, 'https://x.dev']) expect(roomOf(text), text).toBeNull();
  });
  it('makes both addresses from either spelling, and none from nonsense', () => {
    expect(serverAddress('https://rooms.x.dev/')).toEqual({ http: 'https://rooms.x.dev', ws: 'wss://rooms.x.dev' });
    expect(serverAddress('wss://rooms.x.dev')).toEqual({ http: 'https://rooms.x.dev', ws: 'wss://rooms.x.dev' });
    expect(serverAddress('http://localhost:8788')).toEqual({ http: 'http://localhost:8788', ws: 'ws://localhost:8788' });
    for (const bad of ['', undefined, 'rooms.x.dev', 'ftp://x', 'javascript:alert(1)']) expect(serverAddress(bad), String(bad)).toBeNull();
  });
  it('knows the biggest room', () => expect(TEAM.floors.at(-1)).toBe(TEAM.maxPlayers));
});
