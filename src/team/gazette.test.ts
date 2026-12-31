import { describe, expect, it } from 'vitest';
import { CAT_STORIES } from '../content/cat-game';
import { FILLERS, LEADS, ONE_CAT_STORY, STORIES, TABLE_COLUMNS, type GazetteStat } from '../content/gazette';
import { ALL_STORIES, buildGazette, printedStats, tableText, type Gazette } from './gazette';
import type { FinalFloor, FinalPerson, NightNumbers, ServerMessage } from './protocol';
import { Party } from './testing';

type End = Extract<ServerMessage, { t: 'end' }>;

const QUIET: NightNumbers = { solved: 4, wrong: 0, asGuest: 0, rides: 0, coffees: 0, chains: 0, basement: 0, lastMoment: 0, emotes: 0, walked: 100, paws: 0, caught: 0, detective: 0, slandered: 0, loots: 0, grabs: 0, shamed: 0, brought: 0, bumps: 0 };
const player = (id: number, home: number, did: Partial<NightNumbers> = {}, name = `Oyuncu ${id}`): FinalPerson =>
  ({ id, name, look: 'blue', home, title: 'steady', numbers: { ...QUIET, ...did } });
const cat = (id: number, name = `Kedi ${id}`): FinalPerson => ({ id, name, look: 'blue', home: null, title: 'owl' });
const floor = (rank: number, alive = true, slept = 0): FinalFloor => ({ rank, nights: 3, slept, score: 100, meter: 99_900, alive });
const end = (people: readonly FinalPerson[], over: Partial<End> = {}): End =>
  ({ t: 'end', building: 'Sis Han', round: 1, full: true, asleep: false, bonus: 0, floors: [floor(1), floor(2)], people, ...over });
const page = (...args: Parameters<typeof end>): Gazette => buildGazette(end(...args))!;
const about = (g: Gazette): string[] => g.stories.map((s) => `${s.stat} ${s.id}`);

/** What no page may ever have, whatever happened. */
function checkPage(g: Gazette, { people, round }: End): void {
  const texts = [g.issue, g.lead.head, g.lead.sub, ...g.stories.flatMap((s) => [s.head, s.sub]), ...(g.cats ? [g.cats.head, g.cats.sub] : []), ...g.fillers];
  for (const text of texts) expect(text).not.toMatch(/[{}]|undefined|NaN/);
  expect(g.issue).toBe(`${g.building} · Sayı ${round}`);
  expect(g.stories.length).toBeLessThanOrEqual(3);
  expect(new Set(g.stories.map((s) => s.id)).size).toBe(g.stories.length);
  expect(new Set(g.stories.map((s) => s.stat)).size).toBe(g.stories.length);
  expect(new Set(g.fillers).size).toBe(g.fillers.length);
  expect(g.fillers.length).toBeGreaterThan(0);
  expect(g.table).toHaveLength(people.length);
  for (const { stat, id, name, award, head, sub } of g.stories) {
    const story = ALL_STORIES.find((s) => s.stat === stat)!;
    expect(award).toBe(story.award);
    const who = people.find((p) => p.id === id)!;
    expect(name).toBe(who.name);
    // The stories about guests and tools have their person in the second line
    expect((['loots', 'shamed', 'bumps', 'asGuest'] as string[]).includes(stat) ? `${head} ${sub}` : head).toContain(who.name);
    const all = people.flatMap((p) => p.numbers ?? []);
    if (stat === 'idle') {
      const answers = (n: NightNumbers): number => n.solved + n.wrong;
      const best = Math.max(...people.flatMap((p) => (p.home === who.home && p.numbers ? [answers(p.numbers)] : [])));
      expect(best).toBeGreaterThanOrEqual(answers(who.numbers!) * 4);
    } else {
      const n = who.numbers![stat];
      expect(n).toBe(Math.max(...all.map((a) => a[stat])));
      expect(n).toBeGreaterThanOrEqual(story.from);
      for (const found of sub.match(/\d+/g) ?? []) expect(Number(found)).toBe(n);
    }
  }
}

