import { beforeEach, afterEach, expect, it, describe, vi } from 'vitest';
import { OFFICE } from '../../settings/office';
import { bubbleAt } from '../scene/art';
import { OFFICE_ELEVATOR } from '../../team/building';
import { choiceBoxes } from '../team-art';
import { RoomScene, SMALLER } from './room-scene';

beforeEach(() => {
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => null }) });
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  vi.stubGlobal('window', { devicePixelRatio: 1 });
});
afterEach(() => vi.unstubAllGlobals());

const { stations } = OFFICE.room;

/** A floor on which these stations ring, in a window where the picture is `side` pixels wide. */
function floorWith(ringing: readonly string[], { isCat = false, at = { x: 50, y: 60 }, side = 100, say = 'Battık!' as string | null } = {}) {
  const alarms = new Map(ringing.map((station, i) => [i + 1, { id: i + 1, station, say }]));
  const model = {
    here: { at: 0, rules: { reach: 12 } }, stage: { t: 'night' }, isCat, isHolding: false, home: 0, brief: [{ alive: true, guests: 0, meter: 100_000 }], blackout: null, floors: 1,
    people: new Map(), players: [], figures: new Map(), alarms, needOf: () => null, hands: null, alarmAt: (id: string) => [...alarms.values()].find((a) => a.station === id) ?? null,
  };
  const canvas = { getContext: () => null, getBoundingClientRect: () => ({ left: 7, top: 3, width: side, height: side }) };
  const scene = new RoomScene(canvas as never, model as never, { position: at, moving: false } as never, { calm: true, postcard: false });
  return (x: number, y: number) => scene.hit(7 + (x / 100) * side, 3 + (y / 100) * side);
}
/** Points all over the clock and the badge of a station, as they are drawn. */
function drawnOf(id: string): readonly (readonly [x: number, y: number])[] {
  const at = bubbleAt(stations.find((s) => s.id === id)!);
  const inwards = at.x < 50 ? 1 : -1;
  /** Everything is drawn smaller towards the tip of the clock. */
  const drawn = (dx: number, dy: number) => [at.x + dx * SMALLER, at.y + 5 + (dy - 5) * SMALLER] as const;
  const clock = Array.from({ length: 60 }, (_, i) => drawn(Math.cos(i * 2.4) * 6 * Math.sqrt(i / 60), Math.sin(i * 2.4) * 6 * Math.sqrt(i / 60)));
  const badge = Array.from({ length: 81 }, (_, i) => drawn(inwards * 9.6 + ((i % 9) / 4 - 1) * 4.7, -2 + (Math.floor(i / 9) / 4 - 1) * 4));
  return [...clock, ...badge];
}

describe('a press on what hangs over a ringing station', () => {
  for (const side of [355, 700, 1210]) for (const isCat of [false, true]) {
    it(`means that station, on every spot of its clock and its badge (${side} pixels, ${isCat ? 'watching' : 'playing'})`, () => {
      for (const { id } of stations) {
        const hit = floorWith([id], { side, isCat });
        for (const [x, y] of drawnOf(id)) expect(hit(x, y), `${id} at ${x.toFixed(1)}, ${y.toFixed(1)}`).toEqual({ type: 'station', id });
      }
    });
  }

  it('means one of the two at the back wall, never the lift between them', () => {
    const hit = floorWith(stations.map((s) => s.id));
    for (const id of ['odeme', 'giris']) for (const [x, y] of drawnOf(id)) {
      const what = hit(x, y);
      expect(what.type).toBe('station');
      if (Math.abs(x - 50) > 2) expect(what).toEqual({ type: 'station', id });
    }
  });

  it('is larger with the alarm in front of us, and the press is as well', () => {
    const { front } = stations.find((s) => s.id === 'odeme')!;
    const spot = [34.5 + (9.6 + 5) * 1.14 * SMALLER, 7.4 + 5 + (-2 * 1.14 - 5) * SMALLER] as const;
    expect(floorWith(['odeme'], { at: front })(...spot)).toEqual({ type: 'station', id: 'odeme' });
  });

  it('leaves the lift alone when nothing rings next to it, or nothing is said', () => {
    expect(floorWith([])(45, 7).type).toBe('elevator');
    expect(floorWith(['arama'])(45, 7).type).toBe('elevator');
    expect(floorWith(['odeme'], { say: null })(45, 9).type).toBe('elevator');
    expect(floorWith(['odeme', 'giris'])(50, 20).type).toBe('elevator');
  });
});

