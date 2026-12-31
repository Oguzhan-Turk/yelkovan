import { afterEach, describe, expect, it, vi } from 'vitest';
import { summarizeNight } from '../engine';
import { REFERENCE_BOT, playNight } from '../engine/bot';
import { LIGHTHOUSE } from '../settings/lighthouse';
import { BADGES } from './badges';
import { checksum, encodeChallenge, toBase64Url } from './challenge';
import { NEW_PROFILE, endStory, finishStoryNight, openSeries, parseProfile, writeLastLine, type Profile } from './profile';
import { LAST_NIGHT, planStoryNight } from './story';
import { NEW_STORY } from './story-state';
import { decodeTransfer, encodeTransfer, isTransfer, summaryOf } from './transfer';
import { NOTHING_CHOSEN } from './wardrobe';

const VETERAN: Profile = {
  ...openSeries(NEW_PROFILE, 'office', 7), look: 'pink', wear: { ...NOTHING_CHOSEN, head: 'crown', pal: 'gull' }, nickname: 'Ayşe', sound: { home: 'off', team: 'off' }, partsSeen: 25,
  badges: BADGES.map((b) => b.id), sentLinks: Array.from({ length: 30 }, (_, i) => String(1_000_000 + i)), sentAt: Array.from({ length: 30 }, (_, i) => i + 9),
  story: { ...NEW_STORY, opened: true, night: 9, logs: Array<string>(8).fill('Sakin bir geceydi.') },
  unknown: { ...NEW_PROFILE.unknown, fields: { later: { a: 1 } }, badges: ['sonraki'] },
};
const forge = (data: unknown, version = 1): string => {
  const payload = toBase64Url(typeof data === 'string' ? data : JSON.stringify(data));
  return `#tasi${version}.${payload}.${checksum(payload)}`;
};

afterEach(() => vi.unstubAllGlobals());

describe('a link that carries a profile', () => {
  it('brings all of it, also what this version has no name for', async () => {
    for (const profile of [VETERAN, NEW_PROFILE]) {
      const link = await encodeTransfer(profile);
      expect(link).toMatch(/^tasi2\.[\w-]+\.[0-9a-z]{7}$/);
      expect(await decodeTransfer(`#${link}`)).toEqual({ status: 'ok', profile });
      expect(await decodeTransfer(`${link}.`)).toEqual({ status: 'ok', profile });
    }
  });

  it('is short enough for chat programs, which cut long ones, even after the whole story', async () => {
    let told = VETERAN;
    for (let n = VETERAN.story.night; n <= LAST_NIGHT; n++) {
      const run = summarizeNight(playNight(LIGHTHOUSE, planStoryNight(n), REFERENCE_BOT));
      told = finishStoryNight(told, n, { ...run, won: true })!.profile;
    }
    told = endStory(writeLastLine(told, 'Çay demliğin altında.')).profile;
    expect(told.story.ended).toBe(true);
    const { length } = await encodeTransfer(told);
    expect(length).toBeLessThan(2600);
    vi.stubGlobal('CompressionStream', undefined);
    expect((await encodeTransfer(told)).length).toBeGreaterThan(length * 1.5);
  });

  it('is plain where the browser cannot compress, and plain ones are read everywhere', async () => {
    vi.stubGlobal('CompressionStream', undefined);
    const link = await encodeTransfer(VETERAN);
    vi.unstubAllGlobals();
    expect(link).toMatch(/^tasi1\./);
    expect(await decodeTransfer(link)).toEqual({ status: 'ok', profile: VETERAN });
  });

  it('is refused when it comes from a later version, of the link or of the profile', async () => {
    expect(await decodeTransfer(forge({ version: 4 }, 3))).toEqual({ status: 'version' });
    expect(await decodeTransfer(forge({ version: 5, badges: [] }))).toEqual({ status: 'version' });
    expect(await decodeTransfer(forge({ version: 4 }))).toEqual({ status: 'ok', profile: NEW_PROFILE });
  });

  it('leaves every other link alone, and notices damage', async () => {
    const duel = encodeChallenge({ kind: 'handover', line: 'x', name: '', n: 1 });
    for (const other of ['', '#', '#hakkinda', `#${duel}`, `#oda.${'a'.repeat(64)}`]) {
      expect(isTransfer(other)).toBe(false);
      expect(await decodeTransfer(other)).toEqual({ status: 'none' });
    }
    const link = await encodeTransfer(VETERAN);
    for (const cut of [5, 6, 7, 40, link.length - 9, link.length - 1]) {
      expect(isTransfer(link.slice(0, cut))).toBe(true);
      expect((await decodeTransfer(link.slice(0, cut))).status, String(cut)).toBe('broken');
    }
    expect((await decodeTransfer(link.replace(/.{20}$/, 'A'.repeat(20)))).status).toBe('broken');
    for (const odd of ['{', '[]', 'null', '5', '"x"']) expect(await decodeTransfer(forge(odd))).toEqual({ status: 'broken' });
    expect((await decodeTransfer('#tasi1.%F0%9F.0000000')).status).toBe('broken');
    // The right sum over something that was never compressed
    expect(await decodeTransfer(forge({ version: 4 }, 2))).toEqual({ status: 'broken' });
  });

  it('does not unpack without end', async () => {
    const huge = await encodeTransfer({ ...VETERAN, unknown: { ...VETERAN.unknown, fields: { later: 'a'.repeat(5_000_000) } } });
    expect(huge.length).toBeLessThan(20_000);
    expect(await decodeTransfer(huge)).toEqual({ status: 'broken' });
  });

  it('reads crafted ones like any stored profile: locked parts stay off', async () => {
    const read = await decodeTransfer(forge({ version: 4, look: 'pink', wear: { head: 'crown', face: 'none' }, badges: 'all' }));
    expect(read).toEqual({ status: 'ok', profile: { ...NEW_PROFILE, wear: { ...NOTHING_CHOSEN, face: 'none' } } });
  });
});

it('says what it brings in one sentence', () => {
  const at = (bestNights: number, story = {}, badges = 12): string => summaryOf(parseProfile(JSON.stringify({
    version: 4, badges: BADGES.slice(0, badges).map((b) => b.id), places: { office: { bestNights }, lighthouse: { story } },
  })));
  expect(at(7, { ...NEW_STORY, opened: true, night: 9, logs: Array<string>(8).fill('x') })).toBe('12 rozet, Uzun Nöbet rekoru 7 gece, fener 9. gece');
  expect(at(0, {}, 0)).toBe('0 rozet');
  expect(summaryOf({ ...VETERAN, story: { ...VETERAN.story, night: 16, ended: true } })).toBe(`${BADGES.length} rozet, fener hikâyesi bitti`);
});
