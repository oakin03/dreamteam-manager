import { memo, useEffect, useRef, useState } from 'react';
import { filOf } from '../i18n-fil';
import SortTable from './SortTable';
import { useGroupedRows, groupRowOf, asAccounts, byAccountOrder } from './AccountGroups';

// Turnuva → OTS (Occupy The Stadium, alliance war; user 2026-12-03). The service runs on its own
// weekly schedule (ots-service.cjs); this tab shows the next round in the PC's own time zone, the
// accounts that take part (never "no alliance" rows), the alliance war of the round (only our
// alliances open a list of our accounts) and, in "Sıralama", the seat cut-off for alliances one of
// our accounts leads (read only when the user opens / refreshes it).
const api = window.dreamteam;
const fill = (s, p = {}) => String(s).replace(/\{(\w+)\}/g, (_, k) => p[k] ?? '');
const LOCALE = { tr: 'tr-TR', en: 'en-US', fil: 'fil-PH' };
const num = (n, lang) => (n == null ? '—' : Number(n).toLocaleString(LOCALE[lang] || 'en-US'));
const STADIUM = { UNITED_CENTER: 'United Center', TOYOTA_CENTER: 'Toyota Center', STAPLES_CENTER: 'Staples Center', FLEET_CENTER: 'Fleet Center' };
const mmss = ms => { const s = Math.max(0, Math.round(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const TEXT = {
  tr: {
    auto: 'OTS otomatik', autoHint: 'Açıkken her Perşembe–Pazar turundan önce ittifakı oturan hesaplarımız kendiliğinden savaşa girer. Kapalıyken hiçbir şey yapılmaz.',
    next: 'Sıradaki: {round}. tur · {stadium} · {time}', in: '{t} sonra', fromCalendar: 'takvimden', scan: 'İttifakları şimdi oku', scanned: 'Son okuma {time}',
    phase: { idle: 'Boşta', waiting: 'Sıradaki turu bekliyor', scanning: 'İttifaklar okunuyor', preparing: 'Hazırlanıyor · diğer işler durdu', live: 'Tur sürüyor', finishing: 'Süren düellolar bitiyor' },
    off: 'Kapalı', counts: '{queued} sırada · {inDuel} düelloda · {cooldown} beklemede',
    last: 'Son tur ({round}. tur, {time}): {accounts} hesap · {duels} düello · {wins} G · {losses} M · {points} puan',
    tabs: { war: 'Savaş', rank: 'Sıralama' },
    accounts: 'Katılan hesaplar', noAccounts: 'Bu turda ittifakı oturan hesabımız yok (ya da ittifaklar henüz okunmadı · tur başlamadan ~15 dk önce okunur).',
    account: 'Hesap', alliance: 'İttifak', matches: 'Maçlar', status: 'Durum', wl: '{n} · {w} G · {l} M',
    st: { waiting: 'Bekliyor', connecting: 'Bağlanıyor', queued: 'Sırada', inDuel: 'Düelloda', cooldown: 'Bekleme {t}', retry: 'Tekrar denenecek', ended: 'Düello bitti', left: 'Sıradan çıktı', done: 'Bitti', error: 'Hata', stopped: 'Durduruldu' },
    war: '{round}. tur ittifak savaşı · {stadium}', noWar: 'Henüz eşleşme yok.', points: 'Puan', won: 'Kazandı', lost: 'Kaybetti', ourHint: 'Altı çizili ittifaklar bizim: tıklayınca içindeki hesaplarımız görünür.', ourList: '{n} hesabımız', close: 'Kapat',
    rankTitle: 'İttifak sıralaması (koltuk sınırı)', refresh: 'Yenile', reading: 'Okunuyor…', noLeader: 'Hesaplarımızdan hiçbiri bir ittifakın lideri değil; bu yüzden gösterilecek ittifak yok.',
    ours: 'Liderliğini yaptığımız ittifak', rank: 'Sıra', power: 'Güç', leader: 'Lider', needLast: 'Son koltuğa ({n}.) gereken güç', need30: '30. sıraya gereken güç', seated: 'Koltukta', cutoff: 'Sınırdaki ittifaklar ({from}–{to}. sıra)', name: 'İttifak', readAt: 'Okuma {time}',
    howTitle: 'Nasıl çalışır?',
    how: [
      'OTS (Occupy The Stadium) ittifaklar arası savaştır: her hafta Perşembe, Cuma, Cumartesi ve Pazar birer tur, her tur 30 dakika (Türkiye 16:00–16:30, Manila 21:00–21:30). Saatler bilgisayarın kendi saat diliminde gösterilir.',
      'Oturma otomatiktir: 1. tura sıralamanın ilk 32 ittifakı girer, sonraki turlara kazananlar. Kayıt ya da liderin bir şey yapması gerekmez.',
      'Sürekli tarama yapılmaz: her turdan ~15 ve ~10 dakika önce ittifak listesi ve üyeleri anonim olarak bir kez okunur. Sadece ittifakı o turda oturan hesaplarımız katılır.',
      'Turdan ~6 dakika önce SADECE katılacak hesapların diğer işleri durur (Auto Play, Daily Boss, Elite Ascent, Professional, Magic Team, Secret Arena, Kule satırları). Turnuva maçlarına ve turnuva rotasyonuna asla dokunulmaz. Katılmayan hesaplar çalışmaya devam eder. PVP / Go-up / Quiz bütün olarak çalıştığı için durdurulmaz; o sırada maçta olan hesap sıraya kabul edilmez ve tekrar denenir.',
      'Tur başlayınca bütün hesaplar aynı anda sıraya girer. Her hesap kendi düellosu ve bekleme süresi bitince hemen yeniden sıraya girer, son saniyeye kadar. Puanın çoğu sırada geçen süreden gelir; rakipsiz düello da puan verir.',
      'Tur bitince sıradakiler çıkar, süren düellolar biter; bitişten 5 dakika sonra durdurulan her hesapta önceden ne çalışıyorsa (ör. Auto Play) yeniden başlar.',
      'Aynı anda en çok 200 hesap katılır (fazlası Hesaplar sayfasındaki sıraya göre dışarıda kalır ve uyarı yazılır). Aktiviteye tur başına bir başlangıç ve bir bitiş özeti, uyarılar ve bütün hatalar yazılır; düello adımları sadece sayılır.',
      'Rotasyon: Günlük İşler → Rotasyon\'da “OTS” modu var, varsayılan kapalı; açarsan OTS düellolarında da oyuncu değişikliği ve mola kullanılır.',
      'Sıralama sekmesi yalnızca açtığında ya da Yenile\'ye bastığında okur: liderliğini hesaplarımızdan birinin yaptığı ittifakın gücü, sırası, 28–32. sıradakilerin gücü ve son koltuğa (ve 30. sıraya) kaç güç kaldığı.'
    ]
  },
  en: {
    auto: 'OTS automatic', autoHint: 'When on, before every Thursday–Sunday round our accounts whose alliance is seated join the war by themselves. When off nothing is done.',
    next: 'Next: round {round} · {stadium} · {time}', in: 'in {t}', fromCalendar: 'from the calendar', scan: 'Read the alliances now', scanned: 'Last read {time}',
    phase: { idle: 'Idle', waiting: 'Waiting for the next round', scanning: 'Reading the alliances', preparing: 'Preparing · other jobs stopped', live: 'Round running', finishing: 'Running duels finishing' },
    off: 'Off', counts: '{queued} queued · {inDuel} in a duel · {cooldown} on cooldown',
    last: 'Last round (round {round}, {time}): {accounts} account(s) · {duels} duel(s) · {wins} W · {losses} L · {points} points',
    tabs: { war: 'War', rank: 'Ranking' },
    accounts: 'Accounts taking part', noAccounts: 'No account of ours has its alliance seated in this round (or the alliances were not read yet · they are read ~15 min before the round).',
    account: 'Account', alliance: 'Alliance', matches: 'Matches', status: 'Status', wl: '{n} · {w} W · {l} L',
    st: { waiting: 'Waiting', connecting: 'Connecting', queued: 'Queued', inDuel: 'In a duel', cooldown: 'Cooldown {t}', retry: 'Will try again', ended: 'Duel over', left: 'Left the queue', done: 'Done', error: 'Error', stopped: 'Stopped' },
    war: 'Round {round} alliance war · {stadium}', noWar: 'No pairing yet.', points: 'Points', won: 'Won', lost: 'Lost', ourHint: 'Underlined alliances are ours: click one to see our accounts in it.', ourList: '{n} account(s) of ours', close: 'Close',
    rankTitle: 'Alliance ranking (seat cut-off)', refresh: 'Refresh', reading: 'Reading…', noLeader: 'None of our accounts leads an alliance, so there is no alliance to show.',
    ours: 'Alliance we lead', rank: 'Rank', power: 'Power', leader: 'Leader', needLast: 'Power needed for the last seat (#{n})', need30: 'Power needed for rank 30', seated: 'Seated', cutoff: 'Alliances at the cut-off (ranks {from}–{to})', name: 'Alliance', readAt: 'Read {time}',
    howTitle: 'How does it work?',
    how: [
      'OTS (Occupy The Stadium) is the alliance vs alliance war: every week one round on Thursday, Friday, Saturday and Sunday, each 30 minutes (Turkey 16:00–16:30, Manila 21:00–21:30). Times are shown in the PC\'s own time zone.',
      'Seating is automatic: the top 32 alliances of the ranking play round 1, the winners the next rounds. Nobody registers and the leader does nothing.',
      'No continuous scanning: ~15 and ~10 minutes before each round the alliance list and members are read once, anonymously. Only our accounts whose alliance is seated in that round take part.',
      '~6 minutes before the round ONLY the taking-part accounts stop their other jobs (Auto Play and their rows of Daily Boss, Elite Ascent, Professional, Magic Team, Secret Arena, Tower). Tournament matches and tournament rotation are never touched. Accounts not taking part keep working. PVP / Go-up / Quiz run as one job and are not stopped; an account still in such a match is refused by the queue and tried again.',
      'When the round starts every account enters the queue at once. Each one queues again the moment its own duel and cooldown are over, until the last seconds. Most points come from the time spent queued; a duel without an opponent gives points too.',
      'At the end the queued ones leave, running duels finish; 5 minutes after the end every stopped account gets back what it ran before (e.g. Auto Play).',
      'At most 200 accounts at once (the rest stay out in the Accounts-page order, with a warning). Activity gets one start and one end summary per round, warnings and all errors; the duel steps are only counted.',
      'Rotation: Daily tasks → Rotation has an “OTS” mode, off by default; turned on, OTS duels get substitutions and timeouts too.',
      'The Ranking tab reads only when you open it or press Refresh: the power and rank of an alliance one of our accounts leads, the power of ranks 28–32 and how much power is still missing for the last seat (and rank 30).'
    ]
  },
  get fil() { return filOf(this.en); }
};

// one account row (memoized: the page re-renders every second only for the cooldown clocks)
const Row = memo(function Row({ r, x, now }) {
  const tone = r.status === 'inDuel' ? 'ok' : r.status === 'queued' ? 'warn' : r.status === 'error' ? 'bad' : 'muted';
  const label = r.status === 'cooldown' ? fill(x.st.cooldown, { t: r.cooldownUntil ? mmss(r.cooldownUntil - now) : '' }) : (x.st[r.status] || r.status);
  return <tr className={['queued', 'inDuel'].includes(r.status) ? 'dp-live' : ''}>
    <td><b>{r.name}</b></td>
    <td>{r.allianceName}{r.role && r.role !== 'member' && <small className="cell-sub">{r.role}</small>}</td>
    <td className="num">{fill(x.wl, { n: r.played || 0, w: r.wins || 0, l: r.losses || 0 })}</td>
    <td><span className={`pill ${tone}`}><i />{label}</span>{r.error && <small className="cell-sub bad-text">{r.error}</small>}</td>
  </tr>;
});

// an alliance of ours in the war table: click → our accounts in it (like Daily Slot's prize list)
function AlliancePop({ name, names, x }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return;
    const away = e => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    const esc = e => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc); };
  }, [open]);
  return <span className="tn-pop-wrap" ref={ref}>
    <button type="button" className="linkish" style={{ textDecoration: 'underline', fontWeight: 700, background: 'none', border: 0, padding: 0, color: 'inherit', cursor: 'pointer' }} onClick={() => setOpen(v => !v)} aria-expanded={open}>{name}</button>
    {open && <div className="tn-pop" role="dialog" aria-label={name}>
      <div className="tn-pop-head"><b>{name}</b><small>{fill(x.ourList, { n: names.length })}</small></div>
      <ul>{names.map(n => <li key={n}><b>{n}</b></li>)}</ul>
      <button type="button" className="btn ghost small" onClick={() => setOpen(false)}>{x.close}</button>
    </div>}
  </span>;
}

