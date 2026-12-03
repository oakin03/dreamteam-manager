'use strict';
// "Bitiş saati" shared by Scout Avcısı, Auto Trade and Kart Fabrikası (user 2026-12-03): the entered
// HH:MM is read on the system clock; at that moment the service stops like its Stop button.
// One setTimeout per service (unref'd, no polling). A time that is not ahead of now means that
// time on the next day. The absolute moment (endAt) is saved with the run so an app restart (or a
// pause and restart by another task) keeps the same stop moment.

const MAX_DELAY = 2 ** 31 - 1;

// '21:30' / '9:05' -> '21:30' | null
function normalizeTime(value) {
  const m = /^\s*(\d{1,2})\s*[:.]\s*(\d{2})\s*$/.exec(String(value ?? ''));
  if (!m) return null;
  const h = Number(m[1]); const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
}

// the next moment (ms) the local clock shows hhmm: today if still ahead, else tomorrow
function nextEndAt(hhmm, now = Date.now()) {
  const t = normalizeTime(hhmm);
  if (!t) return null;
  const [h, m] = t.split(':').map(Number);
  const d = new Date(now);
  d.setHours(h, m, 0, 0);
  if (d.getTime() <= now) d.setDate(d.getDate() + 1);
  return d.getTime();
}

class EndTimer {
  constructor({ now = () => Date.now(), onFire, setTimer = setTimeout, clearTimer = clearTimeout } = {}) {
    Object.assign(this, { now, onFire, setTimer, clearTimer });
    this.handle = null;
    this.endAt = null;
  }
  // endAt: absolute ms (a passed one fires right away), null clears
  set(endAt) {
    this.clear();
    if (!Number.isFinite(endAt)) return;
    this.endAt = endAt;
    const delay = Math.min(Math.max(0, endAt - this.now()), MAX_DELAY);
    this.handle = this.setTimer(() => {
      this.handle = null;
      // longer than the timer limit: wait again
      if (this.endAt - this.now() > 1000 && delay === MAX_DELAY) { this.set(this.endAt); return; }
      this.fire();
    }, delay);
    this.handle?.unref?.();
  }
  fire() {
    const at = this.endAt;
    this.clear();
    try { const r = this.onFire?.(at); if (r?.catch) r.catch(() => {}); } catch {}
  }
  clear() {
    if (this.handle != null) this.clearTimer(this.handle);
    this.handle = null;
    this.endAt = null;
  }
}

module.exports = { normalizeTime, nextEndAt, EndTimer };
