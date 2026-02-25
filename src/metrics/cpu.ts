import * as os from 'os';
import { execSync, exec } from 'child_process';
import type { CpuCoreUsage, CpuTopProcess } from './types';

let prevCpuTimes: os.CpuInfo[] | null = null;

// macOS powermetrics per-core usage cache
let powerMetricsCores: CpuCoreUsage[] = [];
let powerMetricsSampler: ReturnType<typeof setInterval> | null = null;
let powerMetricsUnavailable = false;

/** Get CPU usage via os.cpus() delta calculation (cross-platform) */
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
        const cores: CpuCoreUsage[] = [];
        for (const line of stdout.split('\n')) {
          const m = line.match(/^CPU (\d+) active residency:\s+([\d.]+)%/);
          if (m) {
            cores.push({ core: parseInt(m[1]), usage: parseFloat(m[2]) });
          }
        }
        if (cores.length > 0) {
          powerMetricsCores = cores;
        }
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

/** Get top 8 processes by CPU usage */
export function getCpuTopProcesses(): CpuTopProcess[] {
  const platform = os.platform();
  try {
    if (platform === 'win32') {
      return getCpuTopWindows();
    }
    // macOS / Linux
    const output = execSync('ps -Arcww -o %cpu,comm 2>/dev/null | head -9', {
      timeout: 5000,
    }).toString();
    const lines = output.trim().split('\n').slice(1);
    const procMap: Record<string, number> = {};
    for (const line of lines) {
      const m = line.trim().match(/^([\d.]+)\s+(.+)$/);
      if (m) {
        const cpu = parseFloat(m[1]);
        const name = m[2].trim();
        procMap[name] = (procMap[name] || 0) + cpu;
      }
    }
    return Object.entries(procMap)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([name, cpu]) => ({ name, cpu: Math.round(cpu * 10) / 10 }));
  } catch {
    return [];
  }
}

function getCpuTopWindows(): CpuTopProcess[] {
  try {
    const output = execSync(
      'wmic path win32_perfformatteddata_perfproc_process get Name,PercentProcessorTime /format:csv 2>nul',
      { timeout: 5000 }
    ).toString();
    const lines = output.trim().split('\n').filter(l => l.trim());
    const procs: CpuTopProcess[] = [];
    for (const line of lines.slice(1)) {
      const parts = line.trim().split(',');
      if (parts.length >= 3) {
        const name = parts[1];
        const cpu = parseFloat(parts[2]) || 0;
        if (name && name !== '_Total' && name !== 'Idle' && cpu > 0) {
          procs.push({ name, cpu });
        }
      }
    }
    return procs.sort((a, b) => b.cpu - a.cpu).slice(0, 8);
  } catch {
    return [];
  }
}

/** Get the CPU/chip model name */
export function getChipName(): string {
  const platform = os.platform();
  try {
    if (platform === 'darwin') {
      const output = execSync('sysctl -n machdep.cpu.brand_string 2>/dev/null', { timeout: 3000 }).toString().trim();
      if (output) { return output; }
    } else if (platform === 'linux') {
      const output = execSync("grep -m1 'model name' /proc/cpuinfo 2>/dev/null | cut -d: -f2", { timeout: 3000 }).toString().trim();
      if (output) { return output; }
    } else if (platform === 'win32') {
      const output = execSync('wmic cpu get Name /format:value 2>nul', { timeout: 3000 }).toString();
      const m = output.match(/Name=(.+)/);
      if (m) { return m[1].trim(); }
    }
  } catch { /* ignore */ }

  // Fallback: model name from os.cpus()
  const cpus = os.cpus();
  return cpus.length > 0 ? cpus[0].model : 'Unknown CPU';
}