function WarTable({ war, rows, x, lang }) {
  if (!war) return null;
  const nameOf = new Map(rows.map(r => [r.accountId, r.name]));
  const ourNames = n => byAccountOrder((war.ours?.[n] || []).map(id => ({ accountId: id, name: nameOf.get(id) || id }))).map(r => r.name);
  const side = (n, res) => <span className={res === 'Win' ? 'good-text' : res === 'Loss' ? 'bad-text' : ''}>{war.ours?.[n]?.length ? <AlliancePop name={n} names={ourNames(n)} x={x} /> : n}</span>;
  const res = r => (r === 'Win' ? x.won : r === 'Loss' ? x.lost : '');
  return <div className="panel table-panel">
    <div className="dp-table-head"><b>{fill(x.war, { round: war.round, stadium: STADIUM[war.stadium] || war.stadium || '' })}</b><small className="muted-text">{x.ourHint}</small></div>
    {!war.matches?.length ? <p className="muted-text dp-pad">{x.noWar}</p> :
      <SortTable><thead><tr><th>{x.alliance}</th><th>{x.points}</th><th /><th>{x.points}</th><th>{x.alliance}</th></tr></thead>
        <tbody>{war.matches.map(m => <tr key={m.id}>
          <td>{side(m.a, m.resultA)}{res(m.resultA) && <small className="cell-sub">{res(m.resultA)}</small>}</td>
          <td className="num"><b>{num(m.pointsA, lang)}</b></td>
          <td className="muted-text">vs</td>
          <td className="num"><b>{num(m.pointsB, lang)}</b></td>
          <td>{side(m.b, m.resultB)}{res(m.resultB) && <small className="cell-sub">{res(m.resultB)}</small>}</td>
        </tr>)}</tbody></SortTable>}
  </div>;
}

