import '../ui/styles.css';
import '../ui/game-ui.css';
import './word-show.css';
import { cleanName } from '../meta/challenge';
import { dayNumber } from '../meta/daily';
import { LOOKS } from '../meta/look';
import { withPlayerId } from '../meta/profile';
import { encodeWear } from '../meta/wardrobe';
import { createSound } from '../ui/sound';
import { applySound, nextSound, withSoundMode } from '../ui/volume';
import { TOLD, createVoice, soundKey } from './voice';
import { createPapers } from './papers';
import { TICK_MS } from './sand';
import { copyText, createProfileStore } from '../ui/storage';
import { confirmDialog } from '../ui/confirm';
import { h } from '../ui/dom';
import { hash } from '../ui/team-art/people';
import { WORD_PROTOCOL, type ClientMessage, type ServerMessage } from '../word-game/protocol';
import { H, W } from '../yarisma/art';
import { slip } from '../yarisma/hourglass';
import { SPEAKER, inside, onAir, plate } from '../yarisma/pieces';
import { createBooth } from './booth';
import { createDesk } from './desk';
import { createField } from './field';
import type { Hands, Studio } from './hands';
import { ROOM, findHouse, remember, standsAt } from './house';
import { HELP, HELP_HIT, helpButton, openWordHelp } from './help';
import { findKeys, type Locks } from './keys';
import { WATCH, createLate, latePlate } from './late';
import { DOORS, GLOWS, LIFT, asksFirst, lift, roomPage } from './lift';
import { EMPTY, asked, receive, type Client, type Happened } from './model';
import { connect, type Line, type Status } from './net';
import { AGAIN, createPaper, createStage } from './stage';
import { createWaiting } from './waiting';
import { newPlayerId, whoseOf, whoseTrial, type Whose } from './who';

/**
 * The word game as a quiz show, over a room server: this page joins the parts. It is built whenever there is a server for the team mode.
 * The address is `kelime-salonu.html#<building or room>`; without one it is the building we were in last, or a new one. `?ad=Naz` for trying out,
 * on the dev server alone: each name is a person of its own in this browser, and counts on the building's wall.
 * It knows what the server's messages say and nothing else, and leaves nothing about it on `window`.
 */
/** The studio is a floor of the building, so it is where the building is. */
const SERVER = (import.meta.env.VITE_WORD_SERVER as string | undefined) ?? __TEAM_SERVER__;
const LAST = 'nobetci.word.building';
const LINES: Partial<Readonly<Record<Status, string>>> = {
  lost: 'Yayın koptu. Bağlanıyoruz.',
  version: 'Yeni bölüm var. Sayfayı yenile.',
  replaced: 'Bu yayın başka bir sekmede açık.',
  full: 'Stüdyo dolu.',
  idle: 'Kimse basmayınca ışıkları söndürdük.',
  'too-much': 'Bu kadar hızlı basınca yayın kesildi.',
};

const paper = createPaper(document.querySelector<HTMLElement>('#app')!);
const { canvas, ctx } = paper;
const store = createProfileStore(() => localStorage);
/** The town's one switch for its places of the team: on, meeting, off. */
let mode = store.load().sound.team;
/** When the loudspeaker was last turned, on the page's clock. */
let turned = -Infinity;
const sound = createSound(window, document, () => new AudioContext(), mode === 'off');
applySound(sound, store.load(), 'team');
const play = createVoice({
  out: (name, signal, others) => sound.play(name, 0, others ? { whose: 'others', signal } : { signal }),
  mode: () => mode,
  now: () => performance.now(),
  later: (act, ms) => { if (ms > 0) setTimeout(act, ms); else queueMicrotask(act); },
});

let client: Client = EMPTY;
let status: Status = 'connecting';
let line: Line | null = null;
let room = ROOM.test(location.hash.slice(1)) ? location.hash.slice(1) : '';
/** The game we have seen on the stage, and the one whose end we did not want to see any longer. */
let witnessed = '';
let left = '';
let wants = false;

