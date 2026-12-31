import useDismiss from './useDismiss';
import { useEffect, useMemo, useState } from 'react';
import SortTable from './SortTable';
import { filOf } from '../i18n-fil';
import { GroupedPicks, useGroupedRows, groupRowOf, asAccounts } from './AccountGroups';

// Equipment page additions (user 2026-11-13): materials upgraded on many accounts at once,
// several pieces strengthened in a row, gear put on / taken off roster players, and one skill
// plan put on many accounts at once.
const api = window.dreamteam;
const fill = (s, p = {}) => String(s).replace(/\{(\w+)\}/g, (_, k) => p[k] ?? '');
const RARITIES = ['COMMON', 'UNCOMMON', 'RARE', 'EPIC', 'LEGENDARY', 'MYTHIC'];
const SLOTS = ['HEADBAND', 'JERSEY', 'SLEEVES', 'PANTS', 'SHOES'];
const POSITIONS = ['PG', 'SG', 'SF', 'PF', 'C'];
const cap = s => (s ? s.charAt(0) + s.slice(1).toLowerCase() : '');
const RARITY_EMOJI = { COMMON: '⚪', UNCOMMON: '🟢', RARE: '🔵', EPIC: '🟣', LEGENDARY: '🟡', MYTHIC: '🔴' };
const TIER_EMOJI = { PRIMARY: '🔵', INTERMEDIATE: '🟣', SUPERIOR: '🔴' };
export const levelOf = (state, id) => Number(state.accountProfile?.accounts?.[id]?.level) || null;