describe('the lead', () => {
  const crew = [player(1, 0), player(2, 1), player(3, 2)];
  const heads = (of: readonly { head: string }[], kat = 0) => of.map((l) => l.head.replace('{bina}', 'SİS HAN').replace('{kat}', String(kat)));

  it('praises a full building, in capitals that a Turk would use', () => {
    const seen = [1, 2].map((round) => page(crew, { round }).lead);
    expect(seen.map((l) => l.head).sort()).toEqual(heads(LEADS.full).sort());
    expect(seen.find((l) => l.head.startsWith('SİS'))!.sub).toContain('3 kişi, 2 kat');
  });

  it('does not speak of all the floors where there is one', () => {
    for (const round of [1, 2, 3]) expect(page([player(1, 0), player(2, 0)], { round, floors: [floor(1)] }).lead.head).toBe('SİS HAN SABAHI GÖRDÜ');
  });

  it('names the floor that fell, the worst one if there are several', () => {
    for (const round of [1, 2]) {
      expect(heads(LEADS.fell, 2)).toContain(page(crew, { round, full: false, floors: [floor(1), floor(3, false), floor(2)] }).lead.head);
      expect(heads(LEADS.fell, 3)).toContain(page(crew, { round, full: false, floors: [floor(2, false), floor(1), floor(3, false)] }).lead.head);
      // Level, and still one of them
      expect(heads(LEADS.fell, 1)).toContain(page(crew, { round, full: false, floors: [floor(2, false), floor(1), floor(2, false)] }).lead.head);
    }
  });

  it('says that everybody is asleep, or that the whole building went dark when it was played to its end', () => {
    for (const round of [1, 2]) {
      expect(heads(LEADS.asleep)).toContain(page(crew, { round, full: false, asleep: true }).lead.head);
      expect(heads(LEADS.allFell)).toContain(page(crew, { round, full: false, floors: [floor(1, false), floor(2, false)] }).lead.head);
      expect(heads(LEADS.allFell)).toContain(page(crew, { round, full: false, floors: [floor(1, false)] }).lead.head);
    }
  });

  it('puts a floor that slept through a night in the dark, though its lights never went out', () => {
    for (const round of [1, 2]) expect(page(crew, { round, full: false, floors: [floor(1), floor(2, true, 1)] }).lead.head).toBe('2. KAT KARANLIKTA KALDI');
    expect(page(crew, { full: false, floors: [floor(1, true, 1)] }).lead.head).toBe('BİNA UYUDU');
  });
});

