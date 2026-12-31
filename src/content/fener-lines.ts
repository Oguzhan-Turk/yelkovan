/**
 * Chain failures of "Yelkovan Feneri": one small story told from three stations, written as
 * `Station name | text with [the clue]`. What the stations say on their own is in voice-island.ts.
 *
 * The clue gives the action away in everyday words:
 *   restart  – stuck, frozen, silent, choked, not answering
 *   rollback – wrong since something was changed TODAY
 *   scale    – more fog, boats or waves than usual; it is not enough
 *   ignore   – a gull, the wind, the cat, fishermen chatting; nothing is wrong
 * Only rollback lines mention today or anything new.
 */

export type FenerStationId = 'fener' | 'duduk' | 'jenerator' | 'pompa' | 'telsiz' | 'iskele';
export type FenerAction = 'restart' | 'rollback' | 'scale' | 'ignore';

export interface FenerChain {
  readonly title: string;
  readonly parts: readonly { readonly station: FenerStationId; readonly action: FenerAction; readonly line: string }[];
}

/** One small story told from three stations. */
export const FENER_CHAINS: readonly FenerChain[] = [
  {
    title: 'Balıkçı filosu dönüyor',
    parts: [
      { station: 'fener', action: 'scale', line: 'Fener | [Yirmi tekne birden dönüyor], bu ışık hepsine uzanmıyor.' },
      { station: 'telsiz', action: 'ignore', line: 'Telsiz | Filo neşeli, [kanalda türkü var]. Kimse yardım istemiyor.' },
      { station: 'iskele', action: 'rollback', line: 'İskele | [Gündüz taktığın yeni halatlar] kısa, dönen tekne bağlanamıyor.' },
    ],
  },
  {
    title: 'Yıldırım düştü',
    parts: [
      { station: 'fener', action: 'restart', line: 'Fener | Yıldırım düştü, [mercek olduğu yerde dondu].' },
      { station: 'telsiz', action: 'restart', line: 'Telsiz | Şimşekle birlikte [hoparlör sustu]. Işığı yanıyor, ses yok.' },
      { station: 'duduk', action: 'ignore', line: 'Sis Düdüğü | Kalın bir ses geldi. [Gök gürültüsü], düdük sağlam.' },
    ],
  },
  {
    title: 'Erzak teknesi gecikti',
    parts: [
      { station: 'telsiz', action: 'scale', line: 'Telsiz | Erzak teknesi çok açıkta, [sinyal o kadar uzağa yetmiyor].' },
      { station: 'jenerator', action: 'rollback', line: 'Jeneratör | [Öğlen öbür bidondaki yakıta geçtiğinden beri] tekliyor. Asıl depo dolu.' },
      { station: 'iskele', action: 'ignore', line: 'İskele | Gıcırtıyı tekne sandın. [Rüzgârmış], iskele boş.' },
    ],
  },
  {
    title: 'Sis bir anda indi',
    parts: [
      { station: 'duduk', action: 'scale', line: 'Sis Düdüğü | Sis bir anda indi, [düdüğün sesi tekneye yetmiyor].' },
      { station: 'iskele', action: 'restart', line: 'İskele | Tekne sisten çıktı, iskele lambası [takıldı], yanmıyor.' },
      { station: 'telsiz', action: 'ignore', line: 'Telsiz | «Burnumu göremiyorum!» [Kaptan şakalaşıyor], çoktan demir atmış.' },
    ],
  },
  {
    title: 'Deniz kilere girdi',
    parts: [
      { station: 'iskele', action: 'rollback', line: 'İskele | Dalga içeri geçiyor. [Siperliği bugün söktün], dün tutuyordu.' },
      { station: 'pompa', action: 'scale', line: 'Pompa | [Su kilerin üçüncü basamağında], tek pompa yetişemiyor.' },
      { station: 'jenerator', action: 'restart', line: 'Jeneratör | Motor nem kaptı, [öksürüp sustu].' },
    ],
  },
  {
    title: 'Pusula ortada yok',
    parts: [
      { station: 'pompa', action: 'ignore', line: 'Pompa | Sarnıçtan miyavlama geldi. [Yankıymış], Pusula orada değil.' },
      { station: 'duduk', action: 'rollback', line: 'Sis Düdüğü | Kedi sesten kaçmış. [Öğlen yaptığın ayardan beri] düdük çok tiz.' },
      { station: 'fener', action: 'restart', line: 'Fener | Pusula kulede çıktı. Yanındaki mercek [takılmış], dönmüyor.' },
    ],
  },
];
