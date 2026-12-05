// Kartlar edition preload: only the channels the Cards page and its "Hesap ekle" form use
// (main-cards.cjs / cards-backend.cjs answer them). Nothing else of the full app is reachable.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('dreamteam', {
  bootstrap: () => ipcRenderer.invoke('app:bootstrap'),
  refresh: () => ipcRenderer.invoke('app:refresh'),
  onState: (callback) => {
    const handler = (_event, state) => callback(state);
    ipcRenderer.on('app:state', handler);
    return () => ipcRenderer.removeListener('app:state', handler);
  },
  app: {
    refocus: () => ipcRenderer.invoke('app:refocus')
  },
  accounts: {
    add: (payload) => ipcRenderer.invoke('accounts:add', payload),
    remove: (id) => ipcRenderer.invoke('accounts:remove', id),
    setMain: (id) => ipcRenderer.invoke('accounts:set-main', id)
  },
  cards: {
    refresh: () => ipcRenderer.invoke('cards:refresh'),
    reset: () => ipcRenderer.invoke('cards:reset'),
    addRole: (name, color) => ipcRenderer.invoke('cards:add-role', { name, color }),
    updateRole: (id, patch) => ipcRenderer.invoke('cards:update-role', { id, patch }),
    deleteRole: (id) => ipcRenderer.invoke('cards:delete-role', id),
    setPlayerRoles: (playerKey, roleIds) => ipcRenderer.invoke('cards:set-player-roles', { playerKey, roleIds }),
    setHiddenRoles: (playerKey, roleIds) => ipcRenderer.invoke('cards:set-hidden-roles', { playerKey, roleIds }),
    setTrackedTeams: (teams) => ipcRenderer.invoke('cards:set-tracked-teams', teams)
  },
  synthesis: {
    start: (options) => ipcRenderer.invoke('synthesis:start', options),
    stop: () => ipcRenderer.invoke('synthesis:stop')
  },
  activate: {
    start: (options) => ipcRenderer.invoke('activate:start', options),
    stop: () => ipcRenderer.invoke('activate:stop'),
    levels: (levels) => ipcRenderer.invoke('activate:levels', levels)
  },
  settings: {
    update: (patch) => ipcRenderer.invoke('settings:update', patch)
  }
});
