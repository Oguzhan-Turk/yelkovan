import { World, type Team } from './engine';
import { showEnd } from './ui/end';
import { mountPlay } from './ui/play';
import { setDawn } from './ui/sky';
import { showStart } from './ui/start';
import { loadBest, loadRole, saveBest, saveRole } from './ui/storage';
import './ui/styles.css';

const root = document.querySelector<HTMLElement>('#app')!;

function start(): void {
  setDawn(0);
  showStart(root, { best: loadBest(), role: loadRole() }, (role) => {
    saveRole(role);
    play(role);
  });
}

function play(role: Team): void {
  setDawn(0);
  const seed = crypto.getRandomValues(new Uint32Array(1))[0]!;
  mountPlay(root, new World(seed, role), finish);
}

function finish(world: World): void {
  const { score } = world.game;
  const previous = loadBest();
  const isNew = score > previous;
  if (isNew) saveBest(score);
  showEnd(
    root,
    world,
    { score: Math.max(previous, score), isNew },
    { onRestart: () => play(world.role), onChangeRole: start },
  );
}

start();
