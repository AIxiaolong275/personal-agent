import type { LlmClient, LlmGenerateRequest, LlmGenerateResponse } from '../types.js';

export interface OpenAICompatibleLlmOptions {
  baseUrl: string;
  apiKey: string;
  model: string;
  headers?: Record<string, string>;
  timeoutMs?: number;
}

export class OpenAICompatibleLlmClient implements LlmClient {
  private readonly endpoint: string;
  private readonly apiKey: string;
  private readonly model: string;
  private readonly extraHeaders: Record<string, string>;
  private readonly timeoutMs: number;

  constructor(options: OpenAICompatibleLlmOptions) {
    const base = options.baseUrl.replace(/\/+$/, '');
    this.endpoint = base.endsWith('/chat/completions') ? base : `${base}/chat/completions`;
    this.apiKey = options.apiKey;
    this.model = options.model;
    this.extraHeaders = options.headers ?? {};
    this.timeoutMs = options.timeoutMs ?? 90_000;
  }

  public async generate(request: LlmGenerateRequest): Promise<LlmGenerateResponse> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(new Error('LLM request timed out')), this.timeoutMs);
    const onOuterAbort = () => controller.abort(request.signal?.reason);
    if (request.signal) {
      if (request.signal.aborted) {
        clearTimeout(timeout);
        throw new Error('LLM request aborted');
      }
      request.signal.addEventListener('abort', onOuterAbort, { once: true });
    }

    try {
      const body: Record<string, unknown> = {
        model: this.model,
        messages: request.messages,
        temperature: request.temperature ?? 0.1,
      };
      if (typeof request.maxTokens === 'number') body.max_tokens = request.maxTokens;
      if (request.jsonMode) body.response_format = { type: 'json_object' };

      const res = await fetch(this.endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.apiKey}`,
          ...this.extraHeaders,
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        throw new Error(`LLM HTTP ${res.status}: ${errText.slice(0, 300)}`);
      }

      const data = (await res.json()) as {
        model?: string;
        choices?: Array<{
          finish_reason?: string | null;
          message?: { content?: string | null };
        }>;
        usage?: {
          prompt_tokens?: number;
          completion_tokens?: number;
          prompt_cache_hit_tokens?: number;
          prompt_tokens_details?: { cached_tokens?: number };
        };
      };

      const text = data.choices?.[0]?.message?.content ?? '';
      const usage = data.usage ?? {};
      return {
        text,
        inputTokens: Number(usage.prompt_tokens ?? 0),
        outputTokens: Number(usage.completion_tokens ?? 0),
        cachedInputTokens: Number(
          usage.prompt_cache_hit_tokens ?? usage.prompt_tokens_details?.cached_tokens ?? 0,
        ),
        model: data.model ?? this.model,
      };
    } finally {
      clearTimeout(timeout);
      if (request.signal) {
        request.signal.removeEventListener('abort', onOuterAbort);
      }
    }
  }
}

/**
 * Safely parse JSON from an LLM response that may include markdown fences,
 * trailing commas, stray prose, or unescaped newlines inside strings.
 */
export function extractJsonObject<T>(raw: string): T {
  const trimmed = raw.trim();
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed);
  const candidate = fenced?.[1]?.trim() ?? trimmed;

  const tryParse = (s: string): T | null => {
    try {
      return JSON.parse(s) as T;
    } catch {
      return null;
    }
  };

  const direct = tryParse(candidate);
  if (direct !== null) return direct;

  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start !== -1 && end > start) {
    const slice = candidate.slice(start, end + 1);
    const sliced = tryParse(slice);
    if (sliced !== null) return sliced;

    // Repair common LLM JSON slips: trailing commas before } or ]
    const repaired = slice
      .replace(/,\s*([}\]])/g, '$1')
      .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
    const repParsed = tryParse(repaired);
    if (repParsed !== null) return repParsed;
  }

  throw new Error(`Failed to parse JSON from LLM output (len=${trimmed.length}): ${trimmed.slice(0, 260)}`);
}