const late = createLate(() => localStorage);
/** Whose page this is, as the room knows people: the secret id of the profile. */
let self = '';
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const stage = createStage(play, calm);
const send = (message: ClientMessage): void => {
  if (!line?.send(message)) return;
  const now = line.now();
  const [next, happened] = asked(client, message, now);
  client = next;
  stage.hear(client, happened, now);
};
const studio: Studio = {
  client: () => client,
  send,
  stage,
  now: () => line?.now() ?? 0,
  play,
  again: () => { left = client.view?.words.join() ?? ''; wants = true; },
};
const papers = createPapers({ stage, play, send }, calm);
stage.dress((ctx, team) => papers.desk(ctx, team));
const desk = createDesk(studio);
const booth = createBooth(studio, (options) => createField({ ...options, window: paper.window }));
const hands = (): Hands => (client.view?.you.role === 'narrator' ? booth : desk);
const waiting = createWaiting({
  client: () => client,
  send,
  stage,
  play,
  copy: () => copyText(`${location.origin}${location.pathname}#${room}`),
  calm,
});

/** Which of the two is on: the game while it runs, and its end until the towers let go of everybody. */
function inGame(): boolean {
  const v = client.view;
  if (!v) return false;
  const id = v.words.join();
  if (client.room?.phase === 'game' && !v.over) { witnessed = id; return true; }
  // Somebody who has only just come in has nothing to see the end of
  return !!v.over && witnessed === id && left !== id && !stage.free;
}

function hear(message: ServerMessage, now: number): void {
  const [next, happened] = receive(client, message, now);
  client = next;
  late.see(client, `${room} ${self}`);
  stage.hear(client, happened, now);
  for (const h_ of happened) if (h_.t === 'refused') refused(h_);
  unseen();
}

/**
 * A tab behind the call draws no frames, but in a meeting it is still listened to: there the stage is carried through
 * what it has to show as soon as the room tells of it, so that its signals sound.
 */
let waking = 0;
function unseen(): void {
  clearTimeout(waking);
  if (!document.hidden || mode !== 'meeting' || !inGame()) return;
  const now = line?.now() ?? 0;
  for (let i = 0; i < 80; i++) stage.tick(0.1, client, now);
  // The room says nothing when the sand runs low: that moment is kept here
  const ends = client.view?.over ? undefined : client.view?.clock?.ends;
  if (ends !== undefined && ends - TICK_MS > now) waking = window.setTimeout(unseen, ends - TICK_MS - now + 100);
}
function refused({ message }: Extract<Happened, { t: 'refused' }>): void {
  if (client.room?.phase === 'game') { papers.refused(message); hands().refused(message); }
  else waiting.refused(message);
}

async function start(name: string, trial: string, identity: Whose & { look: (typeof LOOKS)[number]; wear?: string }, letIn: () => void): Promise<void> {
  const key = await findKeys({ room, trial, tab: () => sessionStorage, browser: () => localStorage, locks: navigator.locks as Locks | undefined });
  line = connect({
    url: `${SERVER.replace(/^http/, 'ws')}/words/${room}`,
    hello: (known) => ({ t: 'hello', v: WORD_PROTOCOL, name, ...identity, key: known }),
    key,
    hear,
    status: (next) => { status = next; if (next === 'on') letIn(); },
    hidden: () => document.hidden,
  });
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { unseen(); return; }
  line?.wake();
  // It may have been turned in another tab meanwhile
  mode = store.load().sound.team;
  applySound(sound, store.load(), 'team');
});

/** The building, if the address names none; the server may be some seconds away. */
async function open(who: string | undefined, buildings: readonly string[]): Promise<void> {
  if (!room) {
    room = await findHouse({
      known: [recall(), ...buildings],
      stands: (id) => standsAt(SERVER, id),
      build: async () => {
        try {
          return ((await (await fetch(`${SERVER}/rooms`, { method: 'POST', body: JSON.stringify({ who }) })).json()) as { room?: string }).room ?? null;
        } catch {
          status = 'lost';
          return null;
        }
      },
      wait: (tries) => new Promise((done) => setTimeout(done, Math.min(8000, 1000 * 2 ** tries))),
    });
  }
  try { localStorage.setItem(LAST, room); } catch { /* Then the address is all there is */ }
  history.replaceState(null, '', `${location.search}#${room}`);
}
function recall(): string {
  try { return localStorage.getItem(LAST) ?? ''; } catch { return ''; }
}

