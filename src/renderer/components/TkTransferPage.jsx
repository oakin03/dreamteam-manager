import { useState } from 'react';
import SortTable from './SortTable';
import { filOf } from '../i18n-fil';
import InjuryMark from './InjuryMark';
import { GroupedPicks, useGroupedRows, groupRowOf, asAccounts } from './AccountGroups';
import ApkTransferTab from './ApkTransferTab';

const api = window.dreamteam;
// why a side had no usable listing: "3 under the minimum price · 2 of a player main already has (X)"
const whyText = (x, w) => (!w.listed ? x.why.none : ['low', 'apk', 'owned'].filter(k => w[k]).map(k => x.why[k].replace('{n}', w[k]).replace('{names}', (w.names || []).join(', '))).join(' · '));
const TEXT = {
  tr: {
    title: 'TK Aktarımı', subtitle: 'Yan hesaplardaki TK\'yı pazar + trade ile ana hesaba taşır · TK harcanmaz, APK harcanır',
    setup: 'Ayarlar', main: 'Ana hesap', mains: 'Hedef hesaplar', multiHint: 'Birden fazla hedef: yan hesaplar aktarabilecekleri TK’ya göre hedeflere bölünür (uygun ilanı ya da TK’sı olmayanlar alınmaz); her hedef kendi başına çalışır, biri bitince ya da hata verince diğerleri devam eder. Aktarılacak TK her hedef için ayrıdır.', splitting: 'Yan hesaplar hedeflere bölünüyor…', sides: 'Yan hesaplar', selectAll: 'Tümünü seç', clear: 'Seçimi temizle',
    minSalary: 'Minimum oyuncu fiyatı (TK)', maxApk: 'Maksimum APK (oyuncu başı)', target: 'Aktarılacak TK',
    minSalaryHint: '0–2500', maxApkHint: 'en az 20', targetHint: 'bu değer geçilince durur',
    start: 'Başlat', stop: 'Durdur', save: 'Kaydet', pause: 'Duraklat', resume: 'Devam et', cont: 'Devam ettir ({tk} / {target})', contHint: 'Yarıda kalan aktarımı aynı ayarlarla sürdürür: şimdiye kadar aktarılan TK sayılır, hedefe kalan kadar aktarılır.', pausedNote: 'Duraklatıldı: o anki tur bitince bekler',
    loop: 'APK aktarımıyla döngü', loopHint: 'Önce APK aktarımı (APK / TIX sekmesindeki ayarlarla, alıcı = hedef hesap), sonra TK aktarımı; aktarılan TK’nın toplamı hedefe ulaşana kadar sırayla tekrar eder.', loopTarget: 'Toplam aktarılacak TK', errLoopOne: 'Döngü tek hedef hesapla çalışır.',
    loopLive: 'Döngü', loopLast: 'Son döngü', loopCycle: 'Tur {n}', loopTotal: 'Toplam aktarılan TK', loopApk: 'Aktarılan APK', loopPhase: { apk: 'APK aktarılıyor', tk: 'TK aktarılıyor' }, loopCol: { n: 'Tur', apk: 'APK', tk: 'TK', apkR: 'APK sonucu', tkR: 'TK sonucu' },
    loopReason: { interrupted: 'Yarıda kaldı (uygulama kapandı)', target: 'Hedefe ulaşıldı', stopped: 'Durduruldu', noListings: 'Yan hesaplarda uygun ilan kalmadı', noProgress: 'Bir turda ne APK ne TK aktarıldı', limit: 'Tur sınırına ulaşıldı', error: 'Hata' },
    errMain: 'Ana hesabı seç.', errSides: 'En az bir yan hesap seç.', errSalary: 'Fiyat 0 ile 2500 arasında tam sayı olmalı.', errApk: 'APK en az 20 olmalı (tam sayı).', errTarget: 'Aktarılacak TK\'yı gir.',
    live: 'Canlı durum', last: 'Son çalıştırma', none: 'Henüz TK aktarımı yapılmadı.',
    transferred: 'Aktarılan TK', apkSpent: 'Harcanan APK', rounds: 'Tur',
    account: 'Hesap', role: 'Rol', roleMain: 'Ana', roleSide: 'Yan', tk: 'TK', apk: 'APK', bought: 'Alınan', relisted: 'Tekrar listelenen', tkMoved: 'Aktardığı TK', status: 'Durum',
    st: { queued: 'Sırada', login: 'Bağlanıyor', ready: 'Hazır', buying: 'Satın alınıyor', trading: 'Trade', listing: 'Pazara koyuluyor', idle: 'Uygun ilan yok', error: 'Hata' },
    note: { noListings: 'uygun ilan yok', noTk: 'TK yetmiyor', roomFull: 'kadroda yer yok' },
    why: { none: 'pazarda APK ilanı yok', low: '{n} ilan minimum fiyatın altında', apk: '{n} ilan APK fiyatı yüksek', owned: '{n} ilanın oyuncusu ana hesapta var ({names})' },
    step: { paused: 'Duraklatıldı', starting: 'Başlıyor', order: 'Hesaplar TK\'ya göre sıralanıyor', reading: '{side} ilanları okunuyor', buying: '{side} · {name} alınıyor ({n}/{of})', trading: '{side} ile trade · {n} oyuncu', listing: '{side} · {name} pazara koyuluyor' },
    reason: { target: 'Hedef aşıldı', apk: 'APK bitti', noListings: 'Uygun ilan kalmadı', stopped: 'Durduruldu', limit: 'Durduruldu', error: 'Hata', interrupted: 'Yarıda kaldı (uygulama kapandı)' },
    players: 'Oyuncular', noPlayers: 'Henüz uygun oyuncu bulunmadı.', round: 'Tur', player: 'Oyuncu', side: 'Yan hesap', salary: 'Fiyat (TK)', price: 'APK',
    item: { toBuy: 'Satın alınacak', buying: 'Satın alınıyor', bought: 'Satın alındı', trading: 'Takasa veriliyor', traded: 'Takasla verildi', listing: 'Listeleniyor', relisted: 'Tekrar listelendi', buyFailed: 'Alınamadı', tradeFailed: 'Takas başarısız', relistFailed: 'Listelenemedi', skipped: 'APK yetmedi' },
    how: 'Nasıl çalışır?',
    howLines: [
      'Ana hesap, seçili yan hesapların pazarda APK ile listelediği oyuncuları alır: fiyatı en fazla "Maksimum APK", oyuncu fiyatı (TK) en az "Minimum oyuncu fiyatı" olanlar. Ana hesapta zaten olan oyuncu ve aynı oyuncudan ikinci kopya alınmaz. İlk ilanları sen açarsın; sistem ilan açmaz.',
      'Bir yan hesaptan bir seferde en fazla 5 oyuncu alınır (yer, APK ve yan hesabın TK\'sı yettiği kadar). Sonra yan hesap trade odası açar, ana hesap oyuncuları geri verir; yan hesap oyuncuların fiyat (TK) toplamı kadar TK öder (trade\'de maaş değil fiyat geçer).',
      'Trade\'den sonra yan hesap aynı oyuncuları aynı APK fiyatıyla tekrar pazara koyar, satışın APK\'sı toplanır. Böylece ana hesap aynı oyuncuları tekrar alabilir.',
      "Önce elinde 17–59 APK kalmış yan hesaplar satar (60'a en yakın olan önce); hesap 60 APK'yı geçince sıradaki 17–59'luk hesaba geçilir. Böyle hesap kalmayınca başlanan yan hesaptan TK'sı ya da ilanı bitene kadar alınır, sonra en yüksek TK'lı sıradaki hesaba geçilir. Yan hesabın TK'sının geri takasa yetmediği son ilan da alınır: oyuncu, uygun ilanı olmayan, TK'sı en yüksek (yeri olan, oyuncu kendisinde olmayan, TK'sı yeten) seçili yan hesaba takasla verilir ve o hesap aynı fiyatla ilana koyar.",
      'Aktarılan TK hedefi geçince, ana hesabın APK\'sı bitince ya da uygun ilan kalmayınca durur.',
      'Hesaplara giriş yapılır (oyunda açıksa oradan çıkış yapılır). Bu hesaplardaki Auto Play durdurulur, bitince yeniden başlatılır.'
    ]
  },
  en: {
    title: 'TK Transfer', subtitle: 'Moves TK from side accounts to the main account with market + trade · no TK spent, APK is spent',
    setup: 'Settings', main: 'Main account', mains: 'Target accounts', multiHint: 'Several targets: the side accounts are split among the targets by the TK they can move (those without a usable listing or the TK are left out); every target runs on its own, one that ends or fails does not stop the others. The TK to transfer is for each target.', splitting: 'Splitting the side accounts among the targets…', sides: 'Side accounts', selectAll: 'Select all', clear: 'Clear selection',
    minSalary: 'Minimum player price (TK)', maxApk: 'Maximum APK (per player)', target: 'TK to transfer',
    minSalaryHint: '0–2500', maxApkHint: 'at least 20', targetHint: 'stops once this is passed',
    start: 'Start', stop: 'Stop', save: 'Save', pause: 'Pause', resume: 'Resume', cont: 'Continue ({tk} / {target})', contHint: 'Goes on with the unfinished transfer with the same settings: the TK moved so far counts, only what is left to the target is moved.', pausedNote: 'Paused: it waits once the current round is done',
    loop: 'Loop with the APK transfer', loopHint: 'First the APK transfer (with the APK / TIX tab’s settings, receiver = the target account), then the TK transfer; again and again until the TK moved in all rounds together reaches the target.', loopTarget: 'TK to transfer in all', errLoopOne: 'The loop works with one target account.',
    loopLive: 'Loop', loopLast: 'Last loop', loopCycle: 'Round {n}', loopTotal: 'TK transferred in all', loopApk: 'APK moved', loopPhase: { apk: 'Moving APK', tk: 'Moving TK' }, loopCol: { n: 'Round', apk: 'APK', tk: 'TK', apkR: 'APK result', tkR: 'TK result' },
    loopReason: { interrupted: 'Unfinished (the app closed)', target: 'Target reached', stopped: 'Stopped', noListings: 'No usable listing left on the side accounts', noProgress: 'A round moved neither APK nor TK', limit: 'Round limit reached', error: 'Error' },
    errMain: 'Choose the main account.', errSides: 'Choose at least one side account.', errSalary: 'The price must be a whole number from 0 to 2500.', errApk: 'APK must be at least 20 (whole number).', errTarget: 'Enter the TK to transfer.',
    live: 'Live status', last: 'Last run', none: 'No TK transfer yet.',
    transferred: 'TK transferred', apkSpent: 'APK spent', rounds: 'Rounds',
    account: 'Account', role: 'Role', roleMain: 'Main', roleSide: 'Side', tk: 'TK', apk: 'APK', bought: 'Bought', relisted: 'Listed again', tkMoved: 'TK moved', status: 'Status',
    st: { queued: 'Queued', login: 'Connecting', ready: 'Ready', buying: 'Buying', trading: 'Trading', listing: 'Listing', idle: 'No usable listing', error: 'Error' },
    note: { noListings: 'no usable listing', noTk: 'not enough TK', roomFull: 'no roster room' },
    why: { none: 'no APK listing on the market', low: '{n} listing(s) under the minimum price', apk: '{n} listing(s) over the APK price', owned: '{n} listing(s) of a player main already has ({names})' },
    step: { paused: 'Paused', starting: 'Starting', order: 'Sorting the accounts by TK', reading: 'Reading the listings of {side}', buying: '{side} · buying {name} ({n}/{of})', trading: 'Trade with {side} · {n} player(s)', listing: '{side} · listing {name}' },
    reason: { target: 'Target passed', apk: 'APK ran out', noListings: 'No usable listing left', stopped: 'Stopped', limit: 'Stopped', error: 'Error', interrupted: 'Unfinished (the app closed)' },
    players: 'Players', noPlayers: 'No usable player found yet.', round: 'Round', player: 'Player', side: 'Side account', salary: 'Price (TK)', price: 'APK',
    item: { toBuy: 'To buy', buying: 'Buying', bought: 'Bought', trading: 'Being traded', traded: 'Traded back', listing: 'Listing', relisted: 'Listed again', buyFailed: 'Not bought', tradeFailed: 'Trade failed', relistFailed: 'Not listed', skipped: 'Not enough APK' },
    how: 'How does it work?',
    howLines: [
      'The main account buys the players the selected side accounts list on the market for APK: price at most "Maximum APK", player price (TK) at least "Minimum player price". A player main already owns and a second copy of one player are never bought. You open the first listings; the system does not.',
      'At most 5 players are bought from one side at a time (as far as roster room, APK and the side\'s TK allow). Then the side opens a trade room and main gives the players back; the side pays their price sum in TK (a trade moves the price, not the salary).',
      'After the trade the side lists the same players again at the same APK price and the APK of the sale is claimed, so main can buy them again.',
      "Sides that have 17\u201359 APK left sell first (the one closest to 60 first); once a side passes 60 APK the next 17\u201359 side follows. When none is left, the side in use is kept until its TK or listings run out, then the next side with the most TK. The last listing a side's TK cannot trade back for is bought too: the player is traded to the chosen side with no usable listing and the most TK (with room, without that player, enough TK) and listed there at the same price.",
      'It stops when the transferred TK passes the target, when main runs out of APK or when no usable listing is left.',
      'The accounts are signed in (an open game tab of them is signed out). Auto Play on these accounts is stopped and started again afterwards.'
    ]
  },
  get fil() { return filOf(this.en); }
};
const ITEM_TONE = { toBuy: 'muted', buying: 'info', bought: 'info', trading: 'warn', traded: 'ok', listing: 'warn', relisted: 'ok', buyFailed: 'bad', tradeFailed: 'bad', relistFailed: 'bad', skipped: 'muted' };
const fill = (s, p = {}) => String(s).replace(/\{(\w+)\}/g, (_, k) => p[k] ?? '');
const num = v => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Number(v).toLocaleString('tr-TR') : '—');
const isInt = v => String(v).trim() !== '' && Number.isInteger(Number(v));