describe('the stories', () => {
  it('go to whoever leads a number, those who stand out most first', () => {
    const g = page([player(1, 0, { coffees: 5 }), player(2, 0, { wrong: 3 }), player(3, 1, { rides: 9 }), player(4, 1, { solved: 20 })]);
    expect(about(g)).toEqual(['rides 3', 'solved 4', 'coffees 1']);
    expect(g.stories.map((s) => s.award)).toEqual(['Asansör Sakini', 'Binanın Direği', 'Kahve Müdavimi']);
  });

  it('do not let ten signals beat ten wrong keys, nor a small number win by being many times nothing', () => {
    const crew = (one: Partial<NightNumbers>, two: Partial<NightNumbers>) => [player(1, 0, one), player(2, 0, two), player(3, 1), player(4, 1), player(5, 1)];
    expect(about(page(crew({ emotes: 10 }, { wrong: 10 })))).toEqual(['wrong 2', 'emotes 1']);
    expect(about(page(crew({ rides: 3 }, { coffees: 12 })))).toEqual(['coffees 2', 'rides 1']);
    // 58 alarms next to 54 are a good night like any other; three on another floor are not
    const good = (id: number, solved: number, did: Partial<NightNumbers> = {}) => player(id, id % 2, { solved, ...did });
    expect(about(page([good(1, 58), good(2, 54), good(3, 53), good(4, 40, { asGuest: 3 }), good(5, 45)]))).toEqual(['asGuest 4', 'solved 1']);
  });

  it('are about nobody when many share the first place', () => {
    const level = (count: number, crew: number) => about(page(Array.from({ length: crew }, (_, i) => player(i + 1, i % 2, i < count ? { chains: 2 } : {}))));
    expect(level(2, 2)).toEqual([]);
    expect(level(2, 7)).toEqual([]);
    expect(level(2, 8)).toEqual(['chains 1']);
    expect(level(3, 8)).toEqual([]);
  });

  it('praise whoever held the fuse only when it was one alone and the light came back in time', () => {
    const crew = [player(1, 0, { basement: 1 }), player(2, 0), player(3, 0)];
    expect(about(page(crew, { lit: true }))).toEqual(['basement 1']);
    expect(page(crew, { lit: false }).stories).toEqual([]);
    expect(page(crew).stories).toEqual([]);
    const many = Array.from({ length: 12 }, (_, i) => player(i + 1, i % 2, { basement: i < 2 ? 1 : 0 }));
    expect(page(many, { lit: true }).stories).toEqual([]);
  });

  it('make room for others in the next issue', () => {
    const crew = [player(1, 0, { wrong: 20 }), player(2, 0, { coffees: 15, solved: 5, wrong: 2 }), player(3, 1, { solved: 40 }), player(4, 1, { rides: 4 }), player(5, 1, { emotes: 9 })];
    const first = page(crew);
    expect(about(first)).toEqual(['wrong 1', 'coffees 2', 'solved 3']);
    expect(printedStats(end(crew))).toEqual(['wrong', 'coffees', 'solved']);
    // One step back each; what stood out most still leads the page
    const second = page(crew, { round: 2, last: ['wrong', 'coffees', 'solved'] });
    expect(about(second)).toEqual(['wrong 1', 'coffees 2', 'rides 4']);
    expect(about(page(crew, { round: 3, last: ['wrong', 'coffees', 'rides'] }))).toEqual(['wrong 1', 'coffees 2', 'solved 3']);
    // With nothing else to tell it is told again
    expect(about(page(crew.slice(0, 2), { round: 2, last: ['wrong', 'coffees'] })).sort()).toEqual(['coffees 2', 'wrong 1']);
  });

  it('are none when nobody did enough of anything; the page is still a page', () => {
    const e = end([player(1, 0, { wrong: 2, coffees: 2, rides: 2, solved: 5 }), player(2, 1)]);
    const g = buildGazette(e)!;
    checkPage(g, e);
    expect(g.stories).toEqual([]);
    expect(g.cats).toBeNull();
    expect(g.fillers).toHaveLength(2);
  });

  it('are one when the same person leads everything, and nobody second best is praised for it', () => {
    const star = { solved: 40, wrong: 9, coffees: 9, rides: 9, basement: 1, lastMoment: 9, emotes: 30, asGuest: 9, walked: 5000, chains: 9 };
    const g = page([player(1, 0, star), player(2, 0, { ...star, basement: 0, solved: 39, wrong: 8, coffees: 8, rides: 8, lastMoment: 8, emotes: 20, asGuest: 8, walked: 4000, chains: 8 })]);
    expect(g.stories.map((s) => s.id)).toEqual([1]);
  });

  it('share out a tie to whoever has fewer other ways into the paper', () => {
    const others = Array.from({ length: 6 }, (_, i) => player(i + 3, 1));
    expect(about(page([player(1, 0, { wrong: 4, coffees: 6 }), player(2, 0, { wrong: 4 }), ...others]))).toEqual(['coffees 1', 'wrong 2']);
  });

  it('notice who was not there, next to somebody on their floor who was', () => {
    const lines = (solved: number, round = 1) => page([player(1, 0, { solved: 12 }), player(2, 0, { solved }), player(3, 1, { solved: 1 })], { round }).stories.find((s) => s.stat === 'idle');
    expect(lines(0)).toMatchObject({ id: 2, award: 'Hayalet' });
    expect(lines(3)).toMatchObject({ id: 2 });
    expect(lines(4)).toBeUndefined();
    // "Alarm çözmedi" only about whoever solved none
    for (const round of [1, 2, 3, 4]) expect(lines(3, round)!.sub).not.toContain('Alarm çözmedi');
    expect(new Set([1, 2].map((round) => lines(0, round)!.head)).size).toBe(2);
    // Always wrong is not the same as never there
    const loud = page([player(1, 0, { solved: 40, wrong: 16 }), player(2, 0, { solved: 2, wrong: 14 })]);
    expect(loud.stories.map((s) => s.stat)).not.toContain('idle');
    // Nobody did anything: nobody is missed
    expect(page([player(1, 0, { solved: 2 }), player(2, 0, { solved: 0 })]).stories).toEqual([]);
  });

  it('do not compare three cups with forty alarms', () => {
    for (const round of [1, 2]) {
      for (const [coffees, solved] of [[3, 40], [5, 12], [6, 13]] as const) expect(page([player(1, 0, { coffees, solved })], { round }).stories[0]!.sub).not.toContain('yaklaştı');
    }
    expect([1, 2].some((round) => page([player(1, 0, { coffees: 6, solved: 12 })], { round }).stories[0]!.sub.includes('yaklaştı'))).toBe(true);
  });

  it('are told in other words the next time', () => {
    const people = [player(1, 0, { wrong: 5 }), player(2, 0, { coffees: 5 })];
    const [one, two, three] = [1, 2, 3].map((round) => page(people, { round }));
    one!.stories.forEach((s, i) => {
      expect(two!.stories[i]!.head).not.toBe(s.head);
      expect(three!.stories[i]!.head).toBe(s.head);
    });
    const small = [1, 2, 3].flatMap((round) => page(people, { round }).fillers);
    expect(new Set(small).size).toBeGreaterThanOrEqual(5);
    // Nothing to put right before there was anything
    for (let i = 1; i < 40; i++) expect(page([player(i, 0), player(i + 1, 0)]).fillers.join()).not.toContain('DÜZELTME');
  });
});