/** One small field, for whoever has no name yet. */
function askName(): Promise<string> {
  return new Promise((done) => {
    const input = h('input', { id: 'salon-ad', type: 'text', maxlength: '12', autocomplete: 'off', spellcheck: 'false' }) as HTMLInputElement;
    const form = h('form', { class: 'salon-ad' }, h('label', { for: 'salon-ad' }, 'Takma adın'), input, h('button', { type: 'submit', class: 'gbtn' }, '→')) as HTMLFormElement;
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const name = cleanName(input.value);
      if (!name) { input.focus(); return; }
      form.remove();
      done(name);
    });
    document.body.append(form);
    input.focus();
  });
}

async function arrive(): Promise<void> {
  const trial = import.meta.env.DEV ? cleanName(new URLSearchParams(location.search).get('ad') ?? '') : '';
  if (!trial) store.update((current) => withPlayerId(current, newPlayerId()));
  const profile = store.load();
  const name = trial || profile.nickname || (await askName());
  // The waiting room and the town know them by it as well
  if (!trial && !profile.nickname) store.update((current) => ({ ...current, nickname: name }));
  // Whoever tries it out under another name gets a hoodie by that name, so that the tabs can be told apart
  const identity = trial && trial !== profile.nickname ? { look: LOOKS[hash(trial) % LOOKS.length]! } : { look: profile.look, wear: encodeWear(profile.wear) };
  const whose = trial ? whoseTrial(trial, () => localStorage) : whoseOf(profile);
  self = whose.who ?? '';
  await open(whose.who, profile.buildings.map(({ id }) => id).reverse());
  await start(name, trial, { ...identity, ...whose }, () => {
    // Whoever only came by a link to the studio is not asked at the building's door on their way back
    if (!trial) store.update((current) => remember(current, room, dayNumber(Date.now())));
  });
}

let pointer: { x: number; y: number } | null = null;
/** What the page itself may say of a running game: no more than the stage has shown. */
const seen = (): Client => stage.shown(client);
/** The lift: since when its doors open for us, how far they stand open, and the finished game it has lit up for. */
let going: number | null = null;
let ajar = 0;
let offered = { game: '', at: 0 };
/** "again" is up, after a game. */
const offering = (): boolean => (inGame() ? !!client.view?.over && stage.endable : waiting.after);
const onHelp = (): boolean => !!pointer && Math.hypot(pointer.x - HELP.x, pointer.y - HELP.y) < HELP_HIT;
const onWatch = (): boolean => !!pointer && inGame() && late.shows(seen()) && inside(WATCH, pointer);
const onDoor = (): boolean => !!room && !!pointer && inside(LIFT, pointer);
function leave(): void {
  // Movement: the doors slide apart; light: the warm inside; camera: still; sound: the doors
  const go = (): void => { going = performance.now(); play('doors', 'colour'); };
  if (asksFirst(seen())) confirmDialog({ title: 'Oyun sürüyor.', text: 'Çıkarsan yerin boş kalır.', yes: 'Çık', no: 'Kal', onYes: go });
  else go();
}
const onSpeaker = (): boolean => !!pointer && Math.hypot(pointer.x - SPEAKER.x, pointer.y - SPEAKER.y) < 22;
canvas.addEventListener('pointermove', (e) => {
  pointer = paper.point(e);
  papers.move(pointer);
  // What lies under a paper does not answer
  const under = papers.drawing || papers.covers(pointer) ? null : pointer;
  if (inGame()) hands().move(under);
  else waiting.move(under);
});
canvas.addEventListener('pointerleave', () => {
  pointer = null;
  papers.move(null);
  hands().move(null);
  waiting.move(null);
});
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 && e.button !== 2) return;
  pointer = paper.point(e);
  if (e.button === 0 && onSpeaker()) {
    mode = nextSound(mode);
    turned = performance.now();
    store.update((current) => withSoundMode(current, 'team', mode));
    applySound(sound, store.load(), 'team');
    return;
  }
  if (e.button === 0 && onHelp()) { openWordHelp(document.body); return; }
  // The way out works also while the line is down
  if (e.button === 0 && onDoor()) { if (going === null) leave(); return; }
  if (status !== 'on') { if (status !== 'lost' && status !== 'connecting') line?.retry(); return; }
  if (!inGame()) { if (!papers.down(pointer, e.button)) waiting.down(pointer, e.button); }
  else if (e.button === 0 && onWatch()) { if (!stage.unsaid) { play('press', 'colour'); send({ t: 'sit', to: 'owl' }); } }
  // A click while the towers rise is a way past it
  else if (stage.rising) stage.skip();
  else if (papers.down(pointer, e.button)) {
    hands().move(null);
    // A line goes on to where the button is let go, also outside the window
    if (papers.drawing) canvas.setPointerCapture(e.pointerId);
  } else hands().down(pointer, e.button);
});
canvas.addEventListener('pointerup', (e) => {
  pointer = paper.point(e);
  if (!inGame()) waiting.up(pointer);
  else if (!papers.up()) hands().up(pointer);
});
canvas.addEventListener('pointercancel', () => { papers.up(); });
addEventListener('keydown', (e) => { if (e.key === 'Escape') papers.close(); });

