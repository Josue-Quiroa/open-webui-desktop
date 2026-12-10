const form = document.getElementById('setup-form');
const tabLocal = document.getElementById('tab-local');
const tabTailscale = document.getElementById('tab-tailscale');
const paneLocal = document.getElementById('pane-local');
const paneTailscale = document.getElementById('pane-tailscale');

const urlInput = document.getElementById('server-url');
const tailscaleUrlInput = document.getElementById('tailscale-url');
const selfSignedCheckbox = document.getElementById('allow-self-signed');
const statusBox = document.getElementById('status-box');
const btnTest = document.getElementById('btn-test');
const btnConnect = document.getElementById('btn-connect');

const tsStatusBadge = document.getElementById('ts-status-badge');
const btnTsRefresh = document.getElementById('btn-ts-refresh');
const tsPeersEl = document.getElementById('ts-peers');
const tsPanelHint = document.getElementById('ts-panel-hint');

let activeTab = 'local'; // 'local' | 'tailscale'
let tsFormat = 'ip-3000'; // 'ip-3000' | 'ip-8080' | 'dns-https'
let tsLoadedOnce = false;

function setStatus(type, message) {
  statusBox.className = `status-box visible ${type}`;
  statusBox.textContent = message;
}

function clearStatus() {
  statusBox.className = 'status-box';
  statusBox.textContent = '';
}

function setBusy(isBusy) {
  btnTest.disabled = isBusy;
  btnConnect.disabled = isBusy;
}

function getActiveUrlInput() {
  return activeTab === 'tailscale' ? tailscaleUrlInput : urlInput;
}

function switchTab(tab) {
  activeTab = tab;
  clearStatus();
  const isTs = tab === 'tailscale';

  tabLocal.classList.toggle('active', !isTs);
  tabLocal.setAttribute('aria-selected', String(!isTs));
  tabTailscale.classList.toggle('active', isTs);
  tabTailscale.setAttribute('aria-selected', String(isTs));

  paneLocal.classList.toggle('hidden', isTs);
  paneTailscale.classList.toggle('hidden', !isTs);

  if (isTs) {
    tailscaleUrlInput.focus();
    if (!tsLoadedOnce) {
      tsLoadedOnce = true;
      loadTailscalePeers();
    }
  } else {
    urlInput.focus();
  }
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
    tsPanelHint.textContent = 'Haz clic en un equipo de tu tailnet para rellenar su dirección:';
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
        clearStatus();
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
    tsPanelHint.textContent = 'Escribe tu dirección Tailscale manualmente arriba.';
  } finally {
    btnTsRefresh.disabled = false;
  }
}

tabLocal.addEventListener('click', () => switchTab('local'));
tabTailscale.addEventListener('click', () => switchTab('tailscale'));
btnTsRefresh.addEventListener('click', () => loadTailscalePeers());

document.querySelectorAll('.chip[data-url]').forEach((chip) => {
  chip.addEventListener('click', () => {
    urlInput.value = chip.dataset.url;
    clearStatus();
    urlInput.focus();
  });
});

document.querySelectorAll('.chip[data-ts-format]').forEach((chip) => {
  chip.addEventListener('click', () => {
    tsFormat = chip.dataset.tsFormat;
    document.querySelectorAll('.chip[data-ts-format]').forEach((c) => c.classList.remove('active'));
    chip.classList.add('active');
  });
});

btnTest.addEventListener('click', async () => {
  const inputEl = getActiveUrlInput();
  const rawUrl = inputEl.value.trim();
  if (!rawUrl) {
    setStatus(
      'error',
      activeTab === 'tailscale'
        ? 'Ingresa una dirección de Tailscale. Ejemplo: http://100.x.y.z:3000 o mi-pc.tailxxxx.ts.net'
        : 'Ingresa una URL primero. Ejemplo: http://localhost:3000'
    );
    inputEl.focus();
    return;
  }

  setBusy(true);
  setStatus('info', 'Probando conexión con el servidor...');

  try {
    const res = await window.desktopAPI.testConnection(rawUrl, selfSignedCheckbox.checked);
    if (res.ok) {
      inputEl.value = res.url;
      const via = res.isTailscale ? ' por Tailscale' : '';
      setStatus('ok', `Conexión exitosa${via} (HTTP ${res.statusCode} · ${res.latencyMs} ms). Listo para conectar.`);
    } else {
      setStatus('error', res.errorMessage || 'No se pudo conectar con el servidor.');
    }
  } catch (err) {
    setStatus('error', err.message || 'Ocurrió un error al probar la conexión.');
  } finally {
    setBusy(false);
  }
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const inputEl = getActiveUrlInput();
  const rawUrl = inputEl.value.trim();

  if (!rawUrl) {
    setStatus('error', 'Ingresa la dirección de tu servidor Open WebUI.');
    inputEl.focus();
    return;
  }

  setBusy(true);
  setStatus('info', 'Guardando configuración y conectando...');

  const payload = activeTab === 'tailscale'
    ? {
        serverUrl: '',
        tailscaleUrl: rawUrl,
        connectionMode: 'auto',
        allowSelfSigned: selfSignedCheckbox.checked
      }
    : {
        serverUrl: rawUrl,
        tailscaleUrl: '',
        connectionMode: 'auto',
        allowSelfSigned: selfSignedCheckbox.checked
      };

  try {
    const res = await window.desktopAPI.saveAndConnect(payload);
    if (!res.ok) {
      setStatus('error', res.error || 'No se pudo guardar la configuración.');
      setBusy(false);
    }
  } catch (err) {
    setStatus('error', err.message || 'Error al guardar la configuración.');
    setBusy(false);
  }
});

async function init() {
  try {
    const state = await window.desktopAPI.getState();
    if (state && state.config) {
      urlInput.value = state.config.serverUrl || '';
      tailscaleUrlInput.value = state.config.tailscaleUrl || '';
      selfSignedCheckbox.checked = Boolean(state.config.allowSelfSigned);

      if (!state.config.serverUrl && state.config.tailscaleUrl) {
        switchTab('tailscale');
        return;
      }
    }
    urlInput.focus();
  } catch {
    urlInput.focus();
  }
}

init();
