const versionPill = document.getElementById('version-pill');
const globalStatus = document.getElementById('global-status');
const testStatus = document.getElementById('test-status');
const ocStatus = document.getElementById('oc-status');

const urlInput = document.getElementById('server-url');
const tailscaleUrlInput = document.getElementById('tailscale-url');
const connectionModeSelect = document.getElementById('connection-mode');
const allowSelfSignedInput = document.getElementById('allow-self-signed');
const autoRetryInput = document.getElementById('auto-retry');

// Color Enhancer controls
const enhancerEnabledInput = document.getElementById('enhancer-enabled');
const enhancerThemeSelect = document.getElementById('enhancer-theme');
const enhancerAnsiInput = document.getElementById('enhancer-ansi');
const enhancerInlineInput = document.getElementById('enhancer-inline');
const colorPreview = document.getElementById('color-preview');

// OpenCode controls
const ocEnabledInput = document.getElementById('oc-enabled');
const ocModeSelect = document.getElementById('oc-mode');
const ocWebFields = document.getElementById('oc-web-fields');
const ocServerUrlInput = document.getElementById('oc-server-url');
const ocTailscaleUrlInput = document.getElementById('oc-tailscale-url');
const ocConnModeSelect = document.getElementById('oc-conn-mode');
const ocExePathInput = document.getElementById('oc-exe-path');
const ocLaunchArgsInput = document.getElementById('oc-launch-args');
const ocAutoStartInput = document.getElementById('oc-auto-start');
const ocSeparateWindowInput = document.getElementById('oc-separate-window');
const ocTsStatusBadge = document.getElementById('oc-ts-status-badge');
const btnOcTsRefresh = document.getElementById('btn-oc-ts-refresh');
const ocTsPeersEl = document.getElementById('oc-ts-peers');
const ocTsPanelHint = document.getElementById('oc-ts-panel-hint');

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
const btnOcTestPrimary = document.getElementById('btn-oc-test-primary');
const btnOcTestTs = document.getElementById('btn-oc-test-ts');
const btnOcOpen = document.getElementById('btn-oc-open');
const btnOcLaunch = document.getElementById('btn-oc-launch');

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
let ocTsFormat = 'ip-4096';

const THEME_PALETTES = {
  'tokyo-night': {
    bg: '#161822', text: '#c0caf5', prompt: '#7dcfff', cmd: '#7aa2f7',
    cmdlet: '#2ac3de', flag: '#ff9e64', var: '#bb9af7', str: '#9ece6a',
    ip: '#f7768e', op: '#89ddff', comment: '#6b7394'
  },
  catppuccin: {
    bg: '#181825', text: '#cdd6f4', prompt: '#94e2d5', cmd: '#89b4fa',
    cmdlet: '#74c7ec', flag: '#fab387', var: '#cba6f7', str: '#a6e3a1',
    ip: '#f38ba8', op: '#94e2d5', comment: '#6c7086'
  },
  dracula: {
    bg: '#1e1f29', text: '#f8f8f2', prompt: '#8be9fd', cmd: '#50fa7b',
    cmdlet: '#8be9fd', flag: '#ffb86c', var: '#bd93f9', str: '#f1fa8c',
    ip: '#ff79c6', op: '#ff79c6', comment: '#6272a4'
  },
  gruvbox: {
    bg: '#1d2021', text: '#ebdbb2', prompt: '#8ec07c', cmd: '#83a598',
    cmdlet: '#8ec07c', flag: '#fe8019', var: '#d3869b', str: '#b8bb26',
    ip: '#fb4934', op: '#fe8019', comment: '#928374'
  },
  original: {
    bg: '#141720', text: '#cbd5e1', prompt: '#cbd5e1', cmd: '#cbd5e1',
    cmdlet: '#cbd5e1', flag: '#cbd5e1', var: '#cbd5e1', str: '#cbd5e1',
    ip: '#cbd5e1', op: '#cbd5e1', comment: '#94a3b8'
  }
};

