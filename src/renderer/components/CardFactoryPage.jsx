import { memo, useEffect, useMemo, useState } from 'react';
import SortTable from './SortTable';
import { filOf } from '../i18n-fil';
import { GroupedPicks, useGroupedRows, groupRowOf, sumOf } from './AccountGroups';
import EndTime from './EndTime';

const api = window.dreamteam;

// Kart Fabrikası (user 2026-11-24): a target account gets N cheap players from side accounts and
// turns every one into a star card.
const TEXT = {
  tr: {
    title: 'Kart Fabrikası', subtitle: 'Yan hesaplar ucuz oyuncu alır, hedef hesaba verir, hedef hepsini karta çevirir',
    target: 'Hedef hesap', targets: 'Hedef hesaplar', clockHint: 'Bu hedefin toplam süresi: Başlat\'a bastığından bitene kadar', multiHint: 'Birden fazla hedef: yan hesaplar rollerine göre hedeflere eşit bölünür; her hedef kendi sayacıyla ayrı çalışır, biri bitince ya da hata verince diğerleri devam eder. Sayısına ulaşan hedefin yan hesapları hemen çalışmaya devam eden hedeflere bölünür. Fiyat her hedef için ayrıdır; kart sayısını aşağıdan hedef başına ayrı girebilirsin.', perTarget: 'Hedef başına kart sayısı', perTargetHint: 'Boş bırakılan hedef “Kaç oyuncu” sayısını kullanır.', chooseTarget: 'Hedef hesabı seç…', maxPrice: 'Maksimum fiyat (TK)', goal: 'Kaç oyuncu', parallel: 'Aynı anda yan hesap',
    sides: 'Yan hesaplar', selectAll: 'Tümünü seç', clear: 'Temizle', sidesN: '{n} yan hesap seçili',
    hint: 'Scout fiyatı maksimum fiyat ve altındaki her oyuncu alınır (rol bakılmaz; Satılabilir / Stok / ekstra kart rolü yok). Her hesap kendi Scout’unu, ücretsiz yenilemelerini (Callback eşyası kullanılmaz) ve arkadaşlarının Scout’larını kullanır; kimseyi arkadaş eklemez. Yan hesap elindekileri 5’erli takasla hedefe verir (oyuncu bulamadıysa daha azını); hedef kendi aldıklarını 6 olunca, takasla aldıklarını her 5’te karta çevirir. Hedef sayıdan fazla oyuncu alınmaz. Hedef de kendi Scout’undan alır. Sadece bu servisin aldığı oyuncular takas edilir ve karta çevrilir.',
    cardRole: 'Kart rolündeki oyuncuları da ekle', cardRoleHint: 'Açıkken maksimum fiyatın altındakilere ek olarak Kart rolü verdiğin oyuncular da fiyatına bakılmadan alınır ve karta çevrilir.', cardRoleWarn: 'Kart rolündeki oyuncular maksimum fiyattan pahalı olabilir: harcanan TK, TK kontrolünün söylediğinden fazla olabilir. Hedefin TK’sı biterse uyarı verip durur; TK aktarıp “Kaldığı yerden devam” diyebilirsin.', forceStart: 'TK yetmese de başlat', tk: 'TK kontrolü', tkCheck: 'TK’yı kontrol et', tkOk: 'Hedefte {funds} TK var · kalan {remaining} oyuncu için en fazla {need} TK gerekiyor · yeterli', tkShort: 'Hedefte {funds} TK var · kalan {remaining} oyuncu için en fazla {need} TK gerekiyor · yetmiyor (~{covers} oyuncuya yeter). Başlatılmaz.',
    start: 'Başlat', cont: 'Kaldığı yerden devam ({made}/{goal})', fresh: 'Baştan başla', freshAsk: 'Sayaç 0’dan başlayacak ({made} yapılmıştı). Emin misin?', prep: 'Hazırlık', prepHint: 'Seçili hesapların (hedef + yan) yedeklerini okur; “karta çevir” dediğin oyuncuları hedefe takaslayıp karta çevirir ve sayaca ekler (fabrikanın almadığı, senin aldığın oyuncular da olur). Yarım kalan fabrika oyuncuları da biter. Yeni oyuncu almaz.', prepLoading: 'Yedekler okunuyor…', prepRun: 'Karta çevir ({n})', prepAll: 'Takas edilebilenlerin hepsi', prepNone: 'Hiçbiri', prepEmpty: 'Yedekte oyuncu yok', prepPlayer: 'Oyuncu', prepOvr: 'Genel', prepSalary: 'Maaş', prepFactory: 'fabrikanın', prepTarget: 'hedef', prepBlock: 'takas edilemez', prepBlockTarget: 'karta çevrilemez', prepNothing: 'Hiç oyuncu seçilmedi ve yarım kalan yok', stop: 'Durdur', stopHint: 'Yeni oyuncu almaz; alınmış oyuncuları hedefe verip karta çevirir ve sayaca ekler, sonra durur', stopNow: 'Hemen durdur', stopNowHint: 'Yarım kalanları beklemeden durur (sonra Yarım kalanları tamamla ile bitirebilirsin)', finishing: 'Yarım kalanlar tamamlanıyor… ({n} oyuncu)', finish: 'Yarım kalanları tamamla ({n})', finishHint: 'Sadece alınmış ama karta çevrilmemiş oyuncuları hedefe verir ve karta çevirir; yeni oyuncu almaz', yes: 'Evet', cancel: 'Vazgeç',
    progress: '{made} / {goal} kart', onTarget: 'hedefte karta çevrilmeyi bekleyen: {n}', onSides: 'yan hesaplarda takas bekleyen: {n}', rate: 'saatte ~{n} kart', eta: 'tahmini kalan süre ~{t}',
    status: { idle: 'Hazır', running: 'Çalışıyor', stopped: 'Durduruldu', error: 'Hata', done: 'Tamamlandı' },
    step: { waiting: 'Scout’ların yenilenmesi bekleniyor ({t})', makeWait: 'Karta çevirme bekliyor (oyun bekleme istedi, sonra tekrar denenecek)' },
    acc: { account: 'Hesap', role: 'Rol', status: 'Durum', signed: 'Alınan', traded: 'Hedefe verilen', spent: 'Harcanan TK', note: 'Not', target: 'Hedef', side: 'Yan' },
    st: { waiting: 'Sırada', opening: 'Açılıyor', scouting: 'Scout', trading: 'Takas', converting: 'Karta çevriliyor', open: 'Açık', error: 'Hata' },
    note: { full: 'kadrosu dolu', noFunds: 'TK yetmiyor' },
    needTarget: 'Hedef hesabı seç', needSides: 'En az bir yan hesap seç', needNums: 'Fiyat ve oyuncu sayısını gir',
    reset: 'Sıfırla', resetAsk: 'Sayaç ve son çalışmanın sonucu (durum, hesap tablosu) silinecek; bir sonraki Başlat 0’dan sayar. Ayarlar (hedefler, yan hesaplar, fiyat, oyuncu sayısı, bitiş saati) ve yan hesaplarda / hedefte bekleyen fabrika oyuncuları kalır. Emin misin?', resetHint: 'Hedef sayıya ulaşınca sonuç (Tamamlandı, sayaç, hesap tablosu) ekranda kalır. Yeni bir çalışma için Sıfırla’ya bas: sayaç ve sonuç silinir, ayarların kalır, sonraki Başlat 0’dan sayar.', doneHint: 'Hedef sayıya ulaşıldı: yeni bir çalışma için Sıfırla ya da Baştan başla', hours: 'sa', mins: 'dk',
    endHint: 'Bitiş saati (isteğe bağlı): saati girersen sistem saati o saate gelince Kart Fabrikası Durdur\'a basılmış gibi durur (sayaç kalır, sonra Devam edebilirsin); saat şimdiden önceyse ertesi gün o saat sayılır. Boş = bitiş saati yok. Çalışırken değiştirebilir ya da silebilirsin.'
  },
  en: {
    title: 'Card Factory', subtitle: 'Side accounts sign cheap players, give them to the target, the target turns them all into cards',
    target: 'Target account', targets: 'Target accounts', clockHint: 'Total time of this target: from Start to the end', multiHint: 'Several targets: the side accounts are split evenly by role among the targets; every target runs with its own count, one that ends or fails does not stop the others. The side accounts of a target that reaches its count go on at once for the targets still running. The price is for each target; the card count can be set per target below.', perTarget: 'Card count per target', perTargetHint: 'A target left empty uses “How many players”.', chooseTarget: 'Choose the target…', maxPrice: 'Max price (TK)', goal: 'How many players', parallel: 'Side accounts at once',
    sides: 'Side accounts', selectAll: 'Select all', clear: 'Clear', sidesN: '{n} side account(s) chosen',
    hint: 'Every player with a Scout price at or under the max price is signed (no roles; no Satılabilir / Stok / extra card role). Every account uses its own Scout, its free callbacks (no Callback items) and its friends’ Scouts; it befriends no one. A side gives its players to the target in trades of 5 (fewer when it found no more); the target makes its own signings into cards at 6 and the traded ones after every 5. No more players are signed than the goal needs. The target signs off its own Scout too. Only players this service signed are traded and made into cards.',
    cardRole: 'Also add the players with the Kart role', cardRoleHint: 'When on, besides the players under the max price, the players you gave the Kart role are signed whatever their price and made into cards.', cardRoleWarn: 'Kart role players can cost more than the max price: the TK spent can be more than the TK check says. If the target runs out of TK it warns and stops; move TK to it and press “Continue”.', forceStart: 'Start anyway', tk: 'TK check', tkCheck: 'Check TK', tkOk: 'The target has {funds} TK · the remaining {remaining} players need up to {need} TK · enough', tkShort: 'The target has {funds} TK · the remaining {remaining} players need up to {need} TK · not enough (~{covers} players). It does not start.',
    start: 'Start', cont: 'Continue ({made}/{goal})', fresh: 'Start from 0', freshAsk: 'The count starts again at 0 ({made} were made). Sure?', prep: 'Preparation', prepHint: "Reads the benches of the chosen accounts (target + sides); the players you mark are traded to the target, made into cards and counted (also players you signed yourself, not the factory). The factory's started players are finished too. Signs nothing new.", prepLoading: 'Reading the benches…', prepRun: 'Make into cards ({n})', prepAll: 'All that can be traded', prepNone: 'None', prepEmpty: 'No players on the bench', prepPlayer: 'Player', prepOvr: 'OVR', prepSalary: 'Salary', prepFactory: "factory's", prepTarget: 'target', prepBlock: 'cannot be traded', prepBlockTarget: 'cannot be made into a card', prepNothing: 'No player chosen and nothing started', stop: 'Stop', stopHint: 'Signs no new player; gives the signed players to the target, makes them into cards and counts them, then stops', stopNow: 'Stop now', stopNowHint: 'Stops without finishing the started players (finish them later with Finish the started players)', finishing: 'Finishing the started players… ({n})', finish: 'Finish the started players ({n})', finishHint: 'Only gives the signed but not yet made players to the target and makes them into cards; signs nothing new', yes: 'Yes', cancel: 'Cancel',
    progress: '{made} / {goal} cards', onTarget: 'on the target waiting for Make: {n}', onSides: 'on sides waiting for a trade: {n}', rate: '~{n} cards an hour', eta: '~{t} left',
    status: { idle: 'Ready', running: 'Running', stopped: 'Stopped', error: 'Error', done: 'Done' },
    step: { waiting: 'Waiting for the Scouts to refresh ({t})', makeWait: 'Make is waiting (the game asked to wait, it is tried again next)' },
    acc: { account: 'Account', role: 'Role', status: 'Status', signed: 'Signed', traded: 'Given to target', spent: 'TK spent', note: 'Note', target: 'Target', side: 'Side' },
    st: { waiting: 'Queued', opening: 'Opening', scouting: 'Scout', trading: 'Trading', converting: 'Making cards', open: 'Open', error: 'Error' },
    note: { full: 'roster full', noFunds: 'not enough TK' },
    needTarget: 'Choose the target account', needSides: 'Choose at least one side account', needNums: 'Enter the price and the count',
    reset: 'Reset', resetAsk: "The count and the last run's result (status, account table) are cleared; the next Start counts from 0. The settings (targets, sides, price, player count, end time) and the factory players still waiting on sides / the target stay. Sure?", resetHint: 'When the goal is reached the result (Done, the count, the account table) stays on screen. For a new run press Reset: the count and the result are cleared, your settings stay, the next Start counts from 0.', doneHint: 'The goal is reached: press Reset or Start from 0 for a new run', hours: 'h', mins: 'min',
    endHint: 'End time (optional): enter a time and Card Factory stops by itself when the system clock reaches it, as if Stop was pressed (the count is kept, you can Continue later); a time earlier than now means that time tomorrow. Empty = no end time. You can change or clear it while running.'
  },
  get fil() { return filOf(this.en); }
};
const fill = (s, p = {}) => String(s || '').replace(/\{(\w+)\}/g, (_, k) => (p[k] ?? ''));

