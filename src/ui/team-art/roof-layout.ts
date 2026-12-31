/** Size of the picture teams will post: also the units everything on the roof is measured in. */
export const PHOTO = { w: 1600, h: 900 } as const;
/** The print has a white border, wider at the bottom for the caption. */
export const PRINT = { x: 22, y: 22, w: 1556, h: 772 } as const;

/** Far right, past the last houses, somebody else is awake too. */
export const LIGHTHOUSE_X = 1500;

/** Room a cat and its name plate take on the railing, around its seat and the far edge. */
export const RAIL_CAT = { half: 50, up: 114, down: 24 } as const;

const SIDE = 40;
const CENTRE = PRINT.x + PRINT.w / 2;
/** Outline of a character in its own units: height with hair, chin, and half the width with arms. */
export const BODY = { top: 20.2, chin: 8.4, half: 5.4 } as const;
/** Extra height of a party hat or a sprout. */
const HAT = 3;
const LABEL_GAP = 4;

export interface Box {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export interface RoofSpot {
  /** Feet. */
  readonly x: number;
  readonly y: number;
  /** 0 is the front row. */
  readonly row: number;
  readonly label: Box;
}

export interface WindowSpot {
  /** Glass. */
  readonly pane: Box;
  readonly label: Box;
}

export interface RoofLayout {
  readonly scale: number;
  /** Where the sky meets the sea; always clear of the railing. */
  readonly horizon: number;
  /** Same order as the people that went in. */
  readonly spots: readonly RoofSpot[];
  readonly windows: readonly WindowSpot[];
  /** Far edge of the roof, where the railing is, and the near one. */
  readonly far: number;
  readonly near: number;
  /** Places for cats on the railing, best first. */
  readonly rail: readonly number[];
}

export const overlap = (a: Box, b: Box): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

const wrap = (v: number): number => v - Math.round(v);

/** Sideways shift per row, in places, that puts everybody in front of a gap. */
function stagger(counts: readonly number[]): readonly number[] {
  const base = counts.map((n) => ((n - 1) / 2) % 1);
  const options = [0, 0.25, -0.25].map((first) => counts.map((_, r) => wrap(base[0]! + first + r / 2 - base[r]!)));
  const worst = (shifts: readonly number[]) => Math.max(...shifts.map(Math.abs));
  return options.reduce((a, b) => (worst(b) < worst(a) - 1e-9 ? b : a));
}

const WINDOW_ROW = 116;
/** The windows of our own floor, right under the roof. */
const OURS_ROW = 306;
/** With twenty people in one photo there is less wall for them. */
const OURS_TIGHT = 226;
const WINDOWS_PER_ROW = 10;

/**
 * Puts the group on the roof: one row up to six people, two up to fourteen, three above. Faces
 * and names never cover each other. `hats[i]` says whether person i wears something tall. `ours`: so many
 * of those who wave, the first ones, are from the viewer's own floor: whoever keeps the photo is large in it.
 */
export function layoutRoof(hats: readonly boolean[], waving: number, ours = 0): RoofLayout {
  const count = hats.length;
  const others = waving - ours;
  const windowRows = Math.ceil(others / WINDOWS_PER_ROW);
  const oursRow = ours === 0 ? 0 : count > 14 && others > 0 ? OURS_TIGHT : OURS_ROW;
  const facade = oursRow + windowRows * WINDOW_ROW;
  const near = PRINT.y + PRINT.h - (facade > 0 ? 12 + facade : 30);
  const front = near - 40;

  const rows = count <= 6 ? 1 : count <= 14 ? 2 : 3;
  // Two rows of windows leave less roof, but then there are few people left to stand on it
  const scale = ours > 0 ? (rows === 1 ? 8 : rows === 2 ? (windowRows > 0 ? 5 : 6.4) : windowRows > 0 ? 3.3 : 4.6) : rows === 1 ? (count <= 4 ? 13 : 11.5) : rows === 2 ? (windowRows > 1 ? 7.6 : 9) : 7;
  const labelH = ours > 0 ? (rows === 1 ? 46 : rows === 2 ? 38 : 26) : rows === 1 ? 64 : 46;
  const counts = Array.from({ length: rows }, (_, r) => Math.floor((count + rows - 1 - r) / rows));
  const widest = Math.max(1, ...counts);
  const slot = Math.min(rows === 1 ? 236 : 214, (PRINT.w - SIDE * 2) / (widest + (rows > 1 ? 0.5 : 0)));
  const pitch = (BODY.top + HAT - BODY.chin) * scale + labelH + LABEL_GAP * 2;
  const shifts = stagger(counts);

  const spots: RoofSpot[] = [];
  counts.forEach((n, row) => {
    for (let i = 0; i < n; i++) {
      const x = CENTRE + (i - (n - 1) / 2 + shifts[row]!) * slot;
      const y = front - row * pitch;
      const top = y - (BODY.top + (hats[spots.length] ? HAT : 0)) * scale - LABEL_GAP;
      spots.push({ x, y, row, label: { x: x - slot / 2 + 5, y: top - labelH, w: slot - 10, h: labelH } });
    }
  });

  const backRow = rows - 1;
  const back = spots.filter((s) => s.row === backRow).map((s) => s.x);
  const far = front - backRow * pitch - 28;
  // The light on the horizon must not end up behind a name
  const inFront = spots.filter(({ label }) => label.x + label.w > LIGHTHOUSE_X - 20).map(({ label }) => label.y - 4);
  const horizon = Math.max(PRINT.y + 90, Math.min(330, far - 92, ...inFront));
  // Cats like the outer ends, then the gaps between two people
  const left = Math.min(CENTRE, ...back) - slot * 0.62;
  const right = Math.max(CENTRE, ...back) + slot * 0.62;
  const ends = [left, right].filter((x) => x > PRINT.x + 34 && x < PRINT.x + PRINT.w - 34);
  const wide = [left - 130, right + 130, left - 260, right + 260, left - 390, right + 390].filter((x) => x > PRINT.x + 60 && x < PRINT.x + PRINT.w - 60);
  const gaps = back.slice(1).map((x, i) => (x + back[i]!) / 2);
  gaps.sort((a, b) => Math.abs(b - CENTRE) - Math.abs(a - CENTRE));

  const clear = (x: number): boolean => {
    const seat = { x: x - RAIL_CAT.half, y: far - RAIL_CAT.up, w: RAIL_CAT.half * 2, h: RAIL_CAT.up - RAIL_CAT.down };
    return spots.every(({ label }) => !overlap(seat, label));
  };

  const large = Array.from({ length: ours }, (_, i): WindowSpot => {
    const step = Math.min(290, (PRINT.w - SIDE) / ours);
    const x = CENTRE + (i - (ours - 1) / 2) * step;
    const w = Math.min(226, step - 26);
    return { pane: { x: x - w / 2, y: near + 24, w, h: oursRow - 100 }, label: { x: x - step / 2 + 4, y: near + oursRow - 68, w: step - 8, h: 58 } };
  });
  const small = Array.from({ length: others }, (_, i): WindowSpot => {
    const row = Math.floor(i / WINDOWS_PER_ROW);
    const inRow = Math.min(WINDOWS_PER_ROW, others - row * WINDOWS_PER_ROW);
    const step = Math.min(200, (PRINT.w - SIDE) / inRow);
    const x = CENTRE + ((i % WINDOWS_PER_ROW) - (inRow - 1) / 2) * step;
    const y = near + 22 + oursRow + row * WINDOW_ROW;
    const w = Math.min(118, step - 26);
    return { pane: { x: x - w / 2, y, w, h: 62 }, label: { x: x - step / 2 + 4, y: y + 68, w: step - 8, h: 36 } };
  });
  return { scale, horizon, spots, windows: [...large, ...small], far, near, rail: [...ends, ...gaps, ...wide].filter(clear) };
}
