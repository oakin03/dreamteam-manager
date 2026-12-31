import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { filOf } from '../i18n-fil';
import SortTable from './SortTable';
import { useGroupedRows, asAccounts, sumOf } from './AccountGroups';

// Office → Lonca (user 2026-12-04): one sub-tab per alliance our accounts are in (donations +
// buildings) and "Lonca puanları" (member points of every account). Reads only when a tab is
// opened or Refresh is pressed; nothing runs by itself.
const api = window.dreamteam;
const fill = (s, p = {}) => String(s).replace(/\{(\w+)\}/g, (_, k) => p[k] ?? '');
const LOCALE = { tr: 'tr-TR', en: 'en-US', fil: 'fil-PH' };
const num = (v, lang) => (v == null || !Number.isFinite(Number(v)) ? '—' : Number(v).toLocaleString(LOCALE[lang] || 'en-US'));
const MIN = 100;

const TEXT = {
  tr: {
    tasks: 'Görevler', gtTitle: 'Sign Free Agent (lonca görevi)', gtRead: 'Görevleri oku', gtStart: 'Başlat ({n})', gtStop: 'Durdur', gtMissing: 'Eksikleri seç', gtTask: 'Görev', gtState: 'Durum',
    gtHint: 'Seçili lonca hesaplarında Sign Free Agent görevini bitirir: Scout\'tan (kendi ya da arkadaşının) TK\'nin yettiği bir oyuncu alınır ve hemen kovulur. 50 TK altı hesap hata verir. Kadro doluysa yedekteki bir oyuncu (1 maaşlı olanlar asla) ekipman / yetenekleri çıkarılıp 999.999 TIX\'e pazara konur, iş bitince geri çekilir ve her şey geri takılır.',
    gtDone: 'Tamam', gtClaimed: 'Tamam · ödül alındı', gtOpen: 'Eksik', gtUnknown: '—', gtStarted: '{n} hesapta başladı', gtNoAlliance: 'Loncada değil',
    gtSt: { waiting: 'Sırada', signingIn: 'Giriş yapılıyor', searching: 'Scout aranıyor', waitFriend: 'Arkadaş Scout\'u bekleniyor ({time})', parking: 'Yedek pazara konuyor', signing: 'İmzalanıyor', firing: 'Kovuluyor', restoring: 'Yedek geri alınıyor', done: 'Tamamlandı', already: 'Zaten bitmişti', failed: 'Hata', stopped: 'Durduruldu' },
    points: 'Lonca puanları', refresh: 'Yenile', reading: 'Okunuyor…', scanning: 'Loncalar taranıyor…', none: 'Hesaplarımızın olduğu bir lonca bulunamadı.',
    readAt: 'Okundu: {time}', account: 'Hesap', role: 'Rol', tk: 'TK', amount: 'Bağış', result: 'Sonuç', alliance: 'Lonca', mp: 'Lonca puanı (MP)', total: 'Toplam',
    roles: { Leader: 'Lider', 'Deputy Leader': 'Lider yardımcısı', Council: 'Konsey', member: 'Üye' },
    common: 'Ortak miktar', apply: 'Hepsine uygula', selAll: 'Tümünü seç', selClear: 'Tümünü kaldır', donate: 'Bağış yap ({n})', donating: 'Bağış yapılıyor… {done}/{total}',
    donateHint: 'En az 100 TK. Günün ilk bağışı loncaya +5 katkı ve hesaba +3 lonca puanı verir; sonrakiler yalnızca fon ekler. Yeni üye 1 gün bekler. Günlük rutin zaten her gün 100 TK bağışlar.',
    confirmTitle: 'Bağış yapılsın mı?', confirmText: '{n} hesaptan toplam {total} TK {alliance} loncasına bağışlanacak.', skipped: '{n} hesap atlanacak (100 altı ya da TK yetmiyor).', yes: 'Evet, bağış yap', cancel: 'Vazgeç',
    ok: '{amount} TK bağışlandı', why: { noAmount: 'Miktar yok', belowMin: 'En az 100', noFunds: 'TK yetmiyor' },
    done: '{ok} bağış · {total} TK · {failed} hata · {skipped} atlandı',
    buildings: 'Lonca binaları', funds: 'Lonca fonu', contribution: 'Katkı puanı', level: 'Seviye', effect: 'Etki', nextCost: 'Sonraki seviye', upgrade: 'Geliştir', upgrading: 'Geliştiriliyor…', maxed: 'En üst seviye',
    readOnly: 'Binaları yalnızca lonca lideri geliştirebilir; bu loncanın lideri bizim hesabımız değil, binalar sadece gösterilir.', via: 'Geliştirme {name} (lider) hesabıyla yapılır.',
    block: { order: 'Önce düşük binalar', funds: 'Fon yetmiyor', contribution: 'Katkı yetmiyor', max: 'En üst seviye', full: 'Lonca dolu' },
    upTitle: 'Bina geliştirilsin mi?', upText: '{building}: seviye {from} → {to}. Loncadan {funds} fon ve {contribution} katkı puanı harcanır.', yesUp: 'Evet, geliştir', upDone: '{building} seviye {level} oldu',
    eff: { members: '{v} üye kapasitesi', salaryCap: '+{v} maaş tavanı', equipRate: '+%{v} ekipman yükseltme şansı', strategyXp: '+{v} strateji XP / maç' },
    bNames: { ADMINISTRATIVE_CENTER: 'Yönetim Merkezi', SKYSCRAPER: 'Gökdelen', EQUIPMENT_CENTER: 'Ekipman Merkezi', STRATEGY_CENTER: 'Strateji Merkezi' },
    members: 'Üye: {n}/{cap}', ourMembers: 'Bizim hesaplar: {n}',
    requests: 'Katılma istekleri', noRequests: 'Bekleyen istek yok.', team: 'Takım', wl: 'G / M', accept: 'Kabul et', reject: 'Reddet', acceptAll: 'Tümünü kabul et ({n})', rejectAll: 'Tümünü reddet ({n})', working: 'İşleniyor… {done}/{total}',
    reqReadOnly: 'İstekleri yalnızca Lider, Lider yardımcısı ya da Konsey görür ve yanıtlar; bu loncada bu rolde hesabımız yok.', reqVia: 'İstekler {name} ({role}) hesabıyla yanıtlanır.',
    accTitle: 'Tümü kabul edilsin mi?', accText: '{n} istek sırayla, aralarında kısa beklemeyle kabul edilecek. Lonca dolunca durur (şu an {members}/{cap}).', rejTitle: 'Tümü reddedilsin mi?', rejText: '{n} istek reddedilecek.',
    reqDone: '{ok} istek işlendi · {failed} hata{full}', fullNote: ' · lonca doldu, {n} istek kaldı',
    noAlliance: 'Loncada değil', pointsHint: 'Lonca puanı (MP, lonca mağazasının parası) oyun tarafından yalnızca lonca üyelerine gösterilir: her lonca için bir hesapla bir okuma yapılır. Loncası olmayan hesabın puanı okunamaz.', pointsErr: '{alliance}: okunamadı · {error}',
    how: 'Nasıl çalışır?',
    howList: [
      'Bölüm açılınca loncalar ve üyeleri oturum açmadan bir kez taranır; hesaplarımızın olduğu her lonca kendi sekmesinde, adıyla görünür. Yenile tekrar tarar; sürekli tarama yoktur.',
      'Lonca sekmesi açılınca oradaki hesaplarımızın TK değeri hemen okunur (oturum açmadan, birkaç bağlantıyla) ve binalar lonca hesaplarımızdan biriyle bir kez okunur.',
      'Bağış: her satıra ayrı miktar yazılabilir; Ortak miktar + Hepsine uygula işaretli satırların hepsine aynı miktarı yazar. Bağış yap yalnızca işaretli satırları, onay penceresinde toplamı gösterdikten sonra bağışlar (en fazla 200 hesap aynı anda). En az 100 TK; TK\'si yetmeyen hesap atlanır. Sonuç satırda görünür, Aktivite\'ye tek özet yazılır.',
      'Binalar: Yönetim Merkezi (üye kapasitesi), Gökdelen (maaş tavanı), Ekipman Merkezi (ekipman yükseltme şansı), Strateji Merkezi (maç başına strateji XP). En üst seviye 5. Sonraki seviye n için loncadan 5000×n fon ve 1000×n katkı puanı gider. En yüksek seviyedeki bina, diğerleri ona yetişmeden geliştirilemez.',
      'Geliştirmeyi oyun yalnızca lonca liderine izin verir: lider bizim hesabımızsa Geliştir düğmesi o hesapla çalışır (onaydan sonra); değilse binalar yalnızca gösterilir.',
      'Lonca sekmesinin başında üye sayısı ve kapasite görünür (ör. 30/50; kapasite Yönetim Merkezi seviyesinden gelir).',
      'Katılma istekleri: oyun bunları yalnızca Lider, Lider yardımcısı ve Konsey\'e gösterir. Bu rollerden birinde hesabımız varsa istekler o hesapla okunur; her isteğe Kabul et / Reddet, ayrıca onaylı Tümünü kabul et / Tümünü reddet vardır. Oyunda toplu kabul yoktur: istekler tek tek, aralarında kısa beklemeyle kabul edilir ve lonca dolunca durulur. Tümünü reddet oyunun kendi "hepsini reddet" isteğini kullanır.',
      'Lonca puanları sekmesi yalnızca açılınca ve Yenile\'ye basınca okur: tüm hesaplar, loncası, lonca puanı (MP) ve katkı puanı; isim önekine göre gruplu, toplamıyla.',
      'Görevler sekmesi: lonca hesaplarımızın Sign Free Agent görevi açılınca bir kez okunur (oturum açmadan). Başlat yalnızca seçili, loncada olan ve görevi bitmemiş hesaplarda çalışır (aynı anda 10 hesap; o hesabın Auto Play\'i işi bitince geri başlar). Hesap Scout\'undan TK\'sinin yettiği en ucuz oyuncuyu alır; kendi Scout\'unda yoksa arkadaşlarının Scout\'una bakar (arkadaş Scout\'u yalnızca sıfırlanmadan önceki son 10 dakikada imzalar, en fazla 20 dk beklenir). Oyuncu hemen kovulur. 50 TK altı hesap hata verir. Kadro doluysa (11) yedekteki bir oyuncu (1 maaşlılar asla) ekipman ve yetenekleri çıkarılıp 999.999 TIX\'e pazara konur; iş bitince pazardan geri çekilir, ekipman / yetenekler geri takılır ve ilk beş kontrol edilir. Görev ödülü her zamanki gibi toplanır (Auto Play 10 dakikada bir ya da Ödülleri topla).'
    ]
  },
  en: {
    tasks: 'Tasks', gtTitle: 'Sign Free Agent (alliance task)', gtRead: 'Read tasks', gtStart: 'Start ({n})', gtStop: 'Stop', gtMissing: 'Select open ones', gtTask: 'Task', gtState: 'State',
    gtHint: 'Finishes the Sign Free Agent task on the chosen alliance accounts: a player the account\'s TK covers is signed from a Scout (its own or a friend\'s) and fired at once. An account under 50 TK fails. With a full roster a bench player (never a salary-1 player) has its equipment / skills taken off and is listed at 999,999 TIX, then taken back and dressed again when it is over.',
    gtDone: 'Done', gtClaimed: 'Done · reward claimed', gtOpen: 'Open', gtUnknown: '—', gtStarted: 'Started on {n} account(s)', gtNoAlliance: 'Not in an alliance',
    gtSt: { waiting: 'Queued', signingIn: 'Signing in', searching: 'Looking at Scouts', waitFriend: 'Waiting for a friend\'s Scout ({time})', parking: 'Listing a bench player', signing: 'Signing', firing: 'Firing', restoring: 'Taking the bench player back', done: 'Done', already: 'Already done', failed: 'Failed', stopped: 'Stopped' },
    points: 'Alliance points', refresh: 'Refresh', reading: 'Reading…', scanning: 'Reading the alliances…', none: 'None of our accounts is in an alliance.',
    readAt: 'Read at {time}', account: 'Account', role: 'Role', tk: 'TK', amount: 'Donation', result: 'Result', alliance: 'Alliance', mp: 'Alliance points (MP)', total: 'Total',
    roles: { Leader: 'Leader', 'Deputy Leader': 'Deputy leader', Council: 'Council', member: 'Member' },
    common: 'Common amount', apply: 'Apply to all', selAll: 'Select all', selClear: 'Clear all', donate: 'Donate ({n})', donating: 'Donating… {done}/{total}',
    donateHint: 'At least 100 TK. The first donation of a day gives the alliance +5 contribution and the account +3 alliance points; later ones only add funds. A new member waits 1 day. The daily routine already donates 100 TK every day.',
    confirmTitle: 'Donate?', confirmText: '{total} TK in all from {n} account(s) will be donated to {alliance}.', skipped: '{n} account(s) will be skipped (below 100 or not enough TK).', yes: 'Yes, donate', cancel: 'Cancel',
    ok: '{amount} TK donated', why: { noAmount: 'No amount', belowMin: 'At least 100', noFunds: 'Not enough TK' },
    done: '{ok} donation(s) · {total} TK · {failed} failed · {skipped} skipped',
    buildings: 'Alliance buildings', funds: 'Alliance funds', contribution: 'Contribution points', level: 'Level', effect: 'Effect', nextCost: 'Next level', upgrade: 'Upgrade', upgrading: 'Upgrading…', maxed: 'Highest level',
    readOnly: 'Only the alliance leader can upgrade buildings; the leader of this alliance is not one of our accounts, so the buildings are only shown.', via: 'Upgrades are made with {name} (leader).',
    block: { order: 'Lower buildings first', funds: 'Not enough funds', contribution: 'Not enough contribution', max: 'Highest level', full: 'Alliance full' },
    upTitle: 'Upgrade the building?', upText: '{building}: level {from} → {to}. The alliance spends {funds} funds and {contribution} contribution points.', yesUp: 'Yes, upgrade', upDone: '{building} is now level {level}',
    eff: { members: '{v} member capacity', salaryCap: '+{v} salary cap', equipRate: '+{v}% equipment upgrade rate', strategyXp: '+{v} strategy XP per match' },
    bNames: { ADMINISTRATIVE_CENTER: 'Administrative Center', SKYSCRAPER: 'Skyscraper', EQUIPMENT_CENTER: 'Equipment Center', STRATEGY_CENTER: 'Strategy Center' },
    members: 'Members: {n}/{cap}', ourMembers: 'Our accounts: {n}',
    requests: 'Join requests', noRequests: 'No pending requests.', team: 'Team', wl: 'W / L', accept: 'Accept', reject: 'Reject', acceptAll: 'Accept all ({n})', rejectAll: 'Reject all ({n})', working: 'Working… {done}/{total}',
    reqReadOnly: 'Only the Leader, a Deputy Leader or a Council member sees and answers requests; none of our accounts has such a role in this alliance.', reqVia: 'Requests are answered with {name} ({role}).',
    accTitle: 'Accept all?', accText: '{n} request(s) will be accepted one by one with a short gap. It stops when the alliance is full (now {members}/{cap}).', rejTitle: 'Reject all?', rejText: '{n} request(s) will be rejected.',
    reqDone: '{ok} request(s) done · {failed} failed{full}', fullNote: ' · alliance full, {n} request(s) left',
    noAlliance: 'Not in an alliance', pointsHint: 'The game shows alliance points (MP, the alliance shop money) only to alliance members: one read per alliance with one of its accounts. An account outside an alliance has no readable points.', pointsErr: '{alliance}: could not be read · {error}',
    how: 'How does it work?',
    howList: [
      'When the section opens the alliances and their members are read once without signing in; every alliance with our accounts gets its own tab with its name. Refresh reads again; there is no continuous scanning.',
      'Opening an alliance tab reads the TK of our accounts in it at once (without signing in, on a few connections) and the buildings once with one of our accounts in it.',
      'Donations: every row takes its own amount; Common amount + Apply to all writes the same amount on all ticked rows. Donate gives only the ticked rows, after a confirmation that shows the total (at most 200 accounts at once). At least 100 TK; an account without enough TK is skipped. The result shows on the row, Activity gets one summary.',
      'Buildings: Administrative Center (member capacity), Skyscraper (salary cap), Equipment Center (equipment upgrade rate), Strategy Center (strategy XP per match). The highest level is 5. Next level n costs the alliance 5000×n funds and 1000×n contribution points. The building at the highest level cannot go up before the others catch up.',
      'The game lets only the alliance leader upgrade: when the leader is one of our accounts the Upgrade button uses it (after a confirmation); otherwise the buildings are only shown.',
      'The top of an alliance tab shows its members and capacity (e.g. 30/50; the capacity comes from the Administrative Center level).',
      'Join requests: the game shows them only to the Leader, Deputy Leaders and Council. When one of our accounts has such a role the requests are read with it; every request has Accept / Reject, plus Accept all / Reject all with a confirmation. The game has no bulk accept: requests are accepted one by one with a short gap and it stops when the alliance is full. Reject all uses the game\'s own "reject all" request.',
      'The Alliance points tab reads only when opened and on Refresh: every account, its alliance, its alliance points (MP) and contribution points; grouped by name prefix, with a total.',
      'Tasks tab: the Sign Free Agent task of our alliance accounts is read once when it opens (without signing in). Start works only on the chosen accounts that are in an alliance with the task still open (10 accounts at once; the account\'s Auto Play starts again when it is over). The account signs the cheapest Scout player its TK covers; with none on its own Scout it looks at its friends\' Scouts (a friend\'s Scout signs only in the last 10 minutes before it resets; waited up to 20 min). The player is fired at once. An account under 50 TK fails. With a full roster (11) a bench player (never a salary-1 player) has its equipment and skills taken off and is listed at 999,999 TIX; when it is over it is taken back off the market, dressed again and the starting five checked. The task reward is claimed as usual (Auto Play every 10 minutes or Collect rewards).'
    ]
  },
  get fil() { return filOf(this.en); }
};

