import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { MemoryEngine } from '../packages/memory-core/dist/index.js';

describe('recent window & hot-context assembly', () => {
  it('includes recent verbatim user utterances and excludes stale sessions beyond window', () => {
    const engine = new MemoryEngine({
      dbPath: ':memory:',
      recentWindowDays: 21,
      recentWindowMaxChars: 4000,
      now: () => new Date('2026-12-31T00:00:00Z'),
    });

    engine.recordTurn({
      sessionId: 's_recent',
      sessionTitle: 'DSH插件开发',
      workspacePath: '/workspace/demo-app',
      speaker: 'U',
      content: '今天确定只专注做好长期记忆模块，不要再往里面塞其他子系统。',
      timestamp: '2026-12-29T10:00:00Z',
    });
    engine.recordTurn({
      sessionId: 's_old',
      sessionTitle: '三个月前的旧闲聊',
      speaker: 'U',
      content: '三个月前的临时报错测试内容不应该进入近期原话窗。',
      timestamp: '2026-09-10T10:00:00Z',
    });
    engine.db.upsertDossier({
      slug: 'pa-memory',
      title: 'Personal Agent 记忆',
      workspacePaths: ['/workspace/demo-app'],
      currentState: '已完成 0.4.0-rc.1 架构定稿。',
      situationTriggers: ['评估长期记忆方案'],
      updatedAt: '2026-12-30T10:00:00Z',
    });
    engine.db.setMeta('situation_playbook_text', '- 评估外部社区活动/孵化器 -> 必先查远航项目、星河社区、城南案例', '2026-12-30T10:00:00Z');
    engine.memoryBio({ action: 'save', content: '讲解物理优先自己画图，不乱找网图。' });

    const hotA = engine.getHotContext({ sessionId: 's_current', workspacePath: '/workspace/demo-app' });
    assert.ok(hotA.includes('DSH插件开发'));
    assert.ok(hotA.includes('长期记忆模块'));
    assert.ok(!hotA.includes('三个月前的临时报错'));
    assert.ok(hotA.includes('当前工作区关联项目'));
    assert.ok(hotA.includes('讲解物理优先自己画图'));
    assert.ok(hotA.includes('情景触发检索索引'));

    // Cache stability within the same session (prefix KV cache guarantee)
    engine.recordTurn({
      sessionId: 's_another',
      sessionTitle: '新后台会话',
      speaker: 'U',
      content: '这段新增不应破坏 s_current 的已缓存前缀。',
      timestamp: '2026-12-30T23:00:00Z',
    });
    const hotB = engine.getHotContext({ sessionId: 's_current', workspacePath: '/workspace/demo-app' });
    assert.equal(hotA, hotB, 'hot context must remain byte-identical inside same session for KV prefix cache');

    engine.close();
  });
});
