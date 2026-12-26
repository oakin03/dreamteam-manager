// Müşteri seçimi (Pazar › İlanlar) and "fill to N" (Scout Avcısı), user 2026-12-25. Both read the
// customer's order pasted from the sheet (one player per line, with the remaining count); the main
// process does the picking (customer-pick.cjs) and keeps the order and the choices.
import { Fragment, useEffect, useMemo, useState } from 'react';
import SortTable from './SortTable';
import { Modal } from './ui';
import { filOf } from '../i18n-fil';
import { byAccountOrder } from './AccountGroups';

const TEXT = {
  tr: {
    pickBtn: 'Tabloyu otomatik doldur', pickTitle: 'Tabloyu otomatik doldur',
    pickHint: 'Bir hesap seç ve “Kartları tara”ya bas: o hesabın oyuncuları yıldız ve kartlarıyla tabloya gelir. Her oyuncuya kaç ilan seçileceğini yaz ya da hedef yıldızı girip “Doldur”a bas (o yıldıza gereken kart sayısı yazılır). Sayı, “Pazarımda”dan (seçilebilecek ilanlarımız) büyük olamaz. “Seç” son taranan iki tablodan kurallara göre tikler: BASE oyuncu, müşteri hesapları ve maaş sınırının altındakiler seçilmez; öncelikli hesaplar önce, sonra en yüksek maaş, eşitse Expired önce. Yalnızca tik atılır; taşıma, fiyat değiştirme yapılmaz.',
    scanBtn: 'Kartları tara', scanned: '{n} oyuncu tarandı', scannedAt: 'Son tarama: {t}', targetStar: 'Hedef yıldız', fillStar: 'Doldur', clearCounts: 'Sayıları sıfırla',
    starHint: 'Her oyuncuya bu yıldıza ulaşmak için gereken kart sayısı yazılır (elindeki kartlar düşülür; o yıldızda ya da üstündekiler 0). Pazarımda’dan fazlası yazılmaz. 2★ üstünde sentez başarısız olabilir; bu hesaba katılmaz, sayıyı elle artırabilirsin.',
    runN: 'Seç ({n})', scanTitle: 'Oyuncular · {n} · seçilecek {c}', searchPh: 'Oyuncu ara…', cardsCol: 'Kartlar', mine: 'Pazarımda', mineHint: 'Bu oyuncunun seçilebilecek ilanlarımız: BASE, müşteri hesapları ve maaş sınırının altındakiler sayılmaz.',
    countCol: 'Adet', countHint: 'Bu oyuncudan seçilecek ilan sayısı; Pazarımda’dan büyük olamaz.', scanFirst: 'Önce bir hesap seçip “Kartları tara”ya bas.', pasteOld: 'Liste yapıştır (eski)',
    order: 'Oyuncular ve kalan adetler', orderPh: 'Jayson Tatum 60\nLeBron James 48\n…',
    extra: 'Ek adet', over: 'Kalanı şundan büyükse', extraHint: 'Kalanı bu sayıdan büyük olan oyunculara ek adet kadar fazla seçilir (Wembanyama hariç). 0 = ek yok.',
    minPct: 'En düşük maaş (% değer)', minPctHint: 'Maaş sınırı girilmemiş oyuncularda maaşı güncel değerinin bu yüzdesinin altında olan ilanlar seçilmez.',
    floor: 'Maaş sınırı', floorHint: 'Bu oyuncunun en düşük maaşı: bu maaş ve üstündeki ilanlar seçilir, altındakiler seçilmez. Boş = yüzde kuralı. Değiştirince tekrar “Seç”e bas.', floorPh: '% kuralı',
    priority: 'Öncelikli hesaplar (ad öneki)', priorityHint: 'Adı bununla başlayan hesaplar önce seçilir (değerinin %85’inin altındaki maaşlar hariç).',
    run: 'Seç', running: 'Seçiliyor…', noRows: 'Önce hesapları seçip “Seçilileri tara”ya bas.',
    done: '{n} ilan seçildi · {s} eksik', total: 'Kalanların toplamı: {tk} TK',
    player: 'Oyuncu', left: 'Kalan', need: 'Gerek', picked: 'Seçilen', short: 'Eksik', prio: 'Öncelikli', expired: 'Expired', minSal: 'En düşük maaş', maxSal: 'En yüksek maaş', value: 'Değer', odd: '20–25 APK dışı', unknown: 'Oyuncular listesinde yok',
    account: 'Hesap', salary: 'Maaş', price: 'Fiyat', status: 'Durum', clickHint: 'Seçilen ilanları görmek için oyuncuya tıkla',
    close: 'Kapat',
    fillBtn: '{n}’e tamamla', fillTitle: 'Pazara göre tamamla',
    fillHint: 'Bir hesap ve yıldız aralığı seç, “Çek”e bas: o hesapta bu yıldızlardaki oyuncular listeye gelir. Listeden tik kaldırabilir, çıkarabilir ya da aramayla oyuncu ekleyebilirsin; liste saklanır. Sonra bütün hesapların ilanları taranır (müşteri hesapları hariç), tikli her oyuncunun 20–25 APK fiyatlı ilanları sayılır ve hedefe tamamlayacak kadarı YENİ bir plana eklenir. Var olan planlara ve seçimlere dokunulmaz.',
    ratingFrom: 'Rating (en az)', ratingTo: 'Rating (en çok)', ratingAny: 'Sınır yok', ratingHint: 'Boş = sınır yok. “Çek”te bu aralığın dışındaki oyuncular listeye gelmez; “Rating ile doldur” hiçbir hesabın kartını okumadan Oyuncular listesindeki bu aralıktaki bütün oyuncuları listeye koyar.',
    byRating: 'Rating ile doldur', byRatingAsk: 'Liste, Oyuncular listesindeki {lo} – {hi} aralığındaki oyuncularla değiştirilecek. Devam edilsin mi?', ratingCol: 'Rating',
    target: 'Hedef adet', acc: 'Hesap', starsFrom: 'Yıldız (en az)', starsTo: 'Yıldız (en çok)', pull: 'Çek', pulling: 'Kartlar okunuyor…', pulled: '{n} oyuncu çekildi', pulledAt: 'Son çekme: {t}',
    listTitle: 'Oyuncular · {on}/{n} seçili', addPh: 'Oyuncu ekle…', remove: 'Çıkar', all: 'Tümünü seç', none: 'Hiçbiri', emptyList: 'Önce “Çek”e bas ya da aramayla oyuncu ekle.', starCol: 'Yıldız',
    fillRun: 'Pazarları tara ve plan oluştur', filling: 'Pazarlar taranıyor…',
    count: '20–25 APK', stars: 'Yıldız', add: 'Eklenen', skipStars: 'atlandı', skipUnknown: 'bulunamadı', planDone: '“{plan}” oluşturuldu · {n} oyuncu · {t} kart alınacak', noneShort: 'Eksik oyuncu yok: plan oluşturulmadı.'
  },
  en: {
    pickBtn: 'Auto-fill the table', pickTitle: 'Auto-fill the table',
    pickHint: 'Choose an account and press “Scan cards”: its players come into the table with their stars and cards. Type how many listings to pick for each player, or enter a target star and press “Fill” (the cards needed for that star are written). A count cannot be more than “In my market” (our listings that can be picked). “Pick” ticks the two tables of the last scan by the rules: no BASE player, no customer account, nothing under the salary floor; the priority accounts first, then the highest salary, on a tie EXPIRED first. Only ticks: nothing is moved or repriced.',
    scanBtn: 'Scan cards', scanned: '{n} player(s) scanned', scannedAt: 'Last scan: {t}', targetStar: 'Target star', fillStar: 'Fill', clearCounts: 'Clear the counts',
    starHint: 'Each player gets the cards needed to reach this star (the cards it holds are taken off; players at or above it get 0). Never more than In my market. Above 2★ a synthesis can fail; that is not counted, you can raise a number by hand.',
    runN: 'Pick ({n})', scanTitle: 'Players · {n} · to pick {c}', searchPh: 'Search player…', cardsCol: 'Cards', mine: 'In my market', mineHint: 'Our listings of this player that can be picked: BASE, customer accounts and salaries under the floor are not counted.',
    countCol: 'Count', countHint: 'How many listings of this player to pick; not more than In my market.', scanFirst: 'Choose an account and press “Scan cards” first.', pasteOld: 'Paste a list (old)',
    order: 'Players and remaining counts', orderPh: 'Jayson Tatum 60\nLeBron James 48\n…',
    extra: 'Extra', over: 'When remaining is over', extraHint: 'Players whose remaining count is over this number get this many more (not Wembanyama). 0 = no extra.',
    minPct: 'Lowest salary (% of value)', minPctHint: 'For players without a salary floor, listings whose salary is under this percent of the player’s current value are not picked.',
    floor: 'Salary floor', floorHint: 'This player’s lowest salary: listings at this salary or above are picked, below it never. Empty = the percent rule. After a change press “Pick” again.', floorPh: '% rule',
    priority: 'Priority accounts (name prefix)', priorityHint: 'Accounts whose name starts with this are picked first (not salaries under 85 % of the value).',
    run: 'Pick', running: 'Picking…', noRows: 'First choose the accounts and press “Scan selected”.',
    done: '{n} listing(s) ticked · {s} short', total: 'All remaining together: {tk} TK',
    player: 'Player', left: 'Remaining', need: 'Need', picked: 'Picked', short: 'Short', prio: 'Priority', expired: 'Expired', minSal: 'Lowest salary', maxSal: 'Highest salary', value: 'Value', odd: 'Not 20–25 APK', unknown: 'Not on the Players list',
    account: 'Account', salary: 'Salary', price: 'Price', status: 'Status', clickHint: 'Click a player to see the picked listings',
    close: 'Close',
    fillBtn: 'Fill to {n}', fillTitle: 'Fill by the market',
    fillHint: 'Choose an account and a star range and press “Pull”: that account’s players at these stars come into the list. You can untick or remove players or add one by searching; the list is kept. Then every account’s listings are scanned (customer accounts left out), each ticked player’s listings at 20–25 APK are counted and what is missing to the target goes into a NEW plan. The existing plans and ticks are not touched.',
    ratingFrom: 'Rating (from)', ratingTo: 'Rating (to)', ratingAny: 'No limit', ratingHint: 'Empty = no limit. “Pull” leaves out the players outside this range; “Fill by rating” puts every player of the Players list in this range into the list without reading any account’s cards.',
    byRating: 'Fill by rating', byRatingAsk: 'The list will be replaced by the players of the Players list from {lo} to {hi}. Go on?', ratingCol: 'Rating',
    target: 'Target', acc: 'Account', starsFrom: 'Stars (from)', starsTo: 'Stars (to)', pull: 'Pull', pulling: 'Reading the cards…', pulled: '{n} player(s) pulled', pulledAt: 'Last pull: {t}',
    listTitle: 'Players · {on}/{n} ticked', addPh: 'Add a player…', remove: 'Remove', all: 'Select all', none: 'None', emptyList: 'Press “Pull” first or add players by searching.', starCol: 'Stars',
    fillRun: 'Scan the markets and make the plan', filling: 'Scanning the markets…',
    count: '20–25 APK', stars: 'Stars', add: 'Added', skipStars: 'skipped', skipUnknown: 'not found', planDone: '“{plan}” made · {n} player(s) · {t} card(s) to buy', noneShort: 'No player is short: no plan was made.'
  },
  get fil() { return filOf(this.en); }
};
const fill = (s, p = {}) => String(s).replace(/\{(\w+)\}/g, (_, k) => p[k] ?? '');
const fmt = v => (v == null ? '—' : Number(v).toLocaleString('tr-TR'));
const api = () => window.dreamteam;
// cards a player still needs (L1 cards) for `target` stars; the same rule as customer-pick.cjs cardsToStar
const LEVEL_W = l => 4 ** (Math.max(1, Number(l)) - 1);
function cardsToStar({ stars = 0, cards = {} } = {}, target) {
  const t = Math.min(5, Math.floor(Number(target)) || 0);
  if (!(t >= 1) || (Number(stars) || 0) >= t) return 0;
  const held = Object.entries(cards || {}).map(([l, q]) => [Number(l), Math.max(0, Number(q) || 0)]).filter(([l, q]) => l >= 1 && q > 0);
  if (held.some(([l]) => l >= t)) return 0;
  return Math.max(0, LEVEL_W(t) - held.reduce((n, [l, q]) => n + LEVEL_W(l) * q, 0));
}
const RATINGS = ['D-', 'D', 'D+', 'C-', 'C', 'C+', 'B-', 'B', 'B+', 'A-', 'A', 'A+', 'S-', 'S', 'S+'];

