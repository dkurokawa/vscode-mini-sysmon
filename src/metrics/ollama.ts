import * as http from 'http';
import type { OllamaStatus, OllamaModel, OllamaPsResponse, OllamaTagsResponse } from './types';

/** Get Ollama running status and installed models */
export async function getOllamaStatus(): Promise<OllamaStatus | null> {
  const [ps, tags] = await Promise.all([
    ollamaGet<OllamaPsResponse>('/api/ps'),
    ollamaGet<OllamaTagsResponse>('/api/tags'),
  ]);

  if (!ps && !tags) {
    return null; // Ollama is not running
  }

  const installed: OllamaModel[] = (tags?.models || []).map((m) => ({
    model: m.name,
    parameterSize: m.details?.parameter_size || null,
    sizeGB: Math.round(m.size / (1024 * 1024 * 1024) * 10) / 10,
  }));

  if (ps?.models && ps.models.length > 0) {
    const models: OllamaModel[] = ps.models.map((m) => ({
      model: m.model,
      parameterSize: m.details?.parameter_size || null,
      vram: m.size_vram || 0,
    }));
    return { running: true, models, installed };
  }

  return { running: false, models: [], installed };
}

/** Ollama HTTP GET helper */
function ollamaGet<T>(path: string): Promise<T | null> {
  return new Promise((resolve) => {
    const req = http.get(`http://localhost:11434${path}`, { timeout: 2000 }, (res) => {
      let data = '';
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => {
        try {
          resolve(JSON.parse(data) as T);
        } catch {
          resolve(null);
        }
      });
    });
    req.on('error', () => resolve(null));
    req.on('timeout', () => { req.destroy(); resolve(null); });
  });
}
