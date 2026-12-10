const http = require('http');
const https = require('https');
const { normalizeServerUrl } = require('./config-store');
const { isTailscaleUrl } = require('./tailscale');

const CERT_ERROR_CODES = new Set([
  'DEPTH_ZERO_SELF_SIGNED_CERT',
  'SELF_SIGNED_CERT_IN_CHAIN',
  'UNABLE_TO_VERIFY_LEAF_SIGNATURE',
  'ERR_TLS_CERT_ALTNAME_INVALID',
  'CERT_HAS_EXPIRED',
  'CERT_NOT_YET_VALID',
  'UNABLE_TO_GET_ISSUER_CERT',
  'UNABLE_TO_GET_ISSUER_CERT_LOCALLY'
]);

function formatNetworkError(err, tailscale) {
  const code = err && err.code ? String(err.code) : 'UNKNOWN';
  const isCertError = CERT_ERROR_CODES.has(code) || /certificate|self[- ]signed|tls/i.test(err.message || '');

  if (isCertError) {
    return {
      errorCode: code,
      isCertError: true,
      errorMessage: 'Certificado HTTPS no confiable o autofirmado. Activa "Aceptar certificados autofirmados" si confías en este servidor.'
    };
  }

  switch (code) {
    case 'ECONNREFUSED':
      return {
        errorCode: code,
        isCertError: false,
        errorMessage: tailscale
          ? 'Conexión rechazada por Tailscale. Verifica que Open WebUI esté encendido, escuche en 0.0.0.0 (no solo 127.0.0.1) y el puerto esté permitido.'
          : 'Conexión rechazada. Verifica que Open WebUI esté encendido y escuchando en ese puerto.'
      };
    case 'ENOTFOUND':
      return {
        errorCode: code,
        isCertError: false,
        errorMessage: tailscale
          ? 'No se pudo resolver el nombre MagicDNS (.ts.net). Verifica que Tailscale esté conectado y con MagicDNS activo.'
          : 'No se encontró el servidor (DNS). Revisa el nombre de host o dirección IP.'
      };
    case 'ETIMEDOUT':
    case 'TIMEOUT':
      return {
        errorCode: code,
        isCertError: false,
        errorMessage: tailscale
          ? 'Tiempo de espera agotado por Tailscale. Verifica que Tailscale esté conectado en ambos equipos y revisa el firewall.'
          : 'Tiempo de espera agotado al intentar conectar con el servidor.'
      };
    case 'EHOSTUNREACH':
    case 'ENETUNREACH':
      return {
        errorCode: code,
        isCertError: false,
        errorMessage: tailscale
          ? 'No se puede alcanzar el equipo en Tailscale. Comprueba que Tailscale esté activo en este PC.'
          : 'No se puede alcanzar el servidor. Verifica tu conexión de red o VPN.'
      };
    case 'ECONNRESET':
      return {
        errorCode: code,
        isCertError: false,
        errorMessage: 'El servidor cerró la conexión inesperadamente (revisa si usa http:// o https://).'
      };
    default:
      return {
        errorCode: code,
        isCertError: false,
        errorMessage: err && err.message ? err.message : 'Error desconocido al conectar con el servidor.'
      };
  }
}

function probeServer(rawUrl, options = {}) {
  const { allowSelfSigned = false } = options;

  let normalizedUrl;
  try {
    normalizedUrl = normalizeServerUrl(rawUrl);
  } catch (err) {
    return Promise.resolve({
      ok: false,
      url: rawUrl,
      isTailscale: false,
      statusCode: null,
      latencyMs: 0,
      errorCode: 'INVALID_URL',
      isCertError: false,
      errorMessage: err.message
    });
  }

  const tailscale = isTailscaleUrl(normalizedUrl);
  const timeoutMs = options.timeoutMs || (tailscale ? 7500 : 5000);
  const startedAt = Date.now();

  return new Promise((resolve) => {
    const parsed = new URL(normalizedUrl);
    const transport = parsed.protocol === 'https:' ? https : http;

    const reqOptions = {
      protocol: parsed.protocol,
      hostname: parsed.hostname,
      port: parsed.port || (parsed.protocol === 'https:' ? 443 : 80),
      path: `${parsed.pathname || '/'}${parsed.search || ''}`,
      method: 'GET',
      timeout: timeoutMs,
      headers: {
        'User-Agent': 'OpenWebUI-Desktop/1.0',
        Accept: 'text/html,application/json,*/*'
      }
    };

    if (parsed.protocol === 'https:') {
      reqOptions.rejectUnauthorized = !allowSelfSigned;
    }

    let settled = false;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      resolve(result);
    };

    const req = transport.request(reqOptions, (res) => {
      const latencyMs = Date.now() - startedAt;
      const statusCode = res.statusCode || 0;
      res.resume();

      if (statusCode > 0 && statusCode < 500) {
        finish({
          ok: true,
          url: normalizedUrl,
          isTailscale: tailscale,
          statusCode,
          latencyMs,
          errorCode: null,
          isCertError: false,
          errorMessage: null
        });
      } else {
        finish({
          ok: false,
          url: normalizedUrl,
          isTailscale: tailscale,
          statusCode,
          latencyMs,
          errorCode: `HTTP_${statusCode}`,
          isCertError: false,
          errorMessage: `El servidor respondió con error HTTP ${statusCode}. Puede estar arrancando todavía.`
        });
      }
    });

    req.on('timeout', () => {
      req.destroy(Object.assign(new Error('Tiempo de espera agotado.'), { code: 'TIMEOUT' }));
    });

    req.on('error', (err) => {
      const latencyMs = Date.now() - startedAt;
      const formatted = formatNetworkError(err, tailscale);
      finish({
        ok: false,
        url: normalizedUrl,
        isTailscale: tailscale,
        statusCode: null,
        latencyMs,
        ...formatted
      });
    });

    req.end();
  });
}

module.exports = {
  probeServer
};
