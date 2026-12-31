import { bigramJaccard } from '../retrieval/tokenizer.js';
import { extractJsonObject } from '../llm/client.js';
import { type MemoryDatabase, slugify } from '../storage/database.js';
import type { MarkdownMirror } from '../storage/markdown-mirror.js';
import { containsTombstone, maskTextForLlm } from '../storage/tombstone.js';
import type {
  CandidateMemoryUnit,
  ConsolidationResult,
  DossierMergeOperation,
  EmbeddingProvider,
  ExtractionResult,
  LlmClient,
  MemoryUnitRecord,
  RawTurnRecord,
  TombstoneRecord,
} from '../types.js';
import { guardCandidateUnits } from './guardrails.js';
import { evaluateNoiseGate } from './noise-gate.js';

export interface DreamReport {
  expiredPlans: number;
  reconciledManualEdits: number;
  sessionsInspected: number;
  sessionsSkippedNoise: number;
  sessionsDistilled: number;
  chunksFailed: number;
  unitsAccepted: number;
  unitsRejected: number;
  unitsDowngraded: number;
  seedsAdded: number;
  dossierOpsApplied: number;
  mirrorWritten: number;
}

const EXTRACT_SYSTEM_PROMPT = `你是个人长期记忆提炼器。只提取对未来数月协作真正有价值的增量信息，严禁把安装插件、排查报错、一次性语法问答、寒暄写入记忆。
严格按以下 JSON 格式输出（不要输出多余文字，content 内如需引号请用「」避免转义错误，每段最多输出 5 条最核心增量）：
{
  "worthy": true/false,
  "skipReason": "若 worthy=false 填写原因",
  "units": [
    {
      "tag": "USER_FACT | USER_CONSTRAINT | USER_PREFERENCE | USER_CORRECTION | USER_PLAN | PRIOR_ASSISTANT_OUTPUT",
      "speaker": "U | A",
      "turnRefs": [0, 1],
      "content": "一句凝练事实/要求/结论（30-110字，保留关键数字/人名/项目名/口径/分母/演进原因）",
      "eventTime": "YYYY-MM-DD 或 null（事件实际发生日期，区别于聊天日期）",
      "validUntil": "YYYY-MM-DD 或 null（仅 USER_PLAN/报价填写预计过期日）",
      "dossierHint": "关联主题名（可选）",
      "userConfirmed": false
    }
  ],
  "seeds": [
    { "title": "零散点子短标题", "content": "以后可能被激活的点子简述", "turnRefs": [2] }
  ]
}
硬规则：
1. 助手说过且用户未明确同意的建议/分析，必须标 tag="PRIOR_ASSISTANT_OUTPUT", speaker="A", userConfirmed=false，绝不能标为 USER_FACT/USER_CONSTRAINT。
2. 每一条都必须附带真实存在的 turnRefs（来自输入的 [tN]）。
3. 宁缺毋滥，不要重复提取同一观点，优先提取：关键事实口径、明确约束/偏好、重要纠正、计划/报价节点、反转原因、项目 Bug 教训。`;

const CONSOLIDATE_SYSTEM_PROMPT = `你是长期记忆档案归并器。根据新增记忆单元，增量更新活态专题档案与精炼长期画像，不要推倒重写未涉及的旧内容。
严格按 JSON 输出（content 内引号请用「」，保持每条简洁紧凑，最多 15 个 operations）：
{
  "operations": [
    {
      "action": "upsert_dossier | append_timeline | lock_metric | add_gap | link_dossiers | noop",
      "dossierSlug": "主题英文/拼音/中文短slug",
      "title": "主题名称",
      "parentSlug": null,
      "currentState": "当前定稿与现行状态（1-3句直给，禁用防御性废话）",
      "aliases": ["别名1"],
      "situationTriggers": ["遇到何种情景应检索本档案（用于无关键词跨域联想）"],
      "workspacePaths": [],
      "timelineEntry": { "date": "YYYY-MM-DD", "event": "事件", "reason": "为何变化", "kind": "milestone|decision|reversal|outcome|correction", "sourceRef": "s:sid:tN" },
      "metricLock": { "metric": "指标名", "value": "数值", "scope": "口径", "denominator": "分母", "sourceRef": "s:sid:tN", "lockedAt": "YYYY-MM-DD" },
      "gap": "尚未核实的空白或历史未确认报价",
      "linkToSlug": "目标档案slug",
      "relation": "关联关系",
      "evidenceRef": "s:sid:tN"
    }
  ],
  "coreProfile": "可选：仅当有重大长期变化或最后一批时返回更新后的长期综合画像（<=3000字，按自然主题分组，直给清晰，禁止「但这并不代表…」废话）",
  "situationPlaybook": "可选：精炼的情景->必查档案触发规则列表（每行一条）"
}
硬规则：
1. 优先复用已有档案 slug，避免重复建档。
2. 对人/项目/工具的反转评价，用 append_timeline 记录演变与原因，不要粗暴抹掉历史。
3. 遇到关键量化指标（如体育成绩/目标/场地长度、S7召回率/处理时间/复核数、价格口径），尽量用 lock_metric 锁住数值、口径与分母。
4. 严禁把未证实设想/助手建议写入 currentState；必须放入 add_gap。`;

