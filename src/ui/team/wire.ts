import { ACTIONS, PERK_IDS, type ConditionKind, type Perk } from '../../engine';
import { cleanName } from '../../meta/challenge';
import { toLook } from '../../meta/look';
import { isWearCode } from '../../meta/wardrobe';
import { OFFICE } from '../../settings/office';
import {
  EMOTES, LOSSES, toEmote, cleanBuilding, readCard, type AlarmInfo, type BlackoutInfo, type Dot, type FinalFloor, type FinalPerson, type FloorBrief, type Goods, type House, type Mix, type MorningFloor, type Named, type NightNumbers, type NightRules,
  type PastWords,
  type PersonInfo, type Photo, type Robot, type RoomEvent, type RoundNews, type Row, type SeasonTable, type ServerMessage, type Visit, type WallRow, type WallTitle,
} from '../../team/protocol';
import { BUILDING_NAMES, FAREWELLS, NOTICES, TEAM_TITLES, type Farewell, type Notice, type TeamTitle } from '../../team/words';
import { TEAM } from '../../team/config';
import { COUNTS } from '../../team/record';
import { TITLE_IDS } from '../../team/word-titles';
import { readSign } from '../../team/flag';
import { NEW_LIFT, readLift, type LiftNow } from '../../team/lift';
import { TWISTS } from '../../team/week';
import { PRANKS, VERDICTS, type PrankKind, type Trace } from '../../team/cat';
import { ALL_STORIES } from '../../team/gazette';
import { LOOT, SUPPLIES, THINGS, TOOLS, type Loose, type Loot, type Thing, type Tool } from '../../team/things';

type Fields = Readonly<Record<string, unknown>>;

const MAX_PEOPLE = 60;
const MAX_FLOORS = TEAM.floors.length;
const STATIONS = new Set<string>(OFFICE.room.stations.map((s) => s.id));
const HOWS = ['correct', 'wrong', 'needless', 'timeout'] as const;

const isObject = (v: unknown): v is Fields => typeof v === 'object' && v !== null && !Array.isArray(v);
const num = (v: unknown, low = -1e15, high = 1e15): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= low && v <= high ? v : null);
const int = (v: unknown, low: number, high: number): number | null => (Number.isInteger(v) ? num(v, low, high) : null);
const id = (v: unknown): number | null => int(v, 0, 1e9);
const isPlace = (v: unknown): v is number => int(v, -3, MAX_FLOORS - 1) !== null;
const oneOf = <T extends string>(all: readonly T[], v: unknown): T | null => all.find((a) => a === v) ?? null;
/** The vacuum cleaner of the lobby. One that cannot be read is on its rounds. */
function robotOf(v: unknown): Robot | null {
  if (!isObject(v) || !isObject(v.from)) return null;
  const [since, x, y] = [num(v.since), num(v.from.x, 0, 100), num(v.from.y, 0, 100)];
  return since === null || x === null || y === null ? null : { by: id(v.by), since, from: { x, y } };
}
/** Text of the server's own making: no names, but still nothing that could blow up a layout. */
const line = (v: unknown, max = 160): string | null => (typeof v === 'string' ? v.replace(/[\p{Cc}\u202a-\u202e\u2066-\u2069]/gu, ' ').slice(0, max) : null);
const list = (v: unknown, max: number): readonly unknown[] => (Array.isArray(v) ? v.slice(0, max) : []);
/** Leaves out what cannot be read. */
const some = <T>(v: unknown, max: number, read: (item: unknown) => T | null): T[] => list(v, max).map(read).filter((item) => item !== null);
/** All or nothing, for lists whose places have a meaning. */
function every<T>(v: unknown, max: number, read: (item: unknown) => T | null): T[] | null {
  if (!Array.isArray(v) || v.length > max) return null;
  const items = v.map(read);
  return items.every((i) => i !== null) ? (items as T[]) : null;
}

/** Nobody's name in particular, for a message without a readable one. */
const buildingName = (v: unknown): string => (typeof v === 'string' ? cleanBuilding(v.slice(0, 200)) : '') || BUILDING_NAMES[0];
/** Whatever is odd about the lift, it still goes up for a night. */
const liftOf = (v: unknown): LiftNow => {
  const f = isObject(v) ? v : {};
  const leaves = num(f.leaves);
  const by = num(f.by);
  const up = isObject(f.studio) ? int(f.studio.n, 1, 1000) : null;
  return {
    ...(readLift(f) ?? NEW_LIFT), ...(leaves === null ? {} : { leaves }), ...(by === null ? {} : { by }), ...(f.open === true ? { open: true as const } : {}), ...(f.rest === true ? { rest: true as const } : {}),
    ...(up === null ? {} : { studio: { n: up, live: (f.studio as Fields).live === true } }),
    ...(isObject(f.roof) ? { roof: { games: int(f.roof.games, 0, 99) ?? 0, due: f.roof.due === true } } : {}),
  };
};
const surprise = (v: unknown): ConditionKind | null => OFFICE.surprises.find((s) => s.kind === v)?.kind ?? null;

