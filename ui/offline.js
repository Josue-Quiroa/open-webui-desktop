const offlineTitle = document.getElementById('offline-title');
const offlineSubtitle = document.getElementById('offline-subtitle');
const serverUrlBox = document.getElementById('server-url-box');
const workspaceBadge = document.getElementById('workspace-badge');
const routeBadge = document.getElementById('route-badge');
const tsWarningBox = document.getElementById('ts-warning-box');
const errorBox = document.getElementById('error-box');
const progressBar = document.getElementById('progress-bar');
const countdownText = document.getElementById('countdown-text');
const btnToggleAuto = document.getElementById('btn-toggle-auto');
const btnRetry = document.getElementById('btn-retry');
const btnSettings = document.getElementById('btn-settings');
const btnSwitchRoute = document.getElementById('btn-switch-route');
const btnSwitchWs = document.getElementById('btn-switch-ws');

let retryIntervalSeconds = 5;
let remainingMs = 5000;
let autoRetryPaused = false;
let isChecking = false;
let tickHandle = null;
let lastTickAt = Date.now();
let switchTargetMode = null;
let activeWorkspace = 'openwebui';

function updateCountdownUI() {
  if (isChecking) {
    countdownText.textContent = 'Comprobando conexión...';
    progressBar.style.width = '100%';
    return;
  }

  if (autoRetryPaused) {
    countdownText.textContent = 'Reintento automático en pausa';
    return;
  }

  const secondsLeft = Math.max(0, Math.ceil(remainingMs / 1000));
  const pct = Math.max(0, Math.min(100, (remainingMs / (retryIntervalSeconds * 1000)) * 100));
  countdownText.textContent = `Reintentando automáticamente en ${secondsLeft} s...`;
  progressBar.style.width = `${pct}%`;
}

async function checkTailscaleWarning(viaTailscale) {
  if (!viaTailscale) {
    tsWarningBox.className = 'status-box warn';
    tsWarningBox.textContent = '';
    return;
  }
  try {
    const ts = await window.desktopAPI.getTailscaleStatus();
    if (ts && ts.installed && !ts.connected) {
      tsWarningBox.className = 'status-box visible warn';
      tsWarningBox.textContent =
        `Tailscale aparece como "${ts.backendState}" en este equipo. Conecta Tailscale para alcanzar tu servidor.`;
    } else {
      tsWarningBox.className = 'status-box warn';
      tsWarningBox.textContent = '';
    }
  } catch {
    tsWarningBox.className = 'status-box warn';
    tsWarningBox.textContent = '';
  }
}

async function attemptReconnect() {
  if (isChecking) return;
  isChecking = true;
  btnRetry.disabled = true;
  errorBox.className = 'status-box visible info';
  errorBox.textContent = `Intentando conectar con ${activeWorkspace === 'opencode' ? 'OpenCode GUI' : 'Open WebUI'}...`;
  updateCountdownUI();

  try {
    const res = await window.desktopAPI.retryNow();
    if (!res.ok) {
      errorBox.className = 'status-box visible error';
      errorBox.textContent = res.errorMessage || 'El servidor aún no está disponible.';
      await checkTailscaleWarning(Boolean(res.isTailscale));
    }
  } catch (err) {
    errorBox.className = 'status-box visible error';
    errorBox.textContent = err.message || 'No se pudo comprobar la conexión.';
  } finally {
    isChecking = false;
    btnRetry.disabled = false;
    remainingMs = retryIntervalSeconds * 1000;
    lastTickAt = Date.now();
    updateCountdownUI();
  }
}

function startTimerLoop() {
  if (tickHandle) clearInterval(tickHandle);
  lastTickAt = Date.now();

  tickHandle = setInterval(() => {
    const now = Date.now();
    const delta = now - lastTickAt;
    lastTickAt = now;

    if (autoRetryPaused || isChecking) return;

    remainingMs -= delta;
    if (remainingMs <= 0) {
      remainingMs = 0;
      updateCountdownUI();
      attemptReconnect();
    } else {
      updateCountdownUI();
    }
  }, 200);
}

