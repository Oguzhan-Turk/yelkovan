# Nöbetçi — Oyun Tasarımı (v1)

Tek cümle: Gece nöbetindeki mühendissin; yağan alarmları doğru aksiyona yollayıp
error budget'ı sabaha kadar bitirmemeye çalışıyorsun.

## Çekirdek döngü

1. Ekrana alarm kartları düşer. Her kartın bir geri sayımı vardır.
2. Oyuncu kartı dört aksiyondan birine yollar: **Restart**, **Rollback**, **Scale**, **Ignore**.
3. Doğru aksiyon: incident kapanır, puan ve combo artar.
4. Yanlış aksiyon ya da süre dolması: error budget erir.
5. Budget biterse (uptime %99.000'un altı) oyun biter. Saat 08:00'e ulaşılırsa nöbet devredilir (kazanma).

## Zaman ve zorluk

- Nöbet 00:00'da başlar, 08:00'de biter. Oyun içi 1 saat = 30 gerçek saniye, tam tur 4 dakika.
- Her saat başı zorluk artar: spawn aralığı kısalır, kart süresi kısalır, yeni alarm çeşitleri açılır.

| Saat | Spawn aralığı | Kart süresi | Açılan şey |
|------|---------------|-------------|------------|
| 00   | 3.2 sn        | 9 sn        | Restart + Ignore |
| 01   | 2.8 sn        | 8.5 sn      | Scale |
| 02   | 2.5 sn        | 8 sn        | Rollback |
| 03   | 2.2 sn        | 7.5 sn      | Yanıltıcı detaylı kartlar |
| 04   | 2.0 sn        | 7 sn        | — |
| 05   | 1.9 sn        | 6.5 sn      | — |
| 06   | 1.8 sn        | 6 sn        | — |
| 07   | 1.65 sn       | 5.5 sn      | — |

Aynı anda ekranda en fazla 6 kart olur; yer yoksa spawn bekler (birikmez).
Bu değerler başlangıç noktasıdır, playtest sonrası ayarlanır; tek bir config nesnesinde durmalı.

## Error budget

- Başlangıç uptime: %100.000. SLA: %99.000. Yani 1.000 puanlık budget var.
- Yanlış aksiyon: −0.080
- Süre dolması (incident cevapsız kaldı): −0.120
- Gürültü alarmına gereksiz müdahale (Ignore yerine başka aksiyon): −0.050
- Budget geri dolmaz. (Neden: gerçek SLA mantığı böyle; ayrıca oyunun gerilimi buradan geliyor.)

## Puan

- Doğru çözüm: 100 × combo çarpanı. Combo her doğru cevapta +1, en fazla ×5; yanlışta ya da timeout'ta 1'e döner.
- Hız bonusu: kalan süre oranı × 50.
- Oyun sonu: toplam puan, çözülen incident sayısı, ulaşılan saat, kalan uptime.

## Alarm kategorileri

Her kartın tek bir doğru cevabı vardır ve metindeki ipucundan çıkarılabilir. Oyuncu oynadıkça öğrenir.

| Doğru aksiyon | İpucu ailesi | Örnek metin |
|---------------|--------------|-------------|
| Restart  | memory leak, deadlock, takılı process, tükenen connection pool | `payment-service: OutOfMemoryError, heap %98` |
| Rollback | "deploy sonrası", yeni sürüm numarası, yeni release'te exception | `v2.14.0 deploy'undan 3 dk sonra 500 oranı %40` |
| Scale    | trafik artışı, CPU doygunluğu, queue lag, kampanya | `Kampanya SMS'i gitti, api-gateway CPU %96` |
| Ignore   | test/staging ortamı, flaky check, eşiğin altında metrik, monitoring'in kendi alarmı | `staging: biri yine load test yapıyor` |

03:00'ten sonra kartlara yanıltıcı ikinci bir detay eklenebilir (örnek: Rollback kartında "CPU da yüksek").
Kural: asıl ipucu her zaman kartta açıkça bulunur; yanıltıcı detay onu geçersiz kılmaz.

Servis isimleri kurgusal ve genel olmalı (api-gateway, payment-service, auth-service, order-db, notification-worker).
Gerçek şirket, ürün ya da kişi adı kullanılmaz.

Metinlerin tonu: Türkçe, teknik terimler İngilizce, kuru mizah. Kategori başına en az 12 farklı metin.

## Kontroller

- Mouse / dokunmatik: kartı aksiyon kutusuna sürükle. Alternatif: karta dokun (seçili olur), sonra aksiyona dokun.
- Klavye: en eski kart otomatik seçilidir; `1` Restart, `2` Rollback, `3` Scale, `4` Ignore. `Tab` ile kart değiştir.
- Mobilde tek elle oynanabilmeli; aksiyon kutuları ekranın altında, başparmak erişiminde.

## Ekranlar

1. **Başlangıç**: oyun adı, üç satırlık kural özeti, dört aksiyonun ne zaman kullanılacağı, "Nöbeti devral" butonu.
2. **Oyun**: üstte saat (00:00 → 08:00), uptime göstergesi (%100.000 → %99.000, budget bar), puan ve combo; ortada kart alanı; altta dört aksiyon.
3. **Bitiş**: "Nöbeti devrettin" ya da "SLA ihlali — postmortem yazılıyor", istatistikler, en çok yanlış yapılan kategori, "Skoru kopyala" ve "Tekrar" butonları.

Paylaşım metni (panoya kopyalanır, link sonradan eklenir):

```
Nöbetçi 🚨 05:12'ye kadar dayandım
41 incident · uptime %99.184 · 18.450 puan
```

En iyi skor `localStorage`'da tutulur. Backend yok.

## Görsel dil

Karanlık bir monitoring paneli hissi: koyu zemin, monospace sayılar, servis başına renk kodu.
Kart süresi azaldıkça kartın kenarı sarıdan kırmızıya döner. Doğru/yanlış için kısa, abartısız animasyon.
`prefers-reduced-motion` desteklenir. Ses v1'de yok.

## v1 kapsamı dışında

Leaderboard, çok oyunculu mod, ses, İngilizce dil seçeneği, günlük seed.
