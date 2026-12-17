import { memo, useMemo, useState } from 'react';
import { filOf } from '../i18n-fil';
import { useGroupedRows, byAccountOrder } from './AccountGroups';
import { roleDefs, roleOf, RolePill } from './AccountRoles';

// Auto Play → Maç sayıları (user 2026-12-14). The game lets at most 20 teams of one IP play PK at
// once (patch 2026-12-14); pk-gate.cjs gives the places out. Here: how many places, every account's
// daily match count (a number or unlimited), the order of the roles, bulk set. Customers are never
// in a bulk set and a manual count for them asks first.
const api = window.dreamteam;
const fill = (s, p = {}) => String(s).replace(/\{(\w+)\}/g, (_, k) => p[k] ?? '');
const UNLIMITED = -1;
const TEXT = {
  tr: {
    enabled: 'PK yeri sınırı açık', enabledHint: 'Kapalıyken başlatılan bütün hesaplar aynı anda oynar (günlük maç sayıları yine geçerli). Oyun 21. PK maçını reddederse Aktivitede “IP sınırına takıldı” satırı görünür; hiç görünmüyorsa sınırı kapatabilirsin.',
    slots: 'Aynı anda PK maçı', slotsHint: 'Oyun aynı IP\'den en fazla 20 takımın aynı anda PK maçında olmasına izin veriyor. 1 ile 20 arası.',
    used: '{holders} yer dolu · {waiting} hesap sırada · {unlimited} sonsuz',
    fullMode: 'Bütün yerler sonsuzsa', fullUnlimited: 'Sonsuzlar oynasın (diğerleri beklesin)', fullCount: 'Önce diğer hesaplar maçlarını bitirsin',
    priority: 'Sonsuzların sırası', order: 'Diğer rollerin sırası', orderHint: 'Bir hesap sırası gelince maçlarının hepsini oynar, sonra yeri sıradaki hesaba geçer.', up: 'Yukarı', down: 'Aşağı',
    account: 'Hesap', role: 'Rol', count: 'Günlük maç', today: 'Bugün', status: 'Durum', unlimited: 'Sonsuz', inf: '∞',
    st: { playing: 'Oynuyor', queue: 'Sırada', done: 'Bitti', idle: '—' },
    selected: '{n} hesap seçili', bulkValue: 'Maç sayısı', apply: 'Uygula', setUnlimited: 'Sonsuz yap', bulkCustomer: 'Müşteri hesapları toplu girişe dahil edilmez ({n} atlandı).',
    bulkTitle: 'Toplu değer', bulkSel: 'Seçili hesaplara', bulkRole: 'Bir rolün bütün hesaplarına', roleN: '{n} hesap', clearSel: 'Seçimi temizle',
    noneSel: 'Tablodan hesap seç; grup satırındaki kutu bütün grubu seçer.', partial: '{done} hesap sonsuz yapıldı; {left} hesaba yer kalmadı (sayıları değişmedi).', doneN: '{n} hesaba uygulandı',
    customerAsk: 'Bu bir müşteri hesabı. Maç sayısı verilsin mi?', lastAsk: 'Bu {max}. sonsuz hesap: diğer hesaplara yer kalmıyor, sonsuzlar öncelikli olur. Devam edilsin mi?',
    tooMany: 'Bir IP\'de en fazla {max} hesap sonsuz olabilir.', slotsLow: '{count} hesap sonsuz; önce sonsuz sayısını azalt.', saved: 'Kaydedildi',
    ip: 'IP', home: 'Ev IP\'si', ipHint: 'Her IP\'nin kendi {slots} PK yeri ve kendi en fazla {slots} sonsuz hesabı var. Hesapları IP\'lere Ayarlar → IP yönlendirme\'den dağıtırsın.',
    closer: 'Son sonsuz', closerNone: 'Yok', closerHint: 'Seçilen hesabın maç sayısı 5 olur: 5 maçını kendi sırasında oynar, sonra bu IP\'de sırada bekleyen hesap kalmayınca boş yerde sonsuz gibi oynamaya devam eder; biri sıraya girerse maçı bitince yerini ona bırakır.', closerTag: 'son sonsuz',
    howTitle: 'Nasıl çalışır?',
    how: [
      'Oyun aynı IP adresinden en fazla 20 takımın aynı anda PK maçında (Quick Play, Auto PK) olmasına izin veriyor. Auto Play bu yerleri hesaplara dağıtır.',
      'Her hesabın günlük maç sayısı var: bir sayı ya da sonsuz. Sayaç oyunun günlük sıfırlamasında (19:00 TR) baştan başlar; durdurup yeniden başlatmak sayacı sıfırlamaz. Sayıyı artırırsan hesap oynamaya devam eder.',
      'Varsayılan: Main, 2. Main ve Side sonsuz (yerler yettiği kadar, Hesaplar sırasıyla), müşteri hesapları 0, diğer roller 5. Her IP\'de en fazla yer sayısı kadar hesap sonsuz olabilir.',
      'IP yönlendirme kullanıyorsan her IP (ev IP\'si ve her sunucu) ayrı sayılır: kendi yerleri, kendi sonsuzları, kendi sırası. Üstteki IP düğmeleriyle IP seçilir.',
      'Son sonsuz: her IP için bir hesap seçebilirsin. Maç sayısı 5 olur; 5 maçını kendi sırasında atar, sonra o IP\'de sıra bekleyen hesap kalmayınca boş yerde sonsuz gibi devam eder. Sıraya yeni bir hesap girerse maçı bitince yerini ona bırakır.',
      'Sonsuz hesaplar yerlerini tutar. Kalan yerlerde sayılı hesaplar sırayla oynar: bir hesap maçlarının hepsini bitirir, sonra yer sıradaki hesaba geçer. Rollerin ve sonsuzların sırasını buradan değiştirebilirsin.',
      'Sakat oyuncu, günlük PK limiti ya da durdurma gibi bir sebeple oynayamayan hesap yerini sıradakine bırakır; düzelince yeniden sıraya girer.',
      'Sadece Auto Play\'i başlattığın hesaplar sıraya girer. Sayısı dolmuş hesap giriş yapmadan bekler. Kendi hesaplarımız birbirleriyle eşleşmez: 30 saniyede rakip bulunmazsa açılan maç kapatılır.',
      'Toplu değer: seçili hesaplara ya da bir rolün bütün hesaplarına sayı ya da Sonsuz ver. Grup satırındaki kutu bütün grubu seçer. Sonsuz yapılacak hesaplar yer sayısını aşarsa Hesaplar sırasıyla yer kalanlar sonsuz olur, diğerlerinin sayısı değişmez. Müşteri hesapları toplu girişe dahil edilmez; onlara elle sayı verirken onay istenir.'
    ]
  },
  en: {
    enabled: 'PK place limit on', enabledHint: 'When it is off every started account plays at the same time (the daily match counts still apply). If the game refuses a 21st PK match, Activity shows a “refused by the IP limit” line; if it never shows, you can turn the limit off.',
    slots: 'PK matches at once', slotsHint: 'The game lets at most 20 teams of one IP be in PK matches at the same time. 1 to 20.',
    used: '{holders} places taken · {waiting} accounts in line · {unlimited} unlimited',
    fullMode: 'When every place is unlimited', fullUnlimited: 'Unlimited accounts play (the others wait)', fullCount: 'The other accounts play their matches first',
    priority: 'Order of the unlimited', order: 'Order of the other roles', orderHint: 'When its turn comes an account plays all its matches, then its place goes to the next account.', up: 'Up', down: 'Down',
    account: 'Account', role: 'Role', count: 'Daily matches', today: 'Today', status: 'Status', unlimited: 'Unlimited', inf: '∞',
    st: { playing: 'Playing', queue: 'In line', done: 'Done', idle: '—' },
    selected: '{n} accounts selected', bulkValue: 'Match count', apply: 'Apply', setUnlimited: 'Make unlimited', bulkCustomer: 'Customer accounts are left out of a bulk set ({n} skipped).',
    bulkTitle: 'Bulk set', bulkSel: 'Selected accounts', bulkRole: 'Every account of a role', roleN: '{n} accounts', clearSel: 'Clear selection',
    noneSel: 'Select accounts in the table; the box on a group row selects the whole group.', partial: '{done} accounts made unlimited; no place left for {left} (their counts did not change).', doneN: 'Set on {n} accounts',
    customerAsk: 'This is a customer account. Give it a match count?', lastAsk: 'This is unlimited account {max}: no place is left for the others, the unlimited ones go first. Go on?',
    tooMany: 'At most {max} accounts of one IP can be unlimited.', slotsLow: '{count} accounts are unlimited; set fewer first.', saved: 'Saved',
    ip: 'IP', home: 'Home IP', ipHint: 'Every IP has its own {slots} PK places and its own at most {slots} unlimited accounts. Accounts are given to the IPs in Settings → IP routes.',
    closer: 'Last unlimited', closerNone: 'None', closerHint: 'The chosen account gets 5 matches: it plays them in its own turn, then, when no account of this IP waits in line any more, it plays on in a free place as if unlimited; when someone gets in line it gives the place back after its match.', closerTag: 'last unlimited',
    howTitle: 'How does it work?',
    how: [
      'The game lets at most 20 teams of one IP address be in PK matches (Quick Play, Auto PK) at the same time. Auto Play gives these places to the accounts.',
      'Every account has a daily match count: a number or unlimited. It starts again at the game\'s daily reset (19:00 TR); a stop and start does not reset it. Raise the number and the account plays on.',
      'Default: Main, 2. Main and Side unlimited (while the places last, in the Accounts order), customer accounts 0, the other roles 5. At most as many accounts as places can be unlimited on each IP.',
      'With IP routes every IP (the home IP and every server) counts on its own: its own places, its own unlimited accounts, its own line. Pick the IP with the buttons at the top.',
      'Last unlimited: you can choose one account per IP. It gets 5 matches; it plays them in its own turn, then, when no account of that IP waits in line any more, it plays on in a free place as if unlimited. When a new account gets in line it gives the place back after its match.',
      'Unlimited accounts keep their places. In the places left the counted accounts take turns: one account plays all its matches, then the place goes to the next one. The order of the roles and of the unlimited ones is set here.',
      'An account that cannot play (injured starter, daily PK limit, stopped) gives its place to the next one and gets back in line when it can.',
      'Only the accounts whose Auto Play you started are in line. An account with its count played waits without signing in. Our own accounts never meet: with no opponent in 30 seconds the open match is closed.',
      'Bulk set: give the selected accounts, or every account of a role, a number or Unlimited. The box on a group row selects the whole group. When more accounts would be unlimited than there are places, the first ones in the Accounts order with a place left become unlimited and the others keep their counts. Customer accounts are left out of a bulk set; giving them a count by hand asks first.'
    ]
  },
  get fil() { return filOf(this.en); }
};

