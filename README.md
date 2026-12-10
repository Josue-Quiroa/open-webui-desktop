# Open WebUI Desktop

Aplicación de escritorio en **Electron** todo en uno para conectarte a tu instancia existente de **Open WebUI** (local en Docker/Python, remota o a través de **Tailscale**).

## Funciones incluidas

- **Conexión local, remota y por Tailscale:**
  - Soporta direcciones IP de Tailscale (`100.64.0.0/10`, ej. `http://100.x.y.z:3000`), IPv6 de Tailscale y nombres **MagicDNS** (`https://mi-equipo.tailxxxx.ts.net` o `http://mi-equipo.tailxxxx.ts.net:3000`).
  - **Detección automática de equipos Tailscale:** si tienes Tailscale instalado en Windows, detecta tu estado y lista los dispositivos de tu tailnet para seleccionarlos con un clic (con formato `:3000`, `:8080` o `MagicDNS HTTPS`).
  - **Respaldo automático (Local → Tailscale):** en Configuración puedes guardar tu URL principal **y** tu dirección Tailscale a la vez. En modo *Automático*, intenta primero tu servidor principal y, si estás fuera de casa o no responde, cambia solo a Tailscale. También puedes alternar con un clic desde la bandeja del sistema.
- **Reintento automático:** si tu Open WebUI está arrancando o Tailscale está desconectado, muestra el diagnóstico exacto, cuenta regresiva configurable y reconecta automáticamente cuando vuelve a responder.
- **Bandeja del sistema (System Tray):** se minimiza junto al reloj al cerrar la ventana, muestra la ruta activa (*Principal* o *Tailscale*) y ofrece menú rápido para alternar conexión, recargar, fijar ventana o abrir Configuración.
- **Atajo global configurable:** por defecto `Ctrl + Shift + O` para mostrar u ocultar la app desde cualquier programa.
- **Configuración integrada (`Ctrl + ,`):**
  - URL principal + dirección Tailscale + prueba de conexión independiente para cada una
  - Modo de conexión (`Automático`, `Solo principal`, `Solo Tailscale`)
  - Zoom de interfaz (75% – 150%, vista previa en tiempo real y `Ctrl++` / `Ctrl+-` / `Ctrl+0`)
  - Aceptar certificados HTTPS autofirmados (limitado únicamente a los hosts configurados)
  - Iniciar automáticamente con Windows (con opción de arrancar oculto en la bandeja)
  - Ventana siempre visible (*Always on Top*)
  - Limpiar caché / reiniciar cookies de sesión
- **Seguridad y experiencia nativa:** `contextIsolation: true`, `sandbox: true`, IPC restringido solo a pantallas locales, permisos de micrófono/notificaciones/portapapeles para los orígenes configurados y apertura de enlaces externos en tu navegador predeterminado.

## Requisitos

- **Node.js 20 LTS o superior** (en Windows puedes instalarlo con `nvm install lts` y `nvm use lts`, o `winget install OpenJS.NodeJS.LTS`).

## Uso rápido

```powershell
cd D:\open-webui-desktop
npm install
npm start
```

## Generar `.exe` (Portable o Instalador)

```powershell
# Generar ambos (instalador NSIS + .exe portable)
npm run build:win

# Solo ejecutable portable (.exe sin instalación)
npm run build:portable

# Solo instalador de Windows (.exe con accesos directos)
npm run build:installer
```

Los ejecutables se generan en la carpeta `dist\`.

## Tip para Tailscale + Open WebUI

Si conectas usando IP de Tailscale (`http://100.x.y.z:3000` o `:8080`), asegúrate de que tu servidor Open WebUI escuche en `0.0.0.0` (por defecto en Docker con `-p 3000:8080` ya queda accesible; con `open-webui serve` usa `--host 0.0.0.0`) o expónlo con `tailscale serve` para acceder vía `https://tu-equipo.tailxxxx.ts.net`.

## Atajos útiles dentro de la app

| Atajo | Acción |
| --- | --- |
| `Ctrl + Shift + O` | Mostrar / ocultar ventana (atajo global, configurable) |
| `Ctrl + ,` | Abrir Configuración |
| `Ctrl + R` / `F5` | Recargar Open WebUI |
| `Ctrl + +` / `Ctrl + -` / `Ctrl + 0` | Acercar / Alejar / Restablecer zoom |
| `Ctrl + Shift + H` | Ocultar en la bandeja del sistema |
| `Alt` | Mostrar barra de menú |
