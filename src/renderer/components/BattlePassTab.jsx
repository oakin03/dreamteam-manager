import { memo, useEffect, useMemo, useState } from 'react';
import SortTable from './SortTable';
import { filOf } from '../i18n-fil';
import { useGroupedRows, sumOf } from './AccountGroups';

const api = window.dreamteam;
const fill = (s, p = {}) => String(s).replace(/\{(\w+)\}/g, (_, k) => p[k] ?? '');

// Battle Pass of the Social page (game update 2026-12): every account's Season / Forge level, XP,
// daily + weekly tasks and the free rewards that can be claimed. Only FREE rewards are claimed.
const TEXT = {
  tr: {
    hint: 'Aylık Battle Pass: Season ve Forge aynı XP\'yi paylaşır (30 seviye, seviye başı 150 XP). Yalnızca ÜCRETSİZ ödüller toplanır; ücretli pass ya da bilet asla kullanılmaz.',
    scan: 'Hesapları oku', scanning: 'Okunuyor… {done}/{total}', claiming: 'Toplanıyor… {done}/{total}',
    claimAll: 'Ücretsiz ödülleri topla ({n})', claimOne: 'Topla', empty: 'Henüz okunmadı. "Hesapları oku" düğmesine bas.',
    account: 'Hesap', level: 'Seviye', xp: 'XP', season: 'Season (ücretsiz)', forge: 'Forge (ücretsiz)', tasks: 'Görevler', ready: 'Toplanabilir', ends: 'Sezon sonu',
    daysLeft: '{n} gün kaldı', ready1: '{n} hazır', daily: 'Günlük görevler', weekly: 'Haftalık görevler', done: 'Bitti', open: 'Aç', close: 'Kapat',
    claimedOk: '{rewards} ödül toplandı · {accounts} hesap', claimedNone: 'Toplanacak ücretsiz ödül yok', failed: '{n} hesapta hata (Aktivite kayıtlarına bak)', readFailed: '{n} hesap okunamadı',
    updated: '{t} güncellendi', premium: 'ücretli açık'
  },
  en: {
    hint: 'Monthly Battle Pass: Season and Forge share one XP (30 levels, 150 XP per level). Only FREE rewards are claimed; the paid pass or tickets are never used.',
    scan: 'Read accounts', scanning: 'Reading… {done}/{total}', claiming: 'Claiming… {done}/{total}',
    claimAll: 'Claim free rewards ({n})', claimOne: 'Claim', empty: 'Not read yet. Press "Read accounts".',
    account: 'Account', level: 'Level', xp: 'XP', season: 'Season (free)', forge: 'Forge (free)', tasks: 'Tasks', ready: 'Claimable', ends: 'Season ends',
    daysLeft: '{n} day(s) left', ready1: '{n} ready', daily: 'Daily tasks', weekly: 'Weekly tasks', done: 'Done', open: 'Open', close: 'Close',
    claimedOk: '{rewards} reward(s) claimed · {accounts} account(s)', claimedNone: 'No free rewards to claim', failed: 'Errors on {n} account(s) (see the Activity log)', readFailed: '{n} account(s) could not be read',
    updated: 'updated {t}', premium: 'paid unlocked'
  },
  get fil() { return filOf(this.en); }
};

const Bar = ({ value, max }) => <span className="bp-bar" aria-hidden="true"><i style={{ width: `${Math.min(100, Math.round((value / Math.max(1, max)) * 100))}%` }} /></span>;
const laneCell = (l, x) => <>{l.freeClaimed}/{l.freeTotal}{l.claimable > 0 && <> <span className="pill ok"><i />{fill(x.ready1, { n: l.claimable })}</span></>}{l.owned && <> <small className="muted-text">{x.premium}</small></>}</>;

const PassRow = memo(function PassRow({ r, x, isOpen, onToggle, onClaim, busy }) {
  const p = r.pass;
  const [season, forge] = p.lanes;
  const xpIn = p.level >= p.maxLevel ? p.xpPerLevel : p.xp % p.xpPerLevel;
  return <>
    <tr>
      <td><b>{r.name}</b></td>
      <td className="num">{p.level}/{p.maxLevel}</td>
      <td className="num">{xpIn}/{p.xpPerLevel} <small className="muted-text">({p.xp})</small></td>
      <td>{laneCell(season, x)}</td>
      <td>{laneCell(forge, x)}</td>
      <td className="num">{p.tasksDone}/{p.tasksTotal}</td>
      <td className="num">{p.claimable > 0 ? <b>{p.claimable}</b> : <span className="muted-text">0</span>}</td>
      <td>
        <button className="btn success small" disabled={busy || !p.claimable} onClick={() => onClaim(r.id)}>{x.claimOne}</button>{' '}
        <button className="btn ghost small" onClick={() => onToggle(r.id)}>{isOpen ? x.close : x.open}</button>
      </td>
    </tr>
    {isOpen && <tr className="bp-detail"><td colSpan={8}>
      <div className="bp-tasks">
        {[['daily', x.daily], ['weekly', x.weekly]].map(([k, title]) => <div key={k}>
          <b>{title}</b>
          <ul>{p[k].map(tk => <li key={tk.key} className={tk.done ? 'done' : ''}>
            <span>{tk.label}</span><span className="num">{tk.count}/{tk.target} · +{tk.xp} XP</span><Bar value={tk.count} max={tk.target} />
          </li>)}</ul>
        </div>)}
      </div>
    </td></tr>}
  </>;
});

