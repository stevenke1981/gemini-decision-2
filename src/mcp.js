import { once } from 'node:events';
import { run, version } from './core.js';
import { isObject, tools } from './schema.js';
import { failure } from './errors.js';
import { limit } from './google.js';

const protocols = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const error = (id, code, message) => ({ jsonrpc: '2.0', id, error: { code, message } });

export function session(deps) {
  let phase = 'new';
  return async function handle(msg) {
    if (!isObject(msg) || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string')
      return error(null, -32600, 'Invalid request');
    const { id, method, params = {} } = msg;
    if (id === undefined) {
      if (method === 'notifications/initialized' && phase === 'initializing') phase = 'ready';
      return;
    }
    if (typeof id !== 'string' && !Number.isSafeInteger(id)) return error(null, -32600, 'Invalid ID');
    if (!isObject(params)) return error(id, -32602, 'Expected object params');
    const reply = result => ({ jsonrpc: '2.0', id, result });
    if (method === 'ping') return reply({});
    if (method === 'initialize') {
      if (phase !== 'new' || typeof params.protocolVersion !== 'string')
        return error(id, -32602, 'Expected initial protocolVersion');
      phase = 'initializing';
      return reply({
        protocolVersion: protocols.includes(params.protocolVersion) ? params.protocolVersion : protocols[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: 'gemini-decision-2', version },
      });
    }
    if (phase !== 'ready') return error(id, -32002, 'Complete initialization first');
    if (method === 'tools/list') return reply({ tools });
    if (method !== 'tools/call') return error(id, -32601, 'Unknown method');
    for (const container of [msg, params]) {
      if (Object.keys(container).some(k => /^(live|dry[-_]?run)$/i.test(k)))
        return error(id, -32602, 'For preview set params.arguments.live to false');
    }
    if (!tools.some(tool => tool.name === params.name)) return error(id, -32602, 'Unknown tool');
    let data;
    try { data = await run(params.name.slice(4), params.arguments, deps); }
    catch (err) { data = failure(err); }
    return reply({ content: [{ type: 'text', text: JSON.stringify(data) }],
      structuredContent: data, isError: data.status === 'error' });
  };
}

// Discard an oversized line through the next LF without losing later requests.
async function* frames(stream) {
  let chunks = [], size = 0;
  for await (const chunk of stream) {
    let start = 0;
    while (start < chunk.length) {
      const end = chunk.indexOf(10, start);
      const piece = chunk.subarray(start, end < 0 ? chunk.length : end);
      size += piece.length;
      if (size <= limit) chunks.push(piece);
      if (end < 0) break;
      yield size > limit ? null : Buffer.concat(chunks).toString('utf8');
      chunks = [];
      size = 0;
      start = end + 1;
    }
  }
  if (size) yield size > limit ? null : Buffer.concat(chunks).toString('utf8');
}

export async function serve() {
  const handle = session();
  for await (const line of frames(process.stdin)) {
    let response;
    if (line === null) response = error(null, -32600, 'Frame exceeds 16 MiB');
    else {
      try { response = await handle(JSON.parse(line)); }
      catch { response = error(null, -32700, 'Parse error'); }
    }
    if (response && !process.stdout.write(JSON.stringify(response) + '\n'))
      await once(process.stdout, 'drain');
  }
}
