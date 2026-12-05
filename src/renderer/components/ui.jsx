// Small UI pieces shared by the full app (App.jsx) and the Kartlar edition (CardsPage.jsx).
import React from 'react';
import { roleColors } from './roleColors';

export const GRADE_ORDER = ['N','D-','D','D+','C-','C','C+','B-','B','B+','A-','A','A+','S-','S','S+'];
export const gradeRank = g => GRADE_ORDER.indexOf(String(g || '').toUpperCase());

export function Icon({ name, size=18 }) {
  const p = {
    gear:<><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/></>,
    home:<><path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/></>,
    chat:<><path d="M4 5h16v11H9l-5 4z"/><path d="M8 9h8M8 12h5"/></>,
    calendar:<><rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4M8 14h2M14 14h2M8 17h2"/></>,
    accounts:<><circle cx="9" cy="8" r="4"/><path d="M2 21v-2a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v2"/><path d="M17 11a4 4 0 0 1 4 4v4"/></>,
    play:<path d="M8 5l11 7-11 7z"/>, stop:<rect x="6" y="6" width="12" height="12" rx="2"/>,
    scout:<><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/><path d="M8 11h6M11 8v6"/></>,
    trade:<><path d="M4 7h16M4 12h16M4 17h16"/><path d="M7 4v16M17 4v16"/></>,
    market:<><path d="M3 10h18l-2-6H5zM5 10v11h14V10M9 21v-7h6v7"/></>,
    cards:<><rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8h6M9 12h6M9 16h4"/></>,
    activity:<path d="M3 12h4l3-7 4 14 3-7h4"/>, settings:<><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/></>,
    plus:<path d="M12 5v14M5 12h14"/>, refresh:<><path d="M20 6v6h-6"/><path d="M4 18v-6h6"/><path d="M18 9a7 7 0 0 0-12-2l-2 2M6 15a7 7 0 0 0 12 2l2-2"/></>,
    tower:<><path d="M7 21V8l5-5 5 5v13"/><path d="M4 21h16M10 21v-4h4v4M10 11h4M10 14h4"/></>,
    cart:<><path d="M3 4h2l2.4 11h10.2L20 7H6.2"/><circle cx="9" cy="19" r="1.5"/><circle cx="17" cy="19" r="1.5"/></>,
    bag:<><path d="M5 8h14l-1 12H6L5 8Z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/></>,
    external:<><path d="M14 4h6v6"/><path d="M20 4 11 13"/><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></>,
    sword:<><path d="M14 4h6v6L10 20l-3-3z"/><path d="M5 14l5 5M4 20l2-2"/></>,
    swap:<><path d="M4 8h13l-3-3M20 16H7l3 3"/></>, trend:<><path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/><path d="M3 21h18" strokeDasharray="2 3"/></>, transfer:<><circle cx="6" cy="12" r="3"/><circle cx="18" cy="12" r="3"/><path d="M9 12h6M13 9l3 3-3 3"/></>, chart:<><path d="M4 19h16"/><path d="M5 15l4-4 3 3 6-7"/><path d="M15 7h3v3"/></>, target:<><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r=".8"/></>, shirt:<path d="M8 3l4 2 4-2 5 4-3 3-2-1v12H8V9L6 10 3 7z"/>, hall:<><path d="M3 9l9-5 9 5"/><path d="M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 20h18"/></>,
    book:<><path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/><path d="M4 19V5M8 7h7M8 11h7"/></>,
    trash:<><path d="M4 7h16M9 7V4h6v3M7 7l1 13h8l1-13"/></>, folder:<path d="M3 6h7l2 2h9v11H3z"/>, chevron:<path d="M9 18l6-6-6-6"/>, grip:<><circle cx="9" cy="6" r="1.3"/><circle cx="15" cy="6" r="1.3"/><circle cx="9" cy="12" r="1.3"/><circle cx="15" cy="12" r="1.3"/><circle cx="9" cy="18" r="1.3"/><circle cx="15" cy="18" r="1.3"/></>, trophy:<><path d="M8 4h8v5a4 4 0 0 1-8 0z"/><path d="M8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M9 21h6M10 17h4"/></>, star:<path d="M12 3l2.7 5.5 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/>
  };
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{p[name]}</svg>;
}

