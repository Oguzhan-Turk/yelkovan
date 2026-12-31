import { describe, expect, it } from 'vitest';
import { ACTIONS, CONFIG, PERK_IDS, parseAlarm, planNight, type Action } from '../engine';
import { BADGES } from '../meta/badges';
import { TITLES } from '../meta/titles';
import { actionPaths, conditionPaths, perkPaths, STATION_ICONS } from '../ui/icons';
import { FENER_STORY, type Chapter } from '../content/fener-story';
import { SETTING_IDS, settingById } from './index';
import { BY_DAY, CHANGE, KASA, LATELY, SINCE, TEST, jargonIn } from './line-rules';

it('the jargon check catches what it should, and nothing else', () => {
  const bad = ['v2.14.0 çıktı', 'Sayfa 404 veriyor', 'CPU %96', "API'den ses yok", 'deploy sonrası', "RAM'i bitirmiş", 'Restart attık', 'hata 500.', 'sürüm 4.2.0'];
  expect(jargonIn(bad)).toEqual(bad);
  expect(jargonIn(['Fiş yazan program yapıyor', '400 bin kişi', '400 kez açtı', 'paramparça', "saat 03:00'te", '500 bin'])).toEqual([]);
});

describe.each(SETTING_IDS)('setting %s', (id) => {
  const setting = settingById(id);
  const { room, chains, surprises, perks, words } = setting;
  const stationIds = room.stations.map((s) => s.id);
  // What the stations say on their own has a test of its own, voices.test.ts.
  const chainParts = chains.flatMap((c) => c.parts);
  const lines = chainParts.map((p) => p.alarm);
  const withAnswer = (action: Action) => chainParts.filter((p) => p.answer === action).map((p) => p.alarm.text);

  it('has six reachable stations and a resting place, none overlapping', () => {
    expect(new Set(stationIds).size).toBe(6);
    const { floor } = room;
    for (const { front: f } of [...room.stations, room.rest]) {
      expect(f.x).toBeGreaterThanOrEqual(floor.x);
      expect(f.x).toBeLessThanOrEqual(floor.x + floor.w);
      expect(f.y).toBeGreaterThanOrEqual(floor.y);
      expect(f.y).toBeLessThanOrEqual(floor.y + floor.h);
    }
    const boxes = [...room.stations, room.rest].map((s) => s.box);
    boxes.forEach((a, i) => boxes.slice(i + 1).forEach((b) => {
      expect(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y).toBe(true);
    }));
  });

  it('names the station as the source of every line, and says nothing twice', () => {
    const name = (station: string) => room.stations.find((s) => s.id === station)!.name;
    for (const p of chainParts) expect(p.alarm.source, p.alarm.text).toBe(name(p.station));
    expect(new Set(lines.map((l) => l.text)).size).toBe(lines.length);
  });

  it('marks exactly one clue in every line, but never the whole line', () => {
    for (const { text, clue: [start, end] } of lines) {
      const clue = text.slice(start, end);
      expect(clue.trim(), text).toBe(clue);
      expect(clue.length, text).toBeGreaterThanOrEqual(5);
      expect(clue.length, text).toBeLessThan(text.length);
      expect(text, text).not.toMatch(/[[\]|]/);
    }
  });

  // Measured in the browser: this still fits the device at 320px, next to nothing the station says.
  it('keeps lines short enough for the device on a phone', () => {
    for (const { text } of lines) expect(text.length, text).toBeLessThanOrEqual(74);
  });

  it('uses no banned word in anything it says', () => {
    const said = [
      ...lines.map((l) => l.text), ...chains.map((c) => c.title),
      ...surprises.flatMap((s) => [s.name, s.announcement]), ...Object.values(perks).flatMap((p) => [p.name, p.effect]),
      ...Object.values(words), setting.name, setting.tagline, ...room.stations.map((s) => s.name),
    ];
    expect(jargonIn(said)).toEqual([]);
  });

  const byDay = id === 'lighthouse' ? BY_DAY : null;

  it('only talks about something new when the answer is rollback, and about tests when it is ignore', () => {
    for (const action of ACTIONS) {
      if (action !== 'rollback') expect(withAnswer(action).filter((t) => CHANGE.test(t)), action).toEqual([]);
      if (action !== 'ignore') expect(withAnswer(action).filter((t) => TEST.test(t)), action).toEqual([]);
    }
    expect(withAnswer('rollback').filter((t) => !LATELY.test(t) && !byDay?.test(t))).toEqual([]);
  });

  it('keeps the grammar of "since a change" to the lines where taking it back is right', () => {
    for (const line of ['Dünden beri 12 derece', 'Yeni yıl', 'BUGÜN', 'güncellemeden beri', 'saatten beri']) expect(line).toMatch(SINCE);
    for (const action of ACTIONS) if (action !== 'rollback') expect(withAnswer(action).filter((t) => SINCE.test(t) || byDay?.test(t)), action).toEqual([]);
  });

  it('does not call a part of the product a "servis"', () => {
    expect(lines.map((l) => l.text).filter((t) => /servis|eşitleme/i.test(t))).toEqual([]);
  });

  it('has chain stories over three different stations', () => {
    expect(chains.length).toBeGreaterThanOrEqual(6);
    for (const { parts, title } of chains) {
      expect(new Set(parts.map((p) => p.station)).size).toBe(3);
      for (const p of parts) expect(stationIds).toContain(p.station);
      expect(title.length).toBeLessThanOrEqual(26);
    }
  });

  it('has its own short name, a hint and an icon for every action', () => {
    const names = ACTIONS.map((a) => words.actions[a]);
    for (const name of names) {
      expect(name.trim(), name).toBe(name);
      expect(name.length, name).toBeGreaterThan(0);
      expect(name.length, name).toBeLessThanOrEqual(10);
    }
    expect(new Set(names).size).toBe(ACTIONS.length);
    for (const a of ACTIONS) {
      expect(words.hints[a], a).toBeTruthy();
      expect(actionPaths(id, a).length, a).toBeGreaterThan(0);
    }
  });

  it('names every perk and each of its surprises once, with icons for all', () => {
    expect(Object.keys(perks).sort()).toEqual([...PERK_IDS].sort());
    expect(new Set(surprises.map((s) => s.kind)).size).toBe(surprises.length);
    for (const s of surprises) expect(CONFIG.conditions[s.kind]).toBeDefined();
    for (const station of stationIds) expect(STATION_ICONS[station]?.length).toBeGreaterThan(0);
    for (const perk of PERK_IDS) expect(perkPaths(id, perk).length).toBeGreaterThan(0);
    for (const s of surprises) expect(conditionPaths(id, s.kind).length).toBeGreaterThan(0);
  });

  it('says what the perks really do', () => {
    const percent = (factor: number) => `%${Math.round(Math.abs(factor - 1) * 100)}`;
    const { shoes, thermos, patience, fuse, 'soft-landing': soft, 'long-arm': arm } = CONFIG.perks;
    expect(perks.shoes.effect).toContain(percent(shoes.speed!));
    expect(perks.thermos.effect).toContain(percent(thermos.energyDrain!));
    expect(perks.patience.effect).toContain(percent(patience.incidentDuration!));
    expect(perks.fuse.effect).toContain((fuse.meter! / 1000).toFixed(3));
    expect(perks['soft-landing'].effect).toContain(percent(soft.timeoutCost!));
    expect(perks['long-arm'].effect).toContain(percent(arm.reach!));
    expect(perks.bonus.effect).toContain('1.500');
    expect(CONFIG.perks.bonus.score).toBe(1500);
    expect(perks['warm-up'].effect).toContain(`×${CONFIG.perks['warm-up'].startCombo}`);
    expect(CONFIG.perks['quick-brew'].restSeconds).toBe(0);
    expect(CONFIG.perks.glasses.clueStations).toBe(2);
  });
});

