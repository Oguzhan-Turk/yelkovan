# Kararlar

Her karar "ne" ve "neden" ile yazılır. Yeni karar en alta eklenir.

## 2026-12-28 — İlk oyun: Nöbetçi

- **Ne:** Üç fikirden (Nöbetçi, günlük bulmaca, tek tuşlu refleks) ilk olarak Nöbetçi yapılacak. Günlük bulmaca sıradaki aday.
- **Neden:** Kapsamı bir geceye sığıyor, backend istemiyor, konusu (on-call) zaten bilinen bir alan; mizah ve özgünlük oradan geliyor.

## 2026-12-28 — Model kullanımı

- **Ne:** Ana session Fable 5.2 ile orkestrasyon, karar ve son kontrol yapar. Araştırma, implementasyon ve review Opus 5.6 subagent'larına verilir. Sonnet ve Haiku kullanılmaz.
- **Neden:** Fable'ın token fiyatı Opus'un iki katı (docs'a göre input/output MTok başına 8/40 $ karşı 4/20 $). Opus 5.6 bu ölçekte bir iş için yeterli; kaliteyi daha alt modele düşürmek istenmiyor.
- **Nasıl:** Her `Agent` çağrısında `model: opus` açıkça verilir. Ek olarak `.claude/settings.json` içinde `CLAUDE_CODE_SUBAGENT_MODEL` ile varsayılan sabitlenir (docs'tan alındı, lokalde test edilmedi).
- **Bilinen istisna:** `fork` tipi subagent ana modelde (Fable) kalır; bu yüzden fork kullanılmaz.

## 2026-12-28 — Teknoloji

- **Ne:** Vite + TypeScript, test için Vitest. Render DOM + CSS ile (canvas yok). Framework yok. Yayın GitHub Pages.
- **Neden:**
  - Oyun kart ve buton tabanlı; DOM ile sürükle-bırak, klavye ve erişilebilirlik bedavaya geliyor, canvas'ta hepsini elle yazmak gerekirdi.
  - Oyun mantığı (spawn, süre, budget, puan) UI'dan ayrı saf bir modül olursa Vitest ile test edilebilir; "çalışıyor mu" sorusunun pass/fail cevabı olur.
  - Framework bu boyutta bir oyuna bağımlılık ve bundle yükünden başka bir şey katmaz.
  - GitHub Pages statik site için ücretsiz ve repo ile aynı yerde.

## 2026-12-28 — Oyun mantığı deterministik olacak

- **Ne:** Engine, seed alan bir RNG ve dışarıdan verilen zaman adımı (`tick(dt)`) ile çalışır; `Math.random` ve `Date.now` engine içinde kullanılmaz.
- **Neden:** Testler tekrarlanabilir olur. Ayrıca sıradaki "günlük seed" fikri için kapıyı açık bırakır.
