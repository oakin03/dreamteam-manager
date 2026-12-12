// Kartlar page: Takımlar, Oyuncu Listesi, Sentez, Aktive Et. One component for both builds: the
// full app (App.jsx) and the Kartlar edition (CardsApp.jsx, which adds its own header buttons via
// `extraActions`). The page's texts live here, so the Kartlar edition ships nothing of App.jsx.
import React, { useEffect, useMemo, useState } from 'react';
import SortTable from './SortTable';
import InjuryMark from './InjuryMark';
import SynthesisTab from './SynthesisTab';
import ActivateTab from './ActivateTab';
import { gradeToneClass } from './RatingBadge';
import { filOf } from '../i18n-fil';
import { Icon, Modal, StarValue, RoleBadge, MultiSelectFilter, filterPasses, ProgressValue, fmtNumber, fmtTime, roleStyle, ROLE_COLOR_PALETTE, GRADE_ORDER, gradeRank } from './ui';

const TEXT = {
  tr: {
    lang: 'tr',
    addRole: 'Rol Ekle',
    addRoleSelected: 'Rolü Ekle',
    all: 'Tümü',
    bulkRole: 'Toplu Rol',
    cardActivateTab: 'Aktive Et',
    cardCount: 'Kart Sayısı',
    cardPlayersTab: 'Oyuncu Listesi',
    cardScanLater: 'Ana hesabı seçip Yenile ile Star Cards verisini tara.',
    cardSynthesisTab: 'Sentez',
    cardTeamsTab: 'Takımlar',
    cards: 'Kartlar',
    cardsEmpty: 'Kart verisi yok.',
    clearSelection: 'Seçimi Temizle',
    deselectVisible: 'Görünen Seçimi Kaldır',
    filterRatings: 'Rating',
    filterRoles: 'Rol',
    filterStars: 'Yıldız',
    filterTeams: 'Takım',
    hiddenLastSeen: 'Son görülme',
    hiddenNoCard: 'Kart kaydı yok',
    hiddenReadyN: '{n} aktifleştirilebilir gizli',
    teamModeNext: 'Bir üst seviye', teamModeTarget: 'Hedef yıldız', teamModeHint: 'Bir üst seviye: takımın en düşük yıldızındaki oyuncular. Hedef yıldız: seçilen yıldızın altındaki bütün oyuncular ve o yıldız için kart durumu (ör. 4/16).',
    teamViewFirst: 'İlk 3 (tıkla: hepsi)', teamViewAll: 'Hepsi', teamViewHint: 'İlk 3: kartta 3 oyuncu görünür, takıma tıklayınca hepsi açılır. Hepsi: her kartta bütün oyuncular.',
    teamDone: 'Hedefe ulaştı', teamMissing: '{n} eksik', teamMore: '+{n} oyuncu · tıkla',
    hiddenRoledHint: 'Bu oyuncular son kart taramasında görünmedi (kart yok ya da eski kayıt), ama rolleri hâlâ geçerli: Auto Trade onlara rollerine göre davranır. Gerekmeyen rolü kaldır.',
    hiddenRoledTitle: 'Listede olmayan ama rolü olan oyuncular',
    hideReady: 'Aktifleştirilebilenleri çıkar',
    hideReadyHint: 'Yıldızından yüksek en az bir kartı olan (aktifleştirilince kesin yükselecek) oyuncuları listeden ve "gerekli" sayısından çıkarır. Kartlarının hepsi kendi yıldızında ya da altındaysa oyuncu listede kalır. Kapatınca geri gelir.',
    lastUpdate: 'Son güncelleme',
    mainAccount: 'Ana Hesap',
    modifiedTeam: 'Değiştirilmiş',
    name: 'Ad',
    noRows: 'Sonuç yok',
    players: 'Oyuncular',
    progress: 'Sonraki Yıldız',
    raisesTeam: 'Takımı yükseltir',
    rating: 'Rating',
    ready: 'Hazır',
    refresh: 'Yenile',
    removeAllRoles: 'Rolleri kaldır',
    removeRoleSelected: 'Rolü Kaldır',
    reset: 'Sıfırla',
    resetCards: 'Kart Verisini Sıfırla',
    resetCardsConfirm: 'Taranan kart verileri, oyuncu rol eşleşmeleri ve takip edilen takımlar silinsin mi? Rol isimleri korunur.',
    roles: 'Roller',
    scannerWaiting: 'Ana hesap seç',
    scanningCards: 'Taranıyor…',
    searchName: 'İsim ara',
    selectVisible: 'Görünenleri Seç',
    selectedPlayers: 'oyuncu seçili',
    stars: 'Yıldız',
    team: 'Takım',
    teamDevelopment: 'Takım Gelişimi',
    teamNeeded: 'Takım için gerekli',
    trackedOnly: 'Sadece takip edilenler',
    trackedTeams: 'Takip Edilen Takımlar',
    visiblePlayers: 'görünür',
    'cdstep.login': 'Oturum alınıyor',
    'cdstep.teams': 'Takımlar okunuyor',
    'cdstep.inventory': 'Kart envanteri okunuyor',
    'cdstep.rosters': 'Takım kadroları okunuyor · {done}/{total}',
    'cdstep.done': '{players} oyuncu · {noTeam} No Team · {cards} kart',
    'cdstep.error': 'Hata: {error}'
  },
  en: {
    lang: 'en',
    addRole: 'Add Role',
    addRoleSelected: 'Add Role',
    all: 'All',
    bulkRole: 'Bulk Role',
    cardActivateTab: 'Activate',
    cardCount: 'Card Count',
    cardPlayersTab: 'Player List',
    cardScanLater: 'Choose the Main Account and press Refresh to scan Star Cards.',
    cardSynthesisTab: 'Synthesis',
    cardTeamsTab: 'Teams',
    cards: 'Cards',
    cardsEmpty: 'No card data.',
    clearSelection: 'Clear Selection',
    deselectVisible: 'Deselect Visible',
    filterRatings: 'Rating',
    filterRoles: 'Role',
    filterStars: 'Stars',
    filterTeams: 'Team',
    hiddenLastSeen: 'Last seen',
    hiddenNoCard: 'No card record',
    hiddenReadyN: '{n} activatable hidden',
    hiddenRoledHint: 'These players were not in the last card scan (no card, or an old record), but their roles still count: Auto Trade treats them by their roles. Remove a role that is not needed.',
    hiddenRoledTitle: 'Players with a role that are not in the list',
    hideReady: 'Hide activatable',
    teamModeNext: 'Next level', teamModeTarget: 'Target stars', teamModeHint: 'Next level: the players at the team\'s lowest stars. Target stars: every player under the chosen stars and its cards toward it (e.g. 4/16).',
    teamViewFirst: 'First 3 (click: all)', teamViewAll: 'All', teamViewHint: 'First 3: a card shows 3 players, click the team to open all. All: every player on every card.',
    teamDone: 'Target reached', teamMissing: '{n} missing', teamMore: '+{n} players · click',
    hideReadyHint: 'Takes players that have at least one card above their stars (they surely rise when activated) off the list and the "needed" count. A player whose cards are all at or below its stars stays. Turn it off to show them again.',
    lastUpdate: 'Last update',
    mainAccount: 'Main Account',
    modifiedTeam: 'Modified',
    name: 'Name',
    noRows: 'No results',
    players: 'Players',
    progress: 'Next Star',
    raisesTeam: 'Raises team',
    rating: 'Rating',
    ready: 'Ready',
    refresh: 'Refresh',
    removeAllRoles: 'Remove roles',
    removeRoleSelected: 'Remove Role',
    reset: 'Reset',
    resetCards: 'Reset Card Data',
    resetCardsConfirm: 'Delete scanned card data, player-role assignments and tracked teams? Role definitions will be kept.',
    roles: 'Roles',
    scannerWaiting: 'Choose Main Account',
    scanningCards: 'Scanning…',
    searchName: 'Search name',
    selectVisible: 'Select Visible',
    selectedPlayers: 'players selected',
    stars: 'Stars',
    team: 'Team',
    teamDevelopment: 'Team Development',
    teamNeeded: 'Needed for team',
    trackedOnly: 'Tracked only',
    trackedTeams: 'Tracked Teams',
    visiblePlayers: 'visible',
    'cdstep.login': 'Getting the session',
    'cdstep.teams': 'Reading teams',
    'cdstep.inventory': 'Reading the card inventory',
    'cdstep.rosters': 'Reading team rosters · {done}/{total}',
    'cdstep.done': '{players} players · {noTeam} No Team · {cards} cards',
    'cdstep.error': 'Error: {error}'
  },
  get fil() { return filOf(this.en); }
};
//@only(match) TEXT.tr.hiddenRoledHint = 'Bu oyuncular son kart taramasında görünmedi (kart yok ya da eski kayıt), ama rolleri hâlâ kayıtlı. Gerekmeyen rolü kaldır.'; TEXT.en.hiddenRoledHint = 'These players were not in the last card scan (no card, or an old record), but their roles are still saved. Remove a role that is not needed.';

