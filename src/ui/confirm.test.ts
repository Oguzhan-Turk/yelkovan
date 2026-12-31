import { expect, it } from 'vitest';
import dialog from './confirm.ts?raw';

/** Every place in the team rooms that builds a yellow button in one line. */
const files: Record<string, string> = import.meta.glob('./team/*.ts', { query: '?raw', import: 'default', eager: true });
const sources = Object.entries(files).filter(([f]) => !f.endsWith('.test.ts')).map(([f, text]) => [f.replace('./team/', ''), text] as const);

it('yellow is the way on: it never says close, never mind, forget or leave', () => {
  for (const [file, text] of sources) for (const line of text.split('\n')) if (line.includes('gbtn--primary') && !line.includes('gbtn--${')) expect(/'(Kapat|Vazgeç|Çık|Bitir|Sil)'|forget\(\)/.test(line), `${file}: ${line.trim().slice(0, 120)}`).toBe(false);
});

it('backing out of a question is quiet unless it means to stay and play', () => {
  expect(dialog).toContain("main === 'no' ? 'primary' : 'quiet'");
  // Whoever ends or leaves a game is offered to go on with it
  for (const [file, word] of [['play-view.ts', 'GUIDE.host.endYes'], ['index.ts', "yes: 'Çık'"]] as const) {
    const line = sources.find(([f]) => f === file)![1].split('\n').find((l) => l.includes(word))!;
    expect(line).toContain("main: 'no'");
  }
});
