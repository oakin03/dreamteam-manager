import { useState } from 'react';
import SortTable from './SortTable';
import InjuryMark from './InjuryMark';
import { useGroupedRows, groupRowOf } from './AccountGroups';
import { filOf } from '../i18n-fil';

const LEVELS = [1, 2, 3, 4];
const TEXT = {
  tr: {
    intro: 'Sentez, Kartlar sayfasında seçili ana hesabın My Player Cards kartlarıyla yapılır. X oyunculara dokunulmaz. Seviyeler sırayla (1★→2★, sonra 2★→3★…) denenir; yol üzerinde gelen ya da geri verilen kartlar da kullanılır. Bitince kartlar yeniden taranır.',
    fast: 'Hızlı sentez', fastHint: 'Sentezler oyunun izin verdiği en kısa arayla (6 sn) gider; kartlar bir sonraki sentezi beklerken okunur. Kapatırsan eski yavaş yöntem kullanılır (her sentezden sonra 8 sn bekleme).',
    levels: 'Denenecek seviyeler', team: 'Takımlı oyuncuları sentezle', teamHint: 'Aynı oyuncudan aynı seviyede en az 4 kart varsa 4\'erli birleştirir (9 kart → 2 sentez). 1★→2★ her zaman başarılı, 2★ ve üstü %75.',
    maxedInfo: 'Dahil edilen oyuncular ({n})', maxedNone: 'Son Kartlar taramasında uygun oyuncu yok.', name: 'İsim', teamCol: 'Takım', starsCol: 'Yıldız (aktif)',
    maxed: '5★ oyuncuların kartlarını takımsız say', maxedFrom: 'Şu yıldız ve üstü oyuncuların kartlarını takımsız say', maxedFromHint: 'Yalnız müşteri sentezi: seçilen yıldıza (ve üstüne) aktifleştirilmiş oyuncuların kalan 1–4★ kartları takımsız oyuncu gibi birleştirilir. Ör. müşteri bütün takımları 4★ istediyse 4★ seç: 4★ ve 5★ oyuncuların kartları takımsız sayılır.', maxedHint: '5★ aktifleştirilmiş oyuncuların 1–4★ kartları da takımsız oyuncu gibi birleştirilir (son Kartlar taramasındaki yıldızlara göre).',
    both: 'İkisini de yap', bothHint: 'Önce takımsızları seçili bütün seviyelerde tamamlar, bitince takımlıları aynı seviyelerle başlatır. İki ayrı düğmeye sırayla basmakla aynıdır; Durdur ikincisini de iptal eder.', thenTeam: 'Sonra: takımlı',
    noTeam: 'Takımsız oyuncuları birleştir', noTeamHint: 'Her sentezde en çok kartı olan 4 farklı No Team oyuncudan birer kart kullanır (oyunun sırası: adet, sonra isim). Başarılıysa rastgele bir üst seviye kart gelir; 4 farklı oyuncu kalmayınca biter.',
    waiting: 'Oyun bekletiyor · {s} sn', stop: 'Durdur', running: 'Çalışıyor · {lv}★→{next}★', done: 'Tamamlandı', stopped: 'Durduruldu', error: 'Hata', live: 'Şu an', lastResult: 'Son işlem', used: 'Kullanılan 4 kart', got: 'Gelen kart', fail: 'Başarısız', returned: 'geri verildi', none: '—',
    history: 'Sentez geçmişi (bu çalıştırma)', obtained: 'Elde edilen kartlar', obtainedHint: 'Bu çalıştırmada gelen ve hâlâ sende olan kartlar; sonradan başka sentezde kullanılanlar listeden düşer.', noObtained: 'Henüz kart elde edilmedi.',
    summary: 'Özet (son çalıştırma)', account: 'Hesap', mode: 'Tür', modeTeam: 'Takımlı', modeNoTeam: 'Takımsız', summaryHint: 'yeşil = başarılı, kırmızı = başarısız', random: 'rastgele',
    est: 'Tahmini kalan sentez', estHint: 'Son Kartlar taramasındaki kartlara göre, yaklaşık. İkisini de yap sırasıyla hesaplanır (önce takımsız, sonra takımlı); başarı 1★→2★ %100, 2★→3★ %75, 3★→4★ %50, 4★→5★ %25; başarısızlıkta 1 kart geri gelir. Takımsız sentezden gelen rastgele kart oyunun bütün oyuncularından biri sayılır. X oyuncular hariç.', estNone: 'Tahmin için önce Kartlar taramasını yap.', total: 'Toplam'
  },
  en: {
    intro: 'Synthesis uses the My Player Cards of the main account selected on the Cards page. X players are never touched. Levels run in order (1★→2★, then 2★→3★…); cards made or given back on the way are used too. The cards are scanned again at the end.',
    fast: 'Fast synthesis', fastHint: 'Syntheses go as close together as the game allows (6 s); the cards are read while waiting for the next one. Turn it off for the old slow way (8 s wait after every synthesis).',
    levels: 'Levels to try', team: 'Synthesize team players', teamHint: 'Combines 4 cards of the same player at the same level (9 cards → 2 syntheses). 1★→2★ always works, 2★ and up 75%.',
    maxedInfo: 'Players included ({n})', maxedNone: 'No such players in the last Cards scan.', name: 'Name', teamCol: 'Team', starsCol: 'Stars (active)',
    maxed: 'Count the cards of 5★ players as No Team', maxedFrom: 'Count as No Team the cards of players at this star or more', maxedFromHint: 'Customer synthesis only: the remaining 1–4★ cards of players activated to the chosen star (or more) are combined like No Team cards. E.g. the customer wanted every team at 4★: choose 4★ and the cards of the 4★ and 5★ players count as No Team.', maxedHint: 'The 1–4★ cards of players activated to 5★ are combined like No Team cards too (stars from the last Cards scan).',
    both: 'Do both', bothHint: 'First finishes the No Team players on all selected levels, then starts the team players with the same levels. The same as pressing the two buttons one after the other; Stop cancels the second one too.', thenTeam: 'Then: team players',
    noTeam: 'Combine No Team players', noTeamHint: 'Each synthesis uses one card each of the 4 different No Team players with the most cards (the game\'s order: quantity, then name). Success gives a random next-level card; it ends when fewer than 4 different players are left.',
    waiting: 'The game asks to wait · {s} s', stop: 'Stop', running: 'Running · {lv}★→{next}★', done: 'Completed', stopped: 'Stopped', error: 'Error', live: 'Now', lastResult: 'Last synthesis', used: 'The 4 cards used', got: 'Card received', fail: 'Failed', returned: 'given back', none: '—',
    history: 'Synthesis history (this run)', obtained: 'Cards obtained', obtainedHint: 'Cards this run gave you that you still own; cards used again later drop off the list.', noObtained: 'No cards obtained yet.',
    summary: 'Summary (last run)', account: 'Account', mode: 'Type', modeTeam: 'Team', modeNoTeam: 'No Team', summaryHint: 'green = success, red = fail', random: 'random',
    est: 'Estimated syntheses left', estHint: 'From the cards of the last Cards scan, roughly. Worked out in the order of Do both (No Team first, then team players); success 1★→2★ 100%, 2★→3★ 75%, 3★→4★ 50%, 4★→5★ 25%; a failure gives one card back. The random card of a No Team synthesis counts as any of the game\'s players. X players are left out.', estNone: 'Run a Cards scan first for the estimate.', total: 'Total'
  },
  get fil() { return filOf(this.en); }
};
const fill = (s, p = {}) => String(s).replace(/\{(\w+)\}/g, (_, k) => p[k] ?? '');
const stars = n => `${n}★`;

