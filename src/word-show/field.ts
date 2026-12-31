import { h } from '../ui/dom';
import { SANS } from '../ui/team-art/text';
import type { Rect } from '../yarisma/pieces';

/** The one place where a clue is typed. A real field, so that every keyboard and every habit works; it lies on the painted lane. */
export interface Field {
  /** Where in the picture it is, or away. */
  place(at: Rect | null): void;
  write(text: string): void;
  focus(): void;
}
export interface FieldOptions {
  /** From the picture to the window. */
  readonly window: (at: Rect) => Rect & { readonly scale: number };
  /** What is kept of what stands there now. */
  readonly keeps: (raw: string) => string;
  /** `raw`: what stood there before anything was taken out of it. */
  readonly changed: (text: string, raw: string) => void;
  /** A key somewhere on the page: true if it is meant for the field. */
  readonly key: () => boolean;
  readonly enter: () => void;
  readonly touched: () => void;
}

export function createField({ window: at, keeps, changed, key, enter, touched }: FieldOptions): Field {
  const input = h('input', {
    class: 'salon-ipucu', type: 'text', placeholder: 'tek kelime', 'aria-label': 'tek kelime', autocomplete: 'off', autocorrect: 'off', autocapitalize: 'characters', spellcheck: 'false',
    enterkeyhint: 'send', 'data-1p-ignore': '', 'data-lpignore': 'true',
  }) as HTMLInputElement;
  input.style.fontFamily = SANS;
  input.hidden = true;
  document.body.append(input);
  let composing = false;

  function take(): void {
    if (composing) return;
    const raw = input.value;
    const text = keeps(raw);
    if (text !== raw) {
      // The caret stays behind the same letters
      const caret = keeps(raw.slice(0, input.selectionStart ?? raw.length)).length;
      input.value = text;
      input.setSelectionRange(caret, caret);
    }
    size();
    changed(text, raw);
  }
  function size(): void {
    input.style.fontSize = `${Math.min(24, 470 / Math.max(1, input.value.length)) * scale}px`;
  }
  let scale = 1;
  input.addEventListener('input', take);
  input.addEventListener('compositionstart', () => { composing = true; });
  input.addEventListener('compositionend', () => { composing = false; take(); });
  input.addEventListener('pointerdown', touched);
  // Nobody has to click into it: whatever is typed goes there
  addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey && e.key.length !== 1 || !(e.key.length === 1 || ['Backspace', 'Delete', 'Enter', 'Dead', 'Process'].includes(e.key))) return;
    // A window that is open over the stage has the keys to itself
    if (!key() || document.querySelector('dialog[open]')) return;
    if (e.key === 'Enter') { if (!e.isComposing) { e.preventDefault(); if (!e.repeat) enter(); } return; }
    if (document.activeElement !== input) input.focus({ preventScroll: true });
  }, true);
  // A click on the stage does not take the caret away
  addEventListener('mousedown', (e) => { if (!input.hidden && e.target !== input) e.preventDefault(); });

  let was = '';
  return {
    place(rect) {
      const next = rect ? at(rect) : null;
      const now = next ? `${next.x},${next.y},${next.w},${next.h}` : '';
      if (now === was) return;
      const came = was === '';
      was = now;
      input.hidden = !next;
      if (!next) { input.blur(); return; }
      scale = next.scale;
      Object.assign(input.style, { left: `${next.x}px`, top: `${next.y}px`, width: `${next.w}px`, height: `${next.h}px` });
      size();
      if (came) input.focus({ preventScroll: true });
    },
    write(text) {
      if (input.value !== text) input.value = text;
      size();
    },
    focus() { if (!input.hidden) input.focus({ preventScroll: true }); },
  };
}
