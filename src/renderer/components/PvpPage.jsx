import { useEffect, useState } from 'react';
import PvpPanel from './PvpPanel';
import SortTable from './SortTable';
import { filOf } from '../i18n-fil';
import { GroupedPicks, useGroupedRows, groupRowOf } from './AccountGroups';

const api = window.dreamteam;
const TEXT = {
  tr: {
    title: 'PVP Arena', subtitle: 'Seçili hesaplar günlük PVP hakları bitene kadar maç yapar',
    accounts: 'Hesaplar', selectAll: 'Tümünü seç', clear: 'Seçimi temizle', start: 'PVP Başlat ({n})', addRun: 'Seçilenleri ekle ({n})', addRunHint: 'Çalışan işe seçili hesapları ekler: yeni hesaplar ve işi biten (hata, durdu, bitti) hesaplar hemen başlar; hâlâ çalışan hesaplara dokunulmaz.', addedRun: '{n} hesap eklendi · {b} hesap zaten çalışıyor', stop: 'Durdur', check: 'Durumu yenile', checking: 'Kontrol ediliyor…',
    arena: 'Arena', open: 'Açık', closed: 'Kapalı', next: { morning: 'Sonraki oturum: sabah 05:00 (TR)', evening: 'Sonraki oturum: akşam 17:00 (TR)' }, unknown: 'Bilinmiyor', checkedAt: 'Son kontrol {t}', attempts: 'Kalan hak', points: 'PVP puanı · bugün kazanılan', table: 'Hesapların PVP durumu', account: 'Hesap', total: 'Toplam puan', today: 'Bugün', league: 'Lig',
    how: 'Nasıl çalışır?', pair: 'Asıl hesaplar kendi hesaplarımla eşleşsin',
    howLines: [
      'Asıl hesaplar (Dummy, Harcayıcı ve Müşteri dışındaki her rol) her maçta kendi zayıf hesaplarımızdan biriyle eşleşmeye çalışır: önce bir Dummy, uygun Dummy yoksa loncasız bir Harcayıcı sıraya girer, asıl hesap hemen arkasından girer ve oyun ikisini eşleştirir (bir seferde bir çift). Rakip en yakın MMR\'lı (Go-up\'ta aynı ligden) seçilir; ikisi birkaç saniyede buluşmazsa rakip sıradan çıkar, uygun hesap kalmazsa asıl hesap eskisi gibi oynar. Dummy\'nin Auto Play\'i bu sürede durur, sonra yeniden başlar; aynı çalışmadaki rakip olabilecek birkaç hesap kendi maçlarını asıl hesaplar bitince oynar. Bu anahtarla kapatılabilir.', // @strip(match)
      'Arena oyunda her gün 17:00 ve 05:00\'te (TR) açılır ama saat sınırı yoktur; açık olup olmadığı oyundan okunur.',
      'Her hesap "maç bul → maç bitsin → tekrar bul" döngüsüyle günlük 10 hakkı bitene kadar oynar. Haklar 19:10\'da yenilenir.',
      'Hesap zaten bir maçtaysa o maçın bitmesi beklenir, sonra PVP denenir.',
      'Arena kapalıysa ya da oyun içinde kapanırsa o hesap "PVP şu an aktif değil" diye durur; diğer hesaplar devam eder.',
      'Başlatırken seçili hesaplarda çalışan Auto Play durdurulur ve PVP bitince yeniden başlatılır.',
      'Aynı görevi Auto Play sayfasındaki "Zamanla" ile belirli bir saate de kurabilirsin.'
    ]
  },
  en: {
    title: 'PVP Arena', subtitle: 'The selected accounts play until their daily PVP attempts are used up',
    accounts: 'Accounts', selectAll: 'Select all', clear: 'Clear selection', start: 'Start PVP ({n})', addRun: 'Add selected ({n})', addRunHint: 'Adds the selected accounts to the running job: new accounts and the ones whose part is over (error, stopped, done) start at once; accounts still working are left alone.', addedRun: '{n} account(s) added · {b} already working', stop: 'Stop', check: 'Refresh status', checking: 'Checking…',
    arena: 'Arena', open: 'Open', closed: 'Closed', next: { morning: 'Next session: morning 05:00 (TR)', evening: 'Next session: evening 17:00 (TR)' }, unknown: 'Unknown', checkedAt: 'Last check {t}', attempts: 'Attempts left', points: 'PVP points · gained today', table: 'PVP standing of the accounts', account: 'Account', total: 'Total points', today: 'Today', league: 'League',
    how: 'How does it work?', pair: 'Main accounts meet my own accounts',
    howLines: [
      'Main accounts (every role but Dummy, Harcayıcı and Müşteri) try to meet one of our own weak accounts in each match: a Dummy first, a Harcayıcı without alliance when no Dummy fits; it enters the queue, the main right after it, and the game pairs the two (one pair at a time). The closest MMR (in Go-up the same league) is picked; when the two do not meet in a few seconds the partner leaves the queue, and with no fitting account the main plays as before. The Dummy\'s Auto Play stops meanwhile and starts again afterwards; a few possible partners in the same run play their own matches after the mains. This switch turns it off.', // @strip(match)
      'The arena opens every day at 17:00 and 05:00 (TR) but there is no time gate: whether it is open is read from the game.',
      'Each account loops "find a match → let it end → find again" until its 10 daily attempts are used. Attempts reset at 19:10.',
      'If an account is already in a match, PVP waits for it to end first.',
      'If the arena is closed or closes during the run, that account stops with "PVP is not active right now"; the others continue.',
      'On start, Auto Play running on the selected accounts is stopped and started again when PVP is over.',
      'The same task can be set for a time with "Schedule" on the Auto Play page.'
    ]
  },
  get fil() { return filOf(this.en); }
};
const fill = (s, p = {}) => String(s).replace(/\{(\w+)\}/g, (_, k) => p[k] ?? '');
// the game's PVP leagues by points (mmr), from its PVP Arena screen
const LEAGUES = [[0, 'Rookie III'], [600, 'Rookie II'], [700, 'Rookie I'], [800, 'Pro III'], [900, 'Pro II'], [1000, 'Pro I'], [1100, 'All-Star III'], [1200, 'All-Star II'], [1300, 'All-Star I'], [1400, 'Elite III'], [1500, 'Elite II'], [1600, 'Elite I'], [1700, 'MVP III'], [1850, 'MVP II'], [2000, 'MVP I'], [2200, 'Hall of Fame'], [2500, 'GOAT']];
export const leagueOf = mmr => (mmr == null ? null : LEAGUES.filter(([min]) => mmr >= min).pop()?.[1] || LEAGUES[0][1]);