// TK / APK aktarımı: two tabs on one page (user 2026-11-07)
const TABS = { tr: { tk: 'TK Aktarımı', apk: 'APK / TIX Aktarımı' }, en: { tk: 'TK Transfer', apk: 'APK / TIX Transfer' } };
export default function TkTransferPage(props) {
  const [tab, setTab] = useState(() => { try { return localStorage.getItem('tk.tab') || 'tk'; } catch { return 'tk'; } });
  const labels = TABS[props.t.lang] || filOf(TABS.en);
  const choose = id => { setTab(id); try { localStorage.setItem('tk.tab', id); } catch {} };
  const live = { tk: Boolean(props.state.tkTransfer?.running), apk: Boolean(props.state.apkTransfer?.running) };
  const tabs = <div className="dp-tabs">{['tk', 'apk'].map(id => <button key={id} className={tab === id ? 'active' : ''} onClick={() => choose(id)}>{labels[id]}{live[id] && <i className="dp-dot" />}</button>)}</div>;
  return tab === 'apk' ? <ApkTransferTab {...props} tabs={tabs} /> : <TkTab {...props} tabs={tabs} />;
}

function TkTab({ state, t, toast, tabs }) {
  const x = TEXT[t.lang] || TEXT.en;
  const tk = state.tkTransfer || {};
  const accounts = state.accounts || [];
  const prof = state.accountProfile || {};
  const saved = tk.config || {};
  // several targets at once (user 2026-11-28): each is a main of its own run
  const [mainIds, setMainIds] = useState(() => (saved.mainIds?.length ? saved.mainIds : [saved.mainId || prof.mainAccountId]).filter(id => id && accounts.some(a => a.id === id)));
  const mainId = mainIds[0] || '';
  const [sideIds, setSideIds] = useState(() => (saved.sideIds || []).filter(id => accounts.some(a => a.id === id)));
  const [minSalary, setMinSalary] = useState(String(saved.minSalary ?? 0));
  const [maxApk, setMaxApk] = useState(String(saved.maxApk ?? 20));
  const [targetTk, setTargetTk] = useState(String(saved.targetTk ?? 50000));
  const lp = state.tkLoop || null;
  const loopRunning = Boolean(lp?.running);
  const [loop, setLoop] = useState(() => { try { return localStorage.getItem('tk.loop') === '1'; } catch { return false; } });
  const setLoopOn = v => { setLoop(v); try { localStorage.setItem('tk.loop', v ? '1' : '0'); } catch {} };
  const running = Boolean(tk.running) || loopRunning;
  const paused = loopRunning ? Boolean(lp.paused) : Boolean(tk.paused);
  // Continue: a loop / a transfer that did not reach its target (what is moved so far → the target)
  const lr = tk.lastReport;
  const cont = loop ? (lp && !lp.running && lp.canContinue ? { tk: num(lp.total), target: num(lp.target) } : null)
    : (tk.canContinue && lr ? { tk: num(lr.transferred), target: num(lr.config?.targetTk) } : null);
  const stat = id => prof.accounts?.[id] || {};
  const sides = accounts.filter(a => !mainIds.includes(a.id));
  const chosen = sideIds.filter(id => !mainIds.includes(id) && accounts.some(a => a.id === id));
  const allOn = sides.length > 0 && sides.every(a => chosen.includes(a.id));
  const errors = [
    !mainIds.length && x.errMain,
    !chosen.length && x.errSides,
    !(isInt(minSalary) && Number(minSalary) >= 0 && Number(minSalary) <= 2500) && x.errSalary,
    !(isInt(maxApk) && Number(maxApk) >= 20) && x.errApk,
    !(isInt(targetTk) && Number(targetTk) >= 1) && x.errTarget,
    loop && mainIds.length > 1 && x.errLoopOne
  ].filter(Boolean);
  const config = () => ({ mainId, mainIds, sideIds: chosen, minSalary: Number(minSalary), maxApk: Number(maxApk), targetTk: Number(targetTk) });
  const start = async () => { try { await (loop ? api.tk.loopStart(config()) : api.tk.start(config())); } catch (e) { toast(e.message, 'error'); } };
  const runs = running ? (tk.runs?.length ? tk.runs : tk.run ? [tk.run] : []) : [];
  const report = !running && tk.lastReport;
  const reports = report ? (report.multi ? report.runs || [] : [report]) : [];

  return <div className="page tk-page">
    <div className="page-title"><div><h1>{x.title}</h1><span className="subtitle">{x.subtitle}</span></div>
      <div className="toolbar">{running
        ? <>{paused && <span className="pill warn">{x.pausedNote}</span>}<button className="btn ghost" onClick={() => (loopRunning ? api.tk.loopPause(!paused) : api.tk.pause(!paused)).catch(e => toast(e.message, 'error'))}>{paused ? x.resume : x.pause}</button>
          <button className="btn danger-soft" onClick={() => (loopRunning ? api.tk.loopStop() : api.tk.stop()).catch(e => toast(e.message, 'error'))}>{x.stop}</button></>
        : <>{cont && <button className="btn" title={x.contHint} onClick={() => (loop ? api.tk.loopContinue() : api.tk.continue()).catch(e => toast(e.message, 'error'))}>{fill(x.cont, cont)}</button>}<button className="btn primary" disabled={errors.length > 0} onClick={start}>{x.start}</button></>}</div>
    </div>
    {tabs}

    <div className="panel tk-setup">
      <div className="tk-fields">
        <div className="tk-targets"><span>{x.mains} <span className="muted">{mainIds.length}</span></span><div className="pvp-picks"><GroupedPicks storeKey="tk-targets" accounts={accounts} selected={mainIds} disabled={running} onSet={ids => { setMainIds(ids); setSideIds(sideIds.filter(id => !ids.includes(id))); }} render={a => <button key={a.id} type="button" disabled={running} className={mainIds.includes(a.id) ? 'selected' : ''} onClick={() => { const next = mainIds.includes(a.id) ? mainIds.filter(v => v !== a.id) : [...mainIds, a.id]; setMainIds(next); setSideIds(sideIds.filter(id => !next.includes(id))); }}><span>{a.name}</span></button>} /></div>{mainIds.length > 1 && <small className="muted-text">{x.multiHint}</small>}</div>
        <label><span>{x.minSalary}</span><input type="number" min="0" max="2500" step="1" disabled={running} value={minSalary} onChange={e => setMinSalary(e.target.value)} /><small>{x.minSalaryHint}</small></label>
        <label><span>{x.maxApk}</span><input type="number" min="20" step="1" disabled={running} value={maxApk} onChange={e => setMaxApk(e.target.value)} /><small>{x.maxApkHint}</small></label>
        <label className="switchline" title={x.loopHint}><input type="checkbox" disabled={running} checked={loop} onChange={e => setLoopOn(e.target.checked)} /><span>{x.loop}</span></label>
        <label><span>{loop ? x.loopTarget : x.target}</span><input type="number" min="1" step="1" disabled={running} value={targetTk} onChange={e => setTargetTk(e.target.value)} /><small>{x.targetHint}</small></label>
      </div>
      <div className="tk-sides-head"><b>{x.sides}</b><span className="muted">{chosen.length}/{sides.length}</span><span className="sp" /><button className="btn ghost small" disabled={running} onClick={() => setSideIds(allOn ? [] : sides.map(a => a.id))}>{allOn ? x.clear : x.selectAll}</button></div>
      <div className="tk-sides"><GroupedPicks storeKey="tktransfer" accounts={sides} selected={chosen} disabled={running} onSet={setSideIds} render={a => <label key={a.id} className={chosen.includes(a.id) ? 'on' : ''}>
        <input type="checkbox" disabled={running} checked={chosen.includes(a.id)} onChange={() => setSideIds(chosen.includes(a.id) ? chosen.filter(v => v !== a.id) : [...chosen, a.id])} />
        <b>{a.name}</b><span className="num">{x.tk} {num(stat(a.id).tk)}</span><span className="num muted">{x.apk} {num(stat(a.id).apk)}</span>
      </label>} /></div>
      {errors.length > 0 && !running && <div className="tk-errors">{errors.map(e => <span key={e}>{e}</span>)}</div>}
    </div>

    {lp && (loopRunning || loop) && <TkLoopPanel lp={lp} x={x} />}
    {running && runs.length === 0 && <div className="panel tk-live"><div className="tk-live-head"><b>{x.live}</b><span className="muted">{x.splitting}</span></div></div>}
    {running ? runs.map(r => <TkRun key={r.config?.mainId || 'run'} shown={r} running x={x} many={runs.length > 1} />)
      : reports.length ? reports.map((r, i) => <TkRun key={(r.config?.mainId || '') + i} shown={r} running={false} x={x} many={reports.length > 1} />)
      : <div className="panel tk-live"><div className="tk-live-head"><b>{x.last}</b></div><div className="empty">{x.none}</div></div>}
    <details className="panel pvp-how"><summary>{x.how}</summary><ul>{x.howLines.map(l => <li key={l}>{l}</li>)}</ul></details>
  </div>;
}

