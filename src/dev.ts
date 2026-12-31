import type { Profile } from './meta/profile';
import { LAST_NIGHT } from './meta/story';

/** Development only: a profile that stands before story night `n`; one past the last for the ending. */
export function jumpToNight(profile: Profile, n: number): Profile {
  const night = Math.min(LAST_NIGHT + 1, Math.max(1, Math.floor(n)));
  const logs = Array.from({ length: night - 1 }, (_, i) => profile.story.logs[i] ?? `nobetci-dev-jump ${i + 1}`);
  return { ...profile, story: { ...profile.story, opened: true, night, fails: 0, calmFrom: null, morning: null, logs, ended: false } };
}