function renderColorPreview() {
  const active = enhancerEnabledInput.checked ? enhancerThemeSelect.value : 'original';
  const p = THEME_PALETTES[active] || THEME_PALETTES['tokyo-night'];
  const ansiOk = enhancerEnabledInput.checked && enhancerAnsiInput.checked ? '#9ece6a' : p.text;
  colorPreview.style.background = p.bg;
  colorPreview.style.color = p.text;
  colorPreview.innerHTML = '';

  const lines = [
    [
      [p.comment, '# Escaneo y PowerShell sin perder colores'],
    ],
    [
      [p.prompt, '$ '], [p.cmd, 'sudo '], [p.cmd, 'nmap '],
      [p.flag, '-sC -sV '], [p.ip, '10.10.10.10'], [p.op, ' | '],
      [p.cmd, 'tee '], [p.str, '"scan.txt"']
    ],
    [
      [p.prompt, 'PS C:\\> '], [p.cmdlet, 'Get-ADUser '], [p.flag, '-Filter '],
      [p.op, '* '], [p.op, '| '], [p.cmdlet, 'Select-Object '], [p.var, '$env:USERNAME']
    ],
    [
      [ansiOk, '[+]'], [p.text, ' Puerto '], [p.ip, '443/tcp'], [p.text, ' abierto (ANSI SGR)']
    ]
  ];

  lines.forEach((tokens, idx) => {
    tokens.forEach(([color, txt]) => {
      const s = document.createElement('span');
      s.style.color = color;
      s.textContent = txt;
      colorPreview.appendChild(s);
    });
    if (idx < lines.length - 1) {
      colorPreview.appendChild(document.createTextNode('\n'));
    }
  });
}

function previewEnhancerLive() {
  renderColorPreview();
  window.desktopAPI
    .previewColorEnhancer({
      enabled: enhancerEnabledInput.checked,
      theme: enhancerThemeSelect.value,
      renderAnsi: enhancerAnsiInput.checked,
      enhanceInline: enhancerInlineInput.checked
    })
    .catch(() => {});
}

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

function syncOpenCodeMode() {
  const isExe = ocModeSelect.value === 'executable';
  ocWebFields.classList.toggle('hidden', isExe);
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

function buildPeerUrl(peer, format) {
  if (format === 'dns-https' && peer.dnsName) {
    return `https://${peer.dnsName}`;
  }
  const host = peer.ipv4 || peer.dnsName;
  let port = '3000';
  if (format === 'ip-8080') port = '8080';
  else if (format === 'ip-4096') port = '4096';
  else if (format === 'ip-3001') port = '3001';
  return `http://${host}:${port}`;
}

function renderTailscalePeers(status) {
  tsPeersEl.innerHTML = '';
  ocTsPeersEl.innerHTML = '';

  const applyBadge = (badgeEl) => {
    if (!badgeEl) return;
    if (status.connected) {
      badgeEl.className = 'badge ok';
      badgeEl.textContent = 'Tailscale conectado';
    } else if (status.installed) {
      badgeEl.className = 'badge warn';
      badgeEl.textContent = `Tailscale: ${status.backendState || 'Desconectado'}`;
    } else {
      badgeEl.className = 'badge';
      badgeEl.textContent = 'CLI no detectada (modo manual)';
    }
  };
  applyBadge(tsStatusBadge);
  applyBadge(ocTsStatusBadge);

  if (Array.isArray(status.peers) && status.peers.length > 0) {
    tsPanelHint.textContent = 'Haz clic en un equipo para rellenar el campo de Tailscale:';
    if (ocTsPanelHint) {
      ocTsPanelHint.textContent = 'Haz clic en un equipo para rellenar la URL Tailscale de OpenCode:';
    }
    status.peers.forEach((peer) => {
      const makeChip = (targetInput, getFormat, statusBoxToHide) => {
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
          targetInput.value = buildPeerUrl(peer, getFormat());
          hideBox(statusBoxToHide);
          targetInput.focus();
        });
        return btn;
      };

      tsPeersEl.appendChild(makeChip(tailscaleUrlInput, () => tsFormat, testStatus));
      ocTsPeersEl.appendChild(makeChip(ocTailscaleUrlInput, () => ocTsFormat, ocStatus));
    });
  } else {
    const emptyMsg =
      status.error || 'No se encontraron equipos activos. Escribe tu IP Tailscale (100.x.y.z:3000) o MagicDNS arriba.';
    tsPanelHint.textContent = emptyMsg;
    if (ocTsPanelHint) ocTsPanelHint.textContent = emptyMsg;
  }
}

