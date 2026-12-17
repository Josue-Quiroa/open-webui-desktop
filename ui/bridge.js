(function () {
  'use strict';

  function invoke(cmd, args) {
    if (window.__TAURI__ && window.__TAURI__.core && typeof window.__TAURI__.core.invoke === 'function') {
      return window.__TAURI__.core.invoke(cmd, args || {});
    }
    return Promise.reject(new Error('Tauri IPC no está disponible en este contexto.'));
  }

  window.desktopAPI = {
    getState: () => invoke('get_state'),
    getTailscaleStatus: () => invoke('get_tailscale_status_cmd'),
    testConnection: (url, allowSelfSigned) =>
      invoke('test_connection', { url, allowSelfSigned: Boolean(allowSelfSigned) }),
    saveAndConnect: (payload) => invoke('save_and_connect', { payload }),
    updateSettings: (partial) => invoke('update_settings', { partial }),
    switchConnectionMode: (mode) => invoke('switch_connection_mode', { mode }),
    switchWorkspace: (workspace) => invoke('switch_workspace', { workspace }),
    openOpencodeWindow: () => invoke('open_opencode_window'),
    launchOpencodeExe: (executablePath, launchArgs, hiddenConsole) =>
      invoke('launch_opencode_exe', {
        executablePath,
        launchArgs: launchArgs || '',
        hiddenConsole: Boolean(hiddenConsole)
      }),
    previewZoom: (zoomFactor) => invoke('preview_zoom', { zoomFactor }),
    previewColorEnhancer: (enhancer) => invoke('preview_color_enhancer', { enhancer }),
    retryNow: () => invoke('retry_now'),
    openSettings: () => invoke('open_settings'),
    closeSettings: () => invoke('close_settings'),
    clearCache: (clearStorage) => invoke('clear_cache', { clearStorage: Boolean(clearStorage) }),
    openExternal: (url) => invoke('open_external', { url }),
    quitApp: () => invoke('quit_app_cmd')
  };
})();
