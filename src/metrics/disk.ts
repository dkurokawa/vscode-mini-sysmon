import * as os from 'os';
import { execSync } from 'child_process';
import type { DiskInfo } from './types';

/** Get disk usage stats */
export function getDiskUsage(): DiskInfo {
  const platform = os.platform();
  try {
    if (platform === 'win32') {
      return getDiskWindows();
    }
    return getDiskUnix();
  } catch (e) {
    console.error('[MiniPanel] Disk error:', e);
    return { percent: 0, total: '?', used: '?', avail: '?', ioReadMBs: 0 };
  }
}

/** macOS / Linux: df + iostat */
function getDiskUnix(): DiskInfo {
  const output = execSync('df -h / | tail -1', { timeout: 3000 }).toString();
  const parts = output.split(/\s+/);
  const usageStr = parts.find(p => p.endsWith('%'));
  const percent = usageStr ? parseInt(usageStr) : 0;
  const total = parts[1] || '?';
  const used = parts[2] || '?';
  const avail = parts[3] || '?';

  let ioRead = 0;
  try {
    const ioOutput = execSync('iostat -d -c 1 2>/dev/null | tail -1', { timeout: 3000 }).toString();
    const ioParts = ioOutput.trim().split(/\s+/);
    // KB/t tps MB/s — disk0 MB/s is at index 2
    ioRead = parseFloat(ioParts[2]) || 0;
  } catch { /* iostat not available */ }

  return {
    percent,
    total,
    used,
    avail,
    ioReadMBs: Math.round(ioRead * 10) / 10,
  };
}

/** Windows: wmic */
function getDiskWindows(): DiskInfo {
  try {
    const output = execSync(
      'wmic logicaldisk where "DeviceID=\'C:\'" get Size,FreeSpace /format:csv 2>nul',
      { timeout: 5000 }
    ).toString();
    const lines = output.trim().split('\n').filter(l => l.trim());
    if (lines.length >= 2) {
      const parts = lines[1].trim().split(',');
      if (parts.length >= 3) {
        const freeBytes = parseInt(parts[1]) || 0;
        const totalBytes = parseInt(parts[2]) || 1;
        const usedBytes = totalBytes - freeBytes;
        const percent = Math.round((usedBytes / totalBytes) * 100);
        const formatGB = (b: number) => `${Math.round(b / (1024 * 1024 * 1024))}G`;
        return {
          percent,
          total: formatGB(totalBytes),
          used: formatGB(usedBytes),
          avail: formatGB(freeBytes),
          ioReadMBs: 0, // Windows IO not supported
        };
      }
    }
  } catch { /* ignore */ }

  return { percent: 0, total: '?', used: '?', avail: '?', ioReadMBs: 0 };
}