it('titles, badges and actions are free of jargon as well', () => {
  expect(jargonIn([
    ...TITLES.flatMap((t) => [t.name, t.line]), ...BADGES.flatMap((b) => [b.name, b.hint]),
    ...SETTING_IDS.flatMap((id) => [...Object.values(settingById(id).words.actions), ...Object.values(settingById(id).words.hints)]),
  ])).toEqual([]);
});

it('the office only talks of a "kasa" where opening one is the answer', () => {
  for (const text of ['Kasa dondu', 'kasada sıra', 'KASALAR', 'tek kasa']) expect(text).toMatch(KASA);
  const { voices, chains } = settingById('office');
  const said = (action: Action) => [
    ...Object.values(voices).flatMap(({ lines }) => lines[action].map((l) => l.alarm.text)),
    ...chains.flatMap((c) => c.parts).filter((p) => p.answer === action).map((p) => p.alarm.text),
  ];
  expect(said('scale').filter((t) => KASA.test(t)).length).toBeGreaterThan(0);
  for (const action of ACTIONS) if (action !== 'scale') expect(said(action).filter((t) => KASA.test(t)), action).toEqual([]);
});

describe('alarm lines', () => {
  it('parse, also with spaces in the source', () => {
    expect(parseAlarm('Ana Sayfa | Sayfa [dondu], yine.')).toEqual({ source: 'Ana Sayfa', text: 'Sayfa dondu, yine.', clue: [6, 11] });
    expect(parseAlarm('Sis Düdüğü | [Conta] eski.').source).toBe('Sis Düdüğü');
    for (const bad of ['Arama | İpucu yok.', 'Arama | [iki] ipucu [var].', '| [boş] kaynak', ' | [boş] kaynak', 'Arama [ipucu] | ters', 'Arama|[x] bitişik']) {
      expect(() => parseAlarm(bad), bad).toThrow();
    }
  });

  // Phase 5 content is written already; the parser and the planner have to be ready for it.
  it('of the coming story parse, and its nights can be planned', () => {
    const office = settingById('office');
    const at = (clock: string) => Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3));
    const chapters: readonly Chapter[] = FENER_STORY.chapters;
    const calls = chapters.flatMap((c) => c.nights).flatMap((n) => n.calls);
    expect(calls.length).toBeGreaterThan(10);
    calls.forEach((c, i) => {
      const station = office.room.stations[i % 6]!.id;
      const alarm = parseAlarm(c.line);
      const { script } = planNight(office, {
        seed: i, night: 1, tier: 3, calls: [{ clockMinutes: at(c.clock), station, alarm, answer: c.answer, free: c.free }],
      });
      expect(script.calls[0]!.call.alarm).toBe(alarm);
    });
  });
});
