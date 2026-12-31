import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { PassThrough } from 'node:stream';
import { MemoryEngine } from '../packages/memory-core/dist/index.js';
import { createMcpServer, createStdioTransport } from '../packages/memory-mcp/dist/index.js';

describe('@pa/memory-mcp server & stdio transport', () => {
  it('handles initialize, tools/list, all 7 tools, resources, notifications, and parse errors', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'pa-mcp-unit-'));
    const engine = new MemoryEngine({
      dbPath: join(dir, 'memory.db'),
      mirrorDir: join(dir, 'mirror'),
      now: () => new Date('2026-12-31T10:00:00Z'),
    });

    try {
      // Seed one dossier for resources & memory_open
      engine.db.upsertDossier({
        slug: 'alpha-test',
        title: 'Alpha 测试档案',
        aliases: ['Alpha'],
        currentState: '当前唯一成熟参赛成果，口径严禁混用。',
        metricLocks: [{ metric: '整片时间', value: '19分钟', scope: '自动处理', lockedAt: '2026-12-31T10:00:00Z' }],
        timeline: [{ date: '2026-11-01', event: '完成基线', kind: 'milestone' }],
        openGaps: ['待核奖金'],
        situationTriggers: ['参赛'],
        workspacePaths: ['D:/projects/alpha'],
        updatedAt: '2026-12-31T10:00:00Z',
      });

      const server = createMcpServer({
        engine,
        storageDir: dir,
        defaultSource: 'codex',
        defaultWorkspace: 'D:/projects/alpha',
      });

      // initialize
      const init = await server.handleJsonRpcMessage({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'test', version: '0.1' } },
      });
      assert.equal(init?.error, undefined);
      assert.equal((init?.result as any).protocolVersion, '2025-03-26');
      assert.equal((init?.result as any).serverInfo.name, 'pa-memory');

      // notification returns null
      const notif = await server.handleJsonRpcMessage({
        jsonrpc: '2.0',
        method: 'notifications/initialized',
      });
      assert.equal(notif, null);

      // ping
      const ping = await server.handleJsonRpcMessage({ jsonrpc: '2.0', id: 2, method: 'ping' });
      assert.deepEqual(ping?.result, {});

      // tools/list returns 7 valid JSON Schema tools
      const listRes = await server.handleJsonRpcMessage({ jsonrpc: '2.0', id: 3, method: 'tools/list' });
      const tools = (listRes?.result as any).tools as Array<any>;
      assert.deepEqual(
        tools.map((t) => t.name).sort(),
        [
          'memory_bio',
          'memory_context',
          'memory_open',
          'memory_read_turns',
          'memory_record',
          'memory_search',
          'memory_status',
        ],
      );
      for (const t of tools) {
        assert.equal(t.inputSchema.type, 'object');
        assert.equal(t.inputSchema.additionalProperties, false);
      }

      // memory_record
      const recU = await server.handleJsonRpcMessage({
        jsonrpc: '2.0',
        id: 4,
        method: 'tools/call',
        params: {
          name: 'memory_record',
          arguments: {
            session_id: 'codex-sess-1',
            session_title: 'Codex 重构测试',
            speaker: 'U',
            content: '我们决定将火星项目报价锁定为 28000 元，不再做免费售前 Demo。',
            source: 'codex',
          },
        },
      });
      assert.equal((recU?.result as any).isError, undefined);
      assert.ok((recU?.result as any).content[0].text.includes('source=codex'));

      // memory_search with & without exclude_session_id
      const searchHit = await server.handleJsonRpcMessage({
        jsonrpc: '2.0',
        id: 5,
        method: 'tools/call',
        params: { name: 'memory_search', arguments: { query: '火星项目 28000 报价' } },
      });
      assert.ok((searchHit?.result as any).content[0].text.includes('28000'));

      const searchExcluded = await server.handleJsonRpcMessage({
        jsonrpc: '2.0',
        id: 6,
        method: 'tools/call',
        params: {
          name: 'memory_search',
          arguments: { query: '火星项目 28000 报价', exclude_session_id: 'codex-sess-1' },
        },
      });
      assert.ok(!(searchExcluded?.result as any).content[0].text.includes('codex-sess-1'));

      // memory_context
      const ctxRes = await server.handleJsonRpcMessage({
        jsonrpc: '2.0',
        id: 7,
        method: 'tools/call',
        params: { name: 'memory_context', arguments: { workspace_path: 'D:/projects/alpha' } },
      });
      assert.ok((ctxRes?.result as any).content[0].text.includes('Alpha 测试档案'));

      // memory_open
      const openRes = await server.handleJsonRpcMessage({
        jsonrpc: '2.0',
        id: 8,
        method: 'tools/call',
        params: { name: 'memory_open', arguments: { dossier_id: 'alpha-test', section: 'metrics' } },
      });
      assert.ok((openRes?.result as any).content[0].text.includes('19分钟'));

      // memory_read_turns
      const turnsRes = await server.handleJsonRpcMessage({
        jsonrpc: '2.0',
        id: 9,
        method: 'tools/call',
        params: { name: 'memory_read_turns', arguments: { session_id: 'codex-sess-1', start_turn: 0, end_turn: 2 } },
      });
      assert.ok((turnsRes?.result as any).content[0].text.includes('不再做免费售前 Demo'));

      // memory_bio save + forget tombstone
      const bioSave = await server.handleJsonRpcMessage({
        jsonrpc: '2.0',
        id: 10,
        method: 'tools/call',
        params: { name: 'memory_bio', arguments: { action: 'save', content: '秘密代号 X99 仅限内部测试' } },
      });
      assert.ok((bioSave?.result as any).content[0].text.includes('已保存'));

      const bioForget = await server.handleJsonRpcMessage({
        jsonrpc: '2.0',
        id: 11,
        method: 'tools/call',
        params: { name: 'memory_bio', arguments: { action: 'forget', content: 'X99', target: 'X99' } },
      });
      assert.ok((bioForget?.result as any).content[0].text.includes('已彻底遗忘'));

      const afterForget = await server.handleJsonRpcMessage({
        jsonrpc: '2.0',
        id: 12,
        method: 'tools/call',
        params: { name: 'memory_search', arguments: { query: 'X99' } },
      });
      assert.ok(!(afterForget?.result as any).content[0].text.includes('秘密代号 X99'));

      // memory_status
      const statusRes = await server.handleJsonRpcMessage({
        jsonrpc: '2.0',
        id: 13,
        method: 'tools/call',
        params: { name: 'memory_status', arguments: {} },
      });
      assert.ok((statusRes?.result as any).content[0].text.includes('会话: 1'));
      assert.ok((statusRes?.result as any).content[0].text.includes('墓碑: 1'));

      // resources/list & resources/read
      const rList = await server.handleJsonRpcMessage({ jsonrpc: '2.0', id: 14, method: 'resources/list' });
      const uris = ((rList?.result as any).resources as Array<{ uri: string }>).map((r) => r.uri);
      assert.ok(uris.includes('pa-memory://hot-context'));
      assert.ok(uris.includes('pa-memory://dossier/alpha-test'));

      const rRead = await server.handleJsonRpcMessage({
        jsonrpc: '2.0',
        id: 15,
        method: 'resources/read',
        params: { uri: 'pa-memory://dossier/alpha-test' },
      });
      assert.ok((rRead?.result as any).contents[0].text.includes('Alpha 测试档案'));

      // unknown tool returns -32602
      const badTool = await server.handleJsonRpcMessage({
        jsonrpc: '2.0',
        id: 16,
        method: 'tools/call',
        params: { name: 'nonexistent_tool', arguments: {} },
      });
      assert.equal(badTool?.error?.code, -32602);

      // Content-Length transport framing & parse error
      const input = new PassThrough();
      const output = new PassThrough();
      let outRaw = '';
      output.on('data', (c) => {
        outRaw += c.toString('utf8');
      });
      const transport = createStdioTransport(input, output, (m) => server.handleJsonRpcMessage(m));
      const payload = JSON.stringify({ jsonrpc: '2.0', id: 99, method: 'ping' });
      input.write(`Content-Length: ${Buffer.byteLength(payload, 'utf8')}\r\n\r\n${payload}`);
      const badPayload = '{broken json';
      input.write(`Content-Length: ${Buffer.byteLength(badPayload, 'utf8')}\r\n\r\n${badPayload}`);
      input.end();
      await transport.done;
      assert.ok(outRaw.includes('Content-Length:'));
      assert.ok(outRaw.includes('"id":99'));
      assert.ok(outRaw.includes('-32700'));
    } finally {
      engine.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('runs real stdio CLI subprocess with 100% pure JSON-RPC on stdout', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'pa-mcp-e2e-'));
    const cliPath = resolve('packages/memory-mcp/dist/cli.js');

    try {
      const child = spawn(process.execPath, [cliPath, '--storage-dir', dir, '--source', 'claude_code'], {
        stdio: ['pipe', 'pipe', 'pipe'],
      });

      let stdout = '';
      child.stdout.on('data', (chunk) => {
        stdout += chunk.toString('utf8');
      });
      const exited = new Promise<{ code: number | null }>((resolveExit) => {
        child.on('close', (code) => resolveExit({ code }));
      });

      const send = (obj: unknown) => {
        child.stdin.write(`${JSON.stringify(obj)}\n`);
      };

      send({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'claude-code', version: '1.0' } },
      });
      send({ jsonrpc: '2.0', method: 'notifications/initialized' });
      send({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
      send({
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: {
          name: 'memory_record',
          arguments: {
            session_id: 'cc-1',
            speaker: 'U',
            content: '跨工具实测：Claude Code 记录的一条关键决定（代号木星计划）。',
          },
        },
      });
      send({
        jsonrpc: '2.0',
        id: 4,
        method: 'tools/call',
        params: { name: 'memory_search', arguments: { query: '木星计划' } },
      });
      send({
        jsonrpc: '2.0',
        id: 5,
        method: 'tools/call',
        params: { name: 'memory_status', arguments: {} },
      });
      child.stdin.end();

      const { code } = await exited;
      assert.equal(code, 0);

      const lines = stdout.split(/\r?\n/).filter(Boolean);
      assert.equal(lines.length, 5, `expected exactly 5 JSON-RPC lines on stdout, got:\n${stdout}`);
      const responses = lines.map((l) => JSON.parse(l) as any);
      assert.deepEqual(
        responses.map((r) => r.id),
        [1, 2, 3, 4, 5],
      );
      assert.equal(responses[0].result.protocolVersion, '2024-11-05');
      assert.equal(responses[1].result.tools.length, 7);
      assert.ok(responses[2].result.content[0].text.includes('source=claude_code'));
      assert.ok(responses[3].result.content[0].text.includes('木星计划'));
      assert.ok(responses[4].result.content[0].text.includes('会话: 1'));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