const TEXT = {
  tr: {
    accounts: 'Hesaplar ({n})', all: 'Tümünü seç', none: 'Seçimi temizle', stop: 'Durdur',
    matTitle: 'Toplu materyal yükseltme', matHint: 'Seçili hesapların hepsinde aynı anda: her adımda yapılabilen en fazla sayıda üretilir (tek seferde en fazla 100, aralarda oyunun bekleme süresi). Uncommon\'daki tarif Common\'ı Uncommon yapar, Rare\'deki Uncommon\'ı Rare yapar.',
    from: 'Başlangıç', to: 'Hedef', kinds: 'Materyal', matRun: '{from} → {to} yükselt ({n} hesap)', matRes: { upgraded: 'yükseltildi', nothing: 'yükseltilecek yok', error: 'hata', stopped: 'durduruldu', skipped: 'atlandı' },
    progress: '{done}/{total} · {account}', result: 'Sonuç',
    manyTitle: { enhance: 'Toplu basma', refine: 'Toplu refine', enchant: 'Toplu enchant' },
    manyHint: { enhance: 'İşaretli ekipmanlar sırayla hedef + seviyeye kadar basılır (oyunun bekleme süresine uyulur). Bir ekipmanın taşı biterse iş orada durur.', refine: 'İşaretli ekipmanlar sırayla hedef refine seviyesine kadar refine edilir. Yüksek seviyelerde başarısız deneme seviyeyi düşürebilir; Ore biterse iş durur.', enchant: 'İşaretli ekipmanlar sırayla, enchant yüzdesi hedefe ulaşana ya da ekipman başına scroll sınırı dolana kadar enchant edilir (değerler rastgele).' },
    target: { enhance: 'Hedef +', refine: 'Hedef refine', enchant: 'Hedef %' }, maxTries: 'Ekipman başına en fazla scroll', manyRun: 'Seçilileri yap ({n})',
    manyRes: { ok: 'tamam', already: 'zaten hedefte', noStone: 'taş bitti', noOre: 'Ore bitti', noScroll: 'scroll bitti', notReached: 'hedefe ulaşmadı', notEnchantable: 'enchant edilemez', max: 'en üst seviye', missing: 'bulunamadı', error: 'hata' },
    name: 'Ad', level: '+', refine: 'Refine', enchant: 'Enchant', equippedBy: 'Kuşanan', inBag: 'Çantada', selectAll: 'Tümünü seç',
    rosterTitle: 'Kadro · ekipman tak / çıkar', quick: 'Hızlı kuşan', quickAll: 'Herkese hızlı kuşan', offPlayer: 'Hepsini çıkar', offAll: 'Tüm kadrodan çıkar', offAllAsk: 'Bütün oyunculardaki bütün ekipmanlar çıkarılacak. Emin misin?', yes: 'Evet', cancel: 'Vazgeç', empty: '— boş —', pick: 'Tak…', bench: 'Yedek',
    rosterHint: 'Bir slotta çantadaki aynı türden ekipmanı seçince takılır, × ile çıkarılır. “Hızlı kuşan” oyundaki Quick Equip ile aynıdır (en iyi ekipmanları takar).',
    planTitle: 'Ortak yetenek planı (toplu)', planHint: 'Her mevki için 1., 2. ve 3. seçenek. Buton seçili hesapların hepsinde aynı anda: önce her oyuncuya mevkisine en uygun konteyneri verir (1. yoksa 2., o da yoksa 3.; aynı seçenekte üst renk önce: 🔴 > 🟣 > 🔵; hiçbiri yoksa herhangi biri). Sonra günlük 2 ücretsiz shuffle\'ı kimsenin kullanmadığı çöp konteynerlerde kullanır ve daha iyisi çıkarsa oyuncudan eskisini söküp yenisini verir. Ücretli shuffle ve bilet asla kullanılmaz.',
    planNote: 'Bütün yetenekler her seviyede çıkabilir; renk (derece) rastgele gelir. Ücretsiz shuffle 🔴 SUPERIOR vermez, en fazla 🟣. Bir konteynerin açık bütün slotları sayılır (40. seviyede biletle açılan 2. slot dahil).',
    choice: '{n}. seçenek', noSkill: '—', planRun: 'Seçili hesaplarda uygula ({n})', scope: 'Kimlere:', scopeAll: 'İlk 5 + yedekler', scopeStarters: 'Sadece ilk 5', planSave: 'Planı kaydet', saved: 'Plan kaydedildi', only30: 'Sadece 30. seviye ve üstü hesaplar listelenir.',
    autoRes: { queued: 'sırada', running: 'çalışıyor', done: 'tamam', error: 'hata', lowLevel: '30. seviye altı', noPlayers: 'oyuncu yok', stopped: 'durduruldu' },
    player: 'Oyuncu', pos: 'Mevki', skill: 'Yetenek', got: '{hit}/{total} oyuncu seçtiğin yetenekte · {shuffles} shuffle · {changes} değişiklik',
    outTitle: 'İlk 5\'i donat', outHint: 'Seçili hesapların hepsinde aynı anda: ilk 5\'in her ekipman yuvası için (5 yuva × 5 oyuncu = 25 parça) seçtiğin kalitede ya da daha üstünde parça yoksa o kalitede üretilir, sonra en iyi ekipmanlar ilk 5\'e kuşanılır. Takılı ya da çantada duran aynı veya üst kalitedeki parçalar sayılır, onlar için üretim yapılmaz. Kalite sırası: Mythic > Exclusive > Legendary > Epic > Rare > Uncommon > Common.',
    outRarity: 'Kalite', outRun: 'Üret ve kuşan ({n} hesap)', outAsk: 'Seçili {n} hesapta {w} için eksik {r} ekipmanlar üretilip kuşanılacak (malzeme harcanır). Devam edilsin mi?', outWho: 'Kimlere', who: { five: 'İlk 5', bench: 'Yedekler', all: 'İlk 5 + yedekler' }, outYes: 'Evet, başlat',
    outBaseWarn: '{r} üretmek için aynı yuvanın +12 olan {b} parçası gerekir (oyun bunu tüketir). Hesapta yoksa:', outBaseMake: '{b} üret ve +12\'ye bas ({s} taşı harcanır)', outBaseReady: 'Sadece hazır +12 olanları kullan', outWorn: 'Oyunculara takılı +12 parçaları da kullan (önce oyuncudan çıkarılır)',
    outRes: { done: 'tamam', error: 'hata', stopped: 'durduruldu', skipped: 'atlandı' }, outRow: '{c} üretildi · {e} kuşanıldı', outShort: 'eksik: {s}', outNoPlayers: 'ilk 5 yok',
    howOutfit: ['Kuşanma sırası en yüksek Price\'lı oyuncudan en düşüğe doğrudur; X oyuncu her zaman en üsttedir.', 'Exclusive ekipmanı yalnızca kendi oyuncusu giyebilir: oyuncusu ilk 5\'teyse önce ona takılır, değilse sayılmaz.', 'Yedeklerde takılı olan ya da ilk 5\'te daha düşük bir parçanın yerine geçecek ekipmanlar yeniden dağıtılır (önce eski yerinden çıkarılır).', 'Kimlere: İlk 5, Yedekler ya da İlk 5 + yedekler. Yedekler seçiliyse ilk 5\'e takılı parçalara dokunulmaz; ikisi birlikte seçiliyse en iyi parçalar önce ilk 5\'e gider. Oyun A- altındaki oyuncuya Epic ve üstünü taktırmaz ("An EPIC item requires level 20+ and rating A- or above"): böyle bir oyuncuya seçilen kalite yerine Rare (Pro) üretilir ve takılır.', 'Hesap seviyesi de sınırlar: Epic için 20, Legendary ve Exclusive için 40, Mythic için 60. Altındaki hesapta seçilen kalite yerine giyilebilen en yüksek kalite üretilir.', 'Legendary ve Mythic oyuncu oyuncu, set tamamlanarak üretilir: önce o kalitede parçası olan oyuncular (Exclusive parçalar da sayılır; 3 Exclusive + 2 Legendary Legendary setini açar), en çok parçası olan önce; sonra diğerleri. Oyuncunun eksik yuvaları oyundaki sırayla yapılır (Forma, Şort, Kolluk, Bandana, Ayakkabı). Gereken +12 alt parça (Legendary için All-Star, Mythic için Legend\'s) önce o oyuncunun üstündeki parçadan alınır (çıkarılır, yeni parça onun yerine takılır), yoksa çantadan; "Oyunculara takılı +12 parçaları da kullan" açıksa başka bir oyuncudan (önce yedekler). Legendary ve Mythic parçalar takılı oldukları oyuncuda kalır, başkasına taşınmaz.', 'Malzemesi yetmeyen yuva yarım kalır; sonuçta "eksik" olarak görünür. İş bitince Aktivite\'ye tek özet satırı düşer.'],
    seTitle: 'İlk 5\'in ekipmanlarını toplu bas', seHint: 'Seçili hesapların hepsinde aynı anda, ilk 5\'te takılı olan ve seçtiğin kalitede ya da üstündeki bütün ekipmanlar hedef seviyeye basılır. Önce en kaliteli (Exclusive, aynı kalitedeki Legendary\'den önce), sonra seviyesi yüksek olanlar. Bir kalitenin taşı biterse o kalite durur, seçtiğin alt sınırın üstündeki diğer kaliteler devam eder.',
    seMin: 'En düşük kalite', seTarget: 'Hedef +', seRun: 'Bas ({n} hesap)', seAsk: 'Seçili {n} hesapta ilk 5\'te takılı {r} ve üstü ekipmanlar +{p}\'ye basılacak (Refine Stone harcanır). Devam edilsin mi?', seRow: '{a}/{p} parça +{t}', seStone: 'taş bitti: {s}',
    exTitle: 'Exclusive parça üret', exHint: 'Seçili hesaplar taranır: bir yuvanın 50 Shattered … Essence\'i olan hesapta o yuva için oyuncuya özel (Exclusive) parça üretilebilir. Parça yalnızca kendi oyuncusunda işe yarar ve sonradan değiştirmek ücretlidir, bu yüzden hiçbir zaman rastgele oyuncuya üretilmez. Kadroda kendi Exclusive parçaları olup bu yuvası eksik olan oyuncu otomatik seçilir (en çok parçası olan önce). Öyle biri yoksa seçim boş kalır ve oyuncuyu sen seçersin; listede yalnız bu yuva için Exclusive\'i olan kadro oyuncuları ve üstlerindeki ekipmanlar görünür. Üretilen parça seçilen oyuncuya takılır.',
    exScan: 'Tara ({n} hesap)', exRun: 'Seçilenleri üret ({n})', exAsk: '{n} Exclusive parça üretilip seçilen oyunculara takılacak (Essence harcanır, parça sonradan ücretsiz değiştirilemez). Devam edilsin mi?', exSkip: '— üretme —', exNone: 'kadroda bu yuva için Exclusive\'i olan oyuncu yok', exAuto: 'otomatik seçildi', exOwn: 'kendi Exclusive', exEmpty: 'Taranan hesapların hiçbirinde bir parça üretecek kadar Essence yok.', exRow: '{c} üretildi · {e} takıldı', exAccount: 'Hesap', exSlots: 'Üretilebilecek parçalar',
    slotNames: { JERSEY: 'Forma', PANTS: 'Şort', SLEEVES: 'Kolluk', HEADBAND: 'Bandana', SHOES: 'Ayakkabı' },
    cvTitle: 'Toplu convert', cvHint: 'Seçili hesapların hepsinde aynı anda Fabric → Refine Stone (5 Fabric = 1 taş, aynı nadirlik). Her nadirlik için en fazla kaç dönüşüm yapılacağını yaz ya da "Hepsi"ni işaretle; boş ya da 0 olan nadirliğe dokunulmaz. Oyun tek seferde en fazla 100 dönüşüm alır; daha fazlası 100\'erli parçalar halinde sırayla yapılır.',
    cvMax: 'En fazla', cvAll: 'Hepsi', cvRun: 'Dönüştür ({n} hesap)', cvAsk: 'Seçili {n} hesapta Fabric\'ler Refine Stone\'a dönüştürülecek ({w}). Devam edilsin mi?', cvRow: '{s} taş', cvNone: 'dönüştürülecek yok',
    rfTitle: 'Toplu refine', rfHint: 'Seçili hesapların hepsinde aynı anda, seçtiğin kalitede ve üstündeki ekipmanlar hedef refine seviyesine kadar refine edilir. Sıra: önce Mythic, bitince ya da yoksa Exclusive, sonra Legendary; Epic seçilirse en sona Epic. Her grupta önce oyunculara takılı olanlar, sonra refine seviyesi yüksek olanlar. Ore bitince o hesap durur.',
    rfMin: 'En düşük kalite', rfTarget: 'Hedef refine', rfWorn: 'Sadece oyunculara takılı olanlar', rfRun: 'Refine ({n} hesap)', rfAsk: 'Seçili {n} hesapta {r} ve üstü ekipmanlar ({w}) refine {p} seviyesine çıkarılacak (Ore harcanır, yüksek seviyelerde başarısız deneme seviyeyi düşürebilir). Devam edilsin mi?', rfWhichWorn: 'takılı olanlar', rfWhichAll: 'çanta dahil hepsi',
    enTitle: 'Toplu enchant', enHint: 'Seçili hesapların hepsinde aynı anda, seçtiğin kalitede ve üstündeki Epic / Legendary / Mythic ekipmanlar enchant yüzdesi hedefe ulaşana kadar enchant edilir (her deneme 1 Scroll of Enhancement harcar, değerler rastgele değişir). Sıra refine ile aynı: önce Mythic, sonra Exclusive, Legendary, Epic; her grupta önce oyunculara takılı olanlar. Bir parçaya en fazla belirlediğin kadar scroll harcanır; scroll bitince o hesap durur.',
    enTarget: 'Hedef %', enTries: 'Parça başına en fazla scroll', enRun: 'Enchant ({n} hesap)', enAsk: 'Seçili {n} hesapta {r} ve üstü ekipmanlar ({w}) %{p} enchant olana kadar enchant edilecek (parça başına en fazla {s} scroll; değerler rastgele değişir, düşebilir de). Devam edilsin mi?',
    enRow: '{a}/{p} parça %{t} · {s} scroll', enScroll: 'scroll bitti', enGroups: { MYTHIC: 'Mythic', EXCLUSIVE: 'Exclusive', LEGENDARY: 'Legendary', EPIC: 'Epic' },
    rfRow: '{a}/{p} parça refine {t}', rfOre: 'Ore bitti', rfGroups: { MYTHIC: 'Mythic', EXCLUSIVE: 'Exclusive', LEGENDARY: 'Legendary', EPIC: 'Epic' },
    disTitle: 'Toplu dismantle', disHint: 'Seçili hesapların hepsinde aynı anda, çantadaki (takılı olmayan) ekipmanlardan İKİ sınırın da altında kalanlar parçalanır. Örnek: +7 ve Epic seçilirse en fazla +6 ve en fazla Rare olanlar gider; +8 Rare ya da +5 Epic kalır. Takılı ekipmana dokunulmaz.',
    disPlus: '+ sınırı (bu ve üstü kalır)', disRarity: 'Nadirlik sınırı (bu ve üstü kalır)', disWhat: 'Parçalanacak: en fazla +{p} ve en fazla {r}', disRun: 'Dismantle ({n} hesap)', disAsk: 'Seçili {n} hesapta en fazla +{p} ve en fazla {r} olan, takılı olmayan bütün ekipmanlar parçalanacak. Bu işlem geri alınamaz. Emin misin?', disYes: 'Evet, parçala',
    disPreview: 'Açık hesapta ({acc}) bu ayarla {n} parça gider', disRes: { dismantled: 'parçalandı', nothing: 'parçalanacak yok', error: 'hata', stopped: 'durduruldu', skipped: 'atlandı' }
  },
  en: {
    accounts: 'Accounts ({n})', all: 'Select all', none: 'Clear selection', stop: 'Stop',
    matTitle: 'Bulk material upgrade', matHint: 'On every chosen account at the same time: each step crafts as many as it can (at most 100 a craft, with the game\'s cooldown in between). The recipe under Uncommon turns Common into Uncommon, the one under Rare turns Uncommon into Rare.',
    from: 'From', to: 'To', kinds: 'Material', matRun: 'Upgrade {from} → {to} ({n} account(s))', matRes: { upgraded: 'upgraded', nothing: 'nothing to upgrade', error: 'error', stopped: 'stopped', skipped: 'skipped' },
    progress: '{done}/{total} · {account}', result: 'Result',
    manyTitle: { enhance: 'Bulk enhance', refine: 'Bulk refine', enchant: 'Bulk enchant' },
    manyHint: { enhance: 'The ticked pieces are enhanced one after the other up to the target + level (the game\'s cooldown is kept). If a piece runs out of stone the run stops there.', refine: 'The ticked pieces are refined one after the other up to the target refine level. At high levels a failed try can lower the level; the run stops when the Ore runs out.', enchant: 'The ticked pieces are enchanted one after the other until the enchant % reaches the target or the scroll limit per piece is used (the values are random).' },
    target: { enhance: 'Target +', refine: 'Target refine', enchant: 'Target %' }, maxTries: 'Max scrolls per piece', manyRun: 'Do the ticked ({n})',
    manyRes: { ok: 'done', already: 'already there', noStone: 'out of stone', noOre: 'out of Ore', noScroll: 'out of scrolls', notReached: 'target not reached', notEnchantable: 'cannot be enchanted', max: 'max level', missing: 'not found', error: 'error' },
    name: 'Name', level: '+', refine: 'Refine', enchant: 'Enchant', equippedBy: 'Equipped by', inBag: 'In bag', selectAll: 'Select all',
    rosterTitle: 'Roster · put on / take off gear', quick: 'Quick equip', quickAll: 'Quick equip everyone', offPlayer: 'Take all off', offAll: 'Take off the whole roster', offAllAsk: 'Every piece of gear on every player will be taken off. Are you sure?', yes: 'Yes', cancel: 'Cancel', empty: '— empty —', pick: 'Put on…', bench: 'Bench',
    rosterHint: 'Pick a bag item of the same type in a slot to put it on; × takes it off. “Quick equip” is the game\'s Quick Equip (puts on the best gear).',
    planTitle: 'Common skill plan (bulk)', planHint: 'A 1st, 2nd and 3rd choice for each position. The button, on every chosen account at the same time: first gives each player the container that fits his position best (the 1st, else the 2nd, else the 3rd; within a choice the higher colour first: 🔴 > 🟣 > 🔵; with none of them any container). Then it uses the 2 free daily shuffles on spare containers nobody uses and, when something better comes up, takes the old one off the player and gives him the new one. Paid shuffles and tickets are never used.',
    planNote: 'Every skill can come at any level; the colour (tier) is random. A free shuffle never gives 🔴 SUPERIOR, at most 🟣. All open slots of a container count (the 2nd slot opened with tickets at level 40 too).',
    choice: 'Choice {n}', noSkill: '—', planRun: 'Apply on the chosen accounts ({n})', scope: 'For:', scopeAll: 'Starting five + bench', scopeStarters: 'Starting five only', planSave: 'Save plan', saved: 'Plan saved', only30: 'Only accounts at level 30 and above are listed.',
    autoRes: { queued: 'queued', running: 'running', done: 'done', error: 'error', lowLevel: 'below level 30', noPlayers: 'no players', stopped: 'stopped' },
    player: 'Player', pos: 'Position', skill: 'Skill', got: '{hit}/{total} player(s) on a chosen skill · {shuffles} shuffle(s) · {changes} change(s)',
    outTitle: 'Outfit the first five', outHint: 'On every chosen account at the same time: for each gear slot of the first five (5 slots × 5 players = 25 pieces) with no piece at the chosen quality or better, one is crafted at that quality, then the best gear is put on the first five. Pieces worn or in the bag at that quality or better count and are not crafted again. Quality order: Mythic > Exclusive > Legendary > Epic > Rare > Uncommon > Common.',
    outRarity: 'Quality', outRun: 'Craft and put on ({n} accounts)', outAsk: 'On the {n} chosen account(s) the missing {r} gear for {w} will be crafted and put on (materials are used). Go on?', outWho: 'For', who: { five: 'the first five', bench: 'the bench', all: 'the first five + bench' }, outYes: 'Yes, start',
    outBaseWarn: 'Crafting {r} needs a {b} piece of the same slot at +12 (the game uses it up). When the account has none:', outBaseMake: 'Craft {b} and enhance it to +12 (uses {s} stones)', outBaseReady: 'Only use ready +12 pieces', outWorn: 'Also use +12 pieces players wear (taken off the player first)',
    outRes: { done: 'done', error: 'error', stopped: 'stopped', skipped: 'skipped' }, outRow: '{c} crafted · {e} put on', outShort: 'short: {s}', outNoPlayers: 'no first five',
    howOutfit: ['Gear goes on from the highest Price player down; an X player is always first.', 'Only its own player can wear an exclusive piece: when he is in the first five it goes on him first, otherwise it does not count.', 'Gear a bench player wears, or that beats a lower piece in the first five, is moved (taken off its old place first).', 'For: the first five, the bench, or the first five + bench. With the bench alone the first five keep their pieces; with both the best pieces go to the first five first. The game does not let a player below A- wear Epic or above ("An EPIC item requires level 20+ and rating A- or above"): such a player gets Rare (Pro) instead of the chosen quality.', 'The account level limits it too: Epic needs 20, Legendary and Exclusive 40, Mythic 60. Below that the highest quality the account can wear is crafted instead.', 'Legendary and Mythic are made player by player, completing sets: first the players who already have pieces at that quality (Exclusive pieces count: 3 Exclusive + 2 Legendary open the Legendary set), the most first; then the others. A player\'s missing slots go in the game\'s order (Jersey, Pants, Sleeves, Headband, Shoes). The +12 lower piece it needs (All-Star for Legendary, Legend\'s for Mythic) is taken from that player first (taken off, the new piece goes on in its place), else from the bag; with "Also use +12 pieces players wear" on, from another player (the bench first). Legendary and Mythic pieces stay on the player who wears them; they are not moved to someone else.', 'A slot without enough materials stays short and shows as "short" in the result. One summary line goes to Activity at the end.'],
    seTitle: 'Enhance the first five\'s gear in bulk', seHint: 'On every chosen account at the same time, every piece the first five wear at the chosen quality or better is enhanced up to the target. The best quality first (Exclusive before the Legendary of its rarity), then the higher levels. When a quality runs out of stones it stops; the other qualities above the chosen minimum go on.',
    seMin: 'Lowest quality', seTarget: 'Target +', seRun: 'Enhance ({n} accounts)', seAsk: 'On the {n} chosen account(s) the {r}-and-up gear the first five wear will be enhanced to +{p} (Refine Stones are used). Go on?', seRow: '{a}/{p} piece(s) at +{t}', seStone: 'stones ran out: {s}',
    exTitle: 'Craft Exclusive pieces', exHint: 'The chosen accounts are scanned: an account with 50 Shattered … Essence of a slot can craft a player\'s own (Exclusive) piece for that slot. The piece only works on its own player and changing it later costs money, so it is never crafted for a random player. A roster player who already has Exclusive pieces of his own but misses this slot is chosen by itself (the most pieces first). With no such player the choice stays empty and you pick the player; the list shows only the roster players this slot has an Exclusive for, with the gear they wear. The crafted piece is put on the chosen player.',
    exScan: 'Scan ({n} accounts)', exRun: 'Craft the chosen ({n})', exAsk: '{n} Exclusive piece(s) will be crafted and put on the chosen players (Essence is used; the piece cannot be changed for free later). Go on?', exSkip: '— do not craft —', exNone: 'no roster player has an Exclusive for this slot', exAuto: 'chosen automatically', exOwn: 'own Exclusive', exEmpty: 'None of the scanned accounts has enough Essence for a piece.', exRow: '{c} crafted · {e} put on', exAccount: 'Account', exSlots: 'Pieces that can be crafted',
    slotNames: { JERSEY: 'Jersey', PANTS: 'Pants', SLEEVES: 'Sleeves', HEADBAND: 'Headband', SHOES: 'Shoes' },
    cvTitle: 'Bulk convert', cvHint: 'On every chosen account at the same time: Fabric → Refine Stone (5 Fabric = 1 stone, same rarity). For each rarity write the most conversions to do, or tick "All"; an empty or 0 rarity is left alone. The game takes at most 100 conversions at once; more are done in parts of 100, one after the other.',
    cvMax: 'Max', cvAll: 'All', cvRun: 'Convert ({n} accounts)', cvAsk: 'On the {n} chosen account(s) Fabric will be converted to Refine Stone ({w}). Go on?', cvRow: '{s} stone(s)', cvNone: 'nothing to convert',
    rfTitle: 'Bulk refine', rfHint: 'On every chosen account at the same time, the gear at the chosen quality or better is refined up to the target refine level. Order: Mythic first, then (when done or none) Exclusive, then Legendary; with Epic chosen, Epic comes last. In each group the pieces players wear go first, then the higher refine levels. An account stops when its Ore runs out.',
    rfMin: 'Lowest quality', rfTarget: 'Target refine', rfWorn: 'Only pieces players wear', rfRun: 'Refine ({n} accounts)', rfAsk: 'On the {n} chosen account(s) the {r}-and-up gear ({w}) will be refined to level {p} (Ore is used; at high levels a failed try can lower the level). Go on?', rfWhichWorn: 'worn pieces', rfWhichAll: 'all, bag included',
    enTitle: 'Bulk enchant', enHint: 'On every chosen account at the same time, the Epic / Legendary / Mythic gear at the chosen quality or better is enchanted until its enchant % reaches the target (every try uses 1 Scroll of Enhancement; the values change randomly). The order is the refine one: Mythic first, then Exclusive, Legendary, Epic; in each group the pieces players wear first. At most the chosen number of scrolls is used on a piece; an account stops when its scrolls run out.',
    enTarget: 'Target %', enTries: 'Max scrolls per piece', enRun: 'Enchant ({n} accounts)', enAsk: 'On the {n} chosen account(s) the {r}-and-up gear ({w}) will be enchanted until it reaches {p}% (at most {s} scroll(s) a piece; the values change randomly and can drop too). Go on?',
    enRow: '{a}/{p} piece(s) at {t}% · {s} scroll(s)', enScroll: 'out of scrolls', enGroups: { MYTHIC: 'Mythic', EXCLUSIVE: 'Exclusive', LEGENDARY: 'Legendary', EPIC: 'Epic' },
    rfRow: '{a}/{p} piece(s) at refine {t}', rfOre: 'out of Ore', rfGroups: { MYTHIC: 'Mythic', EXCLUSIVE: 'Exclusive', LEGENDARY: 'Legendary', EPIC: 'Epic' },
    disTitle: 'Bulk dismantle', disHint: 'On every chosen account at the same time, the bag pieces (not worn) below BOTH limits are dismantled. Example: with +7 and Epic, pieces up to +6 and up to Rare go; a +8 Rare or a +5 Epic stays. Worn gear is never touched.',
    disPlus: '+ limit (this and above stay)', disRarity: 'Rarity limit (this and above stay)', disWhat: 'Dismantled: up to +{p} and up to {r}', disRun: 'Dismantle ({n} account(s))', disAsk: 'On the {n} chosen account(s) every piece not worn, up to +{p} and up to {r}, will be dismantled. This cannot be undone. Are you sure?', disYes: 'Yes, dismantle',
    disPreview: 'On the open account ({acc}) this setting takes {n} piece(s)', disRes: { dismantled: 'dismantled', nothing: 'nothing to dismantle', error: 'error', stopped: 'stopped', skipped: 'skipped' }
  },
  get fil() { return filOf(this.en); }
};
const useX = t => TEXT[t.lang] || TEXT.en;

