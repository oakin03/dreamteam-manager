// Pazar › Sayım (user 2026-12-12): how many of each player our accounts have on the market, from the
// last "Scan selected" (the Listings tab's two tables): on sale (LISTED) and in stock (EXPIRED, not on
// sale), APK and TIX together. Every player of the Players page is a row (0 when none); players that
// are listed but not on that list come at the end as "Extra". A click shows the count per salary.
import { memo, useMemo, useState } from 'react';
import SortTable from './SortTable';
import { Modal } from './ui';
import { filOf } from '../i18n-fil';

const TEXT = {
  tr: {
    title: 'Oyuncu sayımı', hint: 'Son “Seçilileri tara”daki ilanlardan sayılır (APK ve TIX birlikte). Ayrıntı için oyuncuya tıkla.',
    search: 'Oyuncu ara', player: 'Oyuncu', grade: 'Grade', value: 'Değer', listed: 'Satışta', stock: 'Stokta', total: 'Toplam',
    extra: 'Ekstra', extraHint: 'Oyuncular listesinde yok, ilanlarda var', onlyWith: 'Yalnız ilanı olanlar',
    none: 'Henüz ilan yok: hesapları seçip “Seçilileri tara”ya bas.', noMatch: 'Eşleşen oyuncu yok.',
    salary: 'Maaş', detailTitle: '{name} · maaşa göre', sum: 'Toplam', noSalary: 'bilinmiyor'
  },
  en: {
    title: 'Player count', hint: 'Counted from the listings of the last “Scan selected” (APK and TIX together). Click a player for details.',
    search: 'Search player', player: 'Player', grade: 'Grade', value: 'Value', listed: 'On sale', stock: 'In stock', total: 'Total',
    extra: 'Extra', extraHint: 'Not on the Players list, but listed', onlyWith: 'Only players with listings',
    none: 'No listings yet: choose the accounts and press “Scan selected”.', noMatch: 'No player matches.',
    salary: 'Salary', detailTitle: '{name} · by salary', sum: 'Total', noSalary: 'unknown'
  },
  get fil() { return filOf(this.en); }
};
const fill = (s, p = {}) => String(s).replace(/\{(\w+)\}/g, (_, k) => p[k] ?? '');
const keyOf = r => r.playerId || `name:${String(r.name || '').toLowerCase()}`;

export default function MarketCountTab({ lang, rows, players }) {
  const x = TEXT[lang] || TEXT.en;
  const [q, setQ] = useState('');
  const [onlyWith, setOnlyWith] = useState(false);
  const [sort, setSort] = useState({ key: 'total', dir: 'desc' });
  const [open, setOpen] = useState(null);
  const table = useMemo(() => {
    const by = new Map();
    for (const p of players || []) by.set(p.id, { key: p.id, name: p.name, grade: p.rating ? String(p.rating).toUpperCase() : null, value: p.value || null, extra: false, listed: 0, stock: 0, items: [] });
    for (const r of rows || []) {
      const k = keyOf(r);
      if (!by.has(k)) by.set(k, { key: k, name: r.name, grade: r.grade, value: null, extra: true, listed: 0, stock: 0, items: [] });
      const e = by.get(k);
      if (r.status === 'LISTED') e.listed++; else e.stock++;
      e.items.push(r);
    }
    return [...by.values()].map(e => ({ ...e, total: e.listed + e.stock }));
  }, [rows, players]);
  const view = useMemo(() => {
    const terms = q.toLowerCase().split(',').map(s => s.trim()).filter(Boolean);
    const list = table.filter(e => (!onlyWith || e.total > 0) && (!terms.length || terms.some(t => String(e.name || '').toLowerCase().includes(t))));
    const val = e => (sort.key === 'name' ? String(e.name || '').toLowerCase() : sort.key === 'grade' ? String(e.grade || '') : Number(e[sort.key]) || 0);
    const dir = sort.dir === 'asc' ? 1 : -1;
    // the extra players always come after the list's players
    return list.sort((a, b) => (a.extra - b.extra) || ((v1, v2) => (v1 < v2 ? -1 : v1 > v2 ? 1 : 0))(val(a), val(b)) * dir || String(a.name).localeCompare(String(b.name)));
  }, [table, q, onlyWith, sort]);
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
