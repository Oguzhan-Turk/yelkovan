/** The announcer, deadpan, after a wrong card. They hold the place: the real ones are still to be written. */
export const LINES = {
  alone: ['Yarışmacımız bunu tek başına yaptı.', 'Kendisi emindi.'],
  /** As `alone`, where there is a team to have warned them and somebody else to have been warned about. */
  warned: 'Takımı uyarmıştı. Kayıtlarda var.',
  none: ['Stüdyoda kısa bir sessizlik.', 'Güzel kelime. Kimsenin değil.', 'Jüri not almadı.'],
  theirs: ['Karşı takım teşekkür ediyor.', 'Bu puanı onlara siz verdiniz.'],
  /** For the team a mistake of the others has helped, and for those who only watch. */
  gift: ['Karşı takımdan küçük bir hediye.', 'Puan geldi. Siz bir şey yapmadınız.'],
  owls: 'Puan karşı kuleye gitti.',
  rivalWrong: ['Karşı takım da şaşırabiliyor.', 'Onlar da insan.', 'Bunu biz istemedik.'],
  cat: 'YAYINA KISA BİR ARA',
  won: 'KAZANDINIZ',
  lost: 'KAZANAN: KARŞI TAKIM',
  again: 'Bir el daha',
} as const;
