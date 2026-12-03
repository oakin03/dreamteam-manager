# Sistemler nasıl çalışır (geliştirici haritası)

Kullanıcıya görünen kurallar Rehber'de (`src/renderer/components/guide-tr.js`, bölüm `id`'leriyle). Bu dosya içeriyi anlatır: hangi dosya, hangi oyun olayı, akış ve sınırlar. Bir sistemi değiştirince burayı da güncelle.

## Ortak altyapı
- **Oyun bağlantısı** (`game-socket.cjs`): socket.io, `https://dreamteamph.com`, yol `/socket/` (turnuva `/event-socket/`).
  - `call(event, payload, replyEvent)`: oyun çoğu isteğe ayrı bir olayla cevap verir. Bu yüzden her sokette aynı anda tek istek olur; istekler kuyruğa girer.
  - `ack`: ack ile cevap veren olaylar için.
  - `register`: hesabı sokete bağlar. Bazı yazma işleri ve push olayları bunu ister.
  - Bağlantı reddedilirse artan beklemeyle tekrar dener.
- **Oturum** (`game-sessions.cjs`): hesap başına çerez + userId, uygulama çalıştıkça önbellekte kalır.
  - HTTP girişi (`http-login.cjs`) aynı anda 20; kullanıcının başlattığı işler `high` kuyrukta, arka plan servisleri (`BACKGROUND` kümesi) `low` kuyrukta.
  - Chromium girişi (aynı anda 2) yalnızca oyun girişi açıkça reddederse.
  - Okuma olayları (Scout, kadro `getTeamOptimized`, posta, arkadaş listesi) çoğunlukla girişsiz, userId ile çalışır. Yazma işleri çerezle çalışır.
  - Girişli bir iş, oyundaki açık sekmeyi düşürebilir (`duplicateLogin`).
- **Toplu çalışma** (`wide.cjs`):
  - `eachAtOnce` / `eachWithSocket`: aynı anda en fazla 200; her şeridin kendi soketi var.
  - `eachStaggered`: yalnızca başlatmayı sınırlar; `started()` çağrılınca yer boşalır.
  - `Feed`: çalışırken büyüyen liste (Toplu Başlat).
- **Sağlık** (`game-health.cjs`): `getServerTime` ile oyunun ayakta olup olmadığını izler. Oyun düşünce sarı şerit görünür ve servisler bekler.
- **Ana süreç** (`main.cjs`):
  - Servisleri kurar.
  - IPC: `ipcMain.handle('alan:iş')` → `preload.cjs` → `window.dreamteam`.
  - Durumu `emitState` ile yayar.
  - Çakışmalar:
    - `pauseTasksFor`: Auto Play'i durdurur ve geri açar.
    - `pauseServicesFor`: diğer servisleri durdurur.
    - `startInGroups`: Dummy rolü 25'er, diğerleri teker teker başlar.
- **Kayıt** (`activity.cjs`):
  - Her gün `logs/YYYY-MM-DD.jsonl`.
  - `TALLY_ONLY` / `TALLY_SUFFIX` kodları satıra yazılmaz, `.tally.json` içinde sayılır (n, para toplamları, hesap başına).
  - Hata hiçbir zaman sayaca gitmez.
  - Çeviriler `App.jsx` içindeki kod sözlüğünde.
- **Günlük Özet** (`daily-summary.cjs`): `STATS` tablosu kayıt kodlarını kutulara bağlar. Yeni bir kayıt kodu sayılacaksa buraya eklenir.
- **Veri** (`store.cjs`): `%APPDATA%/dreamteam-manager/DreamTeamAutomator/*.json`; şifreler şifreli tutulur.
- **Takvim:**
  - Oyun günü 19:00'da döner (TR); günlük haklar 19:10'da yenilenir.
  - Değerler 11:00'de değişir.
  - Turnuva 15:00'te başlar.
  - İlanlar 19:05'te düşer.