async function loadTailscalePeers() {
  btnTsRefresh.disabled = true;
  if (btnOcTsRefresh) btnOcTsRefresh.disabled = true;
  tsStatusBadge.className = 'badge';
  tsStatusBadge.textContent = 'Consultando Tailscale...';
  if (ocTsStatusBadge) {
    ocTsStatusBadge.className = 'badge';
    ocTsStatusBadge.textContent = 'Consultando Tailscale...';
  }
  try {
    const status = await window.desktopAPI.getTailscaleStatus();
    renderTailscalePeers(status);
  } catch {
    tsStatusBadge.className = 'badge';
    tsStatusBadge.textContent = 'Modo manual';
    if (ocTsStatusBadge) {
      ocTsStatusBadge.className = 'badge';
      ocTsStatusBadge.textContent = 'Modo manual';
    }
  } finally {
    btnTsRefresh.disabled = false;
    if (btnOcTsRefresh) btnOcTsRefresh.disabled = false;
  }
}

async function runConnectionTest(inputEl, buttonEl, label, targetBox) {
  const rawUrl = inputEl.value.trim();
  if (!rawUrl) {
    showBox(targetBox, 'error', `Ingresa una dirección en "${label}" para probar.`);
    inputEl.focus();
    return;
  }
  buttonEl.disabled = true;
  showBox(targetBox, 'info', `Probando conexión con ${label}...`);
  try {
    const res = await window.desktopAPI.testConnection(rawUrl, allowSelfSignedInput.checked);
    if (res.ok) {
      inputEl.value = res.url;
      const via = res.isTailscale ? ' (Tailscale)' : '';
      showBox(targetBox, 'ok', `${label}${via}: conectado (HTTP ${res.statusCode} · ${res.latencyMs} ms).`);
    } else {
      showBox(targetBox, 'error', `${label}: ${res.errorMessage || 'No se pudo conectar.'}`);
    }
  } catch (err) {
    showBox(targetBox, 'error', err.message || 'Error al probar conexión.');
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

document.querySelectorAll('.chip.oc-preset[data-oc-url]').forEach((chip) => {
  chip.addEventListener('click', () => {
    ocServerUrlInput.value = chip.dataset.ocUrl;
    hideBox(ocStatus);
  });
});

document.querySelectorAll('.chip[data-ts-format]').forEach((chip) => {
  chip.addEventListener('click', () => {
    tsFormat = chip.dataset.tsFormat;
    document.querySelectorAll('.chip[data-ts-format]').forEach((c) => c.classList.remove('active'));
    chip.classList.add('active');
  });
});

document.querySelectorAll('.chip[data-oc-ts-format]').forEach((chip) => {
  chip.addEventListener('click', () => {
    ocTsFormat = chip.dataset.ocTsFormat;
    document.querySelectorAll('.chip[data-oc-ts-format]').forEach((c) => c.classList.remove('active'));
    chip.classList.add('active');
  });
});

btnTsRefresh.addEventListener('click', () => loadTailscalePeers());
if (btnOcTsRefresh) btnOcTsRefresh.addEventListener('click', () => loadTailscalePeers());
btnTestPrimary.addEventListener('click', () => runConnectionTest(urlInput, btnTestPrimary, 'URL principal', testStatus));
btnTestTailscale.addEventListener('click', () => runConnectionTest(tailscaleUrlInput, btnTestTailscale, 'Tailscale', testStatus));
btnOcTestPrimary.addEventListener('click', () => runConnectionTest(ocServerUrlInput, btnOcTestPrimary, 'OpenCode local', ocStatus));
btnOcTestTs.addEventListener('click', () => runConnectionTest(ocTailscaleUrlInput, btnOcTestTs, 'OpenCode Tailscale', ocStatus));

function collectOpenCodeConfig() {
  return {
    enabled: ocEnabledInput.checked,
    mode: ocModeSelect.value,
    serverUrl: ocServerUrlInput.value.trim(),
    tailscaleUrl: ocTailscaleUrlInput.value.trim(),
    connectionMode: ocConnModeSelect.value,
    executablePath: ocExePathInput.value.trim(),
    launchArgs: ocLaunchArgsInput.value.trim(),
    autoStartLocal: ocAutoStartInput.checked,
    openInSeparateWindow: ocSeparateWindowInput.checked
  };
}

btnOcOpen.addEventListener('click', async () => {
  hideBox(ocStatus);
  btnOcOpen.disabled = true;
  try {
    const oc = collectOpenCodeConfig();
    const saveRes = await window.desktopAPI.updateSettings({ opencode: oc });
    if (!saveRes.ok) {
      showBox(ocStatus, 'error', saveRes.error || 'No se pudo guardar la configuración de OpenCode.');
      return;
    }

    if (oc.openInSeparateWindow) {
      await window.desktopAPI.openOpencodeWindow();
    } else {
      await window.desktopAPI.switchWorkspace('opencode');
    }
    await window.desktopAPI.closeSettings();
  } catch (err) {
    showBox(ocStatus, 'error', err.message || 'No se pudo abrir OpenCode GUI.');
  } finally {
    btnOcOpen.disabled = false;
  }
});

btnOcLaunch.addEventListener('click', async () => {
  hideBox(ocStatus);
  const exePath = ocExePathInput.value.trim();
  const args = ocLaunchArgsInput.value.trim();
  btnOcLaunch.disabled = true;
  try {
    const res = await window.desktopAPI.launchOpencodeExe(exePath, args, ocModeSelect.value === 'web');
    if (res.ok) {
      showBox(ocStatus, 'ok', 'Proceso de OpenCode iniciado correctamente.');
    } else {
      showBox(ocStatus, 'error', res.error || 'No se pudo iniciar OpenCode.');
    }
  } catch (err) {
    showBox(ocStatus, 'error', err.message || 'Error al ejecutar OpenCode.');
  } finally {
    btnOcLaunch.disabled = false;
  }
});

enhancerEnabledInput.addEventListener('change', previewEnhancerLive);
enhancerThemeSelect.addEventListener('change', previewEnhancerLive);
enhancerAnsiInput.addEventListener('change', previewEnhancerLive);
enhancerInlineInput.addEventListener('change', previewEnhancerLive);
ocModeSelect.addEventListener('change', syncOpenCodeMode);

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
    const res = await window.desktopAPI.clearCache(false);
    if (res.ok) {
      showBox(globalStatus, 'ok', 'Caché de WebView2 limpiada correctamente.');
    } else {
      showBox(globalStatus, 'error', res.error || 'No se pudo limpiar la caché.');
    }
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
    const res = await window.desktopAPI.clearCache(true);
    if (res.ok) {
      showBox(globalStatus, 'ok', 'Sesión y cookies reiniciadas. Recargando...');
    } else {
      showBox(globalStatus, 'error', res.error || 'No se pudo reiniciar la sesión.');
    }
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
    showBox(globalStatus, 'error', 'Configura al menos una URL principal o una dirección de Tailscale para Open WebUI.');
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
      startMinimized: openAtLoginInput.checked && startMinimizedInput.checked,
      colorEnhancer: {
        enabled: enhancerEnabledInput.checked,
        theme: enhancerThemeSelect.value,
        renderAnsi: enhancerAnsiInput.checked,
        enhanceInline: enhancerInlineInput.checked
      },
      opencode: collectOpenCodeConfig()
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

  versionPill.textContent = `v${state.appVersion || '2.0.0'} · Rust`;

  const cfg = state.config || {};
  urlInput.value = cfg.serverUrl || '';
  tailscaleUrlInput.value = cfg.tailscaleUrl || '';
  connectionModeSelect.value = cfg.connectionMode || 'auto';
  allowSelfSignedInput.checked = Boolean(cfg.allowSelfSigned);
  autoRetryInput.value = String(cfg.autoRetrySeconds || 5);

  const enhancer = cfg.colorEnhancer || {};
  enhancerEnabledInput.checked = enhancer.enabled !== false;
  enhancerThemeSelect.value = enhancer.theme || 'tokyo-night';
  enhancerAnsiInput.checked = enhancer.renderAnsi !== false;
  enhancerInlineInput.checked = enhancer.enhanceInline !== false;
  renderColorPreview();

  const oc = cfg.opencode || {};
  ocEnabledInput.checked = oc.enabled !== false;
  ocModeSelect.value = oc.mode || 'web';
  ocServerUrlInput.value = oc.serverUrl || 'http://localhost:4096';
  ocTailscaleUrlInput.value = oc.tailscaleUrl || '';
  ocConnModeSelect.value = oc.connectionMode || 'auto';
  ocExePathInput.value = oc.executablePath || '';
  ocLaunchArgsInput.value = oc.launchArgs || '';
  ocAutoStartInput.checked = Boolean(oc.autoStartLocal);
  ocSeparateWindowInput.checked = Boolean(oc.openInSeparateWindow);
  syncOpenCodeMode();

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
    loginHint.textContent = 'Se aplica automáticamente al usar el ejecutable empaquetado (.exe).';
  }

  if (!state.shortcutRegistered && currentShortcut) {
    showBox(
      globalStatus,
      'warn',
      `El atajo "${formatAcceleratorForDisplay(currentShortcut)}" no pudo registrarse (puede estar ocupado por otra app).`
    );
  }

  loadTailscalePeers().catch(() => {});
}

init();