const Row = memo(function Row({ a, def, count, played, st, x, checked, onCheck, onSet, closer }) {
  const [v, setV] = useState('');
  const shown = count === UNLIMITED ? '' : String(count ?? '');
  return <tr className={checked ? 'selected-row-soft' : ''}>
    <td className="select-col"><input type="checkbox" checked={checked} onChange={() => onCheck(a.id)} /></td>
    <td>{a.name}{closer && <span className="pill warn pk-closer-tag"><i />{x.closerTag}</span>}</td>
    <td><RolePill def={def} small /></td>
    <td><span className="pk-count">
      <input className="input small" type="number" min="0" style={{ width: 70 }} value={v !== '' ? v : shown} placeholder={count === UNLIMITED ? x.inf : ''}
        onChange={e => setV(e.target.value)} onBlur={() => { if (v !== '' && Number(v) !== count) onSet(a.id, Number(v)); setV(''); }} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
      <button className={`btn small ${count === UNLIMITED ? 'primary' : 'ghost'}`} title={x.unlimited} onClick={() => onSet(a.id, count === UNLIMITED ? 5 : UNLIMITED)}>{x.inf}</button>
    </span></td>
    <td>{count === UNLIMITED ? `${played}` : `${played}/${count}`}</td>
    <td>{x.st[st]}</td>
  </tr>;
});