function AccountPicker({ accounts, ids, setIds, x, storeKey, disabled }) {
  const [open, setOpen] = useState(false);
  const ref = useDismiss(open, () => setOpen(false));
  return <div className="eq-batch-accounts" ref={ref}>
    <button className="btn ghost" disabled={disabled} onClick={() => setOpen(o => !o)}>{fill(x.accounts, { n: ids.length })} ▾</button>
    {open && <div className="eq-batch-menu">
      <div className="eq-batch-top"><button className="btn ghost small" onClick={() => setIds(ids.length === accounts.length ? [] : accounts.map(a => a.id))}>{ids.length === accounts.length ? x.none : x.all}</button></div>
      <GroupedPicks storeKey={storeKey} accounts={accounts} selected={ids} onSet={setIds} render={a => <label key={a.id}><input type="checkbox" checked={ids.includes(a.id)} onChange={() => setIds(ids.includes(a.id) ? ids.filter(v => v !== a.id) : [...ids, a.id])} />{a.name}</label>} />
    </div>}
  </div>;
}

// Craft → Material: every chosen account at once.
export function MaterialBatch({ state, t, toast, accountId, batch, busy }) {
  const x = useX(t);
  const accounts = state.accounts || [];
  const [ids, setIds] = useState(() => (accountId ? [accountId] : []));
  const [from, setFrom] = useState('COMMON');
  const [to, setTo] = useState('RARE');
  const [kinds, setKinds] = useState(['Fabric', 'Refine Stone']);
  const running = Boolean(batch?.running);
  const mine = batch?.mode === 'materials';
  const toggleKind = k => setKinds(v => (v.includes(k) ? v.filter(i => i !== k) : [...v, k]));
  const run = () => api.equipment.materials({ accountIds: ids, kinds, from, to }).catch(e => toast(e.message, 'error'));
  return <div className="panel eq-form">
    <b>{x.matTitle}</b>
    <p className="eq-hint">{x.matHint}</p>
    <div className="eq-row">
      <AccountPicker accounts={accounts} ids={ids} setIds={setIds} x={x} storeKey="eq-materials" disabled={running} />
      <label><span>{x.from}</span><select value={from} onChange={e => setFrom(e.target.value)}>{RARITIES.slice(0, -1).map(r => <option key={r} value={r}>{RARITY_EMOJI[r]} {cap(r)}</option>)}</select></label>
      <label><span>{x.to}</span><select value={to} onChange={e => setTo(e.target.value)}>{RARITIES.slice(1).map(r => <option key={r} value={r} disabled={RARITIES.indexOf(r) <= RARITIES.indexOf(from)}>{RARITY_EMOJI[r]} {cap(r)}</option>)}</select></label>
      <span className="eq-kinds">{['Fabric', 'Refine Stone'].map(k => <label key={k}><input type="checkbox" checked={kinds.includes(k)} onChange={() => toggleKind(k)} />{k}</label>)}</span>
      {running ? <><span className="pill warn"><i />{fill(x.progress, { done: batch.done, total: batch.total, account: batch.account || '' })}</span><button className="btn danger-soft" onClick={() => api.equipment.batchStop()}>{x.stop}</button></>
        : <button className="btn primary" disabled={busy || !ids.length || !kinds.length || RARITIES.indexOf(to) <= RARITIES.indexOf(from)} onClick={run}>{fill(x.matRun, { from: cap(from), to: cap(to), n: ids.length })}</button>}
    </div>
    {mine && batch.results?.length > 0 && <div className="eq-batch-result"><b>{x.result}</b><div>{batch.results.map((r, i) => <span key={i} className={`eq-batch-row ${r.result === 'upgraded' ? 'ok' : r.result === 'error' ? 'bad' : ''}`}>{r.account}: {x.matRes[r.result] || r.result}{r.detail ? ` (${r.detail})` : ''}</span>)}</div></div>}
  </div>;
}