const roleOf = (x, r) => x.roles[r] || r || '';

const DonRow = memo(function DonRow({ r, x, lang, picked, amount, result, busy, onPick, onAmount }) {
  const res = result ? (result.ok ? <span className="pill ok"><i />{fill(x.ok, { amount: num(result.amount, lang) })}</span> : <span className="pill bad"><i />{x.why[result.error] || result.error}</span>) : null;
  return <tr>
    <td className="select-col"><input type="checkbox" checked={picked} disabled={busy} onChange={() => onPick(r.accountId)} aria-label={r.name} /></td>
    <td><b>{r.name}</b></td>
    <td>{roleOf(x, r.role)}</td>
    <td className="num">{num(r.tk, lang)}</td>
    <td><input className="price-input" type="number" min={MIN} step={100} value={amount ?? ''} disabled={busy} onChange={e => onAmount(r.accountId, e.target.value)} style={{ width: 110 }} /></td>
    <td>{res}</td>
  </tr>;
});

const PtsRow = memo(function PtsRow({ r, x, lang }) {
  return <tr>
    <td><b>{r.name}</b></td>
    <td>{r.alliance || <span className="muted-text">{x.noAlliance}</span>}</td>
    <td className="num">{num(r.points, lang)}</td>
    <td className="num">{num(r.contribution, lang)}</td>
  </tr>;
});

