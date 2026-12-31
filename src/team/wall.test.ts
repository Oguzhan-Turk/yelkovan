import { describe, expect, it } from 'vitest';
import type { TalliedCard, TalliedClue, Tally } from '../word-game/tally';
import { TEAM } from './config';
import type { FinalPerson, NightNumbers, ServerMessage } from './protocol';
import {
  bookRound, bookWords, claim, claimedTonight, closeSeason, enter, guestBookOf, handOver, houseOf, isForsaken, isStranger, mergePeople, newRecord, owns, readRecord, seasonOf, streakFor, unclaim, writeRecord, type BuildingRecord, type FinishedGame,
} from './record';
import { testId } from './testing';
import type { TitleId } from './word-titles';

const START = newRecord({ dice: 5, owner: testId(90), day: 10 });
const DICE = { dice: 3, day: 50 };
type Clue = Partial<TalliedClue> & Pick<TalliedClue, 'by'>;
type Card = Partial<TalliedCard> & Pick<TalliedCard, 'by'>;
interface Played { readonly blue: readonly number[]; readonly red: readonly number[]; readonly winner?: Tally['winner']; readonly clues?: readonly Clue[]; readonly cards?: readonly Card[]; readonly near?: boolean; readonly moved?: Readonly<Record<number, number>>; readonly stops?: Readonly<Record<number, number>>; readonly rush?: Readonly<Record<number, number>>; readonly eaten?: Readonly<Record<number, number>>; readonly pace?: Tally['pace'] }
let games = 0;
/** A game between people 1, 2 … whose ids are made from their numbers. */
function game({ blue, red, winner = 'blue', clues = [], cards = [], near = false, moved = {}, stops = {}, rush = {}, eaten = {}, pace = null }: Played, id = `game-${++games}`): FinishedGame {
  const side = (team: Tally['winner']) => (n: number) => ({ id: n, team, moved: moved[n] ?? 0, stops: stops[n] ?? 0, rush: rush[n] ?? 0, eaten: eaten[n] ?? 0 });
  return {
    id, people: [...blue, ...red].map((n) => ({ id: n, who: testId(n), name: `Kişi ${n}` })),
    tally: {
      winner, why: 'words', near, people: [...blue.map(side('blue')), ...red.map(side('red'))],
      clues: clues.map((c) => ({ number: 1, ms: 5000, firsts: [], ...c })), cards: cards.map((c) => ({ clue: 0, kind: 'none', alone: false, others: [], guide: null, ...c })), pace, seconds: 600, turns: [[30, 45], [90, 0]],
    },
  };
}
const play = (record: BuildingRecord, ...all: readonly Played[]): BuildingRecord => all.reduce((r, one) => bookWords(r, game(one), 10).record, record);
const times = (n: number, one: Played): readonly Played[] => Array.from({ length: n }, () => one);
const AB: Played = { blue: [1, 2], red: [3, 4] };
/** Members get their numbers in the order of the first game, so here they are those of the people. */
const holder = (record: BuildingRecord, title: TitleId): readonly number[] | undefined => record.wall?.titles.find((t) => t.title === title)?.who;
const valueOf = (record: BuildingRecord, title: TitleId): number | undefined => record.wall?.titles.find((t) => t.title === title)?.value;
const table = (record: BuildingRecord) => seasonOf(record, null).table!;
const line = (record: BuildingRecord, title: TitleId): string | undefined => seasonOf(record, null).titles?.find((t) => t.title === title)?.line;
const wakes = (by: number): Card => ({ by, kind: 'cat' });

