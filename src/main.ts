import { TEAMS, World, summarizeRun, type Team } from './engine';
import { decodeChallenge, type Challenge } from './meta/challenge';
import { dayNumber } from './meta/daily';
import {
  beginShift, challengeSetup, dailySetup, finishShift, rememberLink, serializeProfile,
  type Profile, type ShiftSetup, type StartedShift,
} from './meta/profile';
import { ignoreOngoingPress } from './ui/dom';
import { showEnd } from './ui/end';
import { mountPlay } from './ui/play';
import { setDawn } from './ui/sky';
import { createSound } from './ui/sound';
import { showStart, showWelcome } from './ui/start';
import { createProfileStore, touchesProfile } from './ui/storage';
import './ui/styles.css';

const root = document.querySelector<HTMLElement>('#app')!;
const store = createProfileStore(() => localStorage);
const sound = createSound(window, document, () => new AudioContext(), store.load().muted);
/** Stops whatever the current screen keeps running outside its own elements. */
let leave = (): void => {};
/** Draws the current screen again with fresh data; only menus can do that. */
let refresh = (): void => {};

const today = (): number => dayNumber(Date.now());
const randomSeed = (): number => crypto.getRandomValues(new Uint32Array(1))[0]!;
const freeSetup = (): ShiftSetup => ({ seed: randomSeed(), day: null, today: today(), rival: null });

/** Clears the previous screen, including a dialog that may still be open on top of it. */
function enter(): void {
  leave();
  leave = () => {};
  refresh = () => {};
  document.querySelector('dialog')?.remove();
  window.scrollTo(0, 0);
}

/** Decides the first screen from the link the page was opened with. */
function route(): void {
  const decoded = decodeChallenge(location.hash);
  if (decoded.status === 'ok') welcome(decoded.challenge);
  else if (decoded.status === 'version') home('Bu meydan okuma linki oyunun başka bir sürümünden. Yenisini iste.');
  else if (decoded.status === 'broken') home('Meydan okuma linki yolda zarar görmüş. Tekrar göndermesini iste.');
  else home();
}

/** Shows a menu, and draws it again when the profile or the day changed under it. */
function showMenu(draw: (profile: Profile, day: number) => void): void {
  enter();
  setDawn(0);
  const listeners = new AbortController();
  ignoreOngoingPress(listeners.signal);
  leave = () => listeners.abort();

  let drawn = '';
  refresh = () => {
    const profile = store.load();
    const day = today();
    const state = `${day} ${serializeProfile(profile)}`;
    if (state === drawn) return;
    drawn = state;
    // Keep the role that is picked on screen but not played yet.
    const picked = root.querySelector<HTMLInputElement>('.start [name=role]:checked, .welcome [name=role]:checked');
    draw({ ...profile, role: TEAMS.find((t) => t === picked?.value) ?? profile.role }, day);
  };
  root.replaceChildren();
  refresh();
}

function home(notice = ''): void {
  // The challenge is over or unreadable: a reload should not bring it back.
  if (location.hash) history.replaceState(null, '', location.pathname + location.search);
  showMenu((profile, day) =>
    showStart(root, { profile, today: day, notice }, {
      onDaily: (role) => play(dailySetup(today()), role),
      onFree: (role) => play(freeSetup(), role),
    }),
  );
}

function welcome(rival: Challenge): void {
  showMenu((profile, day) =>
    showWelcome(root, { rival, profile, today: day }, {
      onAccept: (role) => play(challengeSetup(rival, today()), role),
      onHome: () => home(),
    }),
  );
}

function play(setup: ShiftSetup, role: Team): void {
  enter();
  setDawn(0);
  const { profile, shift } = beginShift(store.load(), setup, role);
  store.update(() => profile);
  sound.setMuted(profile.muted);
  leave = mountPlay(root, new World(setup.seed, role), {
    rival: setup.rival,
    sound,
    muted: profile.muted,
    onMuted: (muted) => {
      sound.setMuted(muted);
      store.update((current) => ({ ...current, muted }));
    },
    onEnd: (world) => finish(world, shift),
  });
}

function finish(world: World, shift: StartedShift): void {
  enter();
  const run = summarizeRun(world);
  const result = finishShift(store.load(), run, shift);
  store.update(() => result.profile);
  leave = showEnd(root, { run, shift, result }, {
    onRestart: () => play(shift.day === null && !shift.rival ? freeSetup() : { ...shift, today: today() }, run.role),
    onHome: () => home(),
    onNickname: (nickname) => store.update((current) => ({ ...current, nickname })),
    onLink: (challenge) => store.update((current) => rememberLink(current, challenge)),
  });
}

window.addEventListener('hashchange', route);
// Another tab played, or the day turned while this one was in the background.
window.addEventListener('storage', (e) => { if (touchesProfile(e)) refresh(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
route();