function CardRoleManager({ roles, t, onClose, refresh, toast, api = window.dreamteam }) {
  const [newName,setNewName]=useState('');
  const [newColor,setNewColor]=useState(ROLE_COLOR_PALETTE[0]);
  const update=async(role,patch)=>{try{await api.cards.updateRole(role.id,patch);await refresh()}catch(e){toast(e.message,'error')}};
  const add=async()=>{if(!newName.trim())return;try{await api.cards.addRole(newName.trim(),newColor);setNewName('');await refresh()}catch(e){toast(e.message,'error')}};
  const remove=async role=>{if(!confirm(`${role.name} silinsin mi?`))return;try{await api.cards.deleteRole(role.id);await refresh()}catch(e){toast(e.message,'error')}};
  return <Modal title={t.roles} onClose={onClose} width={650}><div className="role-editor">
    {roles.map(role=><div className="role-editor-row" key={role.id}><input defaultValue={role.name} onBlur={e=>e.target.value.trim()&&e.target.value.trim()!==role.name&&update(role,{name:e.target.value.trim()})}/><div className="role-color-area"><RoleBadge role={role}/>{!role.builtIn&&<div className="role-color-palette">{ROLE_COLOR_PALETTE.map(color=><button key={color} aria-label={color} className={role.color===color?'selected':''} style={{backgroundColor:color}} onClick={()=>update(role,{color})}/>)}</div>}</div>{!role.stock&&<button className="icon-btn danger" onClick={()=>remove(role)}><Icon name="trash" size={14}/></button>}</div>)}
    <div className="role-editor-row role-add-row"><input placeholder={t.addRole} value={newName} onChange={e=>setNewName(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();add()}}}/><div className="role-color-palette">{ROLE_COLOR_PALETTE.map(color=><button key={color} aria-label={color} className={newColor===color?'selected':''} style={{backgroundColor:color}} onClick={()=>setNewColor(color)}/>)}</div><button className="btn primary" onClick={add}><Icon name="plus"/> {t.addRole}</button></div>
  </div></Modal>;
}

