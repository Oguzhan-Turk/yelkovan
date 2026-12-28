# Nöbetçi — Faz 3 Tasarımı: Kapışma

İstek (Oğuzhan, 2026-12-28): "Bu insanların oynamak istediği bir oyun olsun. Kendine bağlasın, insanlar arası konuştursun, birbirleriyle oynamaya itsin."

Faz 2'nin (ofis, karakter, üç ekip) üstüne kurulur. Backend yok; her şey tarayıcıda ve linkte yaşar.

Üç hedef ve her birine hizmet eden özellikler:

| Hedef | Özellik |
|-------|---------|
| Geri getirsin | Günün Nöbeti, seri (streak), rozetler, rol başına rekor, tek tuşla tekrar |
| Konuştursun | Unvanlar, paylaşım kartı (görsel), zincirleme arıza anı |
| Birbirine karşı oynatsın | Meydan okuma linki, rakip göstergesi, rövanş |

Öncelik sırası aşağıdaki başlık sırasıdır. Bir özellik test edilip çalışmadan sonrakine geçilmez.

## 1. Aynı seed, aynı gece

Günün Nöbeti ve meydan okuma, iki oyuncunun aynı geceyi yaşamasına dayanır. Bu yüzden:

- Bir seed'in "gece senaryosu" (hangi anda, hangi ekipten, hangi metinle incident geleceği) oyuncunun davranışından bağımsızdır.
- İstasyon doluyken sırası gelen incident atlanır ya da ertelenir; hangisi seçilirse seçilsin kural deterministik olmalı ve sonraki incident'ların içeriğini değiştirmemeli.
- Test: aynı seed ile hiç oynamayan bot ve kusursuz oynayan bot aynı senaryo listesini görür.

## 2. Günün Nöbeti

- Seed tarihten üretilir. Gün sınırı Türkiye saatine göre (UTC+3) gece yarısı; herkes aynı günü görür.
- Numara: 28 Aralık 2026 = #1. (Daha erken bir tarih gösteren cihaz saati 0, -1, … diye sayar; her günün kendi seed'i vardır.)
- Günün ilk denemesi "resmi" sayılır ve saklanır; sonrakiler "antrenman" olarak işaretlenir ve resmi skoru değiştirmez. Resmi hak nöbet başladığı anda kullanılır: sayfa kapanır ya da yenilenirse o günün sonucu "yarıda kaldı" olur, gün seriye yine sayılır.
- Seri: üst üste resmi nöbet oynanan gün sayısı. Başlangıç ekranında görünür.
- Başlangıç ekranında iki giriş: **Günün Nöbeti** (birincil) ve **Serbest nöbet** (rastgele seed).
- Paylaşım metni:

```
Nöbetçi #12 🚨 Mobilci · 05:12
41 incident · uptime %99.184 · 18.450 puan
Unvan: Staging Avcısı
```

## 3. Meydan okuma linki

- Bitiş ekranında **Meydan oku** butonu bir link üretir. Link şunları taşır: seed, rol, isteğe bağlı takma ad (en fazla 12 karakter), puan, ulaşılan saat, uptime, saat başı kümülatif puan (8 değer).
- Veri URL'nin `#` kısmında durur; sunucuya gitmez.
- Linki açan kişi bir karşılama ekranı görür: "Ayşe (Mobilci) 05:12'ye kadar dayandı, 18.450 puan. Aynı nöbet, sıra sende." Rolünü seçip başlar.
- Oyun sırasında HUD'da rakip göstergesi: rakibin o saatteki puanı ve fark ("rakip 4.200 · +300 öndesin").
- Bitişte kafa kafaya sonuç ve **Rövanş linki** (aynı seed, bu sefer senin sonucunla).
- Takma ad ilk meydan okumada sorulur, tarayıcıda saklanır, boş bırakılabilir ("Bir nöbetçi").
- Link kurcalanabilir; skor doğrulaması yok. Arkadaş arası oyun için kabul edilebilir, tasarım bunu gizlemez.
- Bozuk ya da eski sürüm linki oyunu kırmaz; normal başlangıç ekranına düşer ve kısa bir not gösterir.

## 4. Unvanlar ve rozetler

**Unvan:** Her nöbetin sonunda oyun tarzına göre tek bir unvan verilir. İnsanların karşılaştırıp konuşacağı şey budur. En az 12 unvan, öncelik sırasıyla değerlendirilir; hiçbiri tutmazsa genel bir unvan vardır. Örnekler:

- *Staging Avcısı*: bütün Ignore'lar doğru.
- *Rollback Refleksi*: bütün Rollback'ler doğru ve hızlı.
- *Panik Restartçı*: yanlışların çoğu gereksiz Restart.
- *Kahve Bağımlısı*: 8 ve üzeri kahve.
- *Kafeinsiz Kahraman*: hiç kahve içmeden 08:00.
- *Full-Stack Nöbetçi*: üç ekipte de %90 üzeri isabet.
- *Kendi Mahallesinin Çocuğu*: kendi ekibinde kusursuz, diğerlerinde zayıf.
- *Son Dakikacı*: çözümlerin çoğu son 2 saniyede.

**Rozet:** Kalıcı başarımlar; tarayıcıda saklanır, başlangıç ekranında "7/16" şeklinde ızgara olarak görünür. Kilitli rozetin adı görünür, koşulu ipucu olarak yazar. Örnekler: ilk 08:00, üç rolle de 08:00, 7 günlük seri, bir meydan okumayı kazanmak, 20'lik combo, hatasız bir saat.

Unvan ve rozet kuralları saf fonksiyonlardır ve test edilir.

## 5. Ses

- Dosya yok; WebAudio ile sentezlenen kısa sesler: alarm gelişi, doğru, yanlış, timeout, kahve, saat başı, kazanma, kaybetme.
- Sessize alma düğmesi HUD'da; tercih saklanır. Varsayılan açık. Ses yalnızca ilk kullanıcı etkileşiminden sonra başlar.
- `prefers-reduced-motion` sesi etkilemez; ses yalnızca düğmeyle yönetilir.

## 6. "Bir tur daha" akıcılığı

- Bitiş ekranında `Enter` ya da `R` ile anında tekrar.
- Kıl payı mesajları: "08:00'e 14 saniye kalmıştı.", "Rekoruna 230 puan kaldı."
- Rekorlar rol başına ayrı tutulur.

## 7. Paylaşım kartı (görsel)

- Bitiş ekranında canvas ile üretilen dikey bir kart: rol karakteri, unvan, ulaşılan saat, puan, uptime, nöbet numarası.
- **Görseli paylaş:** cihaz destekliyorsa sistem paylaşım menüsü (Web Share API, dosya ile), desteklemiyorsa PNG indirir.
- Metin kopyalama da kalır.

## 8. Zincirleme arıza

- Her gecede bir kez, 03:00–06:00 arasında seed'in belirlediği bir anda: üç ekibin birer istasyonunda birbirine bağlı üç incident aynı anda açılır ve ekranda "Zincirleme arıza" duyurulur.
- Üçü de süresi içinde doğru çözülürse büyük bonus (+1000). Normal cezalar aynen geçerli; ek ceza yok.
- (Neden: her gecenin anlatılacak bir doruk noktası olsun.)
- Denge bu olay dahil yeniden simüle edilir; Faz 2 hedefleri korunur.

## Kapsam dışı

Gerçek zamanlı çevrimiçi çok oyunculu mod ve global leaderboard (ikisi de backend ister), hesap sistemi, İngilizce.
Bunlar Faz 4 adayıdır ve oyun yayına çıkıp gerçek oyuncu görmeden başlanmaz.
