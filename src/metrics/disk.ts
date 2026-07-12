import * as os from 'os';
import { run } from './exec';
import type { DiskInfo } from './types';

/** Get disk usage stats */
export async function getDiskUsage(): Promise<DiskInfo> {
  const platform = os.platform();
  try {
    if (platform === 'win32') {
      return await getDiskWindows();
    }
    return await getDiskUnix(platform === 'darwin');
  } catch (e) {
    console.error('[MiniSysMon] Disk error:', e);
    return { percent: 0, total: '?', used: '?', avail: '?', ioReadMBs: 0 };
  }
}

/** macOS / Linux: df (+ iostat on macOS only) */
async function getDiskUnix(isDarwin: boolean): Promise<DiskInfo> {
  const output = await run('df', ['-h', '/'], 3000);
  const { percent, total, used, avail } = parseDf(output);

  // `iostat` output differs between macOS and Linux (macOS reports per-disk
  // "KB/t tps MB/s"; Linux reports "Device tps kB_read/s ..." in kB, with a
  // leading device name). The old fixed column index only matched macOS, so
  // restrict IO read to macOS rather than emit wrong Linux numbers.
  let ioReadMBs = 0;
  if (isDarwin) {
    const ioOutput = await run('iostat', ['-d', '-c', '1'], 3000);
    ioReadMBs = parseIostatDarwinMBs(ioOutput);
  }

  return { percent, total, used, avail, ioReadMBs };
}

/** Windows: wmic */
async function getDiskWindows(): Promise<DiskInfo> {
  const output = await run(
    'wmic',
    ['logicaldisk', 'where', "DeviceID='C:'", 'get', 'Size,FreeSpace', '/format:csv'],
    5000
  );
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
  return { percent: 0, total: '?', used: '?', avail: '?', ioReadMBs: 0 };
}

// ===== Pure parsers (unit-tested) =====

/** Parse `df -h /` output (macOS/Linux): use the last non-empty line. */
export function parseDf(output: string): { percent: number; total: string; used: string; avail: string } {
  const lines = output.trim().split('\n').filter(l => l.trim());
  const last = lines[lines.length - 1] || '';
  const parts = last.split(/\s+/);
  const usageStr = parts.find(p => p.endsWith('%'));
  return {
    percent: usageStr ? parseInt(usageStr) : 0,
    total: parts[1] || '?',
    used: parts[2] || '?',
    avail: parts[3] || '?',
  };
}

/**
 * Parse macOS `iostat -d -c 1` and return disk0 read MB/s.
 * Columns per disk are "KB/t tps MB/s"; disk0's MB/s is the 3rd numeric token
 * on the last data row.
 */
export function parseIostatDarwinMBs(ioOutput: string): number {
  const lines = ioOutput.trim().split('\n').filter(l => l.trim());
  const last = lines[lines.length - 1] || '';
  const parts = last.trim().split(/\s+/);
  const mbs = parseFloat(parts[2]);
  return Number.isFinite(mbs) ? Math.round(mbs * 10) / 10 : 0;
}
