const versionPill = document.getElementById('version-pill');
const globalStatus = document.getElementById('global-status');
const testStatus = document.getElementById('test-status');

const urlInput = document.getElementById('server-url');
const tailscaleUrlInput = document.getElementById('tailscale-url');
const connectionModeSelect = document.getElementById('connection-mode');
const allowSelfSignedInput = document.getElementById('allow-self-signed');
const autoRetryInput = document.getElementById('auto-retry');
const zoomRange = document.getElementById('zoom-range');
const zoomValue = document.getElementById('zoom-value');
const closeToTrayInput = document.getElementById('close-to-tray');
const alwaysOnTopInput = document.getElementById('always-on-top');
const shortcutInput = document.getElementById('shortcut-input');
const openAtLoginInput = document.getElementById('open-at-login');
const startMinimizedRow = document.getElementById('start-minimized-row');
const startMinimizedInput = document.getElementById('start-minimized');
const loginHint = document.getElementById('login-hint');

const tsStatusBadge = document.getElementById('ts-status-badge');
const btnTsRefresh = document.getElementById('btn-ts-refresh');
const tsPeersEl = document.getElementById('ts-peers');
const tsPanelHint = document.getElementById('ts-panel-hint');

const btnTestPrimary = document.getElementById('btn-test-primary');
const btnTestTailscale = document.getElementById('btn-test-tailscale');
const btnZoomReset = document.getElementById('btn-zoom-reset');
const btnRecordShortcut = document.getElementById('btn-record-shortcut');
const btnResetShortcut = document.getElementById('btn-reset-shortcut');
const btnClearShortcut = document.getElementById('btn-clear-shortcut');
const btnClearCache = document.getElementById('btn-clear-cache');
const btnClearSession = document.getElementById('btn-clear-session');
const btnCancel = document.getElementById('btn-cancel');
const btnSave = document.getElementById('btn-save');

let currentShortcut = 'CommandOrControl+Shift+O';
let isRecordingShortcut = false;
let tsFormat = 'ip-3000';

function showBox(el, type, text) {
  el.className = `status-box visible ${type}`;
  el.textContent = text;
}

function hideBox(el) {
  el.className = 'status-box';
  el.textContent = '';
}

function formatAcceleratorForDisplay(acc) {
  if (!acc) return '';
  return acc.replace(/CommandOrControl/g, 'Ctrl');
}

function syncLoginSubOption() {
  if (openAtLoginInput.checked) {
    startMinimizedRow.classList.remove('disabled');
  } else {
    startMinimizedRow.classList.add('disabled');
    startMinimizedInput.checked = false;
  }
}

function stopRecordingShortcut() {
  isRecordingShortcut = false;
  shortcutInput.classList.remove('recording');
  btnRecordShortcut.textContent = 'Grabar';
  shortcutInput.value = formatAcceleratorForDisplay(currentShortcut);
}

function mapKeyToElectronAccelerator(event) {
  const modifiers = [];
  if (event.ctrlKey || event.metaKey) modifiers.push('CommandOrControl');
  if (event.altKey) modifiers.push('Alt');
  if (event.shiftKey) modifiers.push('Shift');

  const ignoredKeys = new Set(['Control', 'Shift', 'Alt', 'Meta', 'OS', 'CapsLock', 'Tab']);
  if (ignoredKeys.has(event.key)) return null;
  if (modifiers.length === 0) return null;

  let keyName = '';
  if (event.code && event.code.startsWith('Key')) {
    keyName = event.code.slice(3).toUpperCase();
  } else if (event.code && event.code.startsWith('Digit')) {
    keyName = event.code.slice(5);
  } else if (/^F([1-9]|1[0-2])$/.test(event.key)) {
    keyName = event.key;
  } else if (event.code === 'Space') {
    keyName = 'Space';
  } else if (event.key.startsWith('Arrow')) {
    keyName = event.key.replace('Arrow', '');
  } else if (['Home', 'End', 'PageUp', 'PageDown', 'Insert', 'Delete'].includes(event.key)) {
    keyName = event.key;
  } else if (event.key.length === 1 && /[a-zA-Z0-9]/.test(event.key)) {
    keyName = event.key.toUpperCase();
  }

  if (!keyName) return null;
  return [...modifiers, keyName].join('+');
}

function buildPeerUrl(peer) {
  if (tsFormat === 'dns-https' && peer.dnsName) {
    return `https://${peer.dnsName}`;
  }
  const host = peer.ipv4 || peer.dnsName;
  const port = tsFormat === 'ip-8080' ? '8080' : '3000';
  return `http://${host}:${port}`;
}

