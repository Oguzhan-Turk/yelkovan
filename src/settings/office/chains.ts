import { parseAlarm, type Action, type ChainStory } from '../../engine';

const story = (title: string, ...parts: readonly (readonly [station: string, answer: Action, line: string])[]): ChainStory => ({
  title,
  parts: parts.map(([station, answer, line]) => ({ station, answer, alarm: parseAlarm(line) })),
});

export const CHAINS: readonly ChainStory[] = [
  story(
    'Ödeme uykuya daldı',
    ['odeme', 'restart', 'Ödeme | Ödeme ekranı [dondu]. Diğer herkes de ona bakıyor.'],
    ['arama', 'restart', 'Arama | Arama, ödemeyi beklerken [kendisi de kilitlendi].'],
    ['uygulama', 'scale', 'Uygulama | Siteye giremeyen [90 bin kişi uygulamaya yüklendi].'],
  ),
  story(
    'Herkes aynı kampanyada',
    ['odeme', 'scale', 'Ödeme | Kampanya tuttu: [kasada dokuz katı kalabalık].'],
    ['ana-sayfa', 'scale', 'Ana Sayfa | Aynı kampanya: [vitrinde 120 bin kişi var].'],
    ['bildirim', 'ignore', "Bildirim | Kampanyanın [deneme mesajı] ekibe gitmiş: 'test'."],
  ),
  story(
    'Ufak bir düzeltme',
    ['giris', 'rollback', "Giriş | ['Ufak düzeltme' yayınlandı], kimse giriş yapamıyor."],
    ['ana-sayfa', 'rollback', 'Ana Sayfa | [Aynı düzeltmeden beri] menü yerinde yok.'],
    ['bildirim', 'restart', 'Bildirim | Onay kodları olanları görünce [donup kaldı].'],
  ),
  story(
    'Klima da pes etti',
    ['odeme', 'restart', 'Ödeme | Oda ısındı, ödeme ekranı [takılı kaldı], cevap yok.'],
    ['arama', 'scale', 'Arama | Bütün yük aramaya kaldı, [sıra beş katına çıktı].'],
    ['uygulama', 'ignore', 'Uygulama | [Test telefonları] da ısınmış. Çekmece sıcakmış.'],
  ),
  story(
    'Derbi uzatmalara gitti',
    ['giris', 'scale', 'Giriş | Uzatmalar başladı, [herkes aynı anda giriyor].'],
    ['ana-sayfa', 'restart', 'Ana Sayfa | Skor kutusu heyecandan [dondu], hâlâ 0-0 diyor.'],
    ['bildirim', 'scale', 'Bildirim | Penaltı oldu, [milyonlarca bildirim sırada].'],
  ),
  story(
    'Saatler şaştı',
    ['odeme', 'rollback', 'Ödeme | [Akşam değişen saat ayarından beri] fişler yarına kesiliyor.'],
    ['giris', 'restart', 'Giriş | Giriş ekranı [donup kaldı]. Saate bakıp iç çekmiş gibi.'],
    ['bildirim', 'rollback', 'Bildirim | [Aynı ayardan hemen sonra] hatırlatmalar bir gün erken.'],
  ),
  story(
    'Gece yarısı teslimatı',
    ['arama', 'restart', 'Arama | Sipariş araması [cevap vermeyi bıraktı].'],
    ['uygulama', 'scale', "Uygulama | 'Siparişim nerede' diyen [70 bin kişi aynı anda] girdi."],
    ['bildirim', 'rollback', "Bildirim | [Bugün yenilenen mesajdan beri] herkese 'kapıdayız' gidiyor."],
  ),
  story(
    'Bu kablo kimin?',
    ['giris', 'restart', 'Giriş | Giriş ekranı [dondu], dokununca da çözülmüyor.'],
    ['uygulama', 'rollback', 'Uygulama | [Bugün değişen kablodan beri] uygulama bağlanamıyor.'],
    ['arama', 'ignore', 'Arama | [Test ortamı] da kopmuş. Zaten kimse kullanmıyordu.'],
  ),
];
