import type { Action, AlarmTemplate } from './types';

/**
 * Alarm lines, grouped by correct action. The clue for the action must be in the
 * text itself. Only fictional, generic service names; no real companies or products.
 */
export const ALARMS: Readonly<Record<Action, readonly AlarmTemplate[]>> = {
  // Clue family: memory leak, deadlock, stuck process, exhausted connection pool.
  restart: [
    { service: 'payment-service', text: 'OutOfMemoryError, heap %98. Garbage collector istifa etti.' },
    { service: 'order-db', text: 'Deadlock: iki transaction birbirine yol veriyor, geçen yok.' },
    { service: 'notification-worker', text: 'Process takıldı, 40 dakikadır aynı log satırını düşünüyor.' },
    { service: 'auth-service', text: 'Connection pool tükendi: 50/50 dolu, bırakan yok.' },
    { service: 'api-gateway', text: 'Memory leak: RAM her saat 1 GB artıyor, trafik aynı.' },
    { service: 'payment-service', text: "Thread'lerin hepsi BLOCKED. Toplantı gibi, kimse çalışmıyor." },
    { service: 'order-db', text: "Connection leak: idle bağlantılar kapanmıyor, pool dolu." },
    { service: 'notification-worker', text: 'Worker ayakta ama job almıyor. Son heartbeat 20 dk önce.' },
    { service: 'auth-service', text: 'Process yaşıyor ama health check\'e cevap vermiyor. Küsmüş.' },
    { service: 'api-gateway', text: "'Too many open files': file descriptor leak var." },
    { service: 'payment-service', text: 'Heap %97, full GC döngüsünde. İş yapmaya vakti kalmıyor.' },
    { service: 'order-db', text: "Takılı kalmış bir session lock'u bırakmıyor, herkes bekliyor." },
    { service: 'notification-worker', text: 'Zombie process: PID var, hayat belirtisi yok.' },
    { service: 'auth-service', text: "Token cache'inde memory leak. RAM bitti, swap'e taştı." },
    { service: 'api-gateway', text: 'Event loop kilitlendi, 15 dakikadır aynı döngüde.' },
    { service: 'payment-service', text: "Scheduler thread'i ölmüş, process'in haberi yok." },
  ],
  // Clue family: "after the deploy", a new version number, exceptions in a new release.
  rollback: [
    { service: 'payment-service', text: "v2.14.0 deploy'undan 3 dk sonra 500 oranı %40." },
    { service: 'auth-service', text: "Yeni release'te NullPointerException. Eskisinde yoktu." },
    { service: 'api-gateway', text: "v3.2.0 çıktı, route'ların yarısı 404. Release notu: 'ufak fix'." },
    { service: 'order-db', text: "Deploy'la gelen migration sonrası: 'column not found'." },
    { service: 'notification-worker', text: 'Deploy sonrası herkese aynı mail 6 kez gitti.' },
    { service: 'payment-service', text: 'v2.15.1 sonrası kuruşlar lira olmuş. Yeni sürüm, yeni ekonomi.' },
    { service: 'auth-service', text: "Deploy bitti, login de bitti. Hata oranı %0'dan %62'ye." },
    { service: 'api-gateway', text: "Canary v4.0.1'de hata oranı %35, eski sürümde %0.1." },
    { service: 'order-db', text: 'v1.9.0 ile gelen yeni index sorguları 20 kat yavaşlattı.' },
    { service: 'notification-worker', text: "Yeni release şablonu bozdu: 'Merhaba undefined'." },
    { service: 'payment-service', text: "Cuma akşamı deploy'u. 2 dk sonra ClassNotFoundException." },
    { service: 'auth-service', text: "v5.1.0 config'i eksik çıkmış, release'ten beri 401 yağıyor." },
    { service: 'api-gateway', text: "Yeni sürüm 23:58'de çıktı, hatalar 23:59'da başladı." },
    { service: 'order-db', text: 'v1.9.2 sonrası kayıtlar çift yazılıyor. Changelog boş.' },
    { service: 'notification-worker', text: "Deploy'dan 5 dk sonra parse error: JSON beklerken XML geldi." },
    { service: 'api-gateway', text: "v4.1.0'dan beri exception yağıyor. 'Bende çalışıyordu' denmiş." },
  ],
  // Clue family: traffic growth, CPU saturation, queue lag, campaigns.
  scale: [
    { service: 'api-gateway', text: "Kampanya SMS'i gitti, CPU %96." },
    { service: 'notification-worker', text: "Queue lag 120 bin mesaj ve artıyor. Worker'lar tam gaz." },
    { service: 'payment-service', text: 'Maaş günü: trafik 4 katına çıktı, latency tırmanıyor.' },
    { service: 'order-db', text: 'Okuma trafiği 5 kat arttı, CPU %94. Replica yetişemiyor.' },
    { service: 'auth-service', text: "Herkes aynı anda login oluyor, pod'ların CPU'su %97." },
    { service: 'api-gateway', text: 'İndirim başladı, request sayısı 6 kat arttı.' },
    { service: 'payment-service', text: 'Bilet satışı açıldı. CPU %95, kuyruk sokağa taştı.' },
    { service: 'notification-worker', text: "Push kampanyası çıktı, consumer'lar lag'e yetişemiyor." },
    { service: 'order-db', text: 'Kampanya siparişleri yağıyor, write kapasitesi %98 dolu.' },
    { service: 'auth-service', text: 'Bir fenomen link paylaştı, login trafiği 8 katında.' },
    { service: 'api-gateway', text: 'Autoscaler max pod sayısına dayandı, trafik hâlâ artıyor.' },
    { service: 'payment-service', text: "Pod'lar sağlıklı ama CPU %93. Ödeme trafiği rekor kırıyor." },
    { service: 'notification-worker', text: 'Queue büyüyor: saniyede 900 mesaj giriyor, 300 çıkıyor.' },
    { service: 'order-db', text: 'Ay sonu raporları üst üste bindi: CPU %96, kuyruk uzuyor.' },
    { service: 'auth-service', text: 'Maç bitti, herkes uygulamada. Trafik 3 kat, CPU %92.' },
    { service: 'api-gateway', text: 'Haberlere çıktık. İyi haber: trafik 10 kat. Kötü haber: aynı.' },
  ],
  // Clue family: test/staging, flaky checks, metrics under threshold, monitoring's own alarms.
  ignore: [
    { service: 'api-gateway', text: 'staging: biri yine load test yapıyor.' },
    { service: 'payment-service', text: 'test ortamı: sahte kartla ödeme reddedildi. Amaç buydu.' },
    { service: 'order-db', text: 'Disk %41 dolu, eşik %80. Alarm biraz heyecanlı.' },
    { service: 'auth-service', text: 'Flaky check: kırmızı, yeşil, kırmızı, yeşil. Servis ayakta.' },
    { service: 'notification-worker', text: 'Monitoring kendini izleyemediği için alarm açtı.' },
    { service: 'api-gateway', text: 'Latency 120 ms, eşik 500 ms. Bilgin olsun demiş.' },
    { service: 'payment-service', text: 'dev ortamı: biri debug log\'larını açık unutmuş.' },
    { service: 'order-db', text: 'staging: tablolar silinmiş. Zaten her pazartesi siliniyor.' },
    { service: 'auth-service', text: 'Planlı bakım hatırlatması. Bakım dün bitmiş.' },
    { service: 'notification-worker', text: "Test alarmı: 'Bu bir testtir, lütfen panik yapmayın.'" },
    { service: 'api-gateway', text: 'Check 1 kez düştü, sonraki 30 deneme başarılı. Bilinen flaky.' },
    { service: 'payment-service', text: 'Alarm kuralının kendisi hata vermiş. Servis gayet iyi.' },
    { service: 'order-db', text: 'Cache hit %99. Kural ters yazılmış, alarm iyi habere ötüyor.' },
    { service: 'auth-service', text: 'test ortamı: sertifika süresi dolmuş. İki yıldır öyle.' },
    { service: 'notification-worker', text: "Queue'da 3 mesaj var, eşik 10 bin. Acele etme." },
    { service: 'api-gateway', text: "Dashboard boş: monitoring agent'ı uyumuş, servis ayakta." },
  ],
};

/**
 * Misleading second lines, grouped by the action they hint at. A card only gets one
 * that hints at a different action. They stay mild so they can distract from the
 * real clue but never overrule or contradict it: a metric named here must not be
 * quoted by alarm lines of another category.
 */
export const MISLEADING_DETAILS: Readonly<Record<Action, readonly string[]>> = {
  restart: ['Heap de biraz dolu.', "Bir pod dün restart yemiş.", "Log'da eski bir memory uyarısı var."],
  rollback: ['Geçen hafta da deploy çıkmıştı.', 'Son release 9 gün önceymiş.', "Changelog'da yazım hatası var."],
  scale: ['CPU da biraz yüksek.', 'Dün gece trafik yoğundu.', 'Yarın kampanya varmış.'],
  ignore: ['Dün de bir flaky check ötmüştü.', 'Bir dashboard paneli de boş.', "staging'de de alarm var."],
};
