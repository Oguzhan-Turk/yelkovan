import type { Clue, Owner } from './rules';

/** Boards for a trial, with the clues somebody has thought of beforehand. `tempts`: what a colleague falls for. */
export interface Hint extends Clue { readonly means: readonly string[]; readonly tempts: readonly string[] }
export interface Board { readonly words: Readonly<Record<Owner, readonly string[]>>; readonly hints: readonly Hint[] }
const hint = (word: string, means: readonly string[], tempts: readonly string[]): Hint => ({ word, number: means.length, means, tempts });

export const BOARDS: readonly Board[] = [
  {
    words: {
      ours: ['pilot', 'kanat', 'bulut', 'yıldız', 'bilet', 'tren', 'köprü', 'anahtar', 'kale'],
      theirs: ['dalga', 'fener', 'tuz', 'kuyu', 'çay', 'bal', 'pasta', 'yaprak'],
      none: ['yüzük', 'perde', 'masa', 'ayna', 'gökkuşağı', 'zil', 'kalem'],
      cat: ['gölge'],
    },
    hints: [hint('UÇAK', ['pilot', 'kanat', 'bulut'], ['gökkuşağı']), hint('YOLCULUK', ['tren', 'bilet', 'köprü'], ['dalga']), hint('KAPI', ['anahtar', 'kale'], ['zil', 'perde']), hint('GECE', ['yıldız'], ['fener'])],
  },
  {
    words: {
      ours: ['kaptan', 'hakem', 'kupa', 'çatal', 'kaşık', 'ocak', 'orman', 'dal', 'ayı'],
      theirs: ['arı', 'fil', 'çorap', 'saat', 'gemi', 'liman', 'kar', 'dolap'],
      none: ['top', 'gitar', 'köşe', 'pil', 'sepet', 'harita', 'cam'],
      cat: ['düdük'],
    },
    hints: [hint('MAÇ', ['kaptan', 'hakem', 'kupa'], ['top', 'köşe']), hint('MUTFAK', ['çatal', 'kaşık', 'ocak'], ['dolap']), hint('AĞAÇ', ['orman', 'dal'], ['sepet']), hint('KOVAN', ['ayı'], ['arı'])],
  },
  {
    words: {
      ours: ['aslan', 'palyaço', 'çadır', 'dondurma', 'buz', 'penguen', 'keman', 'davul', 'kare'],
      theirs: ['tahta', 'silgi', 'eşek', 'kova', 'kum', 'bavul', 'vida', 'çekiç'],
      none: ['sahne', 'ayran', 'fil', 'top', 'merdiven', 'kutu', 'şemsiye'],
      cat: ['zar'],
    },
    hints: [hint('SİRK', ['aslan', 'palyaço', 'çadır'], ['fil', 'top']), hint('SOĞUK', ['dondurma', 'buz', 'penguen'], ['ayran']), hint('KONSER', ['keman', 'davul'], ['sahne']), hint('CETVEL', ['kare'], ['tahta'])],
  },
  {
    words: {
      ours: ['yastık', 'düş', 'battaniye', 'kanca', 'sandık', 'papağan', 'fırça', 'macun', 'at'],
      theirs: ['kılıç', 'kalkan', 'kral', 'taht', 'ayna', 'tarak', 'ada', 'martı'],
      none: ['koltuk', 'limon', 'roman', 'huni', 'baca', 'düğme', 'uçurtma'],
      cat: ['mum'],
    },
    hints: [hint('YATAK', ['yastık', 'düş', 'battaniye'], ['koltuk']), hint('KORSAN', ['kanca', 'sandık', 'papağan'], ['ada', 'kılıç']), hint('DİŞ', ['fırça', 'macun'], ['ayna']), hint('SATRANÇ', ['at'], ['kral'])],
  },
  {
    words: {
      ours: ['gelin', 'halay', 'yüzük', 'mektup', 'zarf', 'pul', 'maske', 'kasa', 'şapka'],
      theirs: ['pasta', 'balon', 'tavşan', 'mantar', 'dümen', 'yelken', 'fener', 'baykuş'],
      none: ['zil', 'kürek', 'elma', 'halı', 'robot', 'köşe', 'bıyık'],
      cat: ['ayna'],
    },
    hints: [hint('DÜĞÜN', ['gelin', 'halay', 'yüzük'], ['pasta']), hint('POSTACI', ['mektup', 'zarf', 'pul'], ['zil']), hint('HIRSIZ', ['maske', 'kasa'], ['fener']), hint('SİHİRBAZ', ['şapka'], ['tavşan'])],
  },
  {
    words: {
      ours: ['limon', 'terazi', 'torba', 'piramit', 'deve', 'çöl', 'şimşek', 'rüzgâr', 'çorap'],
      theirs: ['kum', 'havlu', 'şemsiye', 'çizme', 'süpürge', 'sabun', 'sepet', 'karınca'],
      none: ['halı', 'kupa', 'radyo', 'kule', 'dirsek', 'bisiklet', 'masal'],
      cat: ['yılan'],
    },
    hints: [hint('PAZAR', ['limon', 'terazi', 'torba'], ['sepet']), hint('MISIR', ['piramit', 'deve', 'çöl'], ['kum']), hint('FIRTINA', ['şimşek', 'rüzgâr'], ['şemsiye']), hint('AYAK', ['çorap'], ['çizme'])],
  },
];
