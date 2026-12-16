// Kartlar edition: the whole window is the Cards page (CardsPage.jsx, the same component as the full
// app's) plus a "Hesap ekle" form for the user's own game accounts. No menu, Settings, Guide or
// Activity. Light theme always; the language follows the system (tr / fil / else en), like the full
// app does when no language is chosen.
import React, { useEffect, useState } from 'react';
import { takeState, resetState } from './state-patch.mjs';
import CardsPage from './components/CardsPage';
import { Modal } from './components/ui';
import { setAccountOrder } from './components/AccountGroups';
import { filOf } from './i18n-fil';

const api = window.dreamteam;
const TEXT = {
  tr: {
    lang: 'tr', addAccount: 'Hesap ekle', accountsTitle: 'Hesaplar', name: 'Hesap adı', login: 'E-posta / kullanıcı adı', password: 'Şifre',
    add: 'Ekle', close: 'Kapat', saved: 'Kayıtlı hesaplar', none: 'Henüz hesap yok. Oyun hesabını yukarıdan ekle.', remove: 'Sil',
    removeConfirm: '{name} silinsin mi?', added: 'Hesap eklendi.', removed: 'Hesap silindi.', main: 'Ana hesap',
    hint: 'İlk eklenen hesap ana hesap olur. Kartlar, Sentez ve Aktive Et ana hesapta çalışır; ana hesabı sayfanın üstündeki listeden değiştirebilirsin. Şifre yalnızca bu bilgisayarda şifreli saklanır.'
  },
  en: {
    lang: 'en', addAccount: 'Add account', accountsTitle: 'Accounts', name: 'Account name', login: 'Email / username', password: 'Password',
    add: 'Add', close: 'Close', saved: 'Saved accounts', none: 'No accounts yet. Add your game account above.', remove: 'Delete',
    removeConfirm: 'Delete {name}?', added: 'Account added.', removed: 'Account deleted.', main: 'Main account',
    hint: 'The first account you add becomes the main account. Cards, Synthesis and Activate work on the main account; change it in the list at the top of the page. The password is stored only on this computer, encrypted.'
  },
  get fil() { return filOf(this.en); }
};

function AccountsModal({ state, x, onClose, toast }) {
  const [form, setForm] = useState({ name: '', login: '', password: '' });
  const [busy, setBusy] = useState(false);
  const mainId = state.accountProfile?.mainAccountId;
  const submit = async e => {
    e.preventDefault();
    setBusy(true);
    try { await api.accounts.add(form); setForm({ name: '', login: '', password: '' }); toast(x.added, 'success'); }
    catch (err) { toast(err.message, 'error'); }
    finally { setBusy(false); }
  };
  const remove = async a => {
    if (!confirm(x.removeConfirm.replace('{name}', a.name))) return;
    try { await api.accounts.remove(a.id); toast(x.removed, 'success'); } catch (err) { toast(err.message, 'error'); }
  };
  return <Modal title={x.accountsTitle} onClose={onClose} width={560}>
    <form className="form" onSubmit={submit}>
      <label><span>{x.name}</span><input autoFocus value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} /></label>
      <label><span>{x.login}</span><input required value={form.login} onChange={e => setForm({ ...form, login: e.target.value })} /></label>
      <label><span>{x.password}</span><input type="password" required value={form.password} onChange={e => setForm({ ...form, password: e.target.value })} /></label>
      <small className="muted-text">{x.hint}</small>
      <div className="modal-actions"><button type="button" className="btn ghost" onClick={onClose}>{x.close}</button><button className="btn primary" disabled={busy}>{x.add}</button></div>
    </form>
    <h3 className="section-title" style={{ marginTop: 14 }}>{x.saved}</h3>
    <div className="panel table-panel"><table><tbody>
      {state.accounts.map(a => <tr key={a.id}><td><b>{a.name}</b>{a.id === mainId && <span className="pill ok" style={{ marginLeft: 8 }}><i />{x.main}</span>}</td><td>{a.login}</td>
        <td className="actions"><button type="button" className="btn danger-soft small" onClick={() => remove(a)}>{x.remove}</button></td></tr>)}
      {!state.accounts.length && <tr><td className="muted-text">{x.none}</td></tr>}
    </tbody></table></div>
  </Modal>;
}

export default function CardsApp() {
  const [state, setState] = useState({ accounts: [], accountProfile: {}, settings: {}, cards: { players: [], roles: [], teams: [], trackedTeams: [], scannerReady: false }, synthesis: {}, activate: {}, systemLocale: 'en-US' });
  const [toastState, setToast] = useState(null);
  const [accountsOpen, setAccountsOpen] = useState(false);
  const parse = raw => (typeof raw === 'string' ? JSON.parse(raw) : raw);
  const refresh = async () => { const next = takeState(parse(await api.refresh()), api.resyncState); setState(prev => ({ ...prev, ...next })); };
  const toast = (message, type = 'info') => { setToast({ message, type }); setTimeout(() => setToast(null), 3500); };
  useEffect(() => {
    const off = api.onState(raw => { const next = takeState(parse(raw), api.resyncState); delete next.__seq; setState(prev => ({ ...prev, ...next })); });
    api.bootstrap().then(raw => setState(prev => ({ ...prev, ...resetState(parse(raw)) }))).catch(() => {});
    return off;
  }, []);
  setAccountOrder(state.accounts);
  const sysLocale = String(state.systemLocale || '').toLowerCase();
  const lang = sysLocale.startsWith('tr') ? 'tr' : /^(fil|tl)/.test(sysLocale) ? 'fil' : 'en';
  const x = TEXT[lang];
  if (document.documentElement.dataset.theme !== 'light') document.documentElement.dataset.theme = 'light';
  const extra = <button className="btn ghost" onClick={() => setAccountsOpen(true)}>{x.addAccount}</button>;
  return <div className="shell cards-only"><main>
    <CardsPage state={state} t={{ lang }} refresh={refresh} toast={toast} extraActions={extra} />
    {accountsOpen && <AccountsModal state={state} x={x} onClose={() => setAccountsOpen(false)} toast={toast} />}
    {toastState && <div className={`toast ${toastState.type}`}>{toastState.message}</div>}
  </main></div>;
}
