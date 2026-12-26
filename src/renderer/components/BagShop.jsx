import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import SortTable from './SortTable';
import { filOf } from '../i18n-fil';
import { useGroupedRows, groupRowOf } from './AccountGroups';

// Çanta → Mağazalar (user 2026-12-23): every account's points in the PVP, Guild and Go-up shops, and
// buying EXCLUSIVE (player-only) equipment there on many accounts at once. The prices come from the
// game and stay on top; the account's first five are on top of the player list ("on the roster"),
// the X player marked. Accounts whose points do not reach a piece are in a table of their own.
const api = window.dreamteam;
const fill = (s, p = {}) => String(s).replace(/\{(\w+)\}/g, (_, k) => p[k] ?? '');
const num = v => (v == null ? '—' : Number(v).toLocaleString());
const GEAR = ['JERSEY', 'PANTS', 'SLEEVES', 'HEADBAND', 'SHOES'];
const SHOPS = ['pvp', 'guild', 'goup'];
const X_PICK = '__x';

const TEXT = {
  tr: {
    read: 'Mağazaları ve puanları oku', reading: 'Okunuyor…', notRead: 'Henüz okunmadı. "Mağazaları ve puanları oku"ya bas.',
    prices: 'Exclusive fiyatları (oyundan)', readAt: 'okundu {time}', othersAt: '{n} parça {p}',
    shop: { pvp: 'PVP', guild: 'Lonca', goup: 'Go-up' }, unit: { pvp: 'madalya', guild: 'MP', goup: 'puan' },
    piece: { JERSEY: 'Forma', PANTS: 'Şort', SLEEVES: 'Kolluk', HEADBAND: 'Saç bandı', SHOES: 'Ayakkabı' },
    pieces: 'Parçalar', shops: 'Mağazalar', allShops: 'Hepsi', allowOwned: 'Çantada olan parçayı da al',
    bulkPlayer: 'Oyuncu', xPick: 'Otomatik (yarım set → X → en yüksek rating)', guildOnly: 'Sadece lonca hesaplarını seç', shortPill: 'puan yetmiyor', inFive: 'Seçili hesapların ilk 5\'inde', others: 'Diğer oyuncular',
    onRoster: 'kadroda var', onRosterN: 'kadroda var · {n} hesap', notOnRoster: 'kadroda yok', apply: 'Seçilenlere uygula ({n})',
    selectAll: 'Tümünü seç', clear: 'Seçimi kaldır', account: 'Hesap', player: 'Oyuncu', plan: 'Alınacaklar', result: 'Sonuç',
    noPlayer: 'seçilmedi', noExcl: 'mağazada seti yok', setIn: 'mağazada seti var · hesapta {n}/5', firstFive: 'İlk 5 (kadroda var)', noAlliance: 'loncası yok',
    owned: 'çantada var', equipped: 'giyili', none: 'bu mağazalarda yok',
    have: 'Sahip olunan', haveHint: '✓ oyuncunun üstünde (giyili) · 🎒 çantada, giyili değil · — eksik (alınacaklara önerilir)', haveN: '{n}/5 sahip', st: { equipped: 'giyili', bag: 'çantada', missing: 'eksik' },
    buy: 'Seçilenlerde satın al ({n} hesap · {c} parça)', buying: 'Alınıyor {done}/{total}', stop: 'Durdur',
    ask: '{n} hesapta {c} exclusive parça alınacak: {spend}. Puanlar geri gelmez. Devam edilsin mi?', yes: 'Evet, satın al', cancel: 'Vazgeç',
    done: '{b} parça alındı', fail: '{f} parça alınamadı',
    shortTitle: 'Puanı yetmeyen hesaplar ({n})', shortHint: 'Seçilen parçaların hiçbirine puanı yetmeyenler; her mağazada puan / fiyat ve eksik.', closest: 'En yakın',
    missing: '{m} eksik',
    how: [
      'Oku: üç mağazanın exclusive (oyuncuya özel) ekipmanları ve fiyatları, her hesabın PVP madalyası, Go-up puanı, ilk 5\'i ve çantasındaki exclusive parçalar oturum açmadan okunur. Lonca puanları (MP) Lonca sayfasındaki gibi her loncadan tek okumayla gelir; loncası olmayan hesap Lonca mağazasından alamaz.',
      'Fiyatlar en üstte sabit durur ve her okumada oyundan gelir (oyun değiştirirse burası da değişir).',
      'Parçaları (Forma, Şort, Kolluk, Saç bandı, Ayakkabı) ve mağazaları seç. Birden çok mağaza seçiliyse her parça bir kez, puanı yeten mağazadan alınır: hesabın bütün mağazalarındaki puan aynı anda kullanılır.',
      'Her hesabın oyuncusu otomatik seçilir: önce seti yarım kalmış oyuncu (exclusive parçalarından bazıları hesapta var, hepsi yok; ilk 5\'tekiler önce, sonra parçası çok olan), yoksa X oyuncusu (mağazalarda seti varsa), o da yoksa ilk 5\'te mağazada seti olan en yüksek ratingli oyuncu. İstersen değiştirebilirsin. Oyuncu hücresine basınca listenin üstünde hesabın ilk 5\'i "kadroda var" diye (X işaretli) görünür, altında diğer oyuncular. Toplu seçim için üstteki Oyuncu kutusundan seçip "Seçilenlere uygula"ya bas. İlk 5\'te olmayan oyuncu seçilirse satırda "kadroda yok" uyarısı çıkar.',
      'Sahip olunan sütunu seçili oyuncunun beş exclusive parçasını gösterir: ✓ oyuncunun üstünde (giyili), 🎒 çantada ama giyili değil, — eksik. Oyuncu listesinde her oyuncunun yanında kaç parçasının olduğu yazar. Alınacaklar yalnızca eksik parçalardan önerilir: giyili ya da çantada olan parça atlanır ("Çantada olan parçayı da al" açılmadıkça), böylece aynı parça iki kez alınmaz.',
      'Seçili hesapların hepsinde aynı anda alınır; bir hesapta alımlar arasında oyunun bekleme süresine uyulur (PVP 2,6 sn, Lonca 3,6 sn, Go-up 5,6 sn). Bittikten sonra puanlar yeniden okunur. Aktivite\'ye başlangıç ve tek bir özet satırı düşer; alınamayan her parça hata olarak yazılır.',
      'Puanı seçilen parçaların hiçbirine yetmeyen hesap tabloda kalır ("puan yetmiyor" yazar) ve alttaki açılır kapanır tabloda da görünür: her mağazada puan / fiyat ve ne kadar eksik olduğu. "Sadece lonca hesaplarını seç" loncası olan bütün hesapları seçer.'
    ]
  },
  en: {
    read: 'Read shops and points', reading: 'Reading…', notRead: 'Not read yet. Press "Read shops and points".',
    prices: 'Exclusive prices (from the game)', readAt: 'read {time}', othersAt: '{n} piece(s) {p}',
    shop: { pvp: 'PVP', guild: 'Guild', goup: 'Go-up' }, unit: { pvp: 'medals', guild: 'MP', goup: 'points' },
    piece: { JERSEY: 'Jersey', PANTS: 'Pants', SLEEVES: 'Sleeves', HEADBAND: 'Headband', SHOES: 'Shoes' },
    pieces: 'Pieces', shops: 'Shops', allShops: 'All', allowOwned: 'Buy pieces already in the bag too',
    bulkPlayer: 'Player', xPick: 'Automatic (half set → X → highest rating)', guildOnly: 'Select alliance accounts only', shortPill: 'not enough points', inFive: 'In the first five of the selected accounts', others: 'Other players',
    onRoster: 'on the roster', onRosterN: 'on the roster · {n} accounts', notOnRoster: 'not on the roster', apply: 'Apply to selected ({n})',
    selectAll: 'Select all', clear: 'Clear selection', account: 'Account', player: 'Player', plan: 'To buy', result: 'Result',
    noPlayer: 'not chosen', noExcl: 'no set in the shops', setIn: 'set in the shops · {n}/5 on the account', firstFive: 'First five (on the roster)', noAlliance: 'no alliance',
    owned: 'in the bag', equipped: 'equipped', none: 'not in these shops',
    have: 'Owned', haveHint: '✓ on the player (equipped) · 🎒 in the bag, not equipped · — missing (suggested to buy)', haveN: '{n}/5 owned', st: { equipped: 'equipped', bag: 'in the bag', missing: 'missing' },
    buy: 'Buy on selected ({n} accounts · {c} pieces)', buying: 'Buying {done}/{total}', stop: 'Stop',
    ask: '{c} exclusive piece(s) will be bought on {n} account(s): {spend}. Points do not come back. Go on?', yes: 'Yes, buy', cancel: 'Cancel',
    done: '{b} piece(s) bought', fail: '{f} piece(s) could not be bought',
    shortTitle: 'Accounts without enough points ({n})', shortHint: 'Their points reach none of the chosen pieces; points / price in each shop and what is missing.', closest: 'Closest',
    missing: '{m} missing',
    how: [
      'Read: the exclusive (player-only) equipment of the three shops and its prices, every account\'s PVP medals, Go-up points, first five and the exclusive pieces in its bag are read without signing in. Guild points (MP) come from one read per alliance, as on the Alliance page; an account without an alliance cannot buy in the Guild shop.',
      'The prices stay on top and come from the game at every read (if the game changes them, they change here too).',
      'Choose the pieces (Jersey, Pants, Sleeves, Headband, Shoes) and the shops. With several shops each piece is bought once, from a shop whose points cover it: the points of all the account\'s shops are used at once.',
      'Each account\'s player is chosen automatically: first a player whose set is half done (the account has some of his exclusive pieces, not all; first-five players first, then the one with more pieces), else its X player (when the shops have his set), else the highest rated first-five player whose set is in the shops. You can change it. Click the player cell: the account\'s first five are on top of the list as "on the roster" (the X player marked), the other players below. To choose for many accounts pick in the Player box on top and press "Apply to selected". A player who is not in the first five gets a "not on the roster" warning on the row.',
      'The Owned column shows the chosen player\'s five exclusive pieces: ✓ on the player (equipped), 🎒 in the bag but not equipped, — missing. The player list shows next to each player how many of his pieces the account has. To buy suggests only the missing pieces: a piece equipped or in the bag is skipped (unless "Buy pieces already in the bag too" is on), so the same piece is never bought twice.',
      'All selected accounts buy at the same time; on one account the buys keep the game\'s waiting time (PVP 2.6 s, Guild 3.6 s, Go-up 5.6 s). The points are read again after. Activity gets a start line and one summary line; every piece that could not be bought is written as an error.',
      'An account whose points reach none of the chosen pieces stays in the table ("not enough points") and is also in the folding table below: points / price in each shop and how much is missing. "Select alliance accounts only" selects every account that has an alliance.'
    ]
  },
  get fil() { return filOf(this.en); }
};

