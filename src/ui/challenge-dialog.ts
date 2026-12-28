import { MAX_NAME_LENGTH, cleanName } from '../meta/challenge';
import { h } from './dom';
import { copyText } from './storage';

/**
 * Asks for a nickname the first time, then hands over the link. `createLink` gets the
 * cleaned name; `text` is the message that goes with it.
 */
export function openChallengeDialog({ nickname, text, createLink, onNickname }: {
  readonly nickname: string | null;
  readonly text: string;
  readonly createLink: (name: string) => string;
  readonly onNickname: (name: string) => void;
}): void {
  let name = nickname ?? '';
  const dialog = h('dialog', { class: 'sheet', 'aria-label': 'Meydan oku' });
  dialog.addEventListener('close', () => dialog.remove());
  // A click on the backdrop lands on the dialog element itself.
  dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });

  const closeButton = (): HTMLButtonElement => {
    const button = h('button', { type: 'button', class: 'btn btn--quiet' }, 'Kapat');
    button.addEventListener('click', () => dialog.close());
    return button;
  };

  function askName(): void {
    const input = h('input', {
      id: 'nickname', class: 'field', type: 'text', maxlength: String(MAX_NAME_LENGTH),
      autocomplete: 'nickname', placeholder: 'Bir nöbetçi', enterkeyhint: 'done',
    });
    input.value = name;
    const form = h(
      'form',
      { class: 'sheet__body' },
      h('h2', {}, 'Kim meydan okuyor?'),
      h('label', { for: 'nickname' }, 'Takma adın (boş bırakabilirsin)'),
      input,
      h('button', { type: 'submit', class: 'btn btn--primary' }, 'Linki oluştur'),
      closeButton(),
    );
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      name = cleanName(input.value);
      onNickname(name);
      showLink();
    });
    dialog.replaceChildren(form);
    input.focus();
  }

  function showLink(): void {
    const url = createLink(name);
    const message = `${text} ${url}`;
    const field = h('textarea', { class: 'field num', readonly: true, rows: '3', 'aria-label': 'Meydan okuma linki' });
    field.value = url;
    field.addEventListener('focus', () => field.select());

    const status = h('p', { class: 'sheet__status', role: 'status' });
    const copy = h('button', { type: 'button', class: 'btn' }, 'Linki kopyala');
    copy.addEventListener('click', async () => {
      const done = await copyText(message, dialog);
      status.textContent = done ? 'Kopyalandı. Şimdi birine yapıştır.' : 'Kopyalanamadı, linki elle seç.';
      if (!done) field.select();
    });
    const buttons = [copy];
    if (typeof navigator.share === 'function') {
      const share = h('button', { type: 'button', class: 'btn btn--primary' }, 'Linki gönder');
      // Closing the system sheet rejects as well; there is nothing to report then.
      share.addEventListener('click', () => void navigator.share({ text, url }).catch(() => {}));
      buttons.unshift(share);
    } else {
      copy.classList.add('btn--primary');
    }

    const rename = h('button', { type: 'button', class: 'btn btn--quiet' }, `Takma ad: ${name || 'yok'} (değiştir)`);
    rename.addEventListener('click', askName);
    dialog.replaceChildren(
      h(
        'div',
        { class: 'sheet__body' },
        h('h2', {}, 'Link hazır'),
        h('p', {}, 'Açan kişi aynı geceyi oynar ve skorunu seninkiyle karşılaştırır.'),
        field, ...buttons, status, rename, closeButton(),
      ),
    );
    buttons[0]!.focus();
  }

  document.body.append(dialog);
  dialog.showModal();
  if (nickname === null) askName();
  else showLink();
}
