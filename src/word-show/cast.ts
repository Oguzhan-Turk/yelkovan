import { HOODIES, type Player, type Side } from '../ornek-salon/data';
import { decodeWear } from '../meta/wardrobe';
import type { PersonInfo } from '../word-game/protocol';
import type { Id, Team } from '../word-game/rules';
import { dress } from '../ui/looks';
import { ACCENTS, accessoryOf, hash, picked } from '../ui/team-art/people';

/** Who the people of a room are on the stage: their own hoodie and what they picked, or else a small thing of their own. */
export const sideOf = (team: Team | null): Side => (team === 'red' ? 'down' : 'up');
export const teamOf = (side: Side): Team => (side === 'down' ? 'red' : 'blue');
/** The empty tower of a team that plays alone. */
export const RIVAL_NAME = 'Hayali Rakip';

export function figure(person: PersonInfo | null, id: Id, team: Team | null): Player {
  const key = String(id);
  // The same small thing as in the rest of the building, where it comes with the name
  const name = person?.name ?? key;
  const wear = person?.wear === undefined ? undefined : decodeWear(person.wear);
  const { features } = dress({ look: 'blue', ...(wear && { wear }) });
  // Whoever has picked nothing for head, face or hair is given something, so that two alike are still two
  const own = !!wear && picked({ wear });
  return {
    id: key,
    name: person?.name ?? '?',
    side: sideOf(team),
    hoodie: HOODIES[person?.look ?? 'blue'],
    extra: own ? 'none' : accessoryOf(name),
    color: ACCENTS[(hash(name) >>> 8) % ACCENTS.length]!,
    ...(wear && { wear }),
    ...(features && { features }),
  };
}