function OrderList({ ids, defs, onChange, x }) {
  const name = id => defs.find(d => d.id === id)?.name || id;
  const move = (i, d) => { const n = [...ids]; const j = i + d; if (j < 0 || j >= n.length) return; [n[i], n[j]] = [n[j], n[i]]; onChange(n); };
  return <ol className="pk-order">{ids.map((id, i) => <li key={id}><span>{name(id)}</span>
    <button className="btn small ghost" disabled={!i} title={x.up} onClick={() => move(i, -1)}>▲</button>
    <button className="btn small ghost" disabled={i === ids.length - 1} title={x.down} onClick={() => move(i, 1)}>▼</button></li>)}</ol>;
}

export default function AutoPlayPkTab({ state, lang = 'tr', toast, refresh }) {
  const x = TEXT[lang] || TEXT.tr;
  const pk = state.autoPlayPk || { slots: 20, counts: {}, played: {}, holders: [], waiting: [], roleOrder: [], priorityRoles: ['main', 'main2', 'side'], fullMode: 'unlimited' };
  const defs = roleDefs(state.settings);
  const profile = state.accountProfile || {};
  const roleById = useMemo(() => Object.fromEntries(state.accounts.map(a => [a.id, roleOf(a, profile, defs)])), [state.accounts, profile, defs]);
  const [sel, setSel] = useState([]);
  const [bulk, setBulk] = useState('5');
  const [roleBulk, setRoleBulk] = useState('5');
  const [bulkRoleId, setBulkRoleId] = useState('');
  const grouped = useGroupedRows('autoplay-pk');
  const holders = new Set(pk.holders || []);
  const waiting = new Set(pk.waiting || []);
  // IP routes (user 2026-12-17): every IP shows on its own
  const proxies = state.netRoutes?.proxies || [];
  const routeIds = ['home', ...proxies.map(p => p.id).filter(id => pk.routes?.[id] || Object.values(pk.routeOf || {}).includes(id))];
  const [routePick, setRoute] = useState('home');
  const route = routeIds.includes(routePick) ? routePick : 'home';
  const routeName = id => (id === 'home' ? x.home : (() => { const p = proxies.find(q => q.id === id); return p ? `${p.name} · ${p.ip || p.host}` : id; })());
  const routeOfAcc = id => pk.routeOf?.[id] || 'home';
  const accounts = useMemo(() => state.accounts.filter(a => routeOfAcc(a.id) === route), [state.accounts, pk.routeOf, route]); // eslint-disable-line react-hooks/exhaustive-deps
  const rs = pk.routes?.[route] || { holders: holders.size, waiting: waiting.size, unlimited: 0 };
  const unlimitedN = accounts.filter(a => pk.counts?.[a.id] === UNLIMITED).length;
  const closerId = pk.closers?.[route] || '';
  const errText = e => (e?.message?.includes('At most') ? fill(x.tooMany, { max: pk.slots }) : e?.message?.includes('unlimited; set fewer') ? fill(x.slotsLow, { count: unlimitedN }) : e?.message);
  const save = async (ids, value) => {
    try { await api.accounts.pkCounts(ids, value); await refresh(); }
    catch (e) { toast(errText(e), 'error'); }
  };
  const setOne = (id, value) => {
    if (roleById[id] === 'customer' && value !== 0 && !window.confirm(x.customerAsk)) return;
    if (value === UNLIMITED && pk.counts?.[id] !== UNLIMITED && unlimitedN + 1 === pk.slots && !window.confirm(fill(x.lastAsk, { max: pk.slots }))) return;
    save([id], value);
  };
  // bulk set (selected accounts or a whole role): customers left out; Unlimited for more accounts
  // than there are places → the first ones in the Accounts order with a place left
  const setMany = async (list, value) => {
    const ordered = byAccountOrder(accounts.filter(a => list.includes(a.id))).map(a => a.id);
    const ids = ordered.filter(id => roleById[id] !== 'customer');
    const skipped = ordered.length - ids.length;
    if (skipped) toast(fill(x.bulkCustomer, { n: skipped }), 'info');
    if (!ids.length) return;
    let target = ids;
    let left = 0;
    if (value === UNLIMITED) {
      const already = ids.filter(id => pk.counts?.[id] === UNLIMITED);
      const add = ids.filter(id => pk.counts?.[id] !== UNLIMITED);
      const room = Math.max(0, pk.slots - unlimitedN);
      if (!add.length) return;
      if (!room) { toast(fill(x.tooMany, { max: pk.slots }), 'error'); return; }
      const fit = add.slice(0, room);
      left = add.length - fit.length;
      target = [...already, ...fit];
      if (unlimitedN + fit.length === pk.slots && !window.confirm(fill(x.lastAsk, { max: pk.slots }))) return;
    }
    try {
      await api.accounts.pkCounts(target, value);
      await refresh();
      toast(left ? fill(x.partial, { done: target.length, left }) : fill(x.doneN, { n: target.length }), left ? 'info' : 'success');
    } catch (e) { toast(errText(e), 'error'); }
  };
  const bulkNumber = v => Math.max(0, Math.floor(Number(v) || 0));
  const bulkRoles = defs.filter(d => d.id !== 'customer');
  const roleIds = id => accounts.filter(a => roleById[a.id] === id).map(a => a.id);
  const pickedRole = bulkRoleId || bulkRoles[0]?.id || '';
  const config = async patch => { try { await api.accounts.pkConfig(patch); await refresh(); } catch (e) { toast(errText(e), 'error'); } };
  const allRoles = ['main', 'main2', 'side', ...defs.map(d => d.id).filter(id => !['main', 'main2', 'side'].includes(id))];
  const withAll = (list, pool) => [...list.filter(id => pool.includes(id)), ...pool.filter(id => !list.includes(id))];
  const priority = withAll(pk.priorityRoles || [], allRoles);
  const order = withAll(pk.roleOrder || [], allRoles.filter(id => !['main', 'main2'].includes(id)));
  const allSel = accounts.length > 0 && accounts.every(a => sel.includes(a.id));
  const setCloser = id => api.accounts.pkCloser(route, id || null).then(() => refresh()).catch(e => toast(e.message, 'error'));
  const toggle = id => setSel(s => (s.includes(id) ? s.filter(v => v !== id) : [...s, id]));
  const groupRow = (g, { open, toggle: openToggle }) => {
    const ids = g.accounts.map(a => a.id);
    const on = ids.filter(id => sel.includes(id)).length;
    return <tr key={g.key} className="grp-row">
      <td className="select-col"><input type="checkbox" checked={on === ids.length} ref={el => { if (el) el.indeterminate = on > 0 && on < ids.length; }} aria-label={g.label}
        onChange={() => setSel(s => (on === ids.length ? s.filter(id => !ids.includes(id)) : [...new Set([...s, ...ids])]))} /></td>
      <td className="grp-name" onClick={openToggle} colSpan={5}><i className="grp-arrow">{open ? '▾' : '▸'}</i><b>{g.label}</b> <small className="muted-text">{g.accounts.length}</small></td>
    </tr>;
  };
  const statusOf = id => (holders.has(id) ? 'playing' : waiting.has(id) ? ((pk.counts?.[id] !== UNLIMITED && (pk.played?.[id] || 0) >= (pk.counts?.[id] ?? 5)) ? 'done' : 'queue') : 'idle');

  return <div className="pk-tab">
    {routeIds.length > 1 && <div className="panel pk-routes">
      <b>{x.ip}</b>
      <div className="currency-toggle">{routeIds.map(id => { const r = pk.routes?.[id] || {}; return <button type="button" key={id} className={route === id ? 'on' : ''} onClick={() => { setRoute(id); setSel([]); }}>{routeName(id)} · {r.holders || 0}/{pk.slots}</button>; })}</div>
      <small className="muted-text">{fill(x.ipHint, { slots: pk.slots })}</small>
    </div>}
    <div className="panel pk-settings">
      <label className="switchline"><input type="checkbox" checked={pk.enabled !== false} onChange={e => config({ enabled: e.target.checked })} /><span>{x.enabled}</span><small className="muted-text">{x.enabledHint}</small></label>
      <label className="field"><span>{x.slots}</span>
        <input className="input" type="number" min="1" max="20" style={{ width: 80 }} defaultValue={pk.slots} key={pk.slots} onBlur={e => { const v = Number(e.target.value); if (v !== pk.slots) config({ slots: v }); }} />
        <small className="muted-text">{x.slotsHint}</small></label>
      <div className="muted-text">{routeIds.length > 1 ? <b>{routeName(route)}: </b> : null}{fill(x.used, { holders: rs.holders || 0, waiting: rs.waiting || 0, unlimited: unlimitedN })}</div>
      <label className="field"><span>{x.closer}{routeIds.length > 1 ? ` · ${routeName(route)}` : ''}</span>
        <select className="input" value={closerId} onChange={e => setCloser(e.target.value)}>
          <option value="">{x.closerNone}</option>
          {byAccountOrder(accounts.filter(a => roleById[a.id] !== 'customer')).map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select>
        <small className="muted-text">{x.closerHint}</small></label>
      <label className="field"><span>{x.fullMode}</span>
        <select className="input" value={pk.fullMode || 'unlimited'} onChange={e => config({ fullMode: e.target.value })}>
          <option value="unlimited">{x.fullUnlimited}</option><option value="countFirst">{x.fullCount}</option>
        </select></label>
      <div className="pk-orders">
        <div><b>{x.priority}</b><OrderList ids={priority} defs={defs} x={x} onChange={ids => config({ priorityRoles: ids })} /></div>
        <div><b>{x.order}</b><OrderList ids={order} defs={defs} x={x} onChange={ids => config({ roleOrder: ids })} /><small className="muted-text">{x.orderHint}</small></div>
      </div>
    </div>
    <div className="panel pk-bulk">
      <b>{x.bulkTitle}</b>
      <div className="pk-bulk-row">
        <span className="pk-bulk-label">{x.bulkSel}</span>
        <span className={sel.length ? 'pk-bulk-n' : 'muted-text'}>{sel.length ? fill(x.selected, { n: sel.length }) : x.noneSel}</span>
        {sel.length > 0 && <button className="btn small ghost" onClick={() => setSel([])}>{x.clearSel}</button>}
        <span className="sp" />
        <input className="input small" type="number" min="0" style={{ width: 80 }} value={bulk} onChange={e => setBulk(e.target.value)} aria-label={x.bulkValue} />
        <button className="btn small ghost" disabled={!sel.length} onClick={() => setMany(sel, bulkNumber(bulk))}>{x.apply}</button>
        <button className="btn small ghost" disabled={!sel.length} onClick={() => setMany(sel, UNLIMITED)}>{x.setUnlimited}</button>
      </div>
      <div className="pk-bulk-row">
        <span className="pk-bulk-label">{x.bulkRole}</span>
        <select className="input small" value={pickedRole} onChange={e => setBulkRoleId(e.target.value)}>
          {bulkRoles.map(d => <option key={d.id} value={d.id}>{d.name} · {fill(x.roleN, { n: roleIds(d.id).length })}</option>)}
        </select>
        <span className="sp" />
        <input className="input small" type="number" min="0" style={{ width: 80 }} value={roleBulk} onChange={e => setRoleBulk(e.target.value)} aria-label={x.bulkValue} />
        <button className="btn small ghost" disabled={!roleIds(pickedRole).length} onClick={() => setMany(roleIds(pickedRole), bulkNumber(roleBulk))}>{x.apply}</button>
        <button className="btn small ghost" disabled={!roleIds(pickedRole).length} onClick={() => setMany(roleIds(pickedRole), UNLIMITED)}>{x.setUnlimited}</button>
      </div>
    </div>
    <div className="panel table-panel pk-table"><table className="table">
      <thead><tr><th className="select-col"><input type="checkbox" checked={allSel} onChange={() => setSel(allSel ? [] : accounts.map(a => a.id))} /></th><th>{x.account}</th><th>{x.role}</th><th>{x.count}</th><th>{x.today}</th><th>{x.status}</th></tr></thead>
      <tbody>{grouped(accounts, a => <Row key={a.id} a={a} closer={a.id === closerId} def={defs.find(d => d.id === roleById[a.id]) || defs.find(d => d.id === 'side')} count={pk.counts?.[a.id]} played={pk.played?.[a.id] || 0} st={statusOf(a.id)} x={x} checked={sel.includes(a.id)} onCheck={toggle} onSet={setOne} />, groupRow)}</tbody>
    </table></div>
    <details className="panel how"><summary>{x.howTitle}</summary><ul>{x.how.map((h, i) => <li key={i}>{h}</li>)}</ul></details>
  </div>;
}