describe('a game on the wall', () => {
  it('is a win or a defeat for everybody in it', () => {
    const record = play(START, AB, AB, { ...AB, winner: 'red' }, { blue: [3], red: [1, 5] });
    expect(table(record)).toEqual([
      [3, 'Kişi 3', 2, 2, 2, '0011', 0], [1, 'Kişi 1', 2, 2, -2, '1100', 0], [2, 'Kişi 2', 2, 1, -1, '110', 0], [4, 'Kişi 4', 1, 2, 1, '001', 0], [5, 'Kişi 5', 0, 1, -1, '0', 0],
    ].sort((a, b) => Number(b[2]) - Number(a[2]) || Number(a[0]) - Number(b[0])));
    expect(seasonOf(record, testId(3))).toMatchObject({ games: 4, me: 3, rows: [] });
    expect([1, 3, 77].map((n) => streakFor(record, testId(n)))).toEqual([-2, 2, 0]);
    // It is an evening in the building, too
    expect(guestBookOf(record).rows[0]).toEqual([1, 'Kişi 1', 1]);
    expect(isForsaken(play(START, AB), 10 + TEAM.building.unusedDays)).toBe(false);
  });
  it('counts once, however often it is handed in, also after the season was closed', () => {
    const one = game(AB, 'same');
    const { record } = bookWords(START, one, 10);
    expect(bookWords(record, one, 10)).toEqual({ record, line: null });
    const closed = closeSeason(record);
    expect(bookWords(closed, one, 10).record).toBe(closed);
  });
  it('is nothing for whoever has no profile, like a bot, and nobody else is counted less for it', () => {
    const one = game({ ...AB, clues: [{ by: 2, number: 3, firsts: [1] }], cards: [wakes(1)] });
    const { record } = bookWords(START, { ...one, people: one.people.filter((p) => p.id !== 2) }, 10);
    expect(record.people.map((m) => m.name)).toEqual(['Kişi 1', 'Kişi 3', 'Kişi 4']);
    expect(record.wall!.games[0]).toMatchObject({ clues: [{ by: 0, firsts: [1] }], cards: [{ by: 1 }] });
    expect(bookWords(START, { ...one, people: [] }, 10)).toEqual({ record: START, line: null });
  });
  it('knows somebody in two tabs as one', () => {
    const one = game({ blue: [1, 2], red: [3], moved: { 1: 2, 2: 3 } });
    const { record } = bookWords(START, { ...one, people: one.people.map((p) => (p.id === 2 ? { ...p, who: testId(1) } : p)) }, 10);
    expect(record.wall).toMatchObject({ scores: [{ n: 1, wins: 1 }, { n: 2, losses: 1 }], games: [{ people: [{ id: 1, moved: 5 }, { id: 2 }] }] });
  });
  it('has both games in one table: wins first, then the nights', () => {
    const numbers = { solved: 5, wrong: 0, coffees: 0, paws: 0, caught: 0, detective: 0, slandered: 0, loots: 0, grabs: 0 } as unknown as NightNumbers;
    const night = (r: BuildingRecord, ids: readonly number[]): BuildingRecord => bookRound(r, {
      end: { t: 'end', building: 'x', full: false, asleep: false, bonus: 0, floors: [{ rank: 1, nights: 3, slept: 0, score: 1, meter: 1, alive: true }], people: ids.map((id): FinalPerson => ({ id, name: `Kişi ${id}`, look: 'blue', home: 0, title: 'steady', numbers })) } satisfies Extract<ServerMessage, { t: 'end' }>,
      ids: new Map(ids.map((n) => [n, testId(n)])), day: 10, week: 1, evening: 10,
    });
    const record = night(night(play(START, AB), [4, 7]), [7]);
    expect(table(record).map((r) => [r[0], r[2], r[6]])).toEqual([[1, 1, 0], [2, 1, 0], [5, 0, 2], [4, 0, 1], [3, 0, 0]]);
    // Without a word game nothing is sent that was not sent before
    expect(seasonOf(night(START, [1]), null)).not.toHaveProperty('table');
  });
  it('is in the order of the wins among their own last ten games, before all wins', () => {
    const record = play(START, ...times(12, { blue: [1], red: [2] }), ...times(10, { blue: [2], red: [1] }), ...times(2, { blue: [3], red: [4] }));
    // Twelve wins and none of late, ten in a row, two
    expect(table(record).map((r) => [r[0], r[2], r[5]])).toEqual([[2, 10, '1111111111'], [3, 2, '11'], [1, 12, '0000000000'], [4, 0, '00']]);
    const closed = closeSeason(record);
    expect(closed.past[0]!.words!.top).toEqual([['Kişi 2', 10, 0, 10], ['Kişi 3', 2, 0, 2], ['Kişi 1', 12, 0, 0]]);
    expect(houseOf(closed, null, 'plain').plaques[0]!.names).toEqual(['Kişi 2']);
  });
  it('keeps the last forty, and all of the numbers', () => {
    const record = play(START, ...times(50, AB));
    expect(record.wall!.games).toHaveLength(TEAM.wall.games);
    expect(table(record)[0]).toEqual([1, 'Kişi 1', 50, 0, 50, '1111111111', 0]);
  });
});

