import * as os from 'os';
import { execSync } from 'child_process';

/** Get GPU utilization (returns null when unavailable) */
export function getGpuUsage(): number | null {
  const platform = os.platform();
  try {
    if (platform === 'darwin') {
      return getGpuDarwin();
    }
    // Linux / Windows: nvidia-smi
    return getGpuNvidiaSmi();
  } catch {
    return null;
  }
}

/** macOS: Apple Silicon GPU utilization via ioreg */
function getGpuDarwin(): number | null {
  try {
    const output = execSync('ioreg -r -d 1 -w 0 -c "IOAccelerator"', { timeout: 3000 }).toString();
    const perfMatch = output.match(/"PerformanceStatistics" = ({[^}]+})/);
    if (perfMatch) {
      const deviceMatch = perfMatch[1].match(/"Device Utilization %"=(\d+)/);
      if (deviceMatch) {
        return parseInt(deviceMatch[1]);
      }
    }
  } catch { /* ignore */ }
  return null;
}

/** Linux / Windows: nvidia-smi */
function getGpuNvidiaSmi(): number | null {
  try {
    const output = execSync(
      'nvidia-smi --query-gpu=utilization.gpu --format=csv,noheader,nounits 2>/dev/null',
      { timeout: 3000 }
    ).toString().trim();
    const val = parseInt(output);
    if (!isNaN(val)) {
      return val;
    }
  } catch { /* nvidia-smi not available */ }
  return null;
}