function usePoll(on, fn) {
  const ref = useRef(fn); ref.current = fn;
  useEffect(() => { if (!on) return undefined; const t = setInterval(() => ref.current(), 1000); return () => clearInterval(t); }, [on]);
}

function AllianceView({ al, snap, setSnap, x, lang, toast }) {
  const grp = useGroupedRows('office-alliance-' + al.allianceId);
  const [picked, setPicked] = useState([]);
  const [amounts, setAmounts] = useState({});
  const [common, setCommon] = useState('100');
  const [ask, setAsk] = useState(null);
  const [up, setUp] = useState(null);
  const [donating, setDonating] = useState(false);
  const [upgrading, setUpgrading] = useState(null);
  const [infoBusy, setInfoBusy] = useState(false);
  const nameOf = id => snap.names?.[id] || id;
  const rows = useMemo(() => asAccounts(al.members.map(m => ({ ...m, name: nameOf(m.accountId), tk: snap.tk?.[m.accountId] ?? null }))), [al, snap.tk, snap.names]); // eslint-disable-line react-hooks/exhaustive-deps
  const info = snap.infos?.[al.allianceId];
  const readInfo = () => { setInfoBusy(true); api.alliance.info(al.allianceId).then(s => setSnap(s)).catch(e => toast(e.message, 'error')).finally(() => setInfoBusy(false)); };
  // opening the tab: TK of our accounts + the buildings, once
  useEffect(() => {
    api.alliance.readTk(al.members.map(m => m.accountId)).then(s => setSnap(s)).catch(e => toast(e.message, 'error'));
    readInfo();
  }, [al.allianceId]); // eslint-disable-line react-hooks/exhaustive-deps
  usePoll(donating, () => api.alliance.snapshot().then(setSnap).catch(() => {}));
  const onPick = id => setPicked(p => (p.includes(id) ? p.filter(i => i !== id) : [...p, id]));
  const onAmount = (id, v) => setAmounts(a => ({ ...a, [id]: v }));
  const items = picked.map(id => ({ accountId: id, amount: amounts[id] }));
  const plan = useMemo(() => {
    const go = [], skip = [];
    for (const it of items) { const n = Math.floor(Number(it.amount)); const tk = snap.tk?.[it.accountId]; if (!(n >= MIN) || (Number.isFinite(tk) && tk < n)) skip.push(it); else go.push({ ...it, amount: n }); }
    return { go, skip, total: go.reduce((s, i) => s + i.amount, 0) };
  }, [picked, amounts, snap.tk]); // eslint-disable-line react-hooks/exhaustive-deps
  const donate = () => {
    setAsk(null); setDonating(true);
    api.alliance.donate(al.allianceId, items).then(r => { setSnap(r.snapshot); toast(fill(x.done, { ok: r.ok, total: num(r.total, lang), failed: r.failed, skipped: r.skipped }), r.failed ? 'error' : 'success'); })
      .catch(e => toast(e.message, 'error')).finally(() => setDonating(false));
  };
  const upgrade = b => {
    setUp(null); setUpgrading(b.type);
    api.alliance.upgrade(al.allianceId, b.type).then(r => { setSnap(r.snapshot); toast(fill(x.upDone, { building: x.bNames[b.type] || b.name, level: r.level }), 'success'); })
      .catch(e => toast(e.message, 'error')).finally(() => setUpgrading(null));
  };
  const results = snap.results || {};
  const groupRow = (g, { open, toggle }) => {
    const ids = g.accounts.map(a => a.id);
    const on = ids.filter(id => picked.includes(id)).length;
    return <tr key={g.key} className="grp-row">
      <td className="select-col"><input type="checkbox" checked={on === ids.length} ref={el => { if (el) el.indeterminate = on > 0 && on < ids.length; }} onChange={() => setPicked(p => (on === ids.length ? p.filter(i => !ids.includes(i)) : [...new Set([...p, ...ids])]))} aria-label={g.label} /></td>
      <td className="grp-name" onClick={toggle}><i className="grp-arrow">{open ? '▾' : '▸'}</i><b>{g.label}</b> <small className="muted-text">{on}/{ids.length}</small></td>
      <td onClick={toggle} /><td className="num">{num(sumOf(g.accounts, a => a.tk), lang)}</td><td colSpan={2} onClick={toggle} />
    </tr>;
  };
  const row = r => <DonRow key={r.id} r={r} x={x} lang={lang} picked={picked.includes(r.id)} amount={amounts[r.id]} result={results[r.id]} busy={donating} onPick={onPick} onAmount={onAmount} />;
  const leader = info?.upgrader ? nameOf(info.upgrader) : null;
  const cap = info?.capacity ?? null, count = info?.memberCount ?? al.memberCount;
  const capText = cap ? fill(x.members, { n: count, cap }) : (al.memberInfo ? fill(x.members, { n: al.memberInfo.split('/')[0].trim(), cap: (al.memberInfo.split('/')[1] || '').trim() }) : null);
  const eff = e => (e ? fill(x.eff[e.key], { v: e.value }) : '—');
  return <>
    <div className="panel pg-bar">
      {capText && <span className="pill muted">{capText}</span>}<span className="pill muted">{fill(x.ourMembers, { n: al.members.length })}</span>
    </div>
    <div className="panel pg-bar">
      <span className="pg-hint">{x.donateHint}</span><span className="sp" />
      <label className="switchline">{x.common} <input className="price-input" type="number" min={MIN} step={100} value={common} onChange={e => setCommon(e.target.value)} style={{ width: 100 }} /></label>
      <button className="chip" disabled={!picked.length || donating} onClick={() => setAmounts(a => { const o = { ...a }; for (const id of picked) o[id] = common; return o; })}>{x.apply}</button>
      <button className="chip" disabled={donating} onClick={() => setPicked(rows.map(r => r.id))}>{x.selAll}</button>
      <button className="chip" disabled={!picked.length || donating} onClick={() => setPicked([])}>{x.selClear}</button>
      <button className="btn primary" disabled={donating || !plan.go.length} onClick={() => setAsk(true)}>{donating ? fill(x.donating, { done: snap.busy?.done ?? 0, total: snap.busy?.total ?? plan.go.length }) : fill(x.donate, { n: plan.go.length })}</button>
    </div>
    <div className="panel table-panel dp-table"><SortTable>
      <thead><tr><th className="select-col" /><th>{x.account}</th><th>{x.role}</th><th>{x.tk}</th><th>{x.amount}</th><th>{x.result}</th></tr></thead>
      <tbody>{grp(rows, row, groupRow)}<tr className="grp-row"><td /><td><b>{x.total}</b></td><td /><td className="num"><b>{num(sumOf(rows, r => r.tk), lang)}</b></td><td className="num"><b>{num(plan.total, lang)}</b></td><td /></tr></tbody>
    </SortTable></div>
    <div className="panel dp-section">
      <div className="pg-bar" style={{ padding: 0 }}>
        <b>{x.buildings}</b>
        {info?.buildings && <><span className="pill muted">{x.funds}: {num(info.funds, lang)}</span><span className="pill muted">{x.contribution}: {num(info.contribution, lang)}</span></>}
        <span className="sp" />
        {info?.at && <small className="muted-text">{fill(x.readAt, { time: new Date(info.at).toLocaleTimeString(LOCALE[lang]) })}</small>}
        <button className="btn ghost small" disabled={infoBusy} onClick={readInfo}>{infoBusy ? x.reading : x.refresh}</button>
      </div>
      <p className="muted-text">{leader ? fill(x.via, { name: leader }) : x.readOnly}</p>
      {info?.buildings && <SortTable><thead><tr><th>{x.buildings}</th><th>{x.level}</th><th>{x.effect}</th><th>{x.nextCost}</th><th data-nosort /></tr></thead>
        <tbody>{info.buildings.map(b => <tr key={b.type}>
          <td><b>{x.bNames[b.type] || b.name}</b></td>
          <td className="num">{b.level} / 5</td>
          <td>{eff(b.effect)}{b.nextEffect && <small className="cell-sub">→ {eff(b.nextEffect)}</small>}</td>
          <td>{b.cost ? <>{num(b.cost.funds, lang)} {x.funds.toLowerCase()} · {num(b.cost.contribution, lang)} {x.contribution.toLowerCase()}</> : x.maxed}</td>
          <td className="actions">{leader && <button className="btn primary small" disabled={Boolean(b.block) || Boolean(upgrading) || Boolean(snap.busy)} title={b.block ? x.block[b.block] : ''} onClick={() => setUp(b)}>{upgrading === b.type ? x.upgrading : b.block ? x.block[b.block] : x.upgrade}</button>}</td>
        </tr>)}</tbody></SortTable>}
    </div>
    <Requests al={al} info={info} snap={snap} setSnap={setSnap} x={x} lang={lang} toast={toast} nameOf={nameOf} capText={capText} />
    {ask && <div className="modal-backdrop" onClick={() => setAsk(null)}><div className="modal" style={{ maxWidth: 480 }} onClick={e => e.stopPropagation()}>
      <div className="modal-head"><b>{x.confirmTitle}</b></div>
      <p>{fill(x.confirmText, { n: plan.go.length, total: num(plan.total, lang), alliance: al.name })}</p>
      {plan.skip.length > 0 && <p className="muted-text">{fill(x.skipped, { n: plan.skip.length })}</p>}
      <div className="modal-actions"><button className="btn ghost" onClick={() => setAsk(null)}>{x.cancel}</button><button className="btn primary" autoFocus onClick={donate}>{x.yes}</button></div>
    </div></div>}
    {up && <div className="modal-backdrop" onClick={() => setUp(null)}><div className="modal" style={{ maxWidth: 480 }} onClick={e => e.stopPropagation()}>
      <div className="modal-head"><b>{x.upTitle}</b></div>
      <p>{fill(x.upText, { building: x.bNames[up.type] || up.name, from: up.level, to: up.next, funds: num(up.cost.funds, lang), contribution: num(up.cost.contribution, lang) })}</p>
      <div className="modal-actions"><button className="btn ghost" onClick={() => setUp(null)}>{x.cancel}</button><button className="btn primary" autoFocus onClick={() => upgrade(up)}>{x.yesUp}</button></div>
    </div></div>}
  </>;
}

