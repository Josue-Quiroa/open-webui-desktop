const { execFile } = require('child_process');
const fs = require('fs');
const path = require('path');

/**
 * Checks whether an IPv4 address belongs to Tailscale's CGNAT range (100.64.0.0/10).
 */
function isTailscaleIPv4(hostname) {
  if (typeof hostname !== 'string') return false;
  const parts = hostname.split('.');
  if (parts.length !== 4) return false;
  const nums = parts.map((p) => Number(p));
  if (nums.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return false;
  return nums[0] === 100 && nums[1] >= 64 && nums[1] <= 127;
}

/**
 * Checks whether an IPv6 address belongs to Tailscale's ULA prefix (fd7a:115c:a1e0::/48).
 */
function isTailscaleIPv6(hostname) {
  if (typeof hostname !== 'string') return false;
  const clean = hostname.replace(/^\[|\]$/g, '').toLowerCase();
  return clean.startsWith('fd7a:115c:a1e0:');
}

/**
 * Checks whether a hostname is a Tailscale MagicDNS domain (*.ts.net) or Tailscale IP.
 */
function isTailscaleHost(hostname) {
  if (typeof hostname !== 'string') return false;
  const h = hostname.trim().toLowerCase();
  if (!h) return false;
  if (h.endsWith('.ts.net')) return true;
  if (isTailscaleIPv4(h)) return true;
  if (isTailscaleIPv6(h)) return true;
  return false;
}

function isTailscaleUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return false;
  try {
    const parsed = new URL(rawUrl);
    return isTailscaleHost(parsed.hostname);
  } catch {
    return false;
  }
}

function findTailscaleBinary() {
  if (process.platform === 'win32') {
    const candidates = [
      path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Tailscale', 'tailscale.exe'),
      path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Tailscale', 'tailscale.exe'),
      path.join(process.env.LOCALAPPDATA || '', 'Tailscale', 'tailscale.exe')
    ];
    for (const candidate of candidates) {
      if (candidate && fs.existsSync(candidate)) {
        return candidate;
      }
    }
    return 'tailscale.exe';
  }
  return 'tailscale';
}

function execTailscaleStatus(binary, timeoutMs = 2500) {
  return new Promise((resolve, reject) => {
    execFile(
      binary,
      ['status', '--json'],
      { timeout: timeoutMs, windowsHide: true, maxBuffer: 2 * 1024 * 1024 },
      (err, stdout) => {
        if (err) {
          reject(err);
          return;
        }
        try {
          resolve(JSON.parse(stdout));
        } catch (parseErr) {
          reject(parseErr);
        }
      }
    );
  });
}

function formatPeerEntry(node, isSelf) {
  if (!node) return null;
  const ips = Array.isArray(node.TailscaleIPs) ? node.TailscaleIPs : [];
  const ipv4 = ips.find((ip) => isTailscaleIPv4(ip)) || ips[0] || '';
  const dnsName = typeof node.DNSName === 'string'
    ? node.DNSName.replace(/\.$/, '')
    : '';
  const hostName = node.HostName || dnsName.split('.')[0] || ipv4;

  if (!ipv4 && !dnsName) return null;

  return {
    name: hostName,
    dnsName,
    ipv4,
    online: isSelf ? true : Boolean(node.Online),
    isSelf: Boolean(isSelf),
    os: node.OS || ''
  };
}

/**
 * Inspects local Tailscale status and discovers peers in the user's tailnet (read-only).
 */
async function getTailscaleStatus() {
  const binary = findTailscaleBinary();
  try {
    const status = await execTailscaleStatus(binary);
    const backendState = status.BackendState || 'Unknown';
    const connected = backendState === 'Running';
    const magicDNSSuffix = status.MagicDNSSuffix || '';
    const peers = [];

    const selfEntry = formatPeerEntry(status.Self, true);
    if (selfEntry) peers.push(selfEntry);

    if (status.Peer && typeof status.Peer === 'object') {
      for (const peerNode of Object.values(status.Peer)) {
        const entry = formatPeerEntry(peerNode, false);
        if (entry) peers.push(entry);
      }
    }

    // Sort: online peers first (non-self before self if user connects to remote server), then alphabetical
    peers.sort((a, b) => {
      if (a.online !== b.online) return a.online ? -1 : 1;
      if (a.isSelf !== b.isSelf) return a.isSelf ? 1 : -1;
      return a.name.localeCompare(b.name);
    });

    return {
      installed: true,
      connected,
      backendState,
      magicDNSSuffix,
      peers
    };
  } catch (err) {
    const notFound = err && (err.code === 'ENOENT' || /not recognized|cannot find/i.test(err.message || ''));
    return {
      installed: !notFound,
      connected: false,
      backendState: notFound ? 'NotInstalled' : 'Unavailable',
      magicDNSSuffix: '',
      peers: [],
      error: notFound
        ? 'No se detectó la CLI de Tailscale en este equipo (igual puedes escribir tu dirección Tailscale manualmente).'
        : 'Tailscale no responde o está desconectado.'
    };
  }
}

module.exports = {
  isTailscaleIPv4,
  isTailscaleIPv6,
  isTailscaleHost,
  isTailscaleUrl,
  getTailscaleStatus
};
