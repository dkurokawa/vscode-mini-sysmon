import { describe, it, expect } from 'vitest';
import {
  parseVmStat,
  parseMeminfo,
  parsePsRssComm,
  parsePsAux,
  parseTasklist,
  buildBreakdown,
} from '../src/metrics/memory';
import { parseDf, parseIostatDarwinMBs } from '../src/metrics/disk';
import { parseNvidiaSmi, parseIoreg } from '../src/metrics/gpu';
import { parsePowerMetrics } from '../src/metrics/cpu';

// Real output captured on Apple Silicon (Mac) — the regex parsers are the most
// fragile part of the extension, so pin them to actual command output.

const VM_STAT = `Mach Virtual Memory Statistics: (page size of 16384 bytes)
Pages free:                              159278.
Pages active:                            394702.
Pages inactive:                          440388.
Pages speculative:                        14897.
Pages throttled:                              0.
Pages wired down:                        159290.
Pages purgeable:                           1603.
Pages occupied by compressor:             52000.
`;

describe('parseVmStat (macOS)', () => {
  it('computes used = (active+wired) * pageSize', () => {
    const totalMB = 32768; // 32 GiB
    const { usedMB, cachedMB } = parseVmStat(VM_STAT, totalMB);
    // (394702 + 159290) * 16384 / 1024 / 1024 ≈ 8656 MB
    expect(Math.round(usedMB)).toBe(8656);
    // (440388 + 1603 + 52000) * 16384 / 1024 / 1024 ≈ 7719 MB
    expect(Math.round(cachedMB)).toBe(7719);
  });

  it('caps used at total and falls back on empty input', () => {
    const { usedMB } = parseVmStat('', 1024);
    expect(usedMB).toBeGreaterThan(0); // os fallback, not NaN
  });
});

describe('parseMeminfo (Linux)', () => {
  it('derives used from MemAvailable and sums Cached+Buffers', () => {
    const meminfo = `MemTotal:       16384000 kB
MemFree:         1000000 kB
MemAvailable:    8192000 kB
Buffers:          500000 kB
Cached:          3000000 kB
`;
    const totalMB = 16384000 / 1024;
    const { usedMB, cachedMB } = parseMeminfo(meminfo, totalMB);
    expect(Math.round(usedMB)).toBe(Math.round(totalMB - 8192000 / 1024));
    expect(Math.round(cachedMB)).toBe(Math.round(3500000 / 1024));
  });
});

describe('parsePsRssComm (macOS)', () => {
  it('sums RSS by process name', () => {
    const out = ` 73872 syncthing
409040 claude
409792 claude
344160 node
 20240 git`;
    const map = parsePsRssComm(out);
    expect(map.claude).toBe(409040 + 409792);
    expect(map.syncthing).toBe(73872);
    expect(map.node).toBe(344160);
  });
});

describe('parsePsAux (Linux)', () => {
  it('reads RSS (col 6) and command (col 11), skips header', () => {
    const out = `USER PID %CPU %MEM VSZ RSS TTY STAT START TIME COMMAND
root 1 0.0 0.1 1000 2048 ? Ss 10:00 0:01 /sbin/init
u 200 0.0 0.5 5000 4096 ? Sl 10:00 0:02 node`;
    const map = parsePsAux(out);
    expect(map['/sbin/init']).toBe(2048);
    expect(map.node).toBe(4096);
  });
});

describe('parseTasklist (Windows)', () => {
  it('parses CSV rows and strips .exe', () => {
    const out = `"chrome.exe","1234","Console","1","150,000 K"
"node.exe","5678","Console","1","80,000 K"`;
    const map = parseTasklist(out);
    expect(map.chrome).toBe(150000);
    expect(map.node).toBe(80000);
  });
});

describe('buildBreakdown', () => {
  it('scales RSS to actual usage and rolls remainder into etc', () => {
    const map: Record<string, number> = {};
    for (let i = 0; i < 35; i++) { map['p' + i] = (35 - i) * 1000; } // descending
    const totalMB = 16000;
    const usedMB = 8000;
    const { top30, etcMB, etcPercent } = buildBreakdown(map, totalMB, usedMB);
    expect(top30).toHaveLength(30);
    expect(top30[0].name).toBe('p0'); // largest first
    expect(etcMB).toBeGreaterThan(0); // 5 remaining procs
    expect(etcPercent).toBeCloseTo(etcMB / totalMB * 100, 5);
  });

  it('handles empty maps without dividing by zero', () => {
    const { top30, etcMB } = buildBreakdown({}, 16000, 8000);
    expect(top30).toHaveLength(0);
    expect(etcMB).toBe(0);
  });
});

describe('parseDf (macOS/Linux)', () => {
  it('extracts percent/total/used/avail from the last line', () => {
    const out = `Filesystem        Size    Used   Avail Capacity iused ifree %iused  Mounted on
/dev/disk3s3s1   460Gi    17Gi   133Gi    12%    453k  1.4G    0%   /`;
    expect(parseDf(out)).toEqual({ percent: 12, total: '460Gi', used: '17Gi', avail: '133Gi' });
  });
});

describe('parseIostatDarwinMBs (macOS)', () => {
  it('reads disk0 MB/s from the 3rd numeric column', () => {
    const out = `              disk0               disk4
    KB/t  tps  MB/s     KB/t  tps  MB/s
    6.23 1438  8.74    14.59    1  0.01 `;
    expect(parseIostatDarwinMBs(out)).toBe(8.7);
  });

  it('returns 0 on empty/garbage', () => {
    expect(parseIostatDarwinMBs('')).toBe(0);
  });
});

describe('parseNvidiaSmi (Linux/Windows)', () => {
  it('parses "util, total, used" CSV in MB', () => {
    expect(parseNvidiaSmi('45, 8192, 2048')).toEqual({ usage: 45, vramGB: 8, vramUsedMB: 2048 });
  });
});

describe('parseIoreg (macOS)', () => {
  it('extracts Device Utilization % and Alloc system memory', () => {
    const out = `  | | "PerformanceStatistics" = {"Device Utilization %"=37,"Alloc system memory"=1073741824,"foo"=1}`;
    const r = parseIoreg(out);
    expect(r.usage).toBe(37);
    expect(r.vramUsedMB).toBe(1024); // 1 GiB
  });
});

describe('parsePowerMetrics (macOS)', () => {
  it('parses per-core active residency', () => {
    const out = `CPU 0 active residency:  12.34% (...)
CPU 1 active residency:  0.00% (...)
some other line`;
    const cores = parsePowerMetrics(out);
    expect(cores).toEqual([
      { core: 0, usage: 12.34 },
      { core: 1, usage: 0 },
    ]);
  });
});