// join requests: read with our Leader / Deputy Leader / Council account when the tab opens
function Requests({ al, info, snap, setSnap, x, lang, toast, nameOf }) {
  const managerRole = [...al.members].filter(m => m.isLeader || ['Leader', 'Deputy Leader', 'Council'].includes(m.role)).sort((a, b) => ['Leader', 'Deputy Leader', 'Council'].indexOf(a.role) - ['Leader', 'Deputy Leader', 'Council'].indexOf(b.role))[0] || null;
  const [busy, setBusy] = useState(false);
  const [working, setWorking] = useState(false);
  const [ask, setAsk] = useState(null); // 'accept' | 'reject'
  const [res, setRes] = useState({});
  const read = () => { if (!managerRole) return; setBusy(true); api.alliance.requests(al.allianceId).then(setSnap).catch(e => toast(e.message, 'error')).finally(() => setBusy(false)); };
  useEffect(() => { read(); }, [al.allianceId]); // eslint-disable-line react-hooks/exhaustive-deps
  usePoll(working, () => api.alliance.snapshot().then(setSnap).catch(() => {}));
  const list = info?.requests || [];
  const answer = (ids, accept) => {
    setAsk(null); setWorking(true);
    api.alliance.answer(al.allianceId, ids, accept).then(r => {
      setSnap(r.snapshot); setRes(v => ({ ...v, ...r.results }));
      toast(fill(x.reqDone, { ok: r.ok, failed: r.failed, full: r.full ? fill(x.fullNote, { n: r.skipped }) : '' }), r.failed ? 'error' : 'success');
    }).catch(e => toast(e.message, 'error')).finally(() => setWorking(false));
  };
  return <div className="panel dp-section">
    <div className="pg-bar" style={{ padding: 0 }}>
      <b>{x.requests}</b>{managerRole && <small className="muted-text">{list.length}</small>}<span className="sp" />
      {managerRole && <>
        {working && <small className="muted-text">{fill(x.working, { done: snap.busy?.done ?? 0, total: snap.busy?.total ?? 0 })}</small>}
        <button className="btn primary small" disabled={!list.length || working || Boolean(snap.busy)} onClick={() => setAsk('accept')}>{fill(x.acceptAll, { n: list.length })}</button>
        <button className="btn danger-soft small" disabled={!list.length || working || Boolean(snap.busy)} onClick={() => setAsk('reject')}>{fill(x.rejectAll, { n: list.length })}</button>
        <button className="btn ghost small" disabled={busy || working} onClick={read}>{busy ? x.reading : x.refresh}</button>
      </>}
    </div>
    <p className="muted-text">{managerRole ? fill(x.reqVia, { name: nameOf(managerRole.accountId), role: roleOf(x, managerRole.role) }) : x.reqReadOnly}</p>
    {managerRole && (!list.length ? <p className="muted-text">{x.noRequests}</p> : <SortTable>
      <thead><tr><th>{x.team}</th><th>{x.level}</th><th>{x.wl}</th><th>{x.result}</th><th data-nosort /></tr></thead>
      <tbody>{list.map(q => <tr key={q.id}>
        <td><b>{q.teamName}</b></td><td className="num">{q.level ?? '—'}</td><td className="num">{num(q.wins, lang)} / {num(q.losses, lang)}</td>
        <td>{res[q.id] && (res[q.id].ok ? <span className="pill ok"><i />OK</span> : <span className="pill bad"><i />{res[q.id].error === 'full' ? x.block.full : res[q.id].error}</span>)}</td>
        <td className="actions"><button className="btn primary small" disabled={working || Boolean(snap.busy)} onClick={() => answer([q.id], true)}>{x.accept}</button><button className="btn danger-soft small" disabled={working || Boolean(snap.busy)} onClick={() => answer([q.id], false)}>{x.reject}</button></td>
      </tr>)}</tbody></SortTable>)}
    {ask && <div className="modal-backdrop" onClick={() => setAsk(null)}><div className="modal" style={{ maxWidth: 480 }} onClick={e => e.stopPropagation()}>
      <div className="modal-head"><b>{ask === 'accept' ? x.accTitle : x.rejTitle}</b></div>
      <p>{ask === 'accept' ? fill(x.accText, { n: list.length, members: info?.memberCount ?? '?', cap: info?.capacity ?? '?' }) : fill(x.rejText, { n: list.length })}</p>
      <div className="modal-actions"><button className="btn ghost" onClick={() => setAsk(null)}>{x.cancel}</button><button className={`btn ${ask === 'accept' ? 'primary' : 'danger-soft'}`} autoFocus onClick={() => answer(list.map(q => q.id), ask === 'accept')}>{ask === 'accept' ? x.accept : x.reject}</button></div>
    </div></div>}
  </div>;
}

