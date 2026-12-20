import { useEffect, useMemo, useRef, useState } from 'react';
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
const sheetApi = (id, c = api.cardSheets) => {
  return { ...api,
    cards: { refresh: () => c.refresh(id), reset: () => c.reset(id), addRole: (name, color) => c.addRole(id, name, color), updateRole: (roleId, patch) => c.updateRole(id, roleId, patch), deleteRole: roleId => c.deleteRole(id, roleId), setPlayerRoles: (key, roleIds) => c.setPlayerRoles(id, key, roleIds), setHiddenRoles: (key, roleIds) => c.setHiddenRoles(id, key, roleIds), setTrackedTeams: teams => c.setTrackedTeams(id, teams) },
    synthesis: { start: options => c.synthesisStart(id, options), stop: () => c.synthesisStop(id) },
    activate: { start: options => c.activateStart(id, options), stop: () => c.activateStop(id), levels: levels => c.activateLevels(id, levels) },
    settings: { ...api.settings, update: patch => c.settings(id, patch) },
    accounts: { ...api.accounts, setMain: accountId => c.choose(id, accountId) } };
};

// `book` (Müşteri › Kartlar, user 2026-12-20): another book of pages — { sheets, api (its page
// calls), firstState / firstApi (its first page), own (settings kept per page), lsKey, accounts (the
// accounts its pages may choose), names: the tab shows the page's account name, no account →
// noAccount; pages are not renamed by hand), pageProps for CardsPage }
export default function CardsBook({ state, t, refresh, toast, msgText, book = null }) {
  const x = TEXT[t.lang] || TEXT.en;
  const bookApi = book?.api || api.cardSheets;
  const own = book?.own || OWN;
  const lsKey = book?.lsKey || LS_KEY;
  const sheetsRaw = book ? book.sheets : state.cardSheets;
  const sheets = sheetsRaw || [];
  const [active, setActiveRaw] = useState(() => { try { return localStorage.getItem(lsKey) || 'first'; } catch { return 'first'; } });
  const setActive = id => { setActiveRaw(id); try { localStorage.setItem(lsKey, id); } catch {} };
  const [editing, setEditing] = useState(null);
  const [draft, setDraft] = useState('');
  const sheet = sheets.find(s => s.id === active) || null;
  // a deleted page (or one from another data folder) falls back to the first
  // a page just added is not in the state yet for a moment: it is not taken for a deleted one
  const added = useRef(null);
  useEffect(() => { if (sheet && added.current === sheet.id) added.current = null; if (active !== 'first' && sheetsRaw && !sheet && added.current !== active) setActive('first'); }, [active, sheet, sheetsRaw]);
  // page 1's account is its own too (user 2026-12-17): choosing it no longer makes the account Main
  const sapi = useMemo(() => (sheet ? sheetApi(sheet.id, bookApi) : book ? book.firstApi : { ...api, accounts: { ...api.accounts, setMain: accountId => api.cards.choose(accountId) } }), [sheet?.id, book?.firstApi]);
  const firstId = state.settings?.cardsFirstAccountId;
  const pageState = useMemo(() => {
    if (!sheet && book) return book.firstState;
    if (!sheet) {
      if (!firstId || !(state.accounts || []).some(a => a.id === firstId)) return state;
      return { ...state, accountProfile: { ...(state.accountProfile || {}), mainAccountId: firstId } };
    }
    const settings = { ...(state.settings || {}) };
    for (const k of own) delete settings[k];
    return { ...state, ...(book?.accounts ? { accounts: book.accounts } : {}), cards: sheet.cards, synthesis: sheet.synthesis, activate: sheet.activate, settings: { ...settings, ...(sheet.settings || {}) }, accountProfile: { ...(state.accountProfile || {}), mainAccountId: sheet.accountId } };
  }, [state, sheet, firstId, book?.firstState, book?.accounts]);
  const firstState = book ? book.firstState : state;
  const firstRunning = Boolean(firstState?.synthesis?.running || firstState?.activate?.running);
  const nameOfAccount = id => (book?.accounts || state.accounts || []).find(a => a.id === id)?.name || null;
  const labelOf = s => (book ? (s ? s.accountName || nameOfAccount(s.accountId) : nameOfAccount(firstState?.accountProfile?.mainAccountId)) || book.noAccount : null);
  const run = async (fn, okMsg) => { try { const r = await fn(); if (okMsg) toast(okMsg, 'success'); return r; } catch (e) { toast(e.message, 'error'); return null; } };
  const add = async () => {
    const r = await run(() => bookApi.add(fill(x.page, { n: sheets.length + 2 })));
    const last = Array.isArray(r) ? r[r.length - 1] : null;
    if (last) { added.current = last.id; setActive(last.id); }
  };
  const remove = async s => {
    if (s.synthesis?.running || s.activate?.running) { toast(x.stopFirst, 'error'); return; }
    if (!window.confirm(fill(x.confirmRemove, { name: s.name }))) return;
    const r = await run(() => bookApi.remove(s.id));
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
    <div key={id} className={`sheet-tab${active === id ? ' active' : ''}`} onClick={() => setActive(id)} onDoubleClick={removable && !book ? () => startEdit(s) : undefined} title={removable && !book ? x.rename : undefined}>
      {running && <i className="sheet-run" title={x.running} />}
      {editing === id
        ? <input autoFocus value={draft} maxLength={24} onChange={e => setDraft(e.target.value)} onBlur={saveEdit} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { setEditing(null); } }} onClick={e => e.stopPropagation()} />
        : <span>{label}</span>}
      {removable && <button className="sheet-x" title={x.remove} onClick={e => { e.stopPropagation(); remove(s); }}>×</button>}
    </div>
  );
  return <div className="cards-book">
    <CardsPage key={sheet?.id || 'first'} state={pageState} t={t} refresh={refresh} toast={toast} msgText={msgText} api={sapi} {...(book?.pageProps || {})} />
    <div className="sheet-bar">
      {tab('first', book ? labelOf(null) : x.first, firstRunning, false, null)}
      {sheets.map(s => tab(s.id, book ? labelOf(s) : s.name, Boolean(s.synthesis?.running || s.activate?.running), true, s))}
      <button className="sheet-add" title={x.add} onClick={add}>+</button>
    </div>
  </div>;
}