const titleOf = (v: unknown): TeamTitle | null => (v === 'cat' ? 'owl' : typeof v === 'string' && Object.hasOwn(TEAM_TITLES, v) ? (v as TeamTitle) : null);

function person(v: unknown): PersonInfo | null {
  if (!isObject(v)) return null;
  const who = id(v.id);
  if (who === null) return null;
  // A hoodie from a later version: better in the wrong colour than not there
  const look = toLook(v.look) ?? 'blue';
  const card = readCard(v.card);
  const name = typeof v.name === 'string' ? cleanName(v.name) : '';
  return {
    id: who, name: name || `Misafir ${who}`, look, ...(isWearCode(v.wear) ? { wear: v.wear } : {}), ...(card ? { card } : {}), watch: v.watch === true, home: int(v.home, 0, MAX_FLOORS - 1), ...(int(v.seat, 0, MAX_FLOORS - 1) === null ? {} : { seat: Number(v.seat) }), here: v.here === true,
    ...(titleOf(v.title) ? { title: titleOf(v.title)! } : {}), ...(v.owner === true ? { owner: true } : {}), ...(v.flag === true ? { flag: true } : {}), ...(v.held === true ? { held: true } : {}), ...(v.bot === true ? { bot: true, ...(v.leaving === true ? { leaving: true } : {}) } : {}),
  };
}

function alarm(v: unknown): AlarmInfo | null {
  if (!isObject(v)) return null;
  const { station, clue } = v;
  const text = line(v.text);
  const [who, ends, lasts] = [id(v.id), num(v.ends), num(v.lasts, 1)];
  if (who === null || ends === null || lasts === null || text === null || typeof station !== 'string' || !STATIONS.has(station)) return null;
  const [from, to] = list(clue, 2);
  const marked = int(from, 0, text.length) !== null && int(to, 0, text.length) !== null && Number(from) < Number(to);
  return {
    id: who, station, say: line(v.say, 60), sounds: oneOf(ACTIONS, v.sounds), text, clue: marked ? [Number(from), Number(to)] : null, chain: v.chain === true, ...(oneOf(SUPPLIES, v.needs) ? { needs: oneOf(SUPPLIES, v.needs)! } : {}), ...(v.held === true ? { held: true } : {}), ends, lasts,
  };
}

function perk(v: unknown): Perk | null {
  if (!isObject(v)) return null;
  const kind = oneOf(PERK_IDS, v.id);
  return kind && { id: kind, stations: list(v.stations, 6).filter((s): s is string => typeof s === 'string' && STATIONS.has(s)) };
}

function dot(v: unknown): Dot | null {
  const [who, x, y, energy, flags] = [...list(v, 5)];
  const read = [id(who), num(x, -1000, 1000), num(y, -1000, 1000), num(energy, 0, 100), int(flags, 0, 0xffff)] as const;
  return read.some((n) => n === null) ? null : (read as unknown as Dot);
}

/** A row of whole numbers, each between 0 and its own limit. */
function ints(v: unknown, limits: readonly number[]): number[] | null {
  if (!Array.isArray(v) || v.length !== limits.length) return null;
  const read = limits.map((most, i) => int(v[i], 0, most));
  return read.includes(null) ? null : (read as number[]);
}

function brief(v: unknown): FloorBrief | null {
  if (!isObject(v)) return null;
  const [meter, score, heads, guests, help, chain] = [num(v.meter), num(v.score), int(v.heads, 0, 99), int(v.guests, 0, 99), num(v.help), num(v.chain)];
  if (meter === null || score === null || heads === null || guests === null || help === null || chain === null) return null;
  return { meter, score, alive: v.alive === true, heads, guests, help, chain, danger: v.danger === true, rings: some(v.rings, 16, (r) => ints(r, [15, 4]) as [number, number] | null), lamps: int(v.lamps, 0, 9) ?? 0, who: some(v.who, MAX_PEOPLE, (p) => ints(p, [1e9, 100, 1]) as [number, number, 0 | 1] | null) };
}

function blackout(v: unknown): BlackoutInfo | null {
  if (!isObject(v)) return null;
  const [ends, lit] = [num(v.ends), num(v.lit)];
  return ends === null || lit === null || !Array.isArray(v.held) ? null : { ends, lit, held: list(v.held, MAX_FLOORS).map((h) => h === true), down: some(v.down, MAX_PEOPLE, (p) => {
    const [who, x, floor] = Array.isArray(p) ? [int(p[0], 0, 1e9), int(p[1], 0, 100), int(p[2], -1, MAX_FLOORS - 1)] : [null, null, null];
    return who === null || x === null || floor === null ? null : ([who, x, floor] as const);
  }) };
}

