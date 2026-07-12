import * as os from 'os';
import { exec } from 'child_process';
import { run } from './exec';
import type { CpuCoreUsage } from './types';

let prevCpuTimes: os.CpuInfo[] | null = null;

// macOS powermetrics per-core usage cache
let powerMetricsCores: CpuCoreUsage[] = [];
let powerMetricsSampler: ReturnType<typeof setInterval> | null = null;
let powerMetricsUnavailable = false;

/** Get CPU usage via os.cpus() delta calculation (cross-platform, non-blocking) */
export function getCpuUsage(): { total: number; cores: CpuCoreUsage[] } {
  const cpus = os.cpus();

  if (!prevCpuTimes || prevCpuTimes.length !== cpus.length) {
    prevCpuTimes = cpus;
    return { total: 0, cores: cpus.map((_, i) => ({ core: i, usage: 0 })) };
  }

  let totalIdle = 0;
  let totalTick = 0;
  const cores: CpuCoreUsage[] = [];

  for (let i = 0; i < cpus.length; i++) {
    const prev = prevCpuTimes[i].times;
    const curr = cpus[i].times;
    const idleDelta = curr.idle - prev.idle;
    const totalDelta =
      (curr.user - prev.user) +
      (curr.nice - prev.nice) +
      (curr.sys - prev.sys) +
      (curr.idle - prev.idle) +
      (curr.irq - prev.irq);

    totalIdle += idleDelta;
    totalTick += totalDelta;

    const usage = totalDelta > 0 ? ((totalDelta - idleDelta) / totalDelta) * 100 : 0;
    cores.push({ core: i, usage: Math.round(usage * 10) / 10 });
  }

  prevCpuTimes = cpus;
  const total = totalTick > 0 ? ((totalTick - totalIdle) / totalTick) * 100 : 0;

  // Use powermetrics data for per-core stats when available (macOS)
  const finalCores = powerMetricsCores.length > 0 ? powerMetricsCores : cores;

  return { total: Math.round(total * 10) / 10, cores: finalCores };
}

/**
 * Start macOS powermetrics background sampler.
 * Requires passwordless sudo for /usr/bin/powermetrics.
 * Falls back gracefully to os.cpus() data if unavailable.
 */
export function startPowerMetricsSampler(): void {
  if (os.platform() !== 'darwin' || powerMetricsSampler || powerMetricsUnavailable) {
    return;
  }

  let failCount = 0;

  function sample(): void {
    exec(
      'sudo -n /usr/bin/powermetrics --samplers cpu_power -i 2000 -n 1 2>/dev/null',
      { timeout: 10000 },
      (err, stdout) => {
        if (err || !stdout) {
          failCount++;
          // After 3 consecutive failures, stop trying (sudo likely not configured)
          if (failCount >= 3) {
            console.warn('[MiniSysMon] powermetrics unavailable (sudo not configured). Using os.cpus() fallback.');
            powerMetricsUnavailable = true;
            stopPowerMetricsSampler();
          }
          return;
        }
        failCount = 0;
        powerMetricsCores = parsePowerMetrics(stdout);
      }
    );
  }

  sample();
  powerMetricsSampler = setInterval(sample, 5000);
}

/** Stop the powermetrics sampler */
export function stopPowerMetricsSampler(): void {
  if (powerMetricsSampler) {
    clearInterval(powerMetricsSampler);
    powerMetricsSampler = null;
  }
}

/** Parse per-core active residency from `powermetrics --samplers cpu_power`. */
export function parsePowerMetrics(stdout: string): CpuCoreUsage[] {
  const cores: CpuCoreUsage[] = [];
  for (const line of stdout.split('\n')) {
    const m = line.match(/^CPU (\d+) active residency:\s+([\d.]+)%/);
    if (m) {
      cores.push({ core: parseInt(m[1]), usage: parseFloat(m[2]) });
    }
  }
  return cores.length > 0 ? cores : powerMetricsCores;
}

/** Get the CPU/chip model name (async; called once and cached by the collector) */
export async function getChipName(): Promise<string> {
  const platform = os.platform();
  try {
    if (platform === 'darwin') {
      const output = (await run('sysctl', ['-n', 'machdep.cpu.brand_string'], 3000)).trim();
      if (output) { return output; }
    } else if (platform === 'linux') {
      // Read /proc/cpuinfo directly instead of shelling out to grep/cut.
      const output = await run('cat', ['/proc/cpuinfo'], 3000);
      const m = output.match(/^model name\s*:\s*(.+)$/m);
      if (m) { return m[1].trim(); }
    } else if (platform === 'win32') {
      const output = await run('wmic', ['cpu', 'get', 'Name', '/format:value'], 3000);
      const m = output.match(/Name=(.+)/);
      if (m) { return m[1].trim(); }
    }
  } catch { /* ignore */ }

  // Fallback: model name from os.cpus()
  const cpus = os.cpus();
  return cpus.length > 0 ? cpus[0].model : 'Unknown CPU';
}
