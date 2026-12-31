import { join } from 'node:path';
import {
  MemoryEngine,
  NullEmbeddingProvider,
  OpenAICompatibleEmbeddingProvider,
  OpenAICompatibleLlmClient,
  type EmbeddingProvider,
  type LlmClient,
} from '@pa/memory-core';
import { Config, configToDefaultPrefs, resolvePluginConfig, type PluginRawConfig } from './config.js';
import { readCostMeterSnapshot, readHostDefaultModel } from './cost-meter-reader.js';
import { resolveCredentialSecret } from './credentials-store.js';
import { DshLlmAdapter, type DshLlmServiceLike } from './dsh-llm-adapter.js';
import { loadRuntimePrefs, type RuntimeMemoryPrefs } from './prefs.js';
import { estimateMemoryUsage } from './usage-estimator.js';
import { mountWebRoutes } from './web-routes.js';

export const name = 'dsh-pa-memory';
export { Config };

/** Optional Cordis services are dynamically injected inside apply() so host differences never crash load. */
export const inject: string[] = [];

const HOT_CONTEXT_SECTION_NAME = 'dsh-pa-memory/hot-context';
/** Place near persona (0), well after language enforcement (-1000000) and before long tool guides (1000+). */
const HOT_CONTEXT_SECTION_ORDER = 50;

export interface CordisContextLike {
  logger?: {
    info?: (msg: string) => void;
    warn?: (msg: string) => void;
    error?: (msg: string) => void;
  };
  effect?: (factory: () => void | (() => void), label?: string) => void;
  inject?: (services: string[], callback: (scope: CordisContextLike) => void) => void;
  on?: (event: string, listener: (...args: any[]) => any, global?: boolean) => (() => void) | void;
  systemPrompt?: {
    section?: (spec: {
      name: string;
      order: number;
      interpolate?: boolean;
      text: (context?: any) => string;
    }) => (() => void) | void;
  };
  tools?: {
    register?: (tool: any) => (() => void) | void;
  };
  commands?: {
    register?: (cmd: {
      name: string;
      description: string;
      input?: { hint?: string };
      handler: (invocation: any) => Promise<{ kind: 'success' | 'error'; text: string }> | { kind: 'success' | 'error'; text: string };
    }) => (() => void) | void;
  };
  llm?: DshLlmServiceLike;
  workingDirectory?: {
    get?: () => string | undefined;
    current?: string;
  };
}

function isSubagentSession(session: any): boolean {
  if (!session) return false;
  const header = session.header ?? {};
  return Boolean(
    header.parentSessionId ||
      header.parentId ||
      header.isSubagent === true ||
      header.kind === 'subagent' ||
      session.isSubagent === true,
  );
}

function extractTextBlocks(content: unknown): string {
  if (typeof content === 'string') return content.trim();
  if (!Array.isArray(content)) return '';
  const parts: string[] = [];
  for (const block of content) {
    if (!block || typeof block !== 'object') continue;
    const b = block as Record<string, unknown>;
    // Explicitly skip thinking/reasoning blocks so private CoT never pollutes memory
    if (b.type === 'thinking' || b.type === 'reasoning') continue;
    if (b.type === 'text' && typeof b.text === 'string' && b.text.trim()) {
      parts.push(b.text.trim());
    }
  }
  return parts.join('\n').trim();
}

function resolveSessionWorkspace(
  session: any,
  workingDirectoryRef?: CordisContextLike['workingDirectory'],
): string | undefined {
  const fromSession =
    session?.header?.workspacePath ??
    session?.header?.cwd ??
    session?.workspacePath ??
    session?.cwd;
  if (typeof fromSession === 'string' && fromSession.trim()) return fromSession.trim();
  const fromService =
    typeof workingDirectoryRef?.get === 'function'
      ? workingDirectoryRef.get()
      : workingDirectoryRef?.current;
  return typeof fromService === 'string' && fromService.trim() ? fromService.trim() : undefined;
}

