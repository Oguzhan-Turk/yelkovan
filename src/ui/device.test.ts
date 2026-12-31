import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OFFICE } from '../settings/office';
import { LIGHTHOUSE } from '../settings/lighthouse';
import { ACTIONS } from '../engine';
import { createDevice, type AlarmView, type Device } from './device';
import { Learned } from './team/learned';
import { createTeamPanel } from './team/panel';
import css from './device.css?raw';
import { fakePage, type FakeElement, type FakePage } from './testing-dom';

const VIEW: AlarmView = { id: 7, station: 'odeme', source: 'Ödeme', say: 'Battık!', text: 'Ekran dondu.', clue: [6, 11], chain: false };
let device: Device;
let page: FakePage;
let picked: string[];
let el: FakeElement;
const one = (name: string): FakeElement => el.byClass(name)[0]!;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  page = fakePage();
  picked = [];
  device = createDevice(OFFICE, { onStation: (id) => void picked.push(id), onAction: (a) => void picked.push(a) });
  el = device.el as unknown as FakeElement;
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('has a lamp per station, named for whoever cannot see it, that leads there', () => {
  const lamps = one('queue').byClass('chip');
  expect(lamps.map((l) => l.getAttribute('aria-label'))).toEqual(OFFICE.room.stations.map((s) => s.name));
  lamps[2]!.click();
  expect(picked).toEqual([OFFICE.room.stations[2]!.id]);
  device.light((id) => (id === 'giris' ? { left: 3.2, lasts: 16 } : null));
  expect(lamps[1]!.classes).toEqual(expect.arrayContaining(['is-active', 'is-urgent']));
  expect(lamps[1]!.getAttribute('aria-label')).toBe('Giriş, 4 sn');
  expect(el.dataset.light).toBe('urgent');
  device.light(() => null);
  expect(lamps[1]!.classes).toEqual(['chip']);
  expect(el.dataset.light).toBe('calm');
});

it('gives nothing away by its light once the stations are out of sight', () => {
  device.light(() => ({ left: 1, lasts: 16 }));
  device.cover({ heading: 'Karanlık.', line: 'Yürü.' });
  expect(el.dataset.light).toBe('calm');
  expect(one('chip').isHidden).toBe(true);
  expect(one('queue--dark').isHidden).toBe(false);
});

it('keeps an answered alarm under its stamp for a moment, and then no trace of it', () => {
  device.show(VIEW);
  expect(one('alarm__text').textContent).toBe('Ekran dondu.');
  expect(el.byTag('mark')[0]!.textContent).toBe('dondu');
  expect(device.stamp(8, 'TUTTU +1', true)).toBe(false);
  expect(device.stamp(7, 'TUTTU +120', true)).toBe(true);
  device.show(null);
  expect(one('panel').classes).not.toContain('has-alarm');
  expect(one('actions').classes).toContain('is-idle');
  expect(one('alarm__text').textContent).toBe('Ekran dondu.');
  vi.advanceTimersByTime(600);
  expect(one('alarm__say').textContent + one('alarm__text').textContent).toBe('');
  expect(el.classes).not.toContain('is-showing');
});

it('shows what the station says as speech, above what there is to see, and highlights only the latter', () => {
  device.show(VIEW);
  expect(one('alarm__say').textContent).toBe('«Battık!»');
  expect(one('alarm__say').byTag('mark')).toHaveLength(0);
  expect(one('alarm__words').children).toEqual([one('alarm__say'), one('alarm__looking'), one('alarm__text'), one('alarm__detail')]);
  device.show({ ...VIEW, id: 8, say: null, chain: true });
  expect(one('alarm__say').hidden).toBe(true);
  expect(one('alarm__say').textContent).toBe('');
});

describe('while the watchkeeper is still looking', () => {
  const looking = { ...VIEW, looking: true };

  it('has the words of the station alone, and the fact nowhere on the page', () => {
    device.show(looking);
    device.look(0.4);
    expect(one('alarm__say').textContent).toBe('«Battık!»');
    expect(one('alarm__looking').isHidden).toBe(false);
    expect(one('alarm__looking').textContent).toBe('Bakıyorsun…');
    // It has nothing to say to a screen reader, which the fact is about to be read to
    expect(one('alarm__looking').getAttribute('aria-hidden')).toBe('true');
    expect(one('alarm__text').textContent).toBe('');
    for (const e of el.all()) for (const text of [e.textContent, ...e.attrs.values(), e.title, e.innerHTML]) expect(text).not.toMatch(/Ekran/);
    // The keys are ready all the same
    expect(one('actions').classes).not.toContain('is-idle');
  });

  it('writes the fact in when it comes, highlighted as ever, under the same words', () => {
    device.show(looking);
    device.show(VIEW);
    expect(one('alarm__looking').isHidden).toBe(true);
    expect(one('alarm__text').textContent).toBe('Ekran dondu.');
    expect(el.byTag('mark')[0]!.textContent).toBe('dondu');
    expect(one('alarm').classes).toContain('is-seen');
    expect(one('alarm').classes).not.toContain('is-arriving');
  });

  it('shows no fact under the stamp of an answer that did not wait for it', () => {
    device.show(looking);
    expect(device.stamp(7, 'TUTTU +149', true)).toBe(true);
    device.show(null);
    expect(one('alarm__looking').isHidden).toBe(true);
    expect(one('alarm__text').textContent).toBe('');
    device.show({ ...VIEW, id: 9, text: 'Kuyruk uzadı.', clue: null });
    expect(one('alarm').classes).not.toContain('is-seen');
    expect(one('alarm__text').textContent).toBe('Kuyruk uzadı.');
  });
});

