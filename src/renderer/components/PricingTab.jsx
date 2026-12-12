import { useEffect, useMemo, useRef, useState } from 'react';
import SortTable from './SortTable';
import { filOf } from '../i18n-fil';
import RatingBadge from './RatingBadge';
import InjuryMark from './InjuryMark';

// "Otomatik Fiyatlandırma" table, shared by Auto Trade and Scout Avcısı (user 2026-12-11: the Match and
// Cards edition shows it as a Scout Avcısı tab). Saved through api.pricing.save (autoTrade2.pricing).
const api = window.dreamteam;
const fill = (s, p = {}) => String(s || '').replace(/\{(\w+)\}/g, (_, k) => p[k] ?? '');
const num = v => v == null || v === '' ? '—' : Number(v).toLocaleString();

export const PRICING_TEXT = {
  tr: {
    intro: 'Harcayıcılar Satılabilir ve Stok oyuncuları buradaki fiyatlarla pazara koyar. Fiyat girmediğin oyuncu, türünün varsayılan fiyatıyla listelenir. Değişiklikler hemen kaydedilir; Auto Trade çalışırken de geçerlidir.',
    defaults: 'Varsayılan fiyatlar', sellable: 'Satılabilir', stok: 'Stok',
    price: 'Fiyat', discPrice: '%5 indirimli alınırsa', fireNoDisc: 'İndirimsizse kov', fireYes: 'Evet, kov', fireNoDiscHint: '%5 indirimle alınmadıysa harcayıcı bu oyuncuyu pazara koymaz, kovar (geri alınamaz)', fireNoDiscAsk: '{name} %5 indirimle alınmadığında pazara konmayacak, kovulacak (oyundaki FIRE, geri alınamaz). Emin misin?', lv30: 'Sadece Lv30+', always: 'her zaman',
    value: 'Değer', valueDisc: '%5 düşük', base: 'Base', role: 'Rol', player: 'Oyuncu',
    search: 'Oyuncu ara…', fAll: 'Tümü', fMissing: 'Fiyatı girilmemiş', fSellable: 'Satılabilir', fStok: 'Stok', fLv30: 'Lv30+ işaretli',
    missing: '{n} oyuncunun fiyatı girilmemiş · varsayılan fiyatla listelenir', allSet: 'Bütün oyuncuların fiyatı girilmiş',
    noPrice: 'fiyat yok', noDiscPrice: 'indirimli fiyat yok', addPlayer: 'Listeye oyuncu ekle…', chooseRole: 'Rol seç', chooseRoleText: '{name} hangi rolle bu listeye girsin? Rolsüz oyuncular bu listede olamaz.', select: 'Seç', removeRole: 'Bu rolü kaldır (oyuncu listeden çıkar)', addRole: '+ rol', firedShort: 'indirimsizse kovulur', firedNoPrice: 'İndirimsizse kov seçili: indirimsiz alınırsa kovulacağı için normal fiyat kullanılmaz', useDefault: 'varsayılan: {p}', sameAsPrice: 'boş: normal fiyat',
    none: 'Satılabilir ya da Stok rolü verilmiş oyuncu yok. Rolleri Kartlar → Oyuncu Listesi\'nden verebilirsin.',
    saved: 'Kaydedildi', clear: 'Temizle',
    hint: '%5 indirimli fiyat: oyuncu Lv30+ bir hesapla %5 indirimle alındıysa (Base olsun olmasın) bu fiyat kullanılır; boş bırakırsan normal fiyat. Sadece Lv30+: bu Satılabilir oyuncuyu Stok gibi yalnız Lv30+ hesaplar alır (gerekirse geçici arkadaşlıkla).',
    banner: '{n} Satılabilir / Stok oyuncunun fiyatı girilmemiş; varsayılan fiyatla listelenecek.', bannerBtn: 'Fiyatları gir',
    cancel: 'Vazgeç'
  },
  en: {
    intro: 'The spenders list Sellable and Stock players at these prices. A player without its own price is listed at the default price of its kind. Changes are saved at once and count while Auto Trade runs too.',
    defaults: 'Default prices', sellable: 'Sellable', stok: 'Stock',
    price: 'Price', discPrice: 'If signed 5% off', fireNoDisc: 'Fire if not 5% off', fireYes: 'Yes, fire', fireNoDiscHint: 'When it was not signed 5% off the spender does not list this player, it fires it (cannot be undone)', fireNoDiscAsk: '{name} will not be listed but fired when it was not signed 5% off (the game’s FIRE, cannot be undone). Are you sure?', lv30: 'Lv30+ only', always: 'always',
    value: 'Value', valueDisc: '5% lower', base: 'Base', role: 'Role', player: 'Player',
    search: 'Search player…', fAll: 'All', fMissing: 'No price yet', fSellable: 'Sellable', fStok: 'Stock', fLv30: 'Marked Lv30+',
    missing: '{n} player(s) have no price · listed at the default price', allSet: 'Every player has a price',
    noPrice: 'no price', noDiscPrice: 'no 5%-off price', addPlayer: 'Add a player to the list…', chooseRole: 'Choose a role', chooseRoleText: 'With which role should {name} join this list? Players without a role cannot be on it.', select: 'Select', removeRole: 'Remove this role (the player leaves the list)', addRole: '+ role', firedShort: 'fired if not 5% off', firedNoPrice: 'Fire if not 5% off is on: a full-price copy is fired, so the normal price is never used', useDefault: 'default: {p}', sameAsPrice: 'empty: normal price',
    none: 'No player has the Sellable or Stock role. Give roles in Cards → Player List.',
    saved: 'Saved', clear: 'Clear',
    hint: '5% off price: used when the player was signed 5% off by a Lv30+ account (at Base or not); empty means the normal price. Lv30+ only: this Sellable player is signed only by Lv30+ accounts, like Stock (through a friend for the moment when needed).',
    banner: '{n} Sellable / Stock player(s) have no price; they will be listed at the default price.', bannerBtn: 'Enter prices',
    cancel: 'Cancel'
  },
  get fil() { return filOf(this.en); }
};

