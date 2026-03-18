export interface CpuCoreUsage {
  core: number;
  usage: number;
}

export interface CpuTopProcess {
  name: string;
  cpu: number;
}

export interface MemoryProcessInfo {
  name: string;
  mb: number;
  percent: number;
}

export interface MemoryInfo {
  percent: number;
  totalMB: number;
  usedMB: number;
  cachedMB: number;
  top: MemoryProcessInfo[];
  all: MemoryProcessInfo[];
  etc: { mb: number; percent: number };
}

export interface DiskInfo {
  percent: number;
  total: string;
  used: string;
  avail: string;
  ioReadMBs: number;
}

export interface OllamaModel {
  model: string;
  parameterSize: string | null;
  vram?: number;
  sizeGB?: number;
}

export interface OllamaStatus {
  running: boolean;
  models: OllamaModel[];
  installed: OllamaModel[];
}

export interface SystemMetrics {
  cpu: number;
  cpuCores: CpuCoreUsage[];
  cpuTop: CpuTopProcess[];
  memory: MemoryInfo;
  disk: DiskInfo;
  gpu: number | null;
  gpuVramGB: number | null;
  gpuVramUsedMB: number | null;
  uptime: number;
  loadAvg: [number, number, number] | null;
  ollama: OllamaStatus | null;
  platform: 'darwin' | 'win32' | 'linux';
  hostname: string;
  chipName: string;
}

export type ExtensionToWebviewMessage =
  | { type: 'metricsUpdate'; data: SystemMetrics }
  | { type: 'themeChange'; css: string };

export type WebviewToExtensionMessage =
  | { type: 'ready' };

/** Ollama API /api/tags response shape */
export interface OllamaTagsResponse {
  models?: Array<{
    name: string;
    size: number;
    details?: { parameter_size?: string };
  }>;
}

/** Ollama API /api/ps response shape */
export interface OllamaPsResponse {
  models?: Array<{
    model: string;
    size_vram?: number;
    details?: { parameter_size?: string };
  }>;
}
