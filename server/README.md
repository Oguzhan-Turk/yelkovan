# Oda sunucusu

Ekip Gecesi'nin çevrimiçi kısmı: Cloudflare Workers üzerinde, bina başına bir Durable Object. Kuralların hepsi `../src/team` içindedir; buradaki kod yalnızca soketleri, sayacı ve depoyu bağlar. Mesajlar: `../src/team/protocol.ts`.

Bir akşam (oda) bellektedir, herkes çıkınca biter. **Bina kalır:** adı, sahibi, sezon tablosu, duvarı, defteri ve son üç fotoğrafı Durable Object'in kendi deposunda tek bir kayıttır (`src/team/record.ts`). Kayıt nesne uyanınca bir kez okunur, yalnızca bir tur bitince, bina sahibi bir şey değiştirince ya da mesai arkadaşları odayı bir dakika daha uyanık tutunca yazılır. 180 gün oynanmayan bina, bir de iki gün içinde kimsenin girmediği bina kendini siler (bina başına bir alarm).

## Yerelde çalıştırmak

Hesap gerekmez. Node 22.19 ya da üstü.

```bash
cd server
npm install
npm run dev      # http://localhost:8788
npm run check    # tip kontrolü
```

Yerelde kayıtlar `server/.wrangler/` altında diskte durur (git'e girmez): sunucuyu kapatıp açınca binalar yerindedir. Hepsini silmek için o klasörü sil.

Başka bir haftayı denemek için sunucuyu ileri bir günde yaşat (bilgisayarın saatine dokunma): `npm run dev -- --var DAYS_AHEAD:7`. Ayna kilidini açmaz: o güne değil, son oyundan beri geçen saate bakar. Yayında bu değişken tanımlı olmamalıdır.

Karar başına birkaç saniyeye ihtiyacı olan biri (bir agent) geceyi adım adım oynasın diye odaların saatini yavaşlat: `npm run dev -- --var SLOW:0.15`. O sunucudaki her odada bir saniye yaklaşık yedi saniye sürer (0.01 ile 1 arası; başka bir değer yok sayılır). Gece aynı gecedir, yalnızca geç biter; sel ve kopuk hat sınırları gerçek saatle işler. Yalnızca `localhost`, `127.0.0.1` ya da `[::1]` adresinden gelene uygulanır, yani telefonla yerel ağdan bağlanınca çalışmaz. Yayında bu değişken tanımlı olmamalıdır.

İkinci bir terminalde gerçek WebSocket'lerle oynayan botlar:

```bash
npm run play -- --players 15 --games 1 --nights 3
```

Sonunda iki yöndeki mesaj hızını ve ücretsiz kotadan ne kadar yediğini yazar. Sunucu logunda oyun başlarken `clock started`, biterken ya da oda boşalınca `clock stopped, timer off` görünmelidir. İkincisi hiç gelmezse unutulan oda kotayı yer: önce onu düzelt.

Botlar her seferinde iki paket arasındaki en uzun süreyi de yazar; oyun sürerken bir saniye normaldir (hiçbir şey olmadığında saniyede bir haber gelir). `npm run dev`, yerel çalıştırıcının her mesajı diske kaydetmesini kapatır; makine yoğunken gereksiz yük oluyordu.

Mesai arkadaşlarıyla dolu bir binanın sunucuya yükü, sunucu çalıştırmadan:

```bash
npm run crew -- --people 20 --rounds 3 --nights 3
```

## Yayına almak (elle, bir kez)

Bu adımları hesabın sahibi yapar.

1. https://dash.cloudflare.com/sign-up adresinden ücretsiz hesap aç. **Ödeme yöntemi ekleme.** Kart istenirse dur, kararı yeniden konuşalım.
2. Giriş: `cd server && npm install && npx wrangler login`. Tarayıcı açılır, izin ekranını onayla.
3. Yayınla: `npm run deploy`. İlk seferde bir `workers.dev` alt adı seçmen istenir; adres `https://yelkovan-rooms.<alt-ad>.workers.dev` olur ve terminale yazılır.
4. Dene: o adresi tarayıcıda aç, "Yelkovan burada." yazmalı. Ekipten iki üç kişi de, VPN açık ve kapalı, açabilmeli. Açılmıyorsa özel alan adı gerekir.
5. Adresi oyuna yaz: deponun kökündeki `.env.production` dosyasına `VITE_TEAM_SERVER=https://yelkovan-rooms.<alt-ad>.workers.dev` satırını koy; oyun bir sonraki derlemede o adresi kullanır. Bu bir sır değildir, repoda durabilir.
6. Oyun başka bir adresten yayınlanırsa `wrangler.jsonc` içindeki `ALLOWED_ORIGINS`'e ekle (virgülle ayır, sonda `/` olmasın) ve yeniden yayınla.

**Kalıcı binalar için ek bir adım yoktur:** `wrangler.jsonc` depoyu (`"storage": "sqlite"`, ücretsiz plandaki tek tür) baştan tanımlar, ilk yayın sınıfı kurar; taşınacak eski veri yoktur. Yayından sonra `exports` içindeki `RoomObject` adını değiştirme ya da silme: bütün binalar onunla gider. Kayıt biçimi değişirse `src/team/record.ts` içindeki `VERSION` artırılır ve eski biçimi okuyan bir geçiş yazılır; yazılmazsa binalar adı ve sahibiyle ama boş açılır.

Protokol değişince önce sunucu, hemen ardından oyun yayınlanır. Yayın sırasında süren oyun kesilir; oyuncular lobiye döner.

## Kota

Ücretsiz plan (2026-12-29'da okundu, sayfa adresleri `src/index.ts` başında): günde 100.000 istek ve 13.000 GB-s. Gelen 20 mesaj bir istek sayılır, giden mesaj sayılmaz. Kota dolarsa fatura çıkmaz; odalar 03:00'e (TSİ) kadar açılmaz. Lobide ve sonuç ekranında oda uyur, uyuyan oda süre harcamaz.

Depo (aynı sayfa): günde 100.000 satır yazma, 5 milyon satır okuma, hesapta toplam 5 GB. Bir tur bir satır, bir kelime oyunu iki satır yazar; bir bina uyanınca bir iki satır okur. En kötü durumda (200 kişi, herkeste altışar kimlik ve sahiplenme, beş kapanmış sezon, dolu bir duvar) kayıt yaklaşık 470 KB tutar; dört sezonda 480 kelime oyunu oynamış 15 kişilik bir ekibinki 64 KB kadardır (değer başına sınır 2 MB). Haftada sekiz tur oynayan bir ekip haftada on kadar satır yazar.

**Kalan risk.** Linki ya da sunucu adresini bilen kötü niyetli biri bir betikle durmadan bina açıp günlük kotayı bitirebilir; o zaman fatura çıkmaz ama o gün 03:00'e kadar kimse oynayamaz. Bir akşamın ömrü, tur sayısı ve boş geçen süresi, binanın kaydı sınırlıdır; bina sayısı değildir (kimsenin girmediği iki günde silinir). Aynı adresten açılan binalar sayılır (20, sonra yarım dakikada bir), ama sayaç çalışan her kopyanın kendi belleğindedir: yavaşlatır, durdurmaz. Cloudflare'in Worker içinden hız sınırlama özelliğinin ücretsiz planda çalıştığı belgelerinde açıkça yazmıyor, bu yüzden eklenmedi; özel alan adı alınırsa ücretsiz planın bir adet IP başına hız kuralı (`/rooms` için, 10 saniyelik pencere) panelden eklenebilir.

Ölçüm (2026-12-29, yerel sunucu, 15 bot, iki tur, 15 dakika): 15.205 gelen mesaj = 777 istek, günlük hakkın %0,8'i; en çok 117 GB-s, %0,9'u. Herkes hiç durmadan yürüse 5.400 istek (%5,4) olurdu. Botlar insandan az gezinir; gerçek sayı ikisinin arasındadır.

**Mesai arkadaşları (botlar).** Odanın kendi adımında yürürler, telden mesaj yollamazlar. Ölçüm (2026-12-29, `npm run crew`, bu makinede Node; Cloudflare'in işlemcisi daha yavaş olabilir):

| Bina | Bir adım (saniyede 8) | 3 gecelik tur (487 sn) | Bekleme odasında 90 sn |
|---|---|---|---|
| 20 kişi, 19'u bot (panonun verdiğinden fazla) | ortalama 0,04 ms, yüzde 99'u 0,22 ms altında, en uzunu 3,5 ms | 122–185 ms işlemci | 26–48 ms |
| 16 kişi, 15'i bot | 0,035 ms; 0,20 ms; 2,6 ms | 151 ms | 34 ms |
| 4 kişi, 3'ü bot | 0,012 ms; 0,08 ms; 1,9 ms | 51 ms | 14 ms |

Faz 12'den sonra (2026-12-30, 20 kişi, 19'u bot, aynı makine): bir adım ortalama 0,11 ms, yüzde 99'u 0,41 ms altında, en uzunu 3,9 ms; 3 gecelik tur 575 ms işlemci. Bir kişiye 477 saniyede 3.155 mesaj, 1,27 MB gider (saniyede 2,7 KB), çünkü artık herkes bütün katları görür.

- İşlemci sınırı her gelen mesajdan sonra 30 saniyedir; bütün tur bunun yüzde birinden azını kullanır.
- İstek: tek kişi üç gecelik turda 330–450 mesaj, 49 yoklama yollar: 25 kadar istek, günlük hakkın %0,03'ü. Aynı turu 16 gerçek kişi oynasa on beş katı olurdu.
- Süre: oda açık kaldığı kadar yanar, kaç kişi olduğu fark etmez. Bir tur 62 GB-s (%0,5), en uzun akşam (90 dakika) 691 GB-s (%5,3). Yani sınırlayan süredir: kota günde 18 tam akşama yeter, tek kişilik akşamlar da buna dahildir.
- Yalnızca botların kaldığı bina uyanık durmaz. Bekleme odasında kimse kıpırdamazsa `TEAM.bots.lobbyMs` (30 saniye) sonra otururlar, oda uyur; gerçek birinin ilk adımı onları kaldırır. Çağırıp gönderme de sayılıdır (`TEAM.bots.calls`).
- Son gerçek hareketten 10 saniye sonra oda botsuz uyuyacaktı; ondan sonra uyanık geçen süre botların hesabına yazılır. Bina günde `TEAM.bots.alone.minutes` (20) dakikayı doldurunca mesaileri biter, ertesi güne kadar çağrılamazlar. Aşağıdaki ölçümde botların bir binanın gününe kattığı en çok 230 GB-s (%1,8) kadardır. Sayaç binanın kaydındadır: dakikada en çok bir satır, günde en çok yirmi.

Bekleme odasında açık unutulan ya da bilerek dürtülen tek sekme, 24 saat (2026-12-30, simülasyon; günlük hak 13.000 GB-s):

| Ne sıklıkta bir ses çıkarıyor | Botsuz | Botlarla, önce | Botlarla, şimdi |
|---|---|---|---|
| 80 saniyede bir (56 istek) | 1.400 GB-s | 11.059 GB-s | 1.627 GB-s |
| 40 saniyede bir (110 istek) | 2.799 GB-s | 11.059 GB-s | 3.019 GB-s |
| 25 saniyede bir (174 istek) | 4.479 GB-s | 11.059 GB-s | 4.631 GB-s |

Kalan pay sekmenin kendisidir: her mesaj odayı 10 saniye uyanık tutar, botlar olsa da olmasa da.

- Kalan risk aynıdır: bugüne kadar bir tur başlatmak için iki bağlantı gerekiyordu, artık bir bağlantı yetiyor. Durmadan bina açan bir betiğe karşı koruma, bina açma sınırıdır.
