# Nöbetçi

On-call temalı, backend'siz bir tarayıcı oyunu. Tasarım: `docs/game-design.md` (Faz 1 kuralları), `docs/game-design-faz-2.md`, `docs/game-design-faz-3.md`. Kararlar ve nedenleri: `docs/decisions.md`. Plan: `ROADMAP.md`.

## Mevcut durum

- 2026-12-28 gece: Faz 2 (ofis, karakter, üç ekip, roller, kahve) ve Faz 3 (Günün Nöbeti, meydan okuma linki, unvan, rozet, ses, paylaşım kartı, zincirleme arıza) yazıldı. Her faz ayrı bir Opus review'undan geçti, bulgular kapatıldı. 189 test yeşil.
- Hepsi `faz-2` branch'inde. `main` hâlâ Faz 1 (kart oyunu). Oğuzhan Faz 2-3'ü beğenirse `faz-2` main'e alınacak.
- Sıradaki adım: ROADMAP adım 5, yayın. Remote yok; repo adı ve public/private kararı Oğuzhan'da. Meydan okuma linkleri sayfanın kendi adresini kullandığı için oyun yayınlanmadan başkasında açılmaz.
- Açık: gerçek telefon, Safari ve Firefox'ta denenmedi. Sesleri kimse duymadı (yalnızca tetiklendikleri test edildi). 568x320'de rakip göstergesi varken en uzun alarm metinleri 8px'e kadar kırpılabiliyor. Denge simülasyona dayanıyor.

## Doğrulama

```bash
npm test          # Vitest, engine testleri
npm run build     # tsc + vite build
npm run dev       # http://localhost:5173 (Claude preview: 5174)
```

Bir değişiklik, test ve build yeşil olmadan ve tarayıcıda denenmeden bitmiş sayılmaz.

## Çalışma kuralları

- Konuşma Türkçe; kod, commit mesajı ve teknik terimler İngilizce. Oyun içi metinler Türkçe.
- Büyük bir karar alınınca nedeniyle birlikte `docs/decisions.md` dosyasına yazılır.
- Model: ana session orkestrasyon yapar; subagent'lar Opus 5.6 ile çalışır (`model: opus`). Sonnet ve Haiku kullanılmaz. `fork` tipi subagent ana modelde kaldığı için kullanılmaz.
- Günün Nöbeti'ni test için oynama: başlamak o günün resmi hakkını kullanır. Denemeler için "Serbest nöbet".
- Engine (`src/engine/`) saf ve deterministik kalır: `Math.random`, `Date.now` ve DOM erişimi yalnızca UI katmanında.
- Denge değerleri tek bir config nesnesinde durur; koda dağıtılmaz.
- Gerçek şirket, ürün ya da kişi adı oyun metinlerine girmez.