function splitLongSingleTurn(text: string, maxLen = 6_000): string[] {
  if (text.length <= maxLen) return [text];
  const parts: string[] = [];
  const paragraphs = text.split(/\n+/);
  let buf = '';
  for (const para of paragraphs) {
    if (!para.trim()) continue;
    if (para.length > maxLen) {
      if (buf) {
        parts.push(buf);
        buf = '';
      }
      for (let i = 0; i < para.length; i += maxLen) {
        parts.push(para.slice(i, i + maxLen));
      }
      continue;
    }
    if (buf.length + para.length + 1 > maxLen && buf) {
      parts.push(buf);
      buf = para;
    } else {
      buf = buf ? `${buf}\n${para}` : para;
    }
  }
  if (buf) parts.push(buf);
  return parts;
}

function chunkTurnsForExtraction(
  turns: RawTurnRecord[],
  tombstones: TombstoneRecord[],
  chunkMaxChars = 24_000,
  overlapTurns = 2,
  maxChunks = 40,
): string[] {
  const perTurnMax = Math.max(2_000, Math.min(8_000, Math.floor(chunkMaxChars * 0.45)));
  const usableLines: string[] = [];
  for (const t of turns) {
    if (t.redacted) continue;
    const masked = maskTextForLlm(t.content, tombstones).trim();
    if (!masked) continue;
    // Sub-split ultra-long single turns (e.g. 30K-char memory summaries or V4 chapters) instead of truncating!
    const parts = splitLongSingleTurn(masked, perTurnMax);
    parts.forEach((part, pIdx) => {
      const tag = parts.length > 1 ? `[t${t.turnIdx} (${pIdx + 1}/${parts.length})]` : `[t${t.turnIdx}]`;
      usableLines.push(`${tag} ${t.speaker}@${t.timestamp.slice(0, 10)}: ${part}`);
    });
  }
  if (usableLines.length === 0) return [];

  const chunks: string[] = [];
  let idx = 0;
  while (idx < usableLines.length && chunks.length < maxChunks) {
    const startIdx = idx;
    let used = 0;
    const bucket: string[] = [];
    while (idx < usableLines.length) {
      const line = usableLines[idx]!;
      const added = line.length + 1;
      if (bucket.length > 0 && used + added > chunkMaxChars) break;
      bucket.push(line);
      used += added;
      idx++;
    }
    chunks.push(bucket.join('\n'));
    if (idx < usableLines.length && overlapTurns > 0) {
      idx = Math.max(startIdx + 1, idx - overlapTurns);
    }
  }
  return chunks;
}