## Maçlar
- **Auto Play** (`task-engine.cjs`, `default-tasks/task1-quick-play/index.cjs`):
  - Her hesap için bir worker çalışır. Maç `quickPlay` ack olayıyla başlar, sonra rakip oluşması beklenir.
  - "not logged in" gelince yalnızca HTTP üzerinden, artan beklemeyle yeniden girilir.
  - Hızlı Oyun araması sırayla yapılır (kendi hesaplarımız eşleşmesin diye).
  - PK sınırı dolunca 19:00 beklenir. Maaş sınırı aşılırsa hesap durur.
  - İlk beşte boş yer varsa Auto Lineup çağrılır.
  - Ayrıca günlük rutini tetikler (`daily-routine-service.cjs`).
- **Maç başlatma kapısı** (`match-start-gate.cjs`): maçların aynı anda topluca başlamasını önler.
- **PVP** (`pvp-service.cjs`):
  - Olaylar: `getPvpArenaStatus`, `findPvpMatch`, `getUserPVPMatch`.
  - Hesap başına bul → bitsin → tekrar bul döngüsü.
  - Arena 05:00 ve 17:00'de açılır.
- **Kule** (`tower-service.cjs`): `towerChallenge:getTowerData`, `playTowerChallengeMatch`. Üç kule; üst üste kayıp sınırına ulaşan kule bırakılır.
- **Go-up** (`goup-service.cjs`): `getGoUpData`, `findGoUpMatch`, `cancelGoUpSearch`; günde 2 hak.
- **Proving Grounds** (`proving-service.cjs`):
  - Daily Boss: `dailyBoss:*`, `playDailyBossMatch`.
  - Elite Ascent: `backToPeak:*`, `playBackToPeakMatch`; register ister. 300. kattan sonra 1. kata döner.
    - Son 3 oyun gününün G/M sayısı (gün 19:00 TR = Manila 00:00): `ascent-days.cjs`, ayar anahtarı `eliteAscentDays`; her maç sonucu `EliteAscentService._recordDay` ile yazılır, snapshot'ta `days`. Sekmede "Son 3 gün G / M" sütunu ve "N ve üzeri mağlubiyet" seç düğmesi.
  - Professional: `prof:load`, `prof:refillProps`, `createHOFSeason`.
  - Secret Arena (`secret-arena-service.cjs`, 2026-12-03'te canlı denendi): haftada bir tur, Lv 30+, 2 saat, 10 aşama; her aşamada NORMAL / STRONG / X rakip.
    - `/socket/` (register ister): `secretArena:getData` → `secretArena:data` {rules, opponents, run{status IN_PROGRESS|CLEARED|FAILED, currentStage, wins, matchesPlayed, expiresAt, milestonesGranted}, weeklyFree{used,max}, userLevel}; `secretArena:start` → `secretArena:startResult` (2 saatlik süre burada başlar).
    - `/simulation-socket/`: `playSecretArenaMatch {userId, difficulty}` → `{success, matchId, stage}`; "You are already in a match" başka maç varken gelir. Maç ~5 dk sürer; oyun `matchEnd`, `secretArenaComplete`, `matchRewards` yollar.
    - Aşama her maçtan sonra `getData`'dan okunur (galibiyet bazen 2 aşama atlatır, +1 varsayılmaz). Ödüller (4/7/10) oyun tarafından otomatik verilir. Sayfadaki "Continue" yalnızca `leaveMatchRoom` yollar; sonraki maç için gerekmez.
    - Kurallar: hesap başına başlangıç zorluğu (yoksa NORMAL); `dropAfter` (2) üst üste kayıpta bir kademe düşer ve sayaç sıfırlanır, en düşük zorlukta `stopAfter` (3) kayıpta hesap durur; galibiyet sayacı sıfırlar. 10. aşama bitince ya da sınırda durur, 2 saati beklemez. Lv 30 altı ve haftalık turu bitmiş hesaplar atlanır (`skipReason`).
    - Ayarlar `settings.secretArena` {difficulty{hesap:zorluk}, dropAfter, stopAfter}; IPC `secret:start|stop|status|config`; Günlük İşler → Secret Arena sekmesi ve Toplu Başlat adımı `secret` (varsayılan kapalı). Kayıt kodları `sa.*` (maç satırları TALLY_ONLY, Günlük Özet `secretPlayed/secretWon`). Test: `tests/secret-arena.test.cjs`.
- **Big 3 / Magic Team** (`office-service.cjs`, `big3-auto.cjs`): `playMagicTeamMatch`, koç `getCoachState`.
- **Turnuva:**
  - Kayıt: `tournament-service.cjs` (`/event-socket/`).
  - Seviye kontrolü: `tournament-level-service.cjs`.
  - Canlı mod: `tournament-live.cjs` (`getActiveMultiplayerEvents`, `getMPEventMatches`, `getUserEventMatchHistory`). Bütün hesaplarımız elenince biter.
- **Maç içi müdahale:**
  - Rotasyon (`match-control.cjs`): `joinMatchRoom`, `updatePlayers`, `useTimeout`, `setActiveStrategyLiveStat`.
  - Prop (`prop-service.cjs`): `updatePlayerStamina`.
  - Cheer (`cheer-service.cjs`): `useCheer`.
- **register kuralı (2026-12-01 güncellemesi):**
  - Simülasyon ve etkinlik soketleri (`/simulation-socket/`, `/event-socket/`), `register {userId}` göndermemiş bir soketten gelen her yazma işini "You are not logged in" diye reddeder: maç başlatma ve turnuva kaydı.
  - `game-socket.cjs` bunu çerezli soketlerde bağlanınca ve her yeniden bağlanmada kendisi gönderir (`autoRegister`; userId `noteSession` ile oturumdan gelir).
  - Kendi soketini açan yerler `autoRegister`'ı elle çağırır: Quick Play görevi, `tournament-service`, `tournament-level-service`.
  - Yeni bir maç modu da aynı yolu kullanmalı.

## Günlük işler
- **Günlük rutin** (`daily-routine-service.cjs`):
  - Signin / 600 gün.
  - `getDailyTasks` / `startDailyTasks`.
  - İttifak bağışı (`alliance:getInfo`).
  - Friendly Match: `createFM` / `joinFM`.
  - Group Match: `createParty`, `findPartyMatch`, `setPartyReady`, `leaveParty`. Yalnızca lideri bizim hesap olan partiye girilir. Hesap bir maçtaysa bitmesi beklenir.
  - Ödüller `getUserMails` ile toplanır.
- **Daily Reward** (`daily-reward-service.cjs`): `dailyRewards:getProgress` / `claim`; günde 6 kademe.
  - Tek bekleyici: lider hesap (Main / 2. Main değil, hesap sırasında ilk uygun, hold'suz) sıradaki kademenin süresini bekler; süre bitince `eachAtOnce` ile (en fazla 200) bütün hesaplar toplar (`runGroup`), sonra liderin yeni süresi beklenir. Zamanlayıcısı liderden 2 dakikadan fazla farklı olan, reddedilen, maçta olan ya da hata veren hesap kendi bekleyicisini (`workers`) alır; liderle uyuşunca bekleyicisi biter (`inStep`).
  - Kayıt: hesap başı toplama sayaca (`dw.claimed`), dalga başına tek özet satırı (`dw.wave`), hatalar satır olarak. 19:00 sıfırlaması aynı (hold).
  - Posta ödülleri artık Daily Routine tarafından otomatik toplanmaz (kullanıcı elle toplar).
- **Daily Slot** (`daily-slot-service.cjs`): `dailySlot:getStatus` / `spin`.
- **Quiz** (`quiz-service.cjs`): soru bankası `src/main/assets/quiz-bank.json`. Uygulama yeni cevapları öğrenir; bu dosya ayrıca commit edilir.
- **Toplu Başlat** (`daily-batch.cjs` `runBatch` + `main.cjs` içinde `dailyStepRunner`):
  - Her hesap tikli sistemleri sırayla yapar. Bir sistemi biten hesap, diğerlerini beklemeden kendi sıradaki sistemine geçer (`Feed`).
  - Her satırın kendi hesap listesi olabilir.
  - Hesabın son sistemi bitince Auto Play'i geri açılır.
- **Chat** (`chat-service.cjs`): mesajlar arasında en az 11 sn.

## Pazar ve ticaret
- **Pazar** (`market-service.cjs`, `market-pages.cjs`):
  - Olaylar: `market:getMyPlayerListings`, `market:sellPlayer`, `market:cancelPlayerListing`, `firePlayer`.
  - Her işlemden önce `market:checkCooldown` ile istenen süre kadar beklenir.
  - İlan tabloları gruplanmaz.
- **Trading Hall** (`trading-hall-service.cjs`):
  - `market:getMarketPlayers`: girişsiz okunur, sayfa başı 8 ilan.
  - Satın alma `buy-service.cjs` ile yapılır.
  - "Hepsini al ve karta çevir": oyunun Buy & Make yolu, `market:buyPlayer {userId, ticketId, makeStarCard: true}`. Yanıtta `madeStarCard` gelir; ilan fiyatı ödenir, oyuncu yerine Lv1 yıldız kartı alınır, kadro değişmez (kadroda zaten olan oyuncu için "already own" takası gerekmez). Yanıt `madeStarCard` bildirmezse eski yol (al, sonra `starcard:makeStarCards`) yedek kalır. Düz Buy aynı kaldı.
- **Auto Buy** (`buy-service.cjs`): izleme listesi + maaş aralıkları, hesap önceliği. Alınan oyuncu 9.999.999 TIX'e park edilir.
- **Kadroda var çözümü** (`owned-swap.cjs`): kadrodaki kopyayı 9.999.999 TIX'e park eder, işi yapar, kopyayı geri alır. Ekipman, skill ve diziliş geri yüklenir.
- **Auto Trade** (`auto-trade-engine.cjs`, yardımcılar `trade-game-client.cjs`, `trade-rules.cjs`, `friend-network.cjs`):
  - Oyuncu alımı: `getFreeAgent` / `signFreeAgent`, arkadaş Scout'u için `getFriendFreeAgents` / `signFriendFreeAgent`.
  - Takas odaları: `createTradeRoom` / `joinTradeRoom` / `selectTradePlayers` / `confirmTrade`.
  - Karta çevirme: `starcard:makeStarCards`.
  - Roller Kartlar'dan okunur. Harcayıcılar Satılabilir / Stok oyuncuları alıp pazara koyar. Stok için Lv30+ gerekir.
  - Birden fazla hedef: `split-roles.cjs` hesapları rollere göre eşit böler; her hedef ayrı bir çalıştırmadır (`autoTradeExtra`), `config.spenderIds` ile.
  - Dummy rolü Harcayıcı'ya vermez, aldığını hemen listeler.
- **Kart Fabrikası** (`card-factory-service.cjs`, `CardFactoryMulti`):
  - Ucuz oyuncular (≤ maksimum fiyat) hedefe takasla verilir ve toplu karta çevrilir.
  - Yalnızca ücretsiz callback kullanılır. TK yetmezse iş başlamaz.
- **TK Aktarımı** (`tk-transfer-service.cjs`): Main yan hesabın APK ilanlarını alır ve oyuncuyu takasla geri verir. Birden fazla hedef `_runMany` ile çalışır.
- **APK / TIX Aktarımı** (`apk-transfer-service.cjs`): Main ucuz bir oyuncuyu hesabın bakiyesi kadar fiyata listeler, hesap o ilanı alır.
  - Ucuz oyuncu kaynağı: main Scout, main'in arkadaşları, sonra diğer BÜTÜN hesaplar (Harcayıcılar önce, sonra yan olmayanlar, sonra yan hesaplar). Eskiden yalnız seçili olmayan Harcayıcılar kullanılıyordu; 130 Harcayıcının hepsi yan hesap seçildiği için (2026-12-01 koşularında 103 aktarımdan 14'ü) kimse yardım etmiyordu. Yardımcılar 200'lük dalgalarla (`eachAtOnce`) açılır, Auto Trade'in kullandığı hesaplar atlanır (`isBusy`), Auto Play'leri yalnızca yardım ederken durdurulur (`pauseHelpers`).
  - `cardMoved` seçeneği (varsayılan kapalı): satışlar toplanmadan hemen önce yan hesaplara geçen oyuncular takasla main'e geri verilir, main `starcard:makeStarCards` ile karta çevirir. Main TK'si yetmezse ya da yeri yoksa oyuncu yan hesapta kalır.
- **Scout** (`scout-service.cjs`) ve **Scout Avcısı** (`scout-hunter.cjs`):
  - Scout'lar girişsiz okunur.
  - Bulunan oyuncu imzalanır ve Auto Trade fiyatıyla listelenir.
  - Arkadaş Scout'undan imzalama yalnızca Scout yenilenmeden önceki son 10 dakikada mümkün (Aralık güncellemesi; Scout 30 dakikada bir yenilenir). Oyun dışında şöyle reddeder: "You can sign from a friend's board only in the last 10 minutes before it resets. Opens in N min." Yenilenme zamanı: `getFriendFreeAgents` cevabında `refreshesIn` (saniye), anonim `getFreeAgent` cevabında `cooldownEnds` (ms). Ortak yardımcılar `friend-network.cjs` içinde: `windowOpensIn`, `windowRefusal`, `board()` artık `opensIn` / `signable` döner.
  - Scout Avcısı "Bekleyenler": pencere dışında görülen aranan oyuncu `waiting` listesine girer (oyuncu, Scout sahibi, alacak hesap, `opensAt`). Tek zamanlayıcı (`_armWait`) en erken pencerede `_runWaiting` çalıştırır: sahibin Scout'u bir kez okunur (`getFreeAgent`), oyuncu hâlâ orada ve Scout aynıysa `_handle` ile alınır, yoksa listeden çıkar. Hesap başına sorgu yok.
  - Scout Avcısı Start'ta iki hesap seçimi hatırlar: `work` (Scout'ları izlenen / alacak hesaplar) ve `listers` (pazara listeleyebilenler; `null` = hepsi). Listeleyemeyen alıcı oyuncuyu `_toSide` (Trade Center takası) ile listeleyebilen hesaba verir.
  - Aynı pencere kuralı Auto Trade (`_friendBoards` / `_friendSign`), Kart Fabrikası (`_friendBoards`) ve Sakatlık (`_findReplacement`) için de uygulanır: pencere dışındaki arkadaş panosu atlanır ve pencerenin açılacağı ana kadar tekrar okunmaz. TK/APK aktarımı (`apk-transfer-service.cjs`) henüz bu kuralı uygulamaz.
