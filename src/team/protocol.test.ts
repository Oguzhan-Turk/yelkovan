import { describe, expect, it } from 'vitest';
import { MAX_NAME_LENGTH } from '../meta/challenge';
import { TEAM } from './config';
import { cleanBuilding, decodeClient, decodeServer, encodeClient, MAX_BUILDING_LENGTH, PROTOCOL, type ClientMessage } from './protocol';
import { BUILDING_NAMES } from './words';

const hello = { t: 'hello', v: PROTOCOL, name: 'Ada', look: 'blue', watch: false, key: null } as const;
const HONEST: readonly ClientMessage[] = [
  hello,
  { ...hello, key: 'abcdefgh-1234' },
  { t: 'move', x: 50.1, y: 40, w: true },
  { t: 'act', id: 12, a: 'rollback' },
  { t: 'act', id: 12, a: 'rollback', early: true },
  { t: 'ride', to: 2 },
  { t: 'ride', to: -2 },
  { t: 'emote', k: 'help' },
  { t: 'hide', thing: 'cup' },
  { t: 'loot', on: false },
  { t: 'finish' },
  { t: 'prank', k: 'cup', station: null },
  { t: 'prank', k: 'fur', station: 'ana-sayfa' },
  { t: 'shy', on: true },
  { t: 'cats', on: false },
  { ...hello, shy: true },
  { t: 'seat', to: 3 },
  { t: 'mix' },
  { t: 'look', look: 'violet' },
  { t: 'look', look: 'pink', wear: '84555', card: { games: 12, full: 3, badges: 40 } },
  { ...hello, look: 'sand', wear: '00020', card: { games: 0, full: 0, badges: 0 } },
  // With hair the code is two digits longer
  { ...hello, look: 'sand', wear: '8455588', card: { games: 0, full: 0, badges: 0 } },
  { t: 'role', watch: true },
  { t: 'dial', game: 'night', nights: 3 },
  { t: 'call', on: true },
  { t: 'up' },
  { t: 'again' },
  { t: 'building', name: 'Kısmet İş Hanı 3. Blok' },
  { t: 'kick', id: 4 },
  { ...hello, who: '0123456789abcdef'.repeat(2) },
  { ...hello, who: '0123456789abcdef'.repeat(2), former: ['a'.repeat(32), 'b'.repeat(32)] },
  { t: 'season' },
  { t: 'book' },
  { t: 'close', n: 3 },
  { t: 'pass', id: 4 },
  { t: 'merge', a: 3, b: 12 },
  { t: 'raze' },
];

