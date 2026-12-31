import { rememberBuilding, type Profile } from '../meta/profile';

/**
 * Which building an address without one means: the one we were in last, as long as it stands, or a new one. The studio is a
 * floor of a building, so what is played there gets onto that building's wall.
 */
/**
 * The studio has let us in, so the building is one we know and the town asks nothing at its door. The studio is not told
 * the building's name: what stands here until the waiting room writes the real one over it says only that it is ours.
 */
export function remember(profile: Profile, room: string, today: number): Profile {
  const known = profile.buildings.find((b) => b.id === room);
  return rememberBuilding(profile, { id: room, name: known?.name || 'Ekibin binası' }, today);
}
export interface Doors {
  /** Buildings we know, the likeliest first. */
  readonly known: readonly string[];
  /** Whether its studio opens. */
  readonly stands: (id: string) => Promise<boolean>;
  /** Null while the server does not answer. */
  readonly build: () => Promise<string | null>;
  readonly wait: (tries: number) => Promise<void>;
}
export const ROOM = /^[0-9a-f]{64}$/;

export async function findHouse({ known, stands, build, wait }: Doors): Promise<string> {
  for (let tries = 0; ; tries++) {
    for (const id of new Set(known)) if (ROOM.test(id) && (await stands(id))) return id;
    const made = await build();
    if (made !== null && ROOM.test(made)) return made;
    await wait(tries);
  }
}

/** A connection that opens is a building that stands; it is closed again before anybody has said who they are. */
export const standsAt = (server: string, id: string, open: (url: string) => WebSocket = (url) => new WebSocket(url)): Promise<boolean> =>
  new Promise((done) => {
    const socket = open(`${server.replace(/^http/, 'ws')}/words/${id}`);
    socket.addEventListener('open', () => { done(true); socket.close(); });
    socket.addEventListener('error', () => done(false));
  });
