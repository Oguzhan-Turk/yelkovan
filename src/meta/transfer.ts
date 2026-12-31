import { base64UrlToBytes, bytesToBase64Url, checksum, fromBase64Url, toBase64Url } from './challenge';
import { NEW_PROFILE, isFromNewerVersion, parseProfile, serializeProfile, type Profile } from './profile';
import { LAST_NIGHT } from './story';

/**
 * A link that carries a whole profile to another device: `tasi<version>.<payload>.<checksum>`.
 * There are no accounts; whoever has the link has the profile. Version 2 is compressed, for chat
 * programs cut long links; version 1 is not, and still read and made where a browser cannot compress.
 */
export type Transfer =
  | { readonly status: 'ok'; readonly profile: Profile }
  /** The fragment is something else. */
  | { readonly status: 'none' }
  /** Made by a game that knows more than this one. */
  | { readonly status: 'version' }
  | { readonly status: 'broken' };

const PLAIN = 1;
const COMPRESSED = 2;
const MAX_LENGTH = 200_000;

/** Leaves out whatever is as in a new profile: reading fills it in again. But a missing `placesLit` stands for an older game, where they always were. */
function lean(stored: Record<string, unknown>): Record<string, unknown> {
  const fresh = JSON.parse(serializeProfile(NEW_PROFILE)) as Record<string, unknown>;
  return Object.fromEntries(Object.entries(stored).filter(([key, value]) => key === 'version' || key === 'placesLit' || JSON.stringify(value) !== JSON.stringify(fresh[key])));
}

async function readAll(stream: ReadableStream<Uint8Array>, most: number): Promise<Uint8Array> {
  const parts: Uint8Array[] = [];
  let length = 0;
  for (const reader = stream.getReader(); ;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    length += value.length;
    // A few letters can be made to unpack to more than the memory holds
    if (length > most) throw new Error('Too long');
  }
  const all = new Uint8Array(length);
  parts.reduce((at, part) => (all.set(part, at), at + part.length), 0);
  return all;
}

const through = (bytes: Uint8Array<ArrayBuffer>, transform: CompressionStream | DecompressionStream, most = Infinity): Promise<Uint8Array> =>
  readAll(new Blob([bytes]).stream().pipeThrough(transform), most);

/** Fragment without the leading '#'. */
export async function encodeTransfer(profile: Profile): Promise<string> {
  const text = JSON.stringify(lean(JSON.parse(serializeProfile(profile)) as Record<string, unknown>));
  const link = (version: number, payload: string): string => `tasi${version}.${payload}.${checksum(payload)}`;
  try {
    return link(COMPRESSED, bytesToBase64Url(await through(new TextEncoder().encode(text), new CompressionStream('deflate-raw'))));
  } catch {
    // An older browser: longer, but whole
    return link(PLAIN, toBase64Url(text));
  }
}

/** Whether a fragment is one of these links at all, in whatever state. */
export const isTransfer = (fragment: string): boolean => /^#?tasi/.test(fragment);

/** Reads the fragment of an address, with or without '#'. Never throws, whatever is in there. */
export async function decodeTransfer(fragment: string): Promise<Transfer> {
  const text = fragment.replace(/^#/, '');
  if (!isTransfer(text)) return { status: 'none' };
  const [, version] = /^tasi(\d{1,4})\./.exec(text) ?? [];
  if (version === undefined) return { status: 'broken' };
  if (Number(version) !== PLAIN && Number(version) !== COMPRESSED) return { status: 'version' };
  // Whatever a chat app glued to the end of the link is ignored.
  const [, payload, sum] = (text.length <= MAX_LENGTH && /^tasi\d+\.([\w-]+)\.([0-9a-z]{7})(?![0-9a-z])/.exec(text)) || [];
  if (!payload || checksum(payload) !== sum) return { status: 'broken' };
  try {
    const raw = Number(version) === PLAIN
      ? fromBase64Url(payload)
      : new TextDecoder('utf-8', { fatal: true }).decode(await through(base64UrlToBytes(payload), new DecompressionStream('deflate-raw'), MAX_LENGTH));
    const data: unknown = JSON.parse(raw);
    if (typeof data !== 'object' || data === null || Array.isArray(data)) return { status: 'broken' };
    return isFromNewerVersion(raw) ? { status: 'version' } : { status: 'ok', profile: parseProfile(raw, true) };
  } catch {
    return { status: 'broken' };
  }
}

/** What a profile holds, in a few words. */
export function summaryOf({ badges, places, story }: Profile): string {
  const { bestNights } = places.office;
  const tale = story.ended ? 'fener hikâyesi bitti' : story.opened ? `fener ${Math.min(LAST_NIGHT, story.night)}. gece` : null;
  return [`${badges.length} rozet`, ...(bestNights > 0 ? [`Uzun Nöbet rekoru ${bestNights} gece`] : []), ...(tale ? [tale] : [])].join(', ');
}
