import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { MemoryDatabase, importConversationObject, splitMarkdownSections } from '../packages/memory-core/dist/index.js';

describe('JSON conversation importers & deduplication', () => {
  it('imports ChatGPT Exporter JSON and skips duplicate exports with 0 extra records', () => {
    const db = new MemoryDatabase(':memory:');
    const exportV1 = {
      metadata: {
        title: '比较吉林北京题型',
        dates: {
          created: '8/25/2026 16:43:06',
          updated: '9/4/2026 8:14:54',
          exported: '9/4/2026 8:17:53',
        },
      },
      messages: [
        { role: 'Prompt', say: '吉林和北京题型有什么区别？', time: '2026/8/25 16:43:10' },
        { role: 'Response', say: '吉林基础题占比更高，题量偏多。', time: '2026/8/25 16:43:20' },
      ],
    };
    // Same conversation re-exported 3 days later (like 0904 vs 0907 in Downloads)
    const exportV2 = {
      ...exportV1,
      metadata: {
        ...exportV1.metadata,
        dates: { ...exportV1.metadata.dates, exported: '9/7/2026 11:24:46' },
      },
    };

    const r1 = importConversationObject(db, exportV1);
    const r2 = importConversationObject(db, exportV2);

    assert.equal(r1.skippedDuplicate, false);
    assert.equal(r1.turnsImported, 2);
    assert.equal(r2.skippedDuplicate, true);
    assert.equal(r2.turnsImported, 0);
    assert.equal(db.getCounts().sessions, 1);
    assert.equal(db.getCounts().rawTurns, 2);
    db.close();
  });

  it('imports DeepSeek web export JSON format (legacy content + real fragments[] with THINK skipped)', () => {
    const db = new MemoryDatabase(':memory:');
    const dsExport = {
      chat_session: {
        title: '染色体堆识别需求',
        inserted_at: '2026-10-16T14:00:00Z',
        updated_at: '2026-10-16T15:00:00Z',
      },
      chat_messages: [
        { role: 'USER', content: '我们需要从 2GB SDPC 整片里定位染色体堆。', inserted_at: '2026-10-16T14:01:00Z' },
        { role: 'ASSISTANT', content: '建议先做 4312 切块，再跑候选检测与复核。', inserted_at: '2026-10-16T14:02:00Z' },
      ],
    };

    const r = importConversationObject(db, dsExport);
    assert.equal(r.skippedDuplicate, false);
    assert.equal(r.source, 'deepseek_export');
    assert.equal(r.turnsImported, 2);

    const dsFragments = {
      chat_session: {
        title: '染色体堆识别需求(fragments)',
        inserted_at: 1792149248.353,
        updated_at: 1792163508.307,
      },
      chat_messages: [
        {
          role: 'USER',
          inserted_at: 1792156045.948,
          fragments: [
            { type: 'FILE', files: [{ file_name: '需求对接.pptx' }] },
            { type: 'REQUEST', content: '认识什么叫染色体堆了吧' },
          ],
        },
        {
          role: 'ASSISTANT',
          inserted_at: 1792156055.0,
          fragments: [
            { type: 'THINK', content: '私密思维链必须被跳过不能入库' },
            { type: 'RESPONSE', content: '明白，就是单张切片内数百堆交叠的染色体。' },
          ],
        },
      ],
    };

    const r2 = importConversationObject(db, dsFragments);
    assert.equal(r2.skippedDuplicate, false);
    assert.equal(r2.turnsImported, 2);
    const turns = db.getRawTurns(r2.sessionId);
    assert.ok(turns[0]!.content.includes('需求对接.pptx'));
    assert.ok(turns[0]!.content.includes('认识什么叫染色体堆了吧'));
    assert.ok(!turns[1]!.content.includes('私密思维链'));
    assert.ok(turns[1]!.content.includes('数百堆交叠'));
    assert.ok(turns[0]!.timestamp.startsWith('2026-10-'));
    db.close();
  });

  it('splits Markdown memory archive into chapter sections cleanly', () => {
    const md = '# 第一章\n' + '内容A'.repeat(250) + '\n## 第二节\n' + '内容B'.repeat(250) + '\n# 第三章\n' + '内容C'.repeat(100);
    const secs = splitMarkdownSections(md, 2000);
    assert.ok(secs.length >= 2);
    assert.ok(secs[0]!.includes('第一章'));
    assert.ok(secs.some((s) => s.includes('第三章')));
  });
});
