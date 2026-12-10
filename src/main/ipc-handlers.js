const { ipcMain, shell, session, app } = require('electron');
const { probeServer } = require('./connectivity');
const { getTailscaleStatus } = require('./tailscale');

function isTrustedLocalSender(event) {
  try {
    const senderUrl = event.senderFrame ? event.senderFrame.url : '';
    return typeof senderUrl === 'string' && senderUrl.startsWith('file://');
  } catch {
    return false;
  }
}

function registerIpcHandlers(controller) {
  const guardedHandle = (channel, fn) => {
    ipcMain.handle(channel, async (event, ...args) => {
      if (!isTrustedLocalSender(event)) {
        throw new Error('Acceso IPC denegado desde origen no local.');
      }
      return fn(event, ...args);
    });
  };

  guardedHandle('app:get-state', () => controller.getAppState());

  guardedHandle('app:get-tailscale-status', async () => getTailscaleStatus());

  guardedHandle('app:test-connection', async (_event, payload) => {
    const url = payload && typeof payload.url === 'string' ? payload.url : '';
    const allowSelfSigned = Boolean(payload && payload.allowSelfSigned);
    return probeServer(url, { allowSelfSigned });
  });

  guardedHandle('app:save-and-connect', async (_event, payload) => {
    const serverUrl = payload && typeof payload.serverUrl === 'string' ? payload.serverUrl : '';
    const tailscaleUrl = payload && typeof payload.tailscaleUrl === 'string' ? payload.tailscaleUrl : '';
    const connectionMode = payload && typeof payload.connectionMode === 'string'
      ? payload.connectionMode
      : 'auto';
    const allowSelfSigned = Boolean(payload && payload.allowSelfSigned);

    if (!serverUrl.trim() && !tailscaleUrl.trim()) {
      return {
        ok: false,
        error: 'Ingresa al menos una URL principal o una dirección de Tailscale.'
      };
    }

    try {
      const updated = controller.updateConfig({
        serverUrl,
        tailscaleUrl,
        connectionMode,
        allowSelfSigned
      });
      await controller.connectToServer();
      return { ok: true, config: updated };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  guardedHandle('app:update-settings', async (_event, partial) => {
    try {
      return await controller.applySettingsUpdate(partial || {});
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  guardedHandle('app:switch-connection-mode', async (_event, mode) => {
    try {
      await controller.switchConnectionMode(mode);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  guardedHandle('app:preview-zoom', async (_event, zoomFactor) => {
    controller.previewZoom(zoomFactor);
    return { ok: true };
  });

  guardedHandle('app:retry-now', async () => controller.retryConnection());

  guardedHandle('app:open-settings', () => {
    controller.openSettingsWindow();
    return { ok: true };
  });

  guardedHandle('app:close-settings', () => {
    controller.closeSettingsWindow();
    return { ok: true };
  });

  guardedHandle('app:clear-cache', async (_event, options) => {
    const clearStorage = Boolean(options && options.clearStorage);
    await session.defaultSession.clearCache();
    if (clearStorage) {
      await session.defaultSession.clearStorageData();
    }
    const cfg = controller.getConfig();
    if (cfg.serverUrl || cfg.tailscaleUrl) {
      await controller.connectToServer();
    }
    return { ok: true };
  });

  guardedHandle('app:open-external', async (_event, url) => {
    if (typeof url === 'string' && /^https?:\/\//i.test(url)) {
      await shell.openExternal(url);
      return { ok: true };
    }
    return { ok: false };
  });

  guardedHandle('app:quit', () => {
    controller.quitApp();
    return { ok: true };
  });

  guardedHandle('app:get-version', () => ({
    version: app.getVersion(),
    isPackaged: app.isPackaged
  }));
}

module.exports = {
  registerIpcHandlers
};
