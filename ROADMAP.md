# Yol Haritası

Hedef: Nöbetçi'yi 29 Aralık 2026 sabahına kadar canlıya almak.

## Araştırmadan çıkan çalışma kuralları

Kaynak: Anthropic'in resmi dokümanları (platform.claude.com ve code.claude.com), 28 Aralık 2026'da okundu.
Üçüncü taraf kaynak kullanılmadı. Lokal test edilmeyenler ayrıca işaretli.

| # | Bulgu | Bu projede uygulaması |
|---|-------|-----------------------|
| 1 | Resmi öneri: önce Opus ile başla, yetmezse Fable'a çık. Opus 5.6 yayımlanan bazı kod benchmark'larında Fable 5.2'nin önünde ve fiyatı yarısı (4/20 $ karşı 8/40 $, MTok). | Kod, araştırma ve review Opus 5.6'da. Fable yalnızca plan, karar ve son kontrol için. |
| 2 | Delegasyon ölçümlerde iki durumda kazanıyor: uzun kuyruklu rutin iş ve tek context'e sığmayan iş. Birbirine bağımlı adımlarda tek model daha iyi. | Oyunun tamamını tek bir Opus implementer yazar; işi yapay olarak paralel parçalara bölmüyoruz. |
| 3 | Subagent konuşmayı görmez; ne bilecekse brief'te ya da repodaki dosyada olmalı. | Tasarım `docs/game-design.md`, kararlar `docs/decisions.md` içinde. Brief bu dosyalara işaret eder. |
| 4 | Yeni modeller katı kuralları harfiyen uygular; "asla" mutlak sayılır. Opus başka agent'tan gelen uyarıyı kural sanıp işi yarım bırakabilir. | Brief'lerde yasak listesi yerine amaç ve neden yazılır. Uyarılar "şu yüzden şuna dikkat" biçiminde verilir. |
| 5 | Modele pass/fail bir kontrol ver, kanıt iste; ilerleme iddialarını tool çıktısıyla karşılaştır. Önce test yaz. | Engine için test-first. "Bitti" demek: `npm test` ve `npm run build` yeşil, çıktısı raporda. Sonra tarayıcıda elle doğrulama. |
| 6 | Review'u temiz context'li ayrı bir agent yapsın. | Implementer bitince ayrı bir Opus reviewer yalnızca doğruluk hatalarına bakar (stil değil). |
| 7 | Opus 5.6 istenmedikçe görseli sade tutar. | Brief'te görsel kalite açıkça istenir. |
| 8 | Fable düşük effort'ta işi erken bırakabilir. | Her adımın "bitti" tanımı yazılı; ana session adım bitmeden durmaz. |
| 9 | CLAUDE.md 200 satırın altında kalsın: doğrulama komutları, tuzaklar, repoda görünmeyen kararlar. | `CLAUDE.md` kısa tutulur, mimari anlatımı içermez. |
| 10 | Subagent modeli: çağrıdaki `model` > agent tanımı > `CLAUDE_CODE_SUBAGENT_MODEL` > ana model. | Her çağrıda `model: opus`. Ayrıca `.claude/settings.json` ile sabitlendi (lokal test edilmedi). |

Bulunamayanlar: Fable 5.2'nin Opus 5.6'yı yönettiği bir ölçüm yok. Resmi bir subagent brief şablonu yok.

## Adımlar

- [x] **0. Hazırlık** — araştırma, oyun tasarımı, kararlar, repo iskeleti.
- [x] **1. İnşa (Opus)** — Vite + TS iskeleti, test-first engine, UI, alarm metinleri.
      Bitti: `npm test` ve `npm run build` yeşil.
- [x] **2. Doğrulama** — tarayıcıda masaüstü ve mobil genişlikte baştan sona bir tur; temiz context'li Opus review.
      Bitti: oyun başlıyor, kazanılıyor, kaybediliyor, skor kopyalanıyor; review bulguları kapatıldı.
- [x] **3. Faz 2: Ofis** (`faz-2` branch) — karakter, hareket, üç ekip, rol seçimi, kahve. Tasarım: `docs/game-design-faz-2.md`.
      Bitti: test ve build yeşil, masaüstü ve mobil genişlikte tam tur oynanıyor, review bulguları kapalı.
- [x] **4. Faz 3: Kapışma** — Günün Nöbeti, meydan okuma linki, unvan ve rozetler, ses, paylaşım kartı, zincirleme arıza. Tasarım: `docs/game-design-faz-3.md`.
      Bitti: aynı ölçüt; ayrıca bir meydan okuma linki ikinci bir tarayıcı profilinde açılıp oynanıyor.
- [x] **5. Yayın** — 2026-12-28: public repo `Oguzhan-Turk/nobetci`, Pages `https://oguzhan-turk.github.io/nobetci/`. İlk deploy yeşil.
      Bitti: link telefonda açılıyor.
- [ ] **6. Denge ayarı** — birkaç gerçek oyuncudan sonra spawn ve süre değerleri.
- [ ] **7. Faz 4 adayları** — canlı çok oyunculu mod, global leaderboard (backend ister), İngilizce. Gerçek oyuncu görmeden başlanmaz.

## Sonraki oyunlar

- Günlük bulmaca (Oğuzhan'ın fikri var; Nöbetçi yayına çıkınca konuşulacak). Not: Nöbetçi'nin Faz 3'ü "günlük seed" fikrini kendi içinde kullanıyor.
- Tek tuşlu refleks oyunu.
