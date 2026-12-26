import { Fragment, useEffect, useMemo, useState } from 'react';
import { useGroupedRows, groupRowOf } from './AccountGroups';
import SortTable from './SortTable';
import { filOf } from '../i18n-fil';
import InjuryMark from './InjuryMark';
import RatingBadge from './RatingBadge';
import { BoughtList } from './BuyParts';
import { roleDefs, roleOf } from './AccountRoles';
import EndTime from './EndTime';
import { PricingTab, usePricingRows, priceMissing } from './PricingTab';
import { HunterFillButton } from './CustomerPick'; // @strip(match)

// Scout Avcısı (user 2026-11-13): watches every Scout board (our accounts and their friends), signs
// the players of this list and lists them on the market at Auto Trade's prices.
const api = window.dreamteam;
const fill = (s, p = {}) => String(s).replace(/\{(\w+)\}/g, (_, k) => p[k] ?? '');
const num = v => (v == null || v === '' ? '—' : Number(v).toLocaleString());

const TEXT = {
  tr: {
    pricingTab: 'Fiyatlandırma', pricingIntro: 'Scout Avcısı aldığı oyuncuları ve Anestezi “Pazara at” dediğin oyuncuları buradaki fiyatlarla pazara koyar. Fiyat girmediğin oyuncu, türünün varsayılan fiyatıyla listelenir. Listede Kartlar → Oyuncu Listesi’nde Satılabilir ya da Stok rolü verilen oyuncular görünür. Değişiklikler hemen kaydedilir.',
    title: 'Scout Avcısı', subtitle: 'Hesapların ve arkadaşlarının Scout\'unda listendeki oyuncuları alır, hemen pazara koyar · başka hiçbir işi durdurmaz',
    start: 'Başlat', stop: 'Durdur', running: 'Çalışıyor', idle: 'Durdu', boards: '{n} Scout izleniyor', lastScan: 'Son tarama {t}',
    list: 'Aranan oyuncular', listSearch: 'Listede ara (oyuncu adı)', listNoMatch: 'Aramaya uyan oyuncu yok.', add: 'Oyuncu ekle…', empty: 'Listeye oyuncu ekle.', player: 'Oyuncu', value: 'Değer', price: 'Liste fiyatı', priceDisc: '%5 indirimliyse',
    lv30: 'Lv30+ hesap alsın', lv30Hint: 'Seçiliyse oyuncuyu yalnızca 30. seviye ve üstü bir hesap alır (%5 maaş indirimi şansı). Kendi hesabımızın Scout\'undaysa ve uygun arkadaş yoksa TK\'sı yeten bir Lv30+ hesap onunla arkadaş olur; başka Lv30+ hesap alamıyorsa son çare olarak ana hesap.',
    mine: 'Pazarımda', mineHint: 'Bu oyuncunun bizim hesapların pazarındaki ilan sayısı (satışta + stokta), Pazar › Sayım’daki son taramadan. Fiyata göre dağılım için tıkla.', mineOnSale: 'satışta {n}', mineStock: 'stokta {n}', mineNone: 'Pazarda ilanı yok',
    qty: 'Adet', qtyHint: 'Boş = sınırsız', bought: 'Alınan', secretN: '{n} secret', secretHint: 'Secret olarak (gizli, fiyatından tanınarak) alınanlar', active: 'Aktif', remove: 'Sil', resetBought: 'Sıfırla', resetAll: 'Tümünü sıfırla', resetAllAsk: 'Bütün oyuncuların alınan sayısı sıfırlansın mı?', noPrice: 'Fiyat yok', fired: 'İndirimsizse kovulur',
    warnings: 'Alınamayanlar', clear: 'Temizle', noWarnings: 'Uyarı yok.',
    plans: 'Planlar', newPlan: 'Yeni plan ekle', renamePlan: 'Adını değiştir', deletePlan: 'Planı sil', deletePlanAsk: '"{name}" planı silinsin mi? Oyuncular listede kalır, yalnızca bu planın tikleri silinir.', planName: 'Plan adı', planPick: 'Aktif plan yap', tickAll: 'Tümünü seç', tickNone: 'Tümünü kaldır',
    planHint: 'Oyuncu listesi bütün planlarda aynıdır, tikler plana göre değişir. Scout Avcısı yalnızca aktif (seçili) planın tikli oyuncularını alır; çalışırken plan değiştirilirse sonraki taramada geçerli olur. Yeni plan aktif planın tikleriyle başlar ve aktif olur. Her değişiklik hemen kaydedilir.',
    mainToSide: 'Mainden aldıklarını yan hesaba aktar (harcayıcılar öncelikli)', mainToSideHint: 'Main bir oyuncu alınca oyuncu takasla bir yan hesaba verilir (önce Harcayıcılar, sonra diğer yan hesaplar; kadrosu dolu ya da oyuncuya zaten sahip olan hesap atlanır) ve pazara o yan hesap Auto Trade fiyatından koyar. Takas olmazsa Main kendisi listeler.',
    useFree: 'Günlük yenileme haklarını kullan', useFreeHint: 'Seçili hesapların kendi Scout\'unda listedeki oyunculardan biri yoksa, hesabın günlük ücretsiz yenileme hakkıyla Scout yenilenir ve yeni liste hemen kontrol edilir.',
    useItems: 'Callback eşyalarını kullan', useItemsHint: 'Seçili hesaplarda ücretsiz haklar bittikten sonra Callback eşyası kullanılarak Scout yenilenir. Eşya bitene kadar kullanılır.',
    accountsN: '{n} hesap', edit: 'Hesapları seç', pickTitle: 'Hangi hesaplarda kullanılsın?', selectAllAcc: 'Tümünü seç', selectNone: 'Hiçbiri', saveAcc: 'Kaydet', accSearch: 'Hesap ara…',
    editPrice: 'Fiyatı düzenle', priceTitle: '{name} · fiyat', priceNote: 'Auto Trade fiyatlandırmasına kaydedilir; Auto Trade de bu fiyatı kullanır.', fireOpt: 'İndirimsizse kov (yalnızca %5 indirimli fiyat kullanılır)',
    reasons: { noLv30: 'Bu Scout\'un sahibinin TK\'sı yeten Lv30+ arkadaşı yok', noBuyer: 'Alabilecek hesap yok', noFriend: 'Bu Scout\'un sahibi bizden değil ve hiçbir hesabımız onun arkadaşı değil', error: 'Hata' }, why: { TK: 'hesabın TK\'sı yetmiyor', busy: 'hesap başka işte', full: 'hesabın kadrosu dolu', owned: 'hesapta oyuncu zaten var', unread: 'hesap okunamadı' },
    waitTitle: 'Bekleyenler', waitResult: { signed: 'Alındı', notSigned: 'Alınamadı', gone: 'Scout\'tan gitmiş', failed: 'Hata' }, waitClear: 'Tabloyu sıfırla', waitClearAsk: 'Bekleyenler tablosundaki bütün oyuncular silinsin mi? Bu oyuncular alınmaz.', waitHint: 'Arkadaş Scout\'undaki oyuncular yalnızca Scout yenilenmeden önceki son 10 dakikada alınabilir. Listendeki oyuncu bu aralık dışında görülünce burada bekler; süre dolunca Scout bir kez okunur: oyuncu hâlâ oradaysa alınır, yoksa listeden çıkar. Penceresi açılan oyuncu imzalandıysa tablodan hemen çıkar; imzalanamayan (gitmiş / hata…) sonucuyla 10 dakika daha tabloda kalır.', waitEmpty: 'Bekleyen oyuncu yok.', waitOwner: 'Scout sahibi', waitBuyer: 'Alacak hesap', waitLeft: 'Pencereye kalan', waitNow: 'açılıyor…',
    startNone: 'Her iki listede de en az bir rol seç.', startText: 'Seçim hemen kaydedilir ve hatırlanır (çalışırken de geçerli olur); roller Hesaplar sayfasındaki gibidir, role yeni eklenen hesap da katılır. Çalışılacak roller: Scout\'ları izlenen ve oyuncuyu alacak hesaplar. Listeleyecek roller: aldığı oyuncuyu pazara koyabilen hesaplar; listeleyemeyen bir hesap oyuncuyu takasla listeleyebilen ve TK\'sı en yüksek hesaba verir.', startWork: 'Çalışılacak roller', startList: 'Pazara listeleyebilecek roller',
    stopAskTitle: 'Bekleyen oyuncular', stopAskText: 'Bekleyenler tablosunda {n} oyuncu var. Zamanı gelince bu oyuncular alınsın mı? Evet dersen tarama durur, yalnızca bu oyuncular penceresi açılınca alınır, sonra kendiliğinden durur. Hayır dersen liste saklanır ve bir sonraki Başlat\'ta ilk onlara bakılır.', stopYes: 'Evet, yalnızca bunları al', stopNo: 'Hayır, durdur', draining: 'Yalnızca bekleyenler alınıyor ({n})',
    from: '{owner} Scout\'u', listed: 'Pazara konanlar', listedHint: 'Scout Avcısı\'nın aldığı ve pazara koyduğu oyuncular; fiyatı buradan değiştirebilirsin.',
    askTitle: 'Fiyatı olmayan oyuncular', askText: 'Bu oyuncuların Auto Trade fiyatlandırmasında fiyatı yok. Alınınca hangi fiyattan pazara konsunlar? (Auto Trade fiyatlandırmasına da kaydedilir.)', askNormal: 'Normal fiyat', askDisc: '%5 indirimle alınırsa', save: 'Kaydet ve başlat', cancel: 'Vazgeç',
    how: [
      'Aranan oyuncular başlığının sağındaki kutu listeyi oyuncu adına göre süzer (virgülle birden çok ad); Tümünü seç / Tümünü kaldır yalnız görünenleri etkiler.',
      'Hesaplarının kendi Scout\'larını ve arkadaş listelerindeki herkesin Scout\'unu okur (giriş yapmadan, kimse oyundan atılmaz). Scout her 30 dakikada yenilenir; yenilendiği anda tekrar bakılır.',
      'Listedeki oyuncu görülünce: Scout bizim hesabımızınsa ve TK\'sı yetiyorsa o alır; yetmezse TK\'sı yeten bir arkadaş hesabımız alır; o da yoksa TK\'sı yeten bir hesabımız onunla arkadaş olup alır. Başka birinin Scout\'undan yalnızca onun arkadaşı olan hesabımız alabilir; uygun hesap yoksa alınmaz, "Alınamayanlar"a yazılır.',
      '"Lv30+ hesap alsın" seçiliyse aynı kurallar yalnızca 30+ hesaplarla uygulanır. Ana hesap mevcut arkadaşlıklarıyla ve kendi Scout\'uyla alabilir. Ana hesap yalnızca bir durumda yeni arkadaş ekler: oyuncu kendi hesabımızın Scout\'undaysa ve onu alabilecek başka Lv30+ hesap yoksa (hiç yok, TK\'sı yetmiyor, kadrosu dolu…). Bu arkadaşlık kalır.',
      'Alınan oyuncu hemen Auto Trade fiyatlandırmasındaki fiyatla pazara konur (%5 indirimle alındıysa indirimli fiyatla). Fiyatı olmayan oyuncular Başlat\'ta sorulur. Secret oyuncular fiyatlarından tanınır.',
      'Hangi rollerin çalışacağı ve hangi rollerin pazara listeleyebileceği sayfada hep görünür; her değişiklik hemen kaydedilir, Başlat doğrudan kayıtlı seçimle başlar (iki listede de en az bir rol gerekir).',
      'Auto Trade\'in o an kullandığı ya da Auto Play\'i tarayıcıda çalışan hesaplar alıcı olmaz. Uygulama yeniden açılınca kaldığı yerden devam eder.',
      '"Günlük yenileme haklarını kullan" ve "Callback eşyalarını kullan" varsayılan olarak kapalı. Açınca hangi hesaplarda kullanılacağını seçersin. Seçili bir hesabın kendi Scout\'unda listedeki oyunculardan biri yoksa önce ücretsiz haklarla, haklar bitince (izin verildiyse) Callback eşyalarıyla Scout art arda yenilenir; her yeni Scout hemen okunur, listedeki oyuncu çıkınca önce o alınır. Yenileme taramadan ayrı, aynı anda en fazla 200 hesapta çalışır; arkadaş Scout penceresi açılınca bekler. "Alınan" sütununda secret olarak alınanlar ayrıca yazılır.',
      'Fiyatların yanındaki ✎ ile fiyat buradan değiştirilir; değişiklik Auto Trade fiyatlandırmasına yazılır, Auto Trade de aynı fiyatı kullanır.',
      'Arkadaş Scout\'u (2026-12 güncellemesi): bir arkadaşın Scout\'undan yalnızca yenilenmesine son 10 dakika kala oyuncu alınabilir (Scout 30 dakikada bir yenilenir). Listedeki oyuncu bu aralığın dışında görülünce "Bekleyenler" tablosuna girer (oyuncu, Scout sahibi, alacak hesap, pencereye kalan süre). Yenilenme zamanı oyundan bir kez okunur, sonra uygulama kendisi sayar (sürekli sorgu yok, tek zamanlayıcı). Pencere açılınca Scout bir kez okunur: oyuncu hâlâ varsa alınır ve her zamanki gibi listelenir, yoksa ya da Scout yenilendiyse tablodan çıkar. Kendi hesabının Scout\'u bu kuraldan etkilenmez.',
      'Start\'a basınca iki seçim sorulur ve hatırlanır: hangi rollerle çalışılacağı (Scout\'ları izlenir, oyuncuyu onlar alır) ve hangi rollerin pazara listeleyebileceği. Listeleyemeyen bir hesap aldığı oyuncuyu takasla listeleyebilen bir hesaba verir, o koyar. Oyuncu TK\'sı en yüksek listeleyiciye gider; takas onun TK\'sını düşürdüğü için sıradaki oyuncu bir sonraki en zengin hesaba gider, hep aynı hesap listelemez.',
      'Durdur\'a basınca Bekleyenler\'de oyuncu varsa sorulur: Evet → tarama durur, yalnızca bekleyen oyuncular zamanı gelince alınır, bitince kendiliğinden durur. Hayır → durur, liste saklanır; sonraki Başlat\'ta önce bekleyenlere bakılır.',
      'Planlar: oyuncu listesi tektir ve bütün planlarda aynıdır; her planın kendi tikleri vardır ve yalnızca aktif planın tikli oyuncuları alınır. Scout butonuyla ya da arama kutusundan eklenen oyuncu bütün planların listesine girer, yalnızca aktif planda tikli gelir (diğer planlarda tiksiz). Silinen oyuncu bütün planlardan çıkar. "Yeni plan ekle" aktif planın tiklerini kopyalayarak "Plan N" oluşturur ve onu aktif yapar; plan adı değiştirilebilir, son kalan plan silinemez. "Tümünü seç / Tümünü kaldır" aktif planın bütün tiklerini değiştirir. Kaydet butonu yoktur; her değişiklik hemen kaydedilir ve uygulama kapanıp açılınca hatırlanır. Çalışırken plan değiştirilirse sonraki taramadan itibaren geçerli olur.',
      'Bitiş saati (isteğe bağlı): Başlat\'ın yanındaki saati girersen sistem saati o saate gelince Scout Avcısı Durdur\'a basılmış gibi durur (Bekleyenler listesi kalır, bir şey sorulmaz); saat şimdiden önceyse ertesi gün o saat sayılır. Boş = bitiş saati yok. Çalışırken değiştirebilir ya da silebilirsin; uygulama kapanıp açılsa da geçerlidir.'
    ]
  },
  en: {
    pricingTab: 'Pricing', pricingIntro: 'Scout Hunter lists the players it signs, and the players you send to the market from Anesthesia, at these prices. A player without its own price is listed at its kind\'s default price. The list shows the players given the Sellable or Stock role in Cards → Player List. Changes are saved at once.',
    title: 'Scout Hunter', subtitle: 'Signs the players of your list on the Scout of your accounts and their friends and lists them at once · pauses nothing',
    start: 'Start', stop: 'Stop', running: 'Running', idle: 'Stopped', boards: '{n} Scouts watched', lastScan: 'Last scan {t}',
    list: 'Players wanted', listSearch: 'Search the list (player name)', listNoMatch: 'No player matches the search.', add: 'Add a player…', empty: 'Add players to the list.', player: 'Player', value: 'Value', price: 'List price', priceDisc: 'If signed 5% off',
    lv30: 'Lv30+ account signs', lv30Hint: 'When ticked only a level 30+ account signs it (5% salary cut chance). On our own account\'s Scout with no fitting friend, a Lv30+ account with the TK befriends it; Main as the last resort when no other Lv30+ account can sign it.',
    mine: 'In my market', mineHint: 'How many listings of this player our accounts have on the market (on sale + in stock), from the last scan of Market › Count. Click for the split by price.', mineOnSale: 'on sale {n}', mineStock: 'in stock {n}', mineNone: 'No listing on the market',
    qty: 'Qty', qtyHint: 'Empty = no limit', bought: 'Signed', secretN: '{n} secret', secretHint: 'Signed as a secret player (hidden, recognised by its price)', active: 'On', remove: 'Remove', resetBought: 'Reset', resetAll: 'Reset all', resetAllAsk: 'Reset the signed count of every player?', noPrice: 'No price', fired: 'Fired if not 5% off',
    warnings: 'Not signed', clear: 'Clear', noWarnings: 'No warnings.',
    plans: 'Plans', newPlan: 'Add a new plan', renamePlan: 'Rename', deletePlan: 'Delete plan', deletePlanAsk: 'Delete the plan "{name}"? The players stay on the list; only the ticks of this plan are deleted.', planName: 'Plan name', planPick: 'Make it the active plan', tickAll: 'Select all', tickNone: 'Clear all',
    planHint: 'The player list is the same in every plan; the ticks differ per plan. Scout Hunter signs only the ticked players of the active (selected) plan; a plan switched while running applies from the next scan. A new plan starts with the ticks of the active plan and becomes active. Every change is saved at once.',
    mainToSide: "Give Main's signings to a side account (spenders first)", mainToSideHint: 'When Main signs a player, it is traded to a side account (spenders first, then the other sides; a full roster or one that has the player already is skipped) and that side lists it at the Auto Trade price. When the trade fails Main lists it itself.',
    useFree: 'Use the daily refreshes', useFreeHint: "When a chosen account's own Scout has no player of the list, the account's free daily refresh renews its Scout and the new list is checked at once.",
    useItems: 'Use Callback items', useItemsHint: 'On the chosen accounts a Callback item renews the Scout once the free refreshes are used up. Items are used until none is left.',
    accountsN: '{n} account(s)', edit: 'Choose accounts', pickTitle: 'On which accounts?', selectAllAcc: 'Select all', selectNone: 'None', saveAcc: 'Save', accSearch: 'Search accounts…',
    editPrice: 'Edit price', priceTitle: '{name} · price', priceNote: "Saved to Auto Trade's pricing; Auto Trade uses this price too.", fireOpt: 'Fire if not 5% off (only the 5%-off price is used)',
    reasons: { noLv30: 'The owner of this Scout has no Lv30+ friend with the TK', noBuyer: 'No account could sign it', noFriend: 'The owner of this Scout is not ours and none of our accounts is its friend', error: 'Error' }, why: { TK: 'short of TK', busy: 'busy in another job', full: 'roster full', owned: 'already has the player', unread: 'not read' },
    waitTitle: 'Waiting', waitResult: { signed: 'Signed', notSigned: 'Not signed', gone: 'Gone from the Scout', failed: 'Error' }, waitClear: 'Clear the table', waitClearAsk: 'Remove every player from the Waiting table? They will not be signed.', waitHint: "Players on a friend's Scout can only be signed in the last 10 minutes before that Scout resets. A wanted player seen outside that window waits here; when it opens the Scout is read once: if the player is still there it is signed, otherwise it is removed. A player whose window opened leaves the table at once when it is signed; one that could not be signed (gone / error…) stays for 10 more minutes with its result.", waitEmpty: 'No player is waiting.', waitOwner: "Scout's owner", waitBuyer: 'Buyer account', waitLeft: 'Until the window', waitNow: 'opening…',
    startNone: 'Pick at least one role in both lists.', startText: 'The choice is saved at once and remembered (it applies while running too); the roles are those of the Accounts page and an account added to a role later joins too. Roles to work on: their Scouts are watched and they sign the players. Roles that may list: they put signed players on the market; an account that cannot list hands the player by trade to the lister with the most TK.', startWork: 'Roles to work on', startList: 'Roles that may list on the market',
    stopAskTitle: 'Waiting players', stopAskText: '{n} player(s) are in the Waiting table. Sign them when their time comes? Yes: scanning stops, only these players are signed when their window opens, then it stops by itself. No: the list is kept and looked at first on the next Start.', stopYes: 'Yes, sign only these', stopNo: 'No, stop', draining: 'Signing the waiting players only ({n})',
    from: "{owner}'s Scout", listed: 'Listed', listedHint: 'Players Scout Hunter signed and listed; change their price here.',
    askTitle: 'Players without a price', askText: "These players have no price in Auto Trade's pricing. At what price should they be listed once signed? (Saved to Auto Trade's pricing too.)", askNormal: 'Normal price', askDisc: 'If signed 5% off', save: 'Save and start', cancel: 'Cancel',
    how: [
      "The box on the right of Players wanted filters the list by player name (several names with commas); Tick all / Untick all act only on the players shown.",
      'Reads the Scout of your accounts and of everyone on their friend lists (without signing in, nobody is signed out). A Scout renews every 30 minutes; it is read again right then.',
      'When a player of the list shows up: on our account\'s Scout that account signs it when it has the TK; otherwise a friend account of ours with the TK; otherwise an account of ours with the TK befriends it and signs. From someone else\'s Scout only our accounts that are their friends can sign; with none it is not signed and goes to "Not signed".',
      'With "Lv30+ account signs" the same rules use level 30+ accounts only. Main may sign over its existing friendships and its own Scout. Main makes a new friendship in one case only: the player is on our own account\'s Scout and no other Lv30+ account can sign it (none, short of TK, full…). That friendship stays.',
      'A signed player is listed at once at its Auto Trade price (the discounted one when signed 5% off). Players without a price are asked at Start. Secret players are recognised by their price.',
      'The roles to work on and the roles that may list are always visible on the page; every change is saved at once and Start begins with the saved choice (at least one role in both lists is required).',
      'An account Auto Trade is using, or whose Auto Play runs in the browser, does not sign. After an app restart it goes on by itself.',
      '"Use the daily refreshes" and "Use Callback items" are off by default. Turning one on asks which accounts may use it. When a chosen account\'s own Scout has no player of the list, its Scout is renewed with its free refreshes first and, once those are used up (if allowed), with its Callback items, one after another; every new Scout is read at once and a player of the list is signed first. Refreshing runs apart from the scan, up to 200 accounts at once, and waits while a friend Scout window opens. The Signed column also shows how many were signed as secret players.',
      'The ✎ next to the prices changes the price here; it is written to Auto Trade\'s pricing and Auto Trade uses the same price.',
      "Friend Scouts (2026-12 update): a player can be signed off a friend's Scout only in the last 10 minutes before it resets (a Scout resets every 30 minutes). A wanted player seen outside that window goes to the \"Waiting\" table (player, Scout's owner, buyer account, time until the window). The reset time is read from the game once, then the app counts by itself (no polling, one timer). When the window opens the Scout is read once: a player still there is signed and listed as usual; a player gone, or a Scout that has reset, leaves the table. An account's own Scout is not affected.",
      'Start asks two choices and remembers them: which roles to work on (their Scouts are watched, they sign) and which roles may list on the market. An account that cannot list hands the signed player by trade to one that can, which lists it. The player goes to the lister with the most TK; the trade lowers its TK, so the next player goes to the next richest one, not always the same account.',
      'Stop asks when players are in the Waiting table: Yes → scanning stops, only the waiting players are signed when their time comes, then it stops by itself. No → it stops, the list is kept and looked at first on the next Start.',
      'Plans: there is one player list and it is the same in every plan; each plan has its own ticks and only the ticked players of the active plan are signed. A player added with the Scout button or from the search box joins every plan\'s list, ticked only in the active plan (unticked in the others). A removed player leaves every plan. "Add a new plan" creates "Plan N" with a copy of the active plan\'s ticks and makes it active; a plan can be renamed, the last plan cannot be deleted. "Select all / Clear all" changes every tick of the active plan. There is no Save button; every change is saved at once and remembered after the app is closed and opened. A plan switched while running applies from the next scan.',
      'End time (optional): enter a time next to Start and Scout Avcısı stops by itself when the system clock reaches it, as if Stop was pressed (the Waiting list is kept, nothing is asked); a time earlier than now means that time tomorrow. Empty = no end time. You can change or clear it while running; it still applies after the app is closed and opened.'
    ]
  },
  get fil() { return filOf(this.en); }
};

