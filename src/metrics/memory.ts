import * as os from 'os';
import { run } from './exec';
import type { MemoryInfo, MemoryProcessInfo } from './types';

/** Get memory usage with per-process breakdown */
export async function getMemoryUsage(): Promise<MemoryInfo> {
  const platform = os.platform();
  try {
    if (platform === 'darwin') {
      return await getMemoryDarwin();
    } else if (platform === 'linux') {
      return await getMemoryLinux();
    } else {
      return await getMemoryWindows();
    }
  } catch (e) {
    console.error('[MiniSysMon] Memory error:', e);
    return { percent: 0, totalMB: 0, usedMB: 0, cachedMB: 0, top: [], all: [], etc: { mb: 0, percent: 0 } };
  }
}

const emptyMem = (totalMB: number, usedMB: number, cachedMB: number, percent: number): MemoryInfo => ({
  percent,
  totalMB: Math.round(totalMB),
  usedMB: Math.round(usedMB),
  cachedMB: Math.round(cachedMB),
  top: [],
  all: [],
  etc: { mb: Math.round(usedMB), percent },
});

/** macOS: vm_stat + ps for per-process memory breakdown */
async function getMemoryDarwin(): Promise<MemoryInfo> {
  const totalMB = os.totalmem() / (1024 * 1024);

  const vmOutput = await run('vm_stat', [], 3000);
  const { usedMB, cachedMB } = parseVmStat(vmOutput, totalMB);
  const actualPercent = (usedMB / totalMB) * 100;

  // Per-process RSS
  const psOutput = await run('ps', ['-Amcr', '-o', 'rss=,comm='], 5000);
  const procMap = parsePsRssComm(psOutput);
  const { top30, etcMB, etcPercent } = buildBreakdown(procMap, totalMB, usedMB);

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
async function getMemoryLinux(): Promise<MemoryInfo> {
  const totalMB = os.totalmem() / (1024 * 1024);

  const meminfo = await run('cat', ['/proc/meminfo'], 3000);
  const { usedMB, cachedMB } = parseMeminfo(meminfo, totalMB);
  const actualPercent = (usedMB / totalMB) * 100;

  const psOutput = await run('ps', ['aux', '--sort=-rss'], 5000);
  if (psOutput) {
    const procMap = parsePsAux(psOutput);
    const { top30, etcMB } = buildBreakdown(procMap, totalMB, usedMB);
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

  return emptyMem(totalMB, usedMB, cachedMB, actualPercent);
}

/** Windows: os module + tasklist */
async function getMemoryWindows(): Promise<MemoryInfo> {
  const totalMB = os.totalmem() / (1024 * 1024);
  const usedMB = (os.totalmem() - os.freemem()) / (1024 * 1024);
  const actualPercent = (usedMB / totalMB) * 100;

  const output = await run('tasklist', ['/FO', 'CSV', '/NH'], 5000);
  const procMap = parseTasklist(output);
  const { top30, etcMB } = buildBreakdown(procMap, totalMB, usedMB);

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

// ===== Pure parsers (unit-tested) =====

/** Parse `vm_stat` output into used/cached MB (macOS). */
export function parseVmStat(vmOutput: string, totalMB: number): { usedMB: number; cachedMB: number } {
  let active = 0, wired = 0, inactive = 0, purgeable = 0, compressor = 0;
  for (const line of vmOutput.split('\n')) {
    const val = line.match(/:\s+(\d+)/);
    if (!val) { continue; }
    if (line.includes('Pages active')) { active = parseInt(val[1]); }
    else if (line.includes('Pages wired down')) { wired = parseInt(val[1]); }
    else if (line.includes('Pages inactive')) { inactive = parseInt(val[1]); }
    else if (line.includes('Pages purgeable')) { purgeable = parseInt(val[1]); }
    else if (line.includes('Pages occupied by compressor')) { compressor = parseInt(val[1]); }
  }
  // Extract page size from vm_stat header (e.g. Apple Silicon = 16384)
  const pageSizeMatch = vmOutput.match(/page size of (\d+) bytes/);
  const pageSize = pageSizeMatch ? parseInt(pageSizeMatch[1]) : 16384;
  const usedMB = (active + wired) * pageSize / (1024 * 1024);
  const cachedMB = (inactive + purgeable + compressor) * pageSize / (1024 * 1024);
  // Guard against implausible parses (e.g. empty output)
  if (!Number.isFinite(usedMB) || usedMB <= 0) {
    const fallback = (os.totalmem() - os.freemem()) / (1024 * 1024);
    return { usedMB: fallback, cachedMB: 0 };
  }
  return { usedMB: Math.min(usedMB, totalMB), cachedMB };
}

/** Parse `/proc/meminfo` into used/cached MB (Linux). */
export function parseMeminfo(meminfo: string, totalMB: number): { usedMB: number; cachedMB: number } {
  const availMatch = meminfo.match(/MemAvailable:\s+(\d+)/);
  const cachedMatch = meminfo.match(/^Cached:\s+(\d+)/m);
  const buffersMatch = meminfo.match(/^Buffers:\s+(\d+)/m);
  let usedMB: number;
  if (availMatch) {
    usedMB = totalMB - (parseInt(availMatch[1]) / 1024);
  } else {
    usedMB = (os.totalmem() - os.freemem()) / (1024 * 1024);
  }
  const cachedKB = (cachedMatch ? parseInt(cachedMatch[1]) : 0) + (buffersMatch ? parseInt(buffersMatch[1]) : 0);
  return { usedMB, cachedMB: cachedKB / 1024 };
}

/** Parse `ps -Amcr -o rss=,comm=` (macOS): "<rssKB> <name>" per line. */
export function parsePsRssComm(psOutput: string): Record<string, number> {
  const procMap: Record<string, number> = {};
  for (const line of psOutput.split('\n')) {
    const m = line.trim().match(/^(\d+)\s+(.+)$/);
    if (m) {
      const rssKB = parseInt(m[1]);
      const name = m[2].trim();
      procMap[name] = (procMap[name] || 0) + rssKB;
    }
  }
  return procMap;
}

/** Parse `ps aux --sort=-rss` (Linux): RSS at col 6, command at col 11. */
export function parsePsAux(psOutput: string): Record<string, number> {
  const procMap: Record<string, number> = {};
  const lines = psOutput.trim().split('\n').slice(1, 31);
  for (const line of lines) {
    const parts = line.trim().split(/\s+/);
    if (parts.length >= 11) {
      const rssKB = parseInt(parts[5]) || 0;
      const name = parts[10];
      procMap[name] = (procMap[name] || 0) + rssKB;
    }
  }
  return procMap;
}

/** Parse `tasklist /FO CSV /NH` (Windows): "name.exe","pid",...,"mem K". */
export function parseTasklist(output: string): Record<string, number> {
  const procMap: Record<string, number> = {};
  for (const line of output.trim().split('\n')) {
    const m = line.match(/"([^"]+)","[^"]+","[^"]+","[^"]+","([\d,]+)\s*K"/);
    if (m) {
      const name = m[1].replace(/\.exe$/i, '');
      const kb = parseInt(m[2].replace(/,/g, '')) || 0;
      procMap[name] = (procMap[name] || 0) + kb;
    }
  }
  return procMap;
}

/**
 * Shared per-process breakdown: scale summed RSS to actual usage (compensates
 * for shared-memory double counting), take top 30, roll the rest into "etc".
 * Previously copy-pasted across macOS/Linux/Windows paths.
 */
export function buildBreakdown(
  procMap: Record<string, number>,
  totalMB: number,
  usedMB: number
): { top30: MemoryProcessInfo[]; etcMB: number; etcPercent: number } {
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
  const etcPercent = etcMB / totalMB * 100;

  return { top30, etcMB, etcPercent };
}
