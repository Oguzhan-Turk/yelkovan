import type { Point } from '../engine';
import type { Ctx } from '../ui/scene/paint';
import type { ClientMessage } from '../word-game/protocol';
import { W } from '../yarisma/art';
import { inside } from '../yarisma/pieces';
import { STAGE } from '../yarisma/seats';
import { desk, mayClap, type Client } from './model';
import { AGAIN, type Marks, type Play, type Stage } from './stage';

/** What a screen of a running game gets to work with: the desk of a guesser, and the booth of a narrator. */
export interface Studio {
  client(): Client;
  /** Noted in the model, shown, and sent. */
  send(message: ClientMessage): void;
  readonly stage: Stage;
  /** The time of the room. */
  now(): number;
  readonly play: Play;
  /** Past the end of a game, and on to the next one. */
  again(): void;
}

/** The hands of whoever sits in front of the screen while a game is on. */
export interface Hands {
  move(at: Point | null): void;
  down(at: Point, button: number): void;
  up(at: Point): void;
  tick(dt: number): void;
  /** How the board is to be drawn for them. */
  marks(): Marks;
  /** Drawn over the stage and under the end of a game. */
  draw(ctx: Ctx): void;
  /** True where a press does something. */
  readonly points: boolean;
  /** The server has said no to this. */
  refused(message: ClientMessage): void;
}

/** What answers a click and changes nothing, for anybody: an owl, the sign they obey, somebody at their desk. */
export function pokeAt(studio: Studio, at: Point): string | null {
  const v = studio.client().view;
  if (!v) return null;
  const owl = STAGE.owls.at.findIndex((d) => Math.abs(at.x - (W / 2 + d)) < 27 && at.y > STAGE.owls.y - 56 && at.y < STAGE.owls.y + 8);
  if (owl >= 0) return `owl:${owl}`;
  if (Math.abs(at.x - W / 2) < 68 && at.y > STAGE.applause - 6 && at.y < STAGE.applause + 38) return 'clap';
  for (const id of [...desk(v, 'blue'), ...desk(v, 'red')]) {
    const s = studio.stage.seatOf(studio.client(), id);
    if (s && v.walk?.by !== id && Math.abs(at.x - s.seat.x) < 27 && at.y > s.seat.y - 78 * s.seat.k && at.y < s.seat.desk + 4) return `seat:${id}`;
  }
  return null;
}
export function poke(studio: Studio, what: string): void {
  // Somebody who only watches makes them clap for the whole room: seen and heard when the room says so
  if (what === 'clap' && mayClap(studio.client())) { studio.send({ t: 'clap' }); return; }
  studio.stage.poke(what);
  studio.play(what === 'clap' ? 'streak' : what.startsWith('owl:') ? 'owl' : 'press', 'colour');
}
export const onAgain = (studio: Studio, at: Point): boolean => !!studio.client().view?.over && studio.stage.endable && inside(AGAIN, at);
