# Mini SysMon

[![CI](https://github.com/dkurokawa/vscode-mini-sysmon/actions/workflows/ci.yml/badge.svg)](https://github.com/dkurokawa/vscode-mini-sysmon/actions/workflows/ci.yml)
[![Marketplace Version](https://img.shields.io/visual-studio-marketplace/v/dkurokawa.vscode-mini-sysmon)](https://marketplace.visualstudio.com/items?itemName=dkurokawa.vscode-mini-sysmon)
[![Installs](https://img.shields.io/visual-studio-marketplace/i/dkurokawa.vscode-mini-sysmon)](https://marketplace.visualstudio.com/items?itemName=dkurokawa.vscode-mini-sysmon)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)
[![VSCode](https://img.shields.io/badge/VSCode-%3E%3D1.85.0-blue.svg)](https://code.visualstudio.com/)

A lightweight system metrics panel for Visual Studio Code. Monitor CPU, memory, disk, GPU, and Ollama LLM status directly in your editor.

[Japanese / 日本語](README-JP.md)

![Screenshot](media/screenshot.png)

## Features

- **CPU** — Total usage + per-core breakdown (with macOS powermetrics enhancement)
- **Memory** — Usage percentage with per-process breakdown and stacked bar
- **Disk** — Usage, available space, and I/O read speed
- **GPU** — Apple Silicon (ioreg) and NVIDIA (nvidia-smi) utilization
- **Ollama** — Running/installed LLM model status
- **Themes** — Three built-in themes + custom CSS support
- **Efficient** — Auto-pauses collection when the panel is hidden

## Installation

### From VSIX (local)

```bash
npm install
npm run compile
npx @vscode/vsce package
code --install-extension vscode-mini-sysmon-0.2.1.vsix
```

### From Marketplace

Install [**Mini SysMon**](https://marketplace.visualstudio.com/items?itemName=dkurokawa.vscode-mini-sysmon) from the VSCode Marketplace, or from the command line:

```bash
code --install-extension dkurokawa.vscode-mini-sysmon
```

## Usage

After installation, the **mini-sysmon** tab appears in the bottom panel area (alongside Terminal, Output, Debug Console).

Metrics update every 5 seconds by default.

## Configuration

Open Settings and search for "Mini SysMon":

| Setting | Default | Description |
|---------|---------|-------------|
| `minipanel.updateInterval` | `5000` | Update interval in milliseconds (1000–60000) |
| `minipanel.theme` | `"default"` | Theme: `default`, `minimal`, or `vscode` |
| `minipanel.customThemePath` | `""` | Path to a custom CSS file |
| `minipanel.enableGpu` | `true` | Enable GPU metrics collection |
| `minipanel.enableOllama` | `true` | Enable Ollama status polling |
| `minipanel.processBreakdownCount` | `2` | Number of top processes in memory overlay |

## Themes

| Theme | Description |
|-------|-------------|
| **default** | Dark gradient background with green accents and glow effects |
| **minimal** | Flat black background, no decorations |
| **vscode** | Follows your editor's color theme using `var(--vscode-*)` variables |

### Custom Theme

Set `minipanel.customThemePath` to an absolute path of a CSS file. It loads after the built-in theme, so you can selectively override styles.

See `media/themes/default.css` for the full list of BEM classes.

## Platform Support

| Metric | macOS | Linux | Windows |
|--------|-------|-------|---------|
| CPU (total) | os.cpus() delta | os.cpus() delta | os.cpus() delta |
| CPU (per-core) | powermetrics* | os.cpus() | os.cpus() |
| Memory | vm_stat + ps | /proc/meminfo + ps | os module + tasklist |
| Disk | df + iostat | df (no I/O speed) | wmic (no I/O speed) |
| GPU | ioreg (Apple Silicon) | nvidia-smi | nvidia-smi |
| Load Average | os.loadavg() | os.loadavg() | N/A |
| Ollama | HTTP localhost:11434 | HTTP localhost:11434 | HTTP localhost:11434 |

**\* macOS powermetrics note**: Per-core CPU data via `powermetrics` requires passwordless sudo. If not configured, the extension silently falls back to `os.cpus()` data. To enable:

```bash
# Add to /etc/sudoers.d/powermetrics (replace <username>):
<username> ALL=(ALL) NOPASSWD: /usr/bin/powermetrics
```

## Development

```bash
npm install
npm run watch    # Watch mode
# Press F5 in VSCode to launch Extension Development Host
```

See [CONTRIBUTING.md](CONTRIBUTING.md) for details.

## License

[MIT](LICENSE)
