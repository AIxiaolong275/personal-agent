import type { MemoryEngine, SessionSource } from '@pa/memory-core';

export const MCP_SERVER_NAME = 'pa-memory';
export const MCP_SERVER_VERSION = '0.2.1';
export const DEFAULT_PROTOCOL_VERSION = '2025-03-26';
export const SUPPORTED_PROTOCOL_VERSIONS = new Set(['2025-03-26', '2024-11-05']);

export interface JsonRpcRequest {
  jsonrpc: '2.0';
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
}

export interface JsonRpcResponse {
  jsonrpc: '2.0';
  id: string | number | null;
  result?: unknown;
  error?: {
    code: number;
    message: string;
    data?: unknown;
  };
}

export interface McpServerOptions {
  engine: MemoryEngine;
  storageDir: string;
  defaultSource?: SessionSource;
  defaultWorkspace?: string;
}

interface McpToolDefinition {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

const TOOL_DEFINITIONS: McpToolDefinition[] = [
  {
    name: 'memory_context',
    description:
      '获取当前长期协作记忆的热上下文基线（使用规则、核心画像、情景触发、Bio、档案目录、匹配工作区档案与近期原话窗口）。新会话涉及用户背景或项目时首轮调用一次；纯通用语法/数学问答不要调用。',
    inputSchema: {
      type: 'object',
      properties: {
        workspace_path: {
          type: 'string',
          description: '可选：当前工作区目录路径，用于自动命中相关活态档案。',
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'memory_search',
    description:
      '按自然语言意图检索长期记忆（带归因标签 U/A、绝对与相对时间、真实 [session:turn] 坐标，以及活态档案与原文片段，0 LLM 成本）。',
    inputSchema: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: '自然语言查询意图，可包含主题、人物、时间线索或想核实的细节。',
        },
        exclude_session_id: {
          type: 'string',
          description: '可选：排除指定会话的原文片段，防止搜到当前刚说的话。',
        },
      },
      required: ['query'],
      additionalProperties: false,
    },
  },
  {
    name: 'memory_open',
    description: '展开查看某份活态专题档案的当前定稿、硬口径锁、演进时间线与已知空白。',
    inputSchema: {
      type: 'object',
      properties: {
        dossier_id: {
          type: 'string',
          description: '档案 slug 或 ID（可从 memory_context 目录或 memory_search 返回的 d:<slug> 获取）。',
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
  },
  {
    name: 'memory_read_turns',
    description: '按精确会话 ID 与起止轮次直读逐字原始对话（单次硬上限 10 轮 / 3200 字，自动给出 next_start_turn）。',
    inputSchema: {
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
  },
  {
    name: 'memory_bio',
    description:
      '显式长期记忆管理（save / update / forget）。【硬性禁止】严禁在日常聊天、事实陈述、情绪吐槽或普通讨论中主动调用；仅在用户明确要求“记住/修改记忆/忘掉”时调用。forget 会写入永久防复活墓碑并全链路打码清除。',
    inputSchema: {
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
  },
  {
    name: 'memory_record',
    description:
      '将重要对话轮次追加写入底层原文库（Layer 0 raw_turns，0 LLM 成本，不直接写入 memory_units）。仅在用户要求记录或阶段性里程碑收尾时记录关键结论，不要倾倒命令报错/刷屏日志。',
    inputSchema: {
      type: 'object',
      properties: {
        session_id: {
          type: 'string',
          description: '会话 ID（例如 codex-20261231-refactor）。',
        },
        speaker: {
          type: 'string',
          enum: ['U', 'A'],
          description: '发言角色：U 表示用户，A 表示助手。',
        },
        content: {
          type: 'string',
          description: '要追加记录的纯文本内容（不含思考链）。',
        },
        session_title: {
          type: 'string',
          description: '可选：会话标题。',
        },
        workspace_path: {
          type: 'string',
          description: '可选：关联工作区路径。',
        },
        source: {
          type: 'string',
          enum: ['codex', 'claude_code', 'mcp', 'manual'],
          description: '可选：来源客户端标识。',
        },
      },
      required: ['session_id', 'speaker', 'content'],
      additionalProperties: false,
    },
  },
  {
    name: 'memory_status',
    description: '查看本地统一记忆库状态（会话、原文轮次、记忆单元、档案、Bio、点子、墓碑、存储路径、Embedding 与累计调用统计）。',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
  },
];

const SERVER_INSTRUCTIONS = [
  '这是用户本地统一的 Personal Agent 长期记忆服务（与 DSH Desktop 共享同一份 SQLite）。',
  '1. 当新会话涉及用户过往经历、项目、决定、偏好、数字口径时，首轮调用 memory_context（可传 workspace_path），后续按需用 memory_search -> memory_open -> memory_read_turns 查原文证据。',
  '2. 纯通用语法/数学问题且无需个人背景时，不要调用 memory_context 或 memory_search。',
  '3. 严禁主动调用 memory_bio：只有用户明确要求“记住 / 修改记忆 / 忘掉”时才允许调用。',
  '4. 严格区分 U@（用户原话）与 A@（PRIOR_ASSISTANT_OUTPUT，未确认输出）；尊重 [EXPIRED_PLAN]；结论直接清晰，避免“但这并不代表…”式防御套话。',
].join('\n');

const ALLOWED_RECORD_SOURCES = new Set<SessionSource>(['codex', 'claude_code', 'mcp', 'manual']);

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function asNonEmptyString(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const t = v.trim();
  return t.length > 0 ? t : null;
}

function asOptionalString(v: unknown): string | undefined {
  if (typeof v !== 'string') return undefined;
  const t = v.trim();
  return t.length > 0 ? t : undefined;
}

function textResult(text: string, isError = false): { content: Array<{ type: 'text'; text: string }>; isError?: boolean } {
  return isError
    ? { content: [{ type: 'text', text }], isError: true }
    : { content: [{ type: 'text', text }] };
}

export function createMcpServer(options: McpServerOptions) {
  const { engine, storageDir } = options;
  const defaultSource: SessionSource = options.defaultSource ?? 'mcp';
  const defaultWorkspace = options.defaultWorkspace;

  async function callTool(name: string, rawArgs: unknown): Promise<{ content: Array<{ type: 'text'; text: string }>; isError?: boolean }> {
    const args = isPlainObject(rawArgs) ? rawArgs : {};

    switch (name) {
      case 'memory_context': {
        const ws = asOptionalString(args.workspace_path) ?? defaultWorkspace;
        const text = engine.getHotContext({ workspacePath: ws });
        return textResult(text || '（当前暂无热上下文内容）');
      }

      case 'memory_search': {
        const query = asNonEmptyString(args.query);
        if (!query) return textResult('参数错误：query 必须为非空字符串。', true);
        const excludeSessionId = asOptionalString(args.exclude_session_id);
        const res = await engine.memorySearch({ query, excludeSessionId });
        return textResult(res.text);
      }

      case 'memory_open': {
        const dossierId = asNonEmptyString(args.dossier_id);
        if (!dossierId) return textResult('参数错误：dossier_id 必须为非空字符串。', true);
        const sec = asOptionalString(args.section);
        const allowed = ['all', 'current', 'metrics', 'timeline', 'gaps'] as const;
        if (sec && !(allowed as readonly string[]).includes(sec)) {
          return textResult(`参数错误：不支持的 section "${sec}"。`, true);
        }
        const res = engine.memoryOpen({
          dossier_id: dossierId,
          section: sec as (typeof allowed)[number] | undefined,
        });
        return textResult(res.text);
      }

      case 'memory_read_turns': {
        const sessionId = asNonEmptyString(args.session_id);
        if (!sessionId) return textResult('参数错误：session_id 必须为非空字符串。', true);
        if (typeof args.start_turn !== 'number' || !Number.isFinite(args.start_turn)) {
          return textResult('参数错误：start_turn 必须为数字。', true);
        }
        const endTurn =
          typeof args.end_turn === 'number' && Number.isFinite(args.end_turn) ? args.end_turn : undefined;
        const res = engine.memoryReadTurns({
          session_id: sessionId,
          start_turn: args.start_turn,
          end_turn: endTurn,
        });
        return textResult(res.text);
      }

      case 'memory_bio': {
        const action = asNonEmptyString(args.action);
        if (action !== 'save' && action !== 'update' && action !== 'forget') {
          return textResult('参数错误：action 必须为 save / update / forget。', true);
        }
        const content = asNonEmptyString(args.content);
        if (!content) return textResult('参数错误：content 必须为非空字符串。', true);
        const target = asOptionalString(args.target);
        const res = engine.memoryBio({ action, content, target });
        return textResult(res.text);
      }

      case 'memory_record': {
        const sessionId = asNonEmptyString(args.session_id);
        const speaker = asNonEmptyString(args.speaker);
        const content = asNonEmptyString(args.content);
        if (!sessionId || !content || (speaker !== 'U' && speaker !== 'A')) {
          return textResult('参数错误：需要 session_id、speaker（U/A）与非空 content。', true);
        }
        const reqSource = asOptionalString(args.source) as SessionSource | undefined;
        const source: SessionSource =
          reqSource && ALLOWED_RECORD_SOURCES.has(reqSource) ? reqSource : defaultSource;
        const sessionTitle = asOptionalString(args.session_title);
        const workspacePath = asOptionalString(args.workspace_path) ?? defaultWorkspace ?? null;

        engine.recordTurn({
          sessionId,
          sessionTitle,
          source,
          workspacePath,
          speaker,
          content,
        });
        const nextIdx = engine.db.getNextTurnIndex(sessionId) - 1;
        return textResult(`已追加写入原文库 [${sessionId}:t${Math.max(0, nextIdx)}]（source=${source}, speaker=${speaker}）。`);
      }

      case 'memory_status': {
        const st = engine.getStatus();
        const text = [
          '[PA Memory Status]',
          `- 存储路径: ${storageDir}`,
          `- 会话: ${st.counts.sessions}（待Dreaming: ${st.counts.pendingDreamSessions} | 噪音拦截: ${st.counts.noiseSkippedSessions}）`,
          `- 原文轮次: ${st.counts.rawTurns} | 记忆单元: ${st.counts.memoryUnits} | 档案: ${st.counts.dossiers} | Bio: ${st.counts.bioItems} | 点子: ${st.counts.seeds} | 墓碑: ${st.counts.tombstones}`,
          `- 最近 Dreaming: ${st.lastDreamAt ?? '尚未运行'}`,
          `- Embedding: ${st.embeddingProvider}`,
          `- 累计 LLM 调用: ${st.usage.llmCalls} (in=${st.usage.inputTokens}, cached=${st.usage.cachedInputTokens}, out=${st.usage.outputTokens})`,
        ].join('\n');
        return textResult(text);
      }

      default:
        throw Object.assign(new Error(`Unknown tool: ${name}`), { rpcCode: -32602 });
    }
  }

  async function handleJsonRpcMessage(msg: unknown): Promise<JsonRpcResponse | null> {
    if (!isPlainObject(msg) || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') {
      return {
        jsonrpc: '2.0',
        id: isPlainObject(msg) && (typeof msg.id === 'string' || typeof msg.id === 'number') ? msg.id : null,
        error: { code: -32600, message: 'Invalid Request' },
      };
    }

    const hasId = Object.prototype.hasOwnProperty.call(msg, 'id') && msg.id !== undefined;
    const id: string | number | null =
      typeof msg.id === 'string' || typeof msg.id === 'number' || msg.id === null ? msg.id : null;
    const params = isPlainObject(msg.params) ? msg.params : {};

    // Notifications produce no response
    if (!hasId || msg.method === 'notifications/initialized' || msg.method === 'notifications/cancelled') {
      return null;
    }

    try {
      switch (msg.method) {
        case 'initialize': {
          const requested = typeof params.protocolVersion === 'string' ? params.protocolVersion : '';
          const protocolVersion = SUPPORTED_PROTOCOL_VERSIONS.has(requested)
            ? requested
            : requested || DEFAULT_PROTOCOL_VERSION;
          return {
            jsonrpc: '2.0',
            id,
            result: {
              protocolVersion,
              capabilities: {
                tools: {},
                resources: {},
              },
              serverInfo: {
                name: MCP_SERVER_NAME,
                version: MCP_SERVER_VERSION,
              },
              instructions: SERVER_INSTRUCTIONS,
            },
          };
        }

        case 'ping':
          return { jsonrpc: '2.0', id, result: {} };

        case 'tools/list':
          return {
            jsonrpc: '2.0',
            id,
            result: { tools: TOOL_DEFINITIONS },
          };

        case 'tools/call': {
          const toolName = asNonEmptyString(params.name);
          if (!toolName) {
            return {
              jsonrpc: '2.0',
              id,
              error: { code: -32602, message: 'Missing tool name' },
            };
          }
          const result = await callTool(toolName, params.arguments);
          return { jsonrpc: '2.0', id, result };
        }

        case 'resources/list': {
          const dossiers = engine.db.listDossiers(100);
          const resources = [
            {
              uri: 'pa-memory://hot-context',
              name: 'Hot Context',
              description: '当前长期协作记忆的热上下文基线',
              mimeType: 'text/markdown',
            },
            ...dossiers.map((d) => ({
              uri: `pa-memory://dossier/${encodeURIComponent(d.slug)}`,
              name: d.title,
              description: `活态专题档案（v${d.version}）`,
              mimeType: 'text/markdown',
            })),
          ];
          return { jsonrpc: '2.0', id, result: { resources } };
        }

        case 'resources/read': {
          const uri = asNonEmptyString(params.uri);
          if (!uri) {
            return { jsonrpc: '2.0', id, error: { code: -32602, message: 'Missing resource uri' } };
          }
          if (uri === 'pa-memory://hot-context') {
            const text = engine.getHotContext({ workspacePath: defaultWorkspace });
            return {
              jsonrpc: '2.0',
              id,
              result: {
                contents: [{ uri, mimeType: 'text/markdown', text }],
              },
            };
          }
          if (uri.startsWith('pa-memory://dossier/')) {
            const slug = decodeURIComponent(uri.slice('pa-memory://dossier/'.length));
            const res = engine.memoryOpen({ dossier_id: slug, section: 'all' });
            return {
              jsonrpc: '2.0',
              id,
              result: {
                contents: [{ uri, mimeType: 'text/markdown', text: res.text }],
              },
            };
          }
          return { jsonrpc: '2.0', id, error: { code: -32002, message: `Resource not found: ${uri}` } };
        }

        default:
          return {
            jsonrpc: '2.0',
            id,
            error: { code: -32601, message: `Method not found: ${msg.method}` },
          };
      }
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'rpcCode' in err && typeof (err as { rpcCode: unknown }).rpcCode === 'number'
          ? (err as { rpcCode: number }).rpcCode
          : -32603;
      const message = err instanceof Error ? err.message : String(err);
      return {
        jsonrpc: '2.0',
        id,
        error: { code, message },
      };
    }
  }

  return { handleJsonRpcMessage };
}

/**
 * Dual-framing stdio transport supporting both standard MCP newline-delimited JSON
 * (used by Claude Code and Codex CLI) and LSP-style Content-Length headers.
 * Keeps stdout 100% pure JSON-RPC.
 */
export function createStdioTransport(
  input: NodeJS.ReadableStream,
  output: NodeJS.WritableStream,
  onMessage: (msg: unknown) => Promise<JsonRpcResponse | null>,
): { done: Promise<void> } {
  let buffer: Buffer = Buffer.alloc(0);
  let useContentLength = false;
  let queue: Promise<void> = Promise.resolve();
  let ended = false;
  let resolveDone!: () => void;
  const done = new Promise<void>((resolve) => {
    resolveDone = resolve;
  });

  const writeResponse = (resp: JsonRpcResponse) => {
    const json = JSON.stringify(resp);
    if (useContentLength) {
      const payload = Buffer.from(json, 'utf8');
      output.write(`Content-Length: ${payload.length}\r\n\r\n`);
      output.write(payload);
    } else {
      output.write(`${json}\n`);
    }
  };

  const enqueuePayload = (rawJson: string) => {
    queue = queue.then(async () => {
      let parsed: unknown;
      try {
        parsed = JSON.parse(rawJson);
      } catch {
        writeResponse({
          jsonrpc: '2.0',
          id: null,
          error: { code: -32700, message: 'Parse error' },
        });
        return;
      }
      try {
        const resp = await onMessage(parsed);
        if (resp !== null) writeResponse(resp);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        writeResponse({
          jsonrpc: '2.0',
          id: null,
          error: { code: -32603, message },
        });
      }
    });
  };

  const drainBuffer = () => {
    while (buffer.length > 0) {
      // Detect Content-Length header framing
      const headPreview = buffer.subarray(0, Math.min(buffer.length, 32)).toString('ascii');
      if (/^Content-Length:/i.test(headPreview)) {
        useContentLength = true;
        const crlfSep = buffer.indexOf('\r\n\r\n');
        const lfSep = crlfSep === -1 ? buffer.indexOf('\n\n') : -1;
        const sepIdx = crlfSep !== -1 ? crlfSep : lfSep;
        const sepLen = crlfSep !== -1 ? 4 : 2;
        if (sepIdx === -1) return;

        const headerText = buffer.subarray(0, sepIdx).toString('ascii');
        const m = /Content-Length:\s*(\d+)/i.exec(headerText);
        if (!m || !m[1]) {
          buffer = buffer.subarray(sepIdx + sepLen);
          enqueuePayload('{'); // triggers -32700 parse error cleanly
          continue;
        }
        const contentLen = Number(m[1]);
        const bodyStart = sepIdx + sepLen;
        if (buffer.length < bodyStart + contentLen) return;

        const body = buffer.subarray(bodyStart, bodyStart + contentLen).toString('utf8');
        buffer = buffer.subarray(bodyStart + contentLen);
        enqueuePayload(body);
        continue;
      }

      // Standard newline-delimited JSON
      const nlIdx = buffer.indexOf('\n');
      if (nlIdx === -1) return;
      const line = buffer.subarray(0, nlIdx).toString('utf8').replace(/\r$/, '').trim();
      buffer = buffer.subarray(nlIdx + 1);
      if (line.length > 0) enqueuePayload(line);
    }
  };

  input.on('data', (chunk: Buffer | string) => {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, 'utf8');
    buffer = Buffer.concat([buffer, buf]);
    drainBuffer();
  });

  input.on('end', () => {
    if (ended) return;
    ended = true;
    const leftover = buffer.toString('utf8').trim();
    buffer = Buffer.alloc(0);
    if (leftover && !/^Content-Length:/i.test(leftover)) {
      enqueuePayload(leftover);
    }
    void queue.finally(() => resolveDone());
  });

  input.on('error', () => {
    if (ended) return;
    ended = true;
    void queue.finally(() => resolveDone());
  });

  return { done };
}