describe('titles', () => {
  it('take three games, and have one holder', () => {
    const two = play(START, { ...AB, cards: [wakes(1)] }, { ...AB, cards: [wakes(1)] });
    expect(two.wall!.titles).toEqual([]);
    const three = play(two, { ...AB, cards: [wakes(2)] });
    expect([holder(three, 'catFriend'), line(three, 'catFriend')]).toEqual([[1], 'Kediyi 2 kez uyandırdı.']);
  });
  it('go to whoever has more, and not to whoever has as many', () => {
    let record = play(START, ...times(3, { ...AB, cards: [{ by: 1 }, { by: 1 }] }));
    expect(holder(record, 'tourist')).toEqual([1]);
    record = play(record, { ...AB, cards: Array.from({ length: 6 }, () => ({ by: 2 })) });
    expect([holder(record, 'tourist'), valueOf(record, 'tourist')]).toEqual([[1], 6]);
    record = play(record, { ...AB, cards: [{ by: 2 }] });
    expect([holder(record, 'tourist'), record.wall!.titles.find((t) => t.title === 'tourist')!.no]).toEqual([[2], 5]);
  });
  it('are lost by playing well: only the last ten games of somebody count', () => {
    let record = play(START, ...times(2, { ...AB, cards: [{ by: 1, kind: 'rival' }, { by: 1, kind: 'rival' }] }), { ...AB, cards: [{ by: 2, kind: 'rival' }, { by: 2, kind: 'rival' }, { by: 2, kind: 'rival' }] });
    expect(holder(record, 'ally')).toEqual([1]);
    record = play(record, ...times(8, AB));
    // One of their two games is out by now: fewer than the least, and the next in line has it
    expect([holder(record, 'ally'), valueOf(record, 'ally')]).toEqual([[2], 3]);
    record = play(record, ...times(2, AB));
    expect(holder(record, 'ally')).toBeUndefined();
  });
  it('stay with whoever is away, for as long as nobody beats them', () => {
    let record = play(START, ...times(3, { ...AB, cards: [wakes(1)] }));
    record = play(record, ...times(45, { blue: [2], red: [3, 4] }));
    expect([holder(record, 'catFriend'), valueOf(record, 'catFriend')]).toEqual([[1], 3]);
    record = play(record, ...times(3, { blue: [2], red: [3], cards: [wakes(3)] }));
    expect(holder(record, 'catFriend')).toEqual([1]);
    expect(holder(play(record, { blue: [2], red: [3], cards: [wakes(3)] }), 'catFriend')).toEqual([3]);
  });
  it('of a person are counted in their own last games, also those the building has forgotten', () => {
    let record = play(START, ...times(3, { ...AB, cards: [wakes(1)] }));
    record = play(record, ...times(45, { blue: [2], red: [3, 4] }));
    expect(record.wall!.games.some((g) => g.people.some((p) => p.id === 1))).toBe(false);
    record = play(record, AB);
    expect([holder(record, 'catFriend'), valueOf(record, 'catFriend'), table(record).find((r) => r[0] === 1)![5]]).toEqual([[1], 3, '1111']);
  });
  it('of a narrator', () => {
    const team: Played = { blue: [1, 2], red: [3, 4], winner: 'red' };
    const record = play(START, ...times(3, {
      ...team,
      clues: [{ by: 1, number: 4 }, { by: 3, number: 1 }, { by: 1, number: 2, ms: 130_400 }, { by: 3, number: 1 }],
      cards: [{ by: 2, clue: 0, kind: 'own' }, { by: 2, clue: 0, kind: 'rival' }, { by: 4, clue: 1, kind: 'own' }, { by: 2, clue: 2, kind: 'own' }, { by: 2, clue: 2, kind: 'own' }, { by: 2, clue: 2, kind: 'cat' }, { by: 4, clue: 3, kind: 'none' }],
    }));
    const lines = Object.fromEntries((['unheard', 'exact', 'lofty', 'thinker', 'cursed', 'safe', 'catGuide'] as const).map((t) => [t, [holder(record, t)![0], line(record, t)]]));
    expect(lines).toEqual({
      unheard: [1, 'İpuçlarındaki 9 kelimeyi kimse bulamadı.'], exact: [1, '3 ipucunda söylediği sayının hepsi bulundu.'], lofty: [1, 'İpuçlarının ortalaması 3.'],
      thinker: [1, 'Tek ipucu için 2 dakika 10 saniye düşündü.'], cursed: [1, "Anlattığı 3 oyunun 3'ü kayıp."], safe: [3, '6 kez "1" dedi.'], catGuide: [1, 'Verdiği ipucuyla kedi 3 kez uyandı.'],
    });
    expect(holder(play(record, { ...team, winner: 'blue', clues: [{ by: 1 }] }), 'cursed')).toBeUndefined();
    expect(line(play(record, { ...team, clues: [{ by: 1 }, { by: 3 }] }), 'micLover')).toBe("Son 10 oyunun 4'ünde anlattı.");
  });
  it('a clue that wins the game leaves nothing to be found', () => {
    const last: Played = { ...AB, clues: [{ by: 1, number: 9 }], cards: [{ by: 2, kind: 'own' }] };
    expect(holder(play(START, ...times(3, last)), 'unheard')).toBeUndefined();
  });
  it('of a guesser', () => {
    const one: Played = {
      blue: [1, 2], red: [3, 4], near: true, moved: { 3: 2 }, stops: { 4: 1 }, clues: [{ by: 1 }],
      cards: [{ by: 2, others: [1], guide: 4, alone: true }, { by: 3, alone: true, kind: 'own' }, { by: 2, kind: 'own' }],
    };
    const record = play(START, ...times(3, one));
    const lines = Object.fromEntries((['toldYou', 'misguide', 'restless', 'scorer', 'soSure', 'stillRight', 'traffic', 'almost'] as const).map((t) => [t, [holder(record, t)![0], line(record, t)]]));
    expect(lines).toEqual({
      toldYou: [1, 'Oku doğru kelimedeyken takım 3 kez başkasını açtı.'], misguide: [4, 'Peşinden gidilen 3 oku yanlış çıktı.'], restless: [3, 'Okunu 6 kez yer değiştirdi.'], scorer: [2, 'Oyunu bitiren kelimeyi 3 kez o açtı.'],
      soSure: [2, 'Tek başına yürüdü, 3 kez yanıldı.'], stillRight: [3, 'Tek başına 3 kez haklı çıktı.'], traffic: [4, 'Yürüyen 3 arkadaşını durdurdu.'], almost: [expect.any(Number), '3 oyunu tek kelime kala kaybetti.'],
    });
  });
  it('of the sand glass come from games with one, and the long thinker only from games without', () => {
    const one: Played = { ...AB, winner: 'red', rush: { 2: 1, 4: 2 }, eaten: { 1: 1 }, clues: [{ by: 1, ms: 130_400 }] };
    const sand = play(START, ...times(3, { ...one, pace: 'fast' }));
    expect([holder(sand, 'lastSecond'), line(sand, 'lastSecond')]).toEqual([[4], 'Son üç saniyede 6 doğru kart açtı.']);
    expect([holder(sand, 'eaten'), line(sand, 'eaten'), holder(sand, 'thinker')]).toEqual([[1], '3 turu ipucu veremeden bitirdi.', undefined]);
    const none = play(START, ...times(3, one));
    expect([holder(none, 'lastSecond'), holder(none, 'eaten'), holder(none, 'thinker')]).toEqual([undefined, undefined, [1]]);
    // Not before three games, and once is no habit
    expect(play(START, ...times(2, { ...one, pace: 'fast' })).wall!.titles).toEqual([]);
    expect(holder(play(START, { ...one, pace: 'slow' }, AB, AB), 'eaten')).toBeUndefined();
  });
  it('of two people', () => {
    const one: Played = { blue: [1, 2], red: [3, 4], clues: [{ by: 1, firsts: [2] }, { by: 3, firsts: [] }, { by: 1, firsts: [2] }], cards: [{ clue: 1, by: 4, kind: 'rival' }] };
    const record = play(START, ...times(3, one));
    expect([holder(record, 'golden'), holder(record, 'apart'), holder(record, 'telepathy'), holder(record, 'translator')]).toEqual([[1, 2], [3, 4], [1, 2], [3, 4]]);
    expect([line(record, 'golden'), line(record, 'apart'), line(record, 'telepathy')]).toEqual(['Birlikte 3 oyunda 3 galibiyet.', '3 oyunda birlikte sıfır galibiyet.', 'Biri anlatınca öbürünün ilk oku 6 kez doğru.']);
    const more = play(record, { ...one, winner: 'red' });
    expect([line(more, 'golden'), holder(more, 'apart')]).toEqual(['Birlikte 4 oyunda 3 galibiyet.', undefined]);
    expect(seasonOf(more, null).titles!.find((t) => t.title === 'golden')!.who).toEqual([[1, 'Kişi 1'], [2, 'Kişi 2']]);
    // Together, not each on their own
    expect(holder(play(START, ...times(2, AB), { blue: [1, 3], red: [2, 4] }), 'golden')).toBeUndefined();
  });
  it('of a run, and of whoever ends one', () => {
    const three = play(START, ...times(3, AB));
    expect([valueOf(three, 'unbeaten'), valueOf(three, 'badWeather')]).toEqual([3, 3]);
    const { record, line: said } = bookWords(three, game({ ...AB, winner: 'red', clues: [{ by: 4 }, { by: 1 }] }), 10);
    expect(said).toBe("Kişi 1'in serisi bitti: 3.");
    expect([holder(record, 'unbeaten'), holder(record, 'badWeather'), holder(record, 'streakKiller'), line(record, 'streakKiller')]).toEqual([undefined, undefined, [4], "Kişi 1'in 3'lük serisini bitirdi."]);
  });
});

