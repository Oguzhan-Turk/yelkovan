/** Link of a team room: `#oda.<id>`. The id is made by the server and cannot be guessed. */
const HASH = /^#?oda\.([0-9a-f]{64})$/;

export const roomHash = (room: string): string => `oda.${room}`;

/** The room in the fragment of an address, in a whole link, or in a pasted message around one. */
export function roomOf(text: string): string | null {
  const trimmed = text.trim();
  return (HASH.exec(trimmed) ?? /#(oda\.[0-9a-f]{64})(?![0-9a-f])/.exec(trimmed)?.slice(1).flatMap((h) => HASH.exec(h) ?? []))?.[1] ?? null;
}

/** Turns the configured address of the room server into the two that are needed; null for none or nonsense. */
export function serverAddress(configured: string | undefined): { readonly http: string; readonly ws: string } | null {
  if (!configured) return null;
  try {
    const { protocol, host, pathname } = new URL(configured);
    // Either spelling will do; which one is in the settings should not matter.
    const secure = protocol === 'https:' || protocol === 'wss:';
    if (!secure && protocol !== 'http:' && protocol !== 'ws:') return null;
    const rest = host + pathname.replace(/\/+$/, '');
    return { http: `${secure ? 'https' : 'http'}://${rest}`, ws: `${secure ? 'wss' : 'ws'}://${rest}` };
  } catch {
    return null;
  }
}
