# Nöbetçi — Faz 2 Tasarımı: Ofis

Faz 1 geri bildirimi (Oğuzhan, 2026-12-28, ilk oynayıştan sonra):

- Zor ama hoşa gitti.
- "Hareket eden bir şeyler olacak gibi düşünmüştüm. Daha oyun gibi olsaydı. Karakter belki?"
- Tema iyi ama fazla backend'e özel; içeriden bilgi gerektiriyor. Ekipteki mobil ve frontend geliştiriciler de oynayabilmeli.

Faz 2 bu üç şeyi çözer: bir karakter ve hareket ekler, alarmları üç ekibe yayar, ipuçlarını herkesin çözebileceği hale getirir.
Faz 1'in kuralları (`docs/game-design.md`) aksi yazmadıkça geçerlidir: dört aksiyon, error budget ve maliyetleri, puan ve combo, 00:00–08:00 nöbeti, 4 dakikalık tur.

## Tek cümle

Gece ofisinde tek başına nöbetçisin; alarm veren istasyona koşup doğru aksiyonu uyguluyorsun, arada kahve içmeyi de unutmuyorsun.

## Sahne

Kuşbakışı, tek ekrana sığan (kaydırma yok) kare bir gece ofisi. Mantıksal boyut 100×100 birim; ekrana ölçeklenir.

- **Backend köşesi** (üst duvar): 2 server rack.
- **Frontend köşesi** (sol duvar): 2 büyük monitörlü masa.
- **Mobile köşesi** (sağ duvar): 2 test cihazı standı.
- **Kahve makinesi** (alt duvar, ortada).
- Mobilya duvar diplerinde durur, odanın ortası boştur. (Neden: karakter düz çizgide yürüyebilsin, pathfinding gerekmesin.)

Toplam 6 istasyon vardır; her istasyonda aynı anda en fazla bir incident olur. Faz 1'deki "en fazla 6 kart" sınırı böylece kendiliğinden korunur.

## Karakter ve roller

Başlangıç ekranında rol seçilir: **Backendci**, **Frontendci**, **Mobilci**.

- Rol karakterin görünüşünü (hoodie rengi) ve paylaşım metnini belirler.
- Rol avantajı: kendi ekibinin alarmlarında ipucu ifadesi bütün gece vurgulu görünür. (Neden: kendi alanında uzmansın, diğer ekiplerin alarmını gerçekten okuman gerekir. Böylece her disiplin oyunda kendine yer bulur.)
- İlk saat (00:00–01:00) herkes için öğretici saattir: bütün ekiplerin alarmlarında ipucu vurguludur.

## Hareket

