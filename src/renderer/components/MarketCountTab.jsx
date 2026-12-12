// Pazar › Sayım (user 2026-12-12): how many of each player our accounts have on the market, from the
// last "Scan selected" (the Listings tab's two tables): on sale (LISTED) and in stock (EXPIRED, not on
// sale), APK and TIX together. Filters (user 2026-12-13): grade, accounts (only their listings
// are counted), base only, value, price (APK/TIX), salary and position. Every player of the Players page is a row (0 when none); players that
// are listed but not on that list come at the end as "Extra". A click shows the count per salary.
import { memo, useMemo, useState } from 'react';
import SortTable from './SortTable';
import { Modal } from './ui';
import { filOf } from '../i18n-fil';
import { MultiPick } from './MultiPick';
import { byAccountOrder, groupAccounts } from './AccountGroups';

const TEXT = {
  tr: {
    title: 'Oyuncu sayımı', hint: 'Son “Seçilileri tara”daki ilanlardan sayılır (APK ve TIX birlikte). Ayrıntı için oyuncuya tıkla.',
    search: 'Oyuncu ara', player: 'Oyuncu', grade: 'Grade', value: 'Değer', listed: 'Satışta', stock: 'Stokta', total: 'Toplam',
    extra: 'Ekstra', extraHint: 'Oyuncular listesinde yok, ilanlarda var', onlyWith: 'Yalnız ilanı olanlar',
    none: 'Henüz ilan yok: hesapları seçip “Seçilileri tara”ya bas.', noMatch: 'Eşleşen oyuncu yok.',
    salary: 'Maaş', detailTitle: '{name} · maaşa göre', sum: 'Toplam', noSalary: 'bilinmiyor',
    account: 'Hesap', all: 'Tümü', baseOnly: 'Yalnız BASE', baseHint: 'Maaşı base değerinde ya da altında olan ilanlar; ilanı olmayan oyuncular gizlenir',
    price: 'Fiyat', position: 'Pozisyon', reset: 'Sıfırla', currencyAll: 'APK + TIX'
  },
  en: {
    title: 'Player count', hint: 'Counted from the listings of the last “Scan selected” (APK and TIX together). Click a player for details.',
    search: 'Search player', player: 'Player', grade: 'Grade', value: 'Value', listed: 'On sale', stock: 'In stock', total: 'Total',
    extra: 'Extra', extraHint: 'Not on the Players list, but listed', onlyWith: 'Only players with listings',
    none: 'No listings yet: choose the accounts and press “Scan selected”.', noMatch: 'No player matches.',
    salary: 'Salary', detailTitle: '{name} · by salary', sum: 'Total', noSalary: 'unknown',
    account: 'Account', all: 'All', baseOnly: 'BASE only', baseHint: 'Listings with a salary at or under the base; players with no such listing are hidden',
    price: 'Price', position: 'Position', reset: 'Reset', currencyAll: 'APK + TIX'
  },
  get fil() { return filOf(this.en); }
};
const fill = (s, p = {}) => String(s).replace(/\{(\w+)\}/g, (_, k) => p[k] ?? '');
const keyOf = r => r.playerId || `name:${String(r.name || '').toLowerCase()}`;
const GRADES = ['S+', 'S', 'A+', 'A', 'B+', 'B', 'C+', 'C', 'D+', 'D'];
const gradeRank = g => { const i = GRADES.indexOf(String(g || '').toUpperCase()); return i < 0 ? 99 : i; };
const num = v => (v === '' || v == null || !Number.isFinite(Number(v)) ? null : Number(v));
const inRange = (v, lo, hi) => (num(lo) == null || (v != null && v >= num(lo))) && (num(hi) == null || (v != null && v <= num(hi)));
const EMPTY = { accountIds: [], grades: [], positions: [], baseOnly: false, valueMin: '', valueMax: '', priceMin: '', priceMax: '', currency: '', salaryMin: '', salaryMax: '' };

