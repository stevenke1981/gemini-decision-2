import { performance } from 'node:perf_hooks';
import { run } from '../src/core.js';
import { session } from '../src/mcp.js';
import ticket from '../examples/support.json' with { type: 'json' };

const args = { ...ticket, live: false };
const handle = session({ env: {} });
await handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-11-25' } });
await handle({ jsonrpc: '2.0', method: 'notifications/initialized' });
const message = JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/call',
  params: { name: 'gd2_decide', arguments: args } });
for (const [path, fn] of Object.entries({
  core: async () => JSON.stringify(await run('decide', args)),
  mcp: async () => JSON.stringify(await handle(JSON.parse(message))),
})) {
  const samples = [];
  for (let i = 0; i < 11000; i++) {
    const start = performance.now();
    await fn();
    if (i >= 1000) samples.push((performance.now() - start) * 1000);
  }
  samples.sort((a, b) => a - b);
  console.log({ path, n: samples.length, medianUs: samples[5000], p95Us: samples[9500] });
}