describe('what is said over the picture', () => {
  const banner = { heading: 'X', line: 'y', tone: 'info', seconds: 3 } as const;
  const sceneOf = () => {
    const scene = new RoomScene({ getContext: () => null } as never, {} as never, {} as never, { calm: true, postcard: false });
    const { banners } = scene as unknown as { banners: { waiting: readonly { heading: string }[] } };
    return { scene, up: () => banners.waiting.map((b) => b.heading) };
  };

  it('is there for its time by the clock, however few frames there are', () => {
    const { scene, up } = sceneOf();
    scene.announce(banner, 1_000);
    for (const at of [1_300, 1_700, 2_300, 3_900]) {
      scene.draw(at);
      expect(up()).toEqual(['X']);
    }
    scene.draw(4_050);
    expect(up()).toEqual([]);
  });

  it('is gone when the page was looked at again too late, and so is what waited behind it', () => {
    const { scene, up } = sceneOf();
    scene.announce(banner, 0);
    scene.follow({ ...banner, heading: 'Kedi' }, 0);
    scene.draw(2_900);
    expect(up()).toEqual(['X', 'Kedi']);
    scene.draw(3_100);
    expect(up()).toEqual(['Kedi']);
    scene.draw(12_000);
    expect(up()).toEqual([]);
    // Said while nobody was looking: it is as old as it is
    scene.announce(banner, 20_000);
    scene.draw(32_000);
    expect(up()).toEqual([]);
  });
});

describe('a press on ourselves', () => {
  const scene = (hands: string | null, riding = false) => {
    const model = {
      here: { at: 0, rules: { reach: 12 } }, stage: { t: 'night' }, id: 1, isCat: false, isGuest: false, isHolding: false, home: 0, brief: [{ alive: true, guests: 0, meter: 100_000 }], blackout: null, floors: 1,
      people: new Map([[1, { id: 1, home: 0 }]]), players: [], figures: new Map(), figure: { is: (f: string) => riding && f === 'riding' }, alarms: new Map(), needOf: () => null, hands, alarmAt: () => null, goods: null,
    };
    const canvas = { getContext: () => null, getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100 }) };
    const made = new RoomScene(canvas as never, model as never, { position: { x: 50, y: 60 }, moving: false } as never, { calm: true, postcard: false });
    return (x: number, y: number, at = { x: 50, y: 60 }) => {
      Object.assign(made, { seen: [[1, at]] });
      return made.hit(x, y).type;
    };
  };
  it('puts down what we hold, and is the floor when we hold nothing or something stolen', () => {
    for (const hands of ['coffee', 'spare', 'thermos']) expect(scene(hands)(50, 56)).toBe('self');
    expect(scene(null, true)(50, 56)).toBe('self');
    for (const hands of [null, 'flower']) expect(scene(hands)(50, 56)).toBe('floor');
  });
  it('means the station when we stand in front of one', () => {
    const { box, front, id } = stations.find((s) => s.id === 'arama')!;
    expect(scene('toner')(box.x + box.w / 2, box.y + box.h / 2, { x: box.x + box.w / 2, y: box.y + box.h + 2 }), id).toBe('station');
    expect(front).toBeDefined();
  });
});

describe('a press on the buttons of the lift', () => {
  it('never means the floor behind them, also where a button leads nowhere', () => {
    const { x, y } = OFFICE_ELEVATOR;
    const model = {
      here: { at: 0, rules: { reach: 12 } }, stage: { t: 'night' }, isCat: false, isHolding: false, home: 0, brief: [0, 1].map(() => ({ alive: true, guests: 0, meter: 100_000 })), blackout: null, floors: 2,
      people: new Map(), players: [], figures: new Map(), alarms: new Map(), needOf: () => null, hands: null, alarmAt: () => null,
    };
    const canvas = { getContext: () => null, getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100 }) };
    const scene = new RoomScene(canvas as never, model as never, { position: { x, y }, moving: false } as never, { calm: true, postcard: false });
    scene.openChooser();
    const hits = choiceBoxes(2).map((b) => scene.hit(b.x + b.w / 2, b.y + b.h / 2));
    expect(hits).toEqual([{ type: 'shut', to: 0 }, { type: 'choice', to: 1 }]);
  });
});

