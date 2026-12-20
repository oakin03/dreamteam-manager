// Kartlar sayfaları (user 2026-12-15): like the sheets of an Excel file, the Kartlar page can have
// more pages next to the first one. Every page is the whole Kartlar page (Takımlar, Oyuncu Listesi,
// Sentez, Aktive Et) with its own Ana Hesap, its own card scan, followed teams and synthesis /
// activation settings, kept in its own files; pages run at the same time. The first page is the
// user's own Kartlar data and cannot be deleted; the others are added, renamed and deleted freely.
// The roles and the players' roles are one list for every page (as on the Müşteri page).
// One account runs synthesis / activation on one page at a time (the game allows one synthesis
// every 5 s per account: two pages on it would make both fail).
const fs = require('fs');
const path = require('path');
const { CardsService } = require('./cards-service.cjs');
const { SynthesisService } = require('./synthesis-service.cjs');
const { ActivateService } = require('./activate-service.cjs');

// the settings the three services read and write; kept apart per page
const OWN_SETTINGS = ['synthLevels', 'synthFast', 'synthMaxedNoTeam', 'activateLevels', 'activateReport'];
const MAX_SHEETS = 30;
const MAX_NAME = 24;

// Müşteri › Kartlar has its own book of pages (user 2026-12-20): the same class with other keys and
// files, only the customer accounts, and the customer's "5★+ as No Team" star choice.
const keysOf = (id, kp = 'sheet') => ({ cards: `${kp}_${id}_cards`, meta: `${kp}_${id}_meta`, synth: `${kp}_${id}_synth`, settings: `${kp}_${id}_settings` });
const fileOf = (id, part, fp = 'card-sheet') => `${fp}-${id}-${part}.json`;

function sheetView(store, id, { keyPrefix = 'sheet', accounts: accountsOf = null, ownSettings = OWN_SETTINGS } = {}) {
  const OWN = ownSettings;
  const K = keysOf(id, keyPrefix);
  const own = () => store._get(K.settings, {});
  const saveOwn = v => store._save(K.settings, v);
  const accounts = () => (accountsOf ? accountsOf() : store.getAccounts());
  const chosen = () => { const list = accounts(); const a = own().accountId; return list.some(x => x.id === a) ? a : null; };
  return {
    revision: key => key === 'cardRoles' ? store.revision('cardRoles')
      : key === 'cardMetadata' ? store.revision('cardMetadata') * 1e6 + store.revision(K.meta)
      : key === 'cards' ? store.revision(K.cards) : key === 'synthesisData' ? store.revision(K.synth) : store.revision(key),
    getCards: () => store._get(K.cards, { version: 1, updatedAt: null, players: {} }),
    saveCards: v => store._save(K.cards, v),
    getCardRoles: () => store.getCardRoles(),
    saveCardRoles: v => store.saveCardRoles(v),
    // the players' roles are shared with the first page; the followed teams are the page's own
    getCardMetadata: () => {
      const real = store.getCardMetadata() || {};
      const mine = store._get(K.meta, { version: 1, players: {}, trackedTeams: [] }) || {};
      return { ...real, players: real.players || {}, trackedTeams: Array.isArray(mine.trackedTeams) ? mine.trackedTeams : [] };
    },
    saveCardMetadata: v => {
      const real = store.getCardMetadata() || {};
      store.saveCardMetadata({ ...real, players: v?.players || {} });
      const mine = store._get(K.meta, { version: 1, players: {}, trackedTeams: [] }) || {};
      store._save(K.meta, { ...mine, players: {}, trackedTeams: Array.isArray(v?.trackedTeams) ? v.trackedTeams : [] });
    },
    getSynthesisData: () => store._get(K.synth, null),
    saveSynthesisData: v => store._save(K.synth, v),
    getAccounts: accounts,
    getAccountProfile: () => ({ ...store.getAccountProfile(), mainAccountId: chosen() }),
    getSettings: () => {
      const base = { ...(store.getSettings() || {}) };
      for (const k of OWN) delete base[k];
      const o = own();
      for (const k of OWN) if (k in o) base[k] = o[k];
      return base;
    },
    // only the services' own keys are kept here; the user's settings are never written from a page
    saveSettings: next => {
      const o = { ...own() };
      for (const k of OWN) if (next && k in next) o[k] = next[k];
      saveOwn(o);
    },
    chosen,
    choose: accountId => { if (accountId && !accounts().some(a => a.id === accountId)) throw new Error('Account not found.'); saveOwn({ ...own(), accountId: accountId || null }); },
    updateOwn: patch => { const o = { ...own() }; for (const k of OWN) if (patch && k in patch) o[k] = patch[k]; saveOwn(o); },
    settingsOnly: () => { const s = own(); const o = {}; for (const k of OWN) if (k in s) o[k] = s[k]; return o; }
  };
}