export default function CardFactoryPage({ state, t, toast, msgText }) {
  const x = TEXT[t.lang] || TEXT.en;
  // the targets come keyed by id (main.cjs cardFactoryState): only the changed rows travel
  const cfIn = state.cardFactory || {};
  const cf = useMemo(() => cfIn.targetsById ? { ...cfIn, targets: (cfIn.targetOrder || []).map(id => cfIn.targetsById[id]).filter(Boolean) } : cfIn, [cfIn]);
  const accounts = state.accounts || [];
  const running = Boolean(cf.running);
  const saved = cf.config || {};
  // several targets at once (user 2026-11-28): each one is a factory of its own
  const [form, setForm] = useState(() => ({ targetIds: (saved.targetIds?.length ? saved.targetIds : [saved.targetId]).filter(Boolean), sideIds: saved.sideIds || [], maxPrice: saved.maxPrice ?? 70, goal: saved.goal ?? 1000, goals: saved.goals || {}, parallel: saved.parallel ?? 10, cardRole: Boolean(saved.cardRole) }));
  const [tk, setTk] = useState(null);
  const [ask, setAsk] = useState(false);
  const [askReset, setAskReset] = useState(false);
  const [prep, setPrep] = useState(null);
  const grp = useGroupedRows('cf-rows');
  const set = patch => { const next = { ...form, ...patch }; setForm(next); setTk(null); api.cardFactory.config(patch).catch(() => {}); };
  const sides = form.sideIds.filter(id => !form.targetIds.includes(id) && accounts.some(a => a.id === id));
  const problem = !form.targetIds.length ? x.needTarget : !sides.length ? x.needSides : !(Number(form.maxPrice) >= 1 && Number(form.goal) >= 1) ? x.needNums : null;
  // a count per target (user 2026-12-15); an empty box uses the general count
  const goalOf = id => Number(form.goals?.[id]) >= 1 ? Number(form.goals[id]) : Number(form.goal);
  const goalsNum = () => Object.fromEntries(form.targetIds.filter(id => Number(form.goals?.[id]) >= 1).map(id => [id, Math.floor(Number(form.goals[id]))]));
  const cfg = () => ({ ...form, targetId: form.targetIds[0] || null, sideIds: sides, maxPrice: Number(form.maxPrice), goal: Number(form.goal), goals: goalsNum(), parallel: Number(form.parallel) });
  const check = async () => { try { setTk(await api.cardFactory.tkCheck(cfg())); } catch (e) { toast(e.message, 'error'); } };
  const start = async (fresh, force = false) => {
    setAsk(false);
    try {
      const r = await api.cardFactory.start(cfg(), fresh, force);
      if (r?.tkShort) { setTk(r.tkShort); toast(fill(x.tkShort, r.tkShort), 'error'); }
    } catch (e) { toast(e.message, 'error'); }
  };
  useEffect(() => { setTk(null); }, [cf.made]);
  // several targets: the start goes on while any of them is under the goal
  const parts = cf.targets?.length ? cf.targets : [cf];
  const made = Math.min(...parts.map(v => v.made || 0));
  const madeAll = parts.reduce((n, v) => n + (v.made || 0), 0);
  const goalAll = form.targetIds.reduce((n, id) => n + goalOf(id), 0);
  // a finished (or stopped) run stays on screen until Sıfırla (user 2026-12-04)
  const hasResult = (cf.targets?.length ? cf.targets : [cf]).some(v => (v.made || 0) > 0 || v.run);
  const reachedGoal = form.targetIds.length > 0 && form.targetIds.every(id => { const v = parts.find(p => (p.targetId || form.targetIds[0]) === id); return (v?.made || 0) > 0 && (v.made || 0) >= goalOf(id); });
  const reset = async () => { setAskReset(false); try { await api.cardFactory.resetCount(); setTk(null); } catch (e) { toast(e.message, 'error'); } };
  return <div className="page card-factory">
    <div className="page-title"><div><h1>{x.title}</h1><span className="subtitle">{x.subtitle}</span></div>
      <div className="toolbar">
        <EndTime lang={t.lang} value={saved.endTime} endAt={cf.endAt} running={running} onSave={v => api.cardFactory.setEndTime(v).catch(e => toast(e.message, 'error'))} />
        {running ? (cf.finishing ? <>
          <span className="muted">{fill(x.finishing, { n: cf.toFinish || 0 })}</span>
          <button className="btn danger-soft" title={x.stopNowHint} onClick={() => api.cardFactory.stop(true).catch(e => toast(e.message, 'error'))}>{x.stopNow}</button>
        </> : <button className="btn danger-soft" title={x.stopHint} onClick={() => api.cardFactory.stop().catch(e => toast(e.message, 'error'))}>{x.stop}</button>) : <>
          <button className="btn" title={x.prepHint} disabled={!form.targetIds.length} onClick={() => setPrep(true)}>{x.prep}{cf.toFinish > 0 ? ` (${cf.toFinish})` : ''}</button>
          <button className="btn primary" disabled={Boolean(problem) || reachedGoal} title={problem || (reachedGoal ? x.doneHint : '')} onClick={() => start(false)}>{madeAll > 0 ? fill(x.cont, { made: madeAll, goal: goalAll }) : x.start}</button>
          {madeAll > 0 && <button className="btn ghost" disabled={Boolean(problem)} onClick={() => setAsk(true)}>{x.fresh}</button>}
          {hasResult && <button className="btn ghost" onClick={() => setAskReset(true)}>{x.reset}</button>}
        </>}
      </div>
    </div>

    {ask && <div className="modal-backdrop" onClick={() => setAsk(false)}><div className="modal" style={{ maxWidth: 440 }} onClick={e => e.stopPropagation()}>
      <p>{fill(x.freshAsk, { made })}</p>
      <div className="modal-actions"><button className="btn ghost" onClick={() => setAsk(false)}>{x.cancel}</button><button className="btn danger-soft" autoFocus onClick={() => start(true)}>{x.yes}</button></div>
    </div></div>}

    {prep && <CfPrep x={x} toast={toast} toFinish={cf.toFinish || 0} onClose={() => setPrep(null)} />}

    {askReset && <div className="modal-backdrop" onClick={() => setAskReset(false)}><div className="modal" style={{ maxWidth: 460 }} onClick={e => e.stopPropagation()}>
      <p>{x.resetAsk}</p>
      <div className="modal-actions"><button className="btn ghost" onClick={() => setAskReset(false)}>{x.cancel}</button><button className="btn danger-soft" autoFocus disabled={running} onClick={reset}>{x.reset}</button></div>
    </div></div>}

    {(cf.targets?.length ? cf.targets : [cf]).map(v => <CfTarget part="progress" key={v.targetId || 'one'} cf={v} running={Boolean(v.running)} many={(cf.targets || []).length > 1} accounts={accounts} form={form} x={x} t={t} msgText={msgText} />)}

    <div className="panel cf-form">
      <div className="cf-targets"><b>{x.targets}</b>{form.targetIds.length > 1 && <small className="muted-text">{x.multiHint}</small>}
        <div className="pvp-picks"><GroupedPicks storeKey="cf-targets" accounts={accounts} selected={form.targetIds} disabled={running} onSet={ids => set({ targetIds: ids, sideIds: form.sideIds.filter(id => !ids.includes(id)) })} render={a => <button key={a.id} type="button" disabled={running} className={form.targetIds.includes(a.id) ? 'selected' : ''} onClick={() => { const ids = form.targetIds.includes(a.id) ? form.targetIds.filter(v => v !== a.id) : [...form.targetIds, a.id]; set({ targetIds: ids, sideIds: form.sideIds.filter(id => !ids.includes(id)) }); }}><span>{a.name}</span></button>} /></div>
      </div>
      <div className="cf-fields">
        <label><span>{x.maxPrice}</span><input type="number" min="1" value={form.maxPrice} disabled={running} onChange={e => set({ maxPrice: e.target.value })} /></label>
        <label><span>{x.goal}</span><input type="number" min="1" value={form.goal} disabled={running} onChange={e => set({ goal: e.target.value })} /></label>
        <label><span>{x.parallel}</span><input type="number" min="1" max="20" value={form.parallel} disabled={running} onChange={e => set({ parallel: e.target.value })} /></label>
      </div>
      <label style={{ display: 'flex', gap: 6, alignItems: 'center' }} title={x.cardRoleHint}><input type="checkbox" checked={form.cardRole} disabled={running} onChange={e => set({ cardRole: e.target.checked })} /> <span>{x.cardRole}</span></label>
      {form.cardRole && <small className="warn-text">{x.cardRoleWarn}</small>}
      {form.targetIds.length > 1 && <div className="cf-goals"><b>{x.perTarget}</b>
        {form.targetIds.map(id => <label key={id}><span>{accounts.find(a => a.id === id)?.name || id}</span><input type="number" min="1" placeholder={String(form.goal)} value={form.goals?.[id] ?? ''} disabled={running} onChange={e => set({ goals: { ...(form.goals || {}), [id]: e.target.value } })} /></label>)}
        <small className="muted-text">{x.perTargetHint}</small></div>}
      <small className="muted-text">{x.hint}</small>
      <small className="muted-text">{x.endHint}</small>
      <small className="muted-text">{x.resetHint}</small>
      <div className="cf-tk"><b>{x.tk}</b> <button className="btn ghost small" disabled={!form.targetIds[0] || running} onClick={check}>{x.tkCheck}</button>
        {tk && (tk.ok ? <span className="good-text">{fill(x.tkOk, tk)}</span> : tk.funds != null ? <span className="bad-text">{fill(x.tkShort, tk)}</span> : null)}
        {tk && !tk.ok && form.cardRole && !running && <button className="btn small danger-soft" disabled={Boolean(problem) || reachedGoal} onClick={() => start(false, true)}>{x.forceStart}</button>}</div>
    </div>

    <div className="panel cf-sides">
      <div className="cf-sides-head"><b>{x.sides}</b> <small className="muted-text">{fill(x.sidesN, { n: sides.length })}</small>
        <button className="chip" disabled={running} onClick={() => set({ sideIds: sides.length === accounts.filter(a => !form.targetIds.includes(a.id)).length ? [] : accounts.filter(a => !form.targetIds.includes(a.id)).map(a => a.id) })}>{sides.length === accounts.filter(a => !form.targetIds.includes(a.id)).length ? x.clear : x.selectAll}</button></div>
      <div className="pvp-picks"><GroupedPicks storeKey="cf-sides" accounts={accounts.filter(a => !form.targetIds.includes(a.id))} selected={sides} disabled={running} onSet={ids => set({ sideIds: ids })} render={a => <button key={a.id} type="button" disabled={running} className={sides.includes(a.id) ? 'selected' : ''} onClick={() => set({ sideIds: sides.includes(a.id) ? sides.filter(v => v !== a.id) : [...sides, a.id] })}><span>{a.name}</span></button>} /></div>
    </div>

    {(cf.targets?.length ? cf.targets : [cf]).map(v => <CfTarget part="table" key={(v.targetId || 'one') + '-t'} cf={v} running={Boolean(v.running)} many={(cf.targets || []).length > 1} accounts={accounts} form={form} x={x} t={t} msgText={msgText} />)}
  </div>;
}