export default function BattlePassTab({ state, t, toast }) {
  const x = TEXT[t.lang] || TEXT.en;
  const accounts = state.accounts || [];
  const group = useGroupedRows('bp-rows');
  const [rows, setRows] = useState({});
  const [openIds, setOpenIds] = useState(() => new Set());
  const [busy, setBusy] = useState(false);
  const run = state.social?.passRun || null;
  const mailBusy = Boolean(state.social?.claimingAll);

  const scan = async () => {
    setBusy(true);
    try { const r = await api.social.passScan(); setRows(r.rows || {}); if (r.failed) toast(fill(x.readFailed, { n: r.failed }), 'error'); }
    catch (e) { toast(e.message, 'error'); } finally { setBusy(false); }
  };
  const claim = async accountId => {
    setBusy(true);
    try {
      const r = await api.social.passClaim(accountId || null);
      setRows(r.rows || {});
      toast(r.rewards ? fill(x.claimedOk, { rewards: r.rewards, accounts: r.accounts }) : x.claimedNone, r.rewards ? 'success' : 'info');
      if (r.failed) toast(fill(x.failed, { n: r.failed }), 'error');
    } catch (e) { toast(e.message, 'error'); } finally { setBusy(false); }
  };
  useEffect(() => { api?.social?.passView?.().then(r => { if (r?.rows && Object.keys(r.rows).length) setRows(r.rows); else scan(); }).catch(() => {}); }, []);
  // a run that ended elsewhere (the mail button also claims the pass): take over what the service holds now
  const running = Boolean(run);
  useEffect(() => { if (!running) api?.social?.passView?.().then(r => { if (r?.rows) setRows(r.rows); }).catch(() => {}); }, [running]);

  const list = useMemo(() => accounts.filter(a => rows[a.id]).map(a => ({ id: a.id, name: a.name, pass: rows[a.id] })), [accounts, rows]);
  const total = sumOf(list, r => r.pass.claimable);
  const toggle = id => setOpenIds(prev => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const sample = list[0]?.pass;
  const stamp = Math.max(0, ...list.map(r => r.pass.at || 0));
  const disabled = busy || running || mailBusy;

  return <div className="panel so-panel bp-panel">
    <div className="so-panel-head">
      <b>Battle Pass</b>
      {sample && <small className="muted-text">{sample.seasonKey}{sample.daysLeft != null ? ` · ${fill(x.daysLeft, { n: sample.daysLeft })}` : ''}</small>}
      <span className="sp" />
      {stamp > 0 && <small className="muted-text">{fill(x.updated, { t: new Date(stamp).toLocaleTimeString() })}</small>}
      <button className="btn ghost small" disabled={disabled} onClick={scan}>{run?.kind === 'scan' ? fill(x.scanning, run) : x.scan}</button>
      <button className="btn success small" disabled={disabled || !total} onClick={() => claim(null)}>{run?.kind === 'claim' ? fill(x.claiming, run) : fill(x.claimAll, { n: total })}</button>
    </div>
    <p className="muted-text bp-hint">{x.hint}</p>
    {!list.length ? <div className="empty">{disabled ? '…' : x.empty}</div> : <div className="table-panel"><SortTable>
      <thead><tr><th>{x.account}</th><th>{x.level}</th><th>{x.xp}</th><th>{x.season}</th><th>{x.forge}</th><th>{x.tasks}</th><th>{x.ready}</th><th /></tr></thead>
      <tbody>{group(list,
        r => <PassRow key={r.id} r={r} x={x} isOpen={openIds.has(r.id)} onToggle={toggle} onClaim={claim} busy={disabled} />,
        (g, { open, toggle: flip }) => <tr key={g.key} className="grp-row">
          <td className="grp-name" onClick={flip} colSpan={6}><i className="grp-arrow">{open ? '▾' : '▸'}</i><b>{g.label}</b> <small className="muted-text">{g.accounts.length}</small></td>
          <td className="num"><b>{sumOf(g.accounts, a => a.pass.claimable)}</b></td><td />
        </tr>)}</tbody>
    </SortTable></div>}
  </div>;
}
