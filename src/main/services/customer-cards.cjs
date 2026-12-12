// Müşteri › Kartlar (user 2026-12-12): the same Kartlar page (cards, synthesis, activation) for the
// customer accounts, next to the user's own. It is a second set of the three services over a view of
// the store: its own files (customer-cards.json …), its own settings, only the Müşteri-role accounts
// and its own chosen account in place of Ana Hesap. Both sets can run at the same time. Full only.
const { CardsService } = require('./cards-service.cjs');
const { SynthesisService } = require('./synthesis-service.cjs');
const { ActivateService } = require('./activate-service.cjs');

const FILE_KEY = { cards: 'customerCards', cardRoles: 'customerCardRoles', cardMetadata: 'customerCardMetadata', synthesisData: 'customerSynthesis' };
// the settings the three services read and write; kept apart from the user's own
const OWN_SETTINGS = ['synthLevels', 'synthFast', 'synthMaxedNoTeam', 'activateLevels', 'activateReport'];

function storeView(store, customerIds) {
  const own = () => store._get('customerCardSettings', {});
  const saveOwn = v => store._save('customerCardSettings', v);
  const accounts = () => { const ids = new Set(customerIds()); return store.getAccounts().filter(a => ids.has(a.id)); };
  const chosen = () => { const list = accounts(); const id = own().accountId; return list.some(a => a.id === id) ? id : (list[0]?.id || null); };
  return {
    revision: key => store.revision(FILE_KEY[key] || key),
    getCards: () => store._get('customerCards', { version: 1, updatedAt: null, players: {} }),
    saveCards: v => store._save('customerCards', v),
    getCardRoles: () => store._get('customerCardRoles', []),
    saveCardRoles: v => store._save('customerCardRoles', v),
    getCardMetadata: () => store._get('customerCardMetadata', { version: 1, players: {}, trackedTeams: [] }),
    saveCardMetadata: v => store._save('customerCardMetadata', v),
    getSynthesisData: () => store._get('customerSynthesis', null),
    saveSynthesisData: v => store._save('customerSynthesis', v),
    getAccounts: accounts,
    getAccountProfile: () => ({ ...store.getAccountProfile(), mainAccountId: chosen() }),
    getSettings: () => {
      const base = { ...(store.getSettings() || {}) };
      for (const k of OWN_SETTINGS) delete base[k];
      const o = own();
      for (const k of OWN_SETTINGS) if (k in o) base[k] = o[k];
      return base;
    },
    // only the services' own keys are kept here; the user's settings are never written from this side
    saveSettings: next => {
      const o = { ...own() };
      for (const k of OWN_SETTINGS) if (next && k in next) o[k] = next[k];
      saveOwn(o);
    },
    chosen,
    choose: id => { if (id && !accounts().some(a => a.id === id)) throw new Error('Bu hesap Müşteri rolünde değil.'); saveOwn({ ...own(), accountId: id || null }); },
    updateOwn: patch => { const o = { ...own() }; for (const k of OWN_SETTINGS) if (patch && k in patch) o[k] = patch[k]; saveOwn(o); }
  };
}

function createCustomerCards({ store, activity, sessions, customerIds, onChanged }) {
  const view = storeView(store, customerIds);
  const profile = { snapshot: () => ({ mainAccountId: view.chosen() }) };
  const cards = new CardsService({ store: view, activity, accountProfile: profile, sessions, onChanged });
  const synthesis = new SynthesisService({ store: view, activity, sessions, cards, onChanged, onDone: () => cards.refresh() });
  const activate = new ActivateService({ store: view, activity, sessions, cards, onChanged });
  const settings = () => { const s = view.getSettings(); const o = {}; for (const k of OWN_SETTINGS) if (k in s) o[k] = s[k]; return o; };
  return {
    cards, synthesis, activate, view,
    key: () => [store.revision('customerCards'), store.revision('customerCardRoles'), store.revision('customerCardMetadata'), store.revision('customerCardSettings'), JSON.stringify(cards.runtime)].join(':'),
    snapshot: () => ({ accountId: view.chosen(), cards: cards.snapshot(), synthesis: synthesis.snapshot(), activate: activate.snapshot(), settings: settings() }),
    stop: () => { try { synthesis.stop(); } catch {} try { activate.stop(); } catch {} }
  };
}

module.exports = { createCustomerCards, storeView, OWN_SETTINGS };