export default function PvpPage({ state, t, toast, refresh }) {
  const grp = useGroupedRows('pvp-table');
  const x = TEXT[t.lang] || TEXT.en;
  const pvp = state.pvp || {};
  const accounts = state.accounts || [];
  const [ids, setIds] = useState(() => (state.settings?.pvpAccountIds || accounts.map(a => a.id)).filter(id => accounts.some(a => a.id === id)));
  const [checking, setChecking] = useState(false);
  const running = Boolean(pvp.running);
  const st = pvp.status;
  const save = next => { setIds(next); api.settings.update({ pvpAccountIds: next }).catch(() => {}); };
  const toggle = id => save(ids.includes(id) ? ids.filter(v => v !== id) : [...ids, id]);
  const check = async () => { setChecking(true); try { await api.pvp.status(accounts.map(a => a.id)); } catch (e) { toast(e.message, 'error'); } finally { setChecking(false); } };
  useEffect(() => { check(); }, []);
  const act = async fn => { try { await fn(); await refresh?.(); } catch (e) { toast(e.message, 'error'); } };
  const arenaTone = st?.active === true ? 'ok' : st?.active === false ? 'bad' : 'muted';

  return <div className="page pvp-page">
    <div className="page-title"><div><h1>{x.title}</h1><span className="subtitle">{x.subtitle}</span></div>
      <div className="toolbar">
        <label className="switchline"><input type="checkbox" disabled={running} checked={state.settings?.pairOwnAccounts !== false} onChange={e => api.settings.update({ pairOwnAccounts: e.target.checked }).then(() => refresh?.()).catch(err => toast(err.message, 'error'))} /><span>{x.pair}</span></label>
        <button className="btn ghost" disabled={checking} onClick={check}>{checking ? x.checking : x.check}</button>
        {running && <button className="btn ghost" title={x.addRunHint} disabled={!ids.length} onClick={() => act(async () => { const r = await api.pvp.start(ids); if (r?.added) toast(fill(x.addedRun, { n: r.added.added, b: r.added.busy }), r.added.added ? 'success' : 'info'); })}>{fill(x.addRun, { n: ids.length })}</button>}
        {running ? <button className="btn danger-soft" onClick={() => act(() => api.pvp.stop())}>{x.stop}</button>
          : <button className="btn primary" disabled={!ids.length} onClick={() => act(() => api.pvp.start(ids))}>{fill(x.start, { n: ids.length })}</button>}
      </div></div>

    <div className="pvp-status">
      <div className={`panel pvp-arena ${arenaTone}`}><span>{x.arena}</span><b>{st?.active === true ? x.open : st?.active === false ? x.closed : x.unknown}</b>{st?.active === false && x.next[st.nextSession] && <em>{x.next[st.nextSession]}</em>}{st?.checkedAt && <small>{fill(x.checkedAt, { t: new Date(st.checkedAt).toLocaleTimeString() })}</small>}</div>
      <div className="panel pvp-accounts">
        <div className="pvp-accounts-head"><b>{x.accounts}</b><button className="chip" onClick={() => save(ids.length === accounts.length ? [] : accounts.map(a => a.id))}>{ids.length === accounts.length ? x.clear : x.selectAll}</button></div>
        <div className="pvp-picks"><GroupedPicks storeKey="pvp" accounts={accounts} selected={ids} onSet={save} render={a => { const n = st?.attempts?.[a.id]; return <button key={a.id} type="button" disabled={running} className={ids.includes(a.id) ? 'selected' : ''} onClick={() => toggle(a.id)}>
          <span>{a.name}</span><em className={n === 0 ? 'zero' : ''} title={x.attempts}>{n == null ? '—' : `${n}/10`}</em></button>; }} /></div>
      </div>
    </div>

    <h3 className="section-title">{x.table}</h3>
    <div className="panel table-panel pvp-table"><SortTable><thead><tr><th>{x.account}</th><th>{x.attempts}</th><th>{x.total}</th><th>{x.today}</th><th>{x.league}</th></tr></thead>
      <tbody>{grp(accounts, a => { const n = st?.attempts?.[a.id]; const mmr = st?.mmr?.[a.id]; const today = st?.today?.[a.id]; return <tr key={a.id}>
        <td><b>{a.name}</b></td>
        <td className={n === 0 ? 'muted-text' : ''}>{n == null ? '—' : `${n}/10`}</td>
        <td className="num"><b>{mmr ?? '—'}</b></td>
        <td className={`num ${today > 0 ? 'good-text' : today < 0 ? 'bad-text' : 'muted-text'}`}>{today == null ? '—' : `${today > 0 ? '+' : ''}${today}`}</td>
        <td>{mmr == null ? '—' : <span className="pvp-league">{leagueOf(mmr)}</span>}</td>
      </tr>; }, groupRowOf(5, g => { const sum = f => g.reduce((s, a) => s + (Number(f(a)) || 0), 0); const today = sum(a => st?.today?.[a.id]); return <>
        <td>{sum(a => st?.attempts?.[a.id])}/{g.length * 10}</td><td className="num"><b>{sum(a => st?.mmr?.[a.id]) || '—'}</b></td>
        <td className={`num ${today > 0 ? 'good-text' : today < 0 ? 'bad-text' : 'muted-text'}`}>{today > 0 ? '+' : ''}{today}</td><td /></>; }))}</tbody></SortTable></div>

    <PvpPanel pvp={pvp} lang={t.lang} />

    <details className="panel pvp-how"><summary>{x.how}</summary><ul>{x.howLines.map(l => <li key={l}>{l}</li>)}</ul></details>
  </div>;
}
