import { expect, it } from 'vitest';
import { hash32, planDaily } from '../meta/daily';
import { planStoryNight } from '../meta/story';
import { LIGHTHOUSE } from '../settings/lighthouse';
import { OFFICE } from '../settings/office';
import { planTeamNight } from '../team/night';
import { Game, planNight, planSeriesNight, surprisesFor, type NightPlan, type Setting } from './index';

/**
 * Links of the published game are out there: a seed has to stay the night it was. For every
 * alarm of a night that is when it comes, where, what the right answer is and how long it
 * waits. What the stations say about it may change; none of this may.
 *
 * The numbers were taken from commit 207bf76, before alarms had two parts. If this test fails,
 * the change that broke it is wrong, not the numbers.
 */
const series = (setting: Setting, seed: number, night: number): NightPlan =>
  planNight(setting, { seed, night, tier: night, conditions: surprisesFor(setting, seed, night) });

/** "seconds station answer duration" of every alarm, for somebody who answers none of them or all at once. */
function alarmsOf(plan: NightPlan, answered: boolean): string[] {
  const game = new Game({ ...plan, config: { ...plan.config, meter: { ...plan.config.meter, floor: -1e9 } } });
  const seen: string[] = [];
  while (game.status === 'playing') {
    for (const e of game.tick(0.05)) {
      if (e.type === 'spawn') seen.push(`${game.elapsed.toFixed(1)} ${e.incident.station} ${e.incident.answer} ${e.incident.duration.toFixed(3)}`);
    }
    if (answered) for (const i of [...game.incidents]) game.act(i.id, i.answer);
  }
  return seen;
}
/** The script itself, which is finer than what a single way of playing gets to see. */
const scriptOf = ({ script, config }: NightPlan): string => JSON.stringify([
  script.entries.map((e) => [e.at.toFixed(6), e.station, e.answer]),
  script.chain && [script.chain.at.toFixed(6), script.chain.story.title, script.chain.story.parts.map((p) => [p.station, p.answer])],
  script.calls.map((c) => [c.at.toFixed(6), c.call.station, c.call.answer]),
  config.hours.map((h) => [h.spawnInterval.toFixed(6), h.incidentDuration.toFixed(6)]),
]);
const mark = (plan: NightPlan) => [
  plan.script.entries.length, hash32(scriptOf(plan)), hash32(alarmsOf(plan, false).join('\n')), hash32(alarmsOf(plan, true).join('\n')),
];

const NIGHTS: Readonly<Record<string, NightPlan>> = {
  'office, first night': series(OFFICE, 4711, 1),
  'office, second night': series(OFFICE, 4711, 2),
  'office, third night': series(OFFICE, 4711, 3),
  'office, night 5': series(OFFICE, 7919, 5),
  'office, version day': planNight(OFFICE, { seed: 99, night: 8, tier: 8, conditions: ['mix-rollback'] }),
  'office, night 20': series(OFFICE, 123456789, 20),
  'office, with perks': planSeriesNight(OFFICE, {
    seed: 7, phase: 'night', night: 6, meter: 99_700, score: 0, nights: [], tally: null as never, rests: 0, bestStreak: 0, chainsSolved: 0, chainsFailed: 0,
    perks: [{ id: 'patience', stations: [] }, { id: 'glasses', stations: ['odeme', 'arama'] }],
  }),
  'island, night 4': series(LIGHTHOUSE, 4711, 4),
  'island, night 9': series(LIGHTHOUSE, 31, 9),
  'daily 1': planDaily(1),
  'daily 2': planDaily(2),
  'daily 5': planDaily(5),
  'story 1': planStoryNight(1),
  'story 4': planStoryNight(4),
  'story 10': planStoryNight(10),
  'story 13': planStoryNight(13),
  'story 15, calmer': planStoryNight(15, 1),
  'team, night 1 of four': planTeamNight(OFFICE, { seed: 5, night: 1, people: 4, meter: 100_000, perks: [] }),
  'team, night 3 of five': planTeamNight(OFFICE, { seed: 5, night: 3, people: 5, meter: 100_000, perks: [] }),
};

