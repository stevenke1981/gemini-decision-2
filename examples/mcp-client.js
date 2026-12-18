// Run with node examples/mcp-client.js [--dry-run].
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline';
import assert from 'node:assert/strict';
import route from './route.json' with { type: 'json' };

const flags = process.argv.slice(2);
if (flags.length && flags.join(' ') !== '--dry-run') throw Error('Expected only --dry-run or no flags');
const preview = flags.length > 0;
const bin = fileURLToPath(new URL('../bin/gemini-decision-2.js', import.meta.url));
const server = spawn(process.execPath, [bin, 'mcp'], { stdio: ['pipe', 'pipe', 'inherit'], windowsHide: true });
const closed = once(server, 'close');
const lines = createInterface({ input: server.stdout })[Symbol.asyncIterator]();
async function rpc(method, params, id) {
  server.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
  if (id === undefined) return;
  const { value } = await lines.next();
  const response = JSON.parse(value);
  assert.equal(response.id, id);
  if (response.error) throw Error(response.error.message);
  return response.result;
}

try {
  await rpc('initialize', {
    protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'example', version: '1' },
  }, 1);
  await rpc('notifications/initialized', {});
  const { tools } = await rpc('tools/list', {}, 2);
  assert(tools.some(t => t.name === 'gd2_route'));
  const result = await rpc('tools/call', {
    name: 'gd2_route', arguments: preview ? { ...route, live: false } : route,
  }, 3);
  const data = result.structuredContent;
  console.log(JSON.stringify(data, null, 2));
  assert.equal(result.isError, false);
  if (preview) assert.equal(data.status, 'preview');
  else assert.equal(data.source, 'google');
} finally {
  server.stdin.end();
  assert.equal((await closed)[0], 0);
}
