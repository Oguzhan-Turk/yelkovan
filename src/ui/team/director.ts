import { CONFIG } from '../../engine';
import { BASEMENT, type Place } from '../../team/building';
import type { BlackoutInfo, FloorBrief } from '../../team/protocol';

/** What the camera is looking at, and why. */
export interface Shot {
  readonly at: Place;
  readonly caption: string;
  /** Tells apart two reasons to be in the same place. */
  readonly why: string;
}

export interface Scenery {
  readonly now: number;
  readonly floors: readonly FloorBrief[];
  readonly blackout: BlackoutInfo | null;
}

/** Long enough to understand a picture before the next one; urgent things may cut in sooner. */
const HOLD_MS = 5_000;
const URGENT_HOLD_MS = 2_500;
/** A quiet floor gets this long. */
const TOUR_MS = 12_000;
const { max, floor: LINE } = CONFIG.meter;
const CLOSE = LINE + (max - LINE) * 0.22;

interface Candidate extends Shot {
  readonly weight: number;
}

const name = (floor: number): string => `${floor + 1}. kat`;

function candidates({ now, floors, blackout }: Scenery): Candidate[] {
  const found: Candidate[] = [];
  if (blackout) {
    const missing = blackout.held.flatMap((held, i) => (held ? [] : [i]));
    const caption =
      blackout.lit > 0 ? 'Bütün şalterler tutuluyor. Üç saniye daha!'
        : missing.length === 0 ? 'Sigorta attı. Herkes bodrumda!'
          : `Sigorta attı. Bodrumda beklenen: ${missing.map(name).join(', ')}`;
    found.push({ at: BASEMENT, why: 'blackout', weight: 100, caption });
  }
  floors.forEach((f, i) => {
    if (!f.alive) return;
    if (f.chain > now) found.push({ at: i, why: `chain ${i}`, weight: 80, caption: `${name(i)}: zincirleme arıza! Aynı anda birkaç istasyon tutulmalı.` });
    if (f.meter < CLOSE) found.push({ at: i, why: `close ${i}`, weight: 60 + ((CLOSE - f.meter) / (CLOSE - LINE)) * 10, caption: `${name(i)} eşiğe çok yakın. Destek gerekebilir.` });
    if (f.help > now) found.push({ at: i, why: `help ${i}`, weight: 50, caption: `${name(i)} yardım çağırıyor!` });
    if (f.guests > 0) found.push({ at: i, why: `guests ${i}`, weight: 20, caption: `${name(i)}: konuk destek var.` });
  });
  return found;
}

/**
 * Cuts to where something happens. Driven only by the summary of the building, which every
 * client gets anyway. `next` is asked several times a second and answers with the shot to show.
 */
export class Director {
  private shot: Shot | null = null;
  private since = 0;
  /** When each floor was last on screen, for a fair tour. */
  private readonly seen = new Map<Place, number>();
  private fallen = new Map<number, number>();

  next(scenery: Scenery): Shot {
    const { now, floors } = scenery;
    floors.forEach((f, i) => {
      if (!f.alive && !this.fallen.has(i)) this.fallen.set(i, now);
      if (f.alive) this.fallen.delete(i);
    });
    const found = candidates(scenery);
    for (const [i, at] of this.fallen) {
      if (now - at < 6_000) found.push({ at: i, why: `fell ${i}`, weight: 90, caption: `${name(i)}: ışıklar söndü. Ekip gezici oldu.` });
    }
    const best = found.reduce<Candidate | null>((a, b) => (a === null || b.weight > a.weight ? b : a), null);
    const { shot } = this;
    const held = now - this.since;
    const current = shot && found.find((c) => c.why === shot.why);
    if (shot && current && (!best || best.why === shot.why || held < HOLD_MS)) return this.show(current, now);
    if (best && (!shot || held >= (best.weight >= 60 ? URGENT_HOLD_MS : HOLD_MS))) return this.show(best, now);
    if (shot && held < (found.length === 0 && shot.why.startsWith('tour') ? TOUR_MS : HOLD_MS)) return this.show(shot, now);
    return this.show(this.tour(floors), now);
  }

  /** Nothing special anywhere: the floor that has been off screen for longest. */
  private tour(floors: readonly FloorBrief[]): Shot {
    const alive = floors.flatMap((f, i) => (f.alive ? [i] : []));
    const all = alive.length > 0 ? alive : floors.map((_, i) => i);
    const at = all.reduce((a, b) => ((this.seen.get(b) ?? -Infinity) < (this.seen.get(a) ?? -Infinity) ? b : a), all[0] ?? 0);
    const f = floors[at];
    return { at, why: `tour ${at}`, caption: f ? `${name(at)}: ${f.heads} kişi nöbette.` : '' };
  }

  private show(shot: Shot, now: number): Shot {
    if (shot.why !== this.shot?.why) this.since = now;
    this.shot = shot;
    this.seen.set(shot.at, now);
    return shot;
  }
}