const lower = s => String(s || '').trim().toLowerCase();
// the catalog player of a roster player: by id, else by name
// the account's exclusive pieces of one catalog player: type -> 'equipped' | 'bag'
function haveOf(row, p) {
  const out = {};
  if (!p) return out;
  const ids = new Set((p.ids || [p.id]).map(String));
  for (const o of row?.owned || []) if ((o.playerIds || []).some(id => ids.has(String(id)))) out[o.type] = out[o.type] === 'equipped' || o.equipped ? 'equipped' : 'bag';
  return out;
}
const HAVE_MARK = { equipped: '✓', bag: '🎒', missing: '—' };
const HAVE_TONE = { equipped: 'ok', bag: 'info', missing: 'muted' };
// X first, then the letter (S > A > B …) with its + / -, then offense + defense
const RATE = r => { const m = String(r || '').trim().toUpperCase().match(/^([A-Z])([+-]?)/); if (!m) return 0; if (m[1] === 'X') return 1000; return (26 - (m[1] === 'S' ? 0 : m[1].charCodeAt(0) - 64)) * 3 + (m[2] === '+' ? 2 : m[2] === '-' ? 0 : 1); };
// the page's first pick (user 2026-12-27): a player whose set is half done, else the X player, else
// the highest rated first-five player whose set is in the shops
function autoPick(row, players) {
  if (!row) return null;
  const five = (row.starters || []).map(s => ({ s, p: catalogOf(players, s) })).filter(f => f.p);
  const inFive = new Set(five.map(f => f.p.id));
  const half = players.map(p => ({ p, n: Object.keys(haveOf(row, p)).length })).filter(h => h.n > 0 && h.n < GEAR.length)
    .sort((a, b) => (inFive.has(b.p.id) - inFive.has(a.p.id)) || (b.n - a.n));
  if (half.length) return half[0].p.id;
  const x = five.find(f => f.s.x);
  if (x) return x.p.id;
  const best = five.sort((a, b) => (RATE(b.s.rating) - RATE(a.s.rating)) || ((b.s.power || 0) - (a.s.power || 0)))[0];
  return best ? best.p.id : null;
}
function catalogOf(players, starter) {
  return players.find(p => (p.ids || [p.id]).includes(starter.id)) || players.find(p => lower(p.name) === lower(starter.name)) || null;
}