btnRetry.addEventListener('click', () => {
  attemptReconnect();
});

btnToggleAuto.addEventListener('click', () => {
  autoRetryPaused = !autoRetryPaused;
  btnToggleAuto.textContent = autoRetryPaused ? 'Reanudar' : 'Pausar';
  if (!autoRetryPaused) {
    lastTickAt = Date.now();
  }
  updateCountdownUI();
});

btnSettings.addEventListener('click', () => {
  window.desktopAPI.openSettings();
});

btnSwitchRoute.addEventListener('click', async () => {
  if (!switchTargetMode) return;
  btnSwitchRoute.disabled = true;
  try {
    await window.desktopAPI.switchConnectionMode(switchTargetMode);
  } finally {
    btnSwitchRoute.disabled = false;
  }
});

btnSwitchWs.addEventListener('click', async () => {
  const nextWs = activeWorkspace === 'opencode' ? 'openwebui' : 'opencode';
  btnSwitchWs.disabled = true;
  try {
    await window.desktopAPI.switchWorkspace(nextWs);
  } finally {
    btnSwitchWs.disabled = false;
  }
});

async function refreshState() {
  const state = await window.desktopAPI.getState();
  if (!state || !state.config) return;

  const cfg = state.config;
  activeWorkspace = state.activeWorkspace || 'openwebui';
  const isOpenCode = activeWorkspace === 'opencode';

  workspaceBadge.textContent = isOpenCode ? 'OpenCode GUI' : 'Open WebUI';
  offlineTitle.textContent = 'No se pudo conectar';
  offlineSubtitle.textContent = isOpenCode
    ? 'Tu instancia de OpenCode GUI no responde en este momento'
    : 'Tu instancia de Open WebUI no responde en este momento';

  const shownUrl =
    state.activeUrl ||
    (isOpenCode
      ? cfg.opencode?.serverUrl || cfg.opencode?.tailscaleUrl
      : cfg.serverUrl || cfg.tailscaleUrl) ||
    '(Sin URL configurada)';
  serverUrlBox.textContent = shownUrl;

  const viaTailscale = Boolean(state.activeViaTailscale);
  if (viaTailscale) {
    routeBadge.textContent = 'Tailscale';
    routeBadge.className = 'badge tailscale';
  } else {
    routeBadge.className = 'badge hidden';
  }

  if (!isOpenCode && cfg.serverUrl && cfg.tailscaleUrl) {
    if (cfg.connectionMode === 'primary') {
      switchTargetMode = 'tailscale';
      btnSwitchRoute.textContent = 'Usar Tailscale';
      btnSwitchRoute.classList.remove('hidden');
    } else if (cfg.connectionMode === 'tailscale') {
      switchTargetMode = 'primary';
      btnSwitchRoute.textContent = 'Usar principal';
      btnSwitchRoute.classList.remove('hidden');
    } else {
      switchTargetMode = null;
      btnSwitchRoute.classList.add('hidden');
    }
  } else {
    switchTargetMode = null;
    btnSwitchRoute.classList.add('hidden');
  }

  if (isOpenCode && (cfg.serverUrl || cfg.tailscaleUrl)) {
    btnSwitchWs.textContent = 'Volver a Open WebUI';
    btnSwitchWs.classList.remove('hidden');
  } else {
    btnSwitchWs.classList.add('hidden');
  }

  retryIntervalSeconds = cfg.autoRetrySeconds || 5;
  remainingMs = retryIntervalSeconds * 1000;

  errorBox.className = 'status-box visible error';
  errorBox.textContent =
    state.lastError || 'No se pudo establecer conexión con el servidor.';

  await checkTailscaleWarning(viaTailscale);
  updateCountdownUI();
}

window.addEventListener('focus', () => {
  refreshState().catch(() => {});
});

refreshState()
  .then(() => startTimerLoop())
  .catch(() => startTimerLoop());
