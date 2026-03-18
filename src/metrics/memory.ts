import * as os from 'os';
import { execSync } from 'child_process';
import type { MemoryInfo, MemoryProcessInfo } from './types';

/** Get memory usage with per-process breakdown */
export function getMemoryUsage(): MemoryInfo {
  const platform = os.platform();
  try {
    if (platform === 'darwin') {
      return getMemoryDarwin();
    } else if (platform === 'linux') {
      return getMemoryLinux();
    } else {
      return getMemoryWindows();
    }
  } catch (e) {
    console.error('[MiniPanel] Memory error:', e);
    return { percent: 0, totalMB: 0, usedMB: 0, cachedMB: 0, top: [], all: [], etc: { mb: 0, percent: 0 } };
  }
}

/** macOS: vm_stat + ps for per-process memory breakdown */
function getMemoryDarwin(): MemoryInfo {
  const totalBytes = parseInt(execSync('sysctl -n hw.memsize', { timeout: 3000 }).toString().trim());
  const totalMB = totalBytes / (1024 * 1024);

  // Get actual memory usage via vm_stat
  const vmOutput = execSync('vm_stat', { timeout: 3000 }).toString();
  let free = 0, active = 0, wired = 0, inactive = 0, purgeable = 0, compressor = 0;
  for (const line of vmOutput.split('\n')) {
    const val = line.match(/:\s+(\d+)/);
    if (!val) { continue; }
    if (line.includes('Pages free')) { free = parseInt(val[1]); }
    else if (line.includes('Pages active')) { active = parseInt(val[1]); }
    else if (line.includes('Pages wired down')) { wired = parseInt(val[1]); }
    else if (line.includes('Pages inactive')) { inactive = parseInt(val[1]); }
    else if (line.includes('Pages purgeable')) { purgeable = parseInt(val[1]); }
    else if (line.includes('Pages occupied by compressor')) { compressor = parseInt(val[1]); }
  }
  // Extract page size from vm_stat header (e.g. M4 Pro = 16384)
  const pageSizeMatch = vmOutput.match(/page size of (\d+) bytes/);
  const pageSize = pageSizeMatch ? parseInt(pageSizeMatch[1]) : 16384;
  const usedMB = (active + wired) * pageSize / (1024 * 1024);
  const cachedMB = (inactive + purgeable + compressor) * pageSize / (1024 * 1024);
  const actualPercent = (usedMB / totalMB) * 100;

  // Per-process RSS
  const psOutput = execSync('ps -Amcr -o rss=,comm=', { timeout: 5000 }).toString();
  const { top30, etcMB, etcPercent } = buildProcessBreakdown(psOutput, totalMB, usedMB);

  return {
    percent: actualPercent,
    totalMB: Math.round(totalMB),
    usedMB: Math.round(usedMB),
    cachedMB: Math.round(cachedMB),
    top: top30.slice(0, 2),
    all: top30,
    etc: { mb: etcMB, percent: etcPercent },
  };
}

/** Linux: /proc/meminfo + ps */
function getMemoryLinux(): MemoryInfo {
  const totalMB = os.totalmem() / (1024 * 1024);

  // Read MemAvailable + Cached + Buffers from /proc/meminfo
  let usedMB: number;
  let cachedMB = 0;
  try {
    const meminfo = execSync('cat /proc/meminfo', { timeout: 3000 }).toString();
    const availMatch = meminfo.match(/MemAvailable:\s+(\d+)/);
    const cachedMatch = meminfo.match(/^Cached:\s+(\d+)/m);
    const buffersMatch = meminfo.match(/^Buffers:\s+(\d+)/m);
    if (availMatch) {
      const availKB = parseInt(availMatch[1]);
      usedMB = totalMB - (availKB / 1024);
    } else {
      usedMB = (os.totalmem() - os.freemem()) / (1024 * 1024);
    }
    const cachedKB = (cachedMatch ? parseInt(cachedMatch[1]) : 0) + (buffersMatch ? parseInt(buffersMatch[1]) : 0);
    cachedMB = cachedKB / 1024;
  } catch {
    usedMB = (os.totalmem() - os.freemem()) / (1024 * 1024);
  }
  const actualPercent = (usedMB / totalMB) * 100;

  let psOutput = '';
  try {
    psOutput = execSync('ps aux --sort=-rss 2>/dev/null | head -31', { timeout: 5000 }).toString();
  } catch { /* ignore */ }

  if (psOutput) {
    const lines = psOutput.trim().split('\n').slice(1);
    const procMap: Record<string, number> = {};
    for (const line of lines) {
      const parts = line.trim().split(/\s+/);
      if (parts.length >= 11) {
        const rssKB = parseInt(parts[5]) || 0;
        const name = parts[10];
        procMap[name] = (procMap[name] || 0) + rssKB;
      }
    }
    const sorted = Object.entries(procMap).sort((a, b) => b[1] - a[1]);
    const totalRssKB = sorted.reduce((sum, [, kb]) => sum + kb, 0);
    const scale = totalRssKB > 0 ? (usedMB * 1024) / totalRssKB : 0;

    const top30 = sorted.slice(0, 30).map(([name, rssKB]) => ({
      name,
      mb: Math.round(rssKB * scale / 1024),
      percent: (rssKB * scale / 1024) / totalMB * 100,
    }));
    const topNKB = sorted.slice(0, 30).reduce((sum, [, kb]) => sum + kb, 0);
    const restKB = totalRssKB - topNKB;
    const etcMB = Math.round(restKB * scale / 1024);

    return {
      percent: actualPercent,
      totalMB: Math.round(totalMB),
      usedMB: Math.round(usedMB),
      cachedMB: Math.round(cachedMB),
      top: top30.slice(0, 2),
      all: top30,
      etc: { mb: etcMB, percent: etcMB / totalMB * 100 },
    };
  }

  return {
    percent: actualPercent,
    totalMB: Math.round(totalMB),
    usedMB: Math.round(usedMB),
    cachedMB: Math.round(cachedMB),
    top: [],
    all: [],
    etc: { mb: Math.round(usedMB), percent: actualPercent },
  };
}

