import type { LlmClient, LlmGenerateRequest, LlmGenerateResponse } from '@pa/memory-core';

export interface DshLlmServiceLike {
  stream?: (options: Record<string, unknown>) => AsyncIterable<unknown> | Promise<AsyncIterable<unknown>>;
  generate?: (options: Record<string, unknown>) => Promise<Record<string, unknown>>;
}

export interface DshLlmAdapterOptions {
  llm: DshLlmServiceLike;
  provider?: string;
  model?: string;
  defaultPurpose?: string;
}

/**
 * Adapts DSH 0.4.x `ctx.llm.stream` (preferred) or `ctx.llm.generate` into memory-core's `LlmClient`.
 * Works with any configured domestic model provider (DeepSeek, Qwen, Kimi, GLM, third-party token plans).
 */
export class DshLlmAdapter implements LlmClient {
  private readonly llm: DshLlmServiceLike;
  private readonly provider?: string;
  private readonly model?: string;
  private readonly defaultPurpose: string;

  constructor(options: DshLlmAdapterOptions) {
    this.llm = options.llm;
    this.provider = options.provider || undefined;
    this.model = options.model || undefined;
    this.defaultPurpose = options.defaultPurpose ?? 'pa-memory-dreaming';
  }

  public async generate(request: LlmGenerateRequest): Promise<LlmGenerateResponse> {
    const payload: Record<string, unknown> = {
      messages: request.messages.map((m) => ({
        role: m.role,
        content: [{ type: 'text', text: m.content }],
      })),
      purpose: request.purpose ?? this.defaultPurpose,
      ...(this.provider ? { provider: this.provider } : {}),
      ...(this.model ? { model: this.model } : {}),
      ...(typeof request.temperature === 'number' ? { temperature: request.temperature } : {}),
      ...(typeof request.maxTokens === 'number' ? { maxTokens: request.maxTokens } : {}),
      ...(request.signal ? { signal: request.signal } : {}),
    };

    if (typeof this.llm.stream === 'function') {
      const stream = await this.llm.stream(payload);
      let text = '';
      let inputTokens = 0;
      let outputTokens = 0;
      let cachedInputTokens = 0;

      for await (const rawChunk of stream) {
        if (!rawChunk || typeof rawChunk !== 'object') continue;
        const chunk = rawChunk as Record<string, unknown>;
        const type = String(chunk.type ?? '');
        if (type === 'text-delta' || type === 'text_delta') {
          if (typeof chunk.delta === 'string') text += chunk.delta;
          else if (typeof chunk.text === 'string') text += chunk.text;
        } else if (type === 'usage') {
          const u = (chunk.usage ?? chunk) as Record<string, unknown>;
          inputTokens = Number(u.inputTokens ?? u.prompt_tokens ?? inputTokens);
          outputTokens = Number(u.outputTokens ?? u.completion_tokens ?? outputTokens);
          cachedInputTokens = Number(u.cachedInputTokens ?? u.cacheReadTokens ?? u.prompt_cache_hit_tokens ?? cachedInputTokens);
        }
      }

      return { text, inputTokens, outputTokens, cachedInputTokens, model: this.model };
    }

    if (typeof this.llm.generate === 'function') {
      const res = await this.llm.generate(payload);
      const usage = (res.usage ?? {}) as Record<string, unknown>;
      return {
        text: typeof res.text === 'string' ? res.text : String(res.content ?? ''),
        inputTokens: Number(usage.inputTokens ?? usage.prompt_tokens ?? 0),
        outputTokens: Number(usage.outputTokens ?? usage.completion_tokens ?? 0),
        cachedInputTokens: Number(usage.cachedInputTokens ?? usage.prompt_cache_hit_tokens ?? 0),
        model: this.model,
      };
    }

    throw new Error('DSH ctx.llm provides neither stream() nor generate()');
  }
}