const prank = (v: unknown): PrankKind | null => oneOf(PRANKS, v);
function trace(v: unknown): Trace | null {
  if (!isObject(v)) return null;
  const [k, until] = [prank(v.k), num(v.until)];
  const station = typeof v.station === 'string' && STATIONS.has(v.station) ? v.station : null;
  return !k || until === null || (k === 'fur') !== (station !== null) ? null : { k, station, until };
}

const thing = (v: unknown): Thing | null => oneOf(THINGS.filter((t) => t !== null), v);
const stationName = (v: unknown): string | null => (typeof v === 'string' && STATIONS.has(v) ? v : null);
const goodOne = (v: unknown): Loot | Tool | null => oneOf([...LOOT, ...TOOLS], v);

function goods(v: unknown): Goods | null {
  if (!isObject(v)) return null;
  return {
    loose: some(v.loose, 60, (l): Loose | null => {
      if (!isObject(l)) return null;
      const [which, what, x, y] = [id(l.id), thing(l.thing), num(l.x, -1000, 1000), num(l.y, -1000, 1000)];
      return which === null || !what || x === null || y === null ? null : { id: which, thing: what, x, y, ...(num(l.cold) === null ? {} : { cold: num(l.cold)! }) };
    }),
    tools: some(v.tools, TOOLS.length, (t) => {
      if (!isObject(t)) return null;
      const [tool, at, by, cups] = [oneOf(TOOLS, t.tool), oneOf(['home', 'carried', 'away'], t.at), id(t.by), int(t.cups, 0, 99)];
      return !tool || !at ? null : { tool, at, ...(by === null ? {} : { by }), ...(cups === null ? {} : { cups }), ...(t.used === true ? { used: true as const } : {}) };
    }),
    gone: some(v.gone, 20, goodOne), locked: goodOne(v.locked), hung: num(v.hung) ?? 0, dry: num(v.dry) ?? 0,
  };
}

function roundNews({ chosen, stolen, looted }: Fields): RoundNews {
  const [floor, tool] = isObject(chosen) ? [int(chosen.floor, 0, MAX_FLOORS - 1), oneOf(TOOLS, chosen.tool)] : [null, null];
  const [by, what] = isObject(looted) ? [id(looted.by), goodOne(looted.thing)] : [null, null];
  return { ...(floor !== null && tool ? { chosen: { floor, tool } } : {}), ...(oneOf(TOOLS, stolen) ? { stolen: oneOf(TOOLS, stolen)! } : {}), ...(by !== null && what ? { looted: { by, thing: what } } : {}) };
}

function visit(v: unknown): Visit | null {
  if (!isObject(v)) return null;
  const [who, to, helped, loot, out, by] = [id(v.who), int(v.to, 0, MAX_FLOORS - 1), int(v.helped, 0, 999), goodOne(v.loot), oneOf(['caught', 'rude'], v.out), id(v.by)];
  return who === null || to === null || helped === null ? null : { who, to, helped, ...(loot ? { loot } : {}), ...(out ? { out } : {}), ...(by === null ? {} : { by }) };
}

function rules(v: unknown): NightRules | null {
  if (!isObject(v)) return null;
  const { speed, tiredFactor, reach, drainSeconds, restSeconds, restBrokenUntil } = v;
  const read = [num(speed, 1, 500), num(tiredFactor, 0, 1), num(reach, 1, 100), num(drainSeconds, 1), num(restSeconds, 0), num(restBrokenUntil, 0, 24)];
  if (read.some((n) => n === null)) return null;
  const [a, b, c, d, e, f] = read as number[];
  return { speed: a!, tiredFactor: b!, reach: c!, drainSeconds: d!, restSeconds: e!, restBrokenUntil: f!, guide: v.guide === true };
}