// Enhance / Refine / Enchant: several pieces in a row.
export function ManyPanel({ mode, gear, t, busy, last }) {
  const x = useX(t);
  const [picked, setPicked] = useState(() => new Set());
  const [target, setTarget] = useState(mode === 'enhance' ? '7' : mode === 'refine' ? '3' : '20');
  const [maxTries, setMaxTries] = useState('10');
  const rows = useMemo(() => gear.filter(g => mode !== 'enchant' || ['EPIC', 'LEGENDARY', 'MYTHIC'].includes(g.rarity))
    .sort((a, b) => (b.equipped - a.equipped) || RARITIES.indexOf(b.rarity) - RARITIES.indexOf(a.rarity) || b.level - a.level), [gear, mode]);
  useEffect(() => { setPicked(p => new Set([...p].filter(id => rows.some(r => r.id === id)))); }, [rows]);
  const toggle = id => setPicked(p => { const n = new Set(p); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const allOn = rows.length > 0 && rows.every(r => picked.has(r.id));
  const ordered = rows.filter(r => picked.has(r.id)).map(r => r.id);
  const value = g => (mode === 'refine' ? g.refine : mode === 'enchant' ? `%${g.enchantPct}` : `+${g.level}`);
  const res = last?.kind === 'many' && last.mode === mode ? last : null;
  return <div className="panel eq-form">
    <b>{x.manyTitle[mode]}</b>
    <p className="eq-hint">{x.manyHint[mode]}</p>
    <div className="eq-row">
      <label><span>{x.target[mode]}</span><input type="number" min="1" max={mode === 'enhance' ? 20 : 100} value={target} onChange={e => setTarget(e.target.value)} /></label>
      {mode === 'enchant' && <label><span>{x.maxTries}</span><input type="number" min="1" value={maxTries} onChange={e => setMaxTries(e.target.value)} /></label>}
      <button className="btn primary" disabled={busy || !ordered.length || !(Number(target) >= 1)} onClick={() => api.equipment.many({ ids: ordered, mode, target: Number(target), maxTries: Number(maxTries) }).catch(() => {})}>{fill(x.manyRun, { n: ordered.length })}</button>
    </div>
    {res?.rows?.length > 0 && <div className="eq-batch-result"><b>{x.result}{res.running ? ' …' : ''}</b><div>{res.rows.map((r, i) => <span key={i} className={`eq-batch-row ${['ok', 'already'].includes(r.result) ? 'ok' : ['error', 'noStone', 'noOre', 'noScroll'].includes(r.result) ? 'bad' : ''}`}>{r.name}: {r.from ?? '?'} → {r.to ?? '?'} · {x.manyRes[r.result] || r.result}{r.detail ? ` (${r.detail})` : ''}</span>)}</div></div>}
    <div className="table-panel"><SortTable><thead><tr><th className="select-col"><input type="checkbox" checked={allOn} onChange={() => setPicked(allOn ? new Set() : new Set(rows.map(r => r.id)))} aria-label={x.selectAll} /></th><th>{x.name}</th><th>{x.target[mode].replace(/^[^ ]+ /, '')}</th><th>{x.equippedBy}</th></tr></thead>
      <tbody>{rows.map(g => <tr key={g.id} onClick={() => toggle(g.id)} className={picked.has(g.id) ? 'selected-row-soft' : ''}>
        <td className="select-col"><input type="checkbox" checked={picked.has(g.id)} onChange={() => toggle(g.id)} onClick={e => e.stopPropagation()} /></td>
        <td>{RARITY_EMOJI[g.rarity]} <b>{g.name}</b> <span className="muted-text">+{g.level} · R{g.refine}{g.hasEnchant ? ` · %${g.enchantPct}` : ''}</span></td>
        <td><b>{value(g)}</b></td>
        <td>{g.equippedBy || <span className="muted-text">{x.inBag}</span>}</td>
      </tr>)}</tbody></SortTable></div>
  </div>;
}

// Roster: put gear on / take it off.
export function RosterTab({ roster, gear, t, busy, toast }) {
  const x = useX(t);
  const [ask, setAsk] = useState(false);
  const byId = useMemo(() => new Map(gear.map(g => [g.id, g])), [gear]);
  const free = type => gear.filter(g => g.type === type && !g.equipped).sort((a, b) => RARITIES.indexOf(b.rarity) - RARITIES.indexOf(a.rarity) || b.level - a.level);
  const run = p => p.catch(e => toast(e.message, 'error'));
  return <>
    <div className="panel pg-bar"><b>{x.rosterTitle}</b><span className="sp" />
      <button className="btn ghost" disabled={busy || !roster.length} onClick={() => run(api.equipment.quickEquip(null))}>{x.quickAll}</button>
      <button className="btn danger-soft" disabled={busy || !roster.length} onClick={() => setAsk(true)}>{x.offAll}</button>
    </div>
    <p className="eq-hint">{x.rosterHint}</p>
    {ask && <div className="panel eq-confirm"><span className="bad-text">{x.offAllAsk}</span><button className="btn ghost" onClick={() => setAsk(false)}>{x.cancel}</button><button className="btn danger" onClick={() => { setAsk(false); run(api.equipment.unequipAll()); }}>{x.yes}</button></div>}
    <div className="panel table-panel"><SortTable><thead><tr><th>{x.player}</th>{SLOTS.map(s => <th key={s}>{cap(s)}</th>)}<th /></tr></thead>
      <tbody>{roster.map(p => <tr key={p.playerId}>
        <td><b>{p.name}</b><small className="cell-sub">{p.slot || x.bench} · {p.position} {p.rating}</small></td>
        {SLOTS.map(s => { const g = p.gear[s] ? byId.get(p.gear[s]) : null; return <td key={s} className="eq-slot-cell">
          {g ? <span className="eq-on">{RARITY_EMOJI[g.rarity]} {g.name} +{g.level}<button className="link-btn" disabled={busy} title="×" onClick={() => run(api.equipment.unequip(p.playerId, s))}>×</button></span>
            : <select value="" disabled={busy || !free(s).length} onChange={e => e.target.value && run(api.equipment.equip(p.playerId, e.target.value))}><option value="">{free(s).length ? x.pick : x.empty}</option>{free(s).map(i => <option key={i.id} value={i.id}>{RARITY_EMOJI[i.rarity]} {i.name} +{i.level} R{i.refine}</option>)}</select>}
        </td>; })}
        <td className="actions"><button className="btn ghost small" disabled={busy} onClick={() => run(api.equipment.quickEquip([p.playerId]))}>{x.quick}</button><button className="btn ghost small" disabled={busy || !Object.values(p.gear).some(Boolean)} onClick={() => run(api.equipment.unequip(p.playerId, null))}>{x.offPlayer}</button></td>
      </tr>)}</tbody></SortTable></div>
  </>;
}

// Skills: one plan, many accounts at once (level 30+ only).
export function SkillPlan({ state, t, toast }) {
  const x = useX(t);
  const sk = state.skills || {};
  const accounts = (state.accounts || []).filter(a => (levelOf(state, a.id) || 0) >= 30);
  const [catalog, setCatalog] = useState([]);
  const [plan, setPlan] = useState(() => sk.plan || Object.fromEntries(POSITIONS.map(p => [p, [null, null, null]])));
  const [ids, setIds] = useState([]);
  const [scope, setScope] = useState('all'); // the bench too by default (user 2026-12-26)
  useEffect(() => { api.skills?.catalog?.().then(c => setCatalog(c.skills || [])).catch(() => {}); }, []);
  useEffect(() => { if (sk.plan) setPlan(sk.plan); }, [JSON.stringify(sk.plan || null)]);
  const set = (pos, i, g) => setPlan(p => { const row = [...(p[pos] || [null, null, null])]; row[i] = g || null; return { ...p, [pos]: row }; });
  const running = Boolean(sk.auto?.running);
  const grpSk = useGroupedRows('skill-auto');
  const groups = ['OFFENSIVE', 'DEFENSIVE', 'UTILITY'];
  return <div className="panel eq-form sk-plan">
    <b>{x.planTitle}</b>
    <p className="eq-hint">{x.planHint}</p>
    <p className="eq-hint">{x.planNote}</p>
    <div className="table-panel"><SortTable><thead><tr><th>{x.pos}</th>{[1, 2, 3].map(n => <th key={n}>{fill(x.choice, { n })}</th>)}</tr></thead>
      <tbody>{POSITIONS.map(pos => <tr key={pos}><td><b>{pos}</b></td>{[0, 1, 2].map(i => <td key={i}><select value={plan[pos]?.[i] || ''} disabled={running} onChange={e => set(pos, i, e.target.value)}>
        <option value="">{x.noSkill}</option>
        {groups.map(gr => <optgroup key={gr} label={cap(gr)}>{catalog.filter(c => c.category === gr).map(c => <option key={c.group} value={c.group} title={c.effect}>{c.name} · {c.effect}</option>)}</optgroup>)}
      </select></td>)}</tr>)}</tbody></SortTable></div>
    <div className="eq-row">
      <AccountPicker accounts={accounts} ids={ids.filter(id => accounts.some(a => a.id === id))} setIds={setIds} x={x} storeKey="sk-plan" disabled={running} />
      <small className="muted-text">{x.only30}</small>
      <span className="sp" />
      <label className="muted-text">{x.scope} <select value={scope} disabled={running} onChange={e => setScope(e.target.value)}><option value="all">{x.scopeAll}</option><option value="starters">{x.scopeStarters}</option></select></label>
      <button className="btn ghost" disabled={running} onClick={() => api.settings.update({ skillPlan: plan }).then(() => toast(x.saved, 'success')).catch(e => toast(e.message, 'error'))}>{x.planSave}</button>
      {running ? <button className="btn danger-soft" onClick={() => api.skills.autoStop()}>{x.stop}</button>
        : <button className="btn primary" disabled={!ids.length} onClick={() => api.skills.auto(ids, plan, scope).catch(e => toast(e.message, 'error'))}>{fill(x.planRun, { n: ids.length })}</button>}
    </div>
    {sk.auto?.rows?.length > 0 && <div className="table-panel"><SortTable><thead><tr><th>{x.player}</th><th>{x.result}</th></tr></thead>
      <tbody>{grpSk(asAccounts(sk.auto.rows), r => <tr key={r.accountId}>
        <td><b>{r.name}</b></td>
        <td><span className={`pill ${r.status === 'done' ? 'ok' : r.status === 'error' ? 'bad' : r.status === 'running' ? 'warn' : 'muted'}`}><i />{x.autoRes[r.status] || r.status}</span>
          {r.status === 'done' && <> <span className="muted-text">{fill(x.got, { hit: (r.players || []).filter(p => p.choice).length, total: (r.players || []).length, shuffles: r.shuffles, changes: r.changes })}</span>
            <div className="sk-got">{(r.players || []).map(p => <span key={p.name} className={p.choice ? 'ok' : ''}>{p.pos} {p.name}: {TIER_EMOJI[p.tier] || ''} {p.skill}{p.choice ? ` (${p.choice})` : ''}</span>)}</div></>}
          {r.error && <small className="bad-text"> {r.error}</small>}</td>
      </tr>, groupRowOf(2, g => <td className="muted-text">{g.filter(r => r.status === 'done').length}/{g.length}{g.some(r => r.status === 'error') ? <span className="bad-text"> · {g.filter(r => r.status === 'error').length} ✗</span> : ''}</td>))}</tbody></SortTable></div>}
  </div>;
}

// Dismantle (user 2026-11-18): every chosen account at once; pieces below both limits go.
export function DismantleBatch({ state, t, toast, accountId, batch, busy, gear = [] }) {
  const x = useX(t);
  const accounts = state.accounts || [];
  const [ids, setIds] = useState(() => (accountId ? [accountId] : []));
  const [plus, setPlus] = useState('7');
  const [rarity, setRarity] = useState('EPIC');
  const [ask, setAsk] = useState(false);
  const running = Boolean(batch?.running);
  const mine = batch?.mode === 'dismantle';
  const p = Math.floor(Number(plus));
  const okLimits = p >= 1 && RARITIES.indexOf(rarity) >= 1;
  const below = RARITIES[RARITIES.indexOf(rarity) - 1];
  const preview = okLimits ? gear.filter(g => !g.equipped && g.level < p && RARITIES.indexOf(g.rarity) < RARITIES.indexOf(rarity)).length : 0;
  const openName = accounts.find(a => a.id === accountId)?.name;
  const run = () => { setAsk(false); api.equipment.dismantle({ accountIds: ids, maxPlus: p, maxRarity: rarity }).catch(e => toast(e.message, 'error')); };
  return <div className="panel eq-form">
    <b>{x.disTitle}</b>
    <p className="eq-hint">{x.disHint}</p>
    <div className="eq-row">
      <AccountPicker accounts={accounts} ids={ids} setIds={setIds} x={x} storeKey="eq-dismantle" disabled={running} />
      <label><span>{x.disPlus}</span><input type="number" min="1" max="30" value={plus} disabled={running} onChange={e => setPlus(e.target.value)} /></label>
      <label><span>{x.disRarity}</span><select value={rarity} disabled={running} onChange={e => setRarity(e.target.value)}>{RARITIES.slice(1).map(r => <option key={r} value={r}>{RARITY_EMOJI[r]} {cap(r)}</option>)}</select></label>
      {running ? <><span className="pill warn"><i />{fill(x.progress, { done: batch.done, total: batch.total, account: batch.account || '' })}</span><button className="btn danger-soft" onClick={() => api.equipment.batchStop()}>{x.stop}</button></>
        : <button className="btn danger" disabled={busy || !ids.length || !okLimits} onClick={() => setAsk(true)}>{fill(x.disRun, { n: ids.length })}</button>}
    </div>
    {okLimits && <p className="muted-text">{fill(x.disWhat, { p: p - 1, r: cap(below) })}{openName ? ` · ${fill(x.disPreview, { acc: openName, n: preview })}` : ''}</p>}
    {ask && <div className="panel eq-confirm"><span className="bad-text">{fill(x.disAsk, { n: ids.length, p: p - 1, r: cap(below) })}</span><button className="btn ghost" onClick={() => setAsk(false)}>{x.cancel}</button><button className="btn danger" onClick={run}>{x.disYes}</button></div>}
    {mine && batch.results?.length > 0 && <div className="eq-batch-result"><b>{x.result}</b><div>{batch.results.map((r, i) => <span key={i} className={`eq-batch-row ${r.result === 'dismantled' ? 'ok' : r.result === 'error' ? 'bad' : ''}`}>{r.account}: {x.disRes[r.result] || r.result}{r.detail ? ` (${r.detail})` : ''}</span>)}</div></div>}
  </div>;
}

// First five (user 2026-12-11): craft the missing gear at a quality and put the best on the first
// five, on many accounts at once.
const BASE_OF = { LEGENDARY: ['All-Star', 'EPIC'], MYTHIC: ["Legend's", 'LEGENDARY'] };
export function OutfitBatch({ state, t, toast, accountId, batch, busy }) {
  const x = useX(t);
  const accounts = state.accounts || [];
  const [ids, setIds] = useState(() => (accountId ? [accountId] : []));
  const [rarity, setRarity] = useState('EPIC');
  const [base, setBase] = useState('make');
  const [worn, setWorn] = useState(false);
  const [who, setWho] = useState('five');
  const [ask, setAsk] = useState(false);
  const running = Boolean(batch?.running);
  const mine = batch?.mode === 'outfit';
  const b = BASE_OF[rarity];
  const run = () => { setAsk(false); api.equipment.outfit({ accountIds: ids, rarity, base, worn, who }).catch(e => toast(e.message, 'error')); };
  return <div className="panel eq-form">
    <b>{x.outTitle}</b>
    <p className="eq-hint">{x.outHint}</p>
    <div className="eq-row">
      <AccountPicker accounts={accounts} ids={ids} setIds={setIds} x={x} storeKey="eq-outfit" disabled={running} />
      <label><span>{x.outRarity}</span><select value={rarity} disabled={running} onChange={e => setRarity(e.target.value)}>{[...RARITIES].reverse().map(r => <option key={r} value={r}>{RARITY_EMOJI[r]} {cap(r)}</option>)}</select></label>
      <label><span>{x.outWho}</span><select value={who} disabled={running} onChange={e => setWho(e.target.value)}>{['five', 'bench', 'all'].map(w => <option key={w} value={w}>{x.who[w]}</option>)}</select></label>
      {running ? <><span className="pill warn"><i />{fill(x.progress, { done: batch.done, total: batch.total, account: batch.account || '' })}</span><button className="btn danger-soft" onClick={() => api.equipment.batchStop()}>{x.stop}</button></>
        : <button className="btn primary" disabled={busy || !ids.length} onClick={() => setAsk(true)}>{fill(x.outRun, { n: ids.length })}</button>}
    </div>
    {b && <div className="eq-row">
      <span className="warn-text">⚠ {fill(x.outBaseWarn, { r: cap(rarity), b: b[0] })}</span>
      <label className="check-row"><input type="radio" checked={base === 'make'} disabled={running} onChange={() => setBase('make')} />{fill(x.outBaseMake, { b: b[0], s: cap(b[1]) })}</label>
      <label className="check-row"><input type="radio" checked={base === 'ready'} disabled={running} onChange={() => setBase('ready')} />{x.outBaseReady}</label>
      <label className="check-row"><input type="checkbox" checked={worn} disabled={running} onChange={e => setWorn(e.target.checked)} />{x.outWorn}</label>
    </div>}
    {ask && <div className="panel eq-confirm"><span>{fill(x.outAsk, { n: ids.length, r: cap(rarity), w: x.who[who] })}</span><button className="btn ghost" onClick={() => setAsk(false)}>{x.cancel}</button><button className="btn primary" onClick={run}>{x.outYes}</button></div>}
    {mine && batch.results?.length > 0 && <div className="eq-batch-result"><b>{x.result}</b><div>{batch.results.map((r, i) => <span key={i} className={`eq-batch-row ${r.result === 'done' && !r.short?.length && !r.failed ? 'ok' : r.result === 'error' ? 'bad' : ''}`}>{r.account}: {r.result === 'done' ? (r.noPlayers ? x.outNoPlayers : fill(x.outRow, { c: r.crafted || 0, e: r.equipped || 0 })) : (x.outRes[r.result] || r.result)}{r.short?.length ? ` · ${fill(x.outShort, { s: r.short.join('; ') })}` : ''}{r.detail ? ` (${r.detail})` : ''}{r.error ? ` (${r.error})` : ''}</span>)}</div></div>}
    <details className="pvp-how"><summary>{t.lang === 'tr' ? 'Nasıl çalışır?' : 'How does it work?'}</summary><ul>{x.howOutfit.map(l => <li key={l}>{l}</li>)}</ul></details>
  </div>;
}

const RAR_SHORT = { EXCLUSIVE: 'EX', MYTHIC: 'M', LEGENDARY: 'L', EPIC: 'E', RARE: 'R', UNCOMMON: 'U', COMMON: 'C' };
const EX_TYPES = ['JERSEY', 'PANTS', 'SLEEVES', 'HEADBAND', 'SHOES'];
// Exclusive pieces: scan, then the user confirms / chooses the player of every piece (never random).
export function ExclusiveBatch({ state, t, toast, accountId, batch, busy }) {
  const x = useX(t);
  const accounts = state.accounts || [];
  const [ids, setIds] = useState(() => (accountId ? [accountId] : []));
  const [rows, setRows] = useState(null);
  const [choice, setChoice] = useState({});
  const [ask, setAsk] = useState(false);
  const grp = useGroupedRows('eq-exclusive');
  const running = Boolean(batch?.running);
  const scanning = running && batch?.mode === 'exclusiveScan';
  useEffect(() => {
    if (batch?.mode === 'exclusiveScan' && !batch.running) { setRows((batch.results || []).filter(r => r.result === 'done' && r.slots?.length)); setChoice({}); }
  }, [batch?.mode, batch?.running]);
  const key = (r, s, k) => `${r.accountId}|${s.type}|${k}`;
  const pickOf = (r, s, k) => choice[key(r, s, k)] ?? s.units[k]?.auto?.playerId ?? '';
  const picks = (rows || []).flatMap(r => r.slots.flatMap(s => s.units.map((u, k) => {
    const c = s.candidates.find(c => c.playerId === pickOf(r, s, k));
    return c ? { accountId: r.accountId, recipeId: c.recipeId, playerId: c.playerId } : null;
  }))).filter(Boolean);
  const label = c => `${c.name}${c.rating ? ` (${c.rating})` : ''} · ${x.exOwn} ${c.own} · ${EX_TYPES.map(tp => `${x.slotNames[tp]} ${RAR_SHORT[c.gear?.[tp]] || '—'}`).join(' · ')}`;
  const run = () => { setAsk(false); api.equipment.exclusiveCraft({ picks }).catch(e => toast(e.message, 'error')); };
  const crafted = batch?.mode === 'exclusiveCraft' ? batch.results : null;
  return <div className="panel eq-form">
    <b>{x.exTitle}</b>
    <p className="eq-hint">{x.exHint}</p>
    <div className="eq-row">
      <AccountPicker accounts={accounts} ids={ids} setIds={setIds} x={x} storeKey="eq-exclusive" disabled={running} />
      {running ? <><span className="pill warn"><i />{fill(x.progress, { done: batch.done, total: batch.total, account: batch.account || '' })}</span><button className="btn danger-soft" onClick={() => api.equipment.batchStop()}>{x.stop}</button></>
        : <><button className="btn ghost" disabled={busy || !ids.length} onClick={() => api.equipment.exclusiveScan({ accountIds: ids }).catch(e => toast(e.message, 'error'))}>{fill(x.exScan, { n: ids.length })}</button>
          <button className="btn primary" disabled={busy || !picks.length} onClick={() => setAsk(true)}>{fill(x.exRun, { n: picks.length })}</button></>}
    </div>
    {ask && <div className="panel eq-confirm"><span>{fill(x.exAsk, { n: picks.length })}</span><button className="btn ghost" onClick={() => setAsk(false)}>{x.cancel}</button><button className="btn primary" onClick={run}>{x.outYes}</button></div>}
    {rows && !scanning && (!rows.length ? <p className="muted-text">{x.exEmpty}</p>
      : <div className="table-panel"><SortTable><thead><tr><th>{x.exAccount}</th><th>{x.exSlots}</th></tr></thead>
        <tbody>{grp(asAccounts(rows.map(r => ({ ...r, name: r.account }))), r => <tr key={r.accountId}>
          <td><b>{r.account}</b></td>
          <td>{r.slots.map(s => <div key={s.type} className="eq-ex-slot"><b>{x.slotNames[s.type]}</b> <small className="muted-text">{s.essence} {s.essenceName}</small>
            {!s.candidates.length ? <small className="muted-text"> · {x.exNone}</small> : s.units.map((u, k) => {
              const other = new Set(s.units.map((_, j) => (j === k ? null : pickOf(r, s, j))).filter(Boolean));
              return <span key={k} className="eq-ex-pick"><select value={pickOf(r, s, k)} disabled={running} onChange={e => setChoice(c => ({ ...c, [key(r, s, k)]: e.target.value }))}>
                <option value="">{x.exSkip}</option>
                {s.candidates.map(c => <option key={c.playerId} value={c.playerId} disabled={other.has(c.playerId)}>{label(c)}</option>)}
              </select>{u.auto && pickOf(r, s, k) === u.auto.playerId ? <small className="ok-text"> {x.exAuto}</small> : null}</span>;
            })}</div>)}</td>
        </tr>, groupRowOf(2))}</tbody></SortTable></div>)}
    {crafted?.length > 0 && <div className="eq-batch-result"><b>{x.result}</b><div>{crafted.map((r, i) => <span key={i} className={`eq-batch-row ${r.result === 'done' && !r.failed && !r.short?.length ? 'ok' : r.result === 'error' ? 'bad' : ''}`}>{r.account}: {r.result === 'done' ? fill(x.exRow, { c: r.crafted || 0, e: r.equipped || 0 }) : (x.outRes[r.result] || r.result)}{r.short?.length ? ` · ${fill(x.outShort, { s: r.short.join(', ') })}` : ''}{r.detail || r.error ? ` (${r.detail || r.error})` : ''}</span>)}</div></div>}
  </div>;
}

// Convert Fabric → Refine Stone on many accounts at once: a max (or all) per rarity, 100 a write.
export function ConvertBatch({ state, t, toast, accountId, batch, busy }) {
  const x = useX(t);
  const accounts = state.accounts || [];
  const [ids, setIds] = useState(() => (accountId ? [accountId] : []));
  const [limits, setLimits] = useState({});
  const [ask, setAsk] = useState(false);
  const running = Boolean(batch?.running);
  const mine = batch?.mode === 'convertBatch';
  const chosen = RARITIES.filter(r => limits[r] === 'all' || Math.floor(Number(limits[r])) > 0);
  const what = chosen.map(r => `${cap(r)} ${limits[r] === 'all' ? x.cvAll : Math.floor(Number(limits[r]))}`).join(', ');
  const setOne = (r, v) => setLimits(l => ({ ...l, [r]: v }));
  const run = () => { setAsk(false); api.equipment.convertBatch({ accountIds: ids, limits: Object.fromEntries(chosen.map(r => [r, limits[r] === 'all' ? 'all' : Math.floor(Number(limits[r]))])) }).catch(e => toast(e.message, 'error')); };
  return <div className="panel eq-form">
    <b>{x.cvTitle}</b>
    <p className="eq-hint">{x.cvHint}</p>
    <div className="eq-row">
      <AccountPicker accounts={accounts} ids={ids} setIds={setIds} x={x} storeKey="eq-convert-batch" disabled={running} />
      {running ? <><span className="pill warn"><i />{fill(x.progress, { done: batch.done, total: batch.total, account: batch.account || '' })}</span><button className="btn danger-soft" onClick={() => api.equipment.batchStop()}>{x.stop}</button></>
        : <button className="btn primary" disabled={busy || !ids.length || !chosen.length} onClick={() => setAsk(true)}>{fill(x.cvRun, { n: ids.length })}</button>}
    </div>
    <div className="eq-row">{RARITIES.map(r => <label key={r}><span>{RARITY_EMOJI[r]} {cap(r)} · {x.cvMax}</span>
      <span className="eq-convert-limit"><input type="number" min="0" value={limits[r] === 'all' ? '' : (limits[r] ?? '')} placeholder={limits[r] === 'all' ? x.cvAll : '0'} disabled={running || limits[r] === 'all'} onChange={e => setOne(r, e.target.value)} />
        <label className="eq-check"><input type="checkbox" checked={limits[r] === 'all'} disabled={running} onChange={e => setOne(r, e.target.checked ? 'all' : '')} />{x.cvAll}</label></span></label>)}</div>
    {ask && <div className="panel eq-confirm"><span>{fill(x.cvAsk, { n: ids.length, w: what })}</span><button className="btn ghost" onClick={() => setAsk(false)}>{x.cancel}</button><button className="btn primary" onClick={run}>{x.outYes}</button></div>}
    {mine && batch.results?.length > 0 && <div className="eq-batch-result"><b>{x.result}</b><div>{batch.results.map((r, i) => <span key={i} className={`eq-batch-row ${r.result === 'done' && r.converted ? 'ok' : r.result === 'error' ? 'bad' : ''}`}>{r.account}: {r.result === 'done' ? (r.converted ? `${fill(x.cvRow, { s: r.converted })} (${Object.entries(r.stones || {}).map(([k, v]) => `${k} ${v}`).join(', ')})` : x.cvNone) : (x.outRes[r.result] || r.result)}{r.detail ? ` (${r.detail})` : ''}</span>)}</div></div>}
  </div>;
}

// Refine the gear at a quality and up on many accounts at once (Mythic → Exclusive → Legendary → Epic).
export function RefineBatch({ state, t, toast, accountId, batch, busy }) {
  const x = useX(t);
  const accounts = state.accounts || [];
  const [ids, setIds] = useState(() => (accountId ? [accountId] : []));
  const [rarity, setRarity] = useState('LEGENDARY');
  const [target, setTarget] = useState('5');
  const [worn, setWorn] = useState(true);
  const [ask, setAsk] = useState(false);
  const running = Boolean(batch?.running);
  const mine = batch?.mode === 'refineBatch';
  const p = Math.floor(Number(target));
  const ok = p >= 1 && p <= 50;
  const run = () => { setAsk(false); api.equipment.refineBatch({ accountIds: ids, rarity, target: p, worn }).catch(e => toast(e.message, 'error')); };
  return <div className="panel eq-form">
    <b>{x.rfTitle}</b>
    <p className="eq-hint">{x.rfHint}</p>
    <div className="eq-row">
      <AccountPicker accounts={accounts} ids={ids} setIds={setIds} x={x} storeKey="eq-refine-batch" disabled={running} />
      <label><span>{x.rfMin}</span><select value={rarity} disabled={running} onChange={e => setRarity(e.target.value)}>{Object.entries(x.rfGroups).map(([k, v]) => <option key={k} value={k}>{RARITY_EMOJI[k] || '⭐'} {v}</option>)}</select></label>
      <label><span>{x.rfTarget}</span><input type="number" min="1" max="50" value={target} disabled={running} onChange={e => setTarget(e.target.value)} /></label>
      <label className="eq-check"><input type="checkbox" checked={worn} disabled={running} onChange={e => setWorn(e.target.checked)} />{x.rfWorn}</label>
      {running ? <><span className="pill warn"><i />{fill(x.progress, { done: batch.done, total: batch.total, account: batch.account || '' })}</span><button className="btn danger-soft" onClick={() => api.equipment.batchStop()}>{x.stop}</button></>
        : <button className="btn primary" disabled={busy || !ids.length || !ok} onClick={() => setAsk(true)}>{fill(x.rfRun, { n: ids.length })}</button>}
    </div>
    {ask && <div className="panel eq-confirm"><span>{fill(x.rfAsk, { n: ids.length, r: x.rfGroups[rarity], p, w: worn ? x.rfWhichWorn : x.rfWhichAll })}</span><button className="btn ghost" onClick={() => setAsk(false)}>{x.cancel}</button><button className="btn primary" onClick={run}>{x.outYes}</button></div>}
    {mine && batch.results?.length > 0 && <div className="eq-batch-result"><b>{x.result}</b><div>{batch.results.map((r, i) => <span key={i} className={`eq-batch-row ${r.result === 'done' && !r.oreOut && r.reached === r.pieces ? 'ok' : r.result === 'error' ? 'bad' : ''}`}>{r.account}: {r.result === 'done' ? fill(x.rfRow, { a: r.reached || 0, p: r.pieces || 0, t: p }) : (x.outRes[r.result] || r.result)}{r.oreOut ? ` · ${x.rfOre}` : ''}{r.detail ? ` (${r.detail})` : ''}</span>)}</div></div>}
  </div>;
}

// Bulk enchant (user 2026-12-31): the refine batch's twin on the Enchant tab.
export function EnchantBatch({ state, t, toast, accountId, batch, busy }) {
  const x = useX(t);
  const accounts = state.accounts || [];
  const [ids, setIds] = useState(() => (accountId ? [accountId] : []));
  const [rarity, setRarity] = useState('LEGENDARY');
  const [target, setTarget] = useState('20');
  const [tries, setTries] = useState('10');
  const [worn, setWorn] = useState(true);
  const [ask, setAsk] = useState(false);
  const running = Boolean(batch?.running);
  const mine = batch?.mode === 'enchantBatch';
  const p = Math.floor(Number(target)), s = Math.floor(Number(tries));
  const ok = p >= 1 && p <= 100 && s >= 1 && s <= 1000;
  const run = () => { setAsk(false); api.equipment.enchantBatch({ accountIds: ids, rarity, target: p, maxTries: s, worn }).catch(e => toast(e.message, 'error')); };
  return <div className="panel eq-form">
    <b>{x.enTitle}</b>
    <p className="eq-hint">{x.enHint}</p>
    <div className="eq-row">
      <AccountPicker accounts={accounts} ids={ids} setIds={setIds} x={x} storeKey="eq-enchant-batch" disabled={running} />
      <label><span>{x.rfMin}</span><select value={rarity} disabled={running} onChange={e => setRarity(e.target.value)}>{Object.entries(x.enGroups).map(([k, v]) => <option key={k} value={k}>{RARITY_EMOJI[k] || '⭐'} {v}</option>)}</select></label>
      <label><span>{x.enTarget}</span><input type="number" min="1" max="100" value={target} disabled={running} onChange={e => setTarget(e.target.value)} /></label>
      <label><span>{x.enTries}</span><input type="number" min="1" max="1000" value={tries} disabled={running} onChange={e => setTries(e.target.value)} /></label>
      <label className="eq-check"><input type="checkbox" checked={worn} disabled={running} onChange={e => setWorn(e.target.checked)} />{x.rfWorn}</label>
      {running ? <><span className="pill warn"><i />{fill(x.progress, { done: batch.done, total: batch.total, account: batch.account || '' })}</span><button className="btn danger-soft" onClick={() => api.equipment.batchStop()}>{x.stop}</button></>
        : <button className="btn primary" disabled={busy || !ids.length || !ok} onClick={() => setAsk(true)}>{fill(x.enRun, { n: ids.length })}</button>}
    </div>
    {ask && <div className="panel eq-confirm"><span>{fill(x.enAsk, { n: ids.length, r: x.enGroups[rarity], p, s, w: worn ? x.rfWhichWorn : x.rfWhichAll })}</span><button className="btn ghost" onClick={() => setAsk(false)}>{x.cancel}</button><button className="btn primary" onClick={run}>{x.outYes}</button></div>}
    {mine && batch.results?.length > 0 && <div className="eq-batch-result"><b>{x.result}</b><div>{batch.results.map((r, i) => <span key={i} className={`eq-batch-row ${r.result === 'done' && !r.scrollOut && r.reached === r.pieces ? 'ok' : r.result === 'error' ? 'bad' : ''}`}>{r.account}: {r.result === 'done' ? fill(x.enRow, { a: r.reached || 0, p: r.pieces || 0, t: p, s: r.scrolls || 0 }) : (x.outRes[r.result] || r.result)}{r.scrollOut ? ` · ${x.enScroll}` : ''}{r.detail ? ` (${r.detail})` : ''}</span>)}</div></div>}
  </div>;
}

// Enhance what the first five wear at a quality and up, on many accounts at once.
export function StarterEnhanceBatch({ state, t, toast, accountId, batch, busy }) {
  const x = useX(t);
  const accounts = state.accounts || [];
  const [ids, setIds] = useState(() => (accountId ? [accountId] : []));
  const [rarity, setRarity] = useState('LEGENDARY');
  const [target, setTarget] = useState('7');
  const [ask, setAsk] = useState(false);
  const running = Boolean(batch?.running);
  const mine = batch?.mode === 'starEnhance';
  const p = Math.floor(Number(target));
  const ok = p >= 1 && p <= 20;
  const run = () => { setAsk(false); api.equipment.starterEnhance({ accountIds: ids, rarity, target: p }).catch(e => toast(e.message, 'error')); };
  return <div className="panel eq-form">
    <b>{x.seTitle}</b>
    <p className="eq-hint">{x.seHint}</p>
    <div className="eq-row">
      <AccountPicker accounts={accounts} ids={ids} setIds={setIds} x={x} storeKey="eq-star-enhance" disabled={running} />
      <label><span>{x.seMin}</span><select value={rarity} disabled={running} onChange={e => setRarity(e.target.value)}>{[...RARITIES].reverse().map(r => <option key={r} value={r}>{RARITY_EMOJI[r]} {cap(r)}</option>)}</select></label>
      <label><span>{x.seTarget}</span><input type="number" min="1" max="20" value={target} disabled={running} onChange={e => setTarget(e.target.value)} /></label>
      {running ? <><span className="pill warn"><i />{fill(x.progress, { done: batch.done, total: batch.total, account: batch.account || '' })}</span><button className="btn danger-soft" onClick={() => api.equipment.batchStop()}>{x.stop}</button></>
        : <button className="btn primary" disabled={busy || !ids.length || !ok} onClick={() => setAsk(true)}>{fill(x.seRun, { n: ids.length })}</button>}
    </div>
    {ask && <div className="panel eq-confirm"><span>{fill(x.seAsk, { n: ids.length, r: cap(rarity), p })}</span><button className="btn ghost" onClick={() => setAsk(false)}>{x.cancel}</button><button className="btn primary" onClick={run}>{x.outYes}</button></div>}
    {mine && batch.results?.length > 0 && <div className="eq-batch-result"><b>{x.result}</b><div>{batch.results.map((r, i) => <span key={i} className={`eq-batch-row ${r.result === 'done' && !r.stoneOut?.length && r.reached === r.pieces ? 'ok' : r.result === 'error' ? 'bad' : ''}`}>{r.account}: {r.result === 'done' ? fill(x.seRow, { a: r.reached || 0, p: r.pieces || 0, t: p }) : (x.outRes[r.result] || r.result)}{r.stoneOut?.length ? ` · ${fill(x.seStone, { s: r.stoneOut.join(', ') })}` : ''}{r.detail ? ` (${r.detail})` : ''}</span>)}</div></div>}
  </div>;
}