// Pazar › İlanlar: "Tabloyu otomatik doldur" (user 2026-12-26). An account's cards are scanned; each
// player gets a count (by hand, or "Doldur" for a target star), never more than our usable listings
// ("Pazarımda": no BASE, no customer account, nothing under the salary floor). "Seç" ticks the listings
// by the same rules as before. The old pasted list is kept, folded, under "Liste yapıştır (eski)".
export function CustomerPickButton({ lang, settings, accounts: allAccounts, disabled, onPick, toast }) {
  const x = TEXT[lang] || TEXT.en;
  const saved = settings?.customerPick || {};
  const [open, setOpen] = useState(false);
  const [f, setF] = useState(null);
  const [busy, setBusy] = useState('');
  const [res, setRes] = useState(null);
  const [openRow, setOpenRow] = useState(null);
  const [acc, setAcc] = useState(null);
  const [counts, setCounts] = useState(null);
  const [star, setStar] = useState(null);
  const [avail, setAvail] = useState({});
  const [q, setQ] = useState('');
  const form = f || { text: saved.text || '', extra: saved.extra ?? 12, over: saved.over ?? 25, minPct: saved.minPct ?? 85, priority: saved.priority || '', minSalary: saved.minSalary || {} };
  const set = (k, v) => setF({ ...form, [k]: v });
  const setFloor = (name, v) => set('minSalary', { ...form.minSalary, [name]: v === '' ? undefined : Math.max(0, Math.floor(Number(v)) || 0) });
  const accounts = useMemo(() => byAccountOrder((allAccounts || []).filter(a => !a.signupPending)), [allAccounts]);
  const customer = accounts.find(a => a.role === 'customer');
  const accountId = acc ?? saved.scanAccountId ?? customer?.id ?? accounts[0]?.id ?? '';
  const scan = saved.scan?.accountId === accountId ? saved.scan : null;
  const scanned = scan?.players || [];
  const cnt = counts ?? saved.counts ?? {};
  const target = star ?? saved.targetStar ?? 2;
  // Pazarımda: asked again when the dialog opens, after a scan and when the floors / % change
  const floorsKey = JSON.stringify(form.minSalary) + '|' + form.minPct;
  useEffect(() => {
    if (!open || !scanned.length || !api()?.market?.customerAvail) return;
    let live = true;
    api().market.customerAvail({ names: scanned.map(p => p.name), minPct: Number(form.minPct) || 0, minSalary: form.minSalary }).then(a => { if (live) setAvail(a || {}); }).catch(() => {});
    return () => { live = false; };
  }, [open, scan?.at, floorsKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const cap = name => Math.max(0, Number(avail[name]) || 0);
  const saveCounts = next => { setCounts(next); api().market.customerSave({ counts: next }).catch(() => {}); };
  const setCount = (name, v) => { const n = v === '' ? 0 : Math.min(cap(name), Math.max(0, Math.floor(Number(v)) || 0)); saveCounts({ ...cnt, [name]: n }); };
  const doScan = async () => {
    setBusy('scan');
    try { const s = await api().market.customerScan({ accountId }); toast(fill(x.scanned, { n: s.players.length }), 'success'); } catch (e) { toast(e.message, 'error'); } finally { setBusy(''); }
  };
  const doFill = () => {
    const t = Math.min(5, Math.max(1, Math.floor(Number(target)) || 2));
    const next = {};
    for (const p of scanned) next[p.name] = Math.min(cardsToStar(p, t), cap(p.name));
    saveCounts(next);
    api().market.customerSave({ targetStar: t }).catch(() => {});
  };
  const run = async mode => {
    setBusy('run');
    try {
      const r = await api().market.customerPick({ ...form, mode, counts: mode === 'paste' ? undefined : cnt, extra: Number(form.extra) || 0, over: Number(form.over) || 0, minPct: Number(form.minPct) || 0 });
      onPick(r.ticketIds);
      setRes(r);
      toast(fill(x.done, { n: r.picked, s: r.short }), r.short ? 'info' : 'success');
    } catch (e) { toast(e.message, 'error'); } finally { setBusy(''); }
  };
  const terms = q.trim().toLowerCase();
  const shown = terms ? scanned.filter(p => p.name.toLowerCase().includes(terms)) : scanned;
  const total = scanned.reduce((s, p) => s + Math.min(cap(p.name), Number(cnt[p.name]) || 0), 0);
  const cardsText = c => Object.entries(c || {}).filter(([, n]) => n > 0).sort((a, b) => a[0] - b[0]).map(([l, n]) => `${l}★×${n}`).join(' ') || '—';
  return <>
    <button className="btn ghost" disabled={disabled} title={x.pickHint} onClick={() => setOpen(true)}>{x.pickBtn}</button>
    {open && <Modal title={x.pickTitle} onClose={() => setOpen(false)} width={1180}>
      <p className="muted-text">{x.pickHint}</p>
      <div className="cp-fields cp-pull">
        <label><span>{x.acc}</span><select value={accountId} onChange={e => setAcc(e.target.value)}>{accounts.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
        <button className="btn" disabled={Boolean(busy) || !accountId} onClick={doScan}>{busy === 'scan' ? x.pulling : x.scanBtn}</button>
        {scan?.at && <small className="muted-text">{fill(x.scannedAt, { t: new Date(scan.at).toLocaleString(lang === 'tr' ? 'tr-TR' : 'en-GB') })}</small>}
        <span className="sp" />
        <label title={x.starHint}><span>{x.targetStar}</span><input type="number" min="1" max="5" value={target} onChange={e => setStar(e.target.value)} /></label>
        <button className="btn ghost" title={x.starHint} disabled={!scanned.length} onClick={doFill}>{x.fillStar}</button>
        <button className="btn ghost" disabled={!scanned.length} onClick={() => saveCounts({})}>{x.clearCounts}</button>
      </div>
      <div className="cp-fields cp-row">
        <label title={x.extraHint}><span>{x.extra}</span><input type="number" min="0" value={form.extra} onChange={e => set('extra', e.target.value)} /></label>
        <label title={x.extraHint}><span>{x.over}</span><input type="number" min="0" value={form.over} onChange={e => set('over', e.target.value)} /></label>
        <label title={x.minPctHint}><span>{x.minPct}</span><input type="number" min="0" max="100" value={form.minPct} onChange={e => set('minPct', e.target.value)} /></label>
        <label title={x.priorityHint}><span>{x.priority}</span><input value={form.priority} onChange={e => set('priority', e.target.value)} /></label>
        <button className="btn primary" disabled={Boolean(busy) || !total} onClick={() => run('scan')}>{busy === 'run' ? x.running : fill(x.runN, { n: total })}</button>
      </div>
      {scanned.length ? <>
        <div className="cp-list-head"><b>{fill(x.scanTitle, { n: scanned.length, c: total })}</b><span className="sp" /><input className="listing-name" placeholder={x.searchPh} value={q} onChange={e => setQ(e.target.value)} /></div>
        <div className="table-panel cp-table cp-pick-list cp-scan-list"><SortTable><thead><tr><th>{x.player}</th><th>{x.starCol}</th><th>{x.cardsCol}</th><th title={x.mineHint}>{x.mine}</th><th title={x.countHint}>{x.countCol}</th><th title={x.floorHint}>{x.floor}</th></tr></thead>
          <tbody>{shown.map(p => <tr key={p.id} className={(Number(cnt[p.name]) || 0) > 0 ? '' : 'muted-row'}>
            <td><b>{p.name}</b></td><td>{p.stars}★</td><td className="muted-text">{cardsText(p.cards)}</td>
            <td className="num">{cap(p.name)}</td>
            <td><input className="cp-floor" type="number" min="0" max={cap(p.name)} title={x.countHint} value={Math.min(cap(p.name), Number(cnt[p.name]) || 0) || ''} placeholder="0" disabled={!cap(p.name)} onChange={e => setCount(p.name, e.target.value)} /></td>
            <td><input className="cp-floor" type="number" min="0" title={x.floorHint} placeholder={x.floorPh} value={form.minSalary[p.name] ?? ''} onChange={e => setFloor(p.name, e.target.value)} /></td>
          </tr>)}</tbody></SortTable></div>
      </> : <p className="muted-text">{x.scanFirst}</p>}
      <details className="cp-paste"><summary>{x.pasteOld}</summary>
        <label className="cp-order"><span>{x.order}</span><textarea rows={6} value={form.text} placeholder={x.orderPh} onChange={e => set('text', e.target.value)} /></label>
        <button className="btn" disabled={Boolean(busy) || !form.text.trim()} onClick={() => run('paste')}>{busy === 'run' ? x.running : x.run}</button>
      </details>
      {res && <>
        <p><b>{fill(x.done, { n: res.picked, s: res.short })}</b> · {fill(x.total, { tk: fmt(res.totalTk) })} · <span className="muted-text">{x.clickHint}</span></p>
        <div className="table-panel cp-table"><SortTable><thead><tr><th>{x.player}</th><th>{x.left}</th><th>{x.need}</th><th>{x.picked}</th><th>{x.short}</th><th>{x.prio}</th><th>{x.expired}</th><th>{x.minSal}</th><th>{x.maxSal}</th><th>{x.value}</th><th title={x.floorHint}>{x.floor}</th><th>{x.odd}</th></tr></thead>
          <tbody>{res.players.map(p => <Fragment key={p.orderName}>
            <tr className="clickable" onClick={() => setOpenRow(openRow === p.orderName ? null : p.orderName)}>
              <td><b>{p.name}</b>{!p.known && <em className="bad-text"> · {x.unknown}</em>}</td><td>{p.left}</td><td>{p.need}</td><td>{p.picked}</td><td className={p.short ? 'bad-text' : ''}>{p.short || '—'}</td><td>{p.priority}</td><td>{p.expired}</td><td><b>{fmt(p.minSalary)}</b></td><td>{fmt(p.maxSalary)}</td><td>{fmt(p.value)}</td><td onClick={e => e.stopPropagation()}><input className="cp-floor" type="number" min="0" title={x.floorHint} placeholder={x.floorPh} value={form.minSalary[p.name] ?? ''} onChange={e => setFloor(p.name, e.target.value)} /></td><td className={p.odd ? 'bad-text' : ''}>{p.odd || '—'}</td>
            </tr>
            {openRow === p.orderName && <tr className="cp-detail"><td colSpan={12}><table><thead><tr><th>{x.account}</th><th>{x.salary}</th><th>{x.price}</th><th>{x.status}</th></tr></thead>
              <tbody>{p.items.map(i => <tr key={i.ticketId}><td>{i.account}{i.priority ? ' ★' : ''}</td><td>{fmt(i.salary)}</td><td className={i.currency === 'APK' && i.price >= 20 && i.price <= 25 ? '' : 'bad-text'}>{fmt(i.price)} {i.currency}</td><td>{i.status}</td></tr>)}</tbody></table></td></tr>}
          </Fragment>)}</tbody></SortTable></div>
      </>}
      <div className="modal-actions"><button className="btn ghost" onClick={() => setOpen(false)}>{x.close}</button></div>
    </Modal>}
  </>;
}

// Scout Avcısı: pulls one account's players at a star range (editable list, kept), scans every
// market and makes a new plan that fills each ticked player up to the target
export function HunterFillButton({ lang, state, toast }) {
  const x = TEXT[lang] || TEXT.en;
  const saved = state.settings?.customerPick || {};
  const sf = saved.fill || {};
  const [open, setOpen] = useState(false);
  const [acc, setAcc] = useState(null);
  const [lo, setLo] = useState(null);
  const [hi, setHi] = useState(null);
  const [rlo, setRlo] = useState(null);
  const [rhi, setRhi] = useState(null);
  const [tgt, setTgt] = useState(null);
  const [lst, setLst] = useState(null);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState('');
  const [res, setRes] = useState(null);
  const accounts = useMemo(() => byAccountOrder((state.accounts || []).filter(a => !a.signupPending)), [state.accounts]);
  const accountId = acc ?? sf.accountId ?? state.accountProfile?.mainAccountId ?? accounts[0]?.id ?? '';
  const minStars = lo ?? sf.minStars ?? 3;
  const maxStars = hi ?? sf.maxStars ?? 3;
  const minRating = rlo ?? sf.minRating ?? '';
  const maxRating = rhi ?? sf.maxRating ?? '';
  const ratingById = useMemo(() => new Map((state.players?.players || []).map(p => [p.id, p.rating])), [state.players]);
  const target = tgt ?? saved.target ?? 80;
  const list = lst ?? sf.list ?? [];
  const have = new Set(list.map(p => p.id));
  const sugg = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!t) return [];
    return (state.players?.players || []).filter(p => !have.has(p.id) && p.name.toLowerCase().includes(t)).slice(0, 8);
  }, [q, list, state.players]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!api()?.hunter?.fillPlan) return null;
  const fillOf = next => ({ accountId, minStars: Number(minStars) || 0, maxStars: Number(maxStars) || 0, minRating: minRating || null, maxRating: maxRating || null, list: next });
  const change = next => { setLst(next); api().hunter.fillSave(fillOf(next)).catch(e => toast(e.message, 'error')); };
  const pull = async () => {
    setBusy('pull');
    try {
      const f = await api().hunter.fillPull({ accountId, minStars, maxStars, minRating: minRating || null, maxRating: maxRating || null });
      setLst(f.list);
      toast(fill(x.pulled, { n: f.list.length }), 'success');
    } catch (e) { toast(e.message, 'error'); } finally { setBusy(''); }
  };
  // the Players list within the rating range, no account's cards read
  const pullByRating = async () => {
    if (list.length && !window.confirm(fill(x.byRatingAsk, { lo: minRating || 'D-', hi: maxRating || 'S+' }))) return;
    setBusy('rating');
    try {
      const f = await api().hunter.fillPull({ byRating: true, minRating: minRating || null, maxRating: maxRating || null });
      setLst(f.list);
      toast(fill(x.pulled, { n: f.list.length }), 'success');
    } catch (e) { toast(e.message, 'error'); } finally { setBusy(''); }
  };
  const run = async () => {
    setBusy('run');
    try {
      const n = Math.max(1, Math.floor(Number(target)) || 80);
      const r = await api().hunter.fillPlan({ target: n, fill: fillOf(list) });
      setRes(r);
      if (r.plan) toast(fill(x.planDone, { plan: r.plan.name, n: r.added.length, t: r.added.reduce((k, a) => k + a.need, 0) }), 'success');
      else toast(x.noneShort, 'info');
    } catch (e) { toast(e.message, 'error'); } finally { setBusy(''); }
  };
  const on = list.filter(p => p.on !== false).length;
  return <>
    <button className="btn ghost" title={x.fillHint} onClick={() => setOpen(true)}>{fill(x.fillBtn, { n: Math.max(1, Math.floor(Number(saved.target)) || 80) })}</button>
    {open && <Modal title={x.fillTitle} onClose={() => setOpen(false)} width={820}>
      <p className="muted-text">{x.fillHint}</p>
      <div className="cp-fields cp-pull">
        <label><span>{x.acc}</span><select value={accountId} onChange={e => setAcc(e.target.value)}>{accounts.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
        <label><span>{x.starsFrom}</span><input type="number" min="0" max="10" value={minStars} onChange={e => setLo(e.target.value)} /></label>
        <label><span>{x.starsTo}</span><input type="number" min="0" max="10" value={maxStars} onChange={e => setHi(e.target.value)} /></label>
        <label title={x.ratingHint}><span>{x.ratingFrom}</span><select className="cp-rating" value={minRating} onChange={e => setRlo(e.target.value)}><option value="">{x.ratingAny}</option>{RATINGS.map(r => <option key={r} value={r}>{r}</option>)}</select></label>
        <label title={x.ratingHint}><span>{x.ratingTo}</span><select className="cp-rating" value={maxRating} onChange={e => setRhi(e.target.value)}><option value="">{x.ratingAny}</option>{RATINGS.map(r => <option key={r} value={r}>{r}</option>)}</select></label>
        <button className="btn" disabled={Boolean(busy) || !accountId} onClick={pull}>{busy === 'pull' ? x.pulling : x.pull}</button>
        <button className="btn ghost" title={x.ratingHint} disabled={Boolean(busy) || (!minRating && !maxRating)} onClick={pullByRating}>{busy === 'rating' ? x.pulling : x.byRating}</button>
        {sf.pulledAt && <small className="muted-text">{fill(x.pulledAt, { t: new Date(sf.pulledAt).toLocaleString(lang === 'tr' ? 'tr-TR' : 'en-GB') })}</small>}
      </div>
      <div className="cp-list-head"><b>{fill(x.listTitle, { on, n: list.length })}</b>
        {list.length > 0 && <><button className="link-btn" onClick={() => change(list.map(p => ({ ...p, on: true })))}>{x.all}</button><button className="link-btn" onClick={() => change(list.map(p => ({ ...p, on: false })))}>{x.none}</button></>}
      </div>
      <div className="ab-add"><input placeholder={x.addPh} value={q} onChange={e => setQ(e.target.value)} />
        {sugg.length > 0 && <div className="ab-sugg">{sugg.map(p => <button key={p.id} onClick={() => { change([...list, { id: p.id, name: p.name, stars: null, on: true }]); setQ(''); }}><b>{p.name}</b><small>{p.team} · {p.position} · {p.rating}</small></button>)}</div>}
      </div>
      <div className="table-panel cp-table cp-pick-list">{list.length ? <SortTable><thead><tr><th></th><th>{x.player}</th><th>{x.ratingCol}</th><th>{x.starCol}</th><th></th></tr></thead>
        <tbody>{list.map(p => <tr key={p.id} className={p.on === false ? 'muted-row' : ''}>
          <td><input type="checkbox" checked={p.on !== false} onChange={e => change(list.map(v => (v.id === p.id ? { ...v, on: e.target.checked } : v)))} /></td>
          <td><b>{p.name}</b></td><td>{ratingById.get(p.id) || '—'}</td><td>{p.stars == null ? '—' : `${p.stars}★`}</td>
          <td><button className="link-btn" onClick={() => change(list.filter(v => v.id !== p.id))}>{x.remove}</button></td>
        </tr>)}</tbody></SortTable> : <p className="muted-text">{x.emptyList}</p>}</div>
      <div className="cp-fields">
        <label><span>{x.target}</span><input type="number" min="1" value={target} onChange={e => setTgt(e.target.value)} /></label>
        <button className="btn primary" disabled={Boolean(busy) || !on} onClick={run}>{busy === 'run' ? x.filling : x.fillRun}</button>
      </div>
      {res && <div className="table-panel cp-table"><SortTable><thead><tr><th>{x.player}</th><th>{x.count}</th><th>{x.stars}</th><th>{x.add}</th></tr></thead>
        <tbody>{res.rows.map(r => <tr key={r.name}><td><b>{r.name}</b></td><td>{r.count}</td><td>{r.stars == null ? '—' : `${r.stars}★`}</td><td>{r.skipped === 'unknown' ? <span className="bad-text">{x.skipUnknown}</span> : r.need ? <b>+{r.need}</b> : '—'}</td></tr>)}</tbody></SortTable></div>}
      <div className="modal-actions"><button className="btn ghost" onClick={() => setOpen(false)}>{x.close}</button></div>
    </Modal>}
  </>;
}
