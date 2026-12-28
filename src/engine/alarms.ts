import type { Action, Alarm, Team } from './types';

/**
 * Alarm lines per team and correct action, written as `source | text with [the clue]`.
 *
 * The clue is what the game highlights. It has to give the action away in everyday
 * words, so a developer from any team can solve it:
 *   restart  – stuck, frozen, leaking, not answering
 *   rollback – broke right after a release
 *   scale    – too many users, load, a growing queue
 *   ignore   – test environment, under the threshold, known flaky
 * Only fictional, generic names; no real companies, products or people.
 */
const LINES: Readonly<Record<Team, Readonly<Record<Action, readonly string[]>>>> = {
  backend: {
    restart: [
      'payment-service | Hafıza [sızdırıyor], %98 dolu. Garbage collector istifa etti.',
      'order-db | Deadlock: iki işlem [birbirini bekliyor], geçen yok.',
      'notification-worker | Process [takıldı], 40 dakikadır aynı log satırını düşünüyor.',
      'auth-service | Bağlantı havuzu tükendi: [alan geri bırakmıyor].',
      'api-gateway | [Memory leak]: RAM her saat 1 GB artıyor, trafik aynı.',
      'payment-service | İşlemlerin [hepsi kilitlenmiş]. Toplantı gibi, çalışan yok.',
      'order-db | Bağlantılar [sızdırıyor]: eskiler kapanmıyor, yer kalmadı.',
      'notification-worker | Worker ayakta ama [iş almıyor]. Son nabız 20 dk önce.',
      'auth-service | Process yaşıyor ama [cevap vermiyor]. Küsmüş.',
      'api-gateway | Açılan dosyalar kapanmıyor, [kaynak sızıntısı] var.',
      'payment-service | Servis [dondu]. Hafıza temizlemekten iş yapamıyor.',
      'order-db | [Takılı kalmış] bir oturum kilidi bırakmıyor, herkes bekliyor.',
      'notification-worker | [Zombie process]: PID var, hayat belirtisi yok.',
      "auth-service | Token cache'i [sızdırıyor]. RAM bitti, diske taştı.",
      'api-gateway | [Sonsuz döngüye girmiş], 15 dakikadır aynı yerde dönüyor.',
      "payment-service | Zamanlayıcı [sessizce ölmüş], process'in haberi yok.",
    ],
    rollback: [
      "payment-service | [v2.14.0 deploy'undan 3 dk sonra] hatalar %40'a çıktı.",
      "auth-service | [Yeni release'te] login patlıyor. Eski sürümde sorun yoktu.",
      "api-gateway | [v3.2.0 çıktı], sayfaların yarısı 404. Release notu: 'ufak fix'.",
      "order-db | [Deploy'dan hemen sonra] tablodan bir kolon kayboldu.",
      'notification-worker | [Deploy sonrası] herkese aynı mail 6 kez gitti.',
      'payment-service | [v2.15.1 ile] kuruşlar lira olmuş. Yeni sürüm, yeni ekonomi.',
      "auth-service | [Deploy bitti], login de bitti. Hata oranı %0'dan %62'ye.",
      'api-gateway | [Yeni sürümde] hata oranı %35, eski sürümde %0.1.',
      'order-db | [v1.9.0 geldiğinden beri] sorgular 20 kat yavaş.',
      "notification-worker | [Yeni release] mail şablonunu bozdu: 'Merhaba undefined'.",
      "payment-service | [Cuma akşamı deploy'u]. 2 dk sonra ödemeler durdu.",
      "auth-service | [v5.1.0 release'inde] ayar dosyası unutulmuş, kimse giremiyor.",
      "api-gateway | [Yeni sürüm 23:58'de çıktı], hatalar 23:59'da başladı.",
      'order-db | [v1.9.2 sonrası] kayıtlar çift yazılıyor. Changelog boş.',
      "notification-worker | [Deploy'dan 5 dk sonra] mailler yanlış kişilere gidiyor.",
      "api-gateway | [v4.1.0'dan beri] hata yağıyor. 'Bende çalışıyordu' denmiş.",
    ],
    scale: [
      "api-gateway | [Kampanya SMS'i gitti], CPU %96.",
      "notification-worker | [Kuyrukta 120 bin mesaj] var, artıyor. Worker'lar tam gaz.",
      'payment-service | Maaş günü: [trafik 4 katına çıktı], ödemeler yavaşlıyor.',
      'order-db | [Okuma trafiği 5 kat arttı], CPU %94.',
      'auth-service | [Herkes aynı anda login oluyor], CPU %97.',
      'api-gateway | İndirim başladı, [istek sayısı 6 kat arttı].',
      'payment-service | [Bilet satışı açıldı], kuyruk sokağa taştı.',
      'notification-worker | Kampanya çıktı, [mail kuyruğu durmadan büyüyor].',
      'order-db | [Kampanya siparişleri yağıyor], kapasite %98 dolu.',
      'auth-service | Bir fenomen link paylaştı, [login trafiği 8 katında].',
      'api-gateway | Sunucu sayısı limite dayandı, [trafik hâlâ artıyor].',
      'payment-service | Servis sağlıklı ama [ödeme trafiği rekor kırıyor]. CPU %93.',
      'notification-worker | [Kuyruk büyüyor]: saniyede 900 giriyor, 300 çıkıyor.',
      'order-db | Ay sonu: [herkes aynı anda rapor çekiyor], CPU %96.',
      'auth-service | Maç bitti, [herkes uygulamaya girdi]. Trafik 3 katında.',
      'api-gateway | Haberlere çıktık. İyi haber: [trafik 10 kat]. Kötü haber: aynı.',
    ],
    ignore: [
      'api-gateway | [staging]: biri yine load test yapıyor.',
      'payment-service | [Test ortamı]: sahte kartla ödeme reddedildi. Amaç buydu.',
      'order-db | Disk %41 dolu, [eşik %80]. Alarm biraz heyecanlı.',
      'auth-service | [Bilinen flaky check]: kırmızı, yeşil, kırmızı, yeşil.',
      'notification-worker | Alarm sistemi [kendi kendine alarm açmış]. Servis iyi.',
      'api-gateway | Yanıt süresi 120 ms, [eşik 500 ms]. Bilgin olsun demiş.',
      "payment-service | [dev ortamı]: biri debug log'larını açık unutmuş.",
      'order-db | [staging]: tablolar silinmiş. Zaten her pazartesi siliniyor.',
      'auth-service | Planlı bakım hatırlatması. [Bakım dün bitmiş].',
      "notification-worker | '[Bu bir test alarmıdır], lütfen panik yapmayın.'",
      "api-gateway | Check 1 kez düştü, sonraki 30'u başarılı. [Bilinen flaky].",
      'payment-service | [Alarm kuralı yanlış yazılmış]. Servis gayet iyi.',
      'order-db | Cache isabeti %99. [Alarm ters kurulmuş], iyi habere ötüyor.',
      'auth-service | [Test ortamı]: sertifika süresi dolmuş. İki yıldır öyle.',
      'notification-worker | Kuyrukta 3 mesaj var, [eşik 10 bin]. Acele etme.',
      "api-gateway | Dashboard'un rengi kaymış. [Servis gayet ayakta].",
    ],
  },
  frontend: {
    restart: [
      'web-build | Build pipeline 40 dakikadır [aynı adımda donmuş].',
      'web-server | Sayfa sunucusu [cevap vermiyor], sekme sonsuza dek dönüyor.',
      'admin-panel | Canlı grafik servisi [donmuş]. Yönetim trendi çok stabil buluyor.',
      'web-server | Render servisi [hafıza sızdırıyor], her sayfada biraz şişiyor.',
      "chat-widget | Sohbet servisi [takıldı]: 'yazıyor...' 25 dakikadır yazıyor.",
      'image-service | Görsel servisi [kilitlendi], aynı kediyi küçültüp duruyor.',
      'web-cache | Cache servisi [kilitlenmiş], içeri kimseyi almıyor.',
      'live-score | Canlı skor servisi ayakta ama [tepki vermiyor]. Ghosting.',
      'pdf-export | PDF servisi [asılı kalmış], 1. sayfayı 30 dakikadır düşünüyor.',
      'search-box | Arama servisi [dondu]. Ne yazarsan yaz aynı sessizlik.',
    ],
    rollback: [
      "web-shop | [Bu akşamki release'ten beri] ödeme butonu Safari'de kayıp.",
      'web-shop | [Yeni sürüm yayında]: sepet ikonu var, sepet yok.',
      "landing-page | [Deploy'dan 2 dk sonra] ana sayfa bembeyaz. Minimalizm değil.",
      "web-shop | [v8.3.0 çıktı], fiyatlar 'NaN TL' oldu. Kampanya sanılıyor.",
      "admin-panel | [Son deploy'dan sonra] 'Kaydet' butonu siliyor.",
      'login-page | [Yeni release ile] şifre alanı şifreyi açık gösteriyor.',
      "web-shop | [v8.4.1'den beri] menü açılıyor, bir daha kapanmıyor.",
      'design-system | [Yeni sürümle] bütün butonlar beyaz üstüne beyaz oldu.',
      "checkout-page | [Release'ten hemen sonra] 'Gönder' formu sıfırlıyor.",
      'landing-page | [Bu geceki deploy sonrası] bütün yazılar ters duruyor.',
    ],
    scale: [
      'landing-page | [Kampanya sayfasına 80 bin kişi girdi], CDN terliyor.',
      'web-server | [Normalin 7 katı ziyaretçi] geldi, sayfalar ağır açılıyor.',
      'web-shop | Gece indirimi: [herkes aynı anda sepette], site yavaşlıyor.',
      'image-service | [Görsel istekleri 9 kat arttı], servis yetişemiyor.',
      'checkout-page | [12 bin kişi aynı anda ödeme sırasında]. Kasa tek.',
      'search-box | Viral olduk. [Arama trafiği 6 katında], CPU %95.',
      'live-score | Derbi gecesi: [200 bin kişi aynı sayfada], sunucu nefes nefese.',
      'landing-page | Televizyonda QR kodumuz çıktı, [ziyaretçi seli] başladı.',
      'chat-widget | [Sohbet kuyruğu büyüyor]: 5 bin kişi aynı anda soru soruyor.',
      'ticket-page | Konser bileti açıldı, [300 bin kişi sayfayı yeniliyor].',
    ],
    ignore: [
      "web-shop | Console'da 1 warning: eski bir API. [Kimse etkilenmemiş].",
      "web-shop | [staging]: ana sayfada 'lorem ipsum' yazıyor.",
      "landing-page | Sayfa 1.2 sn'de açıldı, [eşik 3 sn]. Alarm sabırsız.",
      'web-tests | [Bilinen flaky test] yine düştü. Üçüncü denemede geçti.',
      'design-system | [Test ortamı]: buton 2 piksel sola kaymış.',
      "admin-panel | Hata [localhost'tan] geliyor. Biri kendi evinde çalışıyor.",
      'web-shop | Hata oranı %0.01, [eşik %1]. Tek kişi, o da 2009 model.',
      "checkout-page | [Test kullanıcısı] 'asdf asdf' sipariş verememiş.",
      'landing-page | [Test ortamı] açılmıyor. Zaten tasarım onaylanmamıştı.',
      "web-build | [dev ortamı]: 412 lint uyarısı. Dün de 412'ydi.",
    ],
  },
  mobile: {
    restart: [
      "push-worker | Push bildirim worker'ı [takıldı], kuyruk kıpırdamıyor.",
      "app-build | Build makinesi [dondu], ilerleme çubuğu %99'da emekli oldu.",
      'app-api | Uygulamanın sunucusu [cevap vermiyor], ekranda sonsuz spinner.',
      'sync-service | Senkronizasyon [aynı kayıtta asılı kalmış], 35 dk oldu.',
      "push-worker | Bildirim servisi [hafıza sızdırıyor], her push'ta şişiyor.",
      'chat-api | Mesajlaşma servisi [kilitlendi]: tek tik bile yok.',
      'location-api | Konum servisi [donmuş], kurye 40 dakikadır aynı köprüde.',
      'app-config | Ayar servisi ayakta ama [tepki vermiyor]. Kapıyı açan yok.',
      "store-upload | Mağazaya yükleme [takılı kaldı], 2 saattir '1 dk kaldı'.",
      'sms-code | SMS kodu servisi [donup kalmış], dürtünce de uyanmıyor.',
    ],
    rollback: [
      "android-app | [4.2.0 yayına çıktı], crash oranı %0.3'ten %12'ye fırladı.",
      'ios-app | [Yeni sürümü kuran] uygulamayı bir daha açamıyor.',
      'android-app | [Bu akşamki güncellemeden beri] geri tuşu hesaptan çıkarıyor.',
      'ios-app | [5.0.1 ile birlikte] karanlık mod tam karanlık. Yazılar dahil.',
      "push-worker | [Son release'ten sonra] bildirimler 'Merhaba null' diyor.",
      'android-app | [Yeni sürümde] kamera açılınca uygulama kapanıyor.',
      'app-config | [Yeni ayarlar yayınlandı], 1 dk sonra uygulama Fransızca.',
      'ios-app | [4.9.0 çıkar çıkmaz] 1 yıldızlı yorumlar yağmaya başladı.',
      'tablet-app | [Güncelleme sonrası] uygulama tablette ters açılıyor.',
      "android-app | [Release'ten 10 dk sonra] giriş ekranını geçebilen kalmadı.",
    ],
    scale: [
      'app-api | Mağazada öne çıkarıldık, [giriş kuyruğu büyüyor].',
      'push-worker | [2 milyon push aynı anda] gidiyor, sunucu ter içinde.',
      'app-api | [İndirme sayısı 10 katına çıktı], kayıt servisi yetişemiyor.',
      'game-api | Yılbaşı etkinliği: [400 bin kişi aynı anda online].',
      'taxi-api | Yağmur başladı, [herkes aynı anda taksi çağırıyor].',
      'sms-code | [Kod isteyenler 5 kat arttı], kuyruk uzuyor.',
      'photo-upload | Bayram sabahı: [fotoğraf yükleme trafiği 8 kat].',
      "app-api | Bir fenomen 'indirin' dedi, [trafik tavan yaptı]. CPU %97.",
      'chat-api | Gol oldu, [mesaj trafiği 12 katında].',
      'food-api | Dizi bitti, herkes acıktı: [sipariş trafiği 6 kat].',
    ],
    ignore: [
      "crash-report | [Emülatörden gelen] test crash'i. Gerçek kullanıcı yok.",
      'android-app | Crash oranı %0.1, [eşik %1]. Alarm fazla hassas.',
      'device-lab | [Test telefonunun] şarjı bitmiş. Çekmecede duruyormuş.',
      'ios-app | [Test ortamında] buton pembe. Tasarımcı deniyormuş.',
      "push-worker | [Test bildirimi]: 'deneme 1 2 3'. Sadece ekibe gitmiş.",
      'app-tests | [Bilinen flaky test]: animasyon bazen geç bitiyor.',
      'app-api | [staging] sunucusu kapalı. Gece tasarruf modunda.',
      "store-review | 1 yıldız: 'ikonu beğenmedim'. [Sistemde sorun yok].",
      'android-app | Pil kullanımı %2, [eşik %10]. Telefon bile şaşırmış.',
      "device-lab | [Ofisteki test tableti] wifi'dan düşmüş. Yine.",
    ],
  },
};