export const fmtNumber = value => value == null || value === '' || !Number.isFinite(Number(value)) ? '—' : Number(value).toLocaleString(undefined,{maximumFractionDigits:2});
export const fmtTime = value => value ? new Date(value).toLocaleString() : '—';
export const starText = n => `${Math.max(0,Number(n||0))}★`;
// one rating color helper for the whole app (components/RatingBadge.jsx)
export const roleStyle = role => roleColors(role?.color);
export const ROLE_COLOR_PALETTE = ['#2563eb','#7c3aed','#d97706','#0f766e','#db2777','#4f46e5','#ea580c','#475569'];

export function StarValue({ value }) {
  return <span className="star-value">{starText(value)}</span>;
}

export function RoleBadge({ role, compact=false }) {
  if (!role) return null;
  return <span className={`role-badge ${compact?'compact':''}`} style={roleStyle(role)}>{role.name}</span>;
}

// `selected` null means "All": every option is ticked, and so is All.
// Unticking one option unticks All; unticking All leaves nothing selected.
export const filterPasses=(selected,value)=>selected==null||selected.includes(value);
export function MultiSelectFilter({ label, allLabel, options, selected, onChange, renderLabel }) {
  const values = options.map(opt => typeof opt === 'object' ? opt.value : opt);
  const all = selected == null || (values.length > 0 && values.every(v => selected.includes(v)));
  const isOn = value => all || selected.includes(value);
  const toggle = value => {
    const current = all ? values : selected;
    const next = current.includes(value) ? current.filter(x=>x!==value) : [...current, value];
    onChange(values.every(v => next.includes(v)) ? null : next);
  };
  const names = options.filter(o => selected?.includes(typeof o === 'object' ? o.value : o)).map(o => typeof o === 'object' ? (o.text ?? o.label) : o);
  const summary = all ? `${label}: ${allLabel}` : !selected.length ? `${label}: —` : selected.length <= 2 && names.every(n => typeof n === 'string') ? `${label}: ${names.join(', ')}` : `${label}: ${selected.length}`;
  return <details className="multi-filter">
    <summary>{summary}</summary>
    <div className="multi-filter-menu">
      <label className="multi-filter-all"><input type="checkbox" checked={all} onChange={()=>onChange(all?[]:null)}/><span>{allLabel}</span></label>
      {options.map(opt=>{
        const value = typeof opt === 'object' ? opt.value : opt;
        const lbl = renderLabel ? renderLabel(opt) : (typeof opt === 'object' ? opt.label : opt);
        return <label key={String(value)}><input type="checkbox" checked={isOn(value)} onChange={()=>toggle(value)}/><span>{lbl}</span></label>;
      })}
    </div>
  </details>;
}

export function progressText(progress, t) {
  if (!progress) return '—';
  if (progress.maxed) return '5★ MAX';
  // Above 2★ a synthesis can fail (75%), so that target is marked.
  const base = `${fmtNumber(progress.current)}/${fmtNumber(progress.required)} → ${progress.targetStars}★${progress.guaranteed===false?' (%75)':''}`;
  return progress.ready ? `${base} · ${t.ready}` : base;
}

export function ProgressValue({ progress, t, className='' }) {
  const text = progressText(progress, t);
  const parts = String(text).split(/(\d+★)/g);
  return <span className={className}>{parts.map((part,i)=>/\d+★/.test(part)?<span className="star-value" key={i}>{part}</span>:<React.Fragment key={i}>{part}</React.Fragment>)}</span>;
}

export function Modal({ title, children, onClose, width=520 }) {
  return <div className="modal-backdrop" onMouseDown={e=>e.target===e.currentTarget&&onClose()}><div className="modal" style={{maxWidth:width}}><div className="modal-head"><b>{title}</b><button className="icon-btn" onClick={onClose}>×</button></div>{children}</div></div>;
}
