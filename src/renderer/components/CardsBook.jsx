import { useEffect, useMemo, useState } from 'react';
import { filOf } from '../i18n-fil';
import CardsPage from './CardsPage';

// Kartlar sayfaları (user 2026-12-15): like the sheets of an Excel file. The bar under the Kartlar
// page shows the pages; "+" adds one, a double click renames it, × deletes it (not the first page,
// not while its synthesis / activation runs). Every page is the whole Kartlar page with its own Ana
// Hesap, card scan, followed teams and synthesis / activation settings; pages run at the same time.
const api = window.dreamteam;
const fill = (s, p = {}) => String(s || '').replace(/\{(\w+)\}/g, (_, k) => p[k] ?? '');
const OWN = ['synthLevels', 'synthFast', 'synthMaxedNoTeam', 'activateLevels', 'activateReport'];
const LS_KEY = 'cards.sheet';

const TEXT = {
  tr: { first: 'Sayfa 1', page: 'Sayfa {n}', add: 'Yeni sayfa ekle', rename: 'Adını değiştirmek için çift tıkla', remove: 'Sayfayı sil', confirmRemove: '"{name}" sayfası silinsin mi? Bu sayfanın kart verisi ve sentez geçmişi de silinir.', running: 'Sentez / aktivasyon çalışıyor', stopFirst: 'Önce bu sayfanın sentezini / aktivasyonunu durdur.' },
  en: { first: 'Page 1', page: 'Page {n}', add: 'Add a new page', rename: 'Double click to rename', remove: 'Delete the page', confirmRemove: 'Delete the page "{name}"? Its card data and synthesis history are deleted too.', running: 'Synthesis / activation running', stopFirst: 'Stop the synthesis / activation of this page first.' },
  get fil() { return filOf(this.en); }
};

// the api of one page: the same calls the Kartlar page makes, sent to that page
const sheetApi = id => {
  const c = api.cardSheets;
  return { ...api,
    cards: { refresh: () => c.refresh(id), reset: () => c.reset(id), addRole: (name, color) => c.addRole(id, name, color), updateRole: (roleId, patch) => c.updateRole(id, roleId, patch), deleteRole: roleId => c.deleteRole(id, roleId), setPlayerRoles: (key, roleIds) => c.setPlayerRoles(id, key, roleIds), setHiddenRoles: (key, roleIds) => c.setHiddenRoles(id, key, roleIds), setTrackedTeams: teams => c.setTrackedTeams(id, teams) },
    synthesis: { start: options => c.synthesisStart(id, options), stop: () => c.synthesisStop(id) },
    activate: { start: options => c.activateStart(id, options), stop: () => c.activateStop(id), levels: levels => c.activateLevels(id, levels) },
    settings: { ...api.settings, update: patch => c.settings(id, patch) },
    accounts: { ...api.accounts, setMain: accountId => c.choose(id, accountId) } };
};

export default function CardsBook({ state, t, refresh, toast, msgText }) {
  const x = TEXT[t.lang] || TEXT.en;
  const sheets = state.cardSheets || [];
  const [active, setActiveRaw] = useState(() => { try { return localStorage.getItem(LS_KEY) || 'first'; } catch { return 'first'; } });
  const setActive = id => { setActiveRaw(id); try { localStorage.setItem(LS_KEY, id); } catch {} };
  const [editing, setEditing] = useState(null);
  const [draft, setDraft] = useState('');
  const sheet = sheets.find(s => s.id === active) || null;
  // a deleted page (or one from another data folder) falls back to the first
  useEffect(() => { if (active !== 'first' && state.cardSheets && !sheet) setActive('first'); }, [active, sheet, state.cardSheets]);
  // page 1's account is its own too (user 2026-12-17): choosing it no longer makes the account Main
  const sapi = useMemo(() => (sheet ? sheetApi(sheet.id) : { ...api, accounts: { ...api.accounts, setMain: accountId => api.cards.choose(accountId) } }), [sheet?.id]);
  const firstId = state.settings?.cardsFirstAccountId;
  const pageState = useMemo(() => {
    if (!sheet) {
      if (!firstId || !(state.accounts || []).some(a => a.id === firstId)) return state;
      return { ...state, accountProfile: { ...(state.accountProfile || {}), mainAccountId: firstId } };
    }
    const settings = { ...(state.settings || {}) };
    for (const k of OWN) delete settings[k];
    return { ...state, cards: sheet.cards, synthesis: sheet.synthesis, activate: sheet.activate, settings: { ...settings, ...(sheet.settings || {}) }, accountProfile: { ...(state.accountProfile || {}), mainAccountId: sheet.accountId } };
  }, [state, sheet, firstId]);
  const firstRunning = Boolean(state.synthesis?.running || state.activate?.running);
  const run = async (fn, okMsg) => { try { const r = await fn(); if (okMsg) toast(okMsg, 'success'); return r; } catch (e) { toast(e.message, 'error'); return null; } };
  const add = async () => {
    const r = await run(() => api.cardSheets.add(fill(x.page, { n: sheets.length + 2 })));
    const last = Array.isArray(r) ? r[r.length - 1] : null;
    if (last) setActive(last.id);
  };
  const remove = async s => {
    if (s.synthesis?.running || s.activate?.running) { toast(x.stopFirst, 'error'); return; }
    if (!window.confirm(fill(x.confirmRemove, { name: s.name }))) return;
    const r = await run(() => api.cardSheets.remove(s.id));
    if (r && active === s.id) setActive('first');
  };
  const startEdit = s => { setEditing(s.id); setDraft(s.name); };
  const saveEdit = async () => {
    const id = editing; setEditing(null);
    const s = sheets.find(v => v.id === id);
    if (!s || !draft.trim() || draft.trim() === s.name) return;
    await run(() => api.cardSheets.rename(id, draft.trim()));
  };
  const tab = (id, label, running, removable, s) => (
    <div key={id} className={`sheet-tab${active === id ? ' active' : ''}`} onClick={() => setActive(id)} onDoubleClick={removable ? () => startEdit(s) : undefined} title={removable ? x.rename : undefined}>
      {running && <i className="sheet-run" title={x.running} />}
      {editing === id
        ? <input autoFocus value={draft} maxLength={24} onChange={e => setDraft(e.target.value)} onBlur={saveEdit} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { setEditing(null); } }} onClick={e => e.stopPropagation()} />
        : <span>{label}</span>}
      {removable && <button className="sheet-x" title={x.remove} onClick={e => { e.stopPropagation(); remove(s); }}>×</button>}
    </div>
  );
  return <div className="cards-book">
    <CardsPage key={sheet?.id || 'first'} state={pageState} t={t} refresh={refresh} toast={toast} msgText={msgText} api={sapi} />
    <div className="sheet-bar">
      {tab('first', x.first, firstRunning, false, null)}
      {sheets.map(s => tab(s.id, s.name, Boolean(s.synthesis?.running || s.activate?.running), true, s))}
      <button className="sheet-add" title={x.add} onClick={add}>+</button>
    </div>
  </div>;
}