// Players with the Satılabilir or Stok role (Kartlar → Oyuncu Listesi), for the pricing tab.
// A row has no price while any of its price fields is empty (user 2026-11-18); a "fire if not 5% off"
// row has only the 5%-off price.
export const priceMissing = own => (own?.fireNoDisc ? !own.discPrice : !own?.price || !own?.discPrice);
export function usePricingRows(state, roles) {
  return useMemo(() => {
    const byName = n => roles.filter(r => String(r.name).trim().toLocaleLowerCase('tr-TR').startsWith(n)).map(r => r.id);
    const sell = new Set(byName('satılabilir').concat(byName('sellable')));
    const stok = new Set(byName('stok').concat(byName('stock')));
    return (state.players?.players || []).filter(p => (p.roleIds || []).some(r => sell.has(r) || stok.has(r))).map(p => ({
      id: p.id, name: p.name, team: p.team, position: p.position, rating: p.rating, value: p.value, base: p.base, atBase: p.atBase,
      kind: (p.roleIds || []).some(r => stok.has(r)) ? 'stok' : 'sellable'
    })).sort((a, b) => (Number(b.value) || 0) - (Number(a.value) || 0));
  }, [state.players, roles]);
}

// "Otomatik Fiyatlandırma": a default per kind, and per player a price, a price for when it
// was signed 5% off, and "Lv30+ only". Saved as it changes (also while Auto Trade runs).
// A price box that keeps what is typed itself: the page's frequent refreshes never touch it while it
// has focus (user 2026-11-07: typing into the prices did not work). Text box with a number keypad,
// digits only; every change goes up at once, an empty box means "no price".
function PriceBox({ value, onChange, placeholder, disabled, className }) {
  const [text, setText] = useState(value ? String(value) : '');
  const focused = useRef(false);
  useEffect(() => { if (!focused.current) setText(value ? String(value) : ''); }, [value]);
  return <input type="text" inputMode="numeric" className={className} placeholder={placeholder} disabled={disabled} value={disabled ? '' : text}
    onFocus={() => { focused.current = true; }}
    onBlur={() => { focused.current = false; setText(value ? String(value) : ''); }}
    onChange={e => { const v = e.target.value.replace(/[^\d]/g, ''); setText(v); onChange(v); }} />;
}
const CurToggle = ({ value, onChange, disabled }) => <span className="currency-toggle">{['APK', 'TIX'].map(c => <button type="button" key={c} disabled={disabled} className={value === c ? 'on' : ''} onClick={() => onChange(c)}>{c}</button>)}</span>;