// The players waiting for a friend Scout's signing window: counted down here (the app waits with one timer)
function WaitTable({ x, rows: waitRows, opened = [], onClear }) {
  const [now, setNow] = useState(() => Date.now());
  // rows whose window opened stay 10 minutes with their result (user 2026-12-03)
  const rows = useMemo(() => [...waitRows, ...opened.filter(o => o.until > now).map(o => ({ ...o, opensAt: 0, done: true }))], [waitRows, opened, now]);
  useEffect(() => { if (!rows.length) return undefined; const i = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(i); }, [rows.length]);
  const grp = useGroupedRows('hunter-wait');
  const list = useMemo(() => rows.map(r => ({ ...r, playerName: r.name, id: r.key, accountId: r.buyerId, name: r.buyer })), [rows]);
  const left = ms => { if (ms <= 0) return x.waitNow; const s = Math.ceil(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
  return <>
    <div className="at2-section-head"><h3 className="section-title">{x.waitTitle}</h3><small className="muted-text">{rows.length}</small>{rows.length > 0 && <button className="btn ghost small" onClick={() => { if (window.confirm(x.waitClearAsk)) onClear(); }}>{x.waitClear}</button>}</div>
    <small className="muted-text">{x.waitHint}</small>
    <div className="panel table-panel">{rows.length ? <SortTable><thead><tr><th>{x.player}</th><th>{x.waitOwner}</th><th>{x.waitBuyer}</th><th>{x.waitLeft}</th></tr></thead>
      <tbody>{grp(list, r => <tr key={r.key}><td><b>{r.playerName}</b>{r.price ? <small className="muted-text"> · {num(r.price)} TK</small> : null}</td><td>{r.owner}</td><td>{r.buyer}</td><td className="num">{r.done ? <span title={r.error || ''}>{x.waitResult[r.result] || r.result} · {left(r.until - now)}</span> : left(r.opensAt - now)}</td></tr>, groupRowOf(4))}</tbody></SortTable>
      : <p className="muted-text dp-pad">{x.waitEmpty}</p>}</div>
  </>;
}

export default function HunterPage({ state, t, toast, scout = null, tab: openTab = null }) {
  const x = TEXT[t.lang] || TEXT.en;
  const [tab, setTab] = useState(openTab === 'scout' || openTab === 'pricing' ? openTab : 'hunter');
  const pricingRoles = state.cards?.roles || [];
  const pricingRows = usePricingRows(state, pricingRoles);
  const missingPrices = pricingRows.filter(r => priceMissing(state.autoTrade2?.pricing?.players?.[r.id] || {})).length;
  const tabs = <div className="dp-tabs"><button className={tab === 'hunter' ? 'active' : ''} onClick={() => setTab('hunter')}>{x.title}</button><button className={tab === 'scout' ? 'active' : ''} onClick={() => setTab('scout')}>Scout</button><button className={tab === 'pricing' ? 'active' : ''} onClick={() => setTab('pricing')}>{x.pricingTab}{missingPrices > 0 && <i className="so-count">{missingPrices}</i>}</button></div>;
  const h = state.hunter || { watch: [], warnings: [], stats: {} };
  const pricing = state.autoTrade2?.pricing || { players: {}, defaults: {} };
  const [q, setQ] = useState('');
  const [ask, setAsk] = useState(null);       // { rows: [{ id, name, price, currency, discPrice, discCurrency }] }
  const rf = h.refresh || { free: false, items: false, freeAccounts: [], itemAccounts: [] };
  const [picker, setPicker] = useState(null);  // { kind: 'free' | 'items', ids: Set, enable: bool }
  const [pq, setPq] = useState('');
  const accounts = state.accounts || [];
  const openPicker = (kind, enable) => { setPq(''); setPicker({ kind, enable, ids: new Set(kind === 'free' ? rf.freeAccounts : rf.itemAccounts) }); };
  const toggleOpt = (kind, on) => { if (on) openPicker(kind, true); else run(() => api.hunter.setRefresh({ [kind]: false })); };
  const savePicker = () => run(async () => { const ids = [...picker.ids]; await api.hunter.setRefresh({ [picker.kind]: ids.length > 0, [picker.kind === 'free' ? 'freeAccounts' : 'itemAccounts']: ids }); setPicker(null); });
  const [edit, setEdit] = useState(null);      // { id, name, price, currency, discPrice, discCurrency, fireNoDisc }
  const openEdit = w => { const pr = priceOf(w.playerId); setEdit({ id: w.playerId, name: w.name, price: pr.price ? String(pr.price) : '', currency: pr.currency || 'TIX', discPrice: pr.discPrice ? String(pr.discPrice) : '', discCurrency: pr.discCurrency || pr.currency || 'TIX', fireNoDisc: Boolean(pr.fireNoDisc) }); };
  const saveEdit = () => run(async () => {
    const e = edit; const players = { ...(pricing.players || {}) };
    const cur = { ...(players[e.id] || {}) };
    const n = v => (Number(v) >= 1 ? Math.floor(Number(v)) : null);
    if (n(e.price)) { cur.price = n(e.price); cur.currency = e.currency; } else { delete cur.price; }
    if (n(e.discPrice)) { cur.discPrice = n(e.discPrice); cur.discCurrency = e.discCurrency; } else { delete cur.discPrice; delete cur.discCurrency; }
    cur.fireNoDisc = Boolean(e.fireNoDisc);
    players[e.id] = cur;
    await api.pricing.save({ defaults: pricing.defaults, players });
    setEdit(null);
  });
  const run = async fn => { try { await fn(); } catch (e) { toast(e.message, 'error'); } };
  const live = useMemo(() => new Map((state.players?.players || []).map(p => [p.id, p])), [state.players]);
  const suggestions = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (s.length < 2) return [];
    const have = new Set(h.watch.map(w => w.playerId));
    return (state.players?.players || []).filter(p => !have.has(p.id) && p.name.toLowerCase().includes(s)).slice(0, 8);
  }, [q, h.watch, state.players]);
  const priceOf = id => pricing.players?.[id] || {};
  const missing = h.watch.filter(w => w.enabled !== false && !priceOf(w.playerId).price && !priceOf(w.playerId).fireNoDisc);
  // chosen at Start by ROLE (user 2026-12-03), remembered; null = every role
  const defs = useMemo(() => roleDefs(state.settings), [state.settings]);
  const roleCount = useMemo(() => { const c = {}; for (const a of accounts) { const r = roleOf(a, state.accountProfile, defs); c[r] = (c[r] || 0) + 1; } return c; }, [accounts, state.accountProfile, defs]);
  const all = defs.map(d => d.id);
  const sel = { work: new Set(h.workRoles || all), list: new Set(h.listerRoles || all) }; // saved choice; null = every role
  const [stopAsk, setStopAsk] = useState(false);
  // plans (user 2026-12-04): one shared player list, ticks per plan; every change is saved at once
  const plans = h.plans || [];
  const [ren, setRen] = useState(null);
  const [wq, setWq] = useState('');           // name search on the watch list (user 2026-12-13)         // { id, name } while a plan is renamed
  const plan = action => run(() => api.hunter.plan(action));
  // "Pazarımda" (user 2026-12-26): our listings per player from the market scan the Count tab uses
  // (state.market.relist.rows, LISTED + EXPIRED); follows every market refresh, no scan of its own
  const relistRows = state.market?.relist?.rows;
  const mine = useMemo(() => {
    const byId = new Map(); const byName = new Map();
    const nm = v => String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
    for (const r of Object.values(relistRows || {})) {
      if (r.status !== 'LISTED' && r.status !== 'EXPIRED') continue;
      const add = (map, k) => { if (!k) return; let e = map.get(k); if (!e) { e = { total: 0, listed: 0, stock: 0, prices: new Map() }; map.set(k, e); } e.total++; if (r.status === 'LISTED') e.listed++; else e.stock++; const pk = `${r.price} ${r.currency}`; e.prices.set(pk, (e.prices.get(pk) || 0) + 1); };
      add(byId, r.playerId); add(byName, nm(r.name));
    }
    return w => byId.get(w.playerId) || byName.get(nm(w.name)) || null;
  }, [relistRows]);
  const splitOf = e => e ? [...e.prices.entries()].sort((a, b) => b[1] - a[1] || parseFloat(a[0]) - parseFloat(b[0])).map(([k, n]) => `${k} × ${n}`).join(' · ') : '';
  const [mineOpen, setMineOpen] = useState(null);
  const wTerms = wq.toLocaleLowerCase('tr').split(',').map(v => v.trim()).filter(Boolean);
  const shownWatch = wTerms.length ? (h.watch || []).filter(w => wTerms.some(v => String(w.name || '').toLocaleLowerCase('tr').includes(v))) : (h.watch || []);
  const saveRen = () => { const r = ren; setRen(null); if (r && r.name.trim()) plan({ op: 'rename', id: r.id, name: r.name }); };
  const activeName = plans.find(p => p.id === h.activePlan)?.name || '';
  const pickRoles = (k, ids) => { const pick = s => (defs.every(d => s.has(d.id)) ? null : [...s]); const next = { ...sel, [k]: new Set(ids) }; run(() => api.hunter.setAccounts({ workRoles: pick(next.work), listerRoles: pick(next.list) })); };
  const rolesOk = defs.some(d => sel.work.has(d.id)) && defs.some(d => sel.list.has(d.id));
  const stopHunter = () => { if (h.running && (h.waiting || []).length) setStopAsk(true); else run(() => api.hunter.stop()); };
  const start = () => {
    if (missing.length) setAsk({ rows: missing.map(w => ({ id: w.playerId, name: w.name, price: '', currency: 'TIX', discPrice: '', discCurrency: 'TIX' })) });
    else run(() => api.hunter.start());
  };
  const saveAndStart = () => run(async () => {
    const bad = ask.rows.find(r => !(Number(r.price) >= 1));
    if (bad) throw new Error(`${bad.name}: ${x.askNormal}?`);
    const players = { ...(pricing.players || {}) };
    for (const r of ask.rows) players[r.id] = { ...(players[r.id] || {}), price: Math.floor(Number(r.price)), currency: r.currency, ...(Number(r.discPrice) >= 1 ? { discPrice: Math.floor(Number(r.discPrice)), discCurrency: r.discCurrency } : {}) };
    await api.pricing.save({ defaults: pricing.defaults, players });
    setAsk(null);
    await api.hunter.start();
  });
  const setRow = (i, patch) => setAsk(a => ({ ...a, rows: a.rows.map((r, j) => (j === i ? { ...r, ...patch } : r)) }));
  const fmtPrice = (p, c) => (p ? `${num(p)} ${c || ''}` : null);

  // tabs under the title, like Günlük İşler (user 2026-11-13)
  if (tab === 'pricing') return <div className="page hunter-page"><div className="page-title"><div><h1>{x.title}</h1><span className="subtitle">{x.subtitle}</span></div></div>{tabs}<PricingTab lang={t.lang} intro={x.pricingIntro} pricing={state.autoTrade2?.pricing} rows={pricingRows} toast={toast} roles={pricingRoles} players={state.players?.players || []} /></div>;
  if (tab === 'scout') return <div className="page hunter-page"><div className="page-title"><div><h1>{x.title}</h1><span className="subtitle">{x.subtitle}</span></div></div>{tabs}<div className="embedded-page">{scout}</div></div>;
  return <div className="page hunter-page">
    <div className="page-title"><div><h1>{x.title}</h1><span className="subtitle">{x.subtitle}</span></div>
      <div className="toolbar">
<HunterFillButton lang={t.lang} state={state} toast={toast} />{/* @strip(match) */}
<EndTime lang={t.lang} value={h.endTime} endAt={h.endAt} running={h.running || h.draining} onSave={v => run(() => api.hunter.setEndTime(v))} />{h.running || h.draining ? <button className="btn danger-soft" onClick={stopHunter}>{x.stop}</button>
        : <button className="btn primary" disabled={!h.watch.some(w => w.enabled !== false) || !rolesOk} title={rolesOk ? undefined : x.startNone} onClick={start}>{x.start}</button>}</div></div>

    {tabs}
    <div className={`panel ab-status ${h.running ? 'ok' : 'muted'}`}>
      <span className={`pill ${h.running || h.draining ? 'ok' : 'muted'}`}><i />{h.running ? x.running : h.draining ? fill(x.draining, { n: (h.waiting || []).length }) : x.idle}</span>
      {h.running && <span>{fill(x.boards, { n: h.stats?.boards || 0 })}</span>}
      {h.stats?.lastScanAt && <span className="muted-text">{fill(x.lastScan, { t: new Date(h.stats.lastScanAt).toLocaleTimeString() })}</span>}
    </div>

    <div className="panel hunter-roles">
      <div className="hunter-role-grid">
        {[['work', x.startWork], ['list', x.startList]].map(([k, label]) => <div key={k} className="hunter-role-card">
          <div className="hunter-role-head"><b>{label}</b><span className="muted-text">{fill(x.accountsN, { n: defs.filter(d => sel[k].has(d.id)).reduce((n, d) => n + (roleCount[d.id] || 0), 0) })}</span><span className="sp" />
            <button className="btn ghost small" onClick={() => pickRoles(k, all)}>{x.selectAllAcc}</button>
            <button className="btn ghost small" onClick={() => pickRoles(k, [])}>{x.selectNone}</button></div>
          <div className="hunter-role-chips">
            {defs.map(d => <button key={d.id} type="button" className={sel[k].has(d.id) ? 'selected' : ''} style={{ '--role': d.color }} onClick={() => { const ids = new Set(sel[k]); if (ids.has(d.id)) ids.delete(d.id); else ids.add(d.id); pickRoles(k, ids); }}><i />{d.name}<em>{roleCount[d.id] || 0}</em></button>)}
          </div>
        </div>)}
      </div>
      <small className="muted-text">{x.startText}</small>{!rolesOk && <div className="warn-text">{x.startNone}</div>}
    </div>

    <div className="panel hunter-refresh">
      <div className="hunter-opt"><label title={x.mainToSideHint}><input type="checkbox" checked={h.mainToSide !== false} onChange={e => api.hunter.setOption({ mainToSide: e.target.checked }).catch(err => toast(err.message, 'error'))} /> <b>{x.mainToSide}</b></label></div>
      {[['free', x.useFree, x.useFreeHint, rf.free, rf.freeAccounts], ['items', x.useItems, x.useItemsHint, rf.items, rf.itemAccounts]].map(([k, label, hint, on, ids]) => <div key={k} className="hunter-opt">
        <label title={hint}><input type="checkbox" checked={Boolean(on)} onChange={e => toggleOpt(k, e.target.checked)} /> <b>{label}</b></label>
        {on && <span className="muted-text"> · {fill(x.accountsN, { n: ids.length })} <button className="link-btn" onClick={() => openPicker(k, false)}>{x.edit}</button></span>}
        <div><small className="muted-text">{hint}</small></div>
      </div>)}
    </div>

    <div className="panel hunter-roles">
      <div className="hunter-role-head"><b>{x.plans}</b><span className="sp" />
        {ren ? <input autoFocus className="eq-small" style={{ width: 160 }} placeholder={x.planName} value={ren.name} maxLength={40} onChange={e => setRen({ ...ren, name: e.target.value })} onBlur={saveRen} onKeyDown={e => { if (e.key === 'Enter') saveRen(); if (e.key === 'Escape') setRen(null); }} />
          : <button className="btn ghost small" disabled={!h.activePlan} onClick={() => setRen({ id: h.activePlan, name: activeName })}>{x.renamePlan}</button>}
        {plans.length > 1 && <button className="btn ghost small" onClick={() => { if (window.confirm(fill(x.deletePlanAsk, { name: activeName }))) plan({ op: 'delete', id: h.activePlan }); }}>{x.deletePlan}</button>}
        <button className="btn ghost small" onClick={() => plan({ op: 'add' })}>+ {x.newPlan}</button></div>
      <div className="hunter-role-chips">{plans.map(p => <button key={p.id} type="button" title={x.planPick} className={p.id === h.activePlan ? 'selected' : ''} style={{ '--role': '#2f7cf6' }} onClick={() => { if (p.id !== h.activePlan) plan({ op: 'select', id: p.id }); }}><i />{p.name}<em>{p.count}</em></button>)}</div>
      <small className="muted-text">{x.planHint}</small>
    </div>

    <div className="at2-section-head hunter-list-head"><h3 className="section-title">{x.list}</h3>{activeName && <span className="pill muted"><i />{activeName} · {h.watch.filter(w => w.enabled !== false).length}/{h.watch.length}</span>}
      {h.watch.length > 0 && <><button className="btn ghost small" onClick={() => plan({ op: 'tick', ids: shownWatch.map(w => w.playerId), on: true })}>{x.tickAll}</button>
        <button className="btn ghost small" onClick={() => plan({ op: 'tick', ids: shownWatch.map(w => w.playerId), on: false })}>{x.tickNone}</button>
        <span className="sp" /><input className="listing-name hunter-list-search" placeholder={x.listSearch} value={wq} onChange={e => setWq(e.target.value)} />{wq && <small className="muted-text">{shownWatch.length}/{h.watch.length}</small>}</>}</div>
    <div className="ab-add"><input placeholder={x.add} value={q} onChange={e => setQ(e.target.value)} />
      {suggestions.length > 0 && <div className="ab-sugg">{suggestions.map(p => <button key={p.id} onClick={() => run(async () => { await api.hunter.add([p]); setQ(''); })}><b>{p.name}</b><InjuryMark name={p.name} /><small>{p.team} · {p.position} · {p.rating} · {num(p.value)}</small></button>)}</div>}
    </div>
    <div className="panel table-panel">{h.watch.length ? <SortTable><thead><tr><th>{x.active}</th><th>{x.player}</th><th>{x.value}</th><th>{x.price}</th><th>{x.priceDisc}</th><th title={x.lv30Hint}>{x.lv30}</th><th title={x.mineHint}>{x.mine}</th><th title={x.qtyHint}>{x.qty}</th><th>{x.bought}{h.watch.some(w => w.bought) ? <> <button className="link-btn" onClick={e => { e.stopPropagation(); if (!window.confirm(x.resetAllAsk)) return; run(async () => { for (const w of h.watch.filter(v => v.bought)) await api.hunter.update(w.playerId, { resetBought: true }); }); }}>{x.resetAll}</button></> : null}</th><th></th></tr></thead>
      <tbody>{shownWatch.map(w => { const p = live.get(w.playerId); const pr = priceOf(w.playerId); const m = mine(w); return <Fragment key={w.playerId}><tr className={w.enabled === false ? 'muted-row' : ''}>
        <td><input type="checkbox" checked={w.enabled !== false} onChange={e => run(() => api.hunter.update(w.playerId, { enabled: e.target.checked }))} /></td>
        <td><b>{w.name}</b><InjuryMark name={w.name} /> <span className="muted-text">{p?.team || w.team} · {p?.position || w.position}</span> <RatingBadge grade={p?.rating || w.rating} mini /></td>
        <td className="num">{num(p?.value)}</td>
        <td>{pr.fireNoDisc ? <span className="muted-text">{x.fired}</span> : fmtPrice(pr.price, pr.currency) || <span className="warn-text">{x.noPrice}</span>} <button className="link-btn" title={x.editPrice} onClick={() => openEdit(w)}>✎</button></td>
        <td>{fmtPrice(pr.discPrice, pr.discCurrency || pr.currency) || '—'} <button className="link-btn" title={x.editPrice} onClick={() => openEdit(w)}>✎</button></td>
        <td title={x.lv30Hint}><input type="checkbox" checked={Boolean(w.lv30)} onChange={e => run(() => api.hunter.update(w.playerId, { lv30: e.target.checked }))} /></td>
        <td className="num">{m ? <button type="button" className="link-btn hunter-mine" title={`${splitOf(m)}\n${fill(x.mineOnSale, { n: m.listed })} · ${fill(x.mineStock, { n: m.stock })}`} onClick={() => setMineOpen(mineOpen === w.playerId ? null : w.playerId)}>{m.total}</button> : <span className="muted-text" title={x.mineNone}>0</span>}</td>
        <td><input className="eq-small" type="number" min="1" placeholder="∞" defaultValue={w.qty ?? ''} onBlur={e => { const v = e.target.value; if (String(v) !== String(w.qty ?? '')) run(() => api.hunter.update(w.playerId, { qty: v })); }} /></td>
        <td className="num">{w.bought || 0}{w.secretBought ? <span className="muted-text" title={x.secretHint}> ({x.secretN.replace('{n}', w.secretBought)})</span> : null}{w.bought ? <> <button className="link-btn" onClick={() => run(() => api.hunter.update(w.playerId, { resetBought: true }))}>{x.resetBought}</button></> : null}</td>
        <td className="actions"><button className="btn ghost small" onClick={() => run(() => api.hunter.remove([w.playerId]))}>{x.remove}</button></td>
      </tr>{mineOpen === w.playerId && m && <tr className="hunter-mine-row"><td colSpan={10}><b>{w.name}</b> · {x.mine}: {splitOf(m)} <span className="muted-text">({fill(x.mineOnSale, { n: m.listed })} · {fill(x.mineStock, { n: m.stock })})</span></td></tr>}</Fragment>; })}</tbody></SortTable> : <div className="empty">{x.empty}</div>}{h.watch.length > 0 && !shownWatch.length && <div className="empty">{x.listNoMatch}</div>}</div>

    <WaitTable x={x} rows={h.waiting || []} opened={h.opened || []} onClear={() => run(() => api.hunter.clearWaiting())} />

    <div className="at2-section-head"><h3 className="section-title">{x.warnings}</h3>{h.warnings?.length > 0 && <button className="btn ghost small" onClick={() => run(() => api.hunter.clearWarnings())}>{x.clear}</button>}</div>
    <div className="panel table-panel">{h.warnings?.length ? <SortTable><thead><tr><th>{t.lang === 'tr' ? 'Zaman' : 'Time'}</th><th>{x.player}</th><th>Scout</th><th>{t.lang === 'tr' ? 'Sebep' : 'Reason'}</th></tr></thead>
      <tbody>{h.warnings.map((w, i) => <tr key={i}><td>{new Date(w.at).toLocaleTimeString()}</td><td><b>{w.player}</b>{w.price ? <small className="muted-text"> · {num(w.price)} TK</small> : null}</td><td>{fill(x.from, { owner: w.owner })}</td><td className="warn-text">{x.reasons[w.reason] || w.reason}{w.detail ? ` · ${w.reason === 'error' ? w.detail : String(w.detail).split(' · ').map(p => { const [k, n] = p.split(' '); const why = x.why || {}; return why[k] && n ? `${n} ${why[k]}` : p; }).join(' · ')}` : ''}</td></tr>)}</tbody></SortTable>
      : <p className="muted-text dp-pad">{x.noWarnings}</p>}</div>

    <BoughtList state={state} lang={t.lang} toast={toast} source="scout" title={x.listed} hint={x.listedHint} />

    <details className="panel pvp-how"><summary>{t.lang === 'tr' ? 'Nasıl çalışır?' : 'How does it work?'}</summary><ul>{x.how.map(l => <li key={l}>{l}</li>)}</ul></details>

    {picker && <div className="modal-backdrop" onClick={() => setPicker(null)}><div className="modal" style={{ maxWidth: 520 }} onClick={e => e.stopPropagation()}>
      <div className="modal-head"><b>{x.pickTitle}</b> <span className="muted-text">· {picker.kind === 'free' ? x.useFree : x.useItems}</span></div>
      <div className="toolbar"><input className="guide-search" placeholder={x.accSearch} value={pq} onChange={e => setPq(e.target.value)} />
        <button className="btn ghost small" onClick={() => setPicker(p => ({ ...p, ids: new Set(accounts.map(a => a.id)) }))}>{x.selectAllAcc}</button>
        <button className="btn ghost small" onClick={() => setPicker(p => ({ ...p, ids: new Set() }))}>{x.selectNone}</button>
        <span className="muted-text">{fill(x.accountsN, { n: picker.ids.size })}</span></div>
      <div className="acc-pick-list" style={{ maxHeight: 360, overflow: 'auto', display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 4 }}>
        {accounts.filter(a => !pq.trim() || a.name.toLowerCase().includes(pq.trim().toLowerCase())).map(a => <label key={a.id} className="check-row"><input type="checkbox" checked={picker.ids.has(a.id)} onChange={e => setPicker(p => { const ids = new Set(p.ids); if (e.target.checked) ids.add(a.id); else ids.delete(a.id); return { ...p, ids }; })} /> {a.name}</label>)}
      </div>
      <div className="modal-actions"><button className="btn ghost" onClick={() => setPicker(null)}>{x.cancel}</button><button className="btn primary" onClick={savePicker}>{x.saveAcc}</button></div>
    </div></div>}

    {stopAsk && <div className="modal-backdrop" onClick={() => setStopAsk(false)}><div className="modal" style={{ maxWidth: 520 }} onClick={e => e.stopPropagation()}>
      <div className="modal-head"><b>{x.stopAskTitle}</b></div>
      <p className="muted-text">{fill(x.stopAskText, { n: (h.waiting || []).length })}</p>
      <div className="modal-actions"><button className="btn ghost" onClick={() => setStopAsk(false)}>{x.cancel}</button>
        <button className="btn danger-soft" onClick={() => { setStopAsk(false); run(() => api.hunter.stop()); }}>{x.stopNo}</button>
        <button className="btn primary" onClick={() => { setStopAsk(false); run(() => api.hunter.stop({ keepWaiting: true })); }}>{x.stopYes}</button></div>
    </div></div>}

    {edit && <div className="modal-backdrop" onClick={() => setEdit(null)}><div className="modal" style={{ maxWidth: 480 }} onClick={e => e.stopPropagation()}>
      <div className="modal-head"><b>{fill(x.priceTitle, { name: edit.name })}</b></div>
      <p className="muted-text">{x.priceNote}</p>
      <label className="check-row"><input type="checkbox" checked={edit.fireNoDisc} onChange={e => setEdit(v => ({ ...v, fireNoDisc: e.target.checked }))} /> {x.fireOpt}</label>
      <div className="at2-row">
        <label><span>{x.price}</span><span><input className="eq-small" type="number" min="1" disabled={edit.fireNoDisc} value={edit.fireNoDisc ? '' : edit.price} onChange={e => setEdit(v => ({ ...v, price: e.target.value }))} /> <select disabled={edit.fireNoDisc} value={edit.currency} onChange={e => setEdit(v => ({ ...v, currency: e.target.value }))}><option>TIX</option><option>APK</option></select></span></label>
        <label><span>{x.priceDisc}</span><span><input className="eq-small" type="number" min="1" value={edit.discPrice} onChange={e => setEdit(v => ({ ...v, discPrice: e.target.value }))} /> <select value={edit.discCurrency} onChange={e => setEdit(v => ({ ...v, discCurrency: e.target.value }))}><option>TIX</option><option>APK</option></select></span></label>
      </div>
      <div className="modal-actions"><button className="btn ghost" onClick={() => setEdit(null)}>{x.cancel}</button><button className="btn primary" onClick={saveEdit}>{x.saveAcc}</button></div>
    </div></div>}

    {ask && <div className="modal-backdrop" onClick={() => setAsk(null)}><div className="modal" style={{ maxWidth: 640 }} onClick={e => e.stopPropagation()}>
      <div className="modal-head"><b>{x.askTitle}</b></div>
      <p className="muted-text">{x.askText}</p>
      <SortTable><thead><tr><th>{x.player}</th><th>{x.askNormal}</th><th>{x.askDisc}</th></tr></thead><tbody>{ask.rows.map((r, i) => <tr key={r.id}>
        <td><b>{r.name}</b></td>
        <td><input className="eq-small" type="number" min="1" value={r.price} onChange={e => setRow(i, { price: e.target.value })} /> <select value={r.currency} onChange={e => setRow(i, { currency: e.target.value })}><option>TIX</option><option>APK</option></select></td>
        <td><input className="eq-small" type="number" min="1" value={r.discPrice} onChange={e => setRow(i, { discPrice: e.target.value })} /> <select value={r.discCurrency} onChange={e => setRow(i, { discCurrency: e.target.value })}><option>TIX</option><option>APK</option></select></td>
      </tr>)}</tbody></SortTable>
      <div className="modal-actions"><button className="btn ghost" onClick={() => setAsk(null)}>{x.cancel}</button><button className="btn primary" onClick={saveAndStart}>{x.save}</button></div>
    </div></div>}
  </div>;
}