export default function MarketCountTab({ lang, rows, players }) {
  const x = TEXT[lang] || TEXT.en;
  const [q, setQ] = useState('');
  const [onlyWith, setOnlyWith] = useState(false);
  const [sort, setSort] = useState({ key: 'total', dir: 'desc' });
  const [open, setOpen] = useState(null);
  const [f, setF] = useState(EMPTY);
  const set = (k, v) => setF(o => ({ ...o, [k]: v }));
  const accounts = useMemo(() => byAccountOrder([...new Map((rows || []).map(r => [r.accountId, r.accountName || r.accountId])).entries()].map(([id, name]) => ({ id, name }))), [rows]);
  const accGroups = useMemo(() => groupAccounts(accounts), [accounts]);
  const positions = useMemo(() => [...new Set([...(players || []).map(p => p.position), ...(rows || []).map(r => r.position)].filter(Boolean))].sort(), [rows, players]);
  // the listings that count: account, base, price/currency and salary filters
  const counted = useMemo(() => (rows || []).filter(r => (!f.accountIds.length || f.accountIds.includes(r.accountId))
    && (!f.baseOnly || (r.salary != null && r.base > 0 && r.salary <= r.base))
    && (!f.currency || r.currency === f.currency)
    && inRange(r.price, f.priceMin, f.priceMax) && inRange(r.salary, f.salaryMin, f.salaryMax)), [rows, f]);
  const table = useMemo(() => {
    const by = new Map();
    for (const p of players || []) by.set(p.id, { key: p.id, name: p.name, grade: p.rating ? String(p.rating).toUpperCase() : null, value: p.value || null, position: p.position || null, extra: false, listed: 0, stock: 0, items: [] });
    for (const r of counted) {
      const k = keyOf(r);
      if (!by.has(k)) by.set(k, { key: k, name: r.name, grade: r.grade, value: null, position: r.position || null, extra: true, listed: 0, stock: 0, items: [] });
      if (!by.get(k).position && r.position) by.get(k).position = r.position;
      const e = by.get(k);
      if (r.status === 'LISTED') e.listed++; else e.stock++;
      e.items.push(r);
    }
    return [...by.values()].map(e => ({ ...e, total: e.listed + e.stock }));
  }, [counted, players]);
  const grades = useMemo(() => [...new Set(table.map(e => e.grade).filter(Boolean))].sort((a, b) => gradeRank(a) - gradeRank(b)), [table]);
  const view = useMemo(() => {
    const terms = q.toLowerCase().split(',').map(s => s.trim()).filter(Boolean);
    const hideZero = onlyWith || f.baseOnly;
    const list = table.filter(e => (!hideZero || e.total > 0)
      && (!f.grades.length || f.grades.includes(e.grade)) && (!f.positions.length || f.positions.includes(e.position))
      && inRange(e.value, f.valueMin, f.valueMax) && (!terms.length || terms.some(t => String(e.name || '').toLowerCase().includes(t))));
    const val = e => (sort.key === 'name' ? String(e.name || '').toLowerCase() : sort.key === 'grade' ? String(e.grade || '') : Number(e[sort.key]) || 0);
    const dir = sort.dir === 'asc' ? 1 : -1;
    // the extra players always come after the list's players
    return list.sort((a, b) => (a.extra - b.extra) || ((v1, v2) => (v1 < v2 ? -1 : v1 > v2 ? 1 : 0))(val(a), val(b)) * dir || String(a.name).localeCompare(String(b.name)));
  }, [table, q, onlyWith, sort, f]);
  const sums = useMemo(() => view.reduce((s, e) => ({ listed: s.listed + e.listed, stock: s.stock + e.stock }), { listed: 0, stock: 0 }), [view]);
  const th = (key, label) => <th className="sortable" onClick={() => setSort(s => ({ key, dir: s.key === key && s.dir === 'desc' ? 'asc' : 'desc' }))}>{label}{sort.key === key ? (sort.dir === 'asc' ? ' ↑' : ' ↓') : ''}</th>;
  const detail = open && table.find(e => e.key === open);
  const bySalary = useMemo(() => {
    if (!detail) return [];
    const m = new Map();
    for (const r of detail.items) {
      const s = Number.isFinite(r.salary) ? r.salary : null;
      if (!m.has(s)) m.set(s, { salary: s, listed: 0, stock: 0 });
      m.get(s)[r.status === 'LISTED' ? 'listed' : 'stock']++;
    }
    return [...m.values()].sort((a, b) => (a.salary ?? Infinity) - (b.salary ?? Infinity));
  }, [detail]);

  return <section className="listing-section market-count">
    <h3 className="section-title">{x.title} <small>{x.hint}</small></h3>
    <div className="listing-filters">
      <input className="listing-name" placeholder={x.search} value={q} onChange={e => setQ(e.target.value)} />
      <label className="check-row"><input type="checkbox" checked={onlyWith} onChange={e => setOnlyWith(e.target.checked)} />{x.onlyWith}</label>
      <MultiPick label={x.grade} allText={x.all} options={grades.map(g => ({ value: g, label: g }))} value={f.grades} onChange={v => set('grades', v)} />
      <MultiPick label={x.account} allText={x.all} options={accounts.map(a => ({ value: a.id, label: a.name }))} groups={accGroups} value={f.accountIds} onChange={v => set('accountIds', v)} />
      <MultiPick label={x.position} allText={x.all} options={positions.map(p => ({ value: p, label: p }))} value={f.positions} onChange={v => set('positions', v)} />
      <label className="check-row" title={x.baseHint}><input type="checkbox" checked={f.baseOnly} onChange={e => set('baseOnly', e.target.checked)} />{x.baseOnly}</label>
      <span className="range-filter"><b>{x.value}</b><input type="number" min="0" placeholder="min" value={f.valueMin} onChange={e => set('valueMin', e.target.value)} /><i>–</i><input type="number" min="0" placeholder="max" value={f.valueMax} onChange={e => set('valueMax', e.target.value)} /></span>
      <span className="range-filter"><b>{x.price}</b><input type="number" min="0" placeholder="min" value={f.priceMin} onChange={e => set('priceMin', e.target.value)} /><i>–</i><input type="number" min="0" placeholder="max" value={f.priceMax} onChange={e => set('priceMax', e.target.value)} /></span>
      <select value={f.currency} onChange={e => set('currency', e.target.value)}><option value="">{x.currencyAll}</option><option>APK</option><option>TIX</option></select>
      <span className="range-filter"><b>{x.salary}</b><input type="number" min="0" placeholder="min" value={f.salaryMin} onChange={e => set('salaryMin', e.target.value)} /><i>–</i><input type="number" min="0" placeholder="max" value={f.salaryMax} onChange={e => set('salaryMax', e.target.value)} /></span>
      <button className="chip reset-chip" onClick={() => { setF(EMPTY); setQ(''); setOnlyWith(false); }}>{x.reset}</button>
      <span className="muted-text">{x.listed}: <b>{sums.listed}</b> · {x.stock}: <b>{sums.stock}</b> · {x.total}: <b>{sums.listed + sums.stock}</b></span>
    </div>
    <div className="panel table-panel listing-table">
      {!(rows || []).length ? <div className="empty">{x.none}</div> : <SortTable><thead><tr>{th('name', x.player)}{th('grade', x.grade)}{th('value', x.value)}{th('listed', x.listed)}{th('stock', x.stock)}{th('total', x.total)}</tr></thead>
        <tbody>{view.map(e => <CountRow key={e.key} e={e} x={x} onOpen={setOpen} />)}</tbody></SortTable>}
      {(rows || []).length > 0 && !view.length && <div className="empty">{x.noMatch}</div>}
    </div>
    {detail && <Modal title={fill(x.detailTitle, { name: detail.name })} onClose={() => setOpen(null)} width={460}>
      <SortTable><thead><tr><th>{x.salary}</th><th>{x.listed}</th><th>{x.stock}</th><th>{x.total}</th></tr></thead>
        <tbody>{bySalary.map(s => <tr key={String(s.salary)}><td><b>{s.salary == null ? x.noSalary : s.salary.toLocaleString('en-US')}</b></td><td>{s.listed}</td><td>{s.stock}</td><td>{s.listed + s.stock}</td></tr>)}
          <tr className="sum-row"><td><b>{x.sum}</b></td><td><b>{detail.listed}</b></td><td><b>{detail.stock}</b></td><td><b>{detail.total}</b></td></tr></tbody></SortTable>
    </Modal>}
  </section>;
}

// one row per player (memo: a few hundred rows)
const CountRow = memo(({ e, x, onOpen }) => <tr className={e.total ? 'clickable' : ''} onClick={() => e.total && onOpen(e.key)}>
  <td><b>{e.name}</b>{e.extra && <span className="pill muted" title={x.extraHint}><i />{x.extra}</span>}</td>
  <td>{e.grade || '—'}</td><td>{e.value ? e.value.toLocaleString('en-US') : '—'}</td>
  <td>{e.listed || <span className="muted-text">0</span>}</td><td>{e.stock || <span className="muted-text">0</span>}</td><td><b>{e.total}</b></td>
</tr>);
