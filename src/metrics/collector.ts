import * as os from 'os';
import { getCpuUsage, getCpuTopProcesses, getChipName, startPowerMetricsSampler, stopPowerMetricsSampler } from './cpu';
import { getMemoryUsage } from './memory';
import { getDiskUsage } from './disk';
import { getGpuUsage } from './gpu';
import { getOllamaStatus } from './ollama';
import type { SystemMetrics } from './types';

export class MetricsCollector {
  private timer: ReturnType<typeof setInterval> | null = null;
  private onUpdate: (metrics: SystemMetrics) => void;
  private interval: number;
  private enableGpu: boolean;
  private enableOllama: boolean;
  private chipNameCache: string = '';

  constructor(options: {
    onUpdate: (metrics: SystemMetrics) => void;
    interval?: number;
    enableGpu?: boolean;
    enableOllama?: boolean;
  }) {
    this.onUpdate = options.onUpdate;
    this.interval = options.interval ?? 5000;
    this.enableGpu = options.enableGpu ?? true;
    this.enableOllama = options.enableOllama ?? true;
  }

  start(): void {
    if (this.timer) { return; } // Already running

    // Start macOS powermetrics sampler
    startPowerMetricsSampler();

    // Cache chip name (static value, only fetched once)
    if (!this.chipNameCache) {
      this.chipNameCache = getChipName();
    }

    // Collect once immediately
    this.collect();
    this.timer = setInterval(() => this.collect(), this.interval);
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    stopPowerMetricsSampler();
  }

  updateConfig(options: {
    interval?: number;
    enableGpu?: boolean;
    enableOllama?: boolean;
  }): void {
    let needRestart = false;
    if (options.interval !== undefined && options.interval !== this.interval) {
      this.interval = options.interval;
      needRestart = true;
    }
    if (options.enableGpu !== undefined) { this.enableGpu = options.enableGpu; }
    if (options.enableOllama !== undefined) { this.enableOllama = options.enableOllama; }

    if (needRestart && this.timer) {
      this.stop();
      this.start();
    }
  }

  private async collect(): Promise<void> {
    try {
      const cpuData = getCpuUsage();
      const [memory, disk, gpuResult, ollama] = await Promise.all([
        getMemoryUsage(),
        getDiskUsage(),
        this.enableGpu ? getGpuUsage() : { usage: null, vramGB: null, vramUsedMB: null },
        this.enableOllama ? getOllamaStatus() : null,
      ]);

      const platform = os.platform() as 'darwin' | 'win32' | 'linux';
      const metrics: SystemMetrics = {
        cpu: cpuData.total,
        cpuCores: cpuData.cores,
        cpuTop: getCpuTopProcesses(),
        memory,
        disk,
        gpu: gpuResult.usage,
        gpuVramGB: gpuResult.vramGB,
        gpuVramUsedMB: gpuResult.vramUsedMB,
        uptime: os.uptime() * 1000,
        loadAvg: platform === 'win32' ? null : os.loadavg() as [number, number, number],
        ollama,
        platform,
        hostname: os.hostname(),
        chipName: this.chipNameCache,
      };

      this.onUpdate(metrics);
    } catch (err) {
      console.error('[MiniPanel] Collection error:', err);
    }
  }

  dispose(): void {
    this.stop();
  }
}
