import { voiceLine as l, type StationVoice } from './voice';

/**
 * The six voices of the office. Rules and the six tempers: ./voice.ts and
 * docs/game-design-faz-10.md. Ödeme is the worked example the others are written after.
 */
export const OFFICE_VOICES: Readonly<Partial<Record<'odeme' | 'giris' | 'ana-sayfa' | 'arama' | 'uygulama' | 'bildirim', StationVoice>>> = {
  odeme: {
    temper: 'drama',
    who: 'Parayla ilgili her şeye telaşlanır; kalıp lafı «Battık!». Bir kuruşu bile sahiplenir.',
    lines: {
      restart: [
        l('Battık!', "'Öde' düğmesi [basılı kalmış], geri çıkmıyor.", 'restart', 'Batan düğmeymiş, biz değil.'),
        l('İflas ettik!', 'Hesap makinesi [takıldı], aynı kuruşu sayıyor.', 'restart', 'O kuruşu ezberledim artık.'),
        l('Para gitti!', 'Ödeme ekranı [dondu], kimse ödeyemiyor.', 'restart', 'Geldi. Sarıldık.'),
        l('Bitti bu iş.', 'Kart okuyucu [cevap vermiyor], kartı da geri vermiyor.', 'restart', 'Kartı verdim. Zor oldu.'),
        l('Hepimiz işsiz kaldık!', 'Fiş yazıcı [sustu], kâğıt yarıda.', 'restart', 'İşe geri alındık. Zamsız.'),
      ],
      rollback: [
        l('Rakamlarımla oynamışlar!', '[Bu akşamki güncellemeden beri] indirim zam oldu.', 'rollback', 'Eski hâlim daha dürüsttü.'),
        l('Bana danışmadan yapmışlar!', '[Bugün değişen ödeme ekranı] kuruşu lira sanıyor.', 'rollback', 'Kuruşa haddini bildirdim.'),
        l('Battık!', '[Yeni sürümden beri] sepet toplamı ikiye katlanıyor.', 'restart', 'Batmadık. Az kalsın zengindik.'),
        l('Bittik, çekin fişi!', '[Bu akşam eklenen taksit seçeneği] tutarı sıfır gösteriyor.', 'restart', 'Sıfırı görünce gözüm karardı.'),
        l('Kepenk indi!', "[Bugünkü düzeltmeden sonra] 'Öde' düğmesi köşeye saklanmış.", 'restart', 'Kaldırdım. Buyurun, ödeyin.'),
      ],
      scale: [
        l('Tek kasayla yetişemem!', 'Gece indirimi başladı, [kasada 40 bin kişi sırada].', 'scale', 'İki kasa. İki kat telaş.'),
        l('Saymaya yetişemiyorum!', 'Maaşlar yattı, [herkes aynı anda ödüyor].', 'scale', 'Bölmeyin, baştan sayarım.'),
        l('Battık!', 'Çalışıyor ama [kuyruk kapıdan taştı].', 'restart', 'Batmak böyle olmuyormuş.'),
        l('Çöktüm!', 'Bilet satışı açıldı, [ödeme sırası durmadan uzuyor].', 'restart', 'Ayaktayım. Cüzdan elimde.'),
        l('Para akmıyor!', 'Akıyor; [gelen çok, tek kasa yetişemiyor].', 'restart', 'Akıyormuş. Hem de nasıl.'),
      ],
      ignore: [
        l('Zarar yok. İnanamıyorum.', "[Kendi kendine öten alarm]: 'Her şey fazla iyi.'", 'ignore', 'İyiliğe alışık değilim.'),
        l('Önemli değil, bir kuruşçuk.', 'Bir kuruşluk [deneme ödemesi] geldi.', 'ignore', 'Makbuzunu yine de kestim.'),
        l('Battık!', 'Hışırdayan [kedi], fiş rulosuyla oynuyor.', 'restart', 'Kedi fişi yedi. Gidere yazdım.'),
        l('İflas!', 'Uyarı [sınırın altında], satışlar gayet iyi.', 'restart', 'Erken iflas etmişim.'),
        l('Mahvolduk, her yer karardı!', '[Bekçi koridorun ışığını söndürmüş], ödeme çalışıyor.', 'restart', 'Aferin bekçiye. Elektrik para.'),
      ],
    },
    wrong: ['Paramla oynama.', 'Bunun faturası sana.', 'Yazdım bunu bir kenara.'],
    late: ['Kimse gelmedi. Faizi işliyor.', 'Vakit nakitti. Gitti.'],
  },
  giris: {
    temper: 'needy',
    who: 'Kapı görevlisi: ağır, kuralcı, hep yalnız; kalıp lafları «Tek kapıyım ben!», «Kime yetişeyim?», «Yanıma adam verin!».',
    lines: {
      restart: [
        l('Anahtar dönmüyor, kaldım.', 'Kapı [kilitlendi], doğru şifreyle de açılmıyor.', 'restart', 'Döndü. Buyurun, tek sıra.'),
        l('Dalmışım, nerede kalmıştık?', 'Şifre kutusu [dondu], yazılan harf görünmüyor.', 'restart', 'Kimlikte kalmıştık.'),
        l('Tek kapıyım ben!', "Bir kişi var, o da 'giriş yapılıyor' yazısında [takılı].", 'scale', 'Bir kişiymiş. Ben de tekim.'),
        l('Kime yetişeyim?', 'Kod gönderen hat [sustu], kimseye kod gitmiyor.', 'scale', 'Kimseye yetişmiyormuşum.'),
        l('Yanıma adam verin!', "'Şifremi unuttum' sayfası [cevap vermiyor].", 'scale', 'Adam verdiler. Adını unuttum.'),
      ],
      rollback: [
        l('Talimatta böyle yazmıyordu!', '[Bugün değişen şifre kuralı] doğru şifreyi geri çeviriyor.', 'rollback', 'Eski talimat ezberimdeydi.'),
        l('Defterimi değiştirmişler!', "[Yeni sürümden beri] herkese 'Sayın Misafir' diyor.", 'rollback', 'Adınız defterde duruyormuş.'),
        l('Tek kapıyım ben!', '[Bu akşamki güncellemeden beri] giriş düğmesi çıkış yapıyor.', 'scale', 'Çıkış ayrı iş. Ayrı maaş.'),
        l('Herkes bana bakıyor!', "[Bu akşam eklenen soruyu] kimse bilemiyor: 'Neden?'", 'scale', 'Nedenini ben de bilmiyordum.'),
        l('İki gözüm var, kime yetsin?', '[Bugünkü düzeltmeden sonra] şifreler açık açık görünüyor.', 'scale', 'Görmedim. Gördüysem unuttum.'),
      ],
      scale: [
        l('Tek kapıyım ben!', 'Maç bitti, [kapıda 90 bin kişi bekliyor].', 'scale', 'İki kapı olduk. Duygulandım.'),
        l('Kime yetişeyim?', 'Sınav sonuçları açıklandı, [herkes aynı anda giriyor].', 'scale', 'Hepsine yetiştim. Yazın bunu.'),
        l('Yanıma adam verin!', 'Kayıtlar açıldı, [sıra sokağın köşesini döndü].', 'scale', 'Adam geldi. Çay koyuyor.'),
        l('İki elim var benim!', '[Kod isteyenler beş katına çıktı], dağıtmaya yetişemiyor.', 'scale', 'Üçüncü el iyi geldi.'),
        l('İtmeyin, kimlik soruyorum!', 'Bilet çekilişi var, [kapıda izdiham].', 'scale', 'Kimse fotoğrafına benzemiyor.'),
      ],
      ignore: [
        l('Bir tıkırtı oldu, geçti.', 'İçeride biri dolaşıyor; [o sensin, nöbetçi].', 'ignore', 'Yine de kimliğini göreyim.'),
        l('Unutkandır, zararsızdır.', 'Biri şifresini unutmuş, sonra hatırlamış; [sorun yok].', 'ignore', 'Deftere öyle yazdım: unutkan.'),
        l('Tek kapıyım ben!', 'Kapıda kimse yok; [tatbikat zili] çalıyor.', 'scale', 'Zile de kimlik sordum.'),
        l('Kapıya yığıldılar!', "[Deneme kullanıcısı] 'aaa' kapıdan dönmüş.", 'scale', 'Aaa, gitmiş.'),
        l('Yanıma adam verin!', 'Kapıyı tırmalayan [kedi], başka gelen yok.', 'scale', 'Kedi de olur. İşe alındı.'),
      ],
    },
    wrong: ['Talimatta bu yok.', 'Sizi listede göremiyorum.', 'Bir işim daha oldu, sağ ol.'],
    late: ['Tek başıma bekledim. Yine.', 'Mesai arkadaşım olsa gelirdi.'],
  },
  'ana-sayfa': {
    temper: 'proud',
    who: 'Vitrin: ilk izlenimine düşkün, kusurunu kabul etmez; kalıp lafları «Tasarım böyle.» ve «Vitrinde kusur olmaz.».',
    lines: {
      restart: [
        l('Kıpırdayamıyorum. Bakmayın.', 'Görseller [yarıda takıldı], mankenin yüzü yok.', 'restart', 'Makyaj bitti. Bakabilirsiniz.'),
        l('Sesim kesildi. Nadirdir.', 'Duyuru köşesi [sustu], tek satır yazmıyor.', 'restart', 'Asaletimden susmuştum.'),
        l('Tasarım böyle.', 'Sayfa [bembeyaz dondu], hiçbir şey yüklenmiyor.', 'ignore', 'Renk de yakışıyormuş.'),
        l('Vitrinde kusur olmaz.', 'Menü [yarı yolda kilitlendi], ne iniyor ne çıkıyor.', 'ignore', 'Menü bana bakakalmış.'),
        l('Bu kazak yeter, çok şık.', 'Kayan afişler [takılı kaldı], ekranda hep aynı kazak.', 'ignore', 'Öbür kazaklar da fena değil.'),
      ],
      rollback: [
        l('Bu elbiseyi ben seçmedim!', '[Bugünkü yeni tasarımda] menü ortadan kaybolmuş.', 'rollback', 'Eski elbisem hâlâ oluyor.'),
        l('Saçımı kim boyadı?', '[Bu akşam değişen renklerle] yazılar görünmez olmuş.', 'rollback', 'Doğal rengim daha güzel.'),
        l('Tasarım böyle.', '[Bu akşamki güncellemeden beri] yazılar baş aşağı.', 'ignore', 'Baş aşağı da güzeldim.'),
        l('Vitrinde kusur olmaz.', "[Bugün asılan yeni afişte] 'BURAYA SLOGAN' yazıyor.", 'ignore', 'Slogan bendim zaten.'),
        l('Gizemli olmak istedim.', '[Yeni sürümden beri] fiyatların yerinde yıldız var.', 'ignore', 'Gizem bitti. Fiyatlar belli.'),
      ],
      scale: [
        l('Bu kadar hayran bana fazla!', 'Televizyona çıktık, [ziyaretçi seline yetişemiyor].', 'scale', 'Şöhret yordu. Devam etsin.'),
        l('Hepsine birden poz veremem!', '[Sayfaya aynı anda 200 bin kişi girdi], yavaşladı.', 'scale', 'Sol profilim herkese yetti.'),
        l('Vitrinde kusur olmaz.', 'Reklam tuttu; [300 bin kişi geldi, sayfaya sığmıyor].', 'ignore', 'Tek kusurum çok sevilmek.'),
        l('Ağırdan almak zarafettir.', 'İndirim duyuruldu, [gelen çok, sayfa yetişemiyor].', 'ignore', 'Hızlıyken de zarifmişim.'),
        l('Biraz ilgi, o kadar.', 'Adresimiz elden ele dolaştı, [20 kat ziyaretçiye yetmiyor].', 'ignore', 'Biraz dediğim, yirmi kat.'),
      ],
      ignore: [
        l('Vitrinde kusur olmaz.', '[Kendi kendine öten alarm] yine öttü, sayfa sapasağlam.', 'ignore', 'Alarm bana ıslık çalmış.'),
        l('Tasarım böyle.', '[Deneme sayfası] bomboş duruyor, adı üstünde.', 'ignore', 'İlk kez gerçekten böyle.'),
        l('Bir hayranım var, o kadar.', 'Sayfa 400 kez açılmış; [kedi tuşun üstünde uyuyor].', 'ignore', 'Kedi de zevkli hayvan.'),
        l('Bakan olmasa da güzelim.', 'Ziyaretçi azalmış; [herkes uyuyor, arıza yok].', 'ignore', 'Rüyalarında beni görüyorlar.'),
        l('Kusursuz bir giriş yaptım.', 'Sayfa bir saniyede açıldı, [sınırın altında].', 'ignore', 'Bir saniye beklettim, değdi.'),
      ],
    },
    wrong: ['Zevk meselesi. Sende yok.', 'Işığımı kapatıyorsun.', 'O eli vitrinden çek.'],
    late: ['Kimse bakmadı. Bana. Kimse.', 'Perdeyi kendim indirdim.'],
  },
  arama: {
    temper: 'random',
    who: 'Çokbilmiş: her seferinde başka bir teşhis koyar, hep emindir; kalıp lafları «Bence kesin …» ve «Açıklayayım: …».',
    lines: {
      restart: [
        l('Bence kesin uyuyakaldım.', 'Arama [cevap vermiyor], ne yazsan boş.', 'restart', 'Uykumda da biliyordum.'),
        l('Açıklayayım: tutukluk yaptım.', 'Filtreler [kilitlendi], hiçbiri seçilmiyor.', 'restart', 'Teşhis benden, tamir senden.'),
        l('Dedim size: güncellemeden.', "'Aranıyor' yazısı [takılı kaldı], hâlâ arıyor.", 'rollback', 'Suçluyu arıyordum. Benmişim.'),
        l('Sebebi belli: izdiham.', 'Sesli arama [sustu], tek kişiye bile ses vermiyor.', 'scale', 'Tek kişi de kalabalıktır.'),
        l('Bakmadan söyleyeyim: sağlam.', 'Sonuç listesi [yarıda donmuş], devamı gelmiyor.', 'ignore', 'Devamını ben biliyordum.'),
      ],
      rollback: [
        l('Bence kesin siz kurcaladınız.', "[Bugünkü güncellemeden beri] 'çorap' yazana çorba çıkıyor.", 'rollback', 'Çorba da ayağı ısıtır.'),
        l('Açıklayayım: siz bozdunuz.', "[Bugün değişen sıralama] en pahalıya 'en ucuz' diyor.", 'rollback', 'Ucuzu da en iyi ben bilirim.'),
        l('Bence kesin donmuşumdur.', "[Yeni sürümden beri] sonuçlar Z'den A'ya diziliyor.", 'restart', 'Alfabeyi tersten de bilirim.'),
        l('Basit: herkes aynı anda geldi.', '[Bu akşam eklenen öneri kutusu] herkese kürek öneriyor.', 'scale', 'Kürek herkese lazım bence.'),
        // The missing R in «alam» is on purpose; the fact explains it.
        l('Bence kesin yanlış alam.', "[Bugünkü düzeltmeden sonra] 'R' harfini tanımıyor.", 'ignore', 'O harfe gerek yoktu bence.'),
      ],
      scale: [
        l('Bence kesin kalabalıktan.', 'Dizi bitti, [herkes aynı anda sonunu soruyor].', 'scale', 'Sonunu biliyorum. Söylemem.'),
        l('Sırayla sorun, hepsi bende.', 'Elektrikler gitti, [saniyede 50 bin kişi mum arıyor].', 'scale', 'Mum ikinci çekmecede.'),
        l('Açıklayayım: takıldım.', 'Çalışıyor ama [soran çok, hepsine yetişemiyor].', 'restart', 'Takılmadım. Düşünüyordum.'),
        l('Herkes bilir: yeni tasarımdan.', 'Kar geliyormuş, [bot arayanların sırası uzuyor].', 'rollback', 'Yağacağını biliyordum zaten.'),
        l('Bence merak edilecek şey yok.', 'Bir tarif meşhur oldu, [arayanlara yetişemiyor].', 'ignore', 'Tarifin tuzu eksik, o kadar.'),
      ],
      ignore: [
        l('Bence kesin yanlış alarm.', 'Biri hayatın anlamını aramış, bulamamış; [arama sağlam].', 'ignore', 'Biliyordum. Nazik sormadı.'),
        l('Açıklayayım: ben iyiyim.', '[Deneme araması]: Arama kendi adını aramış.', 'ignore', 'Sonuç: ben. Beğendim.'),
        l('Bence kesin kilitlendim.', "Biri 'hiçbir şey' aramış, hiçbir şey çıkmış; [arıza yok].", 'restart', 'İstediğini buldum işte.'),
        l('Sebebi belli: sürümden.', 'Duyduğun ses [televizyondaki yarışma], arama gayet iyi.', 'rollback', 'O soruyu sunucudan önce bildim.'),
        l('Basit: izdiham.', 'Aynı kelime bin kez sorulmuş; [prova yapılıyor].', 'scale', 'Bininciyi de bildim.'),
      ],
    },
    wrong: ['Yanlış. Ama emindin, güzel.', 'Bunu bana soracaktın.', 'Ben olsam bilirdim.'],
    late: ['Cevabı biliyordum. Sormadın.', 'Gelmeyeceğini de biliyordum.'],
  },
  uygulama: {
    temper: 'blame',
    who: 'Tembel, elinden telefon düşmez; suç hep sizde: «Son güncelleme yüzünden!», «Beni siz bozdunuz!», «Eskiden böyle değildim.»',
    lines: {
      restart: [
        l('Kalkamıyorum, beş dakika…', 'Açılış ekranında [takılı kaldı], içeri geçmiyor.', 'restart', 'Tamam, kalktım.'),
        l('Parmağımı oynatamam.', 'Düğmeler [tepki vermiyor], basan bastığıyla kalıyor.', 'restart', 'Oynattım. Yoruldum.'),
        l('Son güncelleme yüzünden!', 'Harita [dondu], kurye kırk dakikadır aynı köprüde.', 'rollback', 'Kurye de beni suçluyor.'),
        l('Beni siz bozdunuz!', "Yükleme çubuğu [%99'da takıldı], kıpırdamıyor.", 'rollback', 'Son yüzde bire üşenmiştim.'),
        l('Eskiden böyle değildim.', 'Kamera [kilitlendi], herkes aynı pozda bekliyor.', 'rollback', 'Hep böyleydim aslında.'),
      ],
      rollback: [
        l('Son güncelleme yüzünden!', '[Bu akşamki sürümden beri] açılır açılmaz kapanıyor.', 'rollback', 'Dedim. Hep diyorum zaten.'),
        l('Beni siz bozdunuz!', '[Yeni güncellemeyle] herkesin dili Fransızca olmuş.', 'rollback', 'Mersi. Yani sağ olun.'),
        l('Eskiden böyle değildim.', '[Bugün gelen karanlık görünümde] yazılar da kararmış.', 'rollback', 'Eskiden okunuyordum.'),
        l('Bana ne taktınız böyle?', '[Bu akşam eklenen geri tuşu] herkesi dışarı atıyor.', 'rollback', 'Çıkarın onu. Oh.'),
        l('Pilimi siz bitirdiniz!', '[Bugünkü düzeltmeden sonra] pil on dakikada bitiyor.', 'rollback', 'Artık kendim bitiririm.'),
      ],
      scale: [
        l('Hepiniz birden gelmeyin!', 'Hediye dağıtılıyormuş, [herkes aynı anda içeri girdi].', 'scale', 'Gelin gelin, yer açıldı.'),
        l('Bunca işe tek ben mi?', 'Yağmur bastırdı, [taksi isteyenlerin sırası uzuyor].', 'scale', 'Taksiler yolda. Ben yatakta.'),
        l('Son güncelleme yüzünden!', 'Gol oldu, [mesaj yağıyor, hepsine yetişemiyor].', 'rollback', 'Golü de güncelleme attı.'),
        l('Bunu bana siz yaptınız!', 'Bayram geldi, [gelen bir milyon fotoğrafa yetişemiyor].', 'rollback', 'Yarısı aynı yeğenmiş. Sizin.'),
        l('Eskiden böyle değildim.', 'Dizide adı geçti, [on kat fazla indirene yetişemiyor].', 'rollback', 'Eskiden kimse indirmiyordu.'),
      ],
      ignore: [
        l('Bana bir şey olmaz, yatıyorum.', 'Telefon masadan düşmüş; [uygulama sapasağlam].', 'ignore', 'Uyanmadım bile.'),
        l('Dokunmayın, iyiyim böyle.', 'Birinin uykusu kaçmış, geziniyor; [her şey yolunda].', 'ignore', 'Baktı baktı, uyudu.'),
        l('Son güncelleme yüzünden!', '[Deneme telefonu] çekmecede duruyor, şarjı bitmiş.', 'rollback', 'Çekmeceyi de siz kapattınız.'),
        l('Beni siz bozdunuz!', 'Ekran kararmış; [üstünde kedi yatıyor], arıza yok.', 'rollback', 'Kediyi de siz aldınız işe.'),
        l('Ayarlarımla oynamışsınız!', 'Yazılar bulanık; [gözlüğünü takmamışsın nöbetçi].', 'rollback', 'Siz derken seni diyordum.'),
      ],
    },
    wrong: ['Bunu da siz yaptınız.', 'Bir siz eksiktiniz.', 'Yordunuz beni.'],
    late: ['Gelmediniz. Ben de yattım.', 'Telefona bakıyordum. Ya siz?'],
  },
  bildirim: {
    temper: 'useless',
    who: 'Susmaz ama konuya da gelmez; öğlenki mercimeği, yarının havasını ve birinin doğum gününü anlatır.',
    lines: {
      restart: [
        l('Öğlen mercimek vardı.', 'Zil [sustu], dürtünce de çalmıyor.', null, 'Limonu da vardı.'),
        l('Yarın parçalı bulutlu.', 'Tek cümlede [takıldı], aynı mesajı atıp duruyor.', null, 'Bulutlu. Bulutlu. Şaka şaka.'),
        l('Birinin doğum günü yaklaşıyor.', 'Hatırlatıcı [dondu], hiçbir şey hatırlatmıyor.', null, 'Geçmiş bile. Kutlu olsun.'),
        l('Dışarıda hava ne güzel.', 'Mesaj kutusu [kilitlendi], ne giren var ne çıkan.', null, 'Çıkmadım ama öyle duydum.'),
        l('Ben en çok maviyi severim.', "Okunmamış sayısı [3'te donmuş], okusan da değişmiyor.", null, 'Üçü de severim aslında.'),
      ],
      rollback: [
        l('Öğlen mercimek vardı.', '[Bu akşamki güncellemeden beri] her mesaj altı kez gidiyor.', null, 'Altı kâse içtim.'),
        l('Komşu perdeleri yıkamış.', "[Yeni sürümden beri] mesajları 'Annen' diye imzalıyor.", null, 'Bu arada anneni ara.'),
        l('Rüyamda balık gördüm.', '[Bugün değişen zil sesi] yüzünden herkes kapıya koşuyor.', null, 'Kapıdaki balık değilmiş.'),
        l('Yarın parçalı bulutlu.', '[Bugünkü düzeltmeden sonra] mesajlar yanlış kişiye gidiyor.', null, 'Başka şehrin havasıymış.'),
        l('Birinin doğum günü yaklaşıyor.', '[Bu akşam eklenen süslerden beri] mesajlar boş gidiyor.', null, 'Süsleri pastaya sakladım.'),
      ],
      scale: [
        l('Öğlen mercimek vardı.', 'Kampanya başladı, [iki milyon mesaj sırada bekliyor].', null, 'İki milyon kâse çıkmaz.'),
        l('Dizim sızlıyor.', 'Fırtına geliyor, [bütün şehir aynı anda haber bekliyor].', null, 'Dizim önceden biliyordu.'),
        l('Kek tarifi vereyim mi?', 'Sular kesilecekmiş, [herkese birden haber yetiştiremiyor].', null, 'Kesinti diye tarif yollamışım.'),
        l('Birinin doğum günü yaklaşıyor.', 'Yılbaşı mesajları [yığıldı: giden az, gelen çok].', null, 'Onu da araya sıkıştırdım.'),
        l('Bu çayın demi güzel olmuş.', 'Okullar tatil oldu, [mesaj kuyruğu durmadan uzuyor].', null, 'Çay bitene kadar hepsi gitti.'),
      ],
      ignore: [
        l('Öğlen mercimek vardı.', "[Deneme mesajı]: 'bir iki üç'. Yalnızca sana gelmiş.", null, 'Kâseleri sayıyordum.'),
        l('Saksıyı cama aldım.', "Herkese 'jjjjjjj' gitmiş; [kedi klavyeden geçmiş].", null, 'Saksıyı da o devirdi.'),
        l('Yarın parçalı bulutlu.', 'Bir mesaj iki saniye gecikmiş, [sınırın altında].', null, 'Bulut da gecikecekmiş.'),
        l('Çorabımın teki yok.', 'Titreyen telefon değil, [altındaki çamaşır makinesi].', null, 'Makineden çıktı. Mavi olan.'),
        l('Rüyamda balık gördüm.', 'Yangın zili çalıyor; [prova yapılıyor], yangın yok.', null, 'Balık yine de pişmiş.'),
      ],
    },
    wrong: ['Olur öyle. Çorba içer misin?', 'Bu da bir şey mi, geçen yıl…', 'Neyse. Hava da kapandı.'],
    late: ['Gelmedin, kendime anlattım.', 'Mercimek soğudu.'],
  },
};
