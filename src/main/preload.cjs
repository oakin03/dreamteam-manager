const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('dreamteam', {
  bootstrap: () => ipcRenderer.invoke('app:bootstrap'),
  refresh: () => ipcRenderer.invoke('app:refresh'),
  resyncState: (keys) => ipcRenderer.send('app:state-resync', keys),
  routes: {
    save: (proxies) => ipcRenderer.invoke('routes:save', proxies),
    check: (id) => ipcRenderer.invoke('routes:check', id),
    prepare: (id) => ipcRenderer.invoke('routes:prepare', id),
    online: (route) => ipcRenderer.invoke('routes:online', route),
    pickKey: () => ipcRenderer.invoke('routes:pick-key')
  },
  onState: (callback) => {
    // the ack comes after the page has handled it (React draws in the task before), so
    // the next state is sent only when the page is ready for it
    const handler = (_event, state) => { try { callback(state); } finally { setTimeout(() => ipcRenderer.send('app:state-ack'), 0); } };
    ipcRenderer.on('app:state', handler);
    return () => ipcRenderer.removeListener('app:state', handler);
  },
  // @strip-begin(match)
  onAutoTradeHotkey: (callback) => {
    const handler = (_event, action) => callback(action);
    ipcRenderer.on('auto-trade:hotkey', handler);
    return () => ipcRenderer.removeListener('auto-trade:hotkey', handler);
  },
  // @strip-end
  buy: {
    buy: (accountId, ticket) => ipcRenderer.invoke('buy:buy', { accountId, ticket }),
    sell: (entryId, price, currency) => ipcRenderer.invoke('buy:sell', { entryId, price, currency }),
    cheapest: (query) => ipcRenderer.invoke('buy:cheapest', query),
    removeBought: (ids) => ipcRenderer.invoke('buy:remove-bought', ids),
    bulkBuy: (accountId, tickets, convert) => ipcRenderer.invoke('buy:bulk-buy', { accountId, tickets, convert }),
    stopBulk: () => ipcRenderer.invoke('buy:stop-bulk'),
    clearBulk: () => ipcRenderer.invoke('buy:clear-bulk'),
    convert: (entryId) => ipcRenderer.invoke('buy:convert', entryId),
    fire: (ids) => ipcRenderer.invoke('buy:fire', ids),
    addWatch: (players) => ipcRenderer.invoke('buy:add-watch', players), // @strip(basic,match)
    updateWatch: (id, patch) => ipcRenderer.invoke('buy:update-watch', { id, patch }), // @strip(basic,match)
    addRange: (id) => ipcRenderer.invoke('buy:add-range', id), // @strip(basic,match)
    removeWatch: (ids) => ipcRenderer.invoke('buy:remove-watch', ids), // @strip(basic,match)
    setConfig: (patch) => ipcRenderer.invoke('buy:set-config', patch), // @strip(basic,match)
    startAuto: (options) => ipcRenderer.invoke('buy:start-auto', options), // @strip(basic,match)
    stopAuto: () => ipcRenderer.invoke('buy:stop-auto'), // @strip(basic,match)
    clearMissed: (ids) => ipcRenderer.invoke('buy:clear-missed', ids) // @strip(basic,match)
  },
  activityArchive: {
    days: () => ipcRenderer.invoke('activity:days'),
    day: (day) => ipcRenderer.invoke('activity:day', day),
    search: (text) => ipcRenderer.invoke('activity:search', text),
    openFolder: () => ipcRenderer.invoke('activity:open-folder'),
    exportReport: () => ipcRenderer.invoke('activity:export'),
    summary: (day) => ipcRenderer.invoke('summary:day', day)
  },
  app: {
    factoryReset: (options) => ipcRenderer.invoke('app:factory-reset', options),
    pauseAll: () => ipcRenderer.invoke('app:pause-all'),
    refocus: () => ipcRenderer.invoke('app:refocus'),
    resumeAll: () => ipcRenderer.invoke('app:resume-all')
  },
  props: {
    run: (accountId) => ipcRenderer.invoke('props:run', accountId),
    stop: (accountId) => ipcRenderer.invoke('props:stop', accountId),
    bags: (accountIds) => ipcRenderer.invoke('props:bags', accountIds),
    options: (patch) => ipcRenderer.invoke('props:options', patch)
  },
  activate: {
    start: (options) => ipcRenderer.invoke('activate:start', options),
    stop: () => ipcRenderer.invoke('activate:stop'),
    levels: (levels) => ipcRenderer.invoke('activate:levels', levels)
  },
  synthesis: {
    start: (options) => ipcRenderer.invoke('synthesis:start', options),
    stop: () => ipcRenderer.invoke('synthesis:stop')
  },
  tower: {
    start: (accountIds) => ipcRenderer.invoke('tower:start', accountIds),
    stop: (accountIds) => ipcRenderer.invoke('tower:stop', accountIds)
  },
  boss: {
    start: (plan) => ipcRenderer.invoke('boss:start', plan),
    stop: () => ipcRenderer.invoke('boss:stop'),
    status: (accountIds) => ipcRenderer.invoke('boss:status', accountIds)
  },
  valuePredict: {
    refresh: () => ipcRenderer.invoke('vp:refresh')
  },
  dailySlot: {
    scan: (ids) => ipcRenderer.invoke('slot:scan', ids),
    spin: (ids) => ipcRenderer.invoke('slot:spin', ids),
    stop: () => ipcRenderer.invoke('slot:stop')
  },
  game: {
    probeNow: () => ipcRenderer.invoke('game:probe-now')
  },
  // Owner license panel (full edition only; the handlers exist only there).
  // @strip-begin(pro,basic,match)
  licenseAdmin: {
    overview: () => ipcRenderer.invoke('licenseAdmin:overview'),
    createLicense: (p) => ipcRenderer.invoke('licenseAdmin:createLicense', p),
    updateLicense: (p) => ipcRenderer.invoke('licenseAdmin:updateLicense', p),
    deleteLicense: (key) => ipcRenderer.invoke('licenseAdmin:deleteLicense', key),
    machine: (p) => ipcRenderer.invoke('licenseAdmin:machine', p)
  },
  // @strip-end
  // @strip-begin(match)
  apk: {
    start: (config) => ipcRenderer.invoke('apk:start', config),
    scan: (ids) => ipcRenderer.invoke('apk:scan', ids),
    stop: () => ipcRenderer.invoke('apk:stop'),
    pause: (on) => ipcRenderer.invoke('apk:pause', on),
    continue: () => ipcRenderer.invoke('apk:continue'),
    saveConfig: (config) => ipcRenderer.invoke('apk:save-config', config)
  },
  // @strip-end
  // @strip-begin(match)
  tk: {
    start: (config) => ipcRenderer.invoke('tk:start', config),
    stop: () => ipcRenderer.invoke('tk:stop'),
    loopStart: (config) => ipcRenderer.invoke('tk:loop-start', config),
    loopStop: () => ipcRenderer.invoke('tk:loop-stop'),
    pause: (on) => ipcRenderer.invoke('tk:pause', on),
    continue: () => ipcRenderer.invoke('tk:continue'),
    loopPause: (on) => ipcRenderer.invoke('tk:loop-pause', on),
    loopContinue: () => ipcRenderer.invoke('tk:loop-continue')
  },
  // @strip-end
  pro: {
    start: (plan) => ipcRenderer.invoke('pro:start', plan),
    stop: () => ipcRenderer.invoke('pro:stop'),
    status: (accountIds) => ipcRenderer.invoke('pro:status', accountIds),
    createHof: (accountId) => ipcRenderer.invoke('pro:createHof', accountId),
    reset: (accountIds) => ipcRenderer.invoke('pro:reset', accountIds)
  },
  magic: {
    start: (plan) => ipcRenderer.invoke('magic:start', plan),
    stop: () => ipcRenderer.invoke('magic:stop'),
    status: (accountIds) => ipcRenderer.invoke('magic:status', accountIds)
  },
  // @strip-begin(match)
  big3: {
    scan: (accountIds) => ipcRenderer.invoke('big3:scan', { accountIds }),
    setup: (accountIds) => ipcRenderer.invoke('big3:setup', { accountIds }),
    enable: (on) => ipcRenderer.invoke('big3:enable', { on }),
    bonus: (accountId, type) => ipcRenderer.invoke('big3:bonus', { accountId, type })
  },
  // @strip-end
  // @strip-begin(match)
  alliance: {
    snapshot: () => ipcRenderer.invoke('alliance:snapshot'),
    scan: () => ipcRenderer.invoke('alliance:scan'),
    readTk: (accountIds) => ipcRenderer.invoke('alliance:read-tk', { accountIds }),
    info: (allianceId) => ipcRenderer.invoke('alliance:info', { allianceId }),
    donate: (allianceId, items) => ipcRenderer.invoke('alliance:donate', { allianceId, items }),
    upgrade: (allianceId, buildingType) => ipcRenderer.invoke('alliance:upgrade', { allianceId, buildingType }),
    requests: (allianceId) => ipcRenderer.invoke('alliance:requests', { allianceId }),
    answer: (allianceId, ids, accept) => ipcRenderer.invoke('alliance:answer', { allianceId, ids, accept }),
    points: () => ipcRenderer.invoke('alliance:points')
  },
  // @strip-end
  // @strip-begin(match)
  office: {
    status: (accountIds, teamIds) => ipcRenderer.invoke('office:status', { accountIds, teamIds }),
    selectCoach: (accountId, coachId) => ipcRenderer.invoke('office:select-coach', { accountId, coachId }),
    coachTick: (accountId) => ipcRenderer.invoke('office:coach-tick', { accountId }),
    tacticsRead: (accountIds) => ipcRenderer.invoke('office:tactics-read', { accountIds }),
    tacticsSwap: (accountIds) => ipcRenderer.invoke('office:tactics-swap', { accountIds }),
    big3Tick: (accountId, teamId) => ipcRenderer.invoke('office:big3-tick', { accountId, teamId }),
    bonus: (accountId, teamId, type) => ipcRenderer.invoke('office:bonus', { accountId, teamId, type }),
    setActive: (accountId, on) => ipcRenderer.invoke('office:active', { accountId, on }),
    readTeam: (accountId, teamId) => ipcRenderer.invoke('office:read-team', { accountId, teamId }),
    superPlayers: (accountId) => ipcRenderer.invoke('office:super-players', { accountId }),
    superSet: (accountId, playerIds) => ipcRenderer.invoke('office:super-set', { accountId, playerIds }),
    superBonus: (accountId, type) => ipcRenderer.invoke('office:super-bonus', { accountId, type }),
    superActive: (accountId, on) => ipcRenderer.invoke('office:super-active', { accountId, on }),
    superTick: (accountId) => ipcRenderer.invoke('office:super-tick', { accountId })
  },
  // @strip-end
  skills: {
    view: (accountId) => ipcRenderer.invoke('skills:view', { accountId }),
    learn: (accountId) => ipcRenderer.invoke('skills:learn', { accountId }),
    shuffle: (accountId, containerId) => ipcRenderer.invoke('skills:shuffle', { accountId, containerId }),
    lock: (accountId, containerId, slot, locked) => ipcRenderer.invoke('skills:lock', { accountId, containerId, slot, locked }),
    assign: (accountId, containerId, playerId) => ipcRenderer.invoke('skills:assign', { accountId, containerId, playerId }),
    auto: (accountIds, plan, scope) => ipcRenderer.invoke('skills:auto', { accountIds, plan, scope }),
    autoStop: () => ipcRenderer.invoke('skills:auto-stop'),
    catalog: () => ipcRenderer.invoke('skills:catalog')
  },
  pricing: { save: (pricing) => ipcRenderer.invoke('pricing:save', pricing) },
  // Kartlar sayfaları (user 2026-12-15): the other pages of the Kartlar page, every call names its page
  cardSheets: {
    add: (name) => ipcRenderer.invoke('csheets:add', name),
    rename: (id, name) => ipcRenderer.invoke('csheets:rename', { id, name }),
    remove: (id) => ipcRenderer.invoke('csheets:remove', id),
    choose: (id, accountId) => ipcRenderer.invoke('csheet:choose', { id, accountId }),
    settings: (id, patch) => ipcRenderer.invoke('csheet:settings', { id, patch }),
    refresh: (id) => ipcRenderer.invoke('csheet:refresh', id),
    reset: (id) => ipcRenderer.invoke('csheet:reset', id),
    addRole: (id, name, color) => ipcRenderer.invoke('csheet:add-role', { id, name, color }),
    updateRole: (id, roleId, patch) => ipcRenderer.invoke('csheet:update-role', { id, roleId, patch }),
    deleteRole: (id, roleId) => ipcRenderer.invoke('csheet:delete-role', { id, roleId }),
    setPlayerRoles: (id, playerKey, roleIds) => ipcRenderer.invoke('csheet:set-player-roles', { id, playerKey, roleIds }),
    setHiddenRoles: (id, playerKey, roleIds) => ipcRenderer.invoke('csheet:set-hidden-roles', { id, playerKey, roleIds }),
    setTrackedTeams: (id, teams) => ipcRenderer.invoke('csheet:set-tracked-teams', { id, teams }),
    synthesisStart: (id, options) => ipcRenderer.invoke('csheet:synthesis-start', { id, options }),
    synthesisStop: (id) => ipcRenderer.invoke('csheet:synthesis-stop', id),
    activateStart: (id, options) => ipcRenderer.invoke('csheet:activate-start', { id, options }),
    activateStop: (id) => ipcRenderer.invoke('csheet:activate-stop', id),
    activateLevels: (id, levels) => ipcRenderer.invoke('csheet:activate-levels', { id, levels })
  },
  customerSheets: { // @strip(pro,basic,match)
    add: () => ipcRenderer.invoke('ccsheets:add'), // @strip(pro,basic,match)
    remove: (id) => ipcRenderer.invoke('ccsheets:remove', id), // @strip(pro,basic,match)
    choose: (id, accountId) => ipcRenderer.invoke('ccsheet:choose', { id, accountId }), // @strip(pro,basic,match)
    settings: (id, patch) => ipcRenderer.invoke('ccsheet:settings', { id, patch }), // @strip(pro,basic,match)
    refresh: (id) => ipcRenderer.invoke('ccsheet:refresh', id), // @strip(pro,basic,match)
    reset: (id) => ipcRenderer.invoke('ccsheet:reset', id), // @strip(pro,basic,match)
    addRole: (id, name, color) => ipcRenderer.invoke('ccsheet:add-role', { id, name, color }), // @strip(pro,basic,match)
    updateRole: (id, roleId, patch) => ipcRenderer.invoke('ccsheet:update-role', { id, roleId, patch }), // @strip(pro,basic,match)
    deleteRole: (id, roleId) => ipcRenderer.invoke('ccsheet:delete-role', { id, roleId }), // @strip(pro,basic,match)
    setPlayerRoles: (id, playerKey, roleIds) => ipcRenderer.invoke('ccsheet:set-player-roles', { id, playerKey, roleIds }), // @strip(pro,basic,match)
    setHiddenRoles: (id, playerKey, roleIds) => ipcRenderer.invoke('ccsheet:set-hidden-roles', { id, playerKey, roleIds }), // @strip(pro,basic,match)
    setTrackedTeams: (id, teams) => ipcRenderer.invoke('ccsheet:set-tracked-teams', { id, teams }), // @strip(pro,basic,match)
    synthesisStart: (id, options) => ipcRenderer.invoke('ccsheet:synthesis-start', { id, options }), // @strip(pro,basic,match)
    synthesisStop: (id) => ipcRenderer.invoke('ccsheet:synthesis-stop', id), // @strip(pro,basic,match)
    activateStart: (id, options) => ipcRenderer.invoke('ccsheet:activate-start', { id, options }), // @strip(pro,basic,match)
    activateStop: (id) => ipcRenderer.invoke('ccsheet:activate-stop', id), // @strip(pro,basic,match)
    activateLevels: (id, levels) => ipcRenderer.invoke('ccsheet:activate-levels', { id, levels }) // @strip(pro,basic,match)
  }, // @strip(pro,basic,match)
  customerCards: { // @strip(pro,basic,match)
    choose: (id) => ipcRenderer.invoke('ccards:choose', id), // @strip(pro,basic,match)
    settings: (patch) => ipcRenderer.invoke('ccards:settings', patch), // @strip(pro,basic,match)
    refresh: () => ipcRenderer.invoke('ccards:refresh'), // @strip(pro,basic,match)
    reset: () => ipcRenderer.invoke('ccards:reset'), // @strip(pro,basic,match)
    addRole: (name, color) => ipcRenderer.invoke('ccards:add-role', { name, color }), // @strip(pro,basic,match)
    updateRole: (id, patch) => ipcRenderer.invoke('ccards:update-role', { id, patch }), // @strip(pro,basic,match)
    deleteRole: (id) => ipcRenderer.invoke('ccards:delete-role', id), // @strip(pro,basic,match)
    setPlayerRoles: (playerKey, roleIds) => ipcRenderer.invoke('ccards:set-player-roles', { playerKey, roleIds }), // @strip(pro,basic,match)
    setHiddenRoles: (playerKey, roleIds) => ipcRenderer.invoke('ccards:set-hidden-roles', { playerKey, roleIds }), // @strip(pro,basic,match)
    setTrackedTeams: (teams) => ipcRenderer.invoke('ccards:set-tracked-teams', teams), // @strip(pro,basic,match)
    synthesisStart: (options) => ipcRenderer.invoke('ccards:synthesis-start', options), // @strip(pro,basic,match)
    synthesisStop: () => ipcRenderer.invoke('ccards:synthesis-stop'), // @strip(pro,basic,match)
    activateStart: (options) => ipcRenderer.invoke('ccards:activate-start', options), // @strip(pro,basic,match)
    activateStop: () => ipcRenderer.invoke('ccards:activate-stop'), // @strip(pro,basic,match)
    activateLevels: (levels) => ipcRenderer.invoke('ccards:activate-levels', levels) // @strip(pro,basic,match)
  }, // @strip(pro,basic,match)
  customer: { set: (key, value) => ipcRenderer.invoke('customer:set', key, value), run: () => ipcRenderer.invoke('customer:run') }, // @strip(pro,basic,match)
  secret: {
    start: (accountIds) => ipcRenderer.invoke('secret:start', accountIds),
    stop: () => ipcRenderer.invoke('secret:stop'),
    status: (accountIds) => ipcRenderer.invoke('secret:status', accountIds),
    config: (patch) => ipcRenderer.invoke('secret:config', patch)
  },
  ascent: {
    start: (plan) => ipcRenderer.invoke('ascent:start', plan),
    stop: () => ipcRenderer.invoke('ascent:stop'),
    status: (accountIds) => ipcRenderer.invoke('ascent:status', accountIds),
    reset: (accountIds) => ipcRenderer.invoke('ascent:reset', accountIds)
  },
  goup: {
    start: (accountIds, options = {}) => ipcRenderer.invoke('goup:start', { accountIds, ...options }),
    stop: () => ipcRenderer.invoke('goup:stop'),
    status: (accountIds) => ipcRenderer.invoke('goup:status', accountIds)
  },
  quiz: {
    start: (accountIds) => ipcRenderer.invoke('quiz:start', accountIds),
    stop: () => ipcRenderer.invoke('quiz:stop'),
    answer: (accountId, letter) => ipcRenderer.invoke('quiz:answer', { accountId, letter })
  },
  social: {
    view: (accountId) => ipcRenderer.invoke('social:view', accountId),
    conversation: (accountId, friendId) => ipcRenderer.invoke('social:conversation', { accountId, friendId }),
    send: (accountId, friendId, text) => ipcRenderer.invoke('social:send', { accountId, friendId, text }),
    act: (accountId, action, targetId) => ipcRenderer.invoke('social:act', { accountId, action, targetId }),
    search: (accountId, text) => ipcRenderer.invoke('social:search', { accountId, text }),
    friendScout: (accountId, friendId) => ipcRenderer.invoke('social:friend-scout', { accountId, friendId }),
    friendSign: (accountId, friendId, playerId) => ipcRenderer.invoke('social:friend-sign', { accountId, friendId, playerId }),
    claimMail: (accountId, mailId) => ipcRenderer.invoke('social:claimMail', { accountId, mailId }),
    claimAllMail: () => ipcRenderer.invoke('social:claimAllMail'),
    passView: () => ipcRenderer.invoke('social:passView'),
    passScan: () => ipcRenderer.invoke('social:passScan'),
    passClaim: (accountId) => ipcRenderer.invoke('social:passClaim', { accountId }),
    poll: () => ipcRenderer.invoke('social:poll')
  },
  cheer: {
    send: (fromIds, targetId) => ipcRenderer.invoke('cheer:send', { fromIds, targetId }),
    start: (fromIds, targetIds) => ipcRenderer.invoke('cheer:start', { fromIds, targetIds }),
    stop: () => ipcRenderer.invoke('cheer:stop')
  },
  chat: {
    start: (config) => ipcRenderer.invoke('chat:start', config),
    stop: () => ipcRenderer.invoke('chat:stop')
  },
  pvp: {
    start: (accountIds) => ipcRenderer.invoke('pvp:start', accountIds),
    stop: () => ipcRenderer.invoke('pvp:stop'),
    status: (accountIds) => ipcRenderer.invoke('pvp:status', accountIds)
  },
  // @strip-begin(match)
  draft: {
    watch: () => ipcRenderer.invoke('draft:watch'),
    unwatch: () => ipcRenderer.invoke('draft:unwatch'),
    join: (accountId, slot) => ipcRenderer.invoke('draft:join', { accountId, slot }),
    pick: (accountId, playerId) => ipcRenderer.invoke('draft:pick', { accountId, playerId }),
    listPlayers: (accountId, items) => ipcRenderer.invoke('draft:list-players', { accountId, items }),
    clearDrafted: (accountId, source) => ipcRenderer.invoke('draft:clear-drafted', source ? { accountId, source } : accountId),
    firePlayers: (accountId, playerIds) => ipcRenderer.invoke('draft:fire-players', { accountId, playerIds }),
    toCards: (accountId, playerIds) => ipcRenderer.invoke('draft:to-cards', { accountId, playerIds })
  },
  // @strip-end
  dailyBatch: {
    start: (patch) => ipcRenderer.invoke('daily-batch:start', patch),
    stop: () => ipcRenderer.invoke('daily-batch:stop'),
    config: (patch) => ipcRenderer.invoke('daily-batch:config', patch)
  },
  // @strip-begin(match)
  autoDraft: {
    start: (patch) => ipcRenderer.invoke('auto-draft:start', patch),
    stop: () => ipcRenderer.invoke('auto-draft:stop'),
    config: (patch) => ipcRenderer.invoke('auto-draft:config', patch)
  },
  // @strip-end
  rosters: { refresh: () => ipcRenderer.invoke('rosters:refresh') },
  // @strip-begin(basic)
  rotation: {
    setMode: (mode, on) => ipcRenderer.invoke('rotation:set-mode', { mode, on }),
    setStyle: (style) => ipcRenderer.invoke('rotation:set-style', style),
    stop: (accountId) => ipcRenderer.invoke('rotation:stop', accountId),
    setRole: (mode, roleId, on) => ipcRenderer.invoke('rotation:set-role', { mode, roleId, on })
  },
  // @strip-end
  // @strip-begin(basic)
  tlive: { setAuto: (ids) => ipcRenderer.invoke('tlive:set-auto', ids),
    setRotation: (ids, on) => ipcRenderer.invoke('tlive:set-rotation', { ids, on })
  },
  ots: {
    setEnabled: (on) => ipcRenderer.invoke('ots:set-enabled', on),
    scan: () => ipcRenderer.invoke('ots:scan'),
    ranking: () => ipcRenderer.invoke('ots:ranking')
  },
  // @strip-end
  // @strip-begin(basic)
  hunter: {
    add: (players) => ipcRenderer.invoke('hunter:add', players),
    update: (playerId, patch) => ipcRenderer.invoke('hunter:update', { playerId, patch }),
    remove: (ids) => ipcRenderer.invoke('hunter:remove', ids),
    plan: (action) => ipcRenderer.invoke('hunter:plan', action),
    start: (opts) => ipcRenderer.invoke('hunter:start', opts || null),
    stop: (opts) => ipcRenderer.invoke('hunter:stop', opts || null),
    clearWarnings: () => ipcRenderer.invoke('hunter:clear-warnings'),
    clearWaiting: () => ipcRenderer.invoke('hunter:clear-waiting'),
    setAccounts: (opts) => ipcRenderer.invoke('hunter:set-accounts', opts),
    setRefresh: (patch) => ipcRenderer.invoke('hunter:set-refresh', patch),
    setEndTime: (time) => ipcRenderer.invoke('hunter:set-end', time),
    setOption: (patch) => ipcRenderer.invoke('hunter:set-option', patch),
    fillPlan: (opts) => ipcRenderer.invoke('hunter:fill-plan', opts || {}), // @strip(basic,match)
    fillPull: (opts) => ipcRenderer.invoke('hunter:fill-pull', opts || {}), // @strip(basic,match)
    fillSave: (fill) => ipcRenderer.invoke('hunter:fill-save', fill || {}), // @strip(basic,match)
  },
  // @strip-end
  injury: {
    scan: (ids) => ipcRenderer.invoke('injury:scan', ids),
    heal: (items, quantity) => ipcRenderer.invoke('injury:heal', { items, quantity }),
    swap: (ids) => ipcRenderer.invoke('injury:swap', ids),
    replace: (accountIds, action) => ipcRenderer.invoke('injury:replace', { accountIds, action }),
    decide: (decisions) => ipcRenderer.invoke('injury:decide', { decisions }),
    pageOpen: () => ipcRenderer.invoke('injury:page-open'),
    parkedFire: (items) => ipcRenderer.invoke('injury:parked-fire', items),
    parkedRelist: (items, price, currency) => ipcRenderer.invoke('injury:parked-relist', { items, price, currency }),
    parkedDrop: (items) => ipcRenderer.invoke('injury:parked-drop', items),
    settings: (patch) => ipcRenderer.invoke('injury:settings', patch),
    viewStart: (accountIds, max) => ipcRenderer.invoke('injury:view-start', { accountIds, max }),
    viewStop: () => ipcRenderer.invoke('injury:view-stop')
  },
  // @strip-begin(match)
  labor: {
    read: () => ipcRenderer.invoke('labor:read'),
    range: (playerId) => ipcRenderer.invoke('labor:range', playerId),
    apply: (options) => ipcRenderer.invoke('labor:apply', options)
  },
  // @strip-end
  // @strip-begin(match)
  bag: {
    read: (accountIds) => ipcRenderer.invoke('bag:read', { accountIds }),
    use: (accountIds, itemId) => ipcRenderer.invoke('bag:use', { accountIds, itemId }),
    status: (accountId) => ipcRenderer.invoke('bag:status', { accountId }),
    openCards: (accountIds, itemIds, count) => ipcRenderer.invoke('bag:open-cards', { accountIds, itemIds, count }),
    useFunds: (accountIds, itemIds, count) => ipcRenderer.invoke('bag:use-funds', { accountIds, itemIds, count }),
    useGifts: (accountIds, itemIds, count) => ipcRenderer.invoke('bag:use-gifts', { accountIds, itemIds, count })
  },
  shop: {
    read: (accountIds) => ipcRenderer.invoke('shop:read', { accountIds }),
    plans: (orders) => ipcRenderer.invoke('shop:plans', { orders }),
    buy: (orders) => ipcRenderer.invoke('shop:buy', { orders }),
    stop: () => ipcRenderer.invoke('shop:stop')
  },
  // @strip-end
  players: {
    refresh: () => ipcRenderer.invoke('players:refresh'),
    setRoles: (playerId, roleIds) => ipcRenderer.invoke('players:set-roles', { playerId, roleIds })
  },
  accounts: {
    add: (payload) => ipcRenderer.invoke('accounts:add', payload),
    update: (id, patch) => ipcRenderer.invoke('accounts:update', { id, patch }),
    reorder: (ids) => ipcRenderer.invoke('accounts:reorder', ids),
    remove: (id) => ipcRenderer.invoke('accounts:remove', id),
    start: (id) => ipcRenderer.invoke('accounts:start', id),
    stop: (id) => ipcRenderer.invoke('accounts:stop', id),
    startMany: (ids) => ipcRenderer.invoke('accounts:start-many', ids),
    stopMany: (ids) => ipcRenderer.invoke('accounts:stop-many', ids),
    pkCounts: (ids, value) => ipcRenderer.invoke('autoplay:pk-counts', { ids, value }),
    pkConfig: (patch) => ipcRenderer.invoke('autoplay:pk-config', patch),
    pkCloser: (route, accountId) => ipcRenderer.invoke('autoplay:pk-closer', { route, accountId }),
    selectTask: (id, taskId) => ipcRenderer.invoke('accounts:select-task', { id, taskId }),
    setMain: (id) => ipcRenderer.invoke('accounts:set-main', id),
    setRole: (id, role) => ipcRenderer.invoke('accounts:set-role', { id, role })
  },
  scout: {
    open: (accountId) => ipcRenderer.invoke('scout:open', accountId),
    refresh: (accountId) => ipcRenderer.invoke('scout:refresh', accountId),
    callback: (accountId) => ipcRenderer.invoke('scout:callback', accountId),
    sign: (accountId, playerKey) => ipcRenderer.invoke('scout:sign', { accountId, playerKey }),
    close: (accountId) => ipcRenderer.invoke('scout:close', accountId)
  },
  // @strip-begin(match)
  market: {
    scan: (accountIds, options) => ipcRenderer.invoke('market:scan', accountIds, options),
    claim: (accountIds, options) => ipcRenderer.invoke('market:claim', accountIds, options),
    loadRelist: (accountIds) => ipcRenderer.invoke('market:load-relist', accountIds),
    move: (ticketIds, targetId, mode) => ipcRenderer.invoke('market:move', { ticketIds, targetId, mode }), // @strip(match)
    moveStop: () => ipcRenderer.invoke('market:move-stop'), // @strip(match)
    movePause: () => ipcRenderer.invoke('market:move-pause'), // @strip(match)
    moveResume: () => ipcRenderer.invoke('market:move-resume'), // @strip(match)
    moveRetry: () => ipcRenderer.invoke('market:move-retry'), // @strip(match)
    relist: (items, options) => ipcRenderer.invoke('market:relist', items, options),
    clearRelist: () => ipcRenderer.invoke('market:clear-relist'),
    customerPick: (opts) => ipcRenderer.invoke('customer-pick:run', opts || {}), // @strip(pro,basic,match)
    customerScan: (opts) => ipcRenderer.invoke('customer-pick:scan', opts || {}), // @strip(pro,basic,match)
    customerAvail: (opts) => ipcRenderer.invoke('customer-pick:avail', opts || {}), // @strip(pro,basic,match)
    customerSave: (patch) => ipcRenderer.invoke('customer-pick:save', patch || {}), // @strip(pro,basic,match)
    removeListings: (ticketIds, options) => ipcRenderer.invoke('market:remove', ticketIds, options),
    stop: () => ipcRenderer.invoke('market:stop')
  },
  // @strip-end
  // @strip-begin(match)
  cardFactory: {
    config: (patch) => ipcRenderer.invoke('card-factory:config', patch),
    tkCheck: (patch) => ipcRenderer.invoke('card-factory:tk-check', patch),
    start: (config, fresh, force) => ipcRenderer.invoke('card-factory:start', { config, fresh, force: Boolean(force) }),
    stop: (force) => ipcRenderer.invoke('card-factory:stop', { force: Boolean(force) }),
    finish: () => ipcRenderer.invoke('card-factory:finish'),
    benches: () => ipcRenderer.invoke('card-factory:benches'),
    prepare: (picks) => ipcRenderer.invoke('card-factory:prepare', picks),
    setEndTime: (time) => ipcRenderer.invoke('card-factory:set-end', time),
    resetCount: () => ipcRenderer.invoke('card-factory:reset-count')
  },
  // @strip-end
  // @strip-begin(match)
  autoTrade: {
    preflight: (options) => ipcRenderer.invoke('auto-trade:preflight', options),
    prepare: (options) => ipcRenderer.invoke('auto-trade:prepare', options),
    stopPrepare: () => ipcRenderer.invoke('auto-trade:stop-prepare'),
    clearPrepare: () => ipcRenderer.invoke('auto-trade:clear-prepare'),
    start: (options) => ipcRenderer.invoke('auto-trade:start', options),
    pause: () => ipcRenderer.invoke('auto-trade:pause'),
    resume: () => ipcRenderer.invoke('auto-trade:resume'),
    stop: () => ipcRenderer.invoke('auto-trade:stop'),
    continue: () => ipcRenderer.invoke('auto-trade:continue'),
    setEndTime: (time) => ipcRenderer.invoke('auto-trade:set-end', time),
    reset: () => ipcRenderer.invoke('auto-trade:reset'),
    resetCards: () => ipcRenderer.invoke('auto-trade:reset-cards'),
    respondListing: (items) => ipcRenderer.invoke('auto-trade:respond-listing', items),
    respondRole: (dir) => ipcRenderer.invoke('auto-trade:respond-role', dir),
    listPlayers: (accountId, items) => ipcRenderer.invoke('auto-trade:list-players', { accountId, items }),
    firePlayer: (accountId, playerId) => ipcRenderer.invoke('auto-trade:fire-player', { accountId, playerId }),
    savePricing: (pricing) => ipcRenderer.invoke('auto-trade:save-pricing', pricing),
    saveDraft: form => ipcRenderer.invoke('auto-trade:save-draft', form),
    friendSync: () => ipcRenderer.invoke('auto-trade:friend-sync'),
    firePlayers: (accountId, playerIds) => ipcRenderer.invoke('auto-trade:fire-players', { accountId, playerIds }),
    attention: (kind) => ipcRenderer.invoke('auto-trade:attention', kind)
  },
  // @strip-end
  // @strip-begin(basic)
  signup: {
    create: (form) => ipcRenderer.invoke('signup:create', form),
    stop: () => ipcRenderer.invoke('signup:stop')
  },
  // @strip-end
  equipment: {
    batch: (opts) => ipcRenderer.invoke('equipment:batch', opts),
    batchStop: () => ipcRenderer.invoke('equipment:batch-stop'),
    materials: (opts) => ipcRenderer.invoke('equipment:materials', opts),
    dismantle: (opts) => ipcRenderer.invoke('equipment:dismantle', opts),
    outfit: (opts) => ipcRenderer.invoke('equipment:outfit', opts),
    starterEnhance: (opts) => ipcRenderer.invoke('equipment:starter-enhance', opts),
    exclusiveScan: (opts) => ipcRenderer.invoke('equipment:exclusive-scan', opts),
    exclusiveCraft: (opts) => ipcRenderer.invoke('equipment:exclusive-craft', opts),
    convertBatch: (opts) => ipcRenderer.invoke('equipment:convert-batch', opts),
    refineBatch: (opts) => ipcRenderer.invoke('equipment:refine-batch', opts),
    many: (opts) => ipcRenderer.invoke('equipment:many', opts),
    equip: (playerId, inventoryId) => ipcRenderer.invoke('equipment:equip', { playerId, inventoryId }),
    unequip: (playerId, slot) => ipcRenderer.invoke('equipment:unequip', { playerId, slot }),
    quickEquip: (playerIds) => ipcRenderer.invoke('equipment:quick-equip', playerIds),
    unequipAll: () => ipcRenderer.invoke('equipment:unequip-all'),
    open: (accountId) => ipcRenderer.invoke('equipment:open', accountId),
    scan: () => ipcRenderer.invoke('equipment:scan'),
    close: () => ipcRenderer.invoke('equipment:close'),
    stop: () => ipcRenderer.invoke('equipment:stop'),
    recipes: () => ipcRenderer.invoke('equipment:recipes'),
    convert: (rarity, conversions) => ipcRenderer.invoke('equipment:convert', { rarity, conversions }),
    craft: (recipeId, count) => ipcRenderer.invoke('equipment:craft', { recipeId, count }),
    enchant: (inventoryId) => ipcRenderer.invoke('equipment:enchant', inventoryId),
    enhance: (inventoryId, target) => ipcRenderer.invoke('equipment:enhance', { inventoryId, target }),
    enhanceRate: (inventoryId) => ipcRenderer.invoke('equipment:enhance-rate', inventoryId),
    refineDetails: (inventoryId) => ipcRenderer.invoke('equipment:refine-details', inventoryId),
    refine: (inventoryId) => ipcRenderer.invoke('equipment:refine', inventoryId),
    register: (collectionId) => ipcRenderer.invoke('equipment:register', collectionId),
    plan: (collectionId, slot) => ipcRenderer.invoke('equipment:plan', collectionId, slot),
    prepare: (collectionId, slot) => ipcRenderer.invoke('equipment:prepare', collectionId, slot)
  },
  // @strip-begin(basic)
  tournamentLevel: {
    check: (swap) => ipcRenderer.invoke('tournament-level:check', { swap }),
    setAuto: (on) => ipcRenderer.invoke('tournament-level:auto', { on })
  },
  // @strip-end
  tournament: {
    start: (accountIds) => ipcRenderer.invoke('tournament:start', accountIds),
    stop: () => ipcRenderer.invoke('tournament:stop'),
    refresh: () => ipcRenderer.invoke('tournament:refresh')
  },
  // @strip-begin(match)
  trade: {
    saveAccount: (payload) => ipcRenderer.invoke('trade:save-account', payload),
    start: (options) => ipcRenderer.invoke('trade:start', options),
    stop: () => ipcRenderer.invoke('trade:stop'),
    clear: () => ipcRenderer.invoke('trade:clear'),
    hold: (busy) => ipcRenderer.send('trade:hold', Boolean(busy))
  },
  // @strip-end
  cards: {
    refresh: () => ipcRenderer.invoke('cards:refresh'),
    choose: accountId => ipcRenderer.invoke('cards:choose', accountId),
    reset: () => ipcRenderer.invoke('cards:reset'),
    addRole: (name, color) => ipcRenderer.invoke('cards:add-role', { name, color }),
    updateRole: (id, patch) => ipcRenderer.invoke('cards:update-role', { id, patch }),
    deleteRole: (id) => ipcRenderer.invoke('cards:delete-role', id),
    setPlayerRoles: (playerKey, roleIds) => ipcRenderer.invoke('cards:set-player-roles', { playerKey, roleIds }),
    setHiddenRoles: (playerKey, roleIds) => ipcRenderer.invoke('cards:set-hidden-roles', { playerKey, roleIds }),
    setTrackedTeams: (teams) => ipcRenderer.invoke('cards:set-tracked-teams', teams),
    setCustomTeam: async () => false // removed 2026-11-05
  },
  tasks: {
    refresh: () => ipcRenderer.invoke('tasks:refresh'),
    openFolder: () => ipcRenderer.invoke('tasks:open-folder')
  },
  dataCleanup: {
    run: () => ipcRenderer.invoke('data-cleanup:run'),
    setDays: (days) => ipcRenderer.invoke('data-cleanup:set-days', days)
  },
  // @strip-begin(basic)
  schedules: {
    add: (payload) => ipcRenderer.invoke('schedules:add', payload),
    remove: (id) => ipcRenderer.invoke('schedules:remove', id),
    toggle: (id, enabled) => ipcRenderer.invoke('schedules:toggle', { id, enabled })
  },
  // @strip-end
  daily: {
    claimRewards: (accountIds) => ipcRenderer.invoke('daily:claim-rewards', accountIds),
    refreshTasks: (accountIds) => ipcRenderer.invoke('daily:refresh-tasks', accountIds)
  },
  settings: {
    update: (patch) => ipcRenderer.invoke('settings:update', patch),
    openDataFolder: () => ipcRenderer.invoke('settings:open-data-folder')
  },
  activity: { clear: () => ipcRenderer.invoke('activity:clear') }
});