- **Draft** (`draft-service.cjs` elle, `auto-draft.cjs` otomatik):
  - Olaylar: `getLiveDraftStatus`, `joinDraftSlot`, `signDraftPlayer`.
  - Oto Draft: bir Scout odası + N−1 ek oda. Öncelik sırası Stok → Satılabilir → Kart → ucuz; seçimler 2–4 sn içinde yapılır. Dummy'nin kendi yolu var.
  - Rookie odaları (Lv20+) şimdilik atlanır.

## Kartlar ve ekipman
- **Kartlar** (`cards-service.cjs`): `starcard:getTeams`, `getTeamRoster`, `getUserStarCards`. Roller burada tutulur.
- **Sentez** (`synthesis-service.cjs`, `synthesis-rules.cjs`): `starcard:synthesize`. X oyunculara dokunulmaz.
  - Geçici hatalar çalışmayı durdurmaz (2026-12-03): sunucunun "Transaction already closed" (prisma) cevabı, bekleme / "Please wait" cevapları, soket kopması, `getUserStarCards` ya da sentez cevabının gelmemesi. Bekler (en çok 60 bekleme), gerekirse soketleri yeniden açar ve aynı kartlarla devam eder; üst üste 30 kopmadan sonra ya da kalıcı bir hatada (ör. başka yerde oturum açıldı) durur.
