import type { MemoryEngine } from '@pa/memory-core';
import { readCostMeterSnapshot } from './cost-meter-reader.js';
import {
  deleteCredentialRef,
  getMaskedCredentialStatus,
  setCredentialRef,
} from './credentials-store.js';
import { estimateMemoryUsage } from './usage-estimator.js';
import { mergeRuntimePrefs, saveRuntimePrefs, type RuntimeMemoryPrefs } from './prefs.js';

export interface WebRouteHostOptions {
  engine: MemoryEngine;
  storageDir: string;
  getProviderId: () => string;
  getModelId: () => string;
  getEmbeddingInfo: () => string;
  getPrefs: () => RuntimeMemoryPrefs;
  setPrefs: (next: RuntimeMemoryPrefs) => void;
  hasLlmClient: () => boolean;
  onPrefsChanged?: (next: RuntimeMemoryPrefs) => void;
  onCredentialsChanged?: () => void;
  testEmbedding?: () => Promise<{ ok: boolean; message: string; dimensions?: number; latencyMs?: number }>;
  logger?: {
    info?: (msg: string) => void;
    warn?: (msg: string) => void;
  };
}

interface RouteBridge {
  registered: boolean;
  serve: ((routeName: string, req: any, res: any) => Promise<void> | void) | null;
}

const BRIDGE_KEY = '__dshPaMemoryRouteBridge';
const ROUTE_PATHS = ['overview', 'dossiers', 'dossier', 'units', 'turns', 'sessions', 'bio', 'search', 'action'] as const;

function getRouteBridge(): RouteBridge {
  const g = globalThis as Record<string, unknown>;
  if (!g[BRIDGE_KEY]) {
    g[BRIDGE_KEY] = { registered: false, serve: null } satisfies RouteBridge;
  }
  return g[BRIDGE_KEY] as RouteBridge;
}

function sendJson(res: any, status: number, body: unknown): void {
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  });
  res.end(JSON.stringify(body));
}

async function readJsonBody(req: any, maxBytes = 64_000): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > maxBytes) throw new Error('Payload too large');
    chunks.push(buf);
  }
  const text = Buffer.concat(chunks).toString('utf8').trim();
  if (!text) return {};
  const parsed = JSON.parse(text);
  return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
    ? (parsed as Record<string, unknown>)
    : {};
}

