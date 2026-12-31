import { NEW_PROFILE, dressed, openedWardrobe, type Profile } from '../meta/profile';
import type { Closet } from './wardrobe';

/** Test helper: a wardrobe over a profile that is only kept in memory. */
export function fakeCloset(first: Profile = NEW_PROFILE, log: string[] = []): Closet & { profile: Profile } {
  const closet = {
    profile: first,
    owner: () => closet.profile,
    withTeam: true,
    onWear: (outfit: Parameters<Closet['onWear']>[0]) => {
      closet.profile = dressed(closet.profile, outfit);
      log.push(`wear ${outfit.look} ${Object.values(outfit.wear ?? {}).filter(Boolean).join()}`.trim());
    },
    onOpen: () => {
      closet.profile = openedWardrobe(closet.profile);
      log.push('open');
    },
    transferLink: async () => 'https://game.test/#tasi1.x.y',
  };
  return closet;
}