- **Aktive et** (`activate-service.cjs`): `starcard:activateCard`.
- **Ekipman** (`equipment-service.cjs`):
  - Olaylar: `equipment:getUserPlayerAndInventory`, `craft:*`, `refine:*`, `collection:getData`, `dismantle:dismantleMultiple`.
  - Enhance sınırı +20 (`MAX_ENHANCE_LEVEL`). Taş maliyeti ulaşılan seviyeye göre: +1–+12 için 1, +13–+15 için 10, +16–+20 için 15 (`enhanceStoneCost` / `stonesToClimb`; başarısız deneme de harcar). Koleksiyon Hazırla planı ve toplu basma bu tarifeyi kullanır.
- **Yetenekler** (`skills-service.cjs`): `skills:*`; günde 2 ücretsiz shuffle; Lv30+.
- **Çanta** (`bag-service.cjs`, `labor-service.cjs`, `injury-guard.cjs`): `getUserInventory` / `useInventoryItem`.
  - Anestezi.
  - İlk beşte sakat oyuncu varsa hiçbir maç başlamaz. Uygulama önce sakatı yedekle değiştirmeyi dener.
  - Yeni oyuncuyla değiştirme (`replace`): önce kendi Scout'u; arkadaş Scout'ları yalnızca penceredeyse (`opensAt`) aday olur, aksi halde `inj.friendWindow` kaydı ve yedekle değiştirme.
  - Karar tablosu (Çanta → Anestezi): her sakat oyuncu için satırda pazara at / kov / hiçbir şey; değer, maaş, Base ve Auto Trade pazar fiyatı satırda. Toplu kural düğmeleri (not sınırı D- … S+). `injury:decide` → `replace(accountIds, 'fire', decisions)`; ilk beşteki sakat yenisiyle değişir, yedekteki `_leaveBench` ile doğrudan listelenir ya da kovulur.

