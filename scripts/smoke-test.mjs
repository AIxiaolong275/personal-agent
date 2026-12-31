/**
 * Optional manual smoke-test script (NOT run by `npm test`).
 * Usage:
 *   $env:PA_LLM_BASE_URL="https://api.deepseek.com/v1"
 *   $env:PA_LLM_API_KEY="sk-..."
 *   $env:PA_LLM_MODEL="deepseek-chat"
 *   node scripts/smoke-test.mjs "C:\path\to\export1.json" "C:\path\to\export2.json"
 */
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MemoryEngine, OpenAICompatibleLlmClient } from '../packages/memory-core/dist/index.js';

const baseUrl = process.env.PA_LLM_BASE_URL;
const apiKey = process.env.PA_LLM_API_KEY;
const model = process.env.PA_LLM_MODEL;
const files = process.argv.slice(2);

if (!baseUrl || !apiKey || !model) {
  console.error('请先设置 PA_LLM_BASE_URL, PA_LLM_API_KEY, PA_LLM_MODEL 环境变量。');
  process.exit(1);
}

const workDir = mkdtempSync(join(tmpdir(), 'pa-memory-smoke-'));
const engine = new MemoryEngine({
  dbPath: join(workDir, 'memory.db'),
  mirrorDir: join(workDir, 'mirror'),
  llm: new OpenAICompatibleLlmClient({ baseUrl, apiKey, model }),
});

for (const file of files) {
  const rep = engine.importJsonFile(file);
  console.log('[import]', rep);
}

console.log('[dream] starting...');
const dreamReport = await engine.dream({ maxSessions: 5, forceConsolidate: true });
console.log('[dream] report:', dreamReport);
console.log('[status]', engine.getStatus());

const q = await engine.memorySearch({ query: '报价 需求 方案 决定' });
console.log('\n' + q.text);
console.log(`\nMirror directory: ${join(workDir, 'mirror')}`);
engine.close();