function renderTailscalePeers(status) {
  tsPeersEl.innerHTML = '';

  if (status.connected) {
    tsStatusBadge.className = 'badge ok';
    tsStatusBadge.textContent = 'Tailscale conectado';
  } else if (status.installed) {
    tsStatusBadge.className = 'badge warn';
    tsStatusBadge.textContent = `Tailscale: ${status.backendState || 'Desconectado'}`;
  } else {
    tsStatusBadge.className = 'badge';
    tsStatusBadge.textContent = 'CLI no detectada (modo manual)';
  }

  if (Array.isArray(status.peers) && status.peers.length > 0) {
    tsPanelHint.textContent = 'Haz clic en un equipo para rellenar el campo de Tailscale:';
    status.peers.forEach((peer) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'chip';
      btn.title = `${peer.name} · ${peer.ipv4 || ''}${peer.dnsName ? ' · ' + peer.dnsName : ''}`;

      const dot = document.createElement('span');
      dot.className = `dot ${peer.online ? 'online' : 'offline'}`;
      btn.appendChild(dot);

      const label = document.createTextNode(
        `${peer.name}${peer.isSelf ? ' (este PC)' : ''}${peer.ipv4 ? ' · ' + peer.ipv4 : ''}`
      );
      btn.appendChild(label);

      btn.addEventListener('click', () => {
        tailscaleUrlInput.value = buildPeerUrl(peer);
        hideBox(testStatus);
        tailscaleUrlInput.focus();
      });

      tsPeersEl.appendChild(btn);
    });
  } else {
    tsPanelHint.textContent =
      status.error || 'No se encontraron equipos activos. Escribe tu IP Tailscale (100.x.y.z:3000) o MagicDNS arriba.';
  }
}

async function loadTailscalePeers() {
  btnTsRefresh.disabled = true;
  tsStatusBadge.className = 'badge';
  tsStatusBadge.textContent = 'Consultando Tailscale...';
  try {
    const status = await window.desktopAPI.getTailscaleStatus();
    renderTailscalePeers(status);
  } catch {
    tsStatusBadge.className = 'badge';
    tsStatusBadge.textContent = 'Modo manual';
  } finally {
    btnTsRefresh.disabled = false;
  }
}

async function runConnectionTest(inputEl, buttonEl, label) {
  const rawUrl = inputEl.value.trim();
  if (!rawUrl) {
    showBox(testStatus, 'error', `Ingresa una dirección en "${label}" para probar.`);
    inputEl.focus();
    return;
  }
  buttonEl.disabled = true;
  showBox(testStatus, 'info', `Probando conexión con ${label}...`);
  try {
    const res = await window.desktopAPI.testConnection(rawUrl, allowSelfSignedInput.checked);
    if (res.ok) {
      inputEl.value = res.url;
      const via = res.isTailscale ? ' (Tailscale)' : '';
      showBox(testStatus, 'ok', `${label}${via}: conectado (HTTP ${res.statusCode} · ${res.latencyMs} ms).`);
    } else {
      showBox(testStatus, 'error', `${label}: ${res.errorMessage || 'No se pudo conectar.'}`);
    }
  } catch (err) {
    showBox(testStatus, 'error', err.message || 'Error al probar conexión.');
  } finally {
    buttonEl.disabled = false;
  }
}

document.querySelectorAll('.chip[data-url]').forEach((chip) => {
  chip.addEventListener('click', () => {
    urlInput.value = chip.dataset.url;
    hideBox(testStatus);
  });
});

document.querySelectorAll('.chip[data-ts-format]').forEach((chip) => {
  chip.addEventListener('click', () => {
    tsFormat = chip.dataset.tsFormat;
    document.querySelectorAll('.chip[data-ts-format]').forEach((c) => c.classList.remove('active'));
    chip.classList.add('active');
  });
});

btnTsRefresh.addEventListener('click', () => loadTailscalePeers());
btnTestPrimary.addEventListener('click', () => runConnectionTest(urlInput, btnTestPrimary, 'URL principal'));
btnTestTailscale.addEventListener('click', () => runConnectionTest(tailscaleUrlInput, btnTestTailscale, 'Tailscale'));

zoomRange.addEventListener('input', () => {
  const pct = Number(zoomRange.value);
  zoomValue.textContent = `${pct}%`;
  window.desktopAPI.previewZoom(pct / 100);
});

btnZoomReset.addEventListener('click', () => {
  zoomRange.value = '100';
  zoomValue.textContent = '100%';
  window.desktopAPI.previewZoom(1.0);
});

openAtLoginInput.addEventListener('change', syncLoginSubOption);

btnRecordShortcut.addEventListener('click', () => {
  if (isRecordingShortcut) {
    stopRecordingShortcut();
    return;
  }
  isRecordingShortcut = true;
  shortcutInput.classList.add('recording');
  shortcutInput.value = 'Presiona teclas... (Esc cancela)';
  btnRecordShortcut.textContent = 'Cancelar';
  shortcutInput.focus();
});

btnResetShortcut.addEventListener('click', () => {
  currentShortcut = 'CommandOrControl+Shift+O';
  stopRecordingShortcut();
});

btnClearShortcut.addEventListener('click', () => {
  currentShortcut = '';
  stopRecordingShortcut();
});

