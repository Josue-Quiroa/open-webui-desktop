(function () {
  'use strict';

  // Never activate inside internal Tauri setup/settings/offline screens
  if (
    typeof window !== 'undefined' &&
    window.location &&
    (window.location.protocol === 'tauri:' ||
      window.location.hostname === 'tauri.localhost')
  ) {
    return;
  }

  const SHELL_LANGS = new Set([
    '',
    'text',
    'plaintext',
    'plain',
    'txt',
    'output',
    'out',
    'log',
    'logs',
    'console',
    'terminal',
    'term',
    'shell',
    'sh',
    'bash',
    'zsh',
    'fish',
    'ksh',
    'ash',
    'dash',
    'shell-session',
    'shellsession',
    'powershell',
    'ps1',
    'ps',
    'pwsh',
    'posh',
    'cmd',
    'bat',
    'batch',
    'dos',
    'winbatch',
    'command',
    'cli',
    'diff',
    'patch'
  ]);

  const COMMAND_PREFIX_WORDS = new Set([
    'sudo', 'doas', 'env', 'time', 'nohup', 'xargs', 'watch', 'strace', 'ltrace', 'nice'
  ]);

  const KNOWN_COMMANDS = new Set([
    'ls', 'cd', 'pwd', 'cat', 'bat', 'head', 'tail', 'less', 'more', 'grep', 'egrep', 'fgrep',
    'rg', 'ag', 'sed', 'awk', 'find', 'fd', 'locate', 'which', 'whereis', 'echo', 'printf',
    'mkdir', 'rmdir', 'rm', 'cp', 'mv', 'ln', 'touch', 'chmod', 'chown', 'chgrp', 'stat',
    'tar', 'gzip', 'gunzip', 'zip', 'unzip', '7z', 'xz', 'dd', 'df', 'du', 'free', 'top',
    'htop', 'btop', 'ps', 'kill', 'killall', 'pkill', 'pgrep', 'uptime', 'uname', 'id', 'whoami',
    'w', 'who', 'last', 'su', 'sudo', 'doas', 'passwd', 'useradd', 'usermod', 'groupadd',
    'systemctl', 'journalctl', 'service', 'crontab', 'at', 'dmesg', 'lsblk', 'fdisk', 'mount',
    'umount', 'ip', 'ifconfig', 'iwconfig', 'route', 'ss', 'netstat', 'ping', 'traceroute',
    'mtr', 'dig', 'nslookup', 'host', 'whois', 'arp', 'tcpdump', 'tshark', 'wireshark',
    'iptables', 'nft', 'ufw', 'firewall-cmd', 'ssh', 'scp', 'sftp', 'rsync', 'ssh-keygen',
    'curl', 'wget', 'http', 'httpie', 'nc', 'ncat', 'socat', 'telnet', 'ftp',
    'git', 'gh', 'docker', 'docker-compose', 'podman', 'kubectl', 'helm', 'k9s', 'terraform',
    'ansible', 'ansible-playbook', 'vagrant', 'packer', 'make', 'cmake', 'ninja',
    'python', 'python3', 'pip', 'pip3', 'uv', 'uvx', 'poetry', 'node', 'npm', 'npx', 'pnpm',
    'yarn', 'bun', 'deno', 'cargo', 'rustc', 'rustup', 'go', 'java', 'javac', 'mvn', 'gradle',
    'dotnet', 'gcc', 'g++', 'clang', 'ruby', 'gem', 'php', 'composer',
    'apt', 'apt-get', 'apt-cache', 'dpkg', 'dnf', 'yum', 'rpm', 'pacman', 'apk', 'brew',
    'winget', 'choco', 'scoop', 'wsl', 'ollama', 'open-webui', 'opencode', 'tailscale',
    // Security / Pentesting / Windows CLI
    'nmap', 'masscan', 'rustscan', 'gobuster', 'feroxbuster', 'ffuf', 'dirsearch', 'dirb',
    'nikto', 'wpscan', 'nuclei', 'httpx', 'subfinder', 'amass', 'sqlmap', 'hydra', 'medusa',
    'john', 'hashcat', 'crackmapexec', 'netexec', 'nxc', 'evil-winrm', 'responder',
    'bloodhound-python', 'certipy', 'msfconsole', 'msfvenom', 'searchsploit', 'enum4linux',
    'smbclient', 'rpcclient', 'ldapsearch', 'kerbrute', 'chisel', 'ligolo', 'proxychains',
    'cmd', 'powershell', 'pwsh', 'ipconfig', 'netsh', 'net', 'sc', 'reg', 'tasklist',
    'taskkill', 'systeminfo', 'certutil', 'bitsadmin', 'wmic', 'icacls', 'takeown', 'wevtutil',
    'nltest', 'dsquery', 'klist', 'runas', 'set', 'export', 'source', 'alias', 'unset',
    'tee', 'sort', 'uniq', 'wc', 'cut', 'tr', 'jq', 'yq', 'xargs', 'base64', 'xxd', 'strings',
    'openssl', 'gpg', 'sha256sum', 'md5sum'
  ]);

  const ANSI_16 = {
    30: '#414868', 31: '#f7768e', 32: '#9ece6a', 33: '#e0af68',
    34: '#7aa2f7', 35: '#bb9af7', 36: '#7dcfff', 37: '#c0caf5',
    90: '#565f89', 91: '#ff7a93', 92: '#b9f27c', 93: '#ff9e64',
    94: '#7da6ff', 95: '#c099ff', 96: '#0db9d7', 97: '#ffffff'
  };

  function ansi256ToHex(n) {
    n = n | 0;
    if (n < 0) n = 0;
    if (n > 255) n = 255;
    if (n < 16) {
      const idx = n < 8 ? 30 + n : 90 + (n - 8);
      return ANSI_16[idx] || '#c0caf5';
    }
    if (n < 232) {
      const c = n - 16;
      const r = Math.floor(c / 36);
      const g = Math.floor((c % 36) / 6);
      const b = c % 6;
      const map = [0, 95, 135, 175, 215, 255];
      return `rgb(${map[r]},${map[g]},${map[b]})`;
    }
    const gray = 8 + (n - 232) * 10;
    return `rgb(${gray},${gray},${gray})`;
  }

  function escapeHtml(str) {
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function span(cls, text) {
    return `<span class="${cls}">${escapeHtml(text)}</span>`;
  }

  function hasAnsiCodes(text) {
    return /\x1b\[[0-9;]*m|\\(?:x1b|033|u001b|e)\[[0-9;]*m/i.test(text);
  }

  function renderAnsiToHtml(rawText) {
    // Normalize literal escaped ANSI like \033[32m, \x1b[32m, \u001b[32m, \e[32m
    const normalized = rawText.replace(
      /\\(?:x1b|033|u001b|e)(\[[0-9;]*m)/gi,
      '\x1b$1'
    );
    const ansiRegex = /\x1b\[([0-9;]*)m/g;
    let state = {
      fg: null,
      bg: null,
      bold: false,
      dim: false,
      italic: false,
      underline: false
    };

    function openTag() {
      const classes = [];
      const styles = [];
      if (state.bold) classes.push('owd-ansi-bold');
      if (state.dim) classes.push('owd-ansi-dim');
      if (state.italic) classes.push('owd-ansi-italic');
      if (state.underline) classes.push('owd-ansi-underline');
      if (state.fg) styles.push(`color:${state.fg}`);
      if (state.bg) styles.push(`background-color:${state.bg}`);
      if (classes.length === 0 && styles.length === 0) return '';
      const clsAttr = classes.length ? ` class="${classes.join(' ')}"` : '';
      const styAttr = styles.length ? ` style="${styles.join(';')}"` : '';
      return `<span${clsAttr}${styAttr}>`;
    }

    let out = '';
    let lastIdx = 0;
    let match;

    while ((match = ansiRegex.exec(normalized)) !== null) {
      if (match.index > lastIdx) {
        const chunk = normalized.slice(lastIdx, match.index);
        const tag = openTag();
        out += tag ? `${tag}${escapeHtml(chunk)}</span>` : escapeHtml(chunk);
      }

      const codesStr = match[1];
      const codes = codesStr === '' ? [0] : codesStr.split(';').map((x) => parseInt(x, 10) || 0);
      for (let i = 0; i < codes.length; i++) {
        const c = codes[i];
        if (c === 0) {
          state = { fg: null, bg: null, bold: false, dim: false, italic: false, underline: false };
        } else if (c === 1) {
          state.bold = true;
        } else if (c === 2) {
          state.dim = true;
        } else if (c === 3) {
          state.italic = true;
        } else if (c === 4) {
          state.underline = true;
        } else if (c === 22) {
          state.bold = false;
          state.dim = false;
        } else if (c === 23) {
          state.italic = false;
        } else if (c === 24) {
          state.underline = false;
        } else if ((c >= 30 && c <= 37) || (c >= 90 && c <= 97)) {
          state.fg = ANSI_16[c] || null;
        } else if (c === 39) {
          state.fg = null;
        } else if ((c >= 40 && c <= 47) || (c >= 100 && c <= 107)) {
          const base = c >= 100 ? c - 10 : c - 10;
          state.bg = ANSI_16[base] || null;
        } else if (c === 49) {
          state.bg = null;
        } else if ((c === 38 || c === 48) && i + 1 < codes.length) {
          const isFg = c === 38;
          const mode = codes[i + 1];
          if (mode === 5 && i + 2 < codes.length) {
            const hex = ansi256ToHex(codes[i + 2]);
            if (isFg) state.fg = hex;
            else state.bg = hex;
            i += 2;
          } else if (mode === 2 && i + 4 < codes.length) {
            const r = Math.min(255, Math.max(0, codes[i + 2]));
            const g = Math.min(255, Math.max(0, codes[i + 3]));
            const b = Math.min(255, Math.max(0, codes[i + 4]));
            const rgb = `rgb(${r},${g},${b})`;
            if (isFg) state.fg = rgb;
            else state.bg = rgb;
            i += 4;
          }
        }
      }
      lastIdx = ansiRegex.lastIndex;
    }

    if (lastIdx < normalized.length) {
      const rest = normalized.slice(lastIdx);
      const tag = openTag();
      out += tag ? `${tag}${escapeHtml(rest)}</span>` : escapeHtml(rest);
    }

    return out;
  }

  function looksLikeCommandOrOutput(text) {
    if (!text || text.length < 2) return false;
    if (hasAnsiCodes(text)) return true;

    const lines = text.split('\n').slice(0, 12);
    let score = 0;

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;

      if (/^(PS [A-Za-z]:[^>]*>|\$ |# |>>> |[a-zA-Z0-9._-]+@[a-zA-Z0-9._-]+:[^$#]*[$#] )/.test(trimmed)) {
        score += 3;
      }
      if (/^(@@ -\d+|diff --git |\+\+\+ |--- )/.test(trimmed)) {
        score += 3;
      }
      if (/\b(sudo|nmap|curl|wget|docker|podman|kubectl|git|ssh|systemctl|apt|apt-get|python3?|pip3?|cargo|rustc|powershell|pwsh|cmd|netsh|ipconfig|whoami|tailscale|open-webui|opencode|impacket-\w+|netexec|nxc|gobuster|ffuf|sqlmap|hydra|ansible)\b/.test(trimmed)) {
        score += 2;
      }
      if (/\b[A-Z][a-z]+-[A-Z][A-Za-z0-9]+\b/.test(trimmed)) {
        // PowerShell Verb-Noun cmdlet
        score += 2;
      }
      if (/(^|\s)(--[a-zA-Z0-9][\w-]*|-[a-zA-Z]{1,4})\b/.test(trimmed)) {
        score += 1;
      }
      if (/(\s\|\s|\s&&\s|\s\|\|\s|2>&1|>>|1>&2)/.test(trimmed)) {
        score += 2;
      }
      if (/\b\d{1,3}(?:\.\d{1,3}){3}(?:\/\d{1,2})?\b/.test(trimmed)) {
        score += 1;
      }
      if (/([A-Za-z]:\\|\/etc\/|\/var\/|\/usr\/|\/home\/|\.\/[a-zA-Z0-9._-])/.test(trimmed)) {
        score += 1;
      }
    }

    return score >= 2;
  }

  function tokenizeWord(word, expectCmd, prevWasFlag) {
    // URL
    if (/^https?:\/\/\S+$/i.test(word)) {
      return { html: span('owd-tok-url', word), nextExpectCmd: false, nextPrevFlag: false };
    }
    // IPv4 / CIDR (optionally with :port)
    if (/^\d{1,3}(?:\.\d{1,3}){3}(?:\/\d{1,2})?(?::\d{1,5})?$/.test(word)) {
      return { html: span('owd-tok-ip', word), nextExpectCmd: false, nextPrevFlag: false };
    }
    // Environment / shell / PowerShell / Batch variable
    if (/^(?:\$\{[^}]+\}|\$[A-Za-z_][\w:]*|\$[_?#@*]|\$\([^)]+\)|%[A-Za-z_][\w]*%)$/.test(word)) {
      return { html: span('owd-tok-var', word), nextExpectCmd: false, nextPrevFlag: false };
    }
    // Command when expected
    if (expectCmd) {
      const lower = word.toLowerCase();
      if (COMMAND_PREFIX_WORDS.has(lower)) {
        return { html: span('owd-tok-cmd', word), nextExpectCmd: true, nextPrevFlag: false };
      }
      if (/^[A-Za-z]+-[A-Za-z0-9]+$/.test(word)) {
        return { html: span('owd-tok-cmdlet', word), nextExpectCmd: false, nextPrevFlag: false };
      }
      return { html: span('owd-tok-cmd', word), nextExpectCmd: false, nextPrevFlag: false };
    }
    // PowerShell cmdlet anywhere (e.g. after pipe)
    if (/^[A-Z][a-z]+-[A-Z][A-Za-z0-9]+$/.test(word)) {
      return { html: span('owd-tok-cmdlet', word), nextExpectCmd: false, nextPrevFlag: false };
    }
    // Flags: --long-flag, -sCV, /all
    if (/^(--[A-Za-z0-9][\w-]*|-[A-Za-z0-9][\w-]*)$/.test(word)) {
      return { html: span('owd-tok-flag', word), nextExpectCmd: false, nextPrevFlag: true };
    }
    if (/^\/[A-Za-z]{1,12}$/.test(word) && !/^\/(etc|var|usr|bin|sbin|tmp|home|opt|root|dev|proc|sys|mnt|app|srv)$/.test(word)) {
      return { html: span('owd-tok-flag', word), nextExpectCmd: false, nextPrevFlag: true };
    }
    // Flag with inline =value (e.g. --port=8080 or KEY=value)
    const eqMatch = word.match(/^(--?[A-Za-z0-9_-]+)(=)(.+)$/);
    if (eqMatch) {
      return {
        html: span('owd-tok-flag', eqMatch[1]) + span('owd-tok-op', '=') + span('owd-tok-string', eqMatch[3]),
        nextExpectCmd: false,
        nextPrevFlag: false
      };
    }
    const assignMatch = word.match(/^([A-Za-z_][A-Za-z0-9_]*)(=)(.+)$/);
    if (assignMatch) {
      return {
        html: span('owd-tok-var', assignMatch[1]) + span('owd-tok-op', '=') + span('owd-tok-string', assignMatch[3]),
        nextExpectCmd: false,
        nextPrevFlag: false
      };
    }
    // Paths (Windows or Unix)
    if (/^(?:[A-Za-z]:\\|\\\\|\.\.?\/|~\/|\/[\w.-])/.test(word) || (word.includes('/') && !word.startsWith('//') && /^[\w./:~-]+$/.test(word))) {
      return { html: span('owd-tok-path', word), nextExpectCmd: false, nextPrevFlag: false };
    }
    // Numbers
    if (/^\d+(?:\.\d+)?$/.test(word)) {
      return { html: span('owd-tok-num', word), nextExpectCmd: false, nextPrevFlag: false };
    }
    // Known command token even mid-line
    if (!prevWasFlag && KNOWN_COMMANDS.has(word.toLowerCase())) {
      return { html: span('owd-tok-cmd', word), nextExpectCmd: false, nextPrevFlag: false };
    }

    return { html: escapeHtml(word), nextExpectCmd: false, nextPrevFlag: false };
  }

  function tokenizeCommandLine(line, isDiffMode) {
    if (!line) return '';

    if (isDiffMode || /^(@@ -\d+|diff --git |\+\+\+ |--- )/.test(line)) {
      if (line.startsWith('@@')) return span('owd-tok-diff-hunk', line);
      if (line.startsWith('+') && !line.startsWith('+++')) return span('owd-tok-diff-add', line);
      if (line.startsWith('-') && !line.startsWith('---')) return span('owd-tok-diff-del', line);
    }

    let out = '';
    let i = 0;
    let expectCmd = true;
    let prevWasFlag = false;

    // Leading indentation
    const indentMatch = line.match(/^(\s+)/);
    if (indentMatch) {
      out += escapeHtml(indentMatch[1]);
      i += indentMatch[1].length;
    }

    // Prompt detection at start of line
    const restStart = line.slice(i);
    const promptMatch = restStart.match(
      /^(PS\s+[A-Za-z]:[^>]*>\s*|[a-zA-Z0-9._-]+@[a-zA-Z0-9._-]+:[^$#\n]*[$#]\s*|\$\s+|#\s+|>>>\s+|C:\\[^>]*>\s*)/
    );
    if (promptMatch) {
      out += span('owd-tok-prompt', promptMatch[1]);
      i += promptMatch[1].length;
    }

    // Full-line batch REM / :: comment
    if (/^(REM\s|::)/i.test(line.slice(i))) {
      out += span('owd-tok-comment', line.slice(i));
      return out;
    }

    const len = line.length;
    while (i < len) {
      const ch = line[i];

      // Whitespace
      if (ch === ' ' || ch === '\t') {
        let j = i + 1;
        while (j < len && (line[j] === ' ' || line[j] === '\t')) j++;
        out += escapeHtml(line.slice(i, j));
        i = j;
        continue;
      }

      // Comment (# after start or whitespace)
      if (ch === '#' && (i === 0 || /\s/.test(line[i - 1]))) {
        out += span('owd-tok-comment', line.slice(i));
        break;
      }

      // Quoted strings: "...", '...', `...`
      if (ch === '"' || ch === "'" || ch === '`') {
        const quote = ch;
        let j = i + 1;
        while (j < len) {
          if (line[j] === '\\' && quote !== "'" && j + 1 < len) {
            j += 2;
            continue;
          }
          if (line[j] === quote) {
            j++;
            break;
          }
          j++;
        }
        out += span('owd-tok-string', line.slice(i, j));
        expectCmd = false;
        prevWasFlag = false;
        i = j;
        continue;
      }

      // Multi-char operators and redirections
      const rest = line.slice(i);
      const opMatch = rest.match(/^(2>&1|1>&2|&>>|&>|&&|\|\||>>|<<|\||;|>|<|\\$)/);
      if (opMatch) {
        const op = opMatch[1];
        out += span('owd-tok-op', op);
        if (op === '|' || op === '&&' || op === '||' || op === ';') {
          expectCmd = true;
          prevWasFlag = false;
        }
        i += op.length;
        continue;
      }

      // Grouping punctuation
      if (ch === '(' || ch === ')' || ch === '{' || ch === '}' || ch === ',') {
        out += span('owd-tok-op', ch);
        if (ch === '(') expectCmd = true;
        i++;
        continue;
      }

      // Regular word token up to whitespace/operator/quote
      let j = i;
      while (j < len) {
        const c = line[j];
        if (
          c === ' ' || c === '\t' || c === '"' || c === "'" || c === '`' ||
          c === '|' || c === ';' || c === '<' || c === '>' ||
          c === '(' || c === ')' || c === ','
        ) {
          break;
        }
        if (c === '&' && (line[j + 1] === '&' || line[j + 1] === '>')) break;
        j++;
      }

      if (j === i) {
        out += escapeHtml(line[i]);
        i++;
        continue;
      }

      const word = line.slice(i, j);
      const tok = tokenizeWord(word, expectCmd, prevWasFlag);
      out += tok.html;
      expectCmd = tok.nextExpectCmd;
      prevWasFlag = tok.nextPrevFlag;
      i = j;
    }

    return out;
  }

  function highlightCommandTextToHtml(rawText, lang) {
    if (config.renderAnsi && hasAnsiCodes(rawText)) {
      return renderAnsiToHtml(rawText);
    }
    const isDiff = lang === 'diff' || lang === 'patch';
    const lines = rawText.split('\n');
    const rendered = new Array(lines.length);
    for (let idx = 0; idx < lines.length; idx++) {
      rendered[idx] = tokenizeCommandLine(lines[idx], isDiff);
    }
    return rendered.join('\n');
  }

  // Expose pure functions for automated testing if needed
  if (typeof globalThis !== 'undefined') {
    globalThis.__OWD_ENHANCER_CORE__ = {
      hasAnsiCodes,
      renderAnsiToHtml,
      looksLikeCommandOrOutput,
      highlightCommandTextToHtml
    };
  }

  // ---------------------------------------------------------------------------
  // DOM Observation & Non-Destructive Application (Open WebUI + OpenCode)
  // ---------------------------------------------------------------------------
  let config = Object.assign(
    {
      enabled: true,
      theme: 'tokyo-night',
      renderAnsi: true,
      enhanceInline: true
    },
    (typeof window !== 'undefined' && window.__OWD_INITIAL_CONFIG__) || {}
  );

  function hashText(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return `${str.length}:${h >>> 0}`;
  }

  function detectLangFromElement(el) {
    if (!el) return '';
    const classes = Array.from(el.classList || []);
    for (const c of classes) {
      if (c.startsWith('language-')) return c.slice(9).toLowerCase();
      if (c.startsWith('lang-')) return c.slice(5).toLowerCase();
    }
    // Check Open WebUI wrapper header (sibling/parent bar showing language label)
    let parent = el.parentElement;
    for (let depth = 0; depth < 4 && parent; depth++) {
      const header = parent.querySelector(
        '[class*="code"] > div:first-child, .code-block-header, [data-language]'
      );
      if (header) {
        const attrLang = header.getAttribute('data-language');
        if (attrLang) return attrLang.trim().toLowerCase();
        const firstText = (header.textContent || '').trim().split(/\s+/)[0] || '';
        if (firstText && firstText.length <= 16 && /^[a-z0-9_+-]+$/i.test(firstText)) {
          const lower = firstText.toLowerCase();
          if (lower !== 'copy' && lower !== 'copiar' && lower !== 'run' && lower !== 'edit') {
            return lower;
          }
        }
      }
      parent = parent.parentElement;
    }
    return '';
  }

  function extractCodeMirrorText(cmEditor) {
    const lines = cmEditor.querySelectorAll('.cm-content .cm-line');
    if (!lines || lines.length === 0) {
      const content = cmEditor.querySelector('.cm-content');
      return content ? content.innerText || content.textContent || '' : '';
    }
    const out = [];
    lines.forEach((line) => {
      out.push(line.textContent || '');
    });
    return out.join('\n');
  }

  function isCodeMirrorUncolored(cmEditor) {
    const lines = cmEditor.querySelectorAll('.cm-content .cm-line');
    if (!lines || lines.length === 0) return false;
    // CodeMirror puts styled spans (class starting with ͼ) inside .cm-line when highlighted.
    let styledSpans = 0;
    for (let i = 0; i < Math.min(lines.length, 20); i++) {
      const spans = lines[i].querySelectorAll('span[class]');
      styledSpans += spans.length;
    }
    return styledSpans === 0;
  }

  function processCodeMirrorEditor(cmEditor) {
    if (!config.enabled || config.theme === 'original') {
      restoreCodeMirrorEditor(cmEditor);
      return;
    }

    // Do not mask while user is actively editing
    const active = document.activeElement;
    if (active && cmEditor.contains(active)) return;

    const rawText = extractCodeMirrorText(cmEditor);
    if (!rawText || !rawText.trim()) return;

    const lang = detectLangFromElement(cmEditor);
    const hasAnsi = config.renderAnsi && hasAnsiCodes(rawText);
    const uncolored = isCodeMirrorUncolored(cmEditor);
    const isShellOrPlain = SHELL_LANGS.has(lang);

    if (!hasAnsi && !isShellOrPlain && !uncolored) {
      return;
    }
    if (!hasAnsi && !looksLikeCommandOrOutput(rawText) && lang !== 'diff' && lang !== 'patch') {
      // Only enhance shell/output/diff or uncolored command blocks
      if (!uncolored) return;
    }

    const sig = `${config.theme}:${config.renderAnsi}:${hashText(rawText)}`;
    const parent = cmEditor.parentElement;
    if (!parent) return;

    let wrap = cmEditor.nextElementSibling;
    if (!wrap || !wrap.classList.contains('owd-cm-overlay-wrap')) {
      wrap = document.createElement('div');
      wrap.className = 'owd-cm-overlay-wrap';

      const pre = document.createElement('pre');
      pre.className = 'owd-cm-overlay';

      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'owd-edit-btn';
      editBtn.textContent = 'Editar';
      editBtn.title = 'Editar bloque en CodeMirror';

      const enterEditMode = () => {
        wrap.classList.add('owd-hidden-overlay');
        wrap.style.display = 'none';
        cmEditor.classList.remove('owd-cm-masked');
        const content = cmEditor.querySelector('.cm-content');
        if (content && typeof content.focus === 'function') {
          content.focus();
        }
      };

      editBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        enterEditMode();
      });
      pre.addEventListener('dblclick', enterEditMode);

      cmEditor.addEventListener('focusout', () => {
        setTimeout(() => {
          const currentActive = document.activeElement;
          if (!currentActive || !cmEditor.contains(currentActive)) {
            wrap.style.display = '';
            delete wrap.dataset.owdSig;
            processCodeMirrorEditor(cmEditor);
          }
        }, 120);
      });

      wrap.appendChild(pre);
      wrap.appendChild(editBtn);
      cmEditor.insertAdjacentElement('afterend', wrap);
    }

    if (wrap.dataset.owdSig === sig && cmEditor.classList.contains('owd-cm-masked')) {
      return;
    }

    const pre = wrap.querySelector('.owd-cm-overlay');
    if (pre) {
      pre.innerHTML = highlightCommandTextToHtml(rawText, lang);
    }
    wrap.dataset.owdSig = sig;
    wrap.style.display = '';
    cmEditor.classList.add('owd-cm-masked');
  }

  function restoreCodeMirrorEditor(cmEditor) {
    cmEditor.classList.remove('owd-cm-masked');
    const next = cmEditor.nextElementSibling;
    if (next && next.classList.contains('owd-cm-overlay-wrap')) {
      next.remove();
    }
  }

  function processPreCodeBlock(codeEl) {
    if (!config.enabled || config.theme === 'original') {
      if (codeEl.dataset.owdOriginalText !== undefined) {
        codeEl.textContent = codeEl.dataset.owdOriginalText;
        delete codeEl.dataset.owdOriginalText;
        delete codeEl.dataset.owdSig;
        codeEl.classList.remove('owd-enhanced-code');
      }
      return;
    }

    // Store pristine text once so toggling themes never degrades text
    const rawText =
      codeEl.dataset.owdOriginalText !== undefined
        ? codeEl.dataset.owdOriginalText
        : codeEl.textContent || '';
    if (!rawText || !rawText.trim()) return;

    const lang = detectLangFromElement(codeEl);
    const hasAnsi = config.renderAnsi && hasAnsiCodes(rawText);
    const isHljsWithTokens =
      codeEl.classList.contains('hljs') &&
      codeEl.querySelectorAll('span[class*="hljs-"]').length > 0 &&
      !SHELL_LANGS.has(lang);

    if (!hasAnsi && isHljsWithTokens) return;
    if (!hasAnsi && !SHELL_LANGS.has(lang)) return;
    if (!hasAnsi && lang !== 'diff' && lang !== 'patch' && !looksLikeCommandOrOutput(rawText)) {
      return;
    }

    const sig = `${config.theme}:${config.renderAnsi}:${hashText(rawText)}`;
    if (codeEl.dataset.owdSig === sig) return;

    codeEl.dataset.owdOriginalText = rawText;
    codeEl.innerHTML = highlightCommandTextToHtml(rawText, lang);
    codeEl.classList.add('owd-enhanced-code');
    codeEl.dataset.owdSig = sig;
  }

  function processInlineCode(codeEl) {
    if (!config.enabled || !config.enhanceInline || config.theme === 'original') {
      if (codeEl.dataset.owdOriginalText !== undefined) {
        codeEl.textContent = codeEl.dataset.owdOriginalText;
        delete codeEl.dataset.owdOriginalText;
        delete codeEl.dataset.owdInlineSig;
        codeEl.classList.remove('owd-inline-enhanced');
      }
      return;
    }

    const rawText =
      codeEl.dataset.owdOriginalText !== undefined
        ? codeEl.dataset.owdOriginalText
        : codeEl.textContent || '';
    if (!rawText || rawText.length > 180 || rawText.includes('\n')) return;

    const isCommandLike =
      hasAnsiCodes(rawText) ||
      /^(--?[A-Za-z0-9][\w-]*|\$[A-Za-z_][\w:]*|%[A-Za-z_]\w*%|[A-Z][a-z]+-[A-Z][A-Za-z0-9]+|https?:\/\/\S+|\d{1,3}(?:\.\d{1,3}){3}(?:\/\d{1,2})?)$/.test(
        rawText.trim()
      ) ||
      looksLikeCommandOrOutput(rawText);

    if (!isCommandLike) return;

    const sig = `${config.theme}:${config.renderAnsi}:${hashText(rawText)}`;
    if (codeEl.dataset.owdInlineSig === sig) return;

    codeEl.dataset.owdOriginalText = rawText;
    codeEl.innerHTML = highlightCommandTextToHtml(rawText, '');
    codeEl.classList.add('owd-inline-enhanced');
    codeEl.dataset.owdInlineSig = sig;
  }

  function ensureStyleInjected() {
    if (!document.head) return;
    if (!document.getElementById('owd-enhancer-styles') && typeof window.__OWD_CSS__ === 'string') {
      const style = document.createElement('style');
      style.id = 'owd-enhancer-styles';
      style.textContent = window.__OWD_CSS__;
      document.head.appendChild(style);
    }
    document.documentElement.setAttribute(
      'data-owd-theme',
      config.enabled ? config.theme : 'original'
    );
  }

  function scanDocument() {
    ensureStyleInjected();

    document.querySelectorAll('.cm-editor').forEach((cm) => {
      processCodeMirrorEditor(cm);
    });

    document.querySelectorAll('pre > code').forEach((codeEl) => {
      if (codeEl.closest('.cm-editor')) return;
      processPreCodeBlock(codeEl);
    });

    document.querySelectorAll('code:not(pre code)').forEach((inlineEl) => {
      if (inlineEl.closest('.cm-editor')) return;
      processInlineCode(inlineEl);
    });
  }

  let scanTimer = null;
  function scheduleScan() {
    if (scanTimer) return;
    scanTimer = setTimeout(() => {
      scanTimer = null;
      requestAnimationFrame(scanDocument);
    }, 120);
  }

  window.__OWD_APPLY_CONFIG__ = function (nextConfig) {
    config = Object.assign({}, config, nextConfig || {});
    ensureStyleInjected();
    // Clear signatures to re-render with updated toggles
    document.querySelectorAll('[data-owd-sig]').forEach((el) => delete el.dataset.owdSig);
    document.querySelectorAll('[data-owd-inline-sig]').forEach((el) => delete el.dataset.owdInlineSig);
    scanDocument();
  };

  function boot() {
    ensureStyleInjected();
    scanDocument();

    const observer = new MutationObserver((mutations) => {
      for (const m of mutations) {
        if (m.target && m.target.closest && m.target.closest('.owd-cm-overlay-wrap')) {
          continue;
        }
        scheduleScan();
        break;
      }
    });

    observer.observe(document.documentElement || document.body, {
      childList: true,
      subtree: true,
      characterData: true
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    boot();
  }
})();
