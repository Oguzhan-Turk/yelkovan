/**
 * The tools a floor can win in the morning, and the floor's streak (docs/game-design-faz-12.md
 * §8, §9). Final wording by the main session; whoever wires it up does not rewrite it. The
 * names are labels on the things themselves; nothing here is an instruction shown during play.
 */
export const TEAM_TOOLS = {
  megaphone: { name: 'Megafon' },
  fuse: { name: 'Yedek sigorta' },
  thermos: { name: 'Termos' },
  lock: { name: 'Kilit' },
  chair: { name: 'Tekerlekli sandalye' },
  clock: { name: 'Ağır saat' },
  /** What an alarm asks for. */
  spare: { name: 'Yedek parça' },
  toner: { name: 'Toner' },
  cable: { name: 'Doğru kablo' },
  /** In the gazette and the morning's count. {ad} a nickname, {alet} a tool's name, {n} a number. */
  gazette: {
    chosen: { head: 'Kat kararını verdi', text: '{n}. kat bu sabah şunu seçti: {alet}. Tartışma kısa sürdü.' },
    stolen: { head: 'Bir alet yer değiştirdi', text: '{alet} artık başka bir katta. Eski sahipleri durumu değerlendiriyor.' },
    chair: { head: 'Koridorda hız rekoru', text: '{ad} tekerlekli sandalyeyle duvara {n} kez çarptı.' },
  },
  /** A full cup, and the line for somebody who is handed one. */
  coffee: { name: 'Kahve', brought: '{ad} sana kahve getirdi.' },
} as const;