let last = performance.now();
let was = false;
function loop(at: number): void {
  const dt = Math.min(0.05, (at - last) / 1000);
  last = at;
  const game = inGame();
  // The other screen knows nothing yet of where the pointer is
  if (game !== was) { was = game; if (game) hands().move(pointer); else { waiting.enter(); waiting.move(pointer); if (wants) waiting.begin(); } wants = false; }
  const now = line?.now() ?? 0;
  booth.watch(game && status === 'on');
  if (game) { hands().tick(dt); stage.tick(dt, client, now); }
  else waiting.tick(dt);
  papers.hush(game && stage.unsaid);
  // Between two games the last one's papers lie on the desks of the waiting room
  papers.tick(dt, game || client.view?.over ? seen() : { ...client, view: null }, now, status === 'on', game ? null : waiting.seatAt);
  paper.backdrop();
  if (game) {
    // Light: nobody is on air before a game, and at its end the lamp goes out
    onAir(ctx, !seen().view!.over);
    const by = hands();
    stage.draw(ctx, client, now, by.marks());
    by.draw(ctx);
    stage.ending(ctx, client);
    if (late.shows(seen())) latePlate(ctx, onWatch());
    if (stage.endable) waiting.button(ctx, !!pointer && inside(AGAIN, pointer));
    papers.draw(ctx, seen());
  } else {
    waiting.draw(ctx);
    papers.draw(ctx, seen());
  }
  soundKey(ctx, mode, onSpeaker(), at - turned < TOLD * 1000);
  helpButton(ctx, onHelp());
  ajar += ((going !== null ? 1 : onDoor() ? 0.45 : 0) - ajar) * Math.min(1, dt * 12);
  if (room) {
    // After a game it is offered once: it lights up beside "again", and its name stays
    const end = offering();
    const ended = end ? client.view!.words.join() : '';
    if (end && offered.game !== ended) offered = { game: ended, at };
    const glow = end ? Math.max(0, 1 - (at - offered.at) / 1000 / GLOWS) : 0;
    lift(ctx, LIFT, ajar < 0.02 ? 0 : ajar, going !== null ? 1 : glow * (calm ? 1 : 0.7 + 0.3 * Math.sin(at / 160)));
    if ((end || onDoor()) && going === null) slip(ctx, LIFT.x + LIFT.w / 2, LIFT.y + LIFT.h + 22, 'Bekleme', 'odası');
  }
  if (going !== null && at - going > DOORS * 1000) { going = null; location.assign(roomPage(room)); }
  const said = LINES[status];
  if (said) {
    ctx.fillStyle = 'rgba(8, 5, 18, 0.6)';
    ctx.fillRect(-W, -H, 3 * W, 3 * H);
    plate(ctx, said, H / 2 - 30, 32);
  }
  canvas.style.cursor = onSpeaker() || onHelp() || onDoor() || onWatch() || (status === 'on' && (papers.points || (!papers.drawing && (game ? hands().points : waiting.points)))) ? 'pointer' : 'default';
  if (papers.drawing) canvas.style.cursor = 'none';
  requestAnimationFrame(loop);
}
addEventListener('hashchange', () => location.reload());
requestAnimationFrame(loop);
void arrive();