const Row = memo(function Row({ a, row, on, onToggle, playerId, players, plan, res, x, editing, onEdit, onPick, short }) {
  const starters = row?.starters || [];
  const five = starters.map(s => ({ s, p: catalogOf(players, s) }));
  const chosen = players.find(p => p.id === playerId) || null;
  const inFive = chosen && five.some(f => f.p?.id === chosen.id);
  const isX = chosen && five.some(f => f.p?.id === chosen.id && f.s.x);
  const have = chosen ? haveOf(row, chosen) : null;
  const nOf = p => Object.keys(haveOf(row, p)).length;
  return <tr className={on ? 'selected-row-soft' : ''}>
    <td className="select-col"><input type="checkbox" checked={on} onChange={() => onToggle(a.id)} aria-label={a.name} /></td>
    <td><b>{a.name}</b></td>
    {SHOPS.map(s => <td key={s} className="num">{s === 'guild' && row && !row.alliance ? <span className="muted-text" title={x.noAlliance}>—</span> : num(row?.[s])}</td>)}
    <td title={starters.map(s => `${s.name}${s.x ? ' (X)' : ''}`).join(', ')}>
      {editing ? <select autoFocus value={playerId || ''} onChange={e => onPick(a.id, e.target.value || null)} onBlur={() => onEdit(null)}>
        <option value="">{x.noPlayer}</option>
        <optgroup label={x.firstFive}>{five.map(({ s, p }) => <option key={s.id} value={p?.id || ''} disabled={!p}>{s.name}{s.x ? ' · X' : ''} · {p ? fill(x.setIn, { n: nOf(p) }) : x.noExcl}</option>)}</optgroup>
        <optgroup label={x.others}>{players.filter(p => !five.some(f => f.p?.id === p.id)).map(p => { const n = nOf(p); return <option key={p.id} value={p.id}>{p.name}{n ? ` · ${fill(x.haveN, { n })}` : ''}</option>; })}</optgroup>
      </select> : <button className="link-btn" onClick={() => onEdit(a.id)}>{chosen ? chosen.name : <span className="muted-text">{x.noPlayer}</span>}</button>}
      {chosen && isX && <> <span className="pill info">X</span></>}
      {chosen && (inFive ? <> <span className="pill ok">{x.onRoster}</span></> : <> <span className="pill warn">{x.notOnRoster}</span></>)}
    </td>
    <td title={x.haveHint}>{have ? GEAR.map(g => { const st = have[g] || 'missing'; return <span key={g} className={`pill ${HAVE_TONE[st]}`} style={{ marginRight: 3 }} title={`${x.piece[g]}: ${x.st[st]}`}>{x.piece[g]} {HAVE_MARK[st]}</span>; }) : null}</td>
    <td>{short && <span className="pill warn" style={{ marginRight: 4 }}>{x.shortPill}</span>}{(plan?.buys || []).map(b => <span key={b.type} className="pill muted" style={{ marginRight: 4 }}>{x.piece[b.type]} · {x.shop[b.shop]}</span>)}
      {(plan?.skipped || []).filter(k => k.why !== 'points').map(k => <span key={k.type} className="muted-text" style={{ marginRight: 6 }}>{x.piece[k.type]}: {k.why === 'owned' ? x.owned : k.why === 'equipped' ? x.equipped : x.none}</span>)}
      {!short && (plan?.skipped || []).some(k => k.why === 'points') && plan.buys.length > 0 && <span className="muted-text">+{plan.skipped.filter(k => k.why === 'points').length} ✕</span>}
    </td>
    <td>{res ? <>{res.bought?.length ? <span className="pill ok">{res.bought.length} ✓</span> : null} {res.failed?.length ? <span className="pill bad" title={res.failed.map(f => `${x.piece[f.type]} · ${x.shop[f.shop]}: ${f.error}`).join('\n')}>{res.failed.length} ✕</span> : null} {res.error && !res.failed?.length ? <span className="pill bad" title={res.error}>✕</span> : null}</> : null}</td>
  </tr>;
});

