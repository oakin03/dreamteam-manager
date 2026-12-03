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
  - Kısa girişli işler (2026-12-03): Daily Reward toplaması ve ittifak bağışı `register(userId, { brief: true })` ile kayıt olur ve soketi `noReclaim`dır. Başka bir servis aynı hesaba `register` ederken açık bir `brief` kayıt varsa onun kapanmasını en çok 10 sn bekler (`BRIEF_HOLD_MS`), onu düşürmez. `noReclaim` soket düşürülürse tekrar giriş yapmaz, `KICKED` hatasıyla biter (servis sonra sessizce dener). Daily Reward ayrıca kayıt olmadan hemen önce `GameSocket.borrow` ile tekrar bakar: o arada başka servis giriş yaptıysa onun bağlantısını kullanır. Sebep: 12-02 ve 12-03'te Daily Reward dalgası ile Pazar aynı saniyede birbirini düşürdü (günde 11 `gs.kicked` + 7 `mk.failed`). Test: `tests/game-socket-brief.test.cjs`.
- **Toplu çalışma** (`wide.cjs`):
  - `eachAtOnce` / `eachWithSocket`: aynı anda en fazla 200; her şeridin kendi soketi var.
  - `eachStaggered`: yalnızca başlatmayı sınırlar; `started()` çağrılınca yer boşalır.
  - `Feed`: çalışırken büyüyen liste (Toplu Başlat).
- **Sağlık** (`game-health.cjs`): `getServerTime` ile oyunun ayakta olup olmadığını izler. Oyun düşünce sarı şerit görünür ve servisler bekler.
- **Ana süreç** (`main.cjs`):
  - Servisleri kurar.
  - IPC: `ipcMain.handle('alan:iş')` → `preload.cjs` → `window.dreamteam`.
  - Durumu `emitState` ile yayar: en sık 250 ms'de bir, sayfa önceki durumu onaylayınca (`app:state-ack`); yalnızca değişen parçalar (`onlyChanged`). Sürümü olan parçalar (settings, accounts, schedules, Ofis `version()`) JSON'a çevrilmeden sürümle karşılaştırılır; 100 KB'tan büyük parçalar en sık 1 sn'de bir karşılaştırılıp gönderilir (son değer bekletilir), sayfadan gelen her IPC çağrısı sonrası hemen. Hiçbir şey değişmediyse gönderim yok. (2026-12-03: her durum ~25 MB JSON'a çevriliyordu, ana iş parçacığının ~%57'si; tekerlek takılıyordu.)
  - Çakışmalar:
    - `pauseTasksFor`: Auto Play'i durdurur ve geri açar.
    - `pauseServicesFor`: diğer servisleri durdurur.
    - `startInGroups`: Dummy rolü 25'er, diğerleri teker teker başlar.