describe('real rounds, one after the other', () => {
  /**
   * What browsers and bots did in rounds of the first check: solved, wrong, coffees, rides, chains.
   * What the table does not show (steps, signals, visits) was not written down then; it is made up,
   * within what the simulation gives.
   */
  type Row = readonly [solved: number, wrong: number, coffees: number, rides: number, chains: number, rest?: Partial<NightNumbers>];
  const ROUNDS: readonly (readonly Row[])[] = [
    // Sixteen in the building, a full house
    [[54, 4, 4, 0, 1], [58, 2, 4, 0, 1], [20, 7, 5, 0, 1], [19, 7, 3, 0, 0], [4, 23, 1, 6, 0, { asGuest: 2 }], [54, 2, 4, 0, 0], [30, 8, 3, 0, 1, { walked: 1750 }], [26, 2, 8, 0, 1], [19, 3, 6, 1, 1],
      [19, 2, 9, 0, 0], [28, 1, 4, 0, 0], [45, 1, 4, 0, 1], [13, 0, 8, 1, 0], [53, 2, 4, 0, 1], [37, 2, 4, 0, 1]],
    // Eight, and a floor went dark
    [[8, 22, 2, 4, 0], [11, 17, 3, 1, 0], [12, 13, 3, 1, 0, { emotes: 12 }], [33, 4, 12, 1, 0], [19, 2, 17, 0, 0], [49, 3, 4, 0, 0], [8, 10, 5, 1, 0], [43, 3, 5, 0, 0, { lastMoment: 2 }]],
    [[7, 22, 0, 4, 0, { asGuest: 3 }], [30, 1, 10, 0, 0], [15, 14, 3, 0, 0, { emotes: 14 }], [52, 5, 6, 0, 0], [47, 3, 3, 1, 0], [8, 10, 3, 2, 0], [12, 10, 3, 1, 0], [27, 3, 7, 1, 0, { lastMoment: 3 }]],
    // Six, all careful
    [[35, 1, 4, 1, 1], [34, 1, 4, 0, 1, { walked: 2400 }], [37, 4, 4, 0, 1], [39, 5, 4, 0, 1], [17, 2, 8, 1, 1], [43, 4, 4, 0, 1]],
    // Nine, nobody saw the morning
    [[4, 10, 3, 2, 0], [7, 11, 3, 1, 0], [32, 6, 2, 1, 0], [0, 0, 16, 2, 0], [10, 23, 2, 2, 0], [3, 11, 0, 4, 0, { asGuest: 3 }], [0, 8, 8, 1, 0, { emotes: 30 }], [21, 12, 4, 0, 0], [25, 1, 7, 0, 0]],
  ];
  const played = (rows: readonly Row[]): FinalPerson[] => rows.map(([solved, wrong, coffees, rides, chains, rest], i) =>
    player(i + 1, Math.floor((i * 2) / rows.length), { solved, wrong, coffees, rides, chains, walked: 900 + ((i * 137) % 400), ...rest }));
  const TRIO = 'coffees,solved,wrong';

  it('are not always about the same three things, and no two issues in a row are', () => {
    let last: readonly GazetteStat[] = [];
    const issues = ROUNDS.map((rows, i) => {
      const e = end(played(rows), { round: i + 1, last });
      checkPage(buildGazette(e)!, e);
      const now = printedStats(e);
      expect(now).toHaveLength(3);
      expect([...now].sort()).not.toEqual([...last].sort());
      return [...(last = now)].sort().join();
    });
    expect(issues.filter((stats) => stats === TRIO).length).toBeLessThanOrEqual(2);
    expect(new Set(issues.flatMap((s) => s.split(','))).size).toBeGreaterThanOrEqual(6);
  });

  it('nor when the very same night comes again and again', () => {
    for (const rows of ROUNDS) {
      let last: readonly GazetteStat[] = [];
      for (let round = 1; round <= 5; round++) {
        const now = printedStats(end(played(rows), { round, last }));
        expect([...now].sort()).not.toEqual([...last].sort());
        last = now;
      }
    }
  });

  it('let a rare thing in when somebody really stood out by it', () => {
    const crew = (one: Partial<NightNumbers>) => played(ROUNDS[3]!).map((p, i) => (i === 0 ? { ...p, numbers: { ...p.numbers!, ...one } } : p));
    for (const [stat, n] of [['lastMoment', 4], ['asGuest', 5], ['chains', 6], ['rides', 7], ['emotes', 30]] as const) {
      expect(printedStats(end(crew({ [stat]: n }))), stat).toContain(stat);
    }
    expect(printedStats(end(crew({ basement: 1 }), { lit: true }))).toContain('basement');
  });
});