describe('what clients send', () => {
  it('survives the wire', () => {
    for (const message of HONEST) expect(decodeClient(encodeClient(message))).toEqual({ ok: true, message });
  });

  it('fits well within the size limit', () => {
    const longest = encodeClient({ ...hello, name: '👩‍🚀'.repeat(MAX_NAME_LENGTH), look: 'turquoise', wear: '8455588', card: { games: 9999, full: 9999, badges: 9999 }, key: 'k'.repeat(64), who: 'f'.repeat(32), former: Array.from({ length: 8 }, (_, i) => String(i).repeat(32)), shy: true });
    expect(longest.length).toBeLessThan(TEAM.limits.messageLength);
  });

  it('knows only ids by which somebody was known before, and not more than a profile keeps', () => {
    const who = 'f'.repeat(32);
    const ids = Array.from({ length: 9 }, (_, i) => String(i).repeat(32));
    const read = (former: unknown, own: unknown = who) => decodeClient(JSON.stringify({ ...hello, who: own, former }));
    for (const strange of [undefined, null, 'x', {}, [], [5, null, 'abc', 'G'.repeat(32)], [who]]) expect(read(strange)).toEqual({ ok: true, message: { ...hello, who } });
    expect(read([ids[0], 7, ids[1]])).toEqual({ ok: true, message: { ...hello, who, former: [ids[0], ids[1]] } });
    expect(read(ids)).toEqual({ ok: true, message: { ...hello, who, former: ids.slice(1) } });
    // Nobody in particular was nobody before, either
    expect(read([ids[0]], 'nope')).toEqual({ ok: true, message: hello });
  });

  it('gets in with a strange wardrobe or card, but without it', () => {
    const read = (more: object) => decodeClient(JSON.stringify({ ...hello, ...more }));
    for (const wear of ['', '1', '99999', '123456', '1111199', '12345678', 'abcde', 5, null, ['1'], { a: 1 }]) expect(read({ wear }), String(wear)).toEqual({ ok: true, message: hello });
    for (const card of [null, 5, 'x', [], {}, { games: 1 }, { games: 1, full: 2, badges: 3 }, { games: 1e9, full: 0, badges: 0 }, { games: 1.5, full: 0, badges: 0 }, { games: '1', full: 0, badges: 0 }]) {
      expect(read({ card }), JSON.stringify(card)).toEqual({ ok: true, message: hello });
    }
    expect(read({ card: { games: 1, full: 1, badges: 3, more: 'x' } })).toEqual({ ok: true, message: { ...hello, card: { games: 1, full: 1, badges: 3 } } });
  });

  it('gets in without an id that is none, and is nobody in particular then', () => {
    for (const who of ['', 'x', 'F'.repeat(32), 'f'.repeat(33), 5, null, ['f'.repeat(32)]]) expect(decodeClient(JSON.stringify({ ...hello, who })), String(who)).toEqual({ ok: true, message: hello });
  });

  it('is refused, never thrown at, when it is not what it should be', () => {
    const hostile: unknown[] = [
      undefined, null, 0, {}, [], new ArrayBuffer(8), '', ' ', '{', 'null', '[]', '1', '"hello"', '[["t","move"]]', '{}',
      '{"t":null}', '{"t":["move"]}', '{"t":"nope"}', '{"t":"__proto__"}', '{"t":"constructor"}', '{"t":"toString"}',
      '{"t":"move"}', '{"t":"move","x":"1","y":2,"w":true}', '{"t":"move","x":1e999,"y":2,"w":true}', '{"t":"move","x":1e9,"y":2,"w":true}',
      '{"t":"move","x":null,"y":2,"w":true}', '{"t":"move","x":1,"y":2,"w":1}',
      '{"t":"act","id":0,"a":"scale"}', '{"t":"act","id":1.5,"a":"scale"}', '{"t":"act","id":1,"a":"win"}', '{"t":"act","id":1,"a":{"length":1}}',
      '{"t":"ride","to":-1}', '{"t":"ride","to":-3}', '{"t":"ride","to":4}', '{"t":"ride","to":"0"}',
      '{"t":"prank","k":"bite","station":null}', '{"t":"prank","k":"cup"}', '{"t":"prank","k":"cup","station":"odeme"}', '{"t":"prank","k":"fur","station":null}', '{"t":"prank","k":"fur","station":"<b>"}',
      '{"t":"shy","on":1}', '{"t":"cats"}',
      '{"t":"emote","k":"<img src=x>"}', '{"t":"start","nights":99,"choose":false}', '{"t":"start","nights":3}', '{"t":"look","look":"red"}', '{"t":"kick","id":"1"}', '{"t":"kick"}', '{"t":"building","name":["x"]}',
      '{"t":"close"}', '{"t":"close","n":0}', '{"t":"pass","id":"2"}', '{"t":"merge","a":1}', '{"t":"merge","a":1,"b":1}', '{"t":"merge","a":-1,"b":2}',
      JSON.stringify({ ...hello, name: 5 }), JSON.stringify({ ...hello, key: '../../etc' }), JSON.stringify({ ...hello, key: 'x'.repeat(65) }),
      JSON.stringify({ ...hello, look: 'constructor' }),
      `${'['.repeat(400)}`, `{"t":"again","pad":"${'x'.repeat(TEAM.limits.messageLength)}"}`,
    ];
    for (const data of hostile) expect(decodeClient(data), String(data).slice(0, 60)).toEqual({ ok: false, why: 'broken' });
  });

  it('never throws on random damage', () => {
    let seed = 7;
    const next = (n: number): number => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
    for (let i = 0; i < 5000; i++) {
      const chars = [...encodeClient(HONEST[next(HONEST.length)]!)];
      for (let k = 0; k <= next(4); k++) chars[next(chars.length)] = String.fromCharCode(next(300));
      expect(() => decodeClient(chars.join(''))).not.toThrow();
    }
  });

  it('keeps nothing it did not ask for', () => {
    const decoded = decodeClient('{"t":"move","x":1,"y":2,"w":true,"admin":true,"__proto__":{"x":9}}');
    expect(decoded).toEqual({ ok: true, message: { t: 'move', x: 1, y: 2, w: true } });
  });

  it('takes only a plain yes for an early answer', () => {
    for (const early of [false, 1, 'true', 99, null, { points: 1e6 }]) expect(decodeClient(JSON.stringify({ t: 'act', id: 1, a: 'scale', early }))).toEqual({ ok: true, message: { t: 'act', id: 1, a: 'scale' } });
  });

  it('cleans nicknames like the rest of the game', () => {
    const decoded = decodeClient(JSON.stringify({ ...hello, name: '  A\u202Eda\u200B \n Lovelace the First ' }));
    expect(decoded.ok && decoded.message.t === 'hello' && decoded.message.name).toBe('Ada Lovelace');
  });

  it('cleans the name of a building by the same rules, at twice the length', () => {
    expect(cleanBuilding('  Kıs\u202Emet\u200B \n İş   Hanı ')).toBe('Kısmet İş Hanı');
    expect(cleanBuilding('Çokuzunbirkelimeyleyazılmışbina')).toBe('Çokuzunbirkelimeyleyazıl');
    expect(cleanBuilding('👩‍🚀'.repeat(40)).length).toBeLessThanOrEqual(2 * MAX_BUILDING_LENGTH);
    expect(cleanBuilding('\u2800 \u200B')).toBe('');
    for (const name of BUILDING_NAMES) expect(cleanBuilding(name)).toBe(name);
  });

  it('recognises another version, whatever else is in the message', () => {
    for (const v of [PROTOCOL + 1, 0, 'next', undefined]) {
      expect(decodeClient(JSON.stringify({ t: 'hello', v, someday: [1] }))).toEqual({ ok: false, why: 'version' });
    }
  });
});

describe('what servers send', () => {
  it('is null when it is something else', () => {
    for (const data of [undefined, 5, '', '{', 'null', '[]', '{"t":"nope"}', '{"t":"toString"}', new ArrayBuffer(3)]) expect(decodeServer(data)).toBeNull();
    expect(decodeServer('{"t":"bye","why":"version"}')).toEqual({ t: 'bye', why: 'version' });
  });
});