export default function SynthesisTab({ state, t, toast, api = window.dreamteam }) {
  const x = TEXT[t.lang] || TEXT.en;
  const sy = state.synthesis || {};
  const run = sy.run;
  const running = Boolean(sy.running);
  // the chosen levels are kept (Auto Trade's "then Synthesis" uses them too)
  const [levels, setLevelsRaw] = useState(() => { const saved = state.settings?.synthLevels; return new Set(Array.isArray(saved) && saved.length ? saved.filter(l => LEVELS.includes(l)) : LEVELS); });
  const setLevels = next => { setLevelsRaw(prev => { const v = typeof next === 'function' ? next(prev) : next; api.settings.update({ synthLevels: [...v].sort() }).catch(() => {}); return v; }); };
  const [infoOpen, setInfoOpen] = useState(false);
  const grpS = useGroupedRows('synth-summary');
  const maxedPlayers = (state.cards?.players || []).filter(p => !p.x && !p.noTeam && Number(p.stars) >= (sy.maxedStars || 5)).sort((a, b) => String(a.teamName || a.team || '').localeCompare(String(b.teamName || b.team || '')) || String(a.name).localeCompare(String(b.name)));
  const toggle = l => setLevels(s => { const n = new Set(s); n.has(l) ? n.delete(l) : n.add(l); return n; });
  const start = async mode => { try { await api.synthesis.start({ mode, levels: [...levels].sort() }); } catch (e) { toast(e.message, 'error'); } };
  const cur = run?.current;
  const statusText = !run ? null : run.status === 'running' ? fill(x.running, { lv: run.level ?? 1, next: (run.level ?? 1) + 1 }) : x[run.status] || run.status;
  const tone = !run ? 'muted' : run.status === 'running' ? 'info' : run.status === 'done' ? 'ok' : run.status === 'error' ? 'bad' : 'muted';
  const summary = Object.entries(sy.summary || {});

  return <div className="synth">
    <div className="panel synth-intro">{x.intro}</div>
    <div className="synth-controls">
      <div className="panel synth-levels"><b>{x.levels}</b><div className="synth-level-list">{LEVELS.map(l => <label key={l} className={levels.has(l) ? 'on' : ''}><input type="checkbox" disabled={running} checked={levels.has(l)} onChange={() => toggle(l)} /><span>{stars(l)} → {stars(l + 1)}</span></label>)}</div>
        <label className="switchline synth-fast" title={x.fastHint}><input type="checkbox" disabled={running} checked={sy.fast !== false} onChange={e => api.settings.update({ synthFast: e.target.checked }).catch(err => toast(err.message, 'error'))} /><span>{x.fast}</span></label><small>{x.fastHint}</small></div>
      <div className="panel synth-action"><button className="btn primary" disabled={running || !levels.size} onClick={() => start('team')}>{x.team}</button><small>{x.teamHint}</small></div>
      <div className="panel synth-action"><button className="btn accent" disabled={running || !levels.size} onClick={() => start('noTeam')}>{x.noTeam}</button><small>{x.noTeamHint}</small>
        <label className="switchline synth-maxed" title={x.maxedHint}><input type="checkbox" disabled={running} checked={Boolean(sy.maxedAsNoTeam)} onChange={e => api.settings.update({ synthMaxedNoTeam: e.target.checked }).catch(err => toast(err.message, 'error'))} /><span>{sy.starChoice ? x.maxedFrom : x.maxed}</span>{sy.starChoice && <select disabled={running} value={sy.maxedStars || 5} title={x.maxedFromHint} onChange={e => api.settings.update({ synthMaxedStars: Number(e.target.value) }).catch(err => toast(err.message, 'error'))}>{[2, 3, 4, 5].map(n => <option key={n} value={n}>{n}★+</option>)}</select>}</label>
        <span className="synth-info" onMouseEnter={() => setInfoOpen(true)} onMouseLeave={() => setInfoOpen(false)} onClick={() => setInfoOpen(o => !o)}><b className="info-dot" aria-label={fill(x.maxedInfo, { n: maxedPlayers.length })}>i</b>
          {infoOpen && <div className="synth-info-pop panel"><b>{fill(x.maxedInfo, { n: maxedPlayers.length })}</b>
            {maxedPlayers.length ? <table><thead><tr><th>{x.name}</th><th>{x.teamCol}</th><th>{x.starsCol}</th></tr></thead><tbody>{maxedPlayers.map(p => <tr key={p.playerId || p.key}><td>{p.name}</td><td>{p.teamName || p.team || '—'}</td><td className="star-value">{stars(Number(p.stars))}</td></tr>)}</tbody></table> : <p className="muted-text">{x.maxedNone}</p>}
          </div>}</span><small>{sy.starChoice ? x.maxedFromHint : x.maxedHint}</small></div>
      <div className="panel synth-action"><button className="btn primary" disabled={running || !levels.size} onClick={() => start('both')}>{x.both}</button><small>{x.bothHint}</small></div>
    </div>

    {run && <div className={`panel synth-live ${tone}`}>
      <div className="synth-live-head"><span className={`pill ${tone}`}><i />{statusText}</span><b>{run.mode === 'team' ? x.modeTeam : x.modeNoTeam}</b>{sy.then === 'team' && <span className="pill muted"><i />{x.thenTeam}</span>}<span className="muted-text">{run.accountName}</span>
        <span className="synth-counts">{LEVELS.map(l => <em key={l}>{stars(l)}→{stars(l + 1)} <b className="green-text">{run.counts[l].ok}</b>/<b className="bad-text">{run.counts[l].fail}</b></em>)}</span>
        {run.waitUntil && <span className="pill warn"><i />{fill(x.waiting, { s: Math.max(0, Math.ceil((Date.parse(run.waitUntil) - Date.now()) / 1000)) })}</span>}{running && <button className="btn danger-soft small" onClick={() => api.synthesis.stop()}>{x.stop}</button>}</div>
      {cur && <div className="synth-flow">
        <div className="synth-used"><small>{running && !cur.result ? x.live : x.lastResult} · {x.used}</small><div>{cur.used.map((n, i) => <span key={i} className="synth-card">{n}<i>{stars(cur.level)}</i></span>)}</div></div>
        <div className={`synth-arrow ${cur.result ? (cur.ok ? 'ok' : 'bad') : 'wait'}`}>{cur.result ? (cur.ok ? '➜' : '✕') : '…'}</div>
        <div className="synth-got"><small>{cur.ok === false ? x.fail : x.got}</small>{cur.result ? <span className={`synth-card big ${cur.ok ? 'ok' : 'bad'}`}>{cur.result.name}<InjuryMark name={cur.result.name} /><i>{stars(cur.result.level)}</i>{cur.result.returned && <u>{x.returned}</u>}</span> : <span className="synth-card wait">…</span>}</div>
      </div>}
    </div>}

    {run && <div className="synth-grid">
      <section><h3 className="section-title">{x.obtained} <small>{x.obtainedHint}</small></h3>
        <div className="panel synth-obtained">{run.obtained.length ? run.obtained.map(o => <span key={o.playerId + o.level} className="synth-card ok">{o.name}<InjuryMark name={o.name} /><i>{stars(o.level)}</i>{o.count > 1 && <b>×{o.count}</b>}</span>) : <p className="muted-text">{x.noObtained}</p>}</div></section>
      <section><h3 className="section-title">{x.history}</h3>
        <div className="panel table-panel synth-history"><SortTable><tbody>{run.history.map((h, i) => <tr key={i} className={h.ok ? '' : 'synth-fail-row'}>
          <td className="muted-text">{new Date(h.at).toLocaleTimeString()}</td><td><b>{stars(h.level)}→{stars(h.level + 1)}</b></td><td className="synth-used-cell">{h.used.join(', ')}</td>
          <td>{h.ok ? <span className="green-text">➜ <b>{h.result?.name}</b><InjuryMark name={h.result?.name} /> {stars(h.result?.level)}{h.result?.random ? <small className="muted-text"> · {x.random}</small> : null}</span> : <span className="bad-text">✕ {x.fail}{h.result ? ` · ${h.result.name} ${x.returned}` : ''}</span>}</td>
        </tr>)}</tbody></SortTable></div></section>
    </div>}

    <h3 className="section-title">{x.est} <small>{x.estHint}</small></h3>
    <div className="panel table-panel synth-estimate"><SortTable><thead><tr><th>{x.mode}</th>{LEVELS.map(l => <th key={l} className="num">{stars(l)} → {stars(l + 1)}</th>)}<th className="num">{x.total}</th></tr></thead>
      <tbody>{sy.estimate ? ['noTeam', 'team', 'all'].map(m => { const v = l => m === 'all' ? (sy.estimate.team[l] || 0) + (sy.estimate.noTeam[l] || 0) : (sy.estimate[m][l] || 0); return <tr key={m} className={m === 'all' ? 'grp-row' : ''}><td><b>{m === 'team' ? x.modeTeam : m === 'noTeam' ? x.modeNoTeam : x.total}</b></td>{LEVELS.map(l => <td key={l} className="num">~{v(l).toLocaleString()}</td>)}<td className="num"><b>~{LEVELS.reduce((n, l) => n + v(l), 0).toLocaleString()}</b></td></tr>; }) : <tr><td colSpan={6} className="muted-text">{x.estNone}</td></tr>}</tbody></SortTable></div>

    <h3 className="section-title">{x.summary} <small>{x.summaryHint}</small></h3>
    <div className="panel table-panel"><SortTable><thead><tr><th>{x.account}</th><th>{x.mode}</th>{LEVELS.map(l => <th key={l}>{stars(l)} → {stars(l + 1)}</th>)}</tr></thead>
      <tbody>{grpS(summary.flatMap(([id, s]) => ['team', 'noTeam'].filter(m => s[m]).map(m => ({ id: id + m, name: s.name, m, r: s[m] }))), ({ id, name, m, r }) => <tr key={id}><td><b>{name}</b></td><td>{m === 'team' ? x.modeTeam : x.modeNoTeam} <small className="muted-text">{new Date(r.at).toLocaleString()}</small></td>
        {LEVELS.map(l => <td key={l} className="synth-sum"><b className="green-text">{r.counts[l].ok}</b>/<b className="bad-text">{r.counts[l].fail}</b></td>)}</tr>, groupRowOf(2 + LEVELS.length, g => <><td />{LEVELS.map(l => <td key={l} className="synth-sum"><b className="green-text">{g.reduce((n, a) => n + (a.r.counts[l]?.ok || 0), 0)}</b>/<b className="bad-text">{g.reduce((n, a) => n + (a.r.counts[l]?.fail || 0), 0)}</b></td>)}</>))}
        {!summary.length && <tr><td colSpan={6} className="muted-text">{x.none}</td></tr>}</tbody></SortTable></div>
  </div>;
}
