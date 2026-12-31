import type { WallNews } from '../team/wall';
import type { Held, TitleId } from '../team/word-titles';
import { atName, inThem, ofName, ofThem, sized } from './suffix';

/** The season's wall: titles and lines as they were approved, word for word (docs/kelime-oyunu.md §11.3, 2026-12-31). */
type Line = (n: number, more: number, name: (n: number) => string) => string;

function time(seconds: number): string {
  const [m, s] = [Math.floor(seconds / 60), seconds % 60];
  return [...(m ? [`${m} dakika`] : []), ...(s || !m ? [`${s} saniye`] : [])].join(' ');
}

export const WORD_TITLES: Readonly<Record<TitleId, { readonly name: string; readonly line: Line }>> = {
  unheard: { name: 'Kafasında Çok Güzeldi', line: (n) => `İpuçlarındaki ${n} kelimeyi kimse bulamadı.` },
  catGuide: { name: 'Kediye Yol Tarifi', line: (n) => `Verdiği ipucuyla kedi ${n} kez uyandı.` },
  exact: { name: 'Tam İsabet', line: (n) => `${n} ipucunda söylediği sayının hepsi bulundu.` },
  safe: { name: 'Garantici', line: (n) => `${n} kez "1" dedi.` },
  lofty: { name: 'Gözü Yükseklerde', line: (n) => `İpuçlarının ortalaması ${String(n).replace('.', ',')}.` },
  thinker: { name: 'Derin Düşünür', line: (n) => `Tek ipucu için ${time(n)} düşündü.` },
  cursed: { name: 'Cam Arkası Laneti', line: (n) => `Anlattığı ${n} oyunun ${ofThem(n)} kayıp.` },
  micLover: { name: 'Mikrofon Müptelası', line: (n) => `Son 10 oyunun ${inThem(n)} anlattı.` },

  catFriend: { name: 'Kedinin Gözdesi', line: (n) => `Kediyi ${n} kez uyandırdı.` },
  ally: { name: 'Gizli Müttefik', line: (n) => `Karşı takıma ${n} kelime açtı.` },
  tourist: { name: 'Kelime Turisti', line: (n) => `Kimsenin olmayan ${n} kelimeyi gezdi.` },
  toldYou: { name: 'Ben Demiştim', line: (n) => `Oku doğru kelimedeyken takım ${n} kez başkasını açtı.` },
  misguide: { name: 'Kötü Rehber', line: (n) => `Peşinden gidilen ${n} oku yanlış çıktı.` },
  restless: { name: 'Kararsız', line: (n) => `Okunu ${n} kez yer değiştirdi.` },
  scorer: { name: 'Golcü', line: (n) => `Oyunu bitiren kelimeyi ${n} kez o açtı.` },
  soSure: { name: 'Kendisi Emindi', line: (n) => `Tek başına yürüdü, ${n} kez yanıldı.` },
  stillRight: { name: 'Haklıydı, Hâlâ Anlatıyor', line: (n) => `Tek başına ${n} kez haklı çıktı.` },
  traffic: { name: 'Trafik Müdürü', line: (n) => `Yürüyen ${n} arkadaşını durdurdu.` },
  lastSecond: { name: 'Son Saniyeci', line: (n) => `Son üç saniyede ${n} doğru kart açtı.` },
  eaten: { name: 'Süreyi Yiyen', line: (n) => `${n} turu ipucu veremeden bitirdi.` },

  unbeaten: { name: 'Şimdilik Yenilmez', line: (n) => `Üst üste ${n} galibiyet.` },
  badWeather: { name: 'Hava Muhalefeti', line: (n) => `Üst üste ${n} kayıp.` },
  streakKiller: { name: 'Seri Katili', line: (n, whose, name) => `${ofName(name(whose))} ${sized(n)} serisini bitirdi.` },
  almost: { name: 'Az Kalsın', line: (n) => `${n} oyunu tek kelime kala kaybetti.` },

  golden: { name: 'Altın İkili', line: (n, games) => `Birlikte ${games} oyunda ${n} galibiyet.` },
  apart: { name: 'Ayrı Masa Lütfen', line: (n) => `${n} oyunda birlikte sıfır galibiyet.` },
  telepathy: { name: 'Telepati Şüphesi', line: (n) => `Biri anlatınca öbürünün ilk oku ${n} kez doğru.` },
  translator: { name: 'Tercüman Lazım', line: (n) => `Biri anlatınca öbürü ${n} kez karşı takıma açtı.` },

  coffee: { name: 'Makine Yağı', line: (n) => `${n} kahve içti.` },
  gossip: { name: 'Dedikodu Mağduru', line: (n) => `${n} kez boş yere suçlandı.` },
};

export const titleLine = ({ title, value, more }: Held, name: (n: number) => string): string => WORD_TITLES[title].line(value, more ?? 0, name);

const REACHED: Readonly<Record<number, string>> = { 3: 'üçledi', 5: 'beşledi' };
/** The one line on the sign when a game is over. */
export function newsLine(news: WallNews, name: (n: number) => string): string {
  if (news.t === 'ended') return `${ofName(name(news.n))} serisi bitti: ${news.streak}.`;
  if (news.t === 'reached') return `${name(news.n)} ${REACHED[news.streak]}.`;
  const names = news.held.who.map(name);
  return `${WORD_TITLES[news.held.title].name} artık ${[...names.slice(0, -1), atName(names.at(-1)!)].join(' ile ')}.`;
}
