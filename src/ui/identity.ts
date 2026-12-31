import { h } from './dom';

/**
 * The name of the game. Its "o" is a small clock at three in the morning, and the minute hand
 * of that clock (the yelkovan) burns. The dial is drawn, so that the hands have room in any
 * font; the letter stays underneath, unseen, to be read and copied. Both share one cell and one
 * baseline, and `ex` gives the size of the letter. The class `is-dark` puts the hand out.
 */
export function wordmark(): HTMLElement {
  return h(
    'h1',
    { class: 'wordmark' },
    h('span', { class: 'visually-hidden' }, 'Yelkovan'),
    h(
      'span',
      { 'aria-hidden': 'true' },
      'Yelk',
      h(
        'span',
        { class: 'wordmark__o' },
        h('span', {}, 'o'),
        h(
          'span',
          { class: 'wordmark__clock' },
          h('i', { class: 'wordmark__dial' }),
          h('i', { class: 'wordmark__hour' }),
          h('i', { class: 'wordmark__hand is-lit' }),
        ),
      ),
      'van',
    ),
  );
}

/** The emblem as a picture for the canvas; null if it cannot be loaded. */
export async function loadMark(): Promise<HTMLImageElement | null> {
  const image = new Image();
  image.src = `${import.meta.env.BASE_URL}favicon.svg`;
  try {
    await image.decode();
    return image;
  } catch {
    return null;
  }
}
