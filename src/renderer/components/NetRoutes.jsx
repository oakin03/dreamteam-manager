import React, { useEffect, useState } from 'react';
import { GroupedPicks } from './AccountGroups';
import { filOf } from '../i18n-fil';
const api = window.dreamteam;

// Settings · IP routes (user 2026-12-17): chosen accounts go out through other IPs (free cloud
// servers reached over SSH), so each IP gets its own 20 PK places.
const TEXT = {
  tr: {
    title: 'IP yönlendirme (proxy)', add: 'Sunucu ekle', save: 'Kaydet', saved: 'Kaydedildi',
    hint: 'Seçtiğin hesaplar ev IP\'n yerine bir sunucunun IP\'sinden oyuna bağlanır; her IP kendi 20 PK yerini alır. Sunucu (ör. Oracle Cloud Always Free) SSH ile bağlanır; "Sunucuyu hazırla" sunucuya yalnızca içeriden dinleyen küçük bir proxy kurar. Tünel kapanırsa o hesaplar ev IP\'sine dönmez, tünel açılana kadar bekler.',
    name: 'Ad', host: 'Sunucu IP', user: 'Kullanıcı', key: 'Anahtar dosyası', pick: 'Seç…', on: 'Açık', remove: 'Sil', accounts: 'Bu sunucudan çıkan hesaplar ({n})',
    prepare: 'Sunucuyu hazırla', preparing: 'Hazırlanıyor…', prepared: 'Proxy kuruldu ve çalışıyor', check: 'IP\'yi kontrol et', ip: 'Dış IP: {ip}',
    st: { up: 'Tünel açık', starting: 'Tünel açılıyor', down: 'Tünel kapalı', off: 'Kapalı' }, none: 'Henüz sunucu yok.', unsaved: 'Kaydedilmemiş değişiklik var'
  },
  en: {
    title: 'IP routes (proxy)', add: 'Add a server', save: 'Save', saved: 'Saved',
    hint: 'The accounts you choose connect to the game from a server\'s IP instead of your home IP; every IP gets its own 20 PK places. The server (e.g. Oracle Cloud Always Free) is reached over SSH; "Prepare the server" installs a small proxy on it that listens only inside. When a tunnel closes, its accounts do not fall back to the home IP; they wait until it is open again.',
    name: 'Name', host: 'Server IP', user: 'User', key: 'Key file', pick: 'Choose…', on: 'On', remove: 'Delete', accounts: 'Accounts going out through this server ({n})',
    prepare: 'Prepare the server', preparing: 'Preparing…', prepared: 'The proxy is installed and running', check: 'Check the IP', ip: 'Outside IP: {ip}',
    st: { up: 'Tunnel open', starting: 'Opening the tunnel', down: 'Tunnel closed', off: 'Off' }, none: 'No server yet.', unsaved: 'There are unsaved changes'
  },
  get fil() { return filOf(this.en); }
};
const TONE = { up: 'ok', starting: 'warn', down: 'bad', off: 'muted' };
const fill = (s, p = {}) => String(s).replace(/\{(\w+)\}/g, (_, k) => p[k] ?? '');
const strip = p => ({ id: p.id, name: p.name, host: p.host, user: p.user, keyPath: p.keyPath, enabled: p.enabled !== false, accountIds: p.accountIds || [] });

