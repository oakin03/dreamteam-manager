// Müşteri seçimi (Pazar › İlanlar) and "fill to N" (Scout Avcısı), user 2026-12-25. Both read the
// customer's order pasted from the sheet (one player per line, with the remaining count); the main
// process does the picking (customer-pick.cjs) and keeps the order and the choices.
import { Fragment, useMemo, useState } from 'react';
import SortTable from './SortTable';
import { Modal } from './ui';
import { filOf } from '../i18n-fil';
import { byAccountOrder } from './AccountGroups';

const TEXT = {
  tr: {
    pickBtn: 'Müşteri seçimi', pickTitle: 'Müşteri seçimi',
    pickHint: 'Müşterinin kalan oyuncularını yapıştır (her satırda oyuncu ve kalan adet). Son taranan iki tablodan kurallara göre tiklenir: BASE oyuncu, müşteri hesapları ve değerinin altındaki maaşlar seçilmez; öncelikli hesaplar önce, sonra en yüksek maaş, eşitse Expired önce. Yalnızca tik atılır; taşıma, fiyat değiştirme yapılmaz.',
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
    target: 'Hedef adet', acc: 'Hesap', starsFrom: 'Yıldız (en az)', starsTo: 'Yıldız (en çok)', pull: 'Çek', pulling: 'Kartlar okunuyor…', pulled: '{n} oyuncu çekildi', pulledAt: 'Son çekme: {t}',
    listTitle: 'Oyuncular · {on}/{n} seçili', addPh: 'Oyuncu ekle…', remove: 'Çıkar', all: 'Tümünü seç', none: 'Hiçbiri', emptyList: 'Önce “Çek”e bas ya da aramayla oyuncu ekle.', starCol: 'Yıldız',
    fillRun: 'Pazarları tara ve plan oluştur', filling: 'Pazarlar taranıyor…',
    count: '20–25 APK', stars: 'Yıldız', add: 'Eklenen', skipStars: 'atlandı', skipUnknown: 'bulunamadı', planDone: '“{plan}” oluşturuldu · {n} oyuncu · {t} kart alınacak', noneShort: 'Eksik oyuncu yok: plan oluşturulmadı.'
  },
  en: {
    pickBtn: 'Customer pick', pickTitle: 'Customer pick',
    pickHint: 'Paste the customer’s remaining players (a player and the remaining count on each line). The two tables of the last scan are ticked by the rules: no BASE player, no customer account, no salary under the value floor; the priority accounts first, then the highest salary, on a tie EXPIRED first. Only ticks: nothing is moved or repriced.',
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

// Pazar › İlanlar: picks and ticks. onPick(ticketIds) replaces the table's ticks.
export function CustomerPickButton({ lang, settings, disabled, onPick, toast }) {
  const x = TEXT[lang] || TEXT.en;
  const saved = settings?.customerPick || {};
  const [open, setOpen] = useState(false);
  const [f, setF] = useState(null);
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState(null);
  const [openRow, setOpenRow] = useState(null);
  const form = f || { text: saved.text || '', extra: saved.extra ?? 12, over: saved.over ?? 25, minPct: saved.minPct ?? 85, priority: saved.priority || '', minSalary: saved.minSalary || {} };
  const setFloor = (name, v) => set('minSalary', { ...form.minSalary, [name]: v === '' ? undefined : Math.max(0, Math.floor(Number(v)) || 0) });
  const set = (k, v) => setF({ ...form, [k]: v });
  const run = async () => {
    setBusy(true);
    try {
      const r = await api().market.customerPick({ ...form, extra: Number(form.extra) || 0, over: Number(form.over) || 0, minPct: Number(form.minPct) || 0 });
      onPick(r.ticketIds);
      setRes(r);
      toast(fill(x.done, { n: r.picked, s: r.short }), r.short ? 'info' : 'success');
    } catch (e) { toast(e.message, 'error'); } finally { setBusy(false); }
  };
  return <>
    <button className="btn ghost" disabled={disabled} title={x.pickHint} onClick={() => setOpen(true)}>{x.pickBtn}</button>
    {open && <Modal title={x.pickTitle} onClose={() => setOpen(false)} width={res ? 1180 : 640}>
      <p className="muted-text">{x.pickHint}</p>
      <div className="cp-form">
        <label className="cp-order"><span>{x.order}</span><textarea rows={res ? 4 : 10} value={form.text} placeholder={x.orderPh} onChange={e => set('text', e.target.value)} /></label>
        <div className="cp-fields">
          <label title={x.extraHint}><span>{x.extra}</span><input type="number" min="0" value={form.extra} onChange={e => set('extra', e.target.value)} /></label>
          <label title={x.extraHint}><span>{x.over}</span><input type="number" min="0" value={form.over} onChange={e => set('over', e.target.value)} /></label>
          <label title={x.minPctHint}><span>{x.minPct}</span><input type="number" min="0" max="100" value={form.minPct} onChange={e => set('minPct', e.target.value)} /></label>
          <label title={x.priorityHint}><span>{x.priority}</span><input value={form.priority} onChange={e => set('priority', e.target.value)} /></label>
          <button className="btn primary" disabled={busy || !form.text.trim()} onClick={run}>{busy ? x.running : x.run}</button>
        </div>
      </div>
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
  const [tgt, setTgt] = useState(null);
  const [lst, setLst] = useState(null);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState('');
  const [res, setRes] = useState(null);
  const accounts = useMemo(() => byAccountOrder((state.accounts || []).filter(a => !a.signupPending)), [state.accounts]);
  const accountId = acc ?? sf.accountId ?? state.accountProfile?.mainAccountId ?? accounts[0]?.id ?? '';
  const minStars = lo ?? sf.minStars ?? 3;
  const maxStars = hi ?? sf.maxStars ?? 3;
  const target = tgt ?? saved.target ?? 80;
  const list = lst ?? sf.list ?? [];
  const have = new Set(list.map(p => p.id));
  const sugg = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!t) return [];
    return (state.players?.players || []).filter(p => !have.has(p.id) && p.name.toLowerCase().includes(t)).slice(0, 8);
  }, [q, list, state.players]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!api()?.hunter?.fillPlan) return null;
  const fillOf = next => ({ accountId, minStars: Number(minStars) || 0, maxStars: Number(maxStars) || 0, list: next });
  const change = next => { setLst(next); api().hunter.fillSave(fillOf(next)).catch(e => toast(e.message, 'error')); };
  const pull = async () => {
    setBusy('pull');
    try {
      const f = await api().hunter.fillPull({ accountId, minStars, maxStars });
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
        <button className="btn" disabled={Boolean(busy) || !accountId} onClick={pull}>{busy === 'pull' ? x.pulling : x.pull}</button>
        {sf.pulledAt && <small className="muted-text">{fill(x.pulledAt, { t: new Date(sf.pulledAt).toLocaleString(lang === 'tr' ? 'tr-TR' : 'en-GB') })}</small>}
      </div>
      <div className="cp-list-head"><b>{fill(x.listTitle, { on, n: list.length })}</b>
        {list.length > 0 && <><button className="link-btn" onClick={() => change(list.map(p => ({ ...p, on: true })))}>{x.all}</button><button className="link-btn" onClick={() => change(list.map(p => ({ ...p, on: false })))}>{x.none}</button></>}
      </div>
      <div className="ab-add"><input placeholder={x.addPh} value={q} onChange={e => setQ(e.target.value)} />
        {sugg.length > 0 && <div className="ab-sugg">{sugg.map(p => <button key={p.id} onClick={() => { change([...list, { id: p.id, name: p.name, stars: null, on: true }]); setQ(''); }}><b>{p.name}</b><small>{p.team} · {p.position} · {p.rating}</small></button>)}</div>}
      </div>
      <div className="table-panel cp-table cp-pick-list">{list.length ? <SortTable><thead><tr><th></th><th>{x.player}</th><th>{x.starCol}</th><th></th></tr></thead>
        <tbody>{list.map(p => <tr key={p.id} className={p.on === false ? 'muted-row' : ''}>
          <td><input type="checkbox" checked={p.on !== false} onChange={e => change(list.map(v => (v.id === p.id ? { ...v, on: e.target.checked } : v)))} /></td>
          <td><b>{p.name}</b></td><td>{p.stars == null ? '—' : `${p.stars}★`}</td>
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
