import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MemoryEngine, type LlmClient } from '../packages/memory-core/dist/index.js';

describe('dreaming pipeline end-to-end', () => {
  it('skips noise sessions, downgrades unconfirmed A@, merges dossiers, writes mirror, and tracks tokens', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'pa-mem-dream-'));
    const mirrorDir = join(dir, 'mirror');
    const calls: string[] = [];

    const mockLlm: LlmClient = {
      async generate(req) {
        calls.push(req.purpose ?? 'unknown');
        if (req.purpose === 'memory-dream-extract') {
          return {
            text: '```json\n' + JSON.stringify({
              worthy: true,
              units: [
                {
                  tag: 'USER_FACT',
                  speaker: 'U',
                  turnRefs: [0],
                  content: '科技挑战赛 Alpha 图像分析系统获揭榜赛道二等奖，单条召回率 94.6%',
                  eventTime: '2026-11-20',
                },
                {
                  // Rogue LLM trying to label assistant-only suggestion as USER_CONSTRAINT
                  tag: 'USER_CONSTRAINT',
                  speaker: 'U',
                  turnRefs: [1],
                  content: '以后商业化定价必须定在每年 12 万',
                },
              ],
              seeds: [
                { title: '高考志愿游戏', content: '用交互式模拟人生解释志愿填报规则', turnRefs: [0] },
              ],
            }) + '\n```',
            inputTokens: 400,
            outputTokens: 180,
            cachedInputTokens: 100,
          };
        }
        return {
          text: JSON.stringify({
            operations: [
              {
                action: 'upsert_dossier',
                dossierSlug: 'alpha-vision',
                title: 'Alpha 图像 AI 辅助分析系统',
                currentState: '科技挑战赛二等奖，唯一成熟可对外复用参赛资产。',
                situationTriggers: ['成果转化比赛', '科研图像复用'],
              },
              {
                action: 'lock_metric',
                dossierSlug: 'alpha-vision',
                metricLock: {
                  metric: '单条目标召回率',
                  value: '94.6%',
                  scope: '单条对象检测',
                  denominator: '单条标注集合',
                  sourceRef: 's:s_real:t0',
                  lockedAt: '2026-12-31',
                },
              },
            ],
            coreProfile: '示例用户：重点推进 Personal Agent 记忆系统与 Alpha 成果复用。',
            situationPlaybook: '- 遇到成果转化/揭榜比赛 -> 优先核查 `alpha-vision` 口径与成熟度。',
          }),
          inputTokens: 320,
          outputTokens: 200,
          cachedInputTokens: 50,
        };
      },
    };

    const engine = new MemoryEngine({
      dbPath: join(dir, 'memory.db'),
      mirrorDir,
      llm: mockLlm,
      now: () => new Date('2026-12-31T00:00:00Z'),
    });

    // 1 noise session (should consume 0 LLM calls)
    engine.recordTurn({
      sessionId: 's_noise',
      sessionTitle: '装插件',
      speaker: 'U',
      content: '怎么安装插件 https://github.com/slow-stack/mneme npm install',
    });
    engine.recordTurn({
      sessionId: 's_noise',
      speaker: 'A',
      content: '运行 pnpm add，检查 cordis.patch.yml 里的 EPERM 报错 exit code 1。',
    });

    // 1 real salient session
    engine.recordTurn({
      sessionId: 's_real',
      sessionTitle: 'Alpha项目复盘',
      speaker: 'U',
      content: '科技挑战赛 Alpha 图像分析系统拿到揭榜赛道二等奖，单条召回率 94.6%。顺便记住我以后有空再想高考志愿游戏。',
    });
    engine.recordTurn({
      sessionId: 's_real',
      speaker: 'A',
      content: '我建议以后商业化定价定在每年 12 万。',
    });

    const report = await engine.dream({ maxSessions: 10 });
    assert.equal(report.sessionsInspected, 2);
    assert.equal(report.sessionsSkippedNoise, 1);
    assert.equal(report.sessionsDistilled, 1);
    assert.equal(report.unitsAccepted, 2);
    assert.equal(report.unitsDowngraded, 1);
    assert.equal(report.seedsAdded, 1);
    assert.equal(report.dossierOpsApplied, 2);

    // Only 1 extract + 1 consolidate call total!
    assert.deepEqual(calls, ['memory-dream-extract', 'memory-dream-consolidate']);

    const units = engine.db.listMemoryUnits({ sessionId: 's_real' });
    const downgraded = units.find((u) => u.content.includes('12 万'));
    assert.equal(downgraded?.tag, 'PRIOR_ASSISTANT_OUTPUT');
    assert.equal(downgraded?.speaker, 'A');

    // Markdown mirror written cleanly
    const alphaMd = readFileSync(join(mirrorDir, 'dossiers', 'alpha-vision.md'), 'utf8');
    assert.ok(alphaMd.includes('94.6%'));
    assert.ok(alphaMd.includes('单条对象检测'));

    // Token ledger tracked
    const st = engine.getStatus();
    assert.equal(st.usage.llmCalls, 2);
    assert.equal(st.usage.inputTokens, 720);
    assert.equal(st.usage.cachedInputTokens, 150);

    engine.close();
  });

  it('chunks very long conversations into multiple overlapping extraction windows', async () => {
    const extractCalls: string[] = [];
    const mockLlm: LlmClient = {
      async generate(req) {
        if (req.purpose === 'memory-dream-extract') {
          extractCalls.push(req.messages[1]!.content);
          const idxMatch = /\[t(\d+)\]/.exec(req.messages[1]!.content);
          const ref = idxMatch ? Number(idxMatch[1]) : 0;
          return {
            text: JSON.stringify({
              worthy: true,
              units: [{ tag: 'USER_FACT', speaker: 'U', turnRefs: [ref], content: `分段关键事实记录来自轮次 ${ref}` }],
              seeds: [],
            }),
            inputTokens: 100,
            outputTokens: 30,
            cachedInputTokens: 0,
          };
        }
        return {
          text: JSON.stringify({ operations: [] }),
          inputTokens: 80,
          outputTokens: 20,
          cachedInputTokens: 0,
        };
      },
    };

    const engine = new MemoryEngine({
      dbPath: ':memory:',
      llm: mockLlm,
      now: () => new Date('2026-12-31T00:00:00Z'),
    });

    for (let i = 0; i < 12; i++) {
      engine.recordTurn({
        sessionId: 's_huge',
        sessionTitle: '超长项目讨论',
        speaker: i % 2 === 0 ? 'U' : 'A',
        content: `第${i}轮：项目报价和需求边界讨论。` + '详细业务说明'.repeat(120),
      });
    }

    const report = await engine.dream({ maxSessions: 1, forceConsolidate: false });
    // Default chunk is 24000 chars so test via direct runDreaming with small chunkMaxChars
    assert.ok(report.sessionsDistilled === 1);
    engine.close();

    // Direct test with small chunkMaxChars
    const { MemoryDatabase, runDreaming } = await import('../packages/memory-core/dist/index.js');
    extractCalls.length = 0;
    const db = new MemoryDatabase(':memory:');
    db.upsertSession({
      id: 's_chunk',
      title: '长对话分段验证',
      source: 'chatgpt_export',
      contentHash: 'h_chunk',
      createdAt: '2026-09-17T00:00:00Z',
      updatedAt: '2026-09-20T00:00:00Z',
    });
    for (let i = 0; i < 10; i++) {
      db.appendRawTurn({
        sessionId: 's_chunk',
        turnIdx: i,
        speaker: i % 2 === 0 ? 'U' : 'A',
        content: `第${i}轮：城南项目报价反转和需求确认讨论。` + '关键背景'.repeat(100),
        timestamp: `2026-09-18T00:${String(i).padStart(2, '0')}:00Z`,
      });
    }

    const r = await runDreaming({
      db,
      llm: mockLlm,
      now: new Date('2026-12-31T00:00:00Z'),
      extractChunkMaxChars: 1200,
      maxChunksPerSession: 10,
    });
    assert.ok(extractCalls.length >= 4, `expected >= 4 chunks, got ${extractCalls.length}`);
    assert.ok(r.unitsAccepted >= 2);
    assert.equal(r.chunksFailed, 0);
    db.close();
  });

  it('sub-splits an ultra-long single turn instead of truncating tail facts', async () => {
    const seenPrompts: string[] = [];
    const mockLlm: LlmClient = {
      async generate(req) {
        if (req.purpose === 'memory-dream-extract') {
          seenPrompts.push(req.messages[1]!.content);
          return { text: JSON.stringify({ worthy: false, units: [], seeds: [] }), inputTokens: 10, outputTokens: 5, cachedInputTokens: 0 };
        }
        return { text: JSON.stringify({ operations: [] }), inputTokens: 10, outputTokens: 5, cachedInputTokens: 0 };
      },
    };
    const { MemoryDatabase, runDreaming } = await import('../packages/memory-core/dist/index.js');
    const db = new MemoryDatabase(':memory:');
    db.upsertSession({
      id: 's_single_long',
      title: '超长单轮记忆汇总',
      source: 'chatgpt_export',
      contentHash: 'h_single',
      createdAt: '2026-12-01T00:00:00Z',
      updatedAt: '2026-12-01T00:00:00Z',
    });
    const hugeTurn =
      '开头内容：中考复习安排。' + '数学背景。'.repeat(1200) + '\nTAIL_MARKER_1000M_4MIN31SEC_1432M';
    db.appendRawTurn({
      sessionId: 's_single_long',
      turnIdx: 0,
      speaker: 'U',
      content: hugeTurn,
      timestamp: '2026-12-01T00:00:00Z',
    });
    await runDreaming({
      db,
      llm: mockLlm,
      now: new Date('2026-12-31T00:00:00Z'),
      extractChunkMaxChars: 4000,
      maxChunksPerSession: 15,
    });
    assert.ok(seenPrompts.some((p) => p.includes('TAIL_MARKER_1000M_4MIN31SEC_1432M')), 'tail of ultra-long single turn must NOT be truncated');
    db.close();
  });
});
