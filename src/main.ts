import { World, summarizeRun, type Team } from './engine';
import { decodeChallenge, type Challenge } from './meta/challenge';
import { dayNumber } from './meta/daily';
import { challengeSetup, dailySetup, finishShift, type Profile, type ShiftSetup } from './meta/profile';
import { showEnd } from './ui/end';
import { mountPlay } from './ui/play';
import { setDawn } from './ui/sky';
import { createSound } from './ui/sound';
import { showStart, showWelcome } from './ui/start';
import { loadProfile, saveProfile } from './ui/storage';
import './ui/styles.css';

const root = document.querySelector<HTMLElement>('#app')!;
let profile = loadProfile();
const sound = createSound(window, () => new AudioContext(), profile.muted);
/** Stops whatever the current screen keeps running outside its own elements. */
let leave = (): void => {};

function update(change: Partial<Profile>): void {
  profile = { ...profile, ...change };
  saveProfile(profile);
}

const today = (): number => Math.max(0, dayNumber(Date.now()));
const randomSeed = (): number => crypto.getRandomValues(new Uint32Array(1))[0]!;
const freeSetup = (): ShiftSetup => ({ seed: randomSeed(), day: null, today: today(), rival: null });

/** Clears the previous screen, including a dialog that may still be open on top of it. */
function enter(): void {
  leave();
  leave = () => {};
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

function home(notice = ''): void {
  enter();
  // The challenge is over or unreadable: a reload should not bring it back.
  if (location.hash) history.replaceState(null, '', location.pathname + location.search);
  setDawn(0);
  showStart(root, { profile, today: today(), notice }, {
    onDaily: (role) => play(dailySetup(today()), role),
    onFree: (role) => play(freeSetup(), role),
  });
}

function welcome(rival: Challenge): void {
  enter();
  setDawn(0);
  showWelcome(root, { rival, profile, today: today() }, {
    onAccept: (role) => play(challengeSetup(rival, today()), role),
    onHome: () => home(),
  });
}

function play(setup: ShiftSetup, role: Team): void {
  enter();
  setDawn(0);
  update({ role });
  leave = mountPlay(root, new World(setup.seed, role), {
    rival: setup.rival,
    sound,
    muted: profile.muted,
    onMuted: (muted) => {
      sound.setMuted(muted);
      update({ muted });
    },
    onEnd: (world) => finish(world, setup),
  });
}

function finish(world: World, setup: ShiftSetup): void {
  enter();
  const run = summarizeRun(world);
  const result = finishShift(profile, run, setup);
  update(result.profile);
  leave = showEnd(root, { run, setup, result }, {
    onRestart: () => play(setup.day === null && !setup.rival ? freeSetup() : { ...setup, today: today() }, run.role),
    onHome: () => home(),
    onNickname: (nickname) => update({ nickname }),
  });
}

window.addEventListener('hashchange', route);
route();
