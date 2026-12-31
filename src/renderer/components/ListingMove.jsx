import React, { memo, useState } from 'react';
import { byAccountOrder } from './AccountGroups';
import { useWindowRows, PadRow } from './useWindowRows';
import { filOf } from '../i18n-fil';
import { isMatch } from '../edition';

// Match and Cards has no "Hedefte karta çevir" (user 2026-12-31)
const MODES = isMatch ? ['auto', 'manual'] : ['auto', 'manual', 'cards'];
const api = window.dreamteam;

// Pazar · İlanlar: the picked listings go to one account and are listed there at the same price
// (user 2026-12-17). The seller takes the listing back and gives the player by trade; "already own"
// copies on either side are parked and brought back (the usual "kadroda var" way).
const TEXT = {
  tr: {
    title: 'Seçilenleri hesaba taşı', target: 'Hedef hesap', pick: 'Hesap seç', auto: 'Otomatik', manual: 'Odaya ben gireceğim', cards: 'Hedefte karta çevir',
    hintCards: 'Seçili ilanlar pazardan geri alınır, takasla hedef hesaba verilir ve orada karta çevrilir (Make). Hedefte aynı oyuncu varsa "kadroda var" çözümü uygulanır, kendi kopyası geri gelir. Hedef, oyuncunun fiyatı kadar TK öder (takas kuralı). Takas olmazsa oyuncu satan hesapta eski fiyatla yeniden listelenir; takastan sonra karta çevrilemezse hedefin kadrosunda kalır.',
    room: '{seller} hesabı "{desc}" adlı şifresiz bir takas odası açtı · oyunda {target} hesabıyla bu odaya katıl, takası onayla, oyuncuları pazara sen koy (oda 10 dakikada bir yenilenir, en çok 30 dakika beklenir)',
    hintManual: 'Seçili ilanlar satan hesapta pazardan geri alınır (5\'erli), satan hesap Trade Center\'da hedef hesabın adıyla bir oda açar. Odaya hedef hesap katılınca oyuncular verilir; başka biri katılırsa oda kapatılıp yeniden açılır. Pazara koymayı sen yaparsın. 30 dakikada kimse gelmezse oyuncular satan hesapta eski fiyatla yeniden listelenir.', move: 'Taşı ({n})', stop: 'Durdur', pause: 'Duraklat', resume: 'Devam ettir', paused: 'Duraklatıldı · {done}/{total} · {target}', retry: 'Kalanları devam ettir ({n})', retryHint: 'Son taşımada bitmeyen (durdurulan, hata veren) oyuncular aynı ilanlarla yeniden denenir: aynı satan hesap, aynı oyuncu, aynı maaş. Artık pazarda olmayanlar atlanır.', running: '{done}/{total} · {target} hesabına taşınıyor',
    last: 'Son taşıma · {moved}/{total} oyuncu {target} hesabına', player: 'Oyuncu', from: 'Satan hesap', price: 'Fiyat', status: 'Durum', note: 'Not',
    hint: 'Seçili ilanlar pazardan geri alınır, takasla hedef hesaba verilir ve orada aynı fiyattan pazara konur. Hedefte aynı oyuncu varsa "kadroda var" çözümü uygulanır. Hedef, oyuncunun fiyatı kadar TK öder (takas kuralı).',
    st: { waitingTarget: 'Hedef hesabın odaya girmesi bekleniyor', waitingConfirm: 'Takası oyunda onayla', given: 'Verildi · pazara sen koy', queued: 'Sırada', same: 'Zaten hedefte', taking: 'Pazardan alınıyor', trading: 'Takas ediliyor', listing: 'Pazara konuyor', moved: 'Taşındı', carding: 'Karta çevriliyor', carded: 'Karta çevrildi', restored: 'Taşınamadı · eski hesapta yeniden listelendi', failed: 'Hata', stopped: 'Durduruldu' }
  },
  en: {
    title: 'Move the picked ones to an account', target: 'Target account', pick: 'Choose an account', auto: 'Automatic', manual: 'I join the room myself', cards: 'Make cards on the target',
    hintCards: 'The picked listings are taken off the market, given to the target account by trade and made into cards there (Make). If the target has the same player, the "already own" way is used and its own copy comes back. The target pays the player\'s price in TK (trade rule). A failed trade lists the player again on the seller at the old price; a player that cannot be made a card after the trade stays in the target\'s roster.',
    room: '{seller} opened a trade room "{desc}" without a password · join it in the game with {target}, accept the trade and list the players yourself (the room is renewed every 10 minutes, at most 30 minutes are waited)',
    hintManual: 'The picked listings are taken off the market on the seller (5 at a time) and the seller opens a Trade Center room named after the target. When the target joins, the players are given; somebody else joins → the room is closed and opened again. You list them yourself. Nobody in 30 minutes → the players are listed again on the seller at the old price.', move: 'Move ({n})', stop: 'Stop', pause: 'Pause', resume: 'Continue', paused: 'Paused · {done}/{total} · {target}', retry: 'Continue the rest ({n})', retryHint: 'The players the last move did not finish (stopped, failed) are tried again with the same listings: the same seller, the same player, the same salary. Those no longer on the market are skipped.', running: '{done}/{total} · moving to {target}',
    last: 'Last move · {moved}/{total} player(s) to {target}', player: 'Player', from: 'Seller', price: 'Price', status: 'Status', note: 'Note',
    hint: 'The picked listings are taken off the market, given to the target account by trade and listed there at the same price. If the target has the same player, the "already own" way is used. The target pays the player\'s price in TK (trade rule).',
    st: { waitingTarget: 'Waiting for the target to join the room', waitingConfirm: 'Confirm the trade in the game', given: 'Given · list it yourself', queued: 'Queued', same: 'Already on the target', taking: 'Taking it off the market', trading: 'Trading', listing: 'Listing', moved: 'Moved', carding: 'Making the card', carded: 'Made a card', restored: 'Not moved · listed again on the seller', failed: 'Error', stopped: 'Stopped' }
  },
  get fil() { return filOf(this.en); }
};
const TONE = { given: 'ok', waitingTarget: 'warn', waitingConfirm: 'warn', moved: 'ok', carded: 'ok', carding: 'warn', same: 'muted', queued: 'muted', taking: 'warn', trading: 'warn', listing: 'warn', restored: 'bad', failed: 'bad', stopped: 'muted' };