- **Kayıt** (`activity.cjs`):
  - Her gün `logs/YYYY-MM-DD.jsonl`.
  - `TALLY_ONLY` / `TALLY_SUFFIX` kodları satıra yazılmaz, `.tally.json` içinde sayılır (n, para toplamları, hesap başına).
  - **Hesap dalgası özeti** (`batch-summary.cjs` `BatchSummary` / `batchFor`, kullanıcı 2026-12-03: "Daily Reward ödülleri toplandı 5/6 · 1140 başarılı, 5 başarısız · Sebep: …"): servis her hesap için `ok(ad)` / `fail(ad, neden)` çağırır; hesap bir kez sayılır (başarısızlık başarıyı ezer). Dalga bitince (45 sn yeni sonuç yok) ya da ilk sonuçtan 15 dk sonra TEK satır yazılır, `flushBatches()` ile kapanışta da. Kodlar `<base>.sumOk` / `<base>.sumFail` (params ok, fail, names " (A, B)" ≤5 hesapsa, reason tek neden ya da "A (3), B (2)", tier) ve yalnızca-başarısızlık için `bt.failOnly`; metinler App.jsx `dw.sum*` / `bt.*` + `fil.json`. `normalizeReason` oyuncu adı / sayıları atar ki aynı nedenler gruplansın. Kullananlar: (1) Daily Reward (`dw.claimed` başarı, `dw.failed` / `dw.refused` başarısızlık; eski `dw.wave` kalktı; tier = dalgada alınan en yüksek kademe), (2) Günlük rutin (`daily-routine-service.cjs` `_log`: `dr.done` başarı, `dr.*Failed` / `dr.failed` / `dr.partial` başarısızlık; bütün `dr.*` satırları sayılır — `activity.cjs` `TALLY_PREFIX`, hata düzeyindekileri servis kendisi sayar), (3) Auto Play / Quick Play (`task-engine.cjs`: `ctx.log` info / success yalnızca canlı durum; warning / error + hazırlık / çalışma hataları `_fail` ile sayılır ve taskName başına "N başarısız (adlar) · Sebep: …" olur; kullanıcı durdurması `ap.stopped` sayılır; `ctx.alert` girdisi `alertOnly`: liste ve arşive girmez, yalnızca sakatlık / maaş tavanı penceresini açar), (4) `activity.cjs` `FAIL_BATCH`: `pvp.failed`, `tw.failed`, `gu.failed`, `b3.failed`, `bo|ea|pf.failed / .startFailed`, `qz.failed`, `ac.failed`… hata / uyarı satırı yazılmaz, sayılır ve servis başına bir özette toplanır. Test: `tests/batch-summary.test.cjs`.
  - **Toplu özet satırı** (`run-summary.cjs`, kod `run.summary`, kullanıcı 2026-12-03: "tek tek yazma, toplu yaz"): öğe başına kayıtlar sayılır ve her koşu / servis TEK satır yazar: "12 alındı · 11 listelendi · 10 karta çevrildi · 2 başarısız (Sebep: …) [A, B]". Başarısızlık nedenleri gruplanır (tek neden bir kez, birden çok neden "neden (adet)"), ≤5 ise hesap/oyuncu adı yazılır. Üç yol: (1) Scout Avcısı (yalnız `started` / `stopped` / `drainStarted` satır olarak yazılır; geri kalan her `sh.*` / `os.*` kayıt, tek oyuncunun uyarı ve hataları dahil, `activity.tally` ile sadece sayılır ve özete katılır: alındı / listelendi / side'a / yenileme / callback ürünü / bekleme turu + nedenlere göre gruplu "alınamadı"; "Alınamayanlar" tablosu `data.warnings` aynen kalır; 12-03 öncesi her alış/listeleme/yenileme satır oluyordu: 12-02'de 7716 satır), Market (iş sonunda), Auto Buy / Trading Hall kendi `RunSummary`'sini tutar (`SUMMARY_MAP`; 30 dk'da en fazla bir satır + durdurma / iş bitişinde son satır); (2) diğer servisler için `run-summary.cjs` içindeki `BATCH_MAP` kodları `activity.cjs` tarafından otomatik sayılır ve taskName başına özetlenir: `…done / …stopped / …finished` ile biten kod gelince ya da 30 dakikada bir yazılır, uygulama kapanırken `flushBatches()`; (3) `true` değeri yalnızca sayar. Hata düzeyindeki satırlar hiç sayılmaz, tek tek yazılır. Yeni per-item kod eklerken `BATCH_MAP`'e ekle; sayfada metin `rs.*` anahtarları (App.jsx `MSG`) + `fil.json`. Test: `tests/run-summary.test.cjs`.
  - Hata hiçbir zaman sayaca gitmez.
  - Çeviriler `App.jsx` içindeki kod sözlüğünde.