function event(v: unknown): RoomEvent | null {
  if (!isObject(v)) return null;
  switch (v.e) {
    case 'open': {
      const read = alarm(v.alarm);
      return read && { e: 'open', alarm: read };
    }
    case 'close': {
      const [which, how] = [id(v.id), oneOf(HOWS, v.how)];
      if (which === null || !how || typeof v.station !== 'string' || !STATIONS.has(v.station)) return null;
      const says = line(v.says, 60);
      return { e: 'close', id: which, station: v.station, how, points: num(v.points) ?? 0, cost: num(v.cost) ?? 0, by: id(v.by), ...(says ? { says } : {}) };
    }
    case 'chain': {
      const is = oneOf(['open', 'solved', 'failed'], v.is);
      return is && { e: 'chain', is, title: line(v.title, 60) ?? '', points: num(v.points) ?? 0 };
    }
    case 'hour': {
      const hour = int(v.hour, 0, 24);
      return hour === null ? null : { e: 'hour', hour };
    }
    case 'emote': {
      const [by, k] = [id(v.by), oneOf(EMOTES, v.k)];
      return by === null || !k ? null : { e: 'emote', by, k: toEmote(k) };
    }
    case 'ease': {
      const [which, ends] = [id(v.id), num(v.ends)];
      return which === null || ends === null ? null : { e: 'ease', id: which, ends, held: v.held === true };
    }
    case 'pass': {
      const [by, to, what] = [id(v.by), id(v.to), thing(v.thing)];
      return by === null || to === null || !what ? null : { e: 'pass', by, to, thing: what };
    }
    case 'lamps': {
      const [n, by] = [int(v.n, 0, 9), id(v.by)];
      return n === null ? null : { e: 'lamps', n, ...(by === null ? {} : { by }) };
    }
    case 'owl': {
      const [by, at] = [id(v.by), num(v.at)];
      return by === null || at === null || typeof v.station !== 'string' || !STATIONS.has(v.station) ? null : { e: 'owl', by, station: v.station, at };
    }
    case 'gone': {
      const what = goodOne(v.thing);
      return what && { e: 'gone', thing: what };
    }
    case 'out': {
      const [who, by, is, what] = [id(v.who), id(v.by), oneOf(['caught', 'rude'], v.is), goodOne(v.thing)];
      return who === null || by === null || !is ? null : { e: 'out', who, by, is, ...(what ? { thing: what } : {}) };
    }
    case 'fit': {
      const [which, station, thing, by] = [id(v.id), stationName(v.station), oneOf(SUPPLIES, v.thing), id(v.by)];
      return which === null || station === null || !thing || by === null ? null : { e: 'fit', id: which, station, thing, by };
    }
    case 'loss': {
      const [of, why, n, x, y, station, thing, floor] = [oneOf(['score', 'meter'] as const, v.of), oneOf(LOSSES, v.why), num(v.n, 0), num(v.x, 0, 100), num(v.y, 0, 100), stationName(v.station), goodOne(v.thing), int(v.floor, 0, MAX_FLOORS - 1)];
      return !of || !why || n === null || x === null || y === null ? null : { e: 'loss', of, n, why, x, y, ...(station === null ? {} : { station }), ...(thing ? { thing } : {}), ...(floor === null ? {} : { floor }) };
    }
    case 'coming': {
      const [by, to, what] = [id(v.by), id(v.to), thing(v.thing)];
      return by === null || !what || (to === null && v.to !== null) ? null : { e: 'coming', by, to, thing: what };
    }
    case 'shut': {
      const [what, why] = [thing(v.thing), oneOf(['guest', 'full'] as const, v.why)];
      return what === null || !why ? null : { e: 'shut', thing: what, why };
    }
    case 'drowsy': {
      const ends = num(v.ends, 0);
      return ends === null ? null : { e: 'drowsy', ends };
    }
    case 'bump': {
      const by = id(v.by);
      return by === null ? null : { e: 'bump', by };
    }
    case 'rested': {
      const by = id(v.by);
      return by === null ? null : { e: 'rested', by };
    }
    case 'fell': {
      const floor = int(v.floor, 0, MAX_FLOORS - 1);
      return floor === null ? null : { e: 'fell', floor };
    }
    case 'trace': {
      const read = trace(v.trace);
      return read && { e: 'trace', trace: read };
    }
    case 'blackout': {
      const is = oneOf(['on', 'solved', 'missed'], v.is);
      const floor = int(v.floor, 0, MAX_FLOORS - 1);
      return is && { e: 'blackout', is, cost: num(v.cost) ?? 0, ...(floor === null ? {} : { floor }) };
    }
    default:
      return null;
  }
}

function morningFloor(v: unknown): MorningFloor | null {
  if (!isObject(v)) return null;
  const [meter, next, score] = [num(v.meter), num(v.next), num(v.score)];
  return meter === null || next === null || score === null ? null : { meter, next, score, alive: v.alive === true };
}

function finalFloor(v: unknown): FinalFloor | null {
  if (!isObject(v)) return null;
  const [rank, nights, score, meter] = [int(v.rank, 1, MAX_FLOORS), int(v.nights, 0, 99), num(v.score), num(v.meter)];
  const slept = int(v.slept, 0, 99) ?? 0;
  return rank === null || nights === null || score === null || meter === null ? null : { rank, nights, slept, score, meter, alive: v.alive === true };
}

const NUMBERS = ['solved', 'wrong', 'asGuest', 'rides', 'coffees', 'chains', 'basement', 'lastMoment', 'emotes', 'walked', 'paws', 'caught', 'detective', 'slandered', 'loots', 'grabs', 'shamed', 'brought', 'bumps'] as const satisfies readonly (keyof NightNumbers)[];
/** All of them or none: a zero that nobody counted would end up in a headline. */
function numbers(v: unknown): NightNumbers | null {
  if (!isObject(v)) return null;
  const read = NUMBERS.map((key) => [key, int(v[key], 0, 1e6)] as const);
  return read.every(([, n]) => n !== null) ? (Object.fromEntries(read) as unknown as NightNumbers) : null;
}

