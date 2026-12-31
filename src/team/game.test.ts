import { describe, expect, it } from 'vitest';
import type { MemoryTransport } from './transport';
import { TEAM_TITLES } from './words';
import type { RoomEvent, ServerMessage } from './protocol';
import { Party } from './testing';

interface Story {
  readonly party: Party;
  /** Everything the first cat was told, word for word. */
  readonly log: readonly ServerMessage[];
  readonly events: readonly RoomEvent[];
  readonly rovers: number;
  readonly returned: boolean;
}

/**
 * One evening: fifteen players on three floors and two cats, three nights. One player loses
 * the connection for a while; one floor stops playing in the second night and falls.
 */
function evening(seed: number): Story {
  const party = new Party(seed, 15, 2);
  const { bots } = party;
  const log: ServerMessage[] = [];
  const events: RoomEvent[] = [];
  const hear = (transport: MemoryTransport, heard: (m: ServerMessage) => void): void => {
    const listen = transport.onMessage;
    transport.onMessage = (m) => {
      listen(m);
      heard(m);
    };
  };
  hear(party.transports[15]!, (m) => log.push(m));
  // One listener on every floor sees all that happens there; what everybody hears comes three times.
  for (const t of party.transports.slice(0, 15)) hear(t, (m) => m.t === 's' && events.push(...(m.ev ?? [])));

  bots[0]!.start(3);
  party.until(() => bots[0]!.phase === 'night');
  const start = party.network.now;
  const dropped = bots[4]!;
  const fallen = bots.find((b) => b.me!.home === (dropped.me!.home! + 1) % 3)!.me!.home!;
  let away = false;
  let returned = false;
  let night = 0;
  let last = '';
  let rovers = 0;
  party.until(
    () => party.host.phase === 'end',
    () => {
      const { phase } = bots[0]!;
      if (phase === 'night' && last !== 'night') night += 1;
      last = phase;
      const played = party.network.now - start;
      if (!away && played > 30_000) {
        dropped.disconnect();
        away = true;
      }
      if (away && !returned && played > 50_000) {
        const id = dropped.id;
        const transport = party.network.connect();
        party.transports[4] = transport;
        dropped.connect(transport);
        returned = dropped.id === id && dropped.me!.here;
      }
      // The crew goes for a very long coffee, until their floor is dark.
      const alive = bots[0]!.brief[fallen]?.alive ?? true;
      for (const b of bots.slice(0, 15)) if (b.me!.home === fallen) b.idle = night === 2 && alive;
      if (!alive) rovers = Math.max(rovers, bots.filter((b) => b.me!.home === fallen && b.at >= 0 && b.at !== fallen).length);
    },
  );
  return { party, log, events, rovers, returned };
}

describe('a whole evening with fifteen players and two cats', () => {
  const story = evening(16);
  const { party, log, events } = story;
  const end = party.bots[0]!.end!;

  it('goes from the lobby over three nights and as many mornings to the roof', () => {
    expect(log.filter((m) => m.t === 'night').map((m) => m.t === 'night' && m.night)).toEqual([1, 2, 3]);
    // The last one only asks who the cat was
    expect(log.flatMap((m) => (m.t === 'morning' ? [m.last === true] : []))).toEqual([false, false, true]);
    expect(party.bots.every((b) => b.end !== null)).toBe(true);
    expect(party.bots[1]!.heard.get('votes')).toBeGreaterThan(4);
  });

  it('has a chain that three people solved, and a blackout', () => {
    expect(events.some((e) => e.e === 'chain' && e.is === 'solved')).toBe(true);
    expect(party.bots.reduce((sum, b) => sum + (b.own?.chains ?? 0), 0)).toBeGreaterThanOrEqual(3);
    expect(events.some((e) => e.e === 'blackout' && e.is === 'on')).toBe(true);
    expect(events.some((e) => e.e === 'blackout' && e.is !== 'on')).toBe(true);
  });

  it('takes the player who was gone back in', () => {
    expect(story.returned).toBe(true);
    expect(party.bots[4]!.own).not.toBeNull();
  });

  it('lets a floor fall and its people help elsewhere', () => {
    expect(end.floors.filter((f) => !f.alive)).toHaveLength(1);
    expect(end.full).toBe(false);
    expect(end.floors.filter((f) => f.alive).every((f) => f.nights === 3)).toBe(true);
    expect(end.floors.find((f) => !f.alive)!.rank).toBe(3);
    expect(story.rovers).toBeGreaterThan(2);
    expect(party.bots.some((b) => (b.own?.asGuest ?? 0) > 0)).toBe(true);
  });

  it('gives everybody exactly one title', () => {
    expect(end.people).toHaveLength(17);
    for (const p of end.people) expect(TEAM_TITLES[p.title], p.title).toBeDefined();
    expect(end.people.filter((p) => p.title === 'owl').map((p) => p.id)).toEqual([16, 17]);
    expect(end.people.filter((p) => p.title === 'hero').length).toBeGreaterThanOrEqual(2);
  });

  it('is the same again with the same seed and the same players, and another with another seed', () => {
    expect(JSON.stringify(evening(16).log)).toBe(JSON.stringify(log));
    expect(JSON.stringify(evening(12).log)).not.toBe(JSON.stringify(log));
  });

  it('can be played once more', () => {
    party.bots[0]!.again();
    expect(party.host.phase).toBe('lobby');
    const before = party.bots.slice(0, 15).map((b) => b.me!.home);
    expect(before.every((home) => home === null)).toBe(true);
    party.play(2);
    expect(party.host.phase).toBe('end');
  });
});
