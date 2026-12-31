import { stationOf } from '../../engine';
import { OFFICE } from '../../settings/office';
import { BASEMENT, LOBBY, RIDING } from '../../team/building';
import { nameOfThing } from '../../team/gazette';
import type { PersonInfo } from '../../team/protocol';
import { isClose, type TeamModel } from './model';

/** One of the places something waits at: taken care of or not, and by whom. */
export interface Slot {
  readonly label: string;
  readonly done: boolean;
  /** Who is there; empty when nobody is, or when it does not matter. */
  readonly who: string;
  /** Floor it stands for, for its colour; null for a station. */
  readonly floor: number | null;
}

/** What needs doing right now, in one glance. */
export interface Task {
  readonly tone: 'alarm' | 'go' | 'calm';
  readonly title: string;
  readonly line: string;
  readonly slots: readonly Slot[];
  /** Runs out then, on the room's clock. */
  readonly ends: number | null;
}

const task = (tone: Task['tone'], title: string, line = '', slots: readonly Slot[] = [], ends: number | null = null): Task => ({ tone, title, line, slots, ends });

/**
 * What we hold, in place of what to run for: null with empty hands. */
export function heldLine(model: TeamModel): string | null {
  const thing = model.figure?.is('riding') ? 'chair' : model.hands;
  if (thing === null) return null;
  return `${nameOfThing(thing)} sende.`;
}

/** In the first moments of the first night those who do not see the picture are told what they hold. */
const LEARNING_MS = 25_000;

/**
 * The most urgent thing the player can do something about, or null for a quiet moment.
 * `holderAt` tells who holds the part of the chain at a station.
 */
export function taskOf(model: TeamModel, now: number, holderAt: (station: string) => PersonInfo | null): Task | null {
  const { stage, here, home, blackout, brief, isCat } = model;
  if (stage?.t !== 'night') return null;
  const holding = model.isHolding;

  if (blackout) {
    const slots = brief.map((_, i): Slot => ({ label: `${i + 1}. kat`, done: blackout.held[i] === true, who: '', floor: i }));
    const all = blackout.lit > 0;
    const own = (home ?? 0) + 1;
    if (isCat) return task('alarm', 'Sigorta attı!', 'Her kattan bir kişi şalterini tutmalı.', slots, blackout.ends);
    if (here.at === RIDING && here.to === BASEMENT) return task('go', 'Bodruma iniyorsun.', `${own} numaralı şalterin önünde dur.`, slots, blackout.ends);
    if (here.at === BASEMENT) {
      if (all) return task('go', 'Hepsi tamam!', 'Kimse kıpırdamasın, ışıklar geliyor.', slots, blackout.lit);
      if (holding) return task('go', 'Şalter sende.', 'Yerinde kal, öbür katları bekliyoruz.', slots, blackout.ends);
      const mine = home !== null && blackout.held[home];
      return mine
        ? task('go', 'Şalterinizi biri tutuyor.', 'İstersen yukarı çık, kata destek ol.', slots, blackout.ends)
        : task('alarm', `${own} numaralı şaltere koş!`, `${own} numaralı işaretin üstünde dur.`, slots, blackout.ends);
    }
    if (home !== null && blackout.held[home]) return task('go', 'Şalteriniz tutuluyor.', 'Şalter tutuluyor, siz kata bakın.', slots, blackout.ends);
    return task('alarm', 'Sigorta attı!', 'Bir kişi asansörle bodruma insin.', slots, blackout.ends);
  }

  const chain = model.openChain();
  if (chain.length > 0) {
    const slots = model.chainAt.map((id): Slot => {
      const open = chain.some((a) => a.station === id);
      const who = open ? (holderAt(id)?.name ?? '') : '';
      return { label: stationOf(OFFICE, id).name, done: !open || who !== '', who, floor: null };
    });
    const ends = Math.min(...chain.map((a) => a.ends));
    if (holding) return task('go', 'Tutuyorsun!', 'Yerinde kal, kalanlara birer kişi lazım.', slots, ends);
    return task('alarm', `Zincir: ${model.chainTitle || 'hepsi birden'}`, 'Birer kişi: doğru düğmeye bas, yerinde kal.', slots, ends);
  }

  const calling = brief.flatMap((f, i) => (f.help > now && f.alive && i !== here.at ? [i] : []));
  if (isCat) return null;
  if (home !== null && here.at === home && brief[home] && !brief[home].alive) {
    return task('alarm', 'Katınızın ışıkları söndü.', 'Asansöre bin, başka bir kata destek ol.');
  }
  if (calling.length > 0) return task('go', `${calling.map((i) => `${i + 1}. kat`).join(' ve ')} yardım çağırıyor!`, 'Bir kişi asansörle gidebilir mi?');
  if (home !== null && here.at >= 0 && here.at !== home) {
    const lost = brief[home]?.alive === false;
    return task('calm', `${here.at + 1}. katta konuksun.`, lost ? 'İstediğin kata geçebilirsin.' : 'Gece bitince kendi katına dönersin.');
  }
  const own = home === null ? undefined : brief[home];
  if (own && isClose(own.meter)) return task('alarm', 'Katınız eşiğe çok yakın!', 'Dikkatli basın. “Yardım!” herkese duyurur.');
  if (stage.night === 1 && now - stage.starts < LEARNING_MS && here.at !== RIDING && here.at !== LOBBY) {
    const held = heldLine(model);
    if (held !== null) return task('calm', held);
  }
  return null;
}