function finalPerson(v: unknown): FinalPerson | null {
  const base = person(v);
  if (!base || !isObject(v)) return null;
  const title = titleOf(v.title) ?? 'neighbour';
  const did = numbers(v.numbers);
  return { id: base.id, name: base.name, look: base.look, ...(base.wear ? { wear: base.wear } : {}), home: base.home, title, ...(did ? { numbers: did } : {}), ...(base.bot ? { bot: true } : {}) };
}

function named(v: unknown): Named | null {
  const who = person(v);
  return who && { id: who.id, name: who.name, look: who.look, ...(who.wear ? { wear: who.wear } : {}), ...(who.bot ? { bot: true } : {}) };
}

// --- The building's past ---

function pastWords(v: unknown): PastWords | null {
  if (!isObject(v)) return null;
  const top = some(v.top, 3, (t) => {
    const [name, wins, score, last] = list(t, 4);
    if (int(wins, 0, 1e9) === null || int(score, 0, 1e9) === null) return null;
    const three = [nickname(name), Number(wins), Number(score)] as const;
    return int(last, 0, 1e9) === null ? three : ([...three, Number(last)] as const);
  });
  const titles = some(v.titles, TITLE_IDS.length, (t) => {
    const [title, names] = list(t, 2);
    const known = oneOf(TITLE_IDS, title);
    const who = some(names, 2, nickname);
    return known && who.length > 0 ? ([known, who] as const) : null;
  });
  return top.length > 0 ? { top, titles } : null;
}

function pastSeason(v: unknown): (SeasonTable & { words?: PastWords }) | null {
  const read = table(v);
  const words = isObject(v) ? pastWords(v.words) : null;
  return read && { ...read, ...(words ? { words } : {}) };
}

const nickname = (v: unknown): string => (typeof v === 'string' ? cleanName(v) : '') || 'Misafir';

function photo(v: unknown): Photo | null {
  if (!isObject(v)) return null;
  const [round, day, floors] = [int(v.round, 1, 1e9), int(v.day, -1e6, 1e6), every(v.floors, MAX_FLOORS, finalFloor)];
  if (round === null || day === null || !floors || floors.length === 0) return null;
  return { round, day, building: buildingName(v.building), floors, full: v.full === true, asleep: v.asleep === true, ...(v.solo === true ? { solo: true } : {}), bonus: num(v.bonus) ?? 0, people: some(v.people, MAX_PEOPLE, finalPerson) };
}

const { people: MOST_MEMBERS, photos: MOST_PHOTOS, seasons: MOST_SEASONS } = TEAM.building;

function house(v: unknown): House | null {
  if (!isObject(v)) return null;
  const top = some(v.top, 3, (t) => {
    const [name, score] = [list(t, 2)[0], int(list(t, 2)[1], 0, 1e9)];
    return score === null ? null : ([nickname(name), score] as const);
  });
  const plaques = some(v.plaques, MOST_SEASONS, (p) => {
    const n = isObject(p) ? int(p.n, 1, 1e6) : null;
    return n === null ? null : { n, names: some((p as Fields).names, 3, (name) => nickname(name)) };
  });
  const count = (key: string): number => int(v[key], 0, 1e9) ?? 0;
  return {
    mine: v.mine === true, ...(v.stranger === true ? { stranger: true as const } : {}), ...(v.ripe === true ? { ripe: true as const } : {}), season: Math.max(1, count('season')), top, rounds: count('rounds'), full: count('full'), weeks: count('weeks'), plaques,
    photos: some(v.photos, MOST_PHOTOS, photo), twist: oneOf(TWISTS, v.twist) ?? 'plain', ...(readSign(v.flag) ? { flag: readSign(v.flag)! } : {}), ...(v.vote === true ? { vote: true as const } : {}),
  };
}

function row(v: unknown): Row | null {
  const [n, name, ...counts] = list(v, COUNTS.length + 2);
  const read = counts.map((c) => int(c, 0, 1e9));
  return id(n) === null || read.length !== COUNTS.length || read.includes(null) ? null : ([n, nickname(name), ...read] as unknown as Row);
}

/** One line of the wall; `last` is the latest ten games, a 1 for each won. */
function wallRow(v: unknown): WallRow | null {
  const [n, name, wins, losses, streak, last, score] = list(v, 7);
  const read = [id(n), int(wins, 0, 1e9), int(losses, 0, 1e9), int(streak, -1e9, 1e9), int(score, 0, 1e9)] as const;
  if (read.some((x) => x === null) || typeof last !== 'string' || !/^[01]{0,10}$/.test(last)) return null;
  const [who, won, lost, run, points] = read as unknown as readonly number[];
  return [who!, nickname(name), won!, lost!, run!, last, points!];
}