export function createWebRouteServer(opts: WebRouteHostOptions) {
  let dreamBusy = false;

  const buildCredentialsStatus = (prefs: RuntimeMemoryPrefs) => ({
    embedding: getMaskedCredentialStatus(prefs.embeddingApiKeyEnv || 'SILICONFLOW_API_KEY'),
    dreaming: getMaskedCredentialStatus(prefs.dreamingApiKeyEnv || 'PA_MEMORY_DREAMING_API_KEY'),
  });

  return async (routeName: string, req: any, res: any): Promise<void> => {
    try {
      const url = new URL(req.url || '/', 'http://dsh.invalid');

      if (routeName === 'overview') {
        if (req.method !== 'GET') return sendJson(res, 405, { ok: false, error: 'Method not allowed' });
        const st = opts.engine.getStatus();
        const prefs = opts.getPrefs();
        const costMeter = readCostMeterSnapshot();
        const providerId = opts.getProviderId();
        const modelId = opts.getModelId();
        const hotSample = opts.engine.getHotContext({ sessionId: '__preview__' });
        const usageEstimate = estimateMemoryUsage(
          st.usage,
          { providerId, modelId, costMeter, now: new Date() },
          prefs,
        );
        return sendJson(res, 200, {
          ok: true,
          storageDir: opts.storageDir,
          activeProvider: providerId,
          activeModel: modelId,
          counts: st.counts,
          lastDreamAt: st.lastDreamAt,
          embeddingProvider: opts.getEmbeddingInfo(),
          hotContextChars: hotSample.length,
          dreamBusy,
          hasLlmClient: opts.hasLlmClient(),
          costMeterInstalled: Boolean(costMeter),
          usageEstimate,
          prefs,
          credentials: buildCredentialsStatus(prefs),
          privacyStatus: {
            tombstoneEnabled: true,
            piiAutoRedaction: false,
            note: '永久遗忘墓碑已启用；自动脱敏与隐私分级按计划在下一阶段补齐。',
          },
        });
      }

      if (routeName === 'dossiers') {
        if (req.method !== 'GET') return sendJson(res, 405, { ok: false, error: 'Method not allowed' });
        const list = opts.engine.db.listDossiers(100).map((d) => ({
          id: d.id,
          slug: d.slug,
          title: d.title,
          version: d.version,
          aliases: d.aliases,
          currentState: d.currentState,
          metricLocksCount: d.metricLocks.length,
          timelineCount: d.timeline.length,
          openGapsCount: d.openGaps.length,
          situationTriggers: d.situationTriggers,
          updatedAt: d.updatedAt,
        }));
        return sendJson(res, 200, { ok: true, items: list });
      }

      if (routeName === 'dossier') {
        if (req.method !== 'GET') return sendJson(res, 405, { ok: false, error: 'Method not allowed' });
        const id = (url.searchParams.get('id') ?? '').trim();
        if (!id) return sendJson(res, 400, { ok: false, error: 'Missing id' });
        const d = opts.engine.db.getDossier(id);
        if (!d) return sendJson(res, 404, { ok: false, error: 'Not found' });
        const links = opts.engine.db.getLinkedDossiers(d.id).map((l) => ({
          slug: l.dossier.slug,
          title: l.dossier.title,
          relation: l.relation,
          direction: l.direction,
        }));
        return sendJson(res, 200, { ok: true, dossier: d, links });
      }

      if (routeName === 'units') {
        if (req.method !== 'GET') return sendJson(res, 405, { ok: false, error: 'Method not allowed' });
        const tag = (url.searchParams.get('tag') ?? '').trim();
        const q = (url.searchParams.get('q') ?? '').trim().toLowerCase();
        const limit = Math.min(200, Math.max(10, Number(url.searchParams.get('limit') ?? 100) || 100));
        let rows = opts.engine.db.listMemoryUnits({ limit: 400 });
        if (tag && tag !== 'ALL') rows = rows.filter((u) => u.tag === tag);
        if (q) rows = rows.filter((u) => u.content.toLowerCase().includes(q) || u.sessionId.toLowerCase().includes(q));
        const total = rows.length;
        return sendJson(res, 200, {
          ok: true,
          total,
          items: rows.slice(0, limit).map((u) => ({
            id: u.id,
            sessionId: u.sessionId,
            turnRefs: u.turnRefs,
            tag: u.tag,
            speaker: u.speaker,
            epistemicStatus: u.epistemicStatus,
            content: u.content,
            chatTime: u.chatTime,
            eventTime: u.eventTime,
          })),
        });
      }

      if (routeName === 'turns') {
        if (req.method !== 'GET') return sendJson(res, 405, { ok: false, error: 'Method not allowed' });
        const sid = (url.searchParams.get('session_id') ?? '').trim();
        if (!sid) return sendJson(res, 400, { ok: false, error: 'Missing session_id' });
        const start = Math.max(0, Number(url.searchParams.get('start_turn') ?? 0) || 0);
        const end = Math.min(start + 9, Math.max(start, Number(url.searchParams.get('end_turn') ?? start + 4) || start + 4));
        const resTool = opts.engine.memoryReadTurns({ session_id: sid, start_turn: start, end_turn: end });
        return sendJson(res, 200, { ok: true, sessionId: sid, start, end, text: resTool.text, truncated: Boolean(resTool.truncated) });
      }

      if (routeName === 'sessions') {
        if (req.method !== 'GET') return sendJson(res, 405, { ok: false, error: 'Method not allowed' });
        const sessions = opts.engine.db.listSessions(150);
        const unitCountStmt = opts.engine.db.db.prepare(
          `SELECT session_id, COUNT(*) AS c FROM memory_units WHERE epistemic_status != 'retracted' GROUP BY session_id`,
        );
        const turnCountStmt = opts.engine.db.db.prepare(
          `SELECT session_id, COUNT(*) AS c FROM raw_turns GROUP BY session_id`,
        );
        const unitMap = new Map<string, number>();
        for (const r of unitCountStmt.all() as Array<{ session_id: string; c: number }>) unitMap.set(r.session_id, Number(r.c));
        const turnMap = new Map<string, number>();
        for (const r of turnCountStmt.all() as Array<{ session_id: string; c: number }>) turnMap.set(r.session_id, Number(r.c));

        return sendJson(res, 200, {
          ok: true,
          items: sessions.map((s) => ({
            id: s.id,
            title: s.title,
            source: s.source,
            workspacePath: s.workspacePath,
            createdAt: s.createdAt,
            updatedAt: s.updatedAt,
            distilledAt: s.distilledAt,
            noiseSkipped: s.noiseSkipped,
            rawTurns: turnMap.get(s.id) ?? 0,
            memoryUnits: unitMap.get(s.id) ?? 0,
          })),
        });
      }

      if (routeName === 'bio') {
        if (req.method !== 'GET') return sendJson(res, 405, { ok: false, error: 'Method not allowed' });
        return sendJson(res, 200, {
          ok: true,
          bioItems: opts.engine.db.listActiveBioItems(),
          tombstones: opts.engine.db.listTombstones(),
          seeds: opts.engine.db.listSeeds(100),
        });
      }

      if (routeName === 'search') {
        if (req.method !== 'GET') return sendJson(res, 405, { ok: false, error: 'Method not allowed' });
        const q = (url.searchParams.get('q') ?? '').trim();
        if (!q) return sendJson(res, 200, { ok: true, text: '', count: 0 });
        const r = await opts.engine.memorySearch({ query: q });
        return sendJson(res, 200, { ok: true, text: r.text, truncated: Boolean(r.truncated), count: r.meta?.count ?? 0 });
      }

      if (routeName === 'action') {
        if (req.method !== 'POST') return sendJson(res, 405, { ok: false, error: 'Method not allowed' });
        const body = await readJsonBody(req);
        const action = String(body.action ?? '');

        if (action === 'refresh') {
          opts.engine.mirror?.syncAll(opts.engine.db);
          opts.engine.invalidateHotContextCache();
          return sendJson(res, 200, { ok: true, message: '已刷新 Markdown 白盒镜像并清空热上下文缓存。' });
        }

        if (action === 'dream') {
          if (dreamBusy) return sendJson(res, 409, { ok: false, error: 'Dreaming 正在后台运行中，请稍候。' });
          if (!opts.hasLlmClient()) {
            return sendJson(res, 400, { ok: false, error: '未检测到可用模型客户端，请先在 DSH 或下方配置独立模型。' });
          }
          dreamBusy = true;
          try {
            const r = await opts.engine.dream({ forceConsolidate: body.force === true });
            return sendJson(res, 200, {
              ok: true,
              report: r,
              message: `整理完成：检查 ${r.sessionsInspected} 会话（跳过噪音 ${r.sessionsSkippedNoise}，提炼 ${r.sessionsDistilled}），新增单元 ${r.unitsAccepted}，失败分块 ${r.chunksFailed}。`,
            });
          } finally {
            dreamBusy = false;
          }
        }

        if (action === 'forget') {
          const pattern = String(body.pattern ?? '').trim();
          if (!pattern) return sendJson(res, 400, { ok: false, error: '请输入要彻底遗忘的关键词。' });
          const resTool = opts.engine.memoryBio({ action: 'forget', content: pattern, target: pattern });
          return sendJson(res, 200, { ok: true, message: resTool.text });
        }

        if (action === 'bio_save') {
          const content = String(body.content ?? '').trim();
          if (!content) return sendJson(res, 400, { ok: false, error: '内容不能为空。' });
          const resTool = opts.engine.memoryBio({ action: 'save', content });
          return sendJson(res, 200, { ok: true, message: resTool.text });
        }

        if (action === 'bio_delete') {
          const id = String(body.id ?? '').trim();
          if (!id) return sendJson(res, 400, { ok: false, error: 'Missing id' });
          opts.engine.db.deleteBioItem(id, new Date().toISOString());
          opts.engine.mirror?.syncAll(opts.engine.db);
          opts.engine.invalidateHotContextCache();
          return sendJson(res, 200, { ok: true, message: '已移除该条显式记忆。' });
        }

        if (action === 'update_prefs') {
          const patch = (body.prefs && typeof body.prefs === 'object' ? body.prefs : body) as Record<string, unknown>;
          const next = mergeRuntimePrefs(opts.getPrefs(), patch);
          saveRuntimePrefs(opts.storageDir, next);
          opts.setPrefs(next);
          opts.onPrefsChanged?.(next);
          return sendJson(res, 200, {
            ok: true,
            prefs: next,
            credentials: buildCredentialsStatus(next),
            message: '设置已保存并立即生效。',
          });
        }

        if (action === 'save_key') {
          const envName = String(body.envName ?? '').trim();
          const secret = String(body.secret ?? '');
          setCredentialRef(envName, secret);
          opts.onCredentialsChanged?.();
          const prefs = opts.getPrefs();
          return sendJson(res, 200, {
            ok: true,
            credentials: buildCredentialsStatus(prefs),
            message: `密钥已安全写入 DSH 凭据库（${envName}），页面不保留明文。`,
          });
        }

        if (action === 'delete_key') {
          const envName = String(body.envName ?? '').trim();
          deleteCredentialRef(envName);
          opts.onCredentialsChanged?.();
          const prefs = opts.getPrefs();
          return sendJson(res, 200, {
            ok: true,
            credentials: buildCredentialsStatus(prefs),
            message: `已从 DSH 凭据库移除 ${envName}。`,
          });
        }

        if (action === 'test_embedding') {
          if (!opts.testEmbedding) {
            return sendJson(res, 400, { ok: false, error: '当前环境未提供 Embedding 测试能力。' });
          }
          const result = await opts.testEmbedding();
          if (!result.ok) return sendJson(res, 400, result);
          return sendJson(res, 200, result);
        }

        return sendJson(res, 400, { ok: false, error: `未知操作: ${action}` });
      }

      return sendJson(res, 404, { ok: false, error: 'Not found' });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      opts.logger?.warn?.(`[dsh-pa-memory] web route "${routeName}" error: ${msg}`);
      return sendJson(res, 500, { ok: false, error: msg });
    }
  };
}

