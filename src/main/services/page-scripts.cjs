// Functions that run INSIDE a browser page (page.evaluate / waitForFunction / locator.evaluate).
// Playwright sends a function as its source text (fn.toString()). The Match and Cards edition compiles
// the main process to V8 bytecode, where a function's source is gone (toString gives blank
// characters), so every such call failed there silently (2026-12-14: the Cloudflare token was never
// read, every sign in failed, Chromium fallbacks stayed open and blocked the installer). This file is
// NOT compiled to bytecode (scripts/edition/compile-bytecode.cjs skips it); a test makes sure no other
// main-process file passes an inline function to the page.

function readStadiumTelemetry() {
  const text = el => (el?.textContent || '').trim();
  const numberFrom = value => {
    const digits = String(value || '').replace(/[^0-9-]/g, '');
    if (!digits || digits === '-') return null;
    const n = Number(digits);
    return Number.isFinite(n) ? n : null;
  };

  const exactText = wanted => [...document.querySelectorAll('span,div')].find(el => text(el) === wanted);
  const metricByImageAlt = (alt, label) => {
    const img = document.querySelector(`img[alt="${alt}"]`);
    if (!img) return null;
    let node = img.parentElement;
    for (let i = 0; node && i < 6; i++, node = node.parentElement) {
      const t = text(node);
      if (label && !t.toLowerCase().includes(label.toLowerCase())) continue;
      const spans = [...node.querySelectorAll('span')].map(text).filter(Boolean);
      const numeric = spans.find(v => /^[-+]?\d[\d.,]*$/.test(v));
      if (numeric != null) return numberFrom(numeric);
    }
    return null;
  };

  let level = null;
  let expCurrent = null;
  let expMax = null;
  let expPercent = null;
  const experience = exactText('Experience');
  if (experience) {
    let root = experience.parentElement;
    for (let i = 0; root && i < 6; i++, root = root.parentElement) {
      // Level and EXP are separate values. Prefer the dedicated "Lv.xx" node so the
      // first number in "61127 / 72311" can never be mistaken for the level.
      const levelText = [...root.querySelectorAll('span,div')]
        .map(text)
        .find(v => /^Lv\.?\s*\d{1,3}$/i.test(v));
      if (levelText) {
        const lv = levelText.match(/^Lv\.?\s*(\d{1,3})$/i);
        const parsed = lv ? Number(lv[1]) : null;
        if (Number.isInteger(parsed) && parsed >= 1 && parsed <= 100) level = parsed;
      }

      const t = text(root);
      const xp = t.match(/(\d[\d.,]*)\s*\/\s*(\d[\d.,]*)/);
      if (xp) {
        expCurrent = numberFrom(xp[1]);
        expMax = numberFrom(xp[2]);
      }
      const pct = t.match(/(\d{1,3})\s*%/);
      if (pct) expPercent = Number(pct[1]);
      if (level != null && expCurrent != null && expMax != null) break;
    }
  }

  // The current Stadium header has no "Experience" label: the team name,
  // "Lv.37", "88107 / 136551" and "65%" sit in separate elements whose
  // parent text runs together ("Trophy2Lv.3788107 / 13655165%"), so read the
  // exact elements instead of searching the joined text.
  if (level == null || expCurrent == null) {
    const lvNode = [...document.querySelectorAll('span,div')].find(n => /^Lv\.?\s*\d{1,3}$/i.test(text(n)));
    const parsed = lvNode ? Number(text(lvNode).match(/(\d{1,3})$/)[1]) : null;
    if (level == null && Number.isInteger(parsed) && parsed >= 1 && parsed <= 100) level = parsed;
    let root = lvNode?.parentElement;
    for (let i = 0; root && i < 4 && expCurrent == null; i++, root = root.parentElement) {
      const parts = [...root.querySelectorAll('span,div')].map(text);
      const xp = parts.find(v => /^\d[\d.,]*\s*\/\s*\d[\d.,]*$/.test(v));
      if (xp) {
        const [cur, max] = xp.split('/');
        expCurrent = numberFrom(cur);
        expMax = numberFrom(max);
        const pct = parts.find(v => /^\d{1,3}\s*%$/.test(v));
        if (pct) expPercent = Number(pct.replace('%', ''));
      }
    }
  }

  let teamName = null;
  const teamLabel = exactText('Team Name');
  if (teamLabel) {
    let root = teamLabel.parentElement;
    for (let i = 0; root && i < 4; i++, root = root.parentElement) {
      const spans = [...root.querySelectorAll('span')].map(text).filter(Boolean);
      const candidate = spans.find(v => v !== 'Team Name' && v !== 'Experience' && !/^Lv\./i.test(v));
      if (candidate) { teamName = candidate; break; }
    }
  }

  // IMPORTANT: Auto PK is read-only here. The button/toggle is never clicked.
  const apkLabel = [...document.querySelectorAll('span')].find(el => text(el) === 'Auto PK');
  const apkWidget = apkLabel?.parentElement?.parentElement;
  const apkImg = apkWidget?.querySelector('img[alt="Auto PK Tickets"], img[src*="/ui/autopk.webp"]');
  let apk = null;
  if (apkImg?.parentElement) {
    const values = [...apkImg.parentElement.querySelectorAll('span')].map(text).filter(v => /^\d[\d.,]*$/.test(v));
    // Positive APK renders a number beside the image.
    apk = values.length ? numberFrom(values[0]) : 0;
  } else if (apkWidget) {
    // In the game's zero-APK markup both the image and its numeric badge are
    // absent, while the Auto PK label and toggle remain. The toggle is read-only.
    apk = 0;
  }

  return {
    teamName,
    level,
    expCurrent,
    expMax,
    expPercent,
    tk: metricByImageAlt('Funds', 'Funds'),
    tix: metricByImageAlt('Ticket', 'Tickets'),
    salary: metricByImageAlt('Used Salary', 'Salary'),
    salaryCap: metricByImageAlt('Salary Cap', 'Salary Cap'),
    teamValue: metricByImageAlt('Value', 'Value'),
    apk,
    stadiumReady: Boolean(document.querySelector('img[alt="Agent"], img[src*="/stadium/scout.webp"]'))
  };
}

// the signed-in session of the page (NextAuth), or null
async function readSession() {
  for (const endpoint of ['/api/auth/session', '/api/session']) {
    try {
      const response = await fetch(endpoint, { credentials: 'include', cache: 'no-store' });
      if (response.ok) {
        const json = await response.json();
        if (json?.user?.id) return json;
      }
    } catch {}
  }
  return null;
}

// the Cloudflare Turnstile widget's token (empty until it has passed)
function turnstileValue() { return (document.querySelector('input[name="cf-turnstile-response"]') || {}).value || ''; }
// no Turnstile on the page (taken off the login 2026-12-22): nothing to wait for
function turnstileFilled() { const field = document.querySelector('input[name="cf-turnstile-response"]'); if (!field && !window.turnstile && !document.querySelector('script[src*="challenges.cloudflare.com"], iframe[src*="challenges.cloudflare.com"]')) return true; return Boolean(field && field.value); }
function turnstileReset() { if (window.turnstile) window.turnstile.reset(); }
function clickElement(el) { el.click(); return true; }

module.exports = { readStadiumTelemetry, readSession, turnstileValue, turnstileFilled, turnstileReset, clickElement };