function applyDossierOp(
  db: MemoryDatabase,
  op: DossierMergeOperation,
  tombstones: TombstoneRecord[],
  nowIso: string,
): boolean {
  if (op.action === 'noop' || !op.dossierSlug) return false;
  const serialized = JSON.stringify(op);
  if (containsTombstone(serialized, tombstones)) return false;

  const slug = slugify(op.dossierSlug);
  const existing = db.getDossier(slug);
  const title = op.title?.trim() || existing?.title || op.dossierSlug.trim();

  if (op.action === 'upsert_dossier') {
    const parentId = op.parentSlug ? (db.getDossier(slugify(op.parentSlug))?.id ?? existing?.parentId ?? null) : existing?.parentId ?? null;
    const mergeUnique = (a: string[], b?: string[]): string[] => {
      const set = new Set([...a, ...(b ?? []).map((s) => s.trim()).filter(Boolean)]);
      return [...set];
    };
    db.upsertDossier({
      slug,
      title,
      parentId,
      currentState: op.currentState?.trim() || existing?.currentState || '',
      aliases: mergeUnique(existing?.aliases ?? [], op.aliases),
      situationTriggers: mergeUnique(existing?.situationTriggers ?? [], op.situationTriggers),
      workspacePaths: mergeUnique(existing?.workspacePaths ?? [], op.workspacePaths),
      updatedAt: nowIso,
    });
    return true;
  }

  if (op.action === 'append_timeline' && op.timelineEntry) {
    const timeline = [...(existing?.timeline ?? [])];
    const dup = timeline.some(
      (t) => t.date === op.timelineEntry!.date && t.event === op.timelineEntry!.event,
    );
    if (!dup) timeline.push(op.timelineEntry);
    db.upsertDossier({ slug, title, timeline, updatedAt: nowIso });
    return true;
  }

  if (op.action === 'lock_metric' && op.metricLock) {
    const locks = [...(existing?.metricLocks ?? [])];
    const idx = locks.findIndex(
      (m) => m.metric === op.metricLock!.metric && m.scope === op.metricLock!.scope,
    );
    if (idx >= 0) locks[idx] = op.metricLock;
    else locks.push(op.metricLock);
    db.upsertDossier({ slug, title, metricLocks: locks, updatedAt: nowIso });
    return true;
  }

  if (op.action === 'add_gap' && op.gap) {
    const gaps = [...(existing?.openGaps ?? [])];
    if (!gaps.includes(op.gap.trim())) gaps.push(op.gap.trim());
    db.upsertDossier({ slug, title, openGaps: gaps, updatedAt: nowIso });
    return true;
  }

  if (op.action === 'link_dossiers' && op.linkToSlug && op.relation) {
    const from = existing ?? db.upsertDossier({ slug, title, updatedAt: nowIso });
    const to = db.getDossier(slugify(op.linkToSlug));
    if (!to || from.id === to.id) return false;
    db.addDossierLink({
      fromId: from.id,
      toId: to.id,
      relation: op.relation.trim(),
      evidenceRef: op.evidenceRef ?? null,
    });
    return true;
  }

  return false;
}

async function callJsonWithRetry<T>(
  llm: LlmClient,
  db: MemoryDatabase,
  nowIso: string,
  req: {
    purpose: string;
    system: string;
    user: string;
    maxTokens: number;
    signal?: AbortSignal;
  },
): Promise<T> {
  const attempt = async (userContent: string) => {
    const res = await llm.generate({
      purpose: req.purpose,
      temperature: 0.1,
      maxTokens: req.maxTokens,
      jsonMode: true,
      signal: req.signal,
      messages: [
        { role: 'system', content: req.system },
        { role: 'user', content: userContent },
      ],
    });
    db.recordUsage(
      {
        llmCalls: 1,
        inputTokens: res.inputTokens,
        outputTokens: res.outputTokens,
        cachedInputTokens: res.cachedInputTokens,
      },
      nowIso,
    );
    return res.text;
  };

  const first = await attempt(req.user);
  try {
    return extractJsonObject<T>(first);
  } catch (err) {
    const retry = await attempt(
      `${req.user}\n\n【格式纠正】你上次输出无法被 JSON.parse 解析（${err instanceof Error ? err.message.slice(0, 120) : 'syntax error'}）。请严格输出合法、紧凑、未截断的 JSON 对象，字符串内部不要使用未转义的双引号（中文引述请改用「」）。`,
    );
    return extractJsonObject<T>(retry);
  }
}

export interface RunDreamOptions {
  db: MemoryDatabase;
  llm?: LlmClient;
  embedding?: EmbeddingProvider;
  mirror?: MarkdownMirror;
  now: Date;
  maxSessions?: number;
  forceConsolidate?: boolean;
  extractChunkMaxChars?: number;
  maxChunksPerSession?: number;
  extractConcurrency?: number;
  consolidateBatchSize?: number;
  signal?: AbortSignal;
}

/**
 * Guarded offline Dreaming pipeline:
 * 0. 0-token expiry of stale plans + reconcile manual Markdown edits.
 * 1. 0-LLM noise gate per pending session.
 * 2. Tombstone pre-masking -> single extraction LLM call -> deterministic U/A & anchor guardrails.
 * 3. Incremental dossier consolidation (never blindly wipes history) + tombstone post-check.
 * 4. Sync human-readable Markdown mirror.
 */