describe('the cats', () => {
  it('get a line when they watched, and one alone gets its own', () => {
    expect([1, 2].map((round) => page([player(1, 0), cat(9)], { round }).cats!.head).sort()).toEqual(ONE_CAT_STORY.map((s) => s.head).sort());
    expect([1, 2].map((round) => page([player(1, 0), cat(8), cat(9)], { round }).cats!.head).sort()).toEqual(['2 kedi tanık', 'Kediler olayı izledi']);
  });

  it('are at the end of the table, without numbers', () => {
    const { table } = page([cat(1, 'Aslan'), player(2, 0, {}, 'Zeki')]);
    expect(table.map((r) => r.cells)).toEqual([['Zeki', '1', '4', '0', '0', '0', '0', 'Sağlam Omuz'], ['Aslan', '', '', '', '', '', '', 'baykuş']]);
  });
});

describe('the hidden cat', () => {
  const crew = (did: Partial<NightNumbers>) => [player(1, 0, did), ...Array.from({ length: 5 }, (_, i) => player(i + 2, i % 2))];
  const heads = (did: Partial<NightNumbers>) => [1, 2, 3, 4].flatMap((round) => page(crew(did), { round }).stories.map((s) => s.sub));

  it('is in the paper for getting away, for being caught, for being blamed and for knowing', () => {
    for (const { stat, from } of CAT_STORIES) {
      expect(about(page(crew({ [stat]: from }))), stat).toEqual([`${stat} 1`]);
      if (from > 1) expect(about(page(crew({ [stat]: from - 1 }))), stat).toEqual([]);
    }
  });

  it('is told nothing that its numbers would prove wrong', () => {
    expect(new Set(heads({ paws: 1 })).size).toBe(2);
    expect(new Set(heads({ paws: 1, caught: 1 }).filter((s) => s.includes('Kupa') || s.includes('yakayı')))).toEqual(new Set(['Kimse anlamadı. Kupa hâlâ yerde.']));
    expect(heads({ slandered: 1, loots: 0, grabs: 0, shamed: 0, brought: 0, bumps: 0 }).filter((s) => s.includes('yanlış'))).toEqual([]);
    expect(heads({ slandered: 1, wrong: 1 }).some((s) => s.includes('yanlış basıyordu'))).toBe(true);
  });
});

