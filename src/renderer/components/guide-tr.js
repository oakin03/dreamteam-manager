// Rehber (Türkçe). Her bölüm: ne işe yarar, adım adım kullanım, düğmeler, kurallar,
// ipuçları ve sorun olursa ne yapılacağı. Sade dil, teknik ayrıntı yok.
export const GUIDE_TR = {
  title: "Rehber",
  subtitle: "Uygulamanın kullanım kılavuzu: her sayfa ne işe yarar, nasıl kullanılır, nasıl çalışır",
  search: "Rehberde ara…",
  empty: "Aramaya uyan konu yok.",
  head: { what: "Ne işe yarar?", steps: "Adım adım", buttons: "Düğmeler ve alanlar", rules: "Nasıl çalışır?", tips: "İpuçları", problems: "Sorun olursa" },
  intro: "DreamTeam Manager, oyundaki tekrar eden işleri senin yerine yapar: maç oynatır, günlük görevleri bitirir, Scout'tan oyuncu alıp hesaplar arasında takas eder, pazardaki satışları toplar, PVP / Kule / Go-up gibi modları oynar. İşlerin çoğu tarayıcı açmadan, arka planda yapılır ve yapılan her şey Aktivite sayfasına yazılır. Yeni başlıyorsan önce “İlk adımlar” ve “Temel kavramlar” bölümlerini oku.", // @strip(match)
  //@only(match) intro: "DreamTeam Match and Cards, oyundaki tekrar eden işleri senin yerine yapar: maç oynatır, günlük görevleri bitirir, PVP / Kule / Go-up / Daily Boss gibi modları oynar, turnuvalara kaydeder, kartlarını sentezler ve aktif eder. İşlerin çoğu tarayıcı açmadan, arka planda yapılır ve yapılan her şey Aktivite sayfasına yazılır. Yeni başlıyorsan önce “İlk adımlar” ve “Temel kavramlar” bölümlerini oku.",
  sections: [
    {
      id: "start", icon: "🚀", name: "İlk adımlar",
      what: "Uygulamayı ilk kez kuran biri için en kısa yol: hesapları ekle, ana hesabı seç, rolleri ver, sonra otomasyonları başlat.",
      steps: [
        "Hesaplar sayfasında “Hesap Ekle” ile oyun hesaplarını kullanıcı adı ve şifreyle ekle (çok sayıda yeni hesap gerekiyorsa “Hesap oluştur” ile toplu açabilirsin).", // @strip(basic)
        //@only(basic) "Hesaplar sayfasında “Hesap Ekle” ile oyun hesaplarını kullanıcı adı ve şifreyle ekle.",
        "Ana hesabını (kartları topladığın hesap) “Ana Yap” ile Main yap. Diğer hesaplar Side olur.",
        "Gerekirse Rol sütunundan hesaplara rol ver: Harcayıcı, Turnuva, 2. Main… (ayrıntısı “Temel kavramlar”da).", // @strip(match)
        //@only(match) "Gerekirse Rol sütunundan hesaplara rol ver: Turnuva, Dummy, 2. Main… (ayrıntısı “Temel kavramlar”da).",
        "Kartlar sayfasında “Yenile” ile ana hesabın kartlarını tara, sonra Oyuncu Listesi'nden oyunculara Kart / Satılabilir / Stok rollerini ver. Auto Trade neyi alacağına bu rollere bakarak karar verir.", // @strip(match)
        //@only(match) "Kartlar sayfasında “Yenile” ile ana hesabın kartlarını tara; Sentez ve Aktive et ana hesapla çalışır.",
        "Auto Play sayfasında hesapları seçip “Seçilileri Başlat”a bas: hesaplar maç oynamaya ve günlük rutini yapmaya başlar.",
        "Günlük plan anahtarlarını (Auto Play'in günlük durması, turnuva kaydı, PVP) açarsan bunlar her gün kendiliğinden yapılır.", // @strip(basic)
        "Bir şey ters giderse ilk bakılacak yer Aktivite sayfasıdır."
      ],
      buttons: [], rules: [],
      tips: [
        "Uygulamayı masaüstündeki ya da Başlat menüsündeki DreamTeam Manager kısayoluyla aç. Uygulama zaten açıksa kısayol yeni pencere açmaz, açık olanı öne getirir.", // @strip(match)
        //@only(match) "Uygulamayı masaüstündeki ya da Başlat menüsündeki DreamTeam Match and Cards kısayoluyla aç. Uygulama zaten açıksa kısayol yeni pencere açmaz, açık olanı öne getirir.",
        "Pencereyi kapatınca uygulamanın tepside çalışmaya devam etmesini Ayarlar → Uygulama davranışı'ndan seçebilirsin."
      ],
      problems: []
    },
    {
      id: "concepts", icon: "📘", name: "Temel kavramlar",
      what: "Rehberin ve uygulamanın her yerinde geçen kelimelerin anlamı.",
      steps: [],
      buttons: [
        ["Main (ana hesap)", "Kartları topladığın hesap. Auto Trade kart rollü oyuncuları buraya taşır ve karta çevirir; Kartlar, Sentez ve Aktive et bu hesapla çalışır."], // @strip(match)
        //@only(match) ["Main (ana hesap)", "Kartları topladığın hesap. Kartlar, Sentez ve Aktive et bu hesapla çalışır."],
        ["2. Main", "Main hesap seçili değilken main gibi çalışan yedek ana hesap."],
        ["Side (yan hesap)", "Main dışındaki hesaplar. Main dışındaki bütün roller (Turnuva, Harcayıcı, senin eklediklerin) diğer otomasyonlarda Side sayılır."], // @strip(match)
        //@only(match) ["Side (yan hesap)", "Main dışındaki hesaplar. Main dışındaki bütün roller (Turnuva, Dummy, senin eklediklerin) diğer otomasyonlarda Side sayılır."],
        ["Harcayıcı", "Auto Trade'de Satılabilir / Stok oyuncuları alıp pazara koyan yan hesaplar. TK'sını bu işe harcar; Main'in ve diğer Side'ların TK'sı korunur."], // @strip(match)
        //@only(match) ["Harcayıcı", "Otomatik Draft'ta Satılabilir / Stok oyuncuları alıp Fiyatlandırma'daki fiyattan pazara koyan yan hesaplar. TK'sını bu işe harcar; Main'in ve diğer Side'ların TK'sı korunur."],
        ["Kart rolü", "Main'e gidip yıldız karta çevrilecek oyuncu."],
        ["Satılabilir rolü", "Yan hesapta kalıp pazarda satılacak oyuncu."],
        ["Stok rolü", "Yan hesapta bekletilecek oyuncu. Yalnızca 30. seviye ve üstü hesaplar imzalar (o hesaplar maaşta %5 indirim alabilir)."],
        ["Ucuz oyuncu", "Fiyatı Auto Trade'deki “Maksimum fiyat”ın altında kalan oyuncu: rolüne bakılmadan Main'e gider ve karta çevrilir."], // @strip(match)
        ["Değer ve Base", "Değer, oyuncunun bugünkü fiyat değeridir; Base, oyuncunun inebileceği taban değerdir. Maaşı Base'inde ya da altındaki oyuncu BASE rozeti alır. Değeri Base'in altına düşen oyuncunun yarınki Base'i, değerinin %5 aşağısı olur."], // @strip(match)
        ["TK, APK, TIX", "Oyunun üç para birimi. Scout alımları ve takaslar TK ile, pazar ilanları APK ya da TIX ile yapılır."],
        ["Bench (yedek)", "Kadronun ilk 5 dışındaki 6 kişisi. Kadro en fazla 5 + 6 = 11 oyuncudur; ilk 5'e otomasyonlar asla dokunmaz."]
      ],
      rules: [
        "Oyun günü 19:00'da (TR) döner; günlük haklar (PVP, Daily Boss, Cheer, görevler) 19:10'da yenilenir.",
        "Oyuncu değerleri her gün 11:00'de (TR) değişir; uygulama yeni listeyi 11:05 civarında alır.",
        "Turnuvalar her gün 15:00'te (TR) başlar.",
        "Oyunun bazı işleri hesaba giriş ister. Bir hesaba giriş yapılınca o hesap başka bir yerde (ör. tarayıcıdaki oyun sekmesi) açıksa oradan çıkar. Okuma işleri (Scout listesi, posta, arkadaşlar) girişsiz yapılır." // @strip(match)
        //@only(match) "Oyunun bazı işleri hesaba giriş ister. Bir hesaba giriş yapılınca o hesap başka bir yerde (ör. tarayıcıdaki oyun sekmesi) açıksa oradan çıkar. Okuma işleri girişsiz yapılır."
      ],
      tips: [], problems: []
    },
    {
      id: "general", icon: "💡", name: "Genel kullanım",
      what: "Uygulamanın her yerinde geçerli kolaylıklar.",
      steps: [],
      buttons: [
        ["Tablo başlıkları", "Bir sütun başlığına tıklayınca o sütuna göre sıralanır; tekrar tıklayınca yön değişir, üçüncü tıklamada ilk sıraya döner. Sayılar, tarihler ve Grade'ler (D- … S+) doğru sırayla sıralanır."],
        ["Tüm otomasyonları durdur", "Sol alttaki düğme: çalışan her şeyi durdurur, Scout Avcısı dahil. Uygulamayı kapatıp açsan da durdurulmuş kalır; hiçbir iş kendiliğinden başlamaz. “Devam ettir” aynı işleri yeniden başlatır (uygulama arada kapandıysa Auto Play'i ve Scout Avcısı'nı)."], // @strip(basic,match)
        //@only(basic,match) ["Tüm otomasyonları durdur", "Sol alttaki düğme: çalışan her şeyi durdurur. Uygulamayı kapatıp açsan da durdurulmuş kalır; hiçbir iş kendiliğinden başlamaz. “Devam ettir” aynı işleri yeniden başlatır (uygulama arada kapandıysa Auto Play'i)."],
        ["Sarı şerit", "Oyuna bağlanılamayınca uygulama önce 5 saniye arayla 5 kez dener; hiçbiri tutmazsa şerit görünür ve 2 dakikada bir denenir. Bütün işler bekler, oyun gelince kendiliğinden devam eder."],
        ["Hesap grupları", "Aynı adla başlayıp sonu numaralı en az 3 hesap (Pipelne1–50, Trophy–Trophy10) tek grup olarak görünür. Grubun kutusu hepsini seçer, adına basınca grup açılır; açık bıraktığın gruplar hatırlanır."]
      ],
      rules: [
        "Maç oynayan her otomasyon (PVP, Kule, Go-up, Quiz, Daily Boss…) başlarken o hesaplardaki Auto Play'i durdurur ve bitince yeniden başlatır.",
        "Çalışan işe hesap ekleme: PVP, Kule, Go-up, Daily Quiz, Daily Boss, Elite Ascent, Professional, Magic Team, Secret Arena ve Toplu Başlat çalışırken hesap seçimi açık kalır; “Seçilenleri ekle” düğmesi seçili hesapları çalışan işe katar. Yeni hesaplar ve işi biten (hata verdi, durdu, bitti) hesaplar hemen başlar, hâlâ çalışan hesaplara dokunulmaz; diğer hesaplar durmaz. Toplu Başlat'ta eklenen hesap tikli olduğu sistemleri sırayla yapar. Sırayla (aralıklı) başlatılan Go-up'a ve Toplu Başlat / zamanlanmış görevin başlattığı tek bir moda buradan eklenmez: hesaplar Toplu Başlat'a eklenir.",
        "Oyun bir süre cevap vermezse (“No reply to …”) hesap durmaz: PVP, Kule, Go-up, Daily Boss, Elite Ascent, Professional ve Magic Team artan bir beklemeden sonra (15 sn, 30 sn … en çok 2 dk) kaldığı yerden devam eder; süren maç beklenir, oynanan maç sayısı korunur. 8 denemeden sonra hesap hata ile durur.",
        "Bir hesapta elle iş yaptığında (pazarda listeleme, kovma) o hesabı kullanan otomasyon yalnızca o hesap için bekler; diğer hesaplarda devam eder.", // @strip(match)
        "Kule, PVP, Go-up, Daily Quiz, Sentez, tekrar listeleme, Chat ve Auto Trade bitince Windows bildirimi gelir." // @strip(match)
        //@only(match) "Kule, PVP, Go-up, Daily Quiz, Sentez ve Chat bitince Windows bildirimi gelir."
      ],
      tips: [
        "Sol menüdeki sayılar: Auto Play'de çalışan hesap sayısı (mavi), toplanmayı bekleyen pazar satışı (yeşil), son bakışından beri gelen hata (kırmızı), Sosyal'de istek + okunmamış mesaj (kırmızı; yalnızca ödüllü posta varsa turuncu !).",
        "Sol menünün düzenini (liste adları, sıralar) Ayarlar → Menü düzeni'nden değiştirebilirsin."
      ],
      problems: []
    },
    {
      id: "home", icon: "🏠", name: "Günlük Özet",
      what: "Uygulamanın ilk sayfası. Seçtiğin günde bütün sistemlerin ne yaptığını tek sayfada sayar: maçlar, pazar, alım ve Auto Trade, draft, kartlar, ekipman, günlük işler ve hesaplar.", // @strip(match)
      //@only(match) what: "Uygulamanın ilk sayfası. Seçtiğin günde bütün sistemlerin ne yaptığını tek sayfada sayar: maçlar, kartlar, günlük işler ve hesaplar.",
      steps: [
        "Sayfa açılınca bugünün özeti gelir; bugün dakikada bir kendiliğinden yenilenir.",
        "Eski bir günü görmek için sağ üstteki tarih listesinden günü seç.",
        "Bir hesabın ne yaptığını görmek için alttaki “Hesap başına” bölümünü aç; hesaplar ad önekine göre gruplanır."
      ],
      buttons: [
        ["Kutular", "Her kutu o işin kaç kez yapıldığını ve kaç hesapta yapıldığını gösterir; para geçen işlerde APK / TIX toplamı da yazar. “a / b” yazan kutularda ilk sayı başarılı, ikincisi başarısız (ya da kaybedilen) sayısıdır."],
        ["Sıfır olanları gizle", "O gün hiç yapılmamış işlerin kutularını gizler; seçimin hatırlanır."],
        ["Yenile", "Özeti hemen yeniden hesaplar."],
        ["Hata / uyarı", "O günün Aktivite kayıtlarındaki hata ve uyarı sayısı."]
      ],
      rules: [
        "Sayılar Aktivite kayıtlarından hesaplanır; kayıtlar silinen (veri temizliğiyle eskiyen) günler listede görünmez.",
        "“Pazara eklenen oyuncu” Auto Trade, Draft, Scout Avcısı ve Trading Hall'un pazara koyduğu oyuncuların toplamıdır; tekrar listelemeler ayrı sayılır." // @strip(match)
      ],
      tips: ["Bir sayının ayrıntısı Aktivite sayfasındadır; orada aynı günün kayıtlarında arama yapabilirsin."],
      problems: []
    },
    {
      id: "accounts", icon: "👥", name: "Hesaplar",
      what: "Oyun hesaplarını eklediğin, düzenlediğin, sildiğin ve rollerini verdiğin yer. Ana hesap (Main) burada seçilir.",
      steps: [
        "“Hesap Ekle”ye bas, kullanıcı adı ve şifreyi gir, kaydet.",
        "Ana hesabın satırında “Ana Yap”a bas.",
        "Rol sütunundan her hesaba rol ver; yeni rol eklemek ya da renk seçmek için “Roller” düğmesini kullan.",
        "Satırları sürükleyerek sırayı değiştir; diğer sayfalar da bu sırayı kullanır."
      ],
      buttons: [
        ["Hesapları aç / Tarayıcıda aç","Üstteki “Hesapları aç” seçtiğin hesapları (arama, Tümünü seç), satırdaki ↗ düğmesi o hesabı bilgisayardaki Chrome (yoksa Edge) penceresinde kayıtlı şifreyle açar; giriş ve Cloudflare kontrolü kendiliğinden yapılır, her hesabın kendi Chrome profili olduğu için sonraki açılışta zaten girişlidir. “Aynı anda” kadar pencere açık kalır, birini kapatınca sıradaki açılır; açık hesabın diğer işleri (Auto Play vb.) pencere kapanana kadar bekler. “Durdur” sırayı boşaltır ve pencereleri kapatır."],
        ["Hesap Ekle", "Kullanıcı adı ve şifreyle yeni hesap ekler; rolünü de seçersin (varsayılan Alliance). Müşteri rolündeki hesaplar listelerde her zaman Main'in hemen altında görünür."],
        ["Düzenle / Sil", "Hesap bilgisini değiştirir ya da hesabı kaldırır."],
        ["Ana Yap", "Bu hesabı ana hesap yapar."],
        ["Yenile", "Seviye, TK, APK ve TIX'i oyundan yeniden okur."],
        ["Roller", "Rol ekler, siler ve rengini seçer. Main, 2. Main ve Alliance (eski adı Side) sabittir; silinmez, adı değişmez."],
        ["Rolle hızlı seçim", "Hesap seçilen her yerde (Günlük işler sekmeleri, PVP, Kule, Turnuva kaydı, Koç, Kart Fabrikası, Otomatik Draft, Ekipman, Çanta…) bir rol menüsü ve iki düğme var: \"Sadece bu rol\" seçimi o roldeki hesaplar yapar, \"Bu rol hariç\" o rol dışındaki bütün hesaplar. Sonra hesapları tek tek eklemeye ya da çıkarmaya devam edebilirsin."], // @strip(match)
        //@only(match) ["Rolle hızlı seçim", "Hesap seçilen her yerde (Günlük işler sekmeleri, PVP, Kule, Turnuva kaydı, Ekipman, Çanta…) bir rol menüsü ve iki düğme var: \"Sadece bu rol\" seçimi o roldeki hesaplar yapar, \"Bu rol hariç\" o rol dışındaki bütün hesaplar. Sonra hesapları tek tek eklemeye ya da çıkarmaya devam edebilirsin."],
        ["Hesap oluştur", "Ön ek, hesap sayısı, ortak şifre, logo ve yeni hesapların rolünü (varsayılan Alliance) sorar; hesapları toplu açar (aşağıda)."] // @strip(basic)
      ],
      rules: ["Giriş ve Cloudflare: oyun 22.12.2026 güncellemesiyle giriş sayfasındaki Cloudflare doğrulamasını kaldırdı; uygulama artık doğrudan giriş yapar, Chrome penceresi açılmaz. Oyun doğrulamayı geri getirirse (\"Security check failed\") uygulama doğrulamayı kendine ait küçük bir Google Chrome penceresinde kendisi yapar (Chrome ya da Edge kurulu olmalı; 1 dakika iş olmazsa kapanır); tıklama isterse o pencerede kutuyu işaretle. Oturumlar şifreli olarak saklanır, uygulama yeniden açılınca hesaplar tekrar giriş yapmaz. Uygulama açıkken oturumlar günde bir kontrol edilir ve süreleri uzatılır; oyun bir oturumu kapatmışsa o hesap bir sonraki işte kendiliğinden yeniden giriş yapar. Oyun bir isteği \"oturum yok\" diye reddederse o hesap hemen yeniden giriş yapar.", 
        "Şifreler bu bilgisayarda şifrelenmiş olarak saklanır.",
        "Kullanılabilir APK / TIX: hepsi ana hesaba aktarılsaydı kalacak miktar, x/y olarak gösterilir. y bütün hesapları sayar; x, 20'den az APK (TIX) olan yan hesapları saymaz, çünkü onlar ana hesaba aktarılamaz. Yan hesaplarda %5 kesinti yukarı yuvarlanır (en az 3); ana hesapta kesinti yoktur.", // @strip(match)
        "Hesap oluştur: her hesap için geçici bir mail adresi alınır, oyunda hesap açılır, takım adı ön ek + numara olur, takım kurulur, logo seçilir; hesap günlük rutine eklenir ve Auto Play'i başlatılır.", // @strip(basic)
        "Hesaplar 1, 5 ya da 10'ar 10'ar aynı anda açılır. Numara, o ön ekle kullanılan en yüksek numaradan devam eder; oyunda alınmış adlar atlanır.", // @strip(basic)
        "Oyun ya da mail sitesi reddederse ya da üst üste 5 hesap başarısız olursa işlem durur, zorlanmaz. Uygulama yarıda kapanırsa bir sonraki açılışta kaldığı yerden devam eder." // @strip(basic)
      ],
      tips: [
        "Hesaplar tarayıcı açmadan, oyunun kendi giriş isteğiyle oyuna girer; tarayıcı yalnızca bu olmazsa açılır. Bu, çok hesap aynı anda çalışırken bilgisayarı rahatlatır.",
        "Seviye, TK, TIX ve APK Auto Play çalışmasa da 30 dakikada bir okunur; seviye atlayan hesap Aktivite'ye yazılır."
      ],
      problems: [
        ["Bir hesap sürekli tarayıcıyla açılıyor", "Üst üste 3 hatadan sonra hesap kendiliğinden yeniden tarayıcısız girişi dener. Şifrenin doğru olduğunu Düzenle'den kontrol et."]
      ]
    },
    // @strip-begin(pro,basic,match)
    {
      id: "customer", icon: "🛡️", name: "Müşteri",
      what: "Müşteri rolündeki hesapların XP kazanmaması için: maç oynatan ya da XP veren her özellik bu hesaplarda kapalıdır, açmak istediğini bu sayfadan açarsın. Seçimler kaydedilmez; uygulama her açıldığında varsayılanlara döner.",
      steps: ["Hesaplar sayfasında hesaba Müşteri rolünü ver (sabit rol).","Müşteri sayfasında bu hesaplarda çalışacak özellikleri işaretle; varsayılan olarak yalnızca Daily Reward, Daily Sign-in, 600-Day Sign In ve turnuva kaydı açıktır.","Turnuvaya girecek müşteri varsa hesabı turnuva kaydı listesine ekle (“Turnuva kaydı” varsayılan olarak açık)."],
      buttons: [
        ["Anahtarlar","Daily Reward, Daily Sign-in, 600-Day Sign In, günlük görev ödülleri, Friendly / Group Match, turnuva kaydı, PVP, Kule, Go-up, Boss / Ascent / Professional / Magic, Big 3 antrenmanı, OTS, Daily Quiz, Daily Slot, Cheer, Draft, ittifak bağışı. Kapalı olan müşteri hesabında hiç çalışmaz."],
        ["İmzaları şimdi yap","Daily Sign-in ve 600-Day Sign In'i (açıksa) bütün müşteri hesaplarında hemen yapar; bugün yapılmışsa “bugün yapılmış” yazar."],
        ["Kartlar sekmesi","Kartlar sayfasının müşteri kopyası: Takımlar, Oyuncu Listesi, Sentez, Aktive Et. Ana Hesap yerine seçtiğin müşteri hesabında çalışır, kendi rolleri ve verileri vardır; senin Kartlar sayfanla aynı anda çalışabilir."],
        ["Kartlar / Ayarlar sekmeleri","Müşteri sayfası Kartlar sekmesiyle açılır; Ayarlar her zaman en sondadır. Müşteri › Kartlar senin Kartlar sayfanla aynı rolleri ve oyuncu rollerini kullanır (birinde değişen ötekinde de değişir); takip edilen takımlar ve Sıfırla yalnız müşterinin kendisi içindir, Sıfırla roller silmez. Müşteri › Kartlar'da da Kartlar sayfasındaki gibi altta sayfalar var: + ile yeni sayfa açılır, her sayfa kendi müşteri hesabıyla, kendi kart verisi ve sentez/aktivasyon ayarlarıyla aynı anda çalışır. Sekmede sayfada seçili hesabın adı yazar (hesap seçilmemişse No Team). Bir hesap aynı anda yalnız bir sayfada (senin Kartlar sayfaların dahil) sentez / aktivasyon yapar."],
        ["Müşteri hesapları tablosu","Daily Reward kademesi ve sayacı, son imzaların sonucu ve Auto Play'in çalışıp çalışmadığı."]
      ],
      rules: ["Daily Reward 6 kademeyi Auto Play olmadan da kendi sayacıyla toplar (XP vermez).","Daily Sign-in ve 600-Day Sign In her gün 19:12'de yapılır; uygulama 19:12'den sonra açıldıysa açıldıktan 1 dakika sonra.","Auto Play müşteri hesabında yalnızca hesabın kendi Play tuşuyla başlar; “Tümünü başlat”, seçili / grup / rol başlatma onu atlar.","Kapalı bir özellik müşteri hesabında oyuna hiç gönderilmez: toplu işler müşteriyi atlar (Aktivite'ye tek satır), elle seçilse bile oyun isteği engellenir."],
      tips: [], problems: []
    },
    // @strip-end
    {
      id: "social", icon: "💬", name: "Sosyal",
      what: "Her hesabın gelen kutusu, arkadaşları, özel sohbetleri, arkadaşlık istekleri ve engellediği oyuncular tek sayfada.",
      steps: [
        "Üstteki hesap şeridinden bir hesap seç. Kırmızı sayı istek + okunmamış mesajı, ✉ ödüllü postayı gösterir.",
        "Sekmelerden ne yapacağını seç: Gelen Kutusu, Arkadaşlar, Sohbet, İstekler, Engellenenler, Battle Pass."
      ],
      buttons: [
        ["Gelen Kutusu · Topla / Hepsini topla", "Postadaki ödülleri toplar; postaya tıklayınca içeriği açılır."],
        ["Arkadaşlar · Sohbet / Çıkar", "Sohbeti açar ya da arkadaşı listeden çıkarır (önce onay ister)."],
        ["Arkadaşlar · Scout", "O arkadaşın serbest oyuncu panosunu (6 oyuncu, 30 dakikada bir yenilenir) açar; oradan oyuncu imzalanabilir."],
        ["Sohbet", "Soldan arkadaş seç, mesajları oku ve yaz."],
        ["İstekler", "Gelen istekleri kabul et ya da reddet; gönderdiğin bekleyen istekleri iptal et. Arama, oyunun kendi aramasıyla her takımı adına göre ve kendi hesaplarını bulur."],
        ["Engellenenler · Engeli kaldır", "Engellediğin oyuncunun engelini kaldırır."],
        ["Battle Pass · Hesapları oku", "Bütün hesapların aylık Battle Pass durumunu okur (giriş yapmadan, aynı anda): ortak seviye ve XP, Season ve Forge ücretsiz ödül sayısı, günlük / haftalık görevler ve toplanabilir ödül sayısı. Satırdaki Aç düğmesi o hesabın görevlerini (günlük 9, haftalık 3) ilerlemesiyle gösterir."],
        ["Battle Pass · Ücretsiz ödülleri topla / Topla", "Seviyesi gelmiş ÜCRETSİZ ödüllerin hepsini toplar (hepsi için ya da satırdaki tek hesap için)."]
      ],
      rules: [
        "\"Tüm hesapların gelen kutusunu topla\": bütün hesapların ödüllü postalarını aynı anda toplar (giriş yapmadan okur, kimse oyundan atılmaz); ardından bütün hesapların Battle Pass ÜCRETSİZ ödüllerini de toplar. Sonuç bildiriminde ikisi de görünür.",
        "Battle Pass: Season ve Forge aynı XP'yi paylaşır (30 seviye, seviye başı 150 XP). XP: giriş 20; PK maçı 10 (günde 5); Professional 10 (günde 2); PVP 5 (günde 6); Friendly, Group, Draft, serbest oyuncu imzası günde bir kez 10; üretim / geliştirme / rafine / büyü 10 (günde 2). Haftalık görev 100 XP (20 PK, 15 PVP, 10 ekipman işlemi). Ücretli kısım ve biletler ASLA kullanılmaz; yalnızca ücretsiz ödüller toplanır.",
        "Okumalar giriş yapmadan yapılır; mesaj gönderme ve istek kabul etme hesabın kendi oturumuyla yapılır, hesap oyundan atılmaz.",
        "Uygulama her hesapta, rolünün süresinde (Ayarlar sekmesi) yeni istek, okunmamış mesaj ve ödüllü posta arar; varsa sol menüde sayı çıkar, Aktivite'ye yazılır ve Windows bildirimi gelir.",
        "Oyun sohbet geçmişini her gün 19:00 civarında siler; uygulama gördüğü mesajları saklar, böylece önceki günün sohbeti de okunabilir.",
        "Posta ödülleri kendiliğinden toplanmaz (2-3 haftada bir geldikleri için elle toplanır): “Tüm hesapların gelen kutusunu topla” düğmesini kullan.",
        "Ayarlar sekmesi: hesap ROLÜ başına (Main, 2. Main, Side, kendi rollerin…) rozet okuma süresini dakika olarak ayarlarsın ya da kapatırsın. Varsayılan Main ve 2. Main için 10 dakika, diğer roller için 60 dakikadır; bir hesap yalnızca rolünün süresi dolunca okunur. Kapalı rolün hesapları okunmaz ve sohbet arşivine alınmaz.",
        "Arkadaşlık isteği aramasında takım adının en az 2 harfi yazılır; oyunun kendi aramasıyla bütün takımlar ve kendi hesapların bulunur, arkadaşlık durumu da görünür."
      ],
      tips: [], problems: []
    },
    {
      id: "autoplay", icon: "▶️", name: "Auto Play",
      what: "Seçtiğin hesaplarda maçları otomatik oynatır ve her gün günlük rutini yapar: Daily Signin, 600 Günlük giriş, günlük görevler, ittifaktaki hesaplarda 100 TK bağış, 1 Dostluk Maçı, 1 Group Match (3v3 parti) ve görev ödüllerinin toplanması.",
      steps: ["IP yönlendirme kullanıyorsan Maç sayıları'nda her IP (ev IP'si ve her sunucu) ayrı görünür; üstteki düğmelerle IP seçilir. Her IP'nin kendi 20 yeri ve kendi en fazla 20 sonsuz hesabı var. “Son sonsuz”: her IP için bir hesap seçilebilir; maç sayısı 5 olur, 5 maçını kendi sırasında atar, sonra o IP'de sırada bekleyen hesap kalmayınca boş yerde sonsuz gibi devam eder, biri sıraya girerse maçı bitince yerini ona bırakır.", "Maç sayıları sekmesi: oyun aynı IP'den en fazla 20 takımın aynı anda PK maçında olmasına izin veriyor. Burada aynı anda kaç PK maçı açılacağını (1–20), her hesabın günlük maç sayısını (sayı ya da sonsuz; 19:00'da sıfırlanır) ve rollerin sırasını seçersin. Varsayılan: Main, 2. Main ve Side sonsuz (yer yettiği kadar), müşteri 0, diğer roller 5. Sayılı hesaplar sırayla oynar: biri maçlarının hepsini bitirince yer sıradakine geçer. Sayısı dolan hesap son maçı bitince yerini bırakır, listede gri 'Bugün bitti' görünür ve giriş yapmadan ertesi güne kadar bekler; kendi hesaplarımız birbiriyle eşleşmez. Toplu değer: seçili hesaplara ya da bir rolün bütün hesaplarına tek seferde sayı ya da Sonsuz verilir; grup satırındaki kutu bütün grubu seçer. Sonsuz yer sayısını aşarsa Hesaplar sırasıyla yer kalanlar sonsuz olur. Auto Play çalışırken bazı hesaplarda Tower, Go-up, Daily Boss, Elite Ascent, Professional, PVP, Secret Arena ya da Quiz başlatırsan (elle ya da zamanlayıcıyla; Group Match yardımı da) o hesapların Auto Play'i bekler ve PK yerleri diğer hesaplara geçer; bir hesabın işi bitince o hesap hemen PK sırasına döner (diğerlerinin bitmesini beklemez).", 
        "Tablodan hesapları işaretle (ya da üstteki gruptan/rol menüsünden seç).",
        "“Seçilileri Başlat”a bas. Tek hesap için satırdaki ▶ düğmesini kullan.",
        "Durum sütununda hesabın o an ne yaptığını ve son rakibini gör.",
        "Her gün aynı saatte durmasını istiyorsan Günlük plan'daki “Günlük durdurma”yı aç ve saatini seç." // @strip(basic)
      ],
      buttons: [
        ["▶ / ■", "Tek hesabı başlatır ya da durdurur."],
        ["Seçilileri Başlat / Durdur", "İşaretli bütün hesaplarda aynı anda."],
        ["Seçili rolleri başlat", "Rol menüsünden seçtiğin rollerdeki hesapları başlatır; seçimin hatırlanır."],
        ["Filtre sekmeleri ve arama", "Tümü / Çalışan / Duran / Sorunlu; arama kutusu hesap adına göre süzer."],
        ["Ödülleri topla", "Biten günlük görevlerin ve postanın ödüllerini hemen toplar."],
        ["Görevleri yenile", "Görevler sütununu oyundan yeniden okur."],
        ["Zamanla", "Bir görevi ileri bir saate kurar (bkz. Zamanlanmış görevler)."], // @strip(basic)
        ["Günlük plan · Günlük durdurma", "Her gün seçtiğin saatte (varsayılan 14:55, turnuvadan önce) bütün Auto Play'leri durdurur; istersen başka bir saatte aynı hesaplarda yeniden başlatır."], // @strip(basic)
        ["Günlük plan · Turnuva", "Her gün seçtiğin saatte (varsayılan 15:48) turnuva kaydını yapar."], // @strip(basic)
        ["Günlük plan · PVP", "Her gün seçtiğin saatte (varsayılan 05:01) PVP Arena görevini başlatır. PVP başlarken bu hesaplardaki bütün maç modları (Kule, Go-up, Boss, Ascent, Professional, Magic Team, Secret Arena) ve Toplu Başlat durur; PVP bitince yeniden başlar, Toplu Başlat kaldığı yerden devam eder. Her gün 19:02'de (TR) bitmemiş kalan günlük PVP görevi temizlenir; takılı bir görev ertesi günün PVP'sini engellemez. \"Hesapları gece / gündüz paylaştır\" açıksa sunuculara yük binmesin diye her IP'nin (ev IP'si ve Ağ yollarındaki her sunucu) hesapları hesap sırasına göre yarı yarıya bölünür: yarısı üstteki saatte gece arenasında (05:00), diğer yarısı ikinci saatte (varsayılan 17:01) gündüz arenasında oynar. Gün 19:10'da sıfırlanır, önce gece sonra gündüz arenası gelir: gece yarısının bitiremediği haklar gündüz oynanır, gündüz yarısının bitiremediği haklar sıfırlamada gider."], // @strip(basic)
        ["Daily Reward anahtarı", "Açıkken Stadyumdaki Daily Reward hediyesi Auto Play çalışmayan hesaplarda da süresi dolunca toplanır. Hepsi için tek bir lider hesap (Main / 2. Main değil; hesap sırasında ilk uygun hesap) sıradaki kademenin süresini bekler; süre dolunca bütün hesaplarda aynı anda toplanır (en fazla 200 hesap aynı anda). Zamanlayıcısı liderden farklı olan hesabın (elle toplanmış, bekleme süresi, başka kademe, maçta, hata) geri uyuşana kadar kendi bekleyicisi olur."]
      ],
      rules: [
        "Başlatma hesapları tek tek açar (rakipler farklı olsun diye); Durdur ise seçili hesapların hepsini aynı anda durdurur. Toplu başlatma arka planda sürer: Durdur'a (bu sayfadan, sayfadan çıktıktan sonra ya da “Tüm otomasyonları durdur” ile) basılınca sıradaki hesaplar hiç başlamaz, o an açılmakta olan hesap da açılır açılmaz durdurulur.",
        "Group Match: yalnızca lideri bizim hesap olan partilere girilir (Find match'e biz basarız); öyle bir parti yoksa yeni parti kurulur. Başkalarının partisine girilmez, ama başkaları bizim partimize katılabilir. Parti dolu olduğu halde 1 dakika Ready basmayan üye partiden çıkarılır. Maç bitince partiden çıkılır (partideki hesap Quick Play oynayamaz). Maaş sınırını aşan hesap Group Match oynayamaz.",
        "Günlük rutin 19:10'dan sonraki ilk başlatmada ya da çalışırken 19:12'de yapılır.",
        "Hesaplar Hızlı Oyun'u sırayla arar; böylece kendi hesapların birbirine denk gelmez. Rakip kendi hesabınsa turuncu görünür.",
        "Takım maaş sınırını aşarsa Auto Play o hesapta kendini durdurur ve uyarır.",
        "Günlük PK sınırı dolunca Hızlı Oyun o hesapta 19:10'daki sıfırlamaya kadar bekler; sıfırlamadan hemen sonra oyun hâlâ reddederse 5 dakikada bir yeniden dener (bütün gün beklemez).",
        "Gün dönümü: Auto Play çalışırken durdurup başlatmana gerek yok. 19:00–19:12 arası (oyunun günü dönerken) günlük rutin ve ödül toplama bekler; 19:12'de rutin her hesapta kendiliğinden başlar, rutin sürerken o hesap Quick Play'e girmez.",
        "Daily Reward günde 6 kademedir; tabloda “4/6 01:23:45” gibi (sıradaki kademe ve kalan süre) görünür, 6/6 olunca 19:00 beklenir.",
        "İttifak bağışı günde bir kez yapılır; TK yetmezse ya da hesap ittifaka yeni katıldıysa o gün atlanır.",
        "Üç günlük plan satırı birbirinden bağımsızdır; Turnuva ve PVP satırları ilgili sayfada en son seçtiğin hesapları kullanır.", // @strip(basic)
        "İlk beşte boş pozisyon yüzünden Hızlı Oyun başlamazsa oyunun “Auto Lineup”ı çağrılır ve sıradaki denemede maç başlar."
      ],
      tips: [
        "“Günlük” sütunu rutinin bugün bitip bitmediğini, “Görevler” kalan / toplam görevi gösterir.",
        "Yeni bir hesapta Daily Signin serisi (“Start my streak”) kendiliğinden başlatılır."
      ],
      problems: [
        ["Hesap “Maaş sınırı” diye durdu", "Takımın toplam maaşı oyunun sınırını aşıyor. Bench'ten oyuncu sat ya da kov, sonra yeniden başlat."],
        ["Hesap sürekli “maçta” görünüyor", "Hesap zaten bir maçtaysa o maçın bitmesi beklenir; maç bitince devam eder."]
      ]
    },
    // @strip-begin(basic)
    {
      id: "schedule", icon: "⏰", name: "Zamanlanmış görevler",
      what: "Bir işi ileri bir saate kurmanı sağlar: turnuva kaydı, pazar satışlarını toplama, dünkü ilanları tekrar listeleme ya da PVP Arena.", // @strip(match)
      //@only(match) what: "Bir işi ileri bir saate kurmanı sağlar: turnuva kaydı, pazar satışlarını toplama, dünkü ilanları tekrar listeleme, PVP Arena ya da Go-up.",
      steps: [
        "Auto Play sayfasında “Zamanla”ya bas.",
        "Görevi, saati, hesapları ve “Aynı anda / Sırayla” seçeneğini seç, kaydet.",
        "Bekleyen görevler listede görünür; istersen silebilirsin."
      ],
      buttons: [
        ["Görev", "Turnuva kaydı, Pazar: satışları topla, Pazar: dünkü ilanları tekrar listele, PVP Arena."], // @strip(match)
        //@only(match) ["Görev", "Turnuva kaydı, Pazar: satışları topla, Pazar: dünkü ilanları tekrar listele, PVP Arena, Go-up."],
        ["Aynı anda / Sırayla", "Hesaplar birlikte mi, yoksa aralarında bekleyerek tek tek mi çalışsın."]
      ],
      rules: [
        "Saat gelince seçili hesaplarda çalışan işler durdurulur, hazırlık süresi kadar beklenir, görev yapılır; bitince durdurulan işler kendiliğinden yeniden başlar.",
        "Uygulama görev sırasında kapanırsa, açılınca durdurulmuş işler yeniden başlatılır.",
        "Günlük plandaki turnuva ve PVP satırları her gün buraya tek seferlik görev ekler." // @strip(match)
        //@only(match) "Günlük plandaki turnuva ve PVP satırları her gün buraya tek seferlik görev ekler."
      ],
      tips: [], problems: []
    },
    // @strip-end
    // @strip-begin(match)
    {
      id: "cardfactory", icon: "🏭", name: "Kart Fabrikası",
      what: "Bir hedef hesaba yan hesaplardan istediğin sayıda ucuz oyuncu (Scout fiyatı maksimum fiyat ve altı) verip hepsini orada karta çevirir. Rol bakılmaz; Satılabilir, Stok ya da ekstra kart rolü yoktur. Sayaç çalışmalar arasında saklanır.",
      steps: [
        "Hedef hesabı, maksimum fiyatı (ör. 70 TK), kaç oyuncu olacağını (ör. 50000) ve aynı anda kaç yan hesabın çalışacağını (1–20) gir.",
        "Yan hesapları seç. Hedef hesap da kendi Scout'undan alır.",
        "İstersen “TK’yı kontrol et” ile hedefin TK'sının kalan oyunculara yetip yetmediğine bak. Yetmiyorsa başlatılmaz.",
        "Başlat'a bas. Durdurup sonra “Kaldığı yerden devam” dersen sayaç kaldığı yerden sürer (ör. 34567 → 50000)."
      ],
      buttons: [
        ["Başlat / Kaldığı yerden devam", "Sayaç 0'sa başlatır, değilse kaldığı yerden devam eder. Önce hedefin TK'sı kontrol edilir: kalan oyuncu × maksimum fiyat kadar TK yoksa başlamaz."],
        ["Baştan başla", "Sayacı 0'a çekip yeni hedefle başlar (önce sorar)."],
        ["Kart rolündeki oyuncuları da ekle", "Açıkken maksimum fiyatın altındakilere ek olarak Kart rolü verdiğin oyuncular da (Oyuncular / Kartlar sayfası) fiyatına bakılmadan alınır ve karta çevrilir. Bu yüzden harcanan TK, TK kontrolünün söylediğinden fazla olabilir: TK yetmiyor uyarısı çıkarsa “TK yetmese de başlat” ile geçebilirsin. Hedefin TK'sı biterse uyarı verip durur; hedefe TK aktarıp “Kaldığı yerden devam” dersin."],
        ["Hedef başına kart sayısı", "Birden fazla hedef seçince her hedefe ayrı kart sayısı girilebilir (ör. Yozgat 300, Eithan 500, OdunSpor 200); boş bırakılan hedef “Kaç oyuncu” sayısını kullanır. Sayısına ulaşan hedefin yan hesapları (elinde o hedefin oyuncusu kalmayanlar) hemen çalışmaya devam eden hedeflere rollerine göre bölünür, boşa durmaz; Aktivite’ye “sayısına ulaştı · yan hesapları diğer hedeflere geçti” yazılır. Durdur’dan sonra ya da hedef hata verip durduysa hesaplar taşınmaz."],
        ["Sıfırla", "Hedef sayıya ulaşınca sonuç (Tamamlandı, sayaç, hesap tablosu) ekranda kalır ve Başlat kapanır. Sıfırla (çalışmıyorken, önce sorar) sayacı ve son sonucu siler; hedefler, yan hesaplar, fiyat, oyuncu sayısı ve bitiş saati kalır. Yan hesaplarda / hedefte bekleyen fabrika oyuncuları da kalır, sonraki çalışmada hedefe verilip karta çevrilir. Sonraki Başlat 0'dan sayar."],
        ["Durdur", "Çalışan turlar biter; yan hesaplarda kalan oyuncular bir sonraki çalışmada hedefe verilir."],
        ["Bitiş saati", "İsteğe bağlı saat (SS:DD, sistem saati). Saat gelip durunca kutu boşalır. Saat gelince Kart Fabrikası Durdur'a basılmış gibi durur (sayaç kalır, sonra Devam edebilirsin) ve Aktivite'ye “Bitiş saati geldi, durduruldu” yazar. Saat şimdiden önceyse ertesi gün o saat sayılır. Boş = bitiş saati yok. Çalışırken değiştirilirse zamanlayıcı yeniden kurulur, silinirse iptal olur; çalışırken Başlat'ın yanında “… duracak” görünür."]
      ],
      rules: [
        "Her hesap kendi Scout'unu, günlük ücretsiz yenilemelerini (Callback eşyası kullanılmaz) ve mevcut arkadaşlarının Scout'larını kullanır; kimseyi arkadaş eklemez (diğer hesaplarımızın arkadaş listeleri dolmasın diye).",
        "Kadrosu dolan yan hesap oyuncularını hedefe takasla verir; takas odaları hedefte sırayla kurulur ve oda adı ile şifresi Auto Trade sayfasında girilenlerdir (Auto Trade'de girilmemişse fabrikanın kendi bilgileri kullanılır). Hedef kadrosu dolunca toplu karta çevirir. Oyun bir karta çevirmeden sonra 5 saniye yenisine izin vermez (o arada üst üste denenirse 2 dakika kilitler); bu yüzden çevirmeler 5,3 saniye arayla yapılır (dakikada ~11, her biri bütün yedek). Oyun “bekle” derse tam o kadar beklenir, başka bir ret olursa biraz sonra tekrar denenir ve iş durmaz.","Hedef de kendi Scout'unu ve arkadaşlarının Scout'larını tarar; kadrosu dolunca önce karta çevirir, sonra kaldığı yerden taramaya devam eder. Tararken yan hesapların takası beklemez (hedef yalnız tek bir imza ya da karta çevirme anında meşguldür).","Bizim hesaplarımızın Scout'unu her hesap kendi sırasında kendisi alır (arkadaş Scout'u 10 dakika kuralına takılmamak için); kapalı ya da boş bulunan bir arkadaş Scout'u bütün hesaplar için hatırlanır, tekrar tekrar okunmaz.",
        "Sadece bu servisin aldığı oyuncular takas edilir ve karta çevrilir; hesapların kendi oyuncularına dokunulmaz.",
        "Takaslar 5'erli yapılır (oyunun takas sınırı); yan hesap daha fazla oyuncu bulamadıysa elindekini daha az oyuncuyla verir. Hedef kendi aldıklarını 6 olunca, takasla aldıklarını her 5'te karta çevirir; tam bir takasa yeri yoksa önce karta çevirir, sonra takası alır. Hedef sayıdan fazla oyuncu alınmaz (49 995 yapıldıysa ve hedef 50 000 ise yalnız 5 oyuncu daha alınır). Durdur yeni oyuncu almaz: alınmış oyuncuları hedefe verip karta çevirir, sayaca ekler, sonra durur (Hemen durdur beklemeden durur); bitiş saati de böyle durdurur. Hazırlık düğmesi seçili hesapların (hedef + yan) yedeklerini okur; “karta çevir” diye işaretlediğin oyuncuları (fabrikanın almadığı, senin aldığın oyuncular da) hedefe takaslayıp karta çevirir ve sayaca ekler. Yarım kalan fabrika oyuncuları önceden işaretli gelir ve onlar da biter; yeni oyuncu alınmaz. Takas edilemeyen oyuncular (ilk 5, ekipmanlı, geçici, X, 1 maaşlı) seçilemez.",
        "Auto Trade'in kullandığı hesaplar seçilemez; çalışırken bu hesaplarda Auto Play ve diğer işler durur, bitince geri başlar."
      ],
      tips: ["Asıl darboğaz Scout'ta çıkan ucuz oyuncu sayısıdır: ne kadar çok yan hesap, o kadar hızlı."], problems: []
    },
    // @strip-end
    // @strip-begin(match)
    {
      id: "autotrade", icon: "🔁", name: "Auto Trade",
      what: "Scout'tan uygun oyuncuları alır ve hesaplar arasında takasla doğru yere taşır: Kart rollü ve ucuz oyuncular Main'e gidip karta çevrilir; Satılabilir / Stok oyuncular yan hesaplarda ya da Harcayıcılarda kalıp pazara konur. Kadronun ilk 5'ine asla dokunulmaz.",
      steps: [
        "Önce Kartlar sayfasında oyunculara rollerini ver (Kart, Satılabilir, Stok). Auto Trade yalnızca rolü ya da fiyatı uyan oyuncuları alır.",
        "Hesaplar bölümünden çalışacak hesapları seç. Main işaretli değilse bu çalıştırmada main gibi davranacak hesabı seç.",
        "Roller bölümünde hangi rolün hangi yöne gideceğini seç: Side → Main (karta çevrilecekler), Main → Side (yan hesapta kalacaklar).",
        "Maksimum fiyatı gir: bu fiyat ve altındaki oyuncular rolüne bakılmadan Main'e gider ve karta çevrilir (50'nin altı = yalnızca roller).",
        "Trade odası adını ve şifresini gir; Döngü'yü seç (Tek tur, Belirli sayıda, Sonsuz) ve aynı anda kaç hesabın çalışacağını yaz (1–6, önerilen 3).",
        "Harcayıcı kullanacaksan “Arkadaş Scout'larını kullan”ı aç ve TK tabanını ayarla. Satış fiyatlarını “Otomatik Fiyatlandırma” sekmesinde gir.",
        "“Başlat”a bas. Başka bir sistem bu hesapları kullanıyorsa uyarılırsın; “Durdur ve başlat” ile devam edebilirsin.",
        "Bench'inde önceden oyuncu olan hesaplar için her oyuncuya karar ver: Pazarda listele, Trade'e dahil et, Karta çevir, Kov ya da Hiçbir şey yapma. Maaşı 1 olan takas edilemez oyuncular için yalnız Kov ve Hiçbir şey yapma vardır. Bu kararlar Scout taramasından önce, bütün hesaplarda toplu olarak uygulanır; sonradan bench'e gelen oyuncuya dokunulmaz.",
        "Hazırlık: Başlat'ın yanındaki Hazırlık düğmesiyle (ya da başlatma penceresindeki Sadece hazırlık yap ile) bench kararlarını Auto Trade'i başlatmadan yaptırırsın: pazara koyulacaklar listelenir, kovulacaklar kovulur, Trade'e dahil et / Karta çevir oyuncuları hemen main'e verilir ve main karta çevirir, Satılabilir'ler harcayıcıya gider. Scout taranmaz. 1 saat içinde Auto Trade başlatırsan bu hesaplar tekrar kontrol edilmez.",
        "Çalışırken Canlı durum'dan hangi hesapta ne yapıldığını izle. Bitince yan hesaplarda kalanları “Pazara listele”den sat."
      ],
      buttons: [
        ["Ekipmanlıları gizle / göster (Hazırlık / başlatma penceresi)","Bench tablosunun üstündeki düğme, üstünde ekipman takılı yedekleri gizler ya da gösterir; ekipmanlı oyuncunun yanında kaç parça taktığı yazar. Gizliyken toplu seçim düğmeleri yalnızca görünen oyunculara uygulanır. Seçim hatırlanır."],
        ["Ekipmanlıları gizle / göster (Hazırlık / başlatma penceresi)","Bench tablosunun üstündeki düğme, üstünde ekipman takılı yedekleri gizler ya da gösterir; ekipmanlı oyuncunun yanında kaç parça taktığı yazar. Gizliyken toplu seçim düğmeleri yalnızca görünen oyunculara uygulanır. Seçim hatırlanır."],
        ["Toplu seçim (Hazırlık / başlatma penceresi)","Bench tablosunun üstündeki Tümünü pazara koy / trade'e dahil et / karta çevir / kov / sıfırla düğmeleri bütün oyuncuların seçimini birden işaretler; birden çok hesap varsa her hesabın başında aynı düğmeler o hesap için de var. Hiçbir şey hemen yapılmaz: listeyi kontrol edip istediğini tek tek değiştirir, alttaki düğmeyle onaylarsın. Bir oyuncuya uymayan seçim (ör. sadece kovulabilen oyuncuya karta çevir) o oyuncuyu değiştirmez."],
        ["Başlat / Duraklat / Devam ettir", "Duraklat işi güvenli bir noktada bekletir; beklerken harcayıcılar ellerindeki oyuncuları pazara koyar (ucuz oyunculara dokunulmaz). Devam ettir kaldığı yerden sürdürür."],
        ["Durdur / Kaldığı yerden devam et", "Durdurur; durmadan önce yan hesaplarda main'i bekleyen ucuz oyuncular main'e verilir (main'in TK'sı yetmezse kovulur) ve harcayıcılar oyuncularını pazara koyar. Ekranda kalan işlem sayısı ve geri sayan tahmini süre görünür. Sonra kaldığı yerden sürdürebilirsin."],
        ["İlerlemeyi sıfırla", "Kayıtlı ilerlemeyi siler, her şeye baştan başlanır."],
        ["Hesap rollerine göre kurallar", "Main dışındaki her hesap rolü için Scout'tan neyin imzalanacağını sınırlar (Satılabilir / Kart / Ucuz) ve role kendi fiyat sınırını verir. Harcayıcı satırı da geçerlidir."],
        ["Sadece Satılabilir ve Stok oyuncuları al", "Varsayılan olarak kapalı. Açıkken Kart ve fiyat sınırının altındaki ucuz oyuncular alınmaz; yalnızca Satılabilir ve Stok alınır. Bu modda main kendi sırasında Scout'unu ve arkadaş listelerini tarar, aldıklarını harcayıcılara verir ve kapanır; sonra 10 yan hesap main'i hiç açmadan aynı anda çalışır, her biri oyuncularını o an boşta olan ayrı bir harcayıcıya verir ve harcayıcı onları hemen pazara koyar (boşta harcayıcı yoksa yan hesap kendisi listeler)."],
        ["Base oyuncuları satılabilir olarak değerlendir", "Alımda ödenen gerçek maaşı Base'inde ya da altında olan, bir takımdaki oyuncular Satılabilir sayılır ve karta çevrilmez."],
        ["Ertesi günün Base değerini kullan", "Maaş, yarınki Base ile (Base × 0,95) karşılaştırılır: Base 50 iken 50 maaşlı oyuncu Base sayılmaz, 48 maaşlı sayılır."],
        ["Arkadaş Scout'larını kullan (Harcayıcı ağı)", "Hesaplar kendi Scout'larından sonra arkadaşlarının Scout'larına da bakar. Arkadaşlıkları Auto Trade kurar; Main'in arkadaş listesine dokunulmaz. Bu çalıştırmada sırası henüz gelmemiş bir Harcayıcının Scout'undaki Satılabilir / Stok oyuncuya başka hesap dokunmaz; onu Harcayıcı kendi sırasında kendisi alır (takasla geri vermeye gerek kalmaz). Harcayıcıların aldığı Satılabilir / Stok oyuncular her yan hesabın sırası biter bitmez pazara konur (tur sonunu beklemez). Auto Trade başka bir iş (ör. elle listeleme) yüzünden durursa harcayıcılar yine önce listeler; bunu sadece senin ikinci kez Durdur'a basman keser."],
        ["Otomatik Fiyatlandırma sekmesi", "Harcayıcıların Satılabilir ve Stok oyuncuları hangi fiyatla pazara koyacağı. Üstte iki varsayılan fiyat var: Satılabilir (başlangıçta 20 APK) ve Stok. Altta Satılabilir ya da Stok rolü verilmiş her oyuncu için: kendi fiyatı, %5 indirimli alınırsa kullanılacak fiyat ve “Sadece Lv30+” kutusu. Normal ya da %5 indirimli fiyatından biri eksik olan oyuncular turuncu işaretlidir ve “Fiyatı girilmemiş” süzgecinde görünür (“İndirimsizse kov” seçili oyuncuda yalnızca indirimli fiyat gerekir); fiyat yazarken satır listeden kaybolmaz. Fiyatı olmayan oyuncu varsayılan fiyatla listelenir. Rol sütunundaki × rolü kaldırır (oyuncu listeden çıkar), “+ rol” rol ekler. “Listeye oyuncu ekle” ile isim arayıp oyuncu seçince hangi rolle (Satılabilir / Stok) gireceği sorulur; rolsüz oyuncu bu listede olamaz. Değişiklikler hemen kaydedilir, Auto Trade çalışırken de geçerlidir."],
        ["%5 indirimli fiyat", "Oyuncu Lv30+ bir hesapla %5 indirimle alındıysa (Base olsun olmasın) bu fiyat kullanılır. Örnek: değeri 2470 olan bir oyuncu indirimle 2347'ye alınırsa, onun için girdiğin indirimli fiyatla listelenir. Boş bırakırsan normal fiyatı kullanılır."],
        ["Sadece Lv30+", "İşaretlediğin Satılabilir oyuncuyu Stok gibi yalnız Lv30+ hesaplar alır: önce Lv30+ bir Harcayıcı, yoksa geçici arkadaşlıkla Lv30+ başka bir hesap. Stok oyuncular için bu her zaman açıktır."],
        ["İndirimsizse kov", "İşaretlediğin oyuncu %5 indirimle alınmadıysa harcayıcı onu pazara koymaz, kovar; indirimle alındıysa normal şekilde listelenir. Çöp kopyalardan kurtulmak içindir. Kovma geri alınamaz; kutuyu işaretlerken onay sorulur ve her kovma Etkinlik'e yazılır."],
        ["Hesap başına Harcayıcı arkadaş", "Her hesabın kaç Harcayıcıyla arkadaş olacağı; biri TK bitirince sıradaki alır."],
        ["Harcayıcı TK tabanı", "Alımdan sonra bu TK'nın altına düşecek Harcayıcı kullanılmaz."],
        ["Arkadaş ağını şimdi kur", "Arkadaşlıkları turu beklemeden hemen kurar."],
        ["Harcayıcı pazar listesi", "Harcayıcıların pazara koyduğu oyuncular: Değer, Maaş, Base ve satış fiyatı. Satırları seçip “Seçilileri tekrar listele” ya da “Seçilileri pazardan çıkar ve kov” diyebilirsin; her satırın kendi düğmeleri de var."],
        ["Pazara listele", "Bitişte yan hesaplarda kalan oyuncular: fiyat ve para birimi seç, listele. Satırdaki Kov / Tümünü kov oyuncuları kovar (önce sorar)."],
        ["Karta çevrilen oyuncular", "Bu çalıştırmada ve toplamda karta çevrilen oyuncuların sayısı; “Tabloyu sıfırla” sayıları siler."],
        ["Bitiş saati", "İsteğe bağlı saat (SS:DD, sistem saati). Saat gelip durunca kutu boşalır. Saat gelince Auto Trade Durdur'a basılmış gibi durur (aynı toparlama) ve Aktivite'ye “Bitiş saati geldi, durduruldu” yazar. Saat şimdiden önceyse ertesi gün o saat sayılır. Boş = bitiş saati yok; çalışırken değiştirilebilir ya da silinebilir. Uygulama kapanıp açılırsa ve Devam edilirse saat hâlâ geçerlidir (geçmişse hemen durur). Birden fazla hedefte her hedef kendi çalışmasını aynı saatte durdurur."]
      ],
      rules: ["Sadece Kart oyuncularını al: yalnızca Kart rolündeki oyuncular alınır ve hedef hesapta karta çevrilir; ucuz oyuncular, Satılabilir, Stok ve Base alınmaz. \"Sadece Satılabilir ve Stok\" ile birlikte seçilemez.", "Yapacak işi olmayan side hesaplara giriş yapılmaz: her side'ın Scout'u ve arkadaşlarının Scout'ları girişsiz okunur; alınacak oyuncu yoksa, ücretsiz yenileme hakkı kalmadıysa (ve Callback eşyası kullanılmıyorsa) ve elinde bu çalışmanın oyuncusu yoksa o hesap atlanır. Main side'lara oyuncu dağıtacaksa sıradaki side yine açılır. Hesapların TK'sı birkaç dakikada bir, aynı anda okunur (her side'dan önce baştan okunmaz).", 
        "\"Auto Play'i durdurma\" seçiliyse auto Play bu hesaplarda çalışmaya devam eder (soket modunda Auto Trade ile çakışmaz; yalnızca tarayıcı moduna düşmüş hesaplar kısa süre durdurulur). Maaş sınırı aşılırsa Auto Play durmaz: Auto Trade o hesapta oyuncu listeleyince, takas edince, kovunca ya da karta çevirince hemen, olmazsa 2 dakikada bir tekrar dener; 10 denemede (yaklaşık 20 dakika) açılmazsa eskisi gibi durur ve uyarır.",
        "Başlamadan önce seçili hesapların kadrosu ve TK'sı giriş yapmadan okunur. Seviyesi 10'un altındaki hesaplar kullanılmaz (takas oyunda 10. seviyede açılır).",
        "Kadro 5 + 6 = 11'dir; yalnızca bench kullanılır. Ekipmanlı, X ve süreli oyuncular hiç taşınmaz.",
        "Main Scout'a girer, uygun bütün oyuncuları alır; bench dolunca karta çevrilecekleri çevirir, yan hesaba gidecekleri en yüksek TK'lı yan hesaba verir.",
        "Sonra yan hesaplar en yüksek TK'dan en düşüğe açılır. Odayı yan hesap kurar, Main şifreyle katılır; tek takasta iki yön birden gider, her taraf en fazla 5 oyuncu verir. TK farkı oyuncu maaşları arasındaki farktır.",
        "Bir yan hesabın TK'sı yetmezse o hesap atlanır. Çözülemeyen bir sorun olursa iş durur; düzeltip “Kaldığı yerden devam et”e basarsın.",
        "Main'in TK'sı bitmeye yakınsa iş durmaz: yan hesaplar main için ancak main'in takasta ödeyebileceği kadar oyuncu alır, gerisini almaz. Main'in kendi Scout'unda parası yetmeyen oyuncu atlanır, daha ucuzları alınmaya devam eder. Takasta main'in TK'sı yine de yetmezse ödeyebildiği kadarı geçer, kalanlar yan hesapta bekler ve Etkinlik'e yazılır.",
        "Auto Trade durdurulursa (elle, Tüm otomasyonları durdur ile ya da PVP gibi zamanlanmış bir görev yüzünden) ya da hata verip durursa, durmadan önce yan hesaplardaki ucuz oyuncular main'e verilir ya da kovulur, harcayıcılar da oyuncularını pazara koyar. Böylece maaş sınırları dolu kalmaz, turnuva gibi işleri kaçırmazlar. Acil durdurmak için Durdur'a ikinci kez bas.", // @strip(basic)
        //@only(basic) "Auto Trade durdurulursa (elle ya da Tüm otomasyonları durdur ile) ya da hata verip durursa, durmadan önce yan hesaplardaki ucuz oyuncular main'e verilir ya da kovulur, harcayıcılar da oyuncularını pazara koyar. Böylece maaş sınırları dolu kalmaz, turnuva gibi işleri kaçırmazlar. Acil durdurmak için Durdur'a ikinci kez bas.",
        "Main'in TK'sı bütün yan hesaplar için birlikte hesaplanır: yan hesaplar (kendi Scout'larında da, arkadaş Scout'larında da) main'in ödeyebileceğinden fazla oyuncu almaz. Main'in TK'sı ucuz oyunculara yetmeyecek kadar azalınca Auto Trade bildirim verip durur; main'e TK aktarıp Devam et'e bas.",
        "5'erli çalışır: bir yan hesap main'e gidecek 5 oyuncu tuttuğu anda, 6.'yı almadan main ile takas eder; 5 Satılabilir / Stok biriktiğinde de onları harcayıcıya verir ve harcayıcı pazara koyar. Turun sonunda kalanlar da takas edilir.",
        "Başka bir iş (Trading Hall'dan alım, zamanlanmış görev vb.) Auto Trade'in kullandığı bir hesaba girince Auto Trade kısa süre durur ve iş bitince kaldığı gibi döner: duraklatılmışsa duraklatılmış kalır, sen bu arada Durdur'a bastıysan tekrar başlamaz. Bu kısa durmada ucuz oyuncular takas edilmez, sadece harcayıcılar listeler.", // @strip(basic)
        //@only(basic) "Başka bir iş (Trading Hall'dan alım gibi) Auto Trade'in kullandığı bir hesaba girince Auto Trade kısa süre durur ve iş bitince kaldığı gibi döner: duraklatılmışsa duraklatılmış kalır, sen bu arada Durdur'a bastıysan tekrar başlamaz. Bu kısa durmada ucuz oyuncular takas edilmez, sadece harcayıcılar listeler.",
        "Yan hesaplar birkaç tane aynı anda çalışır (ayardaki sayı kadar); main ile takaslar yine sırayla yapılır. Canlı durum'da bu turun kaç hesabının bittiği ve tahmini tur sonu, ayrıca Auto Trade'in durmadan ve duraklamadan geçen aktif çalışma süresi görünür. Bir arkadaş Scout'u bir kez okunduktan sonra kendi yenilenmesine (30 dakika) kadar tekrar okunmaz.",
        "Base kuralı: değeri Base'inin altına düşmüş bir oyuncuda, maaşı değer × 0,95'e eşit ya da altındaysa Base sayılır. Maaşı değerine eşit olan oyuncu Base sayılmaz.",
        "Rolleri iki yönü gösteren bir oyuncu (ör. Satılabilir + Kart) gelirse Auto Trade durur ve sorar: karta çevir, satılabilir kalsın ya da dokunma.",
        "Harcayıcı: TK'sı yeten bir Harcayıcı Satılabilir / Stok oyuncuyu doğrudan alır. Kadrosu dolunca ya da aynı oyuncu gelince bench'indeki bütün Satılabilir / Stok oyuncuları bir seferde pazara koyar.",
        "Harcayıcı alamazsa (günlük sınır, TK yok) Main ya da yan hesap alır ve takasla Harcayıcıya verir; o da olmazsa yan hesap tutar.",
        "Her tur bitince ve çalıştırmanın başında bütün Harcayıcıların bench'i kontrol edilir; pazara konmamış Satılabilir / Stok oyuncu kalmaz.",
        "Stok oyuncuları yalnızca 30. seviye ve üstü hesaplar alır. Öncelik: önce 30+ bir Harcayıcı, yoksa 30+ başka bir hesap. Arkadaş değillerse geçici arkadaşlık kurulur, alım bitince silinir. 30+ hesap yoksa oyuncu atlanır ve Aktivite'ye yazılır.",
        "Hız için Harcayıcı bağlantıları birkaç dakika açık tutulur (en fazla 4); böylece her listeleme ve takasta yeniden giriş beklenmez.",
        "Döngüde her hesaba Scout'u yenilendiğinde (30 dakika) tekrar girilir. Her turun sonunda Main'de kart taraması yapılır.",
        "Formdaki seçimler değiştikçe kaydedilir; sayfayı kapatıp açınca ya da uygulama yeniden başlayınca son seçimlerinle gelir."
      ],
      tips: [
        "Harcayıcı pazar listesinde fiyatını değiştirdiğin satır kendiliğinden seçilir; başarıyla yeniden listelenen satır tablodan düşer. Başka sayfaya gidip dönünce seçimlerin kaybolmaz.",
        "Pazarda elle listeleme ya da kovma yaptığın hesap için Auto Trade yalnızca o hesapta bekler; çalıştırmanın tamamı durmaz.",
        "Bitince “Auto Trade tamamlandı” kaydı alınan, karta çevrilen ve takas edilen oyuncu sayılarıyla Aktivite'ye yazılır.",
        "Hiç tanımadığın bir oyuncu sürekli alınıyorsa Kartlar → Oyuncu Listesi'nin altındaki “Listede olmayan ama rolü olan oyuncular” tablosuna bak; orada eski bir rol kalmış olabilir."
      ],
      problems: [
        ["“Auto Trade durdu · senin müdahalen gerekiyor”", "Hata kutusunda nedeni yazar (TK yetmedi, oyuncu karşı hesapta var…). Sorunu oyunda düzelt, “Kaldığı yerden devam et”e bas."],
        ["“Pazar listesi bekleniyor”", "Bir yan hesabın kadrosu kalacak oyuncularla doldu. Açılan pencerede her oyuncu için seç: Listele (fiyatı Otomatik Fiyatlandırma'dan dolu gelir, değiştirebilirsin), Kov (geri alınamaz) ya da Beklet (kadroda kalır, sayfanın altındaki “Pazara listele” tablosunda görünür, bir daha sorulmaz). “Hepsini:” düğmeleri bütün oyunculara aynı seçimi yapar. Herkes için seçim yapınca Tamam açılır; işlemler yapılır ve Auto Trade devam eder."],
        ["Stok oyuncu alınmadı", "Stok için 30. seviye ve üstü bir hesap gerekir. Aktivite'de “Stok atlandı” kaydı varsa uygun seviyede hesap yoktur."],
        ["Harcayıcının yedeğinde oyuncu kaldı", "Bir sonraki turun sonunda ya da bir sonraki başlatmada kendiliğinden pazara konur."]
      ]
    },
    // @strip-end
    {
      id: "pvp", icon: "⚔️", name: "PVP Arena",
      what: "Seçtiğin hesaplar PVP Arena'da günlük 10 hakkı bitene kadar maç yapar. Her hesabın kalan hakkı, PVP puanı, bugün kazandığı puan ve ligi görünür.",
      steps: [
        "“Durumu yenile” ile arenanın açık olup olmadığını ve kalan hakları oku.",
        "Hesapları seç (grup kutusuyla toplu seçebilirsin).",
        "“PVP Başlat”a bas. O hesaplardaki Auto Play durur, PVP bitince yeniden başlar.",
        "Çalışırken ve bitince sayfanın altında hesap hesap sonuç tablosu görünür."
      ],
      buttons: [
        ["Durumu yenile", "Arena durumunu, kalan hakları ve PVP puanlarını oyundan okur."],
        ["PVP Başlat", "Seçili hesaplarda PVP'yi başlatır."],
        ["Durdur", "PVP'yi durdurur."]
      ],
      rules: [
        "Main hesapların eşi olarak bekletilen hesaplar artık bütün main'lerin bitmesini beklemez: arena kapanmadan (06:00 / 18:00) önce kendi maçlarına yetecek kadar süre kalınca (maç başına 5 dk + 4 dk pay) kendi maçlarını oynamaya başlar.",
        "Her hesap “maç bul → maç bitsin → tekrar bul” döngüsüyle oynar. Hesaplar aynı anda çalışır; biri durursa diğerleri devam eder.",
        "Asıl hesaplar kendi hesaplarımla eşleşsin (anahtar, varsayılan açık): asıl hesaplar (Dummy, Harcayıcı ve Müşteri dışındaki her rol) her maçta kendi zayıf hesaplarımızdan biriyle eşleşmeye çalışır. Önce bir Dummy, uygun Dummy yoksa loncası olmayan bir Harcayıcı sıraya girer, asıl hesap hemen arkasından girer; oyun ikisini eşleştirir (bir seferde bir çift, en yakın MMR / Go-up'ta aynı lig). Birkaç saniyede buluşmazlarsa rakip sıradan çıkar ve sıradaki tür denenir; uygun hesap kalmazsa asıl hesap eskisi gibi oynar. Rakip Dummy'nin Auto Play'i bu sürede durur, sonra yeniden başlar; aynı çalışmadaki olası rakipler kendi maçlarını asıl hesaplar bitince oynar (durum: “Asıl hesaplar bekleniyor”). Sonuç tablosunda “Bizim hesaba karşı” kaç maçın kendi hesabımıza karşı oynandığını gösterir. Boşta eş yoksa ya da sıra 10 saniyeden uzun sürerse asıl hesap beklemeden normal maç arar.", // @strip(match)
        "Arena her gün 05:00 ve 17:00'de (TR) açılır. Arena kapalıysa ya da kapanırsa o hesap “PVP şu an aktif değil” diye durur.",
        "Haklar her gün 19:10'da yenilenir. “Bugün” sütunu 19:10'dan beri kazanılan puanı gösterir.",
        "Günlük plandaki PVP başladığında arena kapalıysa Auto Play durdurulmaz; arena açıldığı an PVP başlar. 3 saat içinde açılmazsa o günkü PVP atlanır.", // @strip(basic)
        "Hesap zaten bir maçtaysa önce o maçın bitmesi beklenir."
      ],
      tips: ["Lig adları (Rookie III … GOAT) oyunun puan aralıklarına göredir."],
      problems: [
        ["Çok hesapla PVP sırasında ekran beyaza döndü", "Bu sorun düzeltildi: pencere artık bu kadar sık güncellenmiyor. Pencere yine çökerse kendiliğinden yeniden yüklenir, PVP devam eder ve Aktivite'ye “Uygulama penceresi çöktü” kaydı düşer."]
      ]
    },
    {
      id: "tower", icon: "🗼", name: "Kule",
      what: "Challenger, Threat ve Rival kulelerini seçili hesaplarda kat kat oynar. Kuleler her pazar 19:10'da (TR) 1. kata döner.",
      steps: [
        "Hesapları seç.",
        "Üstteki “Üst üste kayıp sınırı”nı ayarla (varsayılan 2).",
        "“Kuleyi Başlat”a bas. Auto Play durur, kule bitince yeniden başlar."
      ],
      buttons: [
        ["Kuleyi Başlat", "Seçili hesaplarda başlatır."],
        ["Seçilileri durdur / Tümünü durdur", "Yalnızca işaretli hesapları ya da hepsini durdurur."],
        ["Üst üste kayıp sınırı", "Aynı katta kaç yenilgiden sonra o kulenin bırakılacağı (en az 1); son girdiğin sayı hatırlanır."]
      ],
      rules: [
        "Önce her kulenin en alt katı oynanır, sonra bir üst katlar.",
        "Aynı katta üst üste kayıp sınırına ulaşılırsa o kule bırakılır; üç kule de bitince ya da bırakılınca hesap durur.",
        "Takım maaş sınırını aşarsa o hesap durur ve uyarı çıkar."
      ],
      tips: ["Son çalıştırma tablosu her hesabın her kuledeki galibiyet / mağlubiyetini ve vardığı katı gösterir."],
      problems: []
    },
    {
      id: "daily", icon: "📅", name: "Günlük İşler",
      what: "Günlük modların hepsi bir sayfada, sekmeler halinde: Go-up, Professional, Daily Boss, Elite Ascent, Secret Arena, Big 3 (Magic Team), Prop, Daily Quiz, Cheer, Chat ve Daily Slot. Hepsi tarayıcı açmadan çalışır.",
      steps: [
        "Üstten sekmeyi seç.",
        "Hesapları seç ve sekmenin Başlat düğmesine bas.",
        "Her sekmenin altındaki “Nasıl çalışır?” kutusu o modun kurallarını anlatır."
      ],
      buttons: [
        ["Seçili hesapların ilerlemesini sıfırla","Tablonun altındaki düğme. Elite Ascent'te seçili hesaplar 1. kata döner; Professional'da konferans seçimi ve 82 maçlık yeni sezon baştan başlar (playoff'taysa önce playoff sıfırlanır). Önce hesapların listesiyle “Emin misin?” diye sorar; seçili hesapların hepsinde aynı anda yapılır. Geri alınamaz; o mod çalışırken kullanılamaz."],
        ["Son 3 gün G / M ve mağlubiyete göre seç","Elite Ascent tablosundaki sütun, her hesabın son 3 oyun gününde (bugün dahil; gün 19:00 TR'de döner) kazandığı / kaybettiği maçları sayar; maçı sekme, Toplu Başlat ya da zamanlama başlatsa da sayılır. Tablonun altındaki “Son 3 günde [N] ve üzeri mağlubiyet alan hesapları seç” düğmesi (N: 1-6, hatırlanır) o kadar ya da daha çok mağlubiyeti olan hesapları seçer; seçimi sıfırlama ve başlatma düğmeleriyle kullanabilirsin."],
        ["Toplu Başlat", "Her hesap tikli sistemleri yukarıdan aşağıya sırayla yapar; bir sistemi biten hesap diğerlerini beklemeden kendi sıradaki sistemine geçer, bu yüzden aynı anda birden çok sistem çalışabilir ve her satırda kaç hesabın bittiği görünür. Her satırdaki “Hesaplar” düğmesiyle o sisteme ayrı hesap listesi seçilir (ör. Quiz ve Slot tüm hesaplar, bazı maç modları 20–30 hesap); “Ortak” yazan sistemler en alttaki ortak hesap seçimini kullanır, “Ortak listeyi kullan” kendi listesini kaldırır. Auto Play, hesabın son sistemi bitince yeniden başlar."],
        ["Daily Slot", "Daily Sign-in penceresindeki günlük slot (günde 1 çevirme, 3 ödül). “Durumu tara” hiçbir hesaba giriş yapmadan bugün çevrilip çevrilmediğini ve çevrilmişse kazanılan 3 ödülü gösterir (oyunda kendin çevirdiğin hesaplar dahil). “Hepsini çevir” çevrilmemiş seçili hesaplarda slotu çevirir: hesabın uygulamada açık bağlantısı varsa onu kullanır, Auto Play maçtaysa maç bitince çevirir, yoksa giriş yapar. Üstte bugünün ödüllerinin toplamı, en altta ödül havuzu ve şansları görünür."],
        ["Go-up · kendi hesaplarımla eşleşme", "PVP'deki gibi: asıl hesaplar her maçta aynı ligden (yoksa bir alt ligden) bir Dummy ya da loncasız bir Harcayıcı ile eşleşmeye çalışır; Go-up sekmesindeki “Asıl hesaplar kendi hesaplarımla eşleşsin” anahtarı ikisini birden açıp kapatır. Lig bilgisi son Go-up sonucundan okunur."], // @strip(match)
        ["Go-up", "Seçili hesaplar günlük 2 hakkı bitene kadar kuyruğa girip puan maçı yapar; “Tümü aynı anda” ya da “Sırayla” (hesaplar arası bekleme) seçilir. Lig, sezon ve toplam puan tabloda. Oyun bir süre cevap vermezse hesap kuyruktaki yerini bırakmadan bekler, gerekirse artan aralıklarla yeniden başlar ve koşunun sonunda bir kez daha denenir; hata yalnız o son denemede yazılır. 30 dakikada rakip bulunamayan arama iptal edilir."],
        ["Professional", "Sezon ve playoff maçlarını günlük hak bitene kadar oynar; hak bitince maç kartıyla Props yenilemesi yapılır (günde en fazla 2). Hall of Fame'de rakip varsayılan olarak otomatik seçilir: yenilmemiş rakiplerin en zayıfından (hücum + savunma) başlanır, yenildikçe güçlüsüne geçilir; satırdan elle bir rakip de seçebilirsin. Honor Way ve Legacy Way'de rakip sırası oyunda sabittir, sırayla oynanır. Playoff şampiyonu hesapta “Hall of Fame'i başlat” ile yeni sezon açılır. Playoff'a kalamayan ya da playoff'ta elenen hesap durur ve sayfada “Şu hesaplar playoff'ta elendi” uyarısı çıkar; Evet dersen yalnızca o hesapların sezonu sıfırlanıp Professional başlar."],
        ["Daily Boss", "Her hesap seçtiğin boss ile günlük 2 hakkını oynar; seviyesi yetmeyen boss seçilemez. “Hepsine uygula” her hesaba en güçlü uygun boss'u seçer."],
        ["Elite Ascent", "Her hesap bulunduğu kattaki botla oynar, kazanırsa üst kata çıkar; günlük 2 bedava hak."],
        ["Secret Arena", "Haftalık 10 aşamalı merdiven (Lv 30+, 2 saatlik süre ilk maçla başlar). Her hesap için başlangıç zorluğu seçilir (Normal / Güçlü / X Team; seçilmezse en düşük), \"Seçililere / Hepsine uygula\" yardımcısı vardır. Aşama her maçtan sonra oyundan okunur (bir galibiyet iki aşama atlatabilir). Üst üste kayıp (varsayılan 2) zorluğu bir kademe düşürür ve sayacı sıfırlar; en düşük zorlukta hesap oynamaya devam eder, durdurma sınırında (varsayılan 3) durur. Galibiyet sayacı sıfırlar. İki sayı değiştirilebilir ve hatırlanır. 10. aşama bitince ya da sınıra gelince hesap durur; Lv 30 altı ve haftalık turu bitmiş hesaplar nedeni yazılarak atlanır. 4 / 7 / 10. aşama ödüllerini oyun kendisi verir. Başlat'a basınca başka iş yapan hesap kesilmez, sıraya girer (tabloda \"Sırada: … bitince\"): Auto Play'deki hesap yeni maç başlatmaz, şu anki maçı bitince Auto Play o hesapta durur, Secret Arena başlar, o hesabın turu bitince Auto Play hemen geri gelir; Daily Boss / Kule / PVP gibi başka serviste olan hesap o servis işini bitirince başlar. Her hesap boşaldığı an başlar, diğerlerini beklemez. Rotasyon'da Secret Arena açıksa (elle başlattığın maçlarda da) oyuncu değişikliği yapılır. Toplu Başlat'ın da bir adımıdır."],
        ["Big 3 (Magic Team)", "Lv 15 ve Ofis'te aktif üçlü MIAMI ve PHILADELPHIA botlarını yener, ödül kendiliğinden alınır."], // @strip(match)
        //@only(match) ["Big 3 (Magic Team)", "Lv 15 ve oyunda aktif üçlüsü olan hesaplar MIAMI ve PHILADELPHIA botlarını yener, ödül kendiliğinden alınır."],
        ["Prop", "Maçtaki takımın ilk 5'ine devre arasında su şişesiyle stamina basar: staminası 75 ve altındaysa +30, 76–94 arasındaysa +10; 95'e gelince durur. Örnek: 15 staminalı oyuncuya 3 × +30, 55 staminalıya +30 sonra +10. İki ayar (Günlük İşler → Prop): \"+50'likleri kullan\" açıksa 45+ eksik olana +50 basılır; \"Functional olanları kullan\" açıksa takım içecekleri (Functional Drink +25 / +50 / +75, bir basışta bütün takıma) da plana girer ve oyunun dükkân fiyatına göre en ucuz plan seçilir."],
        ["Prop · toplu seçim", "Soldaki kutularla hesapları seç (ya da “Tümünü seç”), “Seçilenlere bas” hepsinde aynı anda prop basmayı başlatır; “Seçilenleri durdur” çalışanları durdurur."],
        ["Daily Quiz", "Bütün hesapların quizi aynı anda kartlarda görünür; bilinen sorular otomatik cevaplanır, yeni soruyu sen cevaplarsın (8–9 sn içinde seçmezsen rastgele)."],
        ["Cheer", "Bir ya da birden çok hedef hesap ve Cheer atacak hesapları seçersin. Atan hesaplar hedeflere sırayla dağılır (biri ona, biri ona); her hedefe 2. yarı (3. periyot) başlayınca atılır, morali 200 olunca o hedef için durur. Bir hesap bir maçta bir kez, günde yaklaşık 3 kez Cheer atabilir."],
        ["Rotasyon","Auto Play dışındaki maç modlarında (Turnuva, Daily Boss, Kule, Professional, Go-up, Elite Ascent, Big 3 Magic Team, PVP, Secret Arena, OTS) oyuncuları senin planınla değiştirir, molaları kullanır ve rakibe göre taktik değiştirir. Her mod ayrı ayrı açılıp kapatılır (varsayılan hepsi açık, OTS kapalı); her modun yanındaki rol düğmeleriyle o modda hangi hesap rollerinin rotasyon yapacağı seçilir (Dummy rolü varsayılan kapalı). “Şu an yönetilen maçlar” tablosunda skor, periyot, değişiklik / mola / taktik sayısı görünür; “Bu maçta durdur” yalnızca o maçı bırakır."], // @strip(basic)
        ["Chat", "Mesaj listesini sırayla, her mesajı kendi hesabından, en az 11 sn arayla genel sohbete yazar; döngü sayısı ya da sonsuz."]
      ],
      rules: [
        "PVP Arena ve Kule artık Günlük İşler'in sekmeleri (menüde ayrı değiller).",
        "Bu modlar başlarken o hesaplardaki Auto Play durdurulur ve bitince yeniden başlatılır.",
        "Ücretli haklar, biletler, Go-up mağazası, çantadaki Cheer eşyası ve megafon asla kullanılmaz.",
        "Big 3 ve Daily Boss maçları günlük PK sınırından düşer.",
        "Quiz'de cevapladığın her yeni soru kalıcı olarak öğrenilir; fabrika ayarlarında bile silinmez.",
        "Chat mesajı en fazla 50 karakterdir; mesajlar arasında en az 11 saniye olmalıdır (oyunun sınırı).",
        "Prop, maç 3. ya da 4. periyottaysa basmaz (devre arası geçmiştir); 1. ya da 2. periyottaysa devre arasını bekler.",
        "Elite Ascent ve Prop hesaba giriş ister; o hesap oyunda açıksa oradan çıkış yapılır.",
        "Rotasyon modu (Mod 1 / Mod 2, rotasyon panelindeki düğme; son seçim kalır): Mod 2 · Sabit saat — aslar 2. periyodun 2,5. dakikasından itibaren en yorgundan başlayarak tek tek çıkar (her biri bir kez), 3. periyodun son 5 dakikasında tek tek döner; o arada mola alınırsa molada döner. Molalar, taktik, prop ve Q4 güvenlik ağı iki modda aynıdır. Aşağısı Mod 1 · Hesaplı içindir.", // @strip(basic)
        "Rotasyon: Sabit bir saat yok. Her güncellemede her as için maçın geri kalanı hesaplanır: as şimdi dinlenmeye çıkarsa ve en uygun anda dönerse mi, yoksa sahada kalırsa mı maç sonunda daha çok sayı farkı beklenir? Hesap, canlı maç kayıtlarından çıkarılan sayı modeliyle yapılır: bir takımın dakikada attığı sayı güç oranına (bizim hücum / rakibin savunması) bağlı, üstüne yorgunluk ayrıca sayı kaybettirir (sahadaki beşin ortalaması 70'in altına indikçe her puan hücumu ~%1 düşürür, yorgun savunma rakibe sayı verir; rakipten çok güçlüysek etkisi yarıya iner). Bu yüzden ekipmanı çok güçlü, gösterilen gücü yorgunlukla az düşen takımın asları da yorulunca kısa dinlenir. Bir as kondisyonu 80'in üstündeyken dinlenmeye çıkmaz; kazancı en büyük değişiklik önce yapılır (değişiklikler arası ~6 sn), bir as maç boyunca en fazla 2 kez dinlenir ve eşit durumda as sahada kalır / erken döner. Oyunun gösterdiği gücün kondisyonla düşüşü ve her oyuncunun yorulma hızı maçın kendisinden öğrenilir, bir sonraki maçta hazır kullanılır.", // @strip(basic)
        "Rotasyon: Yedek, mevkisine en uygun yere girer (SG/SF bir oyuncu SF boşluğuna, PF/C bir oyuncu C boşluğuna). As oyuncular geri dönerken hep kendi başladıkları yere döner. Maçı her zaman as beşli bitirir.", // @strip(basic)
        "Rotasyon: İlk yarıda asla mola alınmaz (prop devre arasında basıldığı için ilk yarıdaki +5 boşa giderdi). 3. periyottan sonra sahadaki herkes ve yedekte dinlenen bütün aslar 95 ya da altındayken mola alınır (molalar arası en az 15 sn); planın o anki değişiklikleri molanın içinde yapılır. 4. periyodun sonunda hâlâ yedekte as varsa tek tek, hepsine yetecek kadar erken döner.", // @strip(basic)
        "Rotasyon taktikleri: Maç başında ve rakip taktiğini her değiştirdiğinde, skor ne olursa olsun, savunma rakibin hücumunu yenen taktiğe, hücum rakibin savunmasını çözen taktiğe hemen çevrilir. Rakibin taktiği maç verisinden okunur (oyun sayfası açık olmak zorunda değil). Karşı taktik, o taktiği yenenler arasında koçla en yüksek seviyeye çıkardığın taktiktir. Karşı taktiğe geçtikten sonra rakip o taktiğini değiştirmedikçe bir daha değişiklik yapılmaz; zaten karşı taktikteysen hiç dokunulmaz. Faul hesaba katılmaz.", // @strip(basic)
        "Rotasyon maçı ayrı bir bağlantıyla izler; tarayıcı açmaz, Auto Play'in kendi PK maçlarına dokunmaz." // @strip(basic)
      ],
      tips: [
        "Chat sekmesindeki “Oyun sohbeti” genel sohbeti gösterir; kendi hesaplarının mesajları turuncu.",
        "Go-up kuyruğunda ve maçta geçen süre canlı gösterilir."
      ],
      problems: []
    },
    {
      id: "office", icon: "🏢", name: "Ofis",
      what: "Oyunun Ofis binasındaki iki sistem: Koç (strateji antrenmanı) ve Big Three (NBA takımlarının üçlüleri, Super Big 3). Bilet hiçbir zaman harcanmaz.",
      steps: [
        "“Durumu oku” ile bütün hesapların koçunu, Master kartlarını, günlük haklarını ve üçlülerini oku.",
        "İstediğin hesapta “Şimdi çalıştır” ile antrenmanı başlat ya da “Oto”yu işaretle; uygulama 10 dakikada bir aynı işi kendisi yapar."
      ],
      buttons: [
        ["Koçları incele", "8 koçun açıklaması, stratejileri, seviyeleri ve taktiklerin hangi taktiği yendiği. Koç yalnızca “Bu koçu seç” ve onayla seçilir; ilk koç ücretsiz, değiştirmek 1 Change Coach Card harcar."],
        ["Şimdi çalıştır (Koç)", "Biten antrenmanı alır; ücretsiz hak, Master kart ve eğitilecek strateji varsa 3 saatlik yeni antrenman başlatır."],
        ["Taktikler sekmesi · Seçililerde dolanları değiştir", "Bir taktik 4000 XP'de (SUPERFINE) maçlardan XP almayı bırakır. Seçili hesaplarda AKTİF hücum / savunma taktiği dolmuşsa, aynı taraftaki öğrenilmiş ve dolmamış taktikler arasından XP'si en yüksek olana (en çabuk dolacak olana) geçer. O taraftaki bütün taktikler dolmuşsa seçili koçun kendi taktiğine geçer ve orada kalır. Hâlâ XP kazanan taktiğe dokunulmaz. “Oto” işaretli hesaplar 6 saatte bir kontrol edilir (yalnızca okuma isteği, kimse oyundan atılmaz). Hiç taktiği seçili olmayan taraf (yeni hesaplar) için ilk taktik seçilir: hücumda Outside Shoot, savunmada Combination Defense; bulunamazsa o tarafın ilk öğrenilmiş taktiği (uyarı kaydı). Aktivite'ye tek özet satırı yazılır."],
        ["Şimdi çalıştır (Big Three)", "Biten antrenmanı alır, hak varsa 3 saatlik yeni antrenman başlatır."],
        ["+Hücum / +Savunma", "Seviye atlayınca gelen bonus puanını harcar."],
        ["Aktifleştir / Kapat", "Big3 bonusunu maçlarda açar; Magic Team maçları için üçlü aktif olmalı."],
        ["Super Big 3", "Kadrondan 3 oyuncu seçip kendi üçlünü kurarsın. Üçlüyü değiştirmek bütün ilerlemesini sıfırlar (sorulur)."],
        ["Big 3 otomatik · Takımları tara / Aktifleştir", "Lig üçlüsü (Magic Team için uygun Big 3) olan hesapta onu, yoksa var olan Super Big 3'ü (bozmadan), o da yoksa ilk 5'in en iyi 3 oyuncusuyla yeni Super Big 3 kurup aktifleştirir. Yalnızca seçili ve hazır olmayan hesaplara uygulanır."],
        ["Big 3 otomatik · Antrenmanları otomatik yap", "Varsayılan açık. Uygulama açıkken, aktif Big 3'ü olan her hesapta süre bitince antrenmanı alır, bonus puanını verir ve günün 3 ücretsiz hakkından biri varsa yenisini başlatır; Super Big 3 10., Magic üçlüsü 15. seviyede durur (Magic 20'ye maç moduyla çıkar), haklar bitince 19:10'u bekler. Başka işi durdurmaz."],
        ["Big 3 otomatik · Bonus", "Hesap başına Atak, Defans ya da Paylaştır (varsayılan Atak). Paylaştır'da istediğin miktarlar yazılır (ör. 5-5, 15-5, 18-2); hedefe ulaşınca fazla puan bekler. Verilmiş puanlar yeni seçimi aşıyorsa ücretsiz sıfırlanıp yeniden dağıtılır. Bozuk yalnızca aktif üçlüye bakar."],
        ["Lonca sekmesi", "Açılınca hesaplarımızın olduğu loncalar girişsiz bir kez taranır; her lonca kendi adıyla bir alt sekmedir. Başta üye sayısı / kapasite (ör. 30/50). Lonca sekmesi açılınca oradaki hesaplarımızın TK'si hemen okunur. Yenile tekrar tarar; sürekli tarama yoktur."],
        ["Lonca · Bağış yap", "Her satıra ayrı miktar yazılır; “Ortak miktar” + “Hepsine uygula” işaretli satırlara aynı miktarı yazar; Tümünü seç / Tümünü kaldır. Onay penceresi toplamı gösterir; en fazla 200 hesap aynı anda. En az 100 TK, TK'si yetmeyen atlanır; günün ilk bağışı +5 katkı ve +3 lonca puanı verir. Elle bağış yapılan hesapta günlük rutin o gün tekrar bağışlamaz."],
        ["Lonca · Binalar / Geliştir", "Yönetim Merkezi (üye kapasitesi), Gökdelen (maaş tavanı), Ekipman Merkezi (ekipman yükseltme şansı), Strateji Merkezi (maç başına strateji XP); seviye, etki, sonraki seviyenin bedeli (loncadan 5000×n fon + 1000×n katkı), lonca fonu. Geliştirmeyi oyun yalnızca lidere izin verir: lider bizim hesabımızsa onayla o hesapla yapılır, değilse yalnızca gösterilir. En yüksek seviyedeki bina diğerleri yetişmeden geliştirilemez."],
        ["Lonca · Katılma istekleri", "Lider, Lider yardımcısı ya da Konsey rolünde hesabımız varsa istekler o hesapla okunur: Kabul et / Reddet ve onaylı Tümünü kabul et / Tümünü reddet. Toplu kabul tek tek, kısa aralıkla yapılır ve lonca dolunca durur."],
        ["Lonca puanları", "Yalnızca açılınca ve Yenile'de okur: tüm hesaplar, loncası, lonca puanı (MP, lonca mağazası parası) ve katkı puanı; gruplu, toplamıyla. Oyun bu puanı yalnızca lonca üyelerine gösterir (lonca başına bir okuma); loncası olmayan hesabınki okunamaz."], ["Görevler · Başlat", "Lonca görevi Sign Free Agent'ı seçili hesaplarda bitirir (yalnızca loncada olan ve görevi bitmemiş hesaplar seçilebilir; Eksikleri seç hepsini işaretler). Hesap kendi Scout'undan, yoksa bir arkadaşının Scout'undan TK'sinin yettiği en ucuz oyuncuyu alır ve hemen kovar (arkadaş Scout'u yalnızca sıfırlanmadan önceki son 10 dakikada imzalar; en fazla 20 dk beklenir). 50 TK altı hesap hata verir. Kadro doluysa yedekteki bir oyuncu (1 maaşlılar asla) ekipman ve yetenekleri çıkarılıp 999.999 TIX'e pazara konur, iş bitince geri çekilip her şey geri takılır. Aynı anda 10 hesap; hesabın Auto Play'i iş bitince geri başlar. Ödül her zamanki görev toplamasıyla alınır."],
      ],
      rules: [
        "Big 3 sekmesi: \"Takımları tara\", sonra \"Bozukları yeniden kur\": oyuncusu kadrodan çıkmış Super Big 3'ler ilk 5'in en iyi 3 oyuncusuyla yeniden kurulur (oyun gereği seviye ve bonuslar sıfırlanır).",
        "Koçta günde 2 ücretsiz antrenman var; sonrakiler, yoğun antrenman ve erken bitirme bilet ister, uygulama bunları kullanmaz.",
        "Koç antrenmanı yalnızca koçun İKİ stratejisi de SUPERFINE (4000 XP) ve üstündeyken başlar (oyunun kuralı); biri altındaysa denenmez, Master kart harcanmaz.",
        "Big3 üçlüsü 15. seviyeden sonra Günlük İşler → Big 3 ödülüyle 20'ye kadar çalışabilir; Big 3 otomatik antrenman bu antrenmanları da kendisi başlatır, biri bitince sıradakini."
      ],
      tips: [], problems: []
    },
    // @strip-begin(basic,match)
    {
      id: "autobuy", icon: "🛒", name: "Auto Buy",
      what: "İzleme listesindeki oyuncuları Trading Hall'da sürekli arar; koşulların hepsini sağlayan ilanı öncelik sırasındaki ilk uygun hesapla alır. Alınan oyuncu hemen 9.999.999 TIX ile pazara konur, gerçek fiyatı sonra sen verirsin.",
      steps: [
        "“Oyuncu ekle” ile (ya da Oyuncular sayfasından toplu) izlenecek oyuncuları ekle.",
        "Her oyuncu için Maaş ≤, Fiyat ≤ ve para birimini (APK / TIX) gir; kaç adet alınacağını seç (varsayılan sınırsız).",
        "Hesap önceliğini ayarla (1, 2, 3…): satırı basılı tutup sürükle. 20 APK ve 20 TIX'den azı olan hesaplar listede görünmez, alım yapmaz.",
        "“Auto Buy Başlat”a bas.",
        "Alınan oyuncuları “Satın alınanlar” tablosundan istediğin fiyatla tekrar listele."
      ],
      buttons: [
        ["Listede ara","İzleme listesini oyuncu adına ya da takımına göre süzer."],
        ["Maaş aralığı / Fiyat ≤ / APK-TIX", "Bir ilan ancak hepsini sağlarsa alınır (Fiyat ≤ 20 APK ise 21 APK alınmaz). Maaş aralığının alt sınırı boşsa 0 sayılır."],
        ["+ Maaş aralığı", "Aynı oyuncu için kendi fiyatı ve adedi olan yeni bir maaş aralığı ekler. Örnek: Jokic 0–2318 maaşla 40 APK'ya kadar, 2319–2347 maaşla 25 APK'ya kadar. Yeni aralık bir öncekinin bir üstünden başlar; istediğin kadar aralık eklenir. Çakışan aralık kırmızı uyarı verir. Oyuncu bir taramada bir kez aranır, ilan maaşının düştüğü aralığın fiyatıyla karşılaştırılır."],
        ["Adet", "Her oyuncudan kaç tane alınacağı; ↺ sayacı sıfırlar."],
        ["Hesap önceliği", "Bir hesabın parası bitince ya da oyuncu zaten o hesaptaysa sıradakine geçilir."],
        ["Fiyatı güncelle", "Alınan oyuncuyu pazardan çekip senin fiyatınla tekrar koyar."]
      ],
      rules: [
        "Auto Buy oyuna giriş yapmadan tarar, diğer otomasyonlarla aynı anda çalışabilir. Yalnızca oyuncu alırken ya da fiyat değiştirirken o hesaba girer.",
        "O sırada aynı hesabı kullanan Auto Play, Kule duraklatılır ve iş bitince yeniden başlatılır. Auto Trade o hesapta değilse yalnızca o hesap için bekler, çalışmaya devam eder.",
        "Listedeki en düşük fiyatı karşılayacak hesap kalmayınca Auto Buy kendini durdurur ve “bakiye yetersiz” der.",
        "Her aktif oyuncu için Maaş ≤ ve Fiyat ≤ girilmeden Auto Buy başlamaz.",
        "Bulunan bir ilanı hiçbir hesap alamazsa (kadroda var / bakiye yetersiz) hangi sayfada olursan ol bir uyarı penceresi açılır ve ses çalar; ilan “Alınamayanlar” tablosuna yazılır (en yeni üstte; Temizle ya da satırdaki Kaldır ile silinir, uygulama kapanınca sıfırlanır).",
        "Auto Buy kendi aramasını yapar; Trading Hall tablosunu değiştirmez. Trading Hall kendi taramasıyla (elle ya da Oto tarama) güncellenir."
      ],
      tips: ["Alınan oyuncu kadroda zaten varsa “Kadroda var çözümü” kendiliğinden kullanılır."],
      problems: []
    },
    // @strip-end
    {
      id: "tournament", icon: "🏆", name: "Turnuva",
      what: "Seçili hesapları seviyelerine uygun günün turnuvasına kaydeder. Bugünün kaydı kapandıysa yeni kaydın açılmasını bekler.",
      steps: ["Hesapları seç.", "“Turnuvalara Katıl”a bas.", "Son çalıştırma raporunda kimin kaydolduğuna ve olmayanların nedenine bak."],
      buttons: [["Turnuvalara Katıl", "Kaydı başlatır."], ["Listeyi Yenile", "Turnuva listesini yeniden okur."],
        ["Seviye kontrolü sekmesi", "Kayıtlı olduğu turnuvanın seviyesini geçen hesapları uyarıyla gösterir (turnuva başlayınca maçı 25-0 kaybederler). O turnuvaya uygun ve kayıtlı olmayan hesabımız varsa uygun olmayan çıkar, uygun olan hemen kaydolur; uygun hesap yetmezse fazlası kayıtlı kalır. “Kontrol et” yalnızca gösterir, “Kontrol et ve değiştir” ve otomatik kontrol (30 dakikada bir, varsayılan açık) değişimi de yapar."], // @strip(basic)
        ["Son çalıştırma raporu", "Tek satırlık bir tablo: Toplam hesap · Zaten hepsine kayıtlıydı · Kaydoldu · Turnuva dolu · Level yetersiz (hata ya da durdurma olduysa bir de Diğer). Sıfır olmayan bir sayıya tıklayınca o hesapların adları küçük bir pencerede açılır; boş bir yere tıklayınca ya da Kapat'a basınca kapanır."],
        ["Kaydolunan turnuvalar", "Raporun altında her turnuvanın adı ve kaç hesabın kaydolduğu yazar; sayıya tıklayınca hesaplar görünür."],
        ["Canlı sekmesi","Turnuva sürerken bütün hesapların tek tabloda, kendiliğinden güncellenir: devam ediyor mu / kaçıncı turda elendi, şu anki rakip, canlı skor ve periyot. Bir satıra tıklayınca 1. turdan itibaren her maç açılır: rakip ve skor (yeşil kazandı, kırmızı kaybetti); uygulamayı sonradan açsan da geçmiş turlar görünür. Üstteki bantta sonraki tura kalan süre, bizden devam eden hesap sayısı, tur geçen hesaplarımızın şu ana kadar kazandığı toplam ödül ve hesaplarımızın 25-0 biten maçları var; turnuva adının yanında seviye aralığı yazar. Elenme durumu turnuvanın kendi listesinden okunur: rakibi seviye dışı olduğu için 25-0 kazanan hesap devam ediyor görünür ve Auto Play'i başlamaz. “Seçilenlere prop bas” Günlük İşler'deki Prop gibidir; rotasyon açıksa prop sadece as beşliye basılır ve aslar devre arasından önce sahaya döner. Rotasyon sütunundaki kutu o hesabın turnuva rotasyonunu açar / kapatır (varsayılan hepsi açık), × sadece bu maçta durdurur."], // @strip(basic)
        ["Otomatik hesaplar","Seçtiğin hesapların Auto Play'i her gün 14:54'te (TR) kendiliğinden durur ve turnuva maçlarında rotasyon çalışır. Hesap elenince ya da turnuva bitince Auto Play yeniden başlar. Seçmediğin hesaplara dokunulmaz."], // @strip(basic)
        ["OTS sekmesi","OTS (Occupy The Stadium) lonca savaşı: Perşembe–Pazar her gün bir tur, 16:00–16:30 (TR; saatler bilgisayarın saat diliminde gösterilir). “OTS otomatik” anahtarı (varsayılan açık, hatırlanır) uygulamanın kendi haftalık planını açar / kapatır; Günlük Plan'a dokunmaz. Turdan ~15 ve ~10 dk önce loncalar ve üyeleri bir kez okunur; yalnızca loncası o turda oturan hesaplarımız katılır. ~6 dk önce sadece bu hesapların diğer işleri durur (Auto Play ve Daily Boss / Elite Ascent / Professional / Magic Team / Secret Arena / Kule satırları); turnuvaya asla dokunulmaz. Tur başlayınca hepsi aynı anda sıraya girer, her hesap kendi düellosu ve bekleme süresi bitince hemen yeniden girer, son saniyeye kadar. Bitişten 5 dk sonra durdurulan her hesapta önceki işi yeniden başlar. Tabloda yalnızca katılan hesaplar: lonca, maç · G · M ve canlı durum (sırada / düelloda / beklemede). Altında turun lonca savaşı tablosu: puanlar ve kazanan; altı çizili loncalar bizimdir, tıklayınca içindeki hesaplarımız açılır. “Sıralama” alt sekmesi, liderliğini hesaplarımızdan birinin yaptığı loncanın gücünü, sırasını, 28–32. sıradakileri ve son koltuğa / 30. sıraya kalan gücü gösterir (sadece açınca ya da Yenile'ye basınca okunur). Aynı anda en çok 200 hesap."]], // @strip(basic)
        //@only(basic) ],
      rules: [
        "Turnuva günleri: Pazartesi APK · Salı Materials · Çarşamba Stone · Perşembe Star · Cuma Exclusive · Cumartesi TK · Pazar Ticket; hepsi 15:00 (TR).",
        "Auto Play'deki günlük turnuva satırı açıksa kayıt her gün kendiliğinden yapılır.",
        "Turnuva rotasyonu yalnızca “Otomatik hesaplar”da seçili hesaplarda ve Turnuva modu açıkken çalışır." // @strip(basic)
      ],
      tips: ["Tablolarda turnuvanın adı yazar; seviye aralığı Lv sütunundadır."],
      problems: []
    },
    // @strip-begin(match)
    {
      id: "tktransfer", icon: "💸", name: "TK Aktarımı",
      what: "Yan hesaplardaki TK'yı ana hesaba taşır: Main, yan hesapların pazardaki APK ilanlarını alır, oyuncuları takasla geri verir (yan hesap maaş toplamı kadar TK öder), yan hesap da oyuncuları aynı fiyatla tekrar pazara koyar.",
      steps: [
        "Önce yan hesaplarda pazara APK ilanları aç (ilk ilanları sen açarsın).",
        "Ana hesabı ve yan hesapları seç.",
        "Minimum maaş (0–2500), maksimum APK (en az 20) ve aktarılacak TK'yı gir.",
        "“Başlat”a bas; rapordan aktarılan TK'yı izle."
      ],
      buttons: [["Başlat", "Hedef geçilince, APK bitince ya da uygun ilan kalmayınca kendisi durur. Uygun ilan kalmayınca neden alınmadıkları sayılarıyla yazılır: minimum fiyatın altında, APK fiyatı yüksek ya da oyuncusu ana hesapta zaten var (oyuncunun adıyla). Ana hesapta olan bir oyuncunun ikinci kopyası alınmaz."], ["Durdur", "Yarıda keser; o ana kadar aktarılan TK raporda görünür."]],
      rules: [
        "Duraklat / Devam et: çalışırken “Duraklat”a basınca iş o anki adımı (TK’da turu: alım + geri takas + tekrar listeleme) bitirip bekler, yarım iş bırakmaz; “Devam et” kaldığı yerden sürdürür. Döngüde ikisi birlikte duraklar. Durdurulan, hata veren, APK’sı biten ya da uygulama kapanınca yarıda kalan iş için “Devam ettir” düğmesi çıkar: aynı ayarlarla ve aynı hedefle sürer, şimdiye kadar aktarılan TK (döngüde turlar ve toplam) sayılır. APK aktarımında “Devam ettir” aynı ayarlarla yeniden başlatır; önce bekleyen satışlar toplanır, aktarılmış olan tekrar aktarılmaz.",
        "Önce elinde 17–59 APK kalmış yan hesaplar satar (60'a en yakın olan önce); hesap 60 APK'yı geçince sıradaki 17–59'luk hesaba geçilir. Böyle hesap kalmayınca başlanan yan hesaptan TK'sı ya da ilanı bitene kadar alınır, sonra en yüksek TK'lı sıradaki hesaba geçilir. Yan hesabın TK'sının geri takasa yetmediği son ilan da alınır: oyuncu, uygun ilanı olmayan, TK'sı en yüksek (yeri olan, oyuncu kendisinde olmayan, TK'sı yeten) seçili yan hesaba takasla verilir ve o hesap aynı fiyatla ilana koyar. Bir seferde bir yan hesaptan en fazla 5 oyuncu alınır.",
        "Yan hesapların TK'sı ve ilanları giriş yapılmadan, toplu okunur; yalnız o an aktarım yapılan yan hesap oyuna girer. Auto Play yalnız o hesapta, işi bitene kadar durur (bütün yan hesaplarda değil).",
        "Takas oyunun geçici bir hatasıyla reddedilirse artan aralarla 6 kez denenir; oyuncular main'den gitmişse takas olmuş sayılır.",
        "Sistem yalnızca kendi aldığı oyuncuları aynı fiyatla tekrar listeler.",
        "Ana hesapta zaten olan oyuncu ve aynı oyuncudan ikinci kopya alınmaz.",
        "“APK aktarımıyla döngü” açıksa (tek hedef hesap): önce APK aktarımı (APK / TIX sekmesindeki ayarlarla, alıcı = hedef hesap), sonra TK aktarımı yapılır; aktarılan TK’nın toplamı “Toplam aktarılacak TK”ya ulaşana kadar bu sırayla tekrar eder. Her TK turu yalnızca kalan kadarını ister. Yan hesaplarda uygun ilan kalmayınca, bir turda ne APK ne TK aktarılınca ya da hata olunca durur. Sayfada tur tablosu (aktarılan APK ve TK) görünür."
      ],
      tips: [], problems: []
    },
    // @strip-end
    // @strip-begin(match)
    {
      id: "apktransfer", icon: "🎟️", name: "APK / TIX Aktarımı",
      what: "Seçili hesapların APK'sını, TIX'ini ya da ikisini pazar üzerinden tek bir hesapta (main) toplar. TK Aktarımı sayfasının ikinci sekmesidir.",
      steps: [
        "TK / APK Aktarımı sayfasında “APK / TIX Aktarımı” sekmesini aç.",
        "Kullanılacak hesapları seç. “Aktarılacak hesap”tan APK / TIX'in toplanacağı hesabı seç (varsayılan Main). Müşteriyi seçersen Main'in APK / TIX'i de müşteriye aktarılır.",
        "Ne aktarılacağını seç (APK, TIX ya da ikisi), en az APK / TIX değerini ve main'in alacağı oyuncuların en yüksek maaşını (varsayılan 50 TK) gir.",
        "“Aktarımı başlat”a bas; canlı durumdan ve sonra rapordan takip et."
      ],
      buttons: [["Main'e geçecek APK / TIX (limit)", "İsteğe bağlı. Örneğin APK için 3250 yazarsan, kesintilerden sonra main'e tam 3250 APK geçer (tam tutmazsa en yakın üst sayı). En çok bakiyesi olan hesaplar bakiyesinin tamamını verir, sonuncusu yalnızca eksik kalanı verir (gerisi hesabında kalır), diğer hesaplar aktarıma girmez (raporda “limit doldu”). Boş bırakılırsa bütün bakiye aktarılır. Hesapla bölümü limitle ne gideceğini önceden gösterir."],["Hesaplama / Hesapla","Seçimlere göre kaç APK / TIX aktarılacağını anında gösterir: uygun hesap sayısı, gönderilecek toplam, kesinti (oyun her satıştan max(3, %5) keser) ve main'e geçecek miktar. Başta uygulamadaki bakiyeler kullanılır; “Hesapla” seçili bütün hesapları aynı anda canlı okur ve bekleyen satışları da katar. Hesap ayrıntısı açılır tabloda."], ["Aktarımı başlat", "Hesapların bakiyesi, bekleyen satışları ve kadroları giriş yapılmadan toplu okunur; yalnız main, satışı toplanacak hesaplar ve aktarım yapacak hesaplar oyuna girer. Auto Play yalnız bu hesaplarda durdurulur ve bitince yeniden başlatılır. Bir hata olursa pazara konmuş oyuncular yine alınır ve satışlar toplanır (pazarda kalmaz). Main'in TK'si gelen oyuncuların maaşına yettiği kadar oyuncu alınır; hiç yetmiyorsa başka hesaplardan oyuncu getirilmez."], ["Durdur", "Yarıda durdurur; o ana kadarki aktarımlar ve bakiyeler raporda görünür."], ["Scout yetmezse diğer tüm hesaplardan takasla al", "Açıksa main'in Scout'u ve arkadaşlarının Scout'ları yetmediğinde diğer bütün hesaplar (yalnız Harcayıcılar değil; seçili yan hesaplar da) en çok 200'er hesaplık gruplar halinde açılır, kendi ve arkadaşlarının Scout'larından ucuz oyuncu alıp main'e takasla verir. Auto Trade'in kullandığı hesaplar atlanır; bu hesapların Auto Play'i yalnızca yardım ettikleri sürece durdurulur."], ["Yan hesaplara geçen oyuncuları karta çevir", "Varsayılan kapalı. Açıksa satışlar toplanmadan hemen önce yan hesapların aldığı oyuncular takasla main'e geri verilir ve main onları yıldız karta çevirir. Main'in TK'si oyuncuların maaşına yetmelidir, kadrosunda yer olmalıdır; olmayanlar yan hesapta kalır. Seçim hatırlanır."]],
      rules: [
        "Duraklat / Devam et: çalışırken “Duraklat”a basınca iş o anki adımı (TK’da turu: alım + geri takas + tekrar listeleme) bitirip bekler, yarım iş bırakmaz; “Devam et” kaldığı yerden sürdürür. Döngüde ikisi birlikte duraklar. Durdurulan, hata veren, APK’sı biten ya da uygulama kapanınca yarıda kalan iş için “Devam ettir” düğmesi çıkar: aynı ayarlarla ve aynı hedefle sürer, şimdiye kadar aktarılan TK (döngüde turlar ve toplam) sayılır. APK aktarımında “Devam ettir” aynı ayarlarla yeniden başlatır; önce bekleyen satışlar toplanır, aktarılmış olan tekrar aktarılmaz.",
        "Önce seçili bütün hesapların satışları toplanır (toplanan oyuncular raporun altındaki tabloda görünür), sonra bakiyeler okunur.",
        "En az değerin altında kalan ya da kadrosu dolu olan hesap uygun sayılmaz ve atlanır; seçim yaparken “şu anki bakiyelere göre uygun” sayısı görünür.",
        "Her uygun hesap için main'in bir ucuz oyuncusu, o hesabın bütün bakiyesi kadar fiyata pazara konur. Hangi hesabın hangi ilanı alacağı baştan bellidir; aynı bakiyeli hesaplar karışmaz.",
        "Ucuz oyuncular sırasıyla: main'in kendi Scout'u (Callback hiç kullanılmaz), main'in arkadaşlarının Scout'ları, sonra diğer bütün hesaplar (Harcayıcılar önce; kendi ve arkadaşlarının Scout'larından alıp main'e takasla verir). Eskiden yalnızca seçili olmayan Harcayıcılar kullanılıyordu; hepsi yan hesap seçilince hiçbiri yardım etmiyordu.",
        "Main her oyuncuyu hemen listelediği için kadrosu hiç dolmaz; 20 hesaptan aktarım da yapılabilir. Main'de en az 1 boş yer olmalı.",
        "Bütün hesaplar kendi ilanlarını aynı anda alır; almadan önce ilanın main'e ait, doğru oyuncu ve doğru fiyat olduğu kontrol edilir. Sonra main satışları toplar.",
        "Oyun her satıştan max(3, %5) keser. Rapordaki “Main'e geçen” ve “Kesinti” oyunun bildirdiği gerçek rakamlardır; gönderilenlerin toplamı main'e geçenle aynı değildir.",
        "Kartlar sayfasında rolü olan oyuncular (Kart, Satılabilir, Stok…) bu iş için kullanılmaz.",
        "Alınan ucuz oyuncular alan hesapların kadrosunda kalır (karta çevirme seçeneği açıksa main'e geri verilip karta çevrilir). Kimsenin almadığı ilan pazardan geri çekilir.",
        "Seçtiğin değerler bir dahaki sefere hatırlanır."
      ],
      tips: ["Rapor: üstte para birimi başına main'e geçen net miktar, gönderilen ve toplam kesinti; altında hesap başına önce → sonra bakiyeler, her aktarımın oyuncusu ve kaynağı, en altta baştaki satışlar."],
      problems: [["“Oyuncu bulunamadı”", "Scout'larda ve Harcayıcılarda maaş sınırının altında oyuncu kalmadı. Sınırı biraz yükselt ya da Scout'lar yenilenince tekrar dene."], ["“Main kadrosu dolu”", "Main'de en az 1 boş yer aç ve tekrar başlat."]]
    },
    // @strip-end
    {
      id: "scout", icon: "🔍", name: "Scout",
      what: "Hesapların Scout listesini gösterir: fiyat, rol ve kart durumu. İstediğin oyuncuyu buradan alabilirsin.",
      steps: ["Hesabı seç ve “Scout Aç”a bas.", "Listeyi incele; istediğin oyuncuda “Satın Al”a bas."],
      buttons: [["Scout Aç / Kapat", "Listeyi getirir ya da kapatır."], ["Call Back", "Listeyi yeniler (günde sınırlı hak)."], ["Satın Al", "Oyuncuyu hesaba alır."]],
      rules: [
        "Secret oyuncu: oyun yalnızca fiyatını gösterir. Fiyat, o günkü değeriyle tek bir oyuncuya denk gelir (1000 TK üstündeki değerlerin hepsi farklı); uygulama Secret'ı o oyuncu olarak tanır, rolüne göre alır ve kartta “Secret · fiyatından” yazar. Fiyat hiçbir oyuncuya denk gelmezse Auto Trade onu yine alır, oyun adını açıklayınca işe yaramıyorsa kovar. Secret'ta %5 maaş indirimi seviyeden bağımsız, şansa bağlı gelir (Lv16 bir hesapta görüldü); bu yüzden Secret'ı gören hesap, Stok olsa bile, seviyesi ne olursa olsun kendisi alır.",
        "Liste giriş yapmadan okunur. Satın Al ve Call Back için hesaba bağlanılır; hesap başka yerde açıksa oradan çıkar.",
        "Kartlar ve roller oyuncunun oyundaki kimliğiyle eşleşir, isim benzerliğinden etkilenmez.",
        "Sağ üstteki sayaç Scout'un kendiliğinden yenilenmesine kalan süreyi gösterir."
      ],
      tips: ["Auto Trade'in aldığı oyuncular burada “Alındı” görünür."],
      problems: []
    },
    {
      id: "players", icon: "📈", name: "Oyuncular",
      what: "Oyundaki bütün oyuncuların listesi: takım, rating, mevki, değer, Base ve günlük değer değişimi (yeşil artış, kırmızı düşüş).",
      steps: ["Filtrelerle aradığın oyuncuları süz.", "Gerekirse “Rol düzenle” ile rol ver (Kartlar ile ortaktır)."],
      buttons: [
        ["Filtreler", "İsim, takım, mevki, rol, rating ve Base'e yakınlık."],
        ["Rol düzenle", "Kart / Satılabilir / Stok gibi roller verir."],
        ["Yenile", "Listeyi hemen yeniden okur."]
        ,["Kadrolarım sekmesi", "Bütün hesapların ilk 5 ve bench oyuncularını tek listede gösterir. “Kadroları oku” oturum açmadan okur (oyun sekmelerine dokunmaz). Hesap, hesap rolü, İlk 5 / Bench, takım, mevki, rating, değer, Base, rol, sağlık ve tür (normal / X / geçici) ile süzülür."]
      ],
      rules: [
        "Değer Tahmini artık Oyuncular sayfasının bir sekmesi.",
        "Değerler her gün 11:00'de değişir; liste 11:05'te (ya da oyun güncellemeyi bitirdiğini haber verince hemen) yenilenir. Gün içinde elle tarama o günün artış / düşüşlerini bozmaz.",
        "Base'in yanındaki parantez, oyunda o oyuncudan kaç tane olduğunu gösterir (oyunun oyuncu kartındaki Owners sayısı). Yenile'de ve 11:05 listesinde liste geldikten sonra okunur; okunamayan oyuncuda eski sayı kalır.",
        "Turuncu BASE rozeti, değerin Base seviyesinde olduğunu gösterir. “Base'de / altında” bölümü de aynı kuralı kullanır.",
        "Satırdaki “+ Auto Buy” oyuncuyu Auto Buy listesine ekler; listedeyse düğme “× Auto Buy” olur ve listeden çıkarır. “+ Scouting / × Scouting” aynı şekilde Scout Avcısı listesine ekler / çıkarır." // @strip(basic,match)
        //@only(match) "Satırdaki “+ Scouting” oyuncuyu Scout Avcısı listesine ekler; listedeyse düğme “× Scouting” olur ve listeden çıkarır."
      ],
      tips: ["Oyuncu adının yanındaki kırmızı + sakat, turuncu + kısa süreli sakat demektir; üzerine gelince dönüş tarihi görünür."],
      problems: []
    },
    {
      id: "valuepredict", icon: "🔮", name: "Değer Tahmini",
      what: "Oyuncuların bir sonraki değer değişimini NBA maçlarına göre tahmin eder. Oyun oyuncuları ofans + defans toplamına göre sıralar, değer de bu sıraya göre belirlenir.",
      steps: ["Sayfayı aç; tahmin kendiliğinden her 30 dakikada bir yenilenir.", "Hemen yenilemek için “Şimdi güncelle”ye bas.", "Değer değişince “Tahmin ve gerçek” ile tahminin ne kadar tuttuğuna bak."],
      buttons: [
        ["Şimdi güncelle", "Yeni biten NBA maçlarını okur ve tahmini yeniler."],
        ["Rol sütunu", "Kartlar'daki rolleri buradan da verirsin."],
        ["Tahmin ve gerçek", "Önceki tahmin ile gerçek değişim yan yana; ortalama sapma ve yön isabeti."]
      ],
      rules: [
        "Oyun bir oyuncunun değerini, oyuncu bu sezon 5 maç oynayınca değiştirmeye başlar; Maç sütunu oyuncunun kendi maç sayısıdır.",
        "Bir güncellemede yalnızca 11:00'dan önce biten maçlarda oynayan ve en az 5 maç oynamış oyuncular yeniden hesaplanır; diğerleri sıra kaymasıyla değişir.",
        "ESPN sakatlık listesinde “Out” olan oyuncunun henüz oynanmamış maçı oynamayacağı varsayılır.",
        "Bir güncellemede ofans / defans en fazla şu kadar değişir (16 Kasım'dan beri): S+ değerin %3'ü, S %4'ü, S- %5'i; A+ 12, A 14, A- 16, B+ 18, B 20, B- 22; C+ %8, C %8, C- %9, D+ %10, D %10, D- %12 (yüzdeler en az 5).",
        "Yeni seviye oyuncunun son 5 maçının ortalamalarından (sayı, ribaund, asist, top çalma, blok, top kaybı, faul, şut yüzdeleri) ve mevcut ofans / defansından hesaplanır. Formül her güncellemeden sonra sınıra takılmayan hareketlerle yeniden öğrenilir (yenisi daha iyiyse). NBA verileri ESPN'in herkese açık verisinden alınır."
      ],
      tips: [], problems: []
    },
    {
      id: "draft", icon: "🎯", name: "Draft",
      what: "Canlı draft odalarını izler ve hangi hesabın hangi odaya girebileceğini gösterir; seçimi sen yaparsın. Havuzdaki her oyuncunun fiyatı, maaşı, Base'i, rolü ve kart durumu görünür.",
      steps: ["Uygun odada hesabın yanındaki “Katıl”a bas.", "Sıra sana gelince uygulama öne gelir; oyuncunu “… seçsin” ile seç (30 saniye içinde).", "Draft bitince alınan oyuncuları “Seçilileri listele” ile pazara koy."],
      buttons: [
        ["Ayarlar sekmesi", "Otomatik Draft'ın aldığı oyuncunun nereye gideceğini belirler: Side → Main yönündeki roller Main'e verilip karta çevrilir, Main → Side yönündekiler bir Harcayıcı'ya verilip Fiyatlandırma'daki fiyattan pazara konur (Stok hep Main → Side). Harcayıcı TK tabanı: oyuncuyu aldıktan sonra TK'sı bu sayının altına düşecek Harcayıcı seçilmez, sıradakine geçilir. Bu ayarlar Auto Trade formundaki Roller ve Harcayıcı TK tabanı ile ortaktır; birini değiştirince öteki de değişir."], // @strip(match)
        //@only(match) ["Ayarlar sekmesi", "Otomatik Draft'ın aldığı oyuncunun nereye gideceğini belirler: Side → Main yönündeki roller Main'e verilip karta çevrilir, Main → Side yönündekiler bir Harcayıcı'ya verilip Fiyatlandırma'daki fiyattan pazara konur (Stok hep Main → Side). Harcayıcı TK tabanı: oyuncuyu aldıktan sonra TK'sı bu sayının altına düşecek Harcayıcı seçilmez, sıradakine geçilir."],
        ["Fiyatlı oyuncu yoksa en ucuzu al (Oto Draft · Dummy)", "Dummy hesapların kendi yolunda: açıkken (varsayılan) belirlenen fiyatta oyuncu kalmayınca Dummy en ucuz oyuncuyu alıp karta çevirtir. Kapalıyken hiçbir şey almaz; 50 TK'lık oyuncular alınmaz."], ["Katıl", "Hesabı o odaya sokar."], ["… seçsin", "Sıra o hesaptayken oyuncuyu seçer."], ["Fiyat / Roller başlığı", "Havuzu fiyata ya da role göre sıralar."], ["Seçilileri listele", "Drafttan alınanları pazara koyar."], ["Kov / Tümünü kov", "Oyuncuyu (ya da o hesabın listedeki hepsini) oyunda kovar; önce sorulur."], ["Karta çevir / Seçilileri karta çevir", "Oyuncuları bir takas odasında ana hesaba verir (ana hesap karşılığında bir şey vermez), sonra ana hesapta yıldız kartına çevirir. Ana hesabın kendi draftı ise yalnızca karta çevrilir."]],
      rules: ["Oto Draft: Draft, hesabın kadrosunda zaten olan oyuncuyu hiç almaz (Kadroda var çözümü draftta kullanılmaz). Odadaki hesaplarımızın hepsinde olan rollü oyuncu için o oyuncuya sahip olmayan bir hesap daha odaya girer.", "Odaya girince draft bitene kadar çıkılmaz; haklar draft bitince yeniden okunur. “Sadece birer hak kullan” açıkken seçili her hesap yalnızca bir odaya girer, o draft bitince bırakılır.", "Pazara konan oyuncu listeden düşer.", "Oyun yalnızca yedekteki oyuncuyu satar, takasla verir ve kovar; kadroda en az 5 oyuncu ister. Seçilen oyuncu yalnızca 4 oyuncusu olan bir hesabın ilk 5'ine düşerse önce yedekteki bir oyuncu onun yerine geçer; yedek yoksa Scout'tan hesabın parasının yettiği en ucuz oyuncu alınır ve kadroda kalır (kadro yine 5 olur). Pazara konamayan oyuncu, gittiği Harcayıcıda 30 sn arayla yeniden denenir.", "Kovulan ya da karta çevrilen oyuncu da listeden düşer.", "Liste fiyatları Auto Trade fiyatlandırmasından gelir (oyuncunun kendi fiyatı, yoksa Stok / Satılabilir varsayılanı); istediğini değiştirebilirsin.", "Auto Trade açıkken Karta çevir: hesap Auto Trade'in hesaplarındansa oyuncular Auto Trade'e verilir, o main'e götürüp karta çevirir. Değilse ve Auto Trade hesabı ya da main'i kullanıyorsa oyuncu \"Auto Trade bitince\" etiketiyle sıraya girer ve boşalınca kendiliğinden karta çevrilir. Kov da aynı yolu izler: hesap Auto Trade'in hesaplarındansa Auto Trade kendi bağlantısıyla kovar; değilse ve Auto Trade hesabı kullanıyorsa oyuncu \"Kovulacak\" etiketiyle sıraya girer ve hesap boşalınca kovulur.", "Sıra hesabına geldiğinde uygulama öne gelir; o draftta seçimini zaten yapmış hesap için tekrar gelmez."], // @strip(match)
      //@only(match) rules: ["Oto Draft: Draft, hesabın kadrosunda zaten olan oyuncuyu hiç almaz (Kadroda var çözümü draftta kullanılmaz). Odadaki hesaplarımızın hepsinde olan rollü oyuncu için o oyuncuya sahip olmayan bir hesap daha odaya girer.", "Odaya girince draft bitene kadar çıkılmaz; haklar draft bitince yeniden okunur. “Sadece birer hak kullan” açıkken seçili her hesap yalnızca bir odaya girer, o draft bitince bırakılır.", "Pazara konan oyuncu listeden düşer.", "Oyun yalnızca yedekteki oyuncuyu satar, takasla verir ve kovar; kadroda en az 5 oyuncu ister. Seçilen oyuncu yalnızca 4 oyuncusu olan bir hesabın ilk 5'ine düşerse önce yedekteki bir oyuncu onun yerine geçer; yedek yoksa Scout'tan hesabın parasının yettiği en ucuz oyuncu alınır ve kadroda kalır (kadro yine 5 olur). Pazara konamayan oyuncu, gittiği Harcayıcıda 30 sn arayla yeniden denenir.", "Kovulan ya da karta çevrilen oyuncu da listeden düşer.", "Liste fiyatları Scout Avcısı'nın Fiyatlandırma sekmesinden gelir (oyuncunun kendi fiyatı, yoksa Stok / Satılabilir varsayılanı); istediğini değiştirebilirsin.", "Sıra hesabına geldiğinde uygulama öne gelir; o draftta seçimini zaten yapmış hesap için tekrar gelmez."],
      tips: [], problems: []
    },
    {
      id: "cards", icon: "🃏", name: "Kartlar",
      what: "Ana hesabın Star Card'larını gösterir (takımlar, yıldızlar, kart sayıları) ve oyunculara rol verdiğin yerdir. Sentez ve Aktive et sekmeleri de buradadır.",
      steps: [
        "“Yenile” ile ana hesabın kartlarını tara.",
        "Oyuncu Listesi sekmesinde oyuncuları seç, “Toplu Rol” ya da satırdaki rol düğmesiyle Kart / Satılabilir / Stok ver.",
        "Listenin altındaki “Listede olmayan ama rolü olan oyuncular” tablosu varsa kontrol et; gereksiz rolleri kaldır.",
        "Sentez ya da Aktive et sekmesinde seviyeleri seçip başlat."
      ],
      buttons: [
        ["Bir üst seviye / Hedef yıldız (Takımlar)","Bir üst seviye: her takımda en düşük yıldızdaki oyuncular ve bir sonraki yıldız için kart durumu (eski görünüm). Hedef yıldız: seçtiğin yıldızın (ör. 3★) altındaki bütün oyuncular ve o yıldız için kart durumu (ör. 4/16 → 3★); takımları önce 2★ yapmadan eksikler görünür. “Aktifleştirilebilenleri çıkar” bu modda yalnızca hedef yıldızda ya da üstünde kartı olanları gizler."],
        ["İlk 3 / Hepsi (Takımlar)","İlk 3: her takım kartında 3 oyuncu görünür; takıma tıklayınca bütün oyuncular açılır, tekrar tıklayınca kapanır. Hepsi: bütün takım kartlarında bütün oyuncular görünür."],
        ["Aktifleştirilebilenleri çıkar (Takımlar)","Yıldızından yüksek en az bir kartı olan (aktifleştirilince kesin yükselecek) oyuncuları takım kartlarındaki “gerekli” listesinden ve sayısından çıkarır. Örnek: 3★ oyuncunun kartlarından biri 4★ ya da 5★ ise çıkar; bütün kartları 1–3★ ise listede kalır. Kapatınca hepsi geri gelir."],
        ["Yenile", "Kartları yeniden tarar; takımı değişen oyuncu yeni takımına taşınır."],
        ["Rol Ekle / Toplu Rol", "Rol oluşturur, seçili oyunculara toplu rol verir. Stok rolü her sürümde kalıcıdır: yoksa kendiliğinden eklenir (eski “Stok” rolün aynen kalır), silinemez."],
        ["Kart Verisini Sıfırla", "Taranan kart verisini siler (roller kalır)."],
        ["Sayfalar (alttaki çubuk)", "Excel sayfaları gibi: + ile yeni sayfa açılır, çift tıklayınca adı değişir, × siler. Her sayfa bütün Kartlar sayfasıdır (Takımlar, Oyuncu Listesi, Sentez, Aktive Et) ve kendi Ana Hesabı, kart taraması, takip edilen takımları ve sentez / aktivasyon ayarlarıyla çalışır; sayfalar aynı anda çalışabilir (ör. Yozgat, Eithan ve OdunSpor ayrı sayfalarda aynı anda sentez). Roller bütün sayfalarda ortaktır. İlk sayfada da hesap seçimi yalnızca o sayfanın hesabıdır, uygulamanın Main hesabını değiştirmez (seçilmezse Main kullanılır). İlk sayfa silinemez; sentezi ya da aktivasyonu çalışan sayfa önce durdurulmalıdır, silinen sayfanın kart verisi de silinir. Bir hesapta aynı anda yalnızca bir sayfa sentez / aktivasyon yapabilir (oyun aynı hesapta 5 sn’de bir sentez kabul eder)."],
        ["Listede olmayan ama rolü olan oyuncular", "Son taramada görünmeyen (kartı kalmamış ya da eski kayıt) ama hâlâ rolü olan oyuncular. Auto Trade bu oyunculara rollerine göre davranır. Rolün yanındaki × o rolü, “Rolleri kaldır” hepsini siler. Böyle oyuncu yoksa tablo görünmez."], // @strip(match)
        //@only(match) ["Listede olmayan ama rolü olan oyuncular", "Son taramada görünmeyen (kartı kalmamış ya da eski kayıt) ama hâlâ rolü olan oyuncular. Rolün yanındaki × o rolü, “Rolleri kaldır” hepsini siler. Böyle oyuncu yoksa tablo görünmez."],
        ["Sentez · Takımlı", "Aynı oyuncudan aynı seviyede 4 kartı bir üst seviyeye birleştirir."],
        ["Sentez · Takımsız (No Team)", "En çok kartı olan 4 farklı No Team oyuncudan birer kart kullanır; başarılıysa rastgele bir üst seviye kart gelir."],
        ["5★ oyuncuların kartlarını takımsız say", "Açıkken (varsayılan kapalı) 5★ aktifleştirilmiş oyuncuların 1–4★ kartları da Takımsız birleştirmede kullanılır; bu kartların o oyuncuya artık faydası yoktur. Yıldızlar son Kartlar taramasından okunur."],
        ["Müşteri sentezi · yıldız eşiği", "Yalnız Müşteri › Kartlar › Sentez'de: kutu \"Şu yıldız ve üstü oyuncuların kartlarını takımsız say\" olur ve yanında 2★+ / 3★+ / 4★+ / 5★+ seçilir (varsayılan 5★+). Ör. müşteri bütün takımları 4★ istediyse 4★+ seç: 4★ ve 5★ oyuncuların kalan kartları takımsız gibi birleştirilir. Senin Kartlar sayfanda 5★ kalır."], // @strip(pro,basic,match)
        ["Tahmini kalan sentez", "Sentez sekmesindeki tablo, son Kartlar taramasındaki kartlarla her seviyede (1★→2★ … 4★→5★) takımlı ve takımsız kaç sentez daha yapılabileceğini yaklaşık gösterir. Sonuçlar rastgele olduğu için sentez birkaç kez taklit edilip ortalaması alınır: İkisini de yap sırası (önce takımsız, sonra takımlı), başarı %100 / %75 / %50 / %25, başarısızlıkta 1 kart geri gelir, takımsız sentezden gelen kart oyunun bütün oyuncularından biri sayılır. X oyuncular hariç; takımsız sayma ayarı hesaba katılır."],
        ["ⓘ (5★ ayarı)", "Üzerine gelince ya da tıklayınca bu ayarla dahil edilen oyuncuları gösterir: isim, takım ve aktif yıldız seviyesi."],
        ["Sentez · Seviyeler", "1★→2★ … 4★→5★; işaretlenmeyen seviyeler denenmez."],
        ["Hızlı sentez", "Açıkken (varsayılan) sentezler oyunun izin verdiği en kısa arayla, 6 saniyede bir gider; kartlar bir sonraki sentezi beklerken okunur, her seçim yine güncel kartlardan yapılır (eskisinin yaklaşık 2 katı hız). Oyun \"bekle\" derse beklenir ve aynı kartlarla tekrar gönderilir. Kapatırsan eski yavaş yöntem kullanılır (her sentezden sonra 8 sn bekleme)."],
        ["Aktive et", "Kartları oyuncu oyuncu, seçtiğin yıldızlarda en yüksekten başlayarak aktif eder (oyunun “hepsini aktif et” düğmesi kullanılmaz)."]
      ],
      rules: [
        "Auto Trade rolleri ve takımları buradan okur.", // @strip(match)
        "Oyuncu takımları yalnızca oyundan gelir; elle takım verilmez.",
        "Sentez X oyunculara asla dokunmaz. Başarısız sentezde kartlardan biri aynı seviyede geri verilir; sonuç kart envanterine bakılarak belirlenir.",
        "Aktive et: oyun bir oyuncuyu her zaman elindeki en yüksek kartla aktif eder; en yüksek kartı seçmediğin bir yıldızdaysa o oyuncu atlanır."
      ],
      tips: ["Sentez özetinde yeşil sayı başarılı, kırmızı sayı başarısız denemelerdir."],
      problems: [["Auto Trade listede olmayan bir oyuncuyu alıyor", "“Listede olmayan ama rolü olan oyuncular” tablosunda o oyuncunun rolünü kaldır."]] // @strip(match)
    },
    // @strip-begin(basic)
    {
      id: "hunter", icon: "🎯", name: "Scout Avcısı",
      what: "Auto Buy gibi durmadan çalışır ve başka hiçbir işi durdurmaz. Hesaplarının ve arkadaşlarının Scout'larında listendeki oyuncuları bulur, alır ve hemen Auto Trade fiyatlandırmasındaki fiyatla pazara koyar.",
      steps: ["Aranan oyuncuları ekle; istersen \"Lv30+ hesap alsın\"ı ve adedi seç (boş = sınırsız).","Başlat'a bas. Auto Trade fiyatlandırmasında fiyatı olmayan oyuncuların normal ve %5 indirimli fiyatı sorulur.","Alınan ve pazara konan oyuncular en alttaki tabloda, kimin Scout'undan alındığıyla birlikte görünür; fiyatı oradan değiştirebilirsin."],
      buttons: [
        ["Rating sınırı","80’e tamamla penceresinde “Rating (en az)” ve “Rating (en çok)” (D- … S+) seçilebilir; boş = sınır yok. “Çek” bu aralığın dışındaki oyuncuları listeye almaz. “Rating ile doldur” hiçbir hesabın kartını okumadan Oyuncular listesindeki bu aralıktaki bütün oyuncuları listeye koyar (yıldız sütunu — olur); liste yine düzenlenebilir ve saklanır."],
        ["80’e tamamla","Bir hesap ve yıldız aralığı seç (ör. ana hesap, 3★–3★) ve “Çek”e bas: o hesabın yıldız kartları okunur, bu yıldızlardaki oyuncular listeye gelir. Listede tik kaldırabilir, oyuncu çıkarabilir ya da arama kutusundan oyuncu ekleyebilirsin; liste ve tikler saklanır, sen tekrar “Çek”e basana kadar değişmez. Hedef adedi yaz (varsayılan 80, hatırlanır) ve “Pazarları tara ve plan oluştur”a bas: bütün hesapların ilanları taranır (müşteri hesapları hariç), tikli her oyuncunun 20–25 APK fiyatlı ilanları sayılır ve hedefe tamamlayacak kadarı YENİ bir plana eklenir (adet = alınan + eksik). Var olan planlara ve tiklerine dokunulmaz."],
        ["Listede ara","Aranan oyuncular listesini oyuncu adına göre süzer (virgülle birden çok ad). Tümünü seç / Tümünü kaldır yalnız görünen oyuncuları etkiler."],
        ["Mainden aldıklarını yan hesaba aktar","Varsayılan açık. Main bir oyuncu alınca oyuncu takasla bir yan hesaba verilir (önce Harcayıcılar, sonra diğer yan hesaplar; kadrosu dolu ya da oyuncuya zaten sahip olan hesap atlanır) ve pazara o yan hesap Auto Trade fiyatından koyar. Takas olmazsa Main kendisi listeler."],
        ["Günlük yenileme haklarını kullan","Varsayılan kapalı. Açınca hangi hesaplarda kullanılacağını sorar (Tümünü seç düğmesi var). Seçili hesabın kendi Scout'unda listedeki oyunculardan biri yoksa günlük ücretsiz hakla Scout yenilenir ve yeni liste hemen kontrol edilir."],
        ["Callback eşyalarını kullan","Varsayılan kapalı. Açınca hangi hesaplarda kullanılacağını sorar. Seçili hesapta ücretsiz haklar bittikten sonra Callback eşyasıyla Scout yenilenir. Hesap eşyalarını art arda kullanır: her yenilemede yeni Scout hemen okunur, listedeki oyuncu yoksa bir sonraki eşya kullanılır, oyuncu varsa önce o alınır (ya da arkadaş penceresini bekler) ve o hesapta eşya kullanımı durur. Yenileme taramadan ayrı ve aynı anda en fazla 200 hesapta çalışır; bir arkadaş Scout'unun penceresi açılınca bütün yenilemeler o tur bitene kadar bekler."],
        ["Fiyatlandırma sekmesi","Auto Trade’in “Otomatik Fiyatlandırma” tablosunun aynısı: Satılabilir ve Stok rolündeki oyuncuların varsayılan fiyatı, oyuncu başına normal ve %5 indirimli fiyat, “İndirimsizse kov” ve “Sadece Lv30+”. Scout Avcısı ve Anestezi’nin “Pazara at”ı bu fiyatları kullanır; fiyatı girilmemiş oyuncu sayısı sekmenin yanında görünür. Değişiklik hemen kaydedilir."],
        ["✎ (fiyat)","Oyuncunun normal ve %5 indirimli fiyatını, “indirimsizse kov” seçeneğiyle birlikte buradan değiştirir. Fiyat Auto Trade fiyatlandırmasına yazılır; Auto Trade de aynı fiyatı kullanır."],
        ["Planlar","Oyuncu listesi tektir ve bütün planlarda aynıdır; tikler plana göre değişir. Scout Avcısı yalnızca aktif (seçili) planın tikli oyuncularını alır; çalışırken plan değiştirilirse sonraki taramadan itibaren geçerli olur. Scout butonuyla ya da arama kutusundan eklenen oyuncu bütün planlara girer, yalnızca aktif planda tikli gelir. Silinen oyuncu bütün planlardan çıkar. “Yeni plan ekle” aktif planın tiklerini kopyalayıp “Plan N” oluşturur ve onu aktif yapar; “Adını değiştir” planın adını değiştirir, “Planı sil” aktif planı siler (son plan silinemez, oyuncular listede kalır). Listenin başındaki “Tümünü seç / Tümünü kaldır” aktif planın bütün tiklerini değiştirir. Kaydet butonu yoktur; her değişiklik hemen kaydedilir ve hatırlanır."],
        ["Lv30+ hesap alsın","Oyuncuyu yalnızca 30. seviye ve üstü bir hesap alır (%5 maaş indirimi şansı). Oyuncu kendi hesabımızın Scout'undaysa ve başka hiçbir Lv30+ hesap alamıyorsa ana hesap o hesabı arkadaş ekleyip alır; arkadaşlık kalır."],
        ["Pazarımda","Bu oyuncunun bizim hesapların pazarındaki ilan sayısı (satışta + stokta). Pazar › Sayım’ın kullandığı son taramadan gelir, pazar her yenilendiğinde kendiliğinden güncellenir. Sayının üstüne gelince ya da tıklayınca fiyata göre dağılım görünür (ör. 20 APK × 12 · 25 APK × 3)."],
        ["Adet","Bu oyuncudan en fazla kaç tane alınacağı; boş bırakılırsa sınırsız."],
        ["Bekleyenler","Arkadaş Scout'undan oyuncu yalnızca Scout yenilenmeden önceki son 10 dakikada alınabilir (Scout 30 dakikada bir yenilenir; oyun aksi halde “yalnızca son 10 dakikada imzalayabilirsin” diye reddeder). Listendeki oyuncu bu aralık dışında görülünce burada bekler: oyuncu, Scout sahibi, alacak hesap ve pencereye kalan süre. Yenilenme zamanı oyundan bir kez okunur, sonra tek bir zamanlayıcı sayar (sürekli sorgu yok, çok hesapta da hafif). Pencere açılınca Scout bir kez okunur: oyuncu hâlâ varsa alınıp her zamanki gibi listelenir, yoksa ya da Scout yenilendiyse tablodan çıkar."],
        ["Hatada tekrar deneme","İmza bağlantı yüzünden olmazsa (oyundan cevap gelmedi, bağlantı koptu, “Free agent list not found”, başka yerden giriş) oyuncu kaybedilmez: önce alıcının kadrosuna bakılır, oyuncu oradaysa (oyun imzalamış ama cevabı kaybolmuş) her zamanki gibi listelenir. Değilse Scout birkaç saniye sonra yeniden okunur ve oyuncu hâlâ oradaysa tekrar alınır; aynı Scout için en çok 3 kez. Oyunun reddi (zaten alınmış, TK yok, kadro dolu) tekrar denenmez. Listeleyen hesaba takas bağlantıdan olmazsa 3 kez daha denenir. Cevabı gelmeyen bir Scout yenilemesinden sonra Scout hemen yeniden okunur. Özet satırında “tekrar denendi” ve “cevap gelmedi ama imzalanmıştı” olarak sayılır."],
        ["Start · rol seçimi","Sayfada rol bazında (Main, 2. Main, Harcayıcı, Side, Turnuva, Dummy…) iki seçim hep görünür; her değişiklik hemen kaydedilir (çalışırken de geçerli olur), Başlat menü açmadan kayıtlı seçimle başlar, iki listede de en az bir rol gerekir: hangi rollerle çalışılacağı (Scout'ları izlenir, oyuncuyu onlar alır) ve hangi rollerin pazara listeleyebileceği. Role sonradan eklenen hesap da katılır. Listeleyemeyen bir hesap aldığı oyuncuyu takasla (Main → yan hesap ile aynı takas) TK'sı en yüksek listeleyiciye verir, o koyar; takas onun TK'sını düşürdüğü için sıradaki oyuncu bir sonraki en zengin hesaba gider."],
        ["Durdur · bekleyen oyuncular","Bekleyenler tablosunda oyuncu varken Durdur'a basınca sorulur. Evet: tarama durur, yalnızca o oyuncular penceresi açılınca alınır, sonra kendiliğinden durur. Hayır: durur, liste saklanır; sonraki Başlat önce o oyunculara bakar. Bekleyenler başlığındaki \"Tabloyu sıfırla\" tablodaki bütün oyuncuları siler (alınmazlar). Listedeki \"Alınan\" sütun başlığındaki \"Tümünü sıfırla\" bütün oyuncuların alınan sayısını tek seferde sıfırlar."],
        ["Alınamayanlar","Görülüp alınamayan oyuncular ve sebebi (uygun hesap yok, Lv30+ arkadaş yok, hata)."],
        ["İlk 5'e düşen oyuncu","Oyun yalnızca yedekteki oyuncuyu satar ve takasla verir; kadroda en az 5 oyuncu ister. Alınan oyuncu yalnızca 4 oyuncusu olan bir hesabın ilk 5'ine düşerse önce yedekteki bir oyuncu onun yerine geçer; yedek yoksa Scout'tan en ucuz oyuncu alınıp kadroda bırakılır. Sonra oyuncu pazara konur ya da takasla listeleyecek hesaba verilir."],
        ["Maaş sınırı","Oyuncuyu yalnızca maaşı maaş sınırına sığan hesap imzalar; sığan hesap yoksa oyuncu alınmaz ve sebebinde \"cap\" yazar."],
        ["Bitiş saati", "İsteğe bağlı saat (SS:DD, sistem saati). Saat gelip durunca kutu boşalır. Saat gelince Scout Avcısı düz Durdur gibi durur (Bekleyenler listesi kalır, bir şey sorulmaz) ve Aktivite'ye “Bitiş saati geldi, durduruldu” yazar. Saat şimdiden önceyse ertesi gün o saat sayılır. Boş = bitiş saati yok; çalışırken değiştirilebilir ya da silinebilir. Uygulama kapanıp açılırsa saat hâlâ geçerlidir (kapalıyken geçtiyse açılır açılmaz durur)."]
      ],
      rules: ["Oyuncu imzalayabilecek bütün hesapların kadrosunda zaten varsa (oyun aynı oyuncuyu ikinci kez almaya izin vermez) “kadroda var” yöntemi kullanılır: önce yan hesaplar, Main en son. Seçilen hesap kendi kopyasının ekipmanını, skill'ini ve dizilişini not edip çıkarır, kopyayı 9.999.999 TIX'e pazara park eder, yeni oyuncuyu imzalayıp pazara koyar (ya da yan hesaba verir), sonra kendi kopyasını pazardan geri alıp ekipmanını, skill'ini ve dizilişini geri takar.", "Scout'lar giriş yapmadan okunur (kimse oyundan atılmaz); her Scout 30 dakikada yenilendiği anda tekrar bakılır.","Rolü seçilmeyen kendi hesaplarımıza hiç dokunulmaz: onların Scout'u arkadaş Scout'u olarak da okunmaz ve oradan oyuncu alınmaz (ör. Dummy seçili değilse Kartc hesapları; TK aktarımıyla çakışmaz).","Alıcı sırası: Scout bizim hesabımızınsa ve TK'sı yetiyorsa o; yetmezse TK'sı yeten bir arkadaş hesabımız; o da yoksa TK'sı yeten bir hesabımız onunla arkadaş olup alır. Başka birinin Scout'undan yalnızca onun arkadaşı olan hesabımız alabilir; yoksa alınmaz ve uyarı yazılır.","Ana hesap mevcut arkadaşlıklarıyla ve kendi Scout'uyla alabilir; ana hesabın arkadaş listesi değiştirilmez. Auto Trade'in o an kullandığı ya da Auto Play'i tarayıcıda çalışan hesaplar alıcı olmaz.","Secret oyuncular fiyatlarından tanınır. Uygulama kapanıp açılınca Scout Avcısı kaldığı yerden devam eder.", "Scout sayfası artık Scout Avcısı'nın \"Scout\" sekmesi.", "“Alınamayanlar” tablosu gerçek sebebi yazar: Scout'un sahibi bizden değil ve arkadaşı da yoksa bunu, aksi halde kaç hesabın TK'sının yetmediğini, kaçının başka işte meşgul olduğunu, kaçının kadrosunun dolu olduğunu."],
      tips: [], problems: []
    },
    // @strip-end
    {
      id: "bag", icon: "🎒", name: "Çanta",
      what: "Eşya kullanma sayfası: X2 EXP, Random Card, Funds Exchange, Laborer Contract, Anestezi ve Mağazalar (PVP / Lonca / Go-up puanları, EXCLUSIVE ekipman alımı) sekmeleri. X2 EXP'de her hesabın adedi ve aktif olanın kalan süresi görünür; Random Card'da Random A / S kartları birçok hesapta aynı anda açılır; Funds Exchange'te hesaplara TK ekleyen Funds Exchange eşyaları birçok hesapta aynı anda kullanılır; Hediye kutuları'nda kart paketleri ve Xmas kutuları birçok hesapta aynı anda açılır; Laborer Contract'ta seçtiğin oyuncunun maaşı sözleşmeyle yeniden belirlenir. Gelen ya da sözleşme uygulanan oyuncular kovulur, karta çevrilir ya da listelenir.",
      steps: ["“Çantaları oku” ile bütün hesapların X2 EXP adetlerini oku (giriş yapılmaz).","Satırdaki “Kullan” ya da soldan hesapları seçip “Seçilenlere kullan”."],
      buttons: [
        ["Kullan","O hesapta bir X2 EXP eşyası kullanır (birden çok çeşit varsa en kısa süreli olan)."],
        ["Seçilenlere kullan","Seçili hesapların hepsinde aynı anda birer tane kullanır. Zaten aktif olan varsa önce sorulur."],
        ["Süreyi oku","Oyunda elle kullanılmış bir eşyanın kalan süresini okur; hesaba kısa bir giriş yapılır."],
        ["Random Card · Açılacak çeşitler","Random A / S kartlarının ve Base A / S Salary kartlarının bütün çeşitleri ayrı sütunda görünür; kutularla hangilerinin açılacağını seçersin. “Hesap başına en fazla” boşsa seçili çeşitlerin hepsi açılır."],
        ["Hediye kutuları · Seçilenlerde aç","Seçili hesapların hepsinde aynı anda hediye kutularını açar (önce sorar). 22.12.2026 güncellemesiyle gelen kart paketleri (\"Random X / S / Star Card Pack - 1…5 Star\": o seviyede 5 rastgele Star Card) ve Xmas sıralama kutuları (+12 ekipman seti) burada; dükkânda satılmıyorlar, etkinlik ve ödüllerden gelir. Sütun başlığının üstüne gelince içinden ne çıktığı yazar; \"Çıkanlar\" sütunu ne geldiğini gösterir. Kart paketleri Random Card sekmesine düşmez. İş bitince Aktivite'ye tek özet satırı düşer."],
        ["Mağazalar · Mağazaları ve puanları oku","PVP, Lonca ve Go-up mağazalarındaki EXCLUSIVE (oyuncuya özel) ekipmanları ve fiyatlarını, her hesabın PVP madalyasını, Go-up puanını, ilk 5'ini ve çantasındaki exclusive parçaları oturum açmadan okur; Lonca puanları (MP) her loncadan tek okumayla gelir. Fiyatlar en üstte sabit durur ve her okumada oyundan gelir."],
        ["Mağazalar · Parçalar / Mağazalar / Oyuncu","Alınacak parçaları (Forma, Şort, Kolluk, Saç bandı, Ayakkabı) ve mağazaları seç; birden çok mağaza seçiliyse her parça bir kez, puanı yeten mağazadan alınır. Her hesabın oyuncusu otomatik seçilir: önce seti yarım kalmış oyuncu (exclusive parçalarından bazıları var, hepsi yok), yoksa X oyuncusu (mağazalarda seti varsa), o da yoksa ilk 5'te seti mağazada olan en yüksek ratingli oyuncu; istersen değiştirirsin; oyuncu hücresine basınca hesabın ilk 5'i \"kadroda var\" diye üstte (X işaretli) çıkar. Üstteki Oyuncu kutusu + \"Seçilenlere uygula\" toplu seçer. \"Sahip olunan\" sütunu seçili oyuncunun beş exclusive parçasını gösterir: ✓ oyuncunun üstünde (giyili), 🎒 çantada ama giyili değil, — eksik; oyuncu listesinde her oyuncunun yanında kaç parçası olduğu yazar. Alınacaklar yalnızca eksik parçalardan önerilir: giyili ya da çantada olan parça atlanır, aynı parça iki kez alınmaz."],
        ["Mağazalar · Seçilenlerde satın al","Seçili hesapların hepsinde aynı anda alır (önce harcanacak puanı söyler); bir hesapta alımlar arasında oyunun bekleme süresine uyulur. Bittikten sonra puanlar yeniden okunur. Puanı seçilen parçaların hiçbirine yetmeyen hesap tabloda \"puan yetmiyor\" diye kalır ve alttaki açılır kapanır tabloda da her mağazada puan / fiyat ve eksikle görünür. \"Sadece lonca hesaplarını seç\" loncası olan bütün hesapları seçer."],
        ["Funds Exchange · Seçilenlerde kullan","Seçili hesapların hepsinde aynı anda Funds Exchange eşyalarını kullanır (önce sorar); hesaplara TK eklenir. Adı “Funds Exchange” ile biten her çeşit (ör. Battle Pass'ten gelen Senior Funds Exchange) ayrı sütundadır. “Gelen TK” kullanımdan önceki ve sonraki TK farkıdır. İş bitince Aktivite'ye tek özet satırı düşer."],
        ["Random Card · Seçilileri pazara at / Seçilileri kov","Listedeki işaretli oyuncuların hepsini, bütün hesaplarda tek seferde pazara koyar (satırdaki fiyatla) ya da kovar; önce sorar. Fiyat: Base oyuncu her zaman 99.999 TIX; değilse oyuncunun Auto Trade fiyatı; o da yoksa 20 APK. Fiyatı girilmemiş oyuncu atlanır."], // @strip(match)
        //@only(match) ["Random Card · Seçilileri pazara at / Seçilileri kov","Listedeki işaretli oyuncuların hepsini, bütün hesaplarda tek seferde pazara koyar (satırdaki fiyatla) ya da kovar; önce sorar. Fiyat: Base oyuncu her zaman 99.999 TIX; değilse oyuncunun Fiyatlandırma fiyatı; o da yoksa 20 APK. Fiyatı girilmemiş oyuncu atlanır."],
        ["Random Card · Seçilenlerde aç","Seçili hesapların hepsinde aynı anda kartları açar (önce sorar). Oyun reddederse (ör. kadro dolu) o hesap durur, diğerleri devam eder."],
        ["Kartlardan gelen oyuncular","Açılan kartlardan gelen oyuncular değer, maaş ve Base ile listelenir. Listele (fiyat Auto Trade fiyatlandırmasından), Karta çevir (main'e aktarılıp karta çevrilir), Kov (geri alınamaz, önce sorulur)."], // @strip(match)
        //@only(match) ["Kartlardan gelen oyuncular","Açılan kartlardan gelen oyuncular değer, maaş ve Base ile listelenir. Listele (fiyat Fiyatlandırma sekmesinden), Karta çevir (main'e aktarılıp karta çevrilir), Kov (geri alınamaz, önce sorulur)."],
        ["Laborer Contract · Oyuncuları ve sözleşmeleri oku","Bütün hesapların kadroları, kendi pazar ilanların ve çantalarındaki Laborer Contract'lar oturum açmadan okunur."],
        ["Laborer Contract · Seç / Sözleşmeyi uygula","Oyuncuyu seçince son 30 gündeki maç sayısı ve maaş aralığı görünür (oyun en az 10 maç ve farklı maaşlar ister). Sözleşmesi kullanılacak hesabı ve çeşidi (Normal / Special) seç; pazardaysa ilan geri çekilir, başka hesaptaysa takasla oraya aktarılır, sonra sözleşme kullanılır. Oyuncu eski ve yeni maaşıyla alttaki listeye düşer (listele / karta çevir / kov)."],
        ["Anestezi · Kadroları oku","Bütün hesapların sakat oyuncularını (ilk beş / yedek, iyileştirilmiş mi, ne zamana kadar) ve çantalarındaki Anestezi adedini oturum açmadan okur."],
        ["Anestezi · Seçililere Anestezi kullan","Seçili sakat oyunculara (Tümünü seç / Sadece ilk beş) oyuncu başına girilen adette Anestezi kullanır; seçili hesapların hepsinde aynı anda. Anestezisi olmayan hesabın satırında “Anestezi yok” yazar ve seçilemez. İyileştirme geçicidir."],
        ["Anestezi · Sakat hesapları sırayla aç","İlk beşinde sakat oyuncu olan hesapları (ya da seçtiğin satırların hesaplarını) görünür tarayıcıda, kayıtlı şifreyle açar; “Aynı anda” kadar pencere açık kalır, birini kapatınca sıradaki açılır. Açık hesabın diğer işleri pencere kapanana kadar bekler, böylece uygulama oturumu kapatmaz. “Durdur” sırayı boşaltır ve açık pencereleri kapatır."],
        ["Anestezi · Yedekle değiştir","Seçili hesaplarda ilk beşteki sakat oyuncuyu yedekteki sağlam bir oyuncuyla değiştirir (o mevkiyi oynayabilen önce). Oyuncu iyileşince ilk beşe geri konur."],
        ["Anestezi · Karar tablosu","Her sakat oyuncunun satırında değer, maaş, Base ve Auto Trade pazar fiyatı görünür; satırdan “pazara at / kov / hiçbir şey” seçilir. “S- ve üzeri → pazara at, diğerleri → kov” gibi toplu kural düğmeleri seçili satırlara (seçili yoksa hepsine) uygulanır; not sırası D- … S+. “Kararları uygula” ilk beşteki sakatın yerine yeni oyuncu alır (önce kendi Scout'u; arkadaş Scout'u yalnızca yenilenmeye son 10 dakika kala alınabildiği için, uygun oyuncu yalnızca onlardaysa kayda “ilk pencere N dk sonra” yazılır ve yedekle değiştirme denenir), yedekteki sakatı doğrudan pazara koyar ya da kovar."], // @strip(match)
        //@only(match) ["Anestezi · Karar tablosu","Her sakat oyuncunun satırında değer, maaş, Base ve pazar fiyatı görünür; satırdan “pazara at / kov / hiçbir şey” seçilir. Bu sürümde oyunculara otomatik pazar fiyatı verilmediği için fiyat sütunu boş kalır ve “pazara at” fiyatsız oyuncuyu yedekte bırakır (kayda yazılır); sakatı pazarda bekletmek için “Yerine Scout'tan al”daki 999999 TIX seçeneğini kullan. “S- ve üzeri → pazara at, diğerleri → kov” gibi toplu kural düğmeleri seçili satırlara (seçili yoksa hepsine) uygulanır; not sırası D- … S+. “Kararları uygula” ilk beşteki sakatın yerine yeni oyuncu alır (önce kendi Scout'u; arkadaş Scout'u yalnızca yenilenmeye son 10 dakika kala alınabildiği için, uygun oyuncu yalnızca onlardaysa kayda “ilk pencere N dk sonra” yazılır ve yedekle değiştirme denenir), yedekteki sakatı doğrudan pazara koyar ya da kovar."],
        ["Anestezi · Otomatik ayarlar","“Sakat ilk beş oyuncuyu sağlam yedekle otomatik değiştir” varsayılan açık. “Anesteziyi otomatik kullan” varsayılan kapalı; açınca hangi hesaplarda kullanılacağını sorar. Bir maç sakatlık yüzünden başlamazsa uygulama bunları kendisi dener."]
      ],
      rules: ["Sakatlık: ilk beşte iyileştirilmemiş sakat oyuncu varken oyun hiçbir maçı başlatmaz. Uygulama bunu tanır; hatayı bir kez kaydeder, önce otomatik çözüm dener (yedekle değiştirme, açıksa Anestezi). Çözemezse o hesabın Auto Play'i hata vererek durur: satırında kırmızı “Sakat oyuncu” ve “Anesteziye git” düğmesi görünür, ekranda da duran hesapları listeleyen bir uyarı açılır. İyileştirdikten ya da ilk beşe sağlıklı oyuncu koyduktan sonra Auto Play'i tekrar başlat.", "Uygulamanın kullandığı eşyaların bitiş saati saklanır, kalan süre giriş yapmadan görünür.","Okuma ve kullanma bütün hesaplarda aynı anda yapılır (141 hesabın çantası ~2–3 saniyede okunur). Tarayıcı açılmadığı için RAM harcamaz; PVP, Go-up, Boss, Ofis, Kadrolar, Pazar, Cheer ve Slot da artık böyle çalışır."], // @strip(match)
      //@only(match) rules: ["Sakatlık: ilk beşte iyileştirilmemiş sakat oyuncu varken oyun hiçbir maçı başlatmaz. Uygulama bunu tanır; hatayı bir kez kaydeder, önce otomatik çözüm dener (yedekle değiştirme, açıksa Anestezi). Çözemezse o hesabın Auto Play'i hata vererek durur: satırında kırmızı “Sakat oyuncu” ve “Anesteziye git” düğmesi görünür, ekranda da duran hesapları listeleyen bir uyarı açılır. İyileştirdikten ya da ilk beşe sağlıklı oyuncu koyduktan sonra Auto Play'i tekrar başlat.", "Okuma ve kullanma bütün hesaplarda aynı anda yapılır. Tarayıcı açılmadığı için RAM harcamaz."],
      tips: [], problems: []
    },
    {
      id: "equipment", icon: "🧤", name: "Ekipman",
      what: "Seçtiğin hesabın çantasındaki ekipman ve malzemeleri gösterir; Convert, Craft, Enchant, Enhance, Refine, Koleksiyon ve Yetenekler işlerini oyunu açmadan yapar.",
      steps: ["Hesabı seç ve “Tara”ya bas.", "Sekmeden işlemi seç, parçayı ve adedi seç, uygula.", "İş bitince “Kapat” ile hesabın oturumunu kapat."],
      buttons: [
        ["İlk 5 donat · Legendary ve Mythic", "Legendary ve Mythic oyuncu oyuncu, set tamamlanarak üretilir: önce o kalitede parçası olan oyuncular (Exclusive parçalar da sayılır; 3 Exclusive + 2 Legendary Legendary setini açar), en çok parçası olan önce; sonra diğerleri. Eksik yuvalar oyundaki sırayla yapılır (Forma, Şort, Kolluk, Bandana, Ayakkabı). Gereken +12 All-Star (Mythic için +12 Legend's) önce o oyuncunun üstünden çıkarılır ve yeni parça onun yerine takılır; yoksa çantadan, ayar açıksa başka oyuncudan (önce yedekler) alınır. Legendary ve Mythic parçalar takıldıkları oyuncuda kalır. Hesap seviyesi sınırı: Epic 20, Legendary ve Exclusive 40, Mythic 60."],
        ["İlk 5 donat · Exclusive parça üret", "Seçili hesaplar taranır; bir yuvanın 50 Shattered Essence'i olan hesaplarda o yuva için oyuncuya özel parça üretilebilir. Parça hiçbir zaman rastgele oyuncuya üretilmez: kendi Exclusive parçaları olup bu yuvası eksik olan oyuncu otomatik seçilir, yoksa seçimi sen yaparsın (listede bu yuva için Exclusive'i olan kadro oyuncuları ve üstlerindeki ekipmanlar görünür). \"Seçilenleri üret\" parçaları üretip seçilen oyunculara takar."],
        ["İlk 5 donat sekmesi", "Seçili hesapların hepsinde aynı anda: ilk 5'in her yuvası için (5 × 5 = 25 parça) seçtiğin kalitede ya da üstünde parça yoksa o kalitede üretilir, sonra en iyi ekipmanlar ilk 5'e kuşanılır. Takılı ya da çantadaki aynı veya üst kalitedeki parçalar sayılır. Kalite sırası: Mythic > Exclusive > Legendary > Epic > Rare > Uncommon > Common. Kuşanma en yüksek Price'lı oyuncudan başlar, X oyuncu her zaman en üsttedir; Exclusive yalnızca kendi oyuncusuna takılır. Yedekteki ya da ilk 5'teki daha düşük parçalar yeniden dağıtılır. Legendary / Mythic için aynı yuvanın +12 All-Star / Legend's parçası gerekir: yoksa üretip +12'ye basma ya da yalnızca hazır +12'leri kullanma seçilir; oyunculara takılı +12'ler istenirse önce çıkarılıp kullanılır. \"Kimlere\" seçimiyle aynı iş yedeklere ya da ilk 5 + yedeklere de yapılır (yedekler seçiliyse ilk 5'teki parçalara dokunulmaz); A- altındaki oyuncu Epic ve üstünü giyemediği için ona Rare (Pro) üretilir."],
        ["Convert sekmesi · Toplu convert", "Seçili hesapların hepsinde aynı anda Fabric'leri Refine Stone'a çevirir (5 Fabric = 1 taş). Her nadirlik için en fazla kaç dönüşüm yapılacağını yazarsın ya da \"Hepsi\"ni işaretlersin; boş bırakılan nadirliğe dokunulmaz. Oyun tek seferde en fazla 100 dönüşüm aldığı için fazlası 100'erli parçalar halinde sırayla yapılır."],
        ["Refine sekmesi · Toplu refine", "Seçili hesapların hepsinde aynı anda, seçtiğin en düşük kalite ve üstündeki ekipmanları hedef refine seviyesine çıkarır. Sıra: önce Mythic, bitince ya da yoksa Exclusive, sonra Legendary; Epic seçilirse en sona Epic. Her grupta önce oyunculara takılı olanlar, sonra refine seviyesi yüksek olanlar. \"Sadece oyunculara takılı olanlar\" kapatılırsa çantadakiler de yapılır. Ore biten hesap durur."],
        ["Enchant sekmesi · Toplu enchant", "Seçili hesapların hepsinde aynı anda, seçtiğin en düşük kalite ve üstündeki Epic / Legendary / Mythic ekipmanları enchant yüzdesi hedefe ulaşana kadar enchant eder (her deneme 1 Scroll of Enhancement; değerler rastgele değişir, düşebilir de). Sıra Toplu refine ile aynı: Mythic, Exclusive, Legendary, Epic; her grupta önce takılı olanlar. \"Sadece oyunculara takılı olanlar\" açıkken çantadakilere dokunulmaz. Bir parçaya en fazla yazdığın kadar scroll harcanır; scroll bitince o hesap durur. Sonuçta her hesap için hedefe ulaşan parça ve harcanan scroll sayısı görünür."],
        ["Hesap seçimi · Rol ile", "Ekipman sayfasındaki bütün toplu işlerin hesap menüsünde bir rol seçip \"Sadece bu rol\" ya da \"Bu rol hariç\" ile hesapları tek tıkla seçebilirsin."],
        ["Enhance sekmesi · İlk 5'in ekipmanlarını toplu bas", "Seçili hesapların hepsinde aynı anda, ilk 5'te takılı, seçtiğin en düşük kalitede ya da üstündeki bütün ekipmanları hedef +'ya basar. Önce en kaliteli (Exclusive, kendi kalitesindeki Legendary'den önce), sonra seviyesi yüksek olanlar. Bir kalitenin taşı biterse o kalite durur, en düşük kalitenin üstündeki diğerleri devam eder."],
        ["Koleksiyonlar · Bunların tümünü seç", "“En fazla +” ve “En fazla kalite” seçilince, bütün parçaları bu iki sınırın içinde kalan tamamlanmamış setleri listedeki seçime ekler (ör. +12 ve Rare: Common, Uncommon, Rare ve Rare/Uncommon karışık setler; içinde +13 ya da Epic parça olan set seçilmez). Biri seçilmezse düğme çalışmaz. Sonra hesapları seçip Teslim et / Hazırla ile toplu başlatılır."],
        ["Dismantle sekmesi","Seçili hesapların hepsinde aynı anda, çantadaki (takılı olmayan) ekipmanlardan iki sınırın da altında kalanları parçalar. Örnek: +7 ve Epic seçilirse en fazla +6 ve en fazla Rare olanlar gider; +8 Rare ya da +5 Epic kalır. Açık hesap için kaç parça gideceği önceden yazılır. İşlem geri alınamaz, başlamadan önce sorulur."],
        ["Convert / Craft / Enchant / Enhance / Refine", "Oyundaki aynı işlemler. Convert ve Craft bir seferde en fazla 100 adet yapar."],
        ["Hazırla (koleksiyon)", "Setin eksik parçalarını üretir, gereken + seviyesine yükseltir ve sete teslim eder. Birden çok set ve hesap aynı anda yapılabilir."],
        ["Bir parçaya tıklamak (koleksiyon)", "Yalnızca o parçayı hazırlar ve teslim eder."],
        ["Yetenekler", "11 konteynerin yeteneklerini gösterir; konteyner oyuncuya atanır, yetenek kilitlenir, günde 2 ücretsiz shuffle yapılır."],
        ["Toplu materyal yükseltme (Craft → Material)","Hesapları, başlangıç ve hedef nadirliği (örn. Common → Rare) ve Fabric / Refine Stone'u seçersin; seçili hesapların hepsinde aynı anda, her adımda yapılabilen en fazla sayı üretilir (bir seferde en fazla 100, aralarda oyunun bekleme süresi)."],
        ["Toplu basma / refine / enchant","Enhance, Refine ve Enchant sekmelerinin altındaki tablodan ekipmanları işaretleyip hedefi yazarsın (örn. +7); işaretliler sırayla hedefe getirilir. Enchant'ta hedef yüzde ve ekipman başına scroll sınırı girilir."],
        ["Kadro sekmesi","Kadrodaki her oyuncunun 5 ekipman slotu: boş slotta çantadaki aynı türden ekipmanı seçince takılır, × ile çıkarılır. “Hızlı kuşan” oyundaki Quick Equip; “Hepsini çıkar” bir oyuncudan, “Tüm kadrodan çıkar” herkesten çıkarır (önce sorulur)."],
        ["Ortak yetenek planı","Yetenekler sekmesinin üstünde: her mevki için 1., 2. ve 3. seçenek seçilir; “Seçili hesaplarda uygula” 30. seviye ve üstü seçili hesapların hepsinde aynı anda çalışır. “Kimlere” seçimi: “İlk 5 + yedekler” (varsayılan; yedek oyuncu ilk yazılı mevkisinin planını alır) ya da “Sadece ilk 5”."]
      ],
      rules: [
        "Koleksiyon parçayı yalnızca tam istenen + seviyesinde kabul eder.",
        "Basma sırasında Refine Stone biterse işlem durur ve “Son basma raporu” çıkar.",
        "Enhance sınırı +20 (her seviye +%10). Deneme başına taş: +1..+12 için 1, +13..+15 için 10, +16..+20 için 15; başarısız deneme de aynı taşı harcar. Koleksiyon Hazırla planı ve toplu basma bu tarifeye göre taş yetip yetmediğini hesaplar.",
        "Bilet isteyen shuffle ve slot açma hiç kullanılmaz.",
        "Ekipman işleri hesaba giriş ister; o hesap oyunda açıksa oradan çıkar.",
        "Materyal yükseltmede Uncommon'daki tarif Common'ı Uncommon yapar, Rare'deki Uncommon'ı Rare yapar: Fabric 10'a 1, Refine Stone Common'dan Rare'e kadar 4'e 1, sonrasında 10'a 1.",
        "Toplu basmada bir ekipmanın taşı (refine'da Ore, enchant'ta scroll) biterse iş orada durur ve sonuç listesinde yazar.",
        "Yetenek planı: önce her oyuncuya mevkisine en uygun konteyner verilir (1. yoksa 2., o da yoksa 3.; aynı seçenekte üst renk önce: kırmızı SUPERIOR > mor INTERMEDIATE > mavi PRIMARY; hiçbiri yoksa herhangi biri). Mevki: oyuncunun sahadaki yeri, yedekte ilk yazan mevkisi.",
        "Yetenek planı: sonra günde 2 ücretsiz shuffle, hiçbir oyuncunun kullanmadığı çöp konteynerlerde kullanılır; daha iyisi çıkarsa oyuncudan eski konteyner sökülüp yenisi verilir. Ücretsiz shuffle kırmızı (SUPERIOR) yetenek vermez. Ücretli shuffle ve bilet hiç kullanılmaz.",
        "Yetenekler yalnızca 30. seviye ve üstü hesaplarda açıktır; Yetenekler sekmesinde 30 altı hesaplar listelenmez. Bir konteynerin açık bütün slotları sayılır (40. seviyede biletle açılan 2. slot dahil)."
      ],
      tips: ["Güçlendirmenin başarısız olması oyunun normal şansıdır, hata değildir."],
      problems: []
    },
    {
      id: "market", icon: "🏪", name: "Pazar",
      what: "Hesapların pazardaki ilanlarını tarar, satılanların parasını toplar ve süresi dolan oyuncuları yeniden listeler.",
      steps: ["Hesapları seçip “Seçilileri Tara”ya bas.", "“Sadece satışı olanları topla” ile parası olan hesaplara girip satışları topla.", "Süresi dolanları “Expired oyuncuları getir”, ardından fiyat verip “Seçilileri listele” ile tekrar koy."],
      buttons: [
        ["Tabloyu otomatik doldur","İlanlar sekmesinde (eski adı Müşteri seçimi). Bir hesap seç ve “Kartları tara”ya bas: o hesabın oyuncuları yıldızı ve elindeki kartlarıyla tabloya gelir (No Team ve X oyuncular hariç). “Pazarımda” o oyuncunun seçilebilecek ilanlarımızdır (BASE, müşteri hesapları ve maaş sınırının altındakiler sayılmaz). Her oyuncuya “Adet” yaz ya da “Hedef yıldız” girip “Doldur”a bas: o yıldıza gereken kart sayısı yazılır (elindeki kartlar düşülür, 4 kart = bir üst seviye; o yıldızda olanlar 0; 2★ üstündeki sentez başarısızlığı hesaba katılmaz). Adet hiçbir zaman Pazarımda’dan büyük olamaz. Hesap, hedef yıldız ve sayılar saklanır. Eski yöntem “Liste yapıştır (eski)” altında: oyuncu + kalan adet yapıştırılır. “Seç” son taramadaki iki tablodan kurallara göre tiklenir: BASE oyuncu, müşteri hesapları ve maaş sınırının altındaki ilanlar seçilmez (sonuç tablosundaki “Maaş sınırı” kutusuna her oyuncu için en düşük maaşı yazabilirsin: o maaş ve üstü seçilir, altı seçilmez; boş bırakılan oyuncuda formdaki “% değer” kuralı geçerli; değiştirince tekrar “Seç”e bas, sınırlar hatırlanır); önce öncelikli hesaplar (ad öneki), sonra en yüksek maaş, eşitse Expired önce; Wembanyama için ayrı kural. “Ek adet” kuralı (ör. kalan 25’ten büyükse +12) her seferinde formda yazılır. Sonuç tablosu oyuncu başına gerek, seçilen, eksik, en düşük maaş ve 20–25 APK dışı fiyatları gösterir; oyuncuya tıklayınca seçilen her ilanın hesabı, maaşı ve fiyatı görünür. Yalnızca tik atılır, hiçbir şey taşınmaz ya da fiyatı değişmez."], // @strip(pro,basic,match)
        ["Seçilileri Tara", "İlanları okur."],
        ["Seçililerin Satışlarını Topla / Sadece satışı olanları topla", "Satışların parasını toplar."],
        ["Expired oyuncuları getir / Seçilileri listele", "Süresi dolanları yeni fiyatla tekrar pazara koyar; “Öner” en ucuz rakip ilana göre fiyat önerir."],
        ["Aynı anda hesap", "Tarama ve toplamada aynı anda kaç hesabın çalışacağı; zamanlanmış toplama da bunu kullanır."], // @strip(basic)
        //@only(basic) ["Aynı anda hesap", "Tarama ve toplamada aynı anda kaç hesabın çalışacağı."],
        ["Pazardan çıkar / Çıkar ve kov", "Seçili ilanları kadroya geri alır; “Çıkar ve kov” önce sorar, sonra pazardan çıkarıp takımdan kovar (geri alınamaz)."],
        ["Seçililere toplu fiyat","İşaretli ilanların “Yeni fiyat” kutularını tek seferde doldurur: sabit fiyat, eski fiyata göre % (örn. -10 = %10 ucuz) ya da eski fiyata ± miktar; istersen para birimini de APK/TIX yapar. Pazara koymaz; sonra “Seçilileri listele / fiyatı güncelle”ye basarsın."],
        ["Seçilenleri hesaba taşı","İşaretli ilanları seçtiğin hesaba taşır: satan hesap ilanı pazardan geri alır, oyuncuyu Trade Center'da takasla hedef hesaba verir, hedef aynı fiyat ve para birimiyle (APK/TIX) pazara koyar. Satan ya da hedef hesapta aynı oyuncu zaten varsa “kadroda var” çözümü uygulanır (kopya park edilir, iş bitince geri gelir; 5 kişilik kadroda geçici bir Scout oyuncusu alınıp sonra kovulur). Hedef, takas kuralı gereği oyuncunun fiyatı kadar TK öder; TK yetmezse ya da kadrosu doluysa (11) oyuncu satan hesapta aynı fiyattan yeniden listelenir. Hedef hesabın Auto Play'i iş boyunca, satan hesabınki yalnızca kendi ilanları taşınırken durur ve hemen geri gelir; Scout Avcısı ve Pazar bu hesaplara dokunmaz. Durum her oyuncu için canlı gösterilir; bitince Aktivite'ye bir özet yazılır. İki mod var: “Otomatik” her şeyi uygulama yapar. “Odaya ben gireceğim” seçilirse uygulama hedefe giriş yapmaz: satan hesap ilanları (5'erli) geri alır ve Trade Center'da hedefin adıyla şifresiz bir oda açar; sen oyunda hedef hesapla bu odaya katılırsın, katılan hedef hesapsa oyuncular verilir, takası onaylayıp pazara koymayı sen yaparsın. Başka biri katılırsa oda kapanıp yeniden açılır; oda 10 dakikada bir yenilenir, 30 dakikada kimse gelmezse oyuncular satan hesapta eski fiyatla yeniden listelenir. “Hedefte karta çevir” seçeneğinde oyuncu aynı yolla hedefe verilir ama listelenmez, hedef hesapta karta çevrilir (Make); takas olmazsa satan hesapta eski fiyatla yeniden listelenir, takastan sonra karta çevrilemezse hedefin kadrosunda kalır. Aynı satan hesabın farklı oyuncuları 5'erli tek takasta gider; aynı oyuncunun ikinci ilanı sonraki takasa kalır. Hedefin kadrosunda yer ya da TK yetmeyen ilanlar pazardan hiç alınmaz. Duraklat, yapılan takas bitince durur; Devam ettir oradan sürdürür. Bir taşıma bitmeyen oyuncularla (durdurulan ya da hata veren) biterse Kalanları devam ettir tam olarak aynı ilanları yeniden dener: aynı satan hesap, aynı oyuncu, aynı maaş; artık pazarda olmayan oyuncu atlanır. Oyun yanıt vermezse bağlantı yeniden açılır ve takas bir kez daha denenir; üst üste 3 takas böyle olursa taşıma kendiliğinden duraklar."], // @strip(match)
        //@only(match) ["Seçilenleri hesaba taşı","İşaretli ilanları seçtiğin hesaba taşır: satan hesap ilanı pazardan geri alır, oyuncuyu Trade Center'da takasla hedef hesaba verir, hedef aynı fiyat ve para birimiyle (APK/TIX) pazara koyar. Satan ya da hedef hesapta aynı oyuncu zaten varsa “kadroda var” çözümü uygulanır (kopya park edilir, iş bitince geri gelir; 5 kişilik kadroda geçici bir Scout oyuncusu alınıp sonra kovulur). Hedef, takas kuralı gereği oyuncunun fiyatı kadar TK öder; TK yetmezse ya da kadrosu doluysa (11) oyuncu satan hesapta aynı fiyattan yeniden listelenir. Hedef hesabın Auto Play'i iş boyunca, satan hesabınki yalnızca kendi ilanları taşınırken durur ve hemen geri gelir; Scout Avcısı ve Pazar bu hesaplara dokunmaz. Durum her oyuncu için canlı gösterilir; bitince Aktivite'ye bir özet yazılır. İki mod var: “Otomatik” her şeyi uygulama yapar. “Odaya ben gireceğim” seçilirse uygulama hedefe giriş yapmaz: satan hesap ilanları (5'erli) geri alır ve Trade Center'da hedefin adıyla şifresiz bir oda açar; sen oyunda hedef hesapla bu odaya katılırsın, katılan hedef hesapsa oyuncular verilir, takası onaylayıp pazara koymayı sen yaparsın. Başka biri katılırsa oda kapanıp yeniden açılır; oda 10 dakikada bir yenilenir, 30 dakikada kimse gelmezse oyuncular satan hesapta eski fiyatla yeniden listelenir. Aynı satan hesabın farklı oyuncuları 5'erli tek takasta gider; aynı oyuncunun ikinci ilanı sonraki takasa kalır. Hedefin kadrosunda yer ya da TK yetmeyen ilanlar pazardan hiç alınmaz. Duraklat, yapılan takas bitince durur; Devam ettir oradan sürdürür. Bir taşıma bitmeyen oyuncularla (durdurulan ya da hata veren) biterse Kalanları devam ettir tam olarak aynı ilanları yeniden dener: aynı satan hesap, aynı oyuncu, aynı maaş; artık pazarda olmayan oyuncu atlanır. Oyun yanıt vermezse bağlantı yeniden açılır ve takas bir kez daha denenir; üst üste 3 takas böyle olursa taşıma kendiliğinden duraklar."],
        ["Grup satırı", "Gruplanmış hesapların satırında grubun toplamları görünür: İlanda, Satıldı, Süresi doldu, en son tarama saati. Hatalı hesap varsa “1/10 Hata” yazar (10 hesaptan 1'inde hata; üzerine gelince nedeni görünür). Tara grubun bütün hesaplarını tarar, Topla satışı olanların satışlarını toplar."],
        ["Sayım sekmesi", "Son “Seçilileri Tara”daki ilanlardan her oyuncunun kaç tanesinin satışta, kaç tanesinin stokta (süresi dolmuş, satışta değil) olduğunu gösterir; APK ve TIX birlikte sayılır. Oyuncular listesindeki her oyuncu bir satırdır (ilanı yoksa 0), listede olmayıp ilanı bulunanlar en altta “Ekstra” olarak çıkar. Oyuncuya tıklayınca her maaştan kaçının satışta, kaçının stokta olduğu görünür. Filtreler: Grade, Hesap (yalnız seçilen hesapların ilanları sayılır), Pozisyon, Yalnız BASE (maaşı base ya da altında olan ilanlar; ilanı olmayan oyuncu gizlenir), Değer min–max, Fiyat min–max ile APK / TIX seçimi ve Maaş min–max; Sıfırla hepsini temizler."],
        ["Satıra tıklama (İlanlar)", "Satışta ve Stokta tablolarında satıra tıklamak o ilanı seçer, tekrar tıklamak seçimi kaldırır. Satışta (listede bekleyen) tablosu üstte, süresi dolanlar altta."],
      ],
      rules: [
        "Her satış, iptal ve toplamadan önce oyunun pazar bekleme süresi sorulur ve tam o kadar beklenir.",
        "“Kadroda var” ilanları da listelenebilir; uygulama Kadroda var çözümünü dener.",
        "Pazardan çıkıp tekrar listelenemeyen oyuncu işaretlenir ve kadroda kalır.",
        "İlanlar her gün 19:05'te (TR, Manila 00:05) düşer. “Satıştaydı” = son düşüşte düşen ilan; daha önce düşmüşler “Stok”. Gün dönümünden önce taranıp hâlâ listede görünen ilanlar da düşmüş sayılır.",
        "Yeniden listelemede oyun “başka bir işlem sürüyor” derse satış birkaç kez beklenip tekrar denenir; oyuncu kadroda kalmaz."
      ],
      tips: ["Tablolarda Değer, Maaş ve Base birlikte; maaş Base'in altındaysa BASE rozeti çıkar."],
      problems: []
    },
    {
      id: "trade", icon: "🏛️", name: "Trading Hall",
      what: "Oyunun Trading Hall ilanlarını tarar ve fiyat, maaş, Base, değer ve değer değişimine göre süzmeni sağlar. Buradan oyuncu alabilir ve karta çevirebilirsin.",
      steps: ["“Refresh Trading Hall” ile tara.", "Filtrelerle ya da hazır filtrelerle süz.", "İstediğin ilanda “Satın Al ▾”dan hesabı seç ya da soldaki kutularla birden çok ilan seçip “Hepsini al” / “Hepsini al ve karta çevir” de.", "Alınanları “Satın alınanlar”dan fiyat verip pazara koy ya da (Main ile alındıysa) karta çevir."],
      buttons: [
        ["Satıra tıklama","Bir oyuncunun satırına tıklamak onu seçer (toplu alım için), seçiliyse seçimi kaldırır."],
        ["Refresh Trading Hall / Stop at price", "Baştan tarar; belirtilen fiyata gelince durur. Tarama sürerken eski ilanlar ekranda kalır; bitince liste tamamen yenilenir, pazardan giden ilanlar çıkar."],
        ["Oto tarama / süre / Saniye-Dakika-Saat", "Açıkken (varsayılan, 1 dakika) Trading Hall, bir önceki tarama bittikten seçilen süre sonra kendiliğinden yeniden taranır (son elle taramadaki fiyat ve para birimiyle). Saniye ve dakika 1–60, saat 1–24 arası girilir. Ayar hatırlanır; uygulama hangi sayfadaysa çalışır."],
        ["Hazır filtreler ve filtre grupları", "Oyuncu, Maaş, Fiyat, Base ve Auto Buy başlıkları; Sıfırla hepsini temizler."], // @strip(basic,match)
        //@only(basic) ["Hazır filtreler ve filtre grupları", "Oyuncu, Maaş, Fiyat ve Base başlıkları; Sıfırla hepsini temizler."],
        ["Sadece benim hesaplarım ▾", "Base grubundaki düğme yalnız satıcısı kendi hesaplarımızdan biri olan ilanları gösterir (Benimkileri gizle ile birlikte açılmaz). Yanındaki ok hesap menüsünü açar: hesaplar gruplu, grubun tamamı ya da içinden bazı hesaplar seçilebilir; seçim yoksa bütün hesaplar. Seçim hatırlanır."], // @strip(match)
        ["Satın Al ▾", "Hesaplar ilanın para birimine göre çoktan aza sıralanır; parası yetmeyen soluk görünür."],
        ["Satın alınanlar", "Fiyat ve para birimi verip listele; pazardaysa fiyatı güncellenir. Hepsini temizle, listedeki kayıtları siler (oyunculara dokunmaz)."],
        ["Hepsini al / Hepsini al ve karta çevir", "Yalnızca seçili ilanlar için çalışır (seçim yokken görünmez). Basınca alacak hesabı seçersin; her hesabın kaç ilana yettiği yazar. İlanlar sırayla tek tek alınır; hesabın APK / TIX'i bir ilana yetmeyince orada durur. Karta çevir seçeneğinde oyunun \"Satın al ve Make\" yolu kullanılır: ilan fiyatı ödenir, oyuncu yerine Lv1 yıldız kartı gelir; kadro değişmez, kadroda zaten olan oyuncu da alınabilir (eski \"al, sonra karta çevir\" yolu yalnızca oyun yanıtında kartı bildirmezse yedek olarak kalır). Oyun \"bekle\" derse söylediği süre kadar bekleyip yeniden dener. Durdur ile yarıda kesebilirsin."],
        ["Karta çevir", "Yalnızca Main ile alınanlarda; maaşı değerinin çok altındaysa ya da Base oyuncuysa önce uyarır."],
        ["Auto Buy etiketleri", "Şartı karşılayanlar, İzleniyor · maaş eşleşti, İzleniyor, İzlenmeyenler."] // @strip(basic,match)
      ],
      rules: ["Sayfada işlem yaparken (ilan seçili ya da işaretli, bir alana yazıyorsun, pencere/menü açık ya da son 2 dakikada listeye tıkladın/kaydırdın) oto tarama bekletilir ve “Otomatik tarama bekletiliyor” yazar; işin bitince hemen çalışır. Seçimin, filtrelerin ve sayfan yenilemede korunur; pazardan giden seçili ilan seçimden düşer.", "Oto tarama Aktivite'ye satır yazmaz; yalnızca hatalar yazılır.", "İki alım arasında birkaç saniye beklenir; oyun çok hızlı alımı yasak sayar.", "Base only, oyundaki “Base only” ile aynı ilanları gösterir.", "“Benimkileri gizle” açıkken satıcısı kendi hesaplarımızdan biri olan ilanlar listeden çıkar; diğer filtrelerle birlikte çalışır."],
      tips: [], problems: []
    },
    // @strip-begin(match)
    {
      id: "owned", icon: "♻️", name: "Kadroda var çözümü",
      what: "Oyun, kadroda zaten olan bir oyuncuyu satın aldırmaz, Scout'tan aldırmaz ve pazardan geri çektirmez. Uygulama bu durumda kadrodaki kopyayı geçici olarak pazara park eder, işi yapar, sonra asıl oyuncuyu her şeyiyle geri getirir. Auto Buy, tekrar listeleme, Auto Trade ve Scout Avcısı bunu kendiliğinden kullanır; Draft hiç kullanmaz.", // @strip(basic)
      //@only(basic) what: "Oyun, kadroda zaten olan bir oyuncuyu satın aldırmaz, Scout'tan aldırmaz ve pazardan geri çektirmez. Uygulama bu durumda kadrodaki kopyayı geçici olarak pazara park eder, işi yapar, sonra asıl oyuncuyu her şeyiyle geri getirir. Tekrar listeleme ve Auto Trade bunu kendiliğinden kullanır.",
      steps: [],
      buttons: [
        ["1 · Hazırlık", "Kopyanın ekipmanı, skill'i ve ilk 5 dizilişi not edilir; ekipman ve skill çıkarılır, oyuncu 9.999.999 TIX ile pazara park edilir."],
        ["5 kişilik kadro", "Kadro 4'e düşemediği için önce Scout'tan, hesabın TK'sının yettiği en ucuz oyuncu alınır; iş bitince bu oyuncu kovulur. Maaş sınırı dolu olsa da alınır (oyun sınırı aşmaya izin verir, yalnızca maça girilemez; oyuncu birkaç saniye sonra kovulur). Pazar bir hesapta yeniden listeleme / kaldırma yaparken Scout Avcısı o hesapta imza atmaz; Scout Avcısı bir hesapta imza atarken de Pazar o hesabı bekler (en çok 3 dakika)."],
        ["2 · Asıl iş", "Oyuncu alınır, Scout'tan imzalanır ya da yeni fiyatla listelenir."],
        ["3 · Geri yükleme", "Asıl oyuncu pazardan geri alınır, aynı ekipman ve skill takılır, ilk 5 eski yerine dizilir; yer açmak için alınan Scout oyuncusu kovulur. Kadro okuması cevapsız kalırsa birkaç kez tekrar denenir."]
      ],
      rules: ["Kadro 5 kişiyse ve Scout'ta hesabın alabileceği oyuncu yoksa: Scout oyuncuyu atlar, Auto Buy diğer hesapları dener.", "Her adım Aktivite'ye yazılır; bir parça takılamazsa hangisi olduğu belirtilir."], // @strip(basic)
      //@only(basic) rules: ["Kadro 5 kişiyse ve Scout'ta hesabın alabileceği oyuncu yoksa: Scout oyuncuyu atlar.", "Her adım Aktivite'ye yazılır; bir parça takılamazsa hangisi olduğu belirtilir."],
      tips: [], problems: []
    },
    // @strip-end
    {
      id: "activity", icon: "📜", name: "Aktivite (Loglar)",
      what: "Uygulamanın yaptığı her şeyin kaydı: başarılı işler, uyarılar ve hatalar. Bir şey ters gittiğinde ilk bakılacak yer.",
      steps: ["Hesap, Servis ve Tür filtreleriyle istediğin kayıtları süz.", "Eski günler için gün seçimini ya da bütün günlerde aramayı kullan."],
      buttons: [
        ["Hesap / Servis / Tür filtreleri", "Yalnızca istediğin kayıtları gösterir."],
        ["Gün seçimi ve arama", "Eski günleri açar ve bütün günlerde arar."],
        ["Hata raporu kaydet", "Son günlerin uyarı ve hatalarını bir dosyaya kaydeder (şifre içermez)."],
        ["Kayıt klasörü", "Günlük kayıt dosyalarının klasörünü açar."]
      ],
      rules: [
        "Her gün ayrı bir dosyada 30 gün saklanır.",
        "Bir servisin bağlantısı, hesap başka yerde açıldığı için düşerse hangi servisin düştüğü ve hesabı kimin aldığı yazar.",
        "İki servis aynı hesabı birbirinden alıp durursa bekleme giderek uzar; 10 dakikada 5 kezden sonra servis yeniden bağlanmayı bırakır."
      ],
      tips: ["PVP çalıştıysa en üstte hesap hesap sonuç tablosu görünür."],
      problems: []
    },
    {
      id: "settings", icon: "⚙️", name: "Ayarlar",
      what: "Dil, görünüm, menü düzeni, uygulama davranışı ve fabrika ayarları.",
      steps: [],
      buttons: [
        ["Dil", "Türkçe, İngilizce, Filipince ya da sistem diline göre otomatik."],
        ["Görünüm", "Koyu ya da Açık mod; hemen uygulanır ve hatırlanır."],
        ["Menü düzeni", "Sol menüdeki listelerin adını, sırasını ve sayfaların yerini değiştirir; “Varsayılana dön” eski haline getirir."],
        ["Uygulama davranışı", "Pencere kapatılınca tepside çalışmaya devam etme ve Windows açılınca başlama."],
        ["Oyun bakıma girerse", "Kapalı (varsayılan): sistemler bekler, oyun dönünce devam eder. Hepsini durdur · kendiliğinden devam: oyuna ulaşılamayınca bütün otomasyonlar \"Tüm otomasyonları durdur\" gibi durur, oyun dönünce yeniden başlar. Hepsini durdur · ben başlatırım: durur, oyun dönünce bildirim ve ses gelir; Devam ettir ile sen başlatırsın."],
        ["IP yönlendirme (proxy)","Oyun bir IP'den en çok 20 takımın aynı anda PK oynamasına izin verir. Seçtiğin hesaplar ev IP'n yerine bir sunucunun IP'sinden bağlanır ve her IP kendi 20 PK yerini alır (Auto Play'in PK yerleri de IP başına ayrı sayılır). Sunucu ekle: ad, sunucu IP'si, kullanıcı (Oracle Linux: opc, Ubuntu: ubuntu) ve SSH anahtar dosyası; Kaydet. “Sunucuyu hazırla” sunucuya yalnızca içeriden dinleyen küçük bir proxy kurar (bir kez yeter); uygulama sunucuya şifreli SSH tüneli açar ve kapanırsa yeniden açar. “IP'yi kontrol et” oyunun göreceği IP'yi gösterir. “Bu sunucudan çıkan hesaplar” listesinden hesapları seç; bir hesap tek sunucudan çıkar. Tünel kapalıyken o hesaplar ev IP'sine dönmez, tünel açılana kadar bekler. Ücretsiz sunucu: Oracle Cloud Always Free (2 AMD + 4'e kadar ARM sunucu, her birinin kendi IP'si). Ayarlar'daki kartta her IP'nin (en üstte bu bilgisayarın ana IP'si) yanında oyuna bağlı hesap sayısı (Online) ve bugün şifreyle yapılan yeni giriş sayısı görünür; Online'a tıklayınca o IP'den bağlı hesaplar listelenir. Yeni girişler saatte bir Aktivite'ye IP'lere bölünmüş tek satır olarak yazılır. Her sunucuya 8 paralel tünel açılır (hesaplar bunlara dağılır, IP aynı kalır)."],
        ["Fabrika ayarları", "Uygulamayı ilk haline döndürür; “Kayıtlı şifreleri koru” işaretliyse hesaplar silinmez. Quiz'in öğrendiği cevaplar her zaman korunur."]
      ],
      rules: ["Menü düzeni: sayfayı basılı tutup sürükleyerek sırala ya da başka listeye taşı; listeyi ⋮⋮ tutamacından sürükle."], tips: [], problems: []
    },
    // @strip-begin(pro,basic,match)
    {
      id: "licenses", icon: "🔑", name: "Lisanslar",
      what: "Yalnızca senin sürümünde: paylaştığın sürümlerin lisans anahtarlarını üretir, kimin hangi bilgisayarda kullandığını gösterir; cihazı onaylar, engeller ya da siler.",
      steps: [
        "“Yeni lisans”ta etiketi (kişinin adı) yaz, türü seç: Düz (Basic), Pro ya da Kartlar.",
        "“Anahtar oluştur”a bas, çıkan anahtarı kopyalayıp kişiye ver."
      ],
      buttons: [
        ["Kartlar", "Yalnızca Kartlar sayfasını içeren ayrı sürümün anahtarı. O sürümde sadece Kartlar sayfası (Takımlar, Oyuncu Listesi, Sentez, Aktive Et) ve kişinin kendi hesaplarını eklediği “Hesap ekle” vardır; menü, Ayarlar, Rehber ve Aktivite yoktur. Görünüm hep açık, dil bilgisayarın diline göre."],
        ["Cihaz sınırı / Bitiş / Onay", "Anahtarın kaç bilgisayarda çalışacağı, ne zaman biteceği ve yeni bir bilgisayarın senin onayını bekleyip beklemeyeceği."]
      ],
      rules: [
        "Her anahtar tek bir sürüm içindir: Kartlar anahtarı Pro ya da Basic'i açmaz, onların anahtarları da Kartlar'ı açmaz.",
        "Kartlar sürümünde diğer özelliklerin kodu hiç yoktur; arayüz gizlenmiş değil, dosyalar kurulumda bulunmaz."
      ],
      tips: [], problems: ["“Kartlar” türüyle anahtar oluşmuyorsa lisans sunucusunun güncellenmesi gerekir (veritabanı kuralı ve license-admin fonksiyonu)."]
    },
    // @strip-end
    {
      id: "troubleshoot", icon: "🛟", name: "Sorun giderme",
      what: "Sık karşılaşılan durumlar ve ne yapman gerektiği.",
      steps: [],
      buttons: [],
      rules: [],
      tips: ["Çözemediğin bir sorunda Aktivite → “Hata raporu kaydet” ile dosya oluştur; sorunun ne zaman olduğunu da not et."],
      problems: [
        ["Ekran beyaza döndü ama işler sürüyor", "Pencere (arayüz) çökmüştür, otomasyonlar arka planda çalışmaya devam eder. Uygulama artık pencereyi kendiliğinden yeniden yükler. Yüklemezse uygulamayı kapatıp aç."],
        ["Üstte sarı şerit var", "Oyuna bağlanılamıyor. Hiçbir şey yapma; oyun gelince her şey kendiliğinden devam eder."],
        ["Hesap oyundan atılıyor", "Aynı hesapta giriş isteyen bir iş çalışıyordur (Scout'tan alım, Ekipman, Elite Ascent…). Okuma işleri hesabı atmaz; giriş isteyen işler biter bitmez hesabı kullanabilirsin."], // @strip(match)
        //@only(match) ["Hesap oyundan atılıyor", "Aynı hesapta giriş isteyen bir iş çalışıyordur (Elite Ascent, Prop, Anestezi…). Okuma işleri hesabı atmaz; giriş isteyen işler biter bitmez hesabı kullanabilirsin."],
        ["Bir otomasyon “başka bir sistem bu hesabı kullanıyor” diyor", "Önce o hesapta çalışan işi durdur ya da “Durdur ve başlat”ı seç; işi bitince durdurulan sistem kendiliğinden yeniden başlar."],
        ["Bir şey yanlış rolle alınıyor", "Kartlar → Oyuncu Listesi'nden oyuncunun rolünü kontrol et; listede yoksa altındaki “Listede olmayan ama rolü olan oyuncular” tablosuna bak."], // @strip(match)
        ["Bir değişiklik görünmüyor", "Uygulamayı tamamen kapatıp yeniden aç."]
      ]
    }
  ]
};