class CardSheets {
  // first: { synthesis, activate, mainId() } of the first page (the user's own Kartlar services)
  // book options (customer book): listKey / listFile, keyPrefix / filePrefix of the pages' files,
  // accounts() the pages may choose, starChoice for synthesis, ownSettings kept per page,
  // extraBusy(accountId) → the name of a page of the OTHER book running on that account
  constructor({ store, activity, sessions, onChanged, first, createSocket, listKey = 'cardSheets', listFile = 'card-sheets.json', keyPrefix = 'sheet', filePrefix = 'card-sheet', accounts = null, starChoice = false, ownSettings = OWN_SETTINGS, extraBusy = null }) {
    Object.assign(this, { store, activity, sessions, createSocket, first, listKey, keyPrefix, filePrefix, accountsOf: accounts, starChoice, ownSettings, extraBusy });
    this.onChanged = onChanged || (() => {});
    this.sheets = new Map();
    this._rev = 0;
    store.files[listKey] ||= path.join(store.baseDir, listFile);
    for (const s of this._list()) this._open(s.id);
  }
  _list() { const v = this.store._get(this.listKey, { sheets: [] }); return Array.isArray(v?.sheets) ? v.sheets : []; }
  _saveList(list) { this.store._save(this.listKey, { sheets: list }); this._rev++; }
  _keys(id) { return keysOf(id, this.keyPrefix); }
  _register(id) {
    for (const [part, key] of Object.entries(this._keys(id))) this.store.files[key] ||= path.join(this.store.baseDir, fileOf(id, part, this.filePrefix));
  }
  _open(id) {
    if (this.sheets.has(id)) return this.sheets.get(id);
    this._register(id);
    const view = sheetView(this.store, id, { keyPrefix: this.keyPrefix, accounts: this.accountsOf, ownSettings: this.ownSettings });
    const profile = { snapshot: () => ({ mainAccountId: view.chosen() }) };
    const cards = new CardsService({ store: view, activity: this.activity, accountProfile: profile, sessions: this.sessions, createSocket: this.createSocket, onChanged: this.onChanged, sharedRoles: true });
    const synthesis = new SynthesisService({ store: view, activity: this.activity, sessions: this.sessions, cards, createSocket: this.createSocket, onChanged: this.onChanged, starChoice: this.starChoice, onDone: () => cards.refresh() });
    const activate = new ActivateService({ store: view, activity: this.activity, sessions: this.sessions, cards, createSocket: this.createSocket, onChanged: this.onChanged });
    const sheet = { id, view, cards, synthesis, activate };
    this.sheets.set(id, sheet);
    return sheet;
  }
  get(id) { const s = this.sheets.get(id); if (!s) throw new Error('This page no longer exists.'); return s; }

  // the account a page's synthesis / activation is working on now (null when idle)
  _busyAccounts(sheet) {
    const out = [];
    const syn = sheet.synthesis.snapshot();
    if (syn.running) out.push(syn.run?.accountId || sheet.view.chosen());
    if (sheet.activate.snapshot().running) out.push(sheet.activate.accountId || sheet.view.chosen());
    return out.filter(Boolean);
  }
  // another page (the first one included) runs synthesis / activation on this account
  busyElsewhere(accountId, exceptId = null) {
    if (!accountId) return null;
    if (exceptId !== 'first') {
      const f = this.first || {};
      const fs1 = f.synthesis?.snapshot?.();
      const fa = f.activate?.snapshot?.();
      if ((fs1?.running && (fs1.run?.accountId || f.mainId?.()) === accountId) || (fa?.running && (f.activate.accountId || f.mainId?.()) === accountId)) return 'first';
    }
    for (const s of this.sheets.values()) if (s.id !== exceptId && this._busyAccounts(s).includes(accountId)) return s.id;
    return null;
  }
  _nameOf(id) { if (id === 'first') return '1'; return this._list().find(s => s.id === id)?.name || id; }
  _guard(sheet) {
    const acc = sheet.view.chosen();
    if (!acc) throw new Error('Choose the main account first.');
    const other = this.busyElsewhere(acc, sheet.id);
    if (other) throw new Error(`This account already runs synthesis / activation on page "${this._nameOf(other)}".`);
    const ext = this.extraBusy?.(acc);
    if (ext) throw new Error(`This account already runs synthesis / activation on page "${ext}".`);
  }
  synthesisStart(id, options) { const s = this.get(id); this._guard(s); return s.synthesis.start(options || {}); }
  activateStart(id, options) {
    const s = this.get(id); this._guard(s);
    s.activate.accountId = s.view.chosen();
    return s.activate.start(options || {});
  }