window.addEventListener('keydown', (event) => {
  if (isRecordingShortcut) {
    event.preventDefault();
    event.stopPropagation();

    if (event.key === 'Escape') {
      stopRecordingShortcut();
      return;
    }

    const accelerator = mapKeyToElectronAccelerator(event);
    if (accelerator) {
      currentShortcut = accelerator;
      stopRecordingShortcut();
    }
    return;
  }

  if (event.key === 'Escape') {
    window.desktopAPI.closeSettings();
  }
});

btnClearCache.addEventListener('click', async () => {
  btnClearCache.disabled = true;
  try {
    await window.desktopAPI.clearCache(false);
    showBox(globalStatus, 'ok', 'Caché limpiada correctamente.');
  } catch (err) {
    showBox(globalStatus, 'error', err.message || 'No se pudo limpiar la caché.');
  } finally {
    btnClearCache.disabled = false;
  }
});

btnClearSession.addEventListener('click', async () => {
  const confirmed = window.confirm(
    'Esto cerrará tu sesión actual en Open WebUI y borrará las cookies locales. ¿Deseas continuar?'
  );
  if (!confirmed) return;

  btnClearSession.disabled = true;
  try {
    await window.desktopAPI.clearCache(true);
    showBox(globalStatus, 'ok', 'Sesión y cookies reiniciadas. Recargando Open WebUI...');
  } catch (err) {
    showBox(globalStatus, 'error', err.message || 'No se pudo reiniciar la sesión.');
  } finally {
    btnClearSession.disabled = false;
  }
});

btnCancel.addEventListener('click', () => {
  window.desktopAPI.closeSettings();
});

btnSave.addEventListener('click', async () => {
  hideBox(globalStatus);
  const rawPrimary = urlInput.value.trim();
  const rawTailscale = tailscaleUrlInput.value.trim();

  if (!rawPrimary && !rawTailscale) {
    showBox(globalStatus, 'error', 'Configura al menos una URL principal o una dirección de Tailscale.');
    urlInput.focus();
    return;
  }

  btnSave.disabled = true;
  try {
    const payload = {
      serverUrl: rawPrimary,
      tailscaleUrl: rawTailscale,
      connectionMode: connectionModeSelect.value,
      allowSelfSigned: allowSelfSignedInput.checked,
      autoRetrySeconds: Number(autoRetryInput.value) || 5,
      zoomFactor: Number(zoomRange.value) / 100,
      closeToTray: closeToTrayInput.checked,
      alwaysOnTop: alwaysOnTopInput.checked,
      globalShortcut: currentShortcut,
      openAtLogin: openAtLoginInput.checked,
      startMinimized: openAtLoginInput.checked && startMinimizedInput.checked
    };

    const res = await window.desktopAPI.updateSettings(payload);
    if (!res.ok) {
      showBox(globalStatus, 'error', res.error || 'No se pudieron guardar los cambios.');
      btnSave.disabled = false;
      return;
    }

    if (res.shortcutError) {
      showBox(globalStatus, 'warn', `Cambios guardados, pero hubo un aviso: ${res.shortcutError}`);
      btnSave.disabled = false;
      return;
    }

    window.desktopAPI.closeSettings();
  } catch (err) {
    showBox(globalStatus, 'error', err.message || 'Error al guardar cambios.');
    btnSave.disabled = false;
  }
});

async function init() {
  const state = await window.desktopAPI.getState();
  if (!state) return;

  versionPill.textContent = `v${state.appVersion || '1.0.0'}`;

  const cfg = state.config || {};
  urlInput.value = cfg.serverUrl || '';
  tailscaleUrlInput.value = cfg.tailscaleUrl || '';
  connectionModeSelect.value = cfg.connectionMode || 'auto';
  allowSelfSignedInput.checked = Boolean(cfg.allowSelfSigned);
  autoRetryInput.value = String(cfg.autoRetrySeconds || 5);

  const zoomPct = Math.round((cfg.zoomFactor || 1.0) * 100);
  zoomRange.value = String(zoomPct);
  zoomValue.textContent = `${zoomPct}%`;

  closeToTrayInput.checked = Boolean(cfg.closeToTray);
  alwaysOnTopInput.checked = Boolean(cfg.alwaysOnTop);

  currentShortcut = cfg.globalShortcut || '';
  shortcutInput.value = formatAcceleratorForDisplay(currentShortcut);

  openAtLoginInput.checked = Boolean(cfg.openAtLogin);
  startMinimizedInput.checked = Boolean(cfg.startMinimized);
  syncLoginSubOption();

  if (!state.isPackaged) {
    loginHint.textContent =
      'Se aplica automáticamente al usar el ejecutable empaquetado (.exe).';
  }

  if (!state.shortcutRegistered && currentShortcut) {
    showBox(
      globalStatus,
      'warn',
      `El atajo "${formatAcceleratorForDisplay(currentShortcut)}" no pudo registrarse (puede estar ocupado por otra app).`
    );
  }
}

init();