describe('the one line when a game is over', () => {
  const say = (record: BuildingRecord, one: Played): string | null => bookWords(record, game(one), 10).line;
  it('is a run that ends, then one that reaches three or five, then a title', () => {
    expect(say(START, AB)).toBeNull();
    const two = play(START, ...times(2, { ...AB, cards: [wakes(2)] }));
    expect(say(two, { ...AB, cards: [wakes(2)], clues: [{ by: 2 }] })).toBe('Kişi 2 üçledi.');
    expect(say(two, { ...AB, winner: 'red', cards: [wakes(2)] })).toBe("Kedinin Gözdesi artık Kişi 2'de.");
    const four = play(two, ...times(2, AB));
    expect([say(four, AB), say(play(four, AB), AB), say(four, { ...AB, winner: 'red' })]).toEqual(['Kişi 1 beşledi.', null, "Kişi 1'in serisi bitti: 4."]);
  });
});

describe('two entries that are one person', () => {
  const again = (record: BuildingRecord): BuildingRecord => readRecord(writeRecord(record), DICE).record;
  it('have their games together', () => {
    // 5 is 1 with another browser
    const record = play(START, ...times(2, { ...AB, cards: [wakes(1)] }), ...times(2, { blue: [5, 2], red: [3, 4], cards: [wakes(5)] }));
    const one = mergePeople(record, 5, 1);
    expect(table(one)[0]).toEqual([1, 'Kişi 1', 4, 0, 4, '1111', 0]);
    expect([holder(one, 'golden'), line(one, 'golden'), valueOf(one, 'catFriend')]).toEqual([[1, 2], 'Birlikte 4 oyunda 4 galibiyet.', 4]);
    expect(JSON.stringify(one.wall)).not.toContain('"id":5');
    expect(again(one)).toEqual(one);
  });
  it('keep the latest ten of both, in the order they were played', () => {
    // 1 wakes the cat in every game of the first six, 5 in every one of the next eight
    const record = play(START, ...times(6, { ...AB, cards: [wakes(1)] }), ...times(8, { blue: [3], red: [5], winner: 'red', cards: [wakes(5)] }));
    const one = mergePeople(record, 1, 5);
    const row = table(one).find((r) => r[0] === 1)!;
    expect([row[2], row[3], row[4], row[5], valueOf(one, 'catFriend')]).toEqual([14, 0, 14, '1111111111', 10]);
    expect(one.wall!.scores.find((s) => s.n === 1)!.recent.map((g) => g.no)).toEqual([5, 6, 7, 8, 9, 10, 11, 12, 13, 14]);
  });
  it('count once in a game they were both in, and are no pair', () => {
    const same = play(START, ...times(3, AB));
    expect(holder(same, 'golden')).toEqual([1, 2]);
    const one = mergePeople(same, 1, 2);
    expect(table(one).map((r) => [r[0], r[2], r[3], r[5]])).toEqual([[1, 3, 0, '111'], [3, 0, 3, '000'], [4, 0, 3, '000']]);
    expect(holder(one, 'golden')).toBeUndefined();
    // Against themselves: the older entry's side
    const both = mergePeople(play(START, ...times(3, AB)), 1, 3);
    expect(table(both).find((r) => r[0] === 1)!.slice(2, 6)).toEqual([3, 0, 3, '111']);
  });
  it('do not lose a title that one of them had', () => {
    const record = play(START, ...times(3, { ...AB, cards: [wakes(1)] }), { blue: [5], red: [3] });
    expect(holder(mergePeople(record, 1, 5), 'catFriend')).toEqual([1]);
  });
});

