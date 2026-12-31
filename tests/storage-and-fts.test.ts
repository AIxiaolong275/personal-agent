import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { MemoryDatabase, buildFtsQuery, tokenizeForFts } from '../packages/memory-core/dist/index.js';

describe('storage & Chinese FTS5', () => {
  it('tokenizes contiguous Chinese phrases and alphanumeric identifiers deterministically', () => {
    const tokens = tokenizeForFts('廊坊广阳区创业孵化基地东区爱民东道235号，Alpha有32间');
    assert.ok(tokens.includes('创业'));
    assert.ok(tokens.includes('孵化'));
    assert.ok(tokens.includes('孵化基'));
    assert.ok(tokens.includes('235'));
    assert.ok(tokens.includes('alpha'));
    assert.ok(tokens.includes('32'));

    const q = buildFtsQuery('创业孵化基地 32间');
    assert.ok(q.includes('"32"') || q.includes('"32间"'));
    assert.ok(q.includes('OR'));
  });

  it('retrieves non-space-delimited Chinese raw turns and units via FTS5', () => {
    const db = new MemoryDatabase(':memory:');
    db.upsertSession({
      id: 'sess_fts',
      title: '河北孵化器',
      source: 'manual',
      contentHash: 'h_fts',
      createdAt: '2026-12-13T01:00:00Z',
      updatedAt: '2026-12-13T02:00:00Z',
    });
    db.appendRawTurn({
      sessionId: 'sess_fts',
      turnIdx: 0,
      speaker: 'A',
      content: '推荐张北创客汇（32间独立办公室、水电网免费）以及示范园区城南协同创新平台，Alpha图像分析系统二等奖。',
      timestamp: '2026-12-13T01:48:00Z',
    });

    for (const term of ['创业孵化基地', '32间', '示范园区', 'Alpha']) {
      const ftsQ = buildFtsQuery(term);
      const hits = db.searchRawTurnsFts(ftsQ, 10);
      if (term === '创业孵化基地') {
        assert.equal(hits.length, 0, 'unrelated phrase should not match');
      } else {
        assert.ok(hits.length >= 1, `expected match for ${term}`);
      }
    }

    db.appendRawTurn({
      sessionId: 'sess_fts',
      turnIdx: 1,
      speaker: 'A',
      content: '首推廊坊广阳区创业孵化基地东区。',
      timestamp: '2026-12-13T02:00:00Z',
    });
    const hits = db.searchRawTurnsFts(buildFtsQuery('创业孵化基地'), 10);
    assert.ok(hits.length >= 1);
    assert.ok(hits[0]!.turn.content.includes('创业孵化基地'));
    db.close();
  });

  it('expires stale USER_PLAN items with zero LLM calls', () => {
    const db = new MemoryDatabase(':memory:');
    db.upsertSession({
      id: 'sess_plan',
      title: '计划',
      source: 'manual',
      contentHash: 'h_plan',
      createdAt: '2026-09-01T00:00:00Z',
      updatedAt: '2026-09-01T00:00:00Z',
    });
    db.insertMemoryUnit({
      sessionId: 'sess_plan',
      turnRefs: [0],
      tag: 'USER_PLAN',
      speaker: 'U',
      epistemicStatus: 'plan_active',
      content: '10月底完成物理新课第一遍',
      chatTime: '2026-09-07T00:00:00Z',
      validUntil: '2026-10-31T23:59:59Z',
      createdAt: '2026-09-07T00:00:00Z',
    });
    db.insertMemoryUnit({
      sessionId: 'sess_plan',
      turnRefs: [1],
      tag: 'USER_PLAN',
      speaker: 'U',
      epistemicStatus: 'plan_active',
      content: '2027年2月底返校',
      chatTime: '2026-09-07T00:00:00Z',
      validUntil: '2027-02-28T23:59:59Z',
      createdAt: '2026-09-07T00:00:00Z',
    });

    const changed = db.expireStalePlans('2026-12-31T00:00:00Z');
    assert.equal(changed, 1);

    const units = db.listMemoryUnits({ sessionId: 'sess_plan' });
    const oldPlan = units.find((u) => u.content.includes('10月底'));
    const futurePlan = units.find((u) => u.content.includes('2027年2月底'));
    assert.equal(oldPlan?.epistemicStatus, 'plan_expired_unverified');
    assert.equal(futurePlan?.epistemicStatus, 'plan_active');
    db.close();
  });
});