// One target's factory: its progress and its accounts
// Hazırlık (user 2026-12-06): the benches of the chosen accounts; the marked players are traded to
// the target and made into cards (with the factory's started players), nothing new is signed
function CfPrep({ x, toast, toFinish, onClose }) {
  const [data, setData] = useState(null);
  const [pick, setPick] = useState({});
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api.cardFactory.benches().then(r => {
      setData(r);
      const p = {};
      for (const a of r.accounts) for (const b of a.bench) if (b.factory && !b.block) p[a.id + ':' + b.id] = true;
      setPick(p);
    }).catch(e => { toast(e.message, 'error'); onClose(); });
  }, []);
  const ok = (a, b) => !b.block;
  const n = Object.values(pick).filter(Boolean).length;
  const all = v => { const p = {}; if (v) for (const a of data.accounts) for (const b of a.bench) if (ok(a, b)) p[a.id + ':' + b.id] = true; setPick(p); };
  const go = async () => {
    if (!n && !toFinish) { toast(x.prepNothing, 'error'); return; }
    const picks = {};
    for (const a of data.accounts) for (const b of a.bench) if (pick[a.id + ':' + b.id]) (picks[a.id] ||= []).push({ id: b.id, name: b.name, salary: b.salary });
    setBusy(true);
    try { await api.cardFactory.prepare(picks); onClose(); } catch (e) { toast(e.message, 'error'); } finally { setBusy(false); }
  };
  return <div className="modal-backdrop" onClick={onClose}><div className="modal" style={{ maxWidth: 760, maxHeight: '85vh', overflow: 'auto' }} onClick={e => e.stopPropagation()}>
    <h3>{x.prep}</h3>
    <p className="muted-text">{x.prepHint}</p>
    {!data ? <p>{x.prepLoading}</p> : <>
      <div className="modal-actions" style={{ justifyContent: 'flex-start' }}><button className="btn ghost" onClick={() => all(true)}>{x.prepAll}</button><button className="btn ghost" onClick={() => all(false)}>{x.prepNone}</button></div>
      {data.accounts.map(a => <div key={a.id} style={{ marginTop: 10 }}>
        <b>{a.name}</b>{a.target && <small className="muted-text"> · {x.prepTarget}</small>}{a.error && <small className="muted-text"> · {a.error}</small>}
        {!a.bench.length ? <div className="muted-text">{x.prepEmpty}</div> : <table className="table"><thead><tr><th></th><th>{x.prepPlayer}</th><th>{x.prepOvr}</th><th>{x.prepSalary}</th><th></th></tr></thead><tbody>
          {a.bench.map(b => { const k = a.id + ':' + b.id; return <tr key={k}>
            <td><input type="checkbox" disabled={!ok(a, b)} checked={Boolean(pick[k])} onChange={e => setPick({ ...pick, [k]: e.target.checked })} /></td>
            <td>{b.name}</td><td>{b.overall ?? ''}</td><td>{b.salary}</td>
            <td className="muted-text">{b.block ? (a.target ? x.prepBlockTarget : x.prepBlock) : b.factory ? x.prepFactory : ''}</td>
          </tr>; })}
        </tbody></table>}
      </div>)}
    </>}
    <div className="modal-actions"><button className="btn ghost" onClick={onClose}>{x.cancel}</button><button className="btn primary" disabled={!data || busy} onClick={go}>{fill(x.prepRun, { n })}</button></div>
  </div></div>;
}