describe('any round', () => {
  it('gives a page that holds', () => {
    // A little dice of its own, always the same
    let seed = 7;
    const dice = (n: number): number => (seed = (seed * 48_271) % 2_147_483_647) % n;
    for (let i = 0; i < 300; i++) {
      const count = 1 + dice(20);
      const floors = 1 + dice(4);
      const people = Array.from({ length: count }, (_, k) => player(k + 1, k % floors, Object.fromEntries(Object.keys(QUIET).map((key) => [key, dice(key === 'walked' ? 2000 : 12)])), 'WWWWWWWWWWWW'.slice(0, 1 + dice(12))));
      const alive = Array.from({ length: floors }, () => dice(3) > 0);
      const e = end([...people, ...Array.from({ length: dice(4) }, (_, k) => cat(90 + k))], {
        round: 1 + dice(8), lit: dice(2) === 0, last: ALL_STORIES.map((s) => s.stat).filter(() => dice(3) === 0), full: alive.every(Boolean), asleep: dice(5) === 0, floors: alive.map((up, k) => floor(k + 1, up)),
      });
      const g = buildGazette(e)!;
      checkPage(g, e);
      expect(buildGazette(JSON.parse(JSON.stringify(e)))).toEqual(g);
      // Not the order in which people were listed either
      expect(buildGazette({ ...e, people: [...e.people].reverse() })).toEqual(g);
    }
  });

  it('of a real game, for twenty players as for two: the same page for everybody', () => {
    for (const [players, cats] of [[2, 0], [4, 1], [20, 3]] as const) {
      const party = new Party(11, players, cats);
      party.play(2);
      const pages = party.bots.map((b) => buildGazette(b.end!)!);
      checkPage(pages[0]!, party.bots[0]!.end!);
      for (const g of pages) expect(g).toEqual(pages[0]);
      expect(pages[0]!.stories.length).toBeGreaterThan(0);
    }
  }, 60_000);

  it('without numbers there is no gazette', () => {
    const bare = [player(1, 0), player(2, 0)].map(({ numbers: _, ...p }) => p);
    expect(buildGazette(end(bare))).toBeNull();
    const { round: _, ...old } = end([player(1, 0)]);
    expect(buildGazette(old)).toBeNull();
  });
});

describe('the table for a spreadsheet', () => {
  const lines = (...args: Parameters<typeof end>) => tableText(page(...args), '29 Aralık 2026', 'Tam Bina').split('\n').map((l) => l.split('\t'));

  it('falls into columns: a header, everybody by floor and name, and the building below', () => {
    const rows = lines([player(4, 1, {}, 'Çağla'), player(1, 1, {}, 'Can'), player(2, 0, { solved: 12, wrong: 3, coffees: 4, rides: 5, chains: 6 }, 'Şule'), player(3, 1, {}, 'Dila'), cat(5, 'Pamuk')]);
    expect(rows[0]).toEqual([...TABLE_COLUMNS]);
    expect(rows.slice(1, 6).map((r) => r[0])).toEqual(['Şule', 'Can', 'Çağla', 'Dila', 'Pamuk']);
    expect(rows[1]).toEqual(['Şule', '1', '12', '3', '4', '5', '6', 'Sağlam Omuz']);
    expect(rows[5]).toEqual(['Pamuk', '', '', '', '', '', '', 'baykuş']);
    expect(rows.slice(0, 6).every((r) => r.length === TABLE_COLUMNS.length)).toBe(true);
    expect(rows.slice(6)).toEqual([[''], ['Sis Han', '29 Aralık 2026', 'Tam Bina']]);
  });

  it('counts like people do: 2 before 10', () => {
    expect(lines([player(1, 0, {}, 'Bot 10'), player(2, 0, {}, 'Bot 2')]).slice(1, 3).map((r) => r[0])).toEqual(['Bot 2', 'Bot 10']);
  });

  it('lets no name break out of its cell or turn into a formula', () => {
    const names = ['a\tb', 'c\r\nd', '"e', '=1+1', '+90 5', '-_-', '@f', "'g", 'h"i', '\u2028j'];
    const rows = lines(names.map((name, i) => player(i + 1, 0, {}, name)));
    expect(rows).toHaveLength(names.length + 3);
    expect(rows.slice(0, names.length + 1).every((r) => r.length === TABLE_COLUMNS.length)).toBe(true);
    expect(rows.slice(1, names.length + 1).map((r) => r[0]).sort()).toEqual(['1+1', '90 5', '_-', 'a b', 'c d', 'e', 'f', 'g', 'h"i', 'j'].sort());
  });
});

it('the content still says what the builder looks for', () => {
  const ofCats = CAT_STORIES.flatMap((s) => s.lines.map((l) => l.sub));
  for (const words of ['yanlış basıyordu', 'yakayı kurtardı']) expect(ofCats.filter((s) => s.includes(words)), words).toHaveLength(1);
  const subs = STORIES.flatMap((s) => s.lines.map((l) => l.sub));
  expect(subs.filter((s) => s.startsWith('Alarm çözmedi'))).toHaveLength(1);
  expect(subs.filter((s) => s.includes('alarm sayısına yaklaştı'))).toHaveLength(1);
  expect(FILLERS.filter((f) => f.startsWith('DÜZELTME'))).toHaveLength(1);
});