export function PricingTab({ lang, intro = null, pricing, rows, toast, roles = [], players = [] }) {
  const p = PRICING_TEXT[lang] || PRICING_TEXT.en;
  const [draft, setDraft] = useState(() => JSON.parse(JSON.stringify(pricing || { defaults: { sellable: { price: 20, currency: 'APK' }, stok: { price: 99999, currency: 'TIX' } }, players: {} })));
  const [dirty, setDirty] = useState(false);
  const [q, setQ] = useState('');
  const [filter, setFilterRaw] = useState('all');
  // rows shown when "No price yet" was chosen stay while their prices are typed (user 2026-11-18: a
  // row vanished at the first digit); choosing the filter again refreshes the list
  const [sticky, setSticky] = useState(() => new Set());
  const setFilter = k => { setFilterRaw(k); setSticky(k === 'missing' ? new Set(rows.filter(r => priceMissing(draft.players[r.id] || {})).map(r => r.id)) : new Set()); };
  // the roles of this list (Satılabilir / Stok) and role editing per row
  const norm = n => String(n || '').trim().toLocaleLowerCase('tr-TR');
  const listRoles = roles.filter(r => /^(satılabilir|sellable|stok|stock)/.test(norm(r.name)));
  const roleName = id => roles.find(r => r.id === id)?.name || id;
  const byId = useMemo(() => new Map(players.map(pl => [pl.id, pl])), [players]);
  const setRoles = async (id, next) => { try { await api.players.setRoles(id, next); } catch (e) { toast(e.message, 'error'); } };
  const [addQ, setAddQ] = useState('');
  const [pick, setPick] = useState(null); // { player, roleId }
  const inList = new Set(rows.map(r => r.id));
  const addSugg = addQ.trim().length < 2 ? [] : players.filter(pl => !inList.has(pl.id) && norm(pl.name).includes(norm(addQ))).slice(0, 8);
  useEffect(() => {
    if (!dirty) return;
    const h = setTimeout(async () => {
      try { await api.pricing.save(draft); setDirty(false); }
      catch (e) { toast(e.message, 'error'); }
    }, 600);
    return () => clearTimeout(h);
  }, [draft, dirty]);
  const setDef = (kind, patch) => { setDraft(d => ({ ...d, defaults: { ...d.defaults, [kind]: { ...d.defaults[kind], ...patch } } })); setDirty(true); };
  const setPl = (id, patch) => { setDraft(d => ({ ...d, players: { ...d.players, [id]: { ...(d.players[id] || {}), ...patch } } })); setDirty(true); };
  // In-page question for "fire if not 5% off" (a native confirm left the price boxes deaf to
  // typing for a minute or two, user 2026-11-13)
  const [askFire, setAskFire] = useState(null);
  const clean = v => String(v).replace(/[^\d]/g, '');
  const def = draft.defaults;
  const fmt = d => `${Number(d.price).toLocaleString()} ${d.currency}`;
  const s = q.trim().toLocaleLowerCase('tr-TR');
  const list = rows.filter(r => {
    const own = draft.players[r.id] || {};
    if (s && !String(r.name).toLocaleLowerCase('tr-TR').includes(s)) return false;
    if (filter === 'missing') return priceMissing(own) || sticky.has(r.id);
    if (filter === 'sellable' || filter === 'stok') return r.kind === filter;
    if (filter === 'lv30') return own.lv30 || r.kind === 'stok';
    return true;
  });
  const missing = rows.filter(r => priceMissing(draft.players[r.id] || {})).length;
  return <div className="at2-pricing">
    <div className="panel at2-pricing-defaults"><p className="muted-text">{intro || p.intro}</p>
      <h4>{p.defaults}</h4>
      <div className="at2-row">{['sellable', 'stok'].map(k => <label key={k}><span>{p[k]}</span><span className="bought-price"><PriceBox value={def[k].price} onChange={v => setDef(k, { price: v })} /><CurToggle value={def[k].currency} onChange={c => setDef(k, { currency: c })} /></span></label>)}</div>
      <small className="muted-text">{p.hint}</small>
    </div>
    {askFire && <div className="modal-backdrop" onClick={() => setAskFire(null)}><div className="modal" style={{ maxWidth: 460 }} onClick={e => e.stopPropagation()}>
      <p>{fill(p.fireNoDiscAsk, { name: askFire.name })}</p>
      <div className="modal-actions"><button className="btn ghost" onClick={() => setAskFire(null)}>{p.cancel}</button><button className="btn danger" autoFocus onClick={() => { setPl(askFire.id, { fireNoDisc: true }); setAskFire(null); }}>{p.fireYes}</button></div>
    </div></div>}
    {pick && <div className="modal-backdrop" onClick={() => setPick(null)}><div className="modal" style={{ maxWidth: 460 }} onClick={e => e.stopPropagation()}>
      <div className="modal-head"><b>{p.chooseRole}</b></div>
      <p>{fill(p.chooseRoleText, { name: pick.player.name })}</p>
      <div className="role-pick">{listRoles.map(r => <label key={r.id} className="check-row"><input type="radio" name="at2-role" checked={pick.roleId === r.id} onChange={() => setPick(v => ({ ...v, roleId: r.id }))} /> {r.name}</label>)}</div>
      <div className="modal-actions"><button className="btn ghost" onClick={() => setPick(null)}>{p.cancel}</button><button className="btn primary" disabled={!pick.roleId} onClick={async () => { const pl = pick.player; const rid = pick.roleId; setPick(null); setAddQ(''); await setRoles(pl.id, [...new Set([...(pl.roleIds || []), rid])]); }}>{p.select}</button></div>
    </div></div>}
    <div className="panel table-panel">
      <div className="ab-add"><input placeholder={p.addPlayer} value={addQ} onChange={e => setAddQ(e.target.value)} />
        {addSugg.length > 0 && <div className="ab-sugg">{addSugg.map(pl => <button key={pl.id} onClick={() => setPick({ player: pl, roleId: null })}><b>{pl.name}</b><small>{pl.team} · {pl.position} · {pl.rating} · {num(pl.value)}</small></button>)}</div>}
      </div>
      <div className="at2-pricing-bar">
        <input className="guide-search" placeholder={p.search} value={q} onChange={e => setQ(e.target.value)} />
        <div className="at2-chips">{[['all', p.fAll], ['missing', p.fMissing], ['sellable', p.fSellable], ['stok', p.fStok], ['lv30', p.fLv30]].map(([k, l]) => <button key={k} type="button" className={`at2-chip ${filter === k ? 'on' : ''}`} onClick={() => setFilter(k)}>{l}{k === 'missing' && missing > 0 ? ` (${missing})` : ''}</button>)}</div>
        <span className={missing ? 'warn-text' : 'muted-text'}>{missing ? fill(p.missing, { n: missing }) : p.allSet}</span>
      </div>
      {!rows.length ? <p className="muted-text">{p.none}</p> :
      <SortTable className="at2-pricing-table"><thead><tr><th>{p.player}</th><th>{p.role}</th><th>{p.value}</th><th>{p.valueDisc}</th><th>{p.base}</th><th>{p.price}</th><th>{p.discPrice}</th><th title={p.fireNoDiscHint}>{p.fireNoDisc}</th><th>{p.lv30}</th></tr></thead>
        <tbody>{list.map(r => { const own = draft.players[r.id] || {}; const d = def[r.kind]; return <tr key={r.id} className={priceMissing(own) ? 'at2-noprice' : ''}>
          <td><b>{r.name}</b><InjuryMark name={r.name} /> <span className="muted-text">{r.position}{r.team ? ` · ${r.team}` : ''}</span> <RatingBadge grade={r.rating} mini />{r.atBase && <span className="base-badge">BASE</span>}</td>
          <td className="at2-role-cell">{(byId.get(r.id)?.roleIds || []).filter(id => listRoles.some(l => l.id === id)).map(id => <span key={id} className="role-chip">{roleName(id)}<button type="button" className="link-btn" title={p.removeRole} onClick={() => setRoles(r.id, (byId.get(r.id)?.roleIds || []).filter(o => o !== id))}>×</button></span>)}
            {listRoles.some(l => !(byId.get(r.id)?.roleIds || []).includes(l.id)) && <select className="role-add" value="" onChange={e => e.target.value && setRoles(r.id, [...new Set([...(byId.get(r.id)?.roleIds || []), e.target.value])])}><option value="">{p.addRole}</option>{listRoles.filter(l => !(byId.get(r.id)?.roleIds || []).includes(l.id)).map(l => <option key={l.id} value={l.id}>{l.name}</option>)}</select>}</td>
          <td>{num(r.value)}</td>
          <td>{r.value ? num(Math.round(Number(r.value) * 0.95)) : '—'}</td>
          <td>{num(r.base)}</td>
          <td title={own.fireNoDisc ? p.firedNoPrice : ''}><span className="bought-price"><PriceBox disabled={own.fireNoDisc} placeholder={own.fireNoDisc ? p.firedShort : fill(p.useDefault, { p: fmt(d) })} value={own.price} onChange={v => setPl(r.id, { price: v, currency: own.currency || d.currency })} /><CurToggle disabled={own.fireNoDisc} value={own.currency || d.currency} onChange={c => setPl(r.id, { currency: c })} /></span>{!own.price && !own.fireNoDisc && <small className="warn-text"> {p.noPrice}</small>}</td>
          <td><span className="bought-price"><PriceBox placeholder={p.sameAsPrice} value={own.discPrice} onChange={v => setPl(r.id, { discPrice: v, discCurrency: own.discCurrency || own.currency || d.currency })} /><CurToggle value={own.discCurrency || own.currency || d.currency} onChange={c => setPl(r.id, { discCurrency: c })} /></span>{!own.discPrice && <small className="warn-text"> {p.noDiscPrice}</small>}</td>
          <td title={p.fireNoDiscHint}><input type="checkbox" checked={Boolean(own.fireNoDisc)} onChange={e => { if (e.target.checked) setAskFire(r); else setPl(r.id, { fireNoDisc: false }); }} /></td>
          <td>{r.kind === 'stok' ? <span className="muted-text">{p.always}</span> : <input type="checkbox" checked={Boolean(own.lv30)} onChange={e => setPl(r.id, { lv30: e.target.checked })} />}</td>
        </tr>; })}</tbody></SortTable>}
    </div>
  </div>;
}
