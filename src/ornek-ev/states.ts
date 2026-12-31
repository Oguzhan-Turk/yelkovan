import { newSeries, startNight, type Series } from '../engine';
import { BADGES } from '../meta/badges';
import { NEW_PROFILE, type PlaceRecord, type Profile } from '../meta/profile';
import { NEW_STORY, type StoryState } from '../meta/story-state';
import { LAST_NIGHT } from '../meta/story';
import type { SettingId } from '../settings';
import type { StartInfo } from '../ui/start';

/** The states the flat can be looked at in; `?s=` names one. Nothing is stored. */
export interface State {
  readonly profile: Profile;
  readonly held?: StartInfo['held'];
  readonly lastPlace?: SettingId;
  readonly hasNoServer?: true;
}

const NO_PLACE: PlaceRecord = { saved: null, bestNights: 0, bestScore: 0, finished: 0, ended: [], endedAt: [] };
const at = (profile: Profile, place: SettingId, record: Partial<PlaceRecord>): Profile => ({ ...profile, places: { ...profile.places, [place]: { ...NO_PLACE, ...record } } });
const tale = (profile: Profile, story: Partial<StoryState>): Profile => ({ ...profile, story: { ...NEW_STORY, ...story } });
const morning = (): Series => ({ ...newSeries(5), night: 3, score: 3210, phase: 'morning' });
const saved = (series: Series) => ({ series, rival: null, earned: [] });

const BADGED = ['ilk-sabah', 'uc-gece', 'yedi-gece', 'temiz-saat', 'barista', 'fener-devir'];
const VETERAN: Profile = { ...NEW_PROFILE, badges: BADGED, partsSeen: 99, placesLit: true };
const PLAYING: Profile = tale(at(VETERAN, 'office', { saved: saved(morning()), bestNights: 6, finished: 2 }), { opened: true, night: 3 });

/** A night that has begun and not ended: played elsewhere, or walked out of. */
const MIDNIGHT = at(PLAYING, 'office', { saved: saved(startNight({ ...newSeries(5), night: 3 }, null)), finished: 2, bestNights: 6 });

export const STATES: Readonly<Record<string, State>> = {
  kayitli: { profile: PLAYING },
  bos: { profile: VETERAN },
  yeni: { profile: NEW_PROFILE },
  fener: { profile: PLAYING, lastPlace: 'lighthouse' },
  fenerson: {
    profile: tale(at(VETERAN, 'lighthouse', { saved: saved(morning()), bestNights: 4, finished: 1 }), { opened: true, ended: true, night: LAST_NIGHT + 1, lastLine: 'Lamba sende.', logs: ['Sis vardı.'] }),
    lastPlace: 'lighthouse',
  },
  not: { profile: tale(VETERAN, { inherited: { line: 'Kediye bak.', name: 'Umut', n: 3 } }), lastPlace: 'lighthouse' },
  tutulan: { profile: MIDNIGHT, held: { office: true, daily: true } },
  yarim: { profile: MIDNIGHT, held: { office: false } },
  gunluk: { profile: { ...PLAYING, daily: { day: 0, streak: 4, score: 8420 } } },
  rozetli: { profile: { ...PLAYING, badges: BADGES.map((b) => b.id), partsSeen: 0 } },
  ekipsiz: { profile: PLAYING, hasNoServer: true },
};