function PointsView({ snap, setSnap, x, lang, toast }) {
  const grp = useGroupedRows('office-alliance-points');
  const [busy, setBusy] = useState(false);
  const read = () => { setBusy(true); api.alliance.points().then(setSnap).catch(e => toast(e.message, 'error')).finally(() => setBusy(false)); };
  useEffect(() => { read(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const p = snap.points;
  const rows = useMemo(() => asAccounts(p?.rows || []), [p]);
  const groupRow = (g, { open, toggle }) => <tr key={g.key} className="grp-row">
    <td className="grp-name" onClick={toggle}><i className="grp-arrow">{open ? '▾' : '▸'}</i><b>{g.label}</b> <small className="muted-text">{g.accounts.length}</small></td>
    <td onClick={toggle} /><td className="num">{num(sumOf(g.accounts, a => a.points), lang)}</td><td className="num">{num(sumOf(g.accounts, a => a.contribution), lang)}</td>
  </tr>;
  return <>
    <div className="panel pg-bar"><span className="pg-hint">{x.pointsHint}</span><span className="sp" />
      {p?.at && <small className="muted-text">{fill(x.readAt, { time: new Date(p.at).toLocaleTimeString(LOCALE[lang]) })}</small>}
      <button className="btn ghost" disabled={busy} onClick={read}>{busy ? x.reading : x.refresh}</button></div>
    {Object.entries(p?.errors || {}).map(([a, e]) => <p key={a} className="panel bad-text dp-pad">{fill(x.pointsErr, { alliance: a, error: e })}</p>)}
    {p && <div className="panel table-panel dp-table"><SortTable>
      <thead><tr><th>{x.account}</th><th>{x.alliance}</th><th>{x.mp}</th><th>{x.contribution}</th></tr></thead>
      <tbody>{grp(rows, r => <PtsRow key={r.id} r={r} x={x} lang={lang} />, groupRow)}<tr className="grp-row"><td><b>{x.total}</b></td><td /><td className="num"><b>{num(sumOf(rows, r => r.points), lang)}</b></td><td className="num"><b>{num(sumOf(rows, r => r.contribution), lang)}</b></td></tr></tbody>
    </SortTable></div>}
  </>;
}

const TaskRow = memo(function TaskRow({ r, x, picked, row, busy, onPick, lang }) {
  const tk = r.task;
  const taskCell = !tk ? <span className="muted-text">{x.gtUnknown}</span> : !tk.inAlliance ? <span className="muted-text">{x.gtNoAlliance}</span>
    : tk.completed ? <span className="pill ok"><i />{tk.claimed ? x.gtClaimed : x.gtDone}</span> : <span className="pill warn"><i />{x.gtOpen} {tk.progress}/{tk.required}</span>;
  const tone = { done: 'ok', already: 'ok', failed: 'bad', stopped: 'muted', waiting: 'muted' }[row?.state] || 'info';
  const st = row ? fill(x.gtSt[row.state] || row.state, { time: row.until ? new Date(row.until).toLocaleTimeString(LOCALE[lang], { hour: '2-digit', minute: '2-digit' }) : '' }) : null;
  return <tr>
    <td className="select-col"><input type="checkbox" checked={picked} disabled={busy || Boolean(tk?.completed)} onChange={() => onPick(r.id)} aria-label={r.name} /></td>
    <td><b>{r.name}</b></td>
    <td>{r.alliance}</td>
    <td>{taskCell}</td>
    <td>{st && <span className={`pill ${tone}`}><i />{st}</span>}{row?.message && <small className="cell-sub">{row.message}</small>}</td>
  </tr>;
});

// Lonca → Görevler (user 2026-12-31): the alliance task Sign Free Agent on the chosen accounts
function TasksView({ snap, gt, x, lang, toast }) {
  const grp = useGroupedRows('office-alliance-tasks');
  const [picked, setPicked] = useState([]);
  const [reading, setReading] = useState(false);
  const [view, setView] = useState(null);
  const live = gt || view;
  const running = Boolean(live?.running);
  const members = useMemo(() => snap.alliances.flatMap(a => a.members.map(m => ({ id: m.accountId, alliance: a.name }))), [snap.alliances]);
  const read = () => { if (!members.length) return; setReading(true); api.alliance.tasks(members.map(m => m.id)).then(setView).catch(e => toast(e.message, 'error')).finally(() => setReading(false)); };
  useEffect(() => { read(); }, [members.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const tasks = live?.tasks || {};
  const rows = useMemo(() => asAccounts(members.map(m => ({ ...m, accountId: m.id, name: snap.names?.[m.id] || m.id, task: tasks[m.id] || null }))), [members, tasks, snap.names]);
  const open = rows.filter(r => r.task?.inAlliance !== false && !r.task?.completed).map(r => r.id);
  const go = picked.filter(id => open.includes(id));
  const onPick = id => setPicked(p => (p.includes(id) ? p.filter(i => i !== id) : [...p, id]));
  const start = () => api.alliance.startTasks(go).then(s => { setView(s); toast(fill(x.gtStarted, { n: s.run?.accountIds?.length || go.length }), 'success'); }).catch(e => toast(e.message, 'error'));
  const stop = () => api.alliance.stopTasks().then(setView).catch(e => toast(e.message, 'error'));
  const runRows = live?.run?.rows || {};
  const groupRow = (g, { open: isOpen, toggle }) => {
    const ids = g.accounts.map(a => a.id).filter(id => open.includes(id));
    const on = ids.filter(id => picked.includes(id)).length;
    return <tr key={g.key} className="grp-row">
      <td className="select-col"><input type="checkbox" disabled={running || !ids.length} checked={ids.length > 0 && on === ids.length} ref={el => { if (el) el.indeterminate = on > 0 && on < ids.length; }} onChange={() => setPicked(p => (on === ids.length ? p.filter(i => !ids.includes(i)) : [...new Set([...p, ...ids])]))} aria-label={g.label} /></td>
      <td className="grp-name" onClick={toggle}><i className="grp-arrow">{isOpen ? '▾' : '▸'}</i><b>{g.label}</b> <small className="muted-text">{on}/{g.accounts.length}</small></td>
      <td colSpan={3} onClick={toggle} />
    </tr>;
  };
  return <>
    <div className="panel pg-bar"><b>{x.gtTitle}</b><span className="pg-hint">{x.gtHint}</span></div>
    <div className="panel pg-bar">
      <button className="chip" disabled={running} onClick={() => setPicked(open)}>{x.gtMissing}</button>
      <button className="chip" disabled={running || !picked.length} onClick={() => setPicked([])}>{x.selClear}</button>
      <span className="sp" />
      {live?.tasksAt && <small className="muted-text">{fill(x.readAt, { time: new Date(live.tasksAt).toLocaleTimeString(LOCALE[lang]) })}</small>}
      <button className="btn ghost" disabled={reading || running} onClick={read}>{reading ? x.reading : x.gtRead}</button>
      {running ? <button className="btn danger" onClick={stop}>{x.gtStop}</button>
        : <button className="btn primary" disabled={!go.length} onClick={start}>{fill(x.gtStart, { n: go.length })}</button>}
    </div>
    <div className="panel table-panel dp-table"><SortTable>
      <thead><tr><th className="select-col" /><th>{x.account}</th><th>{x.alliance}</th><th>{x.gtTask}</th><th>{x.gtState}</th></tr></thead>
      <tbody>{grp(rows, r => <TaskRow key={r.id} r={r} x={x} lang={lang} picked={picked.includes(r.id)} row={runRows[r.id]} busy={running} onPick={onPick} />, groupRow)}</tbody>
    </SortTable></div>
  </>;
}

export default function AllianceTab({ state, t, toast }) {
  const x = TEXT[t.lang] || TEXT.en;
  const lang = t.lang;
  const [snap, setRaw] = useState({ alliances: [], tk: {}, infos: {}, results: {} });
  const [sub, setSub] = useState(null);
  const [scanning, setScanning] = useState(false);
  const names = useMemo(() => Object.fromEntries((state.accounts || []).map(a => [a.id, a.name])), [state.accounts]);
  const setSnap = s => s && setRaw(s);
  const scan = () => {
    if (!api.alliance) return;
    setScanning(true);
    api.alliance.scan().then(s => { setSnap(s); setSub(v => v || (s.alliances[0]?.allianceId ?? 'points')); }).catch(e => toast(e.message, 'error')).finally(() => setScanning(false));
  };
  // the section opened: membership read once
  useEffect(() => { scan(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const view = { ...snap, names };
  const al = snap.alliances.find(a => a.allianceId === sub);
  return <>
    <div className="panel pg-bar">
      <div className="dp-tabs" style={{ margin: 0 }}>
        {snap.alliances.map(a => <button key={a.allianceId} className={sub === a.allianceId ? 'active' : ''} onClick={() => setSub(a.allianceId)}>{a.name} <small>{a.members.length}</small></button>)}
        <button className={sub === 'points' ? 'active' : ''} onClick={() => setSub('points')}>{x.points}</button>
        <button className={sub === 'tasks' ? 'active' : ''} onClick={() => setSub('tasks')}>{x.tasks}</button>
      </div>
      <span className="sp" />
      {snap.scannedAt && <small className="muted-text">{fill(x.readAt, { time: new Date(snap.scannedAt).toLocaleTimeString(LOCALE[lang]) })}</small>}
      <button className="btn ghost" disabled={scanning} onClick={scan}>{scanning ? x.scanning : x.refresh}</button>
    </div>
    {!scanning && snap.scannedAt && !snap.alliances.length && sub !== 'points' && sub !== 'tasks' && <p className="panel muted-text dp-pad">{x.none}</p>}
    {al && <AllianceView key={al.allianceId} al={al} snap={view} setSnap={setSnap} x={x} lang={lang} toast={toast} />}
    {sub === 'points' && <PointsView snap={view} setSnap={setSnap} x={x} lang={lang} toast={toast} />}
    {sub === 'tasks' && <TasksView snap={view} gt={state.guildTasks} x={x} lang={lang} toast={toast} />}
    <details className="panel pvp-how"><summary>{x.how}</summary><ul>{x.howList.map(l => <li key={l}>{l}</li>)}</ul></details>
  </>;
}
