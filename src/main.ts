import { Game } from './engine';
import { showEnd } from './ui/end';
import { mountPlay } from './ui/play';
import { setDawn } from './ui/sky';
import { showStart } from './ui/start';
import { loadBest, saveBest } from './ui/storage';
import './ui/styles.css';

const root = document.querySelector<HTMLElement>('#app')!;

function start(): void {
  setDawn(0);
  showStart(root, loadBest(), play);
}

function play(): void {
  setDawn(0);
  const seed = crypto.getRandomValues(new Uint32Array(1))[0]!;
  mountPlay(root, new Game(seed), finish);
}

function finish(game: Game): void {
  const previous = loadBest();
  const isNew = game.score > previous;
  if (isNew) saveBest(game.score);
  showEnd(root, game, { score: Math.max(previous, game.score), isNew }, play);
}

start();
