import { WHERE } from '../content/home-signs';
import { h } from './dom';
import { HOUSE, KEEPER_AT, PERSON, drawHouse, drawRoof } from './panorama';
import { drawCharacter } from './scene/character';
import { LENS, rock, tower } from './scene/lighthouse';
import { box, disc, glow, type Ctx } from './scene/paint';
import type { Dress } from './scene/wardrobe';
import { keepSharp } from './sharp-canvas';
import { CLOCK_TOWER, TEAM_HOUSE, drawClock, drawClockTower, drawTeamDoor, drawTeamHouse, drawTeamLights } from './town';
import type { Pane } from './window';

/** What stays the same however long one looks at it. */
const STILL = 1.4;
/** The size the pictures are made for; the stylesheet may give them another. */
const PICTURE = { w: 120, h: 88 } as const;
const GROUND = 80;

type Place = keyof typeof WHERE.places;

/** Runs `paint` with the ground of the picture at `x`, everything `s` times as large. */
function standing(ctx: Ctx, x: number, s: number, paint: () => void): void {
  ctx.save();
  ctx.translate(x, GROUND);
  ctx.scale(s, s);
  paint();
  ctx.restore();
}

/** The places as they stand in the town, each by itself. */
const PICTURES: Readonly<Record<Place, (ctx: Ctx, dress: Dress) => void>> = {
  home: (ctx, dress) => standing(ctx, 60, 1.02, () => {
    drawRoof(ctx);
    drawHouse(ctx, 1);
    glow(ctx, 0, -HOUSE.wall + 20.6, 20, [255, 196, 110], 0.5);
    ctx.translate(KEEPER_AT.x, KEEPER_AT.y);
    ctx.scale(PERSON, PERSON);
    drawCharacter(ctx, { at: { x: 0, y: 0 }, facing: { x: 0.42, y: 0.9 }, stride: 0, gait: 0, ...dress, energy: 1, time: STILL, hop: 0, mug: true, working: false, dismay: 0, calm: true });
  }),
  plaza: (ctx) => standing(ctx, 60 - TEAM_HOUSE.x * 1.75, 1.75, () => {
    drawTeamHouse(ctx);
    drawTeamLights(ctx, STILL, true, 1, true);
    drawTeamDoor(ctx, 1);
  }),
  town: (ctx) => {
    disc(ctx, 66, 17, 6, 6, '#f4ecd0');
    ctx.save();
    ctx.translate(96, 30);
    ctx.scale(1.15, 1.15);
    ctx.translate(-LENS.x, -LENS.y);
    for (let i = 0; i < 9; i++) rock(ctx, LENS.x - 13 + i * 3.3, 31.4 + (i % 3) * 0.4, 3, i + 40);
    tower(ctx);
    glow(ctx, LENS.x, LENS.y, 11, [255, 228, 164], 0.9);
    ctx.restore();
    standing(ctx, 30 - CLOCK_TOWER.x * 1.1, 1.1, () => {
      drawClockTower(ctx);
      drawClock(ctx, new Date(2026, 0, 1, 3, 10), 1);
    });
  },
};

function paintPlace(place: Place, dress: Dress): (ctx: Ctx, w: number, high: number) => void {
  return (ctx, w, high) => {
    ctx.scale(w / PICTURE.w, high / PICTURE.h);
    const sky = ctx.createLinearGradient(0, 0, 0, PICTURE.h);
    sky.addColorStop(0, '#0d1534');
    sky.addColorStop(1, '#2b3166');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, PICTURE.w, PICTURE.h);
    PICTURES[place](ctx, dress);
    // The quay, or the water
    box(ctx, 0, GROUND, PICTURE.w, PICTURE.h - GROUND, 0, place === 'town' ? '#17406a' : '#2a2f58');
    box(ctx, 0, GROUND, PICTURE.w, 1.4, 0, place === 'town' ? '#2c6690' : '#5a62a0');
  };
}

/** What there is, and where: every game explains itself once one is in it. `hasTeam`: the plaza is open. */
export function wherePane(dress: Dress, hasTeam: boolean): Pane {
  const places = (['home', ...(__TEAM_SERVER__ && hasTeam ? ['plaza'] as const : []), 'town'] as const);
  return {
    title: WHERE.title,
    body: [h('ul', { class: 'where' }, ...places.map((place) => {
      const picture = h('canvas', { class: 'where__picture', 'aria-hidden': 'true' });
      keepSharp(picture, paintPlace(place, dress));
      const { name, line } = WHERE.places[place];
      return h('li', { class: 'where__place' }, picture, h('div', {}, h('h3', {}, name), h('p', {}, line)));
    }))],
  };
}
