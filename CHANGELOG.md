# Changelog

## [0.2.1]

### Changed

- Metrics collection is now fully asynchronous — replaced blocking `execSync`
  calls (memory/disk/cpu/gpu) with non-blocking `execFile`, so the extension
  host event loop no longer stalls on every 5-second collection tick.
- Extracted the regex output parsers into pure functions and added unit tests
  (vitest) with fixtures captured from real command output.
- Deduplicated the per-process memory breakdown logic that was copy-pasted
  across the macOS/Linux/Windows paths into a single `buildBreakdown` helper.

### Fixed

- Restored the header (chip name + uptime) that the webview HTML had dropped,
  so the values the frontend was already computing now render again.
- Stopped collecting the top-CPU-process list every tick — it was never
  rendered and spawned an extra `ps` subprocess on each update.
- Disk I/O read speed is now reported on macOS only; the fixed `iostat` column
  index produced wrong numbers on Linux (different output format).

### Added

- GitHub Actions CI (compile + tests on Node 18/20).

## [0.2.0]

### Added

- Compact view with inline metrics and memory cache display.

## [0.1.0] - 2026-02-25

### Added

- Initial release
- CPU usage with per-core breakdown (macOS powermetrics enhancement)
- Memory usage with per-process breakdown
- Disk usage with I/O read speed
- GPU utilization (macOS ioreg / nvidia-smi)
- Ollama LLM model status
- Three built-in themes: default (dark gradient), minimal (flat), vscode (editor theme)
- Custom CSS theme support via settings
- Configurable update interval
- Auto-pause when panel is hidden
- Cross-platform support: macOS, Linux, Windows