it('a season is ripe after thirty games of both kinds, four weeks after it began', () => {
  const on = (record: BuildingRecord, day: number, n: number): BuildingRecord => Array.from({ length: n }).reduce<BuildingRecord>((r) => bookWords(r, game(AB), day).record, record);
  const ripe = (record: BuildingRecord, day: number): boolean => houseOf(record, null, 'plain', [], day).ripe === true;
  // This season began on day 10; one busy evening is enough for the games, not for the weeks
  const played = on(on(START, 10, 29), 11, 1);
  expect([ripe(played, 37), ripe(played, 38), ripe(on(START, 10, 29), 38)]).toEqual([false, true, false]);
  // Rounds count with the word games
  expect(ripe({ ...on(START, 10, 29), ripening: { rounds: 1, since: 10 } }, 38)).toBe(true);
  const next = closeSeason(played, 40);
  expect([ripe(next, 80), next.ripening]).toEqual([false, { rounds: 0, since: 40 }]);
  // Records from before the day was kept: the earliest day of this season that is still to be read, else today
  const without = (record: BuildingRecord): string => {
    const { ripening: _, ...old } = JSON.parse(writeRecord(record)) as Record<string, unknown>;
    return JSON.stringify(old);
  };
  expect([readRecord(without(played), DICE).record.ripening, readRecord(without(START), DICE).record.ripening]).toEqual([{ rounds: 0, since: 11 }, { rounds: 0, since: 50 }]);
});