function buildEmbeddingProviderFromPrefs(prefs: RuntimeMemoryPrefs): EmbeddingProvider {
  if (prefs.embeddingPreset === 'none') return new NullEmbeddingProvider();
  const baseUrl =
    prefs.embeddingPreset === 'siliconflow_free'
      ? prefs.embeddingBaseUrl || 'https://api.siliconflow.cn/v1'
      : prefs.embeddingBaseUrl;
  const model =
    prefs.embeddingPreset === 'siliconflow_free'
      ? prefs.embeddingModel || 'BAAI/bge-m3'
      : prefs.embeddingModel;
  if (!baseUrl || !model) return new NullEmbeddingProvider();
  const envName = prefs.embeddingApiKeyEnv || 'SILICONFLOW_API_KEY';
  const apiKey = resolveCredentialSecret(envName);
  if (!apiKey) return new NullEmbeddingProvider();
  return new OpenAICompatibleEmbeddingProvider({
    baseUrl,
    apiKey,
    model,
    dimensions: prefs.embeddingDimensions,
  });
}

export function createPluginTools(engine: MemoryEngine): any[] {
  const makeTextOutput = () => ({
    schema: { type: 'string' },
    render: (_args: unknown, value: string) => [{ type: 'text', text: value }],
  });

  return [
    {
      name: 'memory_search',
      description:
        '按自然语言意图检索长期记忆（带归因标签 U/A、绝对与相对时间、真实 [session:turn] 坐标，以及活态档案与原文片段）。涉及过往经历、决定、偏好、数字口径、项目演进，或遇到类似社区/合作/比赛评估情景时先调用；通用知识或上下文足够时不要调用。',
      parameters: {
        type: 'object',
        properties: {
          query: {
            type: 'string',
            description: '自然语言查询意图，可包含主题、人物、时间线索或想核实的细节。',
          },
        },
        required: ['query'],
        additionalProperties: false,
      },
      output: makeTextOutput(),
      async execute(args: { query: string }, exec?: { signal?: AbortSignal; sessionId?: string; session?: { id?: string } }) {
        const excludeSessionId = exec?.session?.id ?? exec?.sessionId;
        const res = await engine.memorySearch({ query: args.query, excludeSessionId }, exec?.signal);
        return res.text;
      },
    },
    {
      name: 'memory_open',
      description: '展开查看某份活态专题档案的当前定稿、硬口径锁、演进时间线与已知空白。',
      parameters: {
        type: 'object',
        properties: {
          dossier_id: {
            type: 'string',
            description: '档案 slug 或 ID（可从热上下文目录或 memory_search 返回的 d:<slug> 获取）。',
          },
          section: {
            type: 'string',
            enum: ['all', 'current', 'metrics', 'timeline', 'gaps'],
            description: '可选：只看某个分段，默认 all。',
          },
        },
        required: ['dossier_id'],
        additionalProperties: false,
      },
      output: makeTextOutput(),
      execute(args: { dossier_id: string; section?: 'all' | 'current' | 'metrics' | 'timeline' | 'gaps' }) {
        return engine.memoryOpen(args).text;
      },
    },
    {
      name: 'memory_read_turns',
      description: '按精确会话 ID 与起止轮次直读逐字原始对话（单次硬上限 10 轮 / 3200 字，自动给出 next_start_turn）。',
      parameters: {
        type: 'object',
        properties: {
          session_id: {
            type: 'string',
            description: '会话 ID（来自 memory_search 的 s:<session_id>:t<N>）。',
          },
          start_turn: {
            type: 'number',
            description: '起始轮次索引（从 0 开始）。',
          },
          end_turn: {
            type: 'number',
            description: '可选：结束轮次索引（最多不超过 start_turn + 9）。',
          },
        },
        required: ['session_id', 'start_turn'],
        additionalProperties: false,
      },
      output: makeTextOutput(),
      execute(args: { session_id: string; start_turn: number; end_turn?: number }) {
        return engine.memoryReadTurns(args).text;
      },
    },
    {
      name: 'memory_bio',
      description:
        '显式长期记忆管理（save / update / forget）。【硬性禁止】严禁在日常聊天、事实陈述、情绪吐槽或普通讨论中主动调用；仅在用户明确要求“记住/修改记忆/忘掉”时调用。forget 会写入永久防复活墓碑并全链路打码清除。',
      parameters: {
        type: 'object',
        properties: {
          action: {
            type: 'string',
            enum: ['save', 'update', 'forget'],
            description: '操作类型：save 保存新规则，update 修改旧条目，forget 永久遗忘并写墓碑。',
          },
          content: {
            type: 'string',
            description: '要保存/更新/遗忘的自然语言内容。',
          },
          target: {
            type: 'string',
            description: '可选：update 或 forget 时用于精确定位旧条目的关键词或 ID。',
          },
        },
        required: ['action', 'content'],
        additionalProperties: false,
      },
      output: makeTextOutput(),
      execute(args: { action: 'save' | 'update' | 'forget'; content: string; target?: string }) {
        return engine.memoryBio(args).text;
      },
    },
  ];
}

