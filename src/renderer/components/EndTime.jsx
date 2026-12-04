import { useEffect, useState } from 'react';
import { filOf } from '../i18n-fil';

// "Bitiş saati" (user 2026-12-03) shared by Scout Avcısı, Auto Trade and Kart Fabrikası: an optional
// HH:MM read on the system clock. Empty = no end time. The service stops by itself at that moment;
// a time that is not ahead of now means the next day. `onSave` is called with 'HH:MM' or ''.
const TEXT = {
  tr: { label: 'Bitiş saati', hint: 'Boş bırakırsan bitiş saati yoktur. Sistem saati bu saate gelince Durdur\'a basılmış gibi durur; saat şimdiden önceyse ertesi gün o saat sayılır. Saat gelip durunca kutu boşalır. Çalışırken değiştirebilirsin.', clear: 'Sil', until: '{t}\'da duracak', tomorrow: 'yarın {t}\'da duracak' },
  en: { label: 'End time', hint: 'Leave it empty for no end time. When the system clock reaches this time it stops as if Stop was pressed; a time earlier than now means that time tomorrow. Once reached, the box empties. You can change it while running.', clear: 'Clear', until: 'will stop at {t}', tomorrow: 'will stop tomorrow at {t}' },
  get fil() { return filOf(this.en); }
};
const fill = (s, p = {}) => String(s).replace(/\{(\w+)\}/g, (_, k) => p[k] ?? '');

export function endNote(lang, endAt, now = Date.now()) {
  if (!endAt) return null;
  const x = TEXT[lang] || TEXT.en;
  const d = new Date(endAt);
  const t = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  return fill(d.toDateString() === new Date(now).toDateString() ? x.until : x.tomorrow, { t });
}

export default function EndTime({ lang, value, endAt = null, running = false, onSave }) {
  const x = TEXT[lang] || TEXT.en;
  const [draft, setDraft] = useState(value || '');
  useEffect(() => { setDraft(value || ''); }, [value]);
  const commit = v => { setDraft(v); if (v === '' || /^\d{2}:\d{2}$/.test(v)) onSave(v); };
  return <label className="end-time" title={x.hint} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
    <span className="muted-text">{x.label}</span>
    <input type="time" value={draft} onChange={e => commit(e.target.value)} style={{ width: 96 }} />
    {draft && <button type="button" className="btn ghost small" onClick={() => commit('')}>{x.clear}</button>}
    {running && endAt ? <span className="pill muted"><i />{endNote(lang, endAt)}</span> : null}
  </label>;
}