## Hesaplar ve sosyal
- **Hesap oluşturma** (`signup-service.cjs`):
  - Geçici mail (rastgele alan adı), `/api/register`.
  - `createTeam` / `requestPlayers`: kadroda sakat ve yedek oyuncu olmamalı; en iyi deneme seçilir.
  - `updateAvatar` ile logo seçilir.
- **Sosyal** (`social-service.cjs`):
  - Posta: `getUserMails` / `claimMailItems`.
  - Arkadaşlar: `getFriendsList`.
  - İstekler: `getFriendRequests` / `searchUsers`.
  - Özel mesajlar: `getPrivateMessages` / `sendPrivateMessage`.
  - Okumalar girişsiz. Rozetler (istek, okunmamış mesaj, posta) hesabın ROLÜNÜN süresi dolunca okunur (Sosyal > Ayarlar, `settings.socialPoll`: dakika, 0 = kapalı; varsayılan Main / 2. Main 10, diğerleri 60). Zamanlayıcı dakikada bir bakar, yalnızca vadesi gelenleri okur. Saatlik sohbet arşivi taraması da kapalı olmayan roller için çalışır (push olayları register ister).
  - Battle Pass (aylık, Season + Forge, ortak XP; 30 seviye × 150 XP): `battlePass:get {userId}` girişsiz okunur; `battlePass:claim {userId, rewardIds}` hesabın çerezli soketiyle. Yalnızca ÜCRETSİZ ödüller (`isPremium` false, seviyesi gelmiş) id ile toplanır; ücretli pass / bilet asla. `passScan` / `claimPass`, en çok 200 hesap aynı anda (`eachWithSocket`). Sosyal > Battle Pass sekmesi (`BattlePassTab.jsx`); "Tüm gelen kutularını topla" posta sonrası pass ödüllerini de toplar. Kayıt: başlangıç + bitiş özeti, hesap başı `bp.claimed` yalnızca sayılır, hatalar `bp.failed`.