describe('a press while it is asked who it was', () => {
  const people = new Map([1, 2, 3].map((id) => [id, { id, name: `Oyuncu ${id}`, home: 0, watch: false }]));
  const model = {
    here: { at: 0, rules: { reach: 12 } }, stage: { t: 'morning', trial: { ends: 9_000, shows: 12_000 }, tools: [] }, home: 0, id: 1, isCat: false, isHolding: false, brief: [], blackout: null, floors: 1,
    people, players: [], figures: new Map(), alarms: new Map(), alarmAt: () => null, hands: null, verdict: null, ballot: { suspects: [1, 2, 3], mine: null, stands: [] },
  };
  const canvas = { getContext: () => null, getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100 }) };
  const hitAt = (x: number, y: number) => {
    const s = new RoomScene(canvas as never, model as never, { position: { x: 50, y: 90 }, moving: false } as never, { calm: true, postcard: false });
    Object.assign(s, { seen: [[1, { x: 50, y: 90 }], [2, { x: 40, y: 60 }], [3, { x: 60, y: 60 }]] });
    return s.hit(x, y);
  };

  it('means whoever has just walked on from there, and nobody further away', () => {
    expect(hitAt(40, 55)).toEqual({ type: 'mate', id: 2 });
    expect(hitAt(45, 57)).toEqual({ type: 'mate', id: 2 });
    expect(hitAt(55.5, 62)).toEqual({ type: 'mate', id: 3 });
    expect(hitAt(50, 72).type).toBe('floor');
  });
});

describe('a press on somebody in the waiting room', () => {
  const lobbyWith = (by: number | null, seen: readonly (readonly [number, { x: number; y: number }])[] = [[2, { x: 40, y: 60 }], [3, { x: 60, y: 60 }]], y = 54) => {
    const model = {
      id: 1, here: { at: -1 }, stage: { t: 'lobby' }, isCat: false, doors: 1, lift: { game: 'night' }, people: new Map(), players: [], figures: new Map(), house: null, building: 'Sis Han',
      fun: { pager: by === null ? null : { by, since: 0, from: null }, slices: 8, eating: [], bell: 0 },
    };
    const canvas = { getContext: () => null, getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100 }) };
    const scene = new RoomScene(canvas as never, model as never, { position: { x: 50, y: 60 }, moving: false } as never, { calm: true, postcard: false });
    Object.assign(scene, { seen });
    // Over the second hangs their name
    (scene as unknown as { tagMemory: { boxes: Map<string, unknown> } }).tagMemory.boxes = new Map([['2', { x: 36, y: 44, w: 8, h: 2 }]]);
    return (x: number) => scene.hit(x, y).type;
  };
  it('opens their card, though the phone goes round among others', () => {
    for (const by of [null, 2]) expect(lobbyWith(by)(60)).toBe('person');
  });
  it('is meant for a face, and never for a name or anything under the chin, whoever stands near', () => {
    const alone = (y: number) => lobbyWith(null, undefined, y)(40);
    expect([45, 49, 53, 56, 58.5].map(alone)).toEqual(['floor', 'person', 'person', 'floor', 'floor']);
    const crowd = [[2, { x: 40, y: 60 }], [3, { x: 45, y: 62 }]] as const;
    expect([51, 56].map((y) => lobbyWith(null, crowd, y)(40))).toEqual(['person', 'floor']);
    // Nor do we mean ourselves, or whoever is behind us
    expect(lobbyWith(null, [[1, { x: 40, y: 61 }], [2, { x: 40, y: 60 }]], 52)(40)).toBe('floor');
  });
  it('means to run there for whoever has the phone, and at whoever has it', () => {
    expect(lobbyWith(2)(40)).toBe('floor');
    expect([40, 60].map(lobbyWith(1))).toEqual(['floor', 'floor']);
  });
});
