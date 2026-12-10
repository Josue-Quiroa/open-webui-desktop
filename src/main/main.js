const path = require('path');
const {
  app,
  BrowserWindow,
  Menu,
  globalShortcut,
  shell,
  screen,
  session,
  nativeImage
} = require('electron');

const { ConfigStore } = require('./config-store');
const { TrayManager } = require('./tray');
const { registerIpcHandlers } = require('./ipc-handlers');
const { probeServer } = require('./connectivity');
const { isTailscaleUrl } = require('./tailscale');

const APP_USER_MODEL_ID = 'com.openwebui.desktop';
const ALLOWED_PERMISSIONS = new Set([
  'media',
  'notifications',
  'clipboard-read',
  'clipboard-sanitized-write',
  'fullscreen',
  'mediaKeySystem',
  'audioCapture',
  'display-capture'
]);

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.setAppUserModelId(APP_USER_MODEL_ID);

  let store;
  let mainWindow = null;
  let settingsWindow = null;
  let trayManager = null;
  let isQuitting = false;
  let lastError = '';
  let activeUrl = '';
  let activeViaTailscale = false;
  let shortcutRegistered = false;
  let boundsSaveTimer = null;
  let handledLoadFailure = false;
  let connectSeq = 0;

  function getRendererPath(fileName) {
    return path.join(__dirname, '..', 'renderer', fileName);
  }

  function getPreloadPath() {
    return path.join(__dirname, '..', 'preload', 'app-preload.js');
  }

  function getIconPath() {
    return path.join(__dirname, '..', '..', 'assets', 'icon.png');
  }

  function getCandidateUrls(config) {
    const primary = config.serverUrl || '';
    const tailscale = config.tailscaleUrl || '';

    if (config.connectionMode === 'tailscale') {
      return [tailscale || primary].filter(Boolean);
    }
    if (config.connectionMode === 'primary') {
      return [primary || tailscale].filter(Boolean);
    }

    // 'auto': try primary first, then tailscale fallback
    const list = [];
    if (primary) list.push(primary);
    if (tailscale && tailscale !== primary) list.push(tailscale);
    return list;
  }

  function getConfiguredOrigins() {
    const origins = new Set();
    if (!store) return origins;
    const cfg = store.getAll();
    for (const candidate of [cfg.serverUrl, cfg.tailscaleUrl, activeUrl]) {
      if (!candidate) continue;
      try {
        origins.add(new URL(candidate).origin);
      } catch {
        // Ignore invalid URL
      }
    }
    return origins;
  }

  function getConfiguredHostnames() {
    const hosts = new Set();
    if (!store) return hosts;
    const cfg = store.getAll();
    for (const candidate of [cfg.serverUrl, cfg.tailscaleUrl, activeUrl]) {
      if (!candidate) continue;
      try {
        const host = new URL(candidate).hostname;
        if (host) hosts.add(host.toLowerCase());
      } catch {
        // Ignore invalid URL
      }
    }
    return hosts;
  }

  function isAllowedServerOrigin(targetUrl) {
    if (!targetUrl) return false;
    try {
      return getConfiguredOrigins().has(new URL(targetUrl).origin);
    } catch {
      return false;
    }
  }

  function setActiveTarget(url) {
    const cfg = store.getAll();
    activeUrl = url || '';
    activeViaTailscale = Boolean(
      activeUrl && (isTailscaleUrl(activeUrl) || (cfg.tailscaleUrl && activeUrl === cfg.tailscaleUrl))
    );
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.setTitle(
        activeViaTailscale ? 'Open WebUI Desktop (Tailscale)' : 'Open WebUI Desktop'
      );
    }
    buildAppMenu();
    if (trayManager) trayManager.refreshMenu();
  }

  function ensureVisibleBounds(savedBounds) {
    const displays = screen.getAllDisplays();
    const { width, height, x, y } = savedBounds;

    if (typeof x !== 'number' || typeof y !== 'number') {
      return { width, height };
    }

    const visibleOnAnyDisplay = displays.some((display) => {
      const area = display.workArea;
      return (
        x + width > area.x + 80 &&
        x < area.x + area.width - 80 &&
        y + height > area.y + 80 &&
        y < area.y + area.height - 80
      );
    });

    if (!visibleOnAnyDisplay) {
      return { width, height };
    }

    return { width, height, x, y };
  }

  function scheduleBoundsSave() {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    clearTimeout(boundsSaveTimer);
    boundsSaveTimer = setTimeout(() => {
      if (!mainWindow || mainWindow.isDestroyed()) return;
      const isMaximized = mainWindow.isMaximized();
      const bounds = isMaximized ? mainWindow.getNormalBounds() : mainWindow.getBounds();
      store.setWindowBounds({
        x: bounds.x,
        y: bounds.y,
        width: bounds.width,
        height: bounds.height,
        isMaximized
      });
    }, 350);
  }

  function showAndFocusMainWindow() {
    if (!mainWindow || mainWindow.isDestroyed()) {
      createMainWindow(false);
      return;
    }
    if (mainWindow.isMinimized()) {
      mainWindow.restore();
    }
    mainWindow.show();
    mainWindow.focus();
  }

  function toggleMainWindow() {
    if (!mainWindow || mainWindow.isDestroyed()) {
      createMainWindow(false);
      return;
    }
    if (mainWindow.isVisible() && mainWindow.isFocused()) {
      mainWindow.hide();
    } else {
      showAndFocusMainWindow();
    }
  }

  function applyZoom(zoomFactor) {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    const currentUrl = mainWindow.webContents.getURL() || '';
    if (!currentUrl.startsWith('file://')) {
      mainWindow.webContents.setZoomFactor(zoomFactor);
    } else {
      mainWindow.webContents.setZoomFactor(1.0);
    }
  }

  function adjustZoom(delta) {
    const current = store.get('zoomFactor');
    const next = Math.round(Math.min(1.5, Math.max(0.75, current + delta)) * 100) / 100;
    store.update({ zoomFactor: next });
    applyZoom(next);
  }

  function resetZoom() {
    store.update({ zoomFactor: 1.0 });
    applyZoom(1.0);
  }

  function registerConfiguredShortcut() {
    globalShortcut.unregisterAll();
    const accelerator = store.get('globalShortcut');
    if (!accelerator) {
      shortcutRegistered = true;
      return { ok: true };
    }

    try {
      const ok = globalShortcut.register(accelerator, () => {
        toggleMainWindow();
      });
      shortcutRegistered = ok;
      if (!ok) {
        return {
          ok: false,
          error: `No se pudo registrar el atajo "${accelerator}". Puede estar en uso por otra aplicación.`
        };
      }
      return { ok: true };
    } catch {
      shortcutRegistered = false;
      return {
        ok: false,
        error: `El atajo "${accelerator}" no tiene un formato válido.`
      };
    }
  }

  function applyLoginItemSettings(config) {
    if (process.platform !== 'win32' && process.platform !== 'darwin') return;
    if (!app.isPackaged) return;
    app.setLoginItemSettings({
      openAtLogin: Boolean(config.openAtLogin),
      args: config.startMinimized ? ['--hidden'] : []
    });
  }

  function buildAppMenu() {
    const config = store.getAll();
    const hasAnyUrl = Boolean(config.serverUrl || config.tailscaleUrl);
    const hasBothUrls = Boolean(config.serverUrl && config.tailscaleUrl);

    const fileSubmenu = [
      {
        label: 'Configuración…',
        accelerator: 'CommandOrControl+,',
        click: () => openSettingsWindow()
      },
      {
        label: 'Ir a inicio de Open WebUI',
        enabled: hasAnyUrl,
        click: () => connectToServer()
      },
      {
        label: 'Abrir en el navegador',
        enabled: hasAnyUrl,
        click: () => {
          const url = activeUrl || config.serverUrl || config.tailscaleUrl;
          if (url) shell.openExternal(url);
        }
      }
    ];

    if (hasBothUrls) {
      fileSubmenu.push({
        label: 'Cambiar conexión',
        submenu: [
          {
            label: 'Automático (Principal → Tailscale)',
            type: 'radio',
            checked: config.connectionMode === 'auto',
            click: () => switchConnectionMode('auto')
          },
          {
            label: 'Solo servidor principal',
            type: 'radio',
            checked: config.connectionMode === 'primary',
            click: () => switchConnectionMode('primary')
          },
          {
            label: 'Solo Tailscale',
            type: 'radio',
            checked: config.connectionMode === 'tailscale',
            click: () => switchConnectionMode('tailscale')
          }
        ]
      });
    }

    fileSubmenu.push(
      { type: 'separator' },
      {
        label: 'Minimizar a la bandeja',
        accelerator: 'CommandOrControl+Shift+H',
        click: () => {
          if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.hide();
          }
        }
      },
      {
        label: 'Salir',
        accelerator: 'CommandOrControl+Q',
        click: () => quitApp()
      }
    );

    const template = [
      {
        label: 'Archivo',
        submenu: fileSubmenu
      },
      {
        label: 'Edición',
        submenu: [
          { label: 'Deshacer', role: 'undo' },
          { label: 'Rehacer', role: 'redo' },
          { type: 'separator' },
          { label: 'Cortar', role: 'cut' },
          { label: 'Copiar', role: 'copy' },
          { label: 'Pegar', role: 'paste' },
          { label: 'Seleccionar todo', role: 'selectAll' }
        ]
      },
      {
        label: 'Ver',
        submenu: [
          {
            label: 'Recargar',
            accelerator: 'CommandOrControl+R',
            click: () => reloadCurrentOrConnect()
          },
          {
            label: 'Recargar (F5)',
            accelerator: 'F5',
            visible: false,
            click: () => reloadCurrentOrConnect()
          },
          {
            label: 'Recarga forzada',
            accelerator: 'CommandOrControl+Shift+R',
            click: () => {
              if (mainWindow && !mainWindow.isDestroyed()) {
                mainWindow.webContents.reloadIgnoringCache();
              }
            }
          },
          { type: 'separator' },
          {
            label: 'Acercar',
            accelerator: 'CommandOrControl+=',
            click: () => adjustZoom(0.05)
          },
          {
            label: 'Acercar (Teclado numérico)',
            accelerator: 'CommandOrControl+numadd',
            visible: false,
            click: () => adjustZoom(0.05)
          },
          {
            label: 'Alejar',
            accelerator: 'CommandOrControl+-',
            click: () => adjustZoom(-0.05)
          },
          {
            label: 'Alejar (Teclado numérico)',
            accelerator: 'CommandOrControl+numsub',
            visible: false,
            click: () => adjustZoom(-0.05)
          },
          {
            label: 'Restablecer zoom (100%)',
            accelerator: 'CommandOrControl+0',
            click: () => resetZoom()
          },
          { type: 'separator' },
          {
            label: 'Atrás',
            accelerator: 'Alt+Left',
            click: () => {
              if (mainWindow && mainWindow.webContents.navigationHistory.canGoBack()) {
                mainWindow.webContents.navigationHistory.goBack();
              }
            }
          },
          {
            label: 'Adelante',
            accelerator: 'Alt+Right',
            click: () => {
              if (mainWindow && mainWindow.webContents.navigationHistory.canGoForward()) {
                mainWindow.webContents.navigationHistory.goForward();
              }
            }
          },
          { type: 'separator' },
          { label: 'Pantalla completa', role: 'togglefullscreen' },
          {
            label: 'Herramientas de desarrollo',
            accelerator: 'CommandOrControl+Shift+I',
            click: () => {
              if (mainWindow && !mainWindow.isDestroyed()) {
                mainWindow.webContents.toggleDevTools();
              }
            }
          }
        ]
      },
      {
        label: 'Ventana',
        submenu: [
          {
            label: 'Siempre visible',
            type: 'checkbox',
            checked: Boolean(config.alwaysOnTop),
            click: (menuItem) => toggleAlwaysOnTop(menuItem.checked)
          },
          { label: 'Minimizar', role: 'minimize' }
        ]
      }
    ];

    Menu.setApplicationMenu(Menu.buildFromTemplate(template));
  }

  function setupContextMenu(webContents) {
    webContents.on('context-menu', (_event, params) => {
      const items = [];

      if (params.linkURL && /^https?:\/\//i.test(params.linkURL)) {
        items.push({
          label: 'Abrir enlace en el navegador',
          click: () => shell.openExternal(params.linkURL)
        });
        items.push({ type: 'separator' });
      }

      if (params.isEditable) {
        items.push(
          { label: 'Cortar', role: 'cut', enabled: params.editFlags.canCut },
          { label: 'Copiar', role: 'copy', enabled: params.editFlags.canCopy },
          { label: 'Pegar', role: 'paste', enabled: params.editFlags.canPaste },
          { label: 'Seleccionar todo', role: 'selectAll' },
          { type: 'separator' }
        );
      } else if (params.selectionText && params.selectionText.trim().length > 0) {
        items.push(
          { label: 'Copiar', role: 'copy' },
          { type: 'separator' }
        );
      }

      items.push(
        {
          label: 'Recargar',
          click: () => reloadCurrentOrConnect()
        },
        {
          label: 'Configuración…',
          click: () => openSettingsWindow()
        },
        { type: 'separator' },
        {
          label: 'Inspeccionar elemento',
          click: () => webContents.inspectElement(params.x, params.y)
        }
      );

      Menu.buildFromTemplate(items).popup();
    });
  }

  function loadSetupPage() {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    setActiveTarget('');
    mainWindow.webContents.setZoomFactor(1.0);
    mainWindow.loadFile(getRendererPath('setup.html'));
  }

  function loadOfflinePage(errorMessage) {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    lastError = errorMessage || 'No se pudo establecer conexión con Open WebUI.';
    mainWindow.webContents.setZoomFactor(1.0);
    mainWindow.loadFile(getRendererPath('offline.html'));
  }

  function loadUrlInMainWindow(url) {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    setActiveTarget(url);
    lastError = '';
    handledLoadFailure = false;
    mainWindow.loadURL(url).catch((err) => {
      if (handledLoadFailure || (err && err.code === 'ERR_ABORTED')) return;
      handledLoadFailure = true;
      loadOfflinePage(formatLoadFailure(err.errno, err.message, url));
    });
  }

  async function resolveBestCandidate(config) {
    const candidates = getCandidateUrls(config);
    if (candidates.length === 0) {
      return { ok: false, url: '', errorMessage: 'No hay URL configurada.' };
    }

    if (candidates.length === 1) {
      const target = candidates[0];
      const res = await probeServer(target, {
        allowSelfSigned: config.allowSelfSigned
      });
      return { ...res, url: target };
    }

    // Auto mode with both Primary and Tailscale configured:
    // probe Primary quickly first, then fall back cleanly to Tailscale
    const primaryTarget = candidates[0];
    const tailscaleTarget = candidates[1];

    const primaryRes = await probeServer(primaryTarget, {
      allowSelfSigned: config.allowSelfSigned,
      timeoutMs: isTailscaleUrl(primaryTarget) ? 5000 : 2500
    });
    if (primaryRes.ok) {
      return { ...primaryRes, url: primaryTarget };
    }

    const tailscaleRes = await probeServer(tailscaleTarget, {
      allowSelfSigned: config.allowSelfSigned,
      timeoutMs: 7000
    });
    if (tailscaleRes.ok) {
      return { ...tailscaleRes, url: tailscaleTarget };
    }

    return {
      ok: false,
      url: tailscaleTarget,
      isTailscale: isTailscaleUrl(tailscaleTarget),
      errorMessage: `No respondió el servidor principal (${primaryTarget}) ni Tailscale (${tailscaleTarget}). ${tailscaleRes.errorMessage || ''}`.trim()
    };
  }

  async function connectToServer() {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    const seq = ++connectSeq;
    const config = store.getAll();
    const candidates = getCandidateUrls(config);

    if (candidates.length === 0) {
      loadSetupPage();
      return;
    }

    // Single configured URL: load directly for fastest startup
    if (candidates.length === 1) {
      loadUrlInMainWindow(candidates[0]);
      return;
    }

    // Multiple candidates (auto fallback mode): probe to choose the reachable one
    const resolved = await resolveBestCandidate(config);
    if (seq !== connectSeq || !mainWindow || mainWindow.isDestroyed()) return;

    if (resolved.ok) {
      loadUrlInMainWindow(resolved.url);
    } else {
      setActiveTarget(resolved.url || candidates[0]);
      loadOfflinePage(resolved.errorMessage);
    }
  }

  async function retryConnection() {
    const config = store.getAll();
    const candidates = getCandidateUrls(config);
    if (candidates.length === 0) {
      loadSetupPage();
      return { ok: false, errorMessage: 'No hay URL configurada.' };
    }

    const resolved = await resolveBestCandidate(config);
    if (resolved.ok) {
      loadUrlInMainWindow(resolved.url);
    } else {
      setActiveTarget(resolved.url || candidates[0]);
      lastError = resolved.errorMessage || 'El servidor aún no está disponible.';
    }
    return resolved;
  }

  async function switchConnectionMode(mode) {
    store.update({ connectionMode: mode });
    buildAppMenu();
    if (trayManager) trayManager.refreshMenu();
    await connectToServer();
  }

  function reloadCurrentOrConnect() {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    const currentUrl = mainWindow.webContents.getURL() || '';
    const cfg = store.getAll();
    if (currentUrl.startsWith('file://')) {
      if (cfg.serverUrl || cfg.tailscaleUrl) {
        connectToServer();
      } else {
        loadSetupPage();
      }
    } else {
      mainWindow.webContents.reload();
    }
  }

  function formatLoadFailure(errorCode, errorDescription, targetUrl) {
    const viaTailscale = isTailscaleUrl(targetUrl || activeUrl);
    if (errorDescription && errorDescription.includes('CERT')) {
      return `Error de certificado SSL (${errorDescription}). Si usas HTTPS autofirmado, actívalo en Configuración.`;
    }
    if (errorDescription === 'ERR_CONNECTION_REFUSED') {
      return viaTailscale
        ? 'Conexión rechazada por Tailscale (ERR_CONNECTION_REFUSED). Verifica que Open WebUI esté activo y escuchando en 0.0.0.0.'
        : 'Conexión rechazada (ERR_CONNECTION_REFUSED). Asegúrate de que tu instancia de Open WebUI esté en ejecución.';
    }
    if (errorDescription === 'ERR_NAME_NOT_RESOLVED') {
      return viaTailscale
        ? 'No se pudo resolver el host MagicDNS de Tailscale (ERR_NAME_NOT_RESOLVED). Verifica que Tailscale esté conectado.'
        : 'No se pudo resolver el nombre del servidor (ERR_NAME_NOT_RESOLVED).';
    }
    if (errorDescription === 'ERR_CONNECTION_TIMED_OUT' || errorDescription === 'ERR_ADDRESS_UNREACHABLE') {
      return viaTailscale
        ? 'No se pudo alcanzar tu equipo por Tailscale. Comprueba que Tailscale esté conectado en ambos dispositivos.'
        : 'Tiempo de espera agotado al conectar con el servidor.';
    }
    return errorDescription
      ? `No se pudo cargar Open WebUI (${errorDescription}).`
      : `Error de conexión (código ${errorCode}).`;
  }

  function toggleAlwaysOnTop(enabled) {
    const flag = Boolean(enabled);
    store.update({ alwaysOnTop: flag });
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.setAlwaysOnTop(flag);
    }
    buildAppMenu();
    if (trayManager) trayManager.refreshMenu();
  }

  function createMainWindow(startHidden) {
    const config = store.getAll();
    const bounds = ensureVisibleBounds(config.windowBounds);

    mainWindow = new BrowserWindow({
      ...bounds,
      minWidth: 640,
      minHeight: 480,
      show: false,
      title: 'Open WebUI Desktop',
      icon: nativeImage.createFromPath(getIconPath()),
      backgroundColor: '#0b0d14',
      autoHideMenuBar: true,
      alwaysOnTop: Boolean(config.alwaysOnTop),
      webPreferences: {
        preload: getPreloadPath(),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        spellcheck: true
      }
    });

    setupContextMenu(mainWindow.webContents);

    mainWindow.once('ready-to-show', () => {
      if (config.windowBounds.isMaximized) {
        mainWindow.maximize();
      }
      if (!startHidden) {
        mainWindow.show();
      }
    });

    mainWindow.on('resize', scheduleBoundsSave);
    mainWindow.on('move', scheduleBoundsSave);
    mainWindow.on('maximize', scheduleBoundsSave);
    mainWindow.on('unmaximize', scheduleBoundsSave);

    mainWindow.on('close', (event) => {
      if (!isQuitting && store.get('closeToTray')) {
        event.preventDefault();
        mainWindow.hide();
        if (trayManager) trayManager.notifyMinimizedOnce();
      }
    });

    mainWindow.on('closed', () => {
      mainWindow = null;
    });

    mainWindow.webContents.on('did-finish-load', () => {
      applyZoom(store.get('zoomFactor'));
    });

    mainWindow.webContents.on(
      'did-fail-load',
      (_event, errorCode, errorDescription, validatedURL, isMainFrame) => {
        if (!isMainFrame || errorCode === -3) return;
        if (validatedURL && validatedURL.startsWith('file://')) return;
        handledLoadFailure = true;
        loadOfflinePage(formatLoadFailure(errorCode, errorDescription, validatedURL));
      }
    );

    mainWindow.webContents.setWindowOpenHandler(({ url }) => {
      if (!url || !/^https?:\/\//i.test(url)) {
        return { action: 'deny' };
      }
      if (isAllowedServerOrigin(url)) {
        return { action: 'allow' };
      }
      shell.openExternal(url);
      return { action: 'deny' };
    });

    if (config.serverUrl || config.tailscaleUrl) {
      connectToServer();
    } else {
      loadSetupPage();
    }
  }

  function openSettingsWindow() {
    if (settingsWindow && !settingsWindow.isDestroyed()) {
      settingsWindow.show();
      settingsWindow.focus();
      return;
    }

    const hasVisibleParent = mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible();
    settingsWindow = new BrowserWindow({
      width: 620,
      height: 740,
      minWidth: 520,
      minHeight: 580,
      resizable: true,
      maximizable: false,
      minimizable: false,
      parent: hasVisibleParent ? mainWindow : undefined,
      modal: Boolean(hasVisibleParent),
      title: 'Configuración — Open WebUI Desktop',
      icon: nativeImage.createFromPath(getIconPath()),
      backgroundColor: '#0b0d14',
      autoHideMenuBar: true,
      webPreferences: {
        preload: getPreloadPath(),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true
      }
    });

    settingsWindow.setMenuBarVisibility(false);
    settingsWindow.loadFile(getRendererPath('settings.html'));

    settingsWindow.on('closed', () => {
      settingsWindow = null;
      applyZoom(store.get('zoomFactor'));
    });
  }

  function closeSettingsWindow() {
    if (settingsWindow && !settingsWindow.isDestroyed()) {
      settingsWindow.close();
    }
  }

  function quitApp() {
    isQuitting = true;
    closeSettingsWindow();
    if (trayManager) trayManager.destroy();
    app.quit();
  }

  const controller = {
    getConfig: () => store.getAll(),
    getAppState: () => ({
      config: store.getAll(),
      activeUrl,
      activeViaTailscale,
      isPackaged: app.isPackaged,
      platform: process.platform,
      appVersion: app.getVersion(),
      lastError,
      shortcutRegistered
    }),
    setLastError: (msg) => {
      lastError = msg || '';
    },
    updateConfig: (partial) => {
      const updated = store.update(partial);
      buildAppMenu();
      if (trayManager) trayManager.refreshMenu();
      return updated;
    },
    applySettingsUpdate: async (partial) => {
      const prev = store.getAll();
      const updated = store.update(partial);

      applyZoom(updated.zoomFactor);

      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.setAlwaysOnTop(Boolean(updated.alwaysOnTop));
      }

      applyLoginItemSettings(updated);

      let shortcutError = null;
      if (prev.globalShortcut !== updated.globalShortcut || !shortcutRegistered) {
        const res = registerConfiguredShortcut();
        if (!res.ok) shortcutError = res.error;
      }

      buildAppMenu();
      if (trayManager) trayManager.refreshMenu();

      const connectionChanged =
        prev.serverUrl !== updated.serverUrl ||
        prev.tailscaleUrl !== updated.tailscaleUrl ||
        prev.connectionMode !== updated.connectionMode ||
        prev.allowSelfSigned !== updated.allowSelfSigned;

      if (!updated.serverUrl && !updated.tailscaleUrl) {
        loadSetupPage();
      } else if (connectionChanged) {
        await connectToServer();
      }

      return {
        ok: true,
        config: updated,
        shortcutError,
        connectionChanged
      };
    },
    previewZoom: (zoomFactor) => {
      const clamped = Math.min(1.5, Math.max(0.75, Number(zoomFactor) || 1.0));
      applyZoom(clamped);
    },
    connectToServer,
    retryConnection,
    switchConnectionMode,
    loadSetupPage,
    openSettingsWindow,
    closeSettingsWindow,
    quitApp
  };

  app.on('second-instance', () => {
    showAndFocusMainWindow();
  });

  // Allow self-signed TLS certificates ONLY for configured Open WebUI hosts (Primary or Tailscale)
  app.on('certificate-error', (event, _webContents, url, _error, _certificate, callback) => {
    const config = store ? store.getAll() : null;
    if (!config || !config.allowSelfSigned) {
      callback(false);
      return;
    }
    try {
      const targetHost = new URL(url).hostname.toLowerCase();
      if (targetHost && getConfiguredHostnames().has(targetHost)) {
        event.preventDefault();
        callback(true);
        return;
      }
    } catch {
      // Fall through to deny
    }
    callback(false);
  });

  app.whenReady().then(() => {
    store = new ConfigStore();

    // Grant desktop permissions only to configured Open WebUI origins (Primary or Tailscale)
    session.defaultSession.setPermissionRequestHandler((webContents, permission, callback) => {
      if (!ALLOWED_PERMISSIONS.has(permission)) {
        callback(false);
        return;
      }
      const currentUrl = webContents ? webContents.getURL() : '';
      callback(isAllowedServerOrigin(currentUrl));
    });

    registerIpcHandlers(controller);
    buildAppMenu();

    trayManager = new TrayManager({
      getTrayState: () => ({
        config: store.getAll(),
        activeUrl,
        activeViaTailscale
      }),
      onToggleWindow: toggleMainWindow,
      onReload: reloadCurrentOrConnect,
      onGoHome: () => connectToServer(),
      onSwitchConnectionMode: (mode) => switchConnectionMode(mode),
      onToggleAlwaysOnTop: toggleAlwaysOnTop,
      onOpenSettings: openSettingsWindow,
      onOpenInBrowser: () => {
        const cfg = store.getAll();
        const url = activeUrl || cfg.serverUrl || cfg.tailscaleUrl;
        if (url) shell.openExternal(url);
      },
      onQuit: quitApp
    });
    trayManager.init();

    registerConfiguredShortcut();
    applyLoginItemSettings(store.getAll());

    const launchedHidden = process.argv.includes('--hidden');
    createMainWindow(launchedHidden);
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin' && !store?.get('closeToTray')) {
      app.quit();
    }
  });

  app.on('before-quit', () => {
    isQuitting = true;
  });

  app.on('will-quit', () => {
    globalShortcut.unregisterAll();
  });
}