it('stops looking the moment something comes up that has nothing to wait for', () => {
  device.show({ ...VIEW, looking: true });
  const seen: boolean[] = [];
  for (const view of [{ ...VIEW, id: 8, say: null, chain: true }, { ...VIEW, id: 9, say: null, call: true }]) {
    device.show(view);
    device.look(0);
    seen.push(one('alarm__looking').isHidden);
    device.show({ ...VIEW, looking: true });
  }
  expect(seen).toEqual([true, true]);
});

describe('the last word of a station', () => {
  const reply = () => one('device__reply').textContent;
  const speaking = () => el.classes.includes('is-speaking');

  it('comes after the stamp, stays for a second and a half, and is told a screen reader once', () => {
    device.show(VIEW);
    device.message.append('Tuttu: Kapat-aç, +120');
    device.stamp(7, 'TUTTU +120', true);
    device.show(null);
    device.speak('odeme', 'Batmamışız.');
    vi.advanceTimersByTime(599);
    expect([reply(), speaking()]).toEqual(['', false]);
    vi.advanceTimersByTime(1);
    expect([reply(), speaking()]).toEqual(['Ödeme: «Batmamışız.»', true]);
    vi.advanceTimersByTime(1499);
    expect(speaking()).toBe(true);
    vi.advanceTimersByTime(1);
    expect([reply(), speaking()]).toEqual(['', false]);
    // The result was there all along, so nothing is read out again
    expect(device.message.textContent).toBe('Tuttu: Kapat-aç, +120');
    expect([one('device__reply').getAttribute('role'), one('device__stamp').getAttribute('aria-hidden')]).toEqual(['status', 'true']);
  });

  it('waits until the news has been read where there was no stamp', () => {
    device.speak('giris', 'Tek başıma bekledim. Yine.');
    vi.advanceTimersByTime(900);
    expect(reply()).toBe('');
    vi.advanceTimersByTime(300);
    expect(reply()).toBe('Giriş: «Tek başıma bekledim. Yine.»');
  });

  it('makes way for the next alarm, and never sounds like that one', () => {
    device.stamp(7, 'TUTTU +120', true);
    device.speak('odeme', 'Batmamışız.');
    vi.advanceTimersByTime(1200);
    expect(speaking()).toBe(true);
    device.show({ ...VIEW, id: 9 });
    expect([reply(), speaking()]).toEqual(['', false]);
    device.speak('giris', 'Yazın bunu.');
    vi.advanceTimersByTime(5000);
    expect(reply()).toBe('');
  });
});

it('keeps the lamps in reach under a stamp: only an open alarm may take their place', () => {
  device.show(VIEW);
  expect(el.classes).toContain('is-open');
  device.stamp(7, 'TUTTU +120', true);
  device.show(null);
  expect(el.classes).toContain('is-showing');
  expect(el.classes).not.toContain('is-open');
});

it('stamps the right answer in one piece', () => {
  device.show(VIEW);
  device.stamp(7, 'DOĞRUSU', false, 'restart');
  expect(one('device__stamp').textContent).toBe('DOĞRUSU KAPAT-AÇ');
  expect(one('device__answer').textContent).toBe('KAPAT-AÇ');
  device.stamp(7, 'TUTTU +120', true);
  expect(one('device__stamp').textContent).toBe('TUTTU +120');
});

it('names the actions as its place does, on the keys and in Turkish capitals on the stamp', () => {
  const options = { onStation: () => {}, onAction: () => {} };
  const says = (d: Pick<Device, 'el' | 'show' | 'stamp'>) => {
    const root = d.el as unknown as FakeElement;
    d.show(VIEW);
    return {
      keys: root.byClass('action__label').map((l) => l.textContent),
      stamps: ACTIONS.map((a) => {
        d.stamp(7, 'DOĞRUSU', false, a);
        return root.byClass('device__answer')[0]!.textContent;
      }),
    };
  };
  const office = { keys: ['Kapat-aç', 'Düne dön', 'Kasa aç', 'Boş ver'], stamps: ['KAPAT-AÇ', 'DÜNE DÖN', 'KASA AÇ', 'BOŞ VER'] };
  expect(says(device)).toEqual(office);
  expect(says(createDevice(LIGHTHOUSE, options))).toEqual({
    keys: ['Söndür-yak', 'Eski usul', 'Yedeği aç', 'Martıdır'], stamps: ['SÖNDÜR-YAK', 'ESKİ USUL', 'YEDEĞİ AÇ', 'MARTIDIR'],
  });
  // A team keeps watch in the office.
  expect(says(createTeamPanel({ ...options, learned: new Learned(() => { throw new Error('no storage'); }) }))).toEqual(office);
});

