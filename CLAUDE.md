# Nöbetçi

On-call temalı, backend'siz bir tarayıcı oyunu. Tasarım: `docs/game-design.md`. Kararlar ve nedenleri: `docs/decisions.md`. Plan: `ROADMAP.md`.

## Mevcut durum

- 2026-12-28: Hazırlık bitti (araştırma, tasarım, kararlar). Sıradaki adım: ROADMAP adım 1, inşa.

## Doğrulama

```bash
npm test          # Vitest, engine testleri
npm run build     # tsc + vite build
npm run dev       # http://localhost:5173
```

Bir değişiklik, test ve build yeşil olmadan ve tarayıcıda denenmeden bitmiş sayılmaz.

## Çalışma kuralları

- Konuşma Türkçe; kod, commit mesajı ve teknik terimler İngilizce. Oyun içi metinler Türkçe.
- Büyük bir karar alınınca nedeniyle birlikte `docs/decisions.md` dosyasına yazılır.
- Model: ana session orkestrasyon yapar; subagent'lar Opus 5.6 ile çalışır (`model: opus`). Sonnet ve Haiku kullanılmaz. `fork` tipi subagent ana modelde kaldığı için kullanılmaz.
- Engine (`src/engine/`) saf ve deterministik kalır: `Math.random`, `Date.now` ve DOM erişimi yalnızca UI katmanında.
- Denge değerleri tek bir config nesnesinde durur; koda dağıtılmaz.
- Gerçek şirket, ürün ya da kişi adı oyun metinlerine girmez.
