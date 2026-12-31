import { MAX_NAME_LENGTH, cleanName } from '../../meta/challenge';
import { h } from '../dom';
import { FULL, onVignette, showVignette } from '../parts';
import { OFFICE_ART } from '../scene/office';
import { wardrobeDoor, type Closet } from '../wardrobe';

export interface JoinChoice {
  readonly name: string;
  readonly watch: boolean;
}

/** Before the door: who is coming, and as what. */
export function createJoinView({ opening, name, closet, onJoin, onBack }: {
  /** Opens a new building instead of entering one. */
  readonly opening: boolean;
  readonly name: string;
  readonly closet: Closet;
  readonly onJoin: (choice: JoinChoice) => void;
  readonly onBack: () => void;
}) {
  const input = h('input', {
    id: 'team-name', class: 'field', type: 'text', maxlength: String(MAX_NAME_LENGTH), autocomplete: 'nickname', placeholder: 'Ekibin seni tanısın', enterkeyhint: 'go',
  });
  input.value = name;
  const watch = h('input', { type: 'checkbox', class: 'switch__box' });
  const go = h('button', { type: 'submit', class: 'gbtn gbtn--primary gbtn--big' }, opening ? 'Binayı aç' : 'İçeri gir');
  const back = h('button', { type: 'button', class: 'gbtn gbtn--quiet' }, 'Ana ekrana dön');
  back.addEventListener('click', onBack);
  const status = h('p', { class: 'slip', role: 'status', hidden: true });
  const heading = h('h1', { tabindex: '-1' }, opening ? 'Ekip Gecesi' : 'Ekip Gecesi’ne davetlisin');
  const night = h('canvas', { class: 'join__night', 'aria-hidden': 'true' });
  /** Whoever changes their clothes sees them on the roof outside. */
  const paint = showVignette(night, OFFICE_ART, () => closet.owner(), 0.1, FULL);
  const wardrobe = wardrobeDoor(closet, { onChange: paint, withMirror: true });
  const form = h(
    'form',
    { class: 'plate join__form' },
    h('p', { class: 'join__about' }, opening
      ? 'Bir gece vakti ofis binası, her ekip bir kat. Binayı aç, linki toplantı sohbetine at; gelen herkes aynı lobide buluşur. Bir tur 10 dakika kadar.'
      : 'Herkes aynı binada, aynı gecede. Adını yaz, lobide buluşun.'),
    status,
    h('div', { class: 'join__name' }, h('label', { for: 'team-name' }, 'Takma adın'), input),
    wardrobe.el,
    ...(opening ? [] : [h('label', { class: 'switch' }, watch, h('span', {}, h('strong', {}, 'Sadece izleyeceğim')))]),
    h('div', { class: 'join__cta' }, go, back),
  );
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (go.disabled) return;
    onJoin({ name: cleanName(input.value), watch: watch.checked });
  });
  const el = h('main', { class: 'join' }, night, h('header', { class: 'sign join__sign' }, heading), form);
  // Whoever presses themselves out there means their face, like on the small picture in the form
  const isOnMe = (e: MouseEvent): boolean => {
    if (e.target !== el && e.target !== night) return false;
    const { x, up } = onVignette(night, FULL, e);
    return Math.abs(x - 24) < 6.5 && up > 3 && up < 26;
  };
  el.addEventListener('click', (e) => { if (isOnMe(e)) wardrobe.toMirror(); });
  el.addEventListener('mousemove', (e) => { el.style.cursor = isOnMe(e) ? 'pointer' : ''; });

  return {
    el,
    focus: () => (name ? heading : input).focus({ preventScroll: true }),
    busy(on: boolean): void {
      go.disabled = on;
      go.textContent = on ? 'Kapı açılıyor…' : opening ? 'Binayı aç' : 'İçeri gir';
    },
    say(text: string): void {
      status.textContent = text;
      status.hidden = text === '';
    },
  };
}
