import { parseAlarm } from './alarms';
import type { Action, Alarm, Team } from './types';

/** One failure told from three desks. Each line still carries its own everyday clue. */
export interface ChainStory {
  readonly title: string;
  readonly parts: readonly { readonly team: Team; readonly answer: Action; readonly alarm: Alarm }[];
}

const story = (
  title: string,
  backend: readonly [Action, string],
  frontend: readonly [Action, string],
  mobile: readonly [Action, string],
): ChainStory => ({
  title,
  parts: ([['backend', backend], ['frontend', frontend], ['mobile', mobile]] as const).map(
    ([team, [answer, line]]) => ({ team, answer, alarm: parseAlarm(line) }),
  ),
});

export const CHAINS: readonly ChainStory[] = [
  story(
    'Veritabanı uykuya daldı',
    ['restart', 'order-db | Veritabanı [dondu]. Diğer herkes de ona bakıyor.'],
    ['restart', 'web-server | Site veritabanını beklerken [kendisi de kilitlendi].'],
    ['scale', 'app-api | Siteye giremeyen [90 bin kişi uygulamaya yüklendi].'],
  ),
  story(
    'Herkes aynı kampanyada',
    ['scale', 'payment-service | Kampanya tuttu: [ödeme trafiği 9 katında].'],
    ['scale', 'web-shop | Aynı kampanya: [sepette 120 bin kişi var].'],
    ['ignore', "push-worker | Kampanyanın [test bildirimi] ekibe gitmiş: 'deneme'."],
  ),
  story(
    'Ufak bir fix',
    ['rollback', "auth-service | ['Ufak fix' sürümü çıktı], kimse giriş yapamıyor."],
    ['rollback', "login-page | [Aynı sürümden beri] giriş butonu 'undefined' diyor."],
    ['restart', 'sms-code | Kod servisi olanları görünce [donup kaldı].'],
  ),
  story(
    'Klimalar da pes etti',
    ['restart', 'api-gateway | Sunucu ısındı, process [takılı kaldı], cevap yok.'],
    ['scale', 'image-service | Yük tek sunucuya bindi, [istekler 5 katına çıktı].'],
    ['ignore', 'device-lab | [Test telefonları] da ısınmış. Çekmece sıcakmış.'],
  ),
  story(
    'Derbi uzatmalara gitti',
    ['scale', 'api-gateway | Uzatmalar başladı, [trafik 11 katında].'],
    ['restart', 'live-score | Skor servisi heyecandan [dondu], hâlâ 0-0 diyor.'],
    ['scale', 'chat-api | Penaltı oldu, [saniyede 60 bin mesaj] geliyor.'],
  ),
  story(
    'Sertifika sürprizi',
    ['rollback', 'api-gateway | [Yeni sertifika deploy edildi], bütün bağlantılar koptu.'],
    ['ignore', "web-shop | [staging] de 'güvenli değil' diyor. Hiç olmadı ki."],
    ['rollback', 'android-app | [Yeni sertifikadan hemen sonra] uygulama bağlanamıyor.'],
  ),
  story(
    'Gece yarısı ekspresi',
    ['rollback', "order-db | [Az önceki deploy'dan beri] siparişler dünün tarihini atıyor."],
    ['restart', 'pdf-export | Fatura servisi tarihi görünce [kilitlendi].'],
    ['scale', "app-api | 'Siparişim nerede' diyen [70 bin kişi aynı anda] girdi."],
  ),
  story(
    'Cache boşaldı',
    ['scale', 'order-db | Cache silindi, [bütün trafik veritabanına indi]. CPU %98.'],
    ['restart', 'web-cache | Cache servisi boşalınca [cevap vermeyi bıraktı].'],
    ['ignore', 'app-tests | [Bilinen flaky test] de tam bu anı bekliyormuş.'],
  ),
];