// null = all (see MultiSelectFilter)
const CARD_FILTERS={name:'',teams:null,stars:null,grades:null,roles:null};
const cardLevelsText=cards=>Object.entries(cards||{}).filter(([,q])=>q>0).sort((a,b)=>a[0]-b[0]).map(([l,q])=>`L${l}×${q}`).join(' · ');
// `api` / `mainLabel`: Müşteri › Kartlar passes its own calls (customer cards) and account label
export default function CardsPage({ state, t: appT, refresh, toast, msgText, extraActions, api = window.dreamteam, mainLabel = null, title = null }) {
  const t=TEXT[appT?.lang]||TEXT.en;
  const ML=mainLabel||t.mainAccount;
  // the full app passes its own msgText (its MSG table); the Kartlar edition reads the steps here
  const stepText=(code,params,fallback)=>msgText?msgText(appT,code,params,fallback):(t[code]?t[code].replace(/\{(\w+)\}/g,(_,k)=>params?.[k]??''):fallback);
  const cards=state.cards||{players:[],roles:[],teams:[],trackedTeams:[],scannerReady:false,scanRuntime:{status:'idle'}};
  const profile=state.accountProfile||{};
  const [roleModal,setRoleModal]=useState(false);
  const [tab,setTab]=useState('teams');
  const [showTracked,setShowTracked]=useState(false);
  // "hide activatable" (user 2026-11-18): a not-yet-activated player with a card above its stars leaves
  // the team's needed list, so what each team still needs is plain
  const [hideReady,setHideReadyRaw]=useState(()=>{try{return localStorage.getItem('cards.hideReady')==='1'}catch{return false}});
  const setHideReady=v=>{setHideReadyRaw(v);try{localStorage.setItem('cards.hideReady',v?'1':'0')}catch{}};
  const [filters,setFilters]=useState(CARD_FILTERS);
  const [sort,setSort]=useState({key:'name',dir:'asc'});
  const [selectedPlayerKeys,setSelectedPlayerKeys]=useState([]);
  const [bulkRoleId,setBulkRoleId]=useState('');
  const [bulkBusy,setBulkBusy]=useState(false);
  const mainAccount=state.accounts.find(a=>a.id===profile.mainAccountId);
  const scanRuntime=cards.scanRuntime||{};
  const scanBusy=['starting','scanning'].includes(scanRuntime.status);
  const activePlayers=useMemo(()=>(cards.players||[]).filter(p=>p.active!==false),[cards.players]);
  const teamNames=[...(cards.teams||[]).map(x=>x.team).filter(Boolean),...(activePlayers.some(p=>p.noTeam)?['No Team']:[])];
  const scanText=stepText(`cdstep.${scanRuntime.step}`,scanRuntime.stepParams,scanRuntime.message||t.scanningCards);
  const teamByName=useMemo(()=>new Map((cards.teams||[]).map(x=>[x.team,x])),[cards.teams]);
  const readyKeys=useMemo(()=>new Set(activePlayers.filter(p=>!p.noTeam&&Object.entries(p.cards||p.inventoryLevels||{}).some(([lv,q])=>Number(lv)>(Number(p.stars)||0)&&Number(q)>0)).map(p=>p.key)),[activePlayers]);
  // Teams tab modes (user 2026-12-13): "next level" (the team's lowest stars, as before) or a target
  // star level for every player under it; and 3 players per card (click opens all) or all
  const lsGet=(k,d)=>{try{return localStorage.getItem(k)??d}catch{return d}};
  const lsSet=(k,v)=>{try{localStorage.setItem(k,String(v))}catch{}};
  const [teamMode,setTeamModeRaw]=useState(()=>lsGet('cards.teamMode','next'));
  const [teamTarget,setTeamTargetRaw]=useState(()=>Math.min(5,Math.max(1,Number(lsGet('cards.teamTarget','3'))||3)));
  const [teamShow,setTeamShowRaw]=useState(()=>lsGet('cards.teamShow','first'));
  const setTeamMode=v=>{setTeamModeRaw(v);lsSet('cards.teamMode',v)};
  const setTeamTarget=v=>{setTeamTargetRaw(v);lsSet('cards.teamTarget',v)};
  const setTeamShow=v=>{setTeamShowRaw(v);lsSet('cards.teamShow',v)};
  const [openTeams,setOpenTeams]=useState(()=>new Set());
  const toggleOpen=team=>setOpenTeams(s=>{const n=new Set(s);n.has(team)?n.delete(team):n.add(team);return n});
  const targetView=team=>{
    const need=4**(teamTarget-1);
    const under=(team.members||[]).filter(m=>m.stars<teamTarget);
    // with "hide activatable": a player with a card at the target level or higher is left out
    const reachable=m=>Object.entries(m.levels||{}).some(([lv,q])=>Number(lv)>=teamTarget&&Number(q)>0);
    const shown=hideReady?under.filter(m=>!reachable(m)):under;
    const blockers=shown.map(m=>({key:m.key,name:m.name,stars:m.stars,progress:{current:m.current,required:need,targetStars:teamTarget,guaranteed:teamTarget<=2,ready:m.current>=need,actualStars:m.stars}})).sort((a,b)=>(a.stars-b.stars)||(a.progress.current-b.progress.current));
    return {...team,blockers,blockerCount:blockers.length,hiddenReady:under.length-shown.length,targetMode:true,done:!under.length};
  };
  const teamView=team=>{if(teamMode==='target')return targetView(team);if(!hideReady)return team;const blockers=(team.blockers||[]).filter(b=>!readyKeys.has(b.key));return {...team,blockers,blockerCount:blockers.length,hiddenReady:(team.blockers||[]).length-blockers.length};};

  const visibleTeams=showTracked?(cards.teams||[]).filter(x=>(cards.trackedTeams||[]).includes(x.team)):(cards.teams||[]);
  const playerRows=useMemo(()=>{
    let out=activePlayers.filter(p=>{
      if(filters.name&&!String(p.name||'').toLowerCase().includes(filters.name.toLowerCase()))return false;
      if(!filterPasses(filters.teams,p.team))return false;
      if(filters.stars!=null&&(p.noTeam||!filters.stars.includes(Number(p.stars||0))))return false;
      if(!filterPasses(filters.grades,String(p.grade||'').toUpperCase()))return false;
      if(filters.roles!=null&&!filters.roles.some(id=>(p.roleIds||[]).includes(id)))return false;
      return true;
    }).map(p=>{
      const team=teamByName.get(p.team);
      const blocker=team?.blockers?.find(x=>x.key===p.key);
      return {...p,_blocker:blocker||null,_roleNames:(p.roles||[]).map(r=>r.name).join(', ')};
    });
    const valueFor=(p,key)=>{
      if(key==='name'||key==='team')return String(p[key]||'').toLowerCase();
      if(key==='grade')return gradeRank(p.grade);
      if(key==='stars'||key==='cardCount')return Number(p[key]||0);
      if(key==='progress')return Number(p.progress?.required||0)-Number(p.progress?.current||0);
      if(key==='roles')return p._roleNames.toLowerCase();
      if(key==='teamDevelopment')return p._blocker?(p._blocker.raisesTeamIfUpgraded?2:1):0;
      return p[key];
    };
    out.sort((a,b)=>{let av=valueFor(a,sort.key),bv=valueFor(b,sort.key);let c=(typeof av==='number'&&typeof bv==='number')?av-bv:String(av??'').localeCompare(String(bv??''));return sort.dir==='asc'?c:-c});
    return out;
  },[activePlayers,filters,sort,teamByName]);

  const toggleTracked=async team=>{const cur=cards.trackedTeams||[];const next=cur.includes(team)?cur.filter(x=>x!==team):[...cur,team];try{await api.cards.setTrackedTeams(next);await refresh()}catch(e){toast(e.message,'error')}};
  // Teams a player can be given (the game's teams, not X or the Modified group).
  const teamOptions=useMemo(()=>[...new Set(activePlayers.filter(p=>!p.noTeam&&!p.x&&p.team&&p.team!=='X').map(p=>p.team))].sort(),[activePlayers]);
  const toggleRole=async(player,roleId)=>{const current=player.roleIds||[];const next=current.includes(roleId)?current.filter(x=>x!==roleId):[...current,roleId];try{await api.cards.setPlayerRoles(player.key,next);await refresh()}catch(e){toast(e.message,'error')}};
  const playerKeysSignature=activePlayers.map(p=>p.key).join('|');
  useEffect(()=>{const valid=new Set(activePlayers.map(p=>p.key));setSelectedPlayerKeys(keys=>{const next=keys.filter(k=>valid.has(k));return next.length===keys.length&&next.every((k,i)=>k===keys[i])?keys:next})},[playerKeysSignature]);
  const selectedPlayerSet=useMemo(()=>new Set(selectedPlayerKeys),[selectedPlayerKeys]);
  const visiblePlayerKeys=playerRows.map(p=>p.key);
  const allVisibleSelected=visiblePlayerKeys.length>0&&visiblePlayerKeys.every(k=>selectedPlayerSet.has(k));
  const togglePlayerSelected=key=>setSelectedPlayerKeys(keys=>keys.includes(key)?keys.filter(k=>k!==key):[...keys,key]);
  const selectVisible=()=>setSelectedPlayerKeys(keys=>[...new Set([...keys,...visiblePlayerKeys])]);
  const deselectVisible=()=>{const visible=new Set(visiblePlayerKeys);setSelectedPlayerKeys(keys=>keys.filter(k=>!visible.has(k)))};
  const applyBulkRole=async mode=>{
    if(bulkBusy||!bulkRoleId||!selectedPlayerKeys.length)return;
    setBulkBusy(true);
    const failed=[];
    try{
      for(const key of selectedPlayerKeys){
        const player=activePlayers.find(p=>p.key===key); if(!player)continue;
        const current=player.roleIds||[];
        const next=mode==='add'?(current.includes(bulkRoleId)?current:[...current,bulkRoleId]):current.filter(id=>id!==bulkRoleId);
        if(next.length===current.length&&next.every((x,i)=>x===current[i]))continue;
        try{await api.cards.setPlayerRoles(player.key,next)}catch(e){failed.push(`${player.name||player.key}: ${e.message}`)}
      }
      await refresh();
      if(failed.length)toast(`${failed.length} oyuncu: ${failed[0]}`,'error');
      else toast(`${selectedPlayerKeys.length} oyuncu güncellendi.`,'success');
    }finally{setBulkBusy(false)}
  };
  const setMain=async e=>{try{await api.accounts.setMain(e.target.value||null);await refresh()}catch(err){toast(err.message,'error')}};
  const runRefresh=async()=>{try{await api.cards.refresh();await refresh()}catch(e){toast(e.message,'error')}};
  const resetCards=async()=>{if(!confirm(t.resetCardsConfirm))return;try{await api.cards.reset();setFilters(CARD_FILTERS);setSelectedPlayerKeys([]);setShowTracked(false);await refresh()}catch(e){toast(e.message,'error')}};
  const sortBy=key=>setSort(s=>({key,dir:s.key===key&&s.dir==='asc'?'desc':'asc'}));
  const subtitle=scanBusy?scanText:(cards.updatedAt?`${t.lastUpdate}: ${fmtTime(cards.updatedAt)}`:t.scannerWaiting);

  return <div className="page"><div className="page-title"><div><h1>{title||t.cards}</h1><span className="subtitle">{subtitle}</span></div><div className="toolbar">{extraActions}<select value={profile.mainAccountId||''} onChange={setMain} disabled={scanBusy}><option value="">{ML}</option>{state.accounts.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select><button className="btn ghost" onClick={()=>setRoleModal(true)} disabled={scanBusy}>{t.roles}</button><button className="btn danger-soft" onClick={resetCards} disabled={scanBusy}>{t.resetCards}</button><button className="btn primary" disabled={!cards.scannerReady||!mainAccount||scanBusy} title={!mainAccount?t.scannerWaiting:''} onClick={runRefresh}><Icon name="refresh"/> {scanBusy?t.scanningCards:t.refresh}</button></div></div>
    <div className="cards-summary"><div className="panel main-card-box"><span>{ML}</span><b>{mainAccount?.name||'—'}</b><small>{scanBusy?scanText:(cards.scannerReady?t.refresh:t.scannerWaiting)}</small></div><div className="panel main-card-box"><span>{t.players}</span><b>{activePlayers.length}</b><small>{(cards.teams||[]).length} {t.team.toLowerCase()}</small></div><div className="panel main-card-box"><span>{t.roles}</span><b>{(cards.roles||[]).length}</b><small className="inline-role-list">{cards.roles?.map(r=><RoleBadge key={r.id} role={r} compact/>)}</small></div></div>
    <div className="cards-tabs"><button className={tab==='teams'?'active':''} onClick={()=>setTab('teams')}>{t.cardTeamsTab}</button><button className={tab==='players'?'active':''} onClick={()=>setTab('players')}>{t.cardPlayersTab}</button><button className={tab==='synthesis'?'active':''} onClick={()=>setTab('synthesis')}>{t.cardSynthesisTab}{state.synthesis?.running?' ●':''}</button><button className={tab==='activate'?'active':''} onClick={()=>setTab('activate')}>{t.cardActivateTab}{state.activate?.running?' ●':''}</button></div>{tab==='synthesis'&&<SynthesisTab state={state} t={t} toast={toast} api={api}/>}{tab==='activate'&&<ActivateTab state={state} t={t} toast={toast} api={api}/>}
    {tab==='teams'&&<>{(cards.teams||[]).length>0?<><div className="cards-section-title"><b>{t.teamDevelopment}</b><button className={`chip ${showTracked?'active-chip':''}`} onClick={()=>setShowTracked(x=>!x)}>{t.trackedOnly}</button><button className={`chip ${hideReady?'active-chip':''}`} title={t.hideReadyHint} onClick={()=>setHideReady(!hideReady)}>{t.hideReady}</button><span className="team-mode" title={t.teamModeHint}><button className={`chip ${teamMode==='next'?'active-chip':''}`} onClick={()=>setTeamMode('next')}>{t.teamModeNext}</button><button className={`chip ${teamMode==='target'?'active-chip':''}`} onClick={()=>setTeamMode('target')}>{t.teamModeTarget}</button>{teamMode==='target'&&<select value={teamTarget} onChange={e=>setTeamTarget(Number(e.target.value))}>{[1,2,3,4,5].map(v=><option key={v} value={v}>{v}★</option>)}</select>}</span><span className="team-mode" title={t.teamViewHint}><button className={`chip ${teamShow==='first'?'active-chip':''}`} onClick={()=>setTeamShow('first')}>{t.teamViewFirst}</button><button className={`chip ${teamShow==='all'?'active-chip':''}`} onClick={()=>setTeamShow('all')}>{t.teamViewAll}</button></span></div><div className="team-grid">{visibleTeams.map(teamView).map(team=>{const all=teamShow==='all'||openTeams.has(team.team);const list=all?(team.blockers||[]):(team.blockers||[]).slice(0,3);const more=(team.blockers||[]).length-list.length;return <div className={`team-card ${team.modified?'modified-team':''} ${teamShow==='first'?'team-clickable':''} ${all&&teamShow==='first'?'team-open':''}`} key={team.team} onClick={e=>{if(teamShow!=='first'||e.target.closest('button,input,select,a'))return;toggleOpen(team.team)}}><div className="team-main"><b>{team.modified?t.modifiedTeam:team.team}</b><strong><StarValue value={team.star}/></strong><span>{team.targetMode?(team.done?<span className="ok-text">{t.teamDone}</span>:String(t.teamMissing).replace('{n}',team.blockerCount)):<>{team.blockerCount} {t.teamNeeded.toLowerCase()}</>}{team.hiddenReady?<small className="muted-text"> · {String(t.hiddenReadyN).replace('{n}',team.hiddenReady)}</small>:null}</span></div><button className={`track-star ${(cards.trackedTeams||[]).includes(team.team)?'on':''}`} onClick={()=>toggleTracked(team.team)} title={t.trackedTeams}><Icon name="star" size={15}/></button>{list.map(b=><small key={b.key}>{b.name}<InjuryMark name={b.name} />{team.targetMode?<> <span className="muted-text">{b.stars}★</span></>:null}: <ProgressValue progress={b.progress} t={t}/>{b.raisesTeamIfUpgraded?` · ${t.raisesTeam}`:''}</small>)}{more>0&&<small className="muted-text team-more">{String(t.teamMore).replace('{n}',more)}</small>}</div>})}</div></>:<div className="panel"><div className="empty big"><Icon name="cards" size={30}/><b>{t.cardsEmpty}</b><span>{t.cardScanLater}</span></div></div>}</>}
    {tab==='players'&&<><div className="card-player-filters"><input placeholder={t.searchName} value={filters.name} onChange={e=>setFilters({...filters,name:e.target.value})}/><MultiSelectFilter label={t.filterTeams} allLabel={t.all} options={teamNames} selected={filters.teams} onChange={teams=>setFilters({...filters,teams})}/><MultiSelectFilter label={t.filterStars} allLabel={t.all} options={[0,1,2,3,4,5].map(v=>({value:v,label:`${v}★`}))} selected={filters.stars} onChange={stars=>setFilters({...filters,stars})} renderLabel={o=><span className="star-value">{o.label}</span>}/><MultiSelectFilter label={t.filterRatings} allLabel={t.all} options={GRADE_ORDER.slice(1).reverse().map(g=>({value:g,label:g}))} selected={filters.grades} onChange={grades=>setFilters({...filters,grades})} renderLabel={o=><span className={`grade-badge mini ${gradeToneClass(o.value)}`}>{o.label}</span>}/><MultiSelectFilter label={t.filterRoles} allLabel={t.all} options={(cards.roles||[]).map(r=>({value:r.id,label:r.name,role:r}))} selected={filters.roles} onChange={roles=>setFilters({...filters,roles})} renderLabel={o=><RoleBadge role={o.role} compact/>}/><button className="chip reset-chip" onClick={()=>setFilters(CARD_FILTERS)}>{t.reset}</button></div>
      <div className="card-selection-bar"><div className="card-selection-count"><b>{selectedPlayerKeys.length}</b> {t.selectedPlayers}<span>{playerRows.length} {t.visiblePlayers}</span></div><div className="card-selection-actions"><button className="btn ghost small" disabled={!playerRows.length} onClick={allVisibleSelected?deselectVisible:selectVisible}>{allVisibleSelected?t.deselectVisible:t.selectVisible}</button><button className="btn ghost small" disabled={!selectedPlayerKeys.length} onClick={()=>setSelectedPlayerKeys([])}>{t.clearSelection}</button><select value={bulkRoleId} onChange={e=>setBulkRoleId(e.target.value)}><option value="">{t.bulkRole}</option>{(cards.roles||[]).map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select><button className="btn primary small" disabled={bulkBusy||!bulkRoleId||!selectedPlayerKeys.length} onClick={()=>applyBulkRole('add')}>{t.addRoleSelected}</button><button className="btn danger-soft small" disabled={bulkBusy||!bulkRoleId||!selectedPlayerKeys.length} onClick={()=>applyBulkRole('remove')}>{t.removeRoleSelected}</button></div></div>
      {playerRows.length?<div className="panel table-panel cards-table player-list-table"><SortTable><thead><tr><th className="select-col"><input type="checkbox" checked={allVisibleSelected} onChange={()=>allVisibleSelected?deselectVisible():selectVisible()} aria-label={t.selectVisible}/></th>{[['name',t.name],['team',t.team],['grade',t.rating],['stars',t.stars],['cardCount',t.cardCount],['progress',t.progress],['roles',t.roles],['teamDevelopment',t.teamDevelopment]].map(([key,label])=><th key={key} className="sortable" onClick={()=>sortBy(key)}>{label}{sort.key===key?(sort.dir==='asc'?' ↑':' ↓'):''}</th>)}</tr></thead><tbody>{playerRows.map(p=><tr key={p.key} className={selectedPlayerSet.has(p.key)?'selected-row-soft':''}><td className="select-col"><input type="checkbox" checked={selectedPlayerSet.has(p.key)} onChange={()=>togglePlayerSelected(p.key)} aria-label={p.name||p.key}/></td><td><b>{p.name||p.key}</b><InjuryMark name={p.name} /></td><td>{p.noTeam?'No Team':(p.teamName||p.team||'—')}</td><td><span className={`grade-badge ${gradeToneClass(p.grade)}`}>{p.grade||'—'}</span></td><td>{p.noTeam?'—':<StarValue value={p.stars}/>}</td><td>{fmtNumber(p.cardCount)}{cardLevelsText(p.cards)&&<small className="cell-sub">{cardLevelsText(p.cards)}</small>}</td><td><ProgressValue progress={p.progress} t={t} className={p.progress?.ready?'ready-text':''}/></td><td><div className="role-chips">{(cards.roles||[]).map(role=>{const on=(p.roleIds||[]).includes(role.id);return <button key={role.id} className={on?'on':''} style={on?roleStyle(role):undefined} onClick={()=>toggleRole(p,role.id)}>{role.name}</button>})}</div></td><td>{p._blocker?<span className={`pill ${p._blocker.raisesTeamIfUpgraded?'ok':'warn'}`}><i/>{p._blocker.raisesTeamIfUpgraded?t.raisesTeam:t.teamNeeded}</span>:'—'}</td></tr>)}</tbody></SortTable></div>:<div className="panel"><div className="empty">{t.noRows}</div></div>}
      {(cards.hiddenRoled||[]).length>0&&<section className="hidden-roled"><h3 className="section-title">{t.hiddenRoledTitle} <small>{t.hiddenRoledHint}</small></h3><div className="panel table-panel"><SortTable><thead><tr><th>{t.players}</th><th>{t.filterTeams}</th><th>{t.hiddenLastSeen}</th><th>{t.roles}</th><th></th></tr></thead><tbody>{cards.hiddenRoled.map(p=><tr key={p.key}><td><b>{p.name}</b>{p.grade&&<span className={`grade-badge mini ${gradeToneClass(p.grade)}`}>{p.grade}</span>}{p.noCard&&<small className="cell-sub">{t.hiddenNoCard}</small>}</td><td>{p.team||'—'}</td><td>{p.lastSeenAt?new Date(p.lastSeenAt).toLocaleDateString():'—'}</td><td><div className="pl-roles">{(p.roles||[]).map(r=><button key={r.id} type="button" className="role-remove" title={t.remove||'×'} onClick={async()=>{try{await api.cards.setHiddenRoles(p.key,(p.roleIds||[]).filter(x=>x!==r.id));await refresh()}catch(e){toast(e.message,'error')}}}><RoleBadge role={r} compact/> ×</button>)}</div></td><td className="actions"><button className="btn danger-soft small" onClick={async()=>{try{await api.cards.setHiddenRoles(p.key,[]);await refresh()}catch(e){toast(e.message,'error')}}}>{t.removeAllRoles}</button></td></tr>)}</tbody></SortTable></div></section>}</>}
    {roleModal&&<CardRoleManager api={api} roles={cards.roles||[]} t={t} onClose={()=>setRoleModal(false)} refresh={refresh} toast={toast}/>}
  </div>;
}
