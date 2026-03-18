import * as os from 'os';
import { execSync } from 'child_process';

export interface GpuResult {
  usage: number | null;
  vramGB: number | null;
  vramUsedMB: number | null;
}

/** Get GPU utilization and VRAM capacity */
export function getGpuUsage(): GpuResult {
  const platform = os.platform();
  try {
    if (platform === 'darwin') {
      return getGpuDarwin();
    }
    // Linux / Windows: nvidia-smi
    return getGpuNvidiaSmi();
  } catch {
    return { usage: null, vramGB: null, vramUsedMB: null };
  }
}

/** macOS: Apple Silicon GPU utilization via ioreg (unified memory = total system RAM) */
function getGpuDarwin(): GpuResult {
  let usage: number | null = null;
  let vramUsedMB: number | null = null;
  try {
    const output = execSync('ioreg -r -d 1 -w 0 -c "IOAccelerator"', { timeout: 3000 }).toString();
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
  } catch { /* ignore */ }
  // Apple Silicon uses unified memory
  const vramGB = os.totalmem() / (1024 * 1024 * 1024);
  return { usage, vramGB: Math.round(vramGB), vramUsedMB };
}

/** Linux / Windows: nvidia-smi */
function getGpuNvidiaSmi(): GpuResult {
  let usage: number | null = null;
  let vramGB: number | null = null;
  let vramUsedMB: number | null = null;
  try {
    const output = execSync(
      'nvidia-smi --query-gpu=utilization.gpu,memory.total,memory.used --format=csv,noheader,nounits 2>/dev/null',
      { timeout: 3000 }
    ).toString().trim();
    const parts = output.split(',').map(s => s.trim());
    const val = parseInt(parts[0]);
    if (!isNaN(val)) { usage = val; }
    const memTotalMB = parseInt(parts[1]);
    if (!isNaN(memTotalMB)) { vramGB = Math.round(memTotalMB / 1024); }
    const memUsedMB = parseInt(parts[2]);
    if (!isNaN(memUsedMB)) { vramUsedMB = memUsedMB; }
  } catch { /* nvidia-smi not available */ }
  return { usage, vramGB, vramUsedMB };
}
