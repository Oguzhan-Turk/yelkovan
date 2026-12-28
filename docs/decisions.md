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

## 2026-12-28 — Son saatlerin dengesi gevşetildi

- **Ne:** 04–07 saatlerinin spawn aralığı 1.9 / 1.7 / 1.5 / 1.3 sn yerine 2.0 / 1.9 / 1.8 / 1.65 sn. Kart süreleri ve 00–03 saatleri aynı.
- **Neden:** İlk değerlerle simülasyonda kart başına 1.4 sn harcayan oyuncu kazanıyor, 1.6 sn harcayan hiç kazanamıyordu. Dokunmatik oyuncu kart başına iki dokunuş yaptığı için bu eşik mobilde oyunu kazanılmaz yapıyordu.
- **Hedef ve sonuç:** %5 hata ve ±%40 değişken karar süresiyle 1.4 sn → %100, 1.8 sn → %49, 2.2 sn → %0 kazanma (1000'er simülasyon).
- **Sınırı:** ±%40 değişkenlik bir varsayım; gerçek oyuncu verisi yok. İlk gerçek oyunculardan sonra yeniden bakılacak (ROADMAP adım 4).

## 2026-12-28 — Review'da doğrulanamayanlar

- Firefox, Safari ve gerçek telefonda test yapılmadı; yalnızca Chromium (masaüstü ve 375px emülasyon).
- GitHub Pages workflow'u hiç çalıştırılmadı. Repo ayarında Pages kaynağı "GitHub Actions" seçilmeli.

## 2026-12-28 — Faz 2: karakterli ofis sahnesi ve üç ekip

- **Ne:** Kart ekranı yerine kuşbakışı bir gece ofisi: oyuncu bir karakteri yürütüp alarm veren istasyona gider. Alarmlar Backend, Frontend ve Mobile ekiplerine yayılır. Rol seçimi (Backendci / Frontendci / Mobilci) eklenir. Tasarım: `docs/game-design-faz-2.md`.
- **Neden:** İlk oynayıştan sonraki geri bildirim: oyun "daha oyun gibi" olmalı, hareket ve karakter içermeli; içerik backend dışındaki geliştiricileri de kapsamalı ve içeriden bilgi gerektirmemeli.
- **Nasıl:** `faz-2` branch'inde geliştirilir. Faz 1 `main`'de oynanabilir halde kalır; Faz 2 beğenilirse main'e alınır.

## 2026-12-28 — Sahne canvas ile çizilecek (önceki "canvas yok" kararını daraltır)

- **Ne:** Oda ve karakter canvas üzerinde kodla çizilir. HUD, alarm paneli, aksiyon butonları ve menüler DOM'da kalır.
- **Neden:** Faz 1'de hareket eden bir şey yoktu, DOM yetiyordu. Her karede yer değiştiren karakter, yanıp sönen istasyonlar ve uçan sayılar için canvas daha basit ve akıcı. Metin ve butonların DOM'da kalması okunabilirliği ve erişilebilirliği korur.
- **Dış asset yok:** görsel dosyası ya da font indirilmez; lisans derdi olmaz, bundle küçük kalır.

## 2026-12-28 — Faz 3: Kapışma (backend'siz sosyal katman)

- **Ne:** Günün Nöbeti (tarihten seed), meydan okuma linki (sonuç URL'nin `#` kısmında), unvan ve rozetler, sentezlenmiş ses, görsel paylaşım kartı, gecede bir zincirleme arıza. Tasarım: `docs/game-design-faz-3.md`.
- **Neden:** İstek, oyunun geri getirmesi, insanları konuşturması ve birbirine karşı oynatması. Engine deterministik olduğu için "aynı seed, aynı gece" sunucu olmadan mümkün; iki kişi aynı nöbeti oynayıp sonucu linkle taşıyabiliyor.
- **Bilinen sınır:** Linkteki skor doğrulanmıyor, kurcalanabilir. Arkadaş arası oyun için kabul edildi; global sıralama gerekirse backend şart (Faz 4 adayı).
- **Canlı çok oyunculu mod neden yok:** Sunucu ve bağlantı yönetimi ister; yayına çıkıp gerçek oyuncu görmeden bu yatırım yapılmayacak.

## 2026-12-28 — Faz 3 inşasında alınan kararlar

- **Günün Nöbeti'ne başlamak resmi hakkı kullanır.** Yarıda bırakılırsa o gün "yarıda kaldı" yazılır, seri yine sayılır, sonraki denemeler antrenmandır. Neden: resmi deneme tur bitince kaydedilirse oyuncu kötü giden turu yenileyip aynı geceyi tekrar oynayabiliyordu.
- **Numaralandırma 28 Aralık 2026 = #1.** Neden: ilk tasarımdaki 29 Aralık başlangıcı, oyunun yazıldığı gece "#0" gösteriyordu.
- **İstasyon doluyken sırası gelen incident atlanır**, ertelenmez. Neden: gecenin senaryosu oyuncudan bağımsız kalsın; iki oyuncu aynı seed'de aynı alarmları görsün.
- **Profil her yazmada depodan yeniden okunur.** Neden: iki sekme açıkken biri diğerinin ilerlemesini siliyordu.
- **Kendi linkini yenmek rozet kazandırmaz.** Tarayıcı ürettiği son 30 linki hatırlar.
- **Denge (zincirleme arıza dahil):** spawn 4 / 3.4 / 2.9 / 2.4 / 2.1 / 1.9 / 1.8 / 1.7 sn; süre 14 / 13.5 / 13 / 11.5 / 10.5 / 9.5 / 9 / 8.5 sn. Simülasyonda 1.2 sn'de okuyan bot %49 kazanıyor; 2.0 sn'de okuyan hiç kazanamıyor ve çoğunlukla 04:00–06:00 arasında bitiyor. Eşik dik; gerçek oyunculardan sonra ayarlanacak.

## 2026-12-28 — Yayın

- **Public repo ve GitHub Pages.** Oğuzhan'ın onayıyla. Neden: meydan okuma linkleri sayfanın kendi adresini kullanıyor; oyun yayınlanmadan link başkasında açılmıyor.
- **Commit'ler GitHub noreply adresiyle.** Push'tan önce yerel geçmişteki yazar adresi noreply'a çevrildi. Neden: hesapta başka public repo yoktu, kişisel adres ilk kez herkese açık olacaktı. Noreply ile commit'ler yine hesaba sayılır ve istenirse sonradan gerçek adrese dönülebilir; tersi geri alınamaz.
- **Frontend ekip rengi pembeden mora (`#b9a2ff`) çekildi.** Neden: pembe, "frontend süs işi" klişesine gönderme gibi okunabilirdi. Mor; backend mavisi, mobile yeşili ve durum renklerinden (amber, kırmızı, yeşil) ayrışıyor.
