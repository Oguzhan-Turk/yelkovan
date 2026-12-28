# Nöbetçi

Gece nöbetindesin, ofis sana kalmış. Alarm çalan istasyona koş, metni oku, doğru aksiyonu seç: Restart, Rollback, Scale ya da Ignore. Uptime %99.000'un altına düşerse nöbet biter.

**Oyna:** https://oguzhan-turk.github.io/nobetci/

- Üç ekip: Backend, Frontend, Mobile. Kendi ekibini seç, onun ipuçları bütün gece vurgulu görünür.
- Günün Nöbeti: herkese aynı gece, günde tek resmi hak.
- Meydan okuma linki: sonucunu bir arkadaşına gönder, aynı geceyi sana karşı oynasın.
- Klavye (WASD / ok tuşları, 1–4) ya da dokunmatik.

Hesap, sunucu ya da takip yok; ilerleme yalnızca tarayıcında saklanır.

## Geliştirme

```bash
npm install
npm run dev     # http://localhost:5173
npm test
npm run build
```

Vite + TypeScript, framework yok. Oyun motoru (`src/engine/`) saf ve deterministik; sahne canvas üzerine kodla çizilir. Tasarım ve kararlar `docs/` altında.