- Klavye: WASD ya da ok tuşları.
- Dokunmatik ve mouse: odada bir noktaya ya da istasyona dokun, karakter oraya yürür. İstasyona dokunulursa önünde durur.
- Yürüme hızı tam enerjide yaklaşık 38 birim/sn (odayı ~2.5 sn'de geçer).

## Enerji ve kahve

- Enerji zamanla düşer; tam enerjiden sıfıra yaklaşık 75 sn.
- Enerji düştükçe yürüme hızı doğrusal olarak düşer, en az %60'a iner.
- Kahve makinesinin yanında yaklaşık 1.2 sn durmak enerjiyi doldurur.
- (Neden: "önce kahve mi, önce alarm mı" kararı hareketi anlamlı kılar ve temaya oturur.)

## Incident akışı

1. Incident, ekibine ait boş bir istasyonda belirir. İstasyonun üstünde ekip rengiyle bir balon ve geri sayım halkası çıkar; süre azaldıkça kırmızıya döner.
2. Karakter istasyonun etkileşim alanına (yaklaşık 12 birim) girince alarm metni panelde açılır.
3. Oyuncu aksiyonu seçer: `1`–`4` tuşları ya da aksiyon butonları.
4. Menzilde istasyon yokken aksiyona basmak hiçbir şey yapmaz, ceza da kesmez; kısa bir "önce istasyona git" uyarısı gösterilir.
5. Menzilde birden fazla aktif istasyon varsa en yakını seçilidir.

Karakter hiçbir istasyonun yanında değilken panel, aktif incident'ların kısa bir kuyruğunu gösterir: istasyon adı ve kalan saniye (metin yok). Triage buradan yapılır.

## Ekran düzeni

- **Masaüstü:** oda solda/ortada, panel sağda, aksiyonlar panelin altında.
- **Mobil (375px):** HUD üstte, oda ortada (kare), panel onun altında, dört aksiyon en altta başparmak erişiminde.
- HUD, panel ve menüler DOM; oda canvas.

## Alarm içeriği

- Üç ekip × dört aksiyon; hücre başına en az 8 metin, toplam en az 96.
- Her metin, ekibi fark etmeksizin herhangi bir geliştiricinin çözebileceği gündelik bir ipucu taşır:

| Aksiyon  | İpucu fikri | Frontend örneği | Mobile örneği |
|----------|-------------|-----------------|---------------|
| Restart  | takıldı, dondu, sızdırıyor, cevap vermiyor | "Build pipeline 40 dakikadır aynı adımda donmuş." | "Push bildirim worker'ı takıldı, kuyruk kıpırdamıyor." |
| Rollback | yeni sürümden / release'ten hemen sonra bozuldu | "Bu akşamki release'ten beri ödeme butonu Safari'de kayıp." | "4.2.0 yayına çıktı, crash oranı %0.3'ten %12'ye fırladı." |
| Scale    | çok fazla kullanıcı, yük, kuyruk | "Kampanya sayfasına 80 bin kişi girdi, CDN terliyor." | "Uygulama öne çıkarıldı, giriş kuyruğu büyüyor." |
| Ignore   | test/staging ortamı, eşiğin altında, bilinen flaky | "Console'da 1 warning: deprecated API." | "Emülatörden gelen test crash'i." |

- Her metinde ipucu ifadesi işaretlenir (vurgu bunu kullanır).
- Faz 1'deki backend metinleri korunur; fazla jargonlu olanlar sadeleştirilir.
- Kurgusal ve genel isimler; gerçek şirket, ürün ya da kişi adı yok. (Tarayıcı ve platform adları gibi genel teknoloji adları serbest.)
- 03:00'ten sonraki yanıltıcı detay kuralı aynen geçerli; detay metnin kendisiyle çelişmemeli.

## Denge

Yürüme süresi eklendiği için Faz 1 değerleri kullanılamaz. Simülasyonla ayarlanmış değerler
(bot: `src/engine/bot.ts`, hedefler aşağıda):

| Saat | Spawn aralığı | Incident süresi | Açılan şey |
|------|---------------|-----------------|------------|
| 00   | 4 sn | 14 sn | Restart + Ignore |
| 01   | 3.4 sn | 13.5 sn | Scale |
| 02   | 2.9 sn | 13 sn | Rollback |
| 03   | 2.4 sn | 11.5 sn | Yanıltıcı detaylar, zincirleme arıza (03–06) |
| 04   | 2.1 sn | 10.5 sn | — |
| 05   | 1.9 sn | 9.5 sn | — |
| 06   | 1.8 sn | 9 sn | — |
| 07   | 1.7 sn | 8.5 sn | — |

(Faz 3'te yeniden ayarlandı: dolu istasyona gelen incident artık ertelenmiyor, atlanıyor; geceye zincirleme arıza eklendi.)

Hedef (simülasyonla ayarlanacak): en acil incident'a giden, vardıktan sonra okumak için ~1.2 sn harcayan, %8 hata yapan ve enerjisi %30'un altına düşünce kahve alan bir bot nöbetlerin yaklaşık yarısını kazanmalı. Okuması ~2.0 sn süren bot tipik olarak 04:00–06:00 arasında kaybetmeli. Faz 1 "zor" bulundu; Faz 2 ilk oynayışta en az 03:00'ü gösterebilmeli.

Bütün değerler tek config nesnesinde durur.

## Görsel dil

- Dış asset, font ya da görsel dosyası yok; her şey canvas üzerinde kodla çizilir.
- Karakter: yön ve yürüme animasyonu olan sade, sevimli bir figür. Rol başına hoodie rengi.
- İstasyonlar alarm verince yanıp söner, süre azaldıkça kızarır.
- Ortam hareketi: rack LED'leri, monitör parıltısı, kahve buharı.
- Saat ilerledikçe pencereden gelen ışık geceden şafağa döner.
- Doğru/yanlış sonucu istasyonun üstünde uçan sayı olarak görünür ("+127", "−0.120").
- `prefers-reduced-motion`: yanıp sönme ve süs animasyonları kapanır; karakter hareketi kalır.

## Bitiş ekranı ve paylaşım

Faz 1 ile aynı, role göre:

```
Nöbetçi 🚨 Mobilci olarak 05:12'ye kadar dayandım
41 incident · uptime %99.184 · 18.450 puan
```

En çok yanılınan ekip de gösterilir ("En çok Backend alarmlarında yanıldın").

## Mimari notlar

- Dünya simülasyonu (karakter konumu, enerji, menzil, istasyon ataması) da engine gibi saf ve deterministik olur ve test edilir.
- Engine aksiyon kuralını (hangi incident, hangi aksiyon) bilmeye devam eder; "menzilde mi" kontrolü dünya katmanındadır.

## Zaman kalırsa (kapsam dışı sayılır)

Ofiste dolaşan, arada boş bir istasyonun klavyesine oturan bir kedi. Yalnızca görsel; oyuna etkisi yok.

## Faz 2 kapsamı dışında

Ses, leaderboard, çok oyunculu mod, İngilizce, günlük seed, birden fazla oda.