export default function NetRoutesCard({ state, t, toast }) {
  const x = TEXT[t.lang] || TEXT.en;
  const live = state.netRoutes?.proxies || [];
  const [list, setList] = useState(() => live.map(strip));
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(null);
  useEffect(() => { if (!dirty) setList(live.map(strip)); }, [JSON.stringify(live.map(strip))]); // eslint-disable-line react-hooks/exhaustive-deps
  const statusOf = id => live.find(p => p.id === id) || {};
  const edit = (i, patch) => { setDirty(true); setList(l => l.map((p, j) => (j === i ? { ...p, ...patch } : p))); };
  // an account goes out through one server only
  const setAccounts = (i, ids) => { setDirty(true); setList(l => l.map((p, j) => (j === i ? { ...p, accountIds: ids } : { ...p, accountIds: (p.accountIds || []).filter(a => !ids.includes(a)) }))); };
  const save = () => api.routes.save(list).then(() => { setDirty(false); toast(x.saved, 'success'); }).catch(e => toast(e.message, 'error'));
  const act = (id, fn, ok) => { setBusy(id); fn().then(r => ok && toast(typeof ok === 'function' ? ok(r) : ok, 'success')).catch(e => toast(e.message, 'error')).finally(() => setBusy(null)); };
  return <div className="panel setting-card net-routes">
    <div className="nr-head"><b>{x.title}</b><span className="muted-text">{x.hint}</span></div>
    {!list.length && <span className="muted-text">{x.none}</span>}
    {list.map((p, i) => {
      const st = statusOf(p.id);
      return <div key={p.id || i} className="nr-server">
        <div className="nr-row">
          <label><span>{x.name}</span><input value={p.name || ''} onChange={e => edit(i, { name: e.target.value })} /></label>
          <label><span>{x.host}</span><input value={p.host || ''} onChange={e => edit(i, { host: e.target.value })} placeholder="1.2.3.4" /></label>
          <label><span>{x.user}</span><input value={p.user || ''} onChange={e => edit(i, { user: e.target.value })} placeholder="opc" /></label>
          <label className="nr-key"><span>{x.key}</span><div><input value={p.keyPath || ''} onChange={e => edit(i, { keyPath: e.target.value })} /><button type="button" className="btn ghost small" onClick={() => api.routes.pickKey().then(f => f && edit(i, { keyPath: f }))}>{x.pick}</button></div></label>
          <label className="switchline"><input type="checkbox" checked={p.enabled !== false} onChange={e => edit(i, { enabled: e.target.checked })} /><span>{x.on}</span></label>
          <button type="button" className="btn danger-soft small" onClick={() => { setDirty(true); setList(l => l.filter((_, j) => j !== i)); }}>{x.remove}</button>
        </div>
        <div className="nr-row">
          {st.id && <span className={`pill ${TONE[st.state] || 'muted'}`} title={st.error || ''}><i />{x.st[st.state] || st.state}{st.error && st.state !== 'up' ? ` · ${st.error}` : ''}</span>}
          {st.ip && <span className="pill muted"><i />{fill(x.ip, { ip: st.ip })}</span>}
          <button type="button" className="btn ghost small" disabled={!st.id || dirty || busy === p.id} onClick={() => act(p.id, () => api.routes.prepare(p.id), x.prepared)}>{busy === p.id ? x.preparing : x.prepare}</button>
          <button type="button" className="btn ghost small" disabled={st.state !== 'up' || dirty || busy === p.id} onClick={() => act(p.id, () => api.routes.check(p.id), ip => fill(x.ip, { ip }))}>{x.check}</button>
        </div>
        <details className="nr-accounts"><summary>{fill(x.accounts, { n: (p.accountIds || []).length })}</summary>
          <div className="account-picks"><GroupedPicks storeKey={`route-${p.id || i}`} accounts={state.accounts || []} selected={p.accountIds || []} onSet={ids => setAccounts(i, ids)} render={a => <button type="button" key={a.id} className={(p.accountIds || []).includes(a.id) ? 'selected' : ''} onClick={() => setAccounts(i, (p.accountIds || []).includes(a.id) ? p.accountIds.filter(x2 => x2 !== a.id) : [...(p.accountIds || []), a.id])}>{a.name}</button>} /></div>
        </details>
      </div>;
    })}
    <div className="nr-row">
      <button type="button" className="btn ghost" onClick={() => { setDirty(true); setList(l => [...l, { id: `px${Date.now().toString(36)}`, name: `Sunucu ${l.length + 1}`, host: '', user: 'opc', keyPath: '', enabled: true, accountIds: [] }]); }}>{x.add}</button>
      <button type="button" className="btn primary" disabled={!dirty} onClick={save}>{x.save}</button>
      {dirty && <span className="muted-text">{x.unsaved}</span>}
    </div>
  </div>;
}