function wallTitle(v: unknown): WallTitle | null {
  if (!isObject(v)) return null;
  const title = oneOf(TITLE_IDS, v.title);
  const [n, game, said] = [num(v.n, 0, 1e9), int(v.game, 0, 1e9), line(v.line, 120)];
  const who = every(v.who, 2, (w) => {
    const [which, name] = list(w, 2);
    return id(which) === null ? null : ([Number(which), nickname(name)] as const);
  });
  return !title || n === null || game === null || said === null || !who || who.length === 0 ? null : { title, who, n, line: said, game };
}

function table(v: unknown): SeasonTable | null {
  const n = isObject(v) ? int(v.n, 1, 1e6) : null;
  return n === null ? null : { n, rows: some((v as Fields).rows, MOST_MEMBERS, row) };
}

function mixOf(v: unknown): Mix | null {
  if (!isObject(v)) return null;
  const [n, at, by] = [int(v.n, 1, 1e9), num(v.at), id(v.by)];
  return n === null || at === null || by === null ? null : { n, at, by };
}

const READERS: { readonly [T in ServerMessage['t']]: (f: Fields) => Extract<ServerMessage, { t: T }> | null } = {
  answer: (f) => {
    const [which, r, cost] = [id(f.id), oneOf(['right', 'wrong', 'late', 'hold', 'needs'], f.r), num(f.cost, 0, 1e6)];
    if (which === null || !r) return null;
    const [points, right, says] = [num(f.points, 0, 1e6), oneOf(ACTIONS, f.answer), line(f.says, 60)];
    return {
      t: 'answer', id: which, r,
      ...(r === 'wrong' && cost !== null ? { cost } : {}), ...(r === 'wrong' && right ? { answer: right } : {}), ...(r === 'right' && points !== null ? { points } : {}),
      ...((r === 'wrong' || r === 'right') && f.bluff === true ? { bluff: true } : {}), ...(r === 'right' && f.blind === true ? { blind: true } : {}), ...(says ? { says } : {}),
    };
  },
  welcome: (f) => {
    const [v, now, who] = [int(f.v, 0, 1e6), num(f.now), id(f.id)];
    if (v === null || now === null || who === null || typeof f.key !== 'string' || !/^[\w-]{8,64}$/.test(f.key)) return null;
    return { t: 'welcome', v, now, id: who, key: f.key, back: f.back === true, ...(f.building === undefined ? {} : { building: buildingName(f.building) }), ...(house(f.house) ? { house: house(f.house)! } : {}), ...(num(f.slow, 0.01, 1) === null ? {} : { slow: num(f.slow, 0.01, 1)! }) };
  },
  house: (f) => {
    const read = house(f.house);
    return read && { t: 'house', house: read };
  },
  season: (f) => {
    const read = table(f);
    return read && {
      t: 'season', ...read, me: id(f.me), past: some(f.past, MOST_SEASONS, pastSeason),
      ...(int(f.games, 0, 1e9) === null ? {} : { games: Number(f.games) }),
      ...(Array.isArray(f.table) ? { table: some(f.table, MOST_MEMBERS, wallRow) } : {}),
      ...(Array.isArray(f.titles) ? { titles: some(f.titles, TITLE_IDS.length, wallTitle) } : {}),
    };
  },
  book: (f) => ({
    t: 'book',
    rows: some(f.rows, MOST_MEMBERS, (v) => {
      const [n, name, visits] = list(v, 3);
      return id(n) === null || int(visits, 0, 1e9) === null ? null : ([Number(n), nickname(name), Number(visits)] as const);
    }),
    ...(Array.isArray(f.names) ? { names: some(f.names, MOST_MEMBERS, (v) => {
      const [n, name, evening, here] = list(v, 4);
      if (id(n) === null || int(evening, -1e6, 1e6) === null) return null;
      const three = [Number(n), nickname(name), Number(evening)] as const;
      return here === true ? ([...three, true] as const) : three;
    }) } : {}),
    ...(f.refused === true ? { refused: true as const } : {}),
    ...(id(f.claimed) === null ? {} : { claimed: Number(f.claimed) }),
  }),
  fun: (f) => {
    const [now, slices, bell] = [num(f.now), int(f.slices, 0, 99), num(f.bell)];
    if (now === null || slices === null || bell === null) return null;
    const [by, since] = isObject(f.pager) ? [id(f.pager.by), num(f.pager.since)] : [null, null];
    return { t: 'fun', now, pager: by === null || since === null ? null : { by, since, from: id((f.pager as Fields).from) }, slices, eating: some(f.eating, MAX_PEOPLE, id), bell, ...(f.robot === undefined ? {} : { robot: robotOf(f.robot) }) };
  },
  people: (f) => {
    const people = some(f.people, MAX_PEOPLE, person);
    const host = id(f.host);
    const [name, count] = isObject(f.came) ? [typeof f.came.name === 'string' ? cleanName(f.came.name) : '', int(f.came.count, 1, 1e6)] : ['', null];
    return host === null ? null : { t: 'people', host, ...(name && count !== null ? { came: { name, count } } : {}), ...(id(f.ender) === null ? {} : { ender: id(f.ender)! }), people };
  },
  lobby: ({ now, building, cats, loot, twist, crew, ringing, lift, doors, mix, stale }) => (num(now) === null ? null : { t: 'lobby', now: Number(now), building: buildingName(building), cats: cats === true, loot: loot !== false, ...(int(crew, 0, TEAM.maxPlayers) === null ? {} : { crew: Number(crew) }), ...(ringing === true ? { ringing } : {}), ...(oneOf(TWISTS, twist) ? { twist: oneOf(TWISTS, twist)! } : {}), lift: liftOf(lift), doors: int(doors, 1, MAX_FLOORS) ?? 1, ...(mixOf(mix) ? { mix: mixOf(mix)! } : {}), ...(stale === true ? { stale } : {}) }),
  up: () => ({ t: 'up' }),
  roof: (f) => {
    const [now, ends, me, stage] = [num(f.now), num(f.ends), id(f.me), oneOf(['throw', 'tie', 'done'], f.stage)];
    if (now === null || ends === null || me === null || !stage) return null;
    const pair = (v: unknown): readonly [number, number] | null => { const [a, b] = [id(list(v, 2)[0]), id(list(v, 2)[1])]; return a === null || b === null ? null : [a, b]; };
    const flag = readSign(f.flag);
    return {
      t: 'roof', now, ends, me, stage, stand: some(f.stand, MAX_PEOPLE, (v) => { const p = pair(v); return p && p[1] <= 2 ? ([p[0], p[1] as 0 | 1 | 2] as const) : null; }), darts: some(f.darts, MAX_PEOPLE, pair),
      ...(f.tied === undefined ? {} : { tied: some(f.tied, MAX_PEOPLE, id) }), ...(id(f.judge) === null ? {} : { judge: id(f.judge)! }), ...(id(f.winner) === null ? {} : { winner: id(f.winner)! }), ...(flag ? { flag } : {}), ...(f.away === undefined ? {} : { away: some(f.away, MAX_PEOPLE, id) }),
    };
  },
  draw: (f) => {
    const [now, ends, floors] = [num(f.now), num(f.ends), int(f.floors, 1, MAX_FLOORS)];
    return now === null || ends === null || floors === null ? null : { t: 'draw', now, ends, floors };
  },
  night: (f) => {
    const [now, night, of, floors] = [num(f.now), int(f.night, 1, 99), int(f.of, 1, 99), int(f.floors, 1, MAX_FLOORS)];
    const [starts, ends, hourMs] = [num(f.starts), num(f.ends), num(f.hourMs, 1)];
    if (now === null || night === null || of === null || floors === null || starts === null || ends === null || hourMs === null) return null;
    return { t: 'night', now, night, of, floors, starts, ends, hourMs, surprise: surprise(f.surprise), cats: f.cats === true, ...(f.pranks === undefined ? {} : { pranks: some(f.pranks, PRANKS.length, prank) }), ...(id(f.pager) ? { pager: id(f.pager)! } : {}) };
  },
  place: (f) => {
    const [now, x, y, opens] = [num(f.now), num(f.x, -1000, 1000), num(f.y, -1000, 1000), num(f.opens)];
    if (now === null || x === null || y === null || opens === null || !isPlace(f.at)) return null;
    return { t: 'place', now, at: f.at, x, y, to: isPlace(f.to) ? f.to : null, opens, rules: rules(f.rules), alarms: some(f.alarms, 60, alarm), goods: goods(f.goods), perks: some(f.perks, 40, perk), traces: some(f.traces, PRANKS.length, trace) };
  },
  s: (f) => {
    const now = num(f.now);
    if (now === null || !isPlace(f.at)) return null;
    const b = f.b === undefined ? undefined : every(f.b, MAX_FLOORS, brief);
    return {
      t: 's', now, at: f.at,
      ...(f.p === undefined ? {} : { p: some(f.p, MAX_PEOPLE, dot) }),
      ...(f.ev === undefined ? {} : { ev: some(f.ev, 200, event) }),
      ...(b ? { b } : {}),
      ...(f.x === undefined ? {} : { x: blackout(f.x) }),
      ...(goods(f.g) ? { g: goods(f.g)! } : {}),
    };
  },
  morning: (f) => {
    const [now, night, of, voteEnds, next] = [num(f.now), int(f.night, 1, 99), int(f.of, 1, 99), num(f.voteEnds), num(f.next)];
    const floors = every(f.floors, MAX_FLOORS, morningFloor);
    const offer = every(f.offer, 9, perk);
    if (now === null || night === null || of === null || voteEnds === null || next === null || !floors || !offer) return null;
    const [ends, shows] = isObject(f.trial) ? [num(f.trial.ends), num(f.trial.shows)] : [null, null];
    return {
      t: 'morning', now, night, of, floors, offer, tools: some(f.tools, TOOLS.length, (t) => oneOf(TOOLS, t)), visits: some(f.visits, 200, visit), voteEnds, next, surprise: surprise(f.surprise),
      ...(ends !== null && shows !== null ? { trial: { ends, shows } } : {}), ...(f.last === true ? { last: true } : {}),
    };
  },
  pranks: (f) => ({ t: 'pranks', done: some(f.done, PRANKS.length, prank) }),
  clock: (f) => {
    const [now, voteEnds, next] = [num(f.now), num(f.voteEnds), num(f.next)];
    const [ends, shows] = isObject(f.trial) ? [num(f.trial.ends), num(f.trial.shows)] : [null, null];
    return now === null || voteEnds === null || next === null ? null : { t: 'clock', now, voteEnds, next, ...(ends !== null && shows !== null ? { trial: { ends, shows } } : {}) };
  },
  ballot: (f) => ({ t: 'ballot', suspects: some(f.suspects, MAX_PEOPLE, id), stands: some(f.stands, MAX_PEOPLE, (v) => {
    const [who, by] = [id(list(v, 2)[0]), id(list(v, 2)[1])];
    return who === null || by === null ? null : ([who, by] as const);
  }), cast: int(f.cast, 0, 99) ?? 0, mine: id(f.mine) }),
  verdict: (f) => {
    const k = oneOf(VERDICTS, f.k);
    const counts = some(f.counts, MAX_PEOPLE, (v) => {
      const [who, n] = [id(list(v, 2)[0]), int(list(v, 2)[1], 0, 99)];
      return who === null || n === null ? null : ([who, n] as const);
    });
    return k && { t: 'verdict', k, accused: named(f.accused), cat: named(f.cat), counts, worth: num(f.worth) ?? 0, points: int(f.points, 0, 1e6) ?? 0, resident: oneOf(['cup', 'fur'], f.resident) };
  },
  votes: (f) => {
    const counts = every(f.counts, 9, (n) => int(n, 0, 99));
    return counts && { t: 'votes', counts, won: int(f.won, 0, 8) };
  },
  end: (f) => {
    const floors = every(f.floors, MAX_FLOORS, finalFloor);
    const round = int(f.round, 1, 1e9);
    const day = int(f.day, 1, 99_999);
    const last = f.last === undefined ? null : some(f.last, ALL_STORIES.length, (stat) => oneOf(ALL_STORIES.map((s) => s.stat), stat));
    return floors && { t: 'end', building: buildingName(f.building), ...(round === null ? {} : { round }), ...(day === null ? {} : { day }), ...(f.lit === undefined ? {} : { lit: f.lit === true }), ...(last ? { last } : {}), ...(id(f.pager) ? { pager: id(f.pager)! } : {}), full: f.full === true, asleep: f.asleep === true, ...(f.solo === true ? { solo: true } : {}), ...(isObject(f.cut) ? { cut: { by: nickname(f.cut.by) } } : {}), ...(num(f.opens) === null ? {} : { opens: num(f.opens)! }), ...(isObject(f.news) ? { news: roundNews(f.news) } : {}), bonus: num(f.bonus) ?? 0, floors, people: some(f.people, MAX_PEOPLE, finalPerson) };
  },
  own: ({ numbers }) => {
    if (!isObject(numbers)) return null;
    const read = (key: string): number => int(numbers[key], 0, 1e6) ?? 0;
    return { t: 'own', numbers: { solved: read('solved'), wrong: read('wrong'), asGuest: read('asGuest'), rides: read('rides'), coffees: read('coffees'), chains: read('chains'), blind: read('blind') } };
  },
  note: ({ k }) => (typeof k === 'string' && Object.hasOwn(NOTICES, k) ? { t: 'note', k: k as Notice } : null),
  bye: ({ why }) => ({ t: 'bye', why: typeof why === 'string' && Object.hasOwn(FAREWELLS, why) ? (why as Farewell) : 'ended' }),
};

/**
 * Checks what came from the server field by field and builds it anew, so nothing else gets
 * into the game; null for what makes no sense. The server is ours, but the names in it are
 * not, and a broken message must never take the page down.
 */
export function readServer(message: unknown): ServerMessage | null {
  if (!isObject(message) || typeof message.t !== 'string' || !Object.hasOwn(READERS, message.t)) return null;
  try {
    return READERS[message.t as ServerMessage['t']](message);
  } catch {
    return null;
  }
}