const CfRow = memo(function CfRow({ r, x }) {
  return <tr className={['scouting', 'trading', 'converting', 'opening'].includes(r.status) ? 'dp-live' : ''}>
    <td><b>{r.name}</b></td><td>{r.role === 'target' ? x.acc.target : x.acc.side}</td>
    <td className={r.status === 'error' ? 'bad-text' : ''}>{x.st[r.status] || r.status}</td>
    <td className="num">{r.signed || 0}</td><td className="num">{r.traded || 0}</td><td className="num">{r.spent || 0}</td>
    <td className="muted-text">{x.note[r.note] || r.note || ''}</td>
  </tr>;
}, (a, b) => a.x === b.x && a.r.status === b.r.status && a.r.note === b.r.note && a.r.signed === b.r.signed && a.r.traded === b.r.traded && a.r.spent === b.r.spent && a.r.name === b.r.name && a.r.role === b.r.role);

function CfTarget({ part, cf, running, many, accounts, form, x, t, msgText }) {
  const grp = useGroupedRows('cf-rows');
  const run = cf.run;
  const made = cf.made || 0;
  const goal = Number((!running && Number(form.goals?.[cf.targetId]) >= 1 && form.goals[cf.targetId]) || run?.config?.goal || form.goal) || 0;
  const pct = goal ? Math.min(100, Math.round(made / goal * 100)) : 0;
  const dur = h => (h >= 1 ? `${Math.floor(h)} ${x.hours} ${Math.round((h % 1) * 60)} ${x.mins}` : `${Math.round(h * 60)} ${x.mins}`);
  // 2026-12-17 (window froze): every row looked its name up in all accounts and every row was drawn
  // again each second; now names come from one map, rows are made again only when they change and a
  // row is drawn again only when its own values changed (CfRow)
  const names = useMemo(() => new Map(accounts.map(a => [a.id, a.name])), [accounts]);
  const name = id => names.get(id) || id;
  const accs = run?.accounts;
  const rows = useMemo(() => (accs ? Object.values(accs).map(r => ({ ...r, name: names.get(r.id) || r.id })) : []), [accs, names]);
  const targetRow = useMemo(() => rows.filter(r => r.role === 'target'), [rows]);
  const sideRows = useMemo(() => rows.filter(r => r.role !== 'target'), [rows]);
  const row = r => <CfRow key={r.id} r={r} x={x} sortValues={[r.name, r.role === 'target' ? x.acc.target : x.acc.side, x.st[r.status] || r.status, r.signed || 0, r.traded || 0, r.spent || 0, x.note[r.note] || r.note || '']} />;
  const stepText = run?.status === 'running' && run.step ? fill(x.step[run.step] || '', { t: run.stepParams?.at ? new Date(run.stepParams.at).toLocaleTimeString() : '' }) : '';

  const targetName = name(cf.targetId || run?.config?.targetId || '');
  // total time of this target's run, from the start to the end (user 2026-11-29)
  const [, tick] = useState(0);
  useEffect(() => { if (!running || part === 'table') return undefined; const id = setInterval(() => tick(n => n + 1), 1000); return () => clearInterval(id); }, [running, part]);
  const started = Date.parse(run?.startedAt || '');
  const ended = Date.parse(run?.finishedAt || '');
  const secs = Number.isFinite(started) ? Math.max(0, Math.round(((running || !Number.isFinite(ended) ? Date.now() : ended) - started) / 1000)) : null;
  const clock = n => `${String(Math.floor(n / 3600)).padStart(2, '0')}:${String(Math.floor(n / 60) % 60).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`;
  if (part === 'table') return rows.length > 0 ? <>{many && <h3 className="section-title">{targetName}</h3>}<div className="panel table-panel"><SortTable><thead><tr><th>{x.acc.account}</th><th>{x.acc.role}</th><th>{x.acc.status}</th><th>{x.acc.signed}</th><th>{x.acc.traded}</th><th>{x.acc.spent}</th><th>{x.acc.note}</th></tr></thead>
      <tbody>{targetRow.map(row)}{grp(sideRows, row, groupRowOf(7, g => <><td /><td /><td className="num">{sumOf(g, r => r.signed)}</td><td className="num">{sumOf(g, r => r.traded)}</td><td className="num">{sumOf(g, r => r.spent)}</td><td /></>))}</tbody></SortTable></div></> : null;
  return <>
    <div className="panel cf-progress">
      <div className="cf-progress-head">
        <span className={`pill ${run?.status === 'error' ? 'bad' : running ? 'ok' : 'muted'}`}><i />{x.status[running ? 'running' : run?.status || 'idle'] || run?.status}</span>
        <b>{many ? `${targetName} · ` : ''}{fill(x.progress, { made, goal })}</b>
        <span className="muted-text">{fill(x.onTarget, { n: cf.onTarget || 0 })} · {fill(x.onSides, { n: cf.onSides || 0 })}</span>
        {secs != null && <span className="cf-clock" title={x.clockHint}>⏱ {clock(secs)}</span>}
        {run?.ratePerHour ? <span className="muted-text">{fill(x.rate, { n: run.ratePerHour })}{run.etaHours != null ? ' · ' + fill(x.eta, { t: dur(run.etaHours) }) : ''}</span> : null}
      </div>
      <div className="cf-bar"><i style={{ width: `${pct}%` }} /></div>
      {stepText && <small className="muted-text">{stepText}</small>}
      {run?.status === 'error' && run.error && <span className="bad-text">{msgText ? msgText(t, run.error.code || 'cf.failed', { ...(run.error.params || {}), error: run.error.message }, run.error.message) : run.error.message}</span>}
    </div>

  </>;
}
