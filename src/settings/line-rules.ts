/** What alarm lines may say, and only where. Shared by the tests of every set of lines. */

/** Words nobody outside a software team should have to know (phase 4 design, section 3). */
const JARGON = [
  // Whole words that would hide inside innocent Turkish ones: "yapıyor", "program"
  /(?<!\p{L})(cpu|ram|pid|api|sla)(?!\p{L})/iu,
  /(?<!\p{L})(deploy|release|roll-?back|restart|scale|process|thread|cache|staging|flaky|memory leak|deadlock|garbage collector|time-?out|latency|endpoint|incident)/iu,
  // Codes like 404 and 500, but not "400 bin kişi" or "400 kez"
  /(?<![\d.])[45]\d\d(?!\d|\s+(bin|milyon|kez))/,
  // Version numbers
  /(?<!\p{L})v\d|\d+\.\d+\.\d+/iu,
];
export const jargonIn = (texts: readonly string[]): string[] => texts.filter((t) => JARGON.some((j) => j.test(t)));

/** Something is new: only where taking it back is right. */
export const CHANGE = /sürüm|güncelle|düzeltme|yenilen|değişen|eklenen|yeni (tasarım|şablon|giriş|öneri|taksit)/i;
/** Only a rehearsal: only where nothing has to be done. */
export const TEST = /test|deneme|sınır|kendi kendine öten|prova/i;
/** When something was changed; a rollback has to say so. */
export const LATELY = /bugün|bu akşam|akşam|bu gece|yeni|sürüm|güncelleme|düzeltme|aynı ayar/i;
/** The grammar of "since a change". */
export const SINCE = /(?<!\p{L})(\p{L}*[dt][ea]n beri|bugün|bu akşam|akşamki|yeni|güncelle)/iu;
/** The keeper changes things by day and is alone with them at night; nobody works in the office by day. */
export const BY_DAY = /(?<!\p{L})(sabah|öğlen|gündüz)/iu;
/** The key says "Kasa aç": whoever reads "kasa" in an alarm will press it. */
export const KASA = /(?<!\p{L})kasa/iu;