// TK + APK loop: rounds and the total (user 2026-12-25)
function TkLoopPanel({ lp, x }) {
  const pct = Math.min(100, Math.round(((lp.total || 0) / Math.max(1, lp.target || 1)) * 100));
  const rs = r => (r ? (x.reason[r] || r) : '—');
  return <div className="panel tk-live">
    <div className="tk-live-head"><b>{lp.running ? x.loopLive : x.loopLast}</b>{lp.running ? <span className="muted">{fill(x.loopCycle, { n: lp.cycle })} · {x.loopPhase[lp.phase] || ''}</span> : <span className="muted">{x.loopReason[lp.reason] || lp.reason}{lp.error ? `: ${lp.error}` : ''}</span>}</div>
    <div className="tk-stats"><div><span>{x.loopTotal}</span><b className="num">{num(lp.total)} / {num(lp.target)}</b><i className="tk-bar"><em style={{ width: `${pct}%` }} /></i></div><div><span>{x.loopApk}</span><b className="num">{num(lp.apk)}</b></div></div>
    {lp.cycles?.length > 0 && <div className="table-panel"><SortTable><thead><tr><th>{x.loopCol.n}</th><th>{x.loopCol.apk}</th><th>{x.loopCol.tk}</th><th>{x.loopCol.apkR}</th><th>{x.loopCol.tkR}</th></tr></thead>
      <tbody>{lp.cycles.map(c => <tr key={c.n}><td>{c.n}</td><td className="num">{num(c.apk)}</td><td className="num">{num(c.tk)}</td><td>{c.apkReason || '—'}</td><td>{rs(c.tkReason)}</td></tr>)}</tbody></SortTable></div>}
  </div>;
}

