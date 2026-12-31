/**
 * What answers a press or a pointer: the duck, the cat, the robot vacuum. Everything else in the
 * flat is quiet, and only lights up under a pointer (paint.ts). Each movement eases into its stop
 * and settles (docs/yonetmen.md §1); the light and the camera do not move with them. Pure: the
 * page asks where everything is at a time.
 */
import { AT_REST, type Motion } from './paint';

/** What it has to say when the lamp on the desk goes out: the game's own line, turned round. */
export const LIGHTS_OUT = 'Herkes uyurken… biri de uyudu.';

export const DUCK_LINES = ['Kapatıp açtın mı?', 'Bende çalışıyor.', 'Loglara baktın mı?', 'Dün çalışıyordu.', 'Baştan anlat, dinliyorum.', 'Vak.'] as const;

/** One of them, but not the one said last. `dice` is 0 up to 1. */
export function quack(last: string, dice: number): string {
  const rest = DUCK_LINES.filter((line) => line !== last);
  return rest[Math.min(rest.length - 1, Math.floor(dice * rest.length))]!;
}

/** How long each answer moves, in milliseconds. */
export const LASTS = { duck: 520, cat: 1800, robot: 2400 } as const;
export type Answer = keyof typeof LASTS;

/** When each answer was last asked for; none of them at first. */
export type Asked = Partial<Record<Answer, number>>;

/** When each was last noticed by a pointer or the keyboard (`on`), or let go of again. */
export type Noticed = Partial<Record<Answer, { readonly at: number; readonly on: boolean }>>;
/** A head is up quickly and comes down a little slower; the vacuum's one blink is the longest of it. */
const NOTICE = { up: 160, down: 220, blink: 300 } as const;
/** How far the duck puts its head on one side, in radians. */
const TILT = -0.22;

export const isMoving = (asked: Asked, now: number, noticed: Noticed = {}): boolean =>
  (Object.keys(LASTS) as Answer[]).some((a) => {
    const seen = noticed[a];
    return (asked[a] !== undefined && now - asked[a]! < LASTS[a]) || (seen !== undefined && now - seen.at < (seen.on ? NOTICE.blink : NOTICE.down));
  });

const ease = (t: number): number => t * t * (3 - 2 * t);
/** 0 before `from`, 1 after `to`, eased between. */
const over = (t: number, from: number, to: number): number => ease(Math.min(1, Math.max(0, (t - from) / (to - from))));

/** 0 to 1: how far its attention is on whoever noticed it. */
function attention(noticed: Noticed, what: Answer, now: number): number {
  const seen = noticed[what];
  if (!seen) return 0;
  return seen.on ? over(now - seen.at, 0, NOTICE.up) : 1 - over(now - seen.at, 0, NOTICE.down);
}

function duckAt(t: number): Omit<Motion['duck'], 'tilt'> {
  // Down, up off the screen, down again with a little give
  const gather = over(t, 0, 90) - over(t, 90, 160);
  const up = over(t, 90, 260) - over(t, 260, 420);
  const land = over(t, 400, 450) - over(t, 450, LASTS.duck);
  return { hop: up * 12, squash: (gather + land) * 0.18 };
}

function catAt(t: number, idle: number): Omit<Motion['cat'], 'lift'> {
  const crouch = (over(t, 0, 140) - over(t, 140, 260)) + (over(t, 1500, 1620) - over(t, 1620, LASTS.cat));
  const isTurned = t >= 180 && t < 1580;
  if (!isTurned) return { sway: idle, crouch, facing: null };
  const mouth = over(t, 420, 540) - over(t, 900, 1100);
  return { sway: Math.sin(t / 130) * (1 - over(t, 1200, 1580)), crouch, facing: mouth };
}

function robotAt(t: number): Omit<Motion['robot'], 'shut'> {
  // Backs off, turns its eyes, drives, looks about, comes back
  const back = over(t, 0, 180) - over(t, 180, 420);
  const out = over(t, 260, 1100) - over(t, 1500, LASTS.robot);
  const look = AT_REST.robot.look + over(t, 100, 320) - over(t, 1200, 1500) * 2 + over(t, 2100, LASTS.robot);
  return { dx: out * 62 - back * 6, look: Math.max(-1, Math.min(1, look)) };
}

/** Where everything is `now`. The tail of the sitting cat is never quite still. */
export function motionAt(asked: Asked, now: number, noticed: Noticed = {}): Motion {
  const since = (a: Answer): number | null => (asked[a] === undefined || now - asked[a]! >= LASTS[a] ? null : now - asked[a]!);
  const [duck, cat, robot] = [since('duck'), since('cat'), since('robot')];
  const idle = 0.4 + 0.22 * Math.sin(now / 900);
  const blink = noticed.robot?.on ? now - noticed.robot.at : NOTICE.blink;
  return {
    duck: { ...(duck === null ? AT_REST.duck : duckAt(duck)), tilt: TILT * attention(noticed, 'duck', now) || 0 },
    cat: { ...(cat === null ? { ...AT_REST.cat, sway: idle } : catAt(cat, idle)), lift: attention(noticed, 'cat', now) },
    robot: { ...(robot === null ? AT_REST.robot : robotAt(robot)), shut: over(blink, 40, 110) - over(blink, 170, 270) },
  };
}
