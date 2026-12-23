import { useMemo, useState } from 'react';
import SortTable from './SortTable';
import { filOf } from '../i18n-fil';
import { useGroupedRows, groupRowOf } from './AccountGroups';
import CardsBook from './CardsBook';

// Müşteri (user 2026-12-12, Full edition only): accounts with the fixed Müşteri role must not gain
// XP. Each switch lets one feature through for them; the switches are never saved: every launch
// starts from the defaults (Daily Reward, Daily Sign-in, 600-Day Sign In and tournament registration on, the rest off).
// Auto Play is never started on them by a bulk start, only by their own Play button.
const api = window.dreamteam;
const fill = (s, p = {}) => String(s || '').replace(/\{(\w+)\}/g, (_, k) => p[k] ?? '');

const TEXT = {
  tr: {
    title: 'Müşteri', subtitle: 'Müşteri rolündeki hesaplar XP kazanmasın diye: hangi özelliklerin bu hesaplarda çalışacağını sen seçersin',
    switches: 'Müşteri hesaplarında açık olanlar', resetNote: 'Seçimler kaydedilmez: uygulama her açıldığında varsayılanlara döner.', def: 'varsayılan: {v}', on: 'açık', off: 'kapalı',
    f: {
      dailyReward: ['Daily Reward', 'Stadyum hediyesi, günde 6 kademe (XP vermez). Auto Play olmadan da kendi sayacıyla toplanır.'],
      signIn: ['Daily Sign-in', 'Günlük seri imzası. Her gün {t}’de yapılır (uygulama sonra açıldıysa açılınca).'],
      signIn600: ['600-Day Sign In', '600 günlük imza. Daily Sign-in ile birlikte {t}’de yapılır.'],
      tasks: ['Günlük görev ödülleri', 'Biten günlük görevlerin ödülleri (XP verir).'],
      friendly: ['Friendly Match', 'Günlük rutindeki dostluk maçı.'],
      group: ['Group Match', '3v3 grup maçı; Auto Play’i çalışan müşteri yardımcı olarak da kullanılmaz.'],
      tournament: ['Turnuva kaydı', 'Turnuva kaydı (Turnuva sayfası, Auto Play günlük planı) ve seviye kontrolünün yerine koyması.'],
      pvp: ['PVP Arena', 'PVP maçları.'],
      tower: ['Kule', 'Kule maçları.'],
      goup: ['Go-up', 'Go-up maçları.'],
      proving: ['Boss / Ascent / Professional / Magic', 'Daily Boss, Elite Ascent, Professional ve Proving Grounds maçları.'],
      big3: ['Big 3 antrenmanı', 'Big 3 / Super Big 3 antrenmanları (Auto Play olmadan da otomatik çalışır).'],
      ots: ['OTS', 'Occupy The Stadium sırası (müşteri bizim bir ittifakımızdaysa).'],
      quiz: ['Daily Quiz', 'Günlük bilgi yarışması.'],
      slot: ['Daily Slot', 'Günlük slot çevirme.'],
      cheer: ['Cheer', 'Maçlara tezahürat.'],
      draft: ['Draft', 'Draft’a katılma (elle ve Oto Draft).'],
      donate: ['İttifak bağışı', 'Günlük rutindeki 100 TK ittifak bağışı.']
    },
    autoNote: 'Auto Play: “Tümünü başlat”, seçili / grup / rol başlatma müşteri hesaplarını hiç başlatmaz; yalnızca hesabın kendi Play tuşu başlatır. Auto Play çalışırken de yukarıdaki kapalı özellikler müşteride çalışmaz.',
    accounts: 'Müşteri hesapları', none: 'Müşteri rolünde hesap yok. Rolü Hesaplar sayfasından ver.',
    account: 'Hesap', reward: 'Daily Reward', signIn: 'Daily Sign-in', signIn600: '600-Day', autoplay: 'Auto Play',
    tabMain: 'Ayarlar', tabCards: 'Kartlar', cardsTitle: 'Müşteri › Kartlar', cardAccount: 'Müşteri hesabı',
    runNow: 'İmzaları şimdi yap', running: 'İmzalanıyor · {done}/{total}', lastRun: 'Son imza {t}', nextRun: 'Sonraki {t}',
    st: { claimed: 'alındı', signed: 'imzalandı', already: 'bugün yapılmış', off: 'kapalı' },
    error: 'hata',
    apOn: 'çalışıyor', apOff: '—',
    how: [
      'Sayfa Kartlar sekmesiyle açılır (Ayarlar en sonda). Müşteri › Kartlar senin Kartlar sayfanla aynı rolleri ve oyuncu rollerini kullanır; Sıfırla rolleri silmez.',
      'Müşteri sabit bir roldür (Hesaplar → rol). Bu roldeki hesaplarda maç oynatan ya da XP veren her özellik kapalıdır; açmak istediğini buradan açarsın.',
      'Seçimler kaydedilmez: uygulama her açıldığında varsayılanlara döner (Daily Reward, Daily Sign-in, 600-Day Sign In ve turnuva kaydı açık, diğerleri kapalı).',
      'Daily Reward 6 kademeyi kendi sayacıyla toplar (XP vermez). Daily Sign-in ve 600-Day Sign In her gün 19:12’de yapılır; uygulama 19:12’den sonra açıldıysa açıldıktan 1 dakika sonra yapılır.',
      'Kapalı bir özellik müşteri hesabında oyuna hiç gönderilmez: toplu işler müşteriyi atlar (Aktivite’ye tek satır yazılır), elle seçilse bile oyun isteği engellenir.',
      'Auto Play müşteri hesabında yalnızca kendi Play tuşuyla başlar; toplu başlatmalar onu atlar.',
      'TK / APK / TIX aktarımı, kart sentezi ve aktivasyonu, Auto Trade, Trading Hall, Pazar ve Kart Fabrikası müşteri hesaplarında hiç engellenmez; bunlar XP vermez.',
      'Kartlar sekmesi, Kartlar sayfasının aynısıdır ama yalnızca müşteri hesaplarıyla ve ayrı verilerle çalışır (roller, kart listesi, sentez ve aktivasyon ayarları ayrı dosyalarda). Senin Kartlar verin değişmez; ikisi aynı anda çalışabilir. Üstteki seçimden hangi müşteri hesabında çalışılacağını seçersin.',
      'Müşteri › Kartlar\'da da Kartlar sayfasındaki gibi altta sayfalar var: + ile yeni sayfa açılır, her sayfa kendi müşteri hesabıyla, kendi kart verisi ve sentez/aktivasyon ayarlarıyla aynı anda çalışır. Sekmede sayfada seçili hesabın adı yazar (hesap seçilmemişse No Team). Bir hesap aynı anda yalnız bir sayfada (senin Kartlar sayfaların dahil) sentez / aktivasyon yapar.'
    ]
  },
  en: {
    title: 'Customers', subtitle: 'Customer-role accounts gain no XP: you choose which features run on them',
    switches: 'On for customer accounts', resetNote: 'The choices are not saved: every launch goes back to the defaults.', def: 'default: {v}', on: 'on', off: 'off',
    f: {
      dailyReward: ['Daily Reward', 'The Stadium gift, 6 tiers a day (no XP). Collected with its own timer, without Auto Play too.'],
      signIn: ['Daily Sign-in', 'The daily streak sign-in. Done every day at {t} (or at launch when the app opens later).'],
      signIn600: ['600-Day Sign In', 'The 600-day sign-in. Done with Daily Sign-in at {t}.'],
      tasks: ['Daily task rewards', 'The rewards of finished daily tasks (they give XP).'],
      friendly: ['Friendly Match', 'The daily routine\'s friendly match.'],
      group: ['Group Match', 'The 3v3 group match; a customer running Auto Play is not lent as a helper either.'],
      tournament: ['Tournament registration', 'Tournament registration (Tournament page, Auto Play daily plan) and the level check\'s swap-in.'],
      pvp: ['PVP Arena', 'PVP matches.'],
      tower: ['Tower', 'Tower matches.'],
      goup: ['Go-up', 'Go-up matches.'],
      proving: ['Boss / Ascent / Professional / Magic', 'Daily Boss, Elite Ascent, Professional and Proving Grounds matches.'],
      big3: ['Big 3 training', 'Big 3 / Super Big 3 trainings (they run by themselves, without Auto Play).'],
      ots: ['OTS', 'The Occupy The Stadium queue (when the customer is in one of our alliances).'],
      quiz: ['Daily Quiz', 'The daily quiz.'],
      slot: ['Daily Slot', 'The daily slot spin.'],
      cheer: ['Cheer', 'Cheering at matches.'],
      draft: ['Draft', 'Joining a draft (by hand and Auto Draft).'],
      donate: ['Alliance donation', 'The daily routine\'s 100 TK alliance donation.']
    },
    autoNote: 'Auto Play: “Start all” and starting selected accounts, groups or roles never start customer accounts; only the account\'s own Play button does. While Auto Play runs, the switched-off features above stay off for the customer too.',
    accounts: 'Customer accounts', none: 'No account has the Customer role. Give it on the Accounts page.',
    account: 'Account', reward: 'Daily Reward', signIn: 'Daily Sign-in', signIn600: '600-Day', autoplay: 'Auto Play',
    tabMain: 'Settings', tabCards: 'Cards', cardsTitle: 'Customers › Cards', cardAccount: 'Customer account',
    runNow: 'Sign in now', running: 'Signing in · {done}/{total}', lastRun: 'Last sign-in {t}', nextRun: 'Next {t}',
    st: { claimed: 'claimed', signed: 'signed', already: 'done today', off: 'off' },
    error: 'error',
    apOn: 'running', apOff: '—',
    how: [
      "The page opens on the Cards tab (Settings is last). Customers \u203a Cards uses the same roles and player roles as your own Cards page; its Reset does not delete roles.",
      'Customer is a fixed role (Accounts → role). Every feature that plays a match or gives XP is off for its accounts; switch on here what you want.',
      'The choices are not saved: every launch goes back to the defaults (Daily Reward, Daily Sign-in, 600-Day Sign In and tournament registration on, the rest off).',
      'Daily Reward collects the 6 tiers with its own timer (no XP). Daily Sign-in and 600-Day Sign In are done every day at 19:12; when the app opens after 19:12, one minute after the launch.',
      'A switched-off feature never reaches the game for a customer account: bulk jobs leave the customer out (one Activity line) and even a hand-picked one is blocked.',
      'Auto Play starts on a customer account only by its own Play button; bulk starts leave it out.',
      'TK / APK / TIX transfer, card synthesis and activation, Auto Trade, Trading Hall, Market and Card Factory are never blocked on customer accounts; they give no XP.',
      'The Cards tab is the Cards page itself, but only with the customer accounts and its own data (roles, card list, synthesis and activation settings in separate files). Your own Cards data stays as it is; both can run at the same time. Pick the customer account to work on in the selector at the top.',
      'Customers › Cards has pages at the bottom too, like the Cards page: + opens a new page; every page works with its own customer account, card data and synthesis / activation settings, all at the same time. A tab shows the name of the account chosen on that page (No Team when none). One account runs synthesis / activation on one page at a time (your own Cards pages included).'
    ]
  },
  get fil() { return filOf(this.en); }
};

