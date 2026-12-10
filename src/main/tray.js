const path = require('path');
const { Tray, Menu, nativeImage } = require('electron');

class TrayManager {
  constructor(handlers) {
    this.handlers = handlers;
    this.tray = null;
    this.balloonShown = false;
  }

  init() {
    const iconPath = path.join(__dirname, '..', '..', 'assets', 'tray-icon.png');
    const icon = nativeImage.createFromPath(iconPath);

    this.tray = new Tray(icon);
    this.tray.setToolTip('Open WebUI Desktop');
    this.tray.on('click', () => this.handlers.onToggleWindow());
    this.refreshMenu();
  }

  refreshMenu() {
    if (!this.tray) return;
    const state = this.handlers.getTrayState();
    const { config, activeUrl, activeViaTailscale } = state;
    const hasAnyUrl = Boolean(config.serverUrl || config.tailscaleUrl);
    const hasBothUrls = Boolean(config.serverUrl && config.tailscaleUrl);

    const shortcutLabel = config.globalShortcut
      ? ` (${config.globalShortcut.replace('CommandOrControl', 'Ctrl')})`
      : '';

    this.tray.setToolTip(
      activeViaTailscale
        ? 'Open WebUI Desktop · Tailscale'
        : 'Open WebUI Desktop'
    );

    const connectionSubmenu = [
      {
        label: 'Automático (Principal → Tailscale)',
        type: 'radio',
        checked: config.connectionMode === 'auto',
        enabled: hasBothUrls,
        click: () => this.handlers.onSwitchConnectionMode('auto')
      },
      {
        label: 'Solo servidor principal',
        type: 'radio',
        checked: config.connectionMode === 'primary',
        enabled: Boolean(config.serverUrl),
        click: () => this.handlers.onSwitchConnectionMode('primary')
      },
      {
        label: 'Solo Tailscale',
        type: 'radio',
        checked: config.connectionMode === 'tailscale',
        enabled: Boolean(config.tailscaleUrl),
        click: () => this.handlers.onSwitchConnectionMode('tailscale')
      }
    ];

    const template = [
      {
        label: activeUrl
          ? (activeViaTailscale ? 'Ruta activa: Tailscale' : 'Ruta activa: Principal')
          : 'Sin servidor configurado',
        enabled: false
      },
      { type: 'separator' },
      {
        label: `Mostrar / Ocultar${shortcutLabel}`,
        click: () => this.handlers.onToggleWindow()
      },
      {
        label: 'Recargar Open WebUI',
        enabled: hasAnyUrl,
        click: () => this.handlers.onReload()
      },
      {
        label: 'Ir a inicio de Open WebUI',
        enabled: hasAnyUrl,
        click: () => this.handlers.onGoHome()
      }
    ];

    if (hasBothUrls) {
      template.push({
        label: 'Cambiar conexión',
        submenu: connectionSubmenu
      });
    }

    template.push(
      { type: 'separator' },
      {
        label: 'Siempre visible',
        type: 'checkbox',
        checked: Boolean(config.alwaysOnTop),
        click: (menuItem) => this.handlers.onToggleAlwaysOnTop(menuItem.checked)
      },
      {
        label: 'Configuración…',
        click: () => this.handlers.onOpenSettings()
      },
      {
        label: 'Abrir en el navegador',
        enabled: Boolean(activeUrl || hasAnyUrl),
        click: () => this.handlers.onOpenInBrowser()
      },
      { type: 'separator' },
      {
        label: 'Salir',
        click: () => this.handlers.onQuit()
      }
    );

    this.tray.setContextMenu(Menu.buildFromTemplate(template));
  }

  notifyMinimizedOnce() {
    if (!this.tray || this.balloonShown || process.platform !== 'win32') return;
    this.balloonShown = true;
    const { config } = this.handlers.getTrayState();
    const shortcutHint = config.globalShortcut
      ? ` Usa ${config.globalShortcut.replace('CommandOrControl', 'Ctrl')} o haz clic en el ícono para volver.`
      : ' Haz clic en el ícono de la bandeja para volver.';
    this.tray.displayBalloon({
      title: 'Open WebUI Desktop sigue activo',
      content: `La app se minimizó a la bandeja del sistema.${shortcutHint}`
    });
  }

  destroy() {
    if (this.tray) {
      this.tray.destroy();
      this.tray = null;
    }
  }
}

module.exports = {
  TrayManager
};