export function apply(ctx: CordisContextLike, rawConfig?: PluginRawConfig): void {
  const cfg = resolvePluginConfig(rawConfig);
  if (!cfg.enabled) {
    ctx.logger?.info?.('[dsh-pa-memory] disabled by config');
    return;
  }

  let runtimePrefs: RuntimeMemoryPrefs = loadRuntimePrefs(cfg.storageDir, configToDefaultPrefs(cfg));
  let activeEmbedding: EmbeddingProvider = buildEmbeddingProviderFromPrefs(runtimePrefs);

  const refreshEmbedding = () => {
    activeEmbedding = buildEmbeddingProviderFromPrefs(runtimePrefs);
  };

  const describeEmbedding = (): string => {
    if (runtimePrefs.embeddingPreset === 'none') return '关闭（仅 FTS5 全文检索）';
    const envName = runtimePrefs.embeddingApiKeyEnv || 'SILICONFLOW_API_KEY';
    if (!resolveCredentialSecret(envName)) return `未填密钥（${envName}），暂退回 FTS5`;
    const model = runtimePrefs.embeddingModel || 'BAAI/bge-m3';
    return `${model}（已就绪）`;
  };

  const dynamicEmbedding: EmbeddingProvider = {
    get id() {
      return activeEmbedding.id;
    },
    get dimensions() {
      return activeEmbedding.dimensions;
    },
    embed(texts, signal) {
      return activeEmbedding.embed(texts, signal);
    },
  };

  const resolveActiveModelInfo = () => {
    const host = readHostDefaultModel();
    const provider = cfg.dreamingProvider || host.provider || '';
    const model = runtimePrefs.dreamingModel || cfg.dreamingModel || host.model || 'deepseek-v4.1-flash';
    return { provider, model };
  };

  let hostLlmRef: DshLlmServiceLike | undefined;
  let hostWorkingDirRef: CordisContextLike['workingDirectory'];
  const resolveLlmClient = (): LlmClient | undefined => {
    const customBase = runtimePrefs.dreamingBaseUrl || cfg.dreamingBaseUrl;
    const customModel = runtimePrefs.dreamingModel || cfg.dreamingModel;
    const customKeyEnv = runtimePrefs.dreamingApiKeyEnv || cfg.dreamingApiKeyEnv;
    const customKey = customKeyEnv ? resolveCredentialSecret(customKeyEnv) : '';
    if (customBase && customModel && customKey) {
      return new OpenAICompatibleLlmClient({
        baseUrl: customBase,
        apiKey: customKey,
        model: customModel,
      });
    }
    if (hostLlmRef && (typeof hostLlmRef.stream === 'function' || typeof hostLlmRef.generate === 'function')) {
      return new DshLlmAdapter({
        llm: hostLlmRef,
        provider: cfg.dreamingProvider || undefined,
        model: cfg.dreamingModel || undefined,
        defaultPurpose: 'pa-memory-dreaming',
      });
    }
    return undefined;
  };

  // Lazy wrapper so engine always sees latest host ctx.llm once injected
  const dynamicLlm: LlmClient = {
    async generate(req) {
      const client = resolveLlmClient();
      if (!client) {
        throw new Error('No LLM client configured for pa-memory Dreaming (configure DSH model or dreamingBaseUrl/dreamingModel)');
      }
      return client.generate(req);
    },
  };

  const engine = new MemoryEngine({
    dbPath: join(cfg.storageDir, 'memory.db'),
    mirrorDir: join(cfg.storageDir, 'mirror'),
    llm: dynamicLlm,
    dreamingLlm: dynamicLlm,
    embedding: dynamicEmbedding,
    enableQueryDistill: runtimePrefs.enableQueryDistill,
    recentWindowDays: runtimePrefs.recentWindowDays,
    recentWindowMaxChars: runtimePrefs.recentWindowMaxChars,
    coreProfileMaxChars: runtimePrefs.coreProfileMaxChars,
  });

  const lifecycle = new AbortController();
  let idleTimer: ReturnType<typeof setTimeout> | undefined;
  let dreamInFlight = false;
  const seenEventKeys = new Map<string, Set<string>>();
  const disposers: Array<() => void> = [];

  const clearIdleTimer = () => {
    if (idleTimer !== undefined) {
      clearTimeout(idleTimer);
      idleTimer = undefined;
    }
  };

  const scheduleIdleDream = () => {
    if (!runtimePrefs.autoDreamEnabled || lifecycle.signal.aborted) return;
    if (!resolveLlmClient()) return;
    clearIdleTimer();
    const idleMs = Math.max(60_000, runtimePrefs.autoDreamIdleMinutes * 60_000);
    idleTimer = setTimeout(() => {
      idleTimer = undefined;
      if (dreamInFlight || lifecycle.signal.aborted) return;
      dreamInFlight = true;
      void engine
        .dream({ signal: lifecycle.signal })
        .then((r) => {
          ctx.logger?.info?.(
            `[dsh-pa-memory] dream done: distilled=${r.sessionsDistilled}, skippedNoise=${r.sessionsSkippedNoise}, accepted=${r.unitsAccepted}, downgraded=${r.unitsDowngraded}`,
          );
        })
        .catch((err) => {
          ctx.logger?.warn?.(`[dsh-pa-memory] dream failed: ${err instanceof Error ? err.message : String(err)}`);
        })
        .finally(() => {
          dreamInFlight = false;
        });
    }, idleMs);
  };

  const registerDisposer = (d: unknown) => {
    if (typeof d === 'function') disposers.push(d as () => void);
  };

  const cleanup = () => {
    lifecycle.abort();
    clearIdleTimer();
    for (const d of disposers.splice(0).reverse()) {
      try {
        d();
      } catch {
        // ignore teardown errors
      }
    }
    try {
      engine.close();
    } catch {
      // ignore close errors
    }
  };

  if (typeof ctx.effect === 'function') {
    ctx.effect(() => cleanup, 'dsh-pa-memory cleanup');
  }

  // 1. Optional LLM & workingDirectory bindings (never touch ctx.llm/ctx.workingDirectory directly on Cordis proxy)
  const bindLlm = (scope: CordisContextLike) => {
    const svc = scope.llm;
    if (svc) hostLlmRef = svc;
  };
  const bindWorkingDir = (scope: CordisContextLike) => {
    const svc = scope.workingDirectory;
    if (svc) hostWorkingDirRef = svc;
  };
  if (typeof ctx.inject === 'function') {
    ctx.inject(['llm'], bindLlm);
    ctx.inject(['workingDirectory'], bindWorkingDir);
  } else {
    bindLlm(ctx);
    bindWorkingDir(ctx);
  }

  // 2. System prompt hot-context injection (MUST set interpolate: false!)
  const mountPrompt = (scope: CordisContextLike) => {
    if (typeof scope.systemPrompt?.section !== 'function') return;
    try {
      const d = scope.systemPrompt.section({
        name: HOT_CONTEXT_SECTION_NAME,
        order: HOT_CONTEXT_SECTION_ORDER,
        interpolate: false,
        text: (context?: any) => {
          const session = context?.session;
          if (isSubagentSession(session)) return '';
          const sid = typeof session?.id === 'string' ? session.id : undefined;
          const ws = resolveSessionWorkspace(session, hostWorkingDirRef);
          return engine.getHotContext({ sessionId: sid, workspacePath: ws });
        },
      });
      registerDisposer(d);
    } catch (err) {
      ctx.logger?.warn?.(`[dsh-pa-memory] mountPrompt failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  };
  if (typeof ctx.inject === 'function') {
    ctx.inject(['systemPrompt'], mountPrompt);
  } else {
    mountPrompt(ctx);
  }

  // 3. Register the 4 minimal tools synchronously with pure JSON Schema (never use unhandled async import inside inject)
  const mountTools = (scope: CordisContextLike) => {
    if (typeof scope.tools?.register !== 'function') return;
    const defs = createPluginTools(engine);
    for (const spec of defs) {
      try {
        const d = scope.tools.register(spec);
        registerDisposer(d);
      } catch (err) {
        ctx.logger?.warn?.(`[dsh-pa-memory] register tool "${spec.name}" failed: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
  };
  if (typeof ctx.inject === 'function') {
    ctx.inject(['tools'], mountTools);
  } else {
    mountTools(ctx);
  }

  // 4. Passive append-only Layer 0 recording via session events (0 LLM calls during chat)
  if (typeof ctx.on === 'function') {
    const offEvent = ctx.on(
      'session/event',
      (session: any, event: any) => {
        if (!session || !event || lifecycle.signal.aborted) return;
        if (isSubagentSession(session)) return;

        const sid = typeof session.id === 'string' ? session.id : '';
        if (!sid) return;

        const eventType = String(event.type ?? '');
        const data = event.data ?? {};

        if (eventType === 'user/message') {
          if (data.source?.kind !== 'user') return;
          const text = extractTextBlocks(data.content ?? data.message?.content);
          if (!text) return;
          const key = `u:${data.id ?? event.seq ?? text.slice(0, 40)}`;
          let set = seenEventKeys.get(sid);
          if (!set) {
            set = new Set();
            seenEventKeys.set(sid, set);
          }
          if (set.has(key)) return;
          set.add(key);

          engine.recordTurn({
            sessionId: sid,
            sessionTitle: typeof session.header?.title === 'string' ? session.header.title : undefined,
            source: 'dsh',
            workspacePath: resolveSessionWorkspace(session, hostWorkingDirRef) ?? null,
            speaker: 'U',
            content: text,
            timestamp: typeof event.time === 'string' ? event.time : undefined,
          });
          return;
        }

        if (eventType === 'assistant/message') {
          const text = extractTextBlocks(data.content ?? data.message?.content);
          if (!text) return;
          const key = `a:${data.id ?? event.seq ?? text.slice(0, 40)}`;
          let set = seenEventKeys.get(sid);
          if (!set) {
            set = new Set();
            seenEventKeys.set(sid, set);
          }
          if (set.has(key)) return;
          set.add(key);

          engine.recordTurn({
            sessionId: sid,
            sessionTitle: typeof session.header?.title === 'string' ? session.header.title : undefined,
            source: 'dsh',
            workspacePath: resolveSessionWorkspace(session, hostWorkingDirRef) ?? null,
            speaker: 'A',
            content: text,
            timestamp: typeof event.time === 'string' ? event.time : undefined,
          });
          return;
        }

        if (eventType === 'turn/end' && data.reason?.kind === 'completed') {
          scheduleIdleDream();
        }
      },
      true,
    );
    registerDisposer(offEvent);

    const offDisposed = ctx.on('session/disposed', (session: any) => {
      if (session?.id) {
        seenEventKeys.delete(session.id);
        engine.invalidateHotContextCache(session.id);
      }
    });
    registerDisposer(offDisposed);
  }

  // 5. Slash command: /memory status | dream | search <q> | open <slug> | forget <pattern> | refresh
  const mountCommands = (scope: CordisContextLike) => {
    if (typeof scope.commands?.register !== 'function') return;
    const d = scope.commands.register({
      name: 'memory',
      description: 'Personal Agent 统一长期记忆管理（status | dream | search | open | forget | refresh）',
      input: { hint: 'status | dream | search <词> | open <slug> | forget <词> | refresh' },
      handler: async (invocation: any) => {
        const raw = String(invocation?.rawInput ?? '').trim();
        const [sub = 'status', ...rest] = raw.split(/\s+/);
        const arg = rest.join(' ').trim();

        if (sub === 'status') {
          const st = engine.getStatus();
          const { provider, model } = resolveActiveModelInfo();
          const costMeter = readCostMeterSnapshot();
          const est = estimateMemoryUsage(
            st.usage,
            { providerId: provider, modelId: model, costMeter, now: new Date() },
            runtimePrefs,
          );
          const costLine =
            est.effectiveMode === 'plan_quota'
              ? `~${est.estimatedCredits} Credits (${est.planName}${est.planMonthlyCredits > 0 ? `，占 ${est.planSharePct}%` : ''} | 折合官方 ${est.symbol}${est.estimatedOffPeak}~${est.estimatedPeak})`
              : `${est.symbol}${est.estimatedActive}（谷价 ${est.symbol}${est.estimatedOffPeak} / 峰价 ${est.symbol}${est.estimatedPeak}）`;
          return {
            kind: 'success',
            text:
              `[PA Memory]\n` +
              `- 存储路径: ${cfg.storageDir}\n` +
              `- 当前模型: ${provider ? `${provider} / ` : ''}${model}（${costMeter ? '已联动 dsh-cost-meter' : '内置参考价'}）\n` +
              `- 会话: ${st.counts.sessions} (待Dreaming: ${st.counts.pendingDreamSessions} | 噪音拦截: ${st.counts.noiseSkippedSessions})\n` +
              `- 原文轮次: ${st.counts.rawTurns} | 记忆单元: ${st.counts.memoryUnits} | 档案: ${st.counts.dossiers} | Bio: ${st.counts.bioItems} | 点子: ${st.counts.seeds} | 墓碑: ${st.counts.tombstones}\n` +
              `- 最近 Dreaming: ${st.lastDreamAt ?? '尚未运行'}\n` +
              `- Embedding: ${describeEmbedding()}\n` +
              `- 记忆模块调用: ${st.usage.llmCalls} 次 (in=${st.usage.inputTokens}, cached=${st.usage.cachedInputTokens}, out=${st.usage.outputTokens})\n` +
              `- 独立费用估算: ${costLine}`,
          };
        }

        if (sub === 'dream') {
          if (!resolveLlmClient()) {
            return { kind: 'error', text: '未检测到可用国模客户端，请先在 DSH 中配置模型或指定 dreamingBaseUrl/dreamingModel。' };
          }
          try {
            const r = await engine.dream({ forceConsolidate: arg === '--force' });
            return {
              kind: 'success',
              text:
                `Dreaming 完成：检查 ${r.sessionsInspected} 会话，跳过噪音 ${r.sessionsSkippedNoise}，提炼 ${r.sessionsDistilled}；` +
                `写入单元 ${r.unitsAccepted}（拦截 ${r.unitsRejected}，降级A@ ${r.unitsDowngraded}），点子 ${r.seedsAdded}，` +
                `过期计划降级 ${r.expiredPlans}，档案操作 ${r.dossierOpsApplied}。`,
            };
          } catch (err) {
            return { kind: 'error', text: `Dreaming 失败: ${err instanceof Error ? err.message : String(err)}` };
          }
        }

        if (sub === 'search') {
          if (!arg) return { kind: 'error', text: '用法: /memory search <关键词或问题>' };
          const res = await engine.memorySearch({ query: arg });
          return { kind: 'success', text: res.text };
        }

        if (sub === 'open') {
          if (!arg) return { kind: 'error', text: '用法: /memory open <dossier_slug>' };
          return { kind: 'success', text: engine.memoryOpen({ dossier_id: arg }).text };
        }

        if (sub === 'forget') {
          if (!arg) return { kind: 'error', text: '用法: /memory forget <要彻底遗忘的词或人物>' };
          return { kind: 'success', text: engine.memoryBio({ action: 'forget', content: arg, target: arg }).text };
        }

        if (sub === 'refresh') {
          engine.mirror?.syncAll(engine.db);
          engine.invalidateHotContextCache();
          return { kind: 'success', text: '已刷新 Markdown 镜像并清空热上下文缓存。' };
        }

        return { kind: 'error', text: `未知子命令: ${sub}（可用: status | dream | search | open | forget | refresh）` };
      },
    });
    registerDisposer(d);
  };
  if (typeof ctx.inject === 'function') {
    ctx.inject(['commands'], mountCommands);
  } else {
    mountCommands(ctx);
  }

  // 6. Same-origin HTTP API for the Memory Viewer Web UI panel (/pa-memory/*)
  const disposeRoutes = mountWebRoutes(ctx, {
    engine,
    storageDir: cfg.storageDir,
    getProviderId: () => resolveActiveModelInfo().provider,
    getModelId: () => resolveActiveModelInfo().model,
    getEmbeddingInfo: describeEmbedding,
    getPrefs: () => runtimePrefs,
    setPrefs: (next) => {
      runtimePrefs = next;
    },
    hasLlmClient: () => Boolean(resolveLlmClient()),
    onPrefsChanged: () => {
      refreshEmbedding();
      engine.invalidateHotContextCache();
      clearIdleTimer();
    },
    onCredentialsChanged: () => {
      refreshEmbedding();
    },
    testEmbedding: async () => {
      refreshEmbedding();
      if (activeEmbedding.id === 'none') {
        return { ok: false, message: '请先选择 Embedding 服务并填写保存 API Key。' };
      }
      const t0 = Date.now();
      try {
        const res = await activeEmbedding.embed(['长期记忆连通性测试']);
        const dim = res.vectors[0]?.length ?? 0;
        return {
          ok: dim > 0,
          dimensions: dim,
          latencyMs: Date.now() - t0,
          message: dim > 0 ? `连接成功！维度 ${dim}，耗时 ${Date.now() - t0}ms。` : '接口返回了空向量。',
        };
      } catch (err) {
        return { ok: false, message: `连接失败：${err instanceof Error ? err.message : String(err)}` };
      }
    },
    logger: ctx.logger,
  });
  registerDisposer(disposeRoutes);
}

export { resolvePluginConfig, resolveStorageDir } from './config.js';
export { DshLlmAdapter } from './dsh-llm-adapter.js';
export { estimateMemoryUsage, CHINA_OFFICIAL_RATES_CNY, PLAN_CREDIT_RATES, BUILTIN_OFFICIAL_RATES_CNY, BUILTIN_PLAN_CREDIT_RATES } from './usage-estimator.js';