- **Hesap profili** (`account-profile-service.cjs`): seviye, TK, APK, TIX ve PK durumu 30 dakikada bir okunur (`PROFILE_REFRESH_MS`).
- **Veri temizliği** (`data-cleanup.cjs`): günlük, 15 / 30 gün. Şifreler, hesaplar ve lisans asla silinmez.
- **Lisans ve sürümler** (`license.cjs`, `supabase/`, `scripts/edition/`):
  - Full / Pro / Basic.
  - Basic'te olmayacak kod `@strip(basic)` ile işaretlenir.
  - Her commit öncesi `--check`.

## Yeni servis eklerken
1. Kaç hesapta çalışacak, düşün. 200 sınırını (`wide.cjs`) ve oturum kuyruğunu kullan.
2. Maç oynuyorsa `pauseTasksFor` ile Auto Play'i durdur, oyunun sağlığını bekle.
3. Kayıt: taskName ile başlangıç ve bitiş özeti yaz. Adım kayıtları `TALLY_ONLY` olsun; `daily-summary.cjs` STATS'a ekle.
4. Arayüz:
   - Metinler TR + EN + `fil.json`.
   - Tablolar `useGroupedRows` ile gruplanır, `byAccountOrder` ile sıralanır, sayfalanmaz.
   - Sayfayı NAV listesine ekle; Rehber'e TR + EN yaz.
5. Basic'e girmeyecekse `@strip(basic)`, sonra `build-public.cjs basic --check`.