it('puts the next alarm in front at once, with the stamp of the last one aside', () => {
  device.show(VIEW);
  device.stamp(7, 'TUTTU +120', true);
  device.show({ ...VIEW, id: 9, text: 'Kuyruk uzadı.', clue: null });
  expect(one('alarm__text').textContent).toBe('Kuyruk uzadı.');
  expect(one('device__stamp').classes).toContain('is-aside');
  vi.advanceTimersByTime(600);
  expect(one('alarm__text').textContent).toBe('Kuyruk uzadı.');
});

it('says the verdict once: the stamp is not for screen readers', () => {
  expect(one('device__stamp').getAttribute('aria-hidden')).toBe('true');
  expect(one('alarm__note').getAttribute('aria-hidden')).toBe('true');
});

it('hints in the words of the place, and says so while a key is locked', () => {
  const hint = (d: Device) => (d.keys.get('rollback') as unknown as FakeElement).byClass('action__hint')[0]!.textContent;
  expect(hint(device)).toBe(OFFICE.words.hints.rollback);
  expect(hint(createDevice(LIGHTHOUSE, { onStation: () => {}, onAction: () => {} }))).toBe(LIGHTHOUSE.words.hints.rollback);
  device.lock('rollback', true);
  expect(hint(device)).toBe('sonra açılır');
  expect(device.keys.get('rollback')!.getAttribute('aria-disabled')).toBe('true');
  device.lock('rollback', false);
  expect(hint(device)).toBe(OFFICE.words.hints.rollback);
});

const CALL: AlarmView = { ...VIEW, station: 'telsiz', source: 'Telsiz', call: true };
const lastKey = (d: Pick<Device, 'keys'>) => {
  const key = d.keys.get('ignore') as unknown as FakeElement;
  return [key.byClass('action__label')[0]!.textContent, key.byClass('action__hint')[0]!.textContent];
};

it('listens to a call with the key that waves a false alarm away, for as long as the call is there', () => {
  const light = createDevice(LIGHTHOUSE, { onStation: () => {}, onAction: () => {} });
  const usual = ['Martıdır', LIGHTHOUSE.words.hints.ignore];
  const listen = ['Dinle', 'yalnızca dinle'];
  const drawn = () => JSON.stringify((light.keys.get('ignore') as unknown as FakeElement).byTag('path').map((p) => p.getAttribute('d')));
  const gull = drawn();
  expect(lastKey(light)).toEqual(usual);
  light.show(CALL);
  expect(lastKey(light)).toEqual(listen);
  expect(drawn()).not.toBe(gull);
  // Also for whoever got it wrong, and under the stamp
  light.stamp(CALL.id, 'DOĞRUSU', false, 'ignore');
  expect((light.el as unknown as FakeElement).byClass('device__stamp')[0]!.textContent).toBe('DOĞRUSU DİNLE');
  light.show(null);
  expect(lastKey(light)).toEqual(listen);
  vi.advanceTimersByTime(600);
  expect(lastKey(light)).toEqual(usual);
  expect(drawn()).toBe(gull);
  // The next alarm needs its own words at once
  light.show(CALL);
  light.stamp(CALL.id, 'DİNLEDİN +546', true);
  light.show({ ...VIEW, id: 9, station: 'fener' });
  expect(lastKey(light)).toEqual(usual);
  vi.advanceTimersByTime(600);
  light.show(CALL);
  light.lock('ignore', true);
  expect(lastKey(light)).toEqual(['Dinle', 'sonra açılır']);
  light.lock('ignore', false);
  expect(lastKey(light)).toEqual(listen);
});

it('keeps the focus of the keyboard, but not the one a press by hand leaves behind', () => {
  const lamp = el.byClass('chip')[0]!;
  for (const target of [lamp, device.keys.get('scale') as unknown as FakeElement]) {
    const press = (): void => void target.dispatchEvent(Object.assign(new Event('pointerdown'), { button: 0 }));
    const focus = (ring: boolean): boolean => {
      target.focusRing = ring;
      target.focus();
      target.dispatchEvent(new Event('focus'));
      return page.activeElement === target;
    };
    press();
    expect(focus(false)).toBe(false);
    expect(focus(true)).toBe(true);
    // Reached with Tab some time after a press that left nothing behind
    press();
    expect(focus(true)).toBe(true);
    // A screen reader's focus may come without a ring
    expect(focus(false)).toBe(true);
  }
});

/** The rules inside the media queries with this condition. */
const within = (condition: string): string =>
  css.split('@media ').filter((part) => part.startsWith(`${condition} {`)).join('');

it('shows what the keys are for wherever they are hidden otherwise, while it is asked to', () => {
  // The two kinds of screen on which `.action__hint` stays hidden without this
  const small = within('(max-width: 699px) and (max-height: 759px), (max-height: 500px)');
  expect(small).toMatch(/\.play \.device\.has-hints \.action__hint \{\s*display: block;/);
});