export function parseAlarm(line: string): Alarm {
  const match = /^(\S+) \| ([^[\]]*)\[([^[\]]+)\]([^[\]]*)$/.exec(line);
  if (!match) throw new Error(`Alarm line needs "source | text [clue]": ${line}`);
  const [, source, before, clue, after] = match as unknown as [string, string, string, string, string];
  return { source, text: before + clue + after, clue: [before.length, before.length + clue.length] };
}

const parseAll = (byAction: Readonly<Record<Action, readonly string[]>>): Record<Action, Alarm[]> => ({
  restart: byAction.restart.map(parseAlarm),
  rollback: byAction.rollback.map(parseAlarm),
  scale: byAction.scale.map(parseAlarm),
  ignore: byAction.ignore.map(parseAlarm),
});

export const ALARMS: Readonly<Record<Team, Readonly<Record<Action, readonly Alarm[]>>>> = {
  backend: parseAll(LINES.backend),
  frontend: parseAll(LINES.frontend),
  mobile: parseAll(LINES.mobile),
};

/**
 * Misleading second lines, grouped by the action they hint at. An incident only gets
 * one that hints at a different action.
 *
 * A detail must never contradict its alarm or outweigh the real clue. Two rules make
 * that hold for every pairing, also for lines added later (alarms.test.ts checks them):
 *   1. A detail opens with another time: "Geçen hafta", "Geçen ay" or "Haftaya". It says
 *      nothing about tonight, and alarm lines never mention those times.
 *   2. No "da/de" (also), which would tie it to the current incident.
 */
export const MISLEADING_DETAILS: Readonly<Record<Action, readonly string[]>> = {
  restart: ['Geçen hafta bir sunucu donmuş.', 'Geçen ay bir servis takılmış.', 'Haftaya planlı restart varmış.'],
  rollback: ['Geçen hafta bir release çıkmış.', 'Geçen ay bir deploy geri alınmış.', 'Haftaya yeni sürüm varmış.'],
  scale: ['Geçen hafta CPU bir ara yükselmiş.', 'Geçen ay trafik rekoru kırılmış.', 'Haftaya kampanya varmış.'],
  ignore: ['Geçen hafta bir test alarmı ötmüş.', 'Geçen ay bir dashboard bozulmuş.', "Haftaya staging'de bakım varmış."],
};
