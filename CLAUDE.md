# Nöbetçi

On-call temalı, backend'siz bir tarayıcı oyunu. Tasarım: `docs/game-design.md` (Faz 1 kuralları), `docs/game-design-faz-2.md`, `docs/game-design-faz-3.md`. Kararlar ve nedenleri: `docs/decisions.md`. Plan: `ROADMAP.md`.

## Mevcut durum

- 2026-12-28: yayında. Repo `github.com/Oguzhan-Turk/nobetci` (public), oyun `https://oguzhan-turk.github.io/nobetci/`. `main`'e her push test, build ve Pages deploy çalıştırır (`.github/workflows/deploy.yml`).
- `main` Faz 1-3'ün hepsini içerir (ofis, üç ekip, Günün Nöbeti, meydan okuma linki, unvan, rozet, ses). 189 test yeşil. Yerel `faz-2` branch'i `main` ile aynı yerde kaldı, push edilmedi.
- Bu repoda commit'ler GitHub noreply adresiyle atılır (repo-local `user.email`). Kişisel e-posta public geçmişe girmesin diye; değiştirme.
- Sıradaki adım: ROADMAP adım 6, gerçek oyunculardan sonra denge ayarı.
- Açık: canlı adres Claude'un tarayıcısında açılamadı (site izni), yalnızca deploy'un başarılı olduğu doğrulandı. Gerçek telefon, Safari ve Firefox'ta denenmedi. Sesleri kimse duymadı (yalnızca tetiklendikleri test edildi). 568x320'de rakip göstergesi varken en uzun alarm metinleri 8px'e kadar kırpılabiliyor. Denge simülasyona dayanıyor.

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
