import { TEAM_BOTS } from '../../content/team-bots';
import { NOTHING_CHOSEN } from '../../meta/wardrobe';
import { SKINS } from '../looks';
import type { Features } from '../scene/features';
import { hexToRgb, mixRgb, type Rgb } from '../scene/paint';
import type { Accessory, Dress } from '../scene/wardrobe';

/**
 * Twelve co-workers, twelve heads: one knows them without their tags. All of it follows from the name,
 * which every screen has, so nothing travels for it. The server only says the colour of the hoodie;
 * here it gets a shade of its own. Nothing of the wardrobe that has to be earned is among it.
 */
interface Face extends Features {
  readonly head: 'headphones' | 'bare';
  readonly extra: Accessory;
  readonly accent: string;
}

const { pale: PALE, fair: FAIR, tan: TAN, brown: BROWN, dark: DARK } = SKINS;
const face = (hair: Features['hair'], hairColor: string, skin: string, head: Face['head'], extra: Accessory = 'none', accent = '#f5b83d', beard?: Features['beard']): Face =>
  ({ hair, hairColor, skin, head, extra, accent, ...(beard && { beard }) });

/** In the order of `TEAM_BOTS.names`. */
const FACES: readonly Face[] = [
  /* Gececi */ face('spikes', '#2b2a4a', PALE, 'headphones'),
  /* Stajyer */ face('curls', '#d9702e', PALE, 'bare', 'glasses', '#3a5fa8'),
  /* Vardiya */ face('bun', '#6b3a24', TAN, 'bare', 'headband', '#e2655a'),
  /* Emekli */ face('bald', '#e4e8f0', FAIR, 'bare', 'none', '#fff1d6', 'moustache'),
  /* Yedek */ face('parted', '#ecc45c', FAIR, 'bare', 'scarf', '#e2655a'),
  /* Taşeron */ face('buzz', '#2a1d1a', BROWN, 'bare', 'beanie', '#f5b83d', 'full'),
  /* Fazla Mesai */ face('long', '#1f2030', PALE, 'bare', 'mask', '#8a6fd6'),
  /* Çaycı */ face('buzz', '#3a2620', TAN, 'bare', 'none', '#fff1d6', 'moustache'),
  /* Arşiv */ face('bun', '#a9b0c0', BROWN, 'bare', 'glasses', '#e2655a'),
  /* Santral */ face('long', '#b8452f', FAIR, 'headphones'),
  /* Bekçi */ face('parted', '#8d94a6', FAIR, 'bare', 'beanie', '#3f8a68', 'full'),
  /* Kurye */ face('curls', '#241a1c', DARK, 'bare', 'headband', '#5fd3e6'),
];

/** From dark to light, so that two of the same colour next to each other are still two. */
const SHADES = [0, -0.3, 0.38] as const;

const hex = (rgb: Rgb): string => `#${rgb.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
const shaded = (color: string, by: number): string => hex(mixRgb(hexToRgb(color), by < 0 ? [14, 18, 52] : [255, 255, 255], Math.abs(by)));

/** Which of the twelve, and the how manyth of that name: "Gececi 2" is the second. */
function placeOf(name: string): readonly [n: number, round: number] {
  const { names } = TEAM_BOTS;
  const [, base = name, count = '1'] = /^(.*?)(?: (\d+))?$/.exec(name) ?? [];
  const known = (names as readonly string[]).indexOf(base);
  // Nobody of ours; still the same on every screen
  return known >= 0 ? [known, Number(count) - 1] : [[...name].reduce((sum, c) => sum + c.codePointAt(0)!, 0) % names.length, 0];
}

const known = new Map<string, Dress>();

/** How a co-worker of that name looks in a hoodie of that colour. */
export function colleagueLook(name: string, hoodie: string): Dress {
  const key = `${name}|${hoodie}`;
  let look = known.get(key);
  if (!look) known.set(key, (look = lookOf(name, hoodie)));
  return look;
}

function lookOf(name: string, hoodie: string): Dress {
  const [n, round] = placeOf(name);
  const pick = (step: number): Face => FACES[(n + round * step) % FACES.length]!;
  // A second one of the same name has the hair of one, the skin of another and the things of a third
  const [head, skin, things] = [pick(5), pick(1), pick(7)];
  const { hair, hairColor, beard } = head;
  return {
    hoodie: shaded(hoodie, SHADES[(n + Math.floor(n / 3) + round) % SHADES.length]!),
    wear: { ...NOTHING_CHOSEN, head: things.head },
    features: { hair, hairColor, skin: skin.skin, ...(beard && { beard }) },
    extra: { kind: things.extra, color: things.accent },
  };
}
