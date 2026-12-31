import React, { startTransition, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { filterTradingRows, hasTradingSortData, sortTradingRows } from './trading-sort.mjs';
import { legacyTr } from './legacy-messages.mjs';
import { takeState, resetState } from './state-patch.mjs';
import ListingMove from './components/ListingMove';
import { useWindowRows, PadRow } from './components/useWindowRows';
import NetRoutesCard from './components/NetRoutes';
import TournamentLevelTab from './components/TournamentLevelTab'; // @strip(basic)
import TournamentLiveTab from './components/TournamentLiveTab'; // @strip(basic)
import OtsTab from './components/OtsTab'; // @strip(basic)
import PlayersPage from './components/PlayersPage';
import DraftPage from './components/DraftPage';
import GuidePage from './components/GuidePage';
import PvpPage from './components/PvpPage';
import DailyPage from './components/DailyPage';
import SocialPage from './components/SocialPage';
import AccountAvatar from './components/AccountAvatar';
import { roleColors } from './components/roleColors';
import AutoBuyPage from './components/AutoBuyPage'; // @strip(basic,match)
import TowerPage from './components/TowerPage';
import SynthesisTab from './components/SynthesisTab';
import ActivateTab from './components/ActivateTab';
import AutoPlayStopBar from './components/AutoPlayStopBar'; // @strip(basic)
import AutoPlayPkTab from './components/AutoPlayPkTab';
import { buildNav, NavEditor, FactoryReset, AppBehavior , PAGE_ALIAS, DataCleanupCard } from './components/SettingsExtras';
import { BuyMenu, BoughtList, PriceHint, BulkBuyBar } from './components/BuyParts';
import HomePage from './components/HomePage';
import LicensePanel from './components/LicensePanel'; // @strip(pro,basic,match)
import CustomerPage from './components/CustomerPage'; // @strip(pro,basic,match)
import EquipmentPage from './components/EquipmentPage';
import OpenAccounts, { openAccounts, openAccountsText } from './components/AccountsOpen';
import BagPage from './components/BagPage';
import HunterPage from './components/HunterPage'; // @strip(basic)
import AutoTradePage from './components/AutoTradePage'; // @strip(match)
import CardFactoryPage from './components/CardFactoryPage'; // @strip(match)
import TkTransferPage from './components/TkTransferPage'; // @strip(match)
import ValuePredictPage from './components/ValuePredictPage'; // @strip(match)
import OfficePage from './components/OfficePage';
import SortTable from './components/SortTable';
import { filOf, FIL } from './i18n-fil';
import { gradeToneClass } from './components/RatingBadge';
import InjuryMark, { setInjuryData } from './components/InjuryMark';
import { BulkRole, bulkRoleText, roleDefs, roleOf, RolePill, RoleSelect, RoleManager as AccountRoleManager, RoleStart } from './components/AccountRoles';
import { SignupModal, SignupProgress, SIGNUP_TEXT } from './components/SignupPanel'; // @strip(basic)
import MarketCountTab from './components/MarketCountTab';
import { CustomerPickButton } from './components/CustomerPick'; // @strip(pro,basic,match)
import { GroupedPicks, useGroupedRows, sumOf, groupAccounts, setAccountOrder, byAccountOrder, useAccountDrag, setRoleSource, RolePick } from './components/AccountGroups';
import { MultiPick } from './components/MultiPick';
import { Icon, Modal, StarValue, RoleBadge, MultiSelectFilter, filterPasses, progressText, ProgressValue, fmtNumber, fmtTime, starText, roleStyle, ROLE_COLOR_PALETTE, GRADE_ORDER, gradeRank } from './components/ui';
import CardsBook from './components/CardsBook';

const api = window.dreamteam;
const BRAND_SUB = 'Manager'; // @strip(match)
//@only(match) const BRAND_SUB = 'Match and Cards';
const clockSubscribers = new Set();
let clockNow = Date.now();
let clockTimer = null;
const readClock = () => clockNow;
function subscribeClock(listener) {
  clockSubscribers.add(listener);
  if (!clockTimer) clockTimer = setInterval(() => {
    if (document.hidden) return;
    clockNow = Date.now();
    for (const notify of clockSubscribers) notify();
  }, 1000);
  const onVisible = () => { clockNow = Date.now(); for (const notify of clockSubscribers) notify(); };
  document.addEventListener('visibilitychange', onVisible);
  return () => {
    clockSubscribers.delete(listener);
    document.removeEventListener('visibilitychange', onVisible);
    if (!clockSubscribers.size && clockTimer) { clearInterval(clockTimer); clockTimer = null; }
  };
}

const TEXT = {
  tr: {
    lang:'tr',
    market:'Pazar', startAll:'Tümünü Başlat', stopAll:'Tümünü Durdur', marketApkPending:'APK doğrulaması bekleniyor · Tekrar Tara',
    marketSubtitle:'Hesapların My Listings ilanlarını tarar', marketOpenAll:'Tümünü Aç', marketCloseAll:'Tümünü Kapat', marketOpenSelected:'Seçilileri Aç', marketCloseSelected:'Seçilileri Kapat', marketScan:'Tara', marketRescan:'Tekrar Tara', marketClaim:'Satışları Topla', marketSold:'Satılanlar', marketListed:'Satışta Olanlar', marketExpired:'Stoklananlar', marketSalePrice:'İlan fiyatı', marketScanning:'Taranıyor', marketClaiming:'Toplanıyor', marketOpen:'Açık', marketClosed:'Kapalı',
    autoTradeSubtitle:'Hesaplar, yönlendirme ve canlı sonuçlar', autoTradeChooseMain:'Hesaplar sayfasından seç', autoTradeSortedByTk:'Kayıtlı TK değerine göre sıralanır', autoTradePriceHint:'Rollerden bağımsız', autoTradeNoSides:'Yan hesap eklenmedi.', autoTradeRules:'Oyuncu kuralları', autoTradeRuleHint:'Scout tüm rolleri alır; aşağıdaki seçimler aktarımı belirler', autoTradePriceHelp:'Bu fiyat veya altındaki Scout oyuncuları Main hesabına gider ve karta çevrilir. Roller fiyatla sınırlanmaz.', autoTradeCardDest:'Main hesabında karta çevrilir', autoTradeOptional:'Seçim isteğe bağlı', autoTradeRoom:'Trade odası', autoTradeRoomHint:'İşlem sırasında kullanılır', autoTradeLive:'Anlık işlem takibi', autoTradePhase:'Aşama', autoTradeNoRun:'Henüz Auto Trade başlatılmadı.', autoTradeSystem:'Sistem', autoTradeVerifiedEvents:'doğrulanmış işlem', autoTradeNoRoles:'Rol bulunamadı', autoTradeConflicts:'Çakışan işlemler:', autoTradeStopConflicts:'Bu işlemler durdurulup Auto Trade başlatılsın mı?', autoTradeTkEstimate:'Doğrulanmış transfer fiyatlarından hesaplandı; sonraki girişte güncellenecek.', autoTradeRoleConflict:'Aynı rol iki transfer yönünde seçilemez.', autoTradeResumeSide:'Bu Side ile Devam Et', autoTradeDeferred:'Ertelenen hesaplar', autoTradeVerifyPending:'Yarım Kalan Trade’i Doğrula', 
    home:'Ana Sayfa', apTabAccounts:'Hesaplar', apTabPk:'Maç sayıları', activitySearch:'Kayıtlarda ara…', activitySearchAll:'Bütün günlerde ara', activityLive:'Canlı (son 500 kayıt)', activityShowing:'Gösterilen:', activityFolder:'Kayıt klasörü', activityExport:'Hata raporu kaydet', activityExported:'Hata raporu kaydedildi', gpStop:'Tüm otomasyonları durdur', gpResume:'Otomasyonları devam ettir', gpHint:'Auto Play, Auto Trade, Auto Buy, Kule, PVP, Pazar ve Sentez işlerini durdurur; devam ettirince aynıları yeniden başlar (ör. 15:00 turnuvasından önce).', gpAsk:'Çalışan bütün otomasyonlar durdurulsun mu?', gpYes:'Durdur', gpBanner:'Tüm otomasyonlar durduruldu', gameDown:'Oyuna şu an bağlanılamıyor · otomasyonlar bekliyor, oyun gelince kendiliğinden devam edecek (tek bağlantıyla 2 dakikada bir kontrol ediliyor)', gameDownNext:'sıradaki kontrol', gameRetry:'Şimdi tekrar dene', gameStillDown:'Oyuna hâlâ bağlanılamıyor', goAnesthesia:'Anesteziye git', apInjured:'Sakat oyuncu', injuredTitle:'Auto Play durdu: sakat oyuncu',abMissedTitle:'Auto Buy: oyuncu bulundu ama alınamadı',abMissedHint:'Hiçbir hesap alamadı; liste Auto Buy sayfasında, “Alınamayanlar” bölümünde.',abMissedGo:'Auto Buy’a git', injuredText:'Bu hesapların ilk beşinde sakat bir oyuncu var; yedekte yerine geçecek sağlıklı oyuncu yok ve iyileştirilemedi. Sakat oyuncuyla maç oynanamadığı için Auto Play bu hesaplarda durduruldu. Çanta → Anestezi’den iyileştir ya da ilk beşe sağlıklı bir oyuncu koy, sonra Auto Play’i tekrar başlat.', abMatches:'Auto Buy eşleşenleri', abMatchesShort:'Şartı karşılayanlar', abMatchHint:'Auto Buy listesindeki koşulların hepsini sağlıyor (Auto Buy açıksa bu ilanı alır)', abWatch:'İzleniyor', abNear:'İzleniyor · maaş eşleşti', abNearHint:'Auto Buy listesinde, maaş koşulu eşleşti; yalnızca fiyat (ya da para birimi) koşulu tutmuyor', watchOnly:'İzlenenler', watchOnlyHint:'Yalnızca Auto Buy izleme listesindeki oyuncuların ilanları (koşullara uysun uymasın)', abWatchHint:'Auto Buy listesinde ama koşulları sağlamıyor', abTags:'Etiketler', abTagAll:'Tüm ilanlar', thRoles:'Roller', thAllRoles:'Tüm roller', thNoRole:'Rolsüz', abNone:'İzlenmeyenler', thPlayer:'Oyuncu', thMin:'en az', thMax:'en çok', towerPage:'Kule', towerStopped:'Kule durduruldu', towerSalaryCap:'Takım maaş sınırını aştığı için kule bu hesapta durduruldu.', pvpPage:'PVP Arena', dailyPage:'Günlük İşler', officePage:'Ofis', bagPage:'Çanta', hunterPage:'Scout Avcısı', customerPage:'Müşteri', navBought:'Alınan oyuncular (tabloda)', tkPage:'TK / APK Aktarımı', valuePredictPage:'Değer Tahmini', navRunning:'Auto Play çalışan hesap', navSold:'Toplanmayı bekleyen satış', navErrors:'Aktivite sayfasına son girişten beri gelen hata', commandCenter:'Günlük Özet', apFilter:'Hesap filtresi', apAll:'Tümü', apRunning:'Çalışan', apStopped:'Duran', apProblem:'Sorunlu', apSearch:'Hesap ara…', apSelected:'{n} hesap seçildi', apClear:'Seçimi temizle', apVs:'rakip', apOpponent:'Son Hızlı Oyun maçının rakibi', apOwnOpponent:'Rakip kendi hesabın — olmaması gerekiyordu', apHint:'Toplu işlem için satır seç. Seçim yokken Ödülleri topla, Günlük sütununda işaretli hesaplarda çalışır.', apNone:'Bu filtrede hesap yok.', socialPage:'Sosyal', socialBadge:'{r} arkadaşlık isteği · {u} okunmamış mesaj', autoBuyPage:'Auto Buy', navAutomation:'Otomasyon', navPlayers:'Oyuncular & Takım', navMarket:'Pazar', navApp:'Uygulama', guide:'Rehber', guideHint:'Her sayfanın ve düğmenin ne işe yaradığını sade bir dille anlatır.', guideOpen:'Rehberi aç', accounts:'Hesaplar', autoplay:'Auto Play', autoTrade:'Auto Trade', cardFactoryPage:'Kart Fabrikası', scout:'Scout', trade:'Trading Hall', cards:'Kartlar', activity:'Aktivite', licensesPanel:'Lisanslar', settings:'Ayarlar',
    addAccount:'Hesap Ekle', newRole:'Rol', edit:'Düzenle', delete:'Sil', start:'Başlat', stop:'Durdur', status:'Durum', account:'Hesap', login:'E-posta / kullanıcı adı', password:'Şifre', name:'Ad', save:'Kaydet', cancel:'İptal', close:'Kapat', refresh:'Yenile', reset:'Sıfırla',
    stopped:'Durduruldu', running:'Çalışıyor', preparing:'Hazırlanıyor', error:'Hata', next:'Sonraki', browser:'Tarayıcı', visible:'Görünür', hidden:'Gizli', showBrowser:'Göster', pkHint:'Bugün kalan ödüllü PK maçı / günlük sınır (oyunun 2026-11-05 kuralı, TR 19:00\'da sıfırlanır). Sınır dolunca Quick Play sıfırlamaya kadar bekler.', pkOut:'hesap doldu', dwIdleHint:'İşaretliyken Daily Reward, Auto Play çalışmayan hesaplarda da süresi dolunca toplanır. O hesabı kullanan başka bir servis varsa onun bağlantısı kullanılır, kimse oturumdan atılmaz.', dailyReward:'Daily Reward', rewardChecking:'Kontrol', rewardClaiming:'Alınıyor', rewardDeferred:'Bekliyor', rewardUnknown:'Bilinmiyor', rewardResetWait:'19.00 bekleniyor', rewardCompleted:'6/6 tamamlandı', dailyRoutine:'Günlük', equipment:'Ekipman', playersPage:'Oyuncular', draftPage:'Draft', modifiedTeam:'Değiştirilmiş', teamOriginal:'orijinal', teamNone:'Takımsız (No Team)', teamAssignHint:'Takım ata ya da takımdan çıkar. Auto Trade bu takımı kullanır; bu sayfada oyuncu Değiştirilmiş takımında görünür.', tasksColumn:'Görevler', tasksDaily:'Günlük', tasksAlliance:'İttifak', tasksNotStarted:'Başlatılmadı', tasksReadyShort:'bekliyor', tasksReadyHint:'Tamamlanmış ama henüz alınmamış görev ödülü · Auto Play çalışırken en geç 10 dakikada alınır (ya da Ödülleri topla)', tasksUpdated:'Güncellendi', tasksRefresh:'Görevleri yenile', tasksRefreshing:'Yenileniyor…', claimRewards:'Ödülleri topla', claimingRewards:'Toplanıyor…', claimRewardsHint:'Tamamlanmış günlük görevlerin ve posta kutusundaki ödülleri toplar (seçili hesaplar; seçim yoksa Günlük sütununda işaretli olanlar). Auto Play çalışırken 10 dakikada bir kendiliğinden de yapılır.', dailyRoutineHint:'Auto Play 19:10 sonrası başlayınca ya da çalışırken saat 19:12 olunca önce Daily Signin, 600-Day Sign In, günlük görevler ve 1 Friendly Match yapılır; tamamlanan görevlerin ödülleri 10 dakikada bir toplanır', dailyDone:'Bugün tamam', dailyPending:'19:12 / Auto Play başlayınca', dailyFailed:'Eksik', dailyPhase:'Günlük rutin', secretPhase:'Secret Arena sırada', apDoneToday:'Bugün bitti', helperPhase:'Group Match yardımı',
    attempts:'Yenileme', roster:'Roster', callback:'Call Back', refreshScout:'Scout Yenile', closeScout:'Scout Kapat', price:'Fiyat', listingNameHint:'İsim (virgülle birden fazla: ad1, ad2)', team:'Takım', position:'Mevki', grade:'Grade', card:'Kart', buy:'Satın Al', signed:'Alındı', openScout:'Scout Aç', chooseAccount:'Hesap seç', scoutClosed:'Scout kapalı',
    tradeAccount:'Trade Hesabı', configure:'Ayarla', stopAtPrice:'Bu fiyatta dur', scanCurrency:'Taranacak para birimi', refreshHall:'Trading Hall\'ı tara', thAuto:'Oto tarama', thAutoHint:'Trading Hall, bir önceki tarama bittikten bu kadar sonra kendiliğinden yeniden taranır. Sayfada işlem yaparken bekler.', thUnit_sec:'Saniye', thUnit_min:'Dakika', thUnit_hour:'Saat', thAutoNext:'Sonraki tarama', thAutoHeld:'Otomatik tarama bekletiliyor · sayfada işlem yapıyorsun', seller:'Satıcı', salary:'Maaş', base:'Base', value:'Değer', currency:'Para birimi', presets:'Hazır filtreler', filters:'Filtreler', addPreset:'Filtre ekle', managePresets:'Düzenle', noRows:'Sonuç yok', listings:'ilan', page:'sayfa',
    language:'Dil', general:'Genel', theme:'Görünüm', themeDark:'Koyu mod', themeLight:'Açık mod', auto:'Otomatik', turkish:'Türkçe', english:'English', dataFolder:'Veri klasörü', debugBrowser:'Auto Play tarayıcısını görünür aç',
    cardsEmpty:'Kart verisi yok.', cardScanLater:'Ana hesabı seçip Yenile ile Star Cards verisini tara.',
    clear:'Temizle', schedule:'Zamanla', at:'Saat', prepare:'Hazırlık', minutes:'dk', seconds:'sn', all:'Tümü',
    dashboardAccounts:'Hesaplar', dashboardRunning:'Aktif Auto Play', dashboardScout:'Açık Scout', dashboardTrade:'Trading Hall', usableApk:'Kullanılabilir APK', usableTix:'Kullanılabilir TIX', usableHint:'Aktarılabilir / toplam. Soldaki sayı 20\'den az APK (TIX) olan hesapları saymaz, çünkü onlar ana hesaba aktarılamaz.', mkRemove:'Pazardan çıkar', mkGroupError:'Hata', mkGroupWorking:'işleniyor', mkGroupDone:'tamam', mkGroupClaimed:'Toplanan', mkRemoveFire:'Çıkar ve kov', mkRemoveHint:'Seçili oyuncular pazardan alınıp kadroya döner', mkFireHint:'Seçili oyuncular pazardan alınır ve takımdan kovulur (geri alınamaz)', mkFireTitle:'Oyuncular kovulacak', mkFireAsk:'Bu oyuncular pazardan çıkarılıp takımdan kovulacak (oyundaki FIRE). Bu işlem geri alınamaz. Emin misin?', mkFireYes:'Evet, kov', cancel2:'Vazgeç', marketKind:'Tür', marketKind_recent:'Satıştaydı', marketKind_stock:'Stok', marketKind_onSale:'Satışta', marketKind_owned:'Kadroda var', marketProgressRelist:'Pazara ekleniyor', marketProgressClaim:'Satışlar toplanıyor', marketProgressScan:'Taranıyor', mainBadge:'ANA', browserOpenShort:'Açık', browserClosedShort:'Kapalı', playerMarket:'Oyuncu Pazarı', scheduleTask:'Görev', scheduleNoTask:'Görev bulunamadı.', scheduleMode:'Çalışma şekli', scheduleParallel:'Aynı anda', scheduleStaggered:'Sırayla', scheduleDelay:'Bekleme', 'builtin_tournament-register':'Turnuva kaydı', 'builtin_market-claim':'Pazar: satışları topla', 'builtin_market-relist':'Pazar: dünkü ilanları tekrar listele', 'builtin_pvp-arena':'PVP Arena (haklar bitene kadar)', builtin_goup:'Go-up (haklar bitene kadar)', pmRoleSellable:'Satılabilir', pmRoleStock:'Stok', pmRoleCard:'Kart', pmSortName:'Oyuncu adı', pmSortBaseNear:'Base’e en yakın', pmSortBaseFar:'Base’den en uzak', pmSortUp:'En çok yükselen', pmSortDown:'En çok düşen', pmSortLargest:'En büyük değişim', pmList:'Oyuncu Listesi', pmAccount:'Player Market Hesabı', pmAccountName:'Hesap adı', pmLogin:'Kullanıcı adı', pmPasswordChange:'Şifreyi değiştirmek için gir', pmPassword:'Şifre', pmSaveAccount:'Hesabı Kaydet', pmStartScan:'Taramayı Başlat', pmScanning:'Oyuncular taranıyor…', pmPage:'Sayfa', pmPlayer:'Oyuncu', pmSearch:'Oyuncu ara...', pmAllRoles:'Tüm roller', pmAllPositions:'Tüm pozisyonlar', pmAllRatings:'Tüm ratingler', pmNearBase:'Base’e % kaç yakın?', pmColPlayer:'Oyuncu', pmColDiff:'Fark', pmColChange:'Değişim', pmColRole:'Rol', pmNoRole:'Rol yok', marketSubtitleNew:'Satışları tara, topla ve süresi dolan oyuncuları tekrar listele · tarayıcı açmadan', marketTabSales:'Satışlar', marketTabRelist:'Tekrar Listele', marketTabListings:'İlanlar · Tekrar Listele', marketTabCount:'Sayım', marketExpiredTitle:'Expired (süresi dolan)', marketListedTitle:'Listede (satılmayı bekleyen) · fiyatını değiştirmek için yeni fiyat girip seç', marketNoRows:'Henüz tarama yok · hesap seçip Tara butonuna bas.', marketScanSelected:'Seçilileri Tara', marketClaimSelected:'Seçililerin Satışlarını Topla', marketClaimSoldOnly:'Sadece satışı olanları topla', marketClaimSoldOnlyHint:'Yalnızca son taramada satış bulunan hesaplara girer; diğer hesaplar yeniden taranmaz.', marketColListed:'İlanda', marketColSold:'Satıldı', marketColExpired:'Süresi doldu', marketLastScan:'Son tarama', marketSoldTitle:'Satılanlar (toplanmayı bekleyen)', marketNoSold:'Toplanacak satış yok.', marketLoadExpired:'İlanları getir (Expired + Listede)', marketRelistSelected:'Seçilileri listele / fiyatı güncelle', marketParallel:'Aynı anda hesap', marketParallelHint:'Tekrar listelerken aynı anda kaç hesabın çalışacağı. Son girilen değer hatırlanır.', marketScanParallelHint:'Aynı anda kaç hesabın taranacağı ve satışlarının toplanacağı. "Hepsi" seçili bütün hesapları birlikte yapar. Son girilen değer hatırlanır.', marketParallelAll:'Hepsi', marketRelistReport:'Son listeleme', marketRelistListed:'listelendi', marketRelistOwned:'kadroda var', marketRelistFailed:'başarısız', marketRelistRemovedNotListed:'pazardan çıktı ama listelenemedi (kadroda)', marketOldPrice:'Önceki fiyat', marketNewPrice:'Yeni fiyat', marketExpiredCount:'expired oyuncu', marketRelistEmpty:'Hesap seçip "Seçilileri Tara" düğmesine bas.', marketInvalidPrice:'Geçersiz fiyat', marketRelist_ready:'Hazır', marketRelist_queued:'Sırada', marketRelist_removing:'Pazardan çıkarılıyor', marketRelist_listing:'Listeleniyor', marketRelist_listed:'Listelendi', marketRelist_owned:'Kadroda var', marketRelist_failed:'Başarısız', marketRelist_removedNotListed:'Çıktı ama listelenemedi', marketRelist_stopped:'Durduruldu', dragToReorder:'Sürükleyerek sırala (↑/↓ tuşlarıyla da taşınır)', scheduleTaskHelp:'Saat gelince seçili hesaplarda çalışan görevler durdurulur, hazırlık süresi kadar beklenir, görev çalışır; bitince durdurulan görevler tekrar başlatılır.', tournament:'Turnuva', tournamentSubtitle:'Seçili hesapları levelına uygun turnuvalara kaydeder · bugünün turnuvası bitince yeni kaydı bekler', tournamentStart:'Turnuvalara Katıl', tournamentReload:'Listeyi Yenile', tournamentDetail:'Ne yapıyor', tournamentJoined:'Bu çalıştırmada katıldı', tournamentList:'Turnuvalar', tournamentPlayers:'Oyuncu', tournamentStarts:'Başlangıç (TR)', tournamentOurAccounts:'Kayıtlı hesaplarımız', tournamentFull:'Dolu', tournament_queued:'Sırada', tournament_login:'Giriş', tournament_ready:'Hazır', tournament_registering:'Kayıt oluyor', tournament_waiting:'Bekliyor', tournament_done:'Bitti', tournament_error:'Hata', tournament_stopped:'Durduruldu', tournamentReport:'Son çalıştırma raporu', tnColTotal:'Toplam hesap', tnColAlready:'Zaten hepsine kayıtlıydı', tnColRegistered:'Kaydoldu', tnColFull:'Turnuva dolu', tnColLevel:'Level yetersiz', tnColOther:'Diğer', tnColOtherHint:'Hata, sunucu reddi, süre dolması, durdurma ya da açık turnuva olmaması', tnByTournament:'Kaydolunan turnuvalar', tnPopAccounts:'{n} hesap', tnClickHint:'Hesapları görmek için sayıya tıkla', tournamentSourceManual:'Elle başlatıldı', tournamentSourceSchedule:'Zamanlamadan', tournamentReportOk:'Kaydoldu', tournamentOutcome_registered:'Kaydoldu', tournamentReportNotOk:'Kaydolmadı', tournamentOutcome_already:'Zaten kayıtlıydı', tournamentOutcome_full:'Turnuva dolu', tournamentOutcome_refused:'Sunucu reddetti', tournamentOutcome_error:'Hata', tournamentOutcome_timeout:'Süre doldu', tournamentOutcome_stopped:'Durduruldu', tournamentOutcome_nothing:'Açık turnuva yok', 'tournamentOutcome_no-tournament':'Level\'a uygun turnuva yok', tradeFailed:'Hata', tradeStopped:'Durduruldu', baseOnly:'Sadece Base', baseOnlyHint:'Oyundaki "Base only" ile aynı ilanlar',hideMine:'Benimkileri gizle',hideMineHint:'Satıcısı kendi hesaplarımızdan biri olan ilanları listeden çıkarır',onlyMine:'Sadece benim hesaplarım',onlyMineHint:'Yalnız satıcısı kendi hesaplarımızdan biri olan ilanları gösterir. Yanındaki oktan hangi hesapların görüneceğini seç (seçim yoksa hepsi).',mineAccounts:'Hesap', basePctMax:'Base % ≤', basePctHint:'Salary\'nin base\'den yüzde farkı. Negatif = base\'in altında', activityAllServices:'Tüm servisler', activityServiceFilter:'Servis',
    tradeRunning:'Taranıyor', completed:'Tamamlandı', idle:'Bekliyor', signConfirm:'Bu oyuncu satın alınsın mı?', removeConfirm:'Hesap silinsin mi?', autoPlayStopped:'Auto Play durduruldu', salaryCapWarning:'Takım maaş sınırını aştığı için Quick Play otomatik olarak durduruldu.',
    mainAccount:'Ana Hesap', makeMain:'Ana Yap', level:'LV', exp:'EXP', tk:'TK', apk:'APK', tix:'TIX', apkContribution:'APK Katkı', tixContribution:'TIX Katkı', lastUpdate:'Son güncelleme',
    roles:'Roller', addRole:'Rol Ekle', trackedTeams:'Takip Edilen Takımlar', trackedOnly:'Sadece takip edilenler', hideReady:'Aktifleştirilebilenleri çıkar', hideReadyHint:'Yıldızından yüksek en az bir kartı olan (aktifleştirilince kesin yükselecek) oyuncuları listeden ve "gerekli" sayısından çıkarır. Kartlarının hepsi kendi yıldızında ya da altındaysa oyuncu listede kalır. Kapatınca geri gelir.', hiddenReadyN:'{n} aktifleştirilebilir gizli', teamDevelopment:'Takım Gelişimi', players:'Oyuncular', stars:'Yıldız', progress:'Sonraki Yıldız', ready:'Hazır', teamNeeded:'Takım için gerekli', raisesTeam:'Takımı yükseltir', inactive:'Pasif', scannerWaiting:'Ana hesap seç', resetCards:'Kart Verisini Sıfırla', resetCardsConfirm:'Taranan kart verileri, oyuncu rol eşleşmeleri ve takip edilen takımlar silinsin mi? Rol isimleri korunur.', scanningCards:'Taranıyor…', cardTeamsTab:'Takımlar', cardPlayersTab:'Oyuncu Listesi', hiddenRoledTitle:'Listede olmayan ama rolü olan oyuncular', hiddenRoledHint:'Bu oyuncular son kart taramasında görünmedi (kart yok ya da eski kayıt), ama rolleri hâlâ geçerli: Auto Trade onlara rollerine göre davranır. Gerekmeyen rolü kaldır.', hiddenNoCard:'Kart kaydı yok', hiddenLastSeen:'Son görülme', removeAllRoles:'Rolleri kaldır', cardActivateTab:'Aktive Et', cardSynthesisTab:'Sentez', filterTeams:'Takım', filterStars:'Yıldız', filterRoles:'Rol', searchName:'İsim ara', rating:'Rating', cardCount:'Kart Sayısı', chooseColor:'Renk',
    secretKnown:'Secret · fiyatından', secretUnknown:'Secret · bilinmiyor', secretHint:'Oyun Secret oyuncunun yalnızca fiyatını gösteriyor; fiyat o günkü değeriyle oyuncuyu belirliyor. Alınınca oyun adını açıklar.', openSelectedScouts:'Seçilileri Aç', refreshSelectedScouts:'Seçilileri Yenile', closeSelectedScouts:'Seçilileri Kapat', closeAllScouts:'Tümünü Kapat', selectAll:'Tümünü seç', selected:'seçili', scoutSearch:'Oyuncu / takım ara', maxPrice:'Maks. Price', minGrade:'Min. Grade', roleFilter:'Rol', noScoutData:'Scout açılmadı', noScoutMatch:'Filtreye uyan oyuncu yok', playerDetails:'Oyuncu Detayı', scoutAccounts:'hesap', detail:'Detay', activityAccountFilter:'Hesap', activityTypeFilter:'Tür', activityAllAccounts:'Tüm hesaplar', activityAllTypes:'Tüm işlemler', activitySuccess:'Başarılı', activityErrors:'Hatalar', activityWarnings:'Uyarılar', activityNoMatch:'Filtreye uyan aktivite yok', filterRatings:'Rating', selectVisible:'Görünenleri Seç', deselectVisible:'Görünen Seçimi Kaldır', clearSelection:'Seçimi Temizle', selectedPlayers:'oyuncu seçili', visiblePlayers:'görünür', bulkRole:'Toplu Rol', addRoleSelected:'Rolü Ekle', removeRoleSelected:'Rolü Kaldır', startSelected:'Seçilileri Başlat', stopSelected:'Seçilileri Durdur', autoTradeStart:'Auto Trade Başlat', autoTradePause:'Duraklat', autoTradeContinue:'Devam Et', autoTradeStop:'Durdur', sideAccounts:'Yan Hesaplar', sideToMain:'Side → Main Rolleri', mainToSide:'Main → Side Rolleri', roomDescription:'Room Description', roomPassword:'Oda Şifresi', liveResults:'Canlı Sonuçlar', gainedPlayers:'Kazanılan Oyuncu', cardsMade:'Karta Dönüştürülen', problems:'Problemler', confirmHotkeyPause:'F8 ile Auto Trade duraklatılsın/devam ettirilsin mi?', confirmHotkeyStop:'F9 ile Auto Trade tamamen durdurulsun mu?', autoTradeReset:'İlerlemeyi Sıfırla', autoTradeResetConfirm:'Auto Trade kaydı ve ilerlemesi silinecek. Tamamlanmamış bir Scout alımı varsa önce oyun kadrosunu kontrol et. Sıfırdan başlatılsın mı?', autoTradeResumeRun:'Yarım Kalan İşlemi Sürdür' 
  },
  en: {
    lang:'en',
    market:'Market', startAll:'Start All', stopAll:'Stop All', marketApkPending:'APK verification pending · Scan Again',
    marketSubtitle:'Scan My Listings for every account', marketOpenAll:'Open All', marketCloseAll:'Close All', marketOpenSelected:'Open Selected', marketCloseSelected:'Close Selected', marketScan:'Scan', marketRescan:'Scan Again', marketClaim:'Claim Sales', marketSold:'Sold', marketListed:'Listed', marketExpired:'Expired Stock', marketSalePrice:'Listing price', marketScanning:'Scanning', marketClaiming:'Claiming', marketOpen:'Open', marketClosed:'Closed',
    autoTradeSubtitle:'Accounts, routing and live results', autoTradeChooseMain:'Select on Accounts page', autoTradeSortedByTk:'Ordered by saved TK balance', autoTradePriceHint:'Independent of roles', autoTradeNoSides:'No Side accounts added.', autoTradeRules:'Player rules', autoTradeRuleHint:'Scout buys all roles; selections below control transfers', autoTradePriceHelp:'Scout players at or below this price go to Main and become cards. Role selections have no price cap.', autoTradeCardDest:'Convert to cards on Main', autoTradeOptional:'Optional selection', autoTradeRoom:'Trade room', autoTradeRoomHint:'Used during transfer', autoTradeLive:'Live progress', autoTradePhase:'Phase', autoTradeNoRun:'Auto Trade has not started.', autoTradeSystem:'System', autoTradeVerifiedEvents:'verified events', autoTradeNoRoles:'No roles available', autoTradeConflicts:'Conflicting activity:', autoTradeStopConflicts:'Stop these activities and start Auto Trade?', autoTradeTkEstimate:'Calculated from verified transfer prices; updated on the next login.', autoTradeRoleConflict:'The same role cannot be selected in both transfer directions.', autoTradeResumeSide:'Continue this Side', autoTradeDeferred:'Deferred accounts', autoTradeVerifyPending:'Verify Pending Trade', 
    home:'Home', apTabAccounts:'Accounts', apTabPk:'Match counts', activitySearch:'Search the logs…', activitySearchAll:'Search all days', activityLive:'Live (latest 500)', activityShowing:'Showing:', activityFolder:'Log folder', activityExport:'Save error report', activityExported:'Error report saved', gpStop:'Stop all automations', gpResume:'Resume automations', gpHint:'Stops Auto Play, Auto Trade, Auto Buy, Tower, PVP, Market and Synthesis; resuming starts the same ones again (e.g. before the 15:00 tournament).', gpAsk:'Stop every running automation?', gpYes:'Stop', gpBanner:'All automations are stopped', gameDown:'The game is not reachable right now · automations are waiting and continue by themselves when it is back (checked every 2 minutes with one connection)', gameDownNext:'next check', gameRetry:'Try again now', gameStillDown:'The game is still not reachable', goAnesthesia:'Go to Anesthesia', apInjured:'Injured player', injuredTitle:'Auto Play stopped: injured player',abMissedTitle:'Auto Buy: player found but not bought',abMissedHint:'No account could buy it; the list is on the Auto Buy page under “Not bought”.',abMissedGo:'Go to Auto Buy', injuredText:'These accounts have an injured player in the starting five; no healthy bench player can take the place and it could not be healed. No match can be played with an injured player, so Auto Play stopped on these accounts. Heal on Bag → Anesthesia or put a healthy player in the starting five, then start Auto Play again.', abMatches:'Auto Buy matches', abMatchesShort:'Meets conditions', abMatchHint:'Meets every condition on the Auto Buy list (Auto Buy buys it while running)', abWatch:'Watched', abNear:'Watched · salary matched', abNearHint:'On the Auto Buy list and the salary condition matched; only the price (or currency) does not', watchOnly:'Watched', watchOnlyHint:'Only listings of players on the Auto Buy watch list (matching or not)', abWatchHint:'On the Auto Buy list but does not meet the conditions', abTags:'Tags', abTagAll:'All listings', thRoles:'Roles', thAllRoles:'All roles', thNoRole:'No role', abNone:'Not watched', thPlayer:'Player', thMin:'min', thMax:'max', towerPage:'Tower', towerStopped:'Tower stopped', towerSalaryCap:'Tower was stopped on this account because the team is over the salary cap.', pvpPage:'PVP Arena', dailyPage:'Daily', officePage:'Office', bagPage:'Bag', hunterPage:'Scout Hunter', customerPage:'Customers', navBought:'Players bought (in the table)', tkPage:'TK / APK Transfer', valuePredictPage:'Value Prediction', navRunning:'Accounts running Auto Play', navSold:'Sales waiting to be claimed', navErrors:'Errors since you last opened Activity', commandCenter:'Daily Summary', apFilter:'Account filter', apAll:'All', apRunning:'Running', apStopped:'Stopped', apProblem:'Problems', apSearch:'Search accounts…', apSelected:'{n} account(s) selected', apClear:'Clear selection', apVs:'vs', apOpponent:'Opponent of the last Quick Play match', apOwnOpponent:'The opponent is one of your accounts — should not happen', apHint:'Select rows for bulk actions. With nothing selected, Collect rewards works on the accounts ticked in the Daily column.', apNone:'No account in this filter.', socialPage:'Social', socialBadge:'{r} friend request(s) · {u} unread message(s)', autoBuyPage:'Auto Buy', navAutomation:'Automation', navPlayers:'Players & Team', navMarket:'Market', navApp:'App', guide:'Guide', guideHint:'Explains in plain words what every page and button does.', guideOpen:'Open the guide', accounts:'Accounts', autoplay:'Auto Play', autoTrade:'Auto Trade', cardFactoryPage:'Card Factory', scout:'Scout', trade:'Trading Hall', cards:'Cards', activity:'Activity', licensesPanel:'Licenses', settings:'Settings',
    addAccount:'Add Account', newRole:'Role', edit:'Edit', delete:'Delete', start:'Start', stop:'Stop', status:'Status', account:'Account', login:'Email / username', password:'Password', name:'Name', save:'Save', cancel:'Cancel', close:'Close', refresh:'Refresh', reset:'Reset',
    stopped:'Stopped', running:'Running', preparing:'Preparing', error:'Error', next:'Next', browser:'Browser', visible:'Visible', hidden:'Hidden', showBrowser:'Show', pkHint:'Rewarded PK matches left today / daily limit (the game\'s rule since 2026-11-05, resets at 19:00 TR). When it is used up Quick Play waits for the reset.', pkOut:'account(s) used up', dwIdleHint:'When ticked, the Daily Reward is collected when its timer ends on accounts without Auto Play too. If another service uses that account, its connection is used, nobody is signed out.', dailyReward:'Daily Reward', rewardChecking:'Checking', rewardClaiming:'Claiming', rewardDeferred:'Waiting', rewardUnknown:'Unknown', rewardResetWait:'Reset at 19:00 TR', rewardCompleted:'6/6 complete', dailyRoutine:'Daily', equipment:'Equipment', playersPage:'Players', draftPage:'Draft', modifiedTeam:'Modified', teamOriginal:'original', teamNone:'No team (No Team)', teamAssignHint:'Give a team or take the player out of its team. Auto Trade uses it; on this page the player is listed under Modified.', tasksColumn:'Tasks', tasksDaily:'Daily', tasksAlliance:'Alliance', tasksNotStarted:'Not started', tasksReadyShort:'waiting', tasksReadyHint:'Finished but not yet claimed task rewards · claimed within 10 minutes while Auto Play runs (or Collect rewards)', tasksUpdated:'Updated', tasksRefresh:'Refresh tasks', tasksRefreshing:'Refreshing…', claimRewards:'Collect rewards', claimingRewards:'Collecting…', claimRewardsHint:'Claims finished daily task rewards and mail rewards (selected accounts, or those ticked in the Daily column). While Auto Play runs this also happens every 10 minutes.', dailyRoutineHint:'When Auto Play starts after 19:10, or at 19:12 while it runs, it first does Daily Signin, 600-Day Sign In, the daily tasks and 1 Friendly Match', dailyDone:'Done today', dailyPending:'19:12 / when Auto Play starts', dailyFailed:'Incomplete', dailyPhase:'Daily routine', secretPhase:'Secret Arena next', apDoneToday:'Done for today', helperPhase:'Group Match help',
    attempts:'Attempts', roster:'Roster', callback:'Call Back', refreshScout:'Refresh Scout', closeScout:'Close Scout', price:'Price', listingNameHint:'Name (several with commas: a, b)', team:'Team', position:'Position', grade:'Grade', card:'Card', buy:'Sign', signed:'Signed', openScout:'Open Scout', chooseAccount:'Choose account', scoutClosed:'Scout closed',
    tradeAccount:'Trade Account', configure:'Configure', stopAtPrice:'Stop at price', scanCurrency:'Scan Currency', refreshHall:'Refresh Trading Hall', thAuto:'Auto scan', thAutoHint:'The Trading Hall is scanned again by itself this long after the previous scan ended. It waits while you are working on the page.', thUnit_sec:'Seconds', thUnit_min:'Minutes', thUnit_hour:'Hours', thAutoNext:'Next scan', thAutoHeld:'Auto scan on hold · you are working on this page', seller:'Seller', salary:'Salary', base:'Base', value:'Value', currency:'Currency', presets:'Presets', filters:'Filters', addPreset:'Add preset', managePresets:'Manage', noRows:'No results', listings:'listings', page:'page',
    language:'Language', general:'General', theme:'Appearance', themeDark:'Dark mode', themeLight:'Light mode', auto:'Auto', turkish:'Türkçe', english:'English', dataFolder:'Data folder', debugBrowser:'Open Auto Play browser visibly',
    cardsEmpty:'No card data.', cardScanLater:'Choose the Main Account and press Refresh to scan Star Cards.',
    clear:'Clear', schedule:'Schedule', at:'At', prepare:'Prepare', minutes:'min', seconds:'sec', all:'All',
    dashboardAccounts:'Accounts', dashboardRunning:'Active Auto Play', dashboardScout:'Open Scouts', dashboardTrade:'Trading Hall', usableApk:'Usable APK', usableTix:'Usable TIX', usableHint:'Movable / total. The left number leaves out accounts with less than 20 APK (TIX): those cannot be sent to main.', mkRemove:'Take off market', mkGroupError:'Error', mkGroupWorking:'working', mkGroupDone:'done', mkGroupClaimed:'Claimed', mkRemoveFire:'Take off and fire', mkRemoveHint:'The selected players come off the market back to the roster', mkFireHint:'The selected players come off the market and are fired from the team (cannot be undone)', mkFireTitle:'Players will be fired', mkFireAsk:'These players will be taken off the market and fired from the team (the game\'s FIRE). This cannot be undone. Are you sure?', mkFireYes:'Yes, fire', cancel2:'Cancel', marketKind:'Kind', marketKind_recent:'Was on sale', marketKind_stock:'Stock', marketKind_onSale:'On sale', marketKind_owned:'In roster', marketProgressRelist:'Listing on the market', marketProgressClaim:'Claiming sales', marketProgressScan:'Scanning', mainBadge:'MAIN', browserOpenShort:'Open', browserClosedShort:'Closed', playerMarket:'Player Market', scheduleTask:'Task', scheduleNoTask:'Task not found.', scheduleMode:'Mode', scheduleParallel:'Parallel', scheduleStaggered:'One by one', scheduleDelay:'Delay', 'builtin_tournament-register':'Tournament registration', 'builtin_market-claim':'Market: claim sales', 'builtin_market-relist':'Market: relist yesterday’s listings', 'builtin_pvp-arena':'PVP Arena (until attempts run out)', builtin_goup:'Go-up (until attempts run out)', pmRoleSellable:'Sellable', pmRoleStock:'Stock', pmRoleCard:'Card', pmSortName:'Player name', pmSortBaseNear:'Closest to base', pmSortBaseFar:'Farthest from base', pmSortUp:'Biggest rise', pmSortDown:'Biggest drop', pmSortLargest:'Largest change', pmList:'Player List', pmAccount:'Player Market account', pmAccountName:'Account name', pmLogin:'Login', pmPasswordChange:'Enter to change the password', pmPassword:'Password', pmSaveAccount:'Save account', pmStartScan:'Start scan', pmScanning:'Scanning players…', pmPage:'Page', pmPlayer:'Player', pmSearch:'Search player...', pmAllRoles:'All roles', pmAllPositions:'All positions', pmAllRatings:'All ratings', pmNearBase:'Within % of base', pmColPlayer:'Player', pmColDiff:'Gap', pmColChange:'Change', pmColRole:'Role', pmNoRole:'No role', marketSubtitleNew:'Scan and claim sales, relist expired players · without a browser', marketTabSales:'Sales', marketTabRelist:'Relist', marketTabListings:'Listings · Relist', marketTabCount:'Count', marketExpiredTitle:'Expired', marketListedTitle:'Listed (waiting to sell) · enter a new price and tick it to change the price', marketNoRows:'Nothing scanned yet · pick accounts and press Scan.', marketScanSelected:'Scan selected', marketClaimSelected:'Claim sales of selected', marketClaimSoldOnly:'Claim only accounts with sales', marketClaimSoldOnlyHint:'Enters only the accounts where the last scan found sales; the others are not scanned again.', marketColListed:'Listed', marketColSold:'Sold', marketColExpired:'Expired', marketLastScan:'Last scan', marketSoldTitle:'Sold (waiting to be claimed)', marketNoSold:'No sales to claim.', marketLoadExpired:'Load listings (expired + listed)', marketRelistSelected:'List selected / update price', marketParallel:'Accounts at once', marketParallelHint:'How many accounts relist at the same time. The last value is remembered.', marketScanParallelHint:'How many accounts are scanned and claimed at the same time. "All" does every selected account together. The last value is remembered.', marketParallelAll:'All', marketRelistReport:'Last relist', marketRelistListed:'listed', marketRelistOwned:'already in roster', marketRelistFailed:'failed', marketRelistRemovedNotListed:'removed but not listed (in roster)', marketOldPrice:'Old price', marketNewPrice:'New price', marketExpiredCount:'expired player(s)', marketRelistEmpty:'Pick accounts and press "Scan selected".', marketInvalidPrice:'Invalid price', marketRelist_ready:'Ready', marketRelist_queued:'Queued', marketRelist_removing:'Removing', marketRelist_listing:'Listing', marketRelist_listed:'Listed', marketRelist_owned:'Already in roster', marketRelist_failed:'Failed', marketRelist_removedNotListed:'Removed, not listed', marketRelist_stopped:'Stopped', dragToReorder:'Drag to reorder (or use ↑/↓)', scheduleTaskHelp:'At the set time, tasks running on the selected accounts are stopped, the preparation minutes pass, the task runs, then the stopped tasks start again.', tournament:'Tournament', tournamentSubtitle:'Registers the selected accounts to tournaments for their level · waits for the next registration when today\'s tournament ends', tournamentStart:'Join Tournaments', tournamentReload:'Reload list', tournamentDetail:'Current step', tournamentJoined:'Joined this run', tournamentList:'Tournaments', tournamentPlayers:'Players', tournamentStarts:'Starts (TR)', tournamentOurAccounts:'Our accounts', tournamentFull:'Full', tournament_queued:'Queued', tournament_login:'Signing in', tournament_ready:'Ready', tournament_registering:'Registering', tournament_waiting:'Waiting', tournament_done:'Done', tournament_error:'Error', tournament_stopped:'Stopped', tournamentReport:'Last run report', tnColTotal:'Total accounts', tnColAlready:'Already in all', tnColRegistered:'Registered', tnColFull:'Tournament full', tnColLevel:'Level too low', tnColOther:'Other', tnColOtherHint:'Error, refused by the game, timed out, stopped or no open tournament', tnByTournament:'Tournaments joined', tnPopAccounts:'{n} account(s)', tnClickHint:'Click a number to see the accounts', tournamentSourceManual:'Started manually', tournamentSourceSchedule:'From schedule', tournamentReportOk:'Registered', tournamentOutcome_registered:'Registered', tournamentReportNotOk:'Not registered', tournamentOutcome_already:'Already registered', tournamentOutcome_full:'Tournament full', tournamentOutcome_refused:'Refused by the game', tournamentOutcome_error:'Error', tournamentOutcome_timeout:'Timed out', tournamentOutcome_stopped:'Stopped', tournamentOutcome_nothing:'No open tournament', 'tournamentOutcome_no-tournament':'No tournament for this level', tradeFailed:'Failed', tradeStopped:'Stopped', baseOnly:'Base only', baseOnlyHint:'Same listings as the game\'s "Base only" switch',hideMine:'Hide mine',hideMineHint:'Hides listings whose seller is one of our own accounts',onlyMine:'Only my accounts',onlyMineHint:'Shows only the listings whose seller is one of our own accounts. Pick with the arrow next to it which accounts are shown (none picked = all).',mineAccounts:'Account', basePctMax:'Base % ≤', basePctHint:'Salary vs base in percent. Negative = below base', activityAllServices:'All services', activityServiceFilter:'Service',
    tradeRunning:'Scanning', completed:'Completed', idle:'Idle', signConfirm:'Sign this player?', removeConfirm:'Remove account?', autoPlayStopped:'Auto Play stopped', salaryCapWarning:'Quick Play was stopped automatically because the team is over the salary cap.',
    mainAccount:'Main Account', makeMain:'Make Main', level:'LV', exp:'EXP', tk:'TK', apk:'APK', tix:'TIX', apkContribution:'APK Contribution', tixContribution:'TIX Contribution', lastUpdate:'Last update',
    roles:'Roles', addRole:'Add Role', trackedTeams:'Tracked Teams', trackedOnly:'Tracked only', hideReady:'Hide activatable', hideReadyHint:'Takes players that have at least one card above their stars (they surely rise when activated) off the list and the "needed" count. A player whose cards are all at or below its stars stays. Turn it off to show them again.', hiddenReadyN:'{n} activatable hidden', teamDevelopment:'Team Development', players:'Players', stars:'Stars', progress:'Next Star', ready:'Ready', teamNeeded:'Needed for team', raisesTeam:'Raises team', inactive:'Inactive', scannerWaiting:'Choose Main Account', resetCards:'Reset Card Data', resetCardsConfirm:'Delete scanned card data, player-role assignments and tracked teams? Role definitions will be kept.', scanningCards:'Scanning…', cardTeamsTab:'Teams', cardPlayersTab:'Player List', hiddenRoledTitle:'Players with a role that are not in the list', hiddenRoledHint:'These players were not in the last card scan (no card, or an old record), but their roles still count: Auto Trade treats them by their roles. Remove a role that is not needed.', hiddenNoCard:'No card record', hiddenLastSeen:'Last seen', removeAllRoles:'Remove roles', cardActivateTab:'Activate', cardSynthesisTab:'Synthesis', filterTeams:'Team', filterStars:'Stars', filterRoles:'Role', searchName:'Search name', rating:'Rating', cardCount:'Card Count', chooseColor:'Color',
    secretKnown:'Secret · by its price', secretUnknown:'Secret · unknown', secretHint:'The game shows only the price of a secret player; with the values of the day that price names the player. The game reveals it once signed.', openSelectedScouts:'Open Selected', refreshSelectedScouts:'Refresh Selected', closeSelectedScouts:'Close Selected', closeAllScouts:'Close All', selectAll:'Select all', selected:'selected', scoutSearch:'Search player / team', maxPrice:'Max Price', minGrade:'Min Grade', roleFilter:'Role', noScoutData:'Scout not opened', noScoutMatch:'No players match the filters', playerDetails:'Player Details', scoutAccounts:'accounts', detail:'Details', activityAccountFilter:'Account', activityTypeFilter:'Type', activityAllAccounts:'All accounts', activityAllTypes:'All activity', activitySuccess:'Successful', activityErrors:'Errors', activityWarnings:'Warnings', activityNoMatch:'No activity matches the filters', filterRatings:'Rating', selectVisible:'Select Visible', deselectVisible:'Deselect Visible', clearSelection:'Clear Selection', selectedPlayers:'players selected', visiblePlayers:'visible', bulkRole:'Bulk Role', addRoleSelected:'Add Role', removeRoleSelected:'Remove Role', startSelected:'Start Selected', stopSelected:'Stop Selected', autoTradeStart:'Start Auto Trade', autoTradePause:'Pause', autoTradeContinue:'Continue', autoTradeStop:'Stop', sideAccounts:'Side Accounts', sideToMain:'Side → Main Roles', mainToSide:'Main → Side Roles', roomDescription:'Room Description', roomPassword:'Room Password', liveResults:'Live Results', gainedPlayers:'Players Gained', cardsMade:'Converted to Cards', problems:'Problems', confirmHotkeyPause:'Pause/resume Auto Trade with F8?', confirmHotkeyStop:'Stop Auto Trade completely with F9?', autoTradeReset:'Reset Progress', autoTradeResetConfirm:'Auto Trade progress and history will be cleared. Check the game roster first if a Scout purchase was interrupted. Start over?', autoTradeResumeRun:'Resume Interrupted Run' 
  },
  get fil() { return filOf(this.en); }
};


// Short texts for service status and Activity entries, keyed by the code the
// main process sends with its English fallback message.
const MSG = {
  tr: {
    'th.start':'Tarama başladı · {currency} · fiyat limiti {stop}',
    'th.listingsListed':'Pazarda {total} ilan var ({pages} sayfa)',
    'th.baseListed':'Base ilanlar okunuyor ({total} ilan)',
    'th.progress':'%{pct} · {count} ilan · ~{eta} sn kaldı',
    'th.retry':'Sayfa {page} alınamadı, tekrar deneniyor ({attempt}/{max})',
    'th.priceStop':'{price} fiyat limitine ulaşıldı, kalan sayfalar atlandı',
    'th.listingsDone':'İlanlar okundu · {count} ilan · {seconds} sn',
    'th.baseDone':'Base oyuncular işaretlendi · {count} ilan',
    'th.baseFailed':'Base oyuncular işaretlenemedi, bu taramada "Base only" kullanılamaz',
    'th.done':'Tarama bitti · {count} ilan · {base} base · {seconds} sn',
    'th.stopped':'Tarama durduruldu · {count} ilan saklandı',
    'th.autoRefreshed':'Trading Hall oto tarandı · {count} ilan',
    'th.failed':'Tarama hata verdi: {error}',
    'th.stopRequested':'Durdurma istendi',
    'th.connecting':'Pazara bağlanılıyor',
    'th.runListings':'İlanlar okunuyor · {page}/{total} sayfa · {count} ilan',
    'th.runBase':'Base oyuncular işaretleniyor · {page}/{total} sayfa',
    'th.eta':'~{eta} sn kaldı',
    'th.priceStopShort':'fiyat limitinde durdu',
    'st.updated':'Bakiye güncellendi · {changes}',
    'st.levelUp':'Seviye atladı · LV {from} → {to}',
    'su.start':'{count} hesap oluşturuluyor · {prefix}… · aynı anda {parallel}', 'su.resume':'Hesap oluşturma sürüyor · {prefix} · {n} hesap kaldı', 'su.done':'{n} hesap oluşturuldu', 'su.stopped':'Hesap oluşturma durduruldu · {n} hesap oluşturuldu', 'su.teamInjured':'{name}: sunulan bütün kadrolarda sakat oyuncu vardı · en az sakatlı olan seçildi ({players})', 'su.runStopped':'Hesap oluşturma yarıda kaldı · {n}/{total} hesap açıldı · sebep: {error}', 'su.failed':'{name} oluşturulamadı: {error}', 'su.taken':'{name} oyunda alınmış · sonraki numara', 'su.registered':'{name} kaydoldu · {email}', 'su.team':'{name} takımı kuruldu · X oyuncu {x}', 'su.lineupFixed':'{name}: {slots} pozisyonu boştu · ilk beş dağıtıldı ({lineup})', 'su.lineupFailed':'{name}: boş {slots} pozisyonu doldurulamadı', 'su.logoFailed':'{name} logosu ayarlanamadı', 'su.startFailed':'{name} Auto Play başlatılamadı: {error}',
    'st.unverified':'APK/TIX okunamadı, eski değer korundu (APK {apk} · TIX {tix})',
    'mk.opening':'Satışlar kontrol ediliyor',
    'mk.collecting':'{count} satış toplanıyor',
    'mk.returning':'Bakiyeyi okumak için Stadium\'a dönülüyor',
    'mk.verified':'Bakiye doğrulandı · APK {apk} · TIX {tix}',
    'tn.login':'Giriş yapılıyor',
    'tn.registered':'Kaydoldu: {name} · {start}',
    'tn.full':'{name} doldu',
    'tn.refused':'{name} kaydı reddedildi: {message}',
    'tn.started':'Turnuva kaydı başladı · {count} hesap',
    'tn.listed':'{count} turnuva bulundu · {open} kayıt açık · {playing} oynanıyor',
    'tn.prepFailed':'Hazırlanamadı: {error}',
    'tn.noTournament':'Lv {level} için turnuva yok',
    'tn.waitLookOn':'Bekleniyor · {name} oynanıyor',
    'tn.waitBlank':'Bekleniyor · {type} bitti, yeni kayıt birazdan açılır',
    'tn.gaveUp':'3 saat beklendi, kayıt açılmadı',
    'tn.listFailed':'Turnuva listesi okunamadı, tekrar denenecek',
    'tn.finished':'Turnuva kaydı bitti · {joined} yeni kayıt',
    'tn.stopped':'Turnuva kaydı durduruldu',
    'tn.failed':'Turnuva kaydı hata verdi: {error}',
    'tstep.queued':'Sırada',
    'tstep.login':'Giriş yapılıyor',
    'tstep.ready':'Hazır · Lv {level}',
    'tstep.registering':'Kayıt olunuyor: {name}',
    'tstep.waitLookOn':'{name} oynanıyor · bitince kayıt olunacak',
    'tstep.waitBlank':'{type} bitti · yeni kayıt bekleniyor',
    'tstep.error':'{error}',
    'trun.reading':'Turnuvalar okunuyor',
    'trun.waiting':'{count} hesap bugünün turnuvasının bitmesini bekliyor',
    'trun.registering':'{count} hesap kayıt oluyor',
    'trun.done':'Bitti · {joined} yeni kayıt · {seconds} sn',
    'trun.stopped':'Durduruldu',
    'trun.error':'Hata: {error}',
    'sc.stopped':'{schedule}: {task} durduruldu, görev bitince tekrar başlayacak',
    'sc.preparing':'{schedule}: {minutes} dk hazırlık · {count} hesap',
    'sc.started':'{schedule}: başladı · {count} hesap',
    'sc.completed':'{schedule}: tamamlandı',
    'sc.cancelled':'{schedule}: iptal edildi',
    'sc.failed':'{schedule}: hata · {error}',
    'sc.restarted':'{schedule}: {task} tekrar başlatıldı',
    'sc.restartFailed':'{schedule}: {task} tekrar başlatılamadı · {error}',
    'sc.interrupted':'{schedule}: uygulama kapandığı için yarıda kaldı',
    'sc.autoplayDisabled':'{schedule}: Auto Play artık zamanlanmıyor, bu zamanlama kapatıldı',
    'sch.interrupted':'Yarıda kaldı (uygulama kapandı)',
    'sch.disabled':'Kapatıldı',
    'mk.relistRecentPicked':'Dünkü {count} ilan tekrar listelenecek · {skipped} eski expired stokta kalıyor',
    'mk.relistNothingRecent':'Son 19:10\'da süresi dolan ilan yok · listelenecek bir şey yok',
    'mkprog.current':'Ekleniyor: {name}',
    'mkprog.left':'{left} oyuncu kaldı',
    'cd.started':'Kart taraması başladı',
    'cd.done':'Kart taraması bitti · {teams} takım · {players} oyuncu · {noTeam} No Team · {cards} kart · {seconds} sn',
    'cd.migrated':'{count} oyuncunun rolü yeni oyuncu kimliğine taşındı',
    'cd.customCleared':'Elle verilen takımlar kaldırıldı · {count} oyuncu oyundaki kendi takımına döndü · roller korundu',
    'cd.failed':'Kart taraması hata verdi: {error}',
    'cdstep.login':'Oturum alınıyor',
    'cdstep.teams':'Takımlar okunuyor',
    'cdstep.inventory':'Kart envanteri okunuyor',
    'cdstep.rosters':'Takım kadroları okunuyor · {done}/{total}',
    'cdstep.done':'{players} oyuncu · {noTeam} No Team · {cards} kart',
    'cdstep.error':'Hata: {error}',
    'sch.waiting':'Saatini bekliyor',
    'sch.stopping':'{count} görev durduruluyor',
    'sch.preparing':'Hazırlanıyor · {time} başlar',
    'sch.gate':'Bekleniyor (ör. PVP arenasının açılması) · Auto Play çalışmaya devam ediyor',
    'sch.running':'Çalışıyor',
    'sch.restoring':'{count} görev tekrar başlatılıyor',
    'sch.completed':'Tamamlandı',
    'sch.cancelled':'İptal edildi',
    'sch.failed':'Hata ile bitti',
    'report.ok':'kaydoldu',
    'report.not':'kaydolmadı',
    'mk.failed':'Pazar hatası: {error}',
    'mk.scanned':'Pazar tarandı · {listed} listed · {sold} sold · {expired} expired',
    'mk.jobStart':'Pazar {kind} başladı · {count} hesap',
    'nr.tunnelDown':"{name}: tünel kapandı ({error}) · yeniden açılıyor",'nr.prepared':"{name}: proxy kuruldu ve çalışıyor",'nr.newLogins':"Son 1 saatte yeni giriş: {total} · ev IP {home}{servers}",'gs.httpRetry':'Giriş oyundan cevap alamadı · son 1 dakikada {count} kez · tekrar deneniyor ({error})','ap.ipLimit':'Quick Play oyunun IP sınırına takıldı: {reason}','ap.pkQueue':'PK yeri bekleniyor · sırada {pos}.','ap.pkDone':'Günlük maç sayısı doldu ({played}/{count}) · 19:00\'da yenilenir','gs.reSigned':'Oyun {count} hesabın oturumunu kapatmıştı · yeniden giriş yaptılar','gs.sessionsDropped':'Oyun {count} hesabın oturumunu kapatmış · bir iş gerektiğinde yeniden giriş yapacaklar','gs.tsClick':'Cloudflare doğrulaması tıklama istiyor · öne gelen Chrome penceresinde kutuyu işaretle','gs.tsError':'Cloudflare doğrulaması (Chrome) hata verdi ({error})',
    'mk.jobDone':'Pazar {kind} bitti · {done}/{total} hesap · {failed} hata · {stopped} durduruldu · {sec} sn',
    'mk.claimed':'Satış toplandı · {name} · +{payout} {currency} (kesinti {fee})',
    'mk.claimFailed':'Satış toplanamadı · {name} · {message}',
    'mk.claimDone':'Toplama bitti · {claimed}/{total} satış · +{apk} APK · +{tix} TIX · bakiye APK {balanceApk} · TIX {balanceTix}',
    'rs.bought':"{n} alındı",
    'rs.signed':"{n} imzalandı",
    'rs.listed':"{n} listelendi",
    'rs.converted':"{n} karta çevrildi",
    'rs.toSide':"{n} yan hesaba verildi",
    'rs.fired':"{n} kovuldu",
    'rs.refreshed':"{n} Scout yenileme",
    'rs.itemUsed':"{n} geri çağırma eşyası kullanıldı",
    'rs.secret':"{n} tanesi secret",
    "sh.boughtSecret":"{player} secret oyuncuydu",
    'rs.befriended':"{n} arkadaşlık kuruldu",
    'rs.unfriended':"{n} arkadaşlık geri silindi",
    'rs.waiting':"{n} pencere bekliyor",
    'rs.relisted':"{n} yeniden listelendi",
    'rs.claimed':"{n} satış toplandı",
    'rs.replaced':"{n} sakat oyuncu değiştirildi",
    'rs.injuredFired':"{n} sakat oyuncu kovuldu",
    'rs.friendsAdded':"{n} arkadaş eklendi",
    'rs.joined':"{n} odaya girildi",
    'rs.picked':"{n} oyuncu seçildi",
    'rs.carded':"{n} karta çevrildi",
    'rs.toMain':"{n} Main'e verildi",
    'rs.synthesized':"{n} sentezlendi",
    'rs.rooms':"{n} oda bitti",
    'rs.pooled':"{n} havuz dolduruldu",
    'rs.opened':"{n} hesap açıldı",
    'rs.traded':"{n} takas edildi",
    'rs.callbacks':"{n} Scout geri çağrıldı",
    'rs.turns':"{n} hesap sırası",
    'rs.tempFriends':"{n} geçici arkadaşlık",
    'rs.cardsMade':"{n} kart yapıldı",
    'rs.shuffled':"{n} yetenek karıştırma",
    'rs.learned':"{n} yetenek öğrenildi",
    'rs.rounds':"{n} tur",
    'rs.cheers':"{n} tezahürat gönderildi",
    'rs.cardsOpened':"{n} kart açıldı",
    'rs.itemsUsed':"{n} eşya kullanıldı",
    'rs.toSpender':"{n} Harcayıcı'ya verildi",
    'rs.parked':"{n} kendi kopyası park edildi",
    'rs.retried':"{n} imza tekrar denendi (bağlantı)",
    'rs.recovered':"{n} cevap gelmedi ama imzalanmıştı",
    'rs.restored':"{n} geri alındı",
    'rs.fillerTaken':"{n} dolgu oyuncu alındı",
    'rs.healedLineups':"{n} kadro sakatlardan temizlendi",
    'rs.injBlocked':"{n} hesap sakatlık yüzünden bekledi",
    'rs.kicked':"{n} oturum devralındı",
    'rs.stoneShort':"{n} iş taş bitene kadar sürdü",
    'rs.towerGivenUp':"{n} kule art arda kayıpla bırakıldı",
    'rs.arenaStopped':"{n} hesap art arda kayıpla durdu",
    'rs.cfTurnFailed':"{n} hesap turu olmadı (tekrar denendi)",
    "cf.targetReopened":"Hedef hesabın bağlantısı koptu · yeniden giriş yapıldı",
    'rs.tourWon':"{n} turnuva maçı kazanıldı",
    'rs.tourLost':"{n} turnuva maçı kaybedildi",
    'rs.healed':"{n} oyuncu Anestezi ile iyileştirildi",
    'rs.swapped':"{n} sakat oyuncu kadrodan çıkarıldı",
    'rs.restoredLineup':"{n} oyuncu kadroya döndü",
    'rs.injuredListed':"{n} sakat oyuncu listelendi",
    'rs.failed':"{n} başarısız",
    'rs.reason':"Sebep: {reason}",
    'mk.nothingToClaim':'Toplanacak satış yok',
    'mk.expiredFound':'{count} expired oyuncu listelenmeye hazır',
    'mk.relistOwned':'{name} pazardan çıkarılamadı · kadroda zaten var',
    'mk.relistRemoveFailed':'{name} pazardan çıkarılamadı · {message}',
    'mk.relisted':'{name} tekrar listelendi · {price} {currency}',
    'mk.reconnected':'Pazar bağlantısı başka bir girişle (ör. Daily Reward) düştü · yeniden bağlanıldı',
    'mk.relistSellFailed':'{name} pazardan çıktı ama listelenemedi · {message} · oyuncu kadroda',
    'mk.relistDone':'Listeleme bitti · {listed} listelendi · {owned} kadroda var · {failed} başarısız · {removedNotListed} çıktı ama listelenemedi',
    'mkstep.login':'Oturum alınıyor',
    'mkstep.scanning':'İlanlar okunuyor · {page}/{pages}',
    'mkstep.scanned':'{listed} listed · {sold} sold · {expired} expired',
    'mkstep.claiming':'Toplanıyor · {name} ({done}/{total})',
    'mkstep.claimed':'{claimed} satış toplandı · +{apk} APK · +{tix} TIX',
    'mkstep.expiredFound':'{count} expired oyuncu',
    'mkstep.relisting':'Listeleniyor · {name} ({done}/{total})',
    'mkstep.removing':'Pazardan çıkarılıyor · {name} ({done}/{total})',
    'mkstep.firing':'Çıkarılıp kovuluyor · {name} ({done}/{total})',
    'mkstep.removed':'{done}/{total} pazardan çıkarıldı',
    'mkstep.fired':'{done}/{total} çıkarılıp kovuldu',
    'mk.removed':'{name} pazardan çıkarıldı',
    'mk.fired':'{name} pazardan çıkarıldı ve kovuldu',
    'mk.removeFailed':'{name} pazardan çıkarılamadı: {error}',
    'mk.fireFailed':'{name} pazardan çıktı ama kovulamadı: {error}',
    'mkstep.relisted':'{done}/{total} oyuncu işlendi',
    'mkstep.error':'Hata: {error}',
    'mkstep.stopped':'Durduruldu',
    "dr.start":"Günlük rutin başladı",
    "dr.signIn":"Daily Signin alındı · gün {day}",
    "dr.signInAlready":"Daily Signin bugün zaten alınmış",
    "dr.signInStarted":"Daily Signin serisi başlatıldı (yeni hesap)",
    "dr.signIn600":"600-Day Sign In yapıldı · gün {day}",
    "dr.signIn600Already":"600-Day Sign In bugün zaten yapılmış",
    "dr.tasksStarted":"Günlük görevler başlatıldı · {count} görev",
    "dr.tasksAlready":"Günlük görevler zaten başlatılmış",
    "dr.fmJoined":"Friendly Match'e katılındı · kurucu {host}",
    "dr.fmJoinFailed":"{host} maçına katılınamadı: {error}",
    "dr.fmRaced":"{n} dostluk maçı katılmadan önce başkası tarafından alındı",
    "dr.fmNotStarted":"Dostluk maçı başlamadı · başka bir maç aranıyor",
    "dr.fmCreated":"Katılınabilir maç yok ({locked} şifreli) · Friendly Match kuruldu",
    "dr.fmNoOpponent":"{minutes} dk kimse katılmadı · maç iptal edildi, tekrar aranıyor",
    "dr.fmDone":"Friendly Match bitti · günlük görev tamam",
    "dr.fmCreateWait":"Maç henüz kurulamadı ({error}) · 30 sn sonra tekrar denenecek",
    "dr.signInFailed":"Daily Signin alınamadı: {error}",
    "dr.signIn600Failed":"600-Day Sign In yapılamadı: {error}",
    "dr.tasksFailed":"Günlük görevler başlatılamadı: {error}",
    "dr.friendlyFailed":"Friendly Match oynanamadı: {error}",
    "dr.failed":"Günlük rutin hatası: {error}",
    "dr.partial":"Günlük rutin eksik kaldı ({failed}) · bir sonraki Auto Play başlangıcında tekrar denenecek",
    "dr.done":"Günlük rutin bitti · Auto Play devam ediyor",
    "dr.stopped":"Günlük rutin durduruldu",
    "drstep.login":"Oturum alınıyor",
    "drstep.signIn":"Daily Signin",
    "drstep.signIn600":"600-Day Sign In",
    "drstep.tasks":"Günlük görevler",
    "drstep.fmBusy":"Önceki maç bekleniyor",
    "drstep.fmSearching":"Friendly aranıyor",
    "drstep.donate":"İttifak bağışı",
    "dr.donated":"İttifaka {amount} TK bağışlandı {alliance}",
    "dr.donateNoAlliance":"İttifakta değil · bağış yapılmadı",
    "dr.donateNoFunds":"İttifak bağışı için TK yetersiz ({tk} / {amount})",
    "dr.donateNewMember":"İttifaka yeni katıldı · bağış bir gün sonra açılır",
    "dr.donateFailed":"İttifak bağışı yapılamadı: {error}",
    "drstep.fmWaitingOpponent":"Friendly · rakip bekleniyor",
    "drstep.fmPlaying":"Friendly oynanıyor{opponent}",
    "at2.waitCards":"Ana hesapta Sentez / Aktive et çalışıyor · karta çevirme onun bitmesini bekliyor",
    "b3.scanned":"Big 3 taraması · {total} hesap · Big 3: {big3} · mevcut Super: {keep} · kurulacak Super: {create}",
    "b3.big3On":"Big 3 aktifleştirildi · {team}",
    "b3.superOn":"Super Big 3 aktifleştirildi · {players}",
    "b3.superCreated":"Super Big 3 kuruldu ve aktifleştirildi · {players}",
    "b3.setupFailed":"Big 3 kurulumu yapılamadı: {error}",
    "b3.setupDone":"Big 3 kurulumu · {ok}/{total} hesap",
    "b3.bonusMoved":"Big 3 bonusu taşındı · {points} puan → {type}",
    "b3.finished":"Big 3 antrenmanı bitti · {name} · seviye {level}",
    "b3.bonus":"Big 3 bonus puanı → {type}",
    "b3.started":"Big 3 antrenmanı başladı · {name} · 3 saat · kalan hak {left}",
    "b3.failed":"Big 3 antrenmanı: {error}",
    "b3.busy":"Big 3 antrenmanı: oyun sunucusu meşguldü, birkaç dakika sonra tekrar denendi",
    "b3.broken":"Big 3 bozuk (oyuncu kadrodan çıktı) · Big 3 sekmesinden yeniden kur: {error}",
    "b3.rebuilt":"Super Big 3 yeniden kuruldu · {from} → {players} (seviye 0)",
    "tl.found":"Turnuva seviye kontrolü · {count} kayıtlı hesabın seviyesi turnuvasını geçmiş",
    "tl.failed":"Turnuva seviye kontrolü yapılamadı: {error}",
    "tl.quitFailed":"{name}: seviyesi uymayan hesap çıkamadı · {error}",
    "tl.swapped":"{name}: {out} (Lv {outLevel}) çıktı, {in} (Lv {inLevel}) kaydoldu",
    "tl.registerFailed":"{name}: {out} çıktı ama {in} kaydolamadı · {error}",
    "tl.swapFailed":"{name}: değişim yapılamadı · {error}",
    "rs.done":"Kadrolar okundu · {accounts} hesap · {players} oyuncu · {failed} hesap okunamadı",
    "sy.maxedNoTeam":"{count} adet {stars}★ ve üstü oyuncunun kartları takımsız sayılıyor",
    "dr.gmJoined":"{leader} adlı oyuncunun Group Match partisine katılındı",
    "dr.gmJoinFailed":"{leader} partisine katılınamadı: {error}",
    "dr.gmCreated":"Katılınabilir parti yok · Group Match partisi kuruldu",
    "dr.gmFind":"Parti doldu · rakip parti aranıyor",
    "dr.gmFindFailed":"Maç aranamadı: {error}",
    "dr.gmMatched":"Group Match bulundu · maçlar oynanıyor",
    "dr.gmNoMatch":"{minutes} dk içinde maç bulunamadı · partiden çıkıldı, tekrar aranıyor",
    "dr.gmGaveUp":"Rakip takım bulunamadı · Group Match bugünlük ertelendi",
    "dr.gmHelpers":"Parti eksik kaldı · {names} katılıyor (o sırada Auto Play bekler)",
    "dr.gmOpponents":"Rakip parti yok · {names} rakip parti kuruyor (o sırada Auto Play bekler)",
    "dr.gmNoHelpers":"Rakip parti yok ve rakip parti kuracak kadar boşta Auto Play hesabı yok",
    "dr.gmHelping":"Group Match yardımı · Auto Play o sırada bekliyor",
    "dr.gmHelpDisband":"Bizim parti başka bir partiyle eşleşti · yardımcı parti dağıtıldı",
    "dr.gmHelpFailed":"Group Match yardımı yapılamadı: {error}",
    "dc.start":"Veri temizliği başladı · son {days} gün tutuluyor",
    "dc.done":"Veri temizliği bitti · {mb} MB yer açıldı ({caches} tarayıcı önbelleği, {orphans} kullanılmayan profil, {logs} eski kayıt günü)",
    "dc.failed":"Veri temizliği yapılamadı: {error}",
    "dr.gmDone":"Group Match bitti · günlük görev tamam",
    "dr.groupFailed":"Group Match oynanamadı: {error}",
    "drstep.gmSearching":"Group partisi aranıyor",
    "drstep.gmWaitMatch":"Group · maç bekleniyor",
    "drstep.gmWaitingParty":"Parti {count}/{max}",
    "drstep.gmSearchingMatch":"Parti dolu · rakip bekleniyor",
    "drstep.gmPlaying":"Group oynanıyor",
    "drstep.gmLeaving":"Partiden çıkılacak",
    "dr.gmKicked":"{name} hazır olmadı · partiden çıkarıldı",
    "dr.gmRemoved":"Partiden çıkarıldı · başka parti aranıyor",
    "dr.gmLeft":"Group Match partisinden çıkıldı",
    "dr.gmLeaderIdle":"{leader} maçı başlatmıyor · partiden çıkıldı, başka parti aranıyor",
    "df.joined":"Draft odası {slot}'a katıldı",
    "df.started":"Draft {slot} başladı · {count} katılımcı",
    "df.picked":"Draftta {player} seçildi (oda {slot})",
    "df.pickFailed":"Draft seçimi başarısız: {error}",
    "df.ended":"Draft {slot} bitti",
    "df.listed":"{name} pazara kondu · {price} {currency}",
    "df.listFailed":"{name} pazara konamadı: {error}",
    "df.fired":"{name} kovuldu",
    "df.fireNoDisc":"{names}: %5 indirimle alınmadı · kovuldu (Auto Trade fiyat listesi: indirimsizse kov)",
    "df.noPrice":"{name}: listelenecek fiyat yok · listede bırakıldı",
    "df.cardsQueued":"Drafttan {count} oyuncu Auto Trade'i bekliyor · hesap / main boşalınca karta çevrilecek",
    "df.handedAT":"Drafttan {count} oyuncu Auto Trade'e verildi · {names}",
    "df.fireQueued":"Drafttan {count} oyuncu Auto Trade'i bekliyor · hesap boşalınca kovulacak",
    "at2.draftHanded":"Drafttan {count} oyuncu bu çalışmayla main'e gidip karta çevrilecek · {names}",
    "df.fireFailed":"{name} kovulamadı: {error}",
    "df.toMain":"{names} → {main} (takas)",
    "df.carded":"Drafttan {count} oyuncu karta çevrildi · {names}",
    "df.gone":"{names} · artık bu hesapta değil (elle işlem yapılmış) · listeden çıkarıldı",
    "df.cardFailed":"Karta çevrilemedi ({names}): {error}",
    "pl.fetched":"Oyuncu listesi güncellendi · {count} oyuncu · {up} artan · {down} düşen · {base} Base'de",
    "pl.autoFetched":"11:05 oyuncu listesi alındı · {count} oyuncu · {up} artan · {down} düşen · {base} Base'de",
    "pl.failed":"Oyuncu listesi alınamadı: {error}",
    "at2.started":"Auto Trade başladı · {accounts} hesap · Main: {main}",
    "at2.continued":"Auto Trade kaldığı yerden devam ediyor",
    "at2.paused":"Auto Trade duraklatıldı",
    "at2.resumed":"Auto Trade devam ediyor",
    "at2.stopped":"Auto Trade durduruldu",
    "at2.endReached":"Bitiş saati geldi, durduruldu ({time})",
    "at2.reset":"Auto Trade ilerlemesi sıfırlandı",
    "at2.done":"Auto Trade tamamlandı · {bought} oyuncu alındı · {converted} karta çevrildi · {trades} oyuncu takaslandı",
    "at2.failed":"Auto Trade durdu: {error}",
    "at2.opened":"{name} açıldı",
    "at2.gameWait":"Oyun {sec} sn beklemeyi istiyor ({event}){error}",
    "at2.lowLevel":"{name} {min}. seviyenin altında (takas kapalı) · Auto Trade'e alınmadı",
    "by.bought":"{name} satın alındı · {price} {currency}",
    "by.bulkStarted":"Toplu alım başladı · {count} oyuncu · {account}",
    "by.bulkNoFunds":"{account} hesabında {have} {currency} var · {name} {price} {currency}: toplu alım burada duruyor",
    "by.bulkNoCard":"{name} zaten kadroda olduğu için karta çevrilmedi",
    "by.bulkDone":"Toplu alım bitti · {bought}/{total} alındı · {converted} karta çevrildi",
    "by.buyFailed":"{name} alınamadı ({price} {currency}): {error}",
    "by.listed":"{name} pazara kondu · {price} {currency}",
    "by.parked":"{name} 9.999.999 TIX ile pazara kondu (fiyat bekliyor)",
    "by.parkFailed":"{name} pazara konamadı: {error}",
    "by.sellFailed":"{name} pazara konamadı: {error}",
    "by.unlistFailed":"{name} pazardan çekilemedi: {error}",
    "by.fired":"{name} pazardan çekildi ve kovuldu",
    "by.fireFailed":"{name} kovulamadı: {error}",
    "by.converted":"{name} yıldız karta çevrildi",
    "by.convertFailed":"{name} karta çevrilemedi: {error}",
    "ab.start":"Auto Buy başladı · {rows} oyuncu · {accounts} hesap",
    "ab.pausedTask":"{task} Auto Buy için durduruldu",
    "ab.resumedTask":"{task} yeniden başlatıldı",
    "ab.resumeFailed":"{task} yeniden başlatılamadı: {error}",
    "ab.stopped":"Auto Buy durduruldu",
    "ab.failed":"Auto Buy durdu: {error}",
    "ab.noFunds":"Auto Buy durdu · hesapların {currency} miktarı yetersiz",
    "ab.offline":"Oyuna bağlanılamıyor ({error}) · 2 dakikada bir yeniden deneniyor, Auto Buy durmadı",
    "ab.online":"Oyun bağlantısı geri geldi · Auto Buy devam ediyor",
    "ab.missed":"Bu taramada {total} oyuncudan {count} tanesi okunamadı · bir sonraki taramada tekrar okunacak",
    "df.joinFailed":"Draft {slot} odasına girilemedi: {error}",
    "ab.cannotBuy":"{name} ({price} {currency}) hiçbir hesapla alınamadı · neden: {reasonTr} · tarama sürüyor",
    "tw.start":"Kule başladı · {count} hesap",
    "tw.waitMatch":"Hesap zaten bir maçta · maç bitince kule başlayacak",
    "tw.matchStarted":"{tower} {floor}. kat maçı başladı",
    "tw.won":"{tower} {floor}. kat kazanıldı",
    "sct.read":"Scout listesi okundu · {count} oyuncu · {attempts} Call Back hakkı",
    "sct.callback":"Scout Call Back · yeni liste geldi · {attempts} hak kaldı",
    "sct.signed":"Scout · {name} alındı · {price} TK",
    "sct.error":"Scout hatası: {error}",
    "tw.lost":"{tower} {floor}. kat kaybedildi ({n}/{max})",
    "tw.towerStopped":"{tower} {floor}. katta {max} kez üst üste kaybedildi · bu kule bırakıldı",
    "tw.startFailed":"{tower} {floor}. kat başlatılamadı: {error}",
    "tw.accountDone":"Kule bu hesap için bitti",
    "tw.stopped":"Kule durduruldu",
    "tw.failed":"Kule durdu: {error}",
    "tw.noReply":"Oyun cevap vermedi ({error}) · Kule {s} sn sonra kaldığı yerden devam ediyor ({n}/{max})",
    "tw.salaryCap":"Kule durdu · maaş sınırı aşıldı: {error}",
    "tw.result":"Kule sonucu · {wins} galibiyet · {towers}",
    "tw.summary":"Kule bitti · {count} hesap · toplam {wins} galibiyet",
    "tw.pausedTask":"{task} Kule için durduruldu",
    "tw.resumedTask":"{task} yeniden başlatıldı",
    "tw.resumeFailed":"{task} yeniden başlatılamadı: {error}",
    "sc.servicePaused":"{service} zamanlanmış görev ({task}) için durduruldu",
    "ab.servicePaused":"{service} Auto Buy alımı için geçici olarak durduruldu",
    "ab.serviceResumed":"{service} Auto Buy alımından sonra yeniden başlatıldı",
    "ab.serviceResumeFailed":"{service} Auto Buy alımından sonra yeniden başlatılamadı: {error}",
    "sc.serviceResumed":"{service} görev bitince yeniden başlatıldı",
    "sc.serviceResumeFailed":"{service} yeniden başlatılamadı: {error}",
    "sy.start":"Sentez başladı ({mode}) · {levels}",
    "sy.ok":"{from}★→{to}★ · {used} → {result}",
    "sy.fail":"{from}★→{to}★ başarısız · {used} · {message}",
    "sy.done":"Sentez tamamlandı · {ok} başarılı · {fail} başarısız",
    "sy.stopped":"Sentez durduruldu · {ok} başarılı · {fail} başarısız",
    "sy.failed":"Sentez durdu: {error}",
    "sy.wait":"Oyun {seconds} sn beklemeyi istedi · sonra kaldığı yerden devam edilecek",
    "ap.dailyStop":"Günlük durdurma ({time} TR) · {count} hesapta Auto Play durduruldu",
    "ap.dailyResume":"Auto Play {time} (TR) itibarıyla yeniden başlatıldı · {count} hesap",
    "ap.dailyTournament":"Günlük turnuva kaydı {time} (TR) itibarıyla başlatıldı · {count} hesap",
    "ap.dailyTournamentFailed":"Günlük turnuva kaydı başlatılamadı: {error}",
    "ap.dailyPvp":"Günlük PVP {time} (TR) itibarıyla başlatıldı · {count} hesap",
    "ap.dailyPvpFailed":"Günlük PVP başlatılamadı: {error}",
    "ap.pvpCleaned":"{time} (TR): yarım kalan {count} günlük PVP görevi temizlendi",
    "ap.pvpCleanFailed":"Günlük PVP temizliği yapılamadı: {error}",
    "gh.down":"Oyuna bağlanılamıyor ({source}: {error}) · otomasyonlar bekliyor, tek bağlantıyla 2 dakikada bir kontrol ediliyor",
    "gh.up":"Oyun bağlantısı geri geldi (~{minutes} dk sonra) · otomasyonlar devam ediyor",
    "at2.waitGame":"Oyuna bağlanılamıyor ({error}) · Auto Trade oyun gelince kaldığı yerden devam edecek",
    "at2.noReply":"Oyun cevap vermedi ({error}) · Auto Trade 30 sn sonra kaldığı yerden devam ediyor",
    "wl.alert":"İzlenen {name}: değer %{pct} · {value} (Base {base})",
    "gp.paused":"Tüm otomasyonlar durduruldu · {autoPlay} hesapta Auto Play",
    "gp.resumed":"Otomasyonlar yeniden başlatıldı · {autoPlay} hesapta Auto Play",
    "gp.stillPaused":"Tüm otomasyonlar hâlâ durdurulmuş (uygulama kapanmadan önce durdurulmuştu) · devam ettirmek için Otomasyonları devam ettir",
    "gp.servicePaused":"{service} durduruldu (tümünü durdur)",
    "gp.serviceResumed":"{service} yeniden başlatıldı",
    "gp.serviceResumeFailed":"{service} yeniden başlatılamadı: {error}",
    "gu.start":"Go-up başladı · {count} hesap",
    "gu.pausedTask":"{task} Go-up için durduruldu",
    "gu.resumedTask":"{task} yeniden başlatıldı",
    "gu.resumeFailed":"{task} yeniden başlatılamadı: {error}",
    "gu.waitMatch":"Hesap zaten bir maçta · maç bitince Go-up denenecek",
    "gu.queued":"{n}. Go-up maçı · kuyruğa girildi, rakip bekleniyor",
    "gu.matchStarted":"{n}. Go-up maçı başladı · rakip {opponent}",
    "gu.matchDone":"{n}. Go-up maçı bitti · {diff} · sezon {season} · toplam {total} · kalan hak {left}",
    "gu.findFailed":"Go-up maç arama reddedildi ({n}. kez): {error}",
    "gu.cancelled":"Go-up kuyruğundan çıkıldı",
    "gu.inactive":"Go-up şu an aktif değil ({info}) · durduruldu",
    "gu.failed":"Go-up durdu: {error}",
    "gu.noReply":"Oyun cevap vermedi ({error}) · Go-up {s} sn sonra kaldığı yerden devam ediyor ({n}/{max})",
    "gu.resultDone":"Go-up sonucu · tamamlandı · {played} maç · sezon {season} ({gain}) · toplam {total}",
    "gu.resultCut":"Go-up sonucu · yarıda kesildi ({reason}) · {played} maç",
    "gu.summary":"Go-up sonucu · {done}/{total} hesap tamamladı · toplam {played} maç",
    "qz.start":"Daily Quiz başladı · {count} hesap · bilinen soru {bank}",
    "qz.pausedTask":"{task} Daily Quiz için durduruldu",
    "qz.resumedTask":"{task} yeniden başlatıldı",
    "qz.resumeFailed":"{task} yeniden başlatılamadı: {error}",
    "qz.already":"Daily Quiz bugün zaten oynanmış",
    "qz.answerFailed":"{n}. soru: cevap kabul edilmedi ({error})",
    "qz.relearned":"{n}. soru: cevabı değişmiş · yeniden öğrenildi",
    "qz.done":"Daily Quiz bitti · {score}/{total} · ödüller toplandı · {learned} yeni cevap öğrenildi",
    "qz.claimFailed":"Daily Quiz bitti ama ödüller toplanamadı: {error}",
    "qz.failed":"Daily Quiz durdu: {error}",
    "dw.claimed":"Daily Reward kademe {tier} toplandı · {rewards}",
    "dw.completed":"Daily Rewards bugün için tamamlandı (6/6) · 19:00'da yenilenir",
    "dw.refused":"Daily Reward toplanamadı · {error} · biraz sonra tekrar denenecek",
    "dw.failed":"Daily Reward: {error}",
    "dw.busy":"Daily Reward: hesap başka bir bağlantıda (Auto Play) meşgul · 10 dakika sonra tekrar denenecek",
    "dw.wave":"Daily Reward dalgası · {accounts} hesapta {claimed} toplandı · {own} hesabın kendi zamanlayıcısı var",
    "dw.sumOk":"Daily Reward toplandı {tier}/6 · {ok} başarılı",
    "dw.sumFail":"Daily Reward toplandı {tier}/6 · {ok} başarılı, {fail} başarısız{names} · Sebep: {reason}",
    "bt.sumOk":"{ok} başarılı",
    "bt.sumFail":"{ok} başarılı, {fail} başarısız{names} · Sebep: {reason}",
    "bt.failOnly":"{fail} başarısız{names} · Sebep: {reason}",
    "bo.start":"Daily Boss başladı · {count} hesap",
    "bo.waitMatch":"Hesap zaten bir maçta · Daily Boss bitmesini bekliyor",
    "bo.matchStarted":"Daily Boss maçı {n} başladı · {boss}",
    "bo.matchWon":"Daily Boss maçı {n} · {boss} · kazandı · {left} hak kaldı",
    "bo.matchLost":"Daily Boss maçı {n} · {boss} · kaybetti · {left} hak kaldı",
    "bo.startFailed":"Daily Boss maçı başlatılamadı (#{n}): {error}",
    "bo.failed":"Daily Boss durdu: {error}",
    "bo.noReply":"Oyun cevap vermedi ({error}) · Daily Boss {s} sn sonra kaldığı yerden devam ediyor ({n}/{max})",
    "bo.locked":"{boss} için {level}. seviye gerekiyor · bu hesap atlandı",
    "bo.summary":"Daily Boss sonucu · {done}/{total} hesap bitti · {played} maç · {won} galibiyet",
    "bo.pausedTask":"{task} Daily Boss için durduruldu",
    "bo.resumedTask":"{task} yeniden başlatıldı",
    "bo.resumeFailed":"{task} yeniden başlatılamadı: {error}",
    "ea.start":"Elite Ascent başladı · {count} hesap",
    "ea.waitMatch":"Hesap zaten bir maçta · Elite Ascent bitmesini bekliyor",
    "ea.matchStarted":"Elite Ascent maçı {n} başladı · {floor}. kat · rakip {enemy}",
    "ea.matchWon":"Elite Ascent maçı {n} · {floor}. kat · kazandı · şimdi {next}. kat · {left} hak kaldı",
    "ea.matchLost":"Elite Ascent maçı {n} · {floor}. kat · kaybetti · {left} hak kaldı",
    "ea.startFailed":"Elite Ascent maçı başlatılamadı (#{n}): {error}",
    "ea.failed":"Elite Ascent durdu: {error}",
    "ea.noReply":"Oyun cevap vermedi ({error}) · Elite Ascent {s} sn sonra kaldığı yerden devam ediyor ({n}/{max})",
    "ea.summary":"Elite Ascent sonucu · {done}/{total} hesap bitti · {played} maç · {won} galibiyet",
    "ea.pausedTask":"{task} Elite Ascent için durduruldu",
    "ea.resumedTask":"{task} yeniden başlatıldı",
    "ea.resumeFailed":"{task} yeniden başlatılamadı: {error}",
    "sa.start":"Secret Arena başladı · {count} hesap",
    "sa.waitMatch":"Hesap zaten bir maçta · Secret Arena bitmesini bekliyor",
    "sa.runStarted":"Secret Arena turu başladı (2 saatlik süre işliyor) · {difficulty}",
    "sa.matchStarted":"Secret Arena maçı {n} başladı · {stage}. aşama · {difficulty}",
    "sa.matchWon":"Secret Arena maçı {n} · {stage}. aşama · {difficulty} · kazandı · şimdi {to}. aşama",
    "sa.matchLost":"Secret Arena maçı {n} · {stage}. aşama · {difficulty} · kaybetti · şimdi {to}. aşama",
    "sa.dropped":"Secret Arena zorluğu düştü: {from} -> {to}",
    "sa.stopLimit":"Secret Arena durdu: {difficulty} zorluğunda üst üste {losses} kayıp · {stage}. aşamada kaldı",
    "sa.skipped":"Secret Arena atlandı: {reason}",
    "sa.startFailed":"Secret Arena maçı başlatılamadı (#{n}): {error}",
    "sa.failed":"Secret Arena durdu: {error}",
    "sa.summary":"Secret Arena sonucu · {done}/{total} hesap bitti · {played} maç · {won} galibiyet",
    "sa.queued":"Secret Arena · {count} hesap şu anki işi bitince başlayacak",
    "ots.roundStart":"OTS {round}. tur başladı · {alliances} ittifakta {accounts} hesap",
    "ots.roundEnd":"OTS {round}. tur bitti · {accounts} hesap · {duels} düello · {wins} galibiyet · {losses} mağlubiyet · {points} puan",
    "al.donateStart":"Lonca {alliance}: {accounts} hesaptan {total} TK bağışlanıyor",
    "al.donateDone":"Lonca {alliance}: {ok} bağış, {total} TK · {failed} hata · {skipped} atlandı",
    "al.donateFailed":"Lonca bağışı yapılamadı: {error}",
    "al.upgraded":"Lonca {alliance}: {building} seviye {level} oldu",
    "al.upgradeFailed":"Lonca {alliance}: bina geliştirilemedi: {error}",
    "al.pointsFailed":"Lonca {alliance}: lonca puanları okunamadı: {error}",
    "al.acceptDone":"Lonca {alliance}: {ok} katılma isteği kabul edildi · {failed} hata · {skipped} kaldı (lonca dolu)",
    "al.rejectDone":"Lonca {alliance}: {ok} katılma isteği reddedildi · {failed} hata",
    "ots.noAccounts":"OTS {round}. tur · ittifakı oturan hesabımız yok",
    "ots.capped":"OTS: {count} hesap dışarıda kaldı · aynı anda en çok {max}",
    "ots.joinError":"OTS sıraya alınmadı: {error}",
    "ots.openFailed":"OTS: bağlanılamadı: {error}",
    "ots.scanFailed":"OTS okuması başarısız: {error}",
    "ots.pauseFailed":"OTS: diğer işler durdurulamadı: {error}",
    "ots.resumeFailed":"OTS: durdurulan işler yeniden başlatılamadı: {error}",
    "ots.serviceResumeFailed":"OTS: {service} yeniden başlatılamadı: {error}",
    "ots.stopped":"OTS {round}. tur anahtarla durduruldu",
    "ots.error":"OTS: {error}",
    "sa.pausedTask":"{task} Secret Arena için durduruldu",
    "sa.resumedTask":"{task} yeniden başlatıldı",
    "sa.resumeFailed":"{task} yeniden başlatılamadı: {error}",
    "mt.start":"Magic Team başladı · {count} hesap",
    "mt.waitMatch":"Hesap zaten bir maçta · Magic Team bitmesini bekliyor",
    "mt.matchStarted":"Magic Team maçı {n} başladı · rakip {enemy}",
    "mt.matchWon":"Magic Team maçı {n} · {enemy} · kazandı",
    "mt.matchLost":"Magic Team maçı {n} · {enemy} · kaybetti",
    "mt.locked":"Magic Team için Lv 15 bir Big3 üçlüsü gerekiyor",
    "mt.inactive":"Önce bu üçlüyü Ofis → Big Three'de aktifleştir",
    "mt.pkLimit":"Günlük PK sınırına ulaşıldı · Magic Team sıfırlanmayı bekliyor",
    "mt.claimed":"Magic Team ödülü alındı · {items} · üçlü artık 20. seviyeye kadar çalışabilir",
    "mt.failed":"Magic Team durdu: {error}",
    "mt.noReply":"Oyun cevap vermedi ({error}) · Magic Team {s} sn sonra kaldığı yerden devam ediyor ({n}/{max})",
    "mt.summary":"Magic Team sonucu · {done}/{total} hesap bitti · {played} maç · {won} galibiyet",
    "mt.pausedTask":"{task} Magic Team için durduruldu",
    "mt.resumedTask":"{task} yeniden başlatıldı",
    "mt.resumeFailed":"{task} yeniden başlatılamadı: {error}",
    "of.coachSelected":"Koç seçildi · {coach}",
    "of.coachClaimed":"Koç antrenmanı alındı · {coach}",
    "of.coachStarted":"Koç antrenmanı başladı · {coach} · 3 saat",
    "of.noCoach":"Henüz koç seçilmedi",
    "of.coachNothing":"{coach}: antrenman yok (iki strateji de SUPERFINE olmalı, MASTER en üst)",
    "of.noCard":"Strategy Master Card kalmadı",
    "of.tacticOffNext":"Hücum taktiği {from} doldu → {to}",
    "of.tacticDefNext":"Savunma taktiği {from} doldu → {to}",
    "of.tacticOffCoach":"Hücum taktiği {from} doldu → {to} (hepsi dolu: koçun kendi taktiği)",
    "of.tacticDefCoach":"Savunma taktiği {from} doldu → {to} (hepsi dolu: koçun kendi taktiği)",
    "of.tacticOffFirst":"Hücum taktiği seçili değildi → {to}",
    "of.tacticDefFirst":"Savunma taktiği seçili değildi → {to}",
    "of.tacticsFirst":"Taktik kontrolü: {first} tarafa ilk taktik seçildi ({fallback} tanesinde varsayılan bulunamadı, ilk öğrenilmiş taktik kullanıldı)",
    "of.tacticsDone":"Taktik kontrolü: {checked} hesap bakıldı · {changed} değişti",
    "of.tacticsDoneAuto":"Taktik kontrolü (otomatik): {checked} hesap bakıldı · {changed} değişti",
    "of.tacticsFailed":"Taktik kontrolü: {checked} hesap bakıldı · {changed} değişti · {failed} hata · {errors}",
    "of.tacticsFailedAuto":"Taktik kontrolü (otomatik): {checked} hesap bakıldı · {changed} değişti · {failed} hata · {errors}",
    "of.bonusUp":"Big3 bonus puanı → {type}",
    "of.activated":"Big3 aktifleştirildi",
    "of.deactivated":"Big3 kapatıldı",
    "of.big3Finished":"Big3 antrenmanı bitti · {team}",
    "of.big3Started":"Big3 antrenmanı başladı · {team} · 3 saat",
    "of.big3Max":"{team}: seviye {level} · burada antrenman yok",
    "of.autoFailed":"Ofis otomatiği: {error}",
    "sk.learned":"Yetenekler öğrenildi · 11 konteyner",
    "sk.shuffled":"Yetenekler karıştırıldı · konteyner {n} · {skills}",
    "ac.start":"Kart aktivasyonu başladı · {levels}",
    "ac.ok":"{name} ({team}) {from}★ → {to}★ aktif edildi",
    "ac.fail":"{name} aktif edilemedi ({target}★): {error}",
    "ac.unexpected":"{name}: {target}★ bekleniyordu ama oyun {got}★ yaptı · iş durduruldu",
    "ac.failed":"Kart aktivasyonu durdu: {error}",
    "ac.summary":"Kart aktivasyonu · {count} aktif edildi · {skipped} atlandı · {failed} başarısız",
    "pr.noMatch":"Takım maçta değil · prop basılmadı",
    "pr.late":"Maç {quarter}. periyotta · devre arası geçti, prop sadece devre arasında basılabilir",
    "pr.waiting":"{quarter}. periyot · devre arası bekleniyor",
    "pr.missed":"Devre arası prop basılamadan geçti",
    "pr.halftime":"Devre arası · ilk 5'teki {count} oyuncu 95+ olana kadar doldurulacak",
    "pr.refused":"{name}: prop reddedildi · {error}",
    "pr.done":"Prop basıldı · {small} × +10 · {medium} × +30 · 95 altında kalan: {low}",
    "pr.doneMore":"Prop basıldı · {small} × +10 · {medium} × +30 · {extra} · 95 altında kalan: {low}",
    "pr.failed":"Prop: {error}",
    "pf.start":"Professional başladı · {count} hesap",
    "pf.waitMatch":"Hesap zaten bir maçta · Professional bitmesini bekliyor",
    "pf.conference":"Yeni sezon · {conference} konferansı",
    "pf.playoffsReady":"Sezon bitti · playoff kuruldu",
    "pf.matchStarted":"Professional maçı {n} başladı · {stage} · rakip {enemy}",
    "pf.matchWon":"Professional maçı {n} · {enemy} · kazandı · {left} maç hakkı kaldı",
    "pf.matchLost":"Professional maçı {n} · {enemy} · kaybetti · {left} maç hakkı kaldı",
    "pf.startFailed":"Professional maçı başlatılamadı (#{n}): {error}",
    "pf.refilled":"Prof Match Card kullanıldı · yenileme {n}/2",
    "pf.refillFailed":"Maç kartı yenilemesi reddedildi: {error}",
    "pf.champion":"Playoff kazanıldı · sırada Hall of Fame",
    "pf.eliminated":"Playoff'ta elendi · devam için Professional sekmesinde sıfırla",
    "pf.hofDone":"Hall of Fame tamamlandı",
    "pf.needPick":"Hall of Fame · rakip seçilmeli",
    "pf.hofCreated":"Hall of Fame sezonu oluşturuldu",
    "pf.failed":"Professional durdu: {error}",
    "pf.noReply":"Oyun cevap vermedi ({error}) · Professional {s} sn sonra kaldığı yerden devam ediyor ({n}/{max})",
    "pf.summary":"Professional sonucu · {done}/{total} hesap bitti · {played} maç · {won} galibiyet",
    "pf.pausedTask":"{task} Professional için durduruldu",
    "pf.resumedTask":"{task} yeniden başlatıldı",
    "pf.resumeFailed":"{task} yeniden başlatılamadı: {error}",
    "pf.playoffReset":"Playoff sıfırlandı · normal sezona dönüldü",
    "pf.seasonReset":"Sezon sıfırlandı · yeni sezon başlıyor",
    "pf.honorCreated":"Honor Way sezonu oluşturuldu",
    "pf.legacyCreated":"Honor Way bitti · Legacy Way sezonu oluşturuldu",
    "pf.legacyDone":"Legacy Way tamamlandı",
    "tk.start":"TK aktarımı başladı · ana hesap {main} · {sides} yan hesap · hedef {target} TK",
    "tk.multiStart":"TK aktarımı başladı · {targets} hedef · {sides} yan hesap · her hedefe {target} TK",
    "tk.sidesLeftOut":"{count} yan hesap dahil edilmedi · uygun ilan ya da yeterli TK yok",
    "tk.noSides":"Bu hedefe yan hesap kalmadı",
    "tk.round":"{n} oyuncu {apk} APK'ya alındı ve trade ile geri verildi · +{tk} TK · toplam {total} TK",
    "tk.buyFailed":"{name} alınamadı ({price} APK): {error}",
    "tk.claimFailed":"{name}: satış toplanamadı · {error}",
    "tk.tradeRetry":"Trade başarısız, bir kez daha deneniyor: {error}",
    "tk.relistFailed":"{name} {price} APK'ya tekrar listelenemedi: {error}",
    "tk.handoff":"{name} (son ilan) {apk} APK'ya alındı · {to} hesabına takasla verildi (+{tk} TK), orada yeniden ilana kondu",
    "tk.handoffFailed":"{name} bu hesaba takasla verilemedi: {error}",
    "tk.loginFailed":"Bağlanılamadı: {error}",
    "tk.failed":"TK aktarımı durdu: {error}",
    "tk.doneTarget":"TK aktarımı bitti · {tk} TK aktarıldı (hedef {target}) · {apk} APK harcandı · {rounds} tur",
    "tkl.start":"TK + APK döngüsü başladı · {main} · hedef {target} TK",
    "tkl.done":"TK + APK döngüsü bitti · {tk} TK aktarıldı (hedef {target}) · {apk} APK aktarıldı · {cycles} tur",
    "tkl.stopped":"TK + APK döngüsü durduruldu · {tk} TK aktarıldı · {cycles} tur",
    "tkl.noListings":"TK + APK döngüsü: yan hesaplarda uygun ilan kalmadı · {tk} TK aktarıldı · {cycles} tur",
    "tkl.noProgress":"TK + APK döngüsü: bir turda ne APK ne TK aktarıldı · {tk} TK aktarıldı · {cycles} tur",
    "tkl.limit":"TK + APK döngüsü: tur sınırına ulaşıldı · {tk} TK aktarıldı",
    "tkl.failed":"TK + APK döngüsü durdu: {error} · {tk} TK aktarıldı",
    "tk.apkOut":"APK bitti · TK aktarımı durduruldu · {tk} TK aktarıldı · {apk} APK harcandı",
    "tk.noListings":"Yan hesaplarda uygun ilan kalmadı · TK aktarımı durdu · {tk} TK aktarıldı · {apk} APK harcandı",
    "tk.whyNone":"Yan hesaplarda {listed} ilan var, hiçbiri uygun değil · {low} ilan minimum oyuncu fiyatı {min} TK'nın altında (en yükseği {top}) · {apk} ilan {maxApk} APK'dan pahalı · {owned} ilanın oyuncusu ana hesapta zaten var ({names})",
    "tk.stopped":"TK aktarımı durduruldu · {tk} TK aktarıldı · {apk} APK harcandı",
    "tk.summaryError":"TK aktarımı hatayla durdu · {tk} TK aktarıldı · {apk} APK harcandı",
    "tk.pausedTask":"{task} TK aktarımı için durduruldu",
    "tk.resumedTask":"{task} yeniden başlatıldı",
    "tk.resumeFailed":"{task} yeniden başlatılamadı: {error}",
    "gt.started":"Lonca görevleri başladı · {accounts} hesapta Sign Free Agent · {skipped} hesap atlandı (loncası yok / zaten bitmiş)",
    "gt.accountDone":"Sign Free Agent tamamlandı",
    "gt.failed":"Sign Free Agent: {error}",
    "gt.finished":"Lonca görevleri bitti · {ok} tamamlandı · {already} zaten bitmişti · {failed} hata",
    "gt.resumeFailed":"{task} yeniden başlatılamadı: {error}",
    "apk.start":"APK aktarımı başladı · {main} hesabına · {sides} hesap · {mode}",
    "apk.plan":"{total} hesaptan {eligible} hesap uygun · {transfers} aktarım",
    "apk.failed":"APK aktarımı durdu: {error}",
    "apk.loginFailed":"Okunamadı: {error}",
    "apk.findStopped":"Ucuz oyuncu bulma durdu: {error} · pazara konanlar yine de tamamlanıyor",
    "apk.mainNoTk":"Main'in TK'si ({tk}) bir oyuncunun daha maaşına yetmiyor · başka hesaplardan oyuncu getirilmiyor",
    "apk.claimFailed":"{name}: satış toplanamadı · {error}",
    "apk.listFailed":"{name} {price} {currency} fiyatla listelenemedi: {error}",
    "apk.buyFailed":"{name} alınamadı ({price} {currency}): {error}",
    "apk.tradeFailed":"Ana hesaba takas başarısız: {error}",
    "apk.done":"APK aktarımı bitti · {n}/{of} aktarım · ana hesaba {apk} APK (kesinti {feeApk}) · {tix} TIX (kesinti {feeTix})",
    "apk.partial":"APK aktarımı eksiklerle bitti · {n}/{of} aktarım · ana hesaba {apk} APK (kesinti {feeApk}) · {tix} TIX (kesinti {feeTix})",
    "apk.nothingEligible":"APK aktarımı: en az bakiyeye sahip hesap yok",
    "apk.noPlayers":"APK aktarımı: ucuz oyuncu bulunamadı ya da listelenemedi",
    "apk.stopped":"APK aktarımı durduruldu · {n}/{of} aktarım · {apk} APK · {tix} TIX",
    "apk.summaryError":"APK aktarımı hatayla durdu · {n}/{of} aktarım · {apk} APK · {tix} TIX",
    "apk.pausedTask":"{task} APK aktarımı için durduruldu",
    "apk.resumedTask":"{task} yeniden başlatıldı",
    "apk.resumeFailed":"{task} yeniden başlatılamadı: {error}",
    "ds.start":"Daily Slot başladı · {n} hesap",
    "ds.done":"Daily Slot bitti · {spun} çevrildi · {already} zaten çevrilmişti · {failed} hata",
    "ds.failed":"Daily Slot durdu: {error}",
    "ds.spun":"Daily Slot · {prizes}",
    "ds.spinFailed":"Daily Slot çevrilemedi: {error}",
    "vp.games":"{n} yeni NBA maçı okundu · tahmin yenilendi (toplam {total})",
    "vp.gameUpdate":"Oyun {n} oyuncunun değerini değiştirdi · tahmin sapması {mae} TK · yön doğru %{direction}",
    "at2.askRole":"{player} rolü iki yönlü ({roles}) · seçimini bekliyor",
    "at2.roleChosen":"{player} için seçim: {dir}",
    "eq.batchDone":"Koleksiyonlar · {accounts} hesapta {ok}/{total} set kaydedildi",
    "sk.autoDone":"Yetenek planı · {total} oyuncudan {hit} tanesi seçtiğin yetenekte · {shuffles} shuffle · {changes} değişiklik",
    "sk.autoFailed":"Yetenek planı uygulanamadı: {error}",
    "eq.equipped":"{name} → {player} takıldı",
    "eq.unequipped":"{player}: ekipman çıkarıldı",
    "eq.unequippedAll":"Bütün kadrodan ekipmanlar çıkarıldı",
    "eq.quickEquipped":"Hızlı kuşan · {count} oyuncu",
    "eq.manyDone":"Toplu {mode} · {total} ekipmandan {ok} tanesi hedefte ({target})",
    "eq.refineDone":"{name} refine {from} → {level} · {tries} deneme",
    "eq.enchantDone":"{name} enchant %{pct} · {tries} scroll",
    "eq.materialsDone":"Materyaller yükseltildi · {accounts} hesabın {ok} tanesinde",
    "eq.dismantleStart":"Dismantle başladı · en fazla +{plus} ve en fazla {rarity} · {accounts} hesap",
    "eq.dismantled":"{count} parça dismantle edildi · {rewards}",
    "eq.dismantleDone":"Dismantle bitti · {accounts} hesabın {ok} tanesinde",
    "eqstep.many":"{done}/{total} · {name}",
    "eqstep.equip":"{name} → {player}",
    "eqstep.unequip":"{player}",
    "eqstep.quickEquip":"{player}",
    "inj.failed":"NBA sakatlık listesi okunamadı: {error}",
    "qz.summary":"Daily Quiz sonucu · {done}/{total} hesap tamamladı · bilinen soru {bank}",
    "ch.noMatch":"Cheer: {target} şu an bir maçta değil · maç bulunamadı, Cheer atılmadı",
    "ch.sent":"{target} için Cheer atıldı (+5 moral)",
    "ch.start":"Cheer başladı · hedefler: {targets} · {count} hesap",
    "ch.full":"{target}: moral {morale} · Cheer durdu",
    "ch.runDone":"Cheer bitti · {targets} hedefe {sent} Cheer",
    "ch.noneLeft":"Bugünkü Cheer hakları bitti · atlandı",
    "ch.refused":"{target} için Cheer reddedildi: {error}",
    "ch.failed":"Cheer atılamadı ({target}): {error}",
    "ch.summary":"Cheer sonucu · {ok}/{total} hesap {target} için Cheer attı",
    "cs.start":"Chat başladı · {count} mesaj · {interval} sn arayla · döngü {loops}",
    "cs.blocked":"Oyun bu hesabın sohbetini engelledi ({error}) · bu hesabın mesajları atlanıyor",
    "cs.cooldown":"Chat: bekleme süresi bitmedi ({sec} sn) · mesaj atlandı",
    "cs.unconfirmed":"Chat: \"{text}\" gönderildi ama sohbette henüz görünmedi",
    "cs.failed":"Chat hatası: {error}",
    "cs.summary":"Chat bitti · {sent} mesaj gönderildi · {failed} başarısız · {loops} döngü",
    "pvp.start":"PVP başladı · {count} hesap",
    "pvp.pausedTask":"{task} PVP için durduruldu",
    "pvp.resumedTask":"{task} yeniden başlatıldı",
    "pvp.resumeFailed":"{task} yeniden başlatılamadı: {error}",
    "so.newMessage":"{from} kullanıcısından yeni mesaj ({count} okunmamış)",
    "so.newRequest":"{from} kullanıcısından yeni arkadaşlık isteği",
    "so.request":"Arkadaşlık isteği gönderildi · {name}",
    "so.accept":"Arkadaşlık isteği kabul edildi · {name}",
    "so.decline":"Arkadaşlık isteği reddedildi · {name}",
    "so.cancel":"Gönderilen istek iptal edildi · {name}",
    "so.remove":"Arkadaş listesinden çıkarıldı · {name}",
    "so.friendSigned":"{friend} hesabının Scout'undan {name} imzalandı",
    "so.unblock":"Engel kaldırıldı · {name}",
    "pvp.waitArena":"PVP arenası kapalı · açıldığı anda PVP başlayacak (o zamana kadar Auto Play oynamaya devam eder)",
    "pvp.arenaOpened":"PVP arenası açıldı · PVP başlıyor",
    "gs.kicked":"{service} bağlantısı düştü: hesaba {by} giriş yaptı · bir sonraki işlemde yeniden giriş yapılacak",
    "gs.kickedByGame":"{service} bağlantısı düştü: hesap oyunda (tarayıcıda) açıldı · bir sonraki işlemde yeniden giriş yapılacak",
    "gs.pingPong":"{service} ve {by} hesabı birbirinden alıp duruyor ({count} kez) · yeniden girişten önce {sec} sn bekleniyor",
    "gs.gaveUp":"{service}: hesap 10 dakikada {count} kez başka yerde açıldı ({by}) · ikisi birbirini atmasın diye yeniden giriş durduruldu",
    "ge.salaryUpdated":"Oyun günlük maaş güncellemesini bitirdi · oyuncu listesi ve hesap sağlığı hemen yenileniyor",
    "ml.claimed":"Posta ödülleri toplandı · {count} posta · {items}",
    "ml.claimedAll":"Bütün gelen kutuları toplandı · {accounts} hesapta {mails} posta · {items}",
    "ml.claimedAllPart":"Gelen kutuları toplandı · {accounts} hesapta {mails} posta · {items} · {failed} hesap/posta toplanamadı",
    "ml.failed":"Posta ödülleri toplanamadı: {error}",
    "bp.started":"Battle Pass ücretsiz ödülleri başladı · {accounts} hesap",
    "bp.claimed":"Battle Pass ödülleri toplandı · {count} ödül · {items}",
    "bp.claimedAll":"Battle Pass ücretsiz ödülleri toplandı · {accounts} hesapta {rewards} ödül · {items}",
    "bp.failed":"Battle Pass işlemi başarısız: {error}",
    "pvp.waitMatch":"Hesap zaten bir maçta · maç bitince PVP denenecek",
    "pvp.matchStarted":"{n}. PVP maçı başladı · kalan hak {left}",
    "pvp.matchDone":"{n}. PVP maçı bitti · kalan hak {left}",
    "app.rendererGone":"Uygulama penceresi çöktü ({reason}) ve yeniden yüklendi; görevler devam etti",
    "pvp.findFailed":"Find PVP Match reddedildi ({n}. kez): {error}",
    "pvp.inactive":"PVP görevi durduruldu çünkü PVP şu an aktif değil",
    "pvp.failed":"PVP durdu: {error}",
    "sh.fillPlan":"{plan} oluşturuldu · {n} oyuncu · {total} kart alınacak",
    "run.added":"{n} hesap çalışan işe eklendi · {busy} hesap zaten çalışıyordu",
    "pvp.noReply":"Oyun cevap vermedi ({error}) · PVP {s} sn sonra kaldığı yerden devam ediyor ({n}/{max})",
    "pvp.resultDone":"PVP sonucu · tamamlandı · {played} maç oynandı",
    "pvp.resultCut":"PVP sonucu · yarıda kesildi ({reason}) · {played} maç oynandı · {left} hak kaldı",
    "pvp.summary":"PVP sonucu · {done}/{total} hesap tamamladı · toplam {played} maç",
    "pair.plan":"Kendi hesaplarla eşleşme · {mains} asıl hesap · {partners} olası rakip",
    "pair.summary":"Kendi hesaplarla eşleşme · {ours} maç kendi hesabımıza karşı · {other} maç başkasına karşı · {none} kez buluşamadı · {skipped} maç eşsiz (boşta eş yoktu ya da sıra uzundu)",
    "pair.partnerTaken":"Rakip hesap başka biriyle eşleşti",
    "lm.start":"Hesaba taşıma başladı · {n} oyuncu → {target}",
    "lm.done":"Hesaba taşıma bitti · {moved}/{total} oyuncu {target} hesabına taşındı{failed}",
    "lm.moved":"{name} · {from} → hedef · {price} {currency} ile listelendi",
    "lm.carded":"{name} · {from} → hedef · karta çevrildi",
    "lm.startCards":"Hesaba taşıma başladı · {n} oyuncu → {target} · orada karta çevrilecek",
    "lm.paused":"Hesaba taşıma duraklatıldı",
    "lm.resumed":"Hesaba taşıma devam ediyor",
    "lm.retry":"Son taşıma kaldığı yerden devam ediyor · {n} oyuncu (aynı ilanlar) · {gone} oyuncu artık pazarda değil (kadroda)",
    "lm.connPaused":"Oyun üst üste {n} kez yanıt vermedi · hesaba taşıma duraklatıldı · Devam ettir'e bas",
    "at2.listDone":"{name} pazar listelemesi tamamlandı · {listed}/{total}",
    "at2.mainTurn":"{name} (Main) Scout'a giriyor",
    "at2.sideTurn":"{name} (Side) açıldı · {funds} TK",
    "at2.cycle":"Tur {cycle} / {total} başlıyor",
    "at2.signed":"{player} alındı · {price} TK",
    "at2.signFailed":"{player} alınamadı: {error}",
    "at2.toSpender":"{from} → {name} (Harcayıcı) · {count} oyuncu takasa giriyor",
    "at2.spenderTraded":"{from}, {count} oyuncuyu {name} hesabına verdi · {tk} TK",
    "at2.spenderTradeFailed":"{name} (Harcayıcı): takas yapılamadı · {error} · sıradakine geçiliyor",
    "at2.noSpender":"{name}: TK'sı yeten Harcayıcı yok · oyuncular bu hesapta kalıyor",
    "at2.stokSkipped":"{player} (Stok): alabilecek Lv30+ hesap yok · bırakıldı",
    "at2.leftForSpender":"{player} {owner} Scout'unda bırakıldı · o Harcayıcı kendi sırasında alacak",
    "at2.tempFriend":"{name} ↔ {owner}: tek Stok alımı için geçici arkadaş",
    "at2.tempFriendFailed":"{name} ↔ {owner}: Stok için arkadaşlık kurulamadı · {error}",
    "at2.tempUnfriendFailed":"{name} ↔ {owner}: geçici arkadaşlık silinemedi · {error}",
    "atp.pausedTask":"{task}, Harcayıcı takası için durduruldu",
    "atp.resumedTask":"{task} yeniden başlatıldı",
    "atp.resumeFailed":"{task} yeniden başlatılamadı: {error}",
    "atp.servicePaused":"{service}, Harcayıcı takası için geçici olarak durduruldu",
    "atp.serviceResumed":"{service}, Harcayıcı takasından sonra yeniden başlatıldı",
    "atp.serviceResumeFailed":"{service}, Harcayıcı takasından sonra yeniden başlatılamadı: {error}",
    "cfp.pausedTask":"{task}, Kart Fabrikası için durduruldu",
    "cfp.resumedTask":"{task} yeniden başlatıldı",
    "cfp.resumeFailed":"{task} yeniden başlatılamadı: {error}",
    "cfp.servicePaused":"{service}, Kart Fabrikası için geçici olarak durduruldu",
    "cfp.serviceResumed":"{service}, Kart Fabrikası bitince yeniden başlatıldı",
    "cfp.serviceResumeFailed":"{service}, Kart Fabrikası bitince yeniden başlatılamadı: {error}",
    "cf.start":"Kart Fabrikası başladı · {made}/{goal} · {sides} yan hesap, aynı anda {parallel} · en çok {price} TK",
    "cf.startCardRole":"Kart Fabrikası başladı · {made}/{goal} · {sides} yan hesap, aynı anda {parallel} · en çok {price} TK + Kart rolündeki oyuncular",
    "cf.done":"Kart Fabrikası bitti · {made}/{goal} kart",
    "cf.stopped":"Kart Fabrikası durduruldu · {made} kart yapıldı",
    "cf.endReached":"Bitiş saati geldi, durduruldu ({time})",
    "cf.reset":"Kart Fabrikası sıfırlandı · sayaç 0’dan başlar ({made} yapılmıştı)",
    "cf.failed":"Kart Fabrikası durdu: {error}",
    "cf.tkShort":"Başlatılmadı · hedefte {funds} TK var, kalanı için en fazla {need} TK gerekiyor (~{covers} oyuncuya yeter)",
    "cf.targetOutOfTk":"Kart Fabrikası durdu · hedefte {funds} TK kaldı, sıradaki oyuncuya yetmiyor",
    "cf.targetFull":"Kart Fabrikası durdu · hedefin kadrosu fabrikaya ait olmayan oyuncularla dolu, orada yer aç",
    "cf.holdersAdded":"{names} fabrika oyuncusu tutuyor · bu çalışmaya katıldı",
    "cf.sidesMoved":"{name} sayısına ulaştı · yan hesapları diğer hedeflere geçti ({list})",
    "cf.signed":"{player} alındı · {price} TK",
    "cf.callback":"Scout yenilendi (ücretsiz) · {left} hak kaldı",
    "cf.befriended":"{name} arkadaş eklendi (Scout'una ulaşmak için)",
    "cf.friendLimit":"Arkadaş Scout'undan alım bugün için reddedildi · {error}",
    "cf.traded":"{count} oyuncu hedefe verildi · {tk} TK",
    "cf.tradeFailed":"Hedefe takas olmadı: {error}",
    "cf.dupFired":"{player} hedefin kendi oyuncusu da · yan hesapta kovuldu",
    "cf.made":"{count} kart yapıldı · {made}/{goal}",
    "cf.makeFailed":"Karta çevirme olmadı: {error}",
    "cf.makeRetry":"Karta çevirme reddedildi, tekrar denenecek: {error}",
    "cf.prepare":"Kart Fabrikası hazırlık · yedekten {n} oyuncu karta çevrilmek üzere seçildi",
    "cf.finishing":"Kart Fabrikası: yeni oyuncu alınmıyor, alınmış oyuncular karta çevrilip durulacak",
    "cf.finishStart":"Kart Fabrikası yarım kalanları tamamlıyor · yan hesaplarda {sides}, hedefte {target} oyuncu",
    "cf.finished":"Kart Fabrikası yarım kalanları bitirip durdu · {made} kart",
    "cf.finishStalled":"Yarım kalanlar 10 dakikadır ilerlemedi · {left} oyuncu bekliyor",
    "cf.turnFailed":"Tur yarıda kaldı: {error}",
    "cf.gameWait":"Oyun {sec} sn beklemeyi istiyor ({event}){error}",
    "at2.friendSigned":"{name}, {owner} adlı arkadaşın Scout'undan {player} aldı · {price} TK",
    "at2.spenderSigned":"{name} (Harcayıcı) arkadaş Scout'undan {player} aldı · {price} TK",
    "at2.friendLimit":"{name}: arkadaş Scout'undan alım bugün reddedildi · {error}",
    "at2.friendSyncFailed":"Arkadaş ağı güncellenemedi: {error}",
    "at2.friendsFailed":"{name}: arkadaş listesi okunamadı · {error}",
    "fn.added":"{spender} ↔ {side} arkadaş oldu",
    "fn.failed":"{spender} ↔ {side} arkadaşlığı kurulamadı: {error}",
    "fn.setupDone":"Arkadaş ağı hazır · {done}/{total} yeni arkadaşlık · {failed} hata",
    "fn.cleaned":"Harcayıcı listelerinden {count} eski arkadaş çıkarıldı",
    "fn.removeFailed":"{spender}: bir arkadaş çıkarılamadı · {error}",
    "at2.callback":"Scout yenilendi (Call back) · kalan {left}",
    "at2.callbackItem":"Callback eşyası kullanıldı · kalan {left}",
    "at2.noCallbackItems":"{name}: Callback eşyası kalmadı",
    "at2.callbackItemFailed":"Callback eşyası kullanılamadı: {error}",
    "at2.synthAfter":"Auto Trade bitti · kart sentezi başladı (önce takımsız, sonra takımlı)",
    "at2.synthBusy":"Sentez zaten çalışıyor · yeniden başlatılmadı",
    "at2.synthFailed":"Sentez başlatılamadı: {error}",
    "ad.start":"Otomatik Draft başladı · {count} hesap",
    "db.start":"Toplu Başlat · {count} hesapta {steps} sistem",
    "db.pausedTask":"{task} Toplu Başlat için durduruldu",
    "db.resumedTask":"{task} yeniden başlatıldı",
    "db.resumeFailed":"{task} yeniden başlatılamadı: {error}",
    "db.stepFailed":"{step}: {error} · sıradaki sisteme geçildi",
    "db.done":"Toplu Başlat bitti",
    "db.stopped":"Toplu Başlat durduruldu",
    "db.resumed":"Toplu Başlat kaldığı yerden devam ediyor · {count} hesapta {steps} sistem",
    "ad.done":"Otomatik Draft bitti · {picked} oyuncu alındı",
    "ad.stopped":"Otomatik Draft durduruldu",
    "ad.joined":"Oda {slot}'a ilk giren hesap · oyunculara bakılıyor",
    "ad.joinFailed":"Oda {slot}'a girilemedi: {error}",
    "ad.pool":"Oda {slot}: rolü olan {count} oyuncu · {extra} hesap daha giriyor",
    "ad.noPick":"Oda {slot}: bu hesap için alınacak oyuncu yok",
    "ad.pickFailed":"Seçim yapılamadı: {error}",
    "ad.roomDone":"Oda {slot} bitti · alınan oyuncular devrediliyor",
    "ad.handFailed":"Draft oyuncuları devredilemedi: {error} · Draft listesinde kaldılar",
    "ad.handRetry":"Devir yapılamadı ({error}) · 30 sn sonra yeniden denenecek",
    "ad.mainFull":"Ana hesabın kadrosu dolu · oyuncular yer açılınca kendiliğinden aktarılacak (5 dakikada bir denenir)",
    "ad.noSpender":"Yer ve TK'sı olan boşta Harcayıcı yok · hesap oyuncuları kendisi pazara koyuyor",
    "ad.error":"Otomatik Draft: {error}",
    "df.toSpender":"{names} → {name} (Harcayıcı)",
    "at2.converted":"{count} oyuncu karta çevrildi: {names}",
    "at2.makeFailed":"Karta çevirme başarısız: {error}",
    "at2.makeRetry":"Karta çevirme reddedildi, tekrar denendi: {error}",
    "at2.unload":"Main dolu · oyuncular {name} hesabına veriliyor",
    "at2.traded":"{side} ile takas · Main {give} verdi, {take} aldı · {tk} TK",
    "at2.tradeFailed":"{side} ile takas başarısız: {error}",
    "at2.tradeStuck":"{side} ile takas tekrar başarısız oldu: {error}",
    "at2.dupNextSide":"{names} zaten {side} hesabında · sıradaki Side'a verilecek",
    "at2.idleSkipped":"{count} side hesabın yapacak işi yoktu · bunlara giriş yapılmadı",
    "at2.synthAfterCustomer":"Auto Trade bitti · Sentez {name} hesabında başladı (Müşteri › Kartlar)",
    "at2.synthNotMain":"Sentez başlatılmadı · yalnız Main'de çalışır, bu çalışmanın main'i {name} idi",
    "mt.stopped":"Oyuna ulaşılamıyor (bakım?) · bütün otomasyonlar durduruldu",
    "mt.resumed":"Oyun geri geldi · durdurulan otomasyonlar yeniden başlıyor",
    "mt.back":"Oyun geri geldi · otomasyonlar sen başlatana kadar durdurulmuş bekliyor",
    "fn.trimmed":"{count} fazla Harcayıcı arkadaşlığı silindi",
    "fn.fullSkipped":"Arkadaş listesi dolu {count} hesap atlandı",
    "at2.dupOnMain":"{names} zaten Main'de var · karta çevirme sonrası da çözülmedi. Düzeltip devam et.",
    "at2.mainFunds":"Main ({name}) TK yetmiyor: {funds} TK var, {need} TK gerekiyor. Düzeltip devam et.",
    "at2.mainFull":"Main ({name}) dolu ve hiçbir Side oyuncuları alamadı. Düzeltip devam et.",
    "at2.sideFunds":"{name}: TK yetmiyor ({funds} / {need}) · hesap atlandı",
    "at2.mainFundsSkip":"{name}: {funds} TK var, {player} {need} TK · alınmadı, daha ucuzlar alınmaya devam ediyor",
    "at2.mainBudget":"Main ({main}) için {left} TK kaldı · {player} ({need} TK) main için alınmadı",
    "at2.mainFundsWait":"Main ({main}) {funds} TK · {names} {side} hesabında bekliyor (TK gelince aktarılacak)",
    "at2.held":"{name} yan hesapta bekletiliyor (Beklet)",
    "at2.firedNoDisc":"{name} %5 indirimle alınmamıştı · kovuldu (Otomatik Fiyatlandırma)",
    "at2.leftovers":"Auto Trade duruyor/duraklıyor · önce {cheap} ucuz oyuncu main'e veriliyor ya da kovuluyor, yan hesaplardaki {kept} Satılabilir / Stok harcayıcıya veriliyor ya da pazara konuyor, {count} harcayıcı oyuncularını pazara koyuyor (~{seconds} sn)",
    "sh.ownedParked":"{player} uygun bütün kadrolarda var · {buyer} kendi kopyasını pazara park edip yenisini imzalıyor",
    "sh.ownedFailed":"{player} uygun bütün kadrolarda var ve kadroda var yöntemi olmadı: {error}",
    "sh.ownedRestoreFailed":"{player}: asıl oyuncu pazardan geri alınamadı (9.999.999 TIX) · {error}",
    "sh.toSide":"{player} · {from} → {side} (pazara o koyacak)",
    "sh.queued":"{player} ({owner} Scout'u) arkadaş Scout'u penceresini bekliyor · {min} dk sonra {buyer} alacak",
    "sh.waitDropped":"{player} {owner} Scout'unda artık yok · bekleyenlerden çıkarıldı",
    "sh.waitRound":"Arkadaş Scout pencereleri açıldı: {count} oyuncu bakıldı · {signed} işlendi, {dropped} yok",
    "inj.capWait":"{source}: maaş sınırı (cap) aşıldı · durmadan her dakika yeniden deneniyor, en fazla {min} dk (Scout Avcısı / Oto Draft / Auto Trade genelde hemen düzeltir)",
    "inj.friendWindow":"{name} ({slot}): uygun oyuncular yalnızca arkadaş Scout'larında ve onlar yenilenmeye son 10 dakika kala alınabiliyor · ilki {min} dk sonra açılıyor (kendi Scout'unda yok)",
    "inj.leaveFailed":"{name} pazara konamadı ya da kovulamadı: {error}",
    "sh.toSideFailed":"{player} yan hesaba verilemedi: {error} · Main kendisi listeliyor",
    "ea.reset":"Elite Ascent ilerlemesi sıfırlandı · 1. kata dönüldü",
    "ea.resetFailed":"Elite Ascent sıfırlanamadı: {error}",
    "pf.reset":"Professional ilerlemesi sıfırlandı · konferans seçimi ve 82 maçlık yeni sezon",
    "pf.resetFailed":"Professional sıfırlanamadı: {error}",
    "inj.viewOpened":"Tarayıcıda açıldı · pencereyi kapatınca sıradaki açılacak",
    "inj.viewFailed":"Tarayıcıda açılamadı: {error}",
    "inj.viewCrashed":"Tarayıcı sayfası {sec} sn sonra çöktü",
    "inj.viewClosed":"Tarayıcı kapandı · {sec} sn açık kaldı",
    "inj.blocked":"İlk beşte sakat oyuncu: {names} · maçlar bekliyor ({source}), iyileştirilince ya da değiştirilince devam edecek",
    "inj.needsHelp":"Yedekte sağlam oyuncu yok · çantada {anesthesia} Anestezi var (Çanta → Anestezi)",
    "inj.cleared":"İlk beşte sakat oyuncu kalmadı · maçlar devam ediyor",
    "inj.swapped":"{out} (sakat) yedeğe alındı · {in} ilk beşte",
    "inj.slotFilled":"Boş ilk beş pozisyonu {slots} dolduruldu · {lineup}",
    "inj.slotNoBench":"Boş ilk beş pozisyonu {slots} · oraya koyacak sağlam oyuncu yok",
    "inj.slotFillFailed":"Boş ilk beş pozisyonu doldurulamadı: {error}",
    "inj.swapFailed":"Kadro değiştirilemedi: {error}",
    "inj.restored":"{out} iyileşti · yeniden ilk beşte ({in} yedekte)",
    "inj.healed":"{name} Anestezi ile iyileştirildi · {until}",
    "inj.healFailed":"{name} iyileştirilemedi: {error}",
    "bg.cardOpened":"{item} açıldı · {player}",
    "bg.cardNotListed":"Açılan {n} oyuncu kadroda bulunamadı, listeye eklenemedi",
    "bg.cardStopped":"Random kart açma {done}/{total} durumunda durdu: {error}",
    "bg.cardFailed":"Random kart açılamadı: {error}",
    "eq.outfitStart":"İlk 5 donatma: {accounts} hesapta {rarity} ekipman",
    "eq.outfitDone":"İlk 5 donatma ({rarity}): {accounts} hesap · {crafted} üretildi · {equipped} kuşanıldı · {short} hesapta malzeme eksik · {errors} hata",
    "eq.starEnhStart":"İlk 5 toplu basma: {accounts} hesapta {rarity} ve üstü +{target}'e",
    "eq.starEnhDone":"İlk 5 toplu basma +{target}: {accounts} hesap · {reached}/{pieces} parça +{target} · {stoneOut} hesapta taş bitti · {errors} hata",
    "eq.refineBatchStart":"Toplu refine: {accounts} hesapta {rarity} ve üstü refine {target}'e",
    "eq.enchantBatchStart":"Toplu enchant: {accounts} hesapta {rarity} ve üstü %{target}'e · parça başına en fazla {tries} scroll",
    "eq.enchantBatchDone":"Toplu enchant %{target}: {accounts} hesap · {reached}/{pieces} parça %{target} · {scrolls} scroll harcandı · {scrollOut} hesapta scroll bitti · {errors} hata",
    "eq.refineBatchDone":"Toplu refine {target}: {accounts} hesap · {reached}/{pieces} parça refine {target} · {oreOut} hesapta Ore bitti · {errors} hata",
    "eq.convertBatchStart":"Toplu convert ({what}): {accounts} hesap",
    "eq.exclusiveStart":"Exclusive: {accounts} hesapta {pieces} parça",
    "eq.exclusiveDone":"Exclusive: {accounts} hesap · {crafted} üretildi · {equipped} takıldı · {errors} hata",
    "eq.convertBatchDone":"Toplu convert: {accounts} hesap · {stones} Refine Stone üretildi · {errors} hata",
    "bg.fundsDone":"Funds Exchange: {accounts} hesapta {used} eşya kullanıldı · +{gained} TK",
    "bg.fundsDoneStopped":"Funds Exchange: {accounts} hesapta {used} eşya kullanıldı · +{gained} TK · {stopped} hesap durdu",
    "bg.giftsDone":"Hediye kutuları: {accounts} hesapta {used} kutu açıldı · {got}",
    "bg.giftsDoneStopped":"Hediye kutuları: {accounts} hesapta {used} kutu açıldı · {got} · {stopped} hesap durdu",
    "sh.start":"Exclusive ekipman: {accounts} hesapta {items} parça alınacak",
    "sh.done":"Exclusive ekipman: {accounts} hesapta {bought} parça alındı, {failed} alınamadı · PVP {pvp} · Lonca {guild} · Go-up {goup}",
    "sh.failed":"Exclusive ekipman alınamadı: {error}",
    "sh.buyFailed":"{item} ({shop}) alınamadı: {error}",
    "sh.catalogFailed":"Mağazalar okunamadı: {error}",
    "sh.guildFailed":"Lonca puanları okunamadı: {error}",
    "bg.giftsStopped":"Hediye kutuları {done}/{total}'de durdu: {error}",
    "bg.giftsFailed":"Hediye kutusu açılamadı: {error}",
    "bg.fundsStopped":"Funds Exchange {done}/{total} durumunda durdu: {error}",
    "bg.fundsFailed":"Funds Exchange kullanılamadı: {error}",
    "lc.unlisted":"{name} pazardan çekildi",
    "lc.traded":"{name} · {from} → {to}",
    "lc.applied":"{name} · maaş {before} → {after}",
    "lc.failed":"{name} · sözleşme uygulanamadı: {error}",
    "bg.used":"{item} kullanıldı · X2 EXP {until} saatine kadar",
    "rt.attached":"Rotasyon başladı · {mode} maçı",
    "rt.done":"Rotasyon bitti · {subs} değişiklik, {timeouts} mola, {strategies} taktik değişikliği",
    "rt.sub":"Rotasyon: {count} oyuncu değişikliği · {quarter}. periyot {time}",
    "rt.timeout":"Rotasyon: mola ({why}) · {quarter}. periyot {time}",
    "rt.strategy":"Rotasyon: {type} taktiği → {name} ({vs} karşısında)",
    "rt.subError":"Oyuncu değişikliği reddedildi: {error}",
    "rt.stopped":"Rotasyon bu maç için durduruldu",
    "tl.doneForUs":"{name}: bizim bütün hesaplarımız elendi",
    "rt.propsAces":"Rotasyon: prop istendi · aslar sahaya döndü",
    "rt.style":"Rotasyon modu: {style} (model = Mod 1 hesaplı, fixed = Mod 2 sabit saat)",
    "tl.won":"{round}. tur kazanıldı {score} · {opponent}",
    "tl.lost":"{round}. tur kaybedildi {score} · {opponent}",
    "rt.unknownType":"{type} maç türü rotasyona dahil değil",
    "rt.attachFailed":"Rotasyon maça bağlanamadı: {error}",
    "rt.error":"Rotasyon: {error}",
    "tl.following":"{name} canlı takipte · {count} hesap",
    "tl.over":"{name} bitti",
    "tl.autoStopped":"Turnuva için Auto Play durduruldu · {count} hesap",
    "tl.autoResumed":"Turnuvadan çıktı · Auto Play yeniden başladı",
    "tl.resumeFailed":"Auto Play yeniden başlatılamadı: {error}",
    "sh.started":"Scout Avcısı başladı · {plan} · listede {players} oyuncu",
    "sh.stopped":"Scout Avcısı durdu",
    "sh.endReached":"Bitiş saati geldi, durduruldu ({time})",
    "sh.drainStarted":"Scout Avcısı taramayı durdurdu · bekleyen {n} oyuncu zamanı gelince alınacak",
    "sh.bought":"{player}, {owner} Scout'undan {buyer} ile alındı · {price} TK",
    "sh.listed":"{player} pazara kondu · {price} {currency}",
    "sh.fired":"{player} %5 indirimle alınmadı · kovuldu (Auto Trade fiyatlandırması)",
    "sh.befriended":"{buyer} ile {owner} arkadaş oldu (alım için)",
    "sh.notBought":"{player} ({owner} Scout'u) alınamadı · {reason}",
    "sh.refreshed":"Scout günlük hakla yenilendi · {left} hak kaldı",
    "sh.itemUsed":"Scout Callback eşyasıyla yenilendi · {left} eşya kaldı",
    "sh.refreshFailed":"Scout yenilenemedi · {error}",
    "bg.useFailed":"X2 EXP kullanılamadı: {error}",
    "at2.secretSigned":"Secret oyuncu alındı · {price} TK → {revealed}",
    "at2.secretFired":"Secret oyuncu {player} işe yaramıyor · kovuldu",
    "at2.stopDetached":"Hâlâ süren Auto Trade adımları bırakıldı · şimdi duruyor",
    "at2.stopForced":"Auto Trade 10 sn içinde durmadı · bağlantıları kapatılıp durduruldu",
    "at2.noSpenderList":"{name}: boşta harcayıcı yok · oyuncularını kendisi pazara koyuyor",
    "at2.tradeLanded":"{side} ile takas: oyun cevap vermedi ({error}) ama oyuncular geçmiş · tamamlandı sayıldı",
    "at2.leftoversDone":"Durmadan önceki işler bitti: ucuz oyuncular ve harcayıcıların oyuncuları",
    "at2.mainOutOfTk":"Main ({main}) {funds} TK · ucuz oyunculara yetmiyor, Auto Trade durdu. Main'e TK aktarıp Devam et'e bas.",
    "at2.firedNoTk":"{name} kovuldu · main'in TK'sı yetmedi",
    "at2.settleFailed":"{name}: ucuz oyuncular main'e verilemedi · {error}",
    "at2.prepStarted":"Hazırlık: {count} hesabın bench kararları uygulanıyor",
    "at2.prepDone":"Hazırlık bitti · {count} hesap",
    "at2.preflightFailed":"{count} hesabın yedek listesi okunamadı ({names}): {error}",
    "at2.prepFailed":"Hazırlık yarıda kaldı: {error}",
    "at2.leftoversFailed":"Durmadan önceki harcayıcı listelemesi bitmedi: {error}",
    "at2.listed":"{name} pazara kondu · {price} {currency}",
    "at2.fired":"{name} kovuldu",
    "at2.fireFailed":"{name} kovulamadı: {error}",
    "at2.listFailed":"{name} pazara konamadı: {error}",
    "at2.cardsReset":"Karta çevrilen oyuncular tablosu sıfırlandı",
    "at2.cardScan":"Main hesabının kart taraması bitti",
    "at2.cardScanFailed":"Kart taraması yapılamadı: {error}",
    "at2.baseSellable":"{player} {salary} maaşla alındı (Base {base}) · Satılabilir sayılıyor",
    "dr.rewardsClaimed":"Görev ödülleri toplandı · {count} görev · {xp} XP · {items}",
    "dr.rewardsFailed":"Görev ödülleri toplanamadı: {error}",
    "drstep.rewards":"Ödüller toplanıyor",
    "dr.rewardsManual":"{accounts} hesap kontrol edildi · {count} görev ödülü toplandı",
    "dr.rewardsBadge":"✓ {count} alındı · {xp} XP",
    "eq.scanned":"Ekipman tarandı · {gear} ekipman ({equipped} kuşanılı) · {ore} Refine Ore · {scroll} Scroll · {sets}/{total} set · {seconds} sn",
    "eq.failed":"Ekipman hatası: {error}",
    "eq.stopped":"Ekipman işlemi durduruldu",
    "eq.converted":"{fabric} {rarity} Fabric → {stone} Refine Stone · kalan Fabric {left} · Refine Stone {stones}",
    "eq.crafted":"Üretildi: {count} × {name}",
    "eq.enchanted":"{name} enchant edildi · %{pct} · ATK {off} · DEF {def} · kalan Scroll {scroll}",
    "eq.enhanced":"{name} +{level} oldu",
    "eq.enhanceFailed":"{name} +{level} basma başarısız",
    "eq.enhanceDone":"{name} +{from} → +{level} · {tries} deneme · {fails} başarısız",
    "eq.noStone":"{name}: Refine Stone bitti · +{from} → +{level} (hedef +{target}) · basma durdu",
    "os.fillerTaken":"{name} yer açmak için pazardan geri alındı",
    "os.fillerKept":"{name} kadro 5'te kalsın diye Scout'tan alındı (kalıyor)",
    "os.parked":"Kadrodaki kopya pazara park edildi (ekipman, skill ve diziliş not edildi)",
    "os.restored":"{name} kadroya geri döndü · ekipman ve skill takıldı, ilk beşin mevkileri en sonda kontrol edildi {problems}",
    "os.temporary":"{name} kadroda geçici oyuncu olarak var · oyun geçici oyuncunun pazara konmasına izin vermediği için bu ilan o oyuncu kadrodayken geri çekilemez",
    "os.failed":"{name}: kadroda var çözümü uygulanamadı · {error}",
    "os.restoreFailed":"{name}: asıl oyuncu kadroya geri getirilemedi · {error}",
    "os.skipScout":"{player} zaten kadroda ve yer açacak kendi ilanı yok · atlandı",
    "eq.eventReward":"Ekipman etkinliği ödülü: {reward}",
    "eq.refined":"{name} Refine {from} → {level} · kalan Ore {ore}",
    "eq.refineFailed":"{name} Refine {from} başarısız · kalan Ore {ore}",
    "eq.refineDowngraded":"{name} Refine {from} → {level} düştü · kalan Ore {ore}",
    "eq.registered":"{name} · {count} parça teslim edildi",
    "eq.setCompleted":"{name} tamamlandı · {count} parça teslim edildi",
    "eq.setAlready":"{name} zaten tamamlanmış",
    "eq.prepareStart":"{name} hazırlanıyor · {crafts} üretim · {enhances} basma",
    "eq.prepareShort":"{name} hazırlanamıyor · eksik: {short}",
    "eqstep.login":"Oturum alınıyor",
    "eqstep.bag":"Çanta okunuyor",
    "eqstep.collections":"Koleksiyonlar okunuyor",
    "eqstep.recipes":"Tarifler okunuyor",
    "eqstep.convert":"{count} dönüşüm",
    "eqstep.craft":"{count} × {name}",
    "eqstep.enchant":"{name}",
    "eqstep.enhance":"{name} +{level} → +{target} · {tries}. deneme",
    "eqstep.refine":"{name} Refine {level}",
    "eqstep.register":"{name}",
    "eqstep.prepare":"{name} · {done}/{total} adım"
  },
  en: {
    'th.start':'Scan started · {currency} · price limit {stop}',
    'th.listingsListed':'Market has {total} listings ({pages} pages)',
    'th.baseListed':'Reading base listings ({total})',
    'th.progress':'{pct}% · {count} listings · ~{eta}s left',
    'th.retry':'Page {page} failed, retrying ({attempt}/{max})',
    'th.priceStop':'Price limit {price} reached, remaining pages skipped',
    'th.listingsDone':'Listings read · {count} · {seconds}s',
    'th.baseDone':'Base players marked · {count} listings',
    'th.baseFailed':'Base players could not be marked; "Base only" is unavailable for this scan',
    'th.done':'Scan finished · {count} listings · {base} base · {seconds}s',
    'th.stopped':'Scan stopped · {count} listings kept',
    'th.autoRefreshed':'Trading Hall auto scanned · {count} listings',
    'th.failed':'Scan failed: {error}',
    'th.stopRequested':'Stop requested',
    'th.connecting':'Connecting to the market',
    'th.runListings':'Reading listings · page {page}/{total} · {count} listings',
    'th.runBase':'Marking base players · page {page}/{total}',
    'th.eta':'~{eta}s left',
    'th.priceStopShort':'stopped at the price limit',
    'st.updated':'Balance updated · {changes}',
    'st.levelUp':'Level up · LV {from} → {to}',
    'su.start':'Creating {count} account(s) · {prefix}… · {parallel} at a time', 'su.resume':'Account creation continues · {prefix} · {n} left', 'su.done':'{n} account(s) created', 'su.stopped':'Account creation stopped · {n} created', 'su.teamInjured':'{name}: every roster offered had an injured player · the one with the fewest was taken ({players})', 'su.runStopped':'Account creation stopped half way · {n}/{total} created · reason: {error}', 'su.failed':'{name} could not be created: {error}', 'su.taken':'{name} is taken in the game · next number', 'su.registered':'{name} registered · {email}', 'su.team':'{name} team created · X player {x}', 'su.lineupFixed':'{name}: empty position {slots} · lineup set ({lineup})', 'su.lineupFailed':'{name}: empty position {slots} could not be filled', 'su.logoFailed':'{name} logo could not be set', 'su.startFailed':'{name} Auto Play could not start: {error}',
    'st.unverified':'APK/TIX could not be confirmed; kept APK {apk} · TIX {tix}',
    'mk.opening':'Checking sales',
    'mk.collecting':'Collecting {count} sale(s)',
    'mk.returning':'Returning to Stadium to read the balance',
    'mk.verified':'Balance verified · APK {apk} · TIX {tix}',
    'tn.login':'Signing in',
    'tn.registered':'Registered: {name} · {start}',
    'tn.full':'{name} is full',
    'tn.refused':'{name} refused: {message}',
    'tn.started':'Tournament registration started · {count} account(s)',
    'tn.listed':'{count} tournaments · {open} open · {playing} in progress',
    'tn.prepFailed':'Could not prepare: {error}',
    'tn.noTournament':'No tournament for Lv {level}',
    'tn.waitLookOn':'Waiting · {name} is being played',
    'tn.waitBlank':'Waiting · {type} ended, new registration opens soon',
    'tn.gaveUp':'Waited 3 hours, registration did not open',
    'tn.listFailed':'Could not read the tournament list, retrying',
    'tn.finished':'Tournament registration finished · {joined} new',
    'tn.stopped':'Tournament registration stopped',
    'tn.failed':'Tournament registration failed: {error}',
    'tstep.queued':'Queued',
    'tstep.login':'Signing in',
    'tstep.ready':'Ready · Lv {level}',
    'tstep.registering':'Registering: {name}',
    'tstep.waitLookOn':'{name} is being played · will register when it ends',
    'tstep.waitBlank':'{type} ended · waiting for the new registration',
    'tstep.error':'{error}',
    'trun.reading':'Reading tournaments',
    'trun.waiting':'{count} account(s) waiting for today\'s tournament to end',
    'trun.registering':'{count} account(s) registering',
    'trun.done':'Done · {joined} new registration(s) · {seconds}s',
    'trun.stopped':'Stopped',
    'trun.error':'Error: {error}',
    'sc.stopped':'{schedule}: {task} stopped, restarts after the task',
    'sc.preparing':'{schedule}: preparing {minutes} min · {count} account(s)',
    'sc.started':'{schedule}: started · {count} account(s)',
    'sc.completed':'{schedule}: completed',
    'sc.cancelled':'{schedule}: cancelled',
    'sc.failed':'{schedule}: failed · {error}',
    'sc.restarted':'{schedule}: {task} restarted',
    'sc.restartFailed':'{schedule}: {task} could not restart · {error}',
    'sc.interrupted':'{schedule}: interrupted because the app closed',
    'sc.autoplayDisabled':'{schedule}: Auto Play is no longer scheduled; this schedule was switched off',
    'sch.interrupted':'Interrupted (app closed)',
    'sch.disabled':'Switched off',
    'mk.relistRecentPicked':'{count} listing(s) from yesterday will be relisted · {skipped} older expired kept as stock',
    'mk.relistNothingRecent':'Nothing expired at the last 19:10 · nothing to relist',
    'mkprog.current':'Listing: {name}',
    'mkprog.left':'{left} player(s) left',
    'cd.started':'Card scan started',
    'cd.done':'Card scan finished · {teams} teams · {players} players · {noTeam} No Team · {cards} cards · {seconds}s',
    'cd.migrated':'{count} player role(s) moved to the new player ids',
    'cd.customCleared':"User-given teams were removed · {count} player(s) back on the game's own team · roles kept",
    'cd.failed':'Card scan failed: {error}',
    'cdstep.login':'Getting the session',
    'cdstep.teams':'Reading teams',
    'cdstep.inventory':'Reading the card inventory',
    'cdstep.rosters':'Reading team rosters · {done}/{total}',
    'cdstep.done':'{players} players · {noTeam} No Team · {cards} cards',
    'cdstep.error':'Error: {error}',
    'sch.waiting':'Waiting for its time',
    'sch.stopping':'Stopping {count} task(s)',
    'sch.preparing':'Preparing · starts at {time}',
    'sch.gate':'Waiting (e.g. for the PVP arena to open) · Auto Play keeps running',
    'sch.running':'Running',
    'sch.restoring':'Restarting {count} task(s)',
    'sch.completed':'Completed',
    'sch.cancelled':'Cancelled',
    'sch.failed':'Ended with an error',
    'report.ok':'registered',
    'report.not':'not registered',
    'mk.failed':'Market error: {error}',
    'mk.scanned':'Market scanned · {listed} listed · {sold} sold · {expired} expired',
    'mk.jobStart':'Market {kind} started · {count} account(s)',
    'nr.tunnelDown':"{name}: the tunnel closed ({error}) · opening it again",'nr.prepared':"{name}: the proxy is installed and running",'nr.newLogins':"New sign-ins in the last hour: {total} · home IP {home}{servers}",'gs.httpRetry':'Sign in got no answer from the game · {count} time(s) in the last minute · trying again ({error})','ap.ipLimit':'Quick Play refused by the IP limit: {reason}','ap.pkQueue':'Waiting for a PK place · {pos}. in line','ap.pkDone':'Daily match count played ({played}/{count}) · starts again at 19:00 TR','gs.reSigned':'The game had ended the session of {count} account(s) · they signed in again','gs.sessionsDropped':'The game ended the session of {count} account(s) · they sign in again when a job needs them','gs.tsClick':'Cloudflare asks for a click · tick the box in the Chrome window in front','gs.tsError':'The Cloudflare check (Chrome) failed ({error})',
    'mk.jobDone':'Market {kind} finished · {done}/{total} done · {failed} failed · {stopped} stopped · {sec} s',
    'mk.claimed':'Sale claimed · {name} · +{payout} {currency} (fee {fee})',
    'mk.claimFailed':'Sale could not be claimed · {name} · {message}',
    'mk.claimDone':'Claim finished · {claimed}/{total} sale(s) · +{apk} APK · +{tix} TIX · balance APK {balanceApk} · TIX {balanceTix}',
    'rs.bought':"{n} bought",
    'rs.signed':"{n} signed",
    'rs.listed':"{n} listed",
    'rs.converted':"{n} converted to cards",
    'rs.toSide':"{n} sent to a side account",
    'rs.fired':"{n} fired",
    'rs.refreshed':"{n} Scout refreshes",
    'rs.itemUsed':"{n} callback items used",
    'rs.secret':"{n} of them secret",
    "sh.boughtSecret":"{player} was a secret player",
    'rs.befriended':"{n} friend pairs made",
    'rs.unfriended':"{n} friendships removed again",
    'rs.waiting':"{n} waiting for a window",
    'rs.relisted':"{n} relisted",
    'rs.claimed':"{n} sales claimed",
    'rs.replaced':"{n} injured replaced",
    'rs.injuredFired':"{n} injured fired",
    'rs.friendsAdded':"{n} friends added",
    'rs.joined':"{n} rooms joined",
    'rs.picked':"{n} players picked",
    'rs.carded':"{n} made into cards",
    'rs.toMain':"{n} sent to Main",
    'rs.synthesized':"{n} synthesized",
    'rs.rooms':"{n} rooms done",
    'rs.pooled':"{n} pools filled",
    'rs.opened':"{n} accounts opened",
    'rs.traded':"{n} traded",
    'rs.callbacks':"{n} Scout callbacks",
    'rs.turns':"{n} account turns",
    'rs.tempFriends':"{n} temporary friendships",
    'rs.cardsMade':"{n} cards made",
    'rs.shuffled':"{n} skill shuffles",
    'rs.learned':"{n} skills learned",
    'rs.rounds':"{n} rounds",
    'rs.cheers':"{n} cheers sent",
    'rs.cardsOpened':"{n} cards opened",
    'rs.itemsUsed':"{n} items used",
    'rs.toSpender':"{n} sent to a spender",
    'rs.parked':"{n} own copies parked",
    'rs.retried':"{n} signings tried again (connection)",
    'rs.recovered':"{n} signed although the answer was lost",
    'rs.restored':"{n} restored",
    'rs.fillerTaken':"{n} fillers taken",
    'rs.healedLineups':"{n} lineups cleared of injured",
    'rs.injBlocked':"{n} accounts blocked by injuries",
    'rs.kicked':"{n} sessions taken over",
    'rs.stoneShort':"{n} jobs went on until the stones ran out",
    'rs.towerGivenUp':"{n} towers given up after losses in a row",
    'rs.arenaStopped':"{n} accounts stopped after losses in a row",
    'rs.cfTurnFailed':"{n} account turns failed (tried again)",
    "cf.targetReopened":"The target account lost its connection · signed in again",
    'rs.tourWon':"{n} tournament matches won",
    'rs.tourLost':"{n} tournament matches lost",
    'rs.healed':"{n} healed with Anesthesia",
    'rs.swapped':"{n} injured swapped out",
    'rs.restoredLineup':"{n} back in the lineup",
    'rs.injuredListed':"{n} injured listed",
    'rs.failed':"{n} failed",
    'rs.reason':"Reason: {reason}",
    'mk.nothingToClaim':'No sales to claim',
    'mk.expiredFound':'{count} expired player(s) ready to relist',
    'mk.relistOwned':'{name} could not be removed · already in the roster',
    'mk.relistRemoveFailed':'{name} could not be removed · {message}',
    'mk.relisted':'{name} listed again · {price} {currency}',
    'mk.reconnected':'The market connection was taken over by another sign-in (e.g. Daily Reward) · reconnected',
    'mk.relistSellFailed':'{name} was removed but not listed · {message} · the player is in the roster',
    'mk.relistDone':'Relist finished · {listed} listed · {owned} in roster · {failed} failed · {removedNotListed} removed but not listed',
    'mkstep.login':'Getting the session',
    'mkstep.scanning':'Reading listings · {page}/{pages}',
    'mkstep.scanned':'{listed} listed · {sold} sold · {expired} expired',
    'mkstep.claiming':'Claiming · {name} ({done}/{total})',
    'mkstep.claimed':'{claimed} sale(s) claimed · +{apk} APK · +{tix} TIX',
    'mkstep.expiredFound':'{count} expired player(s)',
    'mkstep.relisting':'Listing · {name} ({done}/{total})',
    'mkstep.removing':'Taking off the market · {name} ({done}/{total})',
    'mkstep.firing':'Taking off and firing · {name} ({done}/{total})',
    'mkstep.removed':'{done}/{total} taken off the market',
    'mkstep.fired':'{done}/{total} taken off and fired',
    'mk.removed':'{name} taken off the market',
    'mk.fired':'{name} taken off the market and fired',
    'mk.removeFailed':'{name} could not be taken off the market: {error}',
    'mk.fireFailed':'{name} came off the market but could not be fired: {error}',
    'mkstep.relisted':'{done}/{total} player(s) done',
    'mkstep.error':'Error: {error}',
    'mkstep.stopped':'Stopped',
    "dr.start":"Daily routine started",
    "dr.signIn":"Daily Signin claimed · day {day}",
    "dr.signInAlready":"Daily Signin was already claimed today",
    "dr.signInStarted":"Daily Signin streak started (new account)",
    "dr.signIn600":"600-Day Sign In done · day {day}",
    "dr.signIn600Already":"600-Day Sign In was already done today",
    "dr.tasksStarted":"Daily tasks started · {count} tasks",
    "dr.tasksAlready":"Daily tasks were already started",
    "dr.fmJoined":"Joined a Friendly Match · host {host}",
    "dr.fmJoinFailed":"Could not join {host}: {error}",
    "dr.fmRaced":"{n} Friendly Match(es) were taken by others before joining",
    "dr.fmNotStarted":"The Friendly Match did not start · looking for another one",
    "dr.fmCreated":"No joinable match ({locked} with password) · created a Friendly Match",
    "dr.fmNoOpponent":"Nobody joined in {minutes} min · match cancelled, looking again",
    "dr.fmDone":"Friendly Match finished · daily task complete",
    "dr.fmCreateWait":"Could not create a match yet ({error}) · trying again in 30 s",
    "dr.signInFailed":"Daily Signin failed: {error}",
    "dr.signIn600Failed":"600-Day Sign In failed: {error}",
    "dr.tasksFailed":"Daily tasks could not be started: {error}",
    "dr.friendlyFailed":"Friendly Match could not be played: {error}",
    "dr.failed":"Daily routine error: {error}",
    "dr.partial":"Daily routine incomplete ({failed}) · retried at the next Auto Play start",
    "dr.done":"Daily routine finished · Auto Play continues",
    "dr.stopped":"Daily routine stopped",
    "drstep.login":"Getting the session",
    "drstep.signIn":"Daily Signin",
    "drstep.signIn600":"600-Day Sign In",
    "drstep.tasks":"Daily tasks",
    "drstep.fmBusy":"Waiting for the last match",
    "drstep.fmSearching":"Finding a Friendly",
    "drstep.donate":"Alliance donation",
    "dr.donated":"{amount} TK donated to the alliance {alliance}",
    "dr.donateNoAlliance":"Not in an alliance · no donation",
    "dr.donateNoFunds":"Not enough TK for the alliance donation ({tk} / {amount})",
    "dr.donateNewMember":"New alliance member · donations open after one day",
    "dr.donateFailed":"Alliance donation failed: {error}",
    "drstep.fmWaitingOpponent":"Friendly · waiting for a rival",
    "drstep.fmPlaying":"Playing Friendly{opponent}",
    "at2.waitCards":"Synthesis / Activate runs on main · turning into cards waits for it",
    "b3.scanned":"Big 3 scan · {total} account(s) · Big 3: {big3} · existing Super: {keep} · Super to build: {create}",
    "b3.big3On":"Big 3 activated · {team}",
    "b3.superOn":"Super Big 3 activated · {players}",
    "b3.superCreated":"Super Big 3 created and activated · {players}",
    "b3.setupFailed":"Big 3 set-up failed: {error}",
    "b3.setupDone":"Big 3 set-up · {ok}/{total} account(s)",
    "b3.bonusMoved":"Big 3 bonus moved · {points} point(s) → {type}",
    "b3.finished":"Big 3 training finished · {name} · level {level}",
    "b3.bonus":"Big 3 bonus point → {type}",
    "b3.started":"Big 3 training started · {name} · 3 h · {left} attempt(s) left",
    "b3.failed":"Big 3 training: {error}",
    "b3.busy":"Big 3 training: the game server was busy, tried again in a few minutes",
    "b3.broken":"Big 3 is broken (players left the roster) · rebuild it on the Big 3 tab: {error}",
    "b3.rebuilt":"Super Big 3 rebuilt · {from} → {players} (level 0)",
    "tl.found":"Tournament level check · {count} registered account(s) above their tournament's level",
    "tl.failed":"Tournament level check failed: {error}",
    "tl.quitFailed":"{name}: the wrong-level account could not leave · {error}",
    "tl.swapped":"{name}: {out} (Lv {outLevel}) left, {in} (Lv {inLevel}) registered",
    "tl.registerFailed":"{name}: {out} left but {in} could not register · {error}",
    "tl.swapFailed":"{name}: swap failed · {error}",
    "rs.done":"Rosters read · {accounts} account(s) · {players} players · {failed} failed",
    "sy.maxedNoTeam":"The cards of {count} player(s) at {stars}★ or more count as No Team",
    "dr.gmJoined":"Joined {leader}'s Group Match party",
    "dr.gmJoinFailed":"Could not join {leader}'s party: {error}",
    "dr.gmCreated":"No joinable party · created a Group Match party",
    "dr.gmFind":"Party full · looking for an opponent party",
    "dr.gmFindFailed":"Find match failed: {error}",
    "dr.gmMatched":"Group Match found · the games are being played",
    "dr.gmNoMatch":"No match in {minutes} min · left the party, looking again",
    "dr.gmGaveUp":"No opponent party found in time · Group Match left for the next day",
    "dr.gmHelpers":"The party stays short · {names} join it (their Auto Play waits meanwhile)",
    "dr.gmOpponents":"No opponent party · {names} form one (their Auto Play waits meanwhile)",
    "dr.gmNoHelpers":"No opponent party and not enough free Auto Play accounts to form one",
    "dr.gmHelping":"Helping a Group Match · Auto Play waits meanwhile",
    "dr.gmHelpDisband":"Our party was matched with another party · the helper party breaks up",
    "dr.gmHelpFailed":"Group Match help failed: {error}",
    "dc.start":"Data cleanup started · keeping the last {days} days",
    "dc.done":"Data cleanup done · {mb} MB freed ({caches} browser cache(s), {orphans} unused profile(s), {logs} old log day(s))",
    "dc.failed":"Data cleanup failed: {error}",
    "dr.gmDone":"Group Match finished · daily task complete",
    "dr.groupFailed":"Group Match could not be played: {error}",
    "drstep.gmSearching":"Finding a Group party",
    "drstep.gmWaitMatch":"Group · waiting for the match",
    "drstep.gmWaitingParty":"Party {count}/{max}",
    "drstep.gmSearchingMatch":"Party full · waiting for a rival",
    "drstep.gmPlaying":"Playing Group",
    "drstep.gmLeaving":"Leaving the party",
    "dr.gmKicked":"{name} did not get ready · put out of the party",
    "dr.gmRemoved":"Removed from the party · looking for another one",
    "dr.gmLeft":"Left the Group Match party",
    "dr.gmLeaderIdle":"{leader} does not start the match · left the party, looking for another",
    "df.joined":"Joined draft room {slot}",
    "df.started":"Draft {slot} started · {count} participants",
    "df.picked":"Picked {player} in the draft (room {slot})",
    "df.pickFailed":"Draft pick failed: {error}",
    "df.ended":"Draft {slot} ended",
    "df.listed":"{name} listed · {price} {currency}",
    "df.listFailed":"{name} could not be listed: {error}",
    "df.fired":"{name} fired",
    "df.fireNoDisc":"{names}: not signed at the 5% cut · fired (Auto Trade price list: fire when not cut)",
    "df.noPrice":"{name}: no price to list at · left on the list",
    "df.cardsQueued":"{count} drafted player(s) wait for Auto Trade · made into cards when the account / main is free",
    "df.handedAT":"{count} drafted player(s) handed to Auto Trade · {names}",
    "df.fireQueued":"{count} drafted player(s) wait for Auto Trade · fired when it is done with the account",
    "at2.draftHanded":"{count} drafted player(s) go to main for cards with this run · {names}",
    "df.fireFailed":"{name} could not be fired: {error}",
    "df.toMain":"{names} → {main} (trade)",
    "df.carded":"{count} drafted player(s) turned into cards · {names}",
    "df.gone":"{names} · no longer on this account (handled by hand) · taken off the list",
    "df.cardFailed":"Could not turn into cards ({names}): {error}",
    "pl.fetched":"Player list updated · {count} players · {up} up · {down} down · {base} at base",
    "pl.autoFetched":"11:05 player list fetched · {count} players · {up} up · {down} down · {base} at base",
    "pl.failed":"Player list could not be read: {error}",
    "at2.started":"Auto Trade started · {accounts} accounts · main: {main}",
    "at2.continued":"Auto Trade continues from where it stopped",
    "at2.paused":"Auto Trade paused",
    "at2.resumed":"Auto Trade resumed",
    "at2.stopped":"Auto Trade stopped",
    "at2.endReached":"End time reached, stopped ({time})",
    "at2.reset":"Auto Trade progress was reset",
    "at2.done":"Auto Trade finished · {bought} bought · {converted} converted · {trades} traded",
    "at2.failed":"Auto Trade stopped: {error}",
    "at2.opened":"{name} opened",
    "at2.gameWait":"The game asks to wait {sec} s ({event}){error}",
    "at2.lowLevel":"{name} is below level {min} (trading is closed) · left out of Auto Trade",
    "by.bought":"{name} bought · {price} {currency}",
    "by.bulkStarted":"Bulk buy started · {count} player(s) · {account}",
    "by.bulkNoFunds":"{account} has {have} {currency} · {name} costs {price} {currency}: the bulk buy stops here",
    "by.bulkNoCard":"{name} is already in the roster: not turned into a card",
    "by.bulkDone":"Bulk buy finished · {bought}/{total} bought · {converted} turned into cards",
    "by.buyFailed":"{name} could not be bought ({price} {currency}): {error}",
    "by.listed":"{name} listed · {price} {currency}",
    "by.parked":"{name} listed at 9,999,999 TIX (waiting for a price)",
    "by.parkFailed":"{name} could not be listed: {error}",
    "by.sellFailed":"{name} could not be listed: {error}",
    "by.unlistFailed":"{name} could not be taken off the market: {error}",
    "by.fired":"{name} taken off the market and fired",
    "by.fireFailed":"{name} could not be fired: {error}",
    "by.converted":"{name} turned into a star card",
    "by.convertFailed":"{name} could not be turned into a card: {error}",
    "ab.start":"Auto Buy started · {rows} player(s) · {accounts} account(s)",
    "ab.pausedTask":"{task} stopped for Auto Buy",
    "ab.resumedTask":"{task} started again",
    "ab.resumeFailed":"{task} could not start again: {error}",
    "ab.stopped":"Auto Buy stopped",
    "ab.failed":"Auto Buy stopped: {error}",
    "ab.noFunds":"Auto Buy stopped · the accounts do not have enough {currency}",
    "ab.offline":"Game not reachable ({error}) · retrying every 2 minutes, Auto Buy keeps running",
    "ab.online":"Connection to the game is back · Auto Buy continues",
    "ab.missed":"{count}/{total} player(s) could not be read in this scan · they are read again in the next one",
    "df.joinFailed":"Could not join draft room {slot}: {error}",
    "ab.cannotBuy":"No account could buy {name} ({price} {currency}) · reason: {reasonEn} · still scanning",
    "tw.start":"Tower started · {count} account(s)",
    "tw.waitMatch":"Already in a match · Tower starts when it ends",
    "tw.matchStarted":"{tower} floor {floor} started",
    "tw.won":"{tower} floor {floor} won",
    "sct.read":"Scout list read · {count} player(s) · {attempts} Call Back(s) left",
    "sct.callback":"Scout Call Back · new list · {attempts} left",
    "sct.signed":"Scout · {name} signed · {price} TK",
    "sct.error":"Scout error: {error}",
    "tw.lost":"{tower} floor {floor} lost ({n}/{max})",
    "tw.towerStopped":"{tower} lost {max} times in a row at floor {floor} · tower given up",
    "tw.startFailed":"{tower} floor {floor} could not start: {error}",
    "tw.accountDone":"Tower finished for this account",
    "tw.stopped":"Tower stopped",
    "tw.failed":"Tower stopped: {error}",
    "tw.noReply":"The game did not answer ({error}) · Tower goes on in {s} s where it was ({n}/{max})",
    "tw.salaryCap":"Tower stopped · over the salary cap: {error}",
    "tw.result":"Tower result · {wins} win(s) · {towers}",
    "tw.summary":"Tower finished · {count} account(s) · {wins} win(s) in total",
    "tw.pausedTask":"{task} stopped for Tower",
    "tw.resumedTask":"{task} started again",
    "tw.resumeFailed":"{task} could not start again: {error}",
    "sc.servicePaused":"{service} stopped for the scheduled task ({task})",
    "ab.servicePaused":"{service} paused for an Auto Buy purchase",
    "ab.serviceResumed":"{service} started again after the Auto Buy purchase",
    "ab.serviceResumeFailed":"{service} could not start again after the Auto Buy purchase: {error}",
    "sc.serviceResumed":"{service} started again after the task",
    "sc.serviceResumeFailed":"{service} could not start again: {error}",
    "sy.start":"Synthesis started ({mode}) · {levels}",
    "sy.ok":"{from}★→{to}★ · {used} → {result}",
    "sy.fail":"{from}★→{to}★ failed · {used} · {message}",
    "sy.done":"Synthesis finished · {ok} success · {fail} failed",
    "sy.stopped":"Synthesis stopped · {ok} success · {fail} failed",
    "sy.failed":"Synthesis stopped: {error}",
    "sy.wait":"The game asked to wait {seconds} s · continuing afterwards",
    "ap.dailyStop":"Daily stop ({time} TR) · Auto Play stopped on {count} account(s)",
    "ap.dailyResume":"Auto Play started again at {time} (TR) · {count} account(s)",
    "ap.dailyTournament":"Daily tournament registration started at {time} (TR) · {count} account(s)",
    "ap.dailyTournamentFailed":"Daily tournament registration could not start: {error}",
    "ap.dailyPvp":"Daily PVP started at {time} (TR) · {count} account(s)",
    "ap.dailyPvpFailed":"Daily PVP could not start: {error}",
    "ap.pvpCleaned":"{time} (TR): {count} unfinished daily PVP task(s) cleaned up",
    "ap.pvpCleanFailed":"Daily PVP clean-up failed: {error}",
    "gh.down":"The game is not reachable ({source}: {error}) · automations wait, checked every 2 minutes with one connection",
    "gh.up":"The game is reachable again (after ~{minutes} min) · automations continue",
    "at2.waitGame":"Game not reachable ({error}) · Auto Trade continues from the same place when it is back",
    "at2.noReply":"The game did not answer ({error}) · Auto Trade continues from the same place in 30 s",
    "wl.alert":"Watched {name}: value {pct}% · {value} (Base {base})",
    "gp.paused":"All automations stopped · Auto Play on {autoPlay} account(s)",
    "gp.resumed":"Automations started again · Auto Play on {autoPlay} account(s)",
    "gp.stillPaused":"All automations are still stopped (they were stopped before the app was closed) · use Resume automations to start them again",
    "gp.servicePaused":"{service} stopped (stop all)",
    "gp.serviceResumed":"{service} started again",
    "gp.serviceResumeFailed":"{service} could not start again: {error}",
    "gu.start":"Go-up started · {count} account(s)",
    "gu.pausedTask":"{task} stopped for Go-up",
    "gu.resumedTask":"{task} started again",
    "gu.resumeFailed":"{task} could not start again: {error}",
    "gu.waitMatch":"Already in a match · Go-up waits for it to end",
    "gu.queued":"Go-up match {n} · in the queue, waiting for an opponent",
    "gu.matchStarted":"Go-up match {n} started · vs {opponent}",
    "gu.matchDone":"Go-up match {n} finished · {diff} · season {season} · total {total} · {left} attempt(s) left",
    "gu.findFailed":"Find Go-up match refused (#{n}): {error}",
    "gu.cancelled":"Left the Go-up queue",
    "gu.inactive":"Go-up is not active right now ({info}) · stopped",
    "gu.failed":"Go-up stopped: {error}",
    "gu.noReply":"The game did not answer ({error}) · Go-up goes on in {s} s where it was ({n}/{max})",
    "gu.resultDone":"Go-up result · finished · {played} match(es) · season {season} ({gain}) · total {total}",
    "gu.resultCut":"Go-up result · interrupted ({reason}) · {played} match(es)",
    "gu.summary":"Go-up result · {done}/{total} account(s) finished · {played} match(es)",
    "qz.start":"Daily Quiz started · {count} account(s) · {bank} known question(s)",
    "qz.pausedTask":"{task} stopped for Daily Quiz",
    "qz.resumedTask":"{task} started again",
    "qz.resumeFailed":"{task} could not start again: {error}",
    "qz.already":"Daily Quiz already played today",
    "qz.answerFailed":"Question {n}: answer not accepted ({error})",
    "qz.relearned":"Question {n}: the answer had changed · relearned",
    "qz.done":"Daily Quiz finished · {score}/{total} · rewards claimed · {learned} new answer(s) learned",
    "qz.claimFailed":"Daily Quiz finished but the rewards were not claimed: {error}",
    "qz.failed":"Daily Quiz stopped: {error}",
    "dw.claimed":"Daily Reward tier {tier} collected · {rewards}",
    "dw.completed":"Daily Rewards completed for today (6/6) · resets at 19:00",
    "dw.refused":"Daily Reward could not be claimed · {error} · retrying shortly",
    "dw.failed":"Daily Reward: {error}",
    "dw.busy":"Daily Reward: the account is busy in another connection (Auto Play) · trying again in 10 minutes",
    "dw.wave":"Daily Reward wave · {claimed} claimed on {accounts} account(s) · {own} with a timer of their own",
    "dw.sumOk":"Daily Reward collected {tier}/6 · {ok} succeeded",
    "dw.sumFail":"Daily Reward collected {tier}/6 · {ok} succeeded, {fail} failed{names} · Reason: {reason}",
    "bt.sumOk":"{ok} succeeded",
    "bt.sumFail":"{ok} succeeded, {fail} failed{names} · Reason: {reason}",
    "bt.failOnly":"{fail} failed{names} · Reason: {reason}",
    "bo.start":"Daily Boss started · {count} account(s)",
    "bo.waitMatch":"Already in a match · Daily Boss waits for it to end",
    "bo.matchStarted":"Daily Boss match {n} started · {boss}",
    "bo.matchWon":"Daily Boss match {n} · {boss} · won · {left} attempt(s) left",
    "bo.matchLost":"Daily Boss match {n} · {boss} · lost · {left} attempt(s) left",
    "bo.startFailed":"Daily Boss match could not start (#{n}): {error}",
    "bo.failed":"Daily Boss stopped: {error}",
    "bo.noReply":"The game did not answer ({error}) · Daily Boss goes on in {s} s where it was ({n}/{max})",
    "bo.locked":"{boss} needs level {level} · this account was skipped",
    "bo.summary":"Daily Boss result · {done}/{total} account(s) finished · {played} match(es) · {won} won",
    "bo.pausedTask":"{task} stopped for Daily Boss",
    "bo.resumedTask":"{task} started again",
    "bo.resumeFailed":"{task} could not start again: {error}",
    "ea.start":"Elite Ascent started · {count} account(s)",
    "ea.waitMatch":"Already in a match · Elite Ascent waits for it to end",
    "ea.matchStarted":"Elite Ascent match {n} started · floor {floor} · vs {enemy}",
    "ea.matchWon":"Elite Ascent match {n} · floor {floor} · won · now floor {next} · {left} attempt(s) left",
    "ea.matchLost":"Elite Ascent match {n} · floor {floor} · lost · {left} attempt(s) left",
    "ea.startFailed":"Elite Ascent match could not start (#{n}): {error}",
    "ea.failed":"Elite Ascent stopped: {error}",
    "ea.noReply":"The game did not answer ({error}) · Elite Ascent goes on in {s} s where it was ({n}/{max})",
    "ea.summary":"Elite Ascent result · {done}/{total} account(s) finished · {played} match(es) · {won} won",
    "ea.pausedTask":"{task} stopped for Elite Ascent",
    "ea.resumedTask":"{task} started again",
    "ea.resumeFailed":"{task} could not start again: {error}",
    "sa.start":"Secret Arena started · {count} account(s)",
    "sa.waitMatch":"Already in a match · Secret Arena waits for it to end",
    "sa.runStarted":"Secret Arena run started (the 2-hour clock is running) · {difficulty}",
    "sa.matchStarted":"Secret Arena match {n} started · stage {stage} · {difficulty}",
    "sa.matchWon":"Secret Arena match {n} · stage {stage} · {difficulty} · won · now stage {to}",
    "sa.matchLost":"Secret Arena match {n} · stage {stage} · {difficulty} · lost · now stage {to}",
    "sa.dropped":"Secret Arena difficulty lowered: {from} -> {to}",
    "sa.stopLimit":"Secret Arena stopped: {losses} losses in a row at {difficulty} · stayed on stage {stage}",
    "sa.skipped":"Secret Arena skipped: {reason}",
    "sa.startFailed":"Secret Arena match could not start (#{n}): {error}",
    "sa.failed":"Secret Arena stopped: {error}",
    "sa.summary":"Secret Arena result · {done}/{total} account(s) finished · {played} match(es) · {won} won",
    "sa.queued":"Secret Arena · {count} account(s) start when their current job is over",
    "ots.roundStart":"OTS round {round} started · {accounts} account(s) in {alliances} alliance(s)",
    "ots.roundEnd":"OTS round {round} over · {accounts} account(s) · {duels} duel(s) · {wins} won · {losses} lost · {points} points",
    "al.donateStart":"Alliance {alliance}: donating {total} TK from {accounts} account(s)",
    "al.donateDone":"Alliance {alliance}: {ok} donation(s), {total} TK · {failed} failed · {skipped} skipped",
    "al.donateFailed":"Alliance donation failed: {error}",
    "al.upgraded":"Alliance {alliance}: {building} upgraded to level {level}",
    "al.upgradeFailed":"Alliance {alliance}: upgrade failed: {error}",
    "al.pointsFailed":"Alliance {alliance}: member points could not be read: {error}",
    "al.acceptDone":"Alliance {alliance}: {ok} join request(s) accepted · {failed} failed · {skipped} left (alliance full)",
    "al.rejectDone":"Alliance {alliance}: {ok} join request(s) rejected · {failed} failed",
    "ots.noAccounts":"OTS round {round} · no account of ours is in a seated alliance",
    "ots.capped":"OTS: {count} account(s) left out · at most {max} at once",
    "ots.joinError":"OTS queue refused: {error}",
    "ots.openFailed":"OTS: could not connect: {error}",
    "ots.scanFailed":"OTS read failed: {error}",
    "ots.pauseFailed":"OTS: other jobs could not be stopped: {error}",
    "ots.resumeFailed":"OTS: could not start the stopped jobs again: {error}",
    "ots.serviceResumeFailed":"OTS: {service} could not start again: {error}",
    "ots.stopped":"OTS round {round} stopped by the switch",
    "ots.error":"OTS: {error}",
    "sa.pausedTask":"{task} stopped for Secret Arena",
    "sa.resumedTask":"{task} started again",
    "sa.resumeFailed":"{task} could not start again: {error}",
    "mt.start":"Magic Team started · {count} account(s)",
    "mt.waitMatch":"Already in a match · Magic Team waits for it to end",
    "mt.matchStarted":"Magic Team match {n} started · vs {enemy}",
    "mt.matchWon":"Magic Team match {n} · {enemy} · won",
    "mt.matchLost":"Magic Team match {n} · {enemy} · lost",
    "mt.locked":"Magic Team needs a level 15 Big3 trio",
    "mt.inactive":"Activate this trio in Office → Big Three first",
    "mt.pkLimit":"Daily PK limit reached · Magic Team waits for the reset",
    "mt.claimed":"Magic Team prize claimed · {items} · the trio can now train to level 20",
    "mt.failed":"Magic Team stopped: {error}",
    "mt.noReply":"The game did not answer ({error}) · Magic Team goes on in {s} s where it was ({n}/{max})",
    "mt.summary":"Magic Team result · {done}/{total} account(s) finished · {played} match(es) · {won} won",
    "mt.pausedTask":"{task} stopped for Magic Team",
    "mt.resumedTask":"{task} started again",
    "mt.resumeFailed":"{task} could not start again: {error}",
    "of.coachSelected":"Coach chosen · {coach}",
    "of.coachClaimed":"Coach training claimed · {coach}",
    "of.coachStarted":"Coach training started · {coach} · 3 h",
    "of.noCoach":"No coach chosen yet",
    "of.coachNothing":"{coach}: no training (both strategies need SUPERFINE, MASTER is the top)",
    "of.noCard":"No Strategy Master Card left",
    "of.tacticOffNext":"Offense tactic {from} is at max → {to}",
    "of.tacticDefNext":"Defense tactic {from} is at max → {to}",
    "of.tacticOffCoach":"Offense tactic {from} is at max → {to} (all maxed: the coach's own tactic)",
    "of.tacticDefCoach":"Defense tactic {from} is at max → {to} (all maxed: the coach's own tactic)",
    "of.tacticOffFirst":"Offense tactic was not set → {to}",
    "of.tacticDefFirst":"Defense tactic was not set → {to}",
    "of.tacticsFirst":"Tactic check: first tactic set on {first} sides ({fallback} used the first learned tactic: default not found)",
    "of.tacticsDone":"Tactic check: {checked} checked · {changed} swapped",
    "of.tacticsDoneAuto":"Tactic check (automatic): {checked} checked · {changed} swapped",
    "of.tacticsFailed":"Tactic check: {checked} checked · {changed} swapped · {failed} failed · {errors}",
    "of.tacticsFailedAuto":"Tactic check (automatic): {checked} checked · {changed} swapped · {failed} failed · {errors}",
    "of.bonusUp":"Big3 bonus point → {type}",
    "of.activated":"Big3 activated",
    "of.deactivated":"Big3 deactivated",
    "of.big3Finished":"Big3 training finished · {team}",
    "of.big3Started":"Big3 training started · {team} · 3 h",
    "of.big3Max":"{team}: level {level} · nothing to train here",
    "of.autoFailed":"Office automation: {error}",
    "sk.learned":"Skills learned · 11 containers",
    "sk.shuffled":"Skills shuffled · container {n} · {skills}",
    "ac.start":"Card activation started · {levels}",
    "ac.ok":"{name} ({team}) {from}★ → {to}★ activated",
    "ac.fail":"{name} could not be activated ({target}★): {error}",
    "ac.unexpected":"{name}: expected {target}★ but the game made it {got}★ · stopped",
    "ac.failed":"Card activation stopped: {error}",
    "ac.summary":"Card activation · {count} activated · {skipped} skipped · {failed} failed",
    "pr.noMatch":"The team is not in a match · no props used",
    "pr.late":"The match is in quarter {quarter} · halftime is over, props can only be used at halftime",
    "pr.waiting":"Quarter {quarter} · waiting for halftime",
    "pr.missed":"Halftime passed before props could be used",
    "pr.halftime":"Halftime · filling {count} starters to 95+",
    "pr.refused":"{name}: prop refused · {error}",
    "pr.done":"Props used · {small} × +10 · {medium} × +30 · below 95: {low}",
    "pr.doneMore":"Props used · {small} × +10 · {medium} × +30 · {extra} · below 95: {low}",
    "pr.failed":"Props: {error}",
    "pf.start":"Professional started · {count} account(s)",
    "pf.waitMatch":"Already in a match · Professional waits for it to end",
    "pf.conference":"New season · {conference} conference",
    "pf.playoffsReady":"Season complete · playoffs created",
    "pf.matchStarted":"Professional match {n} started · {stage} · vs {enemy}",
    "pf.matchWon":"Professional match {n} · {enemy} · won · {left} match(es) left",
    "pf.matchLost":"Professional match {n} · {enemy} · lost · {left} match(es) left",
    "pf.startFailed":"Professional match could not start (#{n}): {error}",
    "pf.refilled":"Prof Match Card used · refill {n}/2",
    "pf.refillFailed":"Match card refill refused: {error}",
    "pf.champion":"Playoffs won · Hall of Fame is next",
    "pf.eliminated":"Eliminated from the playoffs · reset it on the Professional tab to go on",
    "pf.hofDone":"Hall of Fame completed",
    "pf.needPick":"Hall of Fame · choose an opponent",
    "pf.hofCreated":"Hall of Fame season created",
    "pf.failed":"Professional stopped: {error}",
    "pf.noReply":"The game did not answer ({error}) · Professional goes on in {s} s where it was ({n}/{max})",
    "pf.summary":"Professional result · {done}/{total} account(s) finished · {played} match(es) · {won} won",
    "pf.pausedTask":"{task} stopped for Professional",
    "pf.resumedTask":"{task} started again",
    "pf.resumeFailed":"{task} could not start again: {error}",
    "pf.playoffReset":"Playoffs reset · back to the regular season",
    "pf.seasonReset":"Season reset · a new season starts",
    "pf.honorCreated":"Honor Way season created",
    "pf.legacyCreated":"Honor Way completed · Legacy Way season created",
    "pf.legacyDone":"Legacy Way completed",
    "tk.start":"TK transfer started · main {main} · {sides} side account(s) · target {target} TK",
    "tk.multiStart":"TK transfer started · {targets} target(s) · {sides} side account(s) · {target} TK each",
    "tk.sidesLeftOut":"{count} side account(s) left out · no usable listing or not enough TK",
    "tk.noSides":"No side account left for this target",
    "tk.round":"{n} player(s) bought for {apk} APK and traded back · +{tk} TK · {total} TK so far",
    "tk.buyFailed":"{name} could not be bought ({price} APK): {error}",
    "tk.claimFailed":"{name}: the sale could not be claimed · {error}",
    "tk.tradeRetry":"Trade failed, trying once more: {error}",
    "tk.relistFailed":"{name} could not be listed again at {price} APK: {error}",
    "tk.handoff":"{name} (last listing) bought for {apk} APK · traded to {to} (+{tk} TK), listed there again",
    "tk.handoffFailed":"{name} could not be traded to this account: {error}",
    "tk.loginFailed":"Could not connect: {error}",
    "tk.failed":"TK transfer stopped: {error}",
    "tk.doneTarget":"TK transfer finished · {tk} TK transferred (target {target}) · {apk} APK spent · {rounds} round(s)",
    "tkl.start":"TK + APK loop started · {main} · target {target} TK",
    "tkl.done":"TK + APK loop finished · {tk} TK transferred (target {target}) · {apk} APK moved · {cycles} round(s)",
    "tkl.stopped":"TK + APK loop stopped · {tk} TK transferred · {cycles} round(s)",
    "tkl.noListings":"TK + APK loop: no usable listing left on the side accounts · {tk} TK transferred · {cycles} round(s)",
    "tkl.noProgress":"TK + APK loop: a round moved neither APK nor TK · {tk} TK transferred · {cycles} round(s)",
    "tkl.limit":"TK + APK loop: round limit reached · {tk} TK transferred",
    "tkl.failed":"TK + APK loop stopped: {error} · {tk} TK transferred",
    "tk.apkOut":"APK ran out · TK transfer stopped · {tk} TK transferred · {apk} APK spent",
    "tk.noListings":"No usable listing left on the side accounts · TK transfer stopped · {tk} TK transferred · {apk} APK spent",
    "tk.whyNone":"{listed} listing(s) on the side accounts, none usable · {low} under the minimum player price {min} TK (highest {top}) · {apk} over {maxApk} APK · {owned} of a player main already has ({names})",
    "tk.stopped":"TK transfer stopped · {tk} TK transferred · {apk} APK spent",
    "tk.summaryError":"TK transfer stopped with an error · {tk} TK transferred · {apk} APK spent",
    "tk.pausedTask":"{task} stopped for TK Transfer",
    "tk.resumedTask":"{task} started again",
    "tk.resumeFailed":"{task} could not start again: {error}",
    "gt.started":"Guild tasks started · Sign Free Agent on {accounts} account(s) · {skipped} skipped (no alliance / already done)",
    "gt.accountDone":"Sign Free Agent done",
    "gt.failed":"Sign Free Agent: {error}",
    "gt.finished":"Guild tasks finished · {ok} done · {already} already done · {failed} failed",
    "gt.resumeFailed":"{task} could not start again: {error}",
    "apk.start":"APK transfer started · to {main} · {sides} account(s) · {mode}",
    "apk.plan":"{eligible} of {total} account(s) eligible · {transfers} transfer(s)",
    "apk.failed":"APK transfer stopped: {error}",
    "apk.loginFailed":"Could not be read: {error}",
    "apk.findStopped":"Finding cheap players stopped: {error} · the listed ones are still finished",
    "apk.mainNoTk":"Main's TK ({tk}) does not cover another player's salary · no more players from other accounts",
    "apk.claimFailed":"{name}: the sale could not be claimed · {error}",
    "apk.listFailed":"{name} could not be listed at {price} {currency}: {error}",
    "apk.buyFailed":"{name} could not be bought ({price} {currency}): {error}",
    "apk.tradeFailed":"Trade to the main account failed: {error}",
    "apk.done":"APK transfer finished · {n}/{of} transfer(s) · main got {apk} APK (fee {feeApk}) · {tix} TIX (fee {feeTix})",
    "apk.partial":"APK transfer finished with gaps · {n}/{of} transfer(s) · main got {apk} APK (fee {feeApk}) · {tix} TIX (fee {feeTix})",
    "apk.nothingEligible":"APK transfer: no account has the minimum balance",
    "apk.noPlayers":"APK transfer: no cheap player could be found or listed",
    "apk.stopped":"APK transfer stopped · {n}/{of} transfer(s) · {apk} APK · {tix} TIX",
    "apk.summaryError":"APK transfer stopped with an error · {n}/{of} transfer(s) · {apk} APK · {tix} TIX",
    "apk.pausedTask":"{task} stopped for APK Transfer",
    "apk.resumedTask":"{task} started again",
    "apk.resumeFailed":"{task} could not start again: {error}",
    "ds.start":"Daily Slot started · {n} account(s)",
    "ds.done":"Daily Slot finished · {spun} spun · {already} had already spun · {failed} failed",
    "ds.failed":"Daily Slot stopped: {error}",
    "ds.spun":"Daily Slot · {prizes}",
    "ds.spinFailed":"Daily Slot could not be spun: {error}",
    "vp.games":"{n} new NBA game(s) read · prediction renewed ({total} in total)",
    "vp.gameUpdate":"The game moved {n} player value(s) · prediction error {mae} TK · direction right {direction}%",
    "at2.askRole":"{player} has roles both ways ({roles}) · waiting for your choice",
    "at2.roleChosen":"Choice for {player}: {dir}",
    "eq.batchDone":"Collections · {ok}/{total} set(s) registered on {accounts} account(s)",
    "sk.autoDone":"Skills plan · {hit}/{total} player(s) on a chosen skill · {shuffles} shuffle(s) · {changes} change(s)",
    "sk.autoFailed":"Skills plan failed: {error}",
    "eq.equipped":"{name} put on {player}",
    "eq.unequipped":"{player}: gear taken off",
    "eq.unequippedAll":"Gear taken off the whole roster",
    "eq.quickEquipped":"Quick equip · {count} player(s)",
    "eq.manyDone":"Bulk {mode} · {ok}/{total} piece(s) at the target ({target})",
    "eq.refineDone":"{name} refine {from} → {level} · {tries} tries",
    "eq.enchantDone":"{name} enchant {pct}% · {tries} scroll(s)",
    "eq.materialsDone":"Materials upgraded on {ok}/{accounts} account(s)",
    "eq.dismantleStart":"Dismantle started · up to +{plus} and up to {rarity} · {accounts} account(s)",
    "eq.dismantled":"Dismantled {count} piece(s) · {rewards}",
    "eq.dismantleDone":"Dismantle done on {ok}/{accounts} account(s)",
    "eqstep.many":"{done}/{total} · {name}",
    "eqstep.equip":"{name} → {player}",
    "eqstep.unequip":"{player}",
    "eqstep.quickEquip":"{player}",
    "inj.failed":"NBA injury list could not be read: {error}",
    "qz.summary":"Daily Quiz result · {done}/{total} account(s) finished · {bank} known question(s)",
    "ch.noMatch":"Cheer: {target} is not in a match · no match found, nothing was sent",
    "ch.sent":"Cheered for {target} (+5 morale)",
    "ch.start":"Cheer started · targets: {targets} · {count} account(s)",
    "ch.full":"{target}: morale {morale} · cheering stops",
    "ch.runDone":"Cheer finished · {sent} cheer(s) for {targets} target(s)",
    "ch.noneLeft":"No cheers left today · skipped",
    "ch.refused":"Cheer for {target} refused: {error}",
    "ch.failed":"Cheer failed ({target}): {error}",
    "ch.summary":"Cheer result · {ok}/{total} account(s) cheered for {target}",
    "cs.start":"Chat started · {count} message(s) · every {interval} s · loops {loops}",
    "cs.blocked":"The game blocked this account's chat ({error}) · its messages are skipped",
    "cs.cooldown":"Chat: still in cooldown ({sec} s) · message skipped",
    "cs.unconfirmed":"Chat: \"{text}\" sent but not seen in the chat yet",
    "cs.failed":"Chat error: {error}",
    "cs.summary":"Chat finished · {sent} message(s) sent · {failed} failed · {loops} loop(s)",
    "pvp.start":"PVP started · {count} account(s)",
    "pvp.pausedTask":"{task} stopped for PVP",
    "pvp.resumedTask":"{task} started again",
    "pvp.resumeFailed":"{task} could not start again: {error}",
    "so.newMessage":"New message from {from} ({count} unread)",
    "so.newRequest":"New friend request from {from}",
    "so.request":"Friend request sent · {name}",
    "so.accept":"Friend request accepted · {name}",
    "so.decline":"Friend request declined · {name}",
    "so.cancel":"Sent request cancelled · {name}",
    "so.remove":"Removed from the friend list · {name}",
    "so.friendSigned":"Signed {name} from {friend}'s Scout",
    "so.unblock":"Unblocked · {name}",
    "pvp.waitArena":"PVP arena is closed · PVP starts as soon as it opens (Auto Play keeps playing until then)",
    "pvp.arenaOpened":"PVP arena opened · starting PVP",
    "gs.kicked":"{service} connection dropped: {by} signed the account in · it signs in again on its next request",
    "gs.kickedByGame":"{service} connection dropped: the account was opened in the game (a browser) · it signs in again on its next request",
    "gs.pingPong":"{service} and {by} keep taking the account from each other ({count}×) · waiting {sec} s before signing in again",
    "gs.gaveUp":"{service}: the account was opened elsewhere {count} times in 10 minutes ({by}) · stopped signing in again so the two do not keep kicking each other",
    "ge.salaryUpdated":"The game finished the daily salary update · players and account health are refreshed now",
    "ml.claimed":"Mail rewards claimed · {count} mail(s) · {items}",
    "ml.claimedAll":"Every mailbox claimed · {mails} mail(s) on {accounts} account(s) · {items}",
    "ml.claimedAllPart":"Mailboxes claimed · {mails} mail(s) on {accounts} account(s) · {items} · {failed} could not be claimed",
    "ml.failed":"Mail rewards could not be claimed: {error}",
    "bp.started":"Battle Pass free rewards started · {accounts} account(s)",
    "bp.claimed":"Battle Pass rewards claimed · {count} reward(s) · {items}",
    "bp.claimedAll":"Battle Pass free rewards claimed · {rewards} reward(s) on {accounts} account(s) · {items}",
    "bp.failed":"Battle Pass failed: {error}",
    "pvp.waitMatch":"Already in a match · PVP will try when it ends",
    "pvp.matchStarted":"PVP match {n} started · {left} attempt(s) left",
    "pvp.matchDone":"PVP match {n} finished · {left} attempt(s) left",
    "app.rendererGone":"The app window crashed ({reason}) and was reloaded; the tasks went on",
    "pvp.findFailed":"Find PVP Match refused (#{n}): {error}",
    "pvp.inactive":"PVP task stopped because PVP is not active right now",
    "pvp.failed":"PVP stopped: {error}",
    "sh.fillPlan":"{plan} made · {n} player(s) · {total} card(s) to buy",
    "run.added":"{n} account(s) added to the running job · {busy} were already working",
    "pvp.noReply":"The game did not answer ({error}) · PVP goes on in {s} s where it was ({n}/{max})",
    "pvp.resultDone":"PVP result · completed · {played} match(es) played",
    "pvp.resultCut":"PVP result · interrupted ({reason}) · {played} match(es) played · {left} attempt(s) left",
    "pvp.summary":"PVP result · {done}/{total} account(s) completed · {played} match(es) in total",
    "pair.plan":"Own-account pairing · {mains} main account(s) · {partners} possible partner(s)",
    "pair.summary":"Own-account pairing · {ours} match(es) against our own accounts · {other} against others · {none} not met · {skipped} without a partner (none free or the line too long)",
    "pair.partnerTaken":"The partner was paired with someone else",
    "lm.start":"Listing move started · {n} player(s) → {target}",
    "lm.done":"Listing move finished · {moved}/{total} moved to {target}{failed}",
    "lm.moved":"{name} · {from} → target · listed at {price} {currency}",
    "lm.carded":"{name} · {from} → target · made a card",
    "lm.startCards":"Listing move started · {n} player(s) → {target} · made into cards there",
    "lm.paused":"Listing move paused",
    "lm.resumed":"Listing move resumed",
    "lm.retry":"Continuing the last listing move · {n} player(s) (the same listings) · {gone} not on the market any more (in a roster)",
    "lm.connPaused":"The game did not answer {n} times in a row · listing move paused · press Continue",
    "at2.listDone":"{name} market listing completed · {listed}/{total}",
    "at2.mainTurn":"{name} (main) scouting",
    "at2.sideTurn":"{name} (side) opened · {funds} TK",
    "at2.cycle":"Cycle {cycle} / {total} starts",
    "at2.signed":"{player} signed · {price} TK",
    "at2.signFailed":"{player} could not be signed: {error}",
    "at2.toSpender":"{from} → {name} (Harcayıcı) · trading {count} player(s)",
    "at2.spenderTraded":"{from} gave {count} player(s) to {name} · {tk} TK",
    "at2.spenderTradeFailed":"{name} (Harcayıcı): trade failed · {error} · trying the next one",
    "at2.noSpender":"{name}: no Harcayıcı with enough TK · the players stay on this account",
    "at2.stokSkipped":"{player} (Stok): no Lv30+ account could sign it · left",
    "at2.leftForSpender":"{player} is left on {owner}'s Scout · that Harcayıcı signs it in its own turn",
    "at2.tempFriend":"{name} ↔ {owner}: friends for one Stok signing",
    "at2.tempFriendFailed":"{name} ↔ {owner}: friendship for Stok failed · {error}",
    "at2.tempUnfriendFailed":"{name} ↔ {owner}: the friendship could not be removed · {error}",
    "atp.pausedTask":"{task} stopped for a Harcayıcı trade",
    "atp.resumedTask":"{task} started again",
    "atp.resumeFailed":"{task} could not start again: {error}",
    "atp.servicePaused":"{service} paused for a Harcayıcı trade",
    "atp.serviceResumed":"{service} started again after the Harcayıcı trade",
    "atp.serviceResumeFailed":"{service} could not start again after the Harcayıcı trade: {error}",
    "cfp.pausedTask":"{task} stopped for Kart Fabrikası",
    "cfp.resumedTask":"{task} started again",
    "cfp.resumeFailed":"{task} could not start again: {error}",
    "cfp.servicePaused":"{service} paused for Kart Fabrikası",
    "cfp.serviceResumed":"{service} started again after Kart Fabrikası",
    "cfp.serviceResumeFailed":"{service} could not start again after Kart Fabrikası: {error}",
    "cf.start":"Kart Fabrikası started · {made}/{goal} · {sides} side(s), {parallel} at once · max {price} TK",
    "cf.startCardRole":"Kart Fabrikası started · {made}/{goal} · {sides} side(s), {parallel} at once · max {price} TK + the Kart role players",
    "cf.done":"Kart Fabrikası finished · {made}/{goal} cards",
    "cf.stopped":"Kart Fabrikası stopped · {made} cards made",
    "cf.endReached":"End time reached, stopped ({time})",
    "cf.reset":"Kart Fabrikası reset · the count starts at 0 ({made} were made)",
    "cf.failed":"Kart Fabrikası stopped: {error}",
    "cf.tkShort":"Not started · the target has {funds} TK, the rest needs up to {need} TK (enough for ~{covers} players)",
    "cf.targetOutOfTk":"Kart Fabrikası stopped · the target has {funds} TK left, not enough for the next player",
    "cf.targetFull":"Kart Fabrikası stopped · the target roster is full of players that are not the factory's; make room there",
    "cf.holdersAdded":"{names} still hold factory players · they join this run",
    "cf.sidesMoved":"{name} reached its count · its side accounts went on for the others ({list})",
    "cf.signed":"{player} signed · {price} TK",
    "cf.callback":"Scout called back (free) · {left} left",
    "cf.befriended":"{name} added as a friend (to reach its Scout)",
    "cf.friendLimit":"Signing from friends refused for today · {error}",
    "cf.traded":"{count} player(s) to the target · {tk} TK",
    "cf.tradeFailed":"Trade to the target failed: {error}",
    "cf.dupFired":"{player} is the target's own player too · fired on the side",
    "cf.made":"{count} card(s) made · {made}/{goal}",
    "cf.makeFailed":"Make failed: {error}",
    "cf.makeRetry":"Make refused, will be tried again: {error}",
    "cf.prepare":"Card Factory preparation · {n} bench player(s) chosen to be made into cards",
    "cf.finishing":"Card Factory: no new players, the signed ones are made into cards, then it stops",
    "cf.finishStart":"Card Factory finishes the started players · {sides} on side accounts, {target} on the target",
    "cf.finished":"Card Factory stopped after finishing the started players · {made} cards",
    "cf.finishStalled":"Finishing moved nothing for 10 minutes · {left} player(s) still waiting",
    "cf.turnFailed":"Turn failed: {error}",
    "cf.gameWait":"The game asks to wait {sec} s ({event}){error}",
    "at2.friendSigned":"{name} signed {player} off {owner}'s Scout · {price} TK",
    "at2.spenderSigned":"{name} (Harcayıcı) signed {player} off a friend's Scout · {price} TK",
    "at2.friendLimit":"{name}: signing from friends refused for today · {error}",
    "at2.friendSyncFailed":"Friend network could not be updated: {error}",
    "at2.friendsFailed":"{name}: friend list could not be read · {error}",
    "fn.added":"{spender} ↔ {side} are friends",
    "fn.failed":"Friendship {spender} ↔ {side} failed: {error}",
    "fn.setupDone":"Friend network ready · {done}/{total} new friendship(s) · {failed} failed",
    "fn.cleaned":"{count} old friend(s) removed from the Harcayıcı lists",
    "fn.removeFailed":"{spender}: a friend could not be removed · {error}",
    "at2.callback":"Scout called back · {left} left",
    "at2.callbackItem":"Callback item used · {left} left",
    "at2.noCallbackItems":"{name}: no Callback item left",
    "at2.callbackItemFailed":"Callback item could not be used: {error}",
    "at2.synthAfter":"Auto Trade is over · card synthesis started (No Team, then Team)",
    "at2.synthBusy":"Synthesis is already running · not started again",
    "at2.synthFailed":"Synthesis could not start: {error}",
    "ad.start":"Automatic Draft started · {count} account(s)",
    "db.start":"Run in order · {steps} system(s) on {count} account(s)",
    "db.pausedTask":"{task} stopped for Run in order",
    "db.resumedTask":"{task} started again",
    "db.resumeFailed":"{task} could not start again: {error}",
    "db.stepFailed":"{step}: {error} · on to the next system",
    "db.done":"Run in order finished",
    "db.stopped":"Run in order stopped",
    "db.resumed":"Run in order goes on where it was · {steps} system(s) on {count} account(s)",
    "ad.done":"Automatic Draft finished · {picked} player(s) picked",
    "ad.stopped":"Automatic Draft stopped",
    "ad.joined":"Joined room {slot} first · looking at the players",
    "ad.joinFailed":"Could not join room {slot}: {error}",
    "ad.pool":"Room {slot}: {count} player(s) with a role · {extra} more account(s) join",
    "ad.noPick":"Room {slot}: nothing to pick for this account",
    "ad.pickFailed":"Pick failed: {error}",
    "ad.roomDone":"Room {slot} is over · the picked players are handed on",
    "ad.handFailed":"Drafted players could not be handed on: {error} · they stay in the Draft list",
    "ad.handRetry":"Handing on failed ({error}) · trying again in 30 s",
    "ad.mainFull":"Main's roster is full · the players are moved by themselves once there is room (tried every 5 minutes)",
    "ad.noSpender":"No free Harcayıcı with room and TK · the account lists them itself",
    "ad.error":"Automatic Draft: {error}",
    "df.toSpender":"{names} → {name} (Harcayıcı)",
    "at2.converted":"{count} player(s) turned into cards: {names}",
    "at2.makeFailed":"Make failed: {error}",
    "at2.makeRetry":"Make refused, tried again: {error}",
    "at2.unload":"Main is full · giving players to {name}",
    "at2.traded":"Trade with {side} · main gave {give}, got {take} · {tk} TK",
    "at2.tradeFailed":"Trade with {side} failed: {error}",
    "at2.tradeStuck":"Trade with {side} failed again: {error}",
    "at2.dupNextSide":"{names} already on {side} · kept for the next side",
    "at2.idleSkipped":"{count} side account(s) had nothing to do · not signed in",
    "at2.synthAfterCustomer":"Auto Trade is over · Synthesis started on {name} (Customers › Cards)",
    "at2.synthNotMain":"Synthesis was not started · it works on Main only, this run's main was {name}",
    "mt.stopped":"The game is down (maintenance?) · every automation is stopped",
    "mt.resumed":"The game is back · the stopped automations start again",
    "mt.back":"The game is back · the automations stay stopped until you resume them",
    "fn.trimmed":"{count} extra Harcayıcı friendship(s) removed",
    "fn.fullSkipped":"{count} account(s) with a full friend list were left out",
    "at2.dupOnMain":"{names} is already on main · Make did not solve it. Fix it and continue.",
    "at2.mainFunds":"Main ({name}) lacks TK: has {funds}, needs {need}. Fix it and continue.",
    "at2.mainFull":"Main ({name}) is full and no side could take its players. Fix it and continue.",
    "at2.sideFunds":"{name}: not enough TK ({funds} / {need}) · account skipped",
    "at2.mainFundsSkip":"{name}: has {funds} TK, {player} costs {need} TK · not bought, cheaper ones are still bought",
    "at2.mainBudget":"Main ({main}) has TK for {left} more · {player} ({need} TK) is not bought for it",
    "at2.mainFundsWait":"Main ({main}) has {funds} TK · {names} wait on {side} (moved when there is TK)",
    "at2.held":"{name} is kept on the side (Hold)",
    "at2.firedNoDisc":"{name} was not signed 5% off · fired (Auto Pricing)",
    "at2.leftovers":"Auto Trade is stopping/pausing · first {cheap} cheap player(s) go to main or are fired, {kept} Satılabilir / Stok on sides go to a spender or the market, {count} spender(s) list their players (~{seconds} s)",
    "sh.ownedParked":"{player} is in every fitting roster · {buyer} parked its own copy to sign the new one",
    "sh.ownedFailed":"{player} is in every fitting roster and the already-owned way failed: {error}",
    "sh.ownedRestoreFailed":"{player}: the original could not be brought back from the market (9,999,999 TIX) · {error}",
    "sh.toSide":"{player} · {from} → {side} (it lists it)",
    "sh.queued":"{player} ({owner}'s Scout) waits for the friend Scout window · {buyer} signs it in {min} min",
    "sh.waitDropped":"{player} is gone from {owner}'s Scout · removed from the waiting list",
    "sh.waitRound":"Friend Scout windows opened: {count} player(s) checked · {signed} handled, {dropped} gone",
    "inj.capWait":"{source}: over the salary cap · not stopping, trying again every minute for up to {min} min (Scout Hunter / Auto Draft / Auto Trade usually fix it at once)",
    "inj.friendWindow":"{name} ({slot}): the only fitting players are on friends' Scouts, which can be signed in the last 10 minutes before they reset · the first opens in {min} min (own Scout has none)",
    "inj.leaveFailed":"{name} could not be listed or fired: {error}",
    "sh.toSideFailed":"{player} could not be given to a side account: {error} · Main lists it",
    "ea.reset":"Elite Ascent progress reset · back to floor 1",
    "ea.resetFailed":"Elite Ascent could not be reset: {error}",
    "pf.reset":"Professional progress reset · conference choice and a new 82-game season",
    "pf.resetFailed":"Professional could not be reset: {error}",
    "inj.viewOpened":"Opened in the browser · close the window to open the next one",
    "inj.viewFailed":"Could not be opened in the browser: {error}",
    "inj.viewCrashed":"The browser page crashed after {sec} s",
    "inj.viewClosed":"Browser closed · it was open {sec} s",
    "inj.blocked":"Injured starter(s): {names} · matches wait ({source}) until healed or replaced",
    "inj.needsHelp":"No healthy bench player · {anesthesia} Anesthesia in the bag (Bag → Anesthesia)",
    "inj.cleared":"No injured starter any more · matches go on",
    "inj.swapped":"{out} (injured) → bench · {in} starts",
    "inj.slotFilled":"Empty starter position {slots} filled · {lineup}",
    "inj.slotNoBench":"Empty starter position {slots} · no healthy player to put there",
    "inj.slotFillFailed":"Empty starter position could not be filled: {error}",
    "inj.swapFailed":"Lineup could not be changed: {error}",
    "inj.restored":"{out} is healthy again · back in the starting five ({in} → bench)",
    "inj.healed":"{name} healed with Anesthesia · {until}",
    "inj.healFailed":"{name} could not be healed: {error}",
    "bg.cardOpened":"{item} opened · {player}",
    "bg.cardNotListed":"{n} opened player(s) were not found in the roster, so they are not in the list",
    "bg.cardStopped":"Random cards stopped at {done}/{total}: {error}",
    "bg.cardFailed":"Random card could not be opened: {error}",
    "eq.outfitStart":"First five: {rarity} gear on {accounts} account(s)",
    "eq.outfitDone":"First five ({rarity}): {accounts} account(s) · {crafted} crafted · {equipped} put on · {short} short of materials · {errors} error(s)",
    "eq.starEnhStart":"First five enhance: {rarity} and up to +{target} on {accounts} account(s)",
    "eq.starEnhDone":"First five enhance +{target}: {accounts} account(s) · {reached}/{pieces} piece(s) at +{target} · stones ran out on {stoneOut} · {errors} error(s)",
    "eq.refineBatchStart":"Bulk refine: {rarity} and up to refine {target} on {accounts} account(s)",
    "eq.enchantBatchStart":"Bulk enchant: {rarity} and up to {target}% on {accounts} account(s) · at most {tries} scroll(s) a piece",
    "eq.enchantBatchDone":"Bulk enchant {target}%: {accounts} account(s) · {reached}/{pieces} piece(s) at {target}% · {scrolls} scroll(s) used · scrolls ran out on {scrollOut} · {errors} error(s)",
    "eq.refineBatchDone":"Bulk refine {target}: {accounts} account(s) · {reached}/{pieces} piece(s) at refine {target} · Ore ran out on {oreOut} · {errors} error(s)",
    "eq.convertBatchStart":"Bulk convert ({what}) on {accounts} account(s)",
    "eq.exclusiveStart":"Exclusive: {pieces} piece(s) on {accounts} account(s)",
    "eq.exclusiveDone":"Exclusive: {accounts} account(s) · {crafted} crafted · {equipped} put on · {errors} error(s)",
    "eq.convertBatchDone":"Bulk convert: {accounts} account(s) · {stones} Refine Stone(s) made · {errors} error(s)",
    "bg.fundsDone":"Funds Exchange: {used} item(s) used on {accounts} account(s) · +{gained} TK",
    "bg.fundsDoneStopped":"Funds Exchange: {used} item(s) used on {accounts} account(s) · +{gained} TK · {stopped} account(s) stopped",
    "bg.giftsDone":"Gift boxes: {used} opened on {accounts} account(s) · {got}",
    "bg.giftsDoneStopped":"Gift boxes: {used} opened on {accounts} account(s) · {got} · {stopped} account(s) stopped",
    "sh.start":"Exclusive equipment: {items} piece(s) on {accounts} account(s)",
    "sh.done":"Exclusive equipment: {bought} bought, {failed} failed on {accounts} account(s) · PVP {pvp} · Guild {guild} · Go-up {goup}",
    "sh.failed":"Exclusive equipment could not be bought: {error}",
    "sh.buyFailed":"{item} ({shop}) could not be bought: {error}",
    "sh.catalogFailed":"Shops could not be read: {error}",
    "sh.guildFailed":"Guild points could not be read: {error}",
    "bg.giftsStopped":"Gift boxes stopped at {done}/{total}: {error}",
    "bg.giftsFailed":"Gift box could not be opened: {error}",
    "bg.fundsStopped":"Funds Exchange stopped at {done}/{total}: {error}",
    "bg.fundsFailed":"Funds Exchange could not be used: {error}",
    "lc.unlisted":"{name} taken off the market",
    "lc.traded":"{name} · {from} → {to}",
    "lc.applied":"{name} · salary {before} → {after}",
    "lc.failed":"{name} · contract failed: {error}",
    "bg.used":"{item} used · X2 EXP until {until}",
    "rt.attached":"Rotation on · {mode} match",
    "rt.done":"Rotation done · {subs} substitution(s), {timeouts} timeout(s), {strategies} tactic change(s)",
    "rt.sub":"Rotation: {count} substitution(s) · Q{quarter} {time}",
    "rt.style":"Rotation mode: {style} (model = Mode 1 planned, fixed = Mode 2 fixed times)",
    "rt.timeout":"Rotation: timeout ({why}) · Q{quarter} {time}",
    "rt.strategy":"Rotation: {type} tactic → {name} (beats {vs})",
    "rt.subError":"Substitution refused: {error}",
    "rt.stopped":"Rotation stopped for this match",
    "tl.doneForUs":"{name}: every account of ours is out",
    "rt.propsAces":"Rotation: props asked · the aces are back on court",
    "tl.won":"Round {round} won {score} vs {opponent}",
    "tl.lost":"Round {round} lost {score} vs {opponent}",
    "rt.unknownType":"Match type {type} is not covered by rotation",
    "rt.attachFailed":"Rotation could not join the match: {error}",
    "rt.error":"Rotation: {error}",
    "tl.following":"Following {name} live · {count} account(s)",
    "tl.over":"{name} is over",
    "tl.autoStopped":"Auto Play stopped for the tournament · {count} account(s)",
    "tl.autoResumed":"Out of the tournament · Auto Play started again",
    "tl.resumeFailed":"Auto Play could not start again: {error}",
    "sh.started":"Scout Hunter started · {plan} · {players} player(s) on the list",
    "sh.stopped":"Scout Hunter stopped",
    "sh.endReached":"End time reached, stopped ({time})",
    "sh.drainStarted":"Scout Hunter stopped scanning · {n} waiting player(s) are still signed when their window opens",
    "sh.bought":"{player} signed from {owner}'s Scout by {buyer} · {price} TK",
    "sh.listed":"{player} listed · {price} {currency}",
    "sh.fired":"{player} was not signed 5% off · fired (Auto Trade pricing)",
    "sh.befriended":"{buyer} and {owner} became friends (to sign)",
    "sh.notBought":"{player} ({owner}'s Scout) was not signed · {reason}",
    "sh.refreshed":"Scout refreshed with a daily refresh · {left} left",
    "sh.itemUsed":"Scout refreshed with a Callback item · {left} item(s) left",
    "sh.refreshFailed":"Scout could not be refreshed · {error}",
    "bg.useFailed":"X2 EXP could not be used: {error}",
    "at2.secretSigned":"Secret player signed · {price} TK → {revealed}",
    "at2.secretFired":"Secret player {player} is of no use · fired",
    "at2.stopDetached":"Auto Trade steps still running were left behind · stopping now",
    "at2.stopForced":"Auto Trade did not stop in 10 s · its connections were closed",
    "at2.noSpenderList":"{name}: no free Harcayıcı · it lists its players itself",
    "at2.tradeLanded":"Trade with {side}: the game did not answer ({error}) but the players moved · counted as done",
    "at2.leftoversDone":"The work before the stop is done: cheap players and the spenders' players",
    "at2.mainOutOfTk":"Main ({main}) has {funds} TK · not enough for the cheap players, Auto Trade stopped. Send TK to main and press Continue.",
    "at2.firedNoTk":"{name} fired · main's TK was not enough",
    "at2.settleFailed":"{name}: the cheap players could not go to main · {error}",
    "at2.prepStarted":"Preparing: bench decisions of {count} account(s)",
    "at2.prepDone":"Preparation done · {count} account(s)",
    "at2.preflightFailed":"The bench list of {count} account(s) could not be read ({names}): {error}",
    "at2.prepFailed":"Preparation stopped: {error}",
    "at2.leftoversFailed":"Spender listing before the stop did not finish: {error}",
    "at2.listed":"{name} listed · {price} {currency}",
    "at2.fired":"{name} fired",
    "at2.fireFailed":"{name} could not be fired: {error}",
    "at2.listFailed":"{name} could not be listed: {error}",
    "at2.cardsReset":"Star card counts were reset",
    "at2.cardScan":"Card scan of the main account finished",
    "at2.cardScanFailed":"Card scan failed: {error}",
    "at2.baseSellable":"{player} signed at {salary} (Base {base}) · treated as Satılabilir",
    "dr.rewardsClaimed":"Task rewards claimed · {count} task(s) · {xp} XP · {items}",
    "dr.rewardsFailed":"Task rewards could not be claimed: {error}",
    "drstep.rewards":"Collecting rewards",
    "dr.rewardsManual":"{accounts} account(s) checked · {count} task reward(s) claimed",
    "dr.rewardsBadge":"✓ {count} claimed · {xp} XP",
    "eq.scanned":"Equipment scanned · {gear} items ({equipped} equipped) · {ore} Refine Ore · {scroll} Scroll · {sets}/{total} sets · {seconds}s",
    "eq.failed":"Equipment error: {error}",
    "eq.stopped":"Equipment job stopped",
    "eq.converted":"{fabric} {rarity} Fabric → {stone} Refine Stone · Fabric left {left} · Refine Stone {stones}",
    "eq.crafted":"Crafted {count} × {name}",
    "eq.enchanted":"{name} enchanted · {pct}% · ATK {off} · DEF {def} · Scroll left {scroll}",
    "eq.enhanced":"{name} is now +{level}",
    "eq.enhanceFailed":"{name} +{level} enhance failed",
    "eq.enhanceDone":"{name} +{from} → +{level} · {tries} tries · {fails} failed",
    "eq.noStone":"{name}: Refine Stone ran out · +{from} → +{level} (target +{target}) · stopped",
    "os.fillerTaken":"{name} taken back from the market to make room",
    "os.fillerKept":"{name} signed from the Scout so the roster stays at 5 (kept)",
    "os.parked":"Roster copy parked on the market (equipment, skill and lineup remembered)",
    "os.restored":"{name} back in the roster · equipment and skill back on, the starting five checked at the end {problems}",
    "os.temporary":"{name} is in the roster as a temporary player · the game never lets a temporary player be sold, so this listing cannot be taken back while it is there",
    "os.failed":"{name}: the already-owned workaround failed · {error}",
    "os.restoreFailed":"{name}: the original could not be brought back · {error}",
    "os.skipScout":"{player} is already in the roster and there is no own listing to make room · skipped",
    "eq.eventReward":"Equipment event reward: {reward}",
    "eq.refined":"{name} Refine {from} → {level} · Ore left {ore}",
    "eq.refineFailed":"{name} Refine {from} failed · Ore left {ore}",
    "eq.refineDowngraded":"{name} Refine {from} → {level} downgraded · Ore left {ore}",
    "eq.registered":"{name} · {count} piece(s) registered",
    "eq.setCompleted":"{name} completed · {count} piece(s) registered",
    "eq.setAlready":"{name} is already complete",
    "eq.prepareStart":"Preparing {name} · {crafts} craft(s) · {enhances} enhance(s)",
    "eq.prepareShort":"{name} cannot be prepared · missing: {short}",
    "eqstep.login":"Getting the session",
    "eqstep.bag":"Reading the bag",
    "eqstep.collections":"Reading collections",
    "eqstep.recipes":"Reading recipes",
    "eqstep.convert":"{count} conversion(s)",
    "eqstep.craft":"{count} × {name}",
    "eqstep.enchant":"{name}",
    "eqstep.enhance":"{name} +{level} → +{target} · try {tries}",
    "eqstep.refine":"{name} Refine {level}",
    "eqstep.register":"{name}",
    "eqstep.prepare":"{name} · step {done}/{total}"
  },
  get fil() { return filOf(this.en); }
};
// Shared login / navigation steps are logged by many services without a code;
// their fixed English text is shown in the page language.
const KNOWN_TEXT={
  'Refreshing sign-in screen…':{tr:'Giriş ekranı yenileniyor…'},
  'Opening DreamTeam…':{tr:'DreamTeam açılıyor…'},
  'Signing in…':{tr:'Giriş yapılıyor…'},
  'Returning to Stadium…':{tr:'Stadium\'a dönülüyor…'},
  'Opening Match…':{tr:'Match ekranı açılıyor…'},
  'Refreshing the Match screen…':{tr:'Match ekranı yenileniyor…'}
};
const LOCALE={tr:'tr-TR',en:'en-US',fil:'fil-PH'};
const fmtParam=(key,value,lang)=>key==='opponent'?String(value||''):value==null?'—':key==='start'?fmtTrTime(value,LOCALE[lang]):typeof value==='number'?value.toLocaleString(LOCALE[lang]):String(value);
// Text for a service code in the page language; falls back to the English message.
function msgText(t,code,params={},fallback=''){
  if(code==='tn.accountDone'||code==='tstep.outcome')return outcomeText(t,params);
  if(code==='tn.report'){
    const rows=params.rows||[];const ok=rows.filter(r=>REPORT_OK.has(r.outcome));const not=rows.filter(r=>!REPORT_OK.has(r.outcome));
    const m=MSG[t.lang]||MSG.en;
    return [ok.length?`${ok.map(r=>r.name).join(', ')} ${m['report.ok']}`:'',not.length?`${not.map(r=>`${r.name} (${outcomeText(t,r)})`).join(', ')} ${m['report.not']}`:''].filter(Boolean).join(' · ');
  }
  if(code==='run.summary')return runSummaryText(t,params);
  const tpl=(MSG[t.lang]||MSG.en)[code];
  if(!tpl)return KNOWN_TEXT[fallback]?.[t.lang]||(t.lang==='tr'?legacyTr(fallback):t.lang==='fil'?(FIL[KNOWN_TEXT[fallback]?.en||fallback]??KNOWN_TEXT[fallback]?.en??fallback):fallback);
  return tpl.replace(/\{(\w+)\}/g,(_,k)=>fmtParam(k,params?.[k],t.lang));
}
// One batch line of a run (run-summary.cjs): "12 bought · 11 listed · 2 failed (Reason: …) [A, B]"
function runSummaryText(t,{items=[],failN=0,reasons=[],names=[]}={}){
  const m=MSG[t.lang]||MSG.en;const fill=(tpl,k,v)=>tpl.replace('{'+k+'}',typeof v==='number'?v.toLocaleString(LOCALE[t.lang]):v);
  const parts=items.map(i=>fill(m['rs.'+i.k]||MSG.en['rs.'+i.k]||'{n} '+i.k,'n',i.n));
  if(failN){
    let f=fill(m['rs.failed'],'n',failN);
    if(reasons.length)f+=' ('+fill(m['rs.reason'],'reason',reasons.length===1?reasons[0].r:reasons.map(r=>r.r+' ('+r.n+')').join(', '))+')';
    if(names.length)f+=' ['+names.join(', ')+']';
    parts.push(f);
  }
  return parts.join(' · ');
}
const outcomeText=(t,{outcome,details})=>`${t[`tournamentOutcome_${outcome}`]||outcome}${details?` · ${details}`:''}`;
function tradeStatusText(t,rt){
  if(rt.status==='starting')return msgText(t,'th.connecting');
  if(rt.status==='running'){
    const main=msgText(t,rt.phase==='base'?'th.runBase':'th.runListings',{page:rt.page,total:rt.totalPages,count:rt.count});
    return rt.etaSeconds?`${main} · ${msgText(t,'th.eta',{eta:rt.etaSeconds})}`:main;
  }
  if(rt.status==='done'&&rt.durationSeconds!=null){
    const main=msgText(t,'th.done',{count:rt.count,base:rt.baseCount,seconds:rt.durationSeconds});
    return rt.stoppedByPrice?`${main} · ${msgText(t,'th.priceStopShort')}`:main;
  }
  if(rt.status==='stopped')return msgText(t,'th.stopped',{count:rt.count});
  if(rt.status==='error')return msgText(t,'th.failed',{error:rt.error||rt.message});
  return rt.message||'';
}
// @strip-begin(basic)
function scheduleText(t,s){
  if(s.scheduleType!=='task')return s.result==='disabled'?msgText(t,'sch.disabled'):(s.message||'');
  if(!s.started)return msgText(t,'sch.waiting');
  if(s.phase==='done')return msgText(t,`sch.${s.result||'completed'}`);
  if(s.phase==='preparing')return msgText(t,'sch.preparing',{time:s.runAt?new Date(s.runAt).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'}):'—'});
  return msgText(t,`sch.${s.phase}`,{count:(s.resume||[]).length},s.message||'');
}
// @strip-end
const fmtTk = value => value == null || value === '' ? '—' : /TK$/i.test(String(value).trim()) ? String(value).trim() : `${fmtNumber(value)} TK`;
const moneyNumber = value => { const raw=String(value??'').replace(/TK/ig,'').trim().replace(/\s/g,'').replace(/\.(?=\d{3}(?:\D|$))/g,'').replace(',','.'); const n=Number(raw.replace(/[^0-9.-]/g,'')); return Number.isFinite(n)?n:null; };
const fmtExp = stats => stats?.expCurrent != null && stats?.expMax != null ? `${fmtNumber(stats.expCurrent)} / ${fmtNumber(stats.expMax)}` : '—';

function Status({ runtime, t }) {
  const s = runtime?.status || 'stopped';
  // the account's daily match count is played or the game's daily PK limit is reached (user 2026-12-14):
  // it only waits for the next day (19:00 TR), so it does not look running
  const doneToday = s==='running' && !runtime?.phase && (runtime?.messageCode==='ap.pkDone' || runtime?.message==='Daily PK limit reached');
  const cls = doneToday ? 'muted' : ['running','preparing','starting'].includes(s) ? 'ok' : s==='error' ? 'bad' : s==='stopping' ? 'warn' : 'muted';
  const label = doneToday?t.apDoneToday:runtime?.phase==='daily'?t.dailyPhase:runtime?.phase==='helper'?t.helperPhase:runtime?.phase==='secretArena'?t.secretPhase:s==='running'?t.running:s==='preparing'||s==='starting'?t.preparing:s==='error'?t.error:t.stopped;
  // the opponent of the last Quick Play (like Go-up); orange when it is one of the user's accounts
  return <span className={`pill ${cls}`} title={label+(runtime?.opponent&&s==='running'?` · ${t.apVs} ${runtime.opponent}`:'')}><i/>{label}{runtime?.mode&&runtime.mode!=='socket' ? ` · ${runtime.mode}`:''}{runtime?.opponent&&s==='running'?<span className={runtime.opponentOwn?'ap-vs own':'ap-vs'} title={runtime.opponentOwn?t.apOwnOpponent:t.apOpponent}> · {t.apVs} {runtime.opponent}</span>:null}</span>;
}

// Daily (and alliance) tasks of one account: done/total, rewards waiting, what is left.
function TasksCell({ info, t }) {
  if (!info) return <span className="muted-text">—</span>;
  if (info.needsStart) return <span className="pill muted"><i/>{t.tasksNotStarted}</span>;
  const daily=info.list.filter(x=>!x.alliance); const alliance=info.list.filter(x=>x.alliance);
  const done=l=>l.filter(x=>x.completed).length;
  const ready=info.list.filter(x=>x.completed&&!x.claimed).length;
  const left=info.list.filter(x=>!x.completed);
  const tone=l=>done(l)===l.length?'ok':'warn';
  return <div className="task-cell" title={info.at?`${t.tasksUpdated} ${new Date(info.at).toLocaleTimeString()}`:''}>
    <div className="task-cell-top">
      <span className={`pill ${tone(daily)}`}><i/>{t.tasksDaily} {done(daily)}/{daily.length}</span>
      {alliance.length>0&&<span className={`pill ${tone(alliance)}`}><i/>{t.tasksAlliance} {done(alliance)}/{alliance.length}</span>}
      {ready>0&&<span className="pill gift" title={t.tasksReadyHint}>🎁 {ready} {t.tasksReadyShort}</span>}
    </div>
    {left.length>0&&<div className="task-cell-left">{left.map(x=><span key={x.taskId} className={x.alliance?'alliance':''}>{x.title} <b>{x.progress}/{x.required}</b></span>)}</div>}
  </div>;
}

function DailyRoutineStatus({ entry, t }) {
  if (!entry) return null;
  const reward=entry.rewards?.count?<span className="pill muted" title={entry.rewards.at?new Date(entry.rewards.at).toLocaleTimeString():''}><i/>{msgText(t,'dr.rewardsBadge',{count:entry.rewards.count,xp:entry.rewards.xp})}</span>:null;
  return <>{dailyRoutinePill(entry,t)}{reward}</>;
}
function dailyRoutinePill(entry, t) {
  if (entry.status==='working') { const text=msgText(t,`drstep.${entry.step}`,{...entry.stepParams,opponent:entry.stepParams?.opponent?` · ${entry.stepParams.opponent}`:''}); return <span className="pill warn" title={text}><i/>{text}</span>; }
  if (entry.status==='done') return <span className="pill ok" title={entry.doneAt?new Date(entry.doneAt).toLocaleString():''}><i/>{t.dailyDone}</span>;
  if (entry.status==='error') return <span className="pill bad" title={entry.error||''}><i/>{t.dailyFailed}</span>;
  return <span className="pill muted"><i/>{t.dailyPending}</span>;
}

// Live Scout countdown from the end time (the old text stayed at its first value).
function ScoutTimer({ data }) {
  const now=useSyncExternalStore(subscribeClock,readClock,readClock);
  if(!data?.cooldownEnds)return <strong>{data?.timer||'—'}</strong>;
  const s=Math.max(0,Math.ceil((data.cooldownEnds-now)/1000));
  return <strong className={s===0?'scout-timer-zero':''}>{String(Math.floor(s/60)).padStart(2,'0')}:{String(s%60).padStart(2,'0')}</strong>;
}

// Auto Play status column: only these live messages are shown (user 2026-10-30: no
// "opening / loading" steps, no next-match time).
const AP_LIVE_SHOWN=/waiting for the game|retrying|failed|error|not reachable|PK limit|running match|PK place|match count/i;

function RewardStatus({ reward, t }) {
  const now=useSyncExternalStore(subscribeClock,readClock,readClock);
  if (!reward || reward.status==='idle') return <span>—</span>;
  const seconds = reward.nextAt ? Math.max(0,Math.ceil((new Date(reward.nextAt).getTime()-now)/1000)) : null;
  const clock = seconds==null ? null : `${String(Math.floor(seconds/3600)).padStart(2,'0')}:${String(Math.floor((seconds%3600)/60)).padStart(2,'0')}:${String(seconds%60).padStart(2,'0')}`;
  const total = reward.status==='completed' ? 6 : null;
  const tier = reward.tier ? `${total ?? reward.tier}/6` : total ? '6/6' : '';
  if (reward.status==='waiting') return <span className="pill ok" title={t.dailyReward}><i/>{[tier, clock||reward.timerText].filter(Boolean).join(' ')||'—'}</span>;
  if (reward.status==='checking') return <span className="pill warn"><i/>{t.rewardChecking}</span>;
  if (reward.status==='claiming') return <span className="pill warn"><i/>{tier||t.rewardClaiming}</span>;
  if (reward.status==='deferred') return <span className="pill muted"><i/>{t.rewardDeferred}</span>;
  if (reward.status==='reset-wait') return <span className="pill muted" title={t.rewardResetWait}><i/>{[tier, clock].filter(Boolean).join(' ')||'—'}</span>;
  if (reward.status==='completed') return <span className="pill ok" title={t.rewardCompleted}><i/>6/6</span>;
  if (reward.status==='unknown') return <span className="pill bad"><i/>{t.rewardUnknown}</span>;
  if (reward.status==='error') return <span className="pill bad"><i/>{t.error}</span>;
  return <span className="pill muted"><i/>{clock||'—'}</span>;
}

function AddAccountModal({ t, account, onClose, refresh, toast, settings }) {
  const [form,setForm]=useState({name:account?.name||'',login:account?.login||'',password:'',...(account?{}:{role:'side'})});
  const submit=async e=>{e.preventDefault();try{account?await api.accounts.update(account.id,form):await api.accounts.add(form);await refresh();onClose();}catch(err){toast(err.message,'error')}};
  return <Modal title={account?t.edit:t.addAccount} onClose={onClose}><form className="form" onSubmit={submit}><label><span>{t.name}</span><input autoFocus value={form.name} onChange={e=>setForm({...form,name:e.target.value})}/></label><label><span>{t.login}</span><input required value={form.login} onChange={e=>setForm({...form,login:e.target.value})}/></label><label><span>{t.password}</span><input type="password" required={!account} placeholder={account?'••••••••':''} value={form.password} onChange={e=>setForm({...form,password:e.target.value})}/></label>{!account&&<label><span>{t.newRole}</span><select value={form.role} onChange={e=>setForm({...form,role:e.target.value})}>{roleDefs(settings).map(d=><option key={d.id} value={d.id}>{d.name}</option>)}</select></label>}<div className="modal-actions"><button type="button" className="btn ghost" onClick={onClose}>{t.cancel}</button><button className="btn primary">{t.save}</button></div></form></Modal>;
}

function TradeAccountModal({ t, current, onClose, refresh, toast }) {
  const [form,setForm]=useState({name:current?.name||'Trade Account',login:current?.login||'',password:''});
  const submit=async e=>{e.preventDefault();try{await api.trade.saveAccount(form);await refresh();onClose();}catch(err){toast(err.message,'error')}};
  return <Modal title={t.tradeAccount} onClose={onClose}><form className="form" onSubmit={submit}><label><span>{t.name}</span><input value={form.name} onChange={e=>setForm({...form,name:e.target.value})}/></label><label><span>{t.login}</span><input required value={form.login} onChange={e=>setForm({...form,login:e.target.value})}/></label><label><span>{t.password}</span><input type="password" required={!current} placeholder={current?'••••••••':''} value={form.password} onChange={e=>setForm({...form,password:e.target.value})}/></label><div className="modal-actions"><button type="button" className="btn ghost" onClick={onClose}>{t.cancel}</button><button className="btn primary">{t.save}</button></div></form></Modal>;
}

function MainAccountStrip({ state, t }) {
  const profile=state.accountProfile||{};
  const main=state.accounts.find(a=>a.id===profile.mainAccountId);
  if(!main) return <div className="main-account-strip muted-main"><b>{t.mainAccount}</b><span>—</span></div>;
  const stats=profile.accounts?.[main.id]||{};
  return <div className="main-account-strip"><b>{t.mainAccount}: {main.name}</b><span>{t.level} {stats.level??'—'}</span><span>{t.exp} {fmtExp(stats)}</span><span>{t.tk} {fmtTk(stats.tk)}</span><span>{t.apk} {fmtNumber(stats.apk)}</span><span>{t.tix} {fmtNumber(stats.tix)}</span><span>{t.roster} {stats.roster!=null?`${stats.roster}/${stats.rosterMax??'—'}`:'—'}</span></div>;
}


// Press and hold a row's handle to drag it; the rows in between slide out of
// the way and the dropped row settles into its slot. Arrow keys on a focused
// handle move it one step. onCommit(ids) receives the new order.
const ROW_SHIFT='transform 200ms cubic-bezier(.2,.8,.2,1)';
function useRowReorder(ids,onCommit){
  const rows=useRef(new Map());
  const session=useRef(null);
  const [drag,setDrag]=useState(null);
  const [settle,setSettle]=useState(null);
  const rowRef=id=>el=>{if(el)rows.current.set(id,el);else rows.current.delete(id)};
  const commit=next=>{if(next.join()!==ids.join())onCommit(next)};
  const onPointerDown=(e,id)=>{
    if(e.button!==0)return;
    e.preventDefault();
    const rects=ids.map(x=>rows.current.get(x)?.getBoundingClientRect());
    if(rects.some(r=>!r))return;
    const from=ids.indexOf(id);
    session.current={id,from,to:from,rects,startY:e.clientY,dy:0};
    e.currentTarget.setPointerCapture?.(e.pointerId);
    setDrag({id,from,to:from,dy:0,height:rects[from].height});
  };
  const onPointerMove=e=>{
    const d=session.current; if(!d)return;
    const {rects,from}=d;
    const top=rects[0].top-rects[from].top, bottom=rects[rects.length-1].bottom-rects[from].bottom;
    const dy=Math.max(top,Math.min(bottom,e.clientY-d.startY));
    const center=rects[from].top+rects[from].height/2+dy;
    let to=from;
    // <= / >=: a row pushed against the first/last row takes that slot.
    for(let i=0;i<from;i++)if(center<=rects[i].top+rects[i].height/2){to=i;break;}
    for(let i=rects.length-1;i>from;i--)if(center>=rects[i].top+rects[i].height/2){to=i;break;}
    d.dy=dy;d.to=to;
    setDrag({id:d.id,from,to,dy,height:rects[from].height});
  };
  const onPointerUp=()=>{
    const d=session.current; if(!d)return;
    session.current=null;
    const next=[...ids];const [moved]=next.splice(d.from,1);next.splice(d.to,0,moved);
    // Where the row is on screen right now, so it can glide into its new slot.
    setSettle({id:d.id,top:d.rects[d.from].top+d.dy});
    setDrag(null);
    commit(next);
  };
  const onKeyDown=(e,id)=>{
    const step=e.key==='ArrowUp'?-1:e.key==='ArrowDown'?1:0;
    if(!step)return;
    e.preventDefault();
    const from=ids.indexOf(id),to=from+step;
    if(to<0||to>=ids.length)return;
    const next=[...ids];next.splice(from,1);next.splice(to,0,id);
    setSettle({id,top:rows.current.get(id)?.getBoundingClientRect().top,focus:true});
    commit(next);
  };
  useLayoutEffect(()=>{
    if(!settle)return;
    const el=rows.current.get(settle.id);
    if(!el||settle.top==null){setSettle(null);return;}
    const offset=settle.top-el.getBoundingClientRect().top;
    el.style.transition='none';
    el.style.transform=`translateY(${offset}px)`;
    el.getBoundingClientRect();
    el.style.transition=ROW_SHIFT;
    el.style.transform='';
    if(settle.focus)el.querySelector('.row-handle')?.focus();
    const done=()=>{el.style.transition='';el.removeEventListener('transitionend',done)};
    el.addEventListener('transitionend',done);
    setSettle(null);
  },[settle,ids]);
  const rowProps=(id,index)=>{
    const props={ref:rowRef(id)};
    if(!drag)return props;
    if(id===drag.id)return {...props,className:'row-dragging',style:{transform:`translateY(${drag.dy}px) scale(1.01)`,transition:'none'}};
    let shift=0;
    if(drag.from<drag.to&&index>drag.from&&index<=drag.to)shift=-drag.height;
    if(drag.to<drag.from&&index>=drag.to&&index<drag.from)shift=drag.height;
    return {...props,style:{transform:shift?`translateY(${shift}px)`:'',transition:ROW_SHIFT}};
  };
  const handleProps=id=>({className:'row-handle',onPointerDown:e=>onPointerDown(e,id),onPointerMove,onPointerUp,onPointerCancel:onPointerUp,onKeyDown:e=>onKeyDown(e,id)});
  return {rowProps,handleProps,dragging:Boolean(drag)};
}

function Accounts({ state, t, refresh, toast }) {
  const [modal,setModal]=useState(null);
  const [rolesOpen,setRolesOpen]=useState(false); const [bulkOpen,setBulkOpen]=useState(false);
  const [signupOpen,setSignupOpen]=useState(false); // @strip(basic)
  const defs=roleDefs(state.settings);
  const rt=t.lang==='fil'?{roles:'Mga role',role:'Role',accs:'account',running:'tumatakbo'}:t.lang==='en'?{roles:'Roles',role:'Role',accs:'accounts',running:'running'}:{roles:'Roller',role:'Rol',accs:'hesap',running:'çalışıyor'};
  const groupRows=useGroupedRows('accounts');
  const profile=state.accountProfile||{};
  const remove=async a=>{if(!confirm(t.removeConfirm))return;try{await api.accounts.remove(a.id);await refresh()}catch(e){toast(e.message,'error')}};
  const setMain=async id=>{try{await api.accounts.setMain(id);await refresh()}catch(e){toast(e.message,'error')}};
  // Show the new order at once; the saved order replaces it when it arrives.
  const serverIds=state.accounts.map(a=>a.id);
  const [pendingOrder,setPendingOrder]=useState(null);
  const ids=pendingOrder&&pendingOrder.join()!==serverIds.join()&&pendingOrder.length===serverIds.length?pendingOrder:serverIds;
  useEffect(()=>{if(pendingOrder&&pendingOrder.join()===serverIds.join())setPendingOrder(null)},[serverIds.join()]);
  const commitOrder=async next=>{setPendingOrder(next);setAccountOrder(next.map(id=>byId.get(id)).filter(Boolean));try{await api.accounts.reorder(next);await refresh()}catch(e){setPendingOrder(null);toast(e.message,'error')}};
  const byId=new Map(state.accounts.map(a=>[a.id,a]));
  const ordered=ids.map(id=>byId.get(id)).filter(Boolean);
  const topItems=groupAccounts(ordered);
  const groupOfId=new Map(topItems.filter(i=>i.accounts).flatMap(i=>i.accounts.map(a=>[a.id,i.key])));
  const reorder=useAccountDrag(ids,topItems,commitOrder);
  return <div className="page"><div className="page-title"><div><h1>{t.accounts}</h1>
<span className="subtitle" title={t.usableHint}>{t.usableApk}: {fmtNumber(profile.movableApk)}/{fmtNumber(profile.totalUsableApk)} · {t.usableTix}: {fmtNumber(profile.movableTix)}/{fmtNumber(profile.totalUsableTix)}</span>{/* @strip(match) */}
</div><div className="toolbar"><OpenAccounts state={state} t={t} toast={toast}/><button className="btn ghost" onClick={()=>setRolesOpen(true)}>{rt.roles}</button><button className="btn ghost" onClick={()=>setBulkOpen(true)}>{bulkRoleText(t.lang).open}</button>
<button className="btn" disabled={state.signup?.running} onClick={()=>setSignupOpen(true)}><Icon name="plus"/> {(SIGNUP_TEXT[t.lang]||SIGNUP_TEXT.tr).open}</button>{/* @strip(basic) */}
<button className="btn primary" onClick={()=>setModal({})}><Icon name="plus"/> {t.addAccount}</button></div></div>
<SignupProgress run={state.signup} lang={t.lang}/>{/* @strip(basic) */}
<div className={`panel table-panel reorder-table ${reorder.dragging?'is-dragging':''}`}><SortTable><thead><tr><th className="handle-col"></th><th>{t.name}</th><th>{rt.role}</th><th>{t.level}</th><th>{t.exp}</th><th>{t.apk}</th>
<th>{t.apkContribution}</th>{/* @strip(match) */}
<th>{t.tix}</th>
<th>{t.tixContribution}</th>{/* @strip(match) */}
<th>{t.tk}</th><th>{t.status}</th><th></th></tr></thead><tbody>{groupRows(ordered,a=>{const grp=groupOfId.get(a.id);const stats=profile.accounts?.[a.id]||{};const isMain=profile.mainAccountId===a.id;return <tr key={a.id} {...(grp?reorder.inRow(grp,a.id):reorder.topRow(a.id))}><td className="handle-col"><button type="button" className="row-handle" {...(grp?reorder.inHandle(grp,a.id):reorder.topHandle(a.id))} title={t.dragToReorder} aria-label={`${t.dragToReorder}: ${a.name}`}><Icon name="grip" size={16}/></button></td><td><b>{a.name}</b><small className="cell-sub">{a.login}</small></td><td><RoleSelect account={a} profile={profile} defs={defs} toast={toast} refresh={refresh}/></td><td>{stats.level??'—'}</td><td>{fmtExp(stats)}</td><td><b>{fmtNumber(stats.apk)}</b></td>
<td>{fmtNumber(profile.effectiveApk?.[a.id]??0)}</td>{/* @strip(match) */}
<td><b>{fmtNumber(stats.tix)}</b></td>
<td>{fmtNumber(profile.effectiveTix?.[a.id]??0)}</td>{/* @strip(match) */}
<td>{fmtTk(stats.tk)}</td><td><Status runtime={state.runtime?.[a.id]} t={t}/></td><td className="actions"><button className="icon-btn" title={openAccountsText(t.lang).openOne} onClick={()=>openAccounts([a.id],3,toast,t.lang)}><Icon name="external" size={16}/></button><button className="icon-btn" onClick={()=>setModal(a)}><Icon name="settings" size={16}/></button><button className="icon-btn danger" onClick={()=>remove(a)}><Icon name="trash" size={16}/></button></td></tr>},(g,{open,toggle})=>{const st=id=>profile.accounts?.[id]||{};const lv=g.accounts.map(a=>Number(st(a.id).level)).filter(Number.isFinite);const run=g.accounts.filter(a=>['running','preparing','starting'].includes(state.runtime?.[a.id]?.status)).length;const tr=reorder.topRow(g.key);return <tr key={g.key} {...tr} className={`grp-row ${tr.className}`} onClick={toggle}><td className="handle-col"><button type="button" className="row-handle" {...reorder.topHandle(g.key)} onClick={e=>e.stopPropagation()} title={t.dragToReorder} aria-label={`${t.dragToReorder}: ${g.label}`}><Icon name="grip" size={16}/></button> {open?'▾':'▸'}</td><td><b>{g.label}</b><small className="cell-sub">{g.accounts.length} {rt.accs}</small></td><td></td><td>{lv.length?(Math.min(...lv)===Math.max(...lv)?Math.min(...lv):`${Math.min(...lv)}–${Math.max(...lv)}`):'—'}</td><td>—</td><td><b>{fmtNumber(sumOf(g.accounts,a=>st(a.id).apk))}</b></td>
<td>{fmtNumber(sumOf(g.accounts,a=>profile.effectiveApk?.[a.id]))}</td>{/* @strip(match) */}
<td><b>{fmtNumber(sumOf(g.accounts,a=>st(a.id).tix))}</b></td>
<td>{fmtNumber(sumOf(g.accounts,a=>profile.effectiveTix?.[a.id]))}</td>{/* @strip(match) */}
<td>{fmtTk(sumOf(g.accounts,a=>st(a.id).tk))}</td><td>{run}/{g.accounts.length} {rt.running}</td><td></td></tr>})}</tbody></SortTable>{!state.accounts.length&&<div className="empty">{t.addAccount}</div>}</div>{modal&&<AddAccountModal t={t} account={modal.id?modal:null} onClose={()=>setModal(null)} refresh={refresh} toast={toast} settings={state.settings}/>}{rolesOpen&&<AccountRoleManager settings={state.settings} lang={t.lang} Modal={Modal} onClose={()=>setRolesOpen(false)} toast={toast} refresh={refresh}/>}
{signupOpen&&<SignupModal state={state} lang={t.lang} Modal={Modal} onClose={()=>setSignupOpen(false)} toast={toast}/>}{/* @strip(basic) */}
{bulkOpen&&<BulkRole accounts={state.accounts} settings={state.settings} profile={profile} lang={t.lang} Modal={Modal} onClose={()=>setBulkOpen(false)} toast={toast} refresh={refresh}/>}</div>;
}

// Task names in the page language; built-in tasks keep both languages in their stored name.
const AVATAR_COLORS=['#e8661c','#2b5cc0','#187a47','#965b05','#6b4fbf','#b8352a','#0f7f86','#4a5568'];
const avatarColor=name=>AVATAR_COLORS[[...String(name)].reduce((n,c)=>n+c.charCodeAt(0),0)%AVATAR_COLORS.length];
// @strip-begin(basic)
const taskLabel=(t,id,fallback)=>t[`builtin_${id}`]||fallback||id;
function ScheduleModal({ state, t, onClose, refresh, toast }) {
  const d=new Date(Date.now()+15*60000); d.setSeconds(0,0);
  const local=new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16);
  // Auto Play is started and stopped by hand; only tasks are scheduled.
  const tasks=[...(state.tasks||[]).filter(task=>!task.loadError&&task.id!=='task1-quick-play'),...(state.builtinTasks||[])];
  const [form,setForm]=useState({taskId:tasks.find(x=>x.id==='tournament-register')?.id||tasks[0]?.id||'',accountIds:[],startAtLocal:local,preparationMinutes:state.settings.defaultPreparationMinutes??6,executionMode:'parallel',delaySeconds:30});
  const set=patch=>setForm(f=>({...f,...patch}));
  const toggle=id=>setForm(f=>({...f,accountIds:f.accountIds.includes(id)?f.accountIds.filter(x=>x!==id):[...f.accountIds,id]}));
  const isBuiltin=(state.builtinTasks||[]).some(x=>x.id===form.taskId);
  const submit=async e=>{
    e.preventDefault();
    try{
      const task=tasks.find(x=>x.id===form.taskId);
      if(!task)throw new Error(t.scheduleNoTask);
      await api.schedules.add({name:task.name,taskId:task.id,scheduleType:'task',accountIds:form.accountIds,startAt:new Date(form.startAtLocal).toISOString(),preparationMinutes:Number(form.preparationMinutes),executionMode:form.executionMode,delaySeconds:Number(form.delaySeconds),visibleBrowser:false});
      await refresh();onClose();
    }catch(err){toast(err.message,'error')}
  };
  return <Modal title={t.schedule} onClose={onClose} width={600}><form className="form" onSubmit={submit}>
    <label><span>{t.scheduleTask}</span><select required value={form.taskId} onChange={e=>set({taskId:e.target.value})}>{tasks.map(task=><option key={task.id} value={task.id}>{taskLabel(t,task.id,task.name)}</option>)}</select></label>
    <small className="schedule-help">{t.scheduleTaskHelp}</small>
    <label><span>{t.accounts}</span><div className="account-picks"><GroupedPicks storeKey="schedule" accounts={state.accounts} selected={form.accountIds} onSet={ids=>setForm(f=>({...f,accountIds:ids}))} render={a=><button type="button" key={a.id} className={form.accountIds.includes(a.id)?'selected':''} onClick={()=>toggle(a.id)}>{a.name}</button>}/></div></label>
    <div className="form-two"><label><span>{t.at}</span><input type="datetime-local" required value={form.startAtLocal} onChange={e=>set({startAtLocal:e.target.value})}/></label><label><span>{t.prepare} ({t.minutes})</span><input type="number" min="0" value={form.preparationMinutes} onChange={e=>set({preparationMinutes:e.target.value})}/></label></div>
    {!isBuiltin&&<div className="form-two"><label><span>{t.scheduleMode}</span><select value={form.executionMode} onChange={e=>set({executionMode:e.target.value})}><option value="parallel">{t.scheduleParallel}</option><option value="staggered">{t.scheduleStaggered}</option></select></label>{form.executionMode==='staggered'&&<label><span>{t.scheduleDelay} ({t.seconds})</span><input type="number" min="0" value={form.delaySeconds} onChange={e=>set({delaySeconds:e.target.value})}/></label>}</div>}
    <div className="modal-actions"><button type="button" className="btn ghost" onClick={onClose}>{t.cancel}</button><button className="btn primary" disabled={!form.accountIds.length||!form.taskId}>{t.save}</button></div>
  </form></Modal>;
}
// @strip-end

function AutoPlay({ state, t, refresh, toast, go }) {
  const [apTab,setApTab]=useState('accounts');
  const [scheduleOpen,setScheduleOpen]=useState(false); // @strip(basic)
  const [selectedIds,setSelectedIds]=useState([]);
  const [localBatchBusy,setBatchBusy]=useState(false);
  // a start batch runs in the main process: busy also after the page was left and opened again
  const batchBusy=localBatchBusy||Boolean(state.apBatch?.running);
  const run=async(a,fn)=>{try{await fn();await refresh()}catch(e){toast(e.message,'error')}};
  const profile=state.accountProfile||{};
  const accountKey=state.accounts.map(a=>a.id).join('|');
  useEffect(()=>{const valid=new Set(state.accounts.map(a=>a.id));setSelectedIds(ids=>ids.filter(id=>valid.has(id)))},[accountKey]);
  const toggleSelected=id=>setSelectedIds(ids=>ids.includes(id)?ids.filter(x=>x!==id):[...ids,id]);
  const allSelected=state.accounts.length>0&&selectedIds.length===state.accounts.length;
  const toggleAll=()=>setSelectedIds(allSelected?[]:state.accounts.map(a=>a.id));
  const daily=useMemo(()=>({...(state.dailyRoutine||{}),tasks:state.dailyTasks||state.dailyRoutine?.tasks||{}}),[state.dailyRoutine,state.dailyTasks]);
  const dailyIds=daily.selected||[];
  const allDaily=state.accounts.length>0&&state.accounts.every(a=>dailyIds.includes(a.id));
  const saveDaily=async ids=>{try{await api.settings.update({dailyRoutineAccountIds:ids});await refresh()}catch(e){toast(e.message,'error')}};
  const toggleDaily=id=>saveDaily(dailyIds.includes(id)?dailyIds.filter(x=>x!==id):[...dailyIds,id]);
  const [claiming,setClaiming]=useState(false);
  const [tasksBusy,setTasksBusy]=useState(false);
  const refreshTasks=async(quiet=false)=>{setTasksBusy(true);try{await api.daily.refreshTasks(state.accounts.map(a=>a.id));await refresh()}catch(e){if(!quiet)toast(e.message,'error')}finally{setTasksBusy(false)}};
  useEffect(()=>{const ats=state.accounts.map(a=>Date.parse(daily.tasks?.[a.id]?.at||0));if(!ats.length||Math.min(...ats)<Date.now()-5*60*1000)refreshTasks(true)},[]);
  // Selected rows, or (nothing selected) the accounts ticked in the Daily column.
  const claimRewards=async()=>{const ids=selectedIds.length?selectedIds:dailyIds;setClaiming(true);try{const res=await api.daily.claimRewards(ids);const total=Object.values(res||{}).reduce((n,r)=>n+(r?.count||0),0);toast(msgText(t,'dr.rewardsManual',{accounts:ids.length,count:total}),total?'success':'info');await refresh()}catch(e){toast(e.message,'error')}finally{setClaiming(false)}};
  // Start goes one account at a time (different opponents) in the main process; Stop works at once
  // on every account from any page and cancels what a start batch has not reached yet (user 2026-11-14).
  const [stopBusy,setStopBusy]=useState(false);
  const runBatch=async (mode, ids=selectedIds)=>{
    if(!ids.length)return;
    if(mode==='stop'){
      if(stopBusy)return;
      setStopBusy(true);
      try{await api.accounts.stopMany(ids);await refresh()}
      catch(e){toast(e.message,'error')}
      finally{setStopBusy(false)}
      return;
    }
    if(batchBusy)return;
    setBatchBusy(true);
    try{
      const r=await api.accounts.startMany(ids);
      await refresh();
      if(r?.failed?.length&&!r.cancelled)toast(`${r.failed.length} hesap: ${r.failed[0]}`,'error');
    }catch(e){toast(e.message,'error')}
    finally{setBatchBusy(false)}
  };
  const [filter,setFilter]=useState('all');
  const [q,setQ]=useState('');
  const defs=roleDefs(state.settings);
  const apGroupRows=useGroupedRows('autoplay');
  const isActive=id=>['running','preparing','starting','stopping'].includes(state.runtime?.[id]?.status);
  const hasProblem=id=>state.runtime?.[id]?.status==='error';
  const counts={all:state.accounts.length,running:state.accounts.filter(a=>isActive(a.id)).length,stopped:state.accounts.filter(a=>!isActive(a.id)).length,problem:state.accounts.filter(a=>hasProblem(a.id)).length};
  const query=q.trim().toLocaleLowerCase();
  const shown=state.accounts.filter(a=>(filter==='all'||(filter==='running'?isActive(a.id):filter==='stopped'?!isActive(a.id):hasProblem(a.id)))&&(!query||a.name.toLocaleLowerCase().includes(query)));
  // Maç sayıları (user 2026-12-14): the PK places of the game's 20-per-IP limit and the daily match counts
  const apTabs=<div className="ap-seg" role="tablist">{[['accounts',t.apTabAccounts],['pk',t.apTabPk]].map(([k,l])=><button key={k} role="tab" aria-selected={apTab===k} className={apTab===k?'on':''} onClick={()=>setApTab(k)}>{l}</button>)}</div>;
  if(apTab==='pk')return <div className="page ap-page"><div className="page-title"><div><h1>Auto Play</h1><span className="subtitle">{t.apTabPk}</span></div><div className="toolbar">{apTabs}</div></div><AutoPlayPkTab state={state} lang={t.lang} toast={toast} refresh={refresh}/></div>;
  return <div className="page ap-page"><div className="page-title"><div><h1>Auto Play</h1><span className="subtitle">Quick Play · 270s</span></div><div className="toolbar">{apTabs}<div className="ap-seg" role="tablist" aria-label={t.apFilter}>{[['all',t.apAll],['running',t.apRunning],['stopped',t.apStopped],['problem',t.apProblem]].map(([k,l])=><button key={k} role="tab" aria-selected={filter===k} className={filter===k?'active':''} onClick={()=>setFilter(k)}>{l} <span className="num">{counts[k]}</span></button>)}</div><input id="ap-search" className="ap-search" placeholder={t.apSearch} aria-label={t.apSearch} value={q} onChange={e=>setQ(e.target.value)}/><button className="btn ghost" disabled={tasksBusy} onClick={()=>refreshTasks()}>{tasksBusy?t.tasksRefreshing:t.tasksRefresh}</button>
<button className="btn ghost" onClick={()=>setScheduleOpen(true)}>{t.schedule}</button>{/* @strip(basic) */}
<button className="btn danger-soft" disabled={stopBusy||(!counts.running&&!batchBusy)} onClick={()=>runBatch('stop',state.accounts.map(a=>a.id))}><Icon name="stop"/> {t.stopAll}</button><RoleStart state={state} lang={t.lang} busy={batchBusy} onStart={ids=>runBatch('start',ids)}/><button className="btn primary" disabled={batchBusy||!state.accounts.length} onClick={()=>runBatch('start',state.accounts.map(a=>a.id))}><Icon name="play"/> {t.startAll}</button></div></div>
<AutoPlayStopBar state={state} t={t}/>{/* @strip(basic) */}
{selectedIds.length>0?<div className="ap-bulk"><b>{String(t.apSelected).replace('{n}',selectedIds.length)}</b><span className="sp"/><button className="btn" disabled={batchBusy} onClick={()=>runBatch('start')}><Icon name="play"/> {t.start}</button><button className="btn" disabled={stopBusy} onClick={()=>runBatch('stop')}><Icon name="stop"/> {t.stop}</button><button className="btn" disabled={claiming} title={t.claimRewardsHint} onClick={claimRewards}>{claiming?t.claimingRewards:t.claimRewards}</button><button className="btn" onClick={()=>setSelectedIds([])}>{t.apClear}</button></div>:<div className="ap-hint"><span>{t.apHint}</span><button className="btn ghost small" disabled={claiming||!dailyIds.length} title={t.claimRewardsHint} onClick={claimRewards}>{claiming?t.claimingRewards:t.claimRewards}</button></div>}<div className="panel table-panel"><SortTable><thead><tr><th className="select-col"><input type="checkbox" checked={allSelected} onChange={toggleAll} aria-label={t.selectAll}/></th><th>{t.account}</th><th>{t.level}</th><th>{t.apk}</th><th>{t.tix}</th><th>{t.tk}</th><th title={t.pkHint}>PK</th><th>{t.status}</th><th title={t.dailyRoutineHint}><label className="switchline"><input type="checkbox" checked={allDaily} onChange={()=>saveDaily(allDaily?[]:state.accounts.map(a=>a.id))} aria-label={t.dailyRoutine}/><span>{t.dailyRoutine}</span></label></th><th>{t.tasksColumn}</th><th title={t.dwIdleHint}><label className="switchline"><input type="checkbox" checked={state.settings?.dailyRewardIdle!==false} onChange={e=>api.settings.update({dailyRewardIdle:e.target.checked}).then(refresh).catch(err=>toast(err.message,'error'))} aria-label={t.dailyReward}/><span>{t.dailyReward}</span></label></th><th></th></tr></thead><tbody>{apGroupRows(shown,a=>{const r=state.runtime?.[a.id];const stats=profile.accounts?.[a.id]||{};const active=isActive(a.id);const live=active&&r?.message&&AP_LIVE_SHOWN.test(r.message)?msgText(t,r.messageCode,r.messageParams||{},r.message):'';return <tr key={a.id} className={selectedIds.includes(a.id)?'selected-row-soft':''}><td className="select-col"><input type="checkbox" checked={selectedIds.includes(a.id)} onChange={()=>toggleSelected(a.id)} aria-label={a.name}/></td><td><span className="ap-acc"><AccountAvatar name={a.name} className="ap-av"/><b>{a.name}</b><RolePill small def={defs.find(d=>d.id===roleOf(a,profile,defs))}/></span></td><td className="num">{stats.level??'—'}</td><td className="num">{fmtNumber(stats.apk)}</td><td className="num">{fmtNumber(stats.tix)}</td><td className="num">{fmtNumber(stats.tk)}</td><td className={`num ${stats.pkLeft===0?'bad-text':''}`} title={t.pkHint}>{stats.pkLeft!=null?`${stats.pkLeft}/${stats.pkLimit??'?'}`:'—'}</td><td><span className="ap-status"><Status runtime={r} t={t}/>{live&&<small className="ap-live" title={live}>{live}</small>}{r?.code==='injured'&&<><small className="ap-live bad-text" title={r.message}>{t.apInjured}: {r.params?.names||'?'}</small><button className="btn danger-soft small" onClick={()=>go?.('anesthesia')}>{t.goAnesthesia}</button></>}</span></td><td><div className="daily-cell"><input type="checkbox" checked={dailyIds.includes(a.id)} onChange={()=>toggleDaily(a.id)} aria-label={t.dailyRoutine+' · '+a.name}/>{dailyIds.includes(a.id)&&<DailyRoutineStatus entry={daily.accounts?.[a.id]} t={t}/>}</div></td><td><TasksCell info={daily.tasks?.[a.id]} t={t}/></td><td><RewardStatus reward={state.rewards?.[a.id]} t={t}/></td><td className="actions">{active?<button className="ap-ib st" title={t.stop} aria-label={t.stop+' · '+a.name} onClick={()=>run(a,()=>api.accounts.stop(a.id))}><Icon name="stop" size={14}/><span>{t.stop}</span></button>:<button className="ap-ib go" title={t.start} aria-label={t.start+' · '+a.name} onClick={()=>run(a,()=>api.accounts.start(a.id))}><Icon name="play" size={14}/><span>{t.start}</span></button>}</td></tr>},(g,{open,toggle})=>{const ids=g.accounts.map(a=>a.id);const st=id=>profile.accounts?.[id]||{};const lv=g.accounts.map(a=>Number(st(a.id).level)).filter(Number.isFinite);const on=ids.filter(id=>selectedIds.includes(id)).length;const runningN=ids.filter(isActive).length;const dailyOn=ids.filter(id=>dailyIds.includes(id)).length;const grpT=t.lang==='fil'?{accs:'account',running:'tumatakbo',startAll:'Simulan ang grupo',stopAll:'Ihinto ang grupo'}:t.lang==='en'?{accs:'accounts',running:'running',startAll:'Start group',stopAll:'Stop group'}:{accs:'hesap',running:'çalışıyor',startAll:'Grubu başlat',stopAll:'Grubu durdur'};return <tr key={g.key} className="grp-row"><td className="select-col"><input type="checkbox" checked={on===ids.length} ref={el=>{if(el)el.indeterminate=on>0&&on<ids.length}} onChange={()=>setSelectedIds(sel=>on===ids.length?sel.filter(id=>!ids.includes(id)):[...new Set([...sel,...ids])])} aria-label={g.label}/></td><td onClick={toggle} className="grp-name"><span className="ap-acc"><i className="grp-arrow">{open?'▾':'▸'}</i><b>{g.label}</b><small className="muted-text">{g.accounts.length} {grpT.accs}</small></span></td><td className="num">{lv.length?(Math.min(...lv)===Math.max(...lv)?Math.min(...lv):`${Math.min(...lv)}–${Math.max(...lv)}`):'—'}</td><td className="num">{fmtNumber(sumOf(g.accounts,a=>st(a.id).apk))}</td><td className="num">{fmtNumber(sumOf(g.accounts,a=>st(a.id).tix))}</td><td className="num">{fmtNumber(sumOf(g.accounts,a=>st(a.id).tk))}</td><td className="num" title={t.pkHint}>{(()=>{const known=g.accounts.filter(a=>st(a.id).pkLeft!=null);if(!known.length)return '—';const out=known.filter(a=>st(a.id).pkLeft===0).length;return <>{fmtNumber(sumOf(known,a=>st(a.id).pkLeft))}{out>0&&<small className="cell-sub bad-text">{out} {t.pkOut}</small>}</>})()}</td><td><span className={`pill ${runningN?'ok':'muted'}`}><i/>{runningN}/{ids.length} {grpT.running}</span></td><td><div className="daily-cell"><input type="checkbox" checked={dailyOn===ids.length} ref={el=>{if(el)el.indeterminate=dailyOn>0&&dailyOn<ids.length}} onChange={()=>saveDaily(dailyOn===ids.length?dailyIds.filter(id=>!ids.includes(id)):[...new Set([...dailyIds,...ids])])} aria-label={t.dailyRoutine+' · '+g.label}/><small className="muted-text">{dailyOn}/{ids.length}</small></div></td><td></td><td>{(()=>{const doneN=ids.filter(id=>state.rewards?.[id]?.status==='completed').length;return <span className={`pill ${doneN===ids.length?'ok':'muted'}`} title={t.dailyReward}><i/>{doneN}/{ids.length} · 6/6</span>})()}</td><td className="actions">{runningN<ids.length&&<button className="ap-ib go" disabled={batchBusy} title={grpT.startAll} onClick={()=>runBatch('start',ids)}><Icon name="play" size={14}/><span>{grpT.startAll}</span></button>}{runningN>0&&<button className="ap-ib st" disabled={stopBusy} title={grpT.stopAll} onClick={()=>runBatch('stop',ids)}><Icon name="stop" size={14}/><span>{grpT.stopAll}</span></button>}</td></tr>})}</tbody></SortTable>{!shown.length&&<div className="empty">{t.apNone}</div>}</div>
{state.schedules?.length>0&&<div className="panel schedule-strip">{state.schedules.map(s=><div key={s.id}><b>{new Date(s.startAt).toLocaleString()}</b><span>{taskLabel(t,s.taskId,s.taskName||s.name)} · {s.accountIds.length} {t.accounts.toLowerCase()} · {s.preparationMinutes}{t.minutes}{scheduleText(t,s)?` · ${scheduleText(t,s)}`:''}</span><label><input type="checkbox" checked={!!s.enabled} disabled={s.completed} onChange={async e=>{await api.schedules.toggle(s.id,e.target.checked);await refresh()}}/></label><button className="icon-btn danger" onClick={async()=>{await api.schedules.remove(s.id);await refresh()}}><Icon name="trash" size={14}/></button></div>)}</div>}{/* @strip(basic) */}

{scheduleOpen&&<ScheduleModal state={state} t={t} onClose={()=>setScheduleOpen(false)} refresh={refresh} toast={toast}/>}{/* @strip(basic) */}
</div>;
}

const RELIST_TONE={ready:'muted',queued:'muted',removing:'warn',listing:'warn',listed:'ok',owned:'bad',failed:'bad',removedNotListed:'bad',stopped:'muted'};
// 'owned' (already in the roster) can be tried again: the already-owned workaround may get it listed now.
const RELIST_RETRYABLE=new Set(['ready','failed','stopped','owned']);
const LISTING_FILTERS={accountIds:[],name:'',grades:[],currency:'',kind:'',priceMin:'',priceMax:'',salaryMin:'',salaryMax:''};
// "a, b, c": any of the names (user 2026-11-24)
const nameTerms=q=>String(q||'').split(',').map(x=>x.trim().toLowerCase()).filter(Boolean);
const inRange=(v,min,max)=>{const n=Number(v);if(min!==''&&!(Number.isFinite(n)&&n>=Number(min)))return false;if(max!==''&&!(Number.isFinite(n)&&n<=Number(max)))return false;return true;};
const listingKindOf=r=>r.state==='owned'?'owned':(r.kind||null);
const KIND_TONE={recent:'ok',stock:'muted',onSale:'warn',owned:'bad'};
// One market table (Sold / Listed / Expired) with its own filters and column sorting.
// Bulk price for the ticked listings (user 2026-11-13): only fills the "New price" boxes;
// listing still happens with "List selected / update price".
const BULK_TEXT={
  tr:{title:'Seçililere toplu fiyat',set:'Sabit fiyat',pct:'Eski fiyata göre %',add:'Eski fiyata ± miktar',value:'Değer',keep:'Para birimi aynı kalsın',apply:'Seçililere uygula ({n})',hint:'Sadece "Yeni fiyat" kutularını doldurur; pazara koymak için sonra "Seçilileri listele / fiyatı güncelle"ye bas. % ve ± eski fiyattan hesaplanır (örn. -10 = %10 ucuz).',done:'{n} ilanın yeni fiyatı yazıldı'},
  en:{title:'Bulk price for the ticked',set:'Fixed price',pct:'% of the old price',add:'± amount on the old price',value:'Value',keep:'Keep the currency',apply:'Apply to ticked ({n})',hint:'Only fills the "New price" boxes; press "List selected / update price" afterwards to list. % and ± work from the old price (e.g. -10 = 10% cheaper).',done:'New price written on {n} listing(s)'},
  get fil(){return filOf(this.en)}
};
function BulkPrice({ t, chosen, edits, edit, busy }) {
  const x=BULK_TEXT[t.lang]||BULK_TEXT.en;
  const [mode,setMode]=useState('set');
  const [value,setValue]=useState('');
  const [currency,setCurrency]=useState('');
  const v=Number(value);
  const ok=chosen.length>0&&value!==''&&Number.isFinite(v)&&(mode!=='set'||v>=1);
  const priceOf=r=>{const old=Number(r.price)||0;const p=mode==='set'?v:mode==='pct'?old*(1+v/100):old+v;return Math.max(1,Math.round(p))};
  const apply=()=>{for(const r of chosen)edit(r,{price:priceOf(r),...(currency?{currency}:{}),selected:true});};
  return <div className="panel bulk-price"><b>{x.title}</b>
    <select value={mode} disabled={busy} onChange={e=>setMode(e.target.value)}><option value="set">{x.set}</option><option value="pct">{x.pct}</option><option value="add">{x.add}</option></select>
    <input type="number" className="price-input" placeholder={x.value} value={value} disabled={busy} onChange={e=>setValue(e.target.value)}/>
    <div className="currency-toggle">{['','APK','TIX'].map(c=><button type="button" key={c||'keep'} className={currency===c?'on':''} disabled={busy} title={c?'':x.keep} onClick={()=>setCurrency(c)}>{c||'='}</button>)}</div>
    <button className="btn primary" disabled={busy||!ok} onClick={apply}>{x.apply.replace('{n}',chosen.length)}</button>
    <small className="muted-text">{x.hint}</small>
  </div>;
}

// One listing row, drawn again only when its own data changed (thousands of rows, all shown at
// once: user 2026-11-27 wants no pages; the table was slow because every update drew every row)
const ListingRow=React.memo(function ListingRow({r,ed,busy,actionable,edit,t}){const e=ed||{selected:false,price:r.price,currency:r.currency};const locked=busy||!RELIST_RETRYABLE.has(r.state);const changed=Number(e.price)!==r.price||e.currency!==r.currency;const pick=actionable&&!locked?ev=>{if(ev.target.closest('input,select,button,a,textarea,label'))return;edit(r,{selected:!e.selected})}:undefined;return <tr key={r.ticketId} className={`${actionable&&!e.selected?'row-dim':''}${pick?' row-pick':''}`} onClick={pick}>
      {actionable&&<td className="select-col"><input type="checkbox" checked={Boolean(e.selected)&&!locked} disabled={locked} onChange={ev=>edit(r,{selected:ev.target.checked})} aria-label={r.name}/></td>}
      <td>{r.accountName}</td><td><b>{r.name}</b><InjuryMark name={r.name} />{r.salary!=null&&r.base>0&&r.salary<=r.base&&<span className="base-badge">BASE</span>}{r.position&&<small className="cell-sub">{r.position}</small>}</td><td><span className={`grade-badge ${gradeToneClass(r.grade)}`}>{r.grade||'—'}</span></td><td>{r.value==null?'—':fmtNumber(r.value)}</td><td><b>{fmtNumber(r.salary)}</b></td><td>{r.base==null?'—':fmtNumber(r.base)}</td><td className={`base-pct ${r.basePct==null?'':r.basePct<=0?'below':'above'}`}>{fmtPct(r.basePct)}</td>{actionable&&<td>{listingKindOf(r)?<span className={`pill ${KIND_TONE[listingKindOf(r)]}`}><i/>{t[`marketKind_${listingKindOf(r)}`]}</span>:'—'}</td>}<td><b className="price">{fmtNumber(r.price)}</b> {r.currency}</td>
      {actionable&&<><td><input className={`price-input ${changed?'changed':''}`} type="number" min="1" step="1" value={e.price??''} disabled={locked} onChange={ev=>edit(r,{price:ev.target.value,selected:true})}/></td>
        <td><div className="currency-toggle">{['APK','TIX'].map(c=><button type="button" key={c} className={e.currency===c?'on':''} disabled={locked} onClick={()=>edit(r,{currency:c,selected:true})}>{c}</button>)}</div>{!locked&&<PriceHint playerId={r.playerId} name={r.name} currency={e.currency} lang={t.lang} onPick={p=>edit(r,{price:p,selected:true})}/>}</td>
        <td><span className={`pill ${RELIST_TONE[r.state]||'muted'}`}><i/>{t[`marketRelist_${r.state}`]||r.state}</span>{r.message&&<small className="cell-sub relist-msg" title={r.message}>{r.message}</small>}</td></>}
    </tr>},(a,b)=>a.ed===b.ed&&a.busy===b.busy&&a.actionable===b.actionable&&a.t===b.t&&a.r.ticketId===b.r.ticketId&&a.r.state===b.r.state&&a.r.message===b.r.message&&a.r.price===b.r.price&&a.r.currency===b.r.currency&&a.r.salary===b.r.salary&&a.r.value===b.r.value&&a.r.base===b.r.base&&a.r.basePct===b.r.basePct&&a.r.accountName===b.r.accountName&&a.r.name===b.r.name&&a.r.grade===b.r.grade);
function ListingTable({ t, title, status, rows, edits, edit, busy, actionable, playerIndex }) {
  const [filters,setFilters]=useState(LISTING_FILTERS);
  const [sort,setSort]=useState({key:'price',dir:'asc'});
  const accounts=useMemo(()=>byAccountOrder([...new Map(rows.map(r=>[r.accountId,r.accountName])).entries()].map(([id,name])=>({id,name}))).map(a=>[a.id,a.name]),[rows]);
  const grades=useMemo(()=>[...new Set(rows.map(r=>r.grade).filter(Boolean))].sort((a,b)=>gradeRank(b)-gradeRank(a)),[rows]);
  const terms=nameTerms(filters.name);
  // the shown row keeps its object while the row, its kind and value stay the same (memoised ListingRow)
  const shown=useRef(new WeakMap());
  const showRow=r=>{const kind=listingKindOf(r);const value=playerIndex?.get(r.playerId)?.value??null;let x=shown.current.get(r);if(!x||x.kind!==kind||x.value!==value){x={...r,kind,value};shown.current.set(r,x)}return x};
  const view=useMemo(()=>sortTradingRows(rows.map(showRow).filter(r=>(!filters.accountIds.length||filters.accountIds.includes(r.accountId))&&(!terms.length||terms.some(q=>String(r.name).toLowerCase().includes(q)))&&(!filters.grades.length||filters.grades.includes(r.grade))&&(!filters.currency||r.currency===filters.currency)&&(!filters.kind||listingKindOf(r)===filters.kind)&&inRange(r.price,filters.priceMin,filters.priceMax)&&inRange(r.salary,filters.salaryMin,filters.salaryMax)),sort),[rows,filters,sort,playerIndex]);
  // grouped by account name prefix (user 2026-11-25: every table groups); the sort works inside a group
  const accGroups=useMemo(()=>groupAccounts(accounts.map(([id,name])=>({id,name}))),[rows]);
  const sortBy=key=>setSort(s=>({key,dir:s.key===key&&s.dir==='asc'?'desc':'asc'}));
  const th=(key,label)=><th className="sortable" onClick={()=>sortBy(key)}>{label}{sort.key===key?(sort.dir==='asc'?' ↑':' ↓'):''}</th>;
  const pickable=actionable?view.filter(r=>RELIST_RETRYABLE.has(r.state)):[];
  const allPicked=pickable.length>0&&pickable.every(r=>edits[r.ticketId]?.selected);
  const set=(k,v)=>setFilters(f=>({...f,[k]:v}));
  // only the rows near the screen are drawn (11,000+ listings took ~4 GB, 2026-12-20); still one table, no pages
  const win=useWindowRows(view.length,44);const cols=actionable?13:9;
  return <section className="listing-section">
    <h3 className="section-title">{title} <small>{view.length===rows.length?rows.length:`${view.length} / ${rows.length}`}</small></h3>
    <div className="listing-filters"><MultiPick label={t.account} allText={t.all} options={accounts.map(([id,name])=>({value:id,label:name}))} groups={accGroups} value={filters.accountIds} onChange={v=>set('accountIds',v)}/><input className="listing-name" placeholder={t.listingNameHint} title={t.listingNameHint} value={filters.name} onChange={e=>set('name',e.target.value)}/><MultiPick label={t.grade} allText={t.all} options={grades.map(g=>({value:g,label:g}))} value={filters.grades} onChange={v=>set('grades',v)}/>
      <span className="range-filter"><b>{t.price}</b><input type="number" min="0" placeholder="min" value={filters.priceMin} onChange={e=>set('priceMin',e.target.value)}/><i>–</i><input type="number" min="0" placeholder="max" value={filters.priceMax} onChange={e=>set('priceMax',e.target.value)}/></span>
      <span className="range-filter"><b>{t.salary}</b><input type="number" min="0" placeholder="min" value={filters.salaryMin} onChange={e=>set('salaryMin',e.target.value)}/><i>–</i><input type="number" min="0" placeholder="max" value={filters.salaryMax} onChange={e=>set('salaryMax',e.target.value)}/></span><select value={filters.currency} onChange={e=>set('currency',e.target.value)}><option value="">{t.all} · APK/TIX</option><option>APK</option><option>TIX</option></select>{actionable&&<select value={filters.kind} onChange={e=>set('kind',e.target.value)}><option value="">{t.all} · {t.marketKind}</option>{['recent','stock','onSale','owned'].filter(k=>rows.some(r=>listingKindOf(r)===k)).map(k=><option key={k} value={k}>{t[`marketKind_${k}`]}</option>)}</select>}<button className="chip reset-chip" onClick={()=>setFilters(LISTING_FILTERS)}>{t.reset}</button></div>
    <div ref={win.ref} className="panel table-panel listing-table"><SortTable><thead><tr>
      {actionable&&<th className="select-col"><input type="checkbox" checked={allPicked} disabled={busy||!pickable.length} onChange={e=>{for(const r of pickable)edit(r,{selected:e.target.checked})}} aria-label={t.selectAll}/></th>}
      {th('accountName',t.account)}{th('name',t.players)}{th('grade',t.grade)}{th('value',t.value)}{th('salary',t.salary)}{th('base',t.base)}{th('basePct','Base %')}{actionable&&th('kind',t.marketKind)}{th('price',actionable?t.marketOldPrice:t.price)}
      {actionable&&<><th>{t.marketNewPrice}</th><th>APK / TIX</th><th>{t.status}</th></>}
    </tr></thead><tbody><PadRow height={win.top} cols={cols}/>{view.slice(win.first,win.last).map(r=><ListingRow key={r.ticketId} r={r} ed={edits[r.ticketId]} busy={busy} actionable={actionable} edit={edit} t={t}/>)}<PadRow height={win.bottom} cols={cols}/></tbody></SortTable>{!view.length&&<div className="empty">{rows.length?t.activityNoMatch:t.marketNoRows}</div>}</div>
  </section>;
}
// Live panel (top right) while a Market job runs: overall progress and, per
// account, the player being handled now.
const RELIST_DONE=new Set(['listed','owned','failed','removedNotListed','stopped']);
function MarketProgress({ m, t, nameOf, stepText, onStop }) {
  if(!m.busy)return null;
  const lastRun=Object.values(m.relist?.lastRun||{});
  const relisting=m.jobKind==='relist';
  const working=Object.entries(m.accounts||{}).filter(([,s])=>s.status==='working');
  const rows=relisting
    ?[...new Set(lastRun.map(r=>r.accountId))].map(id=>{const mine=lastRun.filter(r=>r.accountId===id);const done=mine.filter(r=>RELIST_DONE.has(r.state)).length;const s=m.accounts?.[id];const current=s?.step==='relisting'&&done<mine.length?s.stepParams?.name:null;return {id,done,total:mine.length,current,text:current?msgText(t,'mkprog.current',{name:current}):done>=mine.length?t.completed:t.marketRelist_queued}})
    :working.map(([id,s])=>({id,text:stepText(s)}));
  const total=lastRun.length, done=lastRun.filter(r=>RELIST_DONE.has(r.state)).length;
  const count=state=>lastRun.filter(r=>r.state===state).length;
  const title=relisting?t.marketProgressRelist:m.jobKind==='claim'?t.marketProgressClaim:t.marketProgressScan;
  return <aside className="market-progress" aria-live="polite">
    <div className="market-progress-head"><span className="pill ok"><i/>{title}</span>{relisting&&<b>{done} / {total}</b>}<button className="btn danger-soft small" onClick={onStop}><Icon name="stop" size={14}/> {t.stop}</button></div>
    {relisting&&total>0&&<><div className="market-progress-bar"><span style={{width:`${Math.round(done/total*100)}%`}}/></div><small>{msgText(t,'mkprog.left',{left:total-done})} · {count('listed')} {t.marketRelistListed}{count('owned')?` · ${count('owned')} ${t.marketRelistOwned}`:''}{count('failed')+count('removedNotListed')?` · ${count('failed')+count('removedNotListed')} ${t.marketRelistFailed}`:''}</small></>}
    <div className="market-progress-rows">{rows.map(r=><div key={r.id} className={`market-progress-row ${r.current?'active':''}`}><b>{nameOf(r.id)}</b><span title={r.text}>{r.text}</span>{r.total!=null&&<em>{r.done}/{r.total}</em>}</div>)}</div>
  </aside>;
}
function Market({ state, t, refresh, toast }) {
  const m=state.market||{}; const accStates=m.accounts||{}; const relist=m.relist||{rows:{}};
  const busy=Boolean(m.busy);
  const [tab,setTab]=useState('sales');
  const [selectedIds,setSelectedIds]=useState(()=>state.settings?.marketAccountIds||[]);
  const valid=selectedIds.filter(id=>state.accounts.some(a=>a.id===id));
  const allSelected=state.accounts.length>0&&valid.length===state.accounts.length;
  const toggle=id=>setSelectedIds(ids=>ids.includes(id)?ids.filter(x=>x!==id):[...ids,id]);
  const toggleAll=()=>setSelectedIds(allSelected?[]:state.accounts.map(a=>a.id));
  const mkGroupRows=useGroupedRows('market');
  const run=async fn=>{try{await fn();await refresh()}catch(e){toast(e.message,'error')}};
  const runFor=(fn,ids=valid)=>run(async()=>{await api.settings.update({marketAccountIds:valid});await fn(ids)});
  const nameById=useMemo(()=>new Map(state.accounts.map(a=>[a.id,a.name])),[state.accounts]);
  const nameOf=id=>nameById.get(id)||id;
  const playerIndex=useMemo(()=>new Map((state.players?.players||[]).map(p=>[p.id,p])),[state.players]);
  // Accounts whose last scan found sales: claim only these, no rescan of the others.
  const soldIds=state.accounts.filter(a=>accStates[a.id]?.counts?.sold>0).map(a=>a.id);
  const stepText=s=>s?.step?msgText(t,`mkstep.${s.step}`,s.stepParams,s.error||''):'—';

  // Relist edits stay here until "List selected": ticketId -> {selected, price, currency}
  const [edits,setEdits]=useState({});
  const edit=useCallback((row,patch)=>setEdits(e=>({...e,[row.ticketId]:{selected:false,price:row.price,currency:row.currency,...e[row.ticketId],...patch}})),[]);
  // a row keeps its object while it does not change (2026-12-16: 7000+ listings were all drawn again on
  // every state, the Market page lagged more as the lists grew)
  const named=useRef(new WeakMap());
  const withName=r=>{const name=nameOf(r.accountId);let x=named.current.get(r);if(!x||x.accountName!==name){x={...r,accountName:name};named.current.set(r,x)}return x};
  const relistRows=useMemo(()=>Object.values(relist.rows||{}).map(withName),[relist.rows,nameById]);
  const listed=useMemo(()=>relistRows.filter(r=>r.status==='LISTED'),[relistRows]);
  const expired=useMemo(()=>relistRows.filter(r=>r.status==='EXPIRED'),[relistRows]);
  const sold=useMemo(()=>state.accounts.flatMap(a=>(accStates[a.id]?.sold||[]).map(withName)),[state.accounts,accStates,nameById]);
  const chosen=relistRows.filter(r=>edits[r.ticketId]?.selected&&RELIST_RETRYABLE.has(r.state));
  const badPrice=chosen.find(r=>!(Number(edits[r.ticketId]?.price)>=1));
  // How many accounts list at the same time; defaults to all accounts, the last value is kept.
  const [parallel,setParallel]=useState(()=>String(state.settings?.marketRelistParallel||state.accounts.length||1));
  const parallelN=Math.max(1,Math.min(state.accounts.length||1,Math.floor(Number(parallel))||1));
  const startRelist=()=>{if(badPrice){toast(`${t.marketInvalidPrice}: ${badPrice.name}`,'error');return}run(async()=>{await api.settings.update({marketRelistParallel:parallelN});await api.market.relist(chosen.map(r=>({ticketId:r.ticketId,price:Number(edits[r.ticketId].price),currency:edits[r.ticketId].currency})),{concurrency:parallelN});setEdits({})})};
  const report=relist.report;
  // Take off the market / take off and fire (the fire is asked once more with the list)
  const [fireAsk,setFireAsk]=useState(null);
  const removeChosen=fire=>run(async()=>{const r=await api.market.removeListings(chosen.map(x=>x.ticketId),{fire,concurrency:parallelN});setEdits({});toast(fire?`${r.fired} / ${chosen.length}`:`${r.removed} / ${chosen.length}`,r.failed?'error':'success')});
  // Sales tab: how many accounts are scanned / claimed at the same time (all of them if wanted); remembered.
  const [scanParallel,setScanParallel]=useState(()=>String(state.settings?.marketScanParallel||4));
  const scanN=Math.max(1,Math.min(state.accounts.length||1,Math.floor(Number(scanParallel))||1));
  const salesOpts=()=>{api.settings.update({marketScanParallel:scanN}).catch(()=>{});return {concurrency:scanN}};

  return <div className="page market-page">
    <div className="page-title"><div><h1>{t.market}</h1><span className="subtitle">{t.marketSubtitleNew}</span></div>
      </div>
    <MarketProgress m={m} t={t} nameOf={nameOf} stepText={stepText} onStop={()=>run(()=>api.market.stop())}/>
    <div className="market-tabs"><button className={tab==='sales'?'active':''} onClick={()=>setTab('sales')}>{t.marketTabSales}</button><button className={tab==='listings'?'active':''} onClick={()=>setTab('listings')}>{t.marketTabListings}{chosen.length?<span className="tab-count">{chosen.length}</span>:null}</button><button className={tab==='count'?'active':''} onClick={()=>setTab('count')}>{t.marketTabCount}</button></div>

    <div className="panel market-accounts-bar"><span className="market-relist-label">{t.accounts}</span><div className="account-picks market-picks"><GroupedPicks storeKey="market" accounts={state.accounts} selected={valid} disabled={busy} onSet={ids=>setSelectedIds(ids)} render={a=><button type="button" key={a.id} className={valid.includes(a.id)?'selected':''} disabled={busy} onClick={()=>toggle(a.id)}>{a.name}</button>}/><button type="button" className="chip" disabled={busy} onClick={toggleAll}>{allSelected?t.clearSelection:t.selectAll}</button></div>
      <div className="toolbar"><button className="btn ghost" disabled={busy||!valid.length} onClick={()=>runFor(ids=>api.market.scan(ids,salesOpts()))}><Icon name="refresh"/> {t.marketScanSelected} ({valid.length})</button>{tab==='sales'&&<button className="btn accent" disabled={busy||!soldIds.length} title={t.marketClaimSoldOnlyHint} onClick={()=>run(()=>api.market.claim(soldIds,salesOpts()))}>{t.marketClaimSoldOnly} ({soldIds.length})</button>}{tab==='sales'?<><label className="mk-parallel" title={t.marketScanParallelHint}><span>{t.marketParallel}</span><input type="number" min="1" max={state.accounts.length||1} value={scanParallel} disabled={busy} onChange={e=>setScanParallel(e.target.value)}/><button type="button" className="chip" disabled={busy} onClick={()=>setScanParallel(String(state.accounts.length||1))}>{t.marketParallelAll}</button></label><button className="btn success" disabled={busy||!valid.length} onClick={()=>runFor(ids=>api.market.claim(ids,salesOpts()))}>{t.marketClaimSelected}</button></>:<><label className="mk-parallel" title={t.marketParallelHint}><span>{t.marketParallel}</span><input type="number" min="1" max={state.accounts.length||1} value={parallel} disabled={busy} onChange={e=>setParallel(e.target.value)}/></label><button className="btn ghost" disabled={busy||!chosen.length} title={t.mkRemoveHint} onClick={()=>removeChosen(false)}>{t.mkRemove} ({chosen.length})</button><button className="btn danger-soft" disabled={busy||!chosen.length} title={t.mkFireHint} onClick={()=>setFireAsk(chosen)}>{t.mkRemoveFire} ({chosen.length})</button><button className="btn primary" disabled={busy||!chosen.length} onClick={startRelist}>{t.marketRelistSelected} ({chosen.length})</button></>}</div></div>
    {fireAsk&&<Modal title={t.mkFireTitle} onClose={()=>setFireAsk(null)} width={520}><p className="bad-text">{t.mkFireAsk}</p><ul className="fire-list">{fireAsk.map(r=><li key={r.ticketId}><b>{r.name}</b><InjuryMark name={r.name} /> <span className="muted-text">{r.grade||''} · {r.accountName}</span></li>)}</ul><div className="modal-actions"><button className="btn ghost" onClick={()=>setFireAsk(null)}>{t.cancel2}</button><button className="btn danger" onClick={()=>{setFireAsk(null);removeChosen(true)}}>{t.mkFireYes}</button></div></Modal>}

    {tab==='sales'&&<div className="panel table-panel"><SortTable><thead><tr><th>{t.account}</th><th>{t.marketColListed}</th><th>{t.marketColSold}</th><th>{t.marketColExpired}</th><th>{t.marketLastScan}</th><th>{t.status}</th><th></th></tr></thead>
      <tbody>{mkGroupRows(state.accounts,a=>{const s=accStates[a.id];const c=s?.counts;return <tr key={a.id}><td><b>{a.name}</b></td><td>{c?c.listed:'—'}</td><td>{c?<b className={c.sold?'green':''}>{c.sold}</b>:'—'}</td><td>{c?c.expired:'—'}</td><td>{s?.scannedAt?new Date(s.scannedAt).toLocaleTimeString():'—'}</td><td className={`market-step ${s?.status==='error'?'bad':''}`} title={stepText(s)}>{stepText(s)}</td><td className="actions"><button className="btn ghost small" disabled={busy} onClick={()=>run(()=>api.market.scan([a.id]))}>{t.marketScan}</button>{c?.sold>0&&<button className="btn success small" disabled={busy} onClick={()=>run(()=>api.market.claim([a.id]))}>{t.marketClaim}</button>}</td></tr>},(g,{open,toggle})=>{const on=g.accounts.filter(a=>valid.includes(a.id)).length;const ids=g.accounts.map(a=>a.id);const ss=ids.map(id=>accStates[id]).filter(Boolean);const cs=ss.map(s=>s.counts).filter(Boolean);const sum=k=>cs.reduce((n,c)=>n+(Number(c[k])||0),0);const errs=ss.filter(s=>s.status==='error').length;const last=ss.map(s=>s.scannedAt).filter(Boolean).sort().pop();const soldIds=ids.filter(id=>accStates[id]?.counts?.sold>0);const stop=e=>e.stopPropagation();return <tr key={g.key} className="grp-row" onClick={toggle}><td className="grp-name"><i className="grp-arrow">{open?'▾':'▸'}</i><b>{g.label}</b> <small className="muted-text">{on}/{g.accounts.length}</small></td><td>{cs.length?sum('listed'):'—'}</td><td>{cs.length?<b className={sum('sold')?'green':''}>{sum('sold')}</b>:'—'}</td><td>{cs.length?sum('expired'):'—'}</td><td>{last?new Date(last).toLocaleTimeString():'—'}</td><td className="mk-grp-status" title={g.accounts.filter(a=>accStates[a.id]?.step).map(a=>`${a.name}: ${stepText(accStates[a.id])}`).join(' · ')}>{(()=>{const working=ss.filter(s=>s.status==='working').length;const done=ss.filter(s=>s.status==='done').length;const claimed=ss.filter(s=>s.step==='claimed');const apk=claimed.reduce((n,s)=>n+(Number(s.stepParams?.apk)||0),0);const tix=claimed.reduce((n,s)=>n+(Number(s.stepParams?.tix)||0),0);if(!ss.some(s=>s.step)&&!cs.length)return '—';return <>{working>0&&<span className="pill warn"><i/>{working}/{ids.length} {t.mkGroupWorking}</span>}{errs>0&&<span className="pill bad"><i/>{errs}/{ids.length} {t.mkGroupError}</span>}{cs.length>0&&<span className="mk-grp-total">{msgText(t,'mkstep.scanned',{listed:sum('listed'),sold:sum('sold'),expired:sum('expired')},'')}</span>}{(apk>0||tix>0)&&<small className="muted-text"> {t.mkGroupClaimed}: {[apk&&`${apk.toLocaleString()} APK`,tix&&`${tix.toLocaleString()} TIX`].filter(Boolean).join(' · ')}</small>}</>})()}</td><td className="actions" onClick={stop}><button className="btn ghost small" disabled={busy} onClick={()=>run(()=>api.market.scan(ids))}>{t.marketScan}</button>{soldIds.length>0&&<button className="btn success small" disabled={busy} onClick={()=>run(()=>api.market.claim(soldIds))}>{t.marketClaim}</button>}</td></tr>})}</tbody></SortTable></div>}
    {tab==='sales'&&<ListingTable t={t} playerIndex={playerIndex} title={t.marketSoldTitle} rows={sold} edits={edits} edit={edit} busy={busy}/>}

    {tab==='listings'&&<>
      {report&&!busy&&<div className={`panel market-report ${report.removedNotListed?'danger':''}`}><b>{t.marketRelistReport}</b><span className="pill ok"><i/>{report.listed} {t.marketRelistListed}</span>{report.owned>0&&<span className="pill bad"><i/>{report.owned} {t.marketRelistOwned}</span>}{report.failed>0&&<span className="pill bad"><i/>{report.failed} {t.marketRelistFailed}</span>}{report.removedNotListed>0&&<span className="pill bad"><i/>{report.removedNotListed} {t.marketRelistRemovedNotListed}</span>}{report.stopped>0&&<span className="pill muted"><i/>{report.stopped} {t.tradeStopped}</span>}</div>}
      <div className="cp-bar"><CustomerPickButton lang={t.lang} settings={state.settings} accounts={state.accounts} disabled={busy||!relistRows.length} toast={toast} onPick={ids=>setEdits(prev=>{const next={};for(const [k,v] of Object.entries(prev))next[k]={...v,selected:false};for(const id of ids){const row=relist.rows[id];if(row)next[id]={price:row.price,currency:row.currency,...prev[id],selected:true}}return next})}/></div>{/* @strip(pro,basic,match) */}
      <BulkPrice t={t} chosen={chosen} edits={edits} edit={edit} busy={busy}/>
      <ListingMove t={t} state={state} chosen={chosen} busy={busy} toast={toast} onDone={()=>setEdits({})}/>
      <ListingTable t={t} playerIndex={playerIndex} title={t.marketListedTitle} rows={listed} edits={edits} edit={edit} busy={busy} actionable/>
      <ListingTable t={t} playerIndex={playerIndex} title={t.marketExpiredTitle} rows={expired} edits={edits} edit={edit} busy={busy} actionable/>
    </>}
    {tab==='count'&&<MarketCountTab lang={t.lang} rows={[...expired,...listed]} players={state.players?.players}/>}
  </div>;
}

function ScoutCardInfo({ card, t }) {
  if(!card) return <span className="muted-text">—</span>;
  return <div className="scout-card-info"><b>{card.team||'—'} · <StarValue value={card.stars}/></b><ProgressValue progress={card.progress} t={t}/>{card.roles?.length>0&&<span className="inline-role-list">{card.roles.map(r=><RoleBadge key={r.id} role={r} compact/>)}</span>}{card.teamCritical&&<em>{card.raisesTeamIfUpgraded?t.raisesTeam:t.teamNeeded}</em>}</div>;
}

function ScoutPlayerDetail({ selected, t, onClose }) {
  if(!selected) return null;
  const { agent, accountName }=selected;
  return <Modal title={t.playerDetails} onClose={onClose} width={520}><div className="scout-detail-head"><div><b>{agent.name||'—'}</b><InjuryMark name={agent.name} /><span>{accountName} · {agent.position||'—'} · {agent.team||'—'}</span></div><span className={`grade-badge large ${gradeToneClass(agent.grade)}`}>{agent.grade||'—'}</span></div><div className="scout-detail-grid"><div><span>{t.price}</span><b>{fmtTk(agent.price)}</b></div><div><span>Base</span><b>{fmtTk(agent.base)}</b></div><div><span>Rank</span><b>{agent.rank||'—'}</b></div><div><span>Offense</span><b>{agent.offense||'—'}</b></div><div><span>Defense</span><b>{agent.defense||'—'}</b></div><div><span>{t.card}</span><ScoutCardInfo card={agent.card} t={t}/></div></div></Modal>;
}

function Scout({ state, t, refresh, toast }) {
  const [busy,setBusy]=useState({});
  const [globalBusy,setGlobalBusy]=useState('');
  const [selected,setSelected]=useState(null);
  const [selectedIds,setSelectedIds]=useState([]);
  const [filters,setFilters]=useState({search:'',maxPrice:'',gradeMin:'',roleId:''});
  const profile=state.accountProfile||{};
  const mainId=profile.mainAccountId;
  const accountKey=state.accounts.map(a=>a.id).join('|');

  useEffect(()=>{
    const valid=new Set(state.accounts.map(a=>a.id));
    setSelectedIds(ids=>ids.filter(id=>valid.has(id)));
  },[accountKey]);

  const runAccount=async(accountId,kind,fn)=>{
    setBusy(x=>({...x,[accountId]:kind}));
    try{await fn();await refresh()}catch(e){toast(e.message,'error')}finally{setBusy(x=>{const next={...x};delete next[accountId];return next})}
  };

  const runBatch=async(kind,mode,ids)=>{
    if(globalBusy||!ids.length)return;
    setGlobalBusy(kind);
    const failed=[];
    try{
      for(const id of ids){
        const account=state.accounts.find(a=>a.id===id);
        if(!account)continue;
        const scoutState=state.scout?.[id]||{};
        setBusy(x=>({...x,[id]:kind}));
        try{
          if(mode==='close') await api.scout.close(id);
          else if(mode==='refresh') {
            if(scoutState.browserOpen) await api.scout.refresh(id);
            else await api.scout.open(id);
          } else if(!scoutState.browserOpen) await api.scout.open(id);
        }catch(e){failed.push(`${account.name}: ${e.message}`)}
        finally{setBusy(x=>{const next={...x};delete next[id];return next})}
      }
      await refresh();
      if(failed.length)toast(`${failed.length} ${t.scoutAccounts}: ${failed[0]}`,'error');
    }finally{setGlobalBusy('')}
  };

  const toggleSelected=id=>setSelectedIds(ids=>ids.includes(id)?ids.filter(x=>x!==id):[...ids,id]);
  const allSelected=state.accounts.length>0&&selectedIds.length===state.accounts.length;
  const toggleAll=()=>setSelectedIds(allSelected?[]:state.accounts.map(a=>a.id));

  const matchesAgent=(agent,account)=>{
    const q=filters.search.trim().toLowerCase();
    if(q&&!`${agent.name||''} ${agent.team||''} ${agent.position||''} ${account.name||''}`.toLowerCase().includes(q))return false;
    if(filters.maxPrice!==''){
      const price=moneyNumber(agent.price);
      if(price==null||price>Number(filters.maxPrice))return false;
    }
    if(filters.gradeMin&&gradeRank(agent.grade)<gradeRank(filters.gradeMin))return false;
    if(filters.roleId&&!agent.card?.roles?.some(r=>r.id===filters.roleId))return false;
    return true;
  };

  const visibleCount=state.accounts.reduce((sum,account)=>sum+((state.scout?.[account.id]?.data?.agents||[]).filter(a=>matchesAgent(a,account)).length),0);

  return <div className="page scout-board-page">
    <div className="page-title scout-board-title"><div><h1>Scout</h1><span className="subtitle">{state.accounts.length} {t.scoutAccounts} · {visibleCount} {t.players.toLowerCase()} · {selectedIds.length} {t.selected}</span></div><div className="toolbar"><button className="btn primary" disabled={!!globalBusy||!selectedIds.length} onClick={()=>runBatch('open-selected','open',selectedIds)}>{t.openSelectedScouts}</button><button className="btn ghost" disabled={!!globalBusy||!selectedIds.length} onClick={()=>runBatch('refresh-selected','refresh',selectedIds)}><Icon name="refresh"/> {t.refreshSelectedScouts}</button><button className="btn ghost" disabled={!!globalBusy||!selectedIds.length} onClick={()=>runBatch('close-selected','close',selectedIds)}>{t.closeSelectedScouts}</button><button className="btn danger-soft" disabled={!!globalBusy||!state.accounts.length} onClick={()=>runBatch('close-all','close',state.accounts.map(a=>a.id))}>{t.closeAllScouts}</button></div></div>
    <div className="scout-filter-bar"><label className="scout-select-all"><input type="checkbox" checked={allSelected} onChange={toggleAll}/><span>{t.selectAll}</span></label><input placeholder={t.scoutSearch} value={filters.search} onChange={e=>setFilters({...filters,search:e.target.value})}/><input type="number" min="0" placeholder={t.maxPrice} value={filters.maxPrice} onChange={e=>setFilters({...filters,maxPrice:e.target.value})}/><select value={filters.gradeMin} onChange={e=>setFilters({...filters,gradeMin:e.target.value})}><option value="">{t.minGrade}</option>{GRADE_ORDER.slice(1).map(g=><option key={g}>{g}</option>)}</select><select value={filters.roleId} onChange={e=>setFilters({...filters,roleId:e.target.value})}><option value="">{t.roleFilter}: {t.all}</option>{(state.cards?.roles||[]).map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select><button className="chip reset-chip" onClick={()=>setFilters({search:'',maxPrice:'',gradeMin:'',roleId:''})}>{t.reset}</button></div>
    <div className="scout-board-list">{state.accounts.map(account=>{
      const s=state.scout?.[account.id]||{};
      const data=s.data;
      const stats=profile.accounts?.[account.id]||{};
      const isBusy=!!busy[account.id];
      const isOpen=Boolean(s.browserOpen);
      // Highest Scout price first (signed ones keep their place among them).
      const agents=(data?.agents||[]).filter(a=>matchesAgent(a,account)).sort((p,q)=>(Number(q.price)||0)-(Number(p.price)||0));
      return <section className={`scout-account-row ${mainId===account.id?'main-account':''} ${selectedIds.includes(account.id)?'selected-account':''}`} key={account.id}>
        <aside className="scout-account-meta"><div className="scout-account-name"><input className="scout-row-check" type="checkbox" checked={selectedIds.includes(account.id)} onChange={()=>toggleSelected(account.id)}/><b>{account.name}</b>{mainId===account.id&&<span className="main-dot">{t.mainBadge}</span>}<span className={`scout-browser-state ${isOpen?'open':'closed'}`}>{isOpen?t.browserOpenShort:t.browserClosedShort}</span></div><div className="scout-account-mini"><span>LV <b>{stats.level??'—'}</b></span><span>APK <b>{fmtNumber(stats.apk)}</b></span><span>TIX <b>{fmtNumber(stats.tix)}</b></span><span>TK <b>{fmtTk(data?.funds??stats.tk)}</b></span><span>{t.roster} <b>{data?.roster!=null?`${data.roster}/${data.rosterMax??'—'}`:(stats.roster!=null?`${stats.roster}/${stats.rosterMax??'—'}`:'—')}</b></span></div>{data&&<div className="scout-attempt-line"><span>{t.attempts} <b>{data.attempts??'—'}/{data.attemptsMax??'—'}</b></span><ScoutTimer data={data}/></div>}<div className="scout-row-actions">{!isOpen?<button className="btn primary small" disabled={isBusy||!!globalBusy} onClick={()=>runAccount(account.id,'open',()=>api.scout.open(account.id))}>{t.openScout}</button>:<><button className="btn ghost small" disabled={isBusy||!!globalBusy} onClick={()=>runAccount(account.id,'refresh',()=>api.scout.refresh(account.id))}><Icon name="refresh" size={14}/>{t.refreshScout}</button><button className="btn accent small" disabled={isBusy||!!globalBusy||data?.attempts===0} onClick={()=>runAccount(account.id,'callback',()=>api.scout.callback(account.id))}>{t.callback}</button><button className="btn ghost small" disabled={isBusy||!!globalBusy} onClick={()=>runAccount(account.id,'close',()=>api.scout.close(account.id))}>{t.close}</button></>}</div>{s.error&&<small className="scout-row-error">{s.error}</small>}</aside>
        <div className="scout-agent-area">{data?(agents.length?<div className="scout-agent-grid">{agents.map(agent=><article className={`scout-agent-card ${agent.signed?'signed':''}`} key={agent.key||agent.index} onClick={()=>setSelected({agent,accountName:account.name})}><div className="scout-agent-top"><div className="scout-agent-name"><b>{agent.name||agent.key}</b><InjuryMark name={agent.name} />{agent.secret&&<em className="pill warn" title={t.secretHint}>{agent.secretKnown?t.secretKnown:t.secretUnknown}</em>}<span>{agent.team||'—'} · {agent.position||'—'}</span></div><span className={`grade-badge ${gradeToneClass(agent.grade)}`}>{agent.grade||'—'}</span></div><div className="scout-agent-price">{fmtTk(agent.price)}</div><div className="scout-agent-carddata">{agent.card?<><b><StarValue value={agent.card.stars}/> · {agent.card.team||agent.team||'—'}</b><ProgressValue progress={agent.card.progress} t={t}/>{agent.card.roles?.length>0&&<em className="inline-role-list">{agent.card.roles.map(r=><RoleBadge key={r.id} role={r} compact/>)}</em>}{agent.card.teamCritical&&<small>{agent.card.raisesTeamIfUpgraded?t.raisesTeam:t.teamNeeded}</small>}</>:<span className="muted-text">Star Card —</span>}</div><div className="scout-agent-actions"><button className="btn ghost small" onClick={e=>{e.stopPropagation();setSelected({agent,accountName:account.name})}}>{t.detail}</button><button className="btn primary small" disabled={!isOpen||!agent.canSign||isBusy||!!globalBusy||data.roster>=data.rosterMax} onClick={e=>{e.stopPropagation();if(confirm(t.signConfirm))runAccount(account.id,'sign',()=>api.scout.sign(account.id,agent.key))}}>{agent.signed?t.signed:t.buy}</button></div></article>)}</div>:<div className="scout-row-empty">{t.noScoutMatch}</div>):<div className="scout-row-empty"><span>{t.noScoutData}</span>{s.status&&s.status!=='idle'&&<small>{s.status}</small>}</div>}</div>
      </section>
    })}</div>

    {selected&&<ScoutPlayerDetail selected={selected} t={t} onClose={()=>setSelected(null)}/>} 
  </div>;
}

function PresetEditor({ presets, t, onSave, onClose }) {
  const [items,setItems]=useState(presets.map(x=>({...x})));
  const add=()=>setItems([...items,{id:`preset-${Date.now()}`,name:'New',salaryMax:'',gradeMin:'B-',gradeMax:'A+'}]);
  return <Modal title={t.presets} onClose={onClose} width={720}><div className="preset-editor">{items.map((p,i)=><div className="preset-row" key={p.id}><input value={p.name} onChange={e=>setItems(items.map((x,j)=>j===i?{...x,name:e.target.value}:x))}/><input type="number" placeholder="Salary <" value={p.salaryMax} onChange={e=>setItems(items.map((x,j)=>j===i?{...x,salaryMax:e.target.value}:x))}/><select value={p.gradeMin} onChange={e=>setItems(items.map((x,j)=>j===i?{...x,gradeMin:e.target.value}:x))}>{GRADE_ORDER.slice(1).map(g=><option key={g}>{g}</option>)}</select><select value={p.gradeMax} onChange={e=>setItems(items.map((x,j)=>j===i?{...x,gradeMax:e.target.value}:x))}>{GRADE_ORDER.slice(1).map(g=><option key={g}>{g}</option>)}</select><button className="icon-btn danger" onClick={()=>setItems(items.filter((_,j)=>j!==i))}><Icon name="trash" size={15}/></button></div>)}<button className="btn ghost" onClick={add}><Icon name="plus"/> {t.addPreset}</button></div><div className="modal-actions"><button className="btn ghost" onClick={onClose}>{t.cancel}</button><button className="btn primary" onClick={()=>onSave(items)}>{t.save}</button></div></Modal>;
}


const TOURNAMENT_TONE={queued:'muted',login:'warn',ready:'warn',registering:'ok',waiting:'warn',done:'ok',error:'bad',stopped:'muted'};
const fmtTrTime=(iso,locale)=>iso?new Date(iso).toLocaleString(locale,{timeZone:'Europe/Istanbul',weekday:'short',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}):'—';
const REPORT_OK=new Set(['registered','already']);
// A count that opens a small list of account names; outside click or Kapat closes it.
function CountPop({ count, title, items, t }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return;
    const away = e => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    const esc = e => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc); };
  }, [open]);
  if (!count) return <span className="tn-count zero">0</span>;
  return <span className="tn-pop-wrap" ref={ref}>
    <button type="button" className="tn-count" onClick={() => setOpen(v => !v)} aria-expanded={open}>{count}</button>
    {open && <div className="tn-pop" role="dialog" aria-label={title}>
      <div className="tn-pop-head"><b>{title}</b><small>{String(t.tnPopAccounts||'{n}').replace('{n}', items.length)}</small></div>
      <ul>{items.map((it, i) => <li key={i}><b>{it.name}</b>{it.level != null && <small> Lv {it.level}</small>}{it.note && <small className="muted-text"> · {it.note}</small>}</li>)}</ul>
      <button type="button" className="btn ghost small" onClick={() => setOpen(false)}>{t.close || 'Kapat'}</button>
    </div>}
  </span>;
}
function TournamentReport({ report, t }) {
  if(!report) return null;
  const rows=report.accounts||[];
  const when=new Date(report.finishedAt||report.startedAt).toLocaleString();
  const pick=outs=>rows.filter(r=>outs.includes(r.outcome));
  const other=rows.filter(r=>!['already','registered','full','no-tournament'].includes(r.outcome));
  const asItems=(list,note)=>list.map(r=>({ name:r.name, level:r.level, note:note?note(r):null }));
  const outcomeNote=r=>`${t[`tournamentOutcome_${r.outcome}`]||r.outcome}${r.reason?` · ${r.reason}`:''}`;
  const cols=[
    [t.tnColTotal, asItems(rows, outcomeNote)],
    [t.tnColAlready, asItems(pick(['already']), r=>r.already?.join(', '))],
    [t.tnColRegistered, asItems(pick(['registered']), r=>r.joined?.join(', '))],
    [t.tnColFull, asItems(pick(['full']), r=>r.reason)],
    [t.tnColLevel, asItems(pick(['no-tournament']))],
    ...(other.length?[[t.tnColOther, asItems(other, outcomeNote), t.tnColOtherHint]]:[])
  ];
  // registered accounts per tournament
  const byEvent=new Map();
  for(const r of pick(['registered'])) for(const name of r.joined||[]) { if(!byEvent.has(name)) byEvent.set(name,[]); byEvent.get(name).push({ name:r.name, level:r.level }); }
  const events=[...byEvent.entries()].sort((a,b)=>b[1].length-a[1].length);
  return <div className="panel tournament-report">
    <div className="tournament-report-head"><b>{t.tournamentReport}</b><span>{when} · {report.source==='schedule'?t.tournamentSourceSchedule:t.tournamentSourceManual}</span><small className="muted-text">{t.tnClickHint}</small></div>
    <table className="tn-summary"><thead><tr>{cols.map(([label,,hint])=><th key={label} title={hint||''}>{label}</th>)}</tr></thead>
      <tbody><tr>{cols.map(([label,items])=><td key={label}><CountPop count={items.length} title={label} items={items} t={t}/></td>)}</tr></tbody></table>
    {events.length>0&&<div className="tn-events"><h4>{t.tnByTournament}</h4><div className="tn-event-chips">{events.map(([name,items])=><span key={name} className="tn-event-chip"><span>{name}</span><CountPop count={items.length} title={name} items={items} t={t}/></span>)}</div></div>}
  </div>;
}
// Turnuva page: the registration (unchanged) and the level check tab (user 2026-11-09).
function Tournament(props) {
  //@only(basic) return <TournamentRegister {...props} tabs={null}/>;
  // @strip-begin(basic)
  const { state, t, toast } = props;
  const [tab,setTab]=useState(()=>state.settings?.tournamentTab||'register');
  const choose=id=>{setTab(id);api.settings.update({tournamentTab:id}).catch(()=>{})};
  const warn=(state.tournamentLevel?.rows||[]).reduce((n,r)=>n+r.wrong.length,0);
  const labels=t.lang==='tr'?{live:'Canlı',register:'Kayıt',level:'Seviye kontrolü',ots:'OTS'}:t.lang==='fil'?{live:'Live',register:'Pagpaparehistro',level:'Pagsuri ng level',ots:'OTS'}:{live:'Live',register:'Registration',level:'Level check',ots:'OTS'};
  // live only while one of our accounts is still in (user 2026-11-28: all out = live mode over)
  const liveOn=(state.tournamentLive?.events||[]).some(e=>!e.over&&!e.doneForUs);
  // OTS (user 2026-12-03): the dot shows while a round runs for our accounts
  const otsOn=['preparing','live','finishing'].includes(state.ots?.phase);
  const tabs=<div className="dp-tabs">{['live','register','level','ots'].map(id=><button key={id} className={tab===id?'active':''} onClick={()=>choose(id)}>{labels[id]}{id==='level'&&warn?<span className="bad-text"> ⚠ {warn}</span>:null}{id==='live'&&liveOn?<i className="dp-dot"/>:null}{id==='ots'&&otsOn?<i className="dp-dot"/>:null}</button>)}</div>;
  if(tab==='live')return <div className="page"><div className="page-title"><div><h1>{t.tournament}</h1><span className="subtitle">{t.tournamentSubtitle}</span></div></div>{tabs}<TournamentLiveTab state={state} t={t} toast={toast}/></div>;
  if(tab==='level')return <div className="page"><div className="page-title"><div><h1>{t.tournament}</h1><span className="subtitle">{t.tournamentSubtitle}</span></div></div>{tabs}<TournamentLevelTab state={state} t={t} toast={toast}/></div>;
  if(tab==='ots')return <div className="page"><div className="page-title"><div><h1>{t.tournament}</h1><span className="subtitle">{t.tournamentSubtitle}</span></div></div>{tabs}<OtsTab state={state} t={t} toast={toast}/></div>;
  return <TournamentRegister {...props} tabs={tabs}/>;
  // @strip-end
}
function TournamentRegister({ state, t, refresh, toast, tabs }) {
  const tn=state.tournament||{}; const rt=tn.runtime||{}; const accStates=tn.accounts||{}; const events=tn.events||[];
  const profile=state.accountProfile||{};
  const running=rt.status==='running';
  const tnGroupRows=useGroupedRows('tournament');
  const [selectedIds,setSelectedIds]=useState(()=>state.settings?.tournamentAccountIds||[]);
  const valid=selectedIds.filter(id=>state.accounts.some(a=>a.id===id));
  const allSelected=state.accounts.length>0&&valid.length===state.accounts.length;
  const toggle=id=>setSelectedIds(ids=>ids.includes(id)?ids.filter(x=>x!==id):[...ids,id]);
  const toggleAll=()=>setSelectedIds(allSelected?[]:state.accounts.map(a=>a.id));
  const reload=()=>api.tournament.refresh().catch(e=>toast(e.message,'error'));
  useEffect(()=>{if(!running)reload()},[]);
  const start=async()=>{try{await api.settings.update({tournamentAccountIds:valid});await api.tournament.start(valid);await refresh()}catch(e){toast(e.message,'error')}};
  const stop=async()=>{try{await api.tournament.stop();await refresh()}catch(e){toast(e.message,'error')}};
  const accountName=id=>state.accounts.find(a=>a.id===id)?.name||id;
  const eventState=e=>e.status!=='REGISTRATION'?['Look on','warn']:e.count>=e.maxPlayers?[t.tournamentFull,'muted']:['Register','ok'];
  const statusLabel=s=>t[`tournament_${s}`]||s;
  return <div className="page"><div className="page-title"><div><h1>{t.tournament}</h1><span className="subtitle">{t.tournamentSubtitle}</span></div><div className="toolbar"><button className="btn ghost" onClick={reload}><Icon name="refresh"/> {t.tournamentReload}</button><button className="btn primary" disabled={running||!valid.length} onClick={start}><Icon name="play"/> {t.tournamentStart} ({valid.length})</button><button className="btn danger-soft" disabled={!running} onClick={stop}><Icon name="stop"/> {t.stop}</button></div></div>
    {tabs}<div className="trade-status"><span className={`pill ${running?'ok':rt.status==='error'?'bad':rt.status==='stopped'?'warn':'muted'}`}><i/>{running?t.tradeRunning:rt.status==='done'?t.completed:rt.status==='error'?t.tradeFailed:rt.status==='stopped'?t.tradeStopped:t.idle}</span>{rt.message&&<span className="trade-message">{rt.step?msgText(t,`trun.${rt.step}`,rt.stepParams,rt.message):rt.message}</span>}</div>
    {!running&&<TournamentReport report={tn.lastReport} t={t}/>}
    <div className="panel role-pick-bar"><RolePick accounts={state.accounts} onSet={setSelectedIds} disabled={running}/></div>
    <div className="panel table-panel"><SortTable><thead><tr><th className="select-col"><input type="checkbox" checked={allSelected} onChange={toggleAll} disabled={running} aria-label={t.selectAll}/></th><th>{t.account}</th><th>{t.level}</th><th>{t.status}</th><th>{t.tournamentDetail}</th><th>{t.tournamentJoined}</th></tr></thead><tbody>{tnGroupRows(state.accounts,a=>{const s=accStates[a.id];const level=s?.level??profile.accounts?.[a.id]?.level;return <tr key={a.id}><td className="select-col"><input type="checkbox" checked={valid.includes(a.id)} disabled={running} onChange={()=>toggle(a.id)} aria-label={a.name}/></td><td><b>{a.name}</b>{profile.mainAccountId===a.id&&<span className="main-dot">{t.mainBadge}</span>}</td><td>{level??'—'}</td><td>{s?<span className={`pill ${TOURNAMENT_TONE[s.status]||'muted'}`}><i/>{statusLabel(s.status)}</span>:'—'}</td>{(()=>{const text=s?(s.step?msgText(t,`tstep.${s.step}`,s.stepParams,s.message):s.message):'—';return <td className="tournament-detail" title={text}>{text}</td>})()}<td>{(s?.joined||[]).map(j=><span key={j.id} className="chip tournament-chip">{j.name}</span>)}</td></tr>},(g,{open,toggle})=>{const gi=g.accounts.map(a=>a.id);const on=gi.filter(id=>valid.includes(id)).length;return <tr key={g.key} className="grp-row"><td className="select-col"><input type="checkbox" disabled={running} checked={on===gi.length} ref={el=>{if(el)el.indeterminate=on>0&&on<gi.length}} onChange={()=>setSelectedIds(ids=>on===gi.length?ids.filter(id=>!gi.includes(id)):[...new Set([...ids,...gi])])} aria-label={g.label}/></td><td className="grp-name" onClick={toggle}><i className="grp-arrow">{open?'▾':'▸'}</i><b>{g.label}</b> <small className="muted-text">{on}/{gi.length}</small></td><td colSpan={4} onClick={toggle}/></tr>})}</tbody></SortTable></div>
    <h3 className="section-title">{t.tournamentList} <small>{tn.eventsAt?new Date(tn.eventsAt).toLocaleTimeString():''}</small></h3>
    <div className="panel table-panel"><SortTable><thead><tr><th>{t.name}</th><th>{t.level}</th><th>{t.status}</th><th>{t.tournamentPlayers}</th><th>{t.tournamentStarts}</th><th>{t.tournamentOurAccounts}</th></tr></thead><tbody>{events.map(e=>{const [label,tone]=eventState(e);return <tr key={e.id}><td><b>{e.name}</b></td><td>{e.minLevel}-{e.maxLevel}</td><td><span className={`pill ${tone}`}><i/>{label}</span></td><td>{e.count}/{e.maxPlayers}</td><td>{fmtTrTime(e.startsAt,LOCALE[t.lang])}</td><td>{(e.accountIds||[]).map(id=><span key={id} className="chip tournament-chip">{accountName(id)}</span>)}</td></tr>})}</tbody></SortTable>{!events.length&&<div className="empty">—</div>}</div>
  </div>;
}
const EMPTY_TRADE_FILTERS={name:'',seller:'',position:'All',gradeMin:'',gradeMax:'',salaryMin:'',salaryMax:'',salaryMaxExclusive:false,priceMin:'',priceMax:'',currency:'All',baseOnly:false,hideMine:false,onlyMine:false,basePctMax:''};
// Trading Hall auto scan interval: seconds 1-60, minutes 1-60, hours 1-24 (same rule as the main side)
const TH_AUTO_MAX={sec:60,min:60,hour:24};
const clampThAuto=(v,u)=>Math.min(TH_AUTO_MAX[u]||60,Math.max(1,Math.round(Number(v))||1));
const fmtPct=v=>v==null?'—':`${v>0?'+':''}${Number(v).toLocaleString(undefined,{maximumFractionDigits:1})}%`;
function TradingHall({ state, t, refresh, toast }) {
  const settings=state.settings||{};
  const [accountModal,setAccountModal]=useState(false); const [presetModal,setPresetModal]=useState(false);
  const [stopPrice,setStopPrice]=useState(settings.tradeStopPrice??9999); const [scanCurrency,setScanCurrency]=useState(settings.tradeScanCurrency||'APK_TICKET');
  const [filters,setFilters]=useState(EMPTY_TRADE_FILTERS);
  const [sort,setSort]=useState({key:'price',dir:'asc'});
  const [selectedRowKey,setSelectedRowKey]=useState(null);
  // listings ticked for the bulk buy (kept across pages and filters): ticket id -> row
  const [hallSel,setHallSel]=useState(()=>new Map());
  const toggleHall=r=>setHallSel(m=>{const n=new Map(m);n.has(r.id)?n.delete(r.id):n.set(r.id,r);return n;});
  const [listPage,setListPage]=useState(0);
  const tableBoxRef=useRef(null);
  useEffect(()=>{setStopPrice(settings.tradeStopPrice??9999);setScanCurrency(settings.tradeScanCurrency||'APK_TICKET')},[settings.tradeStopPrice,settings.tradeScanCurrency]);
  const rt=state.trading?.runtime||{}; const rawRows=state.trading?.rows||[];
  // auto scan (main process timer): on by default, N sec / min / hour after the previous scan ended
  const autoOn=settings.tradeAutoRefresh!==false; const autoUnit=TH_AUTO_MAX[settings.tradeAutoUnit]?settings.tradeAutoUnit:'min'; const autoSaved=clampThAuto(settings.tradeAutoValue??1,autoUnit);
  const [autoVal,setAutoVal]=useState(String(autoSaved));
  useEffect(()=>{setAutoVal(v=>v===''?v:String(autoSaved))},[autoSaved]);
  const saveAuto=patch=>api.settings.update(patch).then(refresh).catch(e=>toast(e.message,'error'));
  // a refresh replaces the rows: ticked listings that left the market are dropped
  useEffect(()=>{setHallSel(m=>{if(!m.size)return m;const ids=new Set(rawRows.map(r=>r.id));let gone=false;for(const id of m.keys())if(!ids.has(id)){gone=true;break}if(!gone)return m;const n=new Map();for(const [id,r] of m)if(ids.has(id))n.set(id,r);return n})},[rawRows]);
  // While the user works on this page the auto scan waits (user 2026-12-04): a listing ticked or
  // selected, a field focused, a modal / menu open, or a click / wheel / key in the last 2 minutes.
  // Told to the main side on change and every 10 s while busy; never per mouse move.
  const pageRef=useRef(null); const lastActRef=useRef(0); const busyRef=useRef({});
  busyRef.current={sel:hallSel.size>0||selectedRowKey!=null,modal:accountModal||presetModal};
  useEffect(()=>{const el=pageRef.current;if(!el)return;const act=()=>{lastActRef.current=Date.now()};const evs=['pointerdown','wheel','keydown','scroll','input'];for(const ev of evs)el.addEventListener(ev,act,{passive:true,capture:true});let sent=null;let sentAt=0;const check=()=>{const b=busyRef.current;const busy=Boolean(b.sel||b.modal||el.contains(document.activeElement)&&/^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement.tagName)||el.querySelector('details[open]')||document.querySelector('.modal-backdrop')||Date.now()-lastActRef.current<120000);if(busy!==sent||(busy&&Date.now()-sentAt>=10000)){sent=busy;sentAt=Date.now();api.trade.hold?.(busy)}};check();const timer=setInterval(check,2000);return()=>{clearInterval(timer);for(const ev of evs)el.removeEventListener(ev,act,{capture:true});api.trade.hold?.(false)}},[]);
  // Value and its daily change (11:05) come from the Oyuncular list, by player id.
  const playerIndex=useMemo(()=>new Map((state.players?.players||[]).map(p=>[p.id,p])),[state.players]);
  // Auto Buy watch list: a listing that meets every condition of its row is marked
  // (it is what Auto Buy would buy); a watched player that does not match gets a light tag.
  const watch=useMemo(()=>{const m=new Map();for(const w of state.buy?.watch||[]){if(w.enabled===false)continue;(m.get(w.playerId)||m.set(w.playerId,[]).get(w.playerId)).push(w)}return m},[state.buy]); // @strip(basic,match)
  const abState=r=>{const ws=watch.get(r.playerId);if(!ws)return null;if(ws.some(w=>w.maxPrice!==''&&w.maxSalary!==''&&w.currency===r.currency&&r.price<=Number(w.maxPrice)&&r.salary<=Number(w.maxSalary)))return 'match'; // @strip(basic,match)
    // Salary already fits, only the price (or currency) does not: worth a look. // @strip(basic,match)
    return ws.some(w=>w.maxSalary!==''&&r.salary<=Number(w.maxSalary))?'near':'watch'}; // @strip(basic,match)
  const [tagSel,setTagSel]=useState(null); // Auto Buy tags: null = all listings, else ['match','near','watch','none'] // @strip(basic,match)
  const rows=useMemo(()=>rawRows.map(r=>{const p=playerIndex.get(r.playerId);return p?{...r,value:p.value,valueChange:p.change,roleIds:p.roleIds||[]}:r}),[rawRows,playerIndex]);
  // our own sellers: account names + the game team names kept in the account profile (lower case, built once)
  // "Only my accounts" (user 2026-12-20): the accounts picked with the arrow (none = all), kept
  const [mineIds,setMineIdsRaw]=useState(()=>{try{const v=JSON.parse(localStorage.getItem('th.mineIds')||'[]');return Array.isArray(v)?v:[]}catch{return []}});
  const setMineIds=v=>{setMineIdsRaw(v);try{localStorage.setItem('th.mineIds',JSON.stringify(v))}catch{}};
  const mineAccounts=useMemo(()=>byAccountOrder(state.accounts||[]),[state.accounts]);
  const mineGroups=useMemo(()=>groupAccounts(mineAccounts),[mineAccounts]);
  const mineSellers=useMemo(()=>{const s=new Set();const ids=new Set(mineIds);for(const a of state.accounts||[]){if(!ids.has(a.id))continue;if(a.name)s.add(String(a.name).toLowerCase());const tn=state.accountProfile?.accounts?.[a.id]?.teamName;if(tn)s.add(String(tn).toLowerCase())}return s},[mineIds,state.accounts,state.accountProfile]);
  const ownSellers=useMemo(()=>{const s=new Set();for(const a of state.accounts||[]){if(a.name)s.add(String(a.name).toLowerCase());const tn=state.accountProfile?.accounts?.[a.id]?.teamName;if(tn)s.add(String(tn).toLowerCase())}return s},[state.accounts,state.accountProfile]);
  const notMine=r=>{const own=Boolean(r.seller)&&ownSellers.has(String(r.seller).toLowerCase());if(filters.hideMine&&own)return false;if(filters.onlyMine)return own&&(!mineIds.length||mineSellers.has(String(r.seller).toLowerCase()));return true};
  const filtered=useMemo(()=>sortTradingRows(filterTradingRows(rows,filters),sort).filter(r=>notMine(r)&&(tagSel==null||tagSel.includes(abState(r)||'none'))),[rows,filters,sort,tagSel,watch,ownSellers,mineSellers,mineIds]); // @strip(basic,match)
  //@only(basic,match) const filtered=useMemo(()=>sortTradingRows(filterTradingRows(rows,filters),sort).filter(notMine),[rows,filters,sort,ownSellers,mineSellers,mineIds]);
  const tagCounts=useMemo(()=>{const c={match:0,near:0,watch:0,none:0};for(const r of rows)c[abState(r)||'none']++;return c},[rows,watch]); // @strip(basic,match)
  const abMatches=useMemo(()=>rows.filter(r=>abState(r)==='match').length,[rows,watch]); // @strip(basic,match)
  // Separate listings can share the same name, seller and price. Reusing a
  // React key for them leaves stale table rows after filtering or sorting.
  const rowIndex=useMemo(()=>new Map(rows.map((row,index)=>[row,index])),[rows]);
  // listing id: a refresh keeps the selection on the same listing (a vanished one is dropped)
  const rowKey=r=>String(r.id);
  const selectedIndex=useMemo(()=>filtered.findIndex(r=>rowKey(r)===selectedRowKey),[filtered,selectedRowKey]);
  const pageCount=Math.max(1,Math.ceil(filtered.length/100));
  const visiblePage=Math.min(listPage,pageCount-1);
  const pageStart=visiblePage*100;
  const visibleRows=filtered.slice(pageStart,pageStart+100);
  useEffect(()=>{setListPage(0);setSelectedRowKey(null)},[filters,sort]);
  useEffect(()=>{if(selectedRowKey&&selectedIndex<0)setSelectedRowKey(null)},[selectedRowKey,selectedIndex]);
  useEffect(()=>{if(selectedIndex<0)return;tableBoxRef.current?.querySelector(`tr[data-row-index="${selectedIndex}"]`)?.scrollIntoView({block:'nearest'})},[selectedIndex]);
  const selectIndex=index=>{setListPage(Math.floor(index/100));setSelectedRowKey(rowKey(filtered[index]))};
  const moveSelection=dir=>{if(!filtered.length)return;let next=selectedIndex;if(next<0)next=dir>0?pageStart:Math.min(filtered.length-1,pageStart+99);else next=Math.max(0,Math.min(filtered.length-1,next+dir));selectIndex(next)};
  const onTableKeyDown=e=>{if(e.key==='ArrowDown'){e.preventDefault();moveSelection(1)}else if(e.key==='ArrowUp'){e.preventDefault();moveSelection(-1)}else if(e.key==='Home'){e.preventDefault();if(filtered.length)selectIndex(0)}else if(e.key==='End'){e.preventDefault();if(filtered.length)selectIndex(filtered.length-1)}};
  const setF=(k,v)=>setFilters({...filters,[k]:v,...(k==='salaryMax'?{salaryMaxExclusive:false}:{})}); const reset=()=>setFilters(EMPTY_TRADE_FILTERS);
  const preset=p=>setFilters({...filters,salaryMin:'',salaryMax:String(p.salaryMax??''),salaryMaxExclusive:true,gradeMin:p.gradeMin||'',gradeMax:p.gradeMax||''});
  const start=async()=>{try{await api.settings.update({tradeStopPrice:Number(stopPrice),tradeScanCurrency:scanCurrency});api.trade.start({stopPrice:Number(stopPrice),scanCurrency}).catch(e=>toast(e.message,'error'));await refresh()}catch(e){toast(e.message,'error')}};
  const savePresets=async items=>{await api.settings.update({tradePresets:items.map(x=>({...x,salaryMax:x.salaryMax===''?null:Number(x.salaryMax)}))});await refresh();setPresetModal(false)};
  const sortBy=k=>{if(hasTradingSortData(rows,k))setSort(s=>({key:k,dir:s.key===k&&s.dir==='asc'?'desc':'asc'}))};
  const autoBox=<div className="th-auto" title={t.thAutoHint}><button type="button" className={`base-only-toggle ${autoOn?'on':''}`} onClick={()=>saveAuto({tradeAutoRefresh:!autoOn})}>{t.thAuto}</button><input type="number" min={1} max={TH_AUTO_MAX[autoUnit]} disabled={!autoOn} value={autoVal} onChange={e=>{const v=e.target.value;if(v===''){setAutoVal('');return}const n=clampThAuto(v,autoUnit);setAutoVal(String(n));if(n!==autoSaved)saveAuto({tradeAutoValue:n})}} onBlur={()=>{if(autoVal==='')setAutoVal(String(autoSaved))}}/><details className={`multi-filter th-unit ${autoOn?'':'off'}`}><summary>{t[`thUnit_${autoUnit}`]}</summary><div className="multi-filter-menu">{['sec','min','hour'].map(u=><button type="button" key={u} className={u===autoUnit?'on':''} onClick={e=>{e.currentTarget.closest('details').open=false;if(u===autoUnit)return;const n=clampThAuto(autoVal===''?autoSaved:autoVal,u);setAutoVal(String(n));saveAuto({tradeAutoUnit:u,tradeAutoValue:n})}}>{t[`thUnit_${u}`]}</button>)}</div></details></div>;
  return <div ref={pageRef} className="page trading-page"><div className="page-title"><h1>Trading Hall</h1><div className="toolbar">{autoBox}<button className="btn ghost" onClick={()=>setAccountModal(true)}>{state.tradeAccount?.name||t.tradeAccount}</button><label className="compact-input"><span>{t.stopAtPrice}</span><input type="number" value={stopPrice} onChange={e=>setStopPrice(e.target.value)}/></label><label className="compact-input"><span>{t.scanCurrency}</span><select value={scanCurrency} onChange={e=>setScanCurrency(e.target.value)}><option value="APK_TICKET">APK</option><option value="TICKET">TIX</option><option value="all">All</option></select></label><button className="btn primary" disabled={rt.status==='running'||rt.status==='starting'} onClick={start}><Icon name="refresh"/> {t.refreshHall}</button><button className="btn danger-soft" disabled={!['running','starting'].includes(rt.status)} onClick={async()=>{try{await api.trade.stop();await refresh()}catch(e){toast(e.message,'error')}}}><Icon name="stop"/> {t.stop}</button></div></div><div className="trade-status"><span className={`pill ${['running','starting'].includes(rt.status)?'ok':rt.status==='error'?'bad':rt.status==='stopped'?'warn':'muted'}`}><i/>{['running','starting'].includes(rt.status)?t.tradeRunning:rt.status==='done'?t.completed:rt.status==='error'?t.tradeFailed:rt.status==='stopped'?t.tradeStopped:t.idle}</span><b>{rt.page||0}/{rt.totalPages||0}</b><span>{rt.count||0} {t.listings}</span>{(rt.message||rt.status!=='idle')&&<span className="trade-message">{tradeStatusText(t,rt)}</span>}{autoOn&&rt.autoHeld&&<span className="pill warn"><i/>{t.thAutoHeld}</span>}{autoOn&&!rt.autoHeld&&rt.autoNextAt&&!['running','starting'].includes(rt.status)&&<span className="muted-text">{t.thAutoNext}: {new Date(rt.autoNextAt).toLocaleTimeString()}</span>}</div><div className="filter-panel"><div className="preset-bar"><span>{t.presets}</span>{(settings.tradePresets||[]).map(p=><button key={p.id} className="chip" onClick={()=>preset(p)}>{p.name}</button>)}<button className="chip muted-chip" onClick={()=>setPresetModal(true)}>{t.managePresets}</button><button className="chip reset-chip" onClick={reset}>{t.reset}</button></div><div className="th-filters">
        <div className="th-group th-player"><span>{t.thPlayer}</span><div><input placeholder={t.name} value={filters.name} onChange={e=>setF('name',e.target.value)}/><input placeholder={t.seller} value={filters.seller} onChange={e=>setF('seller',e.target.value)}/><select value={filters.position} onChange={e=>setF('position',e.target.value)}><option value="All">{t.position}: {t.all}</option>{['PG','SG','SF','PF','C'].map(x=><option key={x}>{x}</option>)}</select><select value={filters.gradeMin} onChange={e=>setF('gradeMin',e.target.value)}><option value="">Grade ≥</option>{GRADE_ORDER.slice(1).map(g=><option key={g}>{g}</option>)}</select><select value={filters.gradeMax} onChange={e=>setF('gradeMax',e.target.value)}><option value="">Grade ≤</option>{GRADE_ORDER.slice(1).map(g=><option key={g}>{g}</option>)}</select></div></div>
        <div className="th-group"><span>{t.salary}</span><div><input type="number" placeholder={t.thMin} value={filters.salaryMin} onChange={e=>setF('salaryMin',e.target.value)}/><input type="number" placeholder={t.thMax} value={filters.salaryMax} onChange={e=>setF('salaryMax',e.target.value)}/></div></div>
        <div className="th-group"><span>{t.price}</span><div><input type="number" placeholder={t.thMin} value={filters.priceMin} onChange={e=>setF('priceMin',e.target.value)}/><input type="number" placeholder={t.thMax} value={filters.priceMax} onChange={e=>setF('priceMax',e.target.value)}/><select value={filters.currency} onChange={e=>setF('currency',e.target.value)}><option value="All">{t.currency}: {t.all}</option><option>APK</option><option>TIX</option></select></div></div>
        <div className="th-group"><span>Base</span><div><input type="number" placeholder={t.basePctMax} title={t.basePctHint} value={filters.basePctMax} onChange={e=>setF('basePctMax',e.target.value)}/><button type="button" className={`base-only-toggle ${filters.baseOnly?'on':''}`} disabled={!rows.some(r=>r.isBase!=null)} title={t.baseOnlyHint} onClick={()=>setF('baseOnly',!filters.baseOnly)}>{t.baseOnly}</button><button type="button" className={`base-only-toggle ${filters.hideMine?'on':''}`} title={t.hideMineHint} onClick={()=>setFilters({...filters,hideMine:!filters.hideMine,onlyMine:false})}>{t.hideMine}</button><span className="th-mine"><button type="button" className={`base-only-toggle ${filters.onlyMine?'on':''}`} title={t.onlyMineHint} onClick={()=>setFilters({...filters,onlyMine:!filters.onlyMine,hideMine:false})}>{t.onlyMine}</button><MultiPick arrow label={t.mineAccounts} allText={t.all} title={t.onlyMineHint} options={mineAccounts.map(a=>({value:a.id,label:a.name}))} groups={mineGroups} value={mineIds} onChange={v=>{setMineIds(v);if(v.length&&!filters.onlyMine)setFilters({...filters,onlyMine:true,hideMine:false})}}/></span></div></div>
        <div className="th-group th-tags"><span>Auto Buy</span><div><MultiSelectFilter label={t.abTags} allLabel={t.abTagAll} options={[{value:'match',label:`🛒 ${t.abMatchesShort}`,n:tagCounts.match,cls:'match'},{value:'near',label:t.abNear,n:tagCounts.near,cls:'near'},{value:'watch',label:t.abWatch,n:tagCounts.watch,cls:'watch'},{value:'none',label:t.abNone,n:tagCounts.none,cls:'none'}]} selected={tagSel} onChange={v=>{setTagSel(v);setListPage(0)}} renderLabel={o=><span className={`th-tag-opt ${o.cls}`}><i/>{o.label}<b>{o.n}</b></span>}/></div></div>{/* @strip(basic,match) */}
      </div></div><BulkBuyBar state={state} lang={t.lang} toast={toast} selected={[...hallSel.values()]} onClear={()=>setHallSel(new Map())}/><div ref={tableBoxRef} className="panel table-panel trading-table keyboard-table" tabIndex={0} onKeyDown={onTableKeyDown}><SortTable><thead><tr><th className="sel-col"><input type="checkbox" checked={visibleRows.length>0&&visibleRows.every(r=>hallSel.has(r.id))} disabled={!visibleRows.length} onChange={()=>setHallSel(m=>{const n=new Map(m);const on=visibleRows.every(r=>n.has(r.id));for(const r of visibleRows){if(on)n.delete(r.id);else n.set(r.id,r);}return n;})}/></th>{[['name',t.name],['grade',t.grade],['salary',t.salary],['price',t.price],['currency',t.currency],['position',t.position],['seller',t.seller],['base',t.base],['basePct','Base %'],['value',t.value]].map(([k,l])=>{const available=hasTradingSortData(rows,k);return <th key={k} onClick={available?()=>sortBy(k):undefined} className={available?'sortable':''} aria-sort={available&&sort.key===k?(sort.dir==='asc'?'ascending':'descending'):undefined}>{l}{available&&sort.key===k?(sort.dir==='asc'?' ↑':' ↓'):''}</th>})}<th></th></tr></thead><tbody>{visibleRows.map((r,i)=>{const key=rowKey(r);
const ab=abState(r); // @strip(basic,match)
//@only(basic,match) const ab=null;
return <tr key={key} data-row-index={pageStart+i} className={`${selectedRowKey===key?'selected-row':''} ${ab==='match'?'ab-match-row':ab==='near'?'ab-near-row':''}`} onClick={e=>{setSelectedRowKey(key);tableBoxRef.current?.focus();if(!e.target.closest('input,select,button,a,textarea,label'))toggleHall(r)}}><td className="sel-col" onClick={e=>e.stopPropagation()}><input type="checkbox" checked={hallSel.has(r.id)} onChange={()=>toggleHall(r)}/></td><td>
{ab==='match'&&<span className="ab-match-badge" title={t.abMatchHint}>🛒 AUTO BUY</span>}{/* @strip(basic,match) */}
<b>{r.name}</b><InjuryMark name={r.name} />{r.isBase&&<span className="base-badge">BASE</span>}
{ab==='watch'&&<span className="ab-watch-badge" title={t.abWatchHint}>{t.abWatch}</span>}{ab==='near'&&<span className="ab-near-badge" title={t.abNearHint}>{t.abNear}</span>}{/* @strip(basic,match) */}
</td><td><span className={`grade-badge ${gradeToneClass(r.grade)}`}>{r.grade||'—'}</span></td><td>{fmtTk(r.salary)}</td><td><b className="price">{fmtNumber(r.price)}</b></td><td>{r.currency}</td><td>{r.position||'—'}</td><td>{r.seller||'—'}</td><td>{r.base==null?'—':fmtTk(r.base)}</td><td className={`base-pct ${r.basePct==null?'':r.basePct<=0?'below':'above'}`}>{fmtPct(r.basePct)}</td><td>{r.value==null?'—':<span className="value-cell">{fmtTk(r.value)}{r.valueChange?<span className={r.valueChange>0?'pl-up':'pl-down'}>{r.valueChange>0?'▲':'▼'} {fmtNumber(Math.abs(r.valueChange))}</span>:null}</span>}</td><td className="actions"><BuyMenu row={r} state={state} lang={t.lang} toast={toast}/></td></tr>})}</tbody></SortTable>{!filtered.length&&<div className="empty">{t.noRows}</div>}{pageCount>1&&<div className="trade-pagination"><button className="btn ghost" disabled={visiblePage===0} onClick={()=>{setListPage(visiblePage-1);setSelectedRowKey(null)}}>‹</button><span>{visiblePage+1} / {pageCount} {t.page} · {filtered.length} {t.listings}</span><button className="btn ghost" disabled={visiblePage>=pageCount-1} onClick={()=>{setListPage(visiblePage+1);setSelectedRowKey(null)}}>›</button></div>}</div><BoughtList state={state} lang={t.lang} toast={toast} source="hall"/>{accountModal&&<TradeAccountModal t={t} current={state.tradeAccount} onClose={()=>setAccountModal(false)} refresh={refresh} toast={toast}/>} {presetModal&&<PresetEditor presets={settings.tradePresets||[]} t={t} onClose={()=>setPresetModal(false)} onSave={savePresets}/>}</div>;
}

// The game's team, or one the user gave (Auto Trade counts it; the Cards page lists
// such players under "Değiştirilmiş"). "NONE" takes a player out of its team.

function Activity({ state, t, refresh, toast }) {
  const [accountFilter,setAccountFilter]=useState('all');
  const [typeFilter,setTypeFilter]=useState('all');
  const [serviceFilter,setServiceFilter]=useState('all');
  // Archive: a past day (logs/YYYY-MM-DD.jsonl) or a search over every saved day.
  const [archive,setArchive]=useState(null); const [days,setDays]=useState([]); const [q,setQ]=useState(''); const [archBusy,setArchBusy]=useState(false);
  useEffect(()=>{api.activityArchive?.days().then(setDays).catch(()=>{})},[]);
  const openDay=async day=>{if(!day){setArchive(null);return}setArchBusy(true);try{setArchive({label:day,entries:await api.activityArchive.day(day)})}finally{setArchBusy(false)}};
  const searchAll=async()=>{if(!q.trim())return;setArchBusy(true);try{setArchive({label:'"'+q.trim()+'"',entries:await api.activityArchive.search(q)})}finally{setArchBusy(false)}};
  const exportReport=async()=>{try{const p=await api.activityArchive.exportReport();if(p)toast?.(t.activityExported,'success')}catch(e){toast?.(e.message,'error')}};
  const source=archive?archive.entries:(state.activity||[]).filter(e=>!e.alertOnly);
  const ql=q.trim().toLocaleLowerCase('tr-TR');
  const activity=useMemo(()=>!ql||archive?source:source.filter(x=>`${x.accountName} ${x.taskName} ${x.message} ${x.code?msgText(t,x.code,x.params||{},x.message):''}`.toLocaleLowerCase('tr-TR').includes(ql)),[source,ql,archive]);
  const services=useMemo(()=>[...new Set(activity.map(item=>item.taskName).filter(Boolean))].sort(),[activity]);
  const accounts=useMemo(()=>{
    const map=new Map();
    for(const item of activity){
      const key=String(item.accountId||item.accountName||item.taskName||'System');
      const label=item.accountName||item.taskName||'System';
      if(!map.has(key))map.set(key,label);
    }
    return [...map.entries()].sort((a,b)=>String(a[1]).localeCompare(String(b[1])));
  },[activity]);
  const filtered=useMemo(()=>activity.filter(item=>{
    const key=String(item.accountId||item.accountName||item.taskName||'System');
    if(accountFilter!=='all'&&key!==accountFilter)return false;
    if(serviceFilter!=='all'&&item.taskName!==serviceFilter)return false;
    if(typeFilter==='success'&&item.level!=='success')return false;
    if(typeFilter==='error'&&item.level!=='error')return false;
    if(typeFilter==='warning'&&item.level!=='warning')return false;
    return true;
  }),[activity,accountFilter,serviceFilter,typeFilter]);
  return <div className="page"><div className="page-title"><div><h1>{t.activity}</h1><span className="subtitle">{filtered.length} / {activity.length}</span></div><div className="toolbar"><select aria-label={t.activityAccountFilter} value={accountFilter} onChange={e=>setAccountFilter(e.target.value)}><option value="all">{t.activityAllAccounts}</option>{accounts.map(([key,label])=><option key={key} value={key}>{label}</option>)}</select><select aria-label={t.activityServiceFilter} value={serviceFilter} onChange={e=>setServiceFilter(e.target.value)}><option value="all">{t.activityAllServices}</option>{services.map(name=><option key={name} value={name}>{name}</option>)}</select><select aria-label={t.activityTypeFilter} value={typeFilter} onChange={e=>setTypeFilter(e.target.value)}><option value="all">{t.activityAllTypes}</option><option value="success">{t.activitySuccess}</option><option value="error">{t.activityErrors}</option><option value="warning">{t.activityWarnings}</option></select><button className="btn ghost" onClick={async()=>{await api.activity.clear();await refresh()}}>{t.clear}</button></div></div><div className="panel activity-archive"><input placeholder={t.activitySearch} value={q} onChange={e=>setQ(e.target.value)} onKeyDown={e=>e.key==='Enter'&&searchAll()}/><button className="btn ghost small" disabled={archBusy||!q.trim()} onClick={searchAll}>{t.activitySearchAll}</button><select value={archive&&!archive.label.startsWith('"')?archive.label:''} onChange={e=>openDay(e.target.value)}><option value="">{t.activityLive}</option>{days.map(d=><option key={d} value={d}>{d}</option>)}</select>{archive&&<span className="pill warn"><i/>{t.activityShowing} {archive.label} · {archive.entries.length}<button className="pill-x" onClick={()=>setArchive(null)}>×</button></span>}<span className="activity-archive-actions"><button className="btn ghost small" onClick={()=>api.activityArchive.openFolder()}>{t.activityFolder}</button><button className="btn ghost small" onClick={exportReport}>{t.activityExport}</button></span></div><div className="panel activity-list">{filtered.length?filtered.map(x=><div className={`activity-row ${x.level}`} key={x.id}><i/><time>{new Date(x.at).toLocaleTimeString()}</time><b>{x.accountName||x.taskName||'System'}</b>{x.taskName&&x.accountName?<em className="activity-service">{x.taskName}</em>:<em/>}<span>{msgText(t,x.code,x.params,x.message)}</span></div>):<div className="empty">{activity.length?t.activityNoMatch:'—'}</div>}</div></div>;
}
// Sidebar switch: stop every automation by hand (e.g. before the 15:00 tournament) and
// start the same ones again later.
function StopAllButton({ state, t, toast }) {
  const [ask,setAsk]=useState(false); const [busy,setBusy]=useState(false);
  const active=state.globalPause?.active;
  const act=async fn=>{setBusy(true);try{await fn()}catch(e){toast(e.message,'error')}finally{setBusy(false);setAsk(false)}};
  if(active)return <div className="stop-all on"><button disabled={busy} onClick={()=>act(()=>api.app.resumeAll())}>▶ <span>{t.gpResume}</span></button></div>;
  return <div className="stop-all">{ask?<div className="stop-all-ask"><small>{t.gpAsk}</small><div><button disabled={busy} onClick={()=>setAsk(false)}>{t.cancel}</button><button className="yes" disabled={busy} onClick={()=>act(()=>api.app.pauseAll())}>{t.gpYes}</button></div></div>:<button title={t.gpHint} onClick={()=>setAsk(true)}>⏸ <span>{t.gpStop}</span></button>}</div>;
}

function Settings({ state, t, refresh, toast, openGuide }) { const saveLang=async v=>{try{await api.settings.update({language:v});await refresh()}catch(e){toast(e.message,'error')}};const general=t.general||'General';const saveTheme=async v=>{try{await api.settings.update({theme:v});await refresh()}catch(e){toast(e.message,'error')}};return <div className="page settings-page"><div className="page-title"><h1>{t.settings}</h1></div><div className="settings-top"><div className="panel setting-card general-card"><b>{general}</b><label><span>{t.language}</span><select value={state.settings.language||'auto'} onChange={e=>saveLang(e.target.value)}><option value="auto">{t.auto}</option><option value="tr">{t.turkish}</option><option value="en">{t.english}</option><option value="fil">Filipino</option></select></label><label><span>{t.theme}</span><div className="theme-switch" role="radiogroup" aria-label={t.theme}>{[['dark',t.themeDark],['light',t.themeLight]].map(([v,l])=><button key={v} type="button" role="radio" aria-checked={(state.settings.theme==='light'?'light':'dark')===v} className={(state.settings.theme==='light'?'light':'dark')===v?'active':''} onClick={()=>saveTheme(v)}><i className={`theme-chip ${v}`}/>{l}</button>)}</div></label><div className="settings-links"><button className="btn primary" onClick={openGuide} title={t.guideHint}><Icon name="book"/> {t.guideOpen}</button><button className="btn ghost" onClick={()=>api.settings.openDataFolder()}><Icon name="folder"/> {t.dataFolder}</button></div></div><AppBehavior state={state} t={t}/><DataCleanupCard state={state} t={t} toast={toast}/></div><NetRoutesCard state={state} t={t} toast={toast}/><NavEditor state={state} t={t} toast={toast}/><FactoryReset t={t} toast={toast}/></div>; }

// Parts of the state carry the number of the message they came in (__seq, see main.cjs): a part
// held back on the page is dropped when a newer one (a refresh reply) already arrived.
const lastSeq={at:0,keys:{}};
function keepFresh(next){const seq=next?.__seq;if(seq==null)return next;delete next.__seq;for(const k of Object.keys(next)){if(k!=='trading'&&(lastSeq.keys[k]||0)>seq)delete next[k];else lastSeq.keys[k]=seq}lastSeq.at=Math.max(lastSeq.at,seq);return next}
function dropStale(held,seq){if(!held)return held;for(const k of Object.keys(held))if(k!=='trading'&&(lastSeq.keys[k]||0)>(seq[k]||0))delete held[k];return Object.keys(held).length?held:null}
// a short two-tone alarm for things that need the user now (Web Audio: no sound file)
function alertSound(){try{const ctx=new (window.AudioContext||window.webkitAudioContext)();const g=ctx.createGain();g.gain.value=0.14;g.connect(ctx.destination);[[988,0],[740,0.22],[988,0.44]].forEach(([f,at])=>{const o=ctx.createOscillator();o.type='triangle';o.frequency.value=f;o.connect(g);o.start(ctx.currentTime+at);o.stop(ctx.currentTime+at+0.18)});setTimeout(()=>ctx.close(),1200)}catch{}}
export default function App(){
  const [state,setState]=useState({accounts:[],accountProfile:{accounts:{},effectiveApk:{},effectiveTix:{},totalUsableApk:null,totalUsableTix:null},tradeAccount:null,tasks:[],schedules:[],settings:{},activity:[],runtime:{},scout:{},market:{},playerMarket:{ players:[], scanRuntime:null},trading:{runtime:{},rows:[]},autoTrade:{runtime:null,lastRun:null},cards:{players:[],roles:[],teams:[],trackedTeams:[],scannerReady:false},rewards:{},systemLocale:'en-US'}); const mtBack=state?.maintenance?.backAt; const mtMode=state?.maintenance?.mode; useEffect(()=>{ if(mtBack&&mtMode==='manual') alertSound(); },[mtBack,mtMode]); /* the game is back after a maintenance stop (Settings: manual) */
  const [page,setPageRaw]=useState('home');
  // the user's account order (Accounts page): every table and pick below sorts by it
  setAccountOrder(state.accounts);
  // a page that is a tab now opens its parent at that tab (PAGE_ALIAS)
  const [subTab,setSubTab]=useState(null);
  const setPage=id=>{const a=PAGE_ALIAS[id];if(a){setSubTab(a[1]);setPageRaw(a[0]);}else{setSubTab(null);setPageRaw(id);}}; const [toastState,setToast]=useState(null); const [alertState,setAlertState]=useState(null); const [injuredAlert,setInjuredAlert]=useState(null); const seenActivityIds=useRef(null); const [abMissed,setAbMissed]=useState(null); const abSeen=useRef(null); const appStartedAt=useRef(Date.now());
  // every page change starts at the top of the page (user 2026-11-18)
  useLayoutEffect(()=>{try{const m=document.querySelector('main');if(m)m.scrollTop=0;document.scrollingElement&&(document.scrollingElement.scrollTop=0);window.scrollTo(0,0);}catch{}},[page,subTab]);
  // The wheel over a box with its own scroll (Trading Hall, Cards, market
  // tables) latched onto that box: at its end the page did not move, or only a little, and the wheel
  // had to be turned again and again (user 2026-11-24). When that box cannot scroll any further this
  // way, the page scrolls instead. Passive (scrolling stays fast); if the browser already moved the
  // page for this notch, nothing more is done.
  useEffect(()=>{const main=()=>document.querySelector('.shell>main');const scroller=(el,m)=>{for(;el&&el!==m&&el!==document.body;el=el.parentElement){const s=getComputedStyle(el);if(/(auto|scroll)/.test(s.overflowY)&&el.scrollHeight-el.clientHeight>1)return el}return null};
    const onWheel=e=>{if(e.ctrlKey||!e.deltaY||Math.abs(e.deltaX)>Math.abs(e.deltaY))return;const m=main();if(!m||!m.contains(e.target))return;const box=scroller(e.target,m);if(!box)return;
      const down=e.deltaY>0;const atEdge=down?box.scrollTop+box.clientHeight>=box.scrollHeight-1:box.scrollTop<=0;if(!atEdge)return;
      const dy=e.deltaMode===1?e.deltaY*40:e.deltaMode===2?e.deltaY*m.clientHeight:e.deltaY;const before=m.scrollTop;
      requestAnimationFrame(()=>requestAnimationFrame(()=>{if(m.scrollTop===before)m.scrollTop=before+dy}))};
    document.addEventListener('wheel',onWheel,{passive:true});return()=>document.removeEventListener('wheel',onWheel)},[]);
  const hotkeyStatus=useRef(null); const hotkeyText=useRef(TEXT.en);
  /* only the changed parts, merged like a pushed state (was a full ~25 MB bootstrap per click) */ const refresh=async()=>{const raw=await (api.refresh?api.refresh():api.bootstrap());const next=keepFresh(takeState(typeof raw==='string'?JSON.parse(raw):raw,api.resyncState));setState(prev=>prev?({...prev,...next,cards:next.cards??prev.cards,trading:{...prev.trading,...next.trading}}):next)}; const toast=(message,type='info')=>{setToast({message,type});setTimeout(()=>setToast(null),3500)};
  useEffect(()=>{let received=false;let active=true;/* Scrolling first (user 2026-11-18: the wheel was sometimes not taken): state comes up to 4 times a second and re-renders the page; while the wheel / a scrollbar moves, updates are merged and applied ~350 ms after the scroll stops, and every update renders as a transition React can interrupt for input. */let scrollAt=0;let held=null;let heldTimer=null;const mark=()=>{scrollAt=Date.now()};const merge=(a,b)=>a?{...a,...b,cards:b.cards??a.cards,trading:{...a.trading,...b.trading}}:b;let heldSeq={};const apply=next=>startTransition(()=>setState(prev=>({...prev,...next,cards:next.cards??prev.cards,trading:{...prev.trading,...next.trading}})));/* at most one render a second (2026-12-03: each state render of a 1146-row page blocked the mouse); updates in between are merged */let appliedAt=0;const flush=()=>{heldTimer=null;const wait=Math.max(350-(Date.now()-scrollAt),1000-(Date.now()-appliedAt));if(wait>0){heldTimer=setTimeout(flush,wait);return}const n=dropStale(held,heldSeq);held=null;heldSeq={};if(n){appliedAt=Date.now();apply(n)}};document.addEventListener('wheel',mark,{passive:true,capture:true});document.addEventListener('scroll',mark,{passive:true,capture:true});const off=api.onState(raw=>{const next=keepFresh(takeState(typeof raw==='string'?JSON.parse(raw):raw,api.resyncState));received=true;hotkeyStatus.current=next.autoTrade?.runtime?.status;if(Date.now()-scrollAt<350||held||Date.now()-appliedAt<1000){held=merge(held,next);for(const k of Object.keys(next))heldSeq[k]=lastSeq.keys[k];if(!heldTimer)heldTimer=setTimeout(flush,Math.max(50,1000-(Date.now()-appliedAt)));return}appliedAt=Date.now();apply(next)});api.bootstrap().then(raw=>{const next=typeof raw==='string'?JSON.parse(raw):raw;if(active&&!received)setState(resetState(next))}).catch(e=>toast(e.message,'error'));
const offHotkey=api.onAutoTradeHotkey?.(action=>{if(action==='pause'){if(window.confirm(hotkeyText.current.confirmHotkeyPause)){api.autoTrade[hotkeyStatus.current==='paused'?'resume':'pause']().catch(e=>toast(e.message,'error'))}}else if(action==='stop'&&window.confirm(hotkeyText.current.confirmHotkeyStop)){api.autoTrade.stop().catch(e=>toast(e.message,'error'))}}); // @strip(match)
//@only(match) const offHotkey=null;
return()=>{active=false;off?.();offHotkey?.();clearTimeout(heldTimer);document.removeEventListener('wheel',mark,{capture:true});document.removeEventListener('scroll',mark,{capture:true})}},[]);
  useEffect(()=>{
    const closeOutside=e=>{for(const menu of document.querySelectorAll('details[open]'))if(!menu.contains(e.target))menu.open=false};
    const closeEscape=e=>{if(e.key==='Escape')for(const menu of document.querySelectorAll('details[open]'))menu.open=false};
    document.addEventListener('pointerdown',closeOutside,true);
    document.addEventListener('keydown',closeEscape);
    return()=>{document.removeEventListener('pointerdown',closeOutside,true);document.removeEventListener('keydown',closeEscape)};
  },[]);
  useEffect(()=>{
    const items=state.activity||[];
    if(seenActivityIds.current===null){seenActivityIds.current=new Set(items.map(x=>x.id));return}
    const fresh=items.filter(x=>!seenActivityIds.current.has(x.id));
    seenActivityIds.current=new Set(items.map(x=>x.id));
    // Activity history is persistent. On a cold start the first hydrated state can arrive
    // after the initial empty renderer state, which used to make an OLD salary-cap event
    // look new and reopen the modal on every launch. Only surface salary-cap alerts that
    // were actually created in this renderer session.
    const hit=fresh.find(x=>{
      if(x.alertType!=='salary-cap')return false;
      const at=Date.parse(x.at||'');
      return Number.isFinite(at)&&at>=appStartedAt.current-1000;
    });
    if(hit)setAlertState(hit);
    // injured starter (user 2026-11-21): one window lists every account Auto Play stopped for it
    const injured=fresh.filter(x=>{if(x.alertType!=='injured')return false;const at=Date.parse(x.at||'');return Number.isFinite(at)&&at>=appStartedAt.current-1000;});
    if(injured.length)setInjuredAlert(prev=>{const list=[...(prev||[])];for(const x of injured)if(!list.some(y=>y.accountId===x.accountId))list.push(x);return list;});
  },[state.activity]);
  // Auto Buy found a listing no account could buy (user 2026-12-13): a window and a sound
  useEffect(()=>{const list=state.buy?.missed||[];const ids=new Set(list.map(m=>`${m.id}|${m.at}`));if(abSeen.current===null){abSeen.current=ids;return}const fresh=list.filter(m=>!abSeen.current.has(`${m.id}|${m.at}`));abSeen.current=ids;if(!fresh.length)return;alertSound();setAbMissed(prev=>[...fresh,...(prev||[]).filter(p=>!fresh.some(f=>f.id===p.id))].slice(0,30));},[state.buy?.missed]);
  const sysLocale=String(state.systemLocale||'').toLowerCase();
  const lang=['tr','en','fil'].includes(state.settings.language)?state.settings.language:sysLocale.startsWith('tr')?'tr':/^(fil|tl)/.test(sysLocale)?'fil':'en'; const t=TEXT[lang]; setInjuryData(state.injuries,lang); const quickRoleDefs=React.useMemo(()=>roleDefs(state.settings),[state.settings?.accountRoleDefs]); setRoleSource({accounts:state.accounts,defs:quickRoleDefs,profile:state.accountProfile,roleOf,lang});
  const theme=state.settings.theme==='light'?'light':'dark';
  if(document.documentElement.dataset.theme!==theme){document.documentElement.dataset.theme=theme;try{localStorage.setItem('dtm-theme',theme)}catch{}}
  hotkeyStatus.current=state.autoTrade?.runtime?.status;
  hotkeyText.current=t;
  // Sidebar groups: [heading, [page, icon, label]...]
  // Sidebar lists: the user's layout from Settings, or the default (SettingsExtras.NAV_DEFAULT).
  const nav=buildNav(state.settings?.navLayout,t);
  // Live numbers in the sidebar: running Auto Play, market sales to claim, errors since Activity was last opened.
  const [activitySeen,setActivitySeen]=useState(()=>{try{return Number(localStorage.getItem('dtm-activity-seen'))||Date.now()}catch{return Date.now()}});
  useEffect(()=>{if(page==='activity'){const now=Date.now();setActivitySeen(now);try{localStorage.setItem('dtm-activity-seen',String(now))}catch{}}},[page,state.activity?.length]);
  // Orange dot next to a page name while its service works (like "Sentez ●").
  const navRun={
    autoplay:Object.values(state.runtime||{}).some(r=>['running','preparing','starting'].includes(r?.status)),
    autotrade:['running','paused','stopping'].includes(state.autoTrade2?.run?.status)||state.autoTrade2?.prep?.status==='running'||(state.autoTradeExtra||[]).some(e=>['running','paused','stopping'].includes(e.run?.status)),
    cardfactory:Boolean(state.cardFactory?.running),
    pvp:Boolean(state.pvp?.running),
    tower:Boolean(state.tower?.running),
    tktransfer:Boolean(state.tkTransfer?.running||state.apkTransfer?.running),
    // every tab of Daily (PVP and Tower are tabs there now, rotation and props too) — the same as the tabs' own dots (user 2026-11-14)
    daily:Boolean(state.pvp?.running||state.tower?.running||(state.rotation?.live||[]).length||(state.props?.busy||[]).length||state.professional?.running||state.goup?.running||state.quiz?.running||state.chat?.running||state.cheer?.busy||state.dailyBoss?.running||state.eliteAscent?.running||state.secretArena?.running||state.magicTeam?.running||state.dailySlot?.running||Object.values(state.props?.runs||{}).some(r=>['finding','waitingHalftime','using'].includes(r?.status))),
    autobuy:state.buy?.auto?.status==='running', // @strip(basic)
    tournament:state.tournament?.runtime?.status==='running'||(state.tournamentLive?.events||[]).some(e=>!e.over&&!e.doneForUs), // @strip(basic)
    //@only(basic) tournament:state.tournament?.runtime?.status==='running',
    market:Boolean(state.market?.busy),
    // the scan, a bulk buy and single buys from the table (user 2026-11-17: no dot while bulk buying)
    trade:(state.trading?.runtime?.status==='running'&&!state.trading.runtime.auto)||state.buy?.bulk?.status==='running'||Object.keys(state.buy?.busy||{}).length>0,
    cards:Boolean(state.synthesis?.running||state.activate?.running||['starting','running'].includes(state.cards?.scanRuntime?.status)),
    equipment:Boolean(state.equipment?.job),
    players:Boolean(state.players?.busy||state.valuePredict?.busy),
    // added 2026-11-13: every service that works for a while shows the dot too
    hunter:Boolean(state.hunter?.running||Object.values(state.scout||{}).some(s=>s&&!['idle','open','error'].includes(s.status))), // @strip(basic)
    //@only(basic) hunter:Object.values(state.scout||{}).some(s=>s&&!['idle','open','error'].includes(s.status)),
    social:Boolean(state.social?.claimingAll),
    office:Boolean((state.office?.busy||[]).length||state.big3?.setupBusy||state.big3?.scan?.busy||(state.skills?.busy||[]).length),
    // Draft: a room of ours, the automatic Draft, or work waiting after a draft (user 2026-11-25: no dot)
    draft:Boolean((state.draft?.rooms||[]).some(r=>!r.ended)||state.autoDraft?.running||(state.autoDraft?.pending||[]).length),
    // Bag: every tab — bags, Random Card opening, Laborer Contract, Anesthesia (scan, replace, viewer)
    bag:Boolean(state.bag?.reading||(state.bag?.busy||[]).length||Object.values(state.bag?.opening||{}).some(o=>o?.running)||state.labor?.reading||state.labor?.busy||state.injuryGuard?.reading||(state.injuryGuard?.busy||[]).length||(state.injuryViewer?.open||[]).length||(state.injuryViewer?.queue||[]).length),
    accounts:Boolean(state.signup?.running) // @strip(basic)
  };
  const navBadges={
    autoplay:{n:Object.values(state.runtime||{}).filter(r=>['running','preparing','starting'].includes(r?.status)).length,tone:'info',title:t.navRunning},
    market:{n:Object.values(state.market?.accounts||{}).reduce((n,a)=>n+(a?.counts?.sold||0),0),tone:'good',title:t.navSold},
    // players Auto Buy / Scout Avcısı bought and still in their table (clearing the table clears it)
    autobuy:{n:(state.buy?.bought||[]).filter(e=>e.source==='auto').length,tone:'good',title:t.navBought}, // @strip(basic)
    hunter:{n:(state.buy?.bought||[]).filter(e=>e.source==='scout').length,tone:'good',title:t.navBought}, // @strip(basic)
    activity:{n:(state.activity||[]).filter(e=>!e.alertOnly&&e.level==='error'&&Date.parse(e.at)>activitySeen).length,tone:'',title:t.navErrors}
  };
  return <div className="shell"><aside className="sidebar"><div className="brand"><div>DT</div><b>DreamTeam<span>{BRAND_SUB}</span></b></div><nav>{nav.map(([head,items],gi)=><React.Fragment key={gi}>{head&&<small className="nav-group">{head}</small>}{items.map(([id,icon,label])=>{const so=id==='social'?state.social?.totals:null;const alert=so?(so.requests||0)+(so.unread||0):0;const b=navBadges[id];return <button key={id} className={page===id?'active':''} onClick={()=>startTransition(()=>setPage(id))} title={so?String(t.socialBadge||'').replace('{r}',so.requests||0).replace('{u}',so.unread||0):b?.title}><Icon name={icon}/><span className="nav-label">{label}{navRun[id]&&<i className="nav-run" aria-label={t.running}/>}</span>{alert>0?<i className="nav-badge">{alert>999?'999+':alert}</i>:so?.mail>0?<i className="nav-badge soft">!</i>:b?.n>0?<i className={`nav-badge ${b.tone}`}>{b.n>999?'999+':b.n}</i>:null}</button>})}</React.Fragment>)}</nav><StopAllButton state={state} t={t} toast={toast}/></aside><main>{state.globalPause?.active&&<div className="global-paused">⏸ {t.gpBanner} · {new Date(state.globalPause.at).toLocaleTimeString()}<button className="btn success small" onClick={()=>api.app.resumeAll().catch(e=>toast(e.message,'error'))}>▶ {t.gpResume}</button></div>}{state.gameHealth?.down&&<div className="game-down">⚠ {t.gameDown}{state.gameHealth.nextProbeAt?` · ${t.gameDownNext} ${new Date(state.gameHealth.nextProbeAt).toLocaleTimeString()}`:''} <button type="button" className="link-btn game-down-retry" onClick={()=>api.game?.probeNow?.().then(r=>{if(r?.down)toast(t.gameStillDown,'error')}).catch(e=>toast(e.message,'error'))}>{t.gameRetry}</button><small>{state.gameHealth.lastError}</small></div>}<PageBoundary key={page} lang={t.lang}>{page==='home'&&<HomePage state={state} t={t} go={setPage} msgText={msgText} toast={toast}/>} {page==='accounts'&&<Accounts state={state} t={t} refresh={refresh} toast={toast}/>}
{page==='players'&&<PlayersPage key={'players:'+(subTab||'')} tab={subTab} state={state} t={t} toast={toast}/>}
{page==='draft'&&<DraftPage state={state} t={t} toast={toast}/>}
{page==='autoplay'&&<AutoPlay state={state} t={t} refresh={refresh} toast={toast} go={setPage}/>}
{page==='autotrade'&&<AutoTradePage state={state} t={t} refresh={refresh} toast={toast} msgText={msgText} Modal={Modal}/>}{/* @strip(match) */}
{page==='cardfactory'&&<CardFactoryPage state={state} t={t} toast={toast} msgText={msgText}/>}{/* @strip(match) */}
{page==='market'&&<Market state={state} t={t} refresh={refresh} toast={toast}/>}
{page==='tournament'&&<Tournament state={state} t={t} refresh={refresh} toast={toast}/>}
{page==='trade'&&<TradingHall state={state} t={t} refresh={refresh} toast={toast}/>}
{page==='cards'&&<CardsBook state={state} t={t} refresh={refresh} toast={toast} msgText={msgText}/>}
{page==='equipment'&&<EquipmentPage state={state} t={t} toast={toast} msgText={msgText}/>}
{page==='bag'&&<BagPage key={'bag:'+(subTab||'')} tab={subTab} state={state} t={t} toast={toast}/>}
{page==='hunter'&&<HunterPage key={'hunter:'+(subTab||'')} tab={subTab} state={state} t={t} toast={toast} scout={<Scout state={state} t={t} refresh={refresh} toast={toast}/>}/>}{/* @strip(basic) */}
{/*@only(basic) {page==='hunter'&&<Scout state={state} t={t} refresh={refresh} toast={toast}/>} */}
 {page==='activity'&&<Activity state={state} t={t} refresh={refresh} toast={toast}/>} {page==='settings'&&<Settings state={state} t={t} refresh={refresh} toast={toast} openGuide={()=>setPage('guide')}/>} {page==='guide'&&<GuidePage t={t}/>} 
{page==='licenses'&&<LicensePanel lang={t.lang}/>}{/* @strip(pro,basic,match) */}
{page==='customer'&&<CustomerPage state={state} t={t} toast={toast} RewardStatus={RewardStatus} refresh={refresh} msgText={msgText}/>}{/* @strip(pro,basic,match) */}
  
{page==='autobuy'&&<AutoBuyPage state={state} t={t} toast={toast}/>}{/* @strip(basic,match) */}
{page==='daily'&&<DailyPage key={'daily:'+(subTab||'')} tab={subTab} state={state} t={t} toast={toast} refresh={refresh}/>}
{page==='social'&&<SocialPage state={state} t={t} toast={toast}/>}
{page==='tktransfer'&&<TkTransferPage state={state} t={t} toast={toast}/>}{/* @strip(match) */}
{page==='office'&&<OfficePage state={state} t={t} toast={toast}/>}
</PageBoundary></main>{toastState&&<div className={`toast ${toastState.type}`}>{toastState.message}</div>}{abMissed&&<Modal title={t.abMissedTitle} onClose={()=>setAbMissed(null)} width={560}><div style={{display:'grid',gap:8,fontSize:12}}><span className="muted-text">{t.abMissedHint}</span><div className="ab-missed-list">{abMissed.map(m=><div key={`${m.id}|${m.at}`} className="ab-missed-item"><b>{m.name}</b><span>{fmtNumber(m.price)} {m.currency}{m.salary!=null?` · ${t.salary} ${fmtNumber(m.salary)}`:''}</span><em className="warn-text">{lang==='tr'?m.reasonTr:m.reasonEn}</em><small className="muted-text">{new Date(m.at).toLocaleTimeString()}</small></div>)}</div><div className="modal-actions"><button className="btn ghost" onClick={()=>setAbMissed(null)}>OK</button><button className="btn primary" onClick={()=>{setAbMissed(null);setPage('autobuy')}}>{t.abMissedGo}</button></div></div></Modal>}{injuredAlert&&<Modal title={t.injuredTitle} onClose={()=>setInjuredAlert(null)} width={520}><div style={{display:'grid',gap:10,fontSize:12}}><span>{t.injuredText}</span><div style={{padding:'10px 12px',border:'1px solid #f2d0cc',borderRadius:9,background:'#fff7f5',color:'#8f3128',display:'grid',gap:4}}>{injuredAlert.map(x=><span key={x.id}><b>{x.accountName||x.accountId}</b> · {(String(x.message).match(/injured starter ([^·]*)/i)||[])[1]||''}</span>)}</div><div className="modal-actions"><button className="btn ghost" onClick={()=>setInjuredAlert(null)}>{t.close}</button><button className="btn primary" onClick={()=>{setInjuredAlert(null);setPage('anesthesia')}}>{t.goAnesthesia}</button></div></div></Modal>}{alertState&&<Modal title={alertState.taskName==='Tower'?t.towerStopped:t.autoPlayStopped} onClose={()=>setAlertState(null)} width={520}><div style={{display:'grid',gap:10,fontSize:12,color:'#445067'}}><b style={{fontSize:14,color:'#b13b30'}}>{alertState.accountName||t.account}</b><span>{alertState.taskName==='Tower'?t.towerSalaryCap:t.salaryCapWarning}</span><div style={{padding:'10px 12px',border:'1px solid #f2d0cc',borderRadius:9,background:'#fff7f5',color:'#8f3128',fontWeight:700}}>{String(alertState.message||'').replace(/^Quick Play stopped:\s*/i,'')}</div><div className="modal-actions"><button className="btn primary" onClick={()=>setAlertState(null)}>{t.close}</button></div></div></Modal>}</div>;
}


// One page failing to render must not leave the whole window white (user 2026-11-18: Scout Hunter
// went white after some buys and never opened again). Keyed by page, so another page always opens.
class PageBoundary extends React.Component {
  constructor(props) { super(props); this.state = { error: null }; }
  static getDerivedStateFromError(error) { return { error }; }
  componentDidCatch(error, info) { try { console.error('Page crashed', error, info?.componentStack); } catch {} }
  render() {
    if (!this.state.error) return this.props.children;
    const tr = this.props.lang === 'tr';
    return <div className="page"><div className="panel dp-pad">
      <h3>{tr ? 'Bu sayfa bir hata yüzünden açılamadı' : 'This page could not be shown because of an error'}</h3>
      <p className="muted-text">{tr ? 'Diğer sayfalar ve çalışan otomasyonlar etkilenmedi. Tekrar dene ya da başka bir sayfaya geç.' : 'Other pages and running automations are not affected. Try again or open another page.'}</p>
      <pre className="muted-text" style={{ whiteSpace: 'pre-wrap' }}>{String(this.state.error?.message || this.state.error)}</pre>
      <button className="btn primary" onClick={() => this.setState({ error: null })}>{tr ? 'Tekrar dene' : 'Try again'}</button>
    </div></div>;
  }
}
