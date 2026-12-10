const fs = require('fs');
const path = require('path');
const { app } = require('electron');

const VALID_CONNECTION_MODES = new Set(['auto', 'primary', 'tailscale']);

const DEFAULT_CONFIG = {
  serverUrl: '',
  tailscaleUrl: '',
  connectionMode: 'auto', // 'auto' | 'primary' | 'tailscale'
  zoomFactor: 1.0,
  allowSelfSigned: false,
  openAtLogin: false,
  startMinimized: false,
  closeToTray: true,
  alwaysOnTop: false,
  globalShortcut: 'CommandOrControl+Shift+O',
  autoRetrySeconds: 5,
  windowBounds: {
    width: 1280,
    height: 840,
    x: undefined,
    y: undefined,
    isMaximized: false
  }
};

function inferDefaultProtocol(trimmed) {
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  // Tailscale MagicDNS (*.ts.net) without an explicit port typically runs over Tailscale Serve/Funnel HTTPS
  const hostPart = trimmed.split('/')[0];
  const hasExplicitPort = /:\d+$/.test(hostPart);
  if (/\.ts\.net$/i.test(hostPart) && !hasExplicitPort) {
    return `https://${trimmed}`;
  }
  return `http://${trimmed}`;
}

function normalizeServerUrl(rawInput, { allowEmpty = false } = {}) {
  if (rawInput == null || rawInput === '') {
    if (allowEmpty) return '';
    throw new Error('Ingresa la URL de tu servidor Open WebUI.');
  }

  if (typeof rawInput !== 'string') {
    throw new Error('La URL debe ser una cadena de texto.');
  }

  const trimmed = rawInput.trim();
  if (!trimmed) {
    if (allowEmpty) return '';
    throw new Error('Ingresa la URL de tu servidor Open WebUI.');
  }

  const withProtocol = inferDefaultProtocol(trimmed);

  let parsed;
  try {
    parsed = new URL(withProtocol);
  } catch {
    throw new Error('La URL ingresada no es válida. Ejemplo: http://localhost:3000 o http://100.x.y.z:3000');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Solo se admiten URLs con protocolo http:// o https://.');
  }

  if (!parsed.hostname) {
    throw new Error('La URL debe incluir un host o dirección IP válida.');
  }

  const normalized = parsed.toString();
  return normalized.endsWith('/') && parsed.pathname === '/'
    ? normalized.slice(0, -1)
    : normalized;
}

function clamp(value, min, max, fallback) {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
}

class ConfigStore {
  constructor() {
    this.configPath = path.join(app.getPath('userData'), 'config.json');
    this.data = this._load();
  }

  _load() {
    try {
      if (!fs.existsSync(this.configPath)) {
        return this._cloneDefaults();
      }
      const raw = fs.readFileSync(this.configPath, 'utf8');
      const parsed = JSON.parse(raw);
      return this._mergeWithDefaults(parsed);
    } catch {
      return this._cloneDefaults();
    }
  }

  _cloneDefaults() {
    return {
      ...DEFAULT_CONFIG,
      windowBounds: { ...DEFAULT_CONFIG.windowBounds }
    };
  }

  _mergeWithDefaults(raw) {
    const merged = {
      ...this._cloneDefaults(),
      ...(raw && typeof raw === 'object' ? raw : {})
    };

    try {
      merged.serverUrl = normalizeServerUrl(merged.serverUrl, { allowEmpty: true });
    } catch {
      merged.serverUrl = '';
    }

    try {
      merged.tailscaleUrl = normalizeServerUrl(merged.tailscaleUrl, { allowEmpty: true });
    } catch {
      merged.tailscaleUrl = '';
    }

    merged.connectionMode = VALID_CONNECTION_MODES.has(merged.connectionMode)
      ? merged.connectionMode
      : 'auto';

    merged.zoomFactor = Math.round(clamp(merged.zoomFactor, 0.75, 1.5, 1.0) * 100) / 100;
    merged.autoRetrySeconds = Math.round(clamp(merged.autoRetrySeconds, 3, 60, 5));
    merged.allowSelfSigned = Boolean(merged.allowSelfSigned);
    merged.openAtLogin = Boolean(merged.openAtLogin);
    merged.startMinimized = Boolean(merged.startMinimized);
    merged.closeToTray = Boolean(merged.closeToTray);
    merged.alwaysOnTop = Boolean(merged.alwaysOnTop);
    merged.globalShortcut = typeof merged.globalShortcut === 'string'
      ? merged.globalShortcut.trim()
      : DEFAULT_CONFIG.globalShortcut;

    const bounds = raw && raw.windowBounds && typeof raw.windowBounds === 'object'
      ? raw.windowBounds
      : {};
    merged.windowBounds = {
      width: Math.round(clamp(bounds.width, 640, 4096, DEFAULT_CONFIG.windowBounds.width)),
      height: Math.round(clamp(bounds.height, 480, 2160, DEFAULT_CONFIG.windowBounds.height)),
      x: Number.isFinite(bounds.x) ? Math.round(bounds.x) : undefined,
      y: Number.isFinite(bounds.y) ? Math.round(bounds.y) : undefined,
      isMaximized: Boolean(bounds.isMaximized)
    };

    return merged;
  }

  _save() {
    const dir = path.dirname(this.configPath);
    fs.mkdirSync(dir, { recursive: true });
    const tmpPath = `${this.configPath}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(this.data, null, 2), 'utf8');
    fs.renameSync(tmpPath, this.configPath);
  }

  getAll() {
    return {
      ...this.data,
      windowBounds: { ...this.data.windowBounds }
    };
  }

  get(key) {
    return this.data[key];
  }

  update(partial) {
    const next = { ...this.data, ...partial };
    if (Object.prototype.hasOwnProperty.call(partial, 'serverUrl')) {
      next.serverUrl = normalizeServerUrl(partial.serverUrl, { allowEmpty: true });
    }
    if (Object.prototype.hasOwnProperty.call(partial, 'tailscaleUrl')) {
      next.tailscaleUrl = normalizeServerUrl(partial.tailscaleUrl, { allowEmpty: true });
    }
    this.data = this._mergeWithDefaults(next);
    this._save();
    return this.getAll();
  }

  setWindowBounds(bounds) {
    this.data = this._mergeWithDefaults({
      ...this.data,
      windowBounds: { ...this.data.windowBounds, ...bounds }
    });
    this._save();
  }
}

module.exports = {
  ConfigStore,
  DEFAULT_CONFIG,
  normalizeServerUrl
};