export default function ShopTab({ state, t, toast }) {
  const x = TEXT[t.lang] || TEXT.en;
  const sh = state.shop || {};
  const cat = sh.catalog;
  const players = cat?.players || [];
  const rows = sh.rows || {};
  const job = sh.job;
  const accounts = useMemo(() => (state.accounts || []).filter(a => !a.signupPending), [state.accounts]);
  const grp = useGroupedRows('bag-shop');
  const grpShort = useGroupedRows('bag-shop-short');
  const [sel, setSel] = useState(() => new Set());
  const [types, setTypes] = useState(() => new Set(GEAR));
  const [shops, setShops] = useState(() => new Set(SHOPS));
  const [allowOwned, setAllowOwned] = useState(false);
  const [pick, setPick] = useState({}); // accountId -> playerId (null = none); missing = X player
  const [bulk, setBulk] = useState(X_PICK);
  const [editing, setEditing] = useState(null);
  const [plans, setPlans] = useState({});
  const [ask, setAsk] = useState(false);
  const [shortOpen, setShortOpen] = useState(() => { try { return localStorage.getItem('bag.shop.short') === '1'; } catch { return false; } });

  // the automatic player of each account (half set → X → highest rating)
  const autoOf = useMemo(() => { const m = {}; for (const [id, r] of Object.entries(rows)) m[id] = autoPick(r, players); return m; }, [rows, players]);
  const playerOf = id => (id in pick ? pick[id] : autoOf[id] || null);
  const orders = useMemo(() => accounts.filter(a => rows[a.id] && !rows[a.id].error).map(a => ({ accountId: a.id, playerId: playerOf(a.id), types: GEAR.filter(g => types.has(g)), shops: SHOPS.filter(s => shops.has(s)), allowOwned })).filter(o => o.playerId),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [accounts, rows, pick, types, shops, allowOwned, cat?.at, autoOf]);
  useEffect(() => {
    if (!api.shop || !cat) return undefined;
    const tm = setTimeout(() => api.shop.plans(orders).then(setPlans).catch(() => {}), 150);
    return () => clearTimeout(tm);
  }, [orders, cat]);

  const short = id => { const p = plans[id]; return Boolean(p && !p.buys.length && p.skipped.some(k => k.why === 'points')); };
  const mainList = accounts;
  const shortList = accounts.filter(a => short(a.id));
  const onPick = useCallback((id, v) => { setPick(p => ({ ...p, [id]: v })); setEditing(null); }, []);
  const toggle = useCallback(id => setSel(s => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; }), []);
  const allOn = mainList.length > 0 && mainList.every(a => sel.has(a.id));
  const ready = mainList.filter(a => sel.has(a.id) && plans[a.id]?.buys?.length);
  const pieces = ready.reduce((n, a) => n + plans[a.id].buys.length, 0);
  const spend = () => SHOPS.map(s => { const v = ready.reduce((n, a) => n + plans[a.id].buys.filter(b => b.shop === s).reduce((m, b) => m + b.price, 0), 0); return v ? `${x.shop[s]} ${num(v)} ${x.unit[s]}` : null; }).filter(Boolean).join(' · ');

  // the bulk player box: the first fives of the selected accounts on top, with how many have him
  const fiveCount = useMemo(() => {
    const m = new Map();
    for (const id of sel) for (const s of rows[id]?.starters || []) { const p = catalogOf(players, s); if (p) m.set(p.id, (m.get(p.id) || 0) + 1); }
    return m;
  }, [sel, rows, players]);
  const applyBulk = () => setPick(p => { const n = { ...p }; for (const id of sel) { if (bulk === X_PICK) delete n[id]; else n[id] = bulk; } return n; });

  const read = () => api.shop.read().catch(e => toast(e.message, 'error'));
  const buy = async () => {
    setAsk(false);
    try {
      const r = await api.shop.buy(orders.filter(o => ready.some(a => a.id === o.accountId)));
      if (r?.job?.bought) toast(fill(x.done, { b: r.job.bought }), 'success');
      if (r?.job?.failed) toast(fill(x.fail, { f: r.job.failed }), 'error');
    } catch (e) { toast(e.message, 'error'); }
  };
  const setOf = (set, fn) => v => fn(s => { const n = new Set(s); n.has(v) ? n.delete(v) : n.add(v); return n; });
  const time = cat?.at ? new Date(cat.at).toLocaleTimeString() : null;

  return <>
    {ask && <div className="modal-backdrop" onClick={() => setAsk(false)}><div className="modal" style={{ maxWidth: 520 }} onClick={e => e.stopPropagation()}>
      <p>{fill(x.ask, { n: ready.length, c: pieces, spend: spend() })}</p>
      <div className="modal-actions"><button className="btn ghost" onClick={() => setAsk(false)}>{x.cancel}</button><button className="btn primary" autoFocus onClick={buy}>{x.yes}</button></div>
    </div></div>}
    <div className="panel pg-bar" style={{ position: 'sticky', top: 0, zIndex: 3 }}>
      <b>{x.prices}:</b>
      {cat ? SHOPS.map(s => cat.shops?.[s] && <span key={s} className="pill info">{x.shop[s]} · {num(cat.shops[s].price)} {x.unit[s]}{(cat.shops[s].others || []).map(o => ` (${fill(x.othersAt, { n: o.count, p: num(o.price) })})`).join('')}</span>) : <span className="muted-text">{x.notRead}</span>}
      {time && <span className="muted-text">{fill(x.readAt, { time })}</span>}
      <span className="sp" />
      <button className="btn ghost" disabled={sh.reading || job?.running} onClick={read}>{sh.reading ? x.reading : x.read}</button>
    </div>
    <div className="panel pg-bar">
      <b>{x.pieces}:</b>{GEAR.map(g => <label key={g} style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}><input type="checkbox" checked={types.has(g)} onChange={() => setOf(types, setTypes)(g)} />{x.piece[g]}</label>)}
      <span style={{ width: 12 }} />
      <b>{x.shops}:</b>{SHOPS.map(s => <label key={s} style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}><input type="checkbox" checked={shops.has(s)} onChange={() => setOf(shops, setShops)(s)} />{x.shop[s]}</label>)}
      <button className="chip" onClick={() => setShops(new Set(SHOPS))}>{x.allShops}</button>
      <label style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}><input type="checkbox" checked={allowOwned} onChange={e => setAllowOwned(e.target.checked)} />{x.allowOwned}</label>
    </div>
    <div className="panel pg-bar">
      <button className="chip" onClick={() => setSel(allOn ? new Set() : new Set(mainList.map(a => a.id)))}>{allOn ? x.clear : x.selectAll}</button>
      <button className="chip" disabled={!mainList.some(a => rows[a.id]?.alliance)} onClick={() => setSel(new Set(mainList.filter(a => rows[a.id]?.alliance).map(a => a.id)))}>{x.guildOnly}</button>
      <b>{x.bulkPlayer}:</b>
      <select value={bulk} onChange={e => setBulk(e.target.value)}>
        <option value={X_PICK}>{x.xPick}</option>
        {fiveCount.size > 0 && <optgroup label={x.inFive}>{players.filter(p => fiveCount.has(p.id)).sort((p, q) => fiveCount.get(q.id) - fiveCount.get(p.id)).map(p => <option key={p.id} value={p.id}>{p.name} · {fill(x.onRosterN, { n: fiveCount.get(p.id) })}</option>)}</optgroup>}
        <optgroup label={x.others}>{players.filter(p => !fiveCount.has(p.id)).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</optgroup>
      </select>
      <button className="btn ghost" disabled={!sel.size} onClick={applyBulk}>{fill(x.apply, { n: sel.size })}</button>
      <span className="sp" />
      {job?.running ? <><span className="muted-text">{fill(x.buying, job)}</span><button className="btn ghost" onClick={() => api.shop.stop()}>{x.stop}</button></>
        : <button className="btn primary" disabled={!pieces || sh.reading} onClick={() => setAsk(true)}>{fill(x.buy, { n: ready.length, c: pieces })}</button>}
    </div>
    <div className="panel table-panel dp-table"><SortTable>
      <thead><tr><th className="select-col"><input type="checkbox" checked={allOn} onChange={() => setSel(allOn ? new Set() : new Set(mainList.map(a => a.id)))} aria-label={x.selectAll} /></th><th>{x.account}</th>{SHOPS.map(s => <th key={s}>{x.shop[s]}</th>)}<th>{x.player}</th><th title={x.haveHint}>{x.have}</th><th>{x.plan}</th><th>{x.result}</th></tr></thead>
      <tbody>{grp(mainList, a => <Row key={a.id} a={a} row={rows[a.id]} on={sel.has(a.id)} onToggle={toggle} playerId={playerOf(a.id)} players={players} plan={plans[a.id]} short={short(a.id)} res={sh.results?.[a.id]} x={x} editing={editing === a.id} onEdit={setEditing} onPick={onPick} />,
        (g, { open, toggle: tg }) => {
          const gi = g.accounts.map(a => a.id);
          const on = gi.filter(id => sel.has(id)).length;
          return <tr key={g.key} className="grp-row">
            <td className="select-col"><input type="checkbox" checked={on === gi.length} ref={el => { if (el) el.indeterminate = on > 0 && on < gi.length; }} onChange={() => setSel(s => { const n = new Set(s); for (const id of gi) on === gi.length ? n.delete(id) : n.add(id); return n; })} aria-label={g.label} /></td>
            <td className="grp-name" onClick={tg}><i className="grp-arrow">{open ? '▾' : '▸'}</i><b>{g.label}</b> <small className="muted-text">{on}/{gi.length}</small></td>
            {SHOPS.map(s => <td key={s} className="num">{num(gi.reduce((n, id) => n + (Number(rows[id]?.[s]) || 0), 0))}</td>)}
            <td /><td /><td className="muted-text">{gi.reduce((n, id) => n + (plans[id]?.buys?.length || 0), 0) || ''}</td><td />
          </tr>;
        })}</tbody>
    </SortTable></div>
    {shortList.length > 0 && <details className="panel" open={shortOpen} onToggle={e => { setShortOpen(e.target.open); try { localStorage.setItem('bag.shop.short', e.target.open ? '1' : '0'); } catch {} }}>
      <summary><b>{fill(x.shortTitle, { n: shortList.length })}</b> <span className="muted-text">{x.shortHint}</span></summary>
      {shortOpen && <div className="table-panel dp-table"><SortTable>
        <thead><tr><th>{x.account}</th><th>{x.player}</th>{SHOPS.filter(s => shops.has(s)).map(s => <th key={s}>{x.shop[s]}</th>)}<th>{x.closest}</th></tr></thead>
        <tbody>{grpShort(shortList, a => {
          const r = rows[a.id] || {};
          const need = s => cat?.shops?.[s]?.price || 0;
          const pct = Math.max(0, ...SHOPS.filter(s => shops.has(s) && need(s) && r[s] != null && (s !== 'guild' || r.alliance)).map(s => Math.min(100, Math.floor(100 * r[s] / need(s)))));
          return <tr key={a.id}><td><b>{a.name}</b></td><td>{players.find(p => p.id === playerOf(a.id))?.name || '—'}</td>
            {SHOPS.filter(s => shops.has(s)).map(s => <td key={s} className="num">{s === 'guild' && !r.alliance ? <span className="muted-text">{x.noAlliance}</span> : <>{num(r[s])} / {num(need(s))} <small className="muted-text">{fill(x.missing, { m: num(Math.max(0, need(s) - (Number(r[s]) || 0))) })}</small></>}</td>)}
            <td className="num">%{pct}</td></tr>;
        }, groupRowOf(3 + SHOPS.filter(s => shops.has(s)).length))}</tbody>
      </SortTable></div>}
    </details>}
    <details className="panel pvp-how"><summary>{t.lang === 'tr' ? 'Nasıl çalışır?' : 'How does it work?'}</summary><ul>{x.how.map(l => <li key={l}>{l}</li>)}</ul></details>
  </>;
}