export function mountWebRoutes(ctx: any, opts: WebRouteHostOptions): () => void {
  const bridge = getRouteBridge();
  const server = createWebRouteServer(opts);
  bridge.serve = server;

  const registerOn = (webCtx: any) => {
    if (bridge.registered) {
      opts.logger?.info?.('[dsh-pa-memory] web routes rebound to active instance');
      return;
    }
    try {
      const ws = webCtx?.webServer;
      if (!ws || typeof ws.register !== 'function') return;
      for (const pathName of ROUTE_PATHS) {
        ws.register({
          kind: 'exact',
          path: `/pa-memory/${pathName}`,
          handler: (req: any, res: any) => {
            if (!bridge.serve) {
              sendJson(res, 503, { ok: false, error: '记忆插件当前未启用' });
              return;
            }
            return bridge.serve(pathName, req, res);
          },
        });
      }
      bridge.registered = true;
      opts.logger?.info?.('[dsh-pa-memory] same-origin routes registered (/pa-memory/*)');
    } catch (err) {
      opts.logger?.warn?.(`[dsh-pa-memory] webServer registration failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  try {
    if (typeof ctx.inject === 'function') {
      ctx.inject(['webServer'], registerOn);
    } else {
      registerOn(ctx);
    }
  } catch (err) {
    opts.logger?.warn?.(`[dsh-pa-memory] webServer inject failed: ${err instanceof Error ? err.message : String(err)}`);
  }

  return () => {
    if (bridge.serve === server) bridge.serve = null;
  };
}
