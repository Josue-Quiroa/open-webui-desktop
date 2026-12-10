const { contextBridge, ipcRenderer } = require('electron');

// Only expose desktop IPC API to local internal UI pages (setup, offline, settings).
// Remote Open WebUI pages never receive any privileged bridge.
if (window.location && window.location.protocol === 'file:') {
  contextBridge.exposeInMainWorld('desktopAPI', {
    getState: () => ipcRenderer.invoke('app:get-state'),
    getTailscaleStatus: () => ipcRenderer.invoke('app:get-tailscale-status'),
    testConnection: (url, allowSelfSigned) =>
      ipcRenderer.invoke('app:test-connection', { url, allowSelfSigned }),
    saveAndConnect: (payload) => ipcRenderer.invoke('app:save-and-connect', payload),
    updateSettings: (partial) => ipcRenderer.invoke('app:update-settings', partial),
    switchConnectionMode: (mode) => ipcRenderer.invoke('app:switch-connection-mode', mode),
    previewZoom: (zoomFactor) => ipcRenderer.invoke('app:preview-zoom', zoomFactor),
    retryNow: () => ipcRenderer.invoke('app:retry-now'),
    openSettings: () => ipcRenderer.invoke('app:open-settings'),
    closeSettings: () => ipcRenderer.invoke('app:close-settings'),
    clearCache: (clearStorage) => ipcRenderer.invoke('app:clear-cache', { clearStorage }),
    openExternal: (url) => ipcRenderer.invoke('app:open-external', url),
    quitApp: () => ipcRenderer.invoke('app:quit')
  });
}
