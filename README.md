<p align="center"><img src="public/favicon.svg" width="112" height="112" alt="Karanlık bir binada yanan tek pencere"></p>

<h1 align="center">Yelkovan</h1>

Yelkovan, bir ekip için tarayıcıda oynanan bir oyun: gece uyumayan bir kasaba. Kasabadaki plazada iş arkadaşları birlikte oynar (Ekip Gecesi ve kelime oyunu Gizli Özne); evde ise tek başına oynanır. Ekip oyunları `server/` içindeki oda sunucusunu ister; tek kişilik oyunlar hiçbir sunucuya bağlanmaz.

**Oyna:** https://oguzhan-turk.github.io/yelkovan/

## Yerelde çalıştırmak

```bash
npm install
npm run dev       # http://localhost:5173
npm test          # hızlı testler
npm run test:sim  # yalnızca botlarla oynanan uzun simülasyonlar
npm run test:all  # hepsi
npm run build     # tip kontrolü ve üretim paketi (dist/)
npm run preview   # üretim paketini yerelde aç
```

### Ekip oyunlarını denemek

Ekip oyunları bir oda sunucusu ister; yerelde hesap gerekmez.

```bash
cd server && npm install && npm run dev   # http://localhost:8788
npm run dev                               # ikinci terminalde, proje klasöründe
```

http://localhost:5173 adresinde plazadan bir bina aç, linki ikinci bir pencereye yapıştır. Ekip Gecesi için iki oyuncu yeter.

Yayında sunucunun adresi `VITE_TEAM_SERVER` ile verilir (sır değildir, `.env.production` dosyasına yazılabilir: `VITE_TEAM_SERVER=https://...workers.dev`). Adres yoksa ekip oyunlarının kodu da, girişi de pakete girmez.

## Oda sunucusunu yayına almak

Sunucu Cloudflare Workers üzerinde çalışır ve elle yayınlanır: `cd server && npm install && npx wrangler login && npm run deploy`. Adımların tamamı, izin verilen adresler (`ALLOWED_ORIGINS`) ve ücretsiz plan kotası [server/README.md](server/README.md) dosyasında.

## Kod

Vite + TypeScript, framework yok. Oyun motoru (`src/engine/`) saf ve deterministik; sahne canvas üzerine kodla çizilir. Mekânın yerleşimi, sözlüğü ve alarm metinleri `src/settings/` altında, çizimi `src/ui/scene/` altındadır. Ekip Gecesi'nin kuralları ve protokolü `src/team/`, istemcisi `src/ui/team/`, çizimleri `src/ui/team-art/` altında; Gizli Özne `src/word-game/` (kurallar) ve `src/word-show/` (sahne) altındadır.
