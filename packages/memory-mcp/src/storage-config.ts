import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import {
  NullEmbeddingProvider,
  OpenAICompatibleEmbeddingProvider,
  type EmbeddingProvider,
} from '@pa/memory-core';

export function getDshHomeDir(): string {
  return process.env.DSH_HOME || join(homedir(), '.dsh');
}

export function resolveMcpStorageDir(explicitDir?: string): string {
  const fromArg = (explicitDir ?? '').trim();
  if (fromArg) return fromArg;
  const fromEnv = (process.env.PA_MEMORY_DIR ?? '').trim();
  if (fromEnv) return fromEnv;
  return join(getDshHomeDir(), 'pa-memory');
}

function unquoteYamlScalar(raw: string): string {
  const t = raw.trim();
  if ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'"))) {
    return t.slice(1, -1).replace(/\\"/g, '"').replace(/\\\\/g, '\\');
  }
  return t;
}

/**
 * Safely read ONLY `refs:` entries from ~/.dsh/.credentials.yaml.
 * Never logs or exposes any secret values.
 */
function readCredentialSecret(envName: string, dshHome = getDshHomeDir()): string {
  const clean = (envName ?? '').trim();
  if (!clean) return '';
  const credPath = join(dshHome, '.credentials.yaml');
  if (existsSync(credPath)) {
    try {
      const raw = readFileSync(credPath, 'utf8');
      const lines = raw.split(/\r?\n/);
      let inRefs = false;
      for (const line of lines) {
        if (/^refs:\s*$/.test(line)) {
          inRefs = true;
          continue;
        }
        if (inRefs && /^\S/.test(line)) {
          break;
        }
        if (!inRefs) continue;
        const m = /^  ([A-Za-z0-9_-]+):\s*(.*)$/.exec(line);
        if (m && m[1] === clean) {
          const val = unquoteYamlScalar(m[2] ?? '');
          if (val) return val;
        }
      }
    } catch {
      // ignore read failure and fall back to process.env
    }
  }
  return (process.env[clean] ?? '').trim();
}

interface UiPrefsEmbeddingSlice {
  embeddingPreset?: string;
  embeddingBaseUrl?: string;
  embeddingModel?: string;
  embeddingApiKeyEnv?: string;
  embeddingDimensions?: number;
}

/**
 * Optional read-only embedding auto-discovery.
 * Priority: explicit env vars -> <storageDir>/ui-prefs.json -> NullEmbeddingProvider (FTS5 only).
 */
export function buildMcpEmbeddingProvider(
  storageDir: string,
  dshHome = getDshHomeDir(),
): EmbeddingProvider {
  let baseUrl = (process.env.PA_MEMORY_EMBEDDING_BASE_URL ?? '').trim();
  let model = (process.env.PA_MEMORY_EMBEDDING_MODEL ?? '').trim();
  let apiKeyEnv = (process.env.PA_MEMORY_EMBEDDING_API_KEY_ENV ?? '').trim();
  let dimensions = Number(process.env.PA_MEMORY_EMBEDDING_DIMENSIONS ?? 0) || 0;

  if (!baseUrl || !model) {
    const prefsPath = join(storageDir, 'ui-prefs.json');
    if (existsSync(prefsPath)) {
      try {
        const parsed = JSON.parse(readFileSync(prefsPath, 'utf8')) as UiPrefsEmbeddingSlice;
        if (parsed.embeddingPreset && parsed.embeddingPreset !== 'none') {
          if (!baseUrl) {
            baseUrl =
              parsed.embeddingPreset === 'siliconflow_free'
                ? (parsed.embeddingBaseUrl ?? '').trim() || 'https://api.siliconflow.cn/v1'
                : (parsed.embeddingBaseUrl ?? '').trim();
          }
          if (!model) {
            model =
              parsed.embeddingPreset === 'siliconflow_free'
                ? (parsed.embeddingModel ?? '').trim() || 'BAAI/bge-m3'
                : (parsed.embeddingModel ?? '').trim();
          }
          if (!apiKeyEnv) {
            apiKeyEnv = (parsed.embeddingApiKeyEnv ?? '').trim() || 'SILICONFLOW_API_KEY';
          }
          if (!dimensions && typeof parsed.embeddingDimensions === 'number' && Number.isFinite(parsed.embeddingDimensions)) {
            dimensions = Math.max(0, Math.floor(parsed.embeddingDimensions));
          }
        }
      } catch {
        // ignore invalid prefs json
      }
    }
  }

  if (!baseUrl || !model) {
    return new NullEmbeddingProvider();
  }

  const keyEnv = apiKeyEnv || 'SILICONFLOW_API_KEY';
  const apiKey = readCredentialSecret(keyEnv, dshHome);
  if (!apiKey) {
    return new NullEmbeddingProvider();
  }

  return new OpenAICompatibleEmbeddingProvider({
    baseUrl,
    apiKey,
    model,
    dimensions,
  });
}