it('a season that is closed leaves its first three and the titles of that day', () => {
  const record = play(START, ...times(3, { ...AB, cards: [wakes(1)] }));
  const closed = closeSeason(record);
  expect(closed).toMatchObject({ season: 2, wall: { count: 0, games: [], scores: [], titles: [] } });
  expect(closed.past[0]!.words!.top).toEqual([['Kişi 1', 3, 0, 3], ['Kişi 2', 3, 0, 3], ['Kişi 3', 0, 0, 0]]);
  expect(closed.past[0]!.words!.titles).toContainEqual(['catFriend', ['Kişi 1']]);
  expect(houseOf(closed, null, 'plain').plaques).toEqual([{ n: 1, names: ['Kişi 1', 'Kişi 2'] }]);
  expect(seasonOf(closed, null)).not.toHaveProperty('table');
  expect(play(closed, AB).wall!.count).toBe(1);
  expect(readRecord(writeRecord(closed), DICE)).toEqual({ record: closed, damaged: false });
});

describe('keeping it', () => {
  const full = play(START, ...times(45, {
    blue: [1, 2, 3, 4, 5, 6, 7, 8, 9], red: [11, 12, 13, 14, 15, 16, 17, 18, 19],
    clues: Array.from({ length: 16 }, (_, i) => ({ by: i % 2 ? 1 : 11, number: 2, ms: 45_000, firsts: i % 2 ? [2, 3, 4, 5] : [12, 13, 14] })), cards: Array.from({ length: 22 }, (_, i) => ({ by: 2 + (i % 5), clue: i % 16, kind: 'none', others: [3, 4], guide: 5 })),
  }));
  it('is the same afterwards, and stays small', () => {
    expect(readRecord(writeRecord(full), DICE)).toEqual({ record: full, damaged: false });
    expect(writeRecord(full).length).toBeLessThan(60_000);
    expect(JSON.stringify(seasonOf(full, null)).length).toBeLessThan(6_000);
  });
  it('keeps of every game whether there was a glass, how long it was and its turns, and reads games from before', () => {
    const record = play(START, { ...AB, pace: 'slow', rush: { 2: 1 }, eaten: { 1: 2 } }, AB);
    expect(record.wall!.games.map((g) => [g.pace, g.seconds, g.turns])).toEqual([['slow', 600, [[30, 45], [90, 0]]], [null, 600, [[30, 45], [90, 0]]]]);
    expect(readRecord(writeRecord(record), DICE)).toEqual({ record, damaged: false });
    const data = JSON.parse(writeRecord(record)) as { wall: { games: unknown[][]; scores: unknown[][] } };
    // As they were written before there was a timer: no end where nobody's run was broken, four numbers a person, rows without the last two
    data.wall.games = data.wall.games.map((g) => g.slice(0, 7).map((x, i) => (i === 4 ? (x as unknown[][]).map((p) => p.slice(0, 4)) : x)));
    data.wall.scores = data.wall.scores.map((s) => [...s.slice(0, 4), (s[4] as unknown[][]).map((own) => own.slice(0, -2))]);
    const old = readRecord(JSON.stringify(data), DICE);
    expect(old.damaged).toBe(false);
    expect(old.record.wall!.games.map((g) => [g.pace, g.seconds, g.turns])).toEqual([[null, 0, []], [null, 0, []]]);
    expect(old.record.wall!.scores.flatMap((s) => s.recent.map((r) => [r.rush, r.eaten])).flat().every((x) => x === 0)).toBe(true);
    expect(play(old.record, ...times(3, { ...AB, pace: 'fast', eaten: { 1: 1 } })).wall!.count).toBe(5);
  });
  it('an errand from a studio of before is written as a game without a glass', () => {
    const { tally, ...rest } = game(AB);
    const { pace: _, seconds: __, turns: ___, ...before } = tally;
    const { record } = bookWords(START, { ...rest, tally: before as Tally }, 10);
    expect(readRecord(writeRecord(record), DICE)).toEqual({ record, damaged: false });
    expect(record.wall!.games[0]).toMatchObject({ pace: null, seconds: 0, turns: [] });
  });
  it('from the first days of the wall, with no games on the rows, has them from the games of the building', () => {
    const record = play(START, ...times(12, { ...AB, cards: [wakes(1), { by: 2 }], moved: { 2: 3 }, stops: { 3: 1 } }));
    const data = JSON.parse(writeRecord(record)) as { wall: { scores: unknown[][] } };
    data.wall.scores = data.wall.scores.map((s) => s.slice(0, 4));
    expect(readRecord(JSON.stringify(data), DICE)).toEqual({ record, damaged: false });
    data.wall.scores[0] = [...data.wall.scores[0]!, [['x']]];
    expect(readRecord(JSON.stringify(data), DICE)).toMatchObject({ damaged: true, record: { people: record.people } });
  });
  it('a record from before has none, and a broken one costs only what is broken', () => {
    const data = JSON.parse(writeRecord(full)) as { wall: Record<string, unknown[]> };
    const { wall, ...old } = data;
    expect(readRecord(JSON.stringify(old), DICE)).toMatchObject({ damaged: false, record: { people: full.people } });
    expect(readRecord(JSON.stringify(old), DICE).record).not.toHaveProperty('wall');
    const spoil = (change: object) => readRecord(JSON.stringify({ ...old, wall: { ...wall, ...change } }), DICE);
    const fewer = spoil({ games: [...wall.games!.slice(1), [1, 'green']], scores: [[1, 2, 0, 2], ['x']], titles: [['nonsense', [1], 1, 1], ['scorer', [1], 'x', 1]] });
    expect(fewer).toMatchObject({ damaged: true, record: { people: full.people, wall: { count: 45, scores: [{ n: 1, wins: 2 }], titles: [] } } });
    expect(fewer.record.wall!.games).toHaveLength(39);
    for (const none of [5, null, [], 'x']) expect(readRecord(JSON.stringify({ ...old, wall: none }), DICE)).toMatchObject({ damaged: true, record: { people: full.people, wall: { games: [] } } });
    // And goes on
    expect(play(fewer.record, AB).wall!.count).toBe(46);
  });
  it('whoever plays words here is no stranger who can be pushed out of the book', () => {
    let record = play(START, ...times(4, AB));
    for (let i = 0; i < 80; i++) record = play(record, { blue: [1000 + 4 * i, 1001 + 4 * i], red: [1002 + 4 * i, 1003 + 4 * i] });
    expect(record.people).toHaveLength(TEAM.building.people);
    expect([1, 2, 3, 4].every((n) => record.people.some((m) => m.ids.includes(testId(n))))).toBe(true);
    expect(record.wall!.scores.every((s) => record.people.some((m) => m.n === s.n))).toBe(true);
  });
});

