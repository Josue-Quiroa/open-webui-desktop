# Open WebUI Desktop (v2.0.0 — Rust + Tauri v2)

Cliente de escritorio nativo en **Rust (Tauri v2 + WebView2)** para conectarte a tu instancia de **Open WebUI** y **OpenCode GUI** (local, remota o por **Tailscale**), con motor integrado de resaltado de comandos y códigos ANSI para respuestas de IA.

> **Respaldo de v1 (Electron):** La versión original en Electron permanece etiquetada en git como `v1-electron`.

## Novedades de la v2 en Rust

- **Motor nativo en Rust + WebView2:**
  - Sin Node.js ni Chromium empaquetado (~6–10 MB en lugar de ~120+ MB en Electron).
  - Menor consumo de RAM y arranque instantáneo, manteniendo compatibilidad con tu `config.json` de v1 (`%APPDATA%\open-webui-desktop\config.json`).
- **Motor de Colores para Comandos e IAs (Command & ANSI Enhancer):**
  - Colorea bloques de consola **sin etiqueta** (` ``` `), `bash`, `sh`, `zsh`, `fish`, `powershell`, `ps1`, `pwsh`, `cmd`, `bat`, `dos`, `console`, `terminal`, `text`, `output` y `diff`.
  - Funciona de forma **no destructiva sobre CodeMirror 6** y `highlight.js` (mantiene intactos los botones **Copiar** y **Ejecutar**, y permite editar con doble clic o el botón *Editar*).
  - **Renderizador ANSI completo (SGR):** interpreta secuencias de escape reales (`\x1b[32m`) y literales (`\033[32m`, `\e[1;31m`), con soporte para 16 colores, 256 colores y TrueColor RGB.
  - **Comandos en línea:** resalta flags, rutas, variables de entorno, IPs y cmdlets dentro de texto normal.
  - **Temas seleccionables en vivo (`Ctrl + ,` o bandeja):** *Tokyo Night*, *Catppuccin Mocha*, *Dracula*, *Gruvbox Dark* y *Original*.
- **Integración con OpenCode GUI:**
  - Configurable con **URL local** (ej. `http://localhost:4096`), **URL Tailscale** (IP o MagicDNS) con detección de peers, o **ejecutable/comando local personalizado**.
  - Alterna al instante entre Open WebUI y OpenCode GUI (`Ctrl + Shift + 1` / `Ctrl + Shift + 2`) o ábrelo en una **ventana independiente**; opcionalmente auto-inicia tu comando local si el puerto no responde.
- **Conexión local, remota y Tailscale:**
  - Respaldo automático (*Principal → Tailscale*), detección de dispositivos de tu tailnet, reintento automático con diagnóstico exacto y latencia en `ms`.
- **Seguridad nativa en WebView2:**
  - IPC restringido **únicamente** a las pantallas locales (`setup.html`, `settings.html`, `offline.html`); las páginas remotas nunca tienen acceso a comandos de Rust.
  - Certificados HTTPS autofirmados y permisos (micrófono, portapapeles, notificaciones) restringidos exclusivamente a los hosts configurados.

## Requisitos para compilar desde el código fuente

- **Rust** (`rustc` + `cargo`, instalado con `rustup`)
- **Microsoft Visual Studio Build Tools** (C++ x64) y **WebView2 Runtime** (incluido en Windows 10/11)
- **Tauri CLI v2** (solo para generar el instalador NSIS):

```powershell
cargo install tauri-cli --version "^2" --locked
```

*(No requiere Node.js ni npm.)*

## Uso y compilación

```powershell
# Ejecutar pruebas unitarias
cd src-tauri
cargo test

# Compilar ejecutable portable (.exe) en release
cargo build --release

# Generar instalador NSIS (.exe)
cargo tauri build --bundles nsis
```

## Atajos de teclado

| Atajo | Acción |
| --- | --- |
| `Ctrl + Shift + O` | Mostrar / ocultar ventana (atajo global, configurable) |
| `Ctrl + ,` | Abrir Configuración |
| `Ctrl + Shift + 1` | Cambiar a Open WebUI |
| `Ctrl + Shift + 2` | Cambiar a OpenCode GUI |
| `Ctrl + R` / `F5` | Recargar vista actual |
| `Ctrl + +` / `Ctrl + -` / `Ctrl + 0` | Acercar / Alejar / Restablecer zoom |
| `Ctrl + Shift + H` | Ocultar en la bandeja del sistema |
| `Alt` | Mostrar barra de menú |
| `Ctrl + Shift + I` | Herramientas de desarrollo (DevTools) |
