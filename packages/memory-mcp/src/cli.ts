#!/usr/bin/env node
import { join } from 'node:path';
import { MemoryEngine, type SessionSource } from '@pa/memory-core';
import { createMcpServer, createStdioTransport } from './server.js';
import { buildMcpEmbeddingProvider, resolveMcpStorageDir } from './storage-config.js';

interface ParsedArgs {
  storageDir?: string;
  workspace?: string;
  source?: SessionSource;
  help: boolean;
}

const VALID_SOURCES = new Set<SessionSource>(['codex', 'claude_code', 'mcp', 'manual']);

function parseArgs(argv: string[]): ParsedArgs {
  const out: ParsedArgs = { help: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      out.help = true;
    } else if (arg === '--storage-dir' && argv[i + 1]) {
      out.storageDir = argv[++i];
    } else if (arg === '--workspace' && argv[i + 1]) {
      out.workspace = argv[++i];
    } else if (arg === '--source' && argv[i + 1]) {
      const val = argv[++i] as SessionSource;
      if (VALID_SOURCES.has(val)) out.source = val;
      else process.stderr.write(`[pa-memory-mcp] invalid --source "${val}", defaulting to "mcp"\n`);
    }
  }
  return out;
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    process.stderr.write(
      [
        'Usage: pa-memory-mcp [options]',
        '',
        'Options:',
        '  --storage-dir <path>   Memory store directory (default: PA_MEMORY_DIR or ~/.dsh/pa-memory)',
        '  --workspace <path>     Default workspace path for context matching & recording',
        '  --source <name>        Default source label: codex | claude_code | mcp | manual',
        '  -h, --help             Show this help message',
        '',
      ].join('\n'),
    );
    return;
  }

  const storageDir = resolveMcpStorageDir(args.storageDir);
  const embedding = buildMcpEmbeddingProvider(storageDir);
  const engine = new MemoryEngine({
    dbPath: join(storageDir, 'memory.db'),
    mirrorDir: join(storageDir, 'mirror'),
    embedding,
  });

  let closed = false;
  const closeOnce = () => {
    if (closed) return;
    closed = true;
    try {
      engine.close();
    } catch {
      // ignore close errors during shutdown
    }
  };

  process.on('SIGINT', () => {
    closeOnce();
    process.exit(0);
  });
  process.on('SIGTERM', () => {
    closeOnce();
    process.exit(0);
  });

  const server = createMcpServer({
    engine,
    storageDir,
    defaultSource: args.source ?? 'mcp',
    defaultWorkspace: args.workspace,
  });

  const transport = createStdioTransport(process.stdin, process.stdout, (msg) => server.handleJsonRpcMessage(msg));
  await transport.done;
  closeOnce();
}

main().catch((err) => {
  process.stderr.write(`[pa-memory-mcp] fatal: ${err instanceof Error ? err.message : String(err)}\n`);
  process.exit(1);
});
