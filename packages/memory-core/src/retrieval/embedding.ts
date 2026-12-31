import type { EmbeddingProvider } from '../types.js';

export class NullEmbeddingProvider implements EmbeddingProvider {
  public readonly id = 'none';
  public readonly dimensions = 0;

  public async embed(texts: string[]): Promise<{ vectors: Float32Array[]; tokens: number }> {
    return {
      vectors: texts.map(() => new Float32Array(0)),
      tokens: 0,
    };
  }
}

export interface OpenAICompatibleEmbeddingOptions {
  baseUrl: string;
  apiKey: string;
  model: string;
  dimensions?: number;
  timeoutMs?: number;
}

/**
 * Provider-agnostic OpenAI-compatible embedding client.
 * Works with domestic APIs (DashScope/Qwen, SiliconFlow, BGE endpoints) or local servers.
 */
export class OpenAICompatibleEmbeddingProvider implements EmbeddingProvider {
  public readonly id: string;
  public readonly dimensions: number;
  private readonly endpoint: string;
  private readonly apiKey: string;
  private readonly model: string;
  private readonly timeoutMs: number;

  constructor(options: OpenAICompatibleEmbeddingOptions) {
    const base = options.baseUrl.replace(/\/+$/, '');
    this.endpoint = base.endsWith('/embeddings') ? base : `${base}/embeddings`;
    this.apiKey = options.apiKey;
    this.model = options.model;
    this.dimensions = options.dimensions ?? 0;
    this.id = `openai-compat:${options.model}`;
    this.timeoutMs = options.timeoutMs ?? 30_000;
  }

  public async embed(texts: string[], signal?: AbortSignal): Promise<{ vectors: Float32Array[]; tokens: number }> {
    if (texts.length === 0) return { vectors: [], tokens: 0 };
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(new Error('Embedding request timed out')), this.timeoutMs);
    const onOuterAbort = () => controller.abort(signal?.reason);
    if (signal) signal.addEventListener('abort', onOuterAbort, { once: true });

    try {
      const body: Record<string, unknown> = { model: this.model, input: texts };
      if (this.dimensions > 0) body.dimensions = this.dimensions;

      const res = await fetch(this.endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        throw new Error(`Embedding HTTP ${res.status}: ${errText.slice(0, 200)}`);
      }

      const data = (await res.json()) as {
        data?: Array<{ index: number; embedding: number[] }>;
        usage?: { total_tokens?: number; prompt_tokens?: number };
      };

      const sorted = [...(data.data ?? [])].sort((a, b) => a.index - b.index);
      const vectors = sorted.map((item) => new Float32Array(item.embedding));
      const tokens = Number(data.usage?.total_tokens ?? data.usage?.prompt_tokens ?? 0);
      return { vectors, tokens };
    } finally {
      clearTimeout(timeout);
      if (signal) signal.removeEventListener('abort', onOuterAbort);
    }
  }
}