// one row; drawn again only when its status or note changes (a run can hold 1000+ rows)
const MoveRow = memo(function MoveRow({ i, x }) {
  return <tr><td><b>{i.name}</b></td><td>{i.source}</td><td>{i.price} {i.currency}</td><td><span className={`pill ${TONE[i.status] || 'muted'}`}><i />{x.st[i.status] || i.status}</span></td><td className="muted-text" title={i.error || ''}>{i.error || ''}</td></tr>;
}, (a, b) => a.x === b.x && a.i.status === b.i.status && a.i.error === b.i.error && a.i.name === b.i.name);
const fill = (s, p = {}) => String(s).replace(/\{(\w+)\}/g, (_, k) => p[k] ?? '');

export default function ListingMove({ t, state, chosen, busy, toast, onDone }) {
  const x = TEXT[t.lang] || TEXT.en;
  const lm = state.listingMove || {};
  const [targetId, setTargetId] = useState('');
  const [mode, setMode] = useState(() => { try { const m = localStorage.getItem('market.moveMode'); return MODES.includes(m) ? m : 'auto'; } catch { return 'auto'; } });
  const pickMode = m => { setMode(m); try { localStorage.setItem('market.moveMode', m); } catch {} };
  const run = lm.run;
  const rep = run || lm.lastReport;
  const items = rep?.items || [];
  const win = useWindowRows(items.length, 38);
  const done = items.filter(i => !['queued', 'taking', 'trading', 'listing', 'carding', 'waitingTarget', 'waitingConfirm'].includes(i.status)).length;
  const moved = items.filter(i => ['moved', 'given', 'carded'].includes(i.status)).length;
  const accounts = byAccountOrder(state.accounts || []);
  const go = () => api.market.move(chosen.map(r => r.ticketId), targetId, mode).then(() => onDone?.()).catch(e => toast(e.message, 'error'));
  return <div className="panel listing-move">
    <div className="lm-head">
      <b>{x.title}</b>
      <select value={targetId} disabled={busy || lm.running} onChange={e => setTargetId(e.target.value)} aria-label={x.target}>
        <option value="">{x.pick}</option>
        {accounts.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
      </select>
      <div className="currency-toggle">{MODES.map(m => <button type="button" key={m} className={mode === m ? 'on' : ''} disabled={busy || lm.running} onClick={() => pickMode(m)}>{x[m]}</button>)}</div>
      {lm.running ? <>
          {lm.paused ? <button className="btn primary" onClick={() => api.market.moveResume().catch(e => toast(e.message, 'error'))}>{x.resume}</button>
            : <button className="btn" onClick={() => api.market.movePause().catch(e => toast(e.message, 'error'))}>{x.pause}</button>}
          <button className="btn danger-soft" onClick={() => api.market.moveStop().catch(e => toast(e.message, 'error'))}>{x.stop}</button>
        </>
        : <>
          <button className="btn primary" disabled={busy || !targetId || !chosen.length} onClick={go}>{fill(x.move, { n: chosen.length })}</button>
          {lm.left > 0 && <button className="btn" disabled={busy} title={x.retryHint} onClick={() => api.market.moveRetry().then(() => onDone?.()).catch(e => toast(e.message, 'error'))}>{fill(x.retry, { n: lm.left })}</button>}
        </>}
      {rep && <span className={`pill ${run ? 'warn' : moved === items.length ? 'ok' : 'bad'}`}><i />{run ? fill(lm.paused ? x.paused : x.running, { done, total: items.length, target: rep.target }) : fill(x.last, { moved, total: items.length, target: rep.target })}</span>}
    </div>
    <small className="muted-text">{mode === 'manual' ? x.hintManual : mode === 'cards' ? x.hintCards : x.hint}</small>
    {run?.room && <div className="pill warn lm-room"><i />{fill(x.room, { seller: run.room.seller, desc: run.room.description, target: run.target })}</div>}
    {items.length > 0 && <div ref={win.ref} className="table-panel lm-table"><table><thead><tr><th>{x.player}</th><th>{x.from}</th><th>{x.price}</th><th>{x.status}</th><th>{x.note}</th></tr></thead>
      <tbody><PadRow height={win.top} cols={5} />{items.slice(win.first, win.last).map(i => <MoveRow key={i.ticketId} i={i} x={x} />)}<PadRow height={win.bottom} cols={5} /></tbody></table></div>}
  </div>;
}