function RankingTab({ o, x, lang, toast }) {
  const [busy, setBusy] = useState(false);
  const read = () => { setBusy(true); api.ots.ranking().catch(e => toast(e.message, 'error')).finally(() => setBusy(false)); };
  // read once when the tab is opened (no loop)
  useEffect(() => { read(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const rk = o.ranking;
  const time = rk?.at ? new Date(rk.at).toLocaleTimeString(LOCALE[lang]) : null;
  return <>
    <div className="panel dp-controls dp-row">
      <b className="dp-grow">{x.rankTitle}</b>
      {time && <small className="muted-text">{fill(x.readAt, { time })}</small>}
      <button className="btn ghost" disabled={busy} onClick={read}>{busy ? x.reading : x.refresh}</button>
    </div>
    {rk && (!rk.mine?.length ? <p className="panel muted-text dp-pad">{x.noLeader}</p> :
      <div className="panel table-panel"><SortTable><thead><tr><th>{x.ours}</th><th>{x.leader}</th><th>{x.rank}</th><th>{x.power}</th><th>{fill(x.needLast, { n: rk.bracket })}</th><th>{x.need30}</th></tr></thead>
        <tbody>{rk.mine.map(m => <tr key={m.allianceId}>
          <td><b>{m.name}</b></td><td>{m.leaderAccount || m.leaderName}</td><td className="num">{m.rank}</td><td className="num">{num(m.power, lang)}</td>
          <td className="num">{m.needLast === 0 ? <span className="good-text">{x.seated}</span> : num(m.needLast, lang)}</td>
          <td className="num">{m.need30 === 0 ? <span className="good-text">✓</span> : num(m.need30, lang)}</td>
        </tr>)}</tbody></SortTable></div>)}
    {rk?.cutoff?.length > 0 && <div className="panel table-panel">
      <div className="dp-table-head"><b>{fill(x.cutoff, { from: rk.cutoff[0].rank, to: rk.cutoff[rk.cutoff.length - 1].rank })}</b></div>
      <SortTable><thead><tr><th>{x.rank}</th><th>{x.name}</th><th>{x.power}</th></tr></thead>
        <tbody>{rk.cutoff.map(c => <tr key={c.rank}><td className="num">{c.rank}</td><td>{c.name}</td><td className="num">{num(c.power, lang)}</td></tr>)}</tbody></SortTable>
    </div>}
  </>;
}

export default function OtsTab({ state, t, toast }) {
  const x = TEXT[t.lang] || TEXT.en;
  const lang = t.lang;
  const o = state.ots || {};
  const rows = o.rows || [];
  const [sub, setSub] = useState('war');
  const [now, setNow] = useState(Date.now());
  const live = ['preparing', 'live', 'finishing'].includes(o.phase);
  useEffect(() => { const i = setInterval(() => setNow(Date.now()), live ? 1000 : 30000); return () => clearInterval(i); }, [live]);
  const grp = useGroupedRows('ots-accounts');
  const go = fn => fn().catch(e => toast(e.message, 'error'));
  const n = o.next;
  const when = ms => new Date(ms).toLocaleString(LOCALE[lang], { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  const rel = ms => { const m = Math.max(0, Math.round((ms - now) / 60000)); return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`; };
  const last = o.lastRound;
  return <>
    <div className="panel dp-controls dp-row">
      <label className="switchline" title={x.autoHint}><input type="checkbox" checked={o.enabled !== false} onChange={e => go(() => api.ots.setEnabled(e.target.checked))} /><b>{x.auto}</b></label>
      <span className={`pill ${o.enabled === false ? 'muted' : live ? 'ok' : 'warn'}`}><i />{o.enabled === false ? x.off : (x.phase[o.phase] || o.phase)}</span>
      {n && <span className="dp-grow">{fill(x.next, { round: n.round, stadium: STADIUM[n.stadium] || n.stadium || '', time: when(n.startAt) })}{n.startAt > now && <small className="muted-text"> · {fill(x.in, { t: rel(n.startAt) })}</small>}{!n.fromData && <small className="muted-text"> · {x.fromCalendar}</small>}</span>}
      {live && <small>{fill(x.counts, o.counts || {})}</small>}
      {o.scannedAt && <small className="muted-text">{fill(x.scanned, { time: new Date(o.scannedAt).toLocaleTimeString(LOCALE[lang]) })}</small>}
      <button className="btn ghost" disabled={o.scanning} onClick={() => go(() => api.ots.scan())}>{x.scan}</button>
    </div>
    {last && <p className="muted-text dp-pad">{fill(x.last, { ...last, time: last.at ? when(Date.parse(last.at)) : '' })}</p>}
    <div className="dp-tabs">{['war', 'rank'].map(id => <button key={id} className={sub === id ? 'active' : ''} onClick={() => setSub(id)}>{x.tabs[id]}</button>)}</div>
    {sub === 'war' && <>
      <div className="panel table-panel">
        <div className="dp-table-head"><b>{x.accounts}</b><small className="muted-text">{rows.length}</small></div>
        {!rows.length ? <p className="muted-text dp-pad">{x.noAccounts}</p> :
          <SortTable><thead><tr><th>{x.account}</th><th>{x.alliance}</th><th>{x.matches}</th><th>{x.status}</th></tr></thead>
            <tbody>{grp(asAccounts(rows), r => <Row key={r.accountId} r={r} x={x} now={r.status === 'cooldown' ? now : 0} />,
              groupRowOf(4, g => <><td /><td className="num">{fill(x.wl, { n: g.reduce((s, r) => s + (r.played || 0), 0), w: g.reduce((s, r) => s + (r.wins || 0), 0), l: g.reduce((s, r) => s + (r.losses || 0), 0) })}</td><td>{g.filter(r => r.status === 'inDuel').length ? `${g.filter(r => r.status === 'inDuel').length} ${x.st.inDuel}` : ''}</td></>))}</tbody></SortTable>}
      </div>
      <WarTable war={o.war} rows={rows} x={x} lang={lang} />
    </>}
    {sub === 'rank' && <RankingTab o={o} x={x} lang={lang} toast={toast} />}
    <details className="panel pvp-how"><summary>{x.howTitle}</summary><ul>{x.how.map(l => <li key={l}>{l}</li>)}</ul></details>
  </>;
}
