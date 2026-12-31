import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  MemoryEngine,
  evaluateNoiseGate,
  guardCandidateUnits,
  type LlmClient,
} from '../packages/memory-core/dist/index.js';

describe('guardrails, noise gate & tombstone anti-resurrection', () => {
  it('blocks 100% of plugin-install and debug noise sessions at zero LLM cost', () => {
    const noiseSessions = [
      [
        { id: '1', sessionId: 's1', turnIdx: 0, speaker: 'U' as const, content: '帮我安装插件 https://github.com/slow-stack/mneme npm install', redacted: false, timestamp: '2026-12-28T00:00:00Z' },
        { id: '2', sessionId: 's1', turnIdx: 1, speaker: 'A' as const, content: '运行 pnpm add，修改 cordis.patch.yml，node_modules 里出现 EPERM 报错 exit code 1', redacted: false, timestamp: '2026-12-28T00:01:00Z' },
      ],
      [
        { id: '3', sessionId: 's2', turnIdx: 0, speaker: 'U' as const, content: '这个报错怎么修 TypeError ENOENT', redacted: false, timestamp: '2026-12-28T00:00:00Z' },
        { id: '4', sessionId: 's2', turnIdx: 1, speaker: 'A' as const, content: '检查 package.json 路径，重新 npm run build 即可解决报错。', redacted: false, timestamp: '2026-12-28T00:01:00Z' },
      ],
      [
        { id: '5', sessionId: 's3', turnIdx: 0, speaker: 'U' as const, content: '你好啊', redacted: false, timestamp: '2026-12-28T00:00:00Z' },
        { id: '6', sessionId: 's3', turnIdx: 1, speaker: 'A' as const, content: '你好！有什么可以帮你的？', redacted: false, timestamp: '2026-12-28T00:01:00Z' },
      ],
    ];

    for (const turns of noiseSessions) {
      const gate = evaluateNoiseGate(turns);
      assert.equal(gate.pass, false, `expected noise skip for ${turns[0]!.sessionId}, got ${gate.reason} (${gate.score})`);
    }
  });

  it('forces unconfirmed assistant-only claims back to PRIOR_ASSISTANT_OUTPUT and rejects fake turn refs', () => {
    const turns = [
      { id: '1', sessionId: 's1', turnIdx: 0, speaker: 'U' as const, content: '帮我查河北免费办公室', redacted: false, timestamp: '2026-12-13T01:00:00Z' },
      { id: '2', sessionId: 's1', turnIdx: 1, speaker: 'A' as const, content: '推荐张北创客汇32间独立办公室，另外我觉得你应该先去雄安注册。', redacted: false, timestamp: '2026-12-13T01:01:00Z' },
    ];

    const res = guardCandidateUnits(
      [
        // Assistant tries to launder A-only turn as USER_FACT
        { tag: 'USER_FACT', speaker: 'U', turnRefs: [1], content: '用户决定先去雄安注册公司' },
        // Hallucinated turn ref
        { tag: 'USER_CONSTRAINT', speaker: 'U', turnRefs: [99], content: '编造不存在轮次的约束' },
        // Legit user request
        { tag: 'USER_CONSTRAINT', speaker: 'U', turnRefs: [0], content: '用户要求查询河北免费办公室' },
      ],
      turns,
      [],
      [],
      's1',
      '2026-12-31T00:00:00Z',
    );

    assert.equal(res.accepted.length, 2);
    assert.equal(res.rejected.length, 1);
    assert.equal(res.rejected[0]!.reason, 'missing_valid_turn_ref');

    const downgraded = res.accepted.find((u) => u.content.includes('雄安注册'));
    assert.equal(downgraded?.tag, 'PRIOR_ASSISTANT_OUTPUT');
    assert.equal(downgraded?.speaker, 'A');
    assert.equal(downgraded?.epistemicStatus, 'assistant_unconfirmed');
    assert.equal(downgraded?.downgraded, true);
  });

  it('guarantees 0% resurrection after forget() even when re-running Dreaming', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'pa-mem-tomb-'));
    const mirrorDir = join(dir, 'mirror');
    const mockLlm: LlmClient = {
      async generate(req) {
        const userText = req.messages.map((m) => m.content).join('\n');
        if (req.purpose === 'memory-dream-extract') {
          // Even a rogue LLM tries to emit the forgotten secret name!
          return {
            text: JSON.stringify({
              worthy: true,
              units: [
                { tag: 'USER_FACT', speaker: 'U', turnRefs: [0], content: '用户决定和王小秘密合作开发测试项目' },
                { tag: 'USER_FACT', speaker: 'U', turnRefs: [0], content: '用户正在推进长期记忆插件项目' },
              ],
              seeds: [],
            }),
            inputTokens: 100,
            outputTokens: 50,
            cachedInputTokens: 0,
          };
        }
        // Consolidation must never receive unmasked secret in prompt
        assert.ok(!userText.includes('王小秘密'), 'secret leaked into consolidation prompt!');
        return {
          text: JSON.stringify({
            operations: [
              {
                action: 'upsert_dossier',
                dossierSlug: 'memory-plugin',
                title: '记忆插件',
                currentState: '推进中',
              },
            ],
            coreProfile: '正在推进记忆插件项目。',
          }),
          inputTokens: 80,
          outputTokens: 40,
          cachedInputTokens: 0,
        };
      },
    };

    const engine = new MemoryEngine({
      dbPath: join(dir, 'memory.db'),
      mirrorDir,
      llm: mockLlm,
      now: () => new Date('2026-12-31T00:00:00Z'),
    });

    engine.recordTurn({
      sessionId: 's_sec',
      sessionTitle: '测试合作',
      speaker: 'U',
      content: '记住，我和王小秘密讨论过一个测试项目，同时推进长期记忆插件项目。',
    });
    engine.memoryBio({ action: 'save', content: '联系王小秘密确认周三会议' });
    engine.db.upsertDossier({
      slug: 'secret-partner',
      title: '王小秘密',
      currentState: '早期接触阶段',
      updatedAt: '2026-12-30T00:00:00Z',
    });
    engine.mirror?.syncAll(engine.db);
    assert.ok(existsSync(join(mirrorDir, 'dossiers', 'secret-partner.md')));

    // Forget irreversibly
    const report = engine.forget('王小秘密');
    assert.ok(report.deletedBio >= 1);
    assert.ok(report.deletedDossiers >= 1);
    assert.ok(report.redactedTurns >= 1);
    assert.ok(!existsSync(join(mirrorDir, 'dossiers', 'secret-partner.md')), 'mirror file should be removed');

    // Re-run Dreaming (session was marked dirty before forget)
    await engine.dream({ maxSessions: 5, forceConsolidate: true });

    const search = await engine.memorySearch({ query: '王小秘密' });
    assert.ok(!search.text.includes('王小秘密'), 'forgotten pattern resurrected in search!');
    const hot = engine.getHotContext();
    assert.ok(!hot.includes('王小秘密'), 'forgotten pattern resurrected in hot context!');
    const profileMd = readFileSync(join(mirrorDir, 'CORE_PROFILE.md'), 'utf8');
    assert.ok(!profileMd.includes('王小秘密'));

    engine.close();
  });
});