- **Günlük Özet** (`daily-summary.cjs`): `STATS` tablosu kayıt kodlarını kutulara bağlar. Yeni bir kayıt kodu sayılacaksa buraya eklenir.
- **Veri** (`store.cjs`): `%APPDATA%/dreamteam-manager/DreamTeamAutomator/*.json`; şifreler şifreli tutulur. Her kayıt önce bellekte güncellenir, diske 2 sn'lik toplu yazımla (`_saveDeferred`, sıkıştırılmış JSON) gider; yalnız `accounts.json` anında yazılır, çıkışta `flush()`. (2026-12-03: `account-profile.json` PVP sırasında saniyede 2 kez yazılıyordu, ~10 MB/s disk.)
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
  - Okumalar (2026-12-03): 1146 hesapta her hesap her maçtan önce arena durumunu ve sonra kalan hakkını TEK `/socket/` bağlantısından okuyordu; oyun orada bir anda bir isteğe cevap verir (~0,26 sn), maç başına ~150 sn önce + ~150 sn sonra sıra bekleniyordu (4,5 dk'lık maç ~10 dk, saatte 5-6 maç). Şimdi:
    - Arena durumu paylaşılır: oyunun `pvpArenaStatusChanged` yayını + en çok 20 sn'de bir tek okuma (bekleyen hesaplar aynı okumayı bekler); bul reddedilince taze okunur.
    - Hak başta bir kez okunur, maç bitince yerelde 1 düşülür; 0 olunca bir kez doğrulanır (oyun saymadıysa devam). Okumalar 8 bağlantıya dağıtılır.
    - Maç sonu hesabın kendi simulation soketinden izlenir; maç görüldükten sonra 240 sn hiç okuma yapılmaz (maçlar 260-310 sn).
    - Yeni soketteki ilk bul "You are not logged in" derse register yeniden gönderilir, 2 sn sonra bir kez daha denenir (sayılmaz).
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
    - Sıralı başlatma (elle Başlat, 2026-12-03): `main.cjs` `startSecretArenaManual` → `runAndWait(plan, {busy})`. `busy.of(id)` (`accountJob`, yalnız bellek): bitmemiş satırı olan servis (boss/ascent/pro/magic/tower/pvp/goup/quiz) ya da çalışan/hazırlanan Auto Play. Boş hesaplar hemen Feed'e (200 başlatma yeri); meşgul olanlar yerin DIŞINDA `waiting` + `waitFor` ile bekler. Tek ortak zamanlayıcı (5 sn) bellekten bakar; servisten çıkan ya da Auto Play'deki hesabın koşan maçı en çok 15 sn'de bir paylaşılan anonim soketle `getUserActiveMatch` ile okunur. Auto Play: `engine.hold(id, …, 'secretArena')` yeni maç başlatmasını engeller, maç bitince `pauseTasksFor([id])` yalnız o hesabı durdurur, hesap Feed'e girer, o hesabın turu bitince (`onAccountDone`) Auto Play hemen geri başlar. Başka servisin bitişteki Auto Play geri başlatması SA'nın kullandığı hesapta ertelenir (`deferredAutoPlay`), SA o hesabı bitirince başlatılır. Durdur: bekleyenler bırakılır (`stopped`). Toplu Başlat (feed) eski yoldan gider. Kayıt: yalnız `sa.queued` özeti.
- **Big 3 / Magic Team** (`office-service.cjs`, `big3-auto.cjs`): `playMagicTeamMatch`, koç `getCoachState`.
- **Ofis → Taktikler** (`office-service.cjs`: `planTacticSwap`, `tacticSwap`, `tacticSwapMany`): `getUserStrategies` (okuma, çerezle yeter) + `getCoachState` (koçun kendi taktikleri; strateji id'leri aynı) → aktif taktik 4000 XP (SUPERFINE) olduysa `setActiveStrategy {userId, strategyId}` (cevap olayı `strategiesUpdated`, hata `strategyActivationError`; canlı doğrulandı, register gerekmedi). Kural: aynı taraftaki öğrenilmiş, dolmamış taktikler içinde XP'si en yüksek; hepsi doluysa koçun kendi taktiği ve orada kalır; hâlâ XP alan taraf değişmez; hiç aktif taktiği olmayan taraf (yeni hesap) için varsayılan seçilir: hücum "Outside Shoot", savunma "Combination Defense" (ad harf/boşluk/noktalama duyarsız, "Defence" de olur; yoksa ilk öğrenilmiş taktik, `why: firstFallback`, uyarı kaydı; özet satırı `tacticsFirst`). Otomatik: `settings.officeTacticAuto` hesapları, `autoRun` içinde 6 saatte bir (`TACTIC_AUTO_MS`), sürekli yoklama yok. Kayıt: hesap başı değişiklikler yalnızca sayılır (`TALLY_ONLY` `of.tactic*`), tek özet satırı `of.tacticsDone` / `of.tacticsFailed`.
- **Turnuva:**
  - Kayıt: `tournament-service.cjs` (`/event-socket/`).
  - Seviye kontrolü: `tournament-level-service.cjs`.
  - Canlı mod: `tournament-live.cjs` (`getActiveMultiplayerEvents`, `getMPEventMatches`, `getUserEventMatchHistory`). Bütün hesaplarımız elenince biter.
  - OTS (Occupy The Stadium, ittifak savaşı; `ots-service.cjs`, Turnuva → OTS sekmesi, 2026-12-03). Kuyruk olayları yalnız oyun JS'inden okundu, canlıda denenmedi.
    - Takvim: Per/Cu/Cmt/Paz 13:00–13:30 UTC (TR 16:00, Manila 21:00), 4 tur (UNITED/TOYOTA/STAPLES/FLEET_CENTER). Hepsi epoch ms; sayfa PC saat diliminde gösterir. `planRound(now, arenas, round1At)`: sonucu olmayan eşleşmeli tur (`pendingArena`); 1. tur `allianceMatch.scheduledAt` (sonraki turlarda scheduledAt eşleşmenin yapıldığı an, kullanılmaz), yoksa o hafta gününün 13:00Z'si (`fallbackStart`). Tek zamanlayıcı (en çok 20 dk'da bir uyanır).
    - Okumalar (anonim): `/event-socket/` `getArenas`→`arenasData`, `getAllianceMatch {matchId}`→`allianceMatchData` (members, `memberBattles` → hesap başı G/M); `/socket/` `getAllianceRankings`→`allianceRankingsList`, `getAllianceMembers {allianceId}`→`allianceMembers`. Turdan 15 ve 10 dk önce bir kez (`scan`), elle "İttifakları şimdi oku". Katılan = oturan ittifakların üyeleri ∩ `account-profile` userId'leri (`participantsOf`). Koltuk sayısı canlı (`bracketOf`: 1. tur eşleşme × 2).
    - 6 dk önce `hooks.pauseFor` = `main.cjs pauseForOts(ids)`: yalnız bu hesaplar — Auto Play (`pauseTasksFor`, prefix `ots`), ProvingBase `stopAccounts(ids)` (hesap başı AbortController; koşu diğerleri için sürer; `readdAccounts` Toplu Başlat feed'ine geri koyar, yoksa koşu bitince elle başlatılır), Kule `stop(ids)`. Secret Arena'da bekleyen (`_waiting`) hesap da çıkarılır. Turnuva / MP rotasyonu / PVP / Go-up / Quiz'e dokunulmaz. Tur sırasında Auto Play'i yeniden başlayan katılımcı (`hooks.autoPlayIds`) tekrar durdurulur.
    - Her hesap kendi çerezli `/simulation-socket/`'i (autoRegister); en çok 200 (`WIDE`, fazlası Hesaplar sırasıyla dışarıda + uyarı). Başlangıçta hepsi `registerOtsSimulation {matchId, userId}`; `otsMatchCreated`/`matchStart` → düelloda, `otsCooldownStarted {expiresAt}` → bekleme, süre bitince (3 sn'lik tek ortak tick, bellekten) hemen yeniden sıraya; `otsMatchJoinError` metni hesap başına bir kez uyarı, 15 sn sonra tekrar. Kaçan itmeler için 20 sn'de bir maç başına `getOtsMatchesByAllianceMatchId` + `getOtsCooldowns`, 60 sn'de bir `getAllianceMatch` (yalnız bizim ittifak maçları, tek anonim soket). Bitişte sıradakiler `cancelOtsMatch`, süren düellolar biter; bitiş+5 dk: son okuma, soketler kapanır, `resume()`.
    - Ayarlar: `settings.otsEnabled` (varsayılan açık), `settings.otsLastRound`. IPC `ots:set-enabled|scan|ranking`; durum `state.ots` (STATE_VERSIONS `ots` = servis sürümü, snapshot önbellekli). Kayıt: `ots.roundStart` / `ots.roundEnd` özetleri, uyarı ve hatalar; `ots.queued|duelStarted|duelEnded|joinErrorAgain` TALLY_ONLY. Rotasyon modu `ots` (tip `OTS`), varsayılan KAPALI (`DEFAULT_OFF`). Test: `tests/ots.test.cjs`.
- **Maç içi müdahale:**
  - Rotasyon (`match-control.cjs`): `joinMatchRoom`, `updatePlayers`, `useTimeout`, `setActiveStrategyLiveStat`. Secret Arena maçlarının `getUserActiveMatch` tipi `SECRET_ARENA` → mod `secret` (servisin ve elle başlatılan maçlar; tarama her 8 sn tüm hesapları okur).
    - Taktik: rakibin taktikleri her `matchUpdate` içinde gelir (`hostTeam/opponentTeam.strategies {offense, defense}`), tarayıcı ya da ek istek gerekmez. Bizim taktik listesi maç başında `getUserStrategies` ile (anonim, 10 dk önbellek; `level`, `scale`, `matchBoost`, `beats[]`). Karşı taktik `counterOptions`: `beats` içinde rakibin taktiği olan öğrenilmişler, scale → level → matchBoost → XP sırasıyla en iyisi. `countered[type]` = cevaplanan rakip taktiği; rakip onu değiştirmedikçe tekrar gönderilmez (sunucu güncellemesi gecikse de). Zaten karşı taktikteysek değişiklik yok. Fark kuralı (15 geride / 10 önde → dokunma) ve 6,5 sn aralık aynen.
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
  - Görev ödülü kontrolü (Auto Play çalışırken 10 dk'da bir, `_claimSafely`): görev listesi girişsiz, TEK paylaşılan anonim soketten okunur (`_peekTasks`, 60 sn boşta kalınca kapanır). Hazır ödül yoksa giriş ve hesap soketi açılmaz. Hazır ödül varsa çerezli soket açılır, aynı anda en çok 20 (`CLAIM_PARALLEL`, `_claimSlot`). Oyun düşükse (`gameHealth.isDown`) hiç denenmez. Sebep: 2026-12-03 06:30-07:00 oyun kesintisinden sonra ~1000 hesap aynı dakikada giriş + soket açtı, 1270 "connection timed out" / "No reply to getDailyTasks".
- **Daily Reward** (`daily-reward-service.cjs`): `dailyRewards:getProgress` / `claim`; günde 6 kademe.
  - Tek bekleyici: lider hesap (Main / 2. Main değil, hesap sırasında ilk uygun, hold'suz) sıradaki kademenin süresini bekler; süre bitince `eachAtOnce` ile (en fazla 200) bütün hesaplar toplar (`runGroup`), sonra liderin yeni süresi beklenir. Zamanlayıcısı liderden 2 dakikadan fazla farklı olan, reddedilen, maçta olan ya da hata veren hesap kendi bekleyicisini (`workers`) alır; liderle uyuşunca bekleyicisi biter (`inStep`).
  - Kayıt: hesap başı toplama sayaca (`dw.claimed`), dalga başına tek özet satırı (`dw.sumOk` / `dw.sumFail`, `batch-summary.cjs`). 19:00 sıfırlaması aynı (hold).
  - Toplama soketi: başka servisin kayıtlı bağlantısı varsa onu kullanır (`borrow`), yoksa kısa (`brief`, `noReclaim`) kayıt; bkz. Oyun bağlantısı.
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
  - Okuma girişsizdir (2026-12-03): `market:getMyPlayerListings {userId}` girişsiz, `register`'sız sokete de cevap verir. Tara, İlanları getir ve Topla'nın ilk bakışı hesaba girmez; userId hesap profilinden gelir, iş başına `READ_SOCKETS` (40) anonim soket paylaşılır (`ReadPool`). Cevapta hesap ve sayfa yok, birden çok istek aynı sokette sırasız döner (canlı: 80'in 56-76'sı karıştı), bu yüzden sokette aynı anda tek istek; hata/zaman aşımı olan soket atılır, okuma 3 kez denenir. Sayfa 2..n havuzda birlikte istenir.
  - Topla yalnızca satışı olan hesaplarda giriş + `register` yapar (register hesabın diğer /socket/ oturumlarını düşürür; eskiden 1146 hesabın hepsi register ediyor, Daily Reward ile birbirini atıyordu). Satışı olmayan hesabın bakiyesi yine girişsiz `getUserBasicInfo` ile okunur.
  - Tekrar Listele tablosu okuma işinin sonunda tek seferde kurulur (eskiden her hesapta bütün satırlar yeniden kuruluyordu). Okuma işinde "aynı anda hesap" en az soket sayısı kadardır.
  - Ölçüm: önce 1146 hesap ≈ 20 s (en kötü 41 s), 1146 oturum + 1146 soket + 1146 register; şimdi 300 hesap / 342 sayfa 3,9 s (40 soket) → 1146 hesap ≈ 12 s, 40 soket, giriş yok.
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
  - Takas odası adı/şifresi Auto Trade sayfasındakidir (`AutoTradeEngine.roomDetails()`, her oda kurulurken okunur); Auto Trade'de girilmemişse eski davranış (ad "Kart", çalışmaya özel rastgele şifre). Oyun aynı ad/şifreyle paralel odaya izin verir (oda roomId ile girilir), ek benzersizleştirme gerekmez.
- **Bitiş saati** (Scout Avcısı, Auto Trade, Kart Fabrikası; `end-time.cjs`, kullanıcı 2026-12-03):
  - Sistem saatinde SS:DD; boş = yok. `nextEndAt` saati şimdiden önceyse ertesi güne atar. Servis başına tek `EndTimer` (setTimeout, unref, yoklama yok); saat gelince servis kendi Durdur'u gibi durur ve Aktivite'ye `sh.endReached` / `at2.endReached` / `cf.endReached` ("Bitiş saati geldi, durduruldu (SS:DD)") yazar.
  - Mutlak an (`endAt`) kaydedilir: Scout Avcısı `data.endAt` (`resumeIfRunning` aynı anı kullanır, kapalıyken geçtiyse hemen durur), Auto Trade `state.config.endAt` (Devam'da yeniden kurulur; kullanıcı Durdur'u / bitiş `endAt`'ı siler, başka işin durdurması ve oyun kesintisi korur), Kart Fabrikası yalnız bellekte (çalışma kendiliğinden devam etmez; başka işin durdurup başlatması `stop({ keepEnd: true })` ile aynı anı korur).
  - Saat çalışırken değişirse `setEndTime` zamanlayıcıyı yeniden kurar, boşsa iptal eder. IPC: `hunter:set-end`, `auto-trade:set-end` (ek hedef motorlarına da), `card-factory:set-end`. Sayfada ortak `EndTime.jsx`.
- **TK Aktarımı** (`tk-transfer-service.cjs`): Main yan hesabın APK ilanlarını alır ve oyuncuyu takasla geri verir. Birden fazla hedef `_runMany` ile çalışır.
- **APK / TIX Aktarımı** (`apk-transfer-service.cjs`): Main ucuz bir oyuncuyu hesabın bakiyesi kadar fiyata listeler, hesap o ilanı alır.
  - Ucuz oyuncu kaynağı: main Scout, main'in arkadaşları, sonra diğer BÜTÜN hesaplar (Harcayıcılar önce, sonra yan olmayanlar, sonra yan hesaplar). Eskiden yalnız seçili olmayan Harcayıcılar kullanılıyordu; 130 Harcayıcının hepsi yan hesap seçildiği için (2026-12-01 koşularında 103 aktarımdan 14'ü) kimse yardım etmiyordu. Yardımcılar 200'lük dalgalarla (`eachAtOnce`) açılır, Auto Trade'in kullandığı hesaplar atlanır (`isBusy`), Auto Play'leri yalnızca yardım ederken durdurulur (`pauseHelpers`).
  - `cardMoved` seçeneği (varsayılan kapalı): satışlar toplanmadan hemen önce yan hesaplara geçen oyuncular takasla main'e geri verilir, main `starcard:makeStarCards` ile karta çevirir. Main TK'si yetmezse ya da yeri yoksa oyuncu yan hesapta kalır.
- **Scout** (`scout-service.cjs`) ve **Scout Avcısı** (`scout-hunter.cjs`):
  - Scout'lar girişsiz okunur.
  - Bulunan oyuncu imzalanır ve Auto Trade fiyatıyla listelenir.
  - Arkadaş Scout'undan imzalama yalnızca Scout yenilenmeden önceki son 10 dakikada mümkün (Aralık güncellemesi; Scout 30 dakikada bir yenilenir). Oyun dışında şöyle reddeder: "You can sign from a friend's board only in the last 10 minutes before it resets. Opens in N min." Yenilenme zamanı: `getFriendFreeAgents` cevabında `refreshesIn` (saniye), anonim `getFreeAgent` cevabında `cooldownEnds` (ms). Ortak yardımcılar `friend-network.cjs` içinde: `windowOpensIn`, `windowRefusal`, `board()` artık `opensIn` / `signable` döner. Pencere oyuncunun değil listenin (board) özelliği: bir oyuncu bu redle dönünce aynı listedeki diğerleri denenmez (Auto Trade `_shutBoard` / `_boardShut`, TK/APK aktarımı `emptyOwners`, Kart Fabrikası ilk redde listeyi bırakır); liste pencere açılınca yeniden okunur.
  - Scout Avcısı "Bekleyenler": pencere dışında görülen aranan oyuncu `waiting` listesine girer (oyuncu, Scout sahibi, alacak hesap, `opensAt`). Tek zamanlayıcı (`_armWait`) en erken pencerede `_runWaiting` çalıştırır: sahibin Scout'u bir kez okunur (`getFreeAgent`), oyuncu hâlâ orada ve Scout aynıysa `_handle` ile alınır, yoksa listeden çıkar. Hesap başına sorgu yok.
  - Scout Avcısı sayfasında hep görünen iki ROL seçimi (Start menü açmaz; her değişiklik IPC `hunter:set-accounts` → `setAccounts` ile hemen kaydedilir, tarama her turda `_data()` okuduğu için çalışırken de geçerli; boş liste kaydedilir ama `start()` reddeder) (2026-12-03): `workRoles` (Scout'ları izlenen / alacak roller) ve `listerRoles` (pazara listeleyebilen roller; `null` = hepsi). Rol `main.cjs` `accountRoleOf` ile (Main / 2. Main / kendi rolü / Side). Eski hesap listeleri `work` / `listers` rol seçimi yoksa okunur. Listeleyemeyen alıcı oyuncuyu `_toSide` (Trade Center takası) ile TK'sı en yüksek listeleyiciye verir (`_sideCandidates` → `_richest`: çok aday varsa önce yalnız TK okunur, en zengin 12'nin kadrosu okunur). Takas alanın TK'sını düşürür, `statCache` silinir, sıradaki oyuncu sonraki en zengine gider.
  - Durdur + Bekleyenler: `stop({ keepWaiting })`. Evet → `draining`: tarama zamanlayıcısı durur, yalnız `_armWait` / `_runWaiting` çalışır, liste boşalınca VE tur (`waitBusy`) bitince `_endDrain` (imzalama / satışa koyma sürerken bağlantılar kapatılmaz; tek tur aynı anda; turdaki oyuncu da "bekleyen" sayılır) kendiliğinden durdurur (yeniden başlatmada `data.draining` ile sürer). Hayır → liste saklanır; `start()` önce `_runWaiting` sonra `tick` çalıştırır.
  - Yük (2026-12-03): Scout okumaları `wide.cjs` `eachOnFewSockets` ile 8 soket × 25 istek (eskiden her 10 sn'lik taramada 200 soket açılıp kapanıyordu). Bir bulguda yalnız olası alıcıların (sahip + arkadaşlarımız) kadro/TK'sı okunur (eskiden 1146 kadro). `seen` 20 000'i geçince temizlenir.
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