// RewardStatus: the Auto Play table's Daily Reward cell (App.jsx), the same timer
// the synthesis / activation settings the customer cards keep apart from the user's own
const CC_KEYS = ['synthLevels', 'synthFast', 'synthMaxedNoTeam', 'synthMaxedStars', 'activateLevels', 'activateReport'];
const ccApi = () => {
  const c = api.customerCards;
  return { ...api,
    cards: { refresh: c.refresh, reset: c.reset, addRole: c.addRole, updateRole: c.updateRole, deleteRole: c.deleteRole, setPlayerRoles: c.setPlayerRoles, setHiddenRoles: c.setHiddenRoles, setTrackedTeams: c.setTrackedTeams },
    synthesis: { start: c.synthesisStart, stop: c.synthesisStop },
    activate: { start: c.activateStart, stop: c.activateStop, levels: c.activateLevels },
    settings: { ...api.settings, update: c.settings },
    accounts: { ...api.accounts, setMain: c.choose } };
};

export default function CustomerPage({ state, t, toast, RewardStatus, refresh, msgText }) {
  const x = TEXT[t.lang] || TEXT.en;
  const c = state.customer || { toggles: {}, defaults: {}, keys: [], ids: [], run: null };
  const grp = useGroupedRows('customer-accounts');
  const [busy, setBusy] = useState(false);
  const accounts = state.accounts || [];
  const rows = useMemo(() => (c.ids || []).map(id => accounts.find(a => a.id === id)).filter(Boolean), [c.ids, accounts]);
  const set = async (key, value) => { try { await api.customer.set(key, value); } catch (e) { toast(e.message, 'error'); } };
  const runNow = async () => { setBusy(true); try { await api.customer.run(); } catch (e) { toast(e.message, 'error'); } finally { setBusy(false); } };
  const time = iso => (iso ? new Date(iso).toLocaleTimeString(t.lang === 'tr' ? 'tr-TR' : 'en-GB', { hour: '2-digit', minute: '2-digit' }) : '—');
  const stText = (v, key) => (!c.toggles[key] ? x.st.off : v ? (x.st[v] || v) : '—');
  const run = c.run;
  // Kartlar tab (user 2026-12-12): the Kartlar page over the customers' own card data and accounts
  const [view, setView] = useState('cards');
  const capi = useMemo(ccApi, []);
  const cc = state.customerCards;
  const cstate = useMemo(() => {
    if (!cc) return state;
    const settings = { ...(state.settings || {}) };
    for (const k of CC_KEYS) delete settings[k];
    return { ...state, cards: cc.cards, synthesis: cc.synthesis, activate: cc.activate, settings: { ...settings, ...(cc.settings || {}) }, accountProfile: { ...(state.accountProfile || {}), mainAccountId: cc.accountId }, accounts: rows };
  }, [state, cc, rows]);
  const seg = <div className="ap-seg customer-tabs"><button className={view === 'cards' ? 'active' : ''} onClick={() => setView('cards')}>{x.tabCards}</button><button className={view === 'main' ? 'active' : ''} onClick={() => setView('main')}>{x.tabMain}</button></div>;
  // more pages like the Kartlar page (user 2026-12-20), each tab named after its customer account
  const book = useMemo(() => ({ sheets: state.customerCardSheets || null, api: api.customerSheets, firstState: cstate, firstApi: capi, own: CC_KEYS, lsKey: 'customer.cards.sheet', accounts: rows, noAccount: 'No Team', pageProps: { mainLabel: x.cardAccount, title: x.cardsTitle, extraActions: seg } }), [state.customerCardSheets, cstate, capi, rows, x, seg]);
  if (view === 'cards' && cc) return <CardsBook state={state} t={t} refresh={refresh} toast={toast} msgText={msgText} book={book} />;
  return <div className="page customer-page">
    <div className="page-title"><div><h1>{x.title}</h1><span className="subtitle">{x.subtitle}</span></div>
      <div className="toolbar">
        {seg}
        <span className="muted-text">{run?.running ? fill(x.running, run) : run?.at ? fill(x.lastRun, { t: time(run.at) }) : ''}{c.nextAt ? ` · ${fill(x.nextRun, { t: time(c.nextAt) })}` : ''}</span>
        <button className="btn" disabled={busy || run?.running || !rows.length || (!c.toggles.signIn && !c.toggles.signIn600)} onClick={runNow}>{x.runNow}</button>
      </div></div>
    <div className="panel">
      <h3 className="section-title">{x.switches}</h3>
      <small className="muted-text">{x.resetNote}</small>
      <div className="customer-switches">{(c.keys || []).map(k => { const [name, hint] = x.f[k] || [k, '']; return <label key={k} className="check-row customer-switch">
        <input type="checkbox" checked={Boolean(c.toggles[k])} onChange={e => set(k, e.target.checked)} />
        <span><b>{name}</b> <small className="muted-text">{fill(x.def, { v: c.defaults[k] ? x.on : x.off })}</small><br /><small className="muted-text">{fill(hint, { t: c.runAt || '19:12' })}</small></span>
      </label>; })}</div>
      <p className="muted-text">{x.autoNote}</p>
    </div>
    <div className="panel table-panel">
      <h3 className="section-title">{x.accounts} <small className="muted-text">{rows.length}</small></h3>
      {!rows.length ? <p className="muted-text dp-pad">{x.none}</p> :
        <SortTable><thead><tr><th>{x.account}</th><th>{x.reward}</th><th>{x.signIn}</th><th>{x.signIn600}</th><th>{x.autoplay}</th></tr></thead>
          <tbody>{grp(rows, a => { const rw = state.rewards?.[a.id]; const r = run?.results?.[a.id] || {}; const ap = state.runtime?.[a.id]?.status;
            return <tr key={a.id}>
              <td><b>{a.name}</b></td>
              <td>{!c.toggles.dailyReward ? x.st.off : <RewardStatus reward={rw} t={t} />}</td>
              <td title={r.error || ''}>{r.error ? <span className="warn-text">{x.error}</span> : stText(r.signIn, 'signIn')}</td>
              <td title={r.error || ''}>{r.error ? <span className="warn-text">{x.error}</span> : stText(r.signIn600, 'signIn600')}</td>
              <td>{['running', 'preparing', 'starting'].includes(ap) ? x.apOn : x.apOff}</td>
            </tr>; }, groupRowOf(5))}</tbody></SortTable>}
    </div>
    <details className="panel pvp-how"><summary>{t.lang === 'tr' ? 'Nasıl çalışır?' : 'How does it work?'}</summary><ul>{x.how.map(l => <li key={l}>{l}</li>)}</ul></details>
  </div>;
}