/** Windows: os module + tasklist */
function getMemoryWindows(): MemoryInfo {
  const totalMB = os.totalmem() / (1024 * 1024);
  const usedMB = (os.totalmem() - os.freemem()) / (1024 * 1024);
  const actualPercent = (usedMB / totalMB) * 100;

  let top30: MemoryProcessInfo[] = [];
  let etcMB = 0;
  try {
    const output = execSync('tasklist /FO CSV /NH 2>nul', { timeout: 5000 }).toString();
    const procMap: Record<string, number> = {};
    for (const line of output.trim().split('\n')) {
      // "name.exe","pid","Session","#","mem K"
      const m = line.match(/"([^"]+)","[^"]+","[^"]+","[^"]+","([\d,]+)\s*K"/);
      if (m) {
        const name = m[1].replace(/\.exe$/i, '');
        const kb = parseInt(m[2].replace(/,/g, '')) || 0;
        procMap[name] = (procMap[name] || 0) + kb;
      }
    }
    const sorted = Object.entries(procMap).sort((a, b) => b[1] - a[1]);
    const totalRssKB = sorted.reduce((sum, [, kb]) => sum + kb, 0);
    const scale = totalRssKB > 0 ? (usedMB * 1024) / totalRssKB : 0;

    top30 = sorted.slice(0, 30).map(([name, rssKB]) => ({
      name,
      mb: Math.round(rssKB * scale / 1024),
      percent: (rssKB * scale / 1024) / totalMB * 100,
    }));
    const topNKB = sorted.slice(0, 30).reduce((sum, [, kb]) => sum + kb, 0);
    const restKB = totalRssKB - topNKB;
    etcMB = Math.round(restKB * scale / 1024);
  } catch { /* ignore */ }

  return {
    percent: actualPercent,
    totalMB: Math.round(totalMB),
    usedMB: Math.round(usedMB),
    cachedMB: 0,
    top: top30.slice(0, 2),
    all: top30,
    etc: { mb: etcMB, percent: etcMB / totalMB * 100 },
  };
}

/** Build per-process breakdown from ps output (macOS) */
function buildProcessBreakdown(
  psOutput: string,
  totalMB: number,
  usedMB: number
): { top30: MemoryProcessInfo[]; etcMB: number; etcPercent: number } {
  const procMap: Record<string, number> = {};
  for (const line of psOutput.split('\n')) {
    const m = line.trim().match(/^(\d+)\s+(.+)$/);
    if (m) {
      const rssKB = parseInt(m[1]);
      const name = m[2].trim();
      procMap[name] = (procMap[name] || 0) + rssKB;
    }
  }
  const sorted = Object.entries(procMap).sort((a, b) => b[1] - a[1]);
  const totalRssKB = sorted.reduce((sum, [, kb]) => sum + kb, 0);

  // Scale RSS total to actual usage (compensate for shared memory double-counting)
  const scale = totalRssKB > 0 ? (usedMB * 1024) / totalRssKB : 0;

  const top30 = sorted.slice(0, 30).map(([name, rssKB]) => ({
    name,
    mb: Math.round(rssKB * scale / 1024),
    percent: (rssKB * scale / 1024) / totalMB * 100,
  }));
  const topNKB = sorted.slice(0, 30).reduce((sum, [, kb]) => sum + kb, 0);
  const restKB = totalRssKB - topNKB;
  const etcMB = Math.round(restKB * scale / 1024);
  const etcPercent = etcMB / totalMB * 100;

  return { top30, etcMB, etcPercent };
}
