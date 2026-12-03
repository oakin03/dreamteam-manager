import { useEffect, useMemo, useRef, useState } from 'react';
import { filOf } from '../i18n-fil';
import { GroupedPicks } from './AccountGroups';
import BattlePassTab from './BattlePassTab';
import { roleDefs } from './AccountRoles';

const api = window.dreamteam;
const SITE = 'https://www.dreamteamph.com';
const fill = (s, p = {}) => String(s).replace(/\{(\w+)\}/g, (_, k) => p[k] ?? '');
const avatar = url => (url ? (/^https?:/.test(url) ? url : `${SITE}${url.startsWith('/') ? '' : '/'}${url}`) : null);
const itemName = it => it?.itemDetail?.name || it?.metadata?.name || it?.item?.name || it?.name || it?.itemType || '?';
const rewardMails = mails => (mails || []).filter(m => !m.isClaimed && Array.isArray(m.items) && m.items.length);

const TEXT = {
  tr: {
    title: 'Sosyal', subtitle: 'Gelen kutusu, arkadaşlar, sohbet, istekler ve engellenenler · hesap oyundan atılmaz',
    claimAll: 'Tüm hesapların gelen kutusunu topla', claimAllN: 'Tüm gelen kutularını topla ({n} posta)', claimingAll: 'Toplanıyor… {done}/{total}', claimedAll: '{mails} posta toplandı · {accounts} hesap', claimedNone: 'Toplanacak ödül yok', claimAllFailed: '{n} posta toplanamadı', claimedPass: '{rewards} Battle Pass ödülü toplandı · {accounts} hesap', claimedAllHint: 'Gelen kutularındaki ödüller ve Battle Pass ücretsiz ödülleri birlikte toplanır',
    account: 'Hesap', refresh: 'Yenile', loading: 'Yükleniyor…', loadedAt: '{t} güncellendi', notReady: 'Bu sayfa uygulama yeniden başlatılınca çalışır.',
    tabs: { mail: 'Gelen Kutusu', friends: 'Arkadaşlar', chat: 'Sohbet', requests: 'İstekler', blocked: 'Engellenenler', pass: 'Battle Pass', settings: 'Ayarlar' },
    overview: 'Hesaplar', badgeHint: '{r} istek · {u} okunmamış mesaj · {m} ödüllü posta',
    mail: { claimAll: 'Hepsini topla ({n})', claim: 'Topla', claimed: 'Toplandı', noRewards: 'Ödül yok', empty: 'Gelen kutusu boş.', system: 'Sistem', expires: '{t} tarihinde silinir', rewards: 'Ödüller', subject: 'Konu', date: 'Tarih', status: 'Durum' },
    scout: { open: 'Scout', title: '{name} · Scout', refresh: '{m} dk sonra yenilenir', sign: 'İmzala', signed: 'İmzalandı', empty: 'Panoda oyuncu yok.', close: 'Kapat', price: 'Fiyat', done: '{name} imzalandı' },
    friends: { empty: 'Bu hesabın arkadaşı yok.', online: 'Çevrimiçi', offline: 'Çevrimdışı', chat: 'Sohbet', remove: 'Çıkar', sure: 'Emin misin?', yes: 'Evet, çıkar', no: 'Vazgeç', count: '{n}/50 arkadaş', unread: '{n} yeni' },
    chat: { pick: 'Soldan bir arkadaş seç.', empty: 'Bu sohbette mesaj yok.', placeholder: '{name} kullanıcısına yaz…', send: 'Gönder', sending: 'Gönderiliyor…', archived: 'Oyun sohbetleri her gün 19:00 civarında siler; uygulama bir gün daha saklar.', you: 'Sen', noFriends: 'Sohbet için önce arkadaş gerekir.' },
    requests: { incoming: 'Gelen istekler', outgoing: 'Gönderilen istekler', accept: 'Kabul et', decline: 'Reddet', cancel: 'İptal et', noneIn: 'Bekleyen gelen istek yok.', noneOut: 'Bekleyen gönderilmiş istek yok.', send: 'Arkadaşlık isteği gönder', search: 'Takım adı (en az 2 harf)…', find: 'Ara', noResults: 'Bu adla takım bulunamadı.', add: 'İstek gönder', status: { PENDING: 'İstek bekliyor', ACCEPTED: 'Zaten arkadaş', BLOCKED: 'Engelli' }, level: 'Lv {n}', sent: 'Arkadaşlık isteği gönderildi' },
    blocked: { unblock: 'Engeli kaldır', empty: 'Engellenen oyuncu yok.' },
    cfg: { title: 'Okuma sıklığı (role göre)', hint: 'Uygulama istek, okunmamış mesaj ve ödüllü posta rozetlerini bir hesabı yalnızca rolünün süresi dolunca okur. Kapalı rolün hesapları okunmaz ve sohbet arşivine alınmaz. Varsayılan: Main ve 2. Main 10 dk, diğerleri 60 dk.', role: 'Rol', accounts: 'Hesap', every: 'Her (dakika)', off: 'Kapalı' },
    done: { accept: 'İstek kabul edildi', decline: 'İstek reddedildi', cancel: 'İstek iptal edildi', remove: 'Arkadaş çıkarıldı', unblock: 'Engel kaldırıldı', claim: 'Ödüller toplandı', sent: 'Mesaj gönderildi' }
  },
  en: {
    title: 'Social', subtitle: 'Inbox, friends, chat, requests and blocked players · the account is not signed out of the game',
    claimAll: "Claim every account's inbox", claimAllN: 'Claim every inbox ({n} mails)', claimingAll: 'Claiming… {done}/{total}', claimedAll: '{mails} mail(s) claimed · {accounts} account(s)', claimedNone: 'No rewards to claim', claimAllFailed: '{n} mail(s) could not be claimed', claimedPass: '{rewards} Battle Pass reward(s) claimed · {accounts} account(s)', claimedAllHint: 'Inbox rewards and the free Battle Pass rewards are claimed together',
    account: 'Account', refresh: 'Refresh', loading: 'Loading…', loadedAt: 'updated {t}', notReady: 'This page works after the app is restarted.',
    tabs: { mail: 'Inbox', friends: 'Friends', chat: 'Chat', requests: 'Requests', blocked: 'Blocked', pass: 'Battle Pass', settings: 'Settings' },
    overview: 'Accounts', badgeHint: '{r} request(s) · {u} unread message(s) · {m} mail(s) with rewards',
    mail: { claimAll: 'Claim all ({n})', claim: 'Claim', claimed: 'Claimed', noRewards: 'No rewards', empty: 'The inbox is empty.', system: 'System', expires: 'deleted on {t}', rewards: 'Rewards', subject: 'Subject', date: 'Date', status: 'Status' },
    scout: { open: 'Scout', title: '{name} · Scout', refresh: 'refreshes in {m} min', sign: 'Sign', signed: 'Signed', empty: 'No players on the board.', close: 'Close', price: 'Price', done: '{name} signed' },
    friends: { empty: 'This account has no friends.', online: 'Online', offline: 'Offline', chat: 'Chat', remove: 'Remove', sure: 'Sure?', yes: 'Yes, remove', no: 'Cancel', count: '{n}/50 friends', unread: '{n} new' },
    chat: { pick: 'Pick a friend on the left.', empty: 'No messages in this chat.', placeholder: 'Write to {name}…', send: 'Send', sending: 'Sending…', archived: 'The game wipes chats every day around 19:00; the app keeps them one more day.', you: 'You', noFriends: 'A chat needs a friend first.' },
    requests: { incoming: 'Incoming requests', outgoing: 'Sent requests', accept: 'Accept', decline: 'Decline', cancel: 'Cancel', noneIn: 'No incoming requests.', noneOut: 'No sent requests waiting.', send: 'Send a friend request', search: 'Team name (at least 2 letters)…', find: 'Search', noResults: 'No team with this name.', add: 'Send request', status: { PENDING: 'Request pending', ACCEPTED: 'Already friends', BLOCKED: 'Blocked' }, level: 'Lv {n}', sent: 'Friend request sent' },
    blocked: { unblock: 'Unblock', empty: 'No blocked players.' },
    cfg: { title: 'Read interval (per role)', hint: 'The app reads the request, unread message and reward mail badges of an account only when its role interval is due. Accounts of a role that is off are not read and not copied into the chat archive. Default: Main and 2. Main 10 min, every other role 60 min.', role: 'Role', accounts: 'Accounts', every: 'Every (minutes)', off: 'Off' },
    done: { accept: 'Request accepted', decline: 'Request declined', cancel: 'Request cancelled', remove: 'Friend removed', unblock: 'Unblocked', claim: 'Rewards claimed', sent: 'Message sent' }
  },
  get fil() { return filOf(this.en); }
};