// One target's run (or report): its accounts and its players
function TkRun({ shown, running, x, many }) {
  const accounts = useGroupedRows('tk-accounts');
  const grp = accounts;
  const grpIt = useGroupedRows('tk-items');
  const rows = Object.values(shown.accounts || {});
  const pct = Math.min(100, Math.round(((shown.transferred || 0) / Math.max(1, shown.config?.targetTk || 1)) * 100));
  const mainName = rows.find(r => r.main)?.name;
  return <div className="panel tk-live">
    <div className="tk-live-head"><b>{running ? x.live : x.last}{many && mainName ? ` · ${mainName}` : ''}</b>
      <span className="muted">{running ? fill(x.step[shown.step] || '', shown.stepParams || {}) : `${x.reason[shown.reason] || shown.reason || ''}${shown.error ? `: ${shown.error}` : ''}${shown.finishedAt ? ` · ${new Date(shown.finishedAt).toLocaleString()}` : ''}`}</span>
    </div>
    <>
        <div className="tk-stats">
          <div><span>{x.transferred}</span><b className="num">{num(shown.transferred)} / {num(shown.config?.targetTk)}</b><i className="tk-bar"><em style={{ width: `${pct}%` }} /></i></div>
          <div><span>{x.apkSpent}</span><b className="num">{num(shown.apkSpent)}</b></div>
          <div><span>{x.rounds}</span><b className="num">{num(shown.rounds)}</b></div>
        </div>
        <SortTable><thead><tr><th>{x.account}</th><th>{x.role}</th><th>{x.tk}</th><th>{x.apk}</th><th>{x.bought}</th><th>{x.apkSpent}</th><th>{x.tkMoved}</th><th>{x.relisted}</th><th>{x.status}</th></tr></thead>
          <tbody>{grp(asAccounts(rows), r => <tr key={r.accountId} className={['buying', 'trading', 'listing'].includes(r.status) ? 'dp-live' : ''}>
            <td><b>{r.name}</b></td><td>{r.main ? x.roleMain : x.roleSide}</td>
            <td className="num">{num(r.funds)}</td><td className="num">{num(r.apk)}</td>
            <td className="num">{r.bought || '—'}</td><td className="num">{r.apkSpent || '—'}</td>
            <td className="num good-text">{r.main ? '' : (r.tk ? `+${num(r.tk)}` : '—')}</td><td className="num">{r.main ? '' : (r.relisted || '—')}</td>
            <td className={r.status === 'error' ? 'bad-text' : ''}>{x.st[r.status] || r.status}{r.note && x.note[r.note] && !r.why ? ` · ${x.note[r.note]}` : r.note && r.status === 'error' ? `: ${r.note}` : ''}{r.why ? ` · ${whyText(x, r.why)}` : ''}</td>
          </tr>, groupRowOf(9, g => <><td /><td className="num">{num(g.reduce((n, r) => n + (Number(r.funds) || 0), 0))}</td><td className="num">{num(g.reduce((n, r) => n + (Number(r.apk) || 0), 0))}</td><td className="num">{g.reduce((n, r) => n + (r.bought || 0), 0) || '—'}</td><td className="num">{g.reduce((n, r) => n + (r.apkSpent || 0), 0) || '—'}</td><td className="num good-text">{g.reduce((n, r) => n + (r.main ? 0 : (r.tk || 0)), 0) ? `+${num(g.reduce((n, r) => n + (r.main ? 0 : (r.tk || 0)), 0))}` : '—'}</td><td className="num">{g.reduce((n, r) => n + (r.main ? 0 : (r.relisted || 0)), 0) || '—'}</td><td /></>))}</tbody></SortTable>
        <div className="tk-sub">{x.players}</div>
        {!(shown.items || []).length ? <div className="empty">{x.noPlayers}</div> :
          <SortTable><thead><tr><th>{x.round}</th><th>{x.side}</th><th>{x.player}</th><th>{x.salary}</th><th>{x.price}</th><th>{x.status}</th></tr></thead>
            <tbody>{grpIt((shown.items || []).map((p, i) => ({ ...p, id: String(i), name0: p.name, name: p.side })), p0 => { const p = { ...p0, name: p0.name0 }; return <tr key={p0.id} className={['buying', 'trading', 'listing'].includes(p.status) ? 'dp-live' : ''}>
              <td className="num">{p.round}</td><td>{p.side}</td><td><b>{p.name}</b><InjuryMark name={p.name} /></td><td className="num">{num(p.salary)}</td><td className="num">{p.price}</td>
              <td><span className={`tk-badge ${ITEM_TONE[p.status] || ''}`} title={p.error || ''}>{x.item[p.status] || p.status}</span>{p.error && <small className="cell-sub bad-text">{p.error}</small>}</td>
            </tr>; }, (g, { open, toggle }) => <tr key={g.key} className="grp-row"><td /><td className="grp-name" onClick={toggle} colSpan={5}><i className="grp-arrow">{open ? '▾' : '▸'}</i><b>{g.label}</b> <small className="muted-text">{new Set(g.accounts.map(p => p.side)).size} · {g.accounts.length} · {num(g.accounts.reduce((n, p) => n + (Number(p.salary) || 0), 0))} TK</small></td></tr>)}</tbody></SortTable>}
    </>
  </div>;
}
