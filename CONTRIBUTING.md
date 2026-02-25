# Contributing to Mini SysMon

Thanks for your interest in contributing!

## Getting Started

1. Fork and clone the repository
2. Install dependencies: `npm install`
3. Open the project in VSCode
4. Press **F5** to launch the Extension Development Host
5. The "mini-sysmon" panel appears in the bottom panel area

## Development

```bash
npm run compile   # Build once
npm run watch     # Watch mode (auto-rebuild on save)
```

## Project Structure

```
src/
  extension.ts        # Entry point (activate/deactivate)
  provider.ts         # WebviewViewProvider (panel registration + HTML)
  themes/manager.ts   # Theme CSS loading
  metrics/
    types.ts          # TypeScript interfaces
    collector.ts      # Orchestrator (timer, parallel collection)
    cpu.ts            # CPU metrics (os.cpus delta + powermetrics)
    memory.ts         # Memory metrics (vm_stat / /proc/meminfo / os module)
    disk.ts           # Disk metrics (df / wmic)
    gpu.ts            # GPU metrics (ioreg / nvidia-smi)
    ollama.ts         # Ollama status (HTTP localhost:11434)
media/
  main.js             # Webview-side JS (DOM updates via postMessage)
  themes/             # CSS theme files
```

## Adding a Theme

1. Create a new `.css` file in `media/themes/`
2. Use the BEM classes defined in `default.css` as reference
3. Add the theme name to the `enum` in `package.json` under `minipanel.theme`
4. Test with F5 and switch themes via Settings

## Pull Requests

- Create a feature branch from `main`
- Keep changes focused and minimal
- Run `npm run compile` before submitting (must pass with no errors)
- Describe what changed and why in the PR description

## Code Style

- TypeScript strict mode
- English comments and documentation
- No inline styles in HTML templates (use CSS classes)