function Avatar({ url, name }) {
  const [broken, setBroken] = useState(false);
  const src = avatar(url);
  return src && !broken
    ? <img className="so-av" src={src} alt="" onError={() => setBroken(true)}/>
    : <span className="so-av so-av-txt">{String(name || '?').slice(0, 1).toUpperCase()}</span>;
}

const when = (iso, lang) => {
  if (!iso) return '—';
  const d = new Date(iso);
  const today = new Date().toDateString() === d.toDateString();
  return today ? d.toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit' }) : d.toLocaleString(lang, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
};

const POLL_DEFAULT = { main: 10, main2: 10 };
function PollSettings({ state, x, toast }) {
  const defs = roleDefs(state.settings);
  const saved = state.settings?.socialPoll || {};
  const prof = state.accountProfile || {};
  const roleOfId = a => (prof.realMainAccountId === a.id ? 'main' : prof.secondMainId === a.id ? 'main2' : (a.role && defs.some(d => d.id === a.role) ? a.role : 'side'));
  const counts = {};
  for (const a of state.accounts || []) { const r = roleOfId(a); counts[r] = (counts[r] || 0) + 1; }
  const [draft, setDraft] = useState({});
  const minutesOf = id => (id in draft ? draft[id] : (saved[id] ?? POLL_DEFAULT[id] ?? 60));
  const save = (id, v) => {
    setDraft(d => ({ ...d, [id]: v }));
    api.settings.update({ socialPoll: { ...saved, ...draft, [id]: v } }).catch(e => toast(e.message, 'error'));
  };
  return <div className="panel so-panel">
    <div className="so-panel-head"><b>{x.title}</b></div>
    <p className="muted-text">{x.hint}</p>
    <table className="data-table"><thead><tr><th>{x.role}</th><th>{x.accounts}</th><th>{x.every}</th><th>{x.off}</th></tr></thead><tbody>
      {defs.map(d => { const m = minutesOf(d.id); const off = Number(m) === 0; return <tr key={d.id}>
        <td><b>{d.name}</b></td><td className="num">{counts[d.id] || 0}</td>
        <td><input type="number" min="1" max="1440" disabled={off} value={off ? '' : m} onChange={e => { const n = Math.max(1, Math.min(1440, Math.floor(Number(e.target.value)) || 1)); setDraft(p => ({ ...p, [d.id]: n })); }} onBlur={e => { const n = Math.max(1, Math.min(1440, Math.floor(Number(e.target.value)) || 1)); if (n !== (saved[d.id] ?? POLL_DEFAULT[d.id] ?? 60)) save(d.id, n); }} style={{ width: 80 }} /></td>
        <td><input type="checkbox" checked={off} onChange={e => save(d.id, e.target.checked ? 0 : (POLL_DEFAULT[d.id] ?? 60))} aria-label={x.off + ' · ' + d.name} /></td>
      </tr>; })}
    </tbody></table>
  </div>;
}

