import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { MemoryEngine } from '../packages/memory-core/dist/index.js';

describe('hybrid search & 4 tools budgets', () => {
  it('returns OpenAI-style structured lines, 1-hop linked dossiers, and raw detail excerpts within budget', async () => {
    const engine = new MemoryEngine({
      dbPath: ':memory:',
      searchMaxChars: 1800,
      searchMaxResults: 15,
      now: () => new Date('2026-12-31T00:00:00Z'),
    });

    engine.db.upsertSession({
      id: 'cgpt_hebei',
      title: '河北免费办公室',
      source: 'chatgpt_export',
      contentHash: 'h_hebei',
      createdAt: '2026-12-13T01:00:00Z',
      updatedAt: '2026-12-13T23:05:00Z',
    });
    engine.db.appendRawTurn({
      sessionId: 'cgpt_hebei',
      turnIdx: 0,
      speaker: 'A',
      content: '推荐张北创客汇（32间独立办公室、水电网免费），廊坊广阳区东区（爱民东道235号）。',
      timestamp: '2026-12-13T01:48:00Z',
    });
    engine.db.appendRawTurn({
      sessionId: 'cgpt_hebei',
      turnIdx: 1,
      speaker: 'U',
      content: '不要共享工位，必须封闭独立分配。',
      timestamp: '2026-12-13T02:28:00Z',
    });
    engine.db.insertMemoryUnit({
      sessionId: 'cgpt_hebei',
      turnRefs: [1],
      tag: 'USER_CONSTRAINT',
      speaker: 'U',
      epistemicStatus: 'user_explicit',
      content: '明确不要共享工位，必须封闭、独立分配',
      chatTime: '2026-12-13T02:28:00Z',
      createdAt: '2026-12-13T02:28:00Z',
    });

    // Cross-domain link test: Chengnan -> Yuanhang
    const zn = engine.db.upsertDossier({
      slug: 'chengnan',
      title: '城南项目',
      currentState: '曾做Demo和报价1.68万，未成单。',
      updatedAt: '2026-09-28T00:00:00Z',
    });
    const dxl = engine.db.upsertDossier({
      slug: 'yuanhang',
      title: '远航项目',
      currentState: '早期参与共建与增长，后退出；12月观察到后续活动已办起来。',
      updatedAt: '2026-12-28T00:00:00Z',
    });
    engine.db.addDossierLink({
      fromId: zn.id,
      toId: dxl.id,
      relation: '业务结构相似',
      evidenceRef: 's:zn:t10',
    });

    const res = await engine.memorySearch({ query: '河北免费办公室 32间 共享工位' });
    assert.ok(res.text.length <= 1900);
    // Regex-parseable PTC line header format
    assert.match(res.text, /^- \[[A-Z_]+\] \[s:cgpt_hebei:t\d+\] [UA]@\d{4}-\d{2}-\d{2}, -\d+d: /m);
    assert.ok(res.text.includes('32间'));
    assert.ok(res.text.includes('不要共享工位'));

    // 1-hop link expansion should surface 远航项目 when querying 城南项目
    const linkRes = await engine.memorySearch({ query: '城南项目 报价' });
    assert.ok(linkRes.text.includes('远航项目'), '1-hop linked dossier should be surfaced');

    // memory_open section mode
    const opened = engine.memoryOpen({ dossier_id: 'yuanhang', section: 'current' });
    assert.ok(opened.text.includes('后续活动'));

    engine.close();
  });

  it('enforces 10-turn and char caps on memory_read_turns with pagination hint', () => {
    const engine = new MemoryEngine({ dbPath: ':memory:' });
    for (let i = 0; i < 15; i++) {
      engine.recordTurn({
        sessionId: 's_long',
        sessionTitle: '长对话',
        speaker: i % 2 === 0 ? 'U' : 'A',
        content: `第 ${i} 轮消息内容：` + '测试字'.repeat(120),
        timestamp: `2026-12-20T00:${String(i).padStart(2, '0')}:00Z`,
      });
    }

    const page = engine.memoryReadTurns({ session_id: 's_long', start_turn: 0, end_turn: 14 });
    assert.ok(page.text.length <= 3400);
    assert.ok(page.text.includes('[next_start_turn:'));
    assert.equal(page.truncated, true);
    engine.close();
  });

  it('excludes raw_turns from excludeSessionId to prevent self-echo in live chats', async () => {
    const engine = new MemoryEngine({
      dbPath: ':memory:',
      now: () => new Date('2026-12-31T08:00:00Z'),
    });
    engine.recordTurn({ sessionId: 'live-sess', speaker: 'U', content: '请问我9月打没打过火星比赛？' });
    engine.recordTurn({ sessionId: 'hist-sess', speaker: 'U', content: '9月没有火星比赛，只做了产品调研。' });

    const withEcho = await engine.memorySearch({ query: '9月 火星比赛' });
    assert.ok(withEcho.text.includes('live-sess'));

    const noEcho = await engine.memorySearch({ query: '9月 火星比赛', excludeSessionId: 'live-sess' });
    assert.ok(!noEcho.text.includes('live-sess'));
    assert.ok(noEcho.text.includes('hist-sess'));
    engine.close();
  });
});