  add(name) {
    const list = this._list();
    if (list.length + 1 >= MAX_SHEETS) throw new Error(`At most ${MAX_SHEETS} pages.`);
    const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    const clean = String(name || '').trim().slice(0, MAX_NAME) || String(list.length + 2);
    this._saveList([...list, { id, name: clean }]);
    this._open(id);
    this.onChanged();
    return this.snapshot();
  }
  rename(id, name) {
    const clean = String(name || '').trim().slice(0, MAX_NAME);
    if (!clean) throw new Error('Write a name.');
    const list = this._list();
    if (!list.some(s => s.id === id)) throw new Error('This page no longer exists.');
    this._saveList(list.map(s => s.id === id ? { ...s, name: clean } : s));
    this.onChanged();
    return this.snapshot();
  }
  // a page that runs synthesis / activation must be stopped first; its files go with it
  remove(id) {
    const s = this.get(id);
    if (s.synthesis.snapshot().running || s.activate.snapshot().running) throw new Error('Stop the synthesis / activation of this page first.');
    this._saveList(this._list().filter(x => x.id !== id));
    this.sheets.delete(id);
    for (const [part, key] of Object.entries(this._keys(id))) {
      this.store.cache?.delete(key); this.store.dirty?.delete(key); this.store.dueAt?.delete(key);
      try { fs.rmSync(path.join(this.store.baseDir, fileOf(id, part, this.filePrefix)), { force: true }); } catch {}
      delete this.store.files[key];
    }
    this.onChanged();
    return this.snapshot();
  }
  stop() { for (const s of this.sheets.values()) { try { s.synthesis.stop(); } catch {} try { s.activate.stop(); } catch {} } }
  isRunning() { return [...this.sheets.values()].some(s => s.synthesis.snapshot().running || s.activate.snapshot().running); }

  // changes when the list, a page's files or a page's live runs change (the cards of 600 players are
  // sent only then)
  key() {
    const parts = [this._rev, this.store.revision(this.listKey), this.store.revision('cardRoles'), this.store.revision('cardMetadata')];
    for (const s of this.sheets.values()) {
      const K = this._keys(s.id);
      parts.push(s.id, this.store.revision(K.cards), this.store.revision(K.meta), this.store.revision(K.synth), this.store.revision(K.settings), JSON.stringify(s.cards.runtime), JSON.stringify(s.synthesis.run), JSON.stringify(s.activate.run), s.synthesis.snapshot().running, s.activate.snapshot().running);
    }
    return parts.join(':');
  }
  snapshot() {
    return this._list().filter(x => this.sheets.has(x.id)).map(x => {
      const s = this.sheets.get(x.id);
      const accountId = s.view.chosen();
      return { id: x.id, name: x.name, accountId, accountName: accountId ? (this.store.getAccounts().find(a => a.id === accountId)?.name || null) : null, cards: s.cards.snapshot(), synthesis: s.synthesis.snapshot(), activate: s.activate.snapshot(), settings: s.view.settingsOnly() };
    });
  }
  // light list for pages that only need the names and what runs
  brief() {
    return this._list().filter(x => this.sheets.has(x.id)).map(x => { const s = this.sheets.get(x.id); return { id: x.id, name: x.name, running: s.synthesis.snapshot().running || s.activate.snapshot().running }; });
  }
}

module.exports = { CardSheets, sheetView, OWN_SETTINGS, MAX_SHEETS };