export default function SocialPage({ state, t, toast }) {
  const lang = t.lang === 'tr' ? 'tr' : t.lang === 'fil' ? 'fil-PH' : 'en';
  const x = TEXT[t.lang] || TEXT.en;
  const accounts = state.accounts || [];
  const mainId = state.accountProfile?.mainAccountId;
  const [accountId, setAccountId] = useState(() => mainId || accounts[0]?.id || null);
  const [tab, setTab] = useState('mail');
  const [view, setView] = useState(null);
  const [busy, setBusy] = useState(false);
  const [friendId, setFriendId] = useState(null);
  const [conv, setConv] = useState(null);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [confirm, setConfirm] = useState(null);
  const [scout, setScout] = useState(null); // { friend, data, loading }
  const listRef = useRef(null);
  const badges = state.social?.badges || {};
  const ready = Boolean(api?.social);

  const load = async (id = accountId) => {
    if (!id || !ready) return;
    setBusy(true);
    try { setView(await api.social.view(id)); } catch (e) { toast(e.message, 'error'); } finally { setBusy(false); }
  };
  useEffect(() => { setView(null); setConv(null); setFriendId(null); load(accountId); }, [accountId]);

  const openChat = async fid => {
    setTab('chat');
    setFriendId(fid);
    setConv(null);
    try { setConv(await api.social.conversation(accountId, fid)); } catch (e) { toast(e.message, 'error'); }
  };
  useEffect(() => { listRef.current?.scrollTo({ top: listRef.current.scrollHeight }); }, [conv]);

  // New messages in the open chat show up with the background check.
  const openUnread = badges[accountId]?.unreadBy?.[friendId] || 0;
  useEffect(() => { if (tab === 'chat' && friendId && openUnread > 0) openChat(friendId); }, [openUnread]);

  const act = async (action, id, done) => {
    setBusy(true);
    try { setView(await api.social.act(accountId, action, id)); toast(done, 'success'); } catch (e) { toast(e.message, 'error'); } finally { setBusy(false); setConfirm(null); }
  };
  const [q, setQ] = useState('');
  const [found, setFound] = useState(null);
  const find = async () => { if (!q.trim()) return; setBusy(true); try { setFound(await api.social.search(accountId, q)); } catch (e) { toast(e.message, 'error'); } finally { setBusy(false); } };
  const request = async u => { await act('request', u.id, x.requests.sent); setFound(f => (f || []).map(v => v.id === u.id ? { ...v, friendshipStatus: 'PENDING' } : v)); };
  const claim = async mailId => {
    setBusy(true);
    try { setView(await api.social.claimMail(accountId, mailId)); toast(x.done.claim, 'success'); } catch (e) { toast(e.message, 'error'); } finally { setBusy(false); }
  };
  const send = async () => {
    if (!text.trim() || !friendId) return;
    setSending(true);
    try {
      await api.social.send(accountId, friendId, text);
      setText('');
      setConv(await api.social.conversation(accountId, friendId));
    } catch (e) { toast(e.message, 'error'); } finally { setSending(false); }
  };

  const openScout = async f => {
    setScout({ friend: f, data: null, loading: true });
    try { const data = await api.social.friendScout(accountId, f.id); setScout({ friend: f, data, loading: false }); }
    catch (e) { setScout(null); toast(e.message, 'error'); }
  };
  const signFrom = async p => {
    if (!scout) return;
    setScout(s => ({ ...s, loading: true }));
    try {
      const r = await api.social.friendSign(accountId, scout.friend.id, p.id);
      setScout(s => ({ ...s, loading: false, data: { ...s.data, freeAgents: r.freeAgents?.length ? r.freeAgents : s.data.freeAgents.map(a => a.id === p.id ? { ...a, isSigned: true } : a) } }));
      toast(fill(x.scout.done, { name: p.visualName || p.name }), 'success');
    } catch (e) { setScout(s => ({ ...s, loading: false })); toast(e.message, 'error'); }
  };
  const friends = view?.friends || [];
  const friend = friends.find(f => f.id === friendId);
  // requests come normalised from the service: friendshipId + user {id, teamName, avatarUrl}
  const reqRow = r => ({ id: r.friendshipId || r.id, user: r.user || r.from || r.sender || r.friend || r.receiver || r.to || r });
  const incoming = (view?.requests || []).map(reqRow);
  const outgoing = (view?.sent || []).map(reqRow);
  const mails = view?.mails || [];
  const withRewards = rewardMails(mails);
  const b = badges[accountId] || {};
  const counts = { mail: withRewards.length, friends: friends.length, chat: b.unread || 0, requests: incoming.length, blocked: (view?.blocked || []).length };
  const sortedFriends = useMemo(() => [...friends].sort((a, z) => (z.unread || 0) - (a.unread || 0) || Number(z.online) - Number(a.online) || String(a.teamName).localeCompare(String(z.teamName))), [friends]);

  if (!ready) return <div className="page"><div className="page-title"><div><h1>{x.title}</h1></div></div><div className="panel empty big"><b>{x.notReady}</b></div></div>;

  return <div className="page social-page">
    <div className="page-title">
      <div><h1>{x.title}</h1><span className="subtitle">{x.subtitle}</span></div>
      <div className="toolbar">
        {/* every account's mailbox at once (user 2026-11-13) */}
        <button className="btn success" disabled={Boolean(state.social?.claimingAll)} title={x.claimedAllHint} onClick={async () => { try { const r = await api.social.claimAllMail(); toast(r.mails ? String(x.claimedAll).replace('{mails}', r.mails).replace('{accounts}', r.accounts) : (r.pass?.rewards ? '' : x.claimedNone), r.mails || r.pass?.rewards ? 'success' : 'info'); if (r.pass?.rewards) toast(String(x.claimedPass).replace('{rewards}', r.pass.rewards).replace('{accounts}', r.pass.accounts), 'success'); if (r.failed || r.pass?.failed) toast(String(x.claimAllFailed).replace('{n}', (r.failed || 0) + (r.pass?.failed || 0)), 'error'); } catch (e) { toast(e.message, 'error'); } }}>
          {state.social?.claimingAll ? String(x.claimingAll).replace('{done}', (state.social.claimingAll.phase === 'pass' && state.social.passRun) ? state.social.passRun.done : state.social.claimingAll.done).replace('{total}', (state.social.claimingAll.phase === 'pass' && state.social.passRun) ? state.social.passRun.total : state.social.claimingAll.total) : (state.social?.totals?.mail ? String(x.claimAllN).replace('{n}', state.social.totals.mail) : x.claimAll)}
        </button>
        <label className="so-account"><span>{x.account}</span>
          <select value={accountId || ''} onChange={e => setAccountId(e.target.value)}>
            {accounts.map(a => { const k = badges[a.id] || {}; const n = (k.requests || 0) + (k.unread || 0); return <option key={a.id} value={a.id}>{a.name}{n ? ` · ${n} ●` : ''}{k.mail ? ` · ✉${k.mail}` : ''}</option>; })}
          </select>
        </label>
        <button className="btn ghost" disabled={busy} onClick={() => load()}>{busy ? x.loading : x.refresh}</button>
      </div>
    </div>

    <div className="so-overview" aria-label={x.overview}>
      <GroupedPicks storeKey="social" multi={false} accounts={accounts} selected={accountId ? [accountId] : []} onSet={() => {}} render={a => { const k = badges[a.id] || {}; const alert = (k.requests || 0) + (k.unread || 0); return <button key={a.id} className={`so-acc ${a.id === accountId ? 'active' : ''}`} title={fill(x.badgeHint, { r: k.requests || 0, u: k.unread || 0, m: k.mail || 0 })} onClick={() => setAccountId(a.id)}>
        <span>{a.name}</span>{alert > 0 && <i className="so-dot">{alert}</i>}{k.mail > 0 && <i className="so-mail">✉ {k.mail}</i>}
      </button>; }} />
    </div>

    <div className="so-tabs" role="tablist">
      {Object.keys(x.tabs).map(k => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'active' : ''} onClick={() => setTab(k)}>
        {x.tabs[k]}{counts[k] > 0 && <i className={(k === 'chat' || k === 'requests') ? 'so-dot' : 'so-count'}>{counts[k]}</i>}
      </button>)}
      <span className="so-loaded">{view?.loadedAt ? fill(x.loadedAt, { t: when(view.loadedAt, lang) }) : busy ? x.loading : ''}</span>
    </div>

    {tab === 'mail' && <div className="panel so-panel">
      <div className="so-panel-head"><b>{x.tabs.mail}</b><button className="btn success small" disabled={busy || !withRewards.length} onClick={() => claim(null)}>{fill(x.mail.claimAll, { n: withRewards.length })}</button></div>
      {!mails.length ? <div className="empty">{busy ? x.loading : x.mail.empty}</div> : <div className="so-mails">
        {mails.map(m => { const open = !m.isClaimed && m.items?.length; return <details key={m.id} className={`so-mail-row ${open ? 'has' : ''}`}>
          <summary>
            <span className="so-mail-sub"><b>{m.subject || '—'}</b>{m.isSystem && <em>{x.mail.system}</em>}</span>
            <span className="so-items">{(m.items || []).map(it => <span key={it.id || itemName(it)} className="so-item">{it.itemDetail?.icon && <img src={avatar(it.itemDetail.icon)} alt="" onError={e => { e.currentTarget.style.display = 'none'; }}/>}{it.quantity ?? it.amount ?? 1} {itemName(it)}</span>)}{!m.items?.length && <span className="muted">{x.mail.noRewards}</span>}</span>
            <time>{when(m.createdAt, lang)}</time>
            {open ? <button className="btn accent small" disabled={busy} onClick={e => { e.preventDefault(); claim(m.id); }}>{x.mail.claim}</button> : <span className="pill muted"><i/>{m.items?.length ? x.mail.claimed : x.mail.noRewards}</span>}
          </summary>
          <p className="so-mail-body">{m.content}</p>
          {m.expiresAt && <small className="muted">{fill(x.mail.expires, { t: new Date(m.expiresAt).toLocaleDateString(lang) })}</small>}
        </details>; })}
      </div>}
    </div>}

    {tab === 'pass' && <BattlePassTab state={state} t={t} toast={toast} />}

    {tab === 'friends' && <div className="panel so-panel">
      <div className="so-panel-head"><b>{fill(x.friends.count, { n: friends.length })}</b></div>
      {scout && <div className="so-scout">
        <div className="so-scout-head"><b>{fill(x.scout.title, { name: scout.friend.teamName })}</b>{scout.data && <small className="muted">{fill(x.scout.refresh, { m: Math.ceil((scout.data.refreshesIn || 0) / 60) })}</small>}<span className="sp"/><button className="btn ghost small" onClick={() => setScout(null)}>{x.scout.close}</button></div>
        {!scout.data ? <div className="empty">{x.loading}</div> : !scout.data.freeAgents.length ? <div className="empty">{x.scout.empty}</div> : <div className="so-scout-grid">{scout.data.freeAgents.map(p => <div key={p.id} className={`so-scout-card ${p.isSigned ? 'signed' : ''}`}>
          <b>{p.visualName || p.name}</b><small>{[p.position, p.rating, p.team].filter(Boolean).join(' · ')}</small>
          <span className="num">{x.scout.price}: {Number(p.baseSalary || 0).toLocaleString()}</span>
          {p.isSigned ? <span className="muted">{x.scout.signed}</span> : <button className="btn primary small" disabled={scout.loading} onClick={() => signFrom(p)}>{x.scout.sign}</button>}
        </div>)}</div>}
      </div>}
      {!friends.length ? <div className="empty">{busy ? x.loading : x.friends.empty}</div> : <div className="so-list">
        {sortedFriends.map(f => <div key={f.id} className="so-row">
          <Avatar url={f.avatarUrl} name={f.teamName}/>
          <div className="so-who"><b>{f.teamName}</b><small className={f.online ? 'on' : ''}>{f.online ? x.friends.online : x.friends.offline}</small></div>
          {f.unread > 0 && <i className="so-dot">{fill(x.friends.unread, { n: f.unread })}</i>}
          <span className="sp"/>
          <button className="btn ghost small" onClick={() => openChat(f.id)}>{x.friends.chat}</button>
          <button className="btn ghost small" onClick={() => openScout(f)}>{x.scout.open}</button>
          {confirm === f.id
            ? <><span className="so-sure">{x.friends.sure}</span><button className="btn danger-soft small" disabled={busy} onClick={() => act('remove', f.id, x.done.remove)}>{x.friends.yes}</button><button className="btn ghost small" onClick={() => setConfirm(null)}>{x.friends.no}</button></>
            : <button className="btn danger-soft small" onClick={() => setConfirm(f.id)}>{x.friends.remove}</button>}
        </div>)}
      </div>}
    </div>}

    {tab === 'chat' && <div className="panel so-chat">
      <aside>
        {!friends.length && <div className="empty">{x.chat.noFriends}</div>}
        {sortedFriends.map(f => <button key={f.id} className={f.id === friendId ? 'active' : ''} onClick={() => openChat(f.id)}>
          <Avatar url={f.avatarUrl} name={f.teamName}/><span className="so-name">{f.teamName}</span>{f.unread > 0 && <i className="so-dot">{f.unread}</i>}
        </button>)}
      </aside>
      <section>
        {!friend ? <div className="empty big"><b>{x.chat.pick}</b><span>{x.chat.archived}</span></div> : <>
          <header><Avatar url={friend.avatarUrl} name={friend.teamName}/><b>{friend.teamName}</b><small className={friend.online ? 'on' : ''}>{friend.online ? x.friends.online : x.friends.offline}</small><span className="sp"/><small className="muted">{x.chat.archived}</small></header>
          <div className="so-msgs" ref={listRef}>
            {!conv ? <div className="empty">{x.loading}</div> : !conv.messages.length ? <div className="empty">{x.chat.empty}</div> : conv.messages.map(m => { const mine = m.senderId === conv.userId; return <div key={m.id} className={`so-msg ${mine ? 'mine' : ''}`}>
              <p>{m.message}</p><time>{mine ? x.chat.you : (m.senderName || friend.teamName)} · {when(m.timestamp, lang)}</time>
            </div>; })}
          </div>
          <form className="so-send" onSubmit={e => { e.preventDefault(); send(); }}>
            <input id="so-text" value={text} maxLength={500} onChange={e => setText(e.target.value)} placeholder={fill(x.chat.placeholder, { name: friend.teamName })}/>
            <button className="btn primary" disabled={sending || !text.trim()}>{sending ? x.chat.sending : x.chat.send}</button>
          </form>
        </>}
      </section>
    </div>}

    {tab === 'requests' && <div className="panel so-panel so-search"><div className="so-panel-head"><b>{x.requests.send}</b></div>
      <div className="so-search-bar"><input value={q} placeholder={x.requests.search} onChange={e => setQ(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') find(); }} /><button className="btn primary small" disabled={busy || !q.trim()} onClick={find}>{x.requests.find}</button></div>
      {found && (!found.length ? <div className="empty">{x.requests.noResults}</div> : <div className="so-list">{found.map(u => <div key={u.id} className="so-row">
        <Avatar url={u.avatarUrl} name={u.teamName}/><div className="so-who"><b>{u.teamName}</b><small>{(x.requests.level || '').replace('{n}', u.level ?? '?')}</small></div><span className="sp"/>
        {u.friendshipStatus && u.friendshipStatus !== 'NONE' ? <span className="muted">{x.requests.status[u.friendshipStatus] || u.friendshipStatus}</span> : <button className="btn primary small" disabled={busy} onClick={() => request(u)}>{x.requests.add}</button>}
      </div>)}</div>)}
    </div>}
    {tab === 'requests' && <div className="so-two">
      <div className="panel so-panel"><div className="so-panel-head"><b>{x.requests.incoming}</b></div>
        {!incoming.length ? <div className="empty">{x.requests.noneIn}</div> : <div className="so-list">{incoming.map(r => <div key={r.id} className="so-row">
          <Avatar url={r.user.avatarUrl} name={r.user.teamName}/><div className="so-who"><b>{r.user.teamName || '?'}</b></div><span className="sp"/>
          <button className="btn success small" disabled={busy} onClick={() => act('accept', r.id, x.done.accept)}>{x.requests.accept}</button>
          <button className="btn ghost small" disabled={busy} onClick={() => act('decline', r.id, x.done.decline)}>{x.requests.decline}</button>
        </div>)}</div>}
      </div>
      <div className="panel so-panel"><div className="so-panel-head"><b>{x.requests.outgoing}</b></div>
        {!outgoing.length ? <div className="empty">{x.requests.noneOut}</div> : <div className="so-list">{outgoing.map(r => <div key={r.id} className="so-row">
          <Avatar url={r.user.avatarUrl} name={r.user.teamName}/><div className="so-who"><b>{r.user.teamName || '?'}</b></div><span className="sp"/>
          <button className="btn danger-soft small" disabled={busy} onClick={() => act('cancel', r.id, x.done.cancel)}>{x.requests.cancel}</button>
        </div>)}</div>}
      </div>
    </div>}

    {tab === 'settings' && <PollSettings state={state} x={x.cfg} toast={toast} />}

    {tab === 'blocked' && <div className="panel so-panel">
      {!(view?.blocked || []).length ? <div className="empty">{x.blocked.empty}</div> : <div className="so-list">{view.blocked.map(u => <div key={u.id} className="so-row">
        <Avatar url={u.avatarUrl} name={u.teamName}/><div className="so-who"><b>{u.teamName || '?'}</b></div><span className="sp"/>
        <button className="btn ghost small" disabled={busy} onClick={() => act('unblock', u.id, x.done.unblock)}>{x.blocked.unblock}</button>
      </div>)}</div>}
    </div>}
  </div>;
}