/** Regular alarms in the script, then fingerprints of the script and of the night as those two players see it. */
const RECORDED: Readonly<Record<string, readonly number[]>> = {
  'office, first night': [24, 3920207001, 4044397044, 1727741331],
  'office, second night': [36, 3174281266, 1444637826, 1784375002],
  'office, third night': [38, 652911574, 3240909092, 2846067219],
  'office, night 5': [45, 1934313294, 166215706, 1810461815],
  'office, version day': [58, 1133703279, 3698470013, 4282071791],
  'office, night 20': [108, 1272179774, 1821281944, 2647054274],
  'office, with perks': [50, 1453690092, 1189341569, 3168866868],
  'island, night 4': [45, 556105511, 1642967070, 3314321194],
  'island, night 9': [63, 1083356738, 3608108535, 2793016230],
  'daily 1': [53, 1475778744, 135183501, 4291689564],
  'daily 2': [53, 1078288984, 2196464413, 4239943138],
  'daily 5': [54, 2781367390, 2035101623, 99413143],
  'story 1': [22, 361805330, 2343485447, 460609881],
  'story 4': [37, 3886956046, 1900935671, 224309224],
  'story 10': [51, 1416509445, 1155979850, 2297803957],
  'story 13': [49, 1601878487, 780893226, 3790783039],
  'story 15, calmer': [50, 2484330156, 1849451554, 313030073],
  'team, night 1 of four': [76, 2700056016, 1490573881, 139061648],
  'team, night 3 of five': [133, 831843561, 1066490149, 1647817068],
};

it.each(Object.keys(NIGHTS))('is still the night it was: %s', (name) => {
  expect(mark(NIGHTS[name]!)).toEqual(RECORDED[name]);
});

it('one of them written out: the third night of seed 4711 in the office', () => {
  expect(alarmsOf(NIGHTS['office, third night']!, true)).toEqual([
    '1.5 giris scale 11.238',
    '4.8 ana-sayfa rollback 11.238',
    '8.0 arama scale 11.238',
    '11.4 uygulama ignore 11.238',
    '14.6 odeme restart 11.238',
    '17.9 bildirim restart 11.238',
    '21.2 uygulama ignore 11.238',
    '24.3 giris ignore 11.238',
    '27.5 odeme scale 11.238',
    '30.6 arama restart 11.238',
    '33.8 ana-sayfa restart 11.238',
    '36.9 bildirim rollback 11.238',
    '40.0 giris scale 11.238',
    '43.1 ana-sayfa scale 11.238',
    '46.1 arama rollback 11.238',
    '49.1 uygulama ignore 11.238',
    '52.2 odeme restart 11.238',
    '55.2 bildirim scale 11.238',
    '58.2 uygulama restart 11.238',
    '61.3 ana-sayfa restart 11.238',
    '64.2 giris restart 11.238',
    '67.1 arama rollback 11.238',
    '70.0 odeme ignore 11.238',
    '72.9 bildirim ignore 11.238',
    '75.9 uygulama rollback 11.238',
    '78.8 odeme ignore 11.238',
    '81.7 ana-sayfa scale 11.238',
    '84.5 arama rollback 11.238',
    '89.7 arama restart 14.238',
    '89.7 uygulama scale 14.238',
    '89.7 bildirim rollback 14.238',
    '95.7 ana-sayfa restart 11.238',
    '98.5 uygulama scale 11.238',
    '101.3 odeme scale 11.238',
    '103.9 arama ignore 11.238',
    '106.6 bildirim restart 11.238',
    '109.3 ana-sayfa scale 11.238',
    '112.0 bildirim rollback 11.238',
    '114.6 arama restart 11.238',
    '117.3 uygulama rollback 11.238',
    '120.0 odeme restart 11.238',
  ]);
});
