import { voiceLine as l, type StationVoice } from './voice';

/**
 * The six voices of Yelkovan island. Rules and the six tempers: ./voice.ts and
 * docs/game-design-faz-10.md. Pompa is the worked example the others are written after.
 */
export const ISLAND_VOICES: Readonly<Partial<Record<'fener' | 'duduk' | 'jenerator' | 'pompa' | 'telsiz' | 'iskele', StationVoice>>> = {
  pompa: {
    temper: 'drama',
    who: 'Evhamlı. Her damlada öldüğünü sanır; kalıp lafı «Öldüm!». Gerçekten bozulduğunda haklı çıkmanın tadını çıkarır.',
    lines: {
      restart: [
        l('Öldüm, bittim!', 'Kol [yarı yolda donmuş], kıpırdamıyor.', 'restart', 'Demiştim. Bu sefer demiştim.'),
        l('Sonum geldi.', '[Tıkandı], su gelmiyor.', 'restart', 'Gelmemiş. Tıkanmışım.'),
        l('Nabzım yok!', 'Motor [sustu], gösterge sıfırda.', 'restart', 'Geldi. Saymak ister misin?'),
        l('Vasiyetimi yazın.', 'Çark [takıldı], yarım turda kaldı.', 'restart', 'Vasiyet dursun, lazım olur.'),
        l('Kalbim durdu!', 'Vana [yarı açık kilitlenmiş].', 'restart', 'Atıyor. Biraz hızlı atıyor.'),
      ],
      rollback: [
        l('Bu parçayı vücudum reddetti!', '[Bugün taktığın yeni conta] uymadı, su püskürüyor.', 'rollback', 'Eskisiyle kan uyuşuyor.'),
        l('İçimi dışıma çevirmişsin!', '[Sabah boruların yerini değiştirdin], su ters akıyor.', 'rollback', 'İçim içimde, dışım dışımda.'),
        l('Öldüm!', '[Öğlen değiştirdiğin yağdan beri] kol ağır dönüyor.', 'restart', 'Midem kaldırmadı o yağı.'),
        l('Son nefesim bu.', '[Sabahki ayardan beri] su damla damla geliyor.', 'restart', 'Bir nefesim daha varmış.'),
        l('Hakkınızı helal edin.', '[Bugün taktığın yeni hortum] suyu sarnıca geri veriyor.', 'restart', 'Hakkınızı geri alın. Kaldım.'),
      ],
      scale: [
        l('Tek başıma yetişemiyorum!', 'Yağmur bastırdı, [sarnıç taşmak üzere].', 'scale', 'Yedek de evhamlı. Anlaşıyoruz.'),
        l('Bu kadar suyu içim almıyor.', 'Dalga bodruma doluyor, [bir pompa az geliyor].', 'scale', 'İki kişi içince bitiyormuş.'),
        l('Bitti, buraya kadarmış!', 'Su çekiyor ama [gelen su çektiğinden çok].', 'restart', 'Buradan sonrası da varmış.'),
        l('Gözüm karardı, gidiyorum.', '[İki sarnıç birden taşıyor], ancak birine yetişiyor.', 'restart', 'Yedek kolonya tuttu. Açıldım.'),
        l('Öldüm!', 'Çalışıyor ama [gücü yetmiyor], su yine yükseliyor.', 'restart', 'Ölmedim. Az gelmişim.'),
      ],
      ignore: [
        l('Kuruntu yapıyorum galiba.', '[Kedi Pusula su içiyor], sarnıç başında.', 'ignore', 'Kuruntuymuş. Huyum kurusun.'),
        l('Yanlış alarm galiba.', 'Yerde [iki damla yağmur], o kadar.', 'ignore', 'Dedim ya, galiba.'),
        l('Kalbim durdu!', '[Kovayı martı devirmiş]; pompa çalışıyor.', 'restart', 'İyiyim galiba.'),
        l('Öldüm, bittim!', 'Gümbürtü [gök gürültüsü], pompa tıkır tıkır.', 'restart', 'Gök gürlemiş. Üstüme alındım.'),
        l('Ruhum çekiliyor!', '[Kedi Pusula hortumu çekiştiriyor], pompa çalışıyor.', 'restart', 'Ruhum değil, hortummuş.'),
      ],
    },
    wrong: ['Ben demiştim, dinlemedin.', 'Şimdi gerçekten öleceğim.', 'Elin ağırmış. Morardım.'],
    late: ['Kimse gelmedi. Not ettim.', 'Yalnız öldüm.'],
  },

  fener: {
    temper: 'proud',
    who: 'Kibirli; bakılmak için yaşar, kusurunu asla kabul etmez («Kusursuzum.», «Bir şeyim yok.», «Bilerek yaptım.»), gerçekten iyiyken de övünür.',
    lines: {
      restart: [
        l('Takılmışım. Aramızda kalsın.', 'Kepenk [yarı yolda sıkışmış], ışığı örtüyor.', 'restart', 'Kimseye anlatmadın, değil mi?'),
        l('Donmuş olabilirim. Azıcık.', 'Kumanda kolunu çektin, [lambadan cevap yok].', 'restart', 'Azıcıktı, dedim.'),
        l('Poz veriyorum.', 'Mercek [takıldı], hep aynı kayaya bakıyor.', 'ignore', 'O kaya beni çok beğendi.'),
        l('Kusursuzum.', 'Lamba [yarı yanık kalakaldı], ne açık ne kapalı.', 'ignore', 'Yarım halim de kusursuzdu.'),
        l('Bir şeyim yok. Bakma öyle.', 'Mercek motoru [sustu], kule çıt çıkarmıyor.', 'ignore', 'Bak. Şimdi bakabilirsin.'),
      ],
      rollback: [
        l('Bunu bana sen giydirdin.', '[Bugün astığın yeni perde] ışığın yarısını kesiyor.', 'rollback', 'Bir daha kıyafetime karışma.'),
        l('Dünkü halim daha kusursuzdu.', '[Sabah taktığın yeni fitil] kurum saçıyor.', 'rollback', 'Bugün de dünkü kadar güzelim.'),
        l('Kusursuzum.', '[Bugün taktığın yeni cam] ışığı ikiye bölüyor.', 'ignore', 'İki ben, dünyaya fazlaydı.'),
        l('Bilerek yaptım.', 'Işık göğe vuruyor, [öğlen açısını değiştirdin].', 'ignore', 'Yıldızlar kıskansın diye.'),
        l('Bir şeyim yok.', '[Öğlen sürdüğün yağdan beri] mercek yalpalıyor.', 'ignore', 'Dans ediyordum. Bitti.'),
      ],
      scale: [
        l('Hayranım çok, ben bir tane.', 'Açıkta on tekne var, [tek ışık hepsine yetişmiyor].', 'scale', 'Hepsine birer bakış düştü.'),
        l('Bu sise ben bile azım.', 'Sis kalınlaştı, [ışık kayalıklara yetmiyor].', 'scale', 'İkimiz yettik. Çoğunu ben.'),
        l('Kusursuzum.', 'Tekneler çok açıldı, [ışık o kadar uzağa yetmiyor].', 'ignore', 'Ben kusursuzum. Mesafe değil.'),
        l('Loşluk bana yakışıyor, kalsın.', 'Gece zifiri karanlık, [bu ışık az geliyor].', 'ignore', 'Parlağı daha çok yakışıyor.'),
        l('Bir şeyim yok. Kıskanıyorlar.', 'Filo dağıldı, [tek ışık iki koya birden yetmiyor].', 'ignore', 'İki ışık. İkisi de ben.'),
      ],
      ignore: [
        l('Bir şeyim yok. Sadece güzelim.', 'Cama vuran [bir martı], içeriyi merak etmiş.', 'ignore', 'İmza istedi, vermedim.'),
        l('Kusursuzum. Sor herkese.', 'Merdivendeki ses [kedi Pusula], kuleye çıkıyor.', 'ignore', 'Kediye sordun mu? O da hayran.'),
        l('Ben bir an bile sönmem.', 'Işık bir an gitti sandın; [göz kırpmışsın].', 'ignore', 'Kırpma, bir şey kaçırırsın.'),
        l('Kusursuzum. Rakibim de yok.', 'Ufuktaki ikinci ışık [doğan ay], her şey yerinde.', 'ignore', 'Ay mı? Onunki ödünç ışık.'),
        l('Bilerek yaptım.', 'Kule uğulduyor: [rüzgâr], esince hep uğuldar.', 'ignore', 'Şarkı söylüyordum. Güzeldi.'),
      ],
    },
    wrong: ['Ben kusursuzum. Sen değilsin.', 'Bana daldın, yanlış bastın.', 'Herkesin içinde olacak iş mi?'],
    late: ['Beni beklettin. Beni!', 'Kimse bakmadı. Unutmam.'],
  },

  jenerator: {
    temper: 'blame',
    who: 'Yaşlı ve mızmız; ne olsa nöbetçinin bir şeyi ellediğini söyler («Yine neyi elledin?», «Sen bozdun.», «Dokunma dedim.»), bazen haklıdır, haksızken de geri adım atmaz.',
    lines: {
      restart: [
        l('Nefesim kesildi evlat.', 'Motor iki kez öksürdü, [sustu].', 'restart', 'Geldim, geldim. Bağırma.'),
        l('Belim tutuldu, kalkamıyorum.', 'Kayış [kasnağa sıkışmış], motor dönmüyor.', 'restart', 'Doğruldum. Yavaş, yavaş.'),
        l('Yine neyi elledin?', 'Marşa basıyorsun, [motordan cevap yok].', 'rollback', 'Ellememişsin. Şimdi elledin.'),
        l('Sen bozdun.', 'İbre [sıfırda donmuş], kıpırdamıyor.', 'rollback', 'Donmuşum. Yine de sen bozdun.'),
        l('Dokunma dedim, dokundun.', 'Gaz kolu [takıldı], ne hızlanıyor ne yavaşlıyor.', 'rollback', 'Dokundun, düzeldi. Hayret.'),
      ],
      rollback: [
        l('Yine neyi elledin?', '[Sabah taktığın yeni filtreden beri] kara duman çıkıyor.', 'rollback', 'Filtreyi ellemişsin. Bildim.'),
        l('Sen bozdun.', '[Bugün değiştirdiğin kayış] cırcır böceği gibi ötüyor.', 'rollback', 'Bu sefer gerçekten sendin.'),
        l('Bu yakıt kimin fikriydi?', 'Motor tekliyor, [öğlen başka bidona geçtin].', 'rollback', 'Bir daha fikrin gelirse sor.'),
        l('Dokunma dedim, dokundun.', '[Sabahki ayardan beri] ışıklar bir parlak, bir kısık.', 'rollback', 'Otuz yıllık ayardı o.'),
        l('Altıma ne koydun evlat?', '[Öğlen taktığın yeni takozdan beri] motor zıplıyor.', 'rollback', 'Bu yaşta zıplatma beni.'),
      ],
      scale: [
        l('Tek maaşla iki iş olmaz.', 'Fener de düdük de güç istiyor, [ikisine birden yetmiyor].', 'scale', 'İkinci maaş nerede?'),
        l('Herkes bana yükleniyor.', 'Fırtınada her şey açık, [motorun gücü az geliyor].', 'scale', 'Biraz da gençler taşısın.'),
        l('Yine neyi elledin?', 'Ayaz çöktü, [tek motor bütün ısıtıcılara yetmiyor].', 'rollback', 'Üşüyünce aklına geldim.'),
        l('Ayarımı sen kaçırdın.', 'Pompa tam güçte, [ışığa yetecek güç kalmıyor].', 'rollback', 'Pompaymış. Onu da sen şımarttın.'),
        l('Sen bozdun.', 'Motor sağlam ama [gereken gücün yarısına yetiyor].', 'rollback', 'Sağlammışım. Seni affetmedim.'),
      ],
      ignore: [
        l('Boş ver, yaşlılıktan.', 'Duman sandığın [soğukta çıkan buhar], motor iyi.', 'ignore', 'Sen de üflüyorsun, bak.'),
        l('Benlik bir şey yok.', 'Kulübedeki mırıltı motor değil, [kedi Pusula].', 'ignore', 'Benden iyi mırlıyor.'),
        l('Çatıya ne yaptın yine?', 'Çatıdaki tıkırtı [volta atan martı].', 'rollback', 'Kuşu da sen alıştırdın.'),
        l('Kapımın ayarını bozdun.', 'Kulübenin kapısını [rüzgâr çarptı], motor çalışıyor.', 'rollback', 'Rüzgârmış. Kapıyı kim açtı?'),
        l('Yine neyi elledin?', 'Duyduğu ses [kendi sesi]; motor gayet iyi.', 'rollback', 'Kendimmişim. Yine de elleme.'),
      ],
    },
    wrong: ['Sen bozdun. Şahidim var.', 'Dokunma dedim, buna dokundun.', 'İlyas Usta olsa anlardı.'],
    late: ['Gelmedin. Bunu da sen yaptın.', 'Bir kere lazım oldun, yoksun.'],
  },

  iskele: {
    temper: 'needy',
    who: 'Üşengeç; yerinden kalkmamak için hep yardım ister («Ben tek kişiyim.», «Biri daha gelsin.»), yardım gelince de oturup seyreder.',
    lines: {
      restart: [
        l('Kolum havada kaldı.', 'Vinç [takıldı], sandık yarı yolda asılı.', 'restart', 'İndirmeye üşenmiştim zaten.'),
        l('Kilitlendim. Dinleniyorum.', 'İskele kapısı [yarı açık sıkışmış], itsen de oynamıyor.', 'restart', 'Dinlenmem bitti, maalesef.'),
        l('Ben tek kişiyim.', 'Yanaşma çanı [sustu], ipini çekiyorsun, ses yok.', 'scale', 'Susunca biraz uyumuşum.'),
        l('Biri daha gelsin, çeksin.', 'Halat çıkrığı [kilitlenmiş], dönmüyor.', 'scale', 'Kendi dönüyormuş. Oh.'),
        l('Tek başıma yakamam bunu.', 'Düğmeye basıyorsun, [lamba cevap vermiyor].', 'scale', 'Yandı. Ben de yardım ettim.'),
      ],
      rollback: [
        l('Önceki kendi kendine dururdu.', '[Sabah attığın yeni düğüm] tutmuyor.', 'rollback', 'Duruyor. Ben de duruyorum.'),
        l('Eski yerinde rahattım ben.', 'Tekne tahtaya vuruyor, [öğlen lastikleri kaydırdın].', 'rollback', 'Rahatım yerinde. Uyandırma.'),
        l('Ben tek kişiyim.', '[Bugün astığın yeni tabeladan beri] herkes ters yanaşıyor.', 'scale', 'Tek kişiye tek tabela yeter.'),
        l('Tek başıma tutamıyorum!', '[Sabah taktığın yeni halat] uzun, tekne açılıyor.', 'scale', 'Tutuyormuşum. Hiç yormadı.'),
        l('Biri daha gelsin.', '[Bugün çaktığın yeni tahta] her adımda havalanıyor.', 'scale', 'Gelmesin. Tahtaya basar.'),
      ],
      scale: [
        l('Ben tek kişiyim!', 'Altı tekne birden yanaşıyor, [bağlanacak yer kalmadı].', 'scale', 'Saydım: gerçekten tek kişiydim.'),
        l('Biri daha gelsin.', 'Dalga büyüdü, [iki halat bu tekneye az geliyor].', 'scale', 'Geldi. Ben oturuyorum.'),
        l('Tek başıma olmaz bu.', 'Erzak teknesi çok yüklü, [bir vinç yetmiyor].', 'scale', 'İki vinç, sıfır ben. İdeal.'),
        l('Ben tek kişiyim, onlar sürü.', 'Balık bol çıkmış, [sandıklar iskeleye sığmıyor].', 'scale', 'Sandığın birine oturdum bile.'),
        l('Hepsine ben mi bakacağım?', 'Karanlıkta üç tekne yol arıyor, [tek lamba az geliyor].', 'scale', 'Bakmadım ama iyi geçti.'),
      ],
      ignore: [
        l('Kalkmaya değmez.', 'Uçta oturan [kedi Pusula], balık bekliyor.', 'ignore', 'Bana da bir tane tutsun.'),
        l('Esnedim, o kadar.', 'Gıcırtı [hafif rüzgârdan], halatlar sağlam.', 'ignore', 'Uykum var. Hep var.'),
        l('Ben tek kişiyim, basıyorlar!', 'Tahtadaki ayak sesi [bir martı], geziniyor.', 'scale', 'O da tek kişiymiş.'),
        l('Kalabalık geldi, yetişemem!', 'Fısıldaşanlar [iki sevgili], seni fark etmediler bile.', 'scale', 'Sevmek de yorucu iş.'),
        l('Biri daha gelsin.', 'Suda parlayan [ay ışığı], gelen tekne yok.', 'scale', 'Gelmesin. Manzarayı kapatır.'),
      ],
    },
    wrong: ['Yardım dedim, bu ne?', 'Tek kişiydim, yine tekim.', 'Bunu kim toplayacak? Ben mi?'],
    late: ['Bekledim. Zaten bekliyordum.', 'Biri gelsin dedim. Biri bile…'],
  },

  duduk: {
    temper: 'useless',
    who: 'Alıngan; küstü mü konuşmaz («…», «Hıh.», «Sana ne.», «Konuşmuyorum.»), derdi lafından anlaşılmaz, gönlü alınınca belli etmeden yumuşar.',
    lines: {
      restart: [
        l('…', 'Öterken birden [sustu], kolu hâlâ basılı.', null, 'Düt. Barıştık sanma.'),
        l('Hıh.', 'Vana [sıkışmış], hava boruya geçmiyor.', null, 'Hıh. Bu teşekkürdü.'),
        l('Konuşmuyorum.', 'Basıyorsun, basıyorsun, [düdükten ses çıkmıyor].', null, 'Konuştum. Ağzımdan kaçtı.'),
        l('Sana ne.', '[Aynı notada takılı kaldı], aralıksız ötüyor.', null, 'Lafım uzundu, bitti.'),
        l('Arkamı döndüm.', 'Düdüğün kolu [yarı yolda donmuş], inmiyor.', null, 'Biraz sana doğru döndüm.'),
      ],
      rollback: [
        l('Sana ne.', '[Öğlen taktığın yeni boru] sesi karaya veriyor.', null, 'Ben denize küsmemiştim ki.'),
        l('Hıh.', '[Sabahki ayardan beri] kaz gibi ötüyor.', null, 'Kaz dedin. Duydum.'),
        l('…', '[Bugün taktığın yeni contadan beri] ıslık çalıyor.', null, 'Küsken ıslık çalınmaz.'),
        l('Düşün, bulursun.', 'Susmak bilmiyor, [öğlen sen sıklaştırdın].', null, 'Buldun. Beklemiyordum.'),
        l('Konuşmuyorum.', '[Sabah değiştirdiğin hortum] hava kaçırıyor.', null, 'Hava kaçtı, laf kaçmadı.'),
      ],
      scale: [
        l('Hıh.', 'Sis koyulaştı, [sesi açıktaki tekneye yetmiyor].', null, 'İkimiz bağırdık. İyi geldi.'),
        l('Bana sorma.', 'Üç tekne birden yol soruyor, [tek düdük az geliyor].', null, 'Onlara küs değilim. Sana küsüm.'),
        l('…', 'Dalgalar çok gürültülü, [düdüğün sesi yetişmiyor].', null, 'Deniz de hiç susmuyor.'),
        l('Sen bilirsin.', 'Sis bitmek bilmiyor, [tek düdüğün nefesi yetmiyor].', null, 'Bilmişsin. İyi, peki.'),
        l('Konuşmuyorum.', 'Tam güçte ötüyor, [sesi karşı koya yetmiyor].', null, 'Biri geldi. Seni çekiştirdik.'),
      ],
      ignore: [
        l('Sana ne.', 'Borudaki tıkırtı [yuva arayan martı].', null, 'Kirayı konuşuyorduk.'),
        l('Hıh.', 'Üstündeki tüy yumağı [kedi Pusula], uyuyor.', null, 'Onunla küs değiliz.'),
        l('…', 'Boruyu [rüzgâr üflemiş], düdük sağlam.', null, 'Ben demedim, rüzgâr dedi.'),
        l('Küsüm.', 'Uzaktan öten [geçen bir gemi], selam veriyor.', null, 'Selam bana mıydı? Hıh. Peki.'),
        l('Sormadın ki.', 'Uluyan [geçen teknedeki köpek], düdüğe eşlik ediyor.', null, 'O beni dinliyor, bak.'),
      ],
    },
    wrong: ['Daha da küstüm.', 'Hıh. Belliydi.', 'Barışacaktım, vazgeçtim.'],
    late: ['Beklemiyordum zaten.', 'Gelmedin. Fark etmedim. Ettim.'],
  },

  telsiz: {
    temper: 'random',
    who: 'Dedikoducu; teknelerden duyduğu her şeyi kesin bilgi diye yayar («Duydun mu?», «Kesin bilgi.», «Benden duymuş olma.»), teşhisi her seferinde başkadır ve hep emindir.',
    lines: {
      restart: [
        l('Dilim tutuldu, düşün artık.', 'Hoparlör [sustu], ışığı yanıyor.', 'restart', 'Neler kaçırdım? Hemen anlat.'),
        l('Duydun mu? Biri kilitlenmiş.', 'Kanal düğmesi [sıkışmış], çevrilmiyor.', 'restart', 'Kilitlenen benmişim. Yayma.'),
        l('Kesin bilgi: sen kurcaladın.', 'Mikrofona basıyorsun, [telsiz cevap vermiyor].', 'rollback', 'Kaynağım çürük çıktı.'),
        l('Duydun mu? Hat kalabalıkmış.', 'Kadran [donmuş], ibre kıpırdamıyor.', 'scale', 'Kimse yokmuş. Ben uydurdum.'),
        l('Kesin bilgi: martı konuşuyor.', '[Aynı hecede takıldı], durmadan onu söylüyor.', 'ignore', 'Martı değilmiş, benmişim.'),
      ],
      rollback: [
        l('Kesin bilgi: bunu sen yaptın.', '[Sabah çevirdiğin antenden beri] hep aynı düğünü çekiyor.', 'rollback', 'Takıyı az takmışlar. Neyse.'),
        l('Benden duymuş olma: sensin.', 'Kanallar karıştı, [öğlen düğmelerin yerini değiştirdin].', 'rollback', 'Kimseye demedim. Az kişiye.'),
        l('Duydun mu? Telsiz donmuş.', '[Bugün taktığın yeni hoparlör] sesi boğuk veriyor.', 'restart', 'Telsiz benmişim. Donmamışım.'),
        l('Herkes beni arıyor, yetişemem.', '[Bugün taktığın yeni kablodan beri] sesler çift geliyor.', 'scale', 'Herkes değilmiş. Çift duymuşum.'),
        l('Kesin bilgi: hiçbir şey yok.', '[Sabah kısalttığın direkten beri] uzak tekneler duyulmuyor.', 'ignore', 'Duymayınca yok sandım.'),
      ],
      scale: [
        l('Herkes aynı anda anlatıyor!', 'Filo dönüyor, [çağrılar üst üste yığıldı].', 'scale', 'Hepsini dinledim. Anlatayım mı?'),
        l('İki kulağım az geldi.', 'Dokuz tekne birden arıyor, [tek kanal yetmiyor].', 'scale', 'Dört kulak, dokuz dedikodu.'),
        l('Kesin bilgi: hat donmuş.', 'Erzak teknesi çok uzakta, [sinyal oraya yetmiyor].', 'restart', 'Donan yok. Kaynağım üşümüş.'),
        l('Duydun mu? Ayarı bozmuşsun.', 'Sis bastı, [yol soranlara tek telsiz yetişmiyor].', 'rollback', 'Suç sisteymiş. Adını temizledim.'),
        l('Keyifleri yerinde, gülüyorlar.', 'Fırtına sesleri bastırıyor, [yayının gücü yetmiyor].', 'ignore', 'Gülmüyorlarmış. Bağırıyorlarmış.'),
      ],
      ignore: [
        l('Boş ver, maç konuşuyorlar.', 'Kanaldaki sesler [sohbet eden iki balıkçı].', 'ignore', 'Skoru söylemem, kavga çıkar.'),
        l('Önemli değil, türkü bu.', 'Şarkı [ağ toplayan balıkçıdan], keyfi yerinde.', 'ignore', 'Sesi kötü. Benden duymuş olma.'),
        l('Kesin bilgi: düğmem sıkışmış.', 'Tıkırdayan [kedi Pusula], düğmelere sürtünüyor.', 'restart', 'Düğmem iyi. Kedi daha iyi.'),
        l('Duydun mu? Kabloyu bozmuşsun.', 'Cızırtı sandığın [yağmur sesi], telsiz sağlam.', 'rollback', 'Yağmurmuş. Özür yayınlarım.'),
        l('Yüz kişi arıyor, yetişemem!', 'Arayan yok; [kaptan tayfadan çay istiyor].', 'scale', 'Yüz kişi değilmiş. Bir çaymış.'),
      ],
    },
    wrong: ['Bunu herkese anlatacağım.', 'Duydun mu? Yanlış basmışsın.', 'Kesin bilgi: o değildi.'],
    late: ['Gelmediğini duymayan kalmadı.', 'Anlatacaktım, gelmedin.'],
  },
};
