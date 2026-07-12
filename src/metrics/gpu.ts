import * as os from 'os';
import { run } from './exec';

export interface GpuResult {
  usage: number | null;
  vramGB: number | null;
  vramUsedMB: number | null;
}

/** Get GPU utilization and VRAM capacity */
export async function getGpuUsage(): Promise<GpuResult> {
  const platform = os.platform();
  try {
    if (platform === 'darwin') {
      return await getGpuDarwin();
    }
    // Linux / Windows: nvidia-smi
    return await getGpuNvidiaSmi();
  } catch {
    return { usage: null, vramGB: null, vramUsedMB: null };
  }
}

/** macOS: Apple Silicon GPU utilization via ioreg (unified memory = total system RAM) */
async function getGpuDarwin(): Promise<GpuResult> {
  const output = await run('ioreg', ['-r', '-d', '1', '-w', '0', '-c', 'IOAccelerator'], 3000);
  const { usage, vramUsedMB } = parseIoreg(output);
  // Apple Silicon uses unified memory
  const vramGB = os.totalmem() / (1024 * 1024 * 1024);
  return { usage, vramGB: Math.round(vramGB), vramUsedMB };
}

/** Linux / Windows: nvidia-smi */
async function getGpuNvidiaSmi(): Promise<GpuResult> {
  const output = await run(
    'nvidia-smi',
    ['--query-gpu=utilization.gpu,memory.total,memory.used', '--format=csv,noheader,nounits'],
    3000
  );
  return parseNvidiaSmi(output);
}

// ===== Pure parsers (unit-tested) =====

/** Parse macOS `ioreg` IOAccelerator block for utilization % and allocated MB. */
export function parseIoreg(output: string): { usage: number | null; vramUsedMB: number | null } {
  let usage: number | null = null;
  let vramUsedMB: number | null = null;
  const perfMatch = output.match(/"PerformanceStatistics" = ({[^}]+})/);
  if (perfMatch) {
    const deviceMatch = perfMatch[1].match(/"Device Utilization %"=(\d+)/);
    if (deviceMatch) {
      usage = parseInt(deviceMatch[1]);
    }
    // "Alloc system memory" = GPU-allocated memory (bytes)
    const allocMatch = perfMatch[1].match(/"Alloc system memory"=(\d+)/);
    if (allocMatch) {
      vramUsedMB = Math.round(parseInt(allocMatch[1]) / (1024 * 1024));
    }
  }
  return { usage, vramUsedMB };
}

/** Parse `nvidia-smi --query-gpu=utilization.gpu,memory.total,memory.used` CSV. */
export function parseNvidiaSmi(output: string): GpuResult {
  let usage: number | null = null;
  let vramGB: number | null = null;
  let vramUsedMB: number | null = null;
  const parts = output.trim().split(',').map(s => s.trim());
  const val = parseInt(parts[0]);
  if (!isNaN(val)) { usage = val; }
  const memTotalMB = parseInt(parts[1]);
  if (!isNaN(memTotalMB)) { vramGB = Math.round(memTotalMB / 1024); }
  const memUsedMB = parseInt(parts[2]);
  if (!isNaN(memUsedMB)) { vramUsedMB = memUsedMB; }
  return { usage, vramGB, vramUsedMB };
}