describe('somebody picks their own name', () => {
  const record = play(START, ...times(3, AB));
  const NEW = { who: testId(50) };
  it('and is that member from then on, by name and numbers', () => {
    expect([isStranger(record, NEW), isStranger(record, { who: testId(1) }), isStranger(record, { who: null }), isStranger(START, NEW)]).toEqual([true, false, false, false]);
    expect(guestBookOf(record, { ...NEW, evening: 12, here: [testId(2)] }).names).toEqual([[1, 'Kişi 1', 10], [2, 'Kişi 2', 10, true], [3, 'Kişi 3', 10], [4, 'Kişi 4', 10]]);
    const now = claim(record, NEW, 1, 12, [testId(2)])!;
    expect([seasonOf(now, NEW.who).me, streakFor(now, NEW.who), isStranger(now, NEW), houseOf(now, NEW.who, 'plain').stranger]).toEqual([1, 3, false, undefined]);
    expect(guestBookOf(now, { ...NEW, evening: 12, here: [] })).toMatchObject({ claimed: 1 });
    expect(guestBookOf(now, { ...NEW, evening: 12, here: [] })).not.toHaveProperty('names');
    const { record: later } = bookWords(now, { ...game({ blue: [1], red: [3] }), people: [{ id: 1, who: NEW.who, name: 'Ece' }, { id: 3, who: testId(3), name: 'Can' }] }, 12);
    expect(later.people).toHaveLength(4);
    expect(table(later)[0]!.slice(0, 3)).toEqual([1, 'Ece', 4]);
    expect(readRecord(writeRecord(now), DICE)).toEqual({ record: now, damaged: false });
  });
  it('not when that one is here, nor when they are somebody already', () => {
    expect([claim(record, NEW, 1, 12, [testId(1)]), claim(record, { who: testId(3) }, 1, 12, []), claim(record, { who: testId(51), former: [testId(3)] }, 1, 12, []), claim(record, NEW, 99, 12, []), claim(record, { who: null }, 1, 12, [])]).toEqual([null, null, null, null, null]);
    const now = claim(record, NEW, 1, 12, [])!;
    expect([claim(now, NEW, 2, 12, []), claim(now, { who: testId(52) }, 1, 12, [NEW.who])]).toEqual([null, null]);
  });
  it('and can take it back on the same evening', () => {
    const now = claim(record, NEW, 1, 12, [])!;
    expect(claimedTonight(now, NEW, 12)?.n).toBe(1);
    expect(unclaim(now, NEW, 12)).toEqual(record);
    expect([unclaim(now, NEW, 13), unclaim(record, { who: testId(1) }, 12)]).toEqual([null, null]);
  });
  it('but never the building, whichever way they turn it', () => {
    // 1 owns it
    const mine = { ...record, owner: testId(1) };
    const now = claim(mine, NEW, 1, 12, [])!;
    expect([owns(now, NEW.who), owns(now, testId(1)), houseOf(now, NEW.who, 'plain').mine]).toEqual([false, true, false]);
    // Coming in, and coming in with another id that knows this one
    expect(enter(now, NEW.who).owner).toBe(testId(1));
    const next = enter(now, testId(51), [NEW.who]);
    expect([next.owner, owns(next, testId(51), [NEW.who]), owns(next, testId(51)), owns(next, NEW.who), seasonOf(next, testId(51)).me]).toEqual([testId(1), false, false, false, 1]);
    // Playing under the name, and being joined with another entry
    expect(owns(bookWords(next, { ...game({ blue: [1], red: [3] }), people: [{ id: 1, who: testId(51), name: 'Kişi 1' }] }, 12).record, testId(51))).toBe(false);
    expect([owns(mergePeople(next, 1, 2), NEW.who), owns(mergePeople(next, 1, 2), testId(1))]).toEqual([false, true]);
    // However many press it, the owner's own id stays
    let crowd: BuildingRecord = mine;
    for (let i = 0; i < 20; i++) crowd = claim(crowd, { who: testId(200 + i) }, 1, 12, [])!;
    expect([owns(crowd, testId(1)), crowd.people[0]!.ids, crowd.people[0]!.claimed!.length]).toEqual([true, [testId(1)], TEAM.building.idsEach]);
    // Given to them, it is theirs alone, and the name's first owner has it no longer
    const given = handOver(now, NEW.who);
    expect([owns(given, NEW.who), owns(given, testId(1))]).toEqual([true, false]);
  });
});