export async function runDreaming(options: RunDreamOptions): Promise<DreamReport> {
  const { db, llm, embedding, mirror, now, maxSessions = 10, forceConsolidate = false, signal } = options;
  const nowIso = now.toISOString();

  const report: DreamReport = {
    expiredPlans: db.expireStalePlans(nowIso),
    reconciledManualEdits: mirror ? mirror.reconcileManualEdits(db, nowIso) : 0,
    sessionsInspected: 0,
    sessionsSkippedNoise: 0,
    sessionsDistilled: 0,
    chunksFailed: 0,
    unitsAccepted: 0,
    unitsRejected: 0,
    unitsDowngraded: 0,
    seedsAdded: 0,
    dossierOpsApplied: 0,
    mirrorWritten: 0,
  };

  if (!llm) {
    if (mirror) report.mirrorWritten = mirror.syncAll(db).written;
    return report;
  }

  const tombstones = db.listTombstones();
  const pending = db.listPendingDreamSessions(maxSessions);
  const newlyAcceptedUnits: MemoryUnitRecord[] = [];

  for (const session of pending) {
    if (signal?.aborted) break;
    report.sessionsInspected++;

    // Skip tombstoned session completely
    if (containsTombstone(session.title, tombstones, session.id)) {
      db.markSessionNoiseSkipped(session.id, nowIso);
      report.sessionsSkippedNoise++;
      continue;
    }

    const turns = db.getRawTurns(session.id);
    const gate = evaluateNoiseGate(turns);
    if (!gate.pass) {
      db.markSessionNoiseSkipped(session.id, nowIso);
      report.sessionsSkippedNoise++;
      continue;
    }

    const chunks = chunkTurnsForExtraction(
      turns,
      tombstones,
      options.extractChunkMaxChars ?? 24_000,
      2,
      options.maxChunksPerSession ?? 30,
    );
    if (chunks.length === 0) {
      db.markSessionNoiseSkipped(session.id, nowIso);
      report.sessionsSkippedNoise++;
      continue;
    }

    const existingUnits = db.listMemoryUnits({ sessionId: session.id, includeRetracted: false, limit: 1000 });
    const sessionAcceptedSoFar: MemoryUnitRecord[] = [...existingUnits];
    const existingSeeds = db.listSeeds(1000);
    const turnTimestampMap = new Map<number, string>();
    for (const t of turns) {
      if (!t.redacted) turnTimestampMap.set(t.turnIdx, t.timestamp);
    }
    const validTurnSet = new Set(turnTimestampMap.keys());
    const concurrency = Math.max(1, Math.min(6, options.extractConcurrency ?? 3));

    // Extract chunks in parallel batches for ~3x speedup while keeping dedup deterministic
    for (let batchStart = 0; batchStart < chunks.length; batchStart += concurrency) {
      if (signal?.aborted) break;
      const batchSlice = chunks.slice(batchStart, batchStart + concurrency);
      const batchResults = await Promise.all(
        batchSlice.map(async (transcript, offset) => {
          const cIdx = batchStart + offset;
          const chunkNote = chunks.length > 1 ? `（分段 ${cIdx + 1}/${chunks.length}，仅提取本段新增的关键信息）` : '';
          try {
            return await callJsonWithRetry<Partial<ExtractionResult>>(llm, db, nowIso, {
              purpose: 'memory-dream-extract',
              system: EXTRACT_SYSTEM_PROMPT,
              user: `会话标题：${maskTextForLlm(session.title, tombstones)}${chunkNote}\n时间：${session.updatedAt.slice(0, 10)}\n\n对话：\n${transcript}`,
              maxTokens: 4096,
              signal,
            });
          } catch {
            return null;
          }
        }),
      );

      for (const parsed of batchResults) {
        if (!parsed) {
          report.chunksFailed++;
          continue;
        }
        const candidateUnits: CandidateMemoryUnit[] = parsed.worthy === false ? [] : (parsed.units ?? []);
        const guarded = guardCandidateUnits(candidateUnits, turns, sessionAcceptedSoFar, tombstones, session.id, nowIso);

        report.unitsRejected += guarded.rejected.length;
        report.unitsDowngraded += guarded.accepted.filter((u) => u.downgraded).length;

        let vectors: Float32Array[] = [];
        if (embedding && embedding.id !== 'none' && embedding.dimensions > 0 && guarded.accepted.length > 0) {
          try {
            const embRes = await embedding.embed(guarded.accepted.map((u) => u.content), signal);
            db.recordUsage({ embeddingCalls: 1, embeddingTokens: embRes.tokens }, nowIso);
            vectors = embRes.vectors;
          } catch {
            vectors = [];
          }
        }

        guarded.accepted.forEach((u, idx) => {
          const inserted = db.insertMemoryUnit({
            sessionId: session.id,
            turnRefs: u.turnRefs,
            tag: u.tag,
            speaker: u.speaker,
            epistemicStatus: u.epistemicStatus,
            content: u.content,
            chatTime: u.chatTime,
            eventTime: u.eventTime,
            validUntil: u.validUntil,
            embedding: vectors[idx] ?? null,
            createdAt: nowIso,
          });
          sessionAcceptedSoFar.push(inserted);
          newlyAcceptedUnits.push(inserted);
          report.unitsAccepted++;
        });

        // Save parked seeds with original turn timestamp + bigram dedup
        for (const seed of parsed.seeds ?? []) {
          const sTitle = (seed.title ?? '').trim();
          const sBody = (seed.content ?? '').trim();
          const validRef = (seed.turnRefs ?? []).find((i) => validTurnSet.has(i));
          if (!sTitle || !sBody || validRef === undefined) continue;
          if (containsTombstone(`${sTitle} ${sBody}`, tombstones, session.id)) continue;
          const isDupSeed = existingSeeds.some(
            (s) => bigramJaccard(`${s.title} ${s.content}`, `${sTitle} ${sBody}`) >= 0.65,
          );
          if (isDupSeed) continue;
          const created = db.addSeed({
            title: sTitle,
            content: sBody,
            sourceRef: `s:${session.id}:t${validRef}`,
            createdAt: turnTimestampMap.get(validRef) ?? session.updatedAt,
          });
          existingSeeds.push(created);
          report.seedsAdded++;
        }
      }
    }

    db.markSessionDistilled(session.id, nowIso);
    report.sessionsDistilled++;
  }

  // Batched incremental dossier consolidation (prevents JSON truncation on large unit backlogs)
  if ((newlyAcceptedUnits.length > 0 || forceConsolidate) && !signal?.aborted) {
    const sourceUnits = newlyAcceptedUnits.length > 0 ? newlyAcceptedUnits : db.listMemoryUnits({ limit: 300 });
    const batchSize = Math.max(10, options.consolidateBatchSize ?? 35);
    const totalBatches = Math.ceil(sourceUnits.length / batchSize);

    for (let b = 0; b < totalBatches; b++) {
      if (signal?.aborted) break;
      const batchUnits = sourceUnits.slice(b * batchSize, (b + 1) * batchSize);
      const isLastBatch = b === totalBatches - 1;
      const existingDossiers = db.listDossiers(60).map((d) => ({
        slug: d.slug,
        title: d.title,
        currentState: d.currentState.slice(0, 140),
        aliases: d.aliases,
      }));
      const unitsDigest = batchUnits
        .map((u) => `- [${u.tag}] [s:${u.sessionId}:t${u.turnRefs.join(',')}] ${u.speaker}@${u.chatTime.slice(0, 10)} (${u.epistemicStatus}): ${u.content}`)
        .join('\n');
      const prevProfile = maskTextForLlm(db.getMeta('core_profile_text') ?? '', tombstones);
      const prevPlaybook = maskTextForLlm(db.getMeta('situation_playbook_text') ?? '', tombstones);
      const batchNote = totalBatches > 1
        ? `批次 ${b + 1}/${totalBatches}${isLastBatch ? '（最后一批：请一并输出更新后的 coreProfile 和 situationPlaybook）' : '（中间批：仅输出 operations，暂不输出 coreProfile）'}`
        : '';

      let consParsed: Partial<ConsolidationResult>;
      try {
        consParsed = await callJsonWithRetry<Partial<ConsolidationResult>>(llm, db, nowIso, {
          purpose: 'memory-dream-consolidate',
          system: CONSOLIDATE_SYSTEM_PROMPT,
          user:
            `当前日期：${nowIso.slice(0, 10)} ${batchNote}\n\n现有档案目录：\n${JSON.stringify(existingDossiers, null, 2)}\n\n` +
            (isLastBatch ? `当前长期画像：\n${prevProfile || '（空）'}\n\n当前情景触发：\n${prevPlaybook || '（空）'}\n\n` : '') +
            `新增记忆单元：\n${unitsDigest}`,
          maxTokens: 8192,
          signal,
        });
      } catch {
        continue;
      }

      for (const op of consParsed.operations ?? []) {
        if (applyDossierOp(db, op, tombstones, nowIso)) {
          report.dossierOpsApplied++;
        }
      }

      if (typeof consParsed.coreProfile === 'string' && consParsed.coreProfile.trim()) {
        const safeProfile = maskTextForLlm(consParsed.coreProfile.trim(), tombstones);
        db.setMeta('core_profile_text', safeProfile, nowIso);
      }
      if (typeof consParsed.situationPlaybook === 'string' && consParsed.situationPlaybook.trim()) {
        const safePlaybook = maskTextForLlm(consParsed.situationPlaybook.trim(), tombstones);
        db.setMeta('situation_playbook_text', safePlaybook, nowIso);
      }
    }
  }

  db.setMeta('last_dream_at', nowIso, nowIso);
  if (mirror) {
    report.mirrorWritten = mirror.syncAll(db).written;
  }

  return report;
}