it('nothing that is sent has an id, a game or a word in it', () => {
  const record = claim(play(START, ...times(3, { ...AB, cards: [wakes(1)], clues: [{ by: 1 }] })), { who: testId(50) }, 1, 10, [])!;
  for (const who of [testId(1), testId(50), testId(60), null]) {
    const sent = JSON.stringify([houseOf(record, who, 'cat'), seasonOf(record, who), guestBookOf(record, { who, evening: 10, here: [testId(2)] })]);
    for (const id of [1, 2, 3, 4, 50, 60, 90]) expect(sent).not.toContain(testId(id));
    for (const secret of ['game-', 'booked', 'clues', 'cards', 'firsts']) expect(sent).not.toContain(secret);
  }
});

describe('what gets booked', () => {
  const one = (id: string, winner: Tally['winner'], folk: readonly (readonly [seat: number, who: string, team: Tally['winner']])[]): FinishedGame => ({
    id, people: folk.map(([seat, who]) => ({ id: seat, who, name: `Kişi ${seat}` })),
    tally: { winner, why: 'words', near: false, people: folk.map(([seat, , team]) => ({ id: seat, team, moved: 0, stops: 0, rush: 0, eaten: 0 })), clues: [], cards: [], pace: null, seconds: 600, turns: [] },
  });
  it('gives a name to whoever owns it, not to somebody who has only picked it', () => {
    const before = play(START, AB);
    const claimed = claim(before, { who: testId(50) }, 1, 11, [])!;
    // The claimer sits first and loses, the real one wins
    const { record } = bookWords(claimed, one('later', 'blue', [[1, testId(50), 'red'], [3, testId(3), 'red'], [5, testId(1), 'blue'], [6, testId(4), 'blue']]), 11);
    expect(record.wall!.scores.find((s) => s.n === 1)).toMatchObject({ wins: 2, losses: 0 });
    expect(record.people).toHaveLength(4);
  });
  it('keeps the claim of an earlier evening when a crowd presses one name', () => {
    let record = claim(play(START, AB), { who: testId(50) }, 1, 11, [])!;
    for (let i = 0; i < 2 * TEAM.building.idsEach; i++) record = claim(record, { who: testId(200 + i) }, 1, 12, [])!;
    expect([record.people[0]!.claimed!.length, record.people[0]!.claimed![0]]).toEqual([TEAM.building.idsEach, [testId(50), 11]]);
  });
  it('pushes out those who came on the fewest evenings, however much they have played', () => {
    let record = START;
    for (let day = 10; day < 13; day++) record = bookWords(record, game(AB), day).record;
    // Strangers who play every game of one evening, until the book is full
    let id = 100;
    while (record.people.length < TEAM.building.people) {
      const seats = [id, id + 1, id + 2, id + 3];
      id += 4;
      for (let i = 0; i < 4; i++) record = bookWords(record, game({ blue: seats.slice(0, 2), red: seats.slice(2) }), 13).record;
    }
    record = play(record, { blue: [900, 901], red: [902, 903] });
    expect(record.people.filter((m) => [1, 2, 3, 4].includes(m.n))).toHaveLength(4);
  });
  it('writes only so many games in a while; the rest are played and no more', () => {
    const { games, withinMs } = TEAM.building.counted;
    let record = START;
    const at = (t: number): string | null => { const said = bookWords(record, game(AB), 10, 10, t); record = said.record; return said.line; };
    for (let i = 0; i < games + 3; i++) at(1000 + i);
    expect(record.wall!.count).toBe(games);
    // It is still known after the studio has been closed and the record read again
    record = readRecord(writeRecord(record), DICE).record;
    at(2000);
    expect(record.wall!.count).toBe(games);
    at(1000 + withinMs);
    expect(record.wall!.count).toBe(games + 1);
  });
});
